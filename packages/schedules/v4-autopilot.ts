// X11 — Designated-Host Schedules, DST Fold/Gap Deduplication, Routine Triggers & Private Briefing.
// COPY-FIRST: Adapts Zain C04 / Hermes C37 due-task boundaries and Montral F22
// safe lock-screen delivery reason. Never creates a second scheduler authority;
// enforces disabled-by-default schedules and <= 1,000 schedule records.
import {V4_BOUNDS, isStableV4Id} from '../contracts/v4.ts'

export interface V4ScheduleRecord {
  scheduleId: string
  timeZone: string
  civilTime: string
  missedPolicy: 'skip' | 'catch_up'
  hostId: string
  enabled: boolean
  reviewedBy?: string
}

export interface V4BriefingInputItem {
  eventId: string
  title: string
  status: 'confirmed' | 'canceled' | 'pending'
  receiptRef: string
}

const SAFE_NOTICE_LABELS: Record<string, string> = {
  briefing_ready: 'XBot: Your scheduled briefing is ready.',
  task_completed: 'XBot: A scheduled task has finished.',
  approval_needed: 'XBot: A pending item requires your review.',
}

export function createV4AutopilotScheduler(options: {workspaceId: string; designatedHostId: string}) {
  if (!isStableV4Id(options.workspaceId) || !isStableV4Id(options.designatedHostId)) {
    throw Error('workspaceId and designatedHostId must be stable ASCII IDs')
  }
  const schedules = new Map<string, V4ScheduleRecord>()
  // Dedup civil slot per (scheduleId, civilDate, civilTime) so DST fall-back folds never double-fire.
  const recordedSlots = new Set<string>()
  // Dedup routine triggers by (triggerId, externalEventId) tracking highest sourceRevision.
  const seenTriggers = new Map<string, number>()

  function createSchedule(input: Omit<V4ScheduleRecord, 'enabled' | 'reviewedBy'>): V4ScheduleRecord {
    if (schedules.size >= V4_BOUNDS.maxScheduleRecords) {
      throw Error(`Schedule bound exceeded (max ${V4_BOUNDS.maxScheduleRecords})`)
    }
    if (!isStableV4Id(input.scheduleId) || !isStableV4Id(input.hostId)) {
      throw Error('scheduleId and hostId must be stable IDs')
    }
    // Validate IANA timezone cleanly using Intl.
    new Intl.DateTimeFormat('en-US', {timeZone: input.timeZone})
    const rec: V4ScheduleRecord = {...input, enabled: false}
    schedules.set(rec.scheduleId, rec)
    return {...rec}
  }

  function armSchedule(scheduleId: string, review: {reviewedBy: string}): V4ScheduleRecord {
    const rec = schedules.get(scheduleId)
    if (!rec) throw Error('unknown scheduleId')
    if (!review.reviewedBy.trim()) throw Error('reviewer required')
    rec.enabled = true
    rec.reviewedBy = review.reviewedBy
    return {...rec}
  }

  function getSchedule(scheduleId: string): V4ScheduleRecord {
    const rec = schedules.get(scheduleId)
    if (!rec) throw Error('unknown scheduleId')
    return {...rec}
  }

  function evaluateCivilSlot(scheduleId: string, ctx: {civilDate: string; hostAwake: boolean}) {
    const rec = schedules.get(scheduleId)
    if (!rec || !rec.enabled) {
      return {status: 'disabled' as const, silentCloudFailover: false as const}
    }
    const slotKey = `${rec.scheduleId}::${ctx.civilDate}::${rec.civilTime}::${rec.timeZone}`
    if (recordedSlots.has(slotKey)) {
      return {status: 'already_recorded' as const, silentCloudFailover: false as const}
    }
    if (!ctx.hostAwake) {
      // Designated host sleeping: visibly delay; NEVER silently fail over to cloud!
      return {status: 'delayed_host_asleep' as const, hostId: rec.hostId, silentCloudFailover: false as const}
    }
    recordedSlots.add(slotKey)
    return {status: 'due_once' as const, slotKey, hostId: rec.hostId, silentCloudFailover: false as const}
  }

  function ingestRoutineTrigger(input: {triggerId: string; externalEventId: string; sourceRevision: number}) {
    const key = `${input.triggerId}::${input.externalEventId}`
    const prevRev = seenTriggers.get(key)
    if (prevRev !== undefined && input.sourceRevision <= prevRev) {
      return {accepted: false as const, reason: 'duplicate_or_stale_trigger' as const}
    }
    seenTriggers.set(key, input.sourceRevision)
    return {accepted: true as const, key, sourceRevision: input.sourceRevision}
  }

  function formatLockScreenNotice(input: {reason: string; privateSummary: string; inQuietHours: boolean}) {
    // F22 Montral safeDeliveryReason: lock-screen text NEVER includes privateSummary bytes.
    const lockScreenText = SAFE_NOTICE_LABELS[input.reason] ?? 'XBot: Activity requires your attention.'
    return {
      deferredForQuietHours: input.inQuietHours,
      lockScreenText,
    }
  }

  return {
    createSchedule,
    armSchedule,
    getSchedule,
    evaluateCivilSlot,
    ingestRoutineTrigger,
    formatLockScreenNotice,
  }
}

export function compileMorningBriefing(items: readonly V4BriefingInputItem[]) {
  const confirmed = items.filter((item) => item.status !== 'canceled').map((item) => ({...item}))
  const suppressedCanceledCount = items.length - confirmed.length
  return {
    items: confirmed,
    suppressedCanceledCount,
  }
}
