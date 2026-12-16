// De CPU-vissen. Alleen de host rekent ze door en stuurt ze een paar keer per seconde naar de anderen.
import {
  R, G, FOOD_N, FOOD_M, BOOST_MIN, HAZ_MIN, PROTECT_MS, STALE_MS, CPU_NAMES,
  radius, speedOf, canEat, covers, food, setFood, hash, strHash, diskPoint, spawnPoint, cpuName, HAZARDS,
} from './world.js?v=2';
import { net, queue, hit, markGone, sendCpus, dropKey, removePlayer, clearCe } from './net.js?v=2';
import { serverNow } from '../js/fb.js?v=w2';

const rnd = Math.random;

export function initCpu(c) {
  const h = strHash(c.id);
  c.human = false;
  c.pers ||= {
    greed: 0.6 + hash(h, 1) * 0.8,  // hoe graag hij jaagt
    fear: 0.7 + hash(h, 2) * 0.6,   // hoe snel hij vlucht
    hunt: 0.6 + hash(h, 3) * 0.7,   // interesse in echte spelers
    pace: 0.86 + hash(h, 4) * 0.12, // een tikje trager dan spelers: ze zijn te verslaan
  };
  c.dx ??= 0; c.dy ??= 0; c.think ??= 0; c.boostUntil ??= 0; c.immune ??= 0;
  c.hx ??= 1; c.hy ??= 0; c.vx ??= 0; c.vy ??= 0;
  return c;
}

function spawnCpu(fishes) {
  const used = new Set([...G.cpus.values()].map((c) => c.ni));
  let ni = (rnd() * CPU_NAMES.length) | 0;
  for (let k = 0; k < CPU_NAMES.length && used.has(ni); k++) ni = (ni + 1) % CPU_NAMES.length;
  const u = rnd();
  const m = u < 0.55 ? 8 + rnd() * 16 : u < 0.88 ? 25 + rnd() * 60 : 90 + rnd() * 220;
  const p = spawnPoint(fishes, m);
  const c = initCpu({ id: rnd().toString(36).slice(2, 8), ni, x: p.x, y: p.y, m, b: 0 });
  G.cpus.set(c.id, c);
}

function think(c, fishes, now) {
  const r = radius(c.m), sight = 300 + r * 2.5;
  let fx = 0, fy = 0, threat = Infinity, prey = null, preyScore = 0;
  for (const o of fishes) {
    if (o === c || o.dead) continue;
    const dx = o.x - c.x, dy = o.y - c.y, d = Math.hypot(dx, dy) || 1, ro = radius(o.m);
    if (d - ro - r > sight) continue;
    if (canEat(o, c)) {
      const gap = Math.max(10, d - ro - r);
      fx -= (dx / d) / gap; fy -= (dy / d) / gap;
      threat = Math.min(threat, gap);
    } else if (canEat(c, o) && !o.prot && !(c.ignore === o.id && now < c.ignoreT)) {
      const sc = ((o.m + 5) / (d + 80)) * c.pers.greed * (o.human ? c.pers.hunt : 1);
      if (sc > preyScore) { preyScore = sc; prey = o; }
    }
  }
  let tx = 0, ty = 0, boost = false;
  if (threat < sight * 0.55 * c.pers.fear) {
    tx = fx; ty = fy; c.chase = null;
    boost = threat < 90 && c.m > BOOST_MIN && rnd() < 0.55;
  } else if (prey && preyScore > 0.02) {
    if (c.chase !== prey.id) { c.chase = prey.id; c.chaseT = now; }
    // Na een tijdje geeft hij het op: zo ontsnap je wel eens.
    if (now - c.chaseT > 4000 + c.pers.greed * 2000) { c.ignore = prey.id; c.ignoreT = now + 3500; c.chase = null; }
    const px = prey.x + (prey.vx || 0) * 0.3, py = prey.y + (prey.vy || 0) * 0.3;
    tx = px - c.x; ty = py - c.y;
    boost = Math.hypot(tx, ty) < 150 + r && c.m > 30 && rnd() < 0.22 * c.pers.greed;
  } else {
    // visvoer zoeken, anders wat rondzwemmen
    let bd = (sight * 0.8) ** 2, bx = 0, by = 0, found = false;
    for (let i = 0; i < FOOD_N; i++) {
      const dx = food.x[i] - c.x, dy = food.y[i] - c.y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; bx = dx; by = dy; found = true; }
    }
    for (const d of net.drops.values()) {
      const dx = d.x - c.x, dy = d.y - c.y, d2 = (dx * dx + dy * dy) * 0.6;
      if (d2 < bd) { bd = d2; bx = dx; by = dy; found = true; }
    }
    if (found) { tx = bx; ty = by; } else {
      if (c.wx === undefined || now > c.wT || Math.hypot(c.wx - c.x, c.wy - c.y) < 60) {
        const p = diskPoint(rnd(), rnd(), R - 200); c.wx = p.x; c.wy = p.y; c.wT = now + 6000;
      }
      tx = c.wx - c.x; ty = c.wy - c.y;
    }
  }
  let l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
  // kwallen en zee-egels ontwijken als hij groot genoeg is om gestoken te worden
  if (c.m >= HAZ_MIN * 0.9) {
    for (const h of HAZARDS) {
      const dx = c.x - h.x, dy = c.y - h.y, d = Math.hypot(dx, dy) || 1, gap = d - r - h.r;
      if (gap < 110) { const w = 1.6 * (1 - Math.max(0, gap) / 110); tx += (dx / d) * w; ty += (dy / d) * w; }
    }
  }
  // weg van het glas
  const dc = Math.hypot(c.x, c.y);
  if (dc > R - r - 140) { const w = (dc - (R - r - 140)) / 140; tx -= (c.x / dc) * w * 1.5; ty -= (c.y / dc) * w * 1.5; }
  l = Math.hypot(tx, ty) || 1;
  c.dx = tx / l; c.dy = ty / l;
  if (boost) c.boostUntil = now + 500 + rnd() * 400;
}

function move(c, dt, now) {
  const boosting = now < c.boostUntil && c.m > BOOST_MIN;
  const sp = speedOf(c.m) * c.pers.pace * (boosting ? 1.7 : 1);
  const k = 1 - Math.exp(-dt * 4);
  c.vx += (c.dx * sp - c.vx) * k; c.vy += (c.dy * sp - c.vy) * k;
  c.x += c.vx * dt; c.y += c.vy * dt;
  if (boosting) c.m -= Math.max(0.4, c.m * 0.025) * dt;
  if (c.m > 150) c.m -= c.m * 0.0012 * dt;
  if (c.m > 1200) c.m -= c.m * 0.003 * dt; // CPU's worden geen onverslaanbare walvissen
  c.b = boosting ? 1 : 0;
  clampBowl(c);
  const v = Math.hypot(c.vx, c.vy);
  if (v > 6) { c.hx += (c.vx / v - c.hx) * 0.2; c.hy += (c.vy / v - c.hy) * 0.2; }
}

export function clampBowl(o) {
  const r = radius(o.m), dc = Math.hypot(o.x, o.y), max = R - r * 0.6;
  if (dc > max) {
    const nx = o.x / dc, ny = o.y / dc;
    o.x = nx * max; o.y = ny * max;
    const vn = o.vx * nx + o.vy * ny;
    if (vn > 0) { o.vx -= nx * vn; o.vy -= ny * vn; }
  }
}

// Korrels laten vallen (turbo, gestoken). Iedereen ziet ze en kan ze opeten.
export function spill(x, y, r, total, n) {
  const now = serverNow();
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd() * 0.6, dd = r + 15 + rnd() * 45;
    const d = { x: Math.round(x + Math.cos(a) * dd), y: Math.round(y + Math.sin(a) * dd), m: Math.round((total / n) * 10) / 10, a: now };
    const len = Math.hypot(d.x, d.y);
    if (len > R - 30) { d.x = Math.round(d.x / len * (R - 30)); d.y = Math.round(d.y / len * (R - 30)); }
    if (d.m <= 0) continue;
    const id = dropKey();
    net.drops.set(id, d); queue(`drop/${id}`, d);
  }
}

let nextSpawn = 0, lastSnap = 0, lastClean = 0;

// fishes: CPU's + levende spelers (ook jezelf), met .human en .prot
export function hostStep(dt, now, fishes, humans) {
  const target = Math.max(6, Math.min(14, 14 - humans));
  if (G.cpus.size < target && now > nextSpawn) { spawnCpu(fishes); nextSpawn = now + (G.cpus.size < target / 2 ? 150 : 1200 + rnd() * 2500); }

  for (const c of G.cpus.values()) {
    initCpu(c);
    if (now > c.think) { think(c, fishes, now); c.think = now + 200 + rnd() * 250; }
    move(c, dt, now);
  }

  for (const c of G.cpus.values()) {
    if (c.dead) continue;
    const r = radius(c.m);
    // vissen opeten
    for (const o of fishes) {
      if (o === c || o.dead || o.prot || !canEat(c, o)) continue;
      const d = Math.hypot(o.x - c.x, o.y - c.y);
      if (!covers(c, o, d)) continue;
      c.m += o.m;
      if (o.mine) G.onMyCellEaten?.(o, cpuName(c));       // een stuk van jezelf (jij bent de host)
      else if (o.human) { hit(o.uid, o.cid, cpuName(c)); markGone(o); }
      else G.cpus.delete(o.id);
      o.dead = true;
    }
    // visvoer
    for (let i = 0; i < FOOD_N; i++) {
      const dx = food.x[i] - c.x; if (dx > r || dx < -r) continue;
      const dy = food.y[i] - c.y;
      if (dx * dx + dy * dy < r * r) { const g = food.gen[i] + 1; setFood(i, g); queue(`food/${i}`, g); c.m += FOOD_M; }
    }
    for (const [id, d] of net.drops) {
      if ((d.x - c.x) ** 2 + (d.y - c.y) ** 2 < r * r) { net.drops.delete(id); queue(`drop/${id}`, null); c.m += d.m; }
    }
    // gestoken
    if (c.m >= HAZ_MIN && now > c.immune) {
      for (const h of HAZARDS) {
        if (Math.hypot(h.x - c.x, h.y - c.y) < r + h.r * 0.5) {
          const lost = c.m * 0.3; c.m -= lost; c.immune = now + 2500;
          spill(c.x, c.y, r, lost * 0.6, 4);
          break;
        }
      }
    }
  }

  if (now - lastSnap > 200) {
    lastSnap = now;
    sendCpus([...G.cpus.values()].map((c) => `${c.id},${Math.round(c.x)},${Math.round(c.y)},${c.m.toFixed(1)},${Math.round(c.vx)},${Math.round(c.vy)},${c.ni},${c.b | 0}`).join(';'));
  }
  if (now - lastClean > 2000) {
    lastClean = now;
    const t = serverNow();
    for (const [uid, p] of net.players) if (t - p.a > STALE_MS) { removePlayer(uid); net.players.delete(uid); }
    let n = net.drops.size;
    const old = [...net.drops].sort((a, b) => a[1].a - b[1].a);
    for (const [id, d] of old) {
      if (t - (d.a || 0) > 45000 || n > 160) { net.drops.delete(id); queue(`drop/${id}`, null); n--; }
    }
  }
}

// Een speler heeft een CPU opgegeten (bokaal/ce).
export function hostCpuEaten(id) {
  G.cpus.delete(id);
  clearCe(id);
}
