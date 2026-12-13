<h1 align="center">DA plugin · 奥德刚</h1>

<p align="center">A little buddy, 奥德刚 (Aodegang), who lives on your desktop and works along with Claude Code, Codex, DeepSeek Harness or Antigravity.</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-555?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-e8743b?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-555?style=for-the-badge"></a>
</p>

<p align="center">
  <img src="docs/wobble.webp" width="220" alt="The busier the AI, the harder 奥德刚 wobbles">
  <img src="docs/knock.webp" width="220" alt="It knocks when the AI waits for you">
  <img src="docs/sleep.webp" width="220" alt="Wait too long and it falls asleep">
</p>
<p align="center"><sub>The busier the AI, the harder 奥德刚 wobbles · It knocks when the AI waits for you · Wait too long and it falls asleep</sub></p>

---

## What it does

- The busier the AI gets, the harder 奥德刚 wobbles; it celebrates when the work is done
- When the AI waits for you to allow something, 奥德刚 knocks on the screen; wait longer and it bounces, longer still and it falls asleep
- When idle it now and then looks around, winks, hums a tune, blows bubble gum or dozes off
- Click it and it reacts
- With several conversations open, it follows the one it was called up from; call it once in another to switch (`/DA` in Claude Code, `$DA` in Codex, `/da` in DeepSeek Harness and Antigravity)

## Install (Claude Code)

Send this to Claude Code:

```
Install this Claude Code plugin for me: https://github.com/PYCST-DDZYL/DA-plugin
Run in order:
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
(If the claude command isn't found, use the program that the CLAUDE_CODE_EXECPATH environment variable points to)
```

Then start a new conversation and type `/DA` to call 奥德刚 up (the first time it downloads about 100 MB, so give it a minute or two). It never pops up on its own: only when you call it.

## Install (Codex)

In the ChatGPT app switch to **Codex** (not Chat or Work) and send this:

```
Install this Codex plugin for me: https://github.com/PYCST-DDZYL/DA-plugin
Run in order (if the sandbox blocks one, ask to run it outside the sandbox):
codex plugin marketplace add PYCST-DDZYL/DA-plugin
codex plugin add da-plugin@da-plugin
Then run the plugin's codex/start.ps1 once (with powershell -ExecutionPolicy Bypass -File;
macOS / Linux: codex/start.sh), outside
the sandbox: it downloads what 奥德刚 needs (about 100 MB) and brings 奥德刚 up
When done, tell me that $DA calls it
```

Once installed, type `$DA` and 奥德刚 shows up about a second after you send it (Codex's `/` menu holds only its own commands, so it's `$DA` here). While 奥德刚 is running, `$DA` in ChatGPT Chat or Work calls it too. When Codex waits for your approval, it knocks.

Trusting its hooks is also recommended (optional; it works without): in the Codex app open DA plugin on the Plugins page and click "Trust all" under Hooks; in the CLI type `/hooks`.

## Install (DeepSeek Harness)

In the DeepSeek Harness desktop app, send this:

```
Install this plugin for me: https://github.com/PYCST-DDZYL/DA-plugin
Use plugin_manager's install_bundle with target github:PYCST-DDZYL/DA-plugin
```

Then open a new conversation and type `/da` to call 奥德刚 (the first time it downloads about 100 MB and shows up by itself a minute or two later). When DeepSeek waits for your approval or an answer, it knocks. You can also install it yourself: Plugins → Add plugin, then enter `github:PYCST-DDZYL/DA-plugin`.

## Install (Antigravity)

In Antigravity (the desktop app, the agy CLI or the IDE), send this:

```
Install this Antigravity plugin for me: https://github.com/PYCST-DDZYL/DA-plugin
git clone it into ~/.gemini/config/plugins/da-plugin (on Windows %USERPROFILE%\.gemini\config\plugins\da-plugin; if it is already there, git pull inside it)
```

Then open a new conversation and type `/da` to call 奥德刚 (the first time it downloads about 100 MB; Antigravity waits for it).

## How to use

Move: drag · Size: scroll wheel · Settings: right-click · Not showing: `/DA` in Claude Code, `$DA` in Codex, `/da` in DeepSeek Harness and Antigravity

By default 奥德刚 shows in every app. To have it show only while Claude Code or Codex is in front, right-click → Display, and turn off "Show in every app".

Tested on Windows and macOS; Linux should work but has not been tried on a real machine.

If something goes wrong: 奥德刚 writes why it quit to `%USERPROFILE%\.da-plugin\da.log` (macOS / Linux: `~/.da-plugin/da.log`); attach it to an issue.

Uninstall: `claude plugin uninstall da-plugin@da-plugin` in Claude Code, `codex plugin remove da-plugin@da-plugin` in Codex, remove da-plugin on the Plugins page in DeepSeek Harness, delete the `~/.gemini/config/plugins/da-plugin` folder for Antigravity
