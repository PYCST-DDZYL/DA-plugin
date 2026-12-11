<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">A little buddy, "DA", who lives on your desktop and works along with Claude Code or Codex.</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-555?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-e8743b?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-555?style=for-the-badge"></a>
</p>

---

## What it does

- The busier the AI gets, the harder DA wobbles; it celebrates when the work is done
- When the AI waits for you to allow something, DA knocks on the screen; wait longer and it bounces, longer still and it falls asleep
- When idle it now and then looks around, winks, hums a tune, blows bubble gum or dozes off
- Click it and it reacts
- With several conversations open, it follows the one it was called up from; type `/DA` (`$DA` in Codex) in another to switch

## Install (Claude Code)

Send this to Claude Code, then start a new conversation:

```
Install this Claude Code plugin for me: https://github.com/PYCST-DDZYL/DA-plugin
Run in order:
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
(If the claude command isn't found, use the program that the CLAUDE_CODE_EXECPATH environment variable points to)
```

## Install (Codex)

Send this to Codex:

```
Install this Codex plugin for me: https://github.com/PYCST-DDZYL/DA-plugin
Run in order:
codex plugin marketplace add PYCST-DDZYL/DA-plugin
codex plugin add da-plugin@da-plugin
Then run the plugin's codex/start.ps1 (macOS / Linux: codex/start.sh) once, outside
the sandbox: it downloads what DA needs (about 100 MB) and brings DA up
When done, tell me to open DA plugin on the Plugins page and trust its Hooks, and that $DA calls it
```

One step is left, and it's yours (Codex runs a plugin's hooks only once you approve them):

- Codex app: the Plugins page → open DA plugin → click "Trust all" in its Hooks section
- Codex CLI: type `/hooks` and trust the DA plugin entries

After that DA comes up with every new conversation, knocks when Codex waits for your approval, and shows up in about a second when you type `$DA`.
To call it by hand, type `$DA` (Codex calls plugin skills with `$`, not `/`).

## How to use

Move: drag · Size: scroll wheel · Settings: right-click · Not showing: type `/DA` (`$DA` in Codex)

Uninstall: `claude plugin uninstall da-plugin@da-plugin` in Claude Code, `codex plugin remove da-plugin@da-plugin` in Codex
