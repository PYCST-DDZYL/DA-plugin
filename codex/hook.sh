#!/bin/sh
# DA plugin, Codex hooks (macOS, Linux). Same as hook.ps1: one script for every
# event in codex/hooks.json. Prints nothing, except a note for the model when
# the prompt is a $DA call (the hook opens the buddy itself), and always exits 0.
EVENT=${1:-}
DIR=$(cd "$(dirname "$0")" && pwd)
RAW=$(cat 2>/dev/null || true)
SID=$(printf '%s' "$RAW" | sed -n 's/.*"session_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 | tr -cd 'A-Za-z0-9_-')
[ -n "$SID" ] || SID=session
ASK="$HOME/.da-plugin/ask"
FLAG="$ASK/.da-ask-codex-$SID"
PIDF="$ASK/.codex-pid-$SID" # found once at session start

# Codex's own process: the first ancestor named codex*, then up through any
# codex* parents (helpers come and go; the session's codex stays).
codex_pid() {
  p=$$
  i=0
  found=0
  while [ "$i" -lt 16 ] && [ -n "$p" ] && [ "$p" -gt 1 ] 2>/dev/null; do
    name=$(ps -o comm= -p "$p" 2>/dev/null | sed 's#.*/##')
    case "$name" in
      codex*) found=$p ;;
      *) [ "$found" != 0 ] && break ;;
    esac
    p=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')
    i=$((i + 1))
  done
  echo "$found"
}

now_ms() { echo "$(date +%s)000"; }

case "$EVENT" in
  PermissionRequest)
    CP=$(cat "$PIDF" 2>/dev/null)
    [ -n "$CP" ] || CP=$(codex_pid)
    mkdir -p "$ASK" && printf '%s %s' "$(now_ms)" "$CP" >"$FLAG" ;;
  PostToolUse)
    # only an ask older than a moment (not one for a call made alongside)
    if [ -f "$FLAG" ]; then
      made=$(cut -d' ' -f1 "$FLAG" 2>/dev/null)
      [ $(( $(date +%s) - made / 1000 )) -ge 2 ] 2>/dev/null && rm -f "$FLAG"
    fi ;;
  SessionStart)
    case "$RAW" in *'"source":"compact"'* | *'"source": "compact"'*) exit 0 ;; esac
    TP=$(printf '%s' "$RAW" | sed -n 's/.*"transcript_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
    CP=$(codex_pid)
    mkdir -p "$ASK" && printf '%s' "$CP" >"$PIDF"
    nohup /bin/sh "$DIR/start.sh" "$CP" "${TP:-$SID}" auto >/dev/null 2>&1 & ;;
  UserPromptSubmit)
    rm -f "$FLAG"
    PR=$(printf '%s' "$RAW" | sed -n 's/.*"prompt"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
    if printf '%s' "$PR" | grep -Eiq '(^|[[:space:][(])[$/](da-plugin:)?da(]|[[:space:]]|$)'; then
      TP=$(printf '%s' "$RAW" | sed -n 's/.*"transcript_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
      CP=$(cat "$PIDF" 2>/dev/null)
      [ -n "$CP" ] || CP=$(codex_pid)
      nohup /bin/sh "$DIR/start.sh" "$CP" "${TP:-$SID}" >/dev/null 2>&1 &
      printf '%s' '{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"DA plugin: DA has already been brought onto the screen for this conversation. Do not run the start script or anything else; just reply with one short line saying DA is here (drag to move, scroll to resize, right-click for settings)."}}'
    fi ;;
  SessionEnd)
    rm -f "$FLAG" "$PIDF" ;;
  *)
    rm -f "$FLAG" ;;
esac
exit 0
