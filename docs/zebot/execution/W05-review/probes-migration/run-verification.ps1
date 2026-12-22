# Reruns the W05 verification commands and the compose seeds, logging each command and exit code.
$ErrorActionPreference = 'Continue'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..\..')
Set-Location $root
$log = Join-Path $PSScriptRoot 'verification.txt'  # migration-review copy of probes-closing/run-verification.ps1
$node = (Get-Command node).Source
$pnpm = (Get-Command pnpm).Source
"Reviewer: Separate Cursor review subagent (Claude Opus), independent review session" | Set-Content -Encoding utf8 $log
"node $(node --version) at $node; pnpm $(pnpm --version) at $pnpm; $(python --version)" | Add-Content -Encoding utf8 $log
"git HEAD $(git rev-parse HEAD)" | Add-Content -Encoding utf8 $log
"ZEBOT_REQUIRE_SOURCE=$env:ZEBOT_REQUIRE_SOURCE" | Add-Content -Encoding utf8 $log

function Run([string]$label, [scriptblock]$block) {
  "`n===== $label =====" | Add-Content -Encoding utf8 $log
  $out = & $block 2>&1 | Out-String
  $code = $LASTEXITCODE
  $out | Add-Content -Encoding utf8 $log
  "exit $code" | Add-Content -Encoding utf8 $log
}

Run 'pnpm install --offline --frozen-lockfile --ignore-scripts' { pnpm install --offline --frozen-lockfile --ignore-scripts }
Run 'pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile' { pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile }
Run 'pnpm exec tsc --noEmit' { pnpm exec tsc --noEmit }
Run 'node --test acceptance/W05.test.mjs' { node --test acceptance/W05.test.mjs }
Run 'node --test "acceptance/*.test.mjs"' { node --test "acceptance/*.test.mjs" }
Run 'node tools/intake/parity.ts --order W01..W05 --offline' { node tools/intake/parity.ts --order W01..W05 --offline }
foreach ($order in 'W01','W02','W03','W04','W05') {
  Run "node tools/intake/parity.ts --order $order --offline" { node tools/intake/parity.ts --order $order --offline }
}
Run 'node tools/intake/index.ts check --offline' { node tools/intake/index.ts check --offline }
Run 'python -I docs/zebot/execution/check-recovery.py' { python -I docs/zebot/execution/check-recovery.py }
Run 'node tools/intake/compose.ts --check' { node tools/intake/compose.ts --check }
foreach ($seed in 'changed-allowlist','cycle','stale-output','unknown-seed') {
  Run "node tools/intake/compose.ts --check --seed $seed" { node tools/intake/compose.ts --check --seed $seed }
}
Run 'node --test acceptance/W05.test.mjs (second run)' { node --test acceptance/W05.test.mjs }
Run 'node tools/intake/compose.ts (no arguments)' { node tools/intake/compose.ts }
Run 'node tools/intake/compose.ts --check --bogus' { node tools/intake/compose.ts --check --bogus }
Run 'node tools/intake/compose.ts --bogus' { node tools/intake/compose.ts --bogus }
Run 'lockfile and composition digests' {
  "pnpm-lock.yaml $((Get-FileHash pnpm-lock.yaml).Hash.ToLower())"
  "features.generated.ts $((Get-FileHash apps/owner/features.generated.ts).Hash.ToLower())"
  $global:LASTEXITCODE = 0
}
Run 'git status --short' { git status --short }
