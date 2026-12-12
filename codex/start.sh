#!/bin/sh
# DA plugin, Codex (macOS, Linux): open the buddy; set it up first if needed.
# Run by hook.sh at session start (start.sh <pid> <session> auto: only tells a
# DA that is already out that this conversation is there; sets nothing up and
# opens nothing), and by the $DA skill (no arguments: DA comes up and follows
# this conversation from now on). Prints one line.
CODEX_PID=${1:-0}
SESSION=${2:-}
AUTO=${3:-}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
APP="$ROOT/app"
case "$(uname -s)" in
  Darwin) EXE="$APP/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ;;
  *) EXE="$APP/node_modules/electron/dist/electron" ;;
esac
CORE="$APP/vendor/live2dcubismcore.min.js"

if [ "$CODEX_PID" = 0 ]; then
  p=$$
  i=0
  while [ "$i" -lt 16 ] && [ -n "$p" ] && [ "$p" -gt 1 ] 2>/dev/null; do
    case "$(ps -o comm= -p "$p" 2>/dev/null | sed 's#.*/##')" in
      codex*) CODEX_PID=$p ;;
      *) [ "$CODEX_PID" != 0 ] && break ;;
    esac
    p=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')
    i=$((i + 1))
  done
fi

if [ ! -f "$EXE" ] || [ ! -f "$CORE" ]; then
  [ "$AUTO" = auto ] && exit 0 # not a call: no download, no DA
  LOCK="$APP/.setup-lock"
  since=$(cat "$LOCK" 2>/dev/null || echo 0)
  now=$(date +%s)000 # milliseconds, as the Claude Code side writes it
  if [ $((now - ${since:-0})) -lt 600000 ] 2>/dev/null; then echo "DA is being set up by another session; it will appear when ready."; exit 0; fi
  echo "$now" >"$LOCK"
  if ! /bin/sh "$APP/scripts/setup.sh" >/dev/null 2>&1; then echo 0 >"$LOCK"; echo 'DA setup failed (network?). Type $DA to try again.'; exit 1; fi
  echo 0 >"$LOCK"
fi

set -- "--codex-home=${CODEX_HOME:-$HOME/.codex}"
[ "$CODEX_PID" != 0 ] && set -- "$@" "--claude-pid=$CODEX_PID"
[ -n "$SESSION" ] && set -- "$@" "--session=$SESSION"
if [ "$AUTO" = auto ]; then set -- "$@" --if-running; else set -- "$@" --summon; fi
nohup "$EXE" "$APP" "$@" >/dev/null 2>&1 &
echo "DA is here: drag to move, scroll to resize, right-click for settings."
