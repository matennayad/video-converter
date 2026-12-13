#!/usr/bin/env bash
# Joins the converted parts (and the audio) into one MP4.
set -euo pipefail
DIR=$1 PARTS=$2 RESULT=$3
: > "$DIR/list.txt"
for i in $(seq 1 "$PARTS"); do
  [ -f "$DIR/part_$i.mp4" ] || { echo "::error::Part $i is missing"; exit 1; }
  echo "file 'part_$i.mp4'" >> "$DIR/list.txt"
done
if [ -f "$DIR/audio.m4a" ]; then
  ffmpeg -hide_banner -nostdin -v error -f concat -safe 0 -i "$DIR/list.txt" -i "$DIR/audio.m4a" \
    -map 0:v -map 1:a -c copy -movflags +faststart "$RESULT"
else
  ffmpeg -hide_banner -nostdin -v error -f concat -safe 0 -i "$DIR/list.txt" \
    -map 0:v -c copy -movflags +faststart "$RESULT"
fi
ls -lh "$RESULT"
ffprobe -v error -show_entries format=duration:stream=codec_type,codec_name,width,height,nb_frames,duration -of compact "$RESULT"
