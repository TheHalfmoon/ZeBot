# XBot V4 — Persistent Engineering Recovery Checkpoint

- **Branch**: `astra/xbot-v4-implementation`
- **Base Commit**: `85ae19ed3c205497ad185086beaf1124c8f1fe05` (`codex/zebot-engineering`)
- **Plan Commit**: `f1ca3ed59e46f913cea61cb836d82682513fedfd` (`plan/xbot-master-v4`)
- **Validator SHA-256**: `7032564190005DC457ECDE33E35F40792879F92419020A22B39CD5B13F9B11E4`
- **Active Stage**: Step 0 complete -> entering Step 1 (W03 V4 Extension Contracts + W05 V4 Extension Coordinator)

## Order Status Summary (69 Total)
- **Preserved & Regressed Baseline Orders**: 41 (`W01`–`W20`, `W22`–`W26`, `W30`–`W34`, `W36`–`W43`, `W45`–`W46`)
- **Active / Eligible V4 & Continuation Orders**: `W35` (native lock provenance & permissions), `X01`, `X02`, `X17`, `X05`, `X18`, `S02` (synthetic fixture), `X06`, `X09`, `X10`, `X11`, `X12`, `X13`, `X14`, `X15`, `X16`, followed by `X03` (after `X01, X02`), `X04` (after `X03`), `X07` & `X08` (after `X06`), and `X19` (preparatory harness)
- **Externally Blocked (Physical / Commercial / Live Hardware)**: `W21`, `W27`, `W28`, `W29`, `W44`, `S01`, `S03`, `S04`, plus physical Android/iOS/macOS `Podfile.lock` cells of `W35` and release conjunction cells of `X19`

## Environment & Recovery Commands (Windows PowerShell 5.1)
```powershell
$env:PATH = "D:\zain-build\tools\node-v26.12.1-win-x64\node-v26.12.1-win-x64;D:\zain-build\tools\pnpm-12.14.0;$env:PATH"
$env:ZEBOT_MCP_STAGE = "$env:TEMP\ze-sdk-stage"
$env:ZEBOT_BUILD_ROOT = "$env:LOCALAPPDATA\ZeBot-Dev\builds"
Set-Location "C:\Users\Shehr\.gemini\antigravity\scratch\xbot-v4-implementation"
node tools/intake/index.ts check --offline
pnpm exec tsc --noEmit
node tools/intake/compose.ts --check
node packages/contracts/codegen.ts --check
```

## Next Executable Work
1. Implement `packages/contracts/v4.ts` (W03 V4 extension v1 envelopes, idempotency, bounds, stop monotonicity) & `apps/owner/v4.ts` (W05 V4 SQLite coordinator).
2. Execute Wave 1 (`W35` provenance, `X01`, `X02`, `X17`, `X05`, `X18` + `S02`, `X06`, `X09`, `X10`).
3. Execute Wave 2 (`X03a/b`, `X04`, `X07`, `X08`, `X11`, `X12`, `X13`, `X14`, `X15`, `X16`).
4. Execute Wave 3 (Desktop UI & portable packaging verification, `X19` release conjunction gate, independent review, clean serial aggregate, GitHub CI check).
