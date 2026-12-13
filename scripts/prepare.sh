#!/usr/bin/env bash
# Gets ffmpeg and checks that the video can be read from Google Drive (or makes a test video).
# The video itself is not downloaded here: each part reads only its own stretch of it.
# The Drive token is read from the request itself, so it never appears in the log.
set -euo pipefail
payload() { jq -r ".client_payload.$1 // \"\"" "$GITHUB_EVENT_PATH"; }
FILE_ID=$(payload file_id)
TOKEN=$(payload token)
[ -n "$TOKEN" ] && echo "::add-mask::$TOKEN"
DIR=$(dirname "$0")
"$DIR/ffmpeg.sh"
export PATH="$HOME/ffbin:$PATH"

if [ "$FILE_ID" = "selftest" ]; then
  SECS=$(payload test_seconds); SECS=${SECS:-120}
  echo "Making a ${SECS}s test video (H.265 10-bit, 1920x804, 5.1 audio)"
  ffmpeg -v error -f lavfi -i "testsrc2=size=1920x804:rate=24" -f lavfi -i "sine=f=440:sample_rate=48000" \
    -filter_complex "[1]pan=5.1|c0=c0|c1=c0|c2=c0|c3=c0|c4=c0|c5=c0[a]" -map 0:v -map "[a]" -t "$SECS" \
    -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le -x265-params log-level=error -c:a aac -f mp4 input.video
else
  HTTP=$(curl -sS --retry 3 -r 0-1023 -o /tmp/head.bin -w '%{http_code}' -H "Authorization: Bearer $TOKEN" \
    "https://www.googleapis.com/drive/v3/files/$FILE_ID?alt=media&supportsAllDrives=true")
  if [ "$HTTP" != "206" ] && [ "$HTTP" != "200" ]; then
    echo "::error::Google Drive refused the download (HTTP $HTTP): $(head -c 600 /tmp/head.bin | tr '\n' ' ')"
    exit 1
  fi
  if [ "$(stat -c %s /tmp/head.bin)" -lt 1024 ]; then
    echo "::error::The file in Google Drive is empty or broken."
    exit 1
  fi
  echo "Google Drive file is readable"
fi
