---
name: DA
description: 'Bring DA, the desktop buddy from the DA plugin, onto the screen. Use when the user types $DA or /DA, or asks to show, call or bring back DA (for example when it did not appear or was closed). No need to open this file. If a DA plugin note in this turn says DA has been brought onto the screen, just say so in one line. Otherwise first run the check script inside the sandbox (it only reads a file): Windows: powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin root>/codex/here.ps1"; macOS / Linux: sh "<plugin root>/codex/here.sh" (<plugin root> is two folders up from this skill''s folder). If it prints "DA is here", reply with that one line and stop. Only if it says DA is not up, run the start script outside the sandbox (ask for escalation: it opens a window): powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin root>/codex/start.ps1", or sh "<plugin root>/codex/start.sh", and report the one line it prints. Then go on with anything else the user asked.'
---

# DA

DA usually shows itself the moment the user sends $DA or /DA: it reads the
chat. So first run the check script, inside the sandbox (it only reads a file):

- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin root>/codex/here.ps1"`
- macOS / Linux: `sh "<plugin root>/codex/here.sh"`

If it prints "DA is here", reply with that one line. Run nothing else.

Otherwise run the start script, outside the sandbox (ask for escalation: it
opens a window), and tell the user the one line it prints:

- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin root>/codex/start.ps1"`
- macOS / Linux: `sh "<plugin root>/codex/start.sh"`

`<plugin root>` is the folder that contains this skill's `codex/skills/da`
folder. The first time, the start script downloads what DA needs (about
100 MB), which takes a minute or so.

If the script fails, tell the user the line it printed, and that typing $DA
again retries.
