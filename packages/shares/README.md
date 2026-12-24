# W38 offline role drafts and shared revisions

Use Node 26.12.1 with `node --test acceptance/W38.test.mjs`. Only trusted synthetic owners may call this module. Use a protected SQLite database and supply workspace, account, owner, explicit room, synchronous membership lookup, monotonic clock and generation callbacks to `openShares`. Keep local APIs out of renderer control. Authenticate the subject independently on every view and edit. Never accept a claimed subject from a link. No transport, provider call, scheduling, wakeup or upload is implemented.

## Local behavior

Before preview, confirmation, reopen or edit, the owner commits a unique pending token for that room. A second operation on the same room is refused. Both success and failure atomically record the highest valid clock observation and clear only the matching token. Use durable SQLite settings and the same protected database. Opening an older store adds a nullable pending column without resetting epochs or clocks.

If the process dies with a pending token, old links, edits and new invitations remain blocked after restart. After stopping the previous owner and checking the trusted clock, the owner must explicitly call `recover()`. It rejects a clock older than the durable high-water mark. Recovery rotates the room epoch and removes both room links and underlying W26 grants, including orphaned grants, in one transaction. Inspect private revisions before manually issuing any new invitations. Recovery never retries an interrupted edit. Whole-database rollback still needs an independent authorization generation.

- `exportTeam` projects only W11 role names and directed delegation edges. It replaces IDs with ordinal references and rejects disconnected, cyclic, duplicate or overly deep graphs. A main role can have up to 16 descendants, with at most three roles along a path. Identities, instructions, credentials, memory, routes, skills, attachments, schedules and grants are excluded. The portable schema explicitly marks every role inactive with empty preferences and zero limits. `importTeam` checks exact canonical JSON and reconstructs the graph. The digest detects drift and supplies no publisher authority. Compare before any separate manual setup.
- `archive` is separate from role export. The owner supplies only explicitly selected synthetic facts, a question, optional instruction and missing reference count. The instruction appears as untrusted text. The returned plain object can be edited independently and read again. It cannot run. Text checks reject obvious credential assignments and paths. They cannot identify arbitrary confidential prose. Never supply private source text, full histories or real secrets.
- `save`, `read`, `history` and `resolve` reuse the W26 private owner store. Use synthetic rows without external citations. `preview(id,revision,subject,expires)` displays the explicit room, subject, role, revision digest and exclusive expiry. Only `confirm` on the original in-memory review can issue a local link. Send only the link to the approved recipient. Never expose the underlying artifact store or grant tables. Reopening verifies room, subject, membership role, authorization generation, expiry and exact revision. Operators can propose a single cell annotation via `edit`. Viewers have no edit permission. Competing saves retain both versions. `compare` shows the base, current version and proposal to the owner. Resolution requires a deliberate author choice against the expected current revision.
- Call `revoke(subject)` on membership withdrawal. It invalidates pending reviews and deletes both sets of link records for that subject. Update the trusted directory to prevent new invitations. Advance generation on restore or changes to the authorization snapshot, including revoke and rejoin between calls. Never roll it back with the database. Generation changes retire all links in the affected snapshot. Use `rollback()` to retire every room link and pending review while preserving private revisions. Already detached copies cannot be recalled.
- `roleChecks` accepts only separate owner-supplied local W31 registrations and shared and child limits. Each synthetic check reserves W11 units, yields, then verifies the original provider again. It never reads a memory or sends a message. Only one explicitly selected bot and request can produce the constant redacted reply. Failures retain uncertain reservations. The room owner is responsible for supplying distinct budget workspaces and trusted routes. No imported profile is registered or activated.

These fixtures do not measure P3, compare external products, restore real transcripts or provide independent live issuer, storage or platform assurance.

## COPY-FIRST and AUTH-1

Verified Git blob IDs against the pinned inputs. Keep private until component and redistribution review. Recheck imported units, nested notices and mapped tests on upgrades. Local revision 8733727b9ff5480370f1a07c6bd72426edfc4a06 supplies [W26](../../apps/artifacts/README.md) index 5dc5720d8830ebdfc9c090e839506237c9b6fb6f, [W11](../teams/README.md) roles 4ff2c9f43aac32f856d240bf148de8c5596bc1f3 and reserve b1266095117181fd6f1c8bd88b3d275027f0bd8b, and [W31](../providers/README.md) routes a0f5dd6ab6fda38cc7e819bb1e1f3d362cf2c5c6. Retain their notices and the W12 [Nod license](../memory/NOD-LICENSE.txt) and [NOTICE](../memory/NOD-NOTICE.txt).

|Unit|Origin and commit|Source path and blob|Use|
|---|---|---|---|
|C02|TheHalfmoon/Zain dac15f2df131f5e6c1074fd84d999c76ee749e29|apps/server/src/zebot/BotTeam.ts · e916bdb02b99d73f0a0c581a411cce4ef8705a9f|Private founder grant. Adapt the role map and delegation checks using W11 and remove provider identities. Keep [T3 Code notice](../../labs/owner-spike/notices/T3-Code-LICENSE.txt).|
|C25|TheHalfmoon/addat 0b4aef79e66d0433f2479ca5dbef3eeea121d561|core/contract/registry.go · 60438a6b82eaf2bc0c58f92b79ddea83007b883f|Private founder grant. Extract tenant-bound enrollment and revocation into SQLite room and member epochs. No inventories or device credentials.|
|O09|andrewyng/openworker 5cc16c23c8dd9f196f26d341b825fac956fc9e7a|surfaces/gui/src/components/TeamChatView.tsx · 42e0272047258a591422ee2f8a3c832a7962c92d|MIT Andrew Ng. Reference only. No group broadcasts, mention parsing or wakeups.|
|R01|stablyai/orca 722a7adc9dba4f39e99c08256b2c108075e22e20|mobile/src/bots/use-mobile-bot-group-composer.tsx · 71ef266f914951ab49b0ed813fa79f2da7d0b6a7|Extract single audience preview. Require explicit room and subject. Remove first-member upload defaults, attachments and remote session handling. MIT LICENSE blob fbf46fc17dacb1f65e03e2b6290eb53ba94b149d below.|
|G02|TheHalfmoon/Gomri 5f299a7a6174ad3a1180f827778db5f4400a4d71|servers/fastapi/gomrey/evidence_bundle.py · 7396f9cc04c48f434d08efb3a5d5d5f2d7db659a|Adapt [W23](../research/README.md) bounded bundle and digest reconstruction to sanitized drafts. Retain Apache-2.0 LICENSE 5566576249c0c99a84455b2fc8454e03a9b18e20 and NOTICE ba5df534c4549ed7459a34667a506baa5cbd5fea for authorized distribution.|

## R01 MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
