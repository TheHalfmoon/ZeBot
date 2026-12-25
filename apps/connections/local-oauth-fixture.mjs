// Approved local loopback OAuth2 + PKCE test provider (Journey 5 — Hardened).
// Strictly binds to 127.0.0.1 ephemeral port only. HTML-escapes all outputs,
// requires POST + per-request CSRF nonce for approval, enforces mandatory PKCE
// S256 challenge, caps POST bodies at 16 KB, and expires auth codes after 120s.
import {createHash, randomBytes} from 'node:crypto'
import {createServer} from 'node:http'

const MAX_BODY_BYTES = 16384
const CODE_TTL_MS = 120_000

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function readBoundedBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (c) => {
      total += c.length
      if (total > MAX_BODY_BYTES) {
        req.destroy()
        reject(Error('payload_too_large'))
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export async function startLocalOAuthFixture(options = {}) {
  const defaultServiceId = options.serviceId || 'linkedin'
  const codes = new Map()
  const tokens = new Map()
  const revoked = new Set()
  const auditLog = []

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')

    if (req.method === 'GET' && url.pathname === '/authorize') {
      const serviceId = (url.searchParams.get('service') || defaultServiceId).replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || defaultServiceId
      const state = url.searchParams.get('state') || ''
      const challenge = url.searchParams.get('code_challenge') || ''
      const scope = url.searchParams.get('scope') || 'profile.read'
      const redirectUri = url.searchParams.get('redirect_uri') || ''
      const account = url.searchParams.get('account') || 'demo-work-user@example.test'
      if (!state || !challenge) {
        res.writeHead(400, {'content-type': 'application/json'})
        res.end(JSON.stringify({error: 'pkce_and_state_required'}))
        return
      }
      const code = 'authcode-' + randomBytes(12).toString('hex')
      const csrf = randomBytes(12).toString('hex')
      codes.set(code, {serviceId, state, challenge, scope, redirectUri, account, csrf, approved: false, createdAt: Date.now()})
      auditLog.push({event: 'authorize_page_served', serviceId, scope, at: Date.now()})
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'})
      res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Approved Test OAuth Provider (${escapeHtml(serviceId)})</title></head>
<body style="font-family:system-ui,sans-serif;max-width:520px;margin:32px auto;padding:20px;border:1px solid #cbd5e1;border-radius:12px">
  <h1>Approved Test OAuth Provider — ${escapeHtml(serviceId)}</h1>
  <p><strong>Synthetic test environment only.</strong> Requested scopes: <code id="oauthScopes">${escapeHtml(scope)}</code></p>
  <p>Test Account: <code id="oauthAccount">${escapeHtml(account)}</code></p>
  <form method="POST" action="/approve">
    <input type="hidden" name="code" value="${escapeHtml(code)}">
    <input type="hidden" name="state" value="${escapeHtml(state)}">
    <input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
    <button id="oauthApproveBtn" type="submit" style="padding:10px 18px;background:#0f766e;color:#fff;border:0;border-radius:8px;cursor:pointer">Approve &amp; Return to XBot</button>
  </form>
</body></html>`)
      return
    }

    if (req.method === 'POST' && url.pathname === '/approve') {
      try {
        const raw = await readBoundedBody(req)
        const form = new URLSearchParams(raw)
        const code = form.get('code') || ''
        const state = form.get('state') || ''
        const csrf = form.get('csrf') || ''
        const rec = codes.get(code)
        if (!rec || rec.state !== state || rec.csrf !== csrf || Date.now() - rec.createdAt > CODE_TTL_MS) {
          res.writeHead(400, {'content-type': 'application/json'})
          res.end(JSON.stringify({error: 'invalid_state_or_csrf'}))
          return
        }
        rec.approved = true
        auditLog.push({event: 'user_approved', serviceId: rec.serviceId, code, at: Date.now()})
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'})
        res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Authorization Approved</title></head>
<body>
  <h2 id="oauthApprovedStatus">Authorization approved</h2>
  <p id="oauthCallbackCode" data-code="${escapeHtml(code)}" data-state="${escapeHtml(state)}">Return to XBot to complete connection.</p>
</body></html>`)
      } catch {
        res.writeHead(400, {'content-type': 'application/json'})
        res.end(JSON.stringify({error: 'bad_request'}))
      }
      return
    }

    if (req.method === 'POST' && url.pathname === '/token') {
      try {
        const raw = await readBoundedBody(req)
        const body = JSON.parse(raw)
        const rec = codes.get(body.code)
        if (!rec || !rec.approved || rec.state !== body.state || Date.now() - rec.createdAt > CODE_TTL_MS) {
          res.writeHead(400, {'content-type': 'application/json'})
          res.end(JSON.stringify({error: 'invalid_grant'}))
          return
        }
        const verifier = String(body.code_verifier || '')
        const expectedChallenge = base64url(createHash('sha256').update(verifier).digest())
        if (!verifier || rec.challenge !== expectedChallenge) {
          res.writeHead(400, {'content-type': 'application/json'})
          res.end(JSON.stringify({error: 'pkce_mismatch'}))
          return
        }
        codes.delete(body.code)
        const accessToken = 'sbx_tok_' + randomBytes(18).toString('hex')
        const expiresIn = Number(body.ttlSeconds) || 3600
        tokens.set(accessToken, {
          serviceId: rec.serviceId,
          account: rec.account,
          scopes: rec.scope.split(/\s+/).filter(Boolean),
          expiresAt: Date.now() + expiresIn * 1000,
        })
        auditLog.push({event: 'token_issued', serviceId: rec.serviceId, at: Date.now()})
        res.writeHead(200, {'content-type': 'application/json'})
        res.end(JSON.stringify({
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: expiresIn,
          scope: rec.scope,
          tenant_id: 'synthetic-tenant-01',
          account_subject: rec.account,
          display_label: `${rec.serviceId} (${rec.account})`,
        }))
      } catch {
        res.writeHead(400, {'content-type': 'application/json'})
        res.end(JSON.stringify({error: 'bad_request'}))
      }
      return
    }

    if (req.method === 'GET' && url.pathname === '/api/items') {
      const auth = req.headers.authorization || ''
      const tok = auth.startsWith('Bearer ') ? auth.slice(7) : ''
      const meta = tokens.get(tok)
      if (!meta || revoked.has(tok) || Date.now() >= meta.expiresAt) {
        res.writeHead(401, {'content-type': 'application/json'})
        res.end(JSON.stringify({error: 'token_expired_or_revoked'}))
        return
      }
      auditLog.push({event: 'resource_read', serviceId: meta.serviceId, at: Date.now()})
      res.writeHead(200, {'content-type': 'application/json'})
      res.end(JSON.stringify({
        serviceId: meta.serviceId,
        account: meta.account,
        synthetic: true,
        items: [
          {id: 'item-1', title: 'Q4 Product Architecture Review (Synthetic)', date: '2026-12-28'},
          {id: 'item-2', title: 'Vendor Quote Reconciliation Check (Synthetic)', date: '2026-12-29'},
        ],
      }))
      return
    }

    if (req.method === 'POST' && url.pathname === '/revoke') {
      try {
        const raw = await readBoundedBody(req)
        const body = JSON.parse(raw)
        if (body.token) {
          revoked.add(body.token)
          tokens.delete(body.token)
        }
        auditLog.push({event: 'token_revoked', serviceId: defaultServiceId, at: Date.now()})
        res.writeHead(200, {'content-type': 'application/json'})
        res.end(JSON.stringify({revoked: true}))
      } catch {
        res.writeHead(400, {'content-type': 'application/json'})
        res.end(JSON.stringify({error: 'bad_request'}))
      }
      return
    }

    res.writeHead(404, {'content-type': 'application/json'})
    res.end(JSON.stringify({error: 'not_found'}))
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const addr = server.address()
  const baseUrl = `http://127.0.0.1:${addr.port}`
  return {
    baseUrl,
    port: addr.port,
    serviceId: defaultServiceId,
    auditLog: () => structuredClone(auditLog),
    expireToken(tok) {
      const meta = tokens.get(tok)
      if (meta) meta.expiresAt = Date.now() - 1000
    },
    close: () => new Promise((resolve) => {
      try { server.closeAllConnections?.() } catch { /* ignore */ }
      server.close(() => resolve())
    }),
  }
}
