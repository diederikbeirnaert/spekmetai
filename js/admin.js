// Admin: inloggen, quizzen maken, weekendbrieven schrijven, instellingen.
import { $, $$, ART, esc, shell, toast, uid, parseMediaUrl, mediaHtml, compressImage, md, fmtDate, setSessionHint, AVATAR_BGS, avatarPreview, av, setAvatars } from './common.js?v=w2';
import { renderTwister, LIMBS } from './twister.js?v=w2';
import { makeMap, eggPin, goalPin, tColor, tempFor, distanceKm, fmtKm, dayLabel, edgesTable, dayIndex } from './mapkit.js?v=w2';
import { flatGuesses, addGuessPins, focusPins, mountGuessBoard } from './guessboard.js?v=w2';
import { mountPlaylistAdmin } from './playlistadmin.js?v=w2';
import { loadMissions, missionsToolbar, missionField, wireMissions } from './missions.js?v=w2';
import { mountScoreAdmin } from './scoreadmin.js?v=w2';
import { mountHitsterAdmin } from './hitsteradmin.js?v=w2';
import { handleCallback as spotifyCallback } from './spotify.js?v=w2';
import { mountWeekends, mountWeekendSettings, inviteCard, wireInviteCard } from './weekendadmin.js?v=w2';
import { mountBokaalAdmin } from './bokaaladmin.js?v=w3';
import { weekendId, setWeekend, cacheMeta, hasFeature } from './weekend.js?v=w2';
import {
  configured, db, wref, ref, get, set, update, remove, push, useAuth, currentUser, notConfiguredHtml,
  signOut, updatePassword, EmailAuthProvider, reauthenticateWithCredential, whoAmI, watchAvatars, loadMeta, restGet,
} from './fb.js?v=w2';

shell('admin');
const app = $('#app');
const TYPES = { mc: 'Meerkeuze', tf: 'Waar / niet waar', open: 'Open antwoord', info: 'Infoslide' };
const TIMES = [5, 10, 15, 20, 30, 45, 60, 90, 120];

let user, dirty = false, quiz = null, letter = null;
let light = false; // admin light: beperkte rechten (quizzen, hosten, opdrachten, raadkaart bekijken)
let me = null, head = false, meta = null, myWeekends = {}; // wie ben ik, welk weekend, welke weekends mag ik beheren
const on = (k) => hasFeature(meta, k);
const mediaCache = {};

window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
window.addEventListener('hashchange', () => route());

init();

async function init() {
  if (!configured) return void (app.innerHTML = notConfiguredHtml());
  useAuth('local');
  user = await currentUser();
  if (!user || user.isAnonymous) return renderLogin();
  me = await whoAmI(user); // springt zo nodig naar het weekend van deze gebruiker
  if (!me) return renderNotAdmin();
  head = !!me.head;
  meta = await loadMeta();
  if (weekendId() && !meta) { setWeekend(null); meta = null; }
  if (meta) cacheMeta(weekendId(), meta);
  if (me.role === 'member') {
    if (!me.mod) return void location.replace('account.html'); // weekendganger, geen admin
    light = true;
    setSessionHint(me);
    return route();
  }
  setSessionHint(me);
  // Tussen welke weekends kan ik wisselen?
  const list = (await restGet('weekendList').catch(() => null)) || {};
  if (head) myWeekends = list;
  else {
    const mine = (await get(ref(db, `userWeekends/${user.uid}`)).catch(() => null))?.val() || {};
    myWeekends = Object.fromEntries(Object.keys(mine).filter((w) => mine[w] === 'owner' && list[w]).map((w) => [w, list[w]]));
  }
  // Terug van Spotify na het koppelen?
  try { if (await spotifyCallback()) toast('Spotify is gekoppeld 🎧', 'ok'); } catch (e) { toast(`Spotify koppelen mislukte: ${e.message}`, 'bad'); }
  route();
}

/* ---------- Login ---------- */
function renderLogin() {
  setSessionHint(null);
  location.replace('login.html?next=admin.html');
}

function renderNotAdmin() {
  app.innerHTML = `<div class="card stack" style="max-width:640px;margin:auto">
    <h2>Bijna! Nog één stapje 🥚</h2>
    <p>Je bent ingelogd, maar dit account is nog geen admin. Ga in de Firebase-console naar <b>Realtime Database → Data</b> en voeg dit toe:</p>
    <div class="notice"><code>admins</code> → <code>${esc(user.uid)}</code> : <code>true</code></div>
    <div class="row"><button class="btn" onclick="location.reload()">Opnieuw proberen</button><button class="btn ghost" id="lo">Uitloggen</button></div></div>`;
  $('#lo').onclick = () => signOut(useAuth()).then(() => { setSessionHint(null); location.href = 'index.html'; });
}

/* ---------- Routing ---------- */
let currentHash = location.hash;
function route() {
  if (dirty && location.hash !== currentHash && !confirm('Je hebt niet-opgeslagen wijzigingen. Toch verdergaan?')) {
    history.replaceState(null, '', currentHash || location.pathname);
    return;
  }
  currentHash = location.hash;
  dirty = false;
  const [page, id] = location.hash.slice(1).split('/').map(decodeURIComponent);
  // De hoofdadmin zonder gekozen weekend: de lijst met weekends.
  if (page === 'weekends' && head) {
    frame('weekends', '<div id="wka"><div class="card muted">Laden…</div></div>');
    return mountWeekends($('#wka'), { user });
  }
  // Het leaderboard van de bokaal (los van de weekends).
  if ((page === 'bokaal' || page === 'vis') && head) {
    frame(page, '<div id="bka"><div class="card muted">Laden…</div></div>');
    return mountBokaalAdmin($('#bka'), page);
  }
  if (!weekendId()) {
    if (head) { location.hash = 'weekends'; return; }
    return void (app.innerHTML = `<div class="card center login-wrap"><h2>Je beheert (nog) geen weekend</h2><p class="muted">Vraag de hoofdchef om je aan een weekend toe te voegen.</p></div>`);
  }
  if (page === 'weekend' && !light) {
    frame('weekend', '<div id="wks"><div class="card muted">Laden…</div></div>');
    return mountWeekendSettings($('#wks'), { onSaved: (m) => { meta = m; cacheMeta(weekendId(), m); } });
  }
  // Uitgeschakelde functies: terug naar het eerste tabblad.
  const featureOf = { quiz: 'quiz', quizzes: 'quiz', scores: 'scoreboard', hitster: 'hitster', letter: 'brief', letters: 'brief', raadkaart: 'raadkaart', playlist: 'playlist', twister: 'twister' };
  if (featureOf[page] && !on(featureOf[page]) && !(featureOf[page] === 'quiz' && on('twister'))) { location.hash = firstTab(); return; }
  // Admin light ziet de weekendbrief en de instellingen niet.
  if (light && ['letter', 'letters', 'settings', 'playlist'].includes(page)) return listQuizzes();
  if (page === 'playlist') {
    frame('playlist', '<div id="pla"><div class="card muted">Laden…</div></div>');
    return mountPlaylistAdmin($('#pla'));
  }
  if (light && page === 'members') return missionsLight();
  if (light && page === 'raadkaart') return raadkaartLight();
  if (page === 'quiz') return editQuiz(id);
  if (page === 'letter') return editLetter(id);
  if (page === 'letters') return listLetters();
  if (page === 'settings') return settings();
  if (page === 'members') return listMembers();
  if (page === 'raadkaart') return raadkaartAdmin();
  if (!page || (page === 'quizzes' && !on('quiz') && !on('twister'))) { const t = firstTab(); if (t !== 'quizzes') { location.hash = t; return; } }
  if (page === 'hitster') {
    frame('hitster', '<div id="hsa"><div class="card muted">Laden…</div></div>');
    return mountHitsterAdmin($('#hsa'), { light });
  }
  if (page === 'scores') {
    frame('scores', '<div id="sba"><div class="card muted">Laden…</div></div>');
    return mountScoreAdmin($('#sba'), { light });
  }
  if (page === 'twister') {
    frame('twister', '<div id="tw"></div>');
    return renderTwister($('#tw'));
  }
  listQuizzes();
}

// Tabbladen van het huidige weekend, enkel voor de functies die aan staan.
function tabsFor() {
  if (!weekendId()) return head ? [['weekends', '🗓️ Weekends'], ['bokaal', '🐟 Bokaal'], ['vis', '🐠 Vis']] : [];
  return [
    head && ['weekends', '🗓️ Weekends'],
    head && ['bokaal', '🐟 Bokaal'],
    head && ['vis', '🐠 Vis'],
    !light && ['weekend', '⚙️ Weekend'],
    (on('quiz') || on('twister')) && ['quizzes', '🍳 Quizzen'],
    on('scoreboard') && ['scores', '🏆 Scorebord'],
    on('hitster') && ['hitster', '🎵 Hitster'],
    !light && on('brief') && ['letters', '✉️ Weekendbrief'],
    ['members', light ? (on('missions') ? '🤫 Opdrachten' : '👥 Weekendgangers') : '👥 Weekendgangers'],
    on('raadkaart') && ['raadkaart', '🗺️ Raadkaart'],
    !light && on('playlist') && ['playlist', '🎵 Playlist'],
    on('twister') && ['twister', '🌀 Twister'],
    !light && ['settings', '🔑 Account & back-up'],
  ].filter(Boolean);
}
const firstTab = () => (tabsFor().find(([k]) => !['weekends', 'weekend', 'bokaal', 'vis'].includes(k)) || tabsFor()[0] || ['members'])[0];

function frame(active, html) {
  const tabs = tabsFor();
  const ids = Object.keys(myWeekends);
  const switcher = !light && (head || ids.length > 1)
    ? `<select class="input wk-switch" id="wksel" title="Wissel van weekend">${weekendId() ? '' : '<option value="">— Kies een weekend</option>'}
        ${ids.map((w) => `<option value="${esc(w)}" ${w === weekendId() ? 'selected' : ''}>${esc(myWeekends[w].emoji || '🍳')} ${esc(myWeekends[w].name)}</option>`).join('')}</select>`
    : meta ? `<span class="pill">${esc(meta.emoji || '🍳')} ${esc(meta.name)}</span>` : '';
  app.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:10px">
      <h1 style="margin:0">Keuken <span class="wobble" style="display:inline-block;width:52px;vertical-align:middle">${ART.egg()}</span>
        ${light ? '<span class="pill yolk" style="font-size:.9rem;vertical-align:middle">🛡️ Admin light</span>' : head ? '<span class="pill yolk" style="font-size:.9rem;vertical-align:middle">👑 Hoofdchef</span>' : ''}</h1>
      <div class="row">${switcher}${weekendId() && (on('quiz') || on('twister')) ? '<a class="btn small ghost" href="host.html">▶ Host een quiz</a>' : ''}</div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<a class="tab ${active === k ? 'active' : ''}" href="#${k}">${l}</a>`).join('')}</div>
    <div id="view">${html}</div>`;
  $('#wksel')?.addEventListener('change', (e) => {
    if (dirty && !confirm('Je hebt niet-opgeslagen wijzigingen. Toch wisselen?')) { e.target.value = weekendId() || ''; return; }
    dirty = false;
    setWeekend(e.target.value || null);
    location.hash = '';
    location.reload();
  });
}

/* ---------- Quizlijst ---------- */
async function listQuizzes() {
  frame('quizzes', '<div class="card muted">Laden…</div>');
  const all = (await get(wref('quizzes'))).val() || {};
  const list = Object.entries(all).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  $('#view').innerHTML = `
    <div class="row" style="margin-bottom:16px"><button class="btn bacon" id="new">+ Nieuwe quiz</button>
      ${list.length ? '' : '<button class="btn ghost" id="seed">Voorbeeldquiz laden</button>'}</div>
    <div class="list">${list.map(([id, q], i) => `
      <div class="card list-item slide-up" style="animation-delay:${i * 0.05}s">
        <div class="grow"><h3>${esc(q.title || 'Naamloze quiz')}</h3>
          <span class="muted">${(q.questions || []).length} vragen${q.updatedAt ? ` · bijgewerkt ${new Date(q.updatedAt).toLocaleDateString('nl-BE')}` : ''}</span></div>
        <a class="btn small" href="host.html?quiz=${encodeURIComponent(id)}">▶ Host</a>
        <a class="btn small ghost" href="#quiz/${encodeURIComponent(id)}">✏️ Bewerk</a>
        <button class="btn small ghost icon" data-dup="${esc(id)}" title="Dupliceren">⧉</button>
        ${light ? '' : `<button class="btn small ghost icon" data-del="${esc(id)}" title="Verwijderen">🗑</button>`}
      </div>`).join('') || `<div class="card center"><div class="float" style="width:120px;margin:auto">${ART.egg()}</div><p>Nog geen quizzen. Tijd om te bakken!</p></div>`}
    </div>`;
  $('#new').onclick = () => { location.hash = `quiz/${uid()}`; };
  $('#seed')?.addEventListener('click', loadSeed);
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm(`"${all[b.dataset.del].title}" verwijderen?`)) return;
    await remove(wref(`quizzes/${b.dataset.del}`));
    toast('Quiz verwijderd');
    listQuizzes();
  });
  $$('[data-dup]').forEach((b) => b.onclick = async () => {
    const q = structuredClone(all[b.dataset.dup]);
    q.title = `${q.title} (kopie)`;
    q.updatedAt = Date.now();
    await set(wref(`quizzes/${uid()}`), q);
    listQuizzes();
  });
}

async function loadSeed() {
  const seed = await (await fetch('data/db.json', { cache: 'no-store' })).json();
  await update(wref(), Object.fromEntries(Object.entries(seed.quizzes || {}).map(([k, v]) => [`quizzes/${k}`, { ...v, updatedAt: Date.now() }])));
  toast('Voorbeeldquiz geladen 🍳', 'ok');
  listQuizzes();
}

/* ---------- Quiz-editor ---------- */
// In een Twister-quiz kunnen geen open vragen (je kan geen tekst typen met je voet).
const typesFor = (keep) => Object.entries(TYPES).filter(([t]) => !quiz?.twister || t !== 'open' || t === keep);

const blankQuestion = (type = 'mc') => ({
  id: uid(), type, text: '', media: null, time: quiz?.twister ? 15 : 20, points: 'normal',
  options: type === 'tf' ? [{ text: 'Waar', correct: true }, { text: 'Niet waar', correct: false }]
    : type === 'mc' ? [0, 1, 2, 3].map((i) => ({ text: '', correct: i === 0 })) : [],
  answers: [],
});

async function editQuiz(id) {
  frame('quizzes', '<div class="card muted">Laden…</div>');
  const existing = (await get(wref(`quizzes/${id}`))).val();
  quiz = existing || { title: '', description: '', questions: [blankQuestion('mc')] };
  quiz.id = id;
  quiz.questions = (quiz.questions || []).filter(Boolean).map((q) => ({ options: [], answers: [], ...q }));
  if (!existing) dirty = true;
  renderQuiz();
}

function markDirty() {
  dirty = true;
  const s = $('#savestate');
  if (s) s.textContent = '● Niet opgeslagen';
}

function renderQuiz() {
  $('#view').innerHTML = `
    <a href="#quizzes" class="btn ghost small">← Alle quizzen</a>
    <div class="card stack" style="margin-top:14px">
      <div class="field"><label>Titel</label><input class="input" data-quiz="title" value="${esc(quiz.title)}" placeholder="Het Grote Ontbijtquiz" style="font-size:1.3rem;font-weight:800"></div>
      <div class="field" style="margin:0"><label>Beschrijving (optioneel)</label><input class="input" data-quiz="description" value="${esc(quiz.description || '')}"></div>
      <div class="tw-settings">
        <label class="check-row"><input type="checkbox" data-qset="twister" ${quiz.twister ? 'checked' : ''}>
          <span><b>🌀 Twister-quiz</b><br><span class="muted">Matspelers antwoorden met hand of voet op de kleur, de rest speelt op de gsm.</span></span></label>
        ${quiz.twister ? `<div class="row">
          <label class="check-row">Plekken op de mat <input class="input" type="number" min="1" max="8" data-qset="matSpots" value="${quiz.matSpots || 4}" style="width:80px"></label>
          <label class="check-row"><input type="checkbox" data-qset="spekvar" ${quiz.spekvar !== false ? 'checked' : ''}> 📸 SpekVAR (webcamfoto bij FREEZE)</label>
        </div>` : ''}
        <label class="check-row"><input type="checkbox" data-qset="mapBonus" ${quiz.mapBonus ? 'checked' : ''}>
          <span><b>🗺️ Raadkaart-bonus</b><br><span class="muted">De winnaar van de raadkaart krijgt in deze quiz ×1,2 op al haar punten.</span></span></label>
      </div>
    </div>
    <div class="stack" id="qs" style="margin-top:16px">${quiz.questions.map(questionCard).join('')}</div>
    <div class="card" style="margin-top:16px"><b>Vraag toevoegen:</b>
      <div class="row" style="margin-top:10px">${typesFor().map(([t, l]) => `<button class="btn small ${t === 'mc' ? '' : 'ghost'}" data-add="${t}">+ ${l}</button>`).join('')}</div></div>
    <div class="savebar"><span class="status" id="savestate">${dirty ? '● Niet opgeslagen' : '✔ Opgeslagen'}</span>
      <button class="btn small ghost" id="hostq">▶ Host</button><button class="btn ok" id="save">Opslaan</button></div>`;
  loadPreviews();

  const view = $('#view');
  view.oninput = (e) => {
    const t = e.target;
    if (t.dataset.quiz) { quiz[t.dataset.quiz] = t.value; return markDirty(); }
    const q = quiz.questions[t.closest('[data-q]')?.dataset.q];
    if (!q) return;
    const f = t.dataset.f;
    if (f === 'text') q.text = t.value;
    else if (f === 'opt') q.options[+t.dataset.o].text = t.value;
    else if (f === 'answers') q.answers = t.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else if (f === 'mediaUrl') { q.media = parseMediaUrl(t.value); showPreview(t.closest('[data-q]'), q); }
    markDirty();
  };
  view.onchange = (e) => {
    const t = e.target;
    if (t.dataset.qset) {
      const k = t.dataset.qset;
      quiz[k] = t.type === 'checkbox' ? t.checked : Math.min(8, Math.max(1, +t.value || 4));
      markDirty();
      if (k === 'twister') renderQuiz();
      return;
    }
    const card = t.closest('[data-q]');
    const q = quiz.questions[card?.dataset.q];
    if (!q) return;
    const f = t.dataset.f;
    if (f === 'type') {
      const fresh = blankQuestion(t.value);
      Object.assign(q, { type: t.value, options: t.value === 'info' || t.value === 'open' ? [] : q.type === 'mc' && t.value === 'mc' ? q.options : fresh.options });
      rerenderCard(card);
    } else if (f === 'time') q.time = +t.value;
    else if (f === 'limb') q.limb = +t.value;
    else if (f === 'points') q.points = t.value;
    else if (f === 'correct') {
      if (q.type === 'tf') q.options.forEach((o, i) => { o.correct = i === +t.dataset.o; });
      else q.options[+t.dataset.o].correct = t.checked;
    } else if (f === 'upload' && t.files[0]) return upload(t.files[0], q, card);
    markDirty();
  };
  view.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'save') return saveQuiz();
    if (b.id === 'hostq') return saveQuiz().then((ok) => { if (ok) location.href = `host.html?quiz=${encodeURIComponent(quiz.id)}`; });
    if (b.dataset.add) {
      quiz.questions.push(blankQuestion(b.dataset.add));
      markDirty();
      $('#qs').insertAdjacentHTML('beforeend', questionCard(quiz.questions.at(-1), quiz.questions.length - 1));
      $('#qs').lastElementChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const card = b.closest('[data-q]');
    if (!card) return;
    const i = +card.dataset.q;
    const q = quiz.questions[i];
    const act = b.dataset.act;
    if (act === 'up' && i > 0) [quiz.questions[i - 1], quiz.questions[i]] = [q, quiz.questions[i - 1]];
    else if (act === 'down' && i < quiz.questions.length - 1) [quiz.questions[i + 1], quiz.questions[i]] = [q, quiz.questions[i + 1]];
    else if (act === 'dup') quiz.questions.splice(i + 1, 0, { ...structuredClone(q), id: uid() });
    else if (act === 'del') { if (!confirm('Deze vraag verwijderen?')) return; quiz.questions.splice(i, 1); }
    else if (act === 'addopt' && q.options.length < 4) { q.options.push({ text: '', correct: false }); return markDirty(), rerenderCard(card); }
    else if (act === 'delopt') { q.options.splice(+b.dataset.o, 1); return markDirty(), rerenderCard(card); }
    else if (act === 'clearmedia') { q.media = null; return markDirty(), rerenderCard(card); }
    else if (act === 'pick') return card.querySelector('input[type=file]').click();
    else return;
    markDirty();
    renderQuestions();
  };
}

function renderQuestions() {
  $('#qs').innerHTML = quiz.questions.map(questionCard).join('');
  loadPreviews();
}

function rerenderCard(card) {
  const i = +card.dataset.q;
  card.outerHTML = questionCard(quiz.questions[i], i);
  loadPreviews();
}

function questionCard(q, i) {
  const mediaVal = q.media ? (q.media.src?.startsWith('db:') ? '' : q.media.kind === 'youtube'
    ? `https://youtu.be/${q.media.src}${q.media.start ? `?t=${q.media.start}` : ''}`
    : q.media.kind === 'drive' ? `https://drive.google.com/file/d/${q.media.src}/view` : q.media.src) : '';
  const opts = q.type === 'mc' || q.type === 'tf';
  return `<div class="card q-card type-${q.type}" data-q="${i}">
    <div class="q-head">
      <span class="q-num">${i + 1}</span>
      <select class="input" data-f="type" style="width:auto">${typesFor(q.type).map(([t, l]) => `<option value="${t}" ${t === q.type ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${q.type === 'info' ? '' : `
      <select class="input" data-f="time" style="width:auto" title="Tijd">${TIMES.map((t) => `<option value="${t}" ${t === (q.time || 20) ? 'selected' : ''}>⏱ ${t}s</option>`).join('')}</select>
      ${quiz.twister ? `<select class="input" data-f="limb" style="width:auto" title="Ledemaat">
        <option value="-1">🎲 Spinner kiest</option>${LIMBS.map((l, li) => `<option value="${li}" ${q.limb === li ? 'selected' : ''}>${l.icon} ${l.name}</option>`).join('')}</select>` : ''}
      <select class="input" data-f="points" style="width:auto" title="Punten">
        <option value="normal" ${q.points === 'normal' ? 'selected' : ''}>🥓 Normaal</option>
        <option value="double" ${q.points === 'double' ? 'selected' : ''}>🥓🥓 Dubbel</option>
        <option value="none" ${q.points === 'none' ? 'selected' : ''}>Geen punten</option></select>`}
      <span class="spacer"></span>
      <button class="btn small ghost icon" data-act="up" title="Omhoog">↑</button>
      <button class="btn small ghost icon" data-act="down" title="Omlaag">↓</button>
      <button class="btn small ghost icon" data-act="dup" title="Dupliceren">⧉</button>
      <button class="btn small ghost icon" data-act="del" title="Verwijderen">🗑</button>
    </div>
    <div class="field"><label>${q.type === 'info' ? 'Tekst / zin' : 'Vraag'}</label>
      <textarea class="input" data-f="text" rows="2" placeholder="${q.type === 'info' ? 'Een leuke zin of uitleg…' : 'Wat is het lekkerste ontbijt?'}">${esc(q.text)}</textarea></div>
    <div class="field"><label>Media (afbeelding-URL, YouTube- of Google Drive-link)</label>
      <div class="row">
        <input class="input grow" data-f="mediaUrl" value="${esc(mediaVal)}" placeholder="${q.media?.src?.startsWith('db:') ? '📷 Geüploade afbeelding' : 'https://…'}">
        <button class="btn small ghost" data-act="pick">📷 Upload</button>
        ${q.media ? '<button class="btn small ghost icon" data-act="clearmedia" title="Media weg">✕</button>' : ''}
        <input type="file" accept="image/*" data-f="upload" hidden>
      </div>
      <div class="media-preview" data-preview></div></div>
    ${opts ? `<div class="field"><label>Antwoorden <span class="muted">(vink de juiste aan)</span></label>
      ${q.options.map((o, oi) => `<div class="opt-row">
        <span class="swatch" style="background:var(--a${oi})">${ART.answer[oi]}</span>
        <input class="input" data-f="opt" data-o="${oi}" value="${esc(o.text)}" ${q.type === 'tf' ? 'readonly' : ''} placeholder="Antwoord ${oi + 1}">
        <label class="correct"><input type="${q.type === 'tf' ? 'radio' : 'checkbox'}" name="c${q.id}" data-f="correct" data-o="${oi}" ${o.correct ? 'checked' : ''}> juist</label>
        ${q.type === 'mc' && q.options.length > 2 ? `<button class="btn small ghost icon" data-act="delopt" data-o="${oi}" title="Weg">✕</button>` : ''}
      </div>`).join('')}
      ${q.type === 'mc' && q.options.length < 4 ? '<button class="btn small ghost" data-act="addopt">+ Antwoord</button>' : ''}</div>` : ''}
    ${q.type === 'open' ? `<div class="field"><label>Goedgekeurde antwoorden <span class="muted">(één per lijn; hoofdletters en accenten tellen niet)</span></label>
      <textarea class="input" data-f="answers" rows="3" placeholder="spek met ei&#10;spek en eieren">${esc((q.answers || []).join('\n'))}</textarea></div>` : ''}
  </div>`;
}

async function resolveMedia(m) {
  if (!m?.src?.startsWith('db:')) return m?.src;
  const id = m.src.slice(3);
  mediaCache[id] ??= (await get(wref(`media/${id}/data`))).val();
  return mediaCache[id];
}

function showPreview(card, q) {
  const el = card.querySelector('[data-preview]');
  if (!q.media) return void (el.innerHTML = '');
  resolveMedia(q.media).then((src) => { el.innerHTML = mediaHtml(q.media, { resolved: src }); });
}

function loadPreviews() {
  $$('[data-q]').forEach((card) => { const q = quiz.questions[card.dataset.q]; if (q) showPreview(card, q); });
}

async function upload(file, q, card) {
  toast('Afbeelding aan het bakken…');
  try {
    const data = await compressImage(file);
    if (data.length > 3e6) return toast('Afbeelding is te groot', 'bad');
    const r = push(wref('media'));
    await set(r, { data, name: file.name.slice(0, 80), at: Date.now() });
    mediaCache[r.key] = data;
    q.media = { kind: 'image', src: `db:${r.key}` };
    markDirty();
    rerenderCard(card);
    toast('Afbeelding toegevoegd 📷', 'ok');
  } catch (e) {
    toast(`Upload mislukt: ${e.message}`, 'bad');
  }
}

function validate() {
  if (!quiz.title.trim()) return 'Geef de quiz een titel';
  for (const [i, q] of quiz.questions.entries()) {
    const n = `Vraag ${i + 1}`;
    if (q.type !== 'info' && !q.text.trim()) return `${n}: vul de vraag in`;
    if (q.type === 'mc') {
      if (q.options.some((o) => !o.text.trim())) return `${n}: vul alle antwoorden in (of verwijder er een)`;
      if (!q.options.some((o) => o.correct)) return `${n}: duid minstens één juist antwoord aan`;
    }
    if (quiz.twister && q.type === 'open') return `${n}: open vragen kunnen niet in een Twister-quiz`;
    if (q.type === 'open' && !(q.answers || []).length) return `${n}: geef minstens één goedgekeurd antwoord`;
  }
  return null;
}

async function saveQuiz() {
  const err = validate();
  if (err) { toast(err, 'bad'); return false; }
  const { id, ...data } = quiz;
  data.updatedAt = Date.now();
  data.questions = data.questions.map((q) => ({
    id: q.id, type: q.type, text: q.text.trim(), media: q.media || null, time: q.time || 20, points: q.points || 'normal',
    options: q.type === 'mc' || q.type === 'tf' ? q.options.map((o) => ({ text: o.text.trim(), correct: !!o.correct })) : null,
    answers: q.type === 'open' ? q.answers : null,
    limb: quiz.twister && q.type !== 'info' && q.limb >= 0 ? q.limb : null,
  }));
  try {
    await set(wref(`quizzes/${id}`), data);
    dirty = false;
    $('#savestate').textContent = '✔ Opgeslagen';
    toast('Quiz opgeslagen 🍳', 'ok');
    return true;
  } catch (e) {
    toast(`Opslaan mislukt: ${e.message}`, 'bad');
    return false;
  }
}

/* ---------- Weekendbrief ---------- */
async function listLetters() {
  frame('letters', '<div class="card muted">Laden…</div>');
  const all = (await get(wref('letters'))).val() || {};
  const list = Object.entries(all).filter(([k]) => k !== '_media').sort((a, b) => String(b[1].date).localeCompare(String(a[1].date)));
  $('#view').innerHTML = `
    <div class="row" style="margin-bottom:16px"><button class="btn bacon" id="new">+ Nieuwe brief</button></div>
    <div class="list">${list.map(([id, l]) => `
      <div class="card list-item"><div class="grow"><span class="letter-date">${esc(fmtDate(l.date))}</span>
        <h3 style="margin-top:6px">${esc(l.title)} ${l.published === false ? '<span class="pill" style="font-size:.7rem">concept</span>' : ''}</h3></div>
        <a class="btn small ghost" href="#letter/${encodeURIComponent(id)}">✏️ Bewerk</a></div>`).join('') ||
      '<div class="card muted">Nog geen weekendbrieven.</div>'}</div>`;
  $('#new').onclick = () => { location.hash = `letter/${uid()}`; };
}

async function editLetter(id) {
  frame('letters', '<div class="card muted">Laden…</div>');
  const [existing, media] = await Promise.all([`letters/${id}`, `letters/_media/${id}`].map(async (p) => (await get(wref(p))).val()));
  letter = existing || { title: '', date: new Date().toISOString().slice(0, 10), body: '', published: true };
  const images = media || {}; // { fotoId: dataURL }
  $('#view').innerHTML = `
    <a href="#letters" class="btn ghost small">← Alle brieven</a>
    <div class="card stack" style="margin-top:14px">
      <div class="row"><div class="field grow"><label>Titel</label><input class="input" id="lt" value="${esc(letter.title)}"></div>
        <div class="field"><label>Datum</label><input class="input" type="date" id="ld" value="${esc(letter.date)}"></div></div>
      <div class="field"><label>Tekst <span class="muted"># titel, **vet**, *schuin*, - lijstje, [link](https://…)</span></label>
        <textarea class="input" id="lb" rows="14">${esc(letter.body)}</textarea></div>
      <div class="row">
        <button class="btn" type="button" id="limg">📷 Afbeelding toevoegen</button>
        <input type="file" id="lfile" accept="image/*" multiple hidden>
        <span class="muted" style="font-size:.9rem">De foto komt op de plek van je cursor in de tekst.</span>
      </div>
      <div class="letter-thumbs" id="lthumbs"></div>
      <label class="row" style="gap:8px;font-weight:800"><input type="checkbox" id="lp" ${letter.published !== false ? 'checked' : ''}> Gepubliceerd</label>
    </div>
    <h3 style="margin-top:20px">Voorbeeld</h3>
    <div class="card paper prose" id="lprev"></div>
    <div class="savebar"><span class="status" id="savestate">${existing ? '✔ Opgeslagen' : '● Nieuw'}</span>
      ${existing ? '<button class="btn small ghost" id="ldel">🗑 Verwijderen</button>' : ''}
      <button class="btn ok" id="lsave">Opslaan</button></div>`;
  const body = $('#lb');
  const used = (imgId) => body.value.includes(`](img:${imgId})`);
  const preview = () => { $('#lprev').innerHTML = `<h1>${esc($('#lt').value)}</h1>${md(body.value, images)}`; };
  const thumbs = () => {
    $('#lthumbs').innerHTML = Object.entries(images).map(([k, src]) => `<figure class="${used(k) ? '' : 'unused'}" data-img="${esc(k)}">
      <img src="${src}" alt=""><figcaption>${used(k) ? 'in de tekst' : 'niet gebruikt'}</figcaption>
      <button type="button" class="btn small ghost icon" data-ins title="Opnieuw in de tekst zetten">↩</button>
      <button type="button" class="btn small ghost icon" data-rm title="Foto verwijderen">🗑</button></figure>`).join('');
    $$('#lthumbs figure').forEach((f) => {
      const k = f.dataset.img;
      $('[data-ins]', f).onclick = () => insert(k);
      $('[data-rm]', f).onclick = async () => {
        if (!confirm('Deze foto verwijderen?')) return;
        delete images[k];
        body.value = body.value.replace(new RegExp(`!\\[[^\\]]*\\]\\(img:${k}\\)\\n?`, 'g'), ''); // ook uit de tekst halen
        await remove(wref(`letters/_media/${id}/${k}`));
        markDirty();
        preview();
        thumbs();
      };
    });
  };
  // Zet de verwijzing naar de foto op een eigen regel, op de plek van de cursor.
  const insert = (k) => {
    const pos = body.selectionStart ?? body.value.length;
    const before = body.value.slice(0, pos);
    const after = body.value.slice(body.selectionEnd ?? pos);
    const tag = `${before && !before.endsWith('\n') ? '\n\n' : ''}![foto](img:${k})${after.startsWith('\n') ? '' : '\n\n'}`;
    body.value = before + tag + after;
    body.selectionStart = body.selectionEnd = (before + tag).length;
    markDirty();
    preview();
    thumbs();
  };
  preview();
  thumbs();
  $('#view').oninput = () => { preview(); thumbs(); markDirty(); };
  $('#limg').onclick = () => $('#lfile').click();
  $('#lfile').onchange = async (e) => {
    for (const file of [...e.target.files]) {
      try {
        toast('Foto aan het bakken…');
        let data = await compressImage(file, 1400);
        if (data.length > 900000) data = await compressImage(file, 1000); // nog te zwaar: kleiner maken
        if (data.length > 1500000) { toast(`"${file.name}" is te groot`, 'bad'); continue; }
        const k = uid();
        await set(wref(`letters/_media/${id}/${k}`), data);
        images[k] = data;
        insert(k);
        toast('Foto toegevoegd 📷', 'ok');
      } catch (err) {
        toast(`Uploaden mislukt: ${err.message}`, 'bad');
      }
    }
    e.target.value = '';
  };
  $('#lsave').onclick = async () => {
    const data = { title: $('#lt').value.trim(), date: $('#ld').value, body: body.value, published: $('#lp').checked, updatedAt: Date.now() };
    if (!data.title) return toast('Geef de brief een titel', 'bad');
    await set(wref(`letters/${id}`), data);
    dirty = false;
    $('#savestate').textContent = '✔ Opgeslagen';
    toast('Weekendbrief opgeslagen ✉️', 'ok');
  };
  $('#ldel')?.addEventListener('click', async () => {
    if (!confirm('Deze brief en zijn foto\'s verwijderen?')) return;
    await update(wref('letters'), { [id]: null, [`_media/${id}`]: null });
    dirty = false;
    location.hash = 'letters';
  });
}

/* ---------- Weekendgangers & geheime opdrachten ---------- */
// Uitnodigingslink bovenaan de weekendgangers.
async function mountInvite() {
  const box = $('#invite');
  const inv = (await get(wref('invite')).catch(() => null))?.val() || {};
  box.innerHTML = inviteCard(inv);
  wireInviteCard(box, inv, mountInvite);
}

const portalUrl = () => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}portaal.html`;
const fmtTime = (t) => new Date(t).toLocaleString('nl-BE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function listMembers() {
  frame('members', '<div class="card muted">Laden…</div>');
  const [members, avatars, roster, mods] = await Promise.all(['members', 'avatars', 'roster', 'moderators'].map(async (k) => (await get(wref(k))).val() || {}));
  const mstate = await loadMissions();
  // Namenlijst zonder wachtwoorden bijhouden, zodat admin light de weekendgangers kan zien.
  const rosterUpd = {};
  for (const [id, m] of Object.entries(members)) {
    if (roster[id]?.name !== m.name || roster[id]?.username !== m.username) rosterUpd[`roster/${id}`] = { name: m.name, username: m.username };
  }
  for (const id of Object.keys(roster)) if (!members[id]) rosterUpd[`roster/${id}`] = null;
  if (Object.keys(rosterUpd).length) update(wref(), rosterUpd).catch(() => {});
  // Getekende avatars (avatars/*.svg) horen bij het eerste weekend; nieuwe weekends gebruiken de avatarbouwer.
  repoAvatars = meta?.legacy ? await fetch('avatars/index.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => []) : [];
  const list = Object.entries(members).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const missionsOn = on('missions');

  $('#view').innerHTML = `
    <div id="invite"></div>
    ${missionsOn ? missionsToolbar(list.map(([id]) => id), mstate) : ''}
    <div class="row" style="margin:0 0 12px"><a class="btn small ghost" href="portaal.html" target="_blank">👀 Portaal bekijken</a>
      <span class="muted" style="font-size:.9rem">${list.length} weekendganger${list.length === 1 ? '' : 's'} · wachtwoord vergeten? Verwijder de persoon, dan kan die opnieuw meedoen via de link.</span></div>
    <div class="list">${list.map(([id, m]) => `
      <div class="card member-card" data-id="${esc(id)}">
        <div class="list-item">
          <div data-av>${repoAvatars.length ? avatarEditor(avatars[id]) : avatarPreview(avatars[id])}</div>
          <div class="grow"><h3>${esc(m.name)} ${mods[id] ? '<span class="pill yolk" style="font-size:.7rem">🛡️ admin light</span>' : ''}</h3>
            <span class="cred">👤 ${esc(m.username)}</span> ${m.password ? `<span class="cred">🔑 ${esc(m.password)}</span>` : ''}
            <a class="btn small ghost" href="avatar.html?uid=${encodeURIComponent(id)}">🎨 Poppetje aanpassen</a>
            <label class="check-row" style="margin-top:8px;font-size:.9rem"><input type="checkbox" data-mod ${mods[id] ? 'checked' : ''}> 🛡️ Admin light (quizzen, hosten, opdrachten, raadkaart bekijken)</label></div>
          <button class="btn small" data-copy>📋 Login kopiëren</button>
          <button class="btn small ghost icon" data-del title="Verwijderen">🗑</button>
        </div>
        ${missionsOn ? missionField(id, mstate) : ''}
      </div>`).join('') || `<div class="card center"><div class="float" style="width:110px;margin:auto">${ART.egg()}</div><p>Nog geen weekendgangers.</p></div>`}
    </div>`;

  mountInvite();
  if (missionsOn) wireMissions($('#view'), list.map(([id]) => id), mstate, Object.fromEntries(list.map(([id, m]) => [id, m.name])), listMembers);
  $$('.member-card').forEach((card) => {
    const id = card.dataset.id;
    const m = members[id];
    // Getekende avatar of PNG (eerste weekend): meteen opslaan.
    const cur = { bg: 'yolk', ...avatars[id], name: m.name };
    if (repoAvatars.length) wireAvatarEditor($('[data-av]', card), cur, async (a) => {
      Object.assign(cur, a);
      delete cur.cfg;
      await set(wref(`avatars/${id}`), cur);
      toast(`Avatar van ${m.name} opgeslagen`, 'ok');
    });
    $('[data-mod]', card).onchange = async (e) => {
      await set(wref(`moderators/${id}`), e.target.checked || null);
      toast(e.target.checked ? `${m.name} is nu admin light 🛡️` : `${m.name} is geen admin light meer`, 'ok');
      listMembers();
    };
    $('[data-copy]', card).onclick = async () => {
      const msg = missionsOn
        ? `Hoi ${m.name}! 🍳\nJe geheime weekendopdracht ligt klaar in de pan:\n${portalUrl()}?w=${weekendId()}\n\nGebruikersnaam: ${m.username}${m.password ? `\nWachtwoord: ${m.password}` : ''}\n\n🤫 Niet verder vertellen!`
        : `Hoi ${m.name}! 🍳\nInloggen op ${portalUrl()}?w=${weekendId()}\nGebruikersnaam: ${m.username}${m.password ? `\nWachtwoord: ${m.password}` : ''}`;
      try { await navigator.clipboard.writeText(msg); toast('Gekopieerd! Plak het in een berichtje 📋', 'ok'); }
      catch { prompt('Kopieer dit bericht:', msg); }
    };
    $('[data-del]', card).onclick = async () => {
      if (!confirm(`${m.name} verwijderen uit dit weekend (met poppetje${missionsOn ? ' en opdracht' : ''})?`)) return;
      await update(wref(), { [`members/${id}`]: null, [`missions/${id}`]: null, [`missionDrafts/${id}`]: null, [`avatars/${id}`]: null, [`roster/${id}`]: null, [`moderators/${id}`]: null });
      await set(ref(db, `userWeekends/${id}/${weekendId()}`), null).catch(() => {});
      toast(`${m.name} verwijderd`);
      listMembers();
    };
  });
}

// Getekende avatars in de repo (avatars/*.svg, lijst in avatars/index.json).
let repoAvatars = [];

// Avatar-kiezer: kies een getekende avatar of upload een PNG, en kies een achtergrond met de bolletjes.
function avatarEditor(a) {
  return `<div class="avatar-edit">
    ${avatarPreview(a).replace('class="av-pic', 'title="Klik om een PNG te kiezen" data-avpick class="av-pic')}
    <div><div class="bg-swatches">${AVATAR_BGS.map((b) => `<button type="button" class="bg-swatch avbg-${b.key} ${(a?.bg || 'yolk') === b.key ? 'sel' : ''}" data-bg="${b.key}" title="${b.name}"></button>`).join('')}</div>
      ${repoAvatars.length ? `<div class="repo-avatars">${repoAvatars.map((n) => `<button type="button" class="repo-av ${a?.img === `avatars/${n}.svg` ? 'sel' : ''}" data-repo="${esc(n)}" title="${esc(n)}"><img src="avatars/${esc(n)}.svg" alt="${esc(n)}"></button>`).join('')}</div>` : ''}
      <small class="muted">Kies een getekende avatar, of klik op de cirkel voor een eigen PNG</small></div>
    <input type="file" accept="image/png,image/webp,image/gif,image/*" data-avfile hidden>
  </div>`;
}

function wireAvatarEditor(box, state, onChange) {
  const refresh = () => {
    box.innerHTML = avatarEditor(state);
    wireAvatarEditor(box, state, onChange);
  };
  $('[data-avpick]', box).onclick = () => $('[data-avfile]', box).click();
  $('[data-avfile]', box).onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const img = await compressImage(file, 320, true);
      if (img.length > 380000) return toast('Afbeelding is te groot', 'bad');
      await onChange({ img });
      state.img = img;
      refresh();
    } catch (err) { toast(`Upload mislukt: ${err.message}`, 'bad'); }
  };
  box.querySelectorAll('[data-repo]').forEach((b) => {
    b.onclick = async () => {
      const img = `avatars/${b.dataset.repo}.svg`;
      await onChange({ img });
      state.img = img;
      refresh();
    };
  });
  box.querySelectorAll('[data-bg]').forEach((b) => {
    b.onclick = async () => {
      await onChange({ bg: b.dataset.bg });
      state.bg = b.dataset.bg;
      refresh();
    };
  });
}

/* ---------- Raadkaart ---------- */
async function raadkaartAdmin() {
  frame('raadkaart', '<div class="card muted">Laden…</div>');
  const val = async (p) => (await get(wref(p))).val();
  const [secret, config, reveal, guesses, members, excl, shown] = await Promise.all(
    ['raadkaart/secret', 'raadkaart/config', 'raadkaart/reveal', 'raadkaart/guesses', 'members', 'raadkaart/excluded', 'scoreboard/raadkaart'].map(val));
  const done = config?.done || null; // afgesloten: niemand kan nog raden, iedereen ziet de volgorde, de locatie blijft geheim
  const all = guesses || {};
  const mem = members || {};
  let spot = secret ? { lat: secret.lat, lng: secret.lng } : null;
  // Weekendgangers die niet meetellen voor winst en ranking (alleen leesbaar voor de admin).
  const excluded = { ...(excl || {}) };
  const count = Object.values(all).reduce((n, g) => n + Object.keys(g).length, 0);
  const testCount = Object.values(all).reduce((n, g) => n + Object.values(g).filter((x) => x.test).length, 0);
  const locked = count > 0; // zodra er gegokt is, ligt de locatie vast (anders kloppen de eitjes niet meer)

  // Beste gok per weekendganger (echte afstand tot de geheime locatie)
  const best = () => Object.entries(all).map(([uid, g]) => {
    const list = Object.values(g);
    const b = spot ? list.map((x) => ({ ...x, km: distanceKm(x, spot) })).sort((a, c) => a.km - c.km)[0] : list[0];
    return { uid, name: mem[uid]?.name || 'Chef-kok (test)', n: list.length, ...b };
  }).sort((a, c) => (a.km ?? 0) - (c.km ?? 0));

  // Volgorde bij het afsluiten: de beste gok van elke weekendganger, wie het dichtst zat eerst.
  // Uitgesloten weekendgangers tellen niet mee; testgokken (en de admin) alleen in testmodus.
  const testOn = !!config?.test;
  const order = spot ? Object.entries(all).filter(([id]) => !excluded[id] && (mem[id] || testOn)).map(([id, g]) => {
    const list = Object.values(g).filter((x) => testOn || !x.test);
    if (!list.length) return null;
    return { uid: id, name: mem[id]?.name || 'Chef-kok (test)', km: Math.min(...list.map((x) => distanceKm(x, spot))) };
  }).filter(Boolean).sort((a, c) => a.km - c.km) : [];

  $('#view').innerHTML = `
    <div class="rk-grid">
      <div class="card rk-mapcard"><div id="amap" class="rk-map"></div></div>
      <aside class="rk-side">
        <div class="card stack">
          <h3 style="margin:0">📍 Geheime locatie</h3>
          ${locked ? `<p class="notice" style="margin:0;font-size:.9rem">🔒 Er ${count === 1 ? 'is al 1 gok' : `zijn al ${count} gokken`}: de locatie ligt vast. Wis alle gokken om ze te verplaatsen.</p>`
            : '<p class="muted" style="margin:0">Klik op de kaart om de weekendlocatie te prikken. Niemand anders kan die lezen.</p>'}
          <div class="field" style="margin:0"><label>Naam (bij de onthulling)</label><input class="input" id="rkname" value="${esc(secret?.name || '')}" placeholder="bv. Durbuy"></div>
          <label class="check-row"><input type="checkbox" id="rkopen" ${config?.open ? 'checked' : ''} ${done ? 'disabled' : ''}> De kaart is open om te raden${done ? ' <small class="muted">(afgelopen)</small>' : ''}</label>
          <label class="check-row"><input type="checkbox" id="rktest" ${config?.test ? 'checked' : ''}> 🧪 Testmodus: onbeperkt raden, ook voor jou als admin</label>
          <button class="btn ok" id="rksave">Opslaan</button>
        </div>
        <div class="card" id="rkboard"></div>
        <div class="card">
          <h3 style="margin-top:0">🚫 Uitsluiten van de wedstrijd</h3>
          <p class="muted" style="margin:0 0 10px;font-size:.9rem">Wie hier aangevinkt staat, mag nog gokken voor de fun, maar telt niet mee voor de winst of de ranking. Zelf zien ze dat niet.</p>
          <div class="rk-exclude">${Object.entries(mem).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([id, m]) => `
            <label class="check-row"><input type="checkbox" data-excl="${esc(id)}" ${excluded[id] ? 'checked' : ''}>${av({ member: true }, id)} ${esc(m.name)}</label>`).join('') || '<p class="muted">Nog geen weekendgangers.</p>'}</div>
        </div>
        ${reveal ? '' : `<div class="card stack">
          <h3 style="margin:0">🏁 Afsluiten en volgorde tonen</h3>
          ${done && !shown?.ranking ? '<p class="notice" style="margin:0;font-size:.9rem">⚠️ De raadkaart is afgesloten, maar de volgorde is niet opgeslagen (afgesloten met een oudere versie). Klik op <b>🔄 Volgorde bijwerken</b>.</p>' : ''}
          ${done ? `<p style="margin:0">✅ Afgesloten op ${esc(fmtTime(done.at))}. Iedereen ziet de volgorde; de locatie blijft geheim tot je ze onthult.</p>`
            : '<p class="muted" style="margin:0;font-size:.9rem">Is de locatie geraden? Dan sluit deze knop de raadkaart en ziet iedereen de volgorde (wie het dichtst zat eerst), zonder afstanden en zonder de locatie. Er gaan geen punten naar het scorebord.</p>'}
          ${testOn ? '<p class="notice" style="margin:0;font-size:.85rem">🧪 Testmodus: testgokken tellen mee in de volgorde.</p>' : ''}
          <ol class="rk-rank">${order.map((r, i) => `<li><span class="rk-pos">${i === 0 ? '🏆' : i + 1}</span>${av({ member: true }, r.uid)}<b>${esc(r.name)}</b>
            <span class="rk-km" style="background:${tColor(tempFor(r.km))}">${fmtKm(r.km)}</span></li>`).join('') || '<li class="muted">Nog niemand heeft gegokt.</li>'}</ol>
          <small class="muted">De afstanden zie alleen jij.</small>
          ${done ? `<div class="row">${order.length ? '<button class="btn ghost small" id="rkclose">🔄 Volgorde bijwerken</button>' : ''}
              <button class="btn ghost small" id="rkreopen">↩️ Heropenen</button></div>`
            : order.length ? '<button class="btn bacon big" id="rkclose">🏁 Afsluiten en volgorde tonen</button>' : ''}
        </div>`}
        <div class="card stack">
          ${reveal ? `<p style="margin:0">✅ Onthuld: <b>${esc(reveal.name)}</b>. Winnaar: <b>${esc(reveal.results?.[0]?.name || '–')}</b></p>
            <button class="btn ghost" id="rkunreveal">↩️ Onthulling intrekken</button>`
            : '<button class="btn bacon big" id="rkreveal">🥚 Onthul de locatie</button>'}
          <button class="btn ghost small" id="rktestclear">🧪 Testgokken wissen (${testCount})</button>
          <button class="btn ghost small" id="rkreset">🧹 Alle gokken wissen</button>
        </div>
      </aside>
    </div>`;
  watchAvatars(setAvatars);

  const map = await makeMap($('#amap'), spot ? { center: [spot.lat, spot.lng], zoom: 8 } : {});
  const L = window.L;
  let goal = spot ? L.marker([spot.lat, spot.lng], { icon: goalPin(L) }).addTo(map) : null;
  const list = flatGuesses(all, mem, spot);
  const pins = addGuessPins(L, map, list, spot);
  mountGuessBoard($('#rkboard'), {
    list, spot, excluded,
    onFocus: (uid) => focusPins(map, pins, uid),
    onDelete: async (g) => {
      if (!confirm(`Gok van ${g.name} (${fmtTime(g.at)}) wissen?`)) return;
      const upd = { [`guesses/${g.uid}/${g.key}`]: null };
      // Gok van vandaag gewist → die persoon mag vandaag opnieuw raden.
      if (g.day === dayIndex(Date.now())) upd[`last/${g.uid}`] = null;
      await update(wref('raadkaart'), upd);
      toast('Gok gewist 🗑', 'ok');
      raadkaartAdmin();
    },
  });
  map.on('click', (e) => {
    if (locked) return toast('🔒 Er is al gegokt: de locatie ligt vast', 'bad');
    spot = { lat: +e.latlng.lat.toFixed(5), lng: +e.latlng.lng.toFixed(5) };
    goal?.remove();
    goal = L.marker([spot.lat, spot.lng], { icon: goalPin(L) }).addTo(map);
  });

  $('#rksave').onclick = async () => {
    if (!spot) return toast('Prik eerst de locatie op de kaart', 'bad');
    const name = $('#rkname').value.trim();
    await update(wref('raadkaart'), {
      secret: { lat: spot.lat, lng: spot.lng, k: Math.cos((spot.lat * Math.PI) / 180), name },
      edges: edgesTable(), // afstandsgrenzen voor de 40 temperaturen (gebruikt door de databaseregels)
      'config/open': done ? false : $('#rkopen').checked, // afgelopen blijft dicht tot je heropent
      'config/test': $('#rktest').checked,
    });
    toast('Raadkaart opgeslagen 🗺️', 'ok');
  };
  $('#rkreveal')?.addEventListener('click', async () => {
    if (!spot || !secret) return toast('Sla eerst een locatie op', 'bad');
    if (!confirm('De locatie voor iedereen onthullen? Daarna kan niemand nog raden.')) return;
    const all = best().filter((b) => b.km != null).map((b) => ({ uid: b.uid, name: b.name, lat: b.lat, lng: b.lng, km: +b.km.toFixed(2) }));
    const results = all.filter((b) => !excluded[b.uid]); // telt mee voor winst en ranking
    const others = all.filter((b) => excluded[b.uid]); // buiten competitie: enkel op de kaart
    await set(wref('raadkaart/reveal'), {
      lat: secret.lat, lng: secret.lng, name: secret.name || $('#rkname').value.trim(), at: Date.now(),
      winner: results[0]?.uid || null, results, others,
    });
    toast('Onthuld! 🥚💥', 'ok');
    raadkaartAdmin();
  });
  $$('[data-excl]').forEach((cb) => {
    cb.onchange = async () => {
      const id = cb.dataset.excl;
      if (cb.checked) excluded[id] = true;
      else delete excluded[id];
      await set(wref(`raadkaart/excluded/${id}`), cb.checked || null);
      toast(cb.checked ? `${mem[id]?.name} telt niet meer mee 🚫` : `${mem[id]?.name} telt weer mee ✔`, 'ok');
      if (reveal) toast('Let op: de onthulling is al gebeurd. Trek ze in en onthul opnieuw om de ranking bij te werken.');
    };
  });
  // Afsluiten: raadkaart dicht, en de volgorde (alleen namen, geen afstanden) is voor iedereen zichtbaar, ook op de homepage.
  // De volgorde staat in scoreboard/raadkaart omdat dat publiek leesbaar is (de homepage leest zonder in te loggen).
  // De winnaar krijgt de quizbonus, maar dat staat nergens: dat blijft een verrassing.
  $('#rkclose')?.addEventListener('click', async () => {
    if (!confirm(done ? 'De volgorde opnieuw berekenen?' : 'De raadkaart afsluiten? Niemand kan dan nog raden en iedereen ziet de volgorde (ook op de homepage). De locatie blijft geheim.')) return;
    try {
      const at = done?.at || Date.now();
      const test = testOn ? { test: true } : {};
      await update(wref(), {
        'raadkaart/config/open': false,
        'raadkaart/config/done': { at, winner: order[0].uid, ...test },
        'scoreboard/raadkaart': { at, ranking: order.map((r) => ({ uid: r.uid, name: r.name })), ...test },
      });
      toast('Raadkaart afgesloten 🏁', 'ok');
    } catch {
      toast('Dat lukte niet', 'bad');
    }
    raadkaartAdmin();
  });
  $('#rkreopen')?.addEventListener('click', async () => {
    if (!confirm('De raadkaart weer openzetten? De volgorde verdwijnt dan (ook van de homepage).')) return;
    await update(wref(), { 'raadkaart/config/open': true, 'raadkaart/config/done': null, 'scoreboard/raadkaart': null });
    toast('Raadkaart weer open ↩️', 'ok');
    raadkaartAdmin();
  });
  $('#rkunreveal')?.addEventListener('click', async () => {
    if (!confirm('Onthulling intrekken? De locatie wordt weer geheim.')) return;
    await remove(wref('raadkaart/reveal'));
    raadkaartAdmin();
  });
  // Testgokken wissen. Wie getest heeft, mag daarna vandaag gewoon (echt) raden.
  $('#rktestclear').onclick = async () => {
    if (!testCount) return toast('Er zijn geen testgokken');
    if (!confirm(`${testCount} testgok(ken) wissen?`)) return;
    const upd = {};
    for (const [uid, g] of Object.entries(all)) {
      const tests = Object.entries(g).filter(([, x]) => x.test);
      tests.forEach(([k]) => { upd[`guesses/${uid}/${k}`] = null; });
      if (tests.length) upd[`last/${uid}`] = null;
    }
    await update(wref('raadkaart'), upd);
    toast('Testgokken gewist 🧪', 'ok');
    raadkaartAdmin();
  };
  $('#rkreset').onclick = async () => {
    if (!confirm('Alle gokken van iedereen wissen?')) return;
    await update(wref(), {
      'raadkaart/guesses': null, 'raadkaart/last': null, 'raadkaart/reveal': null, 'raadkaart/config/done': null, 'scoreboard/raadkaart': null,
    });
    toast('Alle gokken gewist 🧹');
    raadkaartAdmin();
  };
}

/* ---------- Admin light: opdrachten geven ---------- */
async function missionsLight() {
  frame('members', '<div class="card muted">Laden…</div>');
  const roster = (await get(wref('roster'))).val() || {};
  const mstate = await loadMissions();
  const list = Object.entries(roster).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const ids = list.map(([id]) => id);
  const mOn = on('missions');
  $('#view').innerHTML = `${mOn ? missionsToolbar(ids, mstate) : ''}<div class="list">${list.map(([id, m]) => `
    <div class="card member-card" data-id="${esc(id)}">
      <div class="list-item">${av({ member: true }, id)}<div class="grow"><h3>${esc(m.name)}</h3></div></div>
      ${mOn ? missionField(id, mstate) : ''}
    </div>`).join('') || '<div class="card muted">Nog geen weekendgangers.</div>'}</div>`;
  watchAvatars(setAvatars);
  if (mOn) wireMissions($('#view'), ids, mstate, Object.fromEntries(list.map(([id, m]) => [id, m.name])), missionsLight);
}

/* ---------- Admin light: raadkaart bekijken (zonder geheime locatie) ---------- */
async function raadkaartLight() {
  frame('raadkaart', '<div class="card muted">Laden…</div>');
  const val = async (p) => (await get(wref(p)).catch(() => null))?.val();
  const [guesses, roster, config, reveal] = await Promise.all(['raadkaart/guesses', 'roster', 'raadkaart/config', 'raadkaart/reveal'].map(val));
  const list = flatGuesses(guesses || {}, roster || {}, null).filter((g) => !g.test);
  $('#view').innerHTML = `
    <div class="rk-grid">
      <div class="card rk-mapcard"><div id="amap" class="rk-map"></div></div>
      <aside class="rk-side">
        <div class="card stack">
          <p style="margin:0">👀 Je ziet alle gokken en hoe warm ze zitten, maar niet de geheime locatie. Afstanden zijn daarom de band van het eitje.</p>
          <p class="muted" style="margin:0">Kaart: <b>${config?.done ? 'afgesloten, volgorde getoond' : config?.open ? 'open' : 'dicht'}</b>${reveal ? ` · onthuld: <b>${esc(reveal.name || '')}</b>` : ''}</p>
          <a class="btn pan" href="raadkaart.html">🗺️ Zelf raden</a>
        </div>
        <div class="card" id="rkboard"></div>
      </aside>
    </div>`;
  watchAvatars(setAvatars);
  const map = await makeMap($('#amap'));
  const pins = addGuessPins(window.L, map, list, null);
  mountGuessBoard($('#rkboard'), { list, spot: null, onFocus: (uid) => focusPins(map, pins, uid) });
}

/* ---------- Instellingen ---------- */
function settings() {
  frame('settings', `<div class="stack">
    <div class="card"><h3>Wachtwoord wijzigen</h3>
      <form id="pwf" class="row"><input class="input grow" type="password" id="old" placeholder="Huidig wachtwoord" autocomplete="current-password" required>
        <input class="input grow" type="password" id="new" placeholder="Nieuw (min. 6 tekens)" minlength="6" autocomplete="new-password" required>
        <button class="btn">Wijzigen</button></form></div>
    <div class="card"><h3>Back-up (JSON)</h3>
      <p class="muted">Alle quizzen, afbeeldingen en weekendbrieven in één <code>db.json</code>-bestand.</p>
      <div class="row"><button class="btn" id="exp">⬇ Exporteren</button>
        <button class="btn ghost" id="imp">⬆ Importeren</button><input type="file" id="impf" accept="application/json,.json" hidden></div></div>
    <div class="card"><h3>Opruimen</h3><p class="muted">Oude spellen (ouder dan een dag) worden automatisch gewist. Dit wist <b>alle</b> spellen.</p>
      <button class="btn ghost" id="clr">🧹 Alle spellen wissen</button></div>
    <div class="card"><h3>Account</h3><p class="muted">Ingelogd als ${esc(user.email)}</p><button class="btn pan" id="lo">Uitloggen</button></div>
  </div>`);
  $('#pwf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, $('#old').value));
      await updatePassword(user, $('#new').value);
      toast('Wachtwoord gewijzigd 🔑', 'ok');
      e.target.reset();
    } catch (err) {
      toast(err.code === 'auth/weak-password' ? 'Nieuw wachtwoord is te zwak' : 'Huidig wachtwoord klopt niet', 'bad');
    }
  };
  $('#exp').onclick = async () => {
    const [quizzes, letters, media, members, missions, missionDrafts] = await Promise.all(['quizzes', 'letters', 'media', 'members', 'missions', 'missionDrafts'].map(async (k) => (await get(wref(k))).val() || {}));
    const blob = new Blob([JSON.stringify({ quizzes, letters, media, members, missions, missionDrafts }, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'db.json' });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $('#imp').onclick = () => $('#impf').click();
  $('#impf').onchange = async (e) => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      const upd = {};
      for (const k of ['quizzes', 'letters', 'media', 'members', 'missions', 'missionDrafts']) for (const [id, v] of Object.entries(data[k] || {})) upd[`${k}/${id}`] = v;
      if (!confirm(`${Object.keys(upd).length} items importeren? Items met hetzelfde id worden overschreven.`)) return;
      await update(wref(), upd);
      toast('Geïmporteerd ✔', 'ok');
    } catch (err) {
      toast(`Import mislukt: ${err.message}`, 'bad');
    }
    e.target.value = '';
  };
  $('#clr').onclick = async () => {
    if (!confirm('Alle lopende en oude spellen wissen?')) return;
    await remove(wref('games'));
    toast('Pan is weer proper 🧹', 'ok');
  };
  $('#lo').onclick = () => signOut(useAuth()).then(() => { setSessionHint(null); location.href = 'index.html'; });
}
