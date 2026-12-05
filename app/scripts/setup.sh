#!/bin/sh
# DA plugin one-time setup for macOS and Linux. Needs curl and (on Linux) unzip.
#  1. downloads Electron (the window the buddy lives in), checks its SHA-256
#  2. downloads Live2D Cubism Core (Live2D's own runtime, not kept in the repo)
# Safe to run again: it skips what is already there. Exit code 0 = ready.
set -eu

VERSION=33.4.11
APP=$(cd "$(dirname "$0")/.." && pwd)
DIST="$APP/node_modules/electron/dist"
CORE="$APP/vendor/live2dcubismcore.min.js"
CORE_URL=https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js

say() { echo "[DA setup] $*"; }
die() { echo "[DA setup] ERROR: $*"; exit 1; }

case "$(uname -s)" in
  Darwin) OS=darwin; EXE="$DIST/Electron.app/Contents/MacOS/Electron"; REL=Electron.app/Contents/MacOS/Electron ;;
  Linux) OS=linux; EXE="$DIST/electron"; REL=electron ;;
  *) die "unsupported system $(uname -s)" ;;
esac
case "$(uname -m)" in
  arm64 | aarch64) ARCH=arm64 ;;
  x86_64 | amd64) ARCH=x64 ;;
  *) die "unsupported CPU $(uname -m)" ;;
esac
case "$OS-$ARCH" in
  darwin-arm64) SHA=9c763751c280b20ec93cecdc7f369bed876fc6728863a9ba5d7435096401f048 ;;
  darwin-x64) SHA=67f3b851e7583309e7bbe3e3e819b1e1c6033ab57207d838bc4ed4982ccef456 ;;
  linux-arm64) SHA=e865132767e0930f5fef8ee146b9dd83c7f8fb95ed533c4de99e7057d5de5b61 ;;
  linux-x64) SHA=212d431c7c916292311c797cd91f84467c5abd6e6983cf24b162efff64cee8a9 ;;
esac

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

if [ -f "$EXE" ]; then
  say "Electron already installed."
else
  NAME="electron-v$VERSION-$OS-$ARCH.zip"
  ZIP="${TMPDIR:-/tmp}/da-plugin-$NAME"
  if [ ! -f "$ZIP" ] || [ "$(sha256 "$ZIP")" != "$SHA" ]; then
    say "Downloading Electron $VERSION ($OS-$ARCH, about 100 MB, once)..."
    rm -f "$ZIP"
    for URL in ${ELECTRON_MIRROR:+"${ELECTRON_MIRROR%/}/$VERSION/$NAME"} \
      "https://github.com/electron/electron/releases/download/v$VERSION/$NAME" \
      "https://npmmirror.com/mirrors/electron/$VERSION/$NAME"; do
      say "Downloading $URL"
      if curl -fL --retry 2 -o "$ZIP" "$URL"; then break; fi
      rm -f "$ZIP"
    done
    [ -f "$ZIP" ] || die "Electron could not be downloaded. Check the network or proxy, then type /DA to try again."
    [ "$(sha256 "$ZIP")" = "$SHA" ] || { rm -f "$ZIP"; die "Electron download is damaged (SHA-256 mismatch). Type /DA to try again."; }
  fi
  say "Unpacking Electron..."
  rm -rf "$DIST"
  mkdir -p "$DIST"
  if [ "$OS" = darwin ]; then
    ditto -x -k "$ZIP" "$DIST" # keeps the app bundle's links
    xattr -dr com.apple.quarantine "$DIST" 2>/dev/null || true
  elif command -v unzip >/dev/null 2>&1; then
    unzip -q -o "$ZIP" -d "$DIST"
  elif command -v bsdtar >/dev/null 2>&1; then
    bsdtar -xf "$ZIP" -C "$DIST"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m zipfile -e "$ZIP" "$DIST"
  else
    die 'no tool to unzip Electron: install "unzip" (e.g. sudo apt install unzip), then type /DA.'
  fi
  chmod +x "$EXE" 2>/dev/null || true
  [ -f "$EXE" ] || die "Electron could not be unpacked into $DIST."
  printf '%s' "$REL" > "$APP/node_modules/electron/path.txt"
  rm -f "$ZIP"
  say "Electron ready."
fi

if [ -f "$CORE" ] && [ "$(wc -c < "$CORE")" -gt 100000 ]; then
  say "Cubism Core already present."
else
  mkdir -p "$(dirname "$CORE")"
  curl -fL --retry 2 -o "$CORE.part" "$CORE_URL" || { rm -f "$CORE.part"; die "Live2D Cubism Core could not be downloaded from $CORE_URL. Type /DA to try again."; }
  [ "$(wc -c < "$CORE.part")" -gt 100000 ] || { rm -f "$CORE.part"; die "Live2D Cubism Core download looks incomplete. Type /DA to try again."; }
  mv "$CORE.part" "$CORE"
  say "Cubism Core ready."
fi
say "Done."
