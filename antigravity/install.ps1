# DA plugin, Antigravity (Windows): puts a "da" skill in Antigravity's own
# skills folder (~/.gemini/config/skills, which Claude Code and Codex don't
# read), so /da shows in Antigravity's / menu. Run once after installing;
# hook.ps1 also runs it at every conversation start to keep it current.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$start = Join-Path $root 'antigravity\start.ps1'
$dir = Join-Path $env:USERPROFILE '.gemini\config\skills\da'
$body = @"
---
name: da
description: 把 DA（奥德刚）叫出来 / Bring up DA, the desktop buddy
---

Run this command (outside any sandbox; the first run downloads about 100 MB and can take a few minutes, so let it finish):

powershell -NoProfile -ExecutionPolicy Bypass -File "$start"

Then reply with the one line it prints, and do nothing else.
"@
$file = Join-Path $dir 'SKILL.md'
if (-not (Test-Path $file) -or (Get-Content -Raw $file) -ne $body) {
  New-Item -ItemType Directory -Force $dir | Out-Null
  [IO.File]::WriteAllText($file, $body, (New-Object Text.UTF8Encoding $false))
}
Write-Output "DA: /da is ready in Antigravity (open a new conversation)."
