#!/bin/sh
# DA plugin, Codex (macOS / Linux): did DA already come up? See here.ps1.
f="$HOME/.da-plugin/summoned"
if [ -f "$f" ] && [ -n "$(find "$f" -mmin -2 2>/dev/null)" ]; then
  echo 'DA is here: drag to move, scroll to resize, right-click for settings.'
else
  echo 'DA is not up yet: run the start script.'
fi
