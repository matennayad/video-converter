// ממיר וידאו – גרסת טלפון.
// הדף מתחבר לגוגל דרייב בחשבון של המשתמש, ושולח ל-GitHub (מאגר video-converter) בקשה להמרה.
// ההמרה עצמה רצה ב-GitHub Actions, בדיוק כמו מהתוסף בדרייב.
// מזהה ההתחברות של גוגל והמפתח של GitHub נשמרים רק בטלפון (localStorage), לא באתר.
'use strict';

const REPO = 'matennayad/video-converter';
const SUFFIX = '_קל.mp4';
const SHARED_OUTPUT_FOLDER = 'סרטונים מומרים';
const MAX_PARTS = 19;
const DRIVE = 'https://www.googleapis.com/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive';

const $ = id => document.getElementById(id);
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
};

let tokenClient = null;
let driveToken = null;     // {value, expires}
let pendingToken = [];     // callbacks waiting for a token
const selected = new Map(); // id -> file
let pollTimer = null;

// ---------- startup ----------

document.addEventListener('DOMContentLoaded', () => {
  $('settingsBtn').onclick = () => showSetup(true);
  $('saveSetup').onclick = saveSetup;
  $('loginBtn').onclick = () => withToken(true).then(afterLogin).catch(showLoginError);
  $('searchBtn').onclick = () => search($('search').value);
  $('search').addEventListener('keydown', e => { if (e.key === 'Enter') search($('search').value); });
  $('convertBtn').onclick = convertSelected;
  $('refreshBtn').onclick = refreshRuns;
  try {
    const saved = JSON.parse(sessionStorage.getItem('driveToken') || 'null');
    if (saved && saved.expires > Date.now() + 60000) driveToken = saved;
  } catch (e) { /* ignore */ }
  start();
});

function start() {
  if (!store.get('clientId', '') || !store.get('ghToken', '')) return showSetup(false);
  $('setup').hidden = true;
  if (driveToken) return afterLogin();
  $('login').hidden = false;
}

function showSetup(fromButton) {
  $('setup').hidden = false;
  $('clientId').value = store.get('clientId', '');
  $('ghToken').value = '';
  $('ghToken').placeholder = store.get('ghToken', '') ? 'שמור. להחלפה, הדביקו מפתח חדש' : 'github_pat_...';
  if (fromButton) $('setup').scrollIntoView({behavior: 'smooth'});
}

async function saveSetup() {
  const id = $('clientId').value.trim();
  const gh = $('ghToken').value.trim() || store.get('ghToken', '');
  const msg = $('setupMsg');
  if (!/\.apps\.googleusercontent\.com$/.test(id)) return say(msg, 'מזהה ההתחברות צריך להסתיים ב-apps.googleusercontent.com', true);
  if (!gh) return say(msg, 'חסר המפתח של GitHub', true);
  say(msg, 'בודק את המפתח של GitHub...');
  const r = await fetch('https://api.github.com/repos/' + REPO, {headers: ghHeaders(gh)}).catch(() => null);
  if (!r) return say(msg, 'אין חיבור ל-GitHub (api.github.com). ייתכן שהסינון חוסם את הכתובת.', true);
  if (r.status === 401) return say(msg, 'GitHub לא מכיר את המפתח. בדקו שהעתקתם אותו במלואו.', true);
  if (r.status === 404) return say(msg, 'למפתח אין גישה למאגר video-converter.', true);
  if (!r.ok) return say(msg, 'GitHub החזיר שגיאה ' + r.status, true);
  if (store.get('clientId', '') !== id) { tokenClient = null; driveToken = null; sessionStorage.removeItem('driveToken'); }
  store.set('clientId', id);
  store.set('ghToken', gh);
  say(msg, '✓ נשמר', false, true);
  setTimeout(() => { $('setup').hidden = true; start(); }, 600);
}

// ---------- Google sign-in ----------

function withToken(interactive) {
  if (driveToken && driveToken.expires > Date.now() + 60000) return Promise.resolve(driveToken.value);
  return new Promise((resolve, reject) => {
    if (!window.google || !google.accounts || !google.accounts.oauth2) {
      return reject(new Error('ההתחברות של גוגל לא נטענה. ייתכן שהסינון חוסם את accounts.google.com.'));
    }
    if (!tokenClient) {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: store.get('clientId', ''),
        scope: SCOPE,
        callback: resp => {
          const waiting = pendingToken; pendingToken = [];
          if (resp.error) return waiting.forEach(w => w.reject(new Error(resp.error_description || resp.error)));
          if (!google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE)) {
            return waiting.forEach(w => w.reject(new Error('צריך לאשר את הגישה לדרייב (לסמן את התיבה במסך האישור).')));
          }
          driveToken = {value: resp.access_token, expires: Date.now() + (Number(resp.expires_in) || 3600) * 1000};
          sessionStorage.setItem('driveToken', JSON.stringify(driveToken));
          waiting.forEach(w => w.resolve(driveToken.value));
        },
        error_callback: err => {
          const waiting = pendingToken; pendingToken = [];
          waiting.forEach(w => w.reject(new Error(err && err.type === 'popup_closed' ? 'חלון ההתחברות נסגר.' : 'ההתחברות נכשלה.')));
        }
      });
    }
    pendingToken.push({resolve, reject});
    if (pendingToken.length === 1) tokenClient.requestAccessToken({prompt: interactive ? '' : 'none'});
  });
}

function showLoginError(err) {
  $('login').hidden = false;
  let p = $('login').querySelector('.msg');
  if (!p) { p = document.createElement('p'); p.className = 'msg'; $('login').appendChild(p); }
  say(p, err.message, true);
}

function afterLogin() {
  $('login').hidden = true;
  $('pick').hidden = false;
  $('runs').hidden = false;
  search('');
  refreshRuns();
}

async function drive(path, opts = {}) {
  const tok = await withToken(true);
  const r = await fetch(path.startsWith('http') ? path : DRIVE + path, Object.assign({}, opts, {
    headers: Object.assign({Authorization: 'Bearer ' + tok}, opts.headers || {})
  }));
  if (r.status === 401) { driveToken = null; sessionStorage.removeItem('driveToken'); }
  if (!r.ok) {
    let m = '';
    try { m = (await r.json()).error.message; } catch (e) { /* ignore */ }
    throw new Error('דרייב החזיר שגיאה ' + r.status + (m ? ': ' + m : ''));
  }
  return r.status === 204 ? null : r.json();
}

// ---------- choosing videos ----------

function driveIdFromLink(text) {
  const m = text.match(/\/d\/([\w-]{20,})/) || text.match(/[?&]id=([\w-]{20,})/);
  return m ? m[1] : null;
}

const FILE_FIELDS = 'id,name,size,mimeType,modifiedTime,ownedByMe,parents,capabilities/canDownload,videoMediaMetadata/durationMillis,shortcutDetails';

async function search(text) {
  const list = $('files');
  list.innerHTML = '<li class="meta">טוען...</li>';
  try {
    let files;
    const id = driveIdFromLink(text || '');
    if (id) {
      files = [await fileInfo(id)];
      selected.clear();
      selected.set(files[0].id, files[0]);
    } else {
      let q = "trashed=false and mimeType contains 'video/'";
      if (text.trim()) q += " and name contains '" + text.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
      const res = await drive('/files?pageSize=40&orderBy=modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true' +
        '&fields=files(' + FILE_FIELDS + ')&q=' + encodeURIComponent(q));
      files = res.files || [];
    }
    drawFiles(files);
  } catch (e) {
    list.innerHTML = '';
    const li = document.createElement('li'); li.className = 'meta'; li.textContent = '❌ ' + e.message; list.appendChild(li);
  }
}

async function fileInfo(id) {
  let f = await drive('/files/' + id + '?supportsAllDrives=true&fields=' + FILE_FIELDS);
  if (f.shortcutDetails && f.shortcutDetails.targetId) {
    f = await drive('/files/' + f.shortcutDetails.targetId + '?supportsAllDrives=true&fields=' + FILE_FIELDS);
  }
  return f;
}

function drawFiles(files) {
  const list = $('files');
  list.innerHTML = '';
  if (!files.length) {
    const li = document.createElement('li'); li.className = 'meta';
    li.textContent = 'לא נמצאו סרטונים. אפשר להדביק קישור לסרטון מהדרייב.';
    list.appendChild(li);
  }
  files.forEach(f => {
    const li = document.createElement('li');
    const check = document.createElement('span'); check.className = 'check';
    const body = document.createElement('div'); body.className = 'name';
    body.textContent = f.name;
    const meta = document.createElement('div'); meta.className = 'meta';
    const bits = [];
    if (f.videoMediaMetadata && f.videoMediaMetadata.durationMillis) bits.push(duration(f.videoMediaMetadata.durationMillis));
    if (f.size) bits.push(sizeText(Number(f.size)));
    if (!f.ownedByMe) bits.push('שותף איתך');
    meta.textContent = bits.join(' · ');
    body.appendChild(meta);
    li.append(check, body);
    const paint = () => { li.classList.toggle('sel', selected.has(f.id)); check.textContent = selected.has(f.id) ? '☑️' : '⬜'; };
    li.onclick = () => { selected.has(f.id) ? selected.delete(f.id) : selected.set(f.id, f); paint(); updateButton(); };
    paint();
    list.appendChild(li);
  });
  updateButton();
}

function updateButton() {
  $('convertBtn').disabled = !selected.size;
  $('convertBtn').textContent = selected.size > 1 ? '▶️ המר ' + selected.size + ' סרטונים' : '▶️ המר ל-H.264';
}

// ---------- converting ----------

async function outputFolder(f) {
  if (f.ownedByMe && f.parents && f.parents.length) return f.parents[0];
  const q = "name='" + SHARED_OUTPUT_FOLDER + "' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false";
  const found = await drive('/files?fields=files(id)&q=' + encodeURIComponent(q));
  if (found.files && found.files.length) return found.files[0].id;
  const made = await drive('/files?fields=id', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({name: SHARED_OUTPUT_FOLDER, mimeType: 'application/vnd.google-apps.folder', parents: ['root']})
  });
  return made.id;
}

function partsFor(f) {
  let minutes = (f.videoMediaMetadata && Number(f.videoMediaMetadata.durationMillis) / 60000) || 0;
  if (!minutes && Number(f.size) > 0) minutes = Number(f.size) / (40 * 1024 * 1024);
  return Math.max(1, Math.min(MAX_PARTS, Math.ceil((minutes || 60) / 5)));
}

async function convertSelected() {
  const msg = $('convertMsg');
  const btn = $('convertBtn');
  btn.disabled = true;
  say(msg, 'שולח...');
  const started = [], problems = [];
  let longest = 0;
  for (const chosen of selected.values()) {
    try {
      const f = await fileInfo(chosen.id);
      if (!/^video\//.test(f.mimeType || '')) { problems.push(f.name + ': זה לא סרטון'); continue; }
      if (Number(f.size) === 0) { problems.push(f.name + ': הקובץ ריק (0 בתים). כנראה ההעלאה שלו לדרייב נכשלה.'); continue; }
      if (f.capabilities && f.capabilities.canDownload === false) { problems.push(f.name + ': מי ששיתף את הקובץ חסם הורדה.'); continue; }
      const folder = await outputFolder(f);
      const parts = partsFor(f);
      const durationMs = f.videoMediaMetadata ? Number(f.videoMediaMetadata.durationMillis) || 0 : 0;
      const r = await fetch('https://api.github.com/repos/' + REPO + '/dispatches', {
        method: 'POST',
        headers: Object.assign({'Content-Type': 'application/json'}, ghHeaders()),
        body: JSON.stringify({event_type: 'convert', client_payload: {
          file_id: f.id,
          name: f.name,
          token: await withToken(true),
          folder_id: folder,
          out_name: f.name.replace(/\.[^.]+$/, '') + SUFFIX,
          resolution: $('res').value,
          parts: JSON.stringify(Array.from({length: parts}, (_, i) => i + 1)),
          parts_count: parts
        }})
      });
      if (r.status !== 204) throw new Error(r.status === 401 ? 'המפתח של GitHub לא תקין (פתחו ⚙️ והדביקו מפתח חדש)' : 'GitHub החזיר שגיאה ' + r.status);
      rememberJob(f.name, durationMs, parts);
      longest = Math.max(longest, estimateMinutes(durationMs, parts));
      started.push(f.name + (folder && !f.ownedByMe ? ' (יישמר בתיקייה "' + SHARED_OUTPUT_FOLDER + '")' : ''));
    } catch (e) {
      problems.push(chosen.name + ': ' + e.message);
    }
  }
  let text = '';
  if (started.length) text += '✓ נשלח להמרה:\n' + started.join('\n') + '\n' + (longest ? 'מוכן בעוד כ-' + longest + ' דקות.' : '');
  if (problems.length) text += (text ? '\n\n' : '') + '❌ לא נשלח:\n' + problems.join('\n');
  say(msg, text, !started.length, !!started.length);
  selected.clear();
  search($('search').value);
  setTimeout(refreshRuns, 4000);
}

// ---------- progress ----------

function ghHeaders(token) {
  return {Authorization: 'Bearer ' + (token || store.get('ghToken', '')), Accept: 'application/vnd.github+json'};
}

async function gh(path) {
  const r = await fetch('https://api.github.com/repos/' + REPO + path, {headers: ghHeaders()});
  if (!r.ok) throw new Error(r.status === 401 ? 'המפתח של GitHub לא תקין' : 'GitHub החזיר שגיאה ' + r.status);
  return r.json();
}

async function refreshRuns() {
  clearTimeout(pollTimer);
  const list = $('runList');
  try {
    const runs = (await gh('/actions/runs?per_page=8')).workflow_runs;
    const stats = getStats();
    const rows = await Promise.all(runs.map(async w => {
      const name = w.display_title.replace(/^המרה: /, '');
      const row = {name, w};
      if (w.status !== 'completed') {
        Object.assign(row, progress((await gh('/actions/runs/' + w.id + '/jobs?per_page=50')).jobs, recallJob(name), stats));
      } else if (w.conclusion === 'success') {
        if (stats.learned.indexOf(w.id) < 0) learn(w.id, (await gh('/actions/runs/' + w.id + '/jobs?per_page=50')).jobs, recallJob(name), stats);
        row.link = await convertedLink(name, w.run_started_at || w.created_at).catch(() => null);
      }
      return row;
    }));
    list.innerHTML = '';
    if (!rows.length) list.innerHTML = '<li class="meta">עדיין אין המרות.</li>';
    rows.forEach(r => list.appendChild(runRow(r)));
    if (runs.some(w => w.status !== 'completed')) pollTimer = setTimeout(refreshRuns, 15000);
  } catch (e) {
    list.innerHTML = '';
    const li = document.createElement('li'); li.className = 'meta'; li.textContent = '❌ ' + e.message; list.appendChild(li);
  }
}

function runRow(r) {
  const w = r.w;
  const li = document.createElement('li');
  const txt = document.createElement('div'); txt.className = 'txt';
  const state = document.createElement('div'); state.className = 'meta';
  if (w.status !== 'completed') state.textContent = '⏳ ' + (r.stage || 'בתהליך') + (r.left !== undefined ? ' · נותרו כ-' + Math.max(1, r.left) + ' דק׳' : '');
  else if (w.conclusion === 'success') state.textContent = '✅ הסתיים (' + minutesBetween(w.run_started_at || w.created_at, w.updated_at) + ' דק׳)';
  else if (w.conclusion === 'cancelled') state.textContent = 'בוטל';
  else state.textContent = '❌ נכשל';
  const name = document.createElement('div'); name.textContent = r.name;
  txt.append(state, name);
  li.appendChild(txt);
  if (r.link) {
    const a = document.createElement('a'); a.className = 'open'; a.href = r.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '▶️ פתח';
    li.appendChild(a);
  } else if (w.status === 'completed' && w.conclusion !== 'success' && w.conclusion !== 'cancelled') {
    const a = document.createElement('a'); a.className = 'fail'; a.href = w.html_url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'פרטים';
    li.appendChild(a);
  }
  return li;
}

async function convertedLink(sourceName, startedAt) {
  const want = sourceName.replace(/\.[^.]+$/, '') + SUFFIX;
  const since = new Date(new Date(startedAt).getTime() - 5 * 60000).toISOString();
  const q = "name='" + want.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "' and trashed=false and createdTime > '" + since + "'";
  const res = await drive('/files?orderBy=createdTime desc&pageSize=1&fields=files(webViewLink)&includeItemsFromAllDrives=true&supportsAllDrives=true&q=' + encodeURIComponent(q));
  return res.files && res.files.length ? res.files[0].webViewLink : null;
}

const secondsSince = t => t ? Math.max(0, (Date.now() - new Date(t).getTime()) / 1000) : 0;
const secondsBetween = (a, b) => a && b ? Math.max(0, (new Date(b) - new Date(a)) / 1000) : 0;
const step = (job, name) => (job.steps || []).filter(s => s.name === name)[0];

function progress(jobs, job, stats) {
  const parts = jobs.filter(j => j.name.indexOf('חלק') === 0);
  const join = jobs.filter(j => j.name === 'חיבור והעלאה')[0];
  if (!parts.length && !join) return {stage: 'מתחיל'};
  const convertSec = job && job.durationMs ? job.durationMs / 1000 / job.parts / stats.speed : 0;
  if (join && join.status !== 'queued') {
    return {stage: 'מחבר ומעלה לדרייב', left: Math.round(Math.max(0, stats.join - secondsSince(join.started_at)) / 60)};
  }
  const total = (job && job.parts) || parts.length;
  const done = parts.filter(j => j.status === 'completed').length;
  const converting = parts.map(j => step(j, 'Convert')).filter(s => s && s.started_at);
  if (!converting.length) return {stage: 'מתחיל', left: convertSec ? Math.round((stats.download + convertSec + stats.join) / 60) : undefined};
  const elapsed = Math.min.apply(null, converting.map(s => secondsSince(s.started_at)));
  const stage = 'ממיר: ' + done + ' מתוך ' + total + ' חלקים מוכנים';
  return convertSec ? {stage, left: Math.round((Math.max(0, convertSec - elapsed) + stats.join) / 60)} : {stage};
}

function getStats() {
  return Object.assign({speed: 3.6, download: 15, join: 45, learned: []}, store.get('stats', {}));
}

function learn(runId, jobs, job, stats) {
  const parts = jobs.filter(j => j.name.indexOf('חלק') === 0 && j.conclusion === 'success');
  const join = jobs.filter(j => j.name === 'חיבור והעלאה')[0];
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const mix = (old, val) => val > 0 ? old * 0.5 + val * 0.5 : old;
  const conv = avg(parts.map(j => step(j, 'Convert')).filter(Boolean).map(s => secondsBetween(s.started_at, s.completed_at)));
  if (job && job.durationMs && conv > 0) stats.speed = mix(stats.speed, job.durationMs / 1000 / job.parts / conv);
  if (join) stats.join = mix(stats.join, secondsBetween(join.started_at, join.completed_at));
  stats.learned = [runId].concat(stats.learned).slice(0, 30);
  store.set('stats', stats);
}

function estimateMinutes(durationMs, parts) {
  if (!durationMs) return 0;
  const s = getStats();
  return Math.max(1, Math.round((s.download + durationMs / 1000 / parts / s.speed + s.join) / 60));
}

function rememberJob(name, durationMs, parts) {
  const jobs = store.get('jobs', {});
  jobs[name] = {durationMs, parts, at: Date.now()};
  const kept = {};
  Object.keys(jobs).sort((a, b) => jobs[b].at - jobs[a].at).slice(0, 30).forEach(n => { kept[n] = jobs[n]; });
  store.set('jobs', kept);
}

function recallJob(name) {
  return store.get('jobs', {})[name] || null;
}

// ---------- small helpers ----------

function say(el, text, isError, isOk) {
  el.textContent = text;
  el.className = 'msg' + (isError ? ' err' : isOk ? ' ok' : '');
}

function duration(ms) {
  const m = Math.round(Number(ms) / 60000);
  return m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ' שע׳' : m + ' דק׳';
}

function sizeText(b) {
  return b >= 1 << 30 ? (b / (1 << 30)).toFixed(1) + ' ג׳יגה' : Math.round(b / (1 << 20)) + ' מגה';
}

function minutesBetween(a, b) {
  return Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));
}
