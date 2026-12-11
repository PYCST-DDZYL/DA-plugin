---
name: DA
description: 'Bring DA, the desktop buddy from the DA plugin, onto the screen. Use when the user types $DA (or /DA), or asks to show, call or bring back DA (for example when it did not appear or was closed). If a DA plugin note in this turn says DA has been brought onto the screen, do not run the start script: say so in one line (and go on with anything else the user asked). Otherwise, no need to open this file (the sandbox may not let you read it): just run the start script (start.ps1 or start.sh, two folders up from this skill''s folder: <plugin root>/codex) outside the sandbox (ask for escalation: it opens a window), and report the one line it prints. Windows: powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin root>/codex/start.ps1". macOS / Linux: sh "<plugin root>/codex/start.sh".'
---

# DA

Run the DA start script that sits two folders above this file (the plugin's
`codex` folder), and tell the user the one line it prints. Run nothing else.
It opens a window, so run it outside the sandbox (ask for escalation).

- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin root>/codex/start.ps1"`
- macOS / Linux: `sh "<plugin root>/codex/start.sh"`

`<plugin root>` is the folder that contains this skill's `codex/skills/da`
folder. The script returns at once; DA opens in its own window. The first
time, it downloads what DA needs (about 100 MB), which takes a minute or so.

If the script fails, tell the user the line it printed, and that typing $DA
again retries.
