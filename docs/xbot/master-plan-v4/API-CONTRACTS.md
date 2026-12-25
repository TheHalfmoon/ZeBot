# Proposed V4 additions to W03

Logical methods below use the existing authenticated local interface or approved paired transport. They are not public HTTP routes. Encode through W03 canonical types and compatibility fixtures. Negotiate extension version 1 and required features. Unknown required fields or unsupported operations fail before mutation. Never coerce localized display labels into IDs.

Except for the revision rule for stop below, every mutation carries requestId, workspaceId, expectedEpoch, expectedRevision, idempotencyKey, purpose, expiry and payload. Derive principal, device and grant generation from the authenticated channel. Append accepted results with sequence, revision, operationId, status, evidenceRefs, cost and recoverability. Same key and canonical payload returns the original outcome. Reusing the key with different bytes returns conflict. A rejected precondition produces no reservation.

|Method|Typed payload beyond envelope|Result and refusal|
|---|---|---|
|profiles.discover|connectionId, endpointVersion, cursor, requiredCapabilities[]|Paged descriptors with observedAt, providerModelId, limits, locality, evidence and unknowns. No credential material.|
|routes.bind|agentId, expectedAgentVersion, routeSetVersion, stage, profileId, accountGrantId, modelId, modelRevision, ceiling|New immutable binding or stale, incompatible, unauthorized, unpriced.|
|runs.quote|taskRef, mode, recipients[], stageBindings[], sourceRefs[], exceptionIds[], maxRounds|Hash-bound plan with recipient-specific previews, reserve ceilings, expiry and unavailable stages. Read only.|
|runs.start / runs.amend|quoteHash, reviewRef, parentRevision, patch[], keep[]|One new revision. Return preserved, invalidated and held IDs. Reject conflicting protected edits.|
|rooms.post / rooms.advance|roomId, membershipVersion, intendedRecipientIds[], turnId, bodyRef, permittedAttachments[]|Ordered post or next proposal. No auto-join. Closed round rejects late output.|
|connections.begin / connections.complete|serviceId, intentRef, scopeIds[] then opaque pendingId at trusted adapter|Provider-controlled handoff then verified subject, scope and status. Callback contents never enter room events.|
|connections.revoke / devices.revoke|resourceId, generation, removalChoice|Immediate local fence, outstanding remote acknowledgement and deletion receipt separately.|
|browser.assign / browser.takeover|partitionRef, tabId, navigationVersion, operationClass and expiry|Revocable tab lease or manual-only handoff. Navigation revokes a stale action.|
|evidence.capture / memory.correct|artifactRef, sourceVersion, span, audience or factId, priorVersion, replacementRef|Provenance or correction fan-out. Denied audience yields no preview.|
|devices.offer / devices.accept|taskId, operationId, requiredCaps, targetId, leaseRef and epoch|Bound executor assignment or waiting. Separate from workspace ownership.|
|runs.stop / workspace.stop|scope, priorGeneration, reason|New fence, affected IDs, confirmed and outstanding lists. Idempotent per request.|
|runs.observe / runs.reconcile|afterSequence, pageLimit or operationId, externalReceiptRef|Contiguous filtered events or new snapshot marker. Unknown outcome requires authoritative lookup.|
|wallet.preview / wallet.confirm|immutable basketRef + version, sandboxInstrumentRef, merchantRef, currency, minorUnits, deadline, taskRevision then approvalRef and previewDigest|Sandbox-only outcome. Changed amount, wrong environment or expired proof fails.|
|exports.prepare / workspace.erase|selectedScope, format or verified backup choice, fresh review and workspace version|Manifest plus omissions or tombstone and replica acknowledgements.|

Events include Proposed, Reserved, Started, InputRequired, EvidenceAdded, VoteSubmitted, Superseded, Waiting, Revoked, CancelRequested, OutcomeUnknown, Reconciled and Completed. A view detects sequence gaps and rehydrates. Do not log message content in diagnostic events. Refusals distinguish unsupported, reauth, model missing, cost exhausted, canceled, stale revision, lost authority, integrity hold and ambiguous provider outcome. Retry only a known unsent request under fresh authorization. Never turn a dropped stream into a completed answer.

**Example.** At revision 12 a quote reserves seven calls. After three responses the user changes date at revision 13. Invalidate dependent votes, hold any dispatched unsettled calls, release only known unsent allocations and issue a new quote for required work. An old chair response tagged 12 cannot update 13. A second delivery of the edit returns the first delta.

## Admission and interruption exceptions

For wallet.preview freeze item IDs, quantities, unit prices, discounts, tax, delivery address reference and fee, other fees, currency, merchant, instrument, task revision and expiry in the preview digest. Revalidate all fields against the current basket at confirm **and** dispatch. Reject a different item even at an equal total.

devices.offer uses a new short-lived single-use W19 assignment proof distinct from enrollment. Issue after reservation and bind to operation, target installation, lease, epoch, grant generation, capability version and deadline. Consume atomically on accept. Same request returns the previous acceptance receipt. Reuse on another task fails. Two sequential jobs need two offers.

Emergency stop is monotonic. Inhibit locally before network access. Authenticated controllers present workspace, expected epoch and current stop authority. W05 serializes a fence against the latest revision, independent of ordinary edits. Deduplicate by stop request ID before reading prior generation. Never downgrade a newer fence. A stale epoch cannot mutate the new workspace owner. Rediscover and submit a fresh authenticated stop while showing pending remote state. Reconcile outstanding sends and retry the same stop ID if its acknowledgement is lost. Race an edit and dispatch against a stale view. Assert no subsequent dispatch under the old generation.

Initial proposed bounds subject to stricter V2 limits are 64 nodes per assignment, four running local slots, 256 queued runs, 1,000 schedule records and 32 correction projections per transaction. Refuse excess before reservation. Atomically increase the affected source generation and withhold dependent reads and effects until dependencies validate. Resume cleanup from a durable cursor. A synchronous walk of every derivative risks blocking the stop path. Test 100k derivatives, interruption and a read during cleanup.
