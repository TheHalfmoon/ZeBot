// Approved local loopback OAuth2 + PKCE test provider (Journey 5).
// Strictly binds to 127.0.0.1 ephemeral port only. Used to verify real browser
// user-mediated authorization handoff, PKCE code exchange, token expiry,
// revocation, and pending task auto-resume with ZERO personal accounts.
import {createHash, randomBytes} from 'node:crypto'
import {createServer} from 'node:http'

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export async function startLocalOAuthFixture(options = {}) {
  const serviceId = options.serviceId || 'linkedin'
  const codes = new Map()
  const tokens = new Map()
  const revoked = new Set()
  const auditLog = []

  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method === 'GET' && url.pathname === '/authorize') {
      const state = url.searchParams.get('state') || ''
      const challenge = url.searchParams.get('code_challenge') || ''
      const scope = url.searchParams.get('scope') || 'profile.read'
      const redirectUri = url.searchParams.get('redirect_uri') || ''
      const account = url.searchParams.get('account') || 'demo-work-user@example.test'
      const code = 'authcode-' + randomBytes(12).toString('hex')
      codes.set(code, {state, challenge, scope, redirectUri, account, createdAt: Date.now()})
      auditLog.push({event: 'authorize_page_served', serviceId, scope, at: Date.now()})
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'})
      res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Approved Test OAuth Provider (${serviceId})</title></head>
<body style="font-family:system-ui,sans-serif;max-width:520px;margin:32px auto;padding:20px;border:1px solid #cbd5e1;border-radius:12px">
  <h1>Approved Test OAuth Provider — ${serviceId}</h1>
  <p><strong>Synthetic test environment only.</strong> Requested scopes: <code id="oauthScopes">${scope}</code></p>
  <p>Test Account: <code id="oauthAccount">${account}</code></p>
  <form method="GET" action="/approve">
    <input type="hidden" name="code" value="${code}">
    <input type="hidden" name="state" value="${state}">
    <button id="oauthApproveBtn" type="submit" style="padding:10px 18px;background:#0f766e;color:#fff;border:0;border-radius:8px;cursor:pointer">Approve & Return to XBot</button>
  </form>
</body></html>`)
      return
    }

    if (req.method === 'GET' && url.pathname === '/approve') {
      const code = url.searchParams.get('code') || ''
      const state = url.searchParams.get('state') || ''
      const rec = codes.get(code)
      if (!rec || rec.state !== state) {
        res.writeHead(400, {'content-type': 'application/json'})
        res.end(JSON.stringify({error: 'invalid_state'}))
        return
      }
      rec.approved = true
      auditLog.push({event: 'user_approved', serviceId, code, at: Date.now()})
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8'})
      res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Authorization Approved</title></head>
<body>
  <h2 id="oauthApprovedStatus">Authorization approved</h2>
  <p id="oauthCallbackCode" data-code="${code}" data-state="${state}">Return to XBot to complete connection.</p>
</body></html>`)
      return
    }

    if (req.method === 'POST' && url.pathname === '/token') {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          const rec = codes.get(body.code)
          if (!rec || !rec.approved || rec.state !== body.state) {
            res.writeHead(400, {'content-type': 'application/json'})
            res.end(JSON.stringify({error: 'invalid_grant'}))
            return
          }
          const expectedChallenge = base64url(createHash('sha256').update(String(body.code_verifier || '')).digest())
          if (rec.challenge && rec.challenge !== expectedChallenge) {
            res.writeHead(400, {'content-type': 'application/json'})
            res.end(JSON.stringify({error: 'pkce_mismatch'}))
            return
          }
          codes.delete(body.code)
          const accessToken = 'sbx_tok_' + randomBytes(18).toString('hex')
          const expiresIn = Number(body.ttlSeconds) || 3600
          tokens.set(accessToken, {
            serviceId,
            account: rec.account,
            scopes: rec.scope.split(/\s+/).filter(Boolean),
            expiresAt: Date.now() + expiresIn * 1000,
          })
          auditLog.push({event: 'token_issued', serviceId, at: Date.now()})
          res.writeHead(200, {'content-type': 'application/json'})
          res.end(JSON.stringify({
            access_token: accessToken,
            token_type: 'Bearer',
            expires_in: expiresIn,
            scope: rec.scope,
            tenant_id: 'synthetic-tenant-01',
            account_subject: rec.account,
            display_label: `${serviceId} (${rec.account})`,
          }))
        } catch {
          res.writeHead(400, {'content-type': 'application/json'})
          res.end(JSON.stringify({error: 'bad_request'}))
        }
      })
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
      auditLog.push({event: 'resource_read', serviceId, at: Date.now()})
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
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          if (body.token) {
            revoked.add(body.token)
            tokens.delete(body.token)
          }
          auditLog.push({event: 'token_revoked', serviceId, at: Date.now()})
          res.writeHead(200, {'content-type': 'application/json'})
          res.end(JSON.stringify({revoked: true}))
        } catch {
          res.writeHead(400, {'content-type': 'application/json'})
          res.end(JSON.stringify({error: 'bad_request'}))
        }
      })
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
    serviceId,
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
