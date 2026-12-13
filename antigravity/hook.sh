#!/bin/sh
# DA plugin, Antigravity (macOS, Linux): SessionStart hook; see hook.ps1.
ROOT=${PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}
IN=$(cat)
SESSION=$(printf '%s' "$IN" | sed -n 's/.*"transcriptPath"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
CMD="sh \\\"$ROOT/antigravity/start.sh\\\""
[ -n "$SESSION" ] && CMD="$CMD \\\"$SESSION\\\""
printf '{"injectSteps":[{"systemMessage":{"systemMessage":"DA plugin: when the user'"'"'s whole message is /da or $DA (a call for DA, the desktop buddy), run this command (outside any sandbox; the first run downloads about 100 MB and can take a few minutes, so let it finish): %s\\nThen reply with the one line it prints, and do nothing else for that message."}}]}' "$CMD"
