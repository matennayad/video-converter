#!/usr/bin/env bash
# Makes ffmpeg available: from this repository's cache if there, else a ready-made build
# (a few seconds), else the slower system install.
set -euo pipefail
BIN="$HOME/ffbin"
if [ ! -x "$BIN/ffmpeg" ]; then
  mkdir -p "$BIN"
  if ! curl -sSfL --retry 1 --max-time 60 --speed-limit 1000000 --speed-time 15 https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz \
       | tar -xJ -C "$BIN" --strip-components=1 --wildcards '*/ffmpeg' '*/ffprobe'; then
    echo "::warning::Ready-made ffmpeg not available; installing the system one (slower)"
    rm -rf "$BIN"
    sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg > /dev/null
  fi
fi
[ -x "$BIN/ffmpeg" ] && echo "$BIN" >> "${GITHUB_PATH:-/dev/null}"
PATH="$BIN:$PATH" ffmpeg -version | head -1
