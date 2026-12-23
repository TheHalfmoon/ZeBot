# W19 owner boundary

Use one DeviceOwner per workspace and approved owner, with a dedicated disposable synthetic database in a trusted private directory. The database holds only public device identity, enrollment transitions and spent request IDs. Exclusive locking prevents a second open writer. The journal replays Addat membership transitions. Absent an independent witness it cannot detect deletion or rollback of an entire snapshot. Never reopen recovered data as authoritative without W46. Do not put this journal in the W05 database or expose DeviceOwner to clients.

Only the authenticated owner can approve a pinned Ed25519 public key after an out-of-band comparison. The peer signs the exact UTF-8 challenge bytes. Every challenge contains a random ID, workspace, owner, device, installation instance, epoch and public key. Dispatch additionally binds the Orcel envelope and exact serialized JSON arguments. No private signing keys enter the owner. Proof expires in thirty seconds, is single use and does not replace user permission.

Select freezes the supplied inventory. Preflight reports membership only. An unreachable peer cannot satisfy a fresh challenge. The trusted permit callback must synchronously check authenticated session identity, allowed operations and arguments, capability revision, channel, current lease and freshness. The send callback must hand off synchronously to the verified transport without queueing deferred effects. Transport and execution-side revalidation remain required. If delivery is uncertain, the request ID stays consumed. No automatic retransmission or claim of remote success.

## Adaptations under AUTH-1

- Addat at 0b4aef79e66d0433f2479ca5dbef3eeea121d561, core/contract/registry.go C25 blob 60438a6b82eaf2bc0c58f92b79ddea83007b883f. Reuse the single writer, sequential replay, membership conflicts, tombstones and revoke checks. SQLite FULL replaces individual commit files. Epoch increases across installations.
- Addat core/contract/device.go at the same revision, blob 03c0a25ba22e808d88523469ffbfb009ac2c2f2b. Adapt EngineBinding.Matches scope and generation checks for one engine and workspace per owner.
- Orcel at de38c940dab9c067828168f4408f14f3dda63654, crates/orcel-contracts/src/lib.rs C24 blob 8ec95e0ff4e9e30c89f6d040aa13e3bcf8aa037f. Adapt RequestEnvelope and remote authority separation. JSON arguments stay serialized through verification. No Rust implementation imported.

New glue uses Node crypto and SQLite. No external dependencies. Retain donor provenance and hold redistribution for review. Still open are W05 integration, W46 rollback fencing, independent verification, physical-device qualification, transport and peer-side enforcement.

## Try the local simulator

Run `node packages/devices/cli.ts en` or `node packages/devices/cli.ts ar` from the repository root. Type one command per line.

```text
pair Desk
list
try 1 bell
allow 1 bell
try 1 bell
deny 1 bell
allow 1 status
try 1 status
revoke 1
list
exit
```

The first attempt is denied. After consent the simulated bell counter reaches one. The status request proves the peer is available without changing its counter. Every new simulated device has a different ID, signing key and empty permission set. Use the displayed ID even when two names match. Switch language with `ar` or `en`.

The simulator reuses DeviceOwner, its pairing and dispatch proofs, and the W06 bilingual CLI pattern. It runs entirely in memory. Session exit discards the SQLite database, ephemeral keys and permissions. No real device, filesystem action, audio output or network connection is involved. Keep the simulator separate from physical enrollments.

## Opt-in local report preview

Run `node packages/devices/cli.ts en --preview`. Use `pair Desk`, `allow 1 preview` and `try 1 preview` to see SAR 95.00. Use `deny 1 preview` or `revoke 1` to stop subsequent requests. Without the flag the simulator stays in memory and refuses this grant.

The adapter directly reuses W06 readInvoice, identifyInvoice, calculateReport and verifyReport. Its only input is the reviewed report-01 fixture at the repository path. The preview uses English and the fixed synthetic date 2028-02-29. It has no save path or external effects. Each signed request binds a fresh permission identifier issued on grant. Removing and restoring a permission invalidates outstanding signatures. DeviceOwner checks the installation and permission again before synchronous delivery. Revocation cannot retract an already delivered preview.

Run `node --test "acceptance/W19*.test.mjs"` for the read-only CLI and pending-work checks.

## Test once in the desktop simulator

When access is off, Test once uses the existing W19 consent, signature and local probe for one operation and clears its new permission in a finally block. The worker consumes the inventory revision before the attempt. A repeated command cannot reuse it. Existing permissions stay separate. Allow and Remove still manage persistent consent for this worker session. Status, counter and read-only preview use only synthetic devices. No real enrollment or network action is implied.
