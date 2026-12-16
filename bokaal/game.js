// De Bokaal 🐟 — een open vissenkom: eet visvoer en kleinere vissen, ontwijk de grote, en overleef zo lang mogelijk.
// spekmetai.tech/bokaal (bewust niet in het menu). Werkt op gsm (rechtop) en computer.
import { serverNow } from '../js/fb.js?v=w2';
import {
  R, G, FOOD_N, FOOD_M, START_M, BOOST_MIN, HAZ_MIN, PROTECT_MS, SLEEP_MS, LEAVE_MS, STALE_MS, COLORS,
  radius, speedOf, canEat, covers, food, setFood, updateHazards, updateFloaters, HAZARDS, spawnPoint,
  cpuName, cpuColor, strHash, fmtTime, fmtMass,
} from './world.js';
import {
  net, connect, startSelf, sendSelf, removeSelf, kill, eatCpu, queue, flush, isHost, hostBeat, watchBest,
  submitScore, armDisconnectScore, disarmDisconnectScore, nameKey, dropKey,
} from './net.js';
import { hostStep, hostCpuEaten, initCpu, clampBowl, spill } from './sim.js';
import * as D from './draw.js';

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
const input = { mx: null, my: null, keys: new Set(), joy: null, mouseDown: false, boostBtn: false, space: false, used: false };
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
const KEYS = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
addEventListener('keydown', (e) => {
  if (screen !== 'play') return;
  if (e.code === 'Space') { input.space = true; e.preventDefault(); }
  if (KEYS[e.code]) { input.keys.add(KEYS[e.code]); e.preventDefault(); }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') input.space = false;
  if (KEYS[e.code]) input.keys.delete(KEYS[e.code]);
});
addEventListener('blur', () => { input.keys.clear(); input.space = false; input.mouseDown = false; input.boostBtn = false; input.joy = null; });

function getDir() {
  const j = input.joy;
  if (j) {
    const dx = j.x - j.ox, dy = j.y - j.oy, l = Math.hypot(dx, dy);
    if (l < 6) return { x: 0, y: 0 };
    const mag = Math.min(1, l / JOY_R);
    return { x: (dx / l) * mag, y: (dy / l) * mag };
  }
  if (input.keys.size) {
    const k = input.keys, x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0), y = (k.has('d') ? 1 : 0) - (k.has('u') ? 1 : 0), l = Math.hypot(x, y);
    return l ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  }
  if (input.mx !== null && !touch) {
    const sx = (me.x - view.x) * view.s + W / 2, sy = (me.y - view.y) * view.s + H / 2;
    const dx = input.mx - sx, dy = input.my - sy, l = Math.hypot(dx, dy), rs = radius(me.m) * view.s;
    if (l < rs * 0.4) return { x: 0, y: 0 };
    const mag = Math.min(1, (l - rs * 0.4) / (rs + 90));
    return { x: (dx / l) * mag, y: (dy / l) * mag };
  }
  return { x: 0, y: 0 };
}

/* ---------- Je eigen vis ---------- */
function stepMe(dt, now) {
  let dir = getDir();
  const moving = dir.x || dir.y;
  me.boosting = (input.space || input.mouseDown || input.boostBtn) && me.m >= BOOST_MIN;
  if (me.boosting && !moving) dir = { x: me.hx, y: me.hy };
  const sp = speedOf(me.m) * (me.boosting ? 1.75 : 1);
  const k = 1 - Math.exp(-dt * (moving || me.boosting ? 5 : 1.6)); // loslaten = rustig uitglijden
  me.vx += (dir.x * sp - me.vx) * k; me.vy += (dir.y * sp - me.vy) * k;
  me.x += me.vx * dt; me.y += me.vy * dt;
  clampBowl(me);
  const v = Math.hypot(me.vx, me.vy);
  me.spd = v;
  if (v > 6) { me.hx += (me.vx / v - me.hx) * 0.25; me.hy += (me.vy / v - me.hy) * 0.25; }
  if (me.boosting) {
    // turbo kost gewicht; dat valt achter je als visvoer
    const cost = Math.max(0.5, me.m * 0.03) * dt;
    me.m -= cost; me.dropAcc += cost;
    if (me.dropAcc >= 1) {
      const r = radius(me.m), l = Math.hypot(me.hx, me.hy) || 1;
      const d = { x: Math.round(me.x - (me.hx / l) * (r * 1.7 + 8)), y: Math.round(me.y - (me.hy / l) * (r * 1.7 + 8)), m: Math.round(me.dropAcc * 7.5) / 10, a: now };
      const id = dropKey(); net.drops.set(id, d); queue(`drop/${id}`, d);
      me.dropAcc = 0;
    }
  }
  if (me.m > 150) me.m -= me.m * 0.0012 * dt;
  me.maxM = Math.max(me.maxM, me.m);
  if (!me.warnedHaz && me.m >= HAZ_MIN) { me.warnedHaz = true; toast('⚠️ Je bent nu groot genoeg om gestoken te worden: pas op voor kwallen en zee-egels!'); }
}

function eatStuff(now, fishes) {
  const r = radius(me.m), r2 = (r + 3) ** 2;
  for (let i = 0; i < FOOD_N; i++) {
    const dx = food.x[i] - me.x; if (dx > r + 3 || dx < -r - 3) continue;
    const dy = food.y[i] - me.y;
    if (dx * dx + dy * dy < r2) { const g = food.gen[i] + 1; setFood(i, g); queue(`food/${i}`, g); me.m += FOOD_M; }
  }
  for (const [id, d] of net.drops) {
    if ((d.x - me.x) ** 2 + (d.y - me.y) ** 2 < r * r) { net.drops.delete(id); queue(`drop/${id}`, null); me.m += d.m; }
  }
  if (!me.prot) {
    for (const o of fishes) {
      if (o === me || o.dead || o.prot || !canEat(me, o)) continue;
      if (!covers(me, o, Math.hypot(o.x - me.x, o.y - me.y))) continue;
      o.dead = true;
      if (o.human) { kill(o.id, me.n); o.d = me.n; }
      else {
        G.cpus.delete(o.id);
        if (!isHost()) { eatCpu(o.id); G.eatenCpus.set(o.id, performance.now() + 4000); }
      }
      me.m += o.m; me.kills++;
      float(me.x, me.y - r, `+${Math.round(o.m)} g`, '#fff3b0');
      buzz(35);
    }
  }
  if (me.m >= HAZ_MIN && now > me.immune) {
    for (const h of HAZARDS) {
      if (Math.hypot(h.x - me.x, h.y - me.y) < r + h.r * 0.5) {
        const lost = me.m * 0.3;
        me.m -= lost; me.immune = now + 2500; shake = 1;
        spill(me.x, me.y, r, lost * 0.7, 6);
        float(me.x, me.y - r, `Au! −${Math.round(lost)} g`, '#ff8fa3');
        buzz([40, 40, 60]);
        break;
      }
    }
  }
  me.maxM = Math.max(me.maxM, me.m);
}

const aliveSecs = (now) => Math.max(0, ((me.hiddenAt || now) - me.s) / 1000);

async function startRun(name, color) {
  me.n = name; me.c = color; me.id = net.uid;
  store.set('bokaal.name', name); store.set('bokaal.color', String(color));
  await watchBest(name);
  runBest = { ...net.best };
  const p = spawnPoint(collectFishes(serverNow()).list, START_M);
  Object.assign(me, {
    alive: true, dead: false, x: p.x, y: p.y, vx: 0, vy: 0, hx: 1, hy: 0, spd: 0, m: START_M, s: serverNow(),
    maxM: START_M, kills: 0, immune: 0, dropAcc: 0, hiddenAt: 0, warnedHaz: false, boosting: false,
  });
  startSelf({ n: me.n, c: me.c, x: Math.round(me.x), y: Math.round(me.y), m: START_M, a: serverNow(), s: me.s, b: 0 });
  view.x = me.x; view.y = me.y;
  input.joy = null; input.used = false;
  setScreen('play');
  hint(touch ? '👆 Sleep met je vinger om te zwemmen · 🚀 = turbo' : '🖱️ Muis = zwemmen · spatie of klik = turbo', 6000);
  requestWake();
}

function die(reason, by) {
  if (!me.alive) return;
  me.alive = false; me.dead = true;
  const secs = aliveSecs(serverNow());
  disarmDisconnectScore();
  submitScore(me.n, secs, me.maxM, me.kills);
  removeSelf();
  input.joy = null; input.boostBtn = false; input.mouseDown = false; input.space = false;
  releaseWake();
  buzz(220);
  burst(me.x, me.y, radius(me.m));
  lastOver = {
    reason, by, secs, maxM: me.maxM, kills: me.kills,
    recT: Math.floor(secs) > runBest.t && runBest.t > 0, recS: Math.round(me.maxM) > runBest.s && runBest.s > 0,
    first: runBest.t === 0,
  };
  setTimeout(() => setScreen('over'), reason === 'eaten' ? 900 : 0);
  screen = 'dead';
}
G.onMeEaten = (by) => die('eaten', by);

/* ---------- Netwerk-gebeurtenissen ---------- */
net.on.self = (v) => { if (me.alive && v.s === me.s && v.d) die('eaten', v.d); };
net.on.selfGone = () => { if (me.alive) die(me.hiddenAt ? 'left' : 'gone'); };
net.on.food = (i, g) => { if (i >= 0 && i < FOOD_N && g !== food.gen[i]) setFood(i, g); };
net.on.ce = (id) => {
  if (isHost()) hostCpuEaten(id);
  else { G.cpus.delete(id); G.eatenCpus.set(id, performance.now() + 4000); }
};
net.on.cpus = (str) => {
  if (isHost()) return;
  const now = performance.now(), seen = new Set();
  for (const part of str.split(';')) {
    if (!part) continue;
    const [id, x, y, m, vx, vy, ni, b] = part.split(',');
    if (G.eatenCpus.has(id)) continue;
    seen.add(id);
    let c = G.cpus.get(id);
    if (!c) { c = { id, human: false, x: +x, y: +y, hx: 1, hy: 0 }; G.cpus.set(id, c); }
    c.tx = +x; c.ty = +y; c.m = +m; c.vx = +vx; c.vy = +vy; c.ni = +ni; c.b = +b; c.recv = now; c.dead = false;
  }
  for (const id of G.cpus.keys()) if (!seen.has(id)) G.cpus.delete(id);
};
net.on.lb = () => { if (screen === 'start' || screen === 'over') renderLb(); };
net.on.feed = (kind, p) => {
  if (kind === 'join') toast(`🐠 ${p.n} zwemt de bokaal in`);
  else if (kind === 'eaten') toast(p.d === me.n && me.alive ? `😋 Je at ${p.n} op!` : `😵 ${p.n} werd opgegeten door ${p.d}`);
};

/* ---------- Spelwereld per frame ---------- */
function smooth(o, dt, ts, now) {
  if (o.tx === undefined) return;
  const sleeping = o.human && now - o.a > SLEEP_MS;
  o.sleep = sleeping;
  const lag = sleeping ? 0 : Math.min(0.25, (ts - o.recv) / 1000);
  const px = o.tx + (o.vx || 0) * lag, py = o.ty + (o.vy || 0) * lag;
  if (Math.abs(px - o.x) + Math.abs(py - o.y) > 400) { o.x = px; o.y = py; }
  const k = 1 - Math.exp(-dt * 10);
  o.x += (px - o.x) * k; o.y += (py - o.y) * k;
  const v = sleeping ? 0 : Math.hypot(o.vx || 0, o.vy || 0);
  o.spd = v;
  if (v > 8) { o.hx += (o.vx / v - o.hx) * 0.15; o.hy += (o.vy / v - o.hy) * 0.15; }
}

function collectFishes(now) {
  const list = [];
  let humans = 0;
  for (const c of G.cpus.values()) { if (c.dead) continue; c.prot = false; list.push(c); }
  for (const p of net.players.values()) {
    if (p.d || p.dead || now - p.a > STALE_MS) continue;
    p.prot = now - p.s < PROTECT_MS;
    list.push(p); humans++;
  }
  if (me.alive) { me.prot = now - me.s < PROTECT_MS; list.push(me); humans++; }
  return { list, humans };
}

let last = performance.now(), lastSend = 0, lastFlush = 0, lastHud = 0, lastArm = 0, wasHost = false;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000)); last = ts;
  const now = serverNow();
  updateHazards(now);
  const host = isHost();
  if (host && !wasHost) for (const c of G.cpus.values()) initCpu(c);
  wasHost = host;
  for (const p of net.players.values()) smooth(p, dt, ts, now);
  if (!host) for (const c of G.cpus.values()) smooth(c, dt, ts, now);
  for (const [id, until] of G.eatenCpus) if (ts > until) G.eatenCpus.delete(id);

  if (me.alive) stepMe(dt, now);
  let { list, humans } = collectFishes(now);
  if (host) { hostStep(dt, now, list, humans); ({ list, humans } = collectFishes(now)); }
  if (me.alive) eatStuff(now, list);
  updateFloaters(now, dt, list);
  updateBubbles(dt, list);

  if (me.alive && !document.hidden && ts - lastSend > 110) { lastSend = ts; sendSelf(me.x, me.y, me.m, me.boosting); }
  if (ts - lastFlush > 120) { lastFlush = ts; flush(); }
  if (me.alive && ts - lastArm > 4000) { lastArm = ts; armDisconnectScore(me.n, aliveSecs(now), me.maxM, me.kills); }

  camera(dt, list);
  render(ts, now, list);
  if (ts - lastHud > 250) { lastHud = ts; hud(now, list, humans); }
}

function camera(dt, list) {
  let tx = 0, ty = 0, vis = 1150;
  if (me.alive || screen === 'dead' || screen === 'over') { tx = me.x; ty = me.y; vis = me.alive ? 540 + radius(me.m) * 5 : 900; }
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
    if (!(f === me ? me.boosting : f.b) || Math.random() > 0.5) continue;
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
  const warn = me.alive && me.m >= HAZ_MIN;
  D.drawFood(ctx, view);
  D.drawDrops(ctx, view, net.drops, ts);
  D.drawUrchins(ctx, view, ts, warn);
  D.drawFloaters(ctx, view);
  const fish = list.slice().sort((a, b) => a.m - b.m);
  for (const f of fish) {
    const r = radius(f.m);
    if (f.x < view.l - r * 2 || f.x > view.r + r * 2 || f.y < view.t - r * 2 || f.y > view.b + r * 2) continue;
    let alpha = 1;
    if (f.prot) alpha = 0.45 + 0.35 * Math.abs(Math.sin(ts / 140));
    else if (f.sleep) alpha = 0.6;
    const ci = f.human ? f.c : cpuColor(f);
    D.drawFish(ctx, f.x, f.y, r, f.hx, f.hy, ci, ts, strHash(f.id) % 100, f.spd || 0, alpha);
  }
  for (const f of fish) {
    const r = radius(f.m);
    if (f.x < view.l - r * 2 || f.x > view.r + r * 2 || f.y < view.t - r * 2 || f.y > view.b + r * 2) continue;
    const size = Math.max(12 / s, r * 0.36);
    const name = f === me ? me.n : f.human ? f.n : cpuName(f);
    D.drawLabel(ctx, name + (f.sleep ? ' 💤' : ''), f.x, f.y + r * 0.95 + size * 0.75, size, f === me ? 1 : 0.92);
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
    minimap(list);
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

function minimap(list) {
  const mr = touch ? 38 : 54;
  const cx = touch ? 12 + mr : 18 + mr;
  const cy = touch ? 58 + mr + safeTop() : H - 18 - mr;
  ctx.fillStyle = 'rgba(8,50,80,.55)'; ctx.strokeStyle = 'rgba(200,240,255,.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, mr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const k = mr / R;
  for (const f of list) {
    if (!f.human || f === me) continue;
    ctx.fillStyle = COLORS[f.c % COLORS.length][0];
    ctx.beginPath(); ctx.arc(cx + f.x * k, cy + f.y * k, 2.5, 0, Math.PI * 2); ctx.fill();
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

function hud(now, list, humans) {
  if (screen === 'play') {
    $('#hMass').textContent = `⚖️ ${fmtMass(me.m)}`;
    $('#hTime').textContent = `⏱️ ${fmtTime(aliveSecs(now))}`;
    boostBtn.classList.toggle('off', me.m < BOOST_MIN);
    boostBtn.classList.toggle('on', !!me.boosting);
    const all = list.filter((f) => !f.dead).sort((a, b) => b.m - a.m);
    const rank = all.indexOf(me) + 1;
    $('#topHead').textContent = topOpen ? `🏆 Nu in de bokaal · ${all.length} vissen` : `🏆 ${rank}e / ${all.length}`;
    const nm = (f) => (f === me ? me.n : f.human ? f.n : cpuName(f));
    let rows = all.slice(0, 5).map((f, i) => `<li class="${f === me ? 'me' : ''}"><span>${i + 1}. ${esc(nm(f))}</span><b>${fmtMass(f.m)}</b></li>`).join('');
    if (rank > 5) rows += `<li class="me"><span>${rank}. ${esc(me.n)}</span><b>${fmtMass(me.m)}</b></li>`;
    $('#topList').innerHTML = rows;
  }
  if (screen === 'start') {
    const el = $('#live');
    if (el) {
      const others = [...net.players.values()].filter((p) => !p.d && now - p.a < STALE_MS).length;
      el.textContent = !connected ? 'Even verbinden met de bokaal…'
        : net.solo ? '📴 Geen verbinding: je speelt solo tegen de CPU’s (zonder leaderboard).'
        : others === 0 ? '🫧 Alleen de CPU-vissen zwemmen nu rond. Zwem jij erin?'
        : `🐠 Er ${others === 1 ? 'zwemt' : 'zwemmen'} nu ${others} ${others === 1 ? 'mens' : 'mensen'} in de bokaal`;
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
let pickColor = +(store.get('bokaal.color') ?? Math.floor(Math.random() * COLORS.length)) % COLORS.length;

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
  const name = me.n || store.get('bokaal.name') || '';
  scr.innerHTML = `<div class="card start">
    <div class="logo" aria-hidden="true">🐟</div>
    <h1>De Bokaal</h1>
    <p class="sub">Eet visvoer en kleinere visjes, ontwijk de grote vissen. Hoe lang overleef jij?</p>
    <form id="f" autocomplete="off">
      <input id="name" maxlength="16" placeholder="Jouw naam" value="${esc(name)}" autocapitalize="words" enterkeyhint="go" spellcheck="false">
      ${swatches()}
      <button class="go" type="submit" id="go" ${connected ? '' : 'disabled'}>${connected ? 'Zwem erin! 🐠' : 'Even verbinden…'}</button>
    </form>
    <p class="live" id="live"></p>
    <div id="lb"></div>
    <details class="how"><summary>Hoe speel je?</summary><ul>
      <li>📱 <b>Gsm:</b> sleep met je vinger over het scherm om te zwemmen, hou 🚀 ingedrukt voor turbo.</li>
      <li>💻 <b>Computer:</b> de vis zwemt naar je muis. Spatie of klikken is turbo (pijltjes en WASD werken ook).</li>
      <li>🍤 Eet visvoer en vissen die duidelijk kleiner zijn dan jij. Grote vissen zwemmen trager.</li>
      <li>🚀 Turbo kost een beetje gewicht: dat valt achter je als visvoer.</li>
      <li>🪼 Kwallen en zee-egels steken vissen vanaf ${HAZ_MIN} g. Kleine visjes kunnen er veilig bij schuilen.</li>
      <li>💻 Laptops, schermen, muizen en toetsenborden drijven gewoon rond: duw ze opzij.</li>
      <li>⏱️ Op het leaderboard telt hoe lang je overleeft, en hoe zwaar je ooit werd.</li>
    </ul></details>
  </div>`;
  renderLb();
  hud(serverNow(), [], 0);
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
    : 'Je vis is uit de bokaal verdwenen';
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
  const name = cleanName($('#name')?.value || store.get('bokaal.name') || '');
  if (name) watchBest(name);
  if (screen === 'start') {
    const go = $('#go');
    if (go) { go.disabled = false; go.textContent = 'Zwem erin! 🐠'; }
    renderLb();
  }
  if (!net.solo) { hostBeat(); setInterval(hostBeat, 1000); }
});
