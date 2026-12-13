#!/bin/sh
# DA plugin, Antigravity (macOS, Linux): bring DA up and have it follow this
# conversation; set it up first if needed. Run by the agent on /da
# (start.sh [transcript]). Prints one line.
SESSION=$(printf '%s' "${1:-}" | sed 's#transcript_full\.jsonl$#transcript.jsonl#')
ROOT=$(cd "$(dirname "$0")/.." && pwd)
APP="$ROOT/app"
case "$(uname -s)" in
  Darwin) EXE="$APP/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ;;
  *) EXE="$APP/node_modules/electron/dist/electron" ;;
esac
CORE="$APP/vendor/live2dcubismcore.min.js"
# not given: the conversation that just asked, i.e. the newest step log,
# preferring one whose last steps run this script
if [ -z "$SESSION" ]; then
  LOGS=$(ls -t "$HOME"/.gemini/antigravity*/brain/*/.system_generated/logs/transcript.jsonl 2>/dev/null | head -n 4)
  SESSION=$(printf '%s\n' "$LOGS" | while IFS= read -r f; do
    [ -n "$f" ] && tail -c 8192 "$f" 2>/dev/null | grep -q 'antigravity/start\.sh' && { printf '%s' "$f"; break; }
  done)
  [ -z "$SESSION" ] && SESSION=$(printf '%s\n' "$LOGS" | head -n 1)
fi

AGY_PID=0
p=$$
i=0
while [ "$i" -lt 24 ] && [ -n "$p" ] && [ "$p" -gt 1 ] 2>/dev/null; do
  case "$(ps -o comm= -p "$p" 2>/dev/null | sed 's#.*/##' | tr 'A-Z' 'a-z')" in
    antigravity* | agy* | language_server*) AGY_PID=$p ;;
    *) [ "$AGY_PID" != 0 ] && break ;;
  esac
  p=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')
  i=$((i + 1))
done

if [ ! -f "$EXE" ] || [ ! -f "$CORE" ]; then
  LOCK="$APP/.setup-lock"
  since=$(cat "$LOCK" 2>/dev/null || echo 0)
  now=$(date +%s)000
  if [ $((now - ${since:-0})) -lt 600000 ] 2>/dev/null; then echo "DA is being set up by another conversation; type /da again in a minute."; exit 0; fi
  echo "$now" >"$LOCK"
  if ! /bin/sh "$APP/scripts/setup.sh" >/dev/null 2>&1; then echo 0 >"$LOCK"; echo 'DA setup failed (network?). Type /da to try again.'; exit 1; fi
  echo 0 >"$LOCK"
fi

set --
[ "$AGY_PID" != 0 ] && set -- "$@" "--claude-pid=$AGY_PID"
[ -n "$SESSION" ] && set -- "$@" "--session=$SESSION"
set -- "$@" --summon
# its own session, so it outlives the command Antigravity ran (where setsid exists)
if command -v setsid >/dev/null 2>&1; then
  setsid nohup "$EXE" "$APP" "$@" >/dev/null 2>&1 &
else
  nohup "$EXE" "$APP" "$@" >/dev/null 2>&1 &
fi
echo "DA is here: drag to move, scroll to resize, right-click for settings."
