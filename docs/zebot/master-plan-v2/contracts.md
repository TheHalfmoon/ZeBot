# Owner, state and protocol · W03–05, W09, W32, W46

## Wire contract

Use JSON UTF-8, four-byte unsigned big-endian length on a current-user-only Windows named pipe or Unix socket (0700 parent, 0600 socket, peer credentials). No public port. Bind OS account plus paired application key and unlocked profile. Same-user apps alone lack authority. One-use 128-bit pairing nonce via visible QR, both parties compare names and short code and confirm locally within 2 minutes. Pin device public keys in OS-protected storage, rotate by re-pairing and bump epoch on revocation. Remote controllers opt in to mutual TLS 1.3 over a private route with length framing inside, no automatic relay. Use OS-keystore signatures over handshake challenge, peer identities and negotiated version. Authorize each message from the authenticated session. Idle timeout 15 minutes for interactive decisions, fresh OS presence for money, new grants, shares, pairing and export. Scheduled service uses a separate narrowly provisioned identity. Deny if keys are locked.

Hello exchanges supported major/minor pairs, required features, maxFrame and last cursor. Choose highest common compatible version, pin until reconnect. Current major 1 minor 0. Previous readers are future compatibility fixtures, including simulated older fields. Unknown required fields or major, duplicate JSON keys, invalid UTF-8, ambiguous identifiers and overflows fail before side effects. Optional extensions live under ext, preserve byte-equivalent canonical values through upgrades or refuse mutation. Cap frame at 1 MiB, nesting at 32, list at 500, outstanding calls at 32 per session. Stream large blobs through scoped read handles in 64 KiB chunks with total size, content type and SHA-256 verified at close. Deny absolute paths, links outside scope and handle reuse across workspaces. Resolve at open, check file identity at use.

Every command carries v, kind, commandId, workspace, expectedEpoch, expectedRev, expiresAt, traceId and body. IDs are opaque case-sensitive ASCII [A-Za-z0-9_-] of 1–128 bytes, generated with 128 bits randomness for new public handles. Sequences, revisions, money minor units and epochs are bounded nonnegative signed-64 integers encoded as canonical decimal strings. UTC RFC3339 milliseconds, start inclusive and end exclusive. SHA-256 lowercase hex over RFC8785 canonical JSON containing kind, scope and body including immutable artifact digests. Server derives principal, channel and owner from verified session. Original event identity survives transport retries. Reject future clock skew over 2 seconds for remote writes. Require trusted clock interval inside authorized window with monotonic local deadline.

| kind | Additional body fields | Reply after commit |
|---|---|---|
| Submit | originalId, locale, thread, botVersion, textRef, attachments[], inputDigest | run, revision, seq, state or same prior run |
| Inspect / Subscribe | run, afterSeq, limit, projection | events plus next cursor or filtered snapshot, seq, owner, age, actions |
| Propose / Correct | run, step, actionRef, target, account, schemaHash, budget, priorEffect | decision, actionHash, new revision, expiry or blocked predecessor |
| Decide | decision, actionHash, grantVersion, allow or deny, presenceRef | accepted revision, effect or refusal with current revision |
| Pause / Resume / Stop / TakeOver | run, reason, controller | stop generation, inhibited targets, sent and unresolved list |
| PrepareArm / CommitArm / ArmStatus / Transfer | schedule, zone, recurrence, window, missedPolicy, destinationKey, checkpointSeq, consentRefs | pending, signed fence proof or active epoch and next occurrence |
| Claim / Consume | effect, executorKey, seat, generation, grantVersion, actionHash | short one-use dispatch ticket or refusal |
| Receipt / Lookup / Verify | effect, attempt, peer, account, observedHash, evidenceRef, disposition | received, proven absent, unresolved or verified with next seq |
| Revoke / Erase | object, scope, expectedVersion | denial epoch or tombstone, pending replicas |
| Bind / Probe | peer, protocol, subject, scopes[], fingerprint | versioned capability snapshot, freshness, blocked reasons |

Read operations allow null expectedRev and body fields that denote a result belong only on the submitting side of Receipt or Verify. Stop, Revoke and TakeOver are monotone operations and ignore stale revision on the current epoch after authentication. Other mutations require exact revision except new Submit at revision zero. Repeated identical commands return the committed reply after rechecking read permission. Never replay tickets. Reply fields are v, commandId, seq, revision, state, result or error {code, retryAfterMs, recovery, currentRev}. Codes DENIED, STALE, CONFLICT, EXPIRED, UNSUPPORTED, BUSY, UNAVAILABLE, UNKNOWN, INVALID. Only safe reads retry transient errors with capped backoff. No error includes another principal's identifiers.

Events use {workspace, seq, eventId, run, revision, epoch, type, actorRef, at, causeId, payloadRef, digest}. Types include Accepted, ProposalChanged, DecisionRecorded, Reserved, Dispatched, Progress, ReceiptObserved, Verified, Held, Stopped, Missed, Transferred, Tombstoned. Apply strictly by seq. Duplicates with identical digest drop, mismatch quarantines, gaps force Inspect. Use per-view redacted cursors with opaque gap markers for hidden ranges. Slow subscribers receive a reset after 256 pending messages. Recheck sharing on every delivery. Persist progress at phase changes and coalesce intermediate updates at 4 Hz.

## Physical model

One encrypted SQLite database per workspace in OS application data. Use a supported SQLCipher build through a pinned SQLite driver, verify encrypted WAL and backup in W01/W02 before personal input. Node built-in SQLite is limited to disposable synthetic trials. Use WAL, synchronous FULL, foreign keys on, bounded busy wait 250 ms and one writer queue with BEGIN IMMEDIATE. No network filesystems. A process lock plus compare-and-swap epoch prevents concurrent local writers. One owner routes all durable mutations. This schema is normative for v1 of the protocol. Parentheses denote columns, first field primary unless a composite key is shown. U denotes unique. Use TEXT for IDs and enums, INTEGER for times in UTC milliseconds, counters and amounts, BLOB for encrypted references or encoded payloads. Require non-null except optional evidence, completion or parent fields. Foreign keys stay within this database and point to the named entity. Do not cascade-delete receipts.

~~~text
workspace(id, ownerKey, epoch, seq, fence, schemaVersion, keyVersion, stopGeneration)
member(subject, role, keyRef, authEpoch, revokedAt)
device(id, keyHash U, binding, seat, platform, epoch, consent, lastSeen, state)
bot(id, version, parent, profile, personaRef, permissionSet, state) PK(id,version)
profile(id, provider, model, endpoint, capabilities, secretRef, fallbackSet, revision)
thread(id, subject, acl, lastSeq)
message(id, thread, run, author, locale, contentRef, revision, supersedes)
run(id, thread, bot, botVersion, principal, parent, rev, epoch, stopGen, state, deadline)
command(id, principal, digest, replyRef, seq) PK(principal,id)
inbox(principal, channel, originalId, digest, run) PK(principal,channel,originalId)
event(seq, id U, run, rev, kind, cause, at, payloadRef, hash, prevHash)
decision(id, run, step, rev, actionHash, epoch, expires, state, approver) U(run,step,rev)
grantRow(id, subject, scopeRef, version, device, expires, revokedAt)
effect(id, run, step, rev, businessKey, executor, generation, actionHash, grantRef, state) U(run,step,rev)
outbox(effect, due, claimUntil, attempt, priority, stopGen)
receipt(effect, attempt, source, receiptRef, digest, disposition) PK(effect,attempt,source)
verification(effect, reader, expectedHash, observedHash, state, evidenceRef) PK(effect,reader)
seatLock(resource, effect, generation, deadline)
schedule(id, ownerKey, zone, wallRule, start, end, missedPolicy, next, grantRef, epoch, state)
occurrence(schedule, slot, run, state) PK(schedule,slot)
handover(epoch, fromKey, toKey, seq, checkpointHash, proofRef, phase)
connection(id, issuer, subject, scopeHash, schemaHash, keyRef, version, state)
operation(connection, version, opKey, schemaRef, risk, verifier) PK(connection,version,opKey)
artifact(id, revision, digest, mediaType, acl, blobRef) PK(id,revision)
fact(id, namespace, subject, source, itemKey, validFrom, validTo, acl, supersedes)
tombstone(object, version, seq, reason) PK(object,version)
workflow(id, version, graphRef, grants, state) PK(id,version)
trial(id, candidateHash, evaluatorHash, datasetHash, seed, cost, reportRef)
budget(id, scope, period, currency, cap, held, spent)
reservation(effect, budget, amount, status) PK(effect,budget)
card(id, alias, issuer, instrumentRef, tokenRef, capRef, currency, state) U(issuer,instrumentRef)
mandate(id, card, bot, run, termsHash, maxTotal, end, state)
purchase(intent U, mandate, offer, effect U, issuerRef, orderRef, state)
posting(id, intent, issuer, externalEvent, kind, amount, currency, evidenceRef) U(issuer,externalEvent)
notification(id, recipient, cause, class, deliveredAt) U(recipient,cause,class)
derived(source, output, version, scope) PK(source,output,version)
replica(id, keyHash, acknowledgedDeletionSeq, leaseEnd, state)
purge(object, replica, deletionSeq, phase) PK(object,replica,deletionSeq)
arming(schedule, rev, preparationHash, prepareUntil, activationId U, status) PK(schedule,rev)
~~~

Index due and state, thread and seq, namespace and validity, subject and version, effect and attempt. Add partial unique active businessKey covering reserved, sent, held and settled for non-repeatable effects. Maintain a permanent consumed-key record for settled purchases even after refund. Quotas and spend arithmetic reject overflow, negative deltas outside authorized reversals and currency mismatch. Encrypt blobs with separate object keys, write temporary, flush and atomically rename before linking a digest. Discard unlinked encrypted objects after safe grace and reconciliation. No raw content in the append log. Index facts in rebuildable encrypted scope-specific FTS5 tables.

## Linearization and failure recovery

~~~mermaid
sequenceDiagram
  participant C as Controllers
  participant O as Owner
  participant X as Executor
  participant V as Reader
  C->>O: Decide with revision, digest, epoch
  O->>O: One transaction for decision, hold, event, outbox
  O-->>C: One winner or stale
  X->>O: Claim then consume once
  O->>O: Recheck and durably mark sent
  O-->>X: Bound single-use permit
  X->>X: Local denial checks and durable attempt marker
  X->>O: Receipt or silence
  O->>V: Independent lookup by business key
  V-->>O: Expected result, proven absence or unknown
  O-->>C: Verified evidence or recovery hold
~~~

1. Deduplicate by principal, channel and originalId before model calls. Identical retry returns the run. Different digest conflicts. Two deliberate requests with the same text are distinct. Each plan revision invalidates the old proposal. Bind digest to exact purpose, bot, target, origin, account, schema, input version, budget, device epoch and window. Grants progress proposed → active → consumed, expired or revoked. Intersect membership, user, task, delegation chain, tool, endpoint and OS scope. Denial anywhere wins.
2. One transaction compares the pending decision, owner epoch, current authorization, expiry, parent stop generation and all budget rows in stable ID order. Reserve worst-case shared cost, transition one row, append event and outbox or abort all. Use deterministic effect ID from workspace, run, logical step and revision. Allocate a distinct attempt. Use a stable business key across offer and revision changes. Refuse a successor while the predecessor can settle. No SQL transaction spans a remote call.
3. Claim for 10 s using monotonically increasing generation and sorted resource locks. Expired unsent claims may be reclaimed. Consume rechecks every guard, stamps sent and authorizes a single authenticated executor for at most 2 s, bounded by grant expiry. Never reissue on lost response. Executor validates current channel, local revoke and seat, persists consumed ID before acting, checks focus and deadline again. A disconnect or physical interrupt inhibits subsequent input locally. An effect already past consume is potentially irrevocable. Show stop pending until executor acknowledgement or ticket expiry, then list uncertain outcomes separately. Revocation bars further consumes, including descendants.
4. State path accepted → planning → awaiting decision → queued → running → checking → verified. Branches paused, denied, expired, failed, cancelled and held. Pause drains to a checkpoint. Resume rebinds all guards. Stop removes unsent work, releases only proven unused reservations and bumps generation. Sent with no receipt enters held even after lease expiry. Late authenticated evidence may settle a held or cancelled run without reopening work. Independent verification uses a different read path and actual postcondition. A provider success flag or model text cannot verify itself. Reconcile on startup and after 5 s, 30 s and 5 min, then surface manual review. Require authoritative final absence including rejection of late prior requests before any new approved attempt. Without this guarantee keep the hold. Compensation has its own decision, effect and verification.
5. Limit 256 ready runs per workspace, four active bots, two devices initially, one mutator per target, 16 outstanding adapter requests, 256 MiB workspace staging before admission check. Reserve space for cancel and journal recovery. Apply backpressure before acceptance and return BUSY. If storage fails after consume stop all new dispatch, retain executor evidence and reconcile against external state before unlocking. Priority order is stop, revoke, decision, interactive work, schedule, indexing. Give due work one slot after eight interactive jobs unless inhibited.

## Scheduled ownership and restoration

The selected laptop or personal server must be the workspace owner. Changing hosts is a visible transfer of that workspace. Offer a separate workspace for a different owner. PrepareArm persists a disabled schedule at the selected owner. Obtain its signed acknowledgement over ID, revision, epoch, rule, timezone, power settings, permissions, cost, credentials and last heartbeat. Preparation expires after 120 s or window close. No proof received means warn and defer with zero activation. CommitArm must return that proof and a unique activation ID from the authenticated approving controller. Only a valid commit changes the row to active atomically. Lost commit reply means “Arming unconfirmed, may run”. Block replacement and transfer while ArmStatus by original ID is unresolved. An unreachable controller cannot promise deferral after commit. A failed owner preflight still prevents dispatch. Check at creation, 30 and 5 minutes ahead where possible, and just before dispatch. Sample every 30 s while armed, stale after 90 s. A controller pre-schedules a generic OS notification on preparation acknowledgement, refreshing on signed proof even when its app may suspend. Show denied or delayed notification risk before commit and offer a second enrolled controller. No promised alert delivery while all clients sleep. Warn immediately on missing acknowledgement, stale status, unavailable keys or predicted sleep. Defer until a fresh acknowledgement inside the window. If all devices are off, no execution or delivery is possible. Show the missed window on reconnect. Default skip after close. Read-only catch-up needs an explicit new window. Never extend a financial mandate.

Persist slot as stable schedule ID plus original civil date and occurrence ordinal. Resolve a fold once at the first instant and show it. Skip nonexistent times with explanation. Carry consumed slots across zone edits, apply edits only to future slots and invalidate changed authority. At restart recompute due rows from durable slots and check clock uncertainty before consumption.

Transfer protocol requires both endpoints and explicit consent. Freeze dispatch, drain permits, copy a signed checkpoint including holds, tombstones, slot keys and sequence to a passive destination. Require destination acknowledgement of the exact digest. Under the exclusive mutation barrier compare the final sequence, deletion floor, grants, pending holds and witness to that acknowledged digest. On any change including revoke, erasure or late receipt, invalidate the passive copy and restart checkpointing. Keep the barrier through irrevocable release. Redirect subsequent commands to the successor without acknowledging a local mutation. Old owner persists a non-reversible fence in OS-protected non-backup state before signing a unique release to that destination at epoch + 1. Destination activates only after recording the release, acquiring a local lock, rotating grants and rebinding peers to the higher epoch. Keep source retired even if final acknowledgement is lost. Resume only that transfer by proof lookup. Before release abort requires verified passive invalidation. Missing old endpoint means deferred, never promote by timeout.

W46 requires a rollback-resistant non-exportable device identity and monotonic authority witness outside the restore set for autonomous writes. Store highest epoch, consumed watermark, pending holds, deletion floor and an authority sequence plus canonical authority-state digest in authenticated protected state. Cover grants, stop generations, revisions, pending permits, instruments, owner binding and schedule status. For every narrowing including Stop, Pause, takeover, correction, disable, freeze and scope loss, write a pending protected transition, commit matching database sequence and digest, then finalize protected state before acknowledgement. An immediate local inhibit is never delayed. On boot, transfer and just before each consume compare both stores and recompute the digest. A missing, pending or mismatched record denies dispatch until forward reconciliation even within the same epoch and time window. Keep autonomous effects disabled where that witness is unavailable. Journal a pending witness transition before each consume, erasure, revoke or release, confirm durable watermark before any external action or acknowledgement. Ambiguous witness, cloned key, snapshot rewind, lost device or missing proof forces read-only quarantine. A keychain alone cannot prove freshness after whole-machine rollback. Where protected counters are unavailable use a separately paired personal witness online for those actions or disable autonomous external writes. Keep offline local reporting usable. Never elect a new owner from a backup alone.

For every summary, projection, notification, index and export preview persist source-to-output links before making it visible. Commit tombstone, authorization floor and purge jobs for every derivative and registered replica atomically. Deny stale reads immediately, retry purge jobs across restarts, require signed deletion acknowledgement through current sequence before any replica resync and retire revoked keys. Fail closed on missing lineage. Erasure also invalidates pending summaries derived from the old version.

Backup uses encrypted consistent SQLite export, blob inventory, schema manifest and user-held recovery secret, excluding credentials, active keys and grants. Restore quarantined. Compare witness, require current deletion log, apply erasure before indexing, reconcile every send and hold after checkpoint, reauthenticate accounts and renew authority. If later records cannot be recovered, prevent effects and access to potentially deleted content. No stale snapshot may lower a fence. Test cuts before and after each durable marker, clock reversal, lost acknowledgement and old boot.
