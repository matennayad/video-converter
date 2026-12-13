#!/usr/bin/env bash
# Converts one slice of the video (part N of PARTS) to H.264, video only.
# Part 1 also converts the whole audio track, which is joined back at the end.
set -euo pipefail
IN=$1 PART=$2 PARTS=$3 OUT=$4
mkdir -p "$OUT"
RES=$(jq -r '.client_payload.resolution // "480"' "${GITHUB_EVENT_PATH:-/dev/null}" 2>/dev/null || echo 480)
[[ "$RES" =~ ^[0-9]+$ ]] || RES=480
if [ "$RES" = "0" ]; then
  VF="format=yuv420p"
else
  # shrink so the short side is $RES (never enlarge), keeping even sizes
  VF="scale=w='if(gte(iw,ih),-2,2*trunc(min($RES,iw)/2))':h='if(gte(iw,ih),2*trunc(min($RES,ih)/2),-2)',format=yuv420p"
fi

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")
FPS=$(ffprobe -v error -select_streams v:0 -show_entries stream=avg_frame_rate -of csv=p=0 "$IN")
# Frame-exact cuts: part p gets frames [k(p-1), k(p)). ffmpeg keeps a frame that is still on screen at
# the start time, and drops a frame that starts after the end, so start a quarter frame into frame k
# and end a quarter frame before frame k(p).
read -r START END < <(python3 - "$DUR" "$FPS" "$PART" "$PARTS" <<'PY'
import sys
from fractions import Fraction
dur = float(sys.argv[1]); p = int(sys.argv[3]); n = int(sys.argv[4])
try:
    fps = float(Fraction(sys.argv[2]))
except Exception:
    fps = 0.0
if not 1 <= fps <= 240:
    fps = 25.0
frames = dur * fps
k = lambda i: round(frames * i / n)
start = 0.0 if p == 1 else (k(p - 1) + 0.25) / fps
end = (k(p) - 0.25) / fps
print(f"{start:.6f} {end:.6f}")
PY
)
SEEK=(); [ "$PART" -gt 1 ] && SEEK=(-ss "$START")
LIMIT=(); [ "$PART" -lt "$PARTS" ] && LIMIT=(-t "$(python3 -c "print(f'{$END - $START:.6f}')")")
echo "Part $PART of $PARTS: ${START}s to ${END}s (video is ${DUR}s at ${FPS} fps)"

APID=""
if [ "$PART" = "1" ] && [ -n "$(ffprobe -v error -select_streams a:0 -show_entries stream=index -of csv=p=0 "$IN")" ]; then
  ffmpeg -nostdin -v error -i "$IN" -map 0:a:0 -vn -sn -dn -c:a aac -ac 2 -b:a 128k "$OUT/audio.m4a" &
  APID=$!
fi

ffmpeg -hide_banner -nostdin -loglevel error -stats -stats_period 20 \
  "${SEEK[@]}" -i "$IN" "${LIMIT[@]}" -map 0:v:0 -an -sn -dn \
  -vf "$VF" -fpsmax 30 \
  -c:v libx264 -preset veryfast -crf 23 -profile:v high -level 4.0 \
  "$OUT/part_$PART.mp4"
[ -n "$APID" ] && wait "$APID"
ls -l "$OUT"
