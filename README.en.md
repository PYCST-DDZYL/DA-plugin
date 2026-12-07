<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">
  A little Live2D buddy, "DA", who lives on your desktop and works along with Claude Code.<br>
</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-555?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-e8743b?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-555?style=for-the-badge"></a>
</p>

---

## Install

Send this to Claude Code. Once it's installed, **start a new conversation** and DA appears:

```
Install this Claude Code plugin for me: https://github.com/PYCST-DDZYL/DA-plugin
Run, in order:
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
(If the claude command isn't found, use the program that the CLAUDE_CODE_EXECPATH environment variable points to instead.)
```

The first time, it downloads about 100 MB of components, usually within a minute.

## How to use

- **Call DA**: type `/DA` in Claude Code (lowercase `/da` works too)
- **Move**: hold the left mouse button and drag
- **Resize**: mouse wheel
- **Settings**: right-click DA

The settings panel is in Chinese for now:

- **显示方式 (Display)**: with 「一直留在桌面」 (always on desktop) on, DA is visible everywhere; off, DA only shows while Claude Code is in front, hides when you switch to Chat, a browser or any other app, and leaves when Claude Code closes
- **大小与位置 (Size & position)**: resize, or send DA back to the bottom-right corner
- **试晃一遍 (Demo)**: plays every animation once
- **找回与退出 (Find & quit)**: quit DA

## FAQ

**DA didn't show up?** Type `/DA` in Claude Code. DA appears, or you're told which step failed (usually the network: check your proxy, then type `/DA` again).

**Update?** Ask Claude Code to run `claude plugin marketplace update da-plugin` and `claude plugin update da-plugin@da-plugin`, then start a new conversation.

**Uninstall?** Ask Claude Code to run `claude plugin uninstall da-plugin@da-plugin`.

**Does it upload my data?** No. It only checks, on your own computer, whether Claude is working. It never reads your conversations.

**Does it work on Mac?** It installs and runs, but hasn't been tested on a real Mac yet. Hiding when you switch apps only works on Windows for now; on a Mac with 「一直留在桌面」 off, DA stays visible as long as Claude Code is open.
