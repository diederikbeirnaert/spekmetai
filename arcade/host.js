// Het grote scherm: de arcade-hub. Spelkeuze, spelers, cups, uitslagen, leagues en records.
// Spelers doen mee met hun gsm (pad.html) of met het toetsenbord van deze computer (pijltjes en ZQSD, instelbaar).
// De games zelf staan in games/ (zie games/README.md voor het contract).
import { connect, esc } from './net.js';
import { GAMES } from './games/index.js';
import { createDemo, W, H } from './games/kart2d.js';
import * as stats from './stats.js';
import { cleanKart, garageHtml, garageClick, charOf, bodyOf } from './garage.js';

const $ = (s) => document.querySelector(s);
const COLORS = ['#e63946', '#2a7fb8', '#f4a300', '#2e9e5b', '#9b5de5', '#f15bb5', '#00a6c8', '#ff7f11'];
const CPUS = [
  { name: 'CPU Croque', emoji: '🧇' }, { name: 'CPU Pannenkoek', emoji: '🥞' },
  { name: 'CPU Croissant', emoji: '🥐' }, { name: 'CPU Robotchef', emoji: '🤖' },
  { name: 'CPU Toast', emoji: '🍞' }, { name: 'CPU Worstje', emoji: '🌭' }, { name: 'CPU Kaas', emoji: '🧀' },
  { name: 'CPU Champignon', emoji: '🍄' },
];
const POINTS = [10, 7, 5, 4, 3, 2, 1, 0]; // klassement van de avond
const CUP_POINTS = [15, 12, 10, 8, 7, 6, 5, 4]; // per race in een beker
const DIFFS = [{ value: 0, label: '🥚 Zacht' }, { value: 1, label: '🍳 Medium' }, { value: 2, label: '🔥 Hard' }];
const MAX_PLAYERS = 8;
// Knoppen die een game via press(id, key) krijgt: a/b/c bij indrukken, c-up bij loslaten van C (item vasthouden
// en achteruit gooien), l/l-up voor achteruit kijken.
const PRESS_KEYS = ['a', 'b', 'c', 'c-up', 'l', 'l-up'];
const KBS = { kb1: { name: 'Pijltjes', emoji: '⌨️' }, kb2: { name: 'ZQSD', emoji: '🕹️' } };
// Toetsen per fysieke plek (e.code), standaard voor een AZERTY-toetsenbord. Instelbaar via het ⌨️ Toetsen-scherm.
const KB_ACTIONS = [
  ['left', 'Links'], ['right', 'Rechts'], ['up', 'Omhoog (gas)'], ['down', 'Omlaag (rem/drift)'],
  ['a', 'Knop A'], ['b', 'Knop B (drift)'], ['c', 'Knop C (item)'], ['look', 'Achteruit kijken'],
];
const KB_DEFAULTS = {
  kb1: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', a: 'Space', b: 'ShiftLeft', c: 'Enter', look: 'ShiftRight' },
  kb2: { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', a: 'KeyE', b: 'KeyR', c: 'KeyQ', look: 'KeyX' }, // Q, D, Z, S, E, R, A, X op AZERTY
};
const KEYS_STORE = 'arcade.keys.v1';
let binds = loadBinds();
function loadBinds() {
  const out = structuredClone(KB_DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(KEYS_STORE) || 'null');
    if (saved) {
      for (const id of Object.keys(out)) for (const [act] of KB_ACTIONS) {
        const v = saved[id]?.[act];
        if (v === null || (typeof v === 'string' && v.length < 30)) out[id][act] = v;
      }
      // Nieuwe acties (bv. achteruit kijken) krijgen hun standaardtoets, tenzij die al voor iets anders dient.
      for (const id of Object.keys(out)) for (const [act] of KB_ACTIONS) {
        if (saved[id]?.[act] !== undefined || !out[id][act]) continue;
        const taken = Object.entries(out).some(([i, m]) => KB_ACTIONS.some(([a]) => (i !== id || a !== act) && m[a] === out[id][act]));
        if (taken) out[id][act] = null;
      }
    }
  } catch {}
  return out;
}
const saveBinds = () => localStorage.setItem(KEYS_STORE, JSON.stringify(binds));
// Eén toets hoort nooit bij twee acties: wie hem al had, verliest hem.
function setBind(id, act, code) {
  for (const m of Object.values(binds)) for (const [a] of KB_ACTIONS) if (m[a] === code) m[a] = null;
  binds[id][act] = code;
  saveBinds();
}
const boundTo = (code) => {
  for (const [id, m] of Object.entries(binds)) for (const [a] of KB_ACTIONS) if (m[a] === code) return { id, act: a };
  return null;
};

// Labels: de echte toets volgens de lay-out van deze computer (Chrome), anders een AZERTY-tabel.
const KEY_NAMES = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'spatie', ShiftLeft: '⇧ links', ShiftRight: '⇧ rechts',
  Enter: 'enter', NumpadEnter: 'enter (num)', Tab: 'tab', Backspace: '⌫', ControlLeft: 'ctrl links', ControlRight: 'ctrl rechts',
  AltLeft: '⌥ links', AltRight: '⌥ rechts', MetaLeft: '⌘ links', MetaRight: '⌘ rechts', CapsLock: 'caps lock',
  Delete: 'delete', Home: 'home', End: 'end', PageUp: 'page up', PageDown: 'page down',
};
const AZERTY = {
  KeyQ: 'A', KeyA: 'Q', KeyW: 'Z', KeyZ: 'W', KeyM: ',', Semicolon: 'M', Comma: ';', Period: ':', Slash: '=',
  Quote: 'ù', BracketLeft: '^', BracketRight: '$', Backslash: '`', Minus: ')', Equal: '-', Backquote: '<', IntlBackslash: '@',
};
let layoutMap = null;
navigator.keyboard?.getLayoutMap?.().then((m) => { layoutMap = m; renderOverlay(); renderKeys(); }).catch(() => {});
function keyLabel(code) {
  if (!code) return '—';
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  const real = layoutMap?.get(code);
  if (real && real.trim()) return real.toUpperCase();
  if (AZERTY[code]) return AZERTY[code];
  const m = code.match(/^(?:Key|Digit)(.)$/) || code.match(/^Numpad(\d)$/);
  if (m) return m[1].toUpperCase();
  return code.replace(/^Numpad/, 'num ');
}

const players = new Map(); // id -> { id, name, emoji, color, kart, input, connected, inGame, order }
const tonight = new Map(); // id -> { name, emoji, color, pts, cpu }
let joinCounter = 0;
let phase = 'lobby'; // lobby | game | results
let screen = 'menu'; // in de lobby: menu | scores
let scoresTab = 'league';
let cur = null; // het lopende spel
let last = null; // de laatste uitslag
let room = { code: '', lan: '' };
let everOpen = false;
let fails = 0;

// ---------- Keuzes (bewaard in deze browser) ----------
const sel = Object.assign({ game: GAMES[0]?.id, opts: {}, cpu: true, diff: 1, mode: {} },
  JSON.parse(localStorage.getItem('arcade.sel') || '{}'));
if (!GAMES.some((g) => g.id === sel.game)) sel.game = GAMES[0]?.id;
const saveSel = () => localStorage.setItem('arcade.sel', JSON.stringify(sel));
const gameById = (id) => GAMES.find((g) => g.id === id);
const game = () => gameById(sel.game);
const cupOf = (g) => g.cups?.find((c) => c.id === sel.mode[g.id]) || null;

function optsFor(g) {
  const out = [];
  if (g.cups?.length) {
    out.push({ key: 'mode', label: 'Wedstrijd', choices: [{ value: 'single', label: 'Losse race' },
      ...g.cups.map((c) => ({ value: c.id, label: `${c.emoji} ${c.name}` }))], value: cupOf(g)?.id || 'single' });
  }
  const cup = cupOf(g);
  (g.options || []).forEach((o) => {
    if (cup && o.key === 'track') return;
    const v = sel.opts[g.id]?.[o.key];
    const has = (x) => o.choices.some((c) => c.value === x);
    out.push({ ...o, value: has(v) ? v : has(o.default) ? o.default : o.choices[0].value });
  });
  if (g.cpuFill) {
    out.push({ key: 'cpu', label: 'CPU-tegenstanders', choices: [{ value: true, label: 'Aan' }, { value: false, label: 'Uit' }], value: sel.cpu });
    if (sel.cpu) out.push({ key: 'diff', label: 'CPU-niveau', choices: DIFFS, value: sel.diff });
  }
  return out;
}
function setOpt(key, raw) {
  const g = game();
  const o = optsFor(g).find((x) => x.key === key);
  const c = o?.choices.find((x) => String(x.value) === String(raw));
  if (!c) return;
  if (key === 'mode') sel.mode[g.id] = c.value;
  else if (key === 'cpu') sel.cpu = c.value;
  else if (key === 'diff') sel.diff = c.value;
  else (sel.opts[g.id] ||= {})[key] = c.value;
  saveSel();
  lobbyChanged();
}
function pick(id) {
  if (!gameById(id) || phase !== 'lobby') return;
  sel.game = id;
  saveSel();
  lobbyChanged();
}
const humansNow = () => [...players.values()].filter((p) => p.connected).sort((a, b) => a.order - b.order);
function lobbyNote(g) {
  const n = humansNow().length;
  if (!n) return 'Wacht op spelers: scan de QR-code of druk op een pijltjestoets.';
  const max = g.maxHumans || g.maxPlayers;
  if (n > max) return `${g.title}: maximaal ${max} spelers tegelijk. De rest kijkt mee.`;
  return '';
}

// ---------- Verbinding ----------
const net = connect({
  role: 'host',
  code: sessionStorage.getItem('arcade.code') || '',
  onState: (s) => {
    if (s === 'open') { everOpen = true; fails = 0; return; }
    if (!everOpen && ++fails >= 2) showNoServer();
  },
  onMsg: (m) => {
    if (m.t === 'room') {
      room = { code: m.code, lan: m.lan, lanHttps: m.lanHttps, mdns: m.mdns, mdnsHttps: m.mdnsHttps, alts: m.alts || [] };
      sessionStorage.setItem('arcade.code', m.code);
      return renderOverlay();
    }
    if (m.t === 'join') return send(m.id, { t: 'who' });
    if (m.t === 'leave') return leave(m.id);
    if (m.t === 'msg') return handle(m.id, m.d || {});
  },
});

function send(id, d) {
  if (!KBS[id] && !String(id).startsWith('cpu')) net.send({ to: id, d });
}
const forPads = (fn) => players.forEach((p) => { if (!KBS[p.id]) fn(p); });

function sendYou(p) {
  const pr = stats.profile(p.id);
  const lg = stats.leagueOf(pr?.rating ?? 1000);
  send(p.id, { t: 'you', name: p.name, emoji: p.emoji, color: p.color, league: `${lg.emoji} ${lg.name}`, rating: pr?.rating ?? 1000 });
}
function sendLobby(p) {
  const g = game();
  if (!g) return;
  send(p.id, {
    t: 'lobby', game: g.id, note: lobbyNote(g), canStart: humansNow().length > 0,
    games: GAMES.map((x) => ({ id: x.id, emoji: x.emoji, title: x.title })),
    opts: optsFor(g).map(({ key, label, choices, value }) => ({ key, label, choices, value })),
  });
}
function sendPhase(p) {
  if (phase === 'lobby') { sendLobby(p); return send(p.id, { t: 'phase', phase: 'lobby' }); }
  if (phase === 'game') {
    if (!p.inGame) return send(p.id, { t: 'phase', phase: 'wait', title: `${cur.game.emoji} ${cur.game.title} is bezig`, text: 'Bij het volgende spel doe je mee. Kijk ondertussen naar de tv! 📺' });
    const g = cur.game;
    send(p.id, { t: 'layout', controls: g.controls, a: g.buttons?.a ?? null, b: g.buttons?.b ?? null, c: g.buttons?.c ?? null, look: !!g.buttons?.look });
    return send(p.id, { t: 'phase', phase: 'game' });
  }
  const r = last?.results.find((x) => x.id === p.id);
  const ch = last?.changes.find((x) => x.id === p.id);
  let text = ch ? `${ch.delta >= 0 ? '+' : ''}${ch.delta} rating · ${ch.league.emoji} ${ch.league.name}${ch.promo === 'up' ? ' ⬆️ Promotie!' : ch.promo === 'down' ? ' ⬇️' : ''}` : '';
  let place = r?.place;
  const cupPos = last?.cupFinal ? last.cupFinal.findIndex((x) => x.id === p.id) : -1;
  if (cupPos >= 0) { place = cupPos + 1; text = `🏆 Eindstand van de beker (${last.cupFinal[cupPos].pts} pt) · ${text}`; }
  send(p.id, { t: 'phase', phase: 'results', place, text, next: cur?.cup && !cur.cup.done ? 'Volgende race' : null });
}
function lobbyChanged() {
  if (phase !== 'lobby') return;
  forPads(sendLobby);
  renderOverlay();
}

const freeColor = () => COLORS.find((c) => ![...players.values()].some((p) => p.color === c)) || COLORS[players.size % COLORS.length];

// Toetsenbordspelers bewaren hun kart in deze browser.
const kbKartKey = (id) => `arcade.kart.${id}`;
function loadKbKart(id) {
  try { return cleanKart(JSON.parse(localStorage.getItem(kbKartKey(id)) || 'null')); } catch { return cleanKart(null); }
}

function join(id, name, emoji, kart) {
  let p = players.get(id);
  if (!p) {
    if (players.size >= MAX_PLAYERS) return send(id, { t: 'full' });
    p = { id, color: freeColor(), input: { x: 0, y: 0, a: 0, b: 0 }, inGame: false, order: ++joinCounter };
    players.set(id, p);
  }
  p.name = String(name || 'Speler').slice(0, 14);
  p.emoji = String(emoji || '🍳').slice(0, 8);
  p.kart = KBS[id] ? loadKbKart(id) : cleanKart(kart ?? p.kart);
  p.connected = true;
  sendYou(p);
  sendPhase(p);
  if (phase === 'game' && p.inGame) cur.inst.refresh?.(id);
  if (phase === 'lobby') lobbyChanged();
  else renderOverlay();
  return p;
}
function leave(id) {
  const p = players.get(id);
  if (!p) return;
  p.connected = false;
  Object.assign(p.input, { x: 0, y: 0, a: 0, b: 0 });
  if (phase !== 'game' || !p.inGame) players.delete(id);
  if (phase === 'lobby') lobbyChanged();
}

function handle(id, d) {
  if (d.t === 'hello') return join(id, d.name, d.emoji, d.kart);
  const p = players.get(id);
  if (!p) return;
  if (d.t === 'in') {
    const c = (v) => Math.max(-1, Math.min(1, +v || 0));
    p.input.x = c(d.x); p.input.y = c(d.y);
    p.input.a = d.a ? 1 : 0; p.input.b = d.b ? 1 : 0;
  } else if (d.t === 'press') {
    if (phase === 'game' && p.inGame && PRESS_KEYS.includes(d.k)) cur.inst.press?.(id, d.k, { ms: Number.isFinite(d.ms) ? d.ms : undefined });
  } else if (d.t === 'kart') {
    p.kart = cleanKart(d.kart);
    if (phase !== 'game') renderOverlay();
  } else if (d.t === 'pick') pick(d.game);
  else if (d.t === 'opt' && phase === 'lobby') setOpt(d.key, d.value);
  else if (d.t === 'start' && phase === 'lobby') startGame();
  else if (d.t === 'again' && phase === 'results') again();
  else if (d.t === 'menu' && phase === 'results') toLobby();
}

// ---------- Een spel spelen ----------
function startGame(cupState = null) {
  const g = game();
  const humans = humansNow().slice(0, g.maxHumans || g.maxPlayers);
  if (!humans.length) return;
  closeGarage();
  closeKeys();
  cur?.inst?.destroy?.();
  $('#stage').innerHTML = '';
  players.forEach((p) => { p.inGame = humans.includes(p); Object.assign(p.input, { x: 0, y: 0, a: 0, b: 0 }); });

  const opts = Object.fromEntries(optsFor(g).filter((o) => !['mode', 'cpu', 'diff'].includes(o.key)).map((o) => [o.key, o.value]));
  const cupDef = cupOf(g);
  let cup = cupState;
  if (!cup && cupDef) cup = { ...cupDef, idx: 0, table: new Map(), done: false };
  if (cup) {
    opts.track = cup.tracks[cup.idx];
    opts.cupName = `${cup.emoji} ${cup.name}`;
  }

  const racers = humans.map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, color: p.color, kart: p.kart, cpu: false, input: p.input }));
  if (sel.cpu && g.cpuFill) {
    const used = new Set(racers.map((r) => r.color));
    for (let i = 0; racers.length < Math.min(g.cpuFill, g.maxPlayers); i++) {
      const color = COLORS.find((c) => !used.has(c)) || COLORS[i % COLORS.length];
      used.add(color);
      racers.push({ id: `cpu${i}`, ...CPUS[i % CPUS.length], color, cpu: true, input: null });
    }
  }
  // In een beker: wie het minst punten heeft, start vooraan.
  if (cup) racers.sort((a, b) => (cup.table.get(a.id)?.pts || 0) - (cup.table.get(b.id)?.pts || 0));

  const token = {};
  const ctx = {
    players: racers,
    options: opts,
    difficulty: sel.diff,
    stage: $('#stage'),
    send: (id, d) => send(id, d),
    end: (payload) => { if (cur?.token === token && phase === 'game') finish(payload); },
  };
  let inst;
  try {
    inst = g.create(ctx);
  } catch (err) {
    console.error(err);
    alert(`${g.title} kon niet starten: ${err.message}`);
    return toLobby();
  }
  cur = { game: g, inst, racers, token, cup, opts, threeD: typeof inst.render === 'function' };
  phase = 'game';
  document.body.classList.add('playing');
  $('#game').style.visibility = cur.threeD ? 'hidden' : 'visible';
  forPads(sendPhase);
  renderOverlay();
}

function finish(payload) {
  const g = cur.game;
  const byId = new Map(cur.racers.map((r) => [r.id, r]));
  const results = (payload.results || []).filter((r) => byId.has(r.id))
    .map((r) => ({ ...byId.get(r.id), place: r.place, value: r.value || '' }))
    .sort((a, b) => a.place - b.place);
  const changes = stats.recordGame(g.id, results, sel.diff);
  const recs = stats.submitRecords((payload.records || []).filter((r) => byId.has(r.id) && !byId.get(r.id).cpu), (id) => byId.get(id));
  results.forEach((r) => {
    const t = tonight.get(r.id) || { name: r.name, emoji: r.emoji, color: r.color, pts: 0, cpu: r.cpu };
    Object.assign(t, { name: r.name, emoji: r.emoji, color: r.color });
    t.pts += POINTS[r.place - 1] ?? 0;
    tonight.set(r.id, t);
  });
  let cupFinal = null;
  if (cur.cup) {
    const cup = cur.cup;
    results.forEach((r) => {
      const row = cup.table.get(r.id) || { id: r.id, name: r.name, emoji: r.emoji, color: r.color, cpu: r.cpu, pts: 0, last: 0 };
      row.last = CUP_POINTS[r.place - 1] ?? 0;
      row.pts += row.last;
      cup.table.set(r.id, row);
    });
    cup.idx++;
    if (cup.idx >= cup.tracks.length) {
      cup.done = true;
      cupFinal = [...cup.table.values()].sort((a, b) => b.pts - a.pts || b.last - a.last);
      stats.recordCup(`${cup.emoji} ${cup.name}`, cupFinal);
    }
  }
  last = { game: g, results, changes, recs, cupFinal, track: cur.opts.track };
  cur.inst.destroy?.();
  $('#stage').innerHTML = '';
  $('#game').style.visibility = 'visible';
  phase = 'results';
  document.body.classList.remove('playing');
  players.forEach((p) => { if (!p.connected) players.delete(p.id); p.inGame = false; });
  forPads(sendYou);
  forPads(sendPhase);
  renderOverlay();
}

function again() {
  if (cur?.cup && !cur.cup.done) return startGame(cur.cup);
  startGame();
}
function toLobby() {
  cur?.inst?.destroy?.();
  $('#stage').innerHTML = '';
  $('#game').style.visibility = 'visible';
  cur = null;
  phase = 'lobby';
  document.body.classList.remove('playing');
  players.forEach((p) => { if (!p.connected) players.delete(p.id); p.inGame = false; });
  forPads(sendPhase);
  renderOverlay();
}

// ---------- Overlay: menu, klassement en uitslag ----------
const padUrl = (base = room.lan || location.origin) => `${base}/arcade/pad.html?c=${room.code}`;
const gyroUrl = () => (room.lanHttps ? `${padUrl(room.lanHttps)}&steer=tilt` : null);
function joinHelp() {
  const alt = [room.mdns, ...(room.alts || [])].filter(Boolean).map((u) => `<b>${esc(padUrl(u).replace(/^http:\/\//, ''))}</b>`);
  return `<p class="join-alt">${alt.length ? `Of tik over: ${alt.join(' of ')}` : ''}</p>
    <p class="join-help"><b>Lukt het niet?</b> Zelfde wifi als deze Mac (geen gastnetwerk: dat houdt toestellen vaak uit elkaar,
    ‘client isolation’). macOS-firewall: sta ‘node’ inkomende verbindingen toe. Of tik het adres hierboven over.</p>`;
}
function gyroCard() {
  const url = gyroUrl();
  if (!url) return '';
  return `<div class="join-gyro"><div class="qr qr-small" id="qr2"></div><div>
    <b>📱 Met gyroscoop (https)</b><span class="join-url">${esc(url.replace(/^https:\/\//, ''))}</span>
    <small>Kantelen om te sturen. Je gsm waarschuwt één keer voor het certificaat: iPhone "Toon details → bezoek website",
    Android "Geavanceerd → doorgaan".</small></div></div>`;
}
const leagueBadge = (rating) => {
  const l = stats.leagueOf(rating);
  return `<span class="lg" style="--lc:${l.color}">${l.emoji} ${esc(l.name)}</span>`;
};

function renderOverlay() {
  const el = $('#overlay');
  if (phase === 'game') return el.classList.add('hidden');
  el.classList.remove('hidden');
  if (phase === 'results') return renderResults(el);
  if (screen === 'scores') return renderScores(el);
  renderMenu(el);
}

function renderMenu(el) {
  const g = game();
  const list = [...players.values()].sort((a, b) => a.order - b.order);
  const note = g ? lobbyNote(g) : 'Geen games gevonden.';
  el.innerHTML = `
    <div class="hub">
      <div class="join-card">
        <h2>📱 Scan om mee te doen</h2>
        <div class="qr" id="qr"></div>
        <p class="join-url">${esc(room.code ? padUrl() : 'Verbinden…')}</p>
        <div class="join-code">${esc(room.code)}</div>
        ${room.code ? joinHelp() + gyroCard() : ''}
        <div class="players small">
          ${list.map((p) => {
            const pr = stats.profile(p.id);
            const ch = charOf(p.kart), kb = !!KBS[p.id];
            const kartEm = `<span class="pl-kart" style="--paint:${esc(p.kart?.paint || '#fff')}" title="${esc(`Kart: ${ch.name} · ${bodyOf(p.kart).name}`)}">${ch.emoji}</span>`;
            return kb
              ? `<div class="pl kb" style="--c:${p.color}" data-garage="${esc(p.id)}" role="button" tabindex="-1" title="Klik om je kart te kiezen"><span class="em">${esc(p.emoji)}</span>
                <span class="nm">${esc(p.name)}<small>toetsenbord · ${pr ? pr.rating : 1000} · 🏎️ klik voor je kart</small></span>${kartEm}</div>`
              : `<div class="pl" style="--c:${p.color}"><span class="em">${esc(p.emoji)}</span>
                <span class="nm">${esc(p.name)}<small>gsm · ${pr ? pr.rating : 1000}</small></span>${kartEm}</div>`;
          }).join('') || '<p class="empty-players">Nog niemand. Gsm: scan de code. Toetsenbord: pijltjes of ZQSD.</p>'}
        </div>
      </div>
      <div class="menu">
        <h1>🍳 SpekmetAI Arcade</h1>
        <div class="cards">
          ${GAMES.map((x, i) => `<button class="card${x.id === g?.id ? ' on' : ''}" data-pick="${esc(x.id)}">
            <span class="c-em">${esc(x.emoji)}</span><span class="c-title">${esc(x.title)}</span>
            <span class="c-blurb">${esc(x.blurb)}</span><kbd>${i + 1}</kbd></button>`).join('')}
        </div>
        <div class="tv-opts">
          ${g ? optsFor(g).map((o) => `<div class="opt-row"><span class="opt-label">${esc(o.label)}</span><div class="chips">
            ${o.choices.map((c) => `<button class="chip${c.value === o.value ? ' on' : ''}" data-opt="${esc(o.key)}" data-val="${esc(c.value)}">${esc(c.label)}</button>`).join('')}
          </div></div>`).join('') : ''}
        </div>
        ${note ? `<p class="tv-note">${esc(note)}</p>` : ''}
        <div class="opts">
          <button class="opt start" id="startBtn" ${humansNow().length ? '' : 'disabled'}>▶ Start <kbd>Enter</kbd></button>
          <button class="opt" id="scoresBtn">🏆 Klassement <kbd>K</kbd></button>
          <button class="opt" id="fsBtn">⛶ Volledig scherm <kbd>F</kbd></button>
          <button class="opt" id="keysBtn">⌨️ Toetsen <kbd>${esc(keyLabel('KeyT'))}</kbd></button>
        </div>
        <p class="hint">${kbHint()}</p>
      </div>
    </div>`;
  el.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => pick(b.dataset.pick)));
  el.querySelectorAll('[data-opt]').forEach((b) => (b.onclick = () => setOpt(b.dataset.opt, b.dataset.val)));
  el.querySelectorAll('[data-garage]').forEach((b) => (b.onclick = () => openGarage(b.dataset.garage)));
  $('#startBtn').onclick = () => startGame();
  $('#scoresBtn').onclick = () => { screen = 'scores'; renderOverlay(); };
  $('#fsBtn').onclick = fullscreen;
  $('#keysBtn').onclick = openKeys;
  if (room.code) drawQr(padUrl());
  if (room.code && gyroUrl()) drawQr(gyroUrl(), '#qr2');
}

function renderResults(el) {
  const { game: g, results, changes, recs, cupFinal } = last;
  const cup = cur?.cup;
  const top = (cupFinal || results).slice(0, 3);
  const order = [1, 0, 2].filter((i) => top[i]);
  const heights = ['26vh', '19vh', '14vh'];
  const trackName = last.track && g.trackName ? g.trackName(last.track) : '';
  const sub = cup ? `${cup.emoji} ${cup.name} · race ${cup.idx}/${cup.tracks.length}${trackName ? ` · ${trackName}` : ''}` : trackName;
  const cupRows = cup ? [...cup.table.values()].sort((a, b) => b.pts - a.pts || b.last - a.last) : [];
  const winner = top[0];
  el.innerHTML = `
    <div class="results">
      <p class="res-game">${esc(g.emoji)} ${esc(g.title)}${sub ? ` · ${esc(sub)}` : ''}</p>
      <h1>🏆 ${esc(winner?.emoji || '')} ${esc(winner?.name || '')} ${cupFinal ? 'wint de beker!' : 'wint!'}</h1>
      <div class="podium">
        ${order.map((i) => `<div class="step">
          <div class="who"><span class="em">${esc(top[i].emoji)}</span>${esc(top[i].name)}</div>
          <div class="block" style="--c:${top[i].color};height:${heights[i]}">${i + 1}<small>${esc(cupFinal ? `${top[i].pts} pt` : top[i].value)}</small></div>
        </div>`).join('')}
      </div>
      <div class="res-cols">
        <div class="res-box">
          <h3>${cupFinal ? 'Laatste race' : 'Uitslag'}</h3>
          <ol class="res-list">${results.map((r) => `<li><b>${r.place}.</b> ${esc(r.emoji)} ${esc(r.name)} <span>${esc(r.value)}</span></li>`).join('')}</ol>
        </div>
        ${changes.length ? `<div class="res-box">
          <h3>League</h3>
          ${changes.map((c) => {
            const r = results.find((x) => x.id === c.id);
            return `<div class="lg-row">${esc(r?.emoji)} ${esc(r?.name)} <b class="${c.delta >= 0 ? 'up' : 'down'}">${c.delta >= 0 ? '+' : ''}${c.delta}</b>
              ${leagueBadge(c.after)} ${c.promo === 'up' ? '<span class="promo">⬆️ Promotie!</span>' : c.promo === 'down' ? '<span class="demo">⬇️ Degradatie</span>' : ''}</div>`;
          }).join('')}
          ${recs.length ? `<h3>Records</h3>${recs.map((r) => `<div class="rec-hit">${r.top ? '🥇 Nieuw record!' : `🏅 Top ${r.pos}`} ${esc(r.emoji)} ${esc(r.name)}: <b>${esc(r.display)}</b><small>${esc(r.label)}</small></div>`).join('')}` : ''}
        </div>` : ''}
        ${cup ? `<div class="res-box">
          <h3>${esc(cup.emoji)} Bekerstand</h3>
          <ol class="res-list">${cupRows.map((r, i) => `<li><b>${i + 1}.</b> ${esc(r.emoji)} ${esc(r.name)} <span>${r.pts} pt <small>(+${r.last})</small></span></li>`).join('')}</ol>
        </div>` : ''}
      </div>
      <p class="hint" style="margin-top:1.5em">Op de gsm of hier: <kbd>Enter</kbd> ${cup && !cup.done ? 'volgende race' : 'nog eens'}, <kbd>Esc</kbd> menu, <kbd>K</kbd> klassement.</p>
    </div>`;
}

function renderScores(el) {
  const tabs = [['league', '🏅 League'], ['records', '⏱️ Records'], ['cups', '🏆 Bekers'], ['tonight', '🌙 Vanavond']];
  let body = '';
  if (scoresTab === 'league') {
    const rows = stats.profiles();
    body = `<div class="ladder">${stats.LEAGUES.map((l) => `<span class="lg" style="--lc:${l.color}">${l.emoji} ${esc(l.name)}${isFinite(l.min) ? ` <small>${l.min}+</small>` : ''}</span>`).join('<span class="arrow">›</span>')}</div>
      ${rows.length ? `<table class="tbl"><tr><th>#</th><th>Speler</th><th>League</th><th>Rating</th><th>Spellen</th><th>Wins</th><th>Podium</th><th>Bekers</th></tr>
      ${rows.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.emoji)} ${esc(p.name)}</td><td>${leagueBadge(p.rating)}</td><td><b>${p.rating}</b></td>
        <td>${p.games}</td><td>${p.wins}</td><td>${p.podiums}</td>
        <td>${['🥇', '🥈', '🥉'].map((m, j) => { const n = p.trophies.filter((t) => t.place === j + 1).length; return n ? `${m}×${n}` : ''; }).join(' ')}</td></tr>`).join('')}</table>`
        : '<p class="hint">Nog geen spelers in de league. Speel een spel!</p>'}`;
  } else if (scoresTab === 'records') {
    const recs = Object.values(stats.records()).sort((a, b) => a.label.localeCompare(b.label));
    body = recs.length ? `<div class="rec-grid">${recs.map((r) => `<div class="res-box"><h3>${esc(r.label)}</h3>
      <ol class="res-list">${r.top.slice(0, 3).map((t, i) => `<li><b>${['🥇', '🥈', '🥉'][i]}</b> ${esc(t.emoji)} ${esc(t.name)} <span>${esc(t.display)}</span></li>`).join('')}</ol></div>`).join('')}</div>`
      : '<p class="hint">Nog geen records. Snelste rondes, hoogste scores en meer komen hier.</p>';
  } else if (scoresTab === 'cups') {
    const list = stats.cups();
    body = list.length ? `<div class="rec-grid">${list.slice(0, 12).map((c) => `<div class="res-box"><h3>${esc(c.cup)}</h3>
      <small class="muted">${new Date(c.date).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
      <ol class="res-list">${c.podium.map((s, i) => `<li><b>${['🥇', '🥈', '🥉'][i]}</b> ${esc(s.emoji)} ${esc(s.name)} <span>${s.pts} pt</span></li>`).join('')}</ol></div>`).join('')}</div>`
      : '<p class="hint">Nog geen bekers gewonnen. Kies bij een race "Wedstrijd" een beker.</p>';
  } else {
    const rows = [...tonight.values()].sort((a, b) => b.pts - a.pts);
    body = rows.length ? `<table class="tbl"><tr><th>#</th><th>Speler</th><th>Punten</th></tr>${rows.map((s, i) =>
      `<tr><td>${i + 1}</td><td>${esc(s.emoji)} ${esc(s.name)}</td><td><b>${s.pts}</b></td></tr>`).join('')}</table>`
      : '<p class="hint">Vanavond nog niets gespeeld.</p>';
  }
  el.innerHTML = `<div class="scores">
    <h1>🏆 Klassement</h1>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="opt${k === scoresTab ? ' on' : ''}" data-tab="${k}">${l}</button>`).join('')}
      <button class="opt" id="backBtn">← Terug <kbd>K</kbd></button></div>
    <div class="scores-body">${body}</div>
    ${scoresTab === 'league' ? '<button class="small-link" id="resetBtn">Alle statistieken wissen</button>' : ''}
  </div>`;
  el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { scoresTab = b.dataset.tab; renderOverlay(); }));
  $('#backBtn').onclick = () => { screen = 'menu'; renderOverlay(); };
  const reset = $('#resetBtn');
  if (reset) reset.onclick = () => {
    if (confirm('Alle ratings, records en bekers van deze arcade wissen? Dit kan niet ongedaan gemaakt worden.')) {
      stats.resetAll();
      renderOverlay();
    }
  };
}

// ---------- Garage op de tv (voor toetsenbordspelers, met de muis) ----------
let garageFor = null; // id van de toetsenbordspeler waarvan de garage open staat
const garageEl = document.createElement('div');
garageEl.id = 'garageOv';
garageEl.className = 'overlay tv-garage hidden';
document.body.appendChild(garageEl);

function openGarage(id) {
  if (!KBS[id] || !players.has(id) || phase === 'game') return;
  garageFor = id;
  garageEl.classList.remove('hidden');
  renderGarage();
  garageEl.scrollTop = 0;
}
function closeGarage() {
  if (!garageFor) return;
  garageFor = null;
  garageEl.classList.add('hidden');
  garageEl.innerHTML = '';
}
function renderGarage() {
  const p = players.get(garageFor);
  if (!p) return closeGarage();
  const top = garageEl.scrollTop;
  garageEl.innerHTML = `<div class="tvg">
    <div class="tvg-head">
      <h1>🏎️ Kart van <span class="tvg-who" style="--c:${p.color}">${esc(p.emoji)} ${esc(p.name)}</span></h1>
      <button class="opt" id="tvgClose">✅ Klaar <kbd>Esc</kbd></button>
    </div>
    ${garageHtml(p.kart)}
  </div>`;
  garageEl.scrollTop = top;
}
garageEl.addEventListener('click', (e) => {
  if (!garageFor) return;
  if (e.target === garageEl || e.target.closest('#tvgClose')) return closeGarage();
  const p = players.get(garageFor);
  const kart = p && garageClick(p.kart, e.target);
  if (!kart) return;
  p.kart = kart;
  localStorage.setItem(kbKartKey(p.id), JSON.stringify(kart));
  renderGarage();
  renderOverlay();
});

function drawQr(text, target = '#qr') {
  const draw = () => {
    const qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const el = $(target);
    if (el) el.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 1, scalable: true });
  };
  if (window.qrcode) return draw();
  qrLib ||= new Promise((ok) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
    s.onload = ok;
    document.head.appendChild(s);
  });
  qrLib.then(draw);
}
let qrLib = null;

function showNoServer() {
  const el = $('#overlay');
  el.classList.remove('hidden');
  el.innerHTML = `<div class="err-box"><h2>De arcade heeft de lokale server nodig</h2>
    <p>Open een terminal in de map van SpekmetAI en typ <code>node server.js</code>.
    Surf daarna op deze Mac naar <code>http://localhost:8080/arcade</code>.</p>
    <p class="muted">De gsm's verbinden over je eigen wifi met deze Mac. Daarom werkt de arcade niet via de gewone website.</p></div>`;
}
const fullscreen = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
};

// ---------- Toetsenbord ----------
// Twee spelers op één toetsenbord, per fysieke toets (e.code), standaard AZERTY:
// ⌨️ pijltjes + spatie, ⇧ links, enter en 🕹️ ZQSD + E, R, A. Alles instelbaar via ⌨️ Toetsen (T).
// Races: omhoog = gas (input.a), omlaag of B = rem/drift (input.b, plus press 'b'), A of C = item (press 'c' bij
// indrukken, 'c-up' bij loslaten: kort = vooruit gooien, vasthouden = achter de kart, loslaten = achteruit gooien),
// achteruit kijken = press 'l' / 'l-up'. Andere games: omhoog/omlaag = y, knoppen A/B/C = a/b/c.
const keys = new Set(); // ingedrukte e.codes
const isRace = () => (cur?.game.controls || 'race') === 'race';
const held = (code) => !!code && keys.has(code);
function kbInput() {
  for (const id of Object.keys(KBS)) {
    const p = players.get(id);
    if (!p) continue;
    const m = binds[id];
    p.input.x = (held(m.right) ? 1 : 0) - (held(m.left) ? 1 : 0);
    if (isRace()) {
      p.input.y = 0;
      p.input.a = held(m.up) ? 1 : 0;
      p.input.b = held(m.down) || held(m.b) ? 1 : 0;
    } else {
      p.input.y = (held(m.down) ? 1 : 0) - (held(m.up) ? 1 : 0);
      p.input.a = held(m.a) ? 1 : 0;
      p.input.b = held(m.b) ? 1 : 0;
    }
  }
}
const kbUps = new Map(); // ingedrukte toets (e.code) -> { id, key: 'c-up' | 'l-up', token } voor bij het loslaten
function kbPress(code) {
  if (phase !== 'game') return false;
  const hit = boundTo(code);
  if (!hit || !players.get(hit.id)?.inGame) return false;
  const btn = isRace() ? { up: 'a', down: 'b', b: 'b', a: 'c', c: 'c', look: 'l' }[hit.act] : { a: 'a', b: 'b', c: 'c' }[hit.act];
  if (btn) {
    cur.inst.press?.(hit.id, btn);
    if (btn === 'c' || btn === 'l') kbUps.set(code, { id: hit.id, key: `${btn}-up`, token: cur.token, t0: performance.now() });
  }
  return true; // ook sturen telt als gebruikt: dan geen menutoetsen
}
// Toets los (of het venster verliest de focus): stuur de bijhorende '-up', zolang hetzelfde spel nog loopt.
function kbRelease(code) {
  const up = kbUps.get(code);
  if (!up) return;
  kbUps.delete(code);
  if (phase === 'game' && cur?.token === up.token && players.get(up.id)?.inGame) cur.inst.press?.(up.id, up.key, { ms: performance.now() - up.t0 });
}
const kbd = (code) => `<kbd>${esc(keyLabel(code))}</kbd>`;
function kbHint() {
  const [p1, p2] = [binds.kb1, binds.kb2];
  const dirs = (m) => [m.up, m.left, m.down, m.right].map(kbd).join('');
  return `Toetsenbord: ${KBS.kb1.emoji} ${dirs(p1)} + ${kbd(p1.a)} ${kbd(p1.b)} ${kbd(p1.c)}, of ${KBS.kb2.emoji} ${dirs(p2)} + ${kbd(p2.a)} ${kbd(p2.b)} ${kbd(p2.c)}
    (knoppen A, B, C). In races: omhoog gas, omlaag of B drift/rem, A of C item (vasthouden = achter je kart, loslaten = achteruit gooien),
    ${kbd(p1.look)} / ${kbd(p2.look)} achteruit kijken.
    ${kbd('KeyT')} toetsen wijzigen, <kbd>Esc</kbd> stopt een spel.`;
}

// ---------- Toetsen instellen (scherm op de tv) ----------
let keysOpen = false;
let listening = null; // { id, act } terwijl we op een nieuwe toets wachten
const keysEl = document.createElement('div');
keysEl.id = 'keysOv';
keysEl.className = 'overlay tv-garage tv-keys hidden';
document.body.appendChild(keysEl);
function openKeys() {
  if (phase === 'game') return;
  closeGarage();
  keysOpen = true;
  listening = null;
  keysEl.classList.remove('hidden');
  renderKeys();
}
function closeKeys() {
  if (!keysOpen) return;
  keysOpen = false;
  listening = null;
  keysEl.classList.add('hidden');
  keysEl.innerHTML = '';
  renderOverlay();
}
function renderKeys() {
  if (!keysOpen) return;
  keysEl.innerHTML = `<div class="tvg tvk">
    <div class="tvg-head">
      <h1>⌨️ Toetsen</h1>
      <div class="tvk-btns">
        <button class="opt" id="tvkReset">↺ Standaard (AZERTY)</button>
        <button class="opt start" id="tvkClose">✅ Klaar <kbd>Esc</kbd></button>
      </div>
    </div>
    <p class="hint">${listening ? '<b class="tvk-wait">Druk op een toets…</b> (<kbd>Esc</kbd> annuleert)' : 'Klik op een toets en druk daarna op de nieuwe toets. Een toets die al gebruikt wordt, verhuist mee.'}</p>
    <div class="tvk-cols">${Object.entries(KBS).map(([id, k]) => `<div class="tvk-col">
      <h2>${esc(k.emoji)} ${esc(k.name)}${players.has(id) ? ' <small>speelt mee</small>' : ''}</h2>
      ${KB_ACTIONS.map(([act, label]) => {
        const on = listening?.id === id && listening.act === act;
        return `<div class="tvk-row"><span>${esc(label)}</span>
          <button class="tvk-key${on ? ' listen' : ''}${binds[id][act] ? '' : ' none'}" data-kb="${id}" data-act="${act}">${on ? 'Druk op een toets…' : esc(keyLabel(binds[id][act]))}</button></div>`;
      }).join('')}
    </div>`).join('')}</div>
  </div>`;
}
keysEl.addEventListener('click', (e) => {
  if (!keysOpen) return;
  if (e.target === keysEl || e.target.closest('#tvkClose')) return closeKeys();
  if (e.target.closest('#tvkReset')) {
    binds = structuredClone(KB_DEFAULTS);
    saveBinds();
    listening = null;
    return renderKeys();
  }
  const b = e.target.closest('[data-kb]');
  if (!b) return;
  const want = { id: b.dataset.kb, act: b.dataset.act };
  listening = listening?.id === want.id && listening.act === want.act ? null : want;
  renderKeys();
});

addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea')) return;
  const code = e.code || e.key;
  // Toetsen instellen: de volgende toets wordt de nieuwe binding.
  if (keysOpen) {
    e.preventDefault();
    if (e.repeat) return;
    if (listening) {
      if (code !== 'Escape') setBind(listening.id, listening.act, code);
      listening = null;
      renderKeys();
    } else if (code === 'Escape' || code === 'KeyT') closeKeys();
    return;
  }
  // Garage open: geen menutoetsen en geen nieuwe toetsenbordspelers; Esc sluit.
  if (garageFor) {
    if (code === 'Escape') closeGarage();
    return;
  }
  const hit = boundTo(code);
  if (hit || code === 'Space') e.preventDefault();
  if (hit && ['left', 'right', 'up', 'down'].includes(hit.act) && !players.has(hit.id) && phase !== 'game') {
    join(hit.id, KBS[hit.id].name, KBS[hit.id].emoji);
  }
  keys.add(code);
  kbInput();
  if (e.repeat) return;
  if (kbPress(code)) return;
  const enter = code === 'Enter' || code === 'NumpadEnter';
  if (enter && phase === 'lobby' && screen === 'menu') startGame();
  else if (enter && phase === 'results') again();
  else if (code === 'Escape' && phase !== 'lobby') toLobby();
  else if (code === 'Escape' && screen === 'scores') { screen = 'menu'; renderOverlay(); }
  else if (hit) return; // een speltoets (bv. als iemand K of 1 als stuurtoets koos): geen menusnelkoppeling
  else if (code === 'KeyK' && phase !== 'game') {
    if (phase === 'results') toLobby();
    screen = screen === 'scores' ? 'menu' : 'scores';
    renderOverlay();
  } else if (code === 'KeyF') fullscreen();
  else if (code === 'KeyT' && phase !== 'game') openKeys();
  else {
    const d = code.match(/^(?:Digit|Numpad)([1-9])$/);
    if (d && phase === 'lobby' && GAMES[+d[1] - 1]) pick(GAMES[+d[1] - 1].id);
  }
});
addEventListener('keyup', (e) => {
  const code = e.code || e.key;
  keys.delete(code);
  kbInput();
  kbRelease(code);
});
addEventListener('blur', () => {
  keys.clear();
  kbInput();
  [...kbUps.keys()].forEach(kbRelease);
});

// ---------- Tekenen ----------
const canvas = $('#game');
const ctx2d = canvas.getContext('2d');
let view = { s: 1, ox: 0, oy: 0 };
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  const s = Math.min(canvas.width / W, canvas.height / H);
  view = { s, ox: (canvas.width - W * s) / 2, oy: (canvas.height - H * s) / 2 };
}
addEventListener('resize', resize);
resize();

// Achter het menu rijden de CPU's alvast een demo-race.
const demo = createDemo(CPUS.slice(0, 4).map((c, i) => ({ id: `demo${i}`, ...c, color: COLORS[i], cpu: true })), 'pannenring');

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  try {
    if (phase === 'game' && cur) {
      cur.inst.update(dt);
      if (cur.threeD) cur.inst.render();
      else cur.inst.draw(ctx2d, view);
    } else {
      demo.update(dt);
      demo.draw(ctx2d, view);
    }
  } catch (err) {
    console.error(err);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
renderOverlay();

// Handig om te testen vanuit de console.
// Het scherm niet laten uitgaan zolang de arcade open staat (de server houdt de Mac zelf ook wakker).
let wakeLock = null;
async function stayAwake() {
  if (document.hidden || wakeLock || !navigator.wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { wakeLock = null; }
}
stayAwake();
document.addEventListener('visibilitychange', stayAwake);
addEventListener('pointerdown', stayAwake); // sommige browsers willen eerst een klik
addEventListener('keydown', stayAwake);

window.arcade = {
  get awake() { return !!wakeLock; },
  players, get phase() { return phase; }, get cur() { return cur; }, startGame, pick, setOpt, toLobby, stats, openGarage, closeGarage,
  openKeys, closeKeys, get binds() { return binds; }, get room() { return room; }, renderOverlay,
  // Test: beëindig het lopende spel meteen met de huidige volgorde.
  endNow: () => phase === 'game' && finish({ results: cur.racers.map((r, i) => ({ id: r.id, place: i + 1, value: 'test' })) }),
};
