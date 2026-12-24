# W16 offline change watches

Run `node --test acceptance/W16.test.mjs` with Node 26.12.1 and disposable synthetic data. The fixture opens no connection, listens to no microphone, and sends no messages or notifications. Only the local viewer receives the result.

## Local viewer

Call `followUpBrief(items, now, language, zone?)` from delta.ts with a W09 follow-up page that the owner already authorized. It returns a localized heading, chronological open task lines and a scope notice. Times are milliseconds and the optional time zone is an IANA identifier. English and Arabic are `en` and `ar`. Completed tasks are omitted. The helper has no access to the watch journal.

## Trusted owner

The watch samples its clock again after the final authorization check. It rejects observations that reach the 15-second freshness limit or the rescue deadline during authorization. Composition and delivery use the later time to exclude expired entries and calendar events already due. If quiet hours begin during authorization, the watch withholds the brief and keeps eligible changes available for later review. A restart cannot reset the highest observed time in the journal.

Use one `openBriefing` instance and private SQLite file per workspace, owner, account, source author and positive consent epoch. Supply a pinned Ed25519 public key, clock, IANA zone, integer local quiet hours and an authenticated `authorize(scope)` check. Only the owner supplies these inputs. The authorization check must include current membership, source permissions and the matching consent epoch. It runs before state access and immediately before committing. Observed denial clears the active record and permanently closes that binding. Use a fresh epoch and file for new consent.

1. The authorized synthetic adapter signs `statement(event)` with Node Ed25519. The event binds the entire scope, increasing cursor, observed interval `[from,to]`, `sent` timestamp, exclusive `rescue` deadline and up to 100 rows. Pass the event and detached signature to `accept`. The observation must be under fifteen seconds old. The latest exact replay returns false. Reject older or conflicting cursors. Preserve the same field order for signed JSON.
2. Use one stable ID per source object. Stock starts with a silent baseline in SAR minor units and integer quantities. Corrections to the last displayed value cancel an outstanding change. An answered thread cancels its reminder. A calendar row uses a due instant and an optional preparation flag. A missed window remains in `status().missed` with the preceding rescue deadline. The latest observed interval is separate.
3. Request `compose(owner)` for an opaque in-process ticket. A quiet interval includes its starting hour and excludes its ending hour. Equal hours disable suppression. Each repeated local hour uses the same wall-time rule. Call `deliver(ticket, owner, language)` only in the authenticated private view. It returns null when there is no eligible content. A successful local read commits the deduplication state before returning the lines and any unsent draft text. This cannot attest to OS delivery or guarantee display after a crash.
4. For rollback call `pause()` then `close()`. Reopening preserves the paused state, cursor and gaps. Use `resume()` after a new authority check. The synchronous local journal assumes a trusted disk. Whole-file rollback, live feeds, hosted credentials, remote dispatch, sleep/wake control and P6 load qualification remain outside this fixture.

## COPY-FIRST and AUTH-1

All eight exact Git blobs were checked locally against the final plan SOURCE-LOCK.csv. The implementation reuses W09 local time and schedule journal patterns and W19/W46 Node signature verification. W09 remains the schedule authority. No new runtime dependency or public redistribution clearance.

| Unit | Pinned source | Use |
|---|---|---|
| C04 | TheHalfmoon/Zain `dac15f2df131f5e6c1074fd84d999c76ee749e29` apps/server/src/zebot/DiscordWatch.ts `ee348d80693388905fa212402e22c0c09e868690` | Adapted createWatch source and author checks, 15-second freshness, monotonic time and deduplication. Signed structured events replace messages. Cursor and changes survive reopen. [T3 Code notice](../../labs/owner-spike/notices/T3-Code-LICENSE.txt). |
| C76 | Same Zain revision, apps/server/src/scheduledTasks/Schedule.ts `6726c8ebfbf0cf643d2fe12c6ca1e2247f7ba2ad` | Adapted [W09](../schedules/README.md) civil time and missed-window conventions. No additional recurrence engine. |
| C13 | Same Zain revision, apps/server/src/scheduledTasks/ScheduledTaskService.ts `a0f43805429beff863f446d33de735a6e0471349` | Reference only for due ordering. |
| O04 | andrewyng/openworker `5cc16c23c8dd9f196f26d341b825fac956fc9e7a` surfaces/gui/src/components/ScheduledView.tsx `ff6d7161db1b7e84b51f091ab9dd9a73a682cb27` | Adapted local list and status presentation through W09. No automation callback imported. [OpenWorker notice](../../labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt). |
| C33 | dgtlmoon/changedetection.io `2c15b77c977d2a5ea82737c719aea99d5a8ee4a4` changedetectionio/processors/restock_diff/difference.py `8caff137b58ef7e8088ed2e9666ce978551ba1c3` | Price and availability comparison only. |
| C41 | TheHalfMoon/Montral `1eb55138ceb1a3b0d4ecc009169159387a538c10` apps/api/src/routes/incidents.ts `3d269fd5ebbfaa50511291faeebb1f9e5a1d336d` | Visibility comparison only. |
| C50 | calcom/cal.com `ae027bb70e694e2d2c44569f398d6cbcee0389b1` packages/features/busyTimes/services/getBusyTimes.ts `6a39cbb5b85006d233f2259a4acc0350f5c973ae` | Calendar comparison only. |
| C52 | elie222/inbox-zero `059459bb2aded721f965cefbf3fa669540cc0a3b` apps/web/utils/follow-up/process.ts `9b20bd12ee290b67885583c5182c012497ac73fb` | Reply suppression comparison only. |
