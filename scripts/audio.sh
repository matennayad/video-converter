#!/usr/bin/env bash
# Converts the whole sound track to stereo AAC, on its own machine, while the picture parts convert.
set -euo pipefail
OUT=$1
mkdir -p "$OUT"
payload() { jq -r ".client_payload.$1 // \"\"" "$GITHUB_EVENT_PATH"; }
FILE_ID=$(payload file_id)
TOKEN=$(payload token)
[ -n "$TOKEN" ] && echo "::add-mask::$TOKEN"
if [ "$FILE_ID" = "selftest" ]; then
  python3 "$(dirname "$0")/serve.py" 8765 input.video > /dev/null 2>&1 &
else
  python3 "$(dirname "$0")/serve.py" 8765 > /dev/null 2>&1 &
fi
for _ in $(seq 50); do curl -s -o /dev/null -r 0-0 http://127.0.0.1:8765/v && break; sleep 0.2; done
IN="http://127.0.0.1:8765/video"
NET=(-reconnect 1 -reconnect_on_network_error 1 -reconnect_delay_max 10)
START=$(date +%s)
if [ -n "$(ffprobe -v error "${NET[@]}" -select_streams a:0 -show_entries stream=index -of csv=p=0 "$IN")" ]; then
  ffmpeg -hide_banner -nostdin -v error "${NET[@]}" -i "$IN" -map 0:a:0 -vn -sn -dn \
    -c:a aac -ac 2 -b:a 128k "$OUT/audio.m4a"
  echo "Sound converted in $(( $(date +%s) - START ))s"
else
  echo "This video has no sound" > "$OUT/no-audio.txt"
  echo "No sound track"
fi
