# DA plugin, Codex (Windows): open the buddy; set it up first if needed.
# Run by hook.ps1 at session start (-Auto: only tells a DA that is already out
# that this conversation is there; sets nothing up and opens nothing), and by
# the $DA skill (no -Auto: DA comes up and follows this conversation from now
# on; the skill can't name it, so DA takes the one that just wrote). Prints one line.
param([int]$CodexPid = 0, [string]$Session = '', [switch]$Auto)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$App = Join-Path $Root 'app'
$Exe = Join-Path $App 'node_modules\electron\dist\electron.exe'
$Core = Join-Path $App 'vendor\live2dcubismcore.min.js'

if (-not $CodexPid) {
  $all = @{}
  foreach ($p in (Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name)) { $all[[int]$p.ProcessId] = $p }
  $id = $PID
  for ($i = 0; $i -lt 16 -and $all.ContainsKey($id); $i++) {
    if ($all[$id].Name -match '^codex') { $CodexPid = [int]$id }
    elseif ($CodexPid) { break }
    $id = [int]$all[$id].ParentProcessId
  }
}

if (-not ((Test-Path $Exe) -and (Test-Path $Core))) {
  if ($Auto) { exit 0 } # not a call: no download, no DA
  # Several sessions may start at once; only one runs the setup.
  $lock = Join-Path $App '.setup-lock'
  $since = 0
  if (Test-Path $lock) { [long]::TryParse((Get-Content -Raw $lock).Trim(), [ref]$since) | Out-Null }
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  if ($now - $since -lt 600000) { Write-Output 'DA is being set up by another session; it will appear when ready.'; exit 0 }
  [IO.File]::WriteAllText($lock, "$now")
  try {
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $App 'scripts\setup.ps1') | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Output 'DA setup failed (network?). Type $DA to try again.'; exit 1 }
  } finally { [IO.File]::WriteAllText($lock, '0') }
}

$codexHome = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$argv = @("--codex-home=$codexHome")
if ($CodexPid) { $argv += "--claude-pid=$CodexPid" }
if ($Session) { $argv += "--session=$Session" }
if ($Auto) { $argv += '--if-running' } else { $argv += '--summon' }
try {
  & wscript.exe //nologo (Join-Path $App 'launch.vbs') @argv
  if ($LASTEXITCODE -ne 0) { throw 'wscript' }
} catch {
  & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $App 'launch.ps1') @argv
}
Write-Output 'DA is here: drag to move, scroll to resize, right-click for settings.'
