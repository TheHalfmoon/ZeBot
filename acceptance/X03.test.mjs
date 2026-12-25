import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'
import {createMixedRouteDispatcher} from '../packages/providers/stream.ts'

async function startMockProtocolServer() {
  const receivedBodies = []
  let failRoute = null
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      receivedBodies.push({path: req.url, body: raw, headers: req.headers})
      if (failRoute && req.url === failRoute) {
        // Simulate mid-stream network drop!
        res.writeHead(200, {'content-type': 'application/json'})
        res.write('{"partial":')
        res.destroy()
        return
      }
      const parsed = JSON.parse(raw)
      res.writeHead(200, {'content-type': 'application/json'})
      if (req.url === '/api/chat') {
        res.end(JSON.stringify({
          model: parsed.model,
          done: true,
          done_reason: 'stop',
          message: {role: 'assistant', content: 'Local analyst result [PRIVATE-INVOICE-ROW-7788] public_total=42'},
          prompt_eval_count: 10,
          eval_count: 10,
        }))
      } else if (req.url === '/v1/responses') {
        res.end(JSON.stringify({
          model: parsed.model,
          status: 'completed',
          output: [{status: 'completed', role: 'assistant', type: 'message', content: [{type: 'output_text', text: 'OpenAI chair synthesis'}]}],
          usage: {input_tokens: 12, output_tokens: 8, total_tokens: 20},
        }))
      } else if (req.url === '/v1/messages') {
        res.end(JSON.stringify({
          type: 'message',
          role: 'assistant',
          model: parsed.model,
          stop_reason: 'end_turn',
          content: [{type: 'text', text: 'Anthropic critic review'}],
          usage: {input_tokens: 10, output_tokens: 5},
        }))
      } else {
        res.end(JSON.stringify({
          model: parsed.model,
          provider: 'OpenAI',
          choices: [{finish_reason: 'stop', message: {role: 'assistant', content: 'OpenRouter pinned response'}}],
          usage: {prompt_tokens: 10, completion_tokens: 5, total_tokens: 15},
        }))
      }
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    receivedBodies,
    setFailRoute: (route) => { failRoute = route },
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

test('V4-X03, V4-J05, V4-J18, V4-NB10 enforce atomic 74-cap budget, audience projection, OutcomeUnknown hold, and P6 fairness', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x03b-'))
  const srv = await startMockProtocolServer()
  const owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x03b', ownerKey: 'ok1', profile: 'p-x03b'})
  try {
    const dispatcher = createMixedRouteDispatcher(owner)

    // 1. Atomic micro-unit reservation: 74-micro-unit plan rejected under cap 73 with ZERO reservation.
    const overCap = dispatcher.quoteRun({
      taskRef: 'task-cap',
      mode: 'Council',
      budgetCapMicros: 73,
      stages: [
        {stageId: 's1', agentId: 'a-local', provider: 'ollama', accountGrantId: 'g-local', endpoint: `${srv.baseUrl}/api/chat`, model: 'qwen2.5:7b', locality: 'loopback-isolated-11435', estimatedMicros: 20},
        {stageId: 's2', agentId: 'a-critic', provider: 'anthropic', accountGrantId: 'g-anth', endpoint: `${srv.baseUrl}/v1/messages`, model: 'claude-3-7-sonnet', locality: 'remote-vendor', estimatedMicros: 15},
        {stageId: 's3', agentId: 'a-chair', provider: 'openai', accountGrantId: 'g-oai', endpoint: `${srv.baseUrl}/v1/responses`, model: 'gpt-5-mini', locality: 'remote-vendor', estimatedMicros: 39},
      ],
    })
    assert.equal(overCap.ok, false)
    if (!overCap.ok) assert.equal(overCap.error.reason, 'cost_exhausted')
    assert.equal(dispatcher.heldMicros(), 0)

    // 2. Audience projection & egress manifest: private local-only invoice row NEVER enters remote chair request!
    const quoteOk = dispatcher.quoteRun({
      taskRef: 'task-mixed',
      mode: 'Council',
      budgetCapMicros: 100,
      stages: [
        {stageId: 's1', agentId: 'a-local', provider: 'ollama', accountGrantId: 'g-local', endpoint: `${srv.baseUrl}/api/chat`, model: 'qwen2.5:7b', locality: 'loopback-isolated-11435', estimatedMicros: 20},
        {stageId: 's2', agentId: 'a-chair', provider: 'openai', accountGrantId: 'g-oai', endpoint: `${srv.baseUrl}/v1/responses`, model: 'gpt-5-mini', locality: 'remote-vendor', estimatedMicros: 30},
      ],
    })
    assert.equal(quoteOk.ok, true)
    if (!quoteOk.ok) return

    const runRes = await dispatcher.executeQuotedRun(quoteOk.quote, {
      promptForStage: (stage, priorOutputs) => {
        if (stage.stageId === 's1') return {fields: {publicText: 'Analyze invoice', privateLocalRow: 'PRIVATE-INVOICE-ROW-7788'}}
        // Project only approved public fields to remote chair; strip private spans.
        return {fields: {publicText: priorOutputs.s1?.publicSummary ?? ''}}
      },
      redactPatterns: [/PRIVATE-INVOICE-ROW-\d+/g],
    })
    assert.equal(runRes.ok, true)
    const remoteRequests = srv.receivedBodies.filter((r) => r.path === '/v1/responses')
    assert.equal(remoteRequests.length, 1)
    assert.equal(remoteRequests[0].body.includes('PRIVATE-INVOICE-ROW-7788'), false)

    // 3. Dropped stream on 15-micro-unit critic holds 15 in OutcomeUnknown (never marked completed or retried blindly).
    srv.setFailRoute('/v1/messages')
    const dropQuote = dispatcher.quoteRun({
      taskRef: 'task-drop',
      mode: 'Team',
      budgetCapMicros: 50,
      stages: [
        {stageId: 's-drop', agentId: 'a-critic', provider: 'anthropic', accountGrantId: 'g-anth', endpoint: `${srv.baseUrl}/v1/messages`, model: 'claude-3-7-sonnet', locality: 'remote-vendor', estimatedMicros: 15},
      ],
    })
    assert.equal(dropQuote.ok, true)
    if (!dropQuote.ok) return
    const dropRes = await dispatcher.executeQuotedRun(dropQuote.quote, {
      promptForStage: () => ({fields: {publicText: 'Critique draft'}}),
    })
    assert.equal(dropRes.stages['s-drop'].status, 'OutcomeUnknown')
    assert.equal(dropRes.stages['s-drop'].heldMicros, 15)
    assert.equal(dispatcher.heldMicros(), 15)
    srv.setFailRoute(null)

    // 4. V4-J05 mid-stream account revocation halts only affected grant while preserving completed local stage.
    const revQuote = dispatcher.quoteRun({
      taskRef: 'task-rev',
      mode: 'Team',
      budgetCapMicros: 60,
      stages: [
        {stageId: 's-loc', agentId: 'a-local', provider: 'ollama', accountGrantId: 'g-local', endpoint: `${srv.baseUrl}/api/chat`, model: 'qwen2.5:7b', locality: 'loopback-isolated-11435', estimatedMicros: 10},
        {stageId: 's-rem', agentId: 'a-or', provider: 'openrouter', accountGrantId: 'g-or', endpoint: `${srv.baseUrl}/api/v1/chat/completions`, model: 'openai/gpt-5-mini', locality: 'aggregator-pinned', estimatedMicros: 15},
      ],
    })
    assert.equal(revQuote.ok, true)
    if (!revQuote.ok) return
    dispatcher.revokeGrant('g-or')
    const revRes = await dispatcher.executeQuotedRun(revQuote.quote, {
      promptForStage: () => ({fields: {publicText: 'Run stage'}}),
    })
    assert.equal(revRes.stages['s-loc'].status, 'Completed')
    assert.equal(revRes.stages['s-rem'].status, 'Revoked')

    // 5. V4-J18 missing local model pauses and forbids silent remote fallback.
    dispatcher.markModelUnavailable('g-local', 'qwen2.5:7b')
    const missingQuote = dispatcher.quoteRun({
      taskRef: 'task-missing',
      mode: 'Quick',
      budgetCapMicros: 20,
      stages: [
        {stageId: 's-miss', agentId: 'a-local', provider: 'ollama', accountGrantId: 'g-local', endpoint: `${srv.baseUrl}/api/chat`, model: 'qwen2.5:7b', locality: 'loopback-isolated-11435', estimatedMicros: 10},
      ],
    })
    assert.equal(missingQuote.ok, false)
    if (!missingQuote.ok) assert.equal(missingQuote.error.reason, 'model_missing')

    // 6. P6 Fairness & Dispatch Latency Trial: 100 synthetic jobs across 4 agents & 2 accounts (p95 <= 250ms, max skip <= 3).
    const p6 = dispatcher.runP6FairnessTrial({jobCount: 100, agents: ['a1', 'a2', 'a3', 'a4'], accounts: ['acct-1', 'acct-2']})
    assert.equal(p6.completedJobs, 100)
    assert.ok(p6.p95DispatchMs <= 250, `Expected p95 <= 250ms, got ${p6.p95DispatchMs}`)
    assert.ok(p6.maxAdmissionSkip <= 3, `Expected max skip <= 3, got ${p6.maxAdmissionSkip}`)
  } finally {
    await srv.close()
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
