param([string]$Repo)
$ErrorActionPreference = 'Continue'
$root = Join-Path $env:TEMP 'w05-review-probes\lockcopy'
if (Test-Path $root) { Remove-Item -Recurse -Force $root }
New-Item -ItemType Directory -Force $root | Out-Null
robocopy (Join-Path $Repo 'docs\zebot\execution') (Join-Path $root 'docs\zebot\execution') /E /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy (Join-Path $Repo 'fixtures') (Join-Path $root 'fixtures') /E /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy (Join-Path $Repo 'labs\owner-spike') (Join-Path $root 'labs\owner-spike') /E /XD node_modules /NFL /NDL /NJH /NJS /NP | Out-Null
Copy-Item (Join-Path $Repo 'pnpm-lock.yaml') (Join-Path $root 'pnpm-lock.yaml')
$lockPath = Join-Path $root 'pnpm-lock.yaml'
$orig = [IO.File]::ReadAllBytes($lockPath)
$text = [Text.Encoding]::UTF8.GetString($orig)
$block = "`n  apps/owner:`n    dependencies:`n      '@zebot/contracts':`n        specifier: workspace:*`n        version: link:../../packages/contracts`n      '@zebot/policy':`n        specifier: workspace:*`n        version: link:../../packages/policy`n"
$variants = [ordered]@{
  'current-W05-lock'            = $text
  'historical-lock-W05-removed' = $text.Replace($block, '').Replace("`n  packages/contracts: {}`n`n  packages/policy: {}`n", '')
  'extra-trailing-newline'      = $text + "`n"
  'effect-version-bumped'       = $text.Replace('version: 4.1.2', 'version: 4.1.3')
  'W05-block-plus-extra-dep'    = $text.Replace("        version: link:../../packages/policy`n", "        version: link:../../packages/policy`n      evil:`n        specifier: 1.0.0`n        version: 1.0.0`n")
  'W05-block-duplicated'        = $text.Replace($block, $block + $block.Replace('apps/owner', 'apps/owner2'))
}
foreach ($name in $variants.Keys) {
  [IO.File]::WriteAllBytes($lockPath, [Text.Encoding]::UTF8.GetBytes($variants[$name]))
  $py = (cmd /c "python -I `"$(Join-Path $root 'docs\zebot\execution\check-recovery.py')`" 2>&1" | Select-Object -Last 1)
  $ts = node -e "import('file:///' + process.argv[1].replace(/\\/g,'/')).then(m=>{const fs=require('fs');const r=m.historicalLockfile(fs.readFileSync(process.argv[2],'utf8'));console.log(r===null?'rejected':'accepted')})" (Join-Path $Repo 'labs\owner-spike\ui\historical-harness.ts') $lockPath 2>&1
  "{0,-30} python: {1}  |  ts historicalLockfile: {2}" -f $name, $py, $ts
}
[IO.File]::WriteAllBytes($lockPath, $orig)
