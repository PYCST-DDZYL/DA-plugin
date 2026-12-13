# DA plugin, Antigravity (Windows): bring DA up and have it follow this
# conversation; set it up first if needed. Run by the agent when the person
# types /da (hook.ps1 tells it the command). Prints one line.
param([string]$Session = '')
$ErrorActionPreference = 'Stop'
# Started from PowerShell 7 (as Antigravity and some terminals run commands),
# Windows PowerShell inherits 7's module path and misses its own cmdlets
# (Get-FileHash, Expand-Archive): point it back at its own modules.
if ($PSVersionTable.PSEdition -eq 'Desktop') {
  $env:PSModulePath = @(
    (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'WindowsPowerShell\Modules'),
    (Join-Path $env:ProgramFiles 'WindowsPowerShell\Modules'),
    (Join-Path $PSHOME 'Modules')
  ) -join ';'
}
# Antigravity names transcript_full.jsonl; DA reads the step log beside it.
$Session = $Session -replace 'transcript_full\.jsonl$', 'transcript.jsonl'
# Not given: the conversation that just asked for this, i.e. the newest step
# log, preferring one whose last steps run this script.
if (-not $Session) {
  $logs = foreach ($d in 'antigravity', 'antigravity-cli', 'antigravity-ide') {
    $b = Join-Path $env:USERPROFILE ".gemini\$d\brain"
    if (Test-Path $b) { Get-ChildItem $b -Directory | ForEach-Object { Get-Item (Join-Path $_.FullName '.system_generated\logs\transcript.jsonl') -ErrorAction SilentlyContinue } }
  }
  $logs = @($logs | Where-Object { $_ } | Sort-Object LastWriteTime -Descending | Select-Object -First 4)
  $pick = $logs | Where-Object {
    $fs = [IO.File]::Open($_.FullName, 'Open', 'Read', 'ReadWrite')
    try { $n = [Math]::Min(8192, $fs.Length); $fs.Seek(-$n, 'End') | Out-Null; $buf = New-Object byte[] $n; $fs.Read($buf, 0, $n) | Out-Null; [Text.Encoding]::UTF8.GetString($buf) -match 'antigravity[\\/]+start\.ps1' } finally { $fs.Close() }
  } | Select-Object -First 1
  if (-not $pick) { $pick = $logs | Select-Object -First 1 }
  if ($pick) { $Session = $pick.FullName }
}
$Root = Split-Path -Parent $PSScriptRoot
$App = Join-Path $Root 'app'
$Exe = Join-Path $App 'node_modules\electron\dist\electron.exe'
$Core = Join-Path $App 'vendor\live2dcubismcore.min.js'

# Antigravity's own process (the app, agy, or its language server): DA shows
# while its window is in front and leaves when it exits.
$agyPid = 0
$all = @{}
foreach ($p in (Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name)) { $all[[int]$p.ProcessId] = $p }
$id = $PID
for ($i = 0; $i -lt 24 -and $all.ContainsKey($id); $i++) {
  if ($all[$id].Name -match '^(antigravity|agy|language_server)') { $agyPid = [int]$id }
  elseif ($agyPid) { break }
  $id = [int]$all[$id].ParentProcessId
}

if (-not ((Test-Path $Exe) -and (Test-Path $Core))) {
  # Several conversations may call at once; only one runs the setup.
  $lock = Join-Path $App '.setup-lock'
  $since = 0
  if (Test-Path $lock) { [long]::TryParse((Get-Content -Raw $lock).Trim(), [ref]$since) | Out-Null }
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  if ($now - $since -lt 600000) { Write-Output 'DA is being set up by another conversation; type /da again in a minute.'; exit 0 }
  [IO.File]::WriteAllText($lock, "$now")
  try {
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $App 'scripts\setup.ps1') | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Output 'DA setup failed (network?). Type /da to try again.'; exit 1 }
  } finally { [IO.File]::WriteAllText($lock, '0') }
}

$argv = @()
if ($agyPid) { $argv += "--claude-pid=$agyPid" }
if ($Session) { $argv += "--session=$Session" }
$argv += '--summon'
# DA already out from this copy (it beats every 2 s): hand it the call in a file.
$alive = Join-Path $App '.da-alive'
$beat = 0
if (Test-Path $alive) { [long]::TryParse(((Get-Content -Raw $alive) -split ' ')[0], [ref]$beat) | Out-Null }
if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $beat -lt 5000) {
  $call = Join-Path $App (".da-call-{0}-{1}" -f [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(), (Get-Random))
  [IO.File]::WriteAllText($call, (($argv -join "`n") + "`n"))
} else {
  # Antigravity ends every process a command started once the command is done,
  # so DA is started by Windows (WMI), outside this command's process tree.
  $line = ('"{0}" "{1}" ' -f $Exe, $App) + (($argv | ForEach-Object { '"' + $_ + '"' }) -join ' ')
  $made = $null
  try { $made = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $line; CurrentDirectory = $App } } catch {}
  if (-not $made -or $made.ReturnValue -ne 0) {
    try {
      & wscript.exe //nologo (Join-Path $App 'launch.vbs') @argv
      if ($LASTEXITCODE -ne 0) { throw 'wscript' }
    } catch {
      & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $App 'launch.ps1') @argv
    }
  }
}
Write-Output 'DA is here: drag to move, scroll to resize, right-click for settings.'
