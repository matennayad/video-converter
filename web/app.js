// ממיר וידאו – גרסת טלפון.
// הדף מדבר רק עם GitHub (מאגר video-converter): הוא משאיר שם בקשה עם הקישור לסרטון,
// ופרויקט האפס סקריפט של המשתמש (pollRequests, כל דקה) מעביר אותה להמרה, כי רק הוא מגיע לדרייב.
// המפתח של GitHub נשמר רק בטלפון (localStorage), לא באתר.
'use strict';

const REPO = 'matennayad/video-converter';
const SUFFIX = '_קל';

const $ = id => document.getElementById(id);
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
};
let pollTimer = null;

document.addEventListener('DOMContentLoaded', () => {
  $('settingsBtn').onclick = showSetup;
  $('saveSetup').onclick = saveSetup;
  $('convertBtn').onclick = sendRequest;
  $('refreshBtn').onclick = refreshRuns;
  $('link').addEventListener('input', () => { $('convertBtn').disabled = !driveId($('link').value); });
  $('pasteBtn').onclick = async () => {
    try { $('link').value = await navigator.clipboard.readText(); } catch (e) { $('link').focus(); return; }
    $('convertBtn').disabled = !driveId($('link').value);
  };
  if (!store.get('ghToken', '')) return showSetup();
  showMain();
});

function showSetup() {
  $('setup').hidden = false;
  $('ghToken').value = '';
  $('ghToken').placeholder = store.get('ghToken', '') ? 'שמור. להחלפה, הדביקו מפתח חדש' : 'github_pat_...';
}

function showMain() {
  $('setup').hidden = true;
  $('pick').hidden = false;
  $('runs').hidden = false;
  refreshRuns();
}

async function saveSetup() {
  const gh = $('ghToken').value.trim() || store.get('ghToken', '');
  const msg = $('setupMsg');
  if (!gh) return say(msg, 'חסר המפתח של GitHub', true);
  say(msg, 'בודק את המפתח...');
  const r = await fetch('https://api.github.com/repos/' + REPO, {headers: ghHeaders(gh)}).catch(() => null);
  if (!r) return say(msg, 'אין חיבור ל-GitHub (api.github.com). ייתכן שהסינון חוסם את הכתובת.', true);
  if (r.status === 401) return say(msg, 'GitHub לא מכיר את המפתח. בדקו שהעתקתם אותו במלואו.', true);
  if (r.status === 404) return say(msg, 'למפתח אין גישה למאגר video-converter.', true);
  if (!r.ok) return say(msg, 'GitHub החזיר שגיאה ' + r.status, true);
  store.set('ghToken', gh);
  say(msg, '✓ נשמר', false, true);
  setTimeout(showMain, 500);
}

// ---------- sending ----------

function driveId(text) {
  const m = (text || '').match(/\/d\/([\w-]{20,})/) || (text || '').match(/[?&]id=([\w-]{20,})/) || (text || '').trim().match(/^([\w-]{25,})$/);
  return m ? m[1] : null;
}

async function sendRequest() {
  const msg = $('convertMsg');
  const id = driveId($('link').value);
  if (!id) return say(msg, 'זה לא נראה כמו קישור לקובץ בדרייב.', true);
  $('convertBtn').disabled = true;
  say(msg, 'שולח...');
  try {
    const r = await fetch('https://api.github.com/repos/' + REPO + '/dispatches', {
      method: 'POST',
      headers: Object.assign({'Content-Type': 'application/json'}, ghHeaders()),
      body: JSON.stringify({event_type: 'request', client_payload: {file_id: id, resolution: $('res').value}})
    });
    if (r.status === 401) throw new Error('המפתח של GitHub לא תקין (פתחו ⚙️ והדביקו מפתח חדש)');
    if (r.status !== 204) throw new Error('GitHub החזיר שגיאה ' + r.status);
    say(msg, '✓ נשלח. ההמרה תתחיל תוך דקה בערך ותופיע למטה.', false, true);
    $('link').value = '';
    store.set('lastRequest', Date.now());
    setTimeout(refreshRuns, 3000);
  } catch (e) {
    say(msg, e.message, true);
    $('convertBtn').disabled = false;
  }
}

// ---------- progress ----------

function ghHeaders(token) {
  return {Authorization: 'Bearer ' + (token || store.get('ghToken', '')), Accept: 'application/vnd.github+json'};
}

async function gh(path) {
  const r = await fetch('https://api.github.com/repos/' + REPO + path, {headers: ghHeaders()});
  if (!r.ok) throw new Error(r.status === 401 ? 'המפתח של GitHub לא תקין (פתחו ⚙️)' : 'GitHub החזיר שגיאה ' + r.status);
  return r.json();
}

async function refreshRuns() {
  clearTimeout(pollTimer);
  const list = $('runList');
  try {
    const all = (await gh('/actions/runs?per_page=20')).workflow_runs;
    const requests = all.filter(w => w.display_title.indexOf('בקשה ') === 0);
    const runs = all.filter(w => w.display_title.indexOf('בקשה ') !== 0).slice(0, 8);
    const newest = runs.length ? new Date(runs[0].created_at).getTime() : 0;
    const waiting = requests.filter(w => new Date(w.created_at).getTime() > newest && Date.now() - new Date(w.created_at).getTime() < 10 * 60000).length;
    const stats = getStats();
    const rows = await Promise.all(runs.map(async w => {
      const row = {w, name: w.display_title.replace(/^המרה: /, '')};
      if (w.display_title.indexOf('המרה: ') !== 0) return row;
      if (w.status !== 'completed') {
        Object.assign(row, progress((await gh('/actions/runs/' + w.id + '/jobs?per_page=50')).jobs, stats));
      } else if (w.conclusion === 'success' && stats.learned.indexOf(w.id) < 0) {
        learn(w.id, (await gh('/actions/runs/' + w.id + '/jobs?per_page=50')).jobs, stats);
      }
      return row;
    }));
    list.innerHTML = '';
    if (waiting) {
      const li = document.createElement('li');
      li.className = 'meta';
      li.textContent = '⏳ ' + (waiting > 1 ? waiting + ' בקשות ממתינות' : 'הבקשה ממתינה') + ' להעברה להמרה (עד דקה)';
      list.appendChild(li);
    }
    if (!rows.length && !waiting) list.innerHTML = '<li class="meta">עדיין אין המרות.</li>';
    rows.forEach(r => list.appendChild(runRow(r)));
    if (waiting || runs.some(w => w.status !== 'completed')) pollTimer = setTimeout(refreshRuns, 15000);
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
  const name = document.createElement('div');
  if (w.display_title.indexOf('שגיאה: ') === 0) {
    state.textContent = '❌ לא הומר';
    name.textContent = w.display_title.replace(/^שגיאה: /, '');
    txt.append(state, name);
    li.appendChild(txt);
    return li;
  }
  if (w.status !== 'completed') state.textContent = '⏳ ' + (r.stage || 'בתהליך') + (r.left !== undefined ? ' · נותרו כ-' + Math.max(1, r.left) + ' דק׳' : '');
  else if (w.conclusion === 'success') state.textContent = '✅ הסתיים (' + minutesBetween(w.run_started_at || w.created_at, w.updated_at) + ' דק׳)';
  else if (w.conclusion === 'cancelled') state.textContent = 'בוטל';
  else state.textContent = '❌ נכשל';
  name.textContent = r.name;
  txt.append(state, name);
  li.appendChild(txt);
  if (w.status === 'completed' && w.conclusion === 'success') {
    // opens Google Drive's search for the new file (named like the original, with the suffix)
    const a = document.createElement('a'); a.className = 'open'; a.target = '_blank'; a.rel = 'noopener';
    a.href = 'https://drive.google.com/drive/search?q=' + encodeURIComponent(r.name.replace(/\.[^.]+$/, '') + SUFFIX);
    a.textContent = '▶️ פתח';
    li.appendChild(a);
  } else if (w.status === 'completed' && w.conclusion !== 'cancelled') {
    const a = document.createElement('a'); a.className = 'fail'; a.href = w.html_url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'פרטים';
    li.appendChild(a);
  }
  return li;
}

const secondsSince = t => t ? Math.max(0, (Date.now() - new Date(t).getTime()) / 1000) : 0;
const secondsBetween = (a, b) => a && b ? Math.max(0, (new Date(b) - new Date(a)) / 1000) : 0;
const step = (job, name) => (job.steps || []).filter(s => s.name === name)[0];

function progress(jobs, stats) {
  const parts = jobs.filter(j => j.name.indexOf('חלק') === 0);
  const join = jobs.filter(j => j.name === 'חיבור והעלאה')[0];
  if (!parts.length && !join) return {stage: 'מתחיל'};
  if (join && join.status !== 'queued') {
    return {stage: 'מחבר ומעלה לדרייב', left: Math.round(Math.max(0, stats.join - secondsSince(join.started_at)) / 60)};
  }
  const done = parts.filter(j => j.status === 'completed').length;
  const converting = parts.map(j => step(j, 'Convert')).filter(s => s && s.started_at);
  if (!converting.length) return {stage: 'מתחיל'};
  const elapsed = Math.min.apply(null, converting.map(s => secondsSince(s.started_at)));
  return {stage: 'ממיר: ' + done + ' מתוך ' + parts.length + ' חלקים מוכנים',
          left: Math.round((Math.max(0, stats.part - elapsed) + stats.join) / 60)};
}

// how long a part and the join usually take, learned from finished conversions
function getStats() {
  return Object.assign({part: 100, join: 45, learned: []}, store.get('stats2', {}));
}

function learn(runId, jobs, stats) {
  const parts = jobs.filter(j => j.name.indexOf('חלק') === 0 && j.conclusion === 'success');
  const join = jobs.filter(j => j.name === 'חיבור והעלאה')[0];
  const conv = parts.map(j => step(j, 'Convert')).filter(Boolean).map(s => secondsBetween(s.started_at, s.completed_at));
  const mix = (old, val) => val > 0 ? old * 0.5 + val * 0.5 : old;
  if (conv.length) stats.part = mix(stats.part, Math.max.apply(null, conv));
  if (join) stats.join = mix(stats.join, secondsBetween(join.started_at, join.completed_at));
  stats.learned = [runId].concat(stats.learned).slice(0, 30);
  store.set('stats2', stats);
}

function say(el, text, isError, isOk) {
  el.textContent = text;
  el.className = 'msg' + (isError ? ' err' : isOk ? ' ok' : '');
}

function minutesBetween(a, b) {
  return Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));
}
