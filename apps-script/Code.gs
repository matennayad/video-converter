/*
==========================================================================
🎬 ממיר וידאו: תוסף לגוגל דרייב

ממיר סרטונים כבדים (למשל H.265) לקובץ H.264 קל שכל טלפון מנגן בלי קרטועים.
ההמרה רצה בענן (GitHub). הקובץ החדש (עם הסיומת "_קל.mp4") מופיע באותה תיקייה,
או, אם הסרטון שותף איתכם, בתיקייה "סרטונים מומרים" בדרייב שלכם.

התקנה (פעם אחת):
1️⃣ הגדרות הפרויקט ⚙️ ← מאפייני סקריפט:
     GITHUB_TOKEN = מפתח הגישה מ-GitHub
     GITHUB_REPO  = matennayad/video-converter
2️⃣ לחצו על הכפתור הכחול "לפריסה" ← "בדיקת הפריסות" ← "להתקין" ← "סיום"
3️⃣ בגוגל דרייב, בסרגל שבצד, יופיע סמל חדש 🎬.
   מסמנים סרטון, לוחצים על הסמל ← "המר ל-H.264".
==========================================================================
*/

const SUFFIX = '_קל.mp4';
const SHARED_OUTPUT_FOLDER = 'סרטונים מומרים'; // for videos that someone else shared with you

// ------------------------------------------------------------------ cards

function onHomepage(e) {
  const card = CardService.newCardBuilder()
    .setHeader(CardService.newCardHeader().setTitle('🎬 ממיר וידאו'));
  card.addSection(CardService.newCardSection().addWidget(CardService.newTextParagraph()
    .setText('סמנו סרטון אחד או יותר בדרייב, כדי להמיר אותם לקובץ קל שמתנגן חלק בטלפון.')));
  card.addSection(runsSection_());
  return card.build();
}

function onDriveItemsSelected(e) {
  requireAllPermissions_();
  const items = selectedItems_(e);
  const videos = items.filter(i => isVideoMime_(i.mimeType) || i.mimeType === 'application/vnd.google-apps.shortcut');
  if (!videos.length) {
    const card = CardService.newCardBuilder()
      .setHeader(CardService.newCardHeader().setTitle('🎬 ממיר וידאו'));
    card.addSection(CardService.newCardSection().addWidget(CardService.newTextParagraph()
      .setText('הפריטים שסימנתם אינם סרטונים. סמנו קובץ וידאו.')));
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
  card.addSection(runsSection_());
  return card.build();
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
  if (result.started.length) {
    s.addWidget(CardService.newTextParagraph().setText('<b>נשלחו להמרה:</b><br>' + result.started.map(esc_).join('<br>')));
    s.addWidget(CardService.newTextParagraph().setText(
      'בעוד בערך 20-40 דקות יופיע קובץ חדש עם הסיומת <b>' + SUFFIX + '</b> בתיקייה: <b>' +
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
      let state;
      if (r.status !== 'completed') state = '⏳ בתהליך (' + minutes_(r.started, new Date()) + ' דק׳)';
      else if (r.conclusion === 'success') state = '✅ הסתיים (' + minutes_(r.started, r.updated) + ' דק׳)';
      else if (r.conclusion === 'cancelled') state = 'בוטל';
      else state = '❌ נכשל (לחצו לפרטים)';
      const w = CardService.newDecoratedText().setTopLabel(state).setText(esc_(r.title.replace(/^המרה: /, ''))).setWrapText(true);
      if (r.status === 'completed' && r.conclusion !== 'success') w.setOpenLink(CardService.newOpenLink().setUrl(r.url));
      s.addWidget(w);
    });
  } catch (err) {
    s.addWidget(CardService.newTextParagraph().setText('❌ ' + esc_(err.message)));
  }
  s.addWidget(CardService.newTextButton().setText('רענן')
    .setOnClickAction(CardService.newAction().setFunctionName('onRefresh')));
  return s;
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
 * Where the converted file goes: next to the original when it is yours;
 * otherwise (shared with you) in your own "סרטונים מומרים" folder, so nothing lands in other people's folders.
 */
function outputFolder_(fileId, driveToken) {
  const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId +
      '?fields=ownedByMe,parents&supportsAllDrives=true', {
    headers: {Authorization: 'Bearer ' + driveToken},
    muteHttpExceptions: true
  });
  if (r.getResponseCode() === 200) {
    const meta = JSON.parse(r.getContentText());
    if (meta.ownedByMe && meta.parents && meta.parents.length) {
      try {
        const folder = DriveApp.getFolderById(meta.parents[0]);
        return {id: folder.getId(), name: folder.getName()};
      } catch (e) {
        // fall through to the shared-videos folder
      }
    }
  }
  const found = DriveApp.getRootFolder().getFoldersByName(SHARED_OUTPUT_FOLDER);
  const folder = found.hasNext() ? found.next() : DriveApp.getRootFolder().createFolder(SHARED_OUTPUT_FOLDER);
  return {id: folder.getId(), name: folder.getName()};
}

/** שולח כל סרטון להמרה. resolution: 480 / 720 / 0 (מקורית). */
function convertVideos(ids, resolution) {
  settings_(); // check the settings before doing anything
  const driveToken = ScriptApp.getOAuthToken(); // valid ~1 hour: enough for the cloud to download the file
  const started = [], skipped = [], folders = {};
  ids.forEach(id => {
    const f = realFile_(id);
    if (!isVideoMime_(f.getMimeType())) {
      skipped.push(f.getName());
      return;
    }
    const target = outputFolder_(f.getId(), driveToken);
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
          resolution: String(resolution)
        }
      })
    });
    if (r.getResponseCode() !== 204) {
      throw new Error('GitHub סירב (' + r.getResponseCode() + '): ' + r.getContentText());
    }
    started.push(f.getName());
    folders[target.name] = true;
  });
  return {started: started, skipped: skipped, folders: Object.keys(folders)};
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
