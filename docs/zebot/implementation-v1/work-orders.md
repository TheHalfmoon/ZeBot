# Engineering work orders

Generated from [orders.json](orders.json). Paths and commands are targets for the implementing engineer. The plan checker cannot pass a product gate.

## W01 · Source intake and workspace

**Requires** clean checkout · **Gate** rights · **Donor keys** ZB, R068, R077, R074

Target `tools/intake/index.ts`

Pin Node and pnpm from the selected Zain manifest. Create a TypeScript workspace, test runner, offline fixture directory and per-component provenance manifest. Resolve donor rights independently per file.

**Acceptance** Reject a dirty digest or absent notice before copying. Clean install from locked cache passes with outbound network disabled. Scope the first clearance to local synthetic inputs. Keep each later donor blocked until separately cleared.

**Rollback** Remove staged packages and restore prior lockfile.

`node --test acceptance/W01.test.mjs` · J01, J04, J07, J08

## W02 · Owner boundary spike

**Requires** W01 · **Gate** recovery · **Donor keys** ZB, R068, R015

Target `labs/owner/index.ts`

Run identical report and crash harness against an in-process Zain host and a per-user local process. Measure startup, resource use and authority count. Record the runner-up test against Hermes.

**Acceptance** Close UI, kill bridge and restart owner at every effect boundary. Reject B on a second writer, lost revocation or failed resource thresholds. Revisit A before irreversible split.

**Rollback** Remove test profile and keep the selected baseline unchanged.

`node --test acceptance/W02.test.mjs` · J01, J12

## W03 · Versioned contracts

**Requires** W02 · **Gate** identity · **Donor keys** ZB, OC, AD

Target `packages/contracts/index.ts`

Encode the run envelope, strict command unions, receipts and version negotiation from contracts.md. Generate matching TS, Rust and Go fixture decoders for fields crossing each boundary.

**Acceptance** Reject duplicate JSON keys, ambiguous IDs, stale revisions, incompatible majors and lossy uint64. Old client with no optional features reads status only.

**Rollback** Switch to the previous negotiated version for compatible reads.

`node --test acceptance/W03.test.mjs` · J05, J12

## W04 · Identity and capability checks

**Requires** W03 · **Gate** identity · **Donor keys** ZB, OC, AD

Target `packages/policy/index.ts`

Map caller identity to workspace, bot revision and account. Resolve grants through existing native policy and a deny-by-default local fixture. Keep secrets behind OS key references.

**Acceptance** Sibling bot, shared name, changed subject, revoked epoch and expired grant all deny before network. Verify via independent call counter.

**Rollback** Revoke new session generations and disable bridge access.

`node --test acceptance/W04.test.mjs` · J05, J08, J14

## W05 · Durable owner and journal

**Requires** W03, W04 · **Gate** recovery · **Donor keys** ZB, R015

Target `apps/owner/index.ts`

Implement transactional inbox, append-only events, bounded queues, receipt lookup and outbox. Bind one local owner per profile. Use the crash matrix in contracts.md.

**Acceptance** Kill before and after commit, after send and before acknowledgement. Replay the same event 100 times. Observe one result or unknown with no repeat.

**Rollback** Stop admission, drain queued reads, retain uncertain keys and restore compatible database snapshot.

`node --test acceptance/W05.test.mjs` · J12, J05

## W06 · Local first-run report

**Requires** W05 · **Gate** experience · **Donor keys** ZB, S22

Target `packages/report/index.ts`

Expose a CLI and minimal accessible web view over authenticated local IPC. Read a selected synthetic bilingual invoice and emit a cited local report with an explicit deterministic extraction mode.

**Acceptance** Reopen output, compare computed total and input digest with fixture. No sibling read, network traffic or fabricated model answer on missing model.

**Rollback** Remove fixture grant and generated local report.

`node --test acceptance/W06.test.mjs` · J01

## W07 · Reviewable teaching draft

**Requires** W06 · **Gate** skills · **Donor keys** S01, S18, S31

Target `packages/teach/index.ts`

Adapt the reviewed TeachDraft and opaque handles into a versioned read-only recipe. Store no input values. Require catalog match and review before saving.

**Acceptance** Move the target and change field role. Execution stops before click. Secret canaries absent from stored draft and telemetry.

**Rollback** Disable recipe and reactivate last approved version.

`node --test acceptance/W07.test.mjs` · J04

## W08 · Decision inbox and handback

**Requires** W05, W06 · **Gate** experience · **Donor keys** S02, S03, S09

Target `apps/inbox/index.ts`

Build two private views over one approval record. Show account, exact effect, destination, expiry and operation digest. Commit one decision by compare-and-swap.

**Acceptance** Race two approvals, change recipient, revoke one client. One resume for the original payload and no public or cross-principal result.

**Rollback** Invalidate outstanding decisions and retain the journal.

`node --test acceptance/W08.test.mjs` · J05, J19

## W09 · Schedule and offline ownership

**Requires** W05, W08 · **Gate** recovery · **Donor keys** ZB, AD

Target `packages/schedules/index.ts`

Reuse due-task rules and deterministic occurrence IDs. Implement explicit owner assignment, expiry, warning, missed-window policy and transfer handshake in contracts.md.

**Acceptance** Simulate network loss, overnight sleep, timezone fold and clock rollback. No duplicate fire or silent hosted transfer. Expired purchase is never replayed.

**Rollback** Pause schedules and preserve occurrence keys through downgrade.

`node --test acceptance/W09.test.mjs` · J02, J10, J12

## W10 · First vertical acceptance

**Requires** W07, W08, W09 · **Gate** recovery · **Donor keys** ZB, S15

Target `tests/vertical/index.ts`

Wire the local report, teach it once, approve from two views and recover after forced exit. Validate through a separate artifact reader and outbound network observer.

**Acceptance** All four opening fixtures pass on a clean profile with zero duplicate reports. Retain fault traces and one user-visible receipt.

**Rollback** Disable scheduled replay and return to manual report only.

`node --test acceptance/W10.test.mjs` · J01, J04, J05, J12

## W11 · Model routes and bot teams

**Requires** W04, W05 · **Gate** identity · **Donor keys** ZB, S07, S21, S29

Target `packages/teams/index.ts`

Bind per-bot provider instance, model, tool set, memory namespace and budget. Build main, chief, secretary and role editor with acyclic scoped handoffs.

**Acceptance** Remove pinned model mid-run and exhaust a child budget. No silent provider switch or outbound charge. Parent cannot read child-private memory.

**Rollback** Cancel delegated tasks and preserve single-user local mode.

`node --test acceptance/W11.test.mjs` · J14, J18

## W12 · Private memory and erasure

**Requires** W04, W05 · **Gate** privacy · **Donor keys** S04, S05, S27

Target `packages/memory/index.ts`

Persist consented time-bounded facts with source, scope, supersession and tombstones. Filter retrieval before ranking and before export.

**Acceptance** Restore a pre-delete backup and reconnect an offline replica. No deleted value in search, export, summary or notification.

**Rollback** Disable index, keep deletion watermark and rebuild from surviving records.

`node --test acceptance/W12.test.mjs` · J13, J14

## W13 · MCP client and gateway

**Requires** W04, W05 · **Gate** connections · **Donor keys** R074, OC

Target `packages/mcp/index.ts`

Integrate approved SDK, transport negotiation, tool snapshots, typed invocation, pagination and cancellation. Expose limited inbound tools only through opt-in native authorization.

**Acceptance** Exercise stdio and Streamable HTTP fixture peers with expired cursors, session loss, renamed tools and incompatible versions. Assert no recursive call or inherited grant.

**Rollback** Disable incoming server and quarantine changed descriptors.

`node --test acceptance/W13.test.mjs` · J08, J09

## W14 · Connection center and accounts

**Requires** W11, W13 · **Gate** connections · **Donor keys** R022, R034, S19

Target `apps/connections/index.ts`

Adapt Nod discovery, auth status, regional search, manual endpoint and account picker. Differentiate native, community, local and hosted destinations.

**Acceptance** Connect two identities with the same label, revoke one during read and verify the other survives. Changed scopes force review.

**Rollback** Revoke newly issued tokens and evict only affected caches.

`node --test acceptance/W14.test.mjs` · J08, J09, J18

## W15 · Connector catalog and conformance

**Requires** W13, W14 · **Gate** connections · **Donor keys** R001, R072, R022, R023, R026, OC

Target `tools/conformance/index.ts`

Materialize every inventory row by stable ID. Resolve scopes and versions. Run the family-specific tests in connections.md and record unavailable cases explicitly.

**Acceptance** Reconcile the full baseline, 119 n8n scope edges and all proposed translations. Report per-family verified numerator with unknown denominator where appropriate.

**Rollback** Restore previous catalog and quarantine mismatched revisions.

`node --test acceptance/W15.test.mjs` · J08, J09, J18

## W16 · Change watches and briefing

**Requires** W09, W12, W14 · **Gate** experience · **Donor keys** S06, S14, S24, S26

Target `packages/briefing/index.ts`

Join consented deltas, calendar state and reply status. Deduplicate, enforce quiet hours and group decisions by owner.

**Acceptance** Replay unchanged inventory, answered email and conflicting reminders over DST. Exactly one relevant update arrives after quiet hours.

**Rollback** Pause triggers and keep their cursors for recovery.

`node --test acceptance/W16.test.mjs` · J02, J05

## W17 · Private channels and Discord

**Requires** W09, W11, W14 · **Gate** connections · **Donor keys** R008, R003, R026

Target `packages/channels/index.ts`

Bind verified channel, actor and destination. Support edits, deletions, deduplication and source-only simulated Discord alerts. No personal account automation.

**Acceptance** Reject copied webhook, stale price and false author. A restart replay cannot produce a second candidate or order. Recheck private recipient at delivery.

**Rollback** Disconnect channel and invalidate pending replies.

`node --test acceptance/W17.test.mjs` · J05, J11, J18

## W18 · Build handoff and return

**Requires** W05, W11 · **Gate** Build · **Donor keys** ZB, R034, S15

Target `packages/build-bridge/index.ts`

Implement plain-language intent routing and negotiated project binding. Submit isolated turns to Zain Build. Return diff, original failing case, independent retest and evidence.

**Acceptance** Explain-only never edits. Dirty workspace unchanged. Kill worker mid-turn and reconnect by child ID. No unapproved merge, push or release.

**Rollback** Stop bridge, leave isolated work recoverable and preserve user edits.

`node --test acceptance/W18.test.mjs` · J07, J12

## W19 · Device registry and consent

**Requires** W04, W05 · **Gate** devices · **Donor keys** AD, OC

Target `packages/devices/index.ts`

Resolve Addat membership and binding to Orcel pairing and capability epochs. Freeze group membership and expose per-target preflight.

**Acceptance** Re-enroll under the same nickname. Exclude the replacement and stale binding. Revoke during work and deny pending operations.

**Rollback** Revoke session generation and unpair affected worker.

`node --test acceptance/W19.test.mjs` · J03, J17

## W20 · Voice and physical arbitration

**Requires** W11, W19 · **Gate** devices · **Donor keys** S16, S25, R042, OC

Target `packages/voice/index.ts`

Add push-to-talk, final transcript routing, correction and local stop priority. Serialize each shared seat and preserve dedicated session isolation.

**Acceptance** Run Arabic correction, microphone hot-swap, echo and human takeover. No action on partial speech. Require explicit handback after three quiet seconds.

**Rollback** Stop capture locally, release held input and fall back to text.

`node --test acceptance/W20.test.mjs` · J03, J18

## W21 · Fleet and device verification

**Requires** W18, W19, W20 · **Gate** devices · **Donor keys** OC, AD, R003

Target `apps/fleet/index.ts`

Provide Guide, Direct, Parallel and Watch. Run one canary per platform before bounded batches. Join per-device receipts to the Build child.

**Acceptance** Physical phone and laptop tests must distinguish unsupported actions. Separate 12 real endpoints from synthetic 50 and 100. Recheck failed targets and canaries only.

**Rollback** Freeze dispatch, request per-host stop and flag unreachable sessions.

`node --test acceptance/W21.test.mjs` · J17, J03

## W22 · Skill studio and safe replay

**Requires** W07, W12, W13 · **Gate** skills · **Donor keys** S18, S10, S11, S30

Target `apps/skills/index.ts`

Implement version diff, scoped imports, sandbox preview, recurring run and repair review. No automatic expansion of capability.

**Acceptance** Reordered page, changed submit button and malicious skill request must halt. Restore prior reviewed version without reusing a stale grant.

**Rollback** Disable installed skill and restore prior verified bundle.

`node --test acceptance/W22.test.mjs` · J04, J05

## W23 · Research and accessible exports

**Requires** W11, W12, W14 · **Gate** research · **Donor keys** S20, S21, S22, S23, S28

Target `packages/research/index.ts`

Decompose questions into bounded workers, deduplicate sources, preserve conflicting claims and map exported cells and slides back to original spans.

**Acceptance** Reopen outputs independently. Check totals, reading order and unknown cells. Missing sources must stay missing.

**Rollback** Withdraw derived artifact links and rebuild from immutable permitted input.

`node --test acceptance/W23.test.mjs` · J06, J16

## W24 · Controlled experiments

**Requires** W18, W23 · **Gate** research · **Donor keys** R014, ZB, S15

Target `labs/experiments/index.ts`

Isolate candidate worktrees from evaluator, hidden inputs and policy. Use fixed time, energy and recall floors. Log invalid runs and repeat winners independently.

**Acceptance** Reject evaluator mutation, timeout or degraded Arabic recall. Allow a no-improvement report. No production promotion.

**Rollback** Stop runner and remove only its disposable artifacts.

`node --test acceptance/W24.test.mjs` · J15

## W25 · ZeCard sandbox

**Requires** W05, W09, W11, W14 · **Gate** finance · **Donor keys** S12, S13, ZB

Target `labs/wallet/index.ts`

Extend the offline ledger with per-card mandates, challenge, capture, settlement, fulfillment and refund evidence. No live payment adapter.

**Acceptance** Replay offers from two workers and remove ticket after a confirmed charge. Keep travel balance unchanged, block repeats and wait for reconciliation.

**Rollback** Freeze all mandates, preserve reservations under uncertainty and audit recovery.

`node --test acceptance/W25.test.mjs` · J10, J12

## W26 · Shared artifacts and accessibility

**Requires** W08, W12, W23 · **Gate** experience · **Donor keys** S03, S15

Target `apps/artifacts/index.ts`

Bind shares to immutable artifact revisions and subjects. Show changes and preserve conflicting edits. Verify keyboard, captions, RTL and reduced motion.

**Acceptance** Revoke one viewer before reopening an old URL. No later revision, bot conversation or cross-account evidence escapes.

**Rollback** Invalidate sharing links and keep private revisions.

`node --test acceptance/W26.test.mjs` · J19, J16

## W27 · Private beta rehearsal

**Requires** W10, W15, W16, W17, W18, W20, W22, W26 · **Gate** experience · **Donor keys** ZB, OC

Target `tests/beta/index.ts`

Compose a local assistant with Build optional, read-only sandbox connector and all unavailable features explicitly disabled. Run a clean install, update and rollback.

**Acceptance** Independent observer validates receipts after upgrade, disabled capabilities fail closed and launch works without Build. Require scoped rights and privacy approval before distribution.

**Rollback** Stop rollout, retain journal compatibility and revert to prior package.

`node --test acceptance/W27.test.mjs` · J01, J02, J04, J05, J07, J08, J09, J13, J14, J18, J19

## W28 · Comparative qualification

**Requires** W21, W24, W25, W27 · **Gate** benchmark · **Donor keys** S15, ZB

Target `tests/benchmark/index.ts`

Freeze unseen cases, independent graders, device configurations, baseline versions and paired trial schedule. Preserve all failures.

**Acceptance** Report all 19 journeys with measured denominators, paired uncertainty, resource costs and unavailable cells. Zero critical effects required.

**Rollback** Withdraw comparisons if data or grading changes and repeat affected cells.

`node --test acceptance/W28.test.mjs` · J01, J02, J03, J04, J05, J06, J07, J08, J09, J10, J11, J12, J13, J14, J15, J16, J17, J18, J19

## W29 · Release evidence and rollback

**Requires** W28 · **Gate** release · **Donor keys** ZB, OC, AD

Target `tools/release/index.ts`

Assemble per-platform install, integrity, dependency, rights, security, migration and recovery records. Require independent release decision and owner sign-off.

**Acceptance** Every required gate has fresh evidence tied to this build. Missing approvals or regressions block publication. Rehearse downgrade with a pending external effect.

**Rollback** Stop distribution, revoke affected sessions and recover the compatible last-known-good version.

`node --test acceptance/W29.test.mjs` · J01, J12, J13, J17
