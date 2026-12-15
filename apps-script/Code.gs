/*
==========================================================================
🎬 ממיר ומעתיק: תוסף לגוגל דרייב

שני כלים בסמל אחד בסרגל שבצד הדרייב:
• 📄 העתקה ו-📦 ZIP של קבצים מסומנים, לתיקייה יומית ב"יוצר עותקים".
• 🎬 המרת סרטונים: ממיר סרטונים כבדים (למשל H.265) לקובץ H.264 קל שכל טלפון מנגן בלי קרטועים.
ההמרה רצה בענן (GitHub). הקובץ החדש (עם הסיומת "_קל.mp4") מופיע באותה תיקייה,
או, אם הסרטון שותף איתכם, בתיקייה "סרטונים מומרים" בדרייב שלכם.

התקנה (פעם אחת):
1️⃣ הגדרות הפרויקט ⚙️ ← מאפייני סקריפט:
     GITHUB_TOKEN = מפתח הגישה מ-GitHub
     GITHUB_REPO  = matennayad/video-converter
2️⃣ לחצו על הכפתור הכחול "לפריסה" ← "בדיקת הפריסות" ← "להתקין" ← "סיום"
3️⃣ בגוגל דרייב, בסרגל שבצד, יופיע סמל חדש.
   מסמנים קובץ, לוחצים על הסמל, ובוחרים: העתקה, ZIP, או (לסרטון) "המר ל-H.264".
4️⃣ להמרה מהטלפון: ⏰ טריגרים ← הוספת טריגר ← pollRequests, מבוסס-זמן, טיימר דקות, כל דקה.
==========================================================================
*/

const SUFFIX = '_קל.mp4';
const SHARED_OUTPUT_FOLDER = 'סרטונים מומרים'; // for videos that someone else shared with you
const MAX_PARTS = 19; // the most machines one video's picture is split across (one more converts the sound; GitHub runs 20 at a time)

// ------------------------------------------------------------------ cards

function onHomepage(e) {
  const card = CardService.newCardBuilder()
    .setHeader(CardService.newCardHeader().setTitle('🎬 ממיר וידאו'));
  card.addSection(CardService.newCardSection().addWidget(CardService.newTextParagraph()
    .setText('סמנו קבצים בדרייב כדי להעתיק אותם או ליצור ZIP, או סרטון כדי להמיר אותו לקובץ קל שמתנגן חלק בטלפון.')));
  card.addSection(runsSection_());
  return card.build();
}

function onDriveItemsSelected(e) {
  requireAllPermissions_();
  const items = selectedItems_(e);
  const videos = items.filter(i => isVideoMime_(i.mimeType) || i.mimeType === 'application/vnd.google-apps.shortcut');
  if (!videos.length) {
    const card = CardService.newCardBuilder()
      .setHeader(CardService.newCardHeader().setTitle('🗂️ ממיר ומעתיק'));
    card.addSection(CardService.newCardSection().addWidget(CardService.newTextParagraph()
      .setText(items.length === 1 ? 'נבחר פריט אחד' : 'נבחרו ' + items.length + ' פריטים')));
    card.addSection(copierSection_());
    card.addSection(runsSection_());
    return card.build();
  }

  const card = CardService.newCardBuilder().setHeader(CardService.newCardHeader()
    .setTitle('🎬 ממיר וידאו')
    .setSubtitle(videos.length === 1 ? 'נבחר סרטון אחד' : 'נבחרו ' + videos.length + ' סרטונים'));

  const s = CardService.newCardSection();
  videos.slice(0, 8).forEach(v => s.addWidget(CardService.newDecoratedText().setText(v.title).setWrapText(true)));
  if (videos.length > 8) s.addWidget(CardService.newTextParagraph().setText('ועוד ' + (videos.length - 8) + '...'));

  s.addWidget(CardService.newSelectionInput()
    .setType(CardService.SelectionInputType.DROPDOWN)
    .setTitle('רזולוציה')
    .setFieldName('res')
    .addItem('480p (מומלץ לטלפון)', '480', true)
    .addItem('720p', '720', false)
    .addItem('מקורית', '0', false));

  s.addWidget(CardService.newTextButton()
    .setText('▶️ המר ל-H.264')
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
    .setBackgroundColor('#216ec8')
    .setOnClickAction(CardService.newAction().setFunctionName('onConvert')));
  card.addSection(s);
  card.addSection(copierSection_());
  card.addSection(runsSection_());
  return card.build();
}

/** כפתורי ההעתקה וה-ZIP (המעתיק המהיר) */
function copierSection_() {
  const s = CardService.newCardSection().setHeader('העתקה');
  s.addWidget(CardService.newTextButton()
    .setText('📄 העתק לאחסון (בתיקייה יומית)')
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
    .setBackgroundColor('#4285F4')
    .setOnClickAction(CardService.newAction().setFunctionName('processCopy')));
  s.addWidget(CardService.newTextButton()
    .setText('📦 צור ZIP (בתיקייה יומית)')
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
    .setBackgroundColor('#E37400')
    .setOnClickAction(CardService.newAction().setFunctionName('processZip')));
  return s;
}

const REQUIRED_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/script.external_request'
];

/**
 * If some permissions were left unticked on Google's consent screen, show the
 * "authorize" card so the user can grant them, instead of failing later.
 */
function requireAllPermissions_() {
  const info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
  let missing = info.getAuthorizationStatus() === ScriptApp.AuthorizationStatus.REQUIRED;
  if (!missing && typeof info.getAuthorizedScopes === 'function') {
    const granted = info.getAuthorizedScopes() || [];
    missing = REQUIRED_SCOPES.some(sc => granted.indexOf(sc) < 0);
  }
  if (missing) {
    CardService.newAuthorizationException()
      .setAuthorizationUrl(info.getAuthorizationUrl())
      .setResourceDisplayName('ממיר וידאו')
      .throwException();
  }
}

function onConvert(e) {
  requireAllPermissions_();
  const ids = selectedItems_(e).map(i => i.id);
  const inputs = (e.commonEventObject && e.commonEventObject.formInputs) || {};
  const res = inputs.res ? inputs.res.stringInputs.value[0] : '480';

  let result;
  try {
    result = convertVideos(ids, res);
  } catch (err) {
    return notify_('❌ ' + err.message);
  }

  const card = CardService.newCardBuilder()
    .setHeader(CardService.newCardHeader().setTitle(result.started.length ? '✅ נשלח להמרה' : '❌ לא נשלח'));
  const s = CardService.newCardSection();
  if (result.problems.length) {
    s.addWidget(CardService.newTextParagraph().setText('<b>❌ לא נשלחו:</b><br>' + result.problems.map(esc_).join('<br>')));
  }
  if (result.started.length) {
    s.addWidget(CardService.newTextParagraph().setText('<b>נשלחו להמרה:</b><br>' + result.started.map(esc_).join('<br>')));
    const when = result.minutes ? 'בעוד כ-' + result.minutes + ' דקות' : 'בעוד כמה דקות';
    s.addWidget(CardService.newTextParagraph().setText(
      when + ' יופיע קובץ חדש עם הסיומת <b>' + SUFFIX + '</b> בתיקייה: <b>' +
      result.folders.map(esc_).join(', ') + '</b><br>אפשר לסגור את החלון.'));
  }
  if (result.skipped.length) {
    s.addWidget(CardService.newTextParagraph().setText('<b>דולגו (לא סרטון):</b><br>' + result.skipped.map(esc_).join('<br>')));
  }
  s.addWidget(CardService.newTextButton().setText('🔄 חזרה')
    .setOnClickAction(CardService.newAction().setFunctionName('popToRoot')));
  card.addSection(s);
  card.addSection(runsSection_());

  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().pushCard(card.build()))
    .setNotification(CardService.newNotification().setText(result.started.length ? 'נשלח להמרה' : 'לא נשלח דבר'))
    .build();
}

function onRefresh(e) {
  const card = selectedItems_(e).length ? onDriveItemsSelected(e) : onHomepage(e);
  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().updateCard(card))
    .build();
}

function popToRoot() {
  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().popToRoot())
    .build();
}

function runsSection_() {
  const s = CardService.newCardSection().setHeader('המרות אחרונות');
  try {
    const runs = recentRuns().slice(0, 8);
    if (!runs.length) s.addWidget(CardService.newTextParagraph().setText('עדיין אין המרות.'));
    runs.forEach(r => {
      if (r.title.indexOf('שגיאה: ') === 0) {
        s.addWidget(CardService.newDecoratedText().setTopLabel('❌ לא הומר')
          .setText(esc_(r.title.replace(/^שגיאה: /, ''))).setWrapText(true));
        return;
      }
      let state;
      if (r.status !== 'completed') {
        state = '⏳ ' + (r.stage || 'בתהליך') + (r.left !== undefined ? ' · נותרו כ-' + Math.max(1, r.left) + ' דק׳' : '');
      }
      else if (r.conclusion === 'success') state = '✅ הסתיים (' + minutes_(r.started, r.updated) + ' דק׳)';
      else if (r.conclusion === 'cancelled') state = 'בוטל';
      else state = '❌ נכשל (לחצו לפרטים)';
      const w = CardService.newDecoratedText().setTopLabel(state).setText(esc_(r.title.replace(/^המרה: /, ''))).setWrapText(true);
      if (r.status === 'completed' && r.conclusion !== 'success') w.setOpenLink(CardService.newOpenLink().setUrl(r.url));
      if (r.status === 'completed' && r.conclusion === 'success') {
        const out = convertedFile_(r.title.replace(/^המרה: /, ''), r.started);
        if (out) {
          w.setButton(CardService.newTextButton().setText('▶️ פתח')
            .setOpenLink(CardService.newOpenLink().setUrl(out).setOpenAs(CardService.OpenAs.FULL_SIZE)));
        }
      }
      s.addWidget(w);
    });
  } catch (err) {
    s.addWidget(CardService.newTextParagraph().setText('❌ ' + esc_(err.message)));
  }
  s.addWidget(CardService.newTextButton().setText('רענן')
    .setOnClickAction(CardService.newAction().setFunctionName('onRefresh')));
  return s;
}

/** The converted file of a finished conversion: the newest file with the expected name, made after it started. */
function convertedFile_(sourceName, startedAt) {
  try {
    const want = sourceName.replace(/\.[^.]+$/, '') + SUFFIX;
    const files = DriveApp.getFilesByName(want);
    let best = null;
    while (files.hasNext()) {
      const f = files.next();
      if (f.getDateCreated() >= new Date(new Date(startedAt).getTime() - 5 * 60000) &&
          (!best || f.getDateCreated() > best.getDateCreated())) best = f;
    }
    return best ? best.getUrl() : null;
  } catch (e) {
    return null;
  }
}

function notify_(text) {
  return CardService.newActionResponseBuilder()
    .setNotification(CardService.newNotification().setText(text))
    .build();
}

function selectedItems_(e) {
  return (e && e.drive && e.drive.selectedItems) || [];
}

function isVideoMime_(mime) {
  return !!mime && mime.indexOf('video/') === 0;
}

function minutes_(from, to) {
  return Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));
}

function esc_(s) {
  return String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]));
}

// ------------------------------------------------------------------ work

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

/** קיצור דרך מוביל לקובץ האמיתי */
function realFile_(id) {
  const f = DriveApp.getFileById(id);
  if (f.getMimeType() === 'application/vnd.google-apps.shortcut' && f.getTargetId()) {
    return DriveApp.getFileById(f.getTargetId());
  }
  return f;
}

/**
 * Facts about the video from Drive: whether it can be converted, its length, and where the result goes:
 * next to the original when it is yours; otherwise (shared with you) in your own "סרטונים מומרים" folder,
 * so nothing lands in other people's folders.
 */
function fileInfo_(fileId, driveToken) {
  const info = {folder: null, size: -1, canDownload: true, durationMs: 0};
  const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId +
      '?fields=ownedByMe,parents,size,capabilities/canDownload,videoMediaMetadata/durationMillis&supportsAllDrives=true', {
    headers: {Authorization: 'Bearer ' + driveToken},
    muteHttpExceptions: true
  });
  if (r.getResponseCode() === 200) {
    const meta = JSON.parse(r.getContentText());
    if (meta.size !== undefined) info.size = Number(meta.size);
    if (meta.capabilities && meta.capabilities.canDownload === false) info.canDownload = false;
    if (meta.videoMediaMetadata && meta.videoMediaMetadata.durationMillis) {
      info.durationMs = Number(meta.videoMediaMetadata.durationMillis);
    }
    if (meta.ownedByMe && meta.parents && meta.parents.length) {
      try {
        const folder = DriveApp.getFolderById(meta.parents[0]);
        info.folder = {id: folder.getId(), name: folder.getName()};
      } catch (e) {
        // fall through to the shared-videos folder
      }
    }
  }
  if (!info.folder) {
    const found = DriveApp.getRootFolder().getFoldersByName(SHARED_OUTPUT_FOLDER);
    const folder = found.hasNext() ? found.next() : DriveApp.getRootFolder().createFolder(SHARED_OUTPUT_FOLDER);
    info.folder = {id: folder.getId(), name: folder.getName()};
  }
  return info;
}

/** How many machines to use: about one per 5 minutes of video, up to MAX_PARTS. */
function partsFor_(info) {
  let minutes = info.durationMs / 60000;
  if (!minutes && info.size > 0) minutes = info.size / (40 * 1024 * 1024); // ~40 MB per minute, a rough guess
  return Math.max(1, Math.min(MAX_PARTS, Math.ceil((minutes || 60) / 5)));
}

/** שולח כל סרטון להמרה. resolution: 480 / 720 / 0 (מקורית). */
function convertVideos(ids, resolution) {
  settings_(); // check the settings before doing anything
  const driveToken = ScriptApp.getOAuthToken(); // valid ~1 hour: enough for the cloud to download the file
  const started = [], skipped = [], problems = [], estimates = [], folders = {};
  ids.forEach(id => {
    const f = realFile_(id);
    if (!isVideoMime_(f.getMimeType())) {
      skipped.push(f.getName());
      return;
    }
    const info = fileInfo_(f.getId(), driveToken);
    if (info.size === 0) {
      problems.push(f.getName() + ': הקובץ ריק (0 בתים). כנראה ההעלאה שלו לדרייב נכשלה.');
      return;
    }
    if (!info.canDownload) {
      problems.push(f.getName() + ': מי ששיתף את הקובץ חסם הורדה, ולכן אי אפשר להמיר אותו.');
      return;
    }
    const target = info.folder;
    const parts = partsFor_(info);
    const outName = f.getName().replace(/\.[^.]+$/, '') + SUFFIX;

    // An upload link for the new file only, in the same folder. It works without the token later on,
    // so the upload succeeds even if the conversion takes more than an hour.
    const session = UrlFetchApp.fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
        method: 'post',
        contentType: 'application/json; charset=UTF-8',
        headers: {Authorization: 'Bearer ' + driveToken, 'X-Upload-Content-Type': 'video/mp4'},
        payload: JSON.stringify({name: outName, parents: [target.id]}),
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
          file_id: f.getId(),
          name: f.getName(),
          token: driveToken,
          upload_url: uploadUrl,
          resolution: String(resolution),
          parts: JSON.stringify(Array.from({length: parts}, (_, i) => i + 1)),
          parts_count: parts
        }
      })
    });
    if (r.getResponseCode() !== 204) {
      throw new Error('GitHub סירב (' + r.getResponseCode() + '): ' + r.getContentText());
    }
    started.push(f.getName());
    folders[target.name] = true;
    rememberJob_(f.getName(), info.durationMs, parts);
    estimates.push(estimateMinutes_(info.durationMs, parts));
  });
  return {started: started, skipped: skipped, problems: problems, folders: Object.keys(folders),
          minutes: estimates.length ? Math.max.apply(null, estimates) : 0};
}

/** ההמרות האחרונות, המצב שלהן, ולהמרות שרצות: השלב ובערך כמה זמן נשאר. */
function recentRuns() {
  const r = github_('/actions/runs?per_page=10');
  if (r.getResponseCode() !== 200) {
    throw new Error('לא הצלחתי לקרוא את המצב מ-GitHub (' + r.getResponseCode() + ')');
  }
  const stats = stats_();
  return JSON.parse(r.getContentText()).workflow_runs.filter(w => w.display_title.indexOf('בקשה ') !== 0).map(w => {
    const run = {
      title: w.display_title,
      status: w.status,
      conclusion: w.conclusion,
      started: w.run_started_at || w.created_at,
      updated: w.updated_at,
      url: w.html_url
    };
    const name = w.display_title.replace(/^המרה: /, '');
    if (w.status !== 'completed') {
      Object.assign(run, progress_(jobs_(w.id), recallJob_(name), stats));
    } else if (w.conclusion === 'success' && w.display_title.indexOf('המרה: ') === 0 && stats.learned.indexOf(w.id) < 0) {
      learn_(w.id, jobs_(w.id), recallJob_(name), stats);
    }
    return run;
  });
}

function jobs_(runId) {
  const r = github_('/actions/runs/' + runId + '/jobs?per_page=50');
  return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()).jobs : [];
}

function step_(job, name) {
  return (job.steps || []).filter(st => st.name === name)[0];
}

function secondsSince_(t) {
  return t ? Math.max(0, (Date.now() - new Date(t).getTime()) / 1000) : 0;
}

function secondsBetween_(a, b) {
  return a && b ? Math.max(0, (new Date(b) - new Date(a)) / 1000) : 0;
}

/** Which stage a running conversion is at, and roughly how many minutes are left. */
function progress_(jobs, job, stats) {
  const parts = jobs.filter(j => j.name.indexOf('חלק') === 0);
  const join = jobs.filter(j => j.name === 'חיבור והעלאה')[0];
  if (!parts.length && !join) return {stage: 'בתהליך'};
  const partSec = job && job.durationMs ? job.durationMs / 1000 / job.parts : 0;
  const convertSec = partSec ? partSec / stats.speed : 0;

  if (join && join.status !== 'queued') {
    return {stage: 'מחבר ומעלה לדרייב', left: Math.round(Math.max(0, stats.join - secondsSince_(join.started_at)) / 60)};
  }
  const total = (job && job.parts) || parts.length || 0;
  const done = parts.filter(j => j.status === 'completed').length;
  const converting = parts.map(j => step_(j, 'Convert')).filter(st => st && st.started_at);
  if (!converting.length) {
    const downloading = parts.map(j => step_(j, 'Download')).filter(st => st && st.started_at);
    const dlLeft = downloading.length ? Math.max(0, stats.download - secondsSince_(downloading[0].started_at)) : stats.download;
    return {stage: 'מוריד את הסרטון', left: convertSec ? Math.round((dlLeft + convertSec + stats.join) / 60) : undefined};
  }
  const elapsed = Math.min.apply(null, converting.map(st => secondsSince_(st.started_at)));
  const stage = 'ממיר: ' + done + ' מתוך ' + total + ' חלקים מוכנים';
  if (!convertSec) return {stage: stage};
  return {stage: stage, left: Math.round((Math.max(0, convertSec - elapsed) + stats.join) / 60)};
}

/** After a successful conversion, remember how fast it went, so the next estimates are closer. */
function learn_(runId, jobs, job, stats) {
  const parts = jobs.filter(j => j.name.indexOf('חלק') === 0 && j.conclusion === 'success');
  const join = jobs.filter(j => j.name === 'חיבור והעלאה')[0];
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const mix = (old, val) => val > 0 ? old * 0.5 + val * 0.5 : old;
  const conv = avg(parts.map(j => step_(j, 'Convert')).filter(Boolean).map(st => secondsBetween_(st.started_at, st.completed_at)));
  const dl = avg(parts.map(j => step_(j, 'Download')).filter(Boolean).map(st => secondsBetween_(st.started_at, st.completed_at)));
  if (job && job.durationMs && conv > 0) stats.speed = mix(stats.speed, job.durationMs / 1000 / job.parts / conv);
  stats.download = mix(stats.download, dl);
  if (join) stats.join = mix(stats.join, secondsBetween_(join.started_at, join.completed_at));
  stats.learned = [runId].concat(stats.learned).slice(0, 30);
  PropertiesService.getScriptProperties().setProperty('STATS', JSON.stringify(stats));
}

/** Learned speeds. speed = minutes of video one machine converts per minute. */
function stats_() {
  const d = {speed: 3.6, download: 15, join: 45, learned: []};
  try {
    return Object.assign(d, JSON.parse(PropertiesService.getScriptProperties().getProperty('STATS') || '{}'));
  } catch (e) {
    return d;
  }
}

function estimateMinutes_(durationMs, parts) {
  if (!durationMs) return 0;
  const st = stats_();
  return Math.max(1, Math.round((st.download + durationMs / 1000 / parts / st.speed + st.join) / 60));
}

function rememberJob_(name, durationMs, parts) {
  const props = PropertiesService.getScriptProperties();
  let jobs = {};
  try { jobs = JSON.parse(props.getProperty('JOBS') || '{}'); } catch (e) { jobs = {}; }
  jobs[name] = {durationMs: durationMs, parts: parts, at: Date.now()};
  const names = Object.keys(jobs).sort((a, b) => jobs[b].at - jobs[a].at).slice(0, 30);
  const kept = {};
  names.forEach(n => { kept[n] = jobs[n]; });
  props.setProperty('JOBS', JSON.stringify(kept));
}

function recallJob_(name) {
  try {
    return JSON.parse(PropertiesService.getScriptProperties().getProperty('JOBS') || '{}')[name] || null;
  } catch (e) {
    return null;
  }
}

// ---------- בקשות מהטלפון ----------

/**
 * Picks up conversion requests from the phone page and starts them, as if chosen in Drive.
 * Runs every minute from a time trigger (set up once in the editor: ⏰ טריגרים).
 * The phone page cannot reach Google Drive itself; it leaves a "בקשה <file id> <resolution>"
 * run on GitHub, and this function, which can reach Drive, does the rest.
 */
function pollRequests() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const r = github_('/actions/workflows/request.yml/runs?per_page=20');
    if (r.getResponseCode() !== 200) return;
    const props = PropertiesService.getScriptProperties();
    let handled = [];
    try { handled = JSON.parse(props.getProperty('HANDLED') || '[]'); } catch (e) { handled = []; }
    const fresh = JSON.parse(r.getContentText()).workflow_runs.filter(w =>
      handled.indexOf(w.id) < 0 && Date.now() - new Date(w.created_at).getTime() < 3600 * 1000);
    if (!fresh.length) return;
    fresh.forEach(w => handled.unshift(w.id));
    props.setProperty('HANDLED', JSON.stringify(handled.slice(0, 200)));
    fresh.reverse().forEach(w => {
      const m = w.display_title.match(/^בקשה (\S+) (\d+)$/);
      if (!m) return;
      try {
        const result = convertVideos([m[1]], m[2]);
        result.problems.forEach(notice_);
        result.skipped.forEach(n => notice_(n + ': זה לא סרטון'));
      } catch (err) {
        notice_(/No item|not found|Invalid file|Access denied|אין לך הרשאה/i.test(err.message)
          ? 'לא הצלחתי לפתוח את הקובץ מהקישור. בדקו שהקישור נכון ושיש לכם גישה לקובץ.'
          : 'ההמרה לא התחילה: ' + err.message);
      }
    });
  } finally {
    lock.releaseLock();
  }
}

function notice_(message) {
  github_('/dispatches', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({event_type: 'notice', client_payload: {message: String(message).slice(0, 200)}})
  });
}

// ---------- המעתיק המהיר: העתקה ו-ZIP לתיקייה יומית ----------

const TARGET_FOLDER_NAME = 'יוצר עותקים';
const MAX_ZIP_SIZE = 50 * 1024 * 1024; // 50MB

function processCopy(e) {
  var items = e.drive.selectedItems;
  // שיפור: יצירת תיקייה עם תאריך
  var targetFolder = getTargetFolderWithDate();
  var createdFiles = [];
  var errors = [];

  items.forEach(function(item) {
    try {
      var file = getRealFile(item.id); // שיפור: טיפול בקיצורי דרך
      // שיפור: הוספת שעה לשם הקובץ למניעת כפילויות
      var timeString = Utilities.formatDate(new Date(), "Asia/Jerusalem", "HH-mm");
      var newName = file.getName().replace(/\.[^/.]+$/, "") + " (" + timeString + ")";

      var newFile = file.makeCopy(newName, targetFolder);
      createdFiles.push({ name: newFile.getName(), url: newFile.getUrl() });
    } catch (err) {
      errors.push(item.title);
    }
  });

  return createResultCard(createdFiles, errors, targetFolder, false);
}

function processZip(e) {
  var items = e.drive.selectedItems;
  var targetFolder = getTargetFolderWithDate();
  var blobs = [];
  var totalSize = 0;
  var fileNames = [];
  var errors = [];

  for (var i = 0; i < items.length; i++) {
    try {
      if (items[i].mimeType === "application/vnd.google-apps.folder") {
        return createNotification("שגיאה: לא ניתן לכווץ תיקיות.");
      }

      var file = getRealFile(items[i].id); // טיפול בקיצורי דרך
      totalSize += file.getSize();

      if (totalSize > MAX_ZIP_SIZE) {
        return createNotification("שגיאה: הקבצים גדולים מ-50MB.");
      }
      blobs.push(file.getBlob());
      fileNames.push(file.getName());
    } catch (err) {
      errors.push(items[i].title);
    }
  }

  if (blobs.length === 0) return createNotification("לא נבחרו קבצים תקינים.");

  var timeString = Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd_HH-mm");
  var zipName = (blobs.length === 1 ? fileNames[0] : "Archive_" + timeString) + ".zip";

  try {
    var zipBlob = Utilities.zip(blobs, zipName);
    var newFile = targetFolder.createFile(zipBlob);
    var createdFiles = [{ name: newFile.getName(), url: newFile.getUrl() }];
    return createResultCard(createdFiles, errors, targetFolder, true);
  } catch (err) {
    return createNotification("שגיאה ביצירת ה-ZIP.");
  }
}

// --- פונקציות עזר משופרות ---

/**
 * מזהה אם זה קיצור דרך ומחזיר את הקובץ האמיתי
 */
function getRealFile(id) {
  var file = DriveApp.getFileById(id);
  // בדיקה אם זה קיצור דרך (MimeType)
  if (file.getMimeType() === "application/vnd.google-apps.shortcut") {
    var targetId = file.getTargetId();
    if (targetId) {
      return DriveApp.getFileById(targetId);
    }
  }
  return file;
}

/**
 * יוצר מבנה: תיקייה ראשית -> תיקיית תאריך (למשל: 2023-11-25)
 */
function getTargetFolderWithDate() {
  var mainFolder;
  var folders = DriveApp.getFoldersByName(TARGET_FOLDER_NAME);

  if (folders.hasNext()) {
    mainFolder = folders.next();
  } else {
    mainFolder = DriveApp.createFolder(TARGET_FOLDER_NAME);
  }

  var dateString = Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd");
  var subFolders = mainFolder.getFoldersByName(dateString);

  if (subFolders.hasNext()) {
    return subFolders.next();
  } else {
    return mainFolder.createFolder(dateString);
  }
}

function createResultCard(files, errors, folder, isZip) {
  var builder = CardService.newCardBuilder();
  var section = CardService.newCardSection();

  var title = (errors.length > 0 && files.length === 0) ? "❌ נכשל" : "✅ הושלם!";
  builder.setHeader(CardService.newCardHeader().setTitle(title));

  if (errors.length > 0) {
    section.addWidget(CardService.newTextParagraph().setText("שגיאות: " + errors.join(", ")));
  }

  if (files.length > 0) {
    section.addWidget(CardService.newTextParagraph().setText(isZip ? "נוצר ZIP:" : "נוצרו עותקים:"));
    if (files.length === 1) {
      section.addWidget(CardService.newTextButton()
        .setText("👁️ פתח קובץ")
        .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
        .setBackgroundColor("#4285F4")
        .setOpenLink(CardService.newOpenLink().setUrl(files[0].url).setOpenAs(CardService.OpenAs.FULL_SIZE)));
    } else {
      section.addWidget(CardService.newTextParagraph().setText("הקבצים ממתינים בתיקייה."));
    }
  }

  section.addWidget(CardService.newDivider());

  section.addWidget(CardService.newTextButton()
    .setText("📂 פתח תיקייה (" + folder.getName() + ")")
    .setOpenLink(CardService.newOpenLink().setUrl(folder.getUrl()).setOpenAs(CardService.OpenAs.FULL_SIZE)));

  // --- שיפור: כפתור חזרה להתחלה ---
  var navAction = CardService.newAction().setFunctionName('popToRoot');
  section.addWidget(CardService.newTextButton()
    .setText("🔄 בצע פעולה נוספת")
    .setOnClickAction(navAction));

  builder.addSection(section);
  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().pushCard(builder.build()))
    .build();
}

function createNotification(text) {
  return CardService.newActionResponseBuilder()
    .setNotification(CardService.newNotification().setText(text))
    .build();
}
