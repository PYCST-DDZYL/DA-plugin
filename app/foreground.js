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
$last = -1
while ($true) {
  # Leave with the app that started us, even if it was killed.
  if (-not (Get-Process -Id __PARENT__ -ErrorAction SilentlyContinue)) { exit }
  $p = 0
  [void][Fg]::GetWindowThreadProcessId([Fg]::GetForegroundWindow(), [ref]$p)
  if ($p -ne $last) { [Console]::Out.WriteLine($p); [Console]::Out.Flush(); $last = $p }
  Start-Sleep -Milliseconds 400
}
`

const encode = s => Buffer.from(s, 'utf16le').toString('base64')
const PS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand']

// Emits 'change' with the foreground window's process id.
class Foreground extends EventEmitter {
  start() {
    if (process.platform !== 'win32' || this.proc) return
    this.stopped = false
    this.proc = spawn('powershell.exe', [...PS, encode(WATCH.replace('__PARENT__', String(process.pid)))], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    let buf = ''
    this.proc.stdout.on('data', d => {
      buf += d.toString('utf8')
      const lines = buf.split(/\r?\n/)
      buf = lines.pop()
      for (const l of lines) if (/^\d+$/.test(l.trim())) this.emit('change', Number(l.trim()))
    })
    this.proc.on('exit', () => {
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
