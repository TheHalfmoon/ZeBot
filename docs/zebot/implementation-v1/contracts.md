# Proposed boundary tests

These are fixture contracts for comparing hosts. Freeze wire encoding only after the host experiment. Run both with the same cases.

## Request and state

| Operation | Required fields | Expected result |
|---|---|---|
| Submit | schema major, workspace, principal, channel, original event ID, content digest, language, input handles, deadline | Stable run ID and revision, or conflict on changed content under the same key |
| Inspect | run ID, authorized viewer, last observed sequence | Ordered changes or a replacement snapshot with sequence, owner, freshness and available actions |
| Decide | decision ID, expected revision, normalized action digest, owner epoch, allow or deny, expiry | A single committed transition, or stale with the current revision |
| Stop | run ID, command ID, caller | Durable block on new effects, cancellation acknowledgments per executor, unresolved list |
| Lookup | effect ID, bound adapter, account and target | Confirmed receipt, proven absence or unknown. Only independent readback against expected state can verify success |
| Transfer | schedule ID, old epoch, consenting parties, destination binding, last sequence | Fence old owner, durably import outstanding receipts, activate successor only after acknowledgement |

Authenticate the calling session independently of fields supplied in a message. Reject incompatible major versions and unknown required capabilities. Exercise current and previous versions both ways. An older reader must preserve unfamiliar fields on update or refuse writes.

## Crash boundaries

1. Uniquely index ingress by workspace, principal, channel and original event ID before routing or model calls. Return the stored run on identical retry. Two intentional requests can share text. Do not deduplicate them by text alone.
2. In a local transaction check revision, grant, selected owner, expiry and remaining shared budget. Persist decision, reserve funds or call budget and append an outbox entry. Bind a stable effect ID to run, logical step and revision. Maintain a separate attempt sequence. A correction cannot create a replacement while its predecessor could still settle.
3. Before dispatch recheck revocation, epoch, scope and target at the executor. Block if any authority is stale or unreachable. Persist dispatch intent before crossing the boundary. Use adapter idempotency keys where supported. Never hold a database transaction during network I/O.
4. Persist the receipt and verification record independently. Reconcile uncertain effects by lookup. Without authoritative evidence leave them on hold, even after a reboot. A cancellation cannot undo a completed action. Refunds require separate authority.
5. Enforce monotonic sequence and unique decision transitions under simultaneous controllers. Derive effective authority from the intersection of user, bot, task, connector, account and device scopes. Delegation only narrows permissions. Stop invalidates queued dispatches across delegates.

## Storage and recovery experiments

Use a disposable profile per candidate. Exercise an exclusive writer lock plus durable epoch. A local lock alone cannot fence a second device. Require explicit handover and refusal at the old executor. If disconnected, keep the job paused until fencing can be proven. Store schedules as local wall time, zone, occurrence ID, UTC start and exclusive end. Reject clock uncertainty at deadlines. Use one occurrence key across restarts and time-zone edits.

Before upgrades drain new work, checkpoint sequence and pending effects, take a protected snapshot and test restore in isolation. Apply additive migrations first. Roll back binaries only when the reader understands the latest epoch, tombstones and pending receipts. Otherwise boot read-only and reconcile forward. Never revive spent reservations from backup. Rebuild derived search indexes after erasure and reapply deletion markers before restored memory becomes visible. Keep tokens in the system credential store. Redact request bodies, card numbers and raw screen content from diagnostics.
