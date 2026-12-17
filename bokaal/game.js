// De Bokaal 🐟 / De Vissenkom 🐠 — een open vissenkom: eet visvoer en kleinere vissen, ontwijk de grote, en overleef zo lang mogelijk.
// spekmetai.tech/bokaal (kantoor) en spekmetai.tech/vis (vrienden, met draaikolken en verrassingsdoosjes).
// Bewust niet in het menu. Werkt op gsm (rechtop) en computer.
import { serverNow } from '../js/fb.js?v=w2';
import {
  R, G, FOOD_N, FOOD_M, START_M, BOOST_MIN, HAZ_MIN, PROTECT_MS, SLEEP_MS, LEAVE_MS, STALE_MS, COLORS,
  MAX_CELLS, SPLIT_MIN, splitMergeMs, blastMergeMs,
  radius, speedOf, canEat, covers, food, setFood, updateHazards, updateFloaters, HAZARDS, spawnPoint,
  cpuName, cpuColor, strHash, fmtTime, fmtMass,
  MODE, VIS, PLACE, PU, PU_N, PU_R, pu, setPu, FX_CODE, FX_ICON, updateWhirls, whirlAt,
} from './world.js?v=3';
import {
  net, connect, startSelf, sendSelf, removeSelf, hit, markGone, markDead, clearHits, cellsStr, eatCpu, queue, flush,
  isHost, hostBeat, watchBest, submitScore, armDisconnectScore, disarmDisconnectScore, nameKey, dropKey,
} from './net.js?v=3';
import { hostStep, hostCpuEaten, initCpu, spill, takeBox } from './sim.js?v=3';
import * as D from './draw.js?v=3';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

const cv = $('#c'), ctx = cv.getContext('2d');
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);
const me = G.me;
const view = { x: 0, y: 0, s: 0.5, l: 0, r: 0, t: 0, b: 0 };
let W = 0, H = 0, dpr = 1;
let screen = 'start';       // start | play | over
let connected = false;
let lbTab = 't';
let shake = 0;
let runBest = { t: 0, s: 0 }; // je record bij de start van deze run
let lastOver = null;

function resize() {
  W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
}
addEventListener('resize', resize);
resize();

/* ---------- Besturing ---------- */
const JOY_R = 56;
const input = { mx: null, my: null, keys: new Set(), joy: null, mouseDown: false, boostBtn: false, shift: false, used: false };
cv.addEventListener('pointerdown', (e) => {
  if (screen !== 'play') return;
  if (e.pointerType === 'mouse') { input.mouseDown = e.button === 0; input.mx = e.clientX; input.my = e.clientY; return; }
  if (!input.joy) {
    input.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }
  e.preventDefault();
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') { input.mx = e.clientX; input.my = e.clientY; return; }
  const j = input.joy;
  if (!j || j.id !== e.pointerId) return;
  j.x = e.clientX; j.y = e.clientY;
  // zwevende joystick: sleep je verder dan de rand, dan schuift het midden mee
  const dx = j.x - j.ox, dy = j.y - j.oy, l = Math.hypot(dx, dy), max = JOY_R * 1.25;
  if (l > max) { j.ox = j.x - (dx / l) * max; j.oy = j.y - (dy / l) * max; }
  if (l > 8) input.used = true;
});
const endPointer = (e) => {
  if (e.pointerType === 'mouse') { input.mouseDown = false; return; }
  if (input.joy && input.joy.id === e.pointerId) input.joy = null;
};
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('contextmenu', (e) => e.preventDefault());
const boostBtn = $('#boost');
boostBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.boostBtn = true; try { boostBtn.setPointerCapture(e.pointerId); } catch {} });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) boostBtn.addEventListener(ev, () => { input.boostBtn = false; });
const splitBtn = $('#split');
splitBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); if (screen === 'play') split(serverNow()); });
const KEYS = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
addEventListener('keydown', (e) => {
  if (screen !== 'play') return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) split(serverNow()); }
  if (e.key === 'Shift') input.shift = true;
  if (KEYS[e.code]) { input.keys.add(KEYS[e.code]); e.preventDefault(); }
});
addEventListener('keyup', (e) => {
  if (e.key === 'Shift') input.shift = false;
  if (KEYS[e.code]) input.keys.delete(KEYS[e.code]);
});
addEventListener('blur', () => { input.keys.clear(); input.shift = false; input.mouseDown = false; input.boostBtn = false; input.joy = null; });

// Waar wil je naartoe? mag = 0..1, (tx, ty) = doelpunt in de wereld waar alle stukken naartoe zwemmen.
function getAim() {
  const j = input.joy;
  let ux = 0, uy = 0, mag = 0;
  if (j) {
    const dx = j.x - j.ox, dy = j.y - j.oy, l = Math.hypot(dx, dy);
    if (l >= 6) { ux = dx / l; uy = dy / l; mag = Math.min(1, l / JOY_R); }
  } else if (input.keys.size) {
    const k = input.keys, x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0), y = (k.has('d') ? 1 : 0) - (k.has('u') ? 1 : 0), l = Math.hypot(x, y);
    if (l) { ux = x / l; uy = y / l; mag = 1; }
  } else if (input.mx !== null && !touch) {
    // de muis: het doel is het punt onder de muis
    const wx = view.x + (input.mx - W / 2) / view.s, wy = view.y + (input.my - H / 2) / view.s;
    const dx = wx - me.x, dy = wy - me.y, l = Math.hypot(dx, dy);
    if (l > 2) { ux = dx / l; uy = dy / l; mag = 1; }
    return { ux, uy, mag, tx: wx, ty: wy };
  }
  const reach = 260 + me.spread;
  return { ux, uy, mag, tx: me.x + ux * reach, ty: me.y + uy * reach };
}
// Effecten uit de verrassingsdoosjes (alleen in de vissenkom).
const fxOn = (k, now = serverNow()) => !!me.fx && me.fx.k === k && now < me.fx.until;
function drunkAim(aim, now) {
  if (!fxOn('dronken', now) || !aim.mag) return aim;
  const a = Math.sin(now / 260) * 1.3 + Math.sin(now / 610) * 0.6, cs = Math.cos(a), sn = Math.sin(a);
  const dx = aim.tx - me.x, dy = aim.ty - me.y;
  return { ...aim, tx: me.x + dx * cs - dy * sn, ty: me.y + dx * sn + dy * cs };
}

/* ---------- Je eigen vis (een of meer stukken) ---------- */
function newCell(x, y, m, extra = {}) {
  const cid = me.nextCid++;
  return Object.assign({
    id: `me:${cid}`, cid, mine: true, human: true, n: me.n, c: me.c, x, y, vx: 0, vy: 0, lx: 0, ly: 0, m,
    hx: me.hx, hy: me.hy, spd: 0, mergeAt: 0, immune: 0,
  }, extra);
}
// Zwaartepunt, totaalgewicht en hoe ver de stukken uiteen liggen.
function updateCentroid() {
  let M = 0, X = 0, Y = 0, big = null;
  for (const c of me.cells) { M += c.m; X += c.x * c.m; Y += c.y * c.m; if (!big || c.m > big.m) big = c; }
  if (!M) return;
  me.m = M; me.x = X / M; me.y = Y / M;
  let spread = 0;
  for (const c of me.cells) spread = Math.max(spread, Math.hypot(c.x - me.x, c.y - me.y) + radius(c.m) - radius(M));
  me.spread = Math.max(0, spread);
  me.hx = big.hx; me.hy = big.hy; me.big = big;
}
function clampCell(c) {
  const r = radius(c.m), dc = Math.hypot(c.x, c.y), max = R - r * 0.6;
  if (dc <= max) return;
  const nx = c.x / dc, ny = c.y / dc;
  c.x = nx * max; c.y = ny * max;
  const vn = c.vx * nx + c.vy * ny; if (vn > 0) { c.vx -= nx * vn; c.vy -= ny * vn; }
  const ln = c.lx * nx + c.ly * ny; if (ln > 0) { c.lx -= nx * ln * 1.6; c.ly -= ny * ln * 1.6; } // zacht terugkaatsen tegen het glas
}

function stepMe(dt, now) {
  updateCentroid();
  const aim = drunkAim(getAim(), now);
  const pepper = fxOn('peper', now);
  me.boosting = pepper || ((input.mouseDown || input.boostBtn || input.shift) && me.m >= BOOST_MIN);
  const ld = Math.exp(-dt * 4.5);
  for (const c of me.cells) {
    let ux = 0, uy = 0, mag = 0;
    if (aim.mag) {
      const dx = aim.tx - c.x, dy = aim.ty - c.y, l = Math.hypot(dx, dy);
      if (l > 1) { ux = dx / l; uy = dy / l; mag = aim.mag * Math.min(1, l / (radius(c.m) + 30)); }
    } else if (me.boosting) { const l = Math.hypot(c.hx, c.hy) || 1; ux = c.hx / l; uy = c.hy / l; mag = 1; }
    const sp = speedOf(c.m) * (me.boosting ? 1.75 : 1);
    const k = 1 - Math.exp(-dt * (mag ? 5 : 1.6)); // loslaten = rustig uitglijden
    c.vx += (ux * mag * sp - c.vx) * k; c.vy += (uy * mag * sp - c.vy) * k;
    c.x += (c.vx + c.lx) * dt; c.y += (c.vy + c.ly) * dt;
    c.lx *= ld; c.ly *= ld; // de zwiep van het splitsen dooft uit
    if (VIS) { const w = whirlAt(c.x, c.y); if (w) { c.x += w.x * dt; c.y += w.y * dt; } }
    clampCell(c);
    const vx = c.vx + c.lx, vy = c.vy + c.ly, v = Math.hypot(vx, vy);
    c.spd = v;
    if (v > 6) { c.hx += (vx / v - c.hx) * 0.25; c.hy += (vy / v - c.hy) * 0.25; const l = Math.hypot(c.hx, c.hy) || 1; c.hx /= l; c.hy /= l; }
    if (c.m > 150) c.m -= c.m * 0.0012 * dt;
  }
  if (me.boosting && !pepper) {
    // turbo kost gewicht; dat valt achter je grootste stuk als visvoer
    const cost = Math.max(0.5, me.m * 0.03) * dt, total = me.m;
    for (const c of me.cells) c.m -= cost * (c.m / total);
    me.dropAcc += cost;
    if (me.dropAcc >= 1 && me.big) {
      const b = me.big, r = radius(b.m);
      const d = { x: Math.round(b.x - b.hx * (r * 1.7 + 8)), y: Math.round(b.y - b.hy * (r * 1.7 + 8)), m: Math.round(me.dropAcc * 7.5) / 10, a: now };
      const id = dropKey(); net.drops.set(id, d); queue(`drop/${id}`, d);
      me.dropAcc = 0;
    }
  }
  ownCells(dt, now);
  updateCentroid();
  me.maxM = Math.max(me.maxM, me.m);
  if (!me.warnedHaz && me.big && me.big.m >= HAZ_MIN) { me.warnedHaz = true; toast('⚠️ Je bent nu groot genoeg om te ontploffen: pas op voor kwallen en zee-egels!'); }
}

// Eigen stukken: voor het samensmelten duwen ze elkaar zacht weg, daarna trekken ze naar elkaar en smelten ze samen.
function ownCells(dt, now) {
  const cs = me.cells;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j];
    if (a.gone || b.gone) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, ra = radius(a.m), rb = radius(b.m);
    const wa = b.m / (a.m + b.m), wb = a.m / (a.m + b.m);
    if (now >= a.mergeAt && now >= b.mergeAt) {
      const big = a.m >= b.m ? a : b, small = big === a ? b : a;
      if (d < Math.max(radius(big.m) - radius(small.m) * 0.3, radius(big.m) * 0.55)) { big.m += small.m; small.gone = true; continue; }
      const pull = Math.min(d * 0.5, (90 + d * 0.8) * dt);
      a.x += (dx / d) * pull * wa; a.y += (dy / d) * pull * wa;
      b.x -= (dx / d) * pull * wb; b.y -= (dy / d) * pull * wb;
    } else {
      const overlap = ra + rb - d;
      if (overlap <= 0) continue;
      if (Math.hypot(a.lx, a.ly) > 150 || Math.hypot(b.lx, b.ly) > 150) continue; // net weggeschoten: even laten vliegen
      const f = overlap * Math.min(1, dt * 12);
      a.x -= (dx / d) * f * wa; a.y -= (dy / d) * f * wa;
      b.x += (dx / d) * f * wb; b.y += (dy / d) * f * wb;
    }
  }
  if (cs.some((c) => c.gone)) me.cells = cs.filter((c) => !c.gone);
}

// Splitsen: elk stuk dat zwaar genoeg is, schiet een helft naar voren (zoals in agar.io).
function split(now) {
  if (!me.alive) return;
  updateCentroid();
  const aim = getAim();
  let did = false;
  for (const c of [...me.cells].sort((a, b) => b.m - a.m)) {
    if (me.cells.length >= MAX_CELLS) break;
    if (c.m < SPLIT_MIN) continue;
    let dx = aim.tx - c.x, dy = aim.ty - c.y, l = Math.hypot(dx, dy);
    if (!aim.mag || l < 1) { dx = c.hx; dy = c.hy; l = Math.hypot(dx, dy) || 1; }
    const ux = dx / l, uy = dy / l, half = c.m / 2, r = radius(half);
    c.m = half;
    const n = newCell(c.x + ux * r, c.y + uy * r, half, { hx: ux, hy: uy, vx: c.vx, vy: c.vy, immune: c.immune });
    const v0 = 640 + r * 7;
    n.lx = ux * v0; n.ly = uy * v0;
    const until = now + splitMergeMs(half);
    c.mergeAt = Math.max(c.mergeAt, until); n.mergeAt = until;
    me.cells.push(n);
    did = true;
  }
  if (did) { buzz(15); updateCentroid(); }
}

// Gestoken door een kwal of zee-egel: het stuk ontploft in kleine visjes, die pas traag weer samensmelten.
function explode(c, now) {
  const free = MAX_CELLS - me.cells.length + 1;
  const r0 = radius(c.m);
  shake = 1; buzz([40, 40, 80]);
  if (free < 2) {
    // geen plaats meer voor extra stukken: dan maar gewicht verliezen
    const lost = c.m * 0.3; c.m -= lost; c.immune = now + 2500;
    spill(c.x, c.y, r0, lost * 0.7, 6);
    float(c.x, c.y - r0, `Au! −${Math.round(lost)} g`, '#ff8fa3');
    return;
  }
  const n = Math.max(2, Math.min(free, Math.floor(c.m / 9)));
  const piece = c.m / n, until = now + blastMergeMs(piece), a0 = Math.random() * Math.PI * 2, r = radius(piece);
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a), v0 = 620 + r * 6;
    const t = k === 0 ? c : newCell(c.x + ux * r0 * 0.4, c.y + uy * r0 * 0.4, piece);
    Object.assign(t, { m: piece, hx: ux, hy: uy, lx: ux * v0, ly: uy * v0, mergeAt: until, immune: now + 2500 });
    if (k) me.cells.push(t);
  }
  burst(c.x, c.y, r0);
  float(c.x, c.y - r0, '💥 Boem!', '#ff8fa3');
}

// Een verrassingsdoosje: pas bij het opeten zie je wat erin zat.
function openBox(i, c, now) {
  const k = takeBox(i), info = PU[k];
  burst(c.x, c.y, radius(c.m) * 0.6);
  buzz(30);
  if (k === 'mega') {
    const add = Math.min(80, me.m * 0.4) * (c.m / me.m);
    c.m += add;
    float(c.x, c.y - radius(c.m), `🍄 +${Math.round(add)} g`, '#fff3b0');
  } else if (k === 'mini') {
    const lost = c.m * 0.3; c.m = Math.max(START_M * 0.75, c.m - lost);
    float(c.x, c.y - radius(c.m), `🐜 −${Math.round(lost)} g`, '#ff8fa3');
  } else {
    me.fx = { k, until: now + info.ms };
    float(c.x, c.y - radius(c.m), info.icon, '#ffffff');
  }
  toast(`${info.icon} ${info.text}`);
}

function eatStuff(now, fishes) {
  const magnet = fxOn('magneet', now) ? 90 : 0, ghost = fxOn('spook', now);
  for (const c of me.cells) {
    const r = radius(c.m) + magnet, r2 = (r + 3) ** 2;
    for (let i = 0; i < FOOD_N; i++) {
      const dx = food.x[i] - c.x; if (dx > r + 3 || dx < -r - 3) continue;
      const dy = food.y[i] - c.y;
      if (dx * dx + dy * dy < r2) { const g = food.gen[i] + 1; setFood(i, g); queue(`food/${i}`, g); c.m += FOOD_M; }
    }
    for (const [id, d] of net.drops) {
      if ((d.x - c.x) ** 2 + (d.y - c.y) ** 2 < r * r) { net.drops.delete(id); queue(`drop/${id}`, null); c.m += d.m; }
    }
    for (let i = 0; i < PU_N; i++) {
      if (Math.hypot(pu.x[i] - c.x, pu.y[i] - c.y) < radius(c.m) + PU_R) openBox(i, c, now);
    }
  }
  if (!me.prot && !ghost) {
    for (const c of me.cells) {
      for (const o of fishes) {
        if (o.mine || o.dead || o.prot || o.ghost || !canEat(c, o)) continue;
        if (!covers(c, o, Math.hypot(o.x - c.x, o.y - c.y))) continue;
        if (o.human) {
          hit(o.uid, o.cid, me.n);
          markGone(o);
          if (!o.owner.cells.size) me.kills++; // het laatste stuk van die speler
        } else {
          o.dead = true;
          G.cpus.delete(o.id);
          if (!isHost()) { eatCpu(o.id); G.eatenCpus.set(o.id, performance.now() + 4000); }
          me.kills++;
        }
        c.m += o.m;
        float(c.x, c.y - radius(c.m), `+${Math.round(o.m)} g`, '#fff3b0');
        buzz(35);
      }
    }
  }
  for (const c of [...me.cells]) {
    if (c.m < HAZ_MIN || now < c.immune || ghost) continue;
    const r = radius(c.m);
    for (const h of HAZARDS) {
      if (Math.hypot(h.x - c.x, h.y - c.y) < r + h.r * 0.5) { explode(c, now); break; }
    }
  }
  updateCentroid();
  me.maxM = Math.max(me.maxM, me.m);
}

const aliveSecs = (now) => Math.max(0, ((me.hiddenAt || now) - me.s) / 1000);

async function startRun(name, color) {
  me.n = name; me.c = color; me.id = net.uid;
  store.set(`${MODE}.name`, name); store.set(`${MODE}.color`, String(color));
  await watchBest(name);
  runBest = { ...net.best };
  const p = spawnPoint(collectFishes(serverNow()).list, START_M);
  Object.assign(me, {
    alive: true, dead: false, x: p.x, y: p.y, hx: 1, hy: 0, m: START_M, spread: 0, s: serverNow(),
    maxM: START_M, kills: 0, dropAcc: 0, hiddenAt: 0, warnedHaz: false, boosting: false, nextCid: 0, fx: null,
  });
  me.cells = [newCell(p.x, p.y, START_M)];
  seenHits.clear();
  updateCentroid();
  startSelf({ n: me.n, c: me.c, x: Math.round(me.x), y: Math.round(me.y), m: START_M, k: cellsStr(me.cells), a: serverNow(), s: me.s, b: 0 });
  view.x = me.x; view.y = me.y;
  input.joy = null; input.used = false;
  setScreen('play');
  hint(touch ? '👆 Sleep om te zwemmen · ✂️ = splitsen · 🚀 = turbo' : '🖱️ Muis = zwemmen · klik = turbo · spatie = splitsen · F = volledig scherm', 7000);
  requestWake();
}

function die(reason, by) {
  if (!me.alive) return;
  me.alive = false; me.dead = true;
  const secs = aliveSecs(serverNow());
  disarmDisconnectScore();
  submitScore(me.n, secs, me.maxM, me.kills);
  if (reason === 'eaten') {
    // de anderen zien nog even door wie je opgegeten werd, daarna verdwijnt je vis
    markDead(by);
    setTimeout(() => { if (!me.alive) removeSelf(); }, 1500);
  } else removeSelf();
  input.joy = null; input.boostBtn = false; input.mouseDown = false; input.shift = false;
  releaseWake();
  buzz(220);
  for (const c of me.cells) burst(c.x, c.y, radius(c.m));
  me.cells = [];
  lastOver = {
    reason, by, secs, maxM: me.maxM, kills: me.kills,
    recT: Math.floor(secs) > runBest.t && runBest.t > 0, recS: Math.round(me.maxM) > runBest.s && runBest.s > 0,
    first: runBest.t === 0,
  };
  setTimeout(() => setScreen('over'), reason === 'eaten' ? 900 : 0);
  screen = 'dead';
}
// Een CPU (bij de host) heeft een stuk van jou opgegeten.
G.onMyCellEaten = (cell, by) => {
  const i = me.cells.indexOf(cell);
  if (i >= 0) { me.cells.splice(i, 1); burst(cell.x, cell.y, radius(cell.m)); }
  if (me.alive && !me.cells.length) die('eaten', by);
};

/* ---------- Netwerk-gebeurtenissen ---------- */
// Je eigen vis in de database: andere spelers (of de host) melden in h/ welke stukken van jou ze opaten.
const seenHits = new Set();
net.on.self = (v) => {
  if (!me.alive || v.s !== me.s) return;
  if (v.d) { die('eaten', v.d); return; }
  if (!v.h) return;
  const keys = Object.keys(v.h);
  let by = '';
  for (const k of keys) {
    if (seenHits.has(k)) continue;
    seenHits.add(k);
    const [cid, ...rest] = String(v.h[k]).split('|');
    const i = me.cells.findIndex((c) => c.cid === +cid);
    if (i >= 0) { const c = me.cells[i]; me.cells.splice(i, 1); burst(c.x, c.y, radius(c.m)); by = rest.join('|'); buzz(60); }
  }
  clearHits(keys);
  if (!me.cells.length) die('eaten', by || 'iemand');
  else updateCentroid();
};
net.on.selfGone = () => { if (me.alive) die(me.hiddenAt ? 'left' : 'gone'); };
net.on.food = (i, g) => { if (i >= 0 && i < FOOD_N && g !== food.gen[i]) setFood(i, g); };
net.on.pu = (i, g) => { if (i >= 0 && i < PU_N && g !== pu.gen[i]) setPu(i, g); };
net.on.ce = (id) => {
  if (isHost()) hostCpuEaten(id);
  else { G.cpus.delete(id); G.eatenCpus.set(id, performance.now() + 4000); }
};
net.on.cpus = (str) => {
  if (isHost()) return;
  const now = performance.now(), seen = new Set();
  for (const part of str.split(';')) {
    if (!part) continue;
    const [id, x, y, m, vx, vy, ni, b, e] = part.split(',');
    if (G.eatenCpus.has(id)) continue;
    seen.add(id);
    let c = G.cpus.get(id);
    if (!c) { c = { id, human: false, x: +x, y: +y, hx: 1, hy: 0 }; G.cpus.set(id, c); }
    c.tx = +x; c.ty = +y; c.m = +m; c.vx = +vx; c.vy = +vy; c.ni = +ni; c.b = +b; c.e = e || ''; c.ghost = c.e.includes('g'); c.recv = now; c.dead = false;
  }
  for (const id of G.cpus.keys()) if (!seen.has(id)) G.cpus.delete(id);
};
net.on.lb = () => { if (screen === 'start' || screen === 'over') renderLb(); };
net.on.feed = (kind, p) => {
  if (kind === 'join') toast(`🐠 ${p.n} zwemt ${PLACE.the} in`);
  else if (kind === 'eaten') toast(p.d === me.n && me.alive ? `😋 Je at ${p.n} op!` : `😵 ${p.n} werd opgegeten door ${p.d}`);
};

/* ---------- Spelwereld per frame ---------- */
function smooth(o, dt, ts, sleeping = false) {
  if (o.tx === undefined) return;
  const lag = sleeping ? 0 : Math.min(0.25, (ts - o.recv) / 1000);
  const px = o.tx + (o.vx || 0) * lag, py = o.ty + (o.vy || 0) * lag;
  if (Math.abs(px - o.x) + Math.abs(py - o.y) > 400) { o.x = px; o.y = py; }
  const k = 1 - Math.exp(-dt * 10);
  o.x += (px - o.x) * k; o.y += (py - o.y) * k;
  const v = sleeping ? 0 : Math.hypot(o.vx || 0, o.vy || 0);
  o.spd = v;
  if (v > 8) { o.hx += (o.vx / v - o.hx) * 0.15; o.hy += (o.vy / v - o.hy) * 0.15; }
}

// Alle stukken in de kom (CPU's, stukken van andere spelers, je eigen stukken) + de levende spelers.
function collectFishes(now) {
  const list = [], players = [];
  let humans = 0;
  for (const c of G.cpus.values()) { if (c.dead) continue; c.prot = false; list.push(c); }
  for (const p of net.players.values()) {
    if (p.d || now - p.a > STALE_MS || !p.cells.size) continue;
    p.prot = now - p.s < PROTECT_MS; p.sleep = now - p.a > SLEEP_MS;
    const ghost = !!p.e?.includes('g');
    for (const c of p.cells.values()) { c.n = p.n; c.c = p.c; c.prot = p.prot; c.sleep = p.sleep; c.b = p.b; c.e = p.e; c.ghost = ghost; list.push(c); }
    players.push(p); humans++;
  }
  if (me.alive) {
    me.prot = now - me.s < PROTECT_MS;
    const ghost = fxOn('spook', now), e = me.fx && now < me.fx.until ? FX_CODE[me.fx.k] || '' : '';
    for (const c of me.cells) { c.prot = me.prot; c.n = me.n; c.c = me.c; c.ghost = ghost; c.e = e; list.push(c); }
    humans++;
  }
  return { list, humans, players };
}

let last = performance.now(), lastSend = 0, lastFlush = 0, lastHud = 0, lastArm = 0, wasHost = false;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000)); last = ts;
  const now = serverNow();
  updateHazards(now);
  if (VIS) updateWhirls(now);
  const host = isHost();
  if (host && !wasHost) for (const c of G.cpus.values()) initCpu(c);
  wasHost = host;
  for (const p of net.players.values()) { const sl = now - p.a > SLEEP_MS; for (const c of p.cells.values()) smooth(c, dt, ts, sl); }
  if (!host) for (const c of G.cpus.values()) smooth(c, dt, ts);
  for (const [id, until] of G.eatenCpus) if (ts > until) G.eatenCpus.delete(id);

  if (me.alive) stepMe(dt, now);
  let { list, humans, players } = collectFishes(now);
  if (host) { hostStep(dt, now, list, humans); ({ list, humans, players } = collectFishes(now)); }
  if (me.alive) eatStuff(now, list);
  updateFloaters(now, dt, list);
  updateBubbles(dt, list);

  if (me.alive && !document.hidden && ts - lastSend > 110) { lastSend = ts; sendSelf(me.x, me.y, me.m, me.boosting, me.cells, me.fx && now < me.fx.until ? FX_CODE[me.fx.k] || '' : ''); }
  if (ts - lastFlush > 120) { lastFlush = ts; flush(); }
  if (me.alive && ts - lastArm > 4000) { lastArm = ts; armDisconnectScore(me.n, aliveSecs(now), me.maxM, me.kills); }

  camera(dt, list);
  render(ts, now, list);
  if (ts - lastHud > 250) { lastHud = ts; hud(now, list, players); }
}

function camera(dt, list) {
  let tx = 0, ty = 0, vis = 1150;
  if (me.alive || screen === 'dead' || screen === 'over') { tx = me.x; ty = me.y; vis = me.alive ? 540 + radius(me.m) * 4.6 + me.spread * 1.3 : 900; }
  else {
    // toeschouwer: volg de grootste vis
    let big = null;
    for (const f of list) if (!big || f.m > big.m) big = f;
    if (big) { tx = big.x * 0.6; ty = big.y * 0.6; }
  }
  const want = Math.sqrt(W * H) / vis;
  view.s += (want - view.s) * (1 - Math.exp(-dt * 2));
  const k = 1 - Math.exp(-dt * (me.alive ? 9 : 0.8));
  view.x += (tx - view.x) * k; view.y += (ty - view.y) * k;
  view.l = view.x - W / 2 / view.s; view.r = view.x + W / 2 / view.s;
  view.t = view.y - H / 2 / view.s; view.b = view.y + H / 2 / view.s;
}

/* ---------- Bubbels en tekstjes ---------- */
function updateBubbles(dt, list) {
  const B = G.bubbles;
  while (B.length < 26) {
    B.push({ x: view.l + Math.random() * (view.r - view.l), y: view.t + Math.random() * (view.b - view.t), r: 2 + Math.random() * 5, life: 3 + Math.random() * 5, t: 0, w: Math.random() * 6 });
  }
  for (const f of list) {
    if (!(f.mine ? me.boosting : f.b) || Math.random() > 0.5) continue;
    const r = radius(f.m), l = Math.hypot(f.hx, f.hy) || 1;
    if (B.length < 140) B.push({ x: f.x - (f.hx / l) * r * 1.5 + (Math.random() - 0.5) * r * 0.6, y: f.y - (f.hy / l) * r * 1.5 + (Math.random() - 0.5) * r * 0.6, r: 2 + Math.random() * 3, life: 0.9, t: 0, w: Math.random() * 6 });
  }
  for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i];
    b.t += dt; b.y -= (14 + b.r * 5) * dt; b.x += Math.sin(b.t * 3 + b.w) * 10 * dt;
    if (b.t > b.life) B.splice(i, 1);
  }
}
function burst(x, y, r) {
  for (let k = 0; k < 24; k++) G.bubbles.push({ x: x + (Math.random() - 0.5) * r * 2, y: y + (Math.random() - 0.5) * r * 2, r: 2 + Math.random() * 6, life: 1 + Math.random(), t: 0, w: Math.random() * 6 });
}
function float(x, y, text, col) { G.floats.push({ x, y, text, col, t: 0 }); }
function buzz(p) { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p); } catch {} }

/* ---------- Tekenen ---------- */
function render(ts, now, list) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#08304a'); bg.addColorStop(1, '#041a2a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  let sx = 0, sy = 0;
  if (shake > 0) { sx = (Math.random() - 0.5) * 14 * shake; sy = (Math.random() - 0.5) * 14 * shake; shake = Math.max(0, shake - 0.05); }
  const s = view.s;
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - view.x * s + sx), dpr * (H / 2 - view.y * s + sy));
  D.drawBowl(ctx, view, now);
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.clip();
  const warn = me.alive && !!me.big && me.big.m >= HAZ_MIN;
  if (VIS) D.drawWhirls(ctx, view, now);
  D.drawFood(ctx, view);
  D.drawDrops(ctx, view, net.drops, ts);
  if (VIS) D.drawBoxes(ctx, view, ts);
  D.drawUrchins(ctx, view, ts, warn);
  D.drawFloaters(ctx, view);
  const fish = list.slice().sort((a, b) => a.m - b.m);
  for (const f of fish) {
    const r = radius(f.m);
    if (f.x < view.l - r * 2 || f.x > view.r + r * 2 || f.y < view.t - r * 2 || f.y > view.b + r * 2) continue;
    let alpha = 1;
    if (f.prot) alpha = 0.45 + 0.35 * Math.abs(Math.sin(ts / 140));
    else if (f.ghost) alpha = 0.28 + 0.1 * Math.sin(ts / 200);
    else if (f.sleep) alpha = 0.6;
    if (f.e?.includes('m')) D.drawMagnet(ctx, f.x, f.y, r + 90, ts);
    const ci = f.human ? f.c : cpuColor(f);
    D.drawFish(ctx, f.x, f.y, r, f.hx, f.hy, ci, ts, strHash(f.id) % 100, f.spd || 0, alpha);
  }
  // de naam staat op het grootste stuk van elke speler (en op stukken die groot genoeg zijn)
  const biggest = new Map();
  const who = (f) => (f.mine ? 'me' : f.human ? f.uid : `cpu${f.ni}`); // CPU-stukken: zelfde naam
  for (const f of fish) { const k = who(f); if (!biggest.has(k) || f.m > biggest.get(k).m) biggest.set(k, f); }
  for (const f of fish) {
    const r = radius(f.m);
    if (f.x < view.l - r * 2 || f.x > view.r + r * 2 || f.y < view.t - r * 2 || f.y > view.b + r * 2) continue;
    if (biggest.get(who(f)) !== f && r * s < 40) continue;
    const size = Math.max(12 / s, r * 0.36);
    const name = f.human ? f.n : cpuName(f);
    const icons = (f.e ? [...f.e].map((k) => FX_ICON[k] || '').join('') : '') + (f.sleep ? '💤' : '');
    D.drawLabel(ctx, name + (icons ? ` ${icons}` : ''), f.x, f.y + r * 0.95 + size * 0.75, size, f.ghost ? 0.5 : f.mine ? 1 : 0.92);
  }
  D.drawJellies(ctx, view, now, warn);
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.2;
  for (const b of G.bubbles) {
    const a = Math.min(1, (b.life - b.t) * 2) * 0.8;
    ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = G.floats.length - 1; i >= 0; i--) {
    const f = G.floats[i]; f.t += 1 / 60;
    if (f.t > 1.3) { G.floats.splice(i, 1); continue; }
    ctx.save(); ctx.globalAlpha = Math.min(1, (1.3 - f.t) * 2);
    ctx.font = `700 ${18 / s}px Fredoka, Nunito, sans-serif`; ctx.textAlign = 'center';
    ctx.lineWidth = 4 / s; ctx.strokeStyle = 'rgba(6,30,50,.8)'; ctx.strokeText(f.text, f.x, f.y - f.t * 50);
    ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, f.y - f.t * 50);
    ctx.restore();
  }
  ctx.restore();
  D.drawRim(ctx);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (screen === 'play') {
    minimap();
    const j = input.joy;
    if (j) {
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(j.ox, j.oy, JOY_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const dx = j.x - j.ox, dy = j.y - j.oy, l = Math.hypot(dx, dy), c = Math.min(l, JOY_R) / (l || 1);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath(); ctx.arc(j.ox + dx * c, j.oy + dy * c, 24, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function minimap() {
  const mr = touch ? 38 : 54;
  const cx = touch ? 12 + mr : 18 + mr;
  const cy = touch ? 58 + mr + safeTop() : H - 18 - mr;
  ctx.fillStyle = 'rgba(8,50,80,.55)'; ctx.strokeStyle = 'rgba(200,240,255,.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, mr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const k = mr / R;
  for (const p of net.players.values()) {
    if (p.d || !p.cells.size) continue;
    ctx.fillStyle = COLORS[p.c % COLORS.length][0];
    ctx.beginPath(); ctx.arc(cx + p.x * k, cy + p.y * k, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  if (me.alive) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0b3d5c'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx + me.x * k, cy + me.y * k, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}
let _safeTop = null;
function safeTop() {
  if (_safeTop === null) _safeTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0;
  return _safeTop;
}

/* ---------- HUD ---------- */
const topBox = $('#top');
let topOpen = !(touch && innerWidth < 700);
topBox.classList.toggle('open', topOpen);
$('#topHead').addEventListener('click', () => { topOpen = !topOpen; topBox.classList.toggle('open', topOpen); lastHud = 0; });

function hud(now, list, players = []) {
  if (screen === 'play') {
    const fxLeft = me.fx ? Math.ceil((me.fx.until - now) / 1000) : 0;
    $('#hMass').textContent = `⚖️ ${fmtMass(me.m)}${me.cells.length > 1 ? ` · ${me.cells.length}×` : ''}${fxLeft > 0 ? ` · ${PU[me.fx.k].icon} ${fxLeft}s` : ''}`;
    $('#hTime').textContent = `⏱️ ${fmtTime(aliveSecs(now))}`;
    boostBtn.classList.toggle('off', me.m < BOOST_MIN);
    boostBtn.classList.toggle('on', !!me.boosting);
    splitBtn.classList.toggle('off', me.cells.length >= MAX_CELLS || !me.cells.some((c) => c.m >= SPLIT_MIN));
    // de top 5 telt per vis (alle stukken van een speler samen)
    // CPU-stukken met dezelfde naam tellen samen
    const cpuM = new Map();
    for (const c of G.cpus.values()) if (!c.dead) cpuM.set(cpuName(c), (cpuM.get(cpuName(c)) || 0) + c.m);
    const all = [...cpuM].map(([n, m]) => ({ n, m }));
    for (const p of players) { let m = 0; for (const c of p.cells.values()) m += c.m; all.push({ n: p.n, m }); }
    const mine = { n: me.n, m: me.m, me: true };
    if (me.alive) all.push(mine);
    all.sort((a, b) => b.m - a.m);
    const rank = all.indexOf(mine) + 1;
    $('#topHead').textContent = topOpen ? `🏆 Nu in ${PLACE.the} · ${all.length} vissen` : `🏆 ${rank}e / ${all.length}`;
    let rows = all.slice(0, 5).map((f, i) => `<li class="${f.me ? 'me' : ''}"><span>${i + 1}. ${esc(f.n)}</span><b>${fmtMass(f.m)}</b></li>`).join('');
    if (rank > 5) rows += `<li class="me"><span>${rank}. ${esc(me.n)}</span><b>${fmtMass(me.m)}</b></li>`;
    $('#topList').innerHTML = rows;
  }
  if (screen === 'start') {
    const el = $('#live');
    if (el) {
      const others = [...net.players.values()].filter((p) => !p.d && p.cells.size && now - p.a < STALE_MS).length;
      el.textContent = !connected ? `Even verbinden met ${PLACE.the}…`
        : net.solo ? '📴 Geen verbinding: je speelt solo tegen de CPU’s (zonder leaderboard).'
        : others === 0 ? '🫧 Alleen de CPU-vissen zwemmen nu rond. Zwem jij erin?'
        : `🐠 Er ${others === 1 ? 'zwemt' : 'zwemmen'} nu ${others} ${others === 1 ? 'mens' : 'mensen'} in ${PLACE.the}`;
    }
  }
}

function toast(text) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = text;
  box.prepend(el);
  while (box.children.length > 3) box.lastChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3200);
}
let hintT = 0;
function hint(text, ms) {
  const el = $('#hint');
  el.textContent = text; el.classList.add('show');
  clearTimeout(hintT); hintT = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------- Schermen ---------- */
const scr = $('#screen');
const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
let pickColor = +(store.get(`${MODE}.color`) ?? Math.floor(Math.random() * COLORS.length)) % COLORS.length;

function setScreen(s) {
  screen = s;
  document.body.classList.toggle('playing', s === 'play');
  if (s === 'play') { scr.innerHTML = ''; scr.hidden = true; return; }
  scr.hidden = false;
  if (s === 'start') renderStart();
  if (s === 'over') renderOver();
}

function swatches() {
  return `<div class="swatches" role="radiogroup" aria-label="Kleur van je vis">${COLORS.map((c, i) =>
    `<button type="button" class="sw${i === pickColor ? ' on' : ''}" data-c="${i}" style="--c:${c[0]};--d:${c[1]}" aria-label="Kleur ${i + 1}"></button>`).join('')}</div>`;
}

function renderStart() {
  const name = me.n || store.get(`${MODE}.name`) || '';
  scr.innerHTML = `<div class="card start">
    <div class="logo" aria-hidden="true">${PLACE.logo}</div>
    <h1>${PLACE.name}</h1>
    <p class="sub">Eet visvoer en kleinere visjes, ontwijk de grote vissen. Hoe lang overleef jij?</p>
    <form id="f" autocomplete="off">
      <input id="name" maxlength="16" placeholder="Jouw naam" value="${esc(name)}" autocapitalize="words" enterkeyhint="go" spellcheck="false">
      ${swatches()}
      <button class="go" type="submit" id="go" ${connected ? '' : 'disabled'}>${connected ? 'Zwem erin! 🐠' : 'Even verbinden…'}</button>
    </form>
    <p class="live" id="live"></p>
    <div id="lb"></div>
    <details class="how"><summary>Hoe speel je?</summary><ul>
      <li>📱 <b>Gsm:</b> sleep met je vinger over het scherm om te zwemmen. Tik ✂️ om te splitsen, hou 🚀 ingedrukt voor turbo.</li>
      <li>💻 <b>Computer:</b> de vis zwemt naar je muis. Spatie is splitsen, de muisknop ingedrukt houden is turbo (pijltjes en WASD werken ook). F zet het volledig scherm aan of uit.</li>
      <li>✂️ <b>Splitsen</b> schiet de helft van je vis naar voren: zo vang je soms een snellere vis. Na een tijdje smelten de stukken weer samen.</li>
      <li>🍤 Eet visvoer en vissen die duidelijk kleiner zijn dan jij. Grote vissen zwemmen trager.</li>
      <li>🚀 Turbo kost een beetje gewicht: dat valt achter je als visvoer.</li>
      <li>🪼 Zwem je vanaf ${HAZ_MIN} g tegen een kwal of zee-egel, dan ontplof je in kleine visjes: dan ben je even een makkelijke prooi. Kleine visjes kunnen er veilig bij schuilen.</li>
      ${VIS ? `<li>🌀 <b>Draaikolken</b> draaien je rond en trekken je naar binnen. Handig om te ontsnappen, of net niet.</li>
      <li>🎁 <b>Verrassingsdoosjes:</b> eet ze op en ontdek wat erin zit. Peper (gratis turbo), spook (niemand kan je opeten),
        magneet, een megapaddenstoel… of je wordt dronken of krimpt.</li>
      <li>🦆 Badeendjes, strandballen, slippers en pizza drijven rond: duw ze opzij.</li>`
      : '<li>💻 Laptops, schermen, muizen en toetsenborden drijven gewoon rond: duw ze opzij.</li>'}
      <li>⏱️ Op het leaderboard telt hoe lang je overleeft, en hoe zwaar je ooit werd.</li>
    </ul></details>
  </div>`;
  renderLb();
  hud(serverNow(), []);
  const input = $('#name');
  if (!touch && !name) input.focus();
  input.addEventListener('input', () => { input.classList.remove('bad'); if (connected) watchBest(cleanName(input.value) || 'vis'); });
  $('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = cleanName(input.value);
    if (!n) { input.classList.add('bad'); input.focus(); return; }
    if (!connected) return;
    input.blur();
    startRun(n, pickColor);
  });
}

function renderOver() {
  const o = lastOver || {};
  const title = o.reason === 'eaten' ? `Opgegeten door ${esc(o.by)}!`
    : o.reason === 'left' ? 'Je vis is weggezwommen'
    : `Je vis is uit ${PLACE.the} verdwenen`;
  const sub = o.reason === 'left' ? 'Je was meer dan 10 seconden weg uit het spel.' : o.reason === 'gone' ? 'De verbinding viel even weg.' : '';
  const recs = [o.recT && '🏅 Nieuw persoonlijk record: langst overleefd!', o.recS && '🐋 Nieuw persoonlijk record: zwaarste vis!'].filter(Boolean);
  scr.innerHTML = `<div class="card over">
    <div class="logo" aria-hidden="true">${o.reason === 'eaten' ? '😵' : '💤'}</div>
    <h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}
    <div class="stats3">
      <div><b>${fmtTime(o.secs)}</b><span>overleefd</span></div>
      <div><b>${fmtMass(o.maxM || 0)}</b><span>zwaarst</span></div>
      <div><b>${o.kills || 0}</b><span>vissen gegeten</span></div>
    </div>
    ${recs.map((r) => `<p class="rec">${r}</p>`).join('')}
    <p class="rank" id="rank"></p>
    <button class="go" id="again">Opnieuw zwemmen 🐠</button>
    <button class="link" id="rename">Andere naam of kleur</button>
    <div id="lb"></div>
  </div>`;
  renderLb();
  $('#again').addEventListener('click', () => startRun(me.n, me.c));
  $('#rename').addEventListener('click', () => setScreen('start'));
  if (!touch) $('#again').focus();
}

function renderLb() {
  const box = $('#lb');
  if (!box) return;
  if (net.solo) { box.innerHTML = connected ? '<div class="lb"><p class="empty">Leaderboard niet bereikbaar.</p></div>' : ''; return; }
  const list = net.lb[lbTab] || [];
  const mine = nameKey(me.n || cleanName($('#name')?.value) || '');
  const medal = ['🥇', '🥈', '🥉'];
  const rows = list.slice(0, 20).map((e, i) => `<li class="${e.key === mine ? 'me' : ''}"><span class="rk">${medal[i] || i + 1}</span><span class="nm">${esc(e.n)}</span><span class="vl">${lbTab === 't' ? fmtTime(e.v) : fmtMass(e.v)}</span></li>`).join('');
  box.innerHTML = `<div class="lb">
    <div class="tabs" role="tablist">
      <button type="button" data-tab="t" class="${lbTab === 't' ? 'on' : ''}">⏱️ Langst overleefd</button>
      <button type="button" data-tab="s" class="${lbTab === 's' ? 'on' : ''}">🐋 Zwaarste vis</button>
    </div>
    <ol>${rows || `<li class="empty">${net.lbReady ? 'Nog niemand… word jij de eerste?' : 'Laden…'}</li>`}</ol>
  </div>`;
  const rk = $('#rank');
  if (rk && me.n) {
    const it = net.lb.t.findIndex((e) => e.key === mine), is = net.lb.s.findIndex((e) => e.key === mine);
    const bits = [it >= 0 && `${it + 1}e in langst overleefd`, is >= 0 && `${is + 1}e in zwaarste vis`].filter(Boolean);
    rk.textContent = bits.length ? `🏆 Je staat ${bits.join(' en ')}` : '';
  }
}
scr.addEventListener('click', (e) => {
  const sw = e.target.closest('.sw');
  if (sw) { pickColor = +sw.dataset.c; scr.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', b === sw)); return; }
  const tab = e.target.closest('[data-tab]');
  if (tab) { lbTab = tab.dataset.tab; renderLb(); }
});
addEventListener('keydown', (e) => {
  if (screen === 'over' && e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') startRun(me.n, me.c);
  // F: volledig scherm aan of uit (niet terwijl je je naam typt)
  if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) {
    e.preventDefault();
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
});

/* ---------- Weg uit het spel (gsm vergrendeld, ander tabblad) ---------- */
// Je vis blijft nog even liggen (en kan opgegeten worden). Ben je binnen 10 seconden terug, dan speel je verder.
function onHide() {
  if (!me.alive || me.hiddenAt) return;
  me.hiddenAt = serverNow();
  submitScore(me.n, aliveSecs(me.hiddenAt), me.maxM, me.kills);
  flush();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { onHide(); return; }
  if (me.alive && me.hiddenAt) {
    if (serverNow() - me.hiddenAt > LEAVE_MS) die('left');
    else { me.hiddenAt = 0; last = performance.now(); }
  }
  requestWake();
});
addEventListener('pagehide', onHide);

let wake = null;
async function requestWake() {
  try {
    if (me.alive && !document.hidden && 'wakeLock' in navigator && !wake) {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => { wake = null; });
    }
  } catch { wake = null; }
}
function releaseWake() { try { wake?.release(); } catch {} wake = null; }

/* ---------- Start ---------- */
setScreen('start');
requestAnimationFrame((t) => { last = t; frame(t); });
connect().then((ok) => {
  connected = true;
  me.id = net.uid;
  $('#hSolo').hidden = !net.solo;
  const name = cleanName($('#name')?.value || store.get(`${MODE}.name`) || '');
  if (name) watchBest(name);
  if (screen === 'start') {
    const go = $('#go');
    if (go) { go.disabled = false; go.textContent = 'Zwem erin! 🐠'; }
    renderLb();
  }
  if (!net.solo) { hostBeat(); setInterval(hostBeat, 1000); }
});
