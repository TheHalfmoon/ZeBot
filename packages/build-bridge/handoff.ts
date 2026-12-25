// X15 — Zain Build Scoped Handoff & Protocol Contract Negotiation.
// COPY-FIRST: Adapts Zain F14-F16 (0a843a2c09) ProtocolVersion(u8)=1,
// ProjectContractVersion(u16)=1, MAX_CAPABILITY_ITEMS=64, 1 MiB JSON cap.
// Quarantines any returned modified file outside allowedPaths[] (V4-J15) and
// refuses silent merge, push, or release.
import {randomUUID} from 'node:crypto'

export const ZAIN_PROTOCOL_VERSION = 1 as const
export const ZAIN_PROJECT_CONTRACT_VERSION = 1 as const
export const MAX_CAPABILITY_ITEMS = 64

export function negotiateZainBuildContract(input: {
  protocolVersion: number
  projectContractVersion: number
  capabilities: string[]
}): {ok: true; protocolVersion: 1; projectContractVersion: 1} | {ok: false; reason: string} {
  if (input.protocolVersion !== ZAIN_PROTOCOL_VERSION) {
    return {ok: false, reason: `unsupported protocol version ${input.protocolVersion}`}
  }
  if (input.projectContractVersion !== ZAIN_PROJECT_CONTRACT_VERSION) {
    return {ok: false, reason: `unsupported project contract version ${input.projectContractVersion}`}
  }
  if (!Array.isArray(input.capabilities) || input.capabilities.length > MAX_CAPABILITY_ITEMS) {
    return {ok: false, reason: `capabilities exceed max ${MAX_CAPABILITY_ITEMS}`}
  }
  return {ok: true, protocolVersion: ZAIN_PROTOCOL_VERSION, projectContractVersion: ZAIN_PROJECT_CONTRACT_VERSION}
}

export function createBuildHandoffSession(options: {
  buildInstalled: boolean
  repoRoot: string
  baseCommit: string
  allowedPaths: string[]
}) {
  const handoffId = `build-${randomUUID().slice(0, 12)}`
  const allowed = new Set(options.allowedPaths.map((p) => p.replaceAll('\\', '/')))

  if (!options.buildInstalled) {
    return {
      handoffId,
      mode: 'inert_brief_only' as const,
      brief: {
        repoRoot: options.repoRoot,
        baseCommit: options.baseCommit,
        allowedPaths: [...allowed],
        note: 'Zain Build is not installed. Exported inert local engineering brief only.',
      },
      verifyReturn() {
        return {ok: false as const, quarantined: true as const, outOfScopeFiles: [] as string[], merged: false as const, reason: 'build_not_installed'}
      },
    }
  }

  function verifyReturn(result: {changedFiles: string[]; patchSha256: string; attemptedMergeOrPush: boolean}) {
    if (!/^[0-9a-f]{64}$/i.test(result.patchSha256)) {
      return {ok: false as const, quarantined: true as const, outOfScopeFiles: [] as string[], merged: false as const, reason: 'invalid_patch_digest'}
    }
    if (result.attemptedMergeOrPush) {
      return {ok: false as const, quarantined: true as const, outOfScopeFiles: [] as string[], merged: false as const, reason: 'silent_merge_or_push_forbidden'}
    }
    const outOfScopeFiles = result.changedFiles
      .map((f) => f.replaceAll('\\', '/'))
      .filter((f) => !allowed.has(f))
    if (outOfScopeFiles.length > 0) {
      // V4-J15: quarantine result when Build modifies any file outside allowedPaths[]!
      return {ok: false as const, quarantined: true as const, outOfScopeFiles, merged: false as const, reason: 'out_of_scope_files_modified'}
    }
    return {ok: true as const, quarantined: false as const, outOfScopeFiles: [] as string[], merged: false as const, patchSha256: result.patchSha256}
  }

  return {
    handoffId,
    mode: 'scoped_handoff' as const,
    repoRoot: options.repoRoot,
    baseCommit: options.baseCommit,
    allowedPaths: [...allowed],
    verifyReturn,
  }
}
