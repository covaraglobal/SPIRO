import { lineChart, rolling } from './charts.js';

const root = document.getElementById('app');
const esc = v => String(v ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let cfg, me, catalog, firebase, getToken = async () => null, chatLog = [];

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
  cfg = await api('/config');
  if (cfg.firebase.apiKey) {
    const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
    const [{ initializeApp }, fa] = await Promise.all(
      [import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')]);
    firebase = { ...fa, auth: fa.getAuth(initializeApp(cfg.firebase)) };
    fa.onAuthStateChanged(firebase.auth, user => {
      if (!user) return loginView();
      getToken = () => user.getIdToken();
      enter();
    });
  } else if (cfg.devAuth && sessionStorage.dev) {
    getToken = async () => 'dev:' + sessionStorage.dev;
    enter();
  } else loginView();
}

function loginView() {
  root.innerHTML = `<div class="login"><section class="hero">
    <h1>Know your game.<br><b>Grow your game.</b></h1>
    <p>SPIRO turns your cricket numbers into a performance profile and a development plan.</p>
    <ul><li>Trained ML performance tiers</li><li>AI coaching notes and goals</li>
    <li>Sports chatbot with sources</li></ul></section>
    <section class="signin"><div><h1>Sign in</h1>
    ${cfg.firebase.apiKey ? '<button class="primary" id="google">Continue with Google</button>' :
      '<p class="muted">Google sign-in appears once the Firebase settings are added to .env.</p>'}
    ${cfg.devAuth ? `<form id="demo" class="narrow" style="margin:0;padding:0">
      <label>Demo email (local only)<input name="email" type="email" required></label>
      <button>Use demo sign-in</button></form>` : ''}
    ${cfg.dbError ? `<p class="error">Database problem: ${esc(cfg.dbError)}.</p>` : ''}
    ${cfg.temporaryStorage ? '<p class="error">Test deployment: no database is connected, so saved data will be lost.</p>' : ''}
    <p class="error" id="error"></p></div></section></div>`;
  document.getElementById('google')?.addEventListener('click', e => busy(e.target,
    () => firebase.signInWithPopup(firebase.auth, new firebase.GoogleAuthProvider())));
  document.getElementById('demo')?.addEventListener('submit', e => {
    e.preventDefault();
    sessionStorage.dev = e.target.email.value;
    getToken = async () => 'dev:' + sessionStorage.dev;
    enter();
  });
}

async function signOut() {
  chatLog = [];
  delete sessionStorage.dev;
  getToken = async () => null;
  if (firebase) await firebase.signOut(firebase.auth); else loginView();
}

async function enter() {
  try {
    me = await api('/me');
    catalog = await api('/sports');
    if (me.admin) return adminView();
    openDashboard(me);
  } catch (e) {
    root.innerHTML = `<div class="narrow"><p class="error">${esc(e.message)}</p><button id="out">Back to sign in</button></div>`;
    document.getElementById('out').onclick = signOut;
  }
}

function shell(content) {
  root.innerHTML = `<header><span class="logo">SPIRO</span>
    ${me.admin ? '<button id="admin">Admin panel</button><button id="mine">My dashboard</button>' : ''}
    ${me.photo ? `<img src="${esc(me.photo)}" alt="" referrerpolicy="no-referrer">` : ''}
    <span>${esc(me.name)}</span><button id="out">Sign out</button></header><main>${content}</main>`;
  document.getElementById('out').onclick = signOut;
  if (me.admin) {
    document.getElementById('admin').onclick = () => adminView();
    document.getElementById('mine').onclick = () => openDashboard(me);
  }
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
        <b>${esc(s.split(' ').map(w => w[0]).join('').slice(0, 2))}</b>${esc(s)}</button>`).join('')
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
  shell(`<div class="row"><div style="margin-right:auto"><h1>${esc(p.name)}</h1>
      <span class="muted">Age ${esc(p.age ?? '–')} · ${esc(p.height_cm ?? '–')} cm · ${esc(p.weight_kg ?? '–')} kg</span></div>
      <button id="sports">Edit sports</button><button id="edit">Edit profile</button></div>
    <div class="row chips">${p.sports.map(s => `<button aria-selected="${s === sport}">${esc(s)}</button>`).join('')}</div>
    <nav class="tabs">${tabs.map(t => `<button aria-selected="${t === tab}">${t}</button>`).join('')}</nav>
    <p class="error" id="error" role="alert"></p><div id="view"></div>`);
  document.getElementById('edit').onclick = () => profileView(p);
  document.getElementById('sports').onclick = () => sportsView(p);
  document.querySelectorAll('.chips button').forEach(b => b.onclick = () => playerView(uid, b.textContent));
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

function sportOverview(view, d, base, reload) {
  const s = d.sessions;
  if (!s.length) {
    view.innerHTML = `<div class="card"><h2>No ${esc(d.sport)} data yet</h2><p>Add a session in the Sessions tab.</p></div>`;
    return;
  }
  const chart = (title, items, value) => `<section class="card"><h2>${title}</h2>${lineChart(
    items.map(x => x.session_date), [{ name: title, color: '#2a78d6', values: items.map(value) }], title)}</section>`;
  const scored = s.filter(x => x.score != null), played = s.filter(x => x.result);
  view.innerHTML = `<div class="grid">
    ${[['Sessions', s.length], ['Average rating', d.metrics.avg_rating],
       ['Sessions per week', d.metrics.sessions_per_week],
       ['Wins', played.length ? `${played.filter(x => x.result === 'Win').length} of ${played.length}` : '–']]
      .map(([k, v]) => `<section class="card"><span class="muted">${k}</span><div class="tier">${v}</div></section>`).join('')}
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
    busy(e.submitter, async () => { await api(base + '/sessions', { method: 'POST', body }); reload(); });
  };
  view.querySelectorAll('[data-id]').forEach(b => b.onclick = () => confirm('Delete this session?') &&
    busy(b, async () => { await api(`${base}/sessions/${b.dataset.id}`, { method: 'DELETE' }); reload(); }));
}

function overview(view, d, base, reload) {
  const found = Object.entries(d.profile.disciplines);
  if (!found.length) {
    view.innerHTML = `<div class="card"><h2>No profile yet</h2><p>Add at least ${d.min_matches} matches in the Matches tab.</p></div>`;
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
    busy(e.submitter, async () => { await api(base + '/matches', { method: 'POST', body }); reload(); });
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
async function adminView(tab = 'Players') {
  let players;
  try { players = await api('/admin/players'); } catch (e) { return alert(e.message); }
  const when = v => v ? new Date(v).toLocaleString() : '–';
  const action = (p, name, label) => `<button data-uid="${esc(p.uid)}" data-do="${name}">${label}</button>`;
  const tables = {
    Players: {
      head: ['Name', 'Sports', 'Age', 'Entries', 'Batting', 'Bowling', 'Actions'],
      row: p => [esc(p.name), esc(p.sports.join(', ') || '–'), esc(p.age ?? '–'), p.entries,
        esc(p.tiers.batting || '–'), esc(p.tiers.bowling || '–'),
        action(p, 'open', 'Dashboard') + (p.admin ? '' :
          action(p, 'block', p.blocked ? 'Unblock' : 'Block') + action(p, 'delete', 'Delete'))],
    },
    'Login accounts': {
      head: ['Email', 'Name', 'Sign-in method', 'Email verified', 'First sign-in', 'Last seen', 'Status', 'User ID'],
      row: p => [esc(p.email), esc(p.name), esc(p.provider || '–'), p.email_verified ? 'Yes' : 'No',
        when(p.first_seen), when(p.last_seen), p.admin ? 'Admin' : p.blocked ? 'Blocked' : 'Active', esc(p.uid)],
    },
  };
  const { head, row } = tables[tab];
  shell(`<h1>Admin panel</h1><div class="grid">
    ${[['Registered users', players.length], ['Entries logged', players.reduce((a, p) => a + p.entries, 0)],
       ['Blocked', players.filter(p => p.blocked).length]]
      .map(([k, v]) => `<section class="card"><span class="muted">${k}</span><div class="tier">${v}</div></section>`).join('')}
    </div><nav class="tabs">${Object.keys(tables).map(n => `<button aria-selected="${n === tab}">${n}</button>`).join('')}</nav>
    <p class="error" id="error" role="alert"></p>
    <section class="card">${tab === 'Login accounts' ? '<p class="muted">Google handles passwords; SPIRO never receives or stores them.</p>' : ''}
    <input id="search" placeholder="Search by name, email or sport" aria-label="Search users">
    <div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div></section>`);
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => adminView(b.textContent));
  const body = document.querySelector('tbody');
  const draw = text => body.innerHTML = players
    .filter(p => `${p.name} ${p.email} ${p.sports.join(' ')}`.toLowerCase().includes(text.toLowerCase()))
    .map(p => `<tr>${row(p).map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
  body.onclick = e => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const p = players.find(x => x.uid === b.dataset.uid), path = `/admin/players/${encodeURIComponent(p.uid)}`;
    if (b.dataset.do === 'open') return playerView(p.uid);
    if (b.dataset.do === 'block') return busy(b, async () => {
      await api(path + '/block', { method: 'PUT', body: { blocked: !p.blocked } }); adminView(tab);
    });
    if (confirm(`Delete all SPIRO data for ${p.email}? This cannot be undone.`))
      busy(b, async () => { await api(path, { method: 'DELETE' }); adminView(tab); });
  };
  document.getElementById('search').oninput = e => draw(e.target.value);
  draw('');
}

start().catch(e => { root.innerHTML = `<p class="loading error">${esc(e.message)}</p>`; });
