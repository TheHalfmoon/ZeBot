# Final recovery review (copy of probes-restore/run-verification.ps1 with the preload label changed): reruns the W05 verification commands, logging each command, exit code and test counts.
# Assumes the pinned Node and pnpm are first on PATH and the strict source variables are set.
$ErrorActionPreference = 'Continue'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..\..')
Set-Location $root
$log = Join-Path $PSScriptRoot 'verification.txt'
$preload = ((Resolve-Path (Join-Path $PSScriptRoot 'gc-preload.mjs')).Path -replace '\\', '/')
"Reviewer: Separate Cursor review subagent (Claude Opus), independent review session" | Set-Content -Encoding utf8 $log
"node $(node --version) at $((Get-Command node).Source); pnpm $(pnpm --version) at $((Get-Command pnpm).Source); $(python --version)" | Add-Content -Encoding utf8 $log
"git HEAD $(git rev-parse HEAD); branch $(git branch --show-current)" | Add-Content -Encoding utf8 $log
"ZEBOT_REQUIRE_SOURCE=$env:ZEBOT_REQUIRE_SOURCE" | Add-Content -Encoding utf8 $log

function Run([string]$label, [scriptblock]$block) {
  "`n===== $label =====" | Add-Content -Encoding utf8 $log
  $start = Get-Date
  $out = & $block 2>&1 | Out-String
  $code = $LASTEXITCODE
  $out | Add-Content -Encoding utf8 $log
  "exit $code; seconds $([math]::Round(((Get-Date) - $start).TotalSeconds, 1))" | Add-Content -Encoding utf8 $log
}

Run 'pnpm install --offline --frozen-lockfile --ignore-scripts' { pnpm install --offline --frozen-lockfile --ignore-scripts }
Run 'pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile' { pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile }
Run 'pnpm exec tsc --noEmit' { pnpm exec tsc --noEmit }
foreach ($i in 1..3) {
  Run "node --test acceptance/W05.test.mjs (run $i)" { node --test acceptance/W05.test.mjs }
}
foreach ($i in 4..5) {
  Run "node --expose-gc --test acceptance/W05.test.mjs (run $i)" { node --expose-gc --test acceptance/W05.test.mjs }
}
foreach ($i in 6..7) {
  $env:NODE_OPTIONS = "--expose-gc --import=file:///$preload"
  Run "NODE_OPTIONS=`"--expose-gc --import=<probes-recovery-final/gc-preload.mjs>`" node --test acceptance/W05.test.mjs (run $i, forced GC every 200 ms in every process, including the AW05 holder)" { node --test acceptance/W05.test.mjs }
  Remove-Item Env:NODE_OPTIONS
}
Run 'node --test "acceptance/*.test.mjs"' { node --test "acceptance/*.test.mjs" }
Run 'node tools/intake/parity.ts --order W01..W05 --offline' { node tools/intake/parity.ts --order W01..W05 --offline }
foreach ($order in 'W01', 'W02', 'W03', 'W04', 'W05') {
  Run "node tools/intake/parity.ts --order $order --offline" { node tools/intake/parity.ts --order $order --offline }
}
Run 'node tools/intake/index.ts check --offline' { node tools/intake/index.ts check --offline }
Run 'python -I docs/zebot/execution/check-recovery.py' { python -I docs/zebot/execution/check-recovery.py }
Run 'node tools/intake/compose.ts --check' { node tools/intake/compose.ts --check }
foreach ($seed in 'changed-allowlist', 'cycle', 'stale-output', 'unknown-seed') {
  Run "node tools/intake/compose.ts --check --seed $seed" { node tools/intake/compose.ts --check --seed $seed }
}
Run 'node tools/intake/compose.ts (no arguments)' { node tools/intake/compose.ts }
Run 'node tools/intake/compose.ts --check --bogus' { node tools/intake/compose.ts --check --bogus }
Run 'node tools/intake/compose.ts --bogus' { node tools/intake/compose.ts --bogus }
Run 'node tools/intake/compose.ts --check --seed (missing value)' { node tools/intake/compose.ts --check --seed }
Run 'lockfile and composition digests' {
  "pnpm-lock.yaml $((Get-FileHash pnpm-lock.yaml).Hash.ToLower())"
  "features.generated.ts $((Get-FileHash apps/owner/features.generated.ts).Hash.ToLower())"
  $global:LASTEXITCODE = 0
}
Run 'git status --short' { git status --short }
"`n===== done =====" | Add-Content -Encoding utf8 $log
