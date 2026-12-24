# W09 local schedule evaluator

Run `node --test acceptance/W09.test.mjs` on Node 26.12.1. Use an isolated synthetic owner. The W05 host supplies the current authenticated controller check, clock, readiness sample, fixed workspace, device, epoch, a persistent 32-byte secret and the separate W46 anchor. Keep the handles, secret and profile paths out of renderer requests.

1. Preview `occurrence(rule)` using an ISO civil date, local hour and minute and IANA zone. A fold resolves to its first instant. A gap returns null. Recurring gaps are recorded and skipped. One-off gaps need another selection.
2. Call `prepare(rule)` with revision 1 or the next revision. The owner stores disabled work and returns an authenticated acknowledgement. Missing reply leaves a warning. Use `warningPlan(proof)` on the controller for generic independent reminders. Show notification risk before approval.
3. On explicit approval call `commit(proof, activationId)`. Reuse that ID for retries. Resolve a lost reply with `status(id)` before replacing the rule. The panel can read `list()` without clearing the uncertainty. Repeat an unchanged pending preparation to replace a lost or expired proof. A lock preserves one occurrence's date, instant, window and reason through series edits. Later occurrences follow the new rule.
4. Call `poll()` every 30 seconds while awake, at the scheduled checks and on resume. The evaluator coalesces observed readiness intervals in `coverage()`. A stale or unavailable owner defers a due slot. A closed window records a miss. Each returned local offer has a durable schedule ID, civil date and ordinal. Offers are status events only. They never purchase, dispatch, transfer, wake a device or attest to delivery. Live execution still requires a separate decision and permit.
5. For downgrade call `pause(id)` on each schedule, retain the journal, key and independent head, then close the handle. Never restore the head from the schedule backup. A partial commit, stale copy, wrong key or epoch mismatch requires forward reconciliation.

Rejected operations still publish the highest observed time against the independent head. A failed publication fences the local copy across reopen. The owner must reconcile before resuming.

## Copy first and source trace

The unit pins follow SOURCE-LOCK.csv and [source recovery](../../docs/zebot/execution/SOURCE-RECOVERY.md).

| Unit | Exact source | Treatment |
| --- | --- | --- |
| C76 | TheHalfmoon/Zain dac15f2df131f5e6c1074fd84d999c76ee749e29 apps/server/src/scheduledTasks/Schedule.ts blob 6726c8ebfbf0cf643d2fe12c6ca1e2247f7ba2ad | Adapted the existing W02 extraction [schedule.ts](../../labs/owner-spike/schedule.ts), blob def673dda68bf7bb189c13d2947bd8dfc01f3de1. Kept parseTimeOfDay and civil candidate iteration. Replaced implicit timezone and fixed missed grace with explicit round-trip resolution and exclusive window close. See [inherited T3 Code notice](../../labs/owner-spike/notices/T3-Code-LICENSE.txt). |
| C26 | TheHalfmoon/addat 0b4aef79e66d0433f2479ca5dbef3eeea121d561 core/contract/lease.go blob df2e392f4503daa8d62cbc0c757c3b245ca9ede6 | Adapted W46 LeaseWindow monotonic observation and strict deadline checks from packages/fencing/index.ts blob f0dcc49b9d22737bc9083b9fdb69a4956e57ac19. Used W46 Anchor directly and adapted W12 commit ordering from packages/memory/index.ts blob 40eaaa8ae050815cd5acd61810c664e1596ae0be. |
| O04 | andrewyng/openworker 5cc16c23c8dd9f196f26d341b825fac956fc9e7a surfaces/gui/src/components/ScheduledView.tsx blob ff6d7161db1b7e84b51f091ab9dd9a73a682cb27 | Verified pinned raw bytes. Adapted the time/frequency and task list/detail interaction for a local panel. No React, cron conversion or source text imported. |
| C13 | Zain at the C76 revision, apps/server/src/scheduledTasks/ScheduledTaskService.ts blob a0f43805429beff863f446d33de735a6e0471349 | Reference only for listDueTasks and nextRunAfterRun. |
| C18 | TheHalfmoon/Orcel de38c940dab9c067828168f4408f14f3dda63654 crates/orcel-jobs/src/lib.rs blob 3abf0ce2a627941716053beeb9ecabf8129210b8 | Reference only for uncertain outbox results. |
| C68 | nanocoai/nanoclaw e0a2a3d3e0e3e6e1d135bf69113fd67a7cd66168 src/modules/scheduling/recurrence.ts blob 60a817863da3231078d2a1bb46259f87e0a674a8 | Reference only for recurrence sweep and stable series identity. |

The recurrence donors alone cannot prove acknowledgement or exclude a restored owner. The integration adds two-phase arming, authenticated lookup, stable slot history, revisions and coverage. Local HMAC acknowledgement assumes a trusted owner. Production peer signatures, protected storage, OS notification delivery, hardware sleep and power trials, explicit cross-device transfer, hosted operation and full P2 qualification remain outside this fixture. A single timing sample is diagnostic only.
