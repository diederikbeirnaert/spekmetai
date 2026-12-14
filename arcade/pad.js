// De gsm als controller: meedoen met een code, een spel kiezen op de gsm, daarna spelen.
// De tv bepaalt de knoppen: 'race' (links/rechts sturen) of 'stick' (joystick), met knoppen A, B en C.
import { connect, esc } from './net.js';
import { cleanKart, garageHtml, garageClick, charOf, bodyOf } from './garage.js';

const $ = (s) => document.querySelector(s);
const EMOJIS = ['🍳', '🥓', '🥚', '🧇', '🥞', '🥐', '🍅', '🍄', '🧀', '🥑', '🌭', '🐷', '🐔', '🤖', '👾', '🦄', '🐸', '🦊'];

const store = {
  get id() {
    let id = localStorage.getItem('arcade.id');
    if (!id) localStorage.setItem('arcade.id', (id = Math.random().toString(36).slice(2, 12)));
    return id;
  },
  name: localStorage.getItem('arcade.name') || '',
  emoji: localStorage.getItem('arcade.emoji') || EMOJIS[Math.floor(Math.random() * EMOJIS.length)],
  kart: (() => { try { return cleanKart(JSON.parse(localStorage.getItem('arcade.kart') || 'null')); } catch { return cleanKart(null); } })(),
};

let net = null;
let phase = 'setup';
let me = { name: store.name, emoji: store.emoji, color: '#ffb703', kart: store.kart };
let editing = false;
let inGarage = false;
let layout = { controls: 'race', a: 'GAS', b: 'REM', c: 'ITEM' };

// ---------- Schermen ----------
function show(id) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('hidden', el.id !== id));
  document.body.dataset.screen = id;
}
function paintMe() {
  document.querySelectorAll('.me').forEach((el) => {
    el.querySelector('.me-emoji').textContent = me.emoji;
    el.querySelector('.me-name').textContent = me.name;
  });
  document.documentElement.style.setProperty('--me', me.color);
  $('#league').innerHTML = me.league ? `${esc(me.league)} · rating <b>${esc(me.rating)}</b>` : '';
}
function status(text) {
  const el = $('#status');
  el.textContent = text || '';
  el.classList.toggle('hidden', !text);
}
function render() {
  if (editing || !net) return show('setup');
  if (inGarage && phase !== 'game') return show('garage');
  show({ lobby: 'lobby', game: 'ctrl', wait: 'wait', results: 'results' }[phase] || 'lobby');
}

// ---------- Instellen ----------
const params = new URLSearchParams(location.search);
let code = (params.get('c') || '').toUpperCase();
if (code) $('#codeRow').classList.add('hidden');
$('#code').value = code;
$('#name').value = store.name;

function paintEmojis() {
  $('#emojis').innerHTML = EMOJIS.map((e) =>
    `<button type="button" class="emoji${e === store.emoji ? ' on' : ''}" data-e="${e}">${e}</button>`).join('');
}
paintEmojis();
$('#emojis').addEventListener('click', (e) => {
  const b = e.target.closest('[data-e]');
  if (!b) return;
  store.emoji = b.dataset.e;
  paintEmojis();
});

$('#joinBtn').addEventListener('click', () => {
  const name = $('#name').value.trim().slice(0, 14);
  const c = ($('#code').value || '').trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(c)) return ($('#setupErr').textContent = 'Typ de 4 letters die op de tv staan.');
  if (!name) return ($('#setupErr').textContent = 'Kies een naam.');
  $('#setupErr').textContent = '';
  localStorage.setItem('arcade.name', (store.name = name));
  localStorage.setItem('arcade.emoji', store.emoji);
  me = { ...me, name, emoji: store.emoji };
  editing = false;
  if (net && c === code) { hello(); return render(); }
  code = c;
  history.replaceState(null, '', `?c=${c}`);
  start();
});
$('#editBtn').addEventListener('click', () => {
  editing = true;
  $('#joinBtn').textContent = 'Opslaan';
  render();
});

// ---------- Menu op de gsm ----------
function paintLobby(m) {
  $('#games').innerHTML = m.games.map((g) => `<button class="game-btn${g.id === m.game ? ' on' : ''}" data-pick="${esc(g.id)}">
    <span class="g-em">${esc(g.emoji)}</span><span>${esc(g.title)}</span></button>`).join('');
  $('#opts').innerHTML = m.opts.map((o) => `<div class="opt-row"><span class="opt-label">${esc(o.label)}</span>
    <div class="chips">${o.choices.map((c) => `<button class="chip${String(c.value) === String(o.value) ? ' on' : ''}"
      data-opt="${esc(o.key)}" data-val="${esc(c.value)}">${esc(c.label)}</button>`).join('')}</div></div>`).join('');
  $('#note').textContent = m.note || '';
  $('#startBtn').disabled = !m.canStart;
}
document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-pick]');
  if (pick) return net?.send({ t: 'pick', game: pick.dataset.pick });
  const opt = e.target.closest('[data-opt]');
  if (opt) return net?.send({ t: 'opt', key: opt.dataset.opt, value: opt.dataset.val });
  const b = e.target.closest('[data-send]');
  if (b) { net?.send({ t: b.dataset.send }); navigator.vibrate?.(15); }
});

// ---------- Garage (kart voor Pannenrace 3D) ----------
function paintKartBtn() {
  const ch = charOf(me.kart), b = bodyOf(me.kart);
  $('#kartEm').textContent = ch.emoji;
  $('#kartEm').style.setProperty('--paint', me.kart.paint);
  $('#kartSub').textContent = `${ch.name} · ${b.name}`;
}
function paintGarage() {
  const scroller = $('#garage');
  const top = scroller.scrollTop;
  $('#garageBody').innerHTML = garageHtml(me.kart);
  scroller.scrollTop = top;
}
$('#kartBtn').addEventListener('click', () => {
  inGarage = true;
  paintGarage();
  render();
  $('#garage').scrollTop = 0;
});
$('#garageDone').addEventListener('click', () => {
  inGarage = false;
  render();
});
$('#garageBody').addEventListener('click', (e) => {
  const kart = garageClick(me.kart, e.target);
  if (!kart) return;
  me.kart = kart;
  localStorage.setItem('arcade.kart', JSON.stringify(kart));
  navigator.vibrate?.(10);
  paintGarage();
  paintKartBtn();
  net?.send({ t: 'kart', kart });
});

// ---------- Verbinding ----------
function hello() { net?.send({ t: 'hello', name: me.name, emoji: me.emoji, kart: me.kart }); }

function start() {
  status('Verbinden…');
  net = connect({
    role: 'pad', code, id: store.id,
    onState: (s) => { if (s === 'closed') status('Verbinding kwijt, opnieuw proberen…'); },
    onMsg: (m) => {
      if (m.t === 'error') {
        net = null;
        status('');
        $('#codeRow').classList.remove('hidden');
        $('#setupErr').textContent = m.msg === 'Onbekende code' ? 'Die code bestaat niet. Kijk nog eens op de tv.' : m.msg;
        return render();
      }
      if (m.t === 'joined') {
        status(m.host ? '' : 'Wachten op het grote scherm…');
        hello();
        return render();
      }
      if (m.t === 'hostgone') return status('Wachten op het grote scherm…');
      if (m.t === 'who') return hello();
      if (m.t === 'you') { status(''); me = { ...me, ...m }; paintMe(); return; }
      if (m.t === 'full') return status('Het zit vol. Wacht even.');
      if (m.t === 'lobby') return paintLobby(m);
      if (m.t === 'layout') return applyLayout(m);
      if (m.t === 'phase') {
        status('');
        phase = m.phase;
        if (phase === 'game') inGarage = false;
        if (phase === 'results') {
          $('#resultText').textContent = m.place ? `Je werd ${m.place}e!` + (m.place === 1 ? ' 🏆' : '') : 'Gedaan!';
          $('#resultSub').textContent = m.text || '';
          $('#againBtn').textContent = m.next ? `▶ ${m.next}` : '🔁 Nog eens';
        }
        if (phase === 'wait') {
          $('#waitTitle').textContent = m.title || 'Er is een spel bezig';
          $('#waitText').textContent = m.text || 'Bij het volgende spel doe je mee. Kijk ondertussen naar de tv! 📺';
        }
        resetInput();
        return render();
      }
      if (m.t === 'hud') {
        $('#hudL').textContent = m.left ?? '';
        $('#hudR').textContent = m.right ?? '';
        return;
      }
      if (m.t === 'item') return paintItem(m.item);
      if (m.t === 'buzz') return navigator.vibrate?.(m.ms || 80);
    },
  });
}

// ---------- Controller ----------
const input = { x: 0, y: 0, a: 0, b: 0 };
let dirty = false;
function push() {
  if (dirty) return;
  dirty = true;
  requestAnimationFrame(() => { dirty = false; net?.send({ t: 'in', ...input }); });
}
setInterval(() => { if (phase === 'game') net?.send({ t: 'in', ...input }); }, 250);

function applyLayout(m) {
  layout = m;
  document.body.dataset.controls = m.controls;
  const set = (id, label) => {
    const el = $(id);
    el.classList.toggle('hidden', !label);
    if (label && id !== '#cBtn') el.textContent = label;
  };
  set('#aBtn', m.a);
  set('#bBtn', m.b);
  set('#cBtn', m.c);
  $('#btns').dataset.b = m.b ? '1' : '0';
  $('#btns').dataset.c = m.c ? '1' : '0';
  $('#steerHint').textContent = m.controls === 'stick' ? 'joystick' : '◀ sturen ▶';
  paintItem(null);
}

function resetInput() {
  input.x = 0; input.y = 0; input.a = 0; input.b = 0;
  $('#knob').style.transform = 'translateX(0)';
  $('#stickKnob').style.transform = 'translate(-50%, -50%)';
  $('#stickBase').classList.remove('on');
  document.querySelectorAll('.pbtn').forEach((b) => b.classList.remove('down'));
  held.clear();
}

const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch {} };

// Linkervlak: sturen (race) of joystick (stick). Leg je duim waar je wil, dat wordt het midden.
const steer = $('#steer');
let steerId = null;
let ox = 0, oy = 0;
const RANGE = 70;
steer.addEventListener('pointerdown', (e) => {
  steerId = e.pointerId;
  ox = e.clientX; oy = e.clientY;
  capture(steer, e);
  steer.classList.add('down');
  if (layout.controls === 'stick') {
    const r = steer.getBoundingClientRect();
    const base = $('#stickBase');
    base.style.left = `${e.clientX - r.left}px`;
    base.style.top = `${e.clientY - r.top}px`;
    base.classList.add('on');
  }
});
steer.addEventListener('pointermove', (e) => {
  if (e.pointerId !== steerId) return;
  let dx = e.clientX - ox, dy = e.clientY - oy;
  if (layout.controls === 'stick') {
    const d = Math.hypot(dx, dy);
    if (d > RANGE) { dx = (dx / d) * RANGE; dy = (dy / d) * RANGE; }
    input.x = Math.round((dx / RANGE) * 100) / 100;
    input.y = Math.round((dy / RANGE) * 100) / 100;
    $('#stickKnob').style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    return push();
  }
  // Race: schuift je duim verder dan het bereik, dan schuift het midden mee (meteen terugsturen kan).
  if (dx > RANGE) { ox = e.clientX - RANGE; dx = RANGE; }
  if (dx < -RANGE) { ox = e.clientX + RANGE; dx = -RANGE; }
  const s = Math.round((dx / RANGE) * 100) / 100;
  if (s !== input.x) {
    input.x = s;
    $('#knob').style.transform = `translateX(${s * 100}%)`;
    push();
  }
});
const steerUp = (e) => {
  if (e.pointerId !== steerId) return;
  steerId = null;
  steer.classList.remove('down');
  input.x = 0; input.y = 0;
  $('#knob').style.transform = 'translateX(0)';
  $('#stickKnob').style.transform = 'translate(-50%, -50%)';
  $('#stickBase').classList.remove('on');
  push();
};
steer.addEventListener('pointerup', steerUp);
steer.addEventListener('pointercancel', steerUp);

// GAS en DRIFT: houd vast. Je duim mag van de ene naar de andere knop schuiven zonder los te laten.
const HOLD = { a: $('#aBtn'), b: $('#bBtn') };
const held = new Map(); // pointerId -> 'a' | 'b'
function syncHold() {
  for (const [key, el] of Object.entries(HOLD)) {
    const on = [...held.values()].includes(key);
    el.classList.toggle('down', on);
    input[key] = on ? 1 : 0;
  }
  push();
}
function holdKey(id, key) {
  if (held.get(id) === key) return;
  if (key) {
    held.set(id, key);
    navigator.vibrate?.(8);
    net?.send({ t: 'press', k: key });
  } else held.delete(id);
  syncHold();
}
for (const [key, el] of Object.entries(HOLD)) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); capture(el, e); holdKey(e.pointerId, key); });
  el.addEventListener('pointermove', (e) => {
    if (!held.has(e.pointerId)) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#aBtn, #bBtn');
    if (over && !over.classList.contains('hidden')) holdKey(e.pointerId, over === HOLD.a ? 'a' : 'b');
  });
  const off = (e) => holdKey(e.pointerId, null);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
}

function paintItem(item) {
  const b = $('#cBtn');
  const isItem = layout.c === 'ITEM';
  b.classList.toggle('empty', isItem && !item);
  b.innerHTML = `<span>${esc(item || (isItem ? '·' : layout.c || ''))}</span>`;
}
$('#cBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const el = $('#cBtn');
  if (layout.c === 'ITEM' && el.classList.contains('empty')) return;
  net?.send({ t: 'press', k: 'c' });
  navigator.vibrate?.(30);
  el.classList.add('down');
  setTimeout(() => el.classList.remove('down'), 120);
  if (layout.c === 'ITEM') paintItem(null);
});

// Geen zoom, scroll of tekstselectie tijdens het spelen.
const ctrl = $('#ctrl');
['touchstart', 'touchmove', 'touchend'].forEach((t) => ctrl.addEventListener(t, (e) => {
  if (!e.target.closest('#rotate')) e.preventDefault();
}, { passive: false }));
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());

$('#portraitOk').addEventListener('click', () => document.body.classList.add('portrait-ok'));

// Scherm aanhouden (werkt enkel over https; anders doet het niets).
async function wake() { try { await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
wake();

applyLayout(layout);
paintMe();
paintKartBtn();
if (code && store.name) { me.name = store.name; paintMe(); start(); } else show('setup');
