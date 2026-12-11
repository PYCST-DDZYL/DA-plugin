// Windows only: tells which process owns the window in front, and which
// processes a given process descends from. Used by the "only in Claude Code"
// mode to show the buddy just while a Claude Code window is in front.
// Elsewhere it reports nothing, and the buddy simply stays visible.
const { spawn, execFile } = require('child_process')
const { EventEmitter } = require('events')

const WATCH = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Fg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
# In the Claude desktop app, Chat and Code share one window and one process:
# the page title tells them apart ("<session> - Claude Code" on the Code page).
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$web = New-Object System.Windows.Automation.PropertyCondition($A::AutomationIdProperty, 'RootWebArea')
# The ChatGPT app holds Codex, ChatGPT Chat and ChatGPT Work in one window: the
# message box's label names the page ("Work with Codex", "Ask Codex to do
# anything" / "Ask ChatGPT", "Work with ChatGPT"). Mid-run it reads "Working..."
# and names neither: the page last seen stands.
$edit = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
$gptTag = 'codex'; $gptPid = ''; $gptN = 0
$last = ''; $lastPid = -1; $name = ''; $tick = 0
# $DA from ChatGPT Work or Chat, or Codex: the DA skill runs codex/here.ps1 in
# Codex's sandbox, which can neither open a window nor write where DA looks.
# DA sees that PowerShell start instead (a new process, its command line read
# once) and comes up: "call <pid>".
$seen = @{}; $primed = $false
while ($true) {
  $ids = @(Get-Process -Name powershell, pwsh -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  foreach ($id in $ids) {
    if ($seen.ContainsKey($id)) { continue }
    $seen[$id] = 1
    if (-not $primed) { continue }
    try {
      $c = (Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction Stop).CommandLine
      if ($c -match '[\\\\/]codex[\\\\/]here[.]ps1') { [Console]::Out.WriteLine("call $id"); [Console]::Out.Flush() }
    } catch {}
  }
  $primed = $true
  if ($seen.Count -gt 400) { $keep = @{}; foreach ($id in $ids) { $keep[$id] = 1 }; $seen = $keep }
  # Leave with the app that started us, even if it was killed (checked every ~5 s).
  if (($tick++ % 12) -eq 0 -and -not (Get-Process -Id __PARENT__ -ErrorAction SilentlyContinue)) { exit }
  $h = [Fg]::GetForegroundWindow()
  $p = 0
  [void][Fg]::GetWindowThreadProcessId($h, [ref]$p)
  if ($p -ne $lastPid) { $name = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName; $lastPid = $p }
  $tag = '-'
  if ($name -eq 'Claude') {
    $tag = '?'
    try {
      $d = $A::FromHandle($h).FindFirst([System.Windows.Automation.TreeScope]::Descendants, $web)
      if ($d) { $tag = if ($d.Current.Name -match '(^| - )Claude Code$') { 'code' } else { 'other' } }
    } catch {}
  } elseif (($name -eq 'ChatGPT' -or $name -eq 'Codex') -and ($line0 = "$p") -and ($line0 -ne $gptPid -or ($gptN++ % 3) -eq 0)) {
    # read when the app comes to the front, then every ~1.2 s (a read takes ~0.1 s)
    $gptPid = $line0
    try {
      $d = $A::FromHandle($h).FindFirst([System.Windows.Automation.TreeScope]::Descendants, $web)
      if ($d) {
        $labels = ($d.FindAll([System.Windows.Automation.TreeScope]::Descendants, $edit) | ForEach-Object { $_.Current.Name }) -join ' '
        if ($labels -match 'Codex') { $gptTag = 'codex' } elseif ($labels -match 'ChatGPT') { $gptTag = 'other' }
      }
    } catch {}
    $tag = $gptTag
  } elseif ($name -eq 'ChatGPT' -or $name -eq 'Codex') {
    $tag = $gptTag
  } else {
    $gptPid = ''
  }
  $line = "$p $tag"
  if ($line -ne $last) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); $last = $line }
  Start-Sleep -Milliseconds 400
}
`

const encode = s => Buffer.from(s, 'utf16le').toString('base64')
const PS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand']

// Emits 'change' with the foreground window's process id and a tag: 'code' or
// 'other' when it is the Claude desktop app on its Code page or on another page
// (Chat, Cowork), 'codex' or 'other' for the ChatGPT app on Codex or on ChatGPT
// Chat / Work; '?'
// when that app's page can't be read yet, '-' for any other app.
class Foreground extends EventEmitter {
  start() {
    if (process.platform !== 'win32' || this.proc) return
    this.stopped = false
    const proc = spawn('powershell.exe', [...PS, encode(WATCH.replace('__PARENT__', String(process.pid)))], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    this.proc = proc
    let buf = ''
    proc.stdout.on('data', d => {
      if (this.proc !== proc) return // an old watcher still closing
      buf += d.toString('utf8')
      const lines = buf.split(/\r?\n/)
      buf = lines.pop()
      for (const l of lines) {
        const c = /^call (\d+)$/.exec(l.trim())
        if (c) {
          this.emit('call', Number(c[1]))
          continue
        }
        const m = /^(\d+) (\S+)$/.exec(l.trim())
        if (m) this.emit('change', Number(m[1]), m[2])
      }
    })
    proc.on('exit', () => {
      // A watcher stopped and replaced (the mode switched off and on again fast)
      // must not clear its successor or start yet another one.
      if (this.proc !== proc) return
      this.proc = null
      if (!this.stopped) setTimeout(() => this.start(), 3000) // restart if it dies
    })
  }
  stop() {
    this.stopped = true
    this.proc?.kill()
    this.proc = null
  }
}

// Resolves with [pid, parent, grandparent, ...] (Windows), or [pid] elsewhere.
function ancestors(pid) {
  if (process.platform !== 'win32') return Promise.resolve([pid])
  const script = `
$id = ${Number(pid)}; $out = @()
for ($i = 0; $i -lt 16 -and $id -gt 0; $i++) {
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue
  # Stop at the shell and system processes: every program descends from them.
  if (-not $p -or $p.Name -match '^(explorer|svchost|services|wininit|winlogon|userinit|sihost|RuntimeBroker)\.exe$') { break }
  $out += $id; $id = [int]$p.ParentProcessId
}
$out -join ','`
  return new Promise(resolve => {
    execFile('powershell.exe', [...PS, encode(script)], { windowsHide: true, timeout: 20000 }, (err, stdout) => {
      const ids = String(stdout || '').trim().split(',').map(Number).filter(n => n > 0)
      resolve(ids.length ? ids : [pid])
    })
  })
}

module.exports = { Foreground, ancestors }
