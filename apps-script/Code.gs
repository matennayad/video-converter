/**
 * ממיר וידאו בענן: בוחרים סרטונים מגוגל דרייב, והם מומרים ל-H.264 קל ב-GitHub Actions.
 *
 * הגדרות (הגדרות הפרויקט ⚙️ > מאפייני סקריפט):
 *   GITHUB_TOKEN  - מפתח הגישה מ-GitHub
 *   GITHUB_REPO   - שם המשתמש/שם המאגר, למשל: myname/video-converter
 */

const SUFFIX = '_קל.mp4';

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('ממיר וידאו')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function settings_() {
  const p = PropertiesService.getScriptProperties();
  const token = (p.getProperty('GITHUB_TOKEN') || '').trim();
  const repo = (p.getProperty('GITHUB_REPO') || '').trim();
  if (!token || !repo) {
    throw new Error('חסרות הגדרות: GITHUB_TOKEN ו-GITHUB_REPO (בהגדרות הפרויקט > מאפייני סקריפט)');
  }
  return {token: token, repo: repo};
}

function github_(path, options) {
  const s = settings_();
  options = options || {};
  options.headers = {
    Authorization: 'Bearer ' + s.token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  options.muteHttpExceptions = true;
  return UrlFetchApp.fetch('https://api.github.com/repos/' + s.repo + path, options);
}

/** הסרטונים בדרייב, מהחדש לישן. סרטונים שכבר הומרו מסומנים. */
function listVideos() {
  const all = [];
  const it = DriveApp.searchFiles('mimeType contains "video/" and trashed = false');
  while (it.hasNext() && all.length < 500) {
    const f = it.next();
    all.push({id: f.getId(), name: f.getName(), size: f.getSize(), date: f.getLastUpdated().getTime()});
  }
  const converted = {};
  all.forEach(v => { if (v.name.endsWith(SUFFIX)) converted[v.name] = true; });
  const list = all.filter(v => !v.name.endsWith(SUFFIX));
  list.forEach(v => { v.done = !!converted[baseName_(v.name) + SUFFIX]; });
  list.sort((a, b) => b.date - a.date);
  return list.slice(0, 150);
}

function baseName_(name) {
  return name.replace(/\.[^.]+$/, '');
}

/** שולח כל סרטון מסומן להמרה. resolution: 480 / 720 / 0 (מקורית). */
function convertVideos(ids, resolution) {
  settings_(); // check the settings before doing anything
  const driveToken = ScriptApp.getOAuthToken(); // valid ~1 hour: enough for the cloud to download the file
  const started = [];
  ids.forEach(id => {
    const f = DriveApp.getFileById(id);
    const parents = f.getParents();
    const folderId = parents.hasNext() ? parents.next().getId() : DriveApp.getRootFolder().getId();
    const outName = baseName_(f.getName()) + SUFFIX;

    // An upload link for the new file only, in the same folder. It works without the token later on,
    // so the upload succeeds even if the conversion takes more than an hour.
    const session = UrlFetchApp.fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
        method: 'post',
        contentType: 'application/json; charset=UTF-8',
        headers: {Authorization: 'Bearer ' + driveToken, 'X-Upload-Content-Type': 'video/mp4'},
        payload: JSON.stringify({name: outName, parents: [folderId]}),
        muteHttpExceptions: true
      });
    if (session.getResponseCode() !== 200) {
      throw new Error('לא הצלחתי להכין את הקובץ החדש בדרייב: ' + session.getContentText());
    }
    const h = session.getAllHeaders();
    const uploadUrl = h['Location'] || h['location'];

    const r = github_('/dispatches', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        event_type: 'convert',
        client_payload: {
          file_id: id,
          name: f.getName(),
          token: driveToken,
          upload_url: uploadUrl,
          resolution: String(resolution)
        }
      })
    });
    if (r.getResponseCode() !== 204) {
      throw new Error('GitHub סירב (' + r.getResponseCode() + '): ' + r.getContentText());
    }
    started.push(f.getName());
  });
  return started;
}

/** ההמרות האחרונות והמצב שלהן. */
function recentRuns() {
  const r = github_('/actions/runs?per_page=15');
  if (r.getResponseCode() !== 200) {
    throw new Error('לא הצלחתי לקרוא את המצב מ-GitHub (' + r.getResponseCode() + ')');
  }
  return JSON.parse(r.getContentText()).workflow_runs.map(w => ({
    title: w.display_title,
    status: w.status,
    conclusion: w.conclusion,
    started: w.run_started_at || w.created_at,
    updated: w.updated_at,
    url: w.html_url
  }));
}
