# DA plugin, Codex hooks (Windows). One script for every event (codex/hooks.json):
#   SessionStart       open the buddy (start.ps1, detached: the first time it
#                      downloads what the buddy needs, which takes a while)
#   PermissionRequest  Codex is about to ask you to approve something: leave
#                      ~/.da-plugin/ask/.da-ask-codex-<session>; the buddy knocks
#   UserPromptSubmit   a $DA call: open the buddy right away (no need to wait
#                      for the model and a sandbox escalation) and tell the
#                      model it's done; then, like the events below:
#   PostToolUse, Stop, Interrupt, SessionEnd
#                      the question was answered, or the turn moved on: remove it
# Prints nothing (Codex would hand any output to the model), except that one
# note on a $DA call, and always exits 0.
param([string]$Event = '')
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
try {
  $raw = [Console]::In.ReadToEnd()
  $j = $null
  try { $j = $raw | ConvertFrom-Json } catch {}
  $sid = [string]$j.session_id -replace '[^A-Za-z0-9_-]', ''
  if (-not $sid) { $sid = 'session' }
  $askDir = Join-Path $HOME '.da-plugin\ask'
  $flag = Join-Path $askDir ".da-ask-codex-$sid"
  # Codex's pid, found once at session start (finding it takes ~1 s, too slow
  # to do before every approval prompt)
  $pidFile = Join-Path $askDir ".codex-pid-$sid"

  # Codex's own process: the first ancestor named codex*, then up through any
  # codex* parents (a helper such as codex-code-mode-host comes and goes; the
  # session's codex.exe stays). The buddy follows it (shows while its window
  # is in front, leaves when it exits).
  function Get-CodexPid {
    $all = @{}
    foreach ($p in (Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name)) { $all[[int]$p.ProcessId] = $p }
    $id = $PID
    $found = 0
    for ($i = 0; $i -lt 16 -and $all.ContainsKey($id); $i++) {
      $p = $all[$id]
      if ($p.Name -match '^codex') { $found = [int]$p.ProcessId }
      elseif ($found) { break }
      $id = [int]$p.ParentProcessId
    }
    return $found
  }

  switch ($Event) {
    'PermissionRequest' {
      New-Item -ItemType Directory -Force -Path $askDir | Out-Null
      $ms = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      $codexPid = 0
      if (Test-Path $pidFile) { [int]::TryParse((Get-Content -Raw $pidFile).Trim(), [ref]$codexPid) | Out-Null }
      if (-not $codexPid) { $codexPid = Get-CodexPid }
      [IO.File]::WriteAllText($flag, "$ms $codexPid")
    }
    'PostToolUse' {
      # A call that ran: the question before it was settled. Not one asked
      # for a call made alongside it, within moments (still on screen).
      if ((Test-Path $flag) -and ((Get-Date) - (Get-Item $flag).LastWriteTime).TotalMilliseconds -gt 1500) {
        Remove-Item -Force $flag
      }
    }
    'SessionStart' {
      if ([string]$j.source -eq 'compact') { break } # the same session, compacted
      $codexPid = Get-CodexPid
      New-Item -ItemType Directory -Force -Path $askDir | Out-Null
      [IO.File]::WriteAllText($pidFile, "$codexPid")
      $start = Join-Path $PSScriptRoot 'start.ps1'
      # which conversation this is (DA follows one at a time)
      $session = [string]$j.transcript_path
      if (-not $session) { $session = $sid }
      Start-Process -WindowStyle Hidden -FilePath 'powershell.exe' -ArgumentList @(
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', "`"$start`"",
        '-CodexPid', "$codexPid", '-Session', "`"$session`"", '-Auto'
      ) | Out-Null
    }
    'UserPromptSubmit' {
      if (Test-Path $flag) { Remove-Item -Force $flag }
      # $DA, or the app's [$da-plugin:DA](...) mention, or /DA
      if ([string]$j.prompt -match '(?i)(^|[\s\[(])[$/](da-plugin:)?da(\]|\s|$)') {
        $codexPid = 0
        if (Test-Path $pidFile) { [int]::TryParse((Get-Content -Raw $pidFile).Trim(), [ref]$codexPid) | Out-Null }
        if (-not $codexPid) { $codexPid = Get-CodexPid }
        $session = [string]$j.transcript_path
        if (-not $session) { $session = $sid }
        $start = Join-Path $PSScriptRoot 'start.ps1'
        Start-Process -WindowStyle Hidden -FilePath 'powershell.exe' -ArgumentList @(
          '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', "`"$start`"",
          '-CodexPid', "$codexPid", '-Session', "`"$session`""
        ) | Out-Null
        $note = 'DA plugin: DA has already been brought onto the screen for this conversation. Do not run the start script or anything else; just reply with one short line saying DA is here (drag to move, scroll to resize, right-click for settings).'
        [Console]::Out.Write((@{ hookSpecificOutput = @{ hookEventName = 'UserPromptSubmit'; additionalContext = $note } } | ConvertTo-Json -Compress))
      }
    }
    'SessionEnd' { Remove-Item -Force $flag, $pidFile -ErrorAction SilentlyContinue }
    default { if (Test-Path $flag) { Remove-Item -Force $flag } }
  }
} catch {}
exit 0
