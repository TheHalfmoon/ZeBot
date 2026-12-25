// Journey 13 — Independent Mobile Application AI Chat, Agents, Attachments,
// Model Selection, Stop Cancellation, Offline Handling & SQLite Restart Recovery.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createIndependentMobileAssistant} from '../apps/mobile/index.ts'

function openExpoCompatDb(file) {
  const sqlite = new DatabaseSync(file)
  return {
    execSync(sql) { sqlite.exec(sql) },
    getFirstSync(sql, ...params) { return sqlite.prepare(sql).get(...params) ?? null },
    runSync(sql, ...params) { return sqlite.prepare(sql).run(...params) },
    close() { sqlite.close() },
  }
}

test('Journey 13: independent mobile AI chat, custom agents, attachments, stop, offline fallback, and SQLite restart', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'xbot-mobile-j13-'))
  const dbPath = join(root, 'mobile.sqlite')
  let db = openExpoCompatDb(dbPath)

  // Local loopback Ollama-compatible model server for cross-platform test verification
  const receivedPrompts = []
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/api/tags') {
      res.writeHead(200, {'content-type': 'application/json'})
      res.end(JSON.stringify({models: [{name: 'qwen2.5-coder:1.5b'}, {name: 'llama3.2:3b'}]}))
      return
    }
    if (req.method === 'POST' && req.url === '/api/chat') {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        receivedPrompts.push(body)
        const userText = body.messages.at(-1)?.content || ''
        if (userText.includes('SLOW-ABORT-TEST')) {
          setTimeout(() => {
            if (!res.writableEnded) {
              res.writeHead(200, {'content-type': 'application/json'})
              res.end(JSON.stringify({message: {content: 'too late'}}))
            }
          }, 5000)
          return
        }
        res.writeHead(200, {'content-type': 'application/json'})
        res.end(JSON.stringify({message: {content: `Reply from ${body.model}: ${userText.includes('Project Orion') ? 'Project Orion budget verified.' : 'Local mobile online.'}`}}))
      })
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const endpoint = `http://127.0.0.1:${port}`

  t.after(async () => {
    try { server.closeAllConnections?.() } catch { /* ignore */ }
    await new Promise((resolve) => server.close(() => resolve()))
    try { db.close() } catch { /* ignore */ }
    rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 100})
  })

  let ai = createIndependentMobileAssistant(db)
  ai.configureRoute({endpoint, model: 'qwen2.5-coder:1.5b'})
  const discovered = await ai.discoverModels()
  assert.equal(discovered.online, true)
  assert.deepEqual(discovered.models, ['qwen2.5-coder:1.5b', 'llama3.2:3b'])

  // Create custom agent, attach note, and run independent conversation
  const custom = ai.createAgent({
    name: 'Field Analyst',
    instructions: 'Verify attached field memos concisely.',
    model: 'llama3.2:3b',
    endpoint,
  })
  ai.addAttachment({name: 'memo.txt', excerpt: 'Project Orion target budget is 4200 SAR.'})
  const sent = await ai.sendMessage('Summarize the attached memo.')
  assert.equal(sent.ok, true)
  assert.match(sent.reply.content, /llama3\.2:3b/)
  assert.match(sent.reply.content, /Project Orion budget verified/)

  // Mid-flight AbortController stop
  const pending = ai.sendMessage('SLOW-ABORT-TEST')
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(ai.stop(), true)
  const stopped = await pending
  assert.equal(stopped.ok, false)
  assert.equal(stopped.reply.interrupted, true)

  // Restart mobile SQLite store and verify agents & history survive
  db.close()
  db = openExpoCompatDb(dbPath)
  ai = createIndependentMobileAssistant(db)
  const restored = ai.state()
  assert.equal(restored.activeAgentId, custom.id)
  assert.ok(restored.agents.some((a) => a.name === 'Field Analyst' && a.model === 'llama3.2:3b'))
  assert.ok(restored.messages.some((m) => m.content.includes('Project Orion budget verified')))

  // Honest offline handling when endpoint is unreachable
  ai.configureRoute({endpoint: 'http://127.0.0.1:1', model: 'llama3.2:3b'})
  const offline = await ai.sendMessage('Hello while offline')
  assert.equal(offline.ok, false)
  assert.match(offline.error, /offline/i)
})
