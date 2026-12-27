import { lineChart, rolling } from './charts.js';
import { sportIcon } from './icons.js';
import { autoWatch, spotlight } from './motion.js';

const root = document.getElementById('app');
const esc = v => String(v ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let cfg, me, catalog, firebase, getToken = async () => null, chatLog = [], signingUp = false, tabs = [], active = 'overview';
const firebaseSdk = name => import(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${name}.js`);
const cached = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const remember = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
const toast = text => {
  const box = document.getElementById('toast');
  box.textContent = text; box.classList.add('show');
  clearTimeout(box.timer); box.timer = setTimeout(() => box.classList.remove('show'), 2600);
};
const FIXED = [['overview', '🏠 Overview'], ['players', '👥 Players'], ['accounts', '🔐 Login accounts']];

async function api(path, options = {}) {
  const token = await getToken();
  const res = await fetch('/api' + path, {
    method: options.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: options.body && JSON.stringify(options.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data.detail;
    throw new Error(Array.isArray(d) ? d.map(e => `${e.loc.at(-1)}: ${e.msg}`).join(', ') : d || 'Request failed');
  }
  return data;
}

// Runs an action with the button disabled and shows any error next to it.
async function busy(button, action) {
  const box = document.getElementById('error');
  if (button) button.disabled = true;
  if (box) box.textContent = '';
  try { await action(); }
  catch (e) { if (box) box.textContent = e.message; else alert(e.message); }
  finally { if (button) button.disabled = false; }
}

/* ---------- sign in ---------- */
async function start() {
  // Download Firebase while the server wakes up, and reuse the last public config so sign-in appears at once.
  const sdk = Promise.all([firebaseSdk('app'), firebaseSdk('auth')]);
  sdk.catch(() => {});
  const fresh = api('/config').then(c => { remember('spiro-config', c); return c; });
  const saved = cached('spiro-config');
  cfg = saved?.firebase?.apiKey && !saved.dbError ? saved : await fresh;
  fresh.catch(() => {});
  if (cfg.firebase.apiKey) {
    const [{ initializeApp }, fa] = await sdk;
    firebase = { ...fa, auth: fa.getAuth(initializeApp(cfg.firebase)) };
    fa.onAuthStateChanged(firebase.auth, user => {
      if (signingUp) return; // the sign-up form finishes first
      if (!user) return loginView();
      getToken = () => user.getIdToken();
      enter();
    });
  } else if (cfg.devAuth && sessionStorage.dev) {
    getToken = async () => 'dev:' + sessionStorage.dev;
    enter();
  } else loginView();
}

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/operation-not-allowed': 'Email sign-in is not switched on in Firebase yet.',
  'auth/popup-closed-by-user': 'The Google window was closed before sign-in finished.',
};
const friendly = e => new Error(AUTH_ERRORS[e.code] || e.message);

function loginView(mode = 'signin') {
  const up = mode === 'signup', live = !!cfg.firebase.apiKey;
  const sports = ['Cricket', 'Football', 'Badminton', 'Basketball', 'Tennis', 'Field Hockey', 'Swimming', 'Chess', 'Boxing', 'Kabaddi', 'Archery', 'Table Tennis', 'Volleyball', 'Golf'];
  const strip = sports.map(s => `<span>${sportIcon(s)} ${s}</span>`).join('');
  root.innerHTML = `<div class="login"><section class="hero"><span class="orb"></span><span class="orb"></span>
    <img src="logo-full.webp" width="640" height="511" alt="SPIRO, AI-powered sports talent analytics and development platform">
    <p class="headline">Every great player started with <em>one more session</em>.</p>
    <p>Log it, see where you stand, and know what to work on next.</p>
    <div class="chips-row"><span>📈 Performance tiers</span><span>🎯 Goals</span><span>💬 Sports chatbot</span></div>
    <a class="down" href="#story">See how it works ↓</a></section>
    <section class="signin"><div class="auth">
    <h1>${up ? 'Create your account' : 'Welcome back'}</h1>
    ${live ? `<div class="switch"><button type="button" data-mode="signin" aria-selected="${!up}">Sign in</button>
        <button type="button" data-mode="signup" aria-selected="${up}">Sign up</button></div>
      <form id="email">${up ? '<label>Full name<input name="name" required maxlength="80" autocomplete="name"></label>' : ''}
        <label>Email<input name="email" type="email" required autocomplete="email"></label>
        <label>Password<input name="password" type="password" required minlength="6" autocomplete="${up ? 'new-password' : 'current-password'}"></label>
        <button class="primary">${up ? 'Create account' : 'Sign in'}</button></form>
      ${up ? '' : '<button class="link" id="forgot">Forgot password?</button>'}
      <div class="or">OR</div><button id="google">Continue with Google</button>`
    : '<p class="muted">Sign-in appears once the Firebase settings are added.</p>'}
    ${cfg.temporaryStorage ? '<p class="error">Test deployment: no database is connected, so saved data will be lost.</p>' : ''}
    ${cfg.dbError ? `<p class="error">Database problem: ${esc(cfg.dbError)}.</p>` : ''}
    ${cfg.devAuth ? `<form id="demo"><label>Demo email (local only)<input name="email" type="email" required></label>
      <button>Use demo sign-in</button></form>` : ''}
    <p class="error" id="error" role="alert"></p><p class="ok" id="note" role="status"></p></div></section></div>
    <div class="marquee" aria-hidden="true"><div>${strip}${strip}</div></div>
    <section class="story" id="story"><h2 class="reveal">From a scorecard to a plan</h2>
      <div class="steps">${[['📝', 'Log it', 'Add a match or a training session in under a minute, or upload a CSV.'],
        ['🔍', 'See where you stand', 'Cricket gets a model-based performance tier. Every other sport gets clear trends.'],
        ['🎯', 'Set the next target', 'Turn your weak spots into short and long term goals with drills.'],
        ['💬', 'Ask anything', 'The sports chatbot answers cricket questions and shows its sources.']]
        .map(([icon, title, text], i) => `<article class="card"><span class="num">0${i + 1}</span><b>${icon}</b><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>
      <div class="cta card"><h2>Your next personal best is waiting.</h2><button class="primary" id="top">Get started</button></div>
      <p class="muted">Made for players who keep showing up.</p></section>`;
  const on = (id, event, fn) => document.getElementById(id)?.addEventListener(event, fn);
  document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => loginView(b.dataset.mode));
  on('top', 'click', () => { if (live) loginView('signup'); scrollTo({ top: 0, behavior: 'smooth' }); });
  root.querySelector('.down').onclick = e => { e.preventDefault(); document.getElementById('story').scrollIntoView({ behavior: 'smooth' }); };
  on('google', 'click', e => busy(e.target, () =>
    firebase.signInWithPopup(firebase.auth, new firebase.GoogleAuthProvider()).catch(x => { throw friendly(x); })));
  on('email', 'submit', e => {
    e.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(e.target));
    busy(e.submitter, async () => {
      try {
        if (!up) return await firebase.signInWithEmailAndPassword(firebase.auth, email, password);
        signingUp = true;
        const { user } = await firebase.createUserWithEmailAndPassword(firebase.auth, email, password);
        await firebase.updateProfile(user, { displayName: name });
        await firebase.sendEmailVerification(user).catch(() => {});
        await user.getIdToken(true); // so the server receives the name
        signingUp = false;
        getToken = () => user.getIdToken();
        await enter();
      } catch (x) { signingUp = false; throw friendly(x); }
    });
  });
  on('forgot', 'click', e => busy(e.target, async () => {
    const email = document.querySelector('#email [name=email]').value;
    if (!email) throw new Error('Type your email first, then choose Forgot password.');
    await firebase.sendPasswordResetEmail(firebase.auth, email).catch(x => { throw friendly(x); });
    document.getElementById('note').textContent = 'If that email has an account, a reset link is on its way.';
  }));
  on('demo', 'submit', e => {
    e.preventDefault();
    sessionStorage.dev = e.target.email.value;
    getToken = async () => 'dev:' + sessionStorage.dev;
    enter();
  });
}

async function signOut() {
  chatLog = [];
  tabs = [];
  active = 'overview';
  delete sessionStorage.dev;
  getToken = async () => null;
  if (firebase) await firebase.signOut(firebase.auth); else loginView();
}

const skeleton = `<div class="skeleton" role="status" aria-label="Loading your dashboard"><i></i><div><i></i><i></i><i></i></div><i></i></div>`;

async function enter() {
  try {
    if (!root.querySelector('header')) root.innerHTML = skeleton;
    [me, catalog] = await Promise.all([api('/me'), catalog || api('/sports')]);
    if (me.admin) return openTab(active);
    openDashboard(me);
  } catch (e) {
    root.innerHTML = `<div class="narrow"><p class="error">${esc(e.message)}</p><button id="out">Back to sign in</button></div>`;
    document.getElementById('out').onclick = signOut;
  }
}

function shell(content) {
  const title = active === 'mine' ? 'my-dashboard' : tabs.some(x => x.id === active) ? 'player' : active;
  const tabHtml = ([id, label], closable) => `<div class="ctab ${id === active ? 'on' : ''}">
    <button class="title" data-tab="${esc(id)}">${esc(label)}</button>
    ${closable ? `<button class="x" data-close="${esc(id)}" aria-label="Close ${esc(label)}">✕</button>` : ''}</div>`;
  const framed = me.admin ? `<div class="browser"><nav class="strip">${FIXED.map(f => tabHtml(f)).join('')}
      ${tabs.map(x => tabHtml([x.id, x.label], true)).join('')}</nav>
    <div class="address"><button id="reload" aria-label="Reload">⟳</button><span>🔒 spiro / admin / ${esc(title)}</span></div>
    <div class="page">${content}</div></div>` : content;
  const face = me.photo ? `<img class="avatar" src="${esc(me.photo)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar">${esc((me.name || me.email || '?')[0].toUpperCase())}</span>`;
  const item = (id, label) => `<li><button id="${id}" role="menuitem">${label}</button></li>`;
  root.innerHTML = `<header><span class="brand"><img class="mark" src="logo-mark.webp" alt=""><img class="word" src="logo-word.webp" alt="SPIRO"></span>
    <div class="menu"><button id="menubtn" aria-haspopup="menu" aria-expanded="false">${face}<span class="name">${esc(me.name)}</span> ☰</button>
    <ul role="menu" hidden><li class="who">${esc(me.email)}</li>
      ${me.admin ? item('admin', '🛡️ Admin panel') : ''}${item('mine', '📊 My dashboard')}
      ${item('myprofile', '👤 My profile')}${item('mysports', '🏅 My sports')}
      ${firebase && !me.email_verified ? item('verify', '✉️ Verify my email') : ''}${item('out', '↩️ Sign out')}</ul></div></header>
    <main>${framed}</main>`;
  const button = document.getElementById('menubtn'), list = root.querySelector('.menu ul');
  const open = show => { list.hidden = !show; button.setAttribute('aria-expanded', show); };
  button.onclick = e => { e.stopPropagation(); open(list.hidden); };
  root.onclick = () => open(false);
  root.onkeydown = e => e.key === 'Escape' && open(false);
  const click = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  click('out', signOut);
  click('admin', () => openTab('overview'));
  click('mine', () => { active = 'mine'; if (me.admin) addTab('mine', '📊 My dashboard'); openDashboard(me); });
  click('myprofile', () => profileView(me));
  click('mysports', () => sportsView(me));
  click('verify', () => busy(null, async () => {
    await firebase.sendEmailVerification(firebase.auth.currentUser);
    alert('Verification email sent. Open the link, then sign out and sign in again.');
  }));
  click('reload', () => openTab(active));
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => openTab(b.dataset.tab));
  root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => {
    tabs = tabs.filter(x => x.id !== b.dataset.close);
    openTab(active === b.dataset.close ? 'players' : active);
  });
}

function addTab(id, label) {
  if (!tabs.some(x => x.id === id)) tabs.push({ id, label });
}

function openTab(id) {
  active = id;
  if (id === 'mine') return openDashboard(me);
  return tabs.some(x => x.id === id) ? playerView(id) : adminView(id);
}

function openDashboard(player) {
  if (player.age == null) return profileView(player);
  if (!player.sports.length) return sportsView(player);
  playerView(player.uid);
}

/* ---------- sport picker ---------- */
function sportsView(player) {
  const chosen = new Set(player.sports);
  shell(`<h1>What sports do you play?</h1>
    <p class="muted">Pick up to 20. Each one gets its own dashboard.</p>
    <input id="find" type="search" placeholder="Search ${catalog.sports.length} sports" aria-label="Search sports">
    <div class="tiles"></div><div class="savebar"><span id="count"></span>
    <span class="error" id="error" role="alert"></span><button class="primary" id="save">Continue</button></div>`);
  const tiles = document.querySelector('.tiles');
  const count = () => {
    document.getElementById('count').textContent = `${chosen.size} selected`;
    document.getElementById('save').disabled = !chosen.size;
  };
  const draw = text => {
    tiles.innerHTML = catalog.sports.filter(s => s.toLowerCase().includes(text.trim().toLowerCase()))
      .map(s => `<button class="tile" aria-pressed="${chosen.has(s)}" data-s="${esc(s)}">
        <b aria-hidden="true">${sportIcon(s)}</b>${esc(s)}</button>`).join('')
      || '<p class="muted">No sport matches that search.</p>';
  };
  tiles.onclick = e => {
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const s = tile.dataset.s;
    if (chosen.has(s)) chosen.delete(s); else if (chosen.size < 20) chosen.add(s);
    tile.setAttribute('aria-pressed', chosen.has(s));
    count();
  };
  document.getElementById('find').oninput = e => draw(e.target.value);
  document.getElementById('save').onclick = e => busy(e.target, async () => {
    const r = await api(`/players/${encodeURIComponent(player.uid)}/sports`,
      { method: 'PUT', body: { sports: [...chosen] } });
    if (player.uid === me.uid) me = await api('/me');
    toast('Sports updated 🏅');
    playerView(player.uid, r.sports[0]);
  });
  draw(''); count();
}

/* ---------- profile ---------- */
function profileView(player) {
  const field = (name, label, type, extra = '') =>
    `<label>${label}<input name="${name}" type="${type}" value="${esc(player[name])}" required ${extra}></label>`;
  shell(`<div class="narrow card"><h1>Player profile</h1>
    <form id="profile" class="narrow" style="margin:0;padding:0">
    ${field('name', 'Name', 'text', 'maxlength="80"')}
    ${field('age', 'Age (years)', 'number', 'min="8" max="80"')}
    ${field('height_cm', 'Height (cm)', 'number', 'min="90" max="240" step="0.1"')}
    ${field('weight_kg', 'Weight (kg)', 'number', 'min="20" max="200" step="0.1"')}
    <label>Cricket role<select name="playing_role">${['Batter', 'Bowler', 'All-rounder', 'Not a cricketer']
      .map(r => `<option ${r === player.playing_role ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <button class="primary">Save profile</button><p class="error" id="error"></p></form></div>`);
  document.getElementById('profile').onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      await api(`/players/${encodeURIComponent(player.uid)}/profile`,
        { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) });
      if (player.uid === me.uid) me = await api('/me');
      openDashboard({ ...player, ...Object.fromEntries(new FormData(e.target)) });
    });
  };
}

/* ---------- player dashboard ---------- */
async function playerView(uid, sport, tab = 'Overview') {
  const base = `/players/${encodeURIComponent(uid)}`;
  let d;
  try {
    // With no sport given, open the player's first one.
    const first = await api(`${base}/dashboard${sport ? '?sport=' + encodeURIComponent(sport) : ''}`);
    sport ||= first.player.sports[0] || first.sport;
    d = sport === first.sport ? first : await api(`${base}/dashboard?sport=${encodeURIComponent(sport)}`);
  } catch (e) { return alert(e.message); }
  const p = d.player, cricket = sport === catalog.ml_sport;
  const tabs = ['Overview', cricket ? 'Matches' : 'Sessions', 'Plan', 'Chatbot'];
  shell(`<div class="row"><div style="margin-right:auto"><h1>${greeting(p)}</h1>
      <span class="muted">Age ${esc(p.age ?? '–')} · ${esc(p.height_cm ?? '–')} cm · ${esc(p.weight_kg ?? '–')} kg</span></div>
      <button id="sports">Edit sports</button><button id="edit">Edit profile</button></div>
    <div class="row chips">${p.sports.map(s => `<button aria-selected="${s === sport}">${sportIcon(s)} ${esc(s)}</button>`).join('')}</div>
    <nav class="tabs">${tabs.map(t => `<button aria-selected="${t === tab}">${t}</button>`).join('')}</nav>
    <p class="error" id="error" role="alert"></p><div id="view"></div>`);
  document.getElementById('edit').onclick = () => profileView(p);
  document.getElementById('sports').onclick = () => sportsView(p);
  document.querySelectorAll('.chips button').forEach((b, i) => b.onclick = () => playerView(uid, p.sports[i]));
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => playerView(uid, sport, b.textContent));
  const view = document.getElementById('view');
  const reload = () => playerView(uid, sport, tab);
  ({ Overview: cricket ? overview : sportOverview, Matches: matchesTab, Sessions: sessionsTab,
     Plan: planTab, Chatbot: chatTab })[tab](view, d, base, reload);
}

const analysisCard = d => `<section class="card" style="margin-top:16px"><h2>AI player analysis</h2>
  <p class="pre">${esc(d.analysis?.text || 'Not generated yet.')}</p>
  <p class="muted">${d.analysis ? `Source: ${esc(d.analysis.source)} · ${esc(d.analysis.created)}` : ''}</p>
  <button class="primary" id="analyse">${d.analysis ? 'Refresh analysis' : 'Generate analysis'}</button></section>`;

function wireAnalysis(view, d, base, reload) {
  view.querySelector('#analyse').onclick = e => busy(e.target, async () => {
    await api(`${base}/analysis?sport=${encodeURIComponent(d.sport)}`, { method: 'POST' }); reload();
  });
}

function greeting(p) {
  const hour = new Date().getHours(), first = esc((p.name || '').split(' ')[0]);
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return p.uid === me.uid ? `${hello}, ${first} 👋` : esc(p.name);
}

function sportOverview(view, d, base, reload) {
  const s = d.sessions;
  if (!s.length) {
    view.innerHTML = `<div class="card"><h2>Your ${esc(d.sport)} story starts here ✨</h2><p>Add your first session in the Sessions tab. Even a short practice counts.</p></div>`;
    return;
  }
  const chart = (title, items, value) => `<section class="card"><h2>${title}</h2>${lineChart(
    items.map(x => x.session_date), [{ name: title, color: '#2a78d6', values: items.map(value) }], title)}</section>`;
  const scored = s.filter(x => x.score != null), played = s.filter(x => x.result);
  view.innerHTML = `<div class="grid">
    ${[['Sessions', s.length], ['Average rating', d.metrics.avg_rating],
       ['Sessions per week', d.metrics.sessions_per_week],
       ['Wins', played.length ? `${played.filter(x => x.result === 'Win').length} of ${played.length}` : '–']]
      .map(([k, v]) => `<section class="card"><span class="muted">${k}</span><div class="tier count">${v}</div></section>`).join('')}
    </div><div class="grid" style="margin-top:16px">${chart('Self-rating', s, x => x.rating)}
    ${chart('Minutes', s, x => x.minutes)}${scored.length ? chart('Score', scored, x => x.score) : ''}</div>
    <p class="muted" style="margin-top:12px">The ML performance tier is available for cricket only.</p>${analysisCard(d)}`;
  wireAnalysis(view, d, base, reload);
}

function sessionsTab(view, d, base, reload) {
  view.innerHTML = `<section class="card"><h2>Add a ${esc(d.sport)} session</h2><form class="fields">
    <label>Date<input name="session_date" type="date" required></label>
    <label>Minutes<input name="minutes" type="number" min="1" max="900" required></label>
    <label>Rating 1 to 10<input name="rating" type="number" min="1" max="10" required></label>
    <label>Result<select name="result"><option value="">Practice</option><option>Win</option><option>Loss</option><option>Draw</option></select></label>
    <label>Score, time or distance<input name="score" type="number" step="any"></label>
    <label>Notes<input name="notes" maxlength="500"></label><button class="primary">Add session</button></form></section>
    <section class="card" style="margin-top:16px"><h2>History (${d.sessions.length})</h2><div class="scroll"><table>
    <tr><th>Date</th><th>Minutes</th><th>Rating</th><th>Result</th><th>Score</th><th>Notes</th><th></th></tr>
    ${[...d.sessions].reverse().map(x => `<tr><td>${esc(x.session_date)}</td><td>${x.minutes}</td><td>${x.rating}</td>
      <td>${esc(x.result || 'Practice')}</td><td>${x.score ?? '–'}</td><td>${esc(x.notes)}</td>
      <td><button data-id="${x.id}">Delete</button></td></tr>`).join('')}</table></div></section>`;
  view.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const body = { ...Object.fromEntries(new FormData(e.target)), sport: d.sport };
    if (body.score === '') delete body.score;
    busy(e.submitter, async () => { await api(base + '/sessions', { method: 'POST', body }); toast('Session saved. Nice work 💪'); reload(); });
  };
  view.querySelectorAll('[data-id]').forEach(b => b.onclick = () => confirm('Delete this session?') &&
    busy(b, async () => { await api(`${base}/sessions/${b.dataset.id}`, { method: 'DELETE' }); reload(); }));
}

function overview(view, d, base, reload) {
  const found = Object.entries(d.profile.disciplines);
  if (!found.length) {
    view.innerHTML = `<div class="card"><h2>Let's get to know your game 🏏</h2><p>Add at least ${d.min_matches} matches in the Matches tab and your profile appears here.</p></div>`;
    return;
  }
  const bar = (label, pct, text) => `<div class="bar"><span>${esc(label)}</span>
    <span class="track"><span class="fill" style="display:block;width:${pct}%"></span></span><span>${esc(text)}</span></div>`;
  const pills = (list, cls) => list.map(i => `<span class="pill ${cls}">${esc(i.label)} ${i.value}</span>`).join('')
    || '<span class="muted">None stand out</span>';
  const bat = d.matches.filter(m => m.balls > 0), bowl = d.matches.filter(m => m.balls_bowled > 0);
  const runs = bat.map(m => m.runs), eco = bowl.map(m => 6 * m.runs_conceded / m.balls_bowled);
  view.innerHTML = `<div class="grid">
    ${found.map(([name, v]) => `<section class="card"><h2>${name === 'batting' ? 'Batting' : 'Bowling'} tier</h2>
      <div class="tier">${esc(v.tier)}</div>
      ${Object.entries(v.probabilities).sort((a, b) => b[1] - a[1]).map(([t, x]) => bar(t, 100 * x, Math.round(100 * x) + '%')).join('')}
      <p class="muted">${esc(v.model.replace('_', ' '))}, ${Math.round(100 * v.test_accuracy)}% test accuracy
      on ${d.profile.data_source === 'simulated' ? 'simulated' : 'your training'} data.</p></section>
    <section class="card"><h2>${name === 'batting' ? 'Batting' : 'Bowling'} percentiles</h2>
      ${v.metrics.map(m => bar(`${m.label} ${m.value}`, m.percentile, m.percentile)).join('')}
      <p class="muted">Higher is better. Compared with the training players.</p></section>`).join('')}
    <section class="card"><h2>Strengths and weaknesses</h2><div>${pills(d.profile.strengths, '')}</div>
      <div>${pills(d.profile.weaknesses, 'weak')}</div></section>
    ${bat.length ? `<section class="card"><h2>Runs per innings</h2>${lineChart(bat.map(m => m.match_date), [
      { name: 'Runs', color: '#2a78d6', values: runs },
      { name: '5-match average', color: '#eb6834', values: rolling(runs) }], 'Runs per innings')}</section>` : ''}
    ${bowl.length ? `<section class="card"><h2>Economy rate</h2>${lineChart(bowl.map(m => m.match_date), [
      { name: 'Economy', color: '#2a78d6', values: eco },
      { name: '5-match average', color: '#eb6834', values: rolling(eco) }], 'Economy rate')}</section>` : ''}
    </div>${analysisCard(d)}`;
  wireAnalysis(view, d, base, reload);
}

function matchesTab(view, d, base, reload) {
  const num = (name, label) => `<label>${label}<input name="${name}" type="number" min="0" value="0"></label>`;
  view.innerHTML = `<section class="card"><h2>Add a match</h2><form id="match" class="fields">
    <label>Date<input name="match_date" type="date" required></label>
    ${num('runs', 'Runs')}${num('balls', 'Balls faced')}${num('fours', 'Fours')}${num('sixes', 'Sixes')}
    <label>Got out?<select name="dismissed"><option value="true">Yes</option><option value="false">No</option></select></label>
    ${num('balls_bowled', 'Balls bowled')}${num('runs_conceded', 'Runs conceded')}${num('wickets', 'Wickets')}
    <button class="primary">Add match</button></form></section>
    <section class="card" style="margin-top:16px"><h2>Upload CSV</h2>
    <p class="muted">Columns: match_date (YYYY-MM-DD), runs, balls, dismissed (1 or 0), fours, sixes, balls_bowled, runs_conceded, wickets</p>
    <input type="file" id="file" accept=".csv"></section>
    <section class="card" style="margin-top:16px"><h2>History (${d.matches.length})</h2><div class="scroll"><table>
    <tr><th>Date</th><th>Runs</th><th>Balls</th><th>Out</th><th>4s</th><th>6s</th><th>Bowled</th><th>Conceded</th><th>Wkts</th><th></th></tr>
    ${[...d.matches].reverse().map(m => `<tr><td>${esc(m.match_date)}</td><td>${m.runs}</td><td>${m.balls}</td>
      <td>${m.dismissed ? 'Yes' : 'No'}</td><td>${m.fours}</td><td>${m.sixes}</td><td>${m.balls_bowled}</td>
      <td>${m.runs_conceded}</td><td>${m.wickets}</td><td><button data-id="${m.id}">Delete</button></td></tr>`).join('')}
    </table></div></section>`;
  view.querySelector('#match').onsubmit = e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    body.dismissed = body.dismissed === 'true';
    busy(e.submitter, async () => { await api(base + '/matches', { method: 'POST', body }); toast('Match saved. Well played 🏏'); reload(); });
  };
  view.querySelector('#file').onchange = e => busy(null, async () => {
    const csv = await e.target.files[0].text();
    try { await api(base + '/matches/csv', { method: 'POST', body: { csv } }); reload(); }
    catch (err) { document.getElementById('error').textContent = err.message; }
  });
  view.querySelectorAll('[data-id]').forEach(b => b.onclick = () => confirm('Delete this match?') &&
    busy(b, async () => { await api(`${base}/matches/${b.dataset.id}`, { method: 'DELETE' }); reload(); }));
}

function planTab(view, d, base, reload) {
  const sport = encodeURIComponent(d.sport);
  const editor = g => me.admin ? `<form class="fields" data-goal="${g.id}">
    <label>Target<input name="target" type="number" step="any" min="0" value="${g.target}" required></label>
    <label>Due<input name="due_date" type="date" value="${esc(g.due_date)}" required></label>
    <button>Save</button><button type="button" data-remove="${g.id}">Remove</button></form>` : '';
  view.innerHTML = `<section class="card"><h2>${esc(d.sport)} development plan</h2>
    <p class="muted">A new plan replaces the current goals for this sport.</p>
    <button class="primary" id="plan">${d.goals.length ? 'Create a new plan' : 'Create my plan'}</button></section>
    ${me.admin ? `<section class="card" style="margin-top:16px"><h2>Admin: add a goal</h2><form class="fields" id="newgoal">
      <label>Metric<select name="metric">${Object.entries(d.goal_metrics).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <label>Horizon<select name="horizon"><option>Short term</option><option>Long term</option></select></label>
      <label>Target<input name="target" type="number" step="any" min="0" required></label>
      <label>Due<input name="due_date" type="date" required></label><button class="primary">Add goal</button></form></section>` : ''}
    <div class="grid" style="margin-top:16px">${d.goals.map(g => `<section class="card">
      <h2>${esc(g.label)} · ${esc(g.horizon)}</h2>
      <p>From <b>${g.baseline}</b> to <b>${g.target}</b> by ${esc(g.due_date)}. Now ${g.current ?? '–'}.</p>
      <div class="track" style="margin:10px 0"><div class="fill" style="width:${g.progress}%"></div></div>
      <p class="muted">${g.progress}% of the way</p><p>${esc(g.drill)}</p>${editor(g)}</section>`).join('')}</div>`;
  const send = (button, path, method, body) =>
    busy(button, async () => { await api(path, { method, body }); reload(); });
  view.querySelector('#plan').onclick = e => (!d.goals.length || confirm('Replace the current plan?')) &&
    send(e.target, `${base}/plan?sport=${sport}`, 'POST');
  view.querySelector('#newgoal')?.addEventListener('submit', e => {
    e.preventDefault();
    send(e.submitter, `/admin${base}/goals`, 'POST', { ...Object.fromEntries(new FormData(e.target)), sport: d.sport });
  });
  view.querySelectorAll('[data-goal]').forEach(f => f.onsubmit = e => {
    e.preventDefault();
    send(e.submitter, `/admin/goals/${f.dataset.goal}`, 'PUT', Object.fromEntries(new FormData(f)));
  });
  view.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => confirm('Remove this goal?') &&
    send(b, `/admin/goals/${b.dataset.remove}`, 'DELETE'));
}

function chatTab(view) {
  const draw = () => {
    const box = view.querySelector('.chat');
    box.innerHTML = chatLog.map(m => `<div class="msg ${m.me ? 'me' : ''}">${esc(m.text)}${
      m.sources?.length ? `<div class="muted">Sources: ${m.sources.map(s => `[${s.n}] ${esc(s.title)}`).join('; ')}</div>` : ''}</div>`).join('')
      || '<p class="muted">Try: How can I improve my batting consistency?</p>';
    box.scrollTop = box.scrollHeight;
  };
  view.innerHTML = `<section class="card"><h2>Sports chatbot</h2><div class="chat" aria-live="polite"></div>
    <form class="row"><input name="q" required minlength="3" maxlength="500" placeholder="Ask about technique, rules or recovery"
    style="flex:1;min-width:200px" aria-label="Question"><button class="primary">Ask</button></form></section>`;
  draw();
  view.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const question = e.target.q.value;
    busy(e.submitter, async () => {
      const r = await api('/chat', { method: 'POST', body: { question } });
      chatLog.push({ me: true, text: question }, { text: r.answer, sources: r.sources });
      e.target.reset(); draw();
    });
  };
}

/* ---------- admin ---------- */
async function adminView(view = 'overview') {
  active = view;
  let players;
  try { players = await api('/admin/players'); } catch (e) { return alert(e.message); }
  const when = v => v ? new Date(v).toLocaleString() : '–';
  const action = (p, name, label) => `<button data-uid="${esc(p.uid)}" data-do="${name}">${label}</button>`;
  const openPlayer = uid => {
    const p = players.find(x => x.uid === uid);
    addTab(uid, '👤 ' + p.name);
    openTab(uid);
  };
  if (view === 'overview') {
    const counts = {};
    players.forEach(p => p.sports.forEach(s => counts[s] = (counts[s] || 0) + 1));
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const recent = [...players].sort((a, b) => String(b.last_seen).localeCompare(String(a.last_seen))).slice(0, 6);
    shell(`<h1>Admin overview</h1><div class="grid">
      ${[['👥 Registered users', players.length], ['📝 Entries logged', players.reduce((a, p) => a + p.entries, 0)],
         ['🏅 Sports being played', Object.keys(counts).length], ['⛔ Blocked', players.filter(p => p.blocked).length]]
        .map(([k, v]) => `<section class="card"><span class="muted">${k}</span><div class="tier count">${v}</div></section>`).join('')}
      </div><div class="grid"><section class="card"><h2>Popular sports</h2>${top.map(([s, n]) => `<div class="bar">
        <span>${sportIcon(s)} ${esc(s)}</span><span class="track"><span class="fill" style="display:block;width:${100 * n / top[0][1]}%"></span></span><span>${n}</span></div>`).join('')
        || '<p class="muted">No sports chosen yet.</p>'}</section>
      <section class="card"><h2>Recently active</h2><div class="scroll"><table><tbody>${recent.map(p => `<tr><td>${esc(p.name)}</td>
        <td class="muted">${when(p.last_seen)}</td><td>${action(p, 'open', 'Open')}</td></tr>`).join('')}</tbody></table></div></section></div>`);
    document.querySelectorAll('[data-do=open]').forEach(b => b.onclick = () => openPlayer(b.dataset.uid));
    return;
  }
  const tables = {
    players: {
      title: 'Players', head: ['Name', 'Sports', 'Age', 'Entries', 'Batting', 'Bowling', 'Actions'],
      row: p => [esc(p.name), p.sports.map(s => `<span title="${esc(s)}">${sportIcon(s)}</span>`).join(' ') || '–', esc(p.age ?? '–'), p.entries,
        esc(p.tiers.batting || '–'), esc(p.tiers.bowling || '–'),
        action(p, 'open', 'Dashboard') + (p.admin ? '' :
          action(p, 'block', p.blocked ? 'Unblock' : 'Block') + action(p, 'delete', 'Delete'))],
    },
    accounts: {
      title: 'Login accounts', head: ['Email', 'Name', 'Sign-in method', 'Email verified', 'First sign-in', 'Last seen', 'Status', 'User ID'],
      row: p => [esc(p.email), esc(p.name), esc(p.provider || '–'), p.email_verified ? 'Yes' : 'No',
        when(p.first_seen), when(p.last_seen), p.admin ? 'Admin' : p.blocked ? 'Blocked' : 'Active', esc(p.uid)],
    },
  };
  const { title, head, row } = tables[view];
  shell(`<h1>${title}</h1><p class="error" id="error" role="alert"></p>
    <section class="card">${view === 'accounts' ? '<p class="muted">Passwords are held by Firebase; SPIRO never receives or stores them.</p>' : ''}
    <input id="search" placeholder="Search by name, email or sport" aria-label="Search users">
    <div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div></section>`);
  const body = document.querySelector('tbody');
  const draw = text => body.innerHTML = players
    .filter(p => `${p.name} ${p.email} ${p.sports.join(' ')}`.toLowerCase().includes(text.toLowerCase()))
    .map(p => `<tr>${row(p).map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
  body.onclick = e => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const p = players.find(x => x.uid === b.dataset.uid), path = `/admin/players/${encodeURIComponent(p.uid)}`;
    if (b.dataset.do === 'open') return openPlayer(p.uid);
    if (b.dataset.do === 'block') return busy(b, async () => {
      await api(path + '/block', { method: 'PUT', body: { blocked: !p.blocked } }); adminView(view);
    });
    if (confirm(`Delete all SPIRO data for ${p.email}? This cannot be undone.`))
      busy(b, async () => {
        await api(path, { method: 'DELETE' }); tabs = tabs.filter(x => x.id !== p.uid); adminView(view);
      });
  };
  document.getElementById('search').oninput = e => draw(e.target.value);
  draw('');
}

autoWatch(root);
spotlight();
start().catch(e => { root.innerHTML = `<p class="loading error">${esc(e.message)}</p>`; });
