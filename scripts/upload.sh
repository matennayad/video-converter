#!/usr/bin/env bash
# Uploads the result to the Google Drive file prepared by the add-on.
set -euo pipefail
FILE=$1
URL=$(jq -r '.client_payload.upload_url // ""' "$GITHUB_EVENT_PATH")
if [ -z "$URL" ]; then echo "No upload link (test run): skipping upload."; exit 0; fi
echo "::add-mask::$URL"
START=$(date +%s)
HTTP=$(curl -sS --retry 3 -X PUT -H "Content-Type: video/mp4" --upload-file "$FILE" -o /dev/null -w '%{http_code}' "$URL")
if [ "$HTTP" != "200" ] && [ "$HTTP" != "201" ]; then
  echo "::error::Upload to Google Drive failed (HTTP $HTTP)"
  exit 1
fi
echo "Uploaded in $(( $(date +%s) - START ))s"
