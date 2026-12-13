#!/bin/sh
# DA plugin, Antigravity (macOS, Linux): SessionStart hook; see hook.ps1.
ROOT=${PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}
cat >/dev/null
# keep the "da" skill (/da in the / menu) in place and current
sh "$ROOT/antigravity/install.sh" >/dev/null 2>&1
# one fixed command for every conversation; start.sh finds the conversation
CMD="sh \\\"$ROOT/antigravity/start.sh\\\""
printf '{"injectSteps":[{"systemMessage":{"systemMessage":"DA plugin: when the user'"'"'s whole message is /da or $DA (a call for DA, the desktop buddy), run this command (outside any sandbox; the first run downloads about 100 MB and can take a few minutes, so let it finish): %s\\nThen reply with the one line it prints, and do nothing else for that message."}}]}' "$CMD"
