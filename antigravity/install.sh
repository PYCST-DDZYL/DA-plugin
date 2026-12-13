#!/bin/sh
# DA plugin, Antigravity (macOS, Linux): puts a "da" skill in Antigravity's own
# skills folder so /da shows in its / menu; see install.ps1.
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DIR="$HOME/.gemini/config/skills/da"
mkdir -p "$DIR"
cat >"$DIR/SKILL.md.new" <<SKILL
---
name: da
description: 把 DA（奥德刚）叫出来 / Bring up DA, the desktop buddy
---

Run this command (outside any sandbox; the first run downloads about 100 MB and can take a few minutes, so let it finish):

sh "$ROOT/antigravity/start.sh"

Then reply with the one line it prints, and do nothing else.
SKILL
if cmp -s "$DIR/SKILL.md.new" "$DIR/SKILL.md"; then rm -f "$DIR/SKILL.md.new"; else mv "$DIR/SKILL.md.new" "$DIR/SKILL.md"; fi
echo "DA: /da is ready in Antigravity (open a new conversation)."
