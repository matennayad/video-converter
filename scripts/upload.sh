#!/usr/bin/env bash
# Uploads the result to Google Drive: to the upload link the Drive add-on prepared, or, when the
# phone page started the run, to a new upload it opens itself in the chosen folder.
set -euo pipefail
FILE=$1
payload() { jq -r ".client_payload.$1 // \"\"" "$GITHUB_EVENT_PATH"; }
URL=$(payload upload_url)
FOLDER=$(payload folder_id)
if [ -z "$URL" ] && [ -n "$FOLDER" ]; then
  TOKEN=$(payload token); echo "::add-mask::$TOKEN"
  META=$(jq -n --arg n "$(payload out_name)" --arg f "$FOLDER" '{name: $n, parents: [$f], mimeType: "video/mp4"}')
  URL=$(curl -sS --retry 3 -D - -o /dev/null -X POST \
    -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json; charset=UTF-8" \
    -H "X-Upload-Content-Type: video/mp4" -H "X-Upload-Content-Length: $(stat -c %s "$FILE")" \
    --data "$META" "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true" \
    | tr -d '\r' | sed -n 's/^[Ll]ocation: //p')
  if [ -z "$URL" ]; then echo "::error::Google Drive did not open an upload"; exit 1; fi
fi
if [ -z "$URL" ]; then echo "No upload link (test run): skipping upload."; exit 0; fi
echo "::add-mask::$URL"
START=$(date +%s)
HTTP=$(curl -sS --retry 3 -X PUT -H "Content-Type: video/mp4" --upload-file "$FILE" -o /dev/null -w '%{http_code}' "$URL")
if [ "$HTTP" != "200" ] && [ "$HTTP" != "201" ]; then
  echo "::error::Upload to Google Drive failed (HTTP $HTTP)"
  exit 1
fi
echo "Uploaded in $(( $(date +%s) - START ))s"
