// W35 Mobile Pairing & Host Routing Controller.
// Adapted from stablyai/orca E03/E04 (mobile/src/bots/bot-group-room-host.ts,
// pinned 722a7adc9dba4f39e99c08256b2c108075e22e20) for strict host+group+room
// key isolation and revoked-device notification suppression.
import {isStableV4Id} from '../contracts/v4.ts'

export interface MobileDeviceRecord {
  deviceId: string
  label: string
  platform: 'android' | 'ios'
  grantGeneration: number
  status: 'active' | 'revoked'
  revokedReason?: string
}

export interface DispatchNoticeRequest {
  deviceId: string
  grantGeneration: number
  reason: 'task_ready' | 'approval_needed' | 'briefing_ready' | 'stop_confirmed'
  sensitiveBody: string
}

export interface DispatchNoticeResult {
  delivered: boolean
  refusal?: 'unknown_device' | 'revoked' | 'stale_generation'
  lockScreenPayload: string
}

const SAFE_LOCK_SCREEN_REASONS: Record<DispatchNoticeRequest['reason'], string> = {
  task_ready: 'XBot: An update is ready in your workspace.',
  approval_needed: 'XBot: Review required before continuing.',
  briefing_ready: 'XBot: Your scheduled briefing is ready.',
  stop_confirmed: 'XBot: Active workspace tasks were stopped.',
}

export function createMobilePairingController(options: {workspaceId: string; hostKey: string}) {
  if (!isStableV4Id(options.workspaceId) || !isStableV4Id(options.hostKey)) {
    throw Error('workspaceId and hostKey must be stable ASCII IDs')
  }
  const devices = new Map<string, MobileDeviceRecord>()

  function botGroupRoomKey(input: {hostId: string; groupId: string; roomId: string}): string {
    if (!isStableV4Id(input.hostId) || !isStableV4Id(input.groupId) || !isStableV4Id(input.roomId)) {
      throw Error('hostId, groupId, and roomId must be stable ASCII IDs')
    }
    // E03 composite isolation: identical group/room IDs on two hosts never collide.
    return `${options.workspaceId}::${input.hostId}::${input.groupId}::${input.roomId}`
  }

  function enrollDevice(input: {deviceId: string; label: string; platform: 'android' | 'ios'}): MobileDeviceRecord {
    if (!isStableV4Id(input.deviceId) || !input.label.trim()) {
      throw Error('invalid mobile device enrollment')
    }
    const prior = devices.get(input.deviceId)
    const nextGen = prior ? prior.grantGeneration + 1 : 1
    const record: MobileDeviceRecord = {
      deviceId: input.deviceId,
      label: input.label.trim(),
      platform: input.platform,
      grantGeneration: nextGen,
      status: 'active',
    }
    devices.set(input.deviceId, record)
    return {...record}
  }

  function revokeDevice(deviceId: string, reason: string): MobileDeviceRecord {
    const existing = devices.get(deviceId)
    if (!existing) throw Error('unknown mobile device')
    const updated: MobileDeviceRecord = {
      ...existing,
      grantGeneration: existing.grantGeneration + 1,
      status: 'revoked',
      revokedReason: reason,
    }
    devices.set(deviceId, updated)
    return {...updated}
  }

  function dispatchNotification(req: DispatchNoticeRequest): DispatchNoticeResult {
    const dev = devices.get(req.deviceId)
    if (!dev) {
      return {delivered: false, refusal: 'unknown_device', lockScreenPayload: ''}
    }
    if (dev.status !== 'active') {
      return {delivered: false, refusal: 'revoked', lockScreenPayload: ''}
    }
    if (req.grantGeneration !== dev.grantGeneration) {
      return {delivered: false, refusal: 'stale_generation', lockScreenPayload: ''}
    }
    // Never include sensitiveBody on lock screen notifications.
    return {
      delivered: true,
      lockScreenPayload: SAFE_LOCK_SCREEN_REASONS[req.reason],
    }
  }

  function listDevices(): MobileDeviceRecord[] {
    return [...devices.values()].map((d) => ({...d}))
  }

  return {
    workspaceId: options.workspaceId,
    botGroupRoomKey,
    enrollDevice,
    revokeDevice,
    dispatchNotification,
    listDevices,
  }
}
