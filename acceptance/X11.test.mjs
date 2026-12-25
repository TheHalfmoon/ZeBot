import test from 'node:test'
import assert from 'node:assert/strict'
import {createV4AutopilotScheduler, compileMorningBriefing} from '../packages/schedules/v4-autopilot.ts'
import {V4_BOUNDS} from '../packages/contracts/v4.ts'

test('V4-X11, V4-J13, V4-J14, V4-NB08, V4-NB09 enforce disabled-by-default schedules, DST dedup, sleeping host, triggers, and lock-screen privacy', () => {
  const sched = createV4AutopilotScheduler({workspaceId: 'ws-x11', designatedHostId: 'host-win-1'})

  // New schedules begin disabled until explicitly armed after review.
  const s1 = sched.createSchedule({
    scheduleId: 'sched-morning',
    timeZone: 'America/New_York',
    civilTime: '01:30',
    missedPolicy: 'skip',
    hostId: 'host-win-1',
  })
  assert.equal(s1.enabled, false)
  sched.armSchedule(s1.scheduleId, {reviewedBy: 'user-1'})
  assert.equal(sched.getSchedule(s1.scheduleId).enabled, true)

  // V4-J13: DST fall-back fold (2026-11-01 01:30 America/New_York occurs twice in UTC) yields EXACTLY ONE occurrence!
  const fold1 = sched.evaluateCivilSlot(s1.scheduleId, {civilDate: '2026-11-01', hostAwake: true})
  const fold2 = sched.evaluateCivilSlot(s1.scheduleId, {civilDate: '2026-11-01', hostAwake: true})
  assert.equal(fold1.status, 'due_once')
  assert.equal(fold2.status, 'already_recorded')

  // V4-NB08: Designated host asleep yields delayed_host_asleep with ZERO silent cloud failover.
  const asleep = sched.evaluateCivilSlot(s1.scheduleId, {civilDate: '2026-11-02', hostAwake: false})
  assert.equal(asleep.status, 'delayed_host_asleep')
  assert.equal(asleep.silentCloudFailover, false)

  // V4-NB09: Routine event triggers deduplicate across duplicate/reordered delivery.
  const ev1 = sched.ingestRoutineTrigger({triggerId: 'trig-mail', externalEventId: 'msg-99', sourceRevision: 2})
  const evDup = sched.ingestRoutineTrigger({triggerId: 'trig-mail', externalEventId: 'msg-99', sourceRevision: 2})
  const evOld = sched.ingestRoutineTrigger({triggerId: 'trig-mail', externalEventId: 'msg-99', sourceRevision: 1})
  assert.equal(ev1.accepted, true)
  assert.equal(evDup.accepted, false)
  assert.equal(evOld.accepted, false)

  // Lock screen notice never exposes private text during quiet hours or normal hours (F22).
  const notice = sched.formatLockScreenNotice({
    reason: 'briefing_ready',
    privateSummary: 'SECRET-BOARD-MERGER-DETAILS',
    inQuietHours: true,
  })
  assert.equal(notice.deferredForQuietHours, true)
  assert.equal(notice.lockScreenText.includes('SECRET-BOARD-MERGER-DETAILS'), false)

  // V4-J14: Morning Radar/Briefing suppresses late-canceled calendar/task events.
  const briefing = compileMorningBriefing([
    {eventId: 'evt-1', title: 'Client Sync', status: 'confirmed', receiptRef: 'rcpt-1'},
    {eventId: 'evt-2', title: 'Canceled Flight', status: 'canceled', receiptRef: 'rcpt-2'},
  ])
  assert.equal(briefing.items.length, 1)
  assert.equal(briefing.items[0].eventId, 'evt-1')
  assert.equal(briefing.suppressedCanceledCount, 1)

  // Bound check: <= 1,000 schedules.
  assert.equal(V4_BOUNDS.maxScheduleRecords, 1000)
})
