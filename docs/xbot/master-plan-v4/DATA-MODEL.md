# Storage contract

Extend the existing W05 SQLite transaction and W03 schema registry. Keep W12 protected content in its qualified storage domain. All child keys include workspace ID and stable entity ID. Versioned rows are immutable. Organization and provider subject identifiers never double as display names.

|Entity and unique key after workspace|Fields and invariants|
|---|---|
|Principal, Device, Membership · ID + generation|Role, public identity reference, consent, last verified, platform capabilities, revoke sequence. No bearer values.|
|Agent · agentId + version|Template origin, editable persona reference, role, language, voice, memory scope, policy, budget, allowed children, schedule and archived flag.|
|Connection · connectionId + generation|Kind, owner subject, tenant, service, official origin, scopes, credential slot, expiry, health, revoke marker. Native vault resolves the slot on the bound device only.|
|Grant · grantId + generation|Connection, audience agent, allowed operation IDs, resource bounds, purpose, time, limits, issuer. Intersection only.|
|ModelProfile · profileId + version|Provider instance, endpoint, connection generation, model ID, revision/digest, capability proof, price snapshot, locality, probe expiry.|
|Binding · agentId + stage + priority + version|Profile, grant, fallback envelope. At most one primary per stage. Override keyed by run and revision.|
|Room, Member, Post · roomId + sequence|Membership snapshot, audience, speaker, model receipt, parent post, body handle, deletion marker. Index by recipient and sequence.|
|Run, Node, Dependency · runId + revision + nodeId|Protected fields, consumed input versions, route snapshot, device lease, finite graph, state, deadline, parent scope.|
|Round, Claim, Challenge · runId + revision + round + seat|Sealed submission handle, permitted summaries, evidence spans, dissent and confidence. One accepted submission per seat and round.|
|Reservation, Effect, Receipt · operationId|Parent holds, units, currency, price version, idempotency digest, outbox phase, outcome proof, settlement. Unique effect key across restarts.|
|Fact, Artifact, Span · id + version|Encrypted payload handle, provenance, audience, retention, erasure generation, offsets and derivative references.|
|BrowserWorkspace, Tab · partitionId + tabId|Navigation generation, authorized origin, lease, visibility and permitted restore metadata. Private sessions never enter durable history.|
|Schedule, Checkpoint · id + revision|Selected host, timezone, recurrence, missed-run policy, epoch, latest acknowledged sequence.|
|WalletInstrument · sandboxRef|Masked label, provider, region, scope and limits. No primary account numbers or security codes.|

Write new rows with foreign keys and compare-and-swap on workspace revision. Index runnable nodes by workspace, status and due time, grants by subject and generation, derived artifacts by source version. Keep tombstones until all eligible replicas and restore paths can enforce erasure. Event records reference deletable content separately. Never claim removal from third-party backups without confirmation. Rebuild projections by sequence and refuse a snapshot behind the independent W46 witness.
