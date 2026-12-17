// De bokaal over Firebase (Realtime Database). Er is geen server: elke speler schrijft zijn eigen vis,
// en één toestel (de "host", gekozen via bokaal/host) rekent de CPU-vissen door en ruimt op.
// Lukt de verbinding niet, dan speel je solo tegen de CPU's.
//
// bokaal/p/{uid}     je vis: n(aam), c(kleur), x, y, m (zwaartepunt en totaal), k (stukken: "id,x,y,m;…"),
//                    a(ctief, servertijd), s(tart), b(oost), d(ood door …), h/{key} ("stuk|door wie": dit stuk is opgegeten)
// bokaal/host        { u: uid, a: servertijd }: wie de CPU's doorrekent
// bokaal/cpu         de CPU's als één compacte tekst (door de host)
// bokaal/ce/{id}     "deze CPU is opgegeten" (de host haalt hem weg)
// bokaal/food/{i}    generatie van korrel i (de positie volgt daaruit)
// bokaal/drop/{id}   losse korrels (turbo, gestoken door een kwal)
// bokaal/lb/t|s/{naam}  eeuwig leaderboard: langst overleefd (t, seconden) en zwaarste vis (s, gram)
import {
  db, configured, useAuth, ensureAnon, serverNow, ref, set, update, remove, push, onValue, onChildAdded,
  onDisconnect, query, orderByChild,
} from '../js/fb.js?v=w2';
import { onChildChanged, onChildRemoved, limitToLast, runTransaction } from 'https://www.gstatic.com/firebasejs/12.3.0/firebase-database.js';
import { MODE, VIS } from './world.js?v=3';

const B = MODE; // 'bokaal' of 'vis': elk spel zijn eigen data
const r = (p) => ref(db, `${B}/${p}`);
const warn = (e) => console.warn(`${B}:`, e?.message || e);

export const net = {
  uid: 'solo', solo: true,
  players: new Map(),  // andere spelers (uid → staat + interpolatie)
  host: null,
  drops: new Map(),    // id → { x, y, m, a }
  lb: { t: [], s: [] }, lbReady: false,
  best: { t: 0, s: 0 }, // jouw beste scores (voor je naam)
  on: { self() {}, selfGone() {}, cpus() {}, food() {}, pu() {}, ce() {}, lb() {}, feed() {} },
};

export const nameKey = (n) => String(n).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'vis';

export async function connect() {
  if (!configured) return false;
  try {
    useAuth('session'); // elk tabblad is een eigen vis (handig om lokaal te testen)
    net.uid = (await ensureAnon()).uid;
  } catch (e) { warn(e); return false; }
  const ok = await new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    onValue(r('host'), (s) => { net.host = s.val(); finish(true); }, (e) => { warn(e); finish(false); });
    setTimeout(() => finish(false), 9000);
  });
  if (!ok) return false;
  net.solo = false;
  listen();
  return true;
}

function listen() {
  onChildAdded(r('p'), (s) => upsertPlayer(s.key, s.val()));
  onChildChanged(r('p'), (s) => upsertPlayer(s.key, s.val()));
  onChildRemoved(r('p'), (s) => {
    if (s.key === net.uid) net.on.selfGone();
    else net.players.delete(s.key);
  });
  onValue(r('cpu'), (s) => net.on.cpus(s.val() || ''));
  const food = (s) => net.on.food(+s.key, s.val() | 0);
  onChildAdded(r('food'), food);
  onChildChanged(r('food'), food);
  if (VIS) {
    const box = (s) => net.on.pu(+s.key, s.val() | 0);
    onChildAdded(r('pu'), box);
    onChildChanged(r('pu'), box);
  }
  onChildAdded(r('drop'), (s) => { const v = s.val(); if (v && typeof v.x === 'number') net.drops.set(s.key, v); });
  onChildRemoved(r('drop'), (s) => net.drops.delete(s.key));
  onChildAdded(r('ce'), (s) => net.on.ce(s.key, s.val()));
  for (const k of ['t', 's']) {
    onValue(query(r(`lb/${k}`), orderByChild('v'), limitToLast(25)), (s) => {
      const list = [];
      s.forEach((c) => { const v = c.val(); if (v && v.n) list.push({ key: c.key, n: v.n, v: v.v, k: v.k }); });
      net.lb[k] = list.reverse();
      net.lbReady = true;
      net.on.lb();
    }, warn);
  }
}

function upsertPlayer(uid, v) {
  if (!v || typeof v.x !== 'number') return;
  if (uid === net.uid) { net.on.self(v); return; }
  const now = performance.now();
  let p = net.players.get(uid);
  const fresh = !p || p.s !== v.s;
  if (fresh) {
    p = { id: uid, human: true, cells: new Map(), gone: new Map() };
    net.players.set(uid, p);
  }
  const wasDead = !!p.d;
  p.x = +v.x || 0; p.y = +v.y || 0;
  p.e = typeof v.e === 'string' ? v.e.slice(0, 4) : ''; p.n = String(v.n || 'Vis').slice(0, 16); p.c = v.c | 0; p.m = +v.m || 1; p.a = +v.a || 0; p.s = +v.s || 0; p.b = v.b | 0; p.d = v.d || null;
  updateCells(p, typeof v.k === 'string' ? parseCells(v.k) : [{ cid: 0, x: p.x, y: p.y, m: p.m }], now);
  if (fresh && !p.d && serverNow() - p.s < 6000) net.on.feed('join', p);
  if (!wasDead && p.d) net.on.feed('eaten', p);
}

// "3,120,-40,25.5;4,180,-30,25.5" → stukken
function parseCells(str) {
  const out = [];
  for (const part of str.split(';')) {
    const [cid, x, y, m] = part.split(',').map(Number);
    if (Number.isFinite(cid) && Number.isFinite(x) && Number.isFinite(y) && m > 0) out.push({ cid, x, y, m });
    if (out.length >= 16) break;
  }
  return out;
}
function updateCells(p, list, now) {
  const seen = new Set();
  for (const q of list) {
    const until = p.gone.get(q.cid);
    if (until !== undefined) { if (now < until) continue; p.gone.delete(q.cid); } // net opgegeten: even verborgen houden
    seen.add(q.cid);
    let c = p.cells.get(q.cid);
    if (!c) {
      c = { id: `${p.id}:${q.cid}`, uid: p.id, cid: q.cid, owner: p, human: true, x: q.x, y: q.y, tx: q.x, ty: q.y, vx: 0, vy: 0, hx: 1, hy: 0, recv: now };
      p.cells.set(q.cid, c);
    } else {
      const dt = (now - c.recv) / 1000;
      if (dt > 0.03 && dt < 1) { c.vx = (q.x - c.tx) / dt; c.vy = (q.y - c.ty) / dt; } else if (dt >= 1) { c.vx = 0; c.vy = 0; }
      c.tx = q.x; c.ty = q.y; c.recv = now;
    }
    c.m = q.m;
  }
  for (const cid of p.cells.keys()) if (!seen.has(cid)) p.cells.delete(cid);
  // de speler heeft het stuk zelf weggehaald: niet langer verbergen
  for (const cid of p.gone.keys()) if (!list.some((q) => q.cid === cid)) p.gone.delete(cid);
}
// Een stuk van een andere speler is (door ons of een CPU) opgegeten: meteen verbergen.
export function markGone(c) {
  c.dead = true;
  c.owner.gone.set(c.cid, performance.now() + 2500);
  c.owner.cells.delete(c.cid);
}

/* ---------- Schrijven ---------- */
let pending = {};
export const queue = (path, val) => { pending[path] = val; };
export function flush() {
  if (net.solo) { pending = {}; return; }
  const keys = Object.keys(pending);
  if (!keys.length) return;
  const p = pending; pending = {};
  update(ref(db, B), p).catch(warn);
}
export function startSelf(v) { if (!net.solo) set(r(`p/${net.uid}`), v).catch(warn); }
export const cellsStr = (cells) => cells.map((c) => `${c.cid},${Math.round(c.x)},${Math.round(c.y)},${c.m.toFixed(1)}`).join(';');
// e: actieve effecten in de vissenkom (bv. "g" = spookvis), zodat de anderen het zien
export function sendSelf(x, y, m, b, cells, e = '') {
  if (!net.solo) update(r(`p/${net.uid}`), { x: Math.round(x), y: Math.round(y), m: Math.round(m * 10) / 10, k: cellsStr(cells), b: b ? 1 : 0, e, a: serverNow() }).catch(warn);
}
// Je bent opgegeten: de anderen zien even door wie, daarna verdwijnt je vis.
export function markDead(by) { if (!net.solo) update(r(`p/${net.uid}`), { d: String(by).slice(0, 40) }).catch(() => {}); }
export function removeSelf() { if (!net.solo) remove(r(`p/${net.uid}`)).catch(() => {}); }
// Een stuk van een andere speler opgegeten. Apart (niet in de batch): bestaat de vis niet meer, dan faalt dit.
export function hit(uid, cid, by) { if (!net.solo) push(r(`p/${uid}/h`), `${cid}|${String(by).slice(0, 40)}`).catch(() => {}); }
export function clearHits(keys) {
  if (!net.solo && keys.length) update(r(`p/${net.uid}`), Object.fromEntries(keys.map((k) => [`h/${k}`, null]))).catch(() => {});
}
export function removePlayer(uid) { if (!net.solo) remove(r(`p/${uid}`)).catch(() => {}); }
export function eatCpu(id) { if (!net.solo) set(r(`ce/${id}`), net.uid).catch(() => {}); }
export function clearCe(id) { if (!net.solo) remove(r(`ce/${id}`)).catch(() => {}); }
export function sendCpus(str) { if (!net.solo) set(r('cpu'), str).catch(warn); }
export const dropKey = () => (net.solo ? `l${Math.random().toString(36).slice(2, 10)}` : push(r('drop')).key);

/* ---------- Host ---------- */
export const isHost = () => net.solo || (!!net.host && net.host.u === net.uid);
export function hostBeat() {
  if (net.solo || document.hidden) return;
  const now = serverNow(), h = net.host;
  if (h && h.u === net.uid) { set(r('host'), { u: net.uid, a: now }).catch(warn); return; }
  if (!h || now - (+h.a || 0) > 3500) {
    runTransaction(r('host'), (cur) => (!cur || cur.u === net.uid || serverNow() - (+cur.a || 0) > 3500 ? { u: net.uid, a: serverNow() } : undefined))
      .then((res) => { if (res.committed) onDisconnect(r('host')).remove().catch(() => {}); })
      .catch(warn);
  }
}

/* ---------- Leaderboard ---------- */
let bestKey = null, bestStops = [];
// Volgt je beste scores voor deze naam. De promise wacht tot ze geladen zijn (max. 1,5 s).
let bestReady = Promise.resolve();
export function watchBest(name) {
  const key = nameKey(name);
  if (net.solo || key === bestKey) return bestReady;
  bestStops.forEach((f) => f()); bestKey = key; net.best = { t: 0, s: 0 };
  const loaded = { t: false, s: false };
  bestReady = new Promise((resolve) => {
    setTimeout(resolve, 1500);
    bestStops = ['t', 's'].map((k) => onValue(r(`lb/${k}/${key}`), (s) => {
      net.best[k] = +(s.val()?.v) || 0; loaded[k] = true;
      if (loaded.t && loaded.s) resolve();
    }, () => { loaded[k] = true; if (loaded.t && loaded.s) resolve(); }));
  });
  return bestReady;
}
const entries = (name, t, s, kills) => {
  const key = nameKey(name), at = serverNow(), n = String(name).slice(0, 16), out = [];
  t = Math.floor(t); s = Math.round(s);
  if (t > net.best.t && t > 0) out.push([`lb/t/${key}`, { n, v: t, k: kills | 0, at }]);
  if (s > net.best.s && s > 0) out.push([`lb/s/${key}`, { n, v: s, k: kills | 0, at }]);
  return out;
};
export function submitScore(name, t, s, kills) {
  if (net.solo) return;
  for (const [p, v] of entries(name, t, s, kills)) set(r(p), v).catch(warn);
}
// Valt de verbinding weg (gsm dicht, tab gesloten), dan schrijft Firebase zelf de laatste stand weg.
let armed = [];
export function armDisconnectScore(name, t, s, kills) {
  if (net.solo) return;
  for (const [p, v] of entries(name, t, s, kills)) {
    onDisconnect(r(p)).set(v).catch(() => {});
    if (!armed.includes(p)) armed.push(p);
  }
}
export function disarmDisconnectScore() {
  for (const p of armed) onDisconnect(r(p)).cancel().catch(() => {});
  armed = [];
}
