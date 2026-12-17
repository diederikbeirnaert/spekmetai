// De CPU-vissen. Alleen de host rekent ze door en stuurt ze een paar keer per seconde naar de anderen.
// Ze gebruiken dezelfde trucs als spelers: splitsen om te vangen, turbo, schuilen bij kwallen,
// en soms letten ze niet op en ontploffen ze. Een gesplitste CPU is een "familie" van stukken (zelfde fam)
// die na een tijdje weer samensmelten.
import {
  R, G, FOOD_N, FOOD_M, BOOST_MIN, HAZ_MIN, STALE_MS, CPU_NAMES, SPLIT_MIN, splitMergeMs, blastMergeMs,
  VIS, PU_N, PU_R, PU, pu, setPu, puKind, FX_CODE, whirlAt, WHIRLS,
  radius, speedOf, canEat, covers, food, setFood, hash, strHash, diskPoint, spawnPoint, cpuName, HAZARDS,
} from './world.js?v=3';
import { net, queue, hit, markGone, sendCpus, dropKey, removePlayer, clearCe } from './net.js?v=3';
import { serverNow } from '../js/fb.js?v=w2';

const rnd = Math.random;
const CPU_CELLS = 8;  // zoveel stukken mag één CPU hebben (na een ontploffing)
const SPLIT_CELLS = 4; // splitsen om te jagen: tot zoveel stukken
// Alle stukken van één CPU delen dezelfde familie (de id van het eerste stuk, ook als dat al opgegeten is).
const famOf = (c) => c.fam || c.id;
// Hoe ver een helft vliegt bij het splitsen (ongeveer, met de uitdovende zwiep).
const splitReach = (half) => (640 + radius(half) * 7) / 4.5 * 0.8 + radius(half);

export function initCpu(c) {
  const h = strHash(famOf(c));
  c.human = false;
  c.pers ||= {
    greed: 0.75 + hash(h, 1) * 0.8,  // hoe graag hij jaagt
    fear: 0.8 + hash(h, 2) * 0.6,    // hoe snel hij vlucht
    hunt: 0.8 + hash(h, 3) * 0.7,    // interesse in echte spelers
    pace: 0.93 + hash(h, 4) * 0.07,  // net iets trager dan spelers: ze blijven te verslaan
    care: 0.4 + hash(h, 5) * 0.6,    // hoe goed hij op kwallen en zee-egels let
    split: 0.35 + hash(h, 6) * 0.65, // hoe graag hij splitst om te vangen
    skill: 0.55 + hash(h, 7) * 0.45, // hoe goed hij vooruit mikt
  };
  c.dx ??= 0; c.dy ??= 0; c.think ??= 0; c.boostUntil ??= 0; c.immune ??= 0; c.mergeAt ??= 0; c.distracted ??= 0;
  c.hx ??= 1; c.hy ??= 0; c.vx ??= 0; c.vy ??= 0; c.lx ??= 0; c.ly ??= 0; c.splitT ??= 0;
  return c;
}
const newId = () => rnd().toString(36).slice(2, 8);

function spawnCpu(fishes) {
  const used = new Set([...G.cpus.values()].map((c) => c.ni));
  let ni = (rnd() * CPU_NAMES.length) | 0;
  for (let k = 0; k < CPU_NAMES.length && used.has(ni); k++) ni = (ni + 1) % CPU_NAMES.length;
  const u = rnd();
  const m = u < 0.5 ? 8 + rnd() * 18 : u < 0.85 ? 28 + rnd() * 70 : 100 + rnd() * 240;
  const p = spawnPoint(fishes, m);
  const c = initCpu({ id: newId(), ni, x: p.x, y: p.y, m, b: 0 });
  G.cpus.set(c.id, c);
}

// Is dit een los stuk (na splitsen of ontploffen)? Dat is makkelijke prooi.
const isPiece = (o, fams) => (o.mine ? G.me.cells.length > 1 : o.owner ? o.owner.cells.size > 1 : (fams.get(famOf(o)) || 1) > 1);
const fxOn = (c, k, now) => !!c.fx && c.fx.k === k && now < c.fx.until;

function think(c, fishes, now, fams) {
  const r = radius(c.m), sight = 320 + r * 2.6, fam = famOf(c), ghost = fxOn(c, 'spook', now);
  let fx = 0, fy = 0, threat = Infinity, threatM = 0, prey = null, preyScore = 0, preyD = 0, sib = null, sibD = Infinity;
  for (const o of fishes) {
    if (o === c || o.dead) continue;
    const dx = o.x - c.x, dy = o.y - c.y, d = Math.hypot(dx, dy) || 1, ro = radius(o.m);
    if (!o.human && famOf(o) === fam) { if (d < sibD) { sibD = d; sib = o; } continue; }
    if (o.ghost || d - ro - r > sight) continue;
    // gevaarlijk: hij kan ons opeten, of door te splitsen bij ons geraken
    const canSplitOnUs = o.m / 2 >= c.m * 1.25 && o.m >= SPLIT_MIN;
    if (!ghost && (canEat(o, c) || canSplitOnUs)) {
      let gap = Math.max(10, d - ro - r);
      if (canSplitOnUs) gap = Math.max(10, gap - splitReach(o.m / 2) * 0.6);
      fx -= (dx / d) / gap; fy -= (dy / d) / gap;
      if (gap < threat) { threat = gap; threatM = o.m; }
    } else if (!ghost && canEat(c, o) && !o.prot && !(c.ignore === (o.owner?.id || o.id) && now < c.ignoreT)) {
      const sc = ((o.m + 5) / (d + 80)) * c.pers.greed * (o.human ? c.pers.hunt : 1) * (isPiece(o, fams) ? 1.6 : 1);
      if (sc > preyScore) { preyScore = sc; prey = o; preyD = d; }
    }
  }
  let tx = 0, ty = 0, boost = false, chasing = false;
  c.splitDir = null;
  if (threat < sight * 0.55 * c.pers.fear) {
    tx = fx; ty = fy; c.chase = null;
    boost = threat < 150 && c.m > BOOST_MIN && rnd() < 0.7;
    // klein visje: schuilen bij een kwal of zee-egel, daar durft de grote niet komen
    if (c.m < HAZ_MIN && threatM >= HAZ_MIN) {
      let best = null, bd = 520;
      for (const h of HAZARDS) { const d = Math.hypot(h.x - c.x, h.y - c.y); if (d < bd) { bd = d; best = h; } }
      if (best) { const l = Math.hypot(tx, ty) || 1; tx = tx / l + (best.x - c.x) / bd * 0.9; ty = ty / l + (best.y - c.y) / bd * 0.9; }
    }
  } else if (sib && now > c.mergeAt && !(prey && preyD < 140 + r)) {
    // eigen stukken weer opzoeken om samen te smelten (tenzij er een prooi vlak voor de neus zwemt)
    tx = sib.x - c.x; ty = sib.y - c.y;
  } else if (prey && preyScore > 0.015) {
    chasing = true;
    const pid = prey.owner?.id || prey.id;
    if (c.chase !== pid) { c.chase = pid; c.chaseT = now; }
    // Na een tijdje geeft hij het op: zo ontsnap je wel eens.
    if (now - c.chaseT > 5500 + c.pers.greed * 3500) { c.ignore = pid; c.ignoreT = now + 3000; c.chase = null; }
    // vooruit mikken: waar zal de prooi zijn als we er zijn?
    const lead = Math.min(0.9, preyD / Math.max(60, speedOf(c.m))) * c.pers.skill;
    tx = prey.x + (prey.vx || 0) * lead - c.x; ty = prey.y + (prey.vy || 0) * lead - c.y;
    const gap = Math.hypot(tx, ty) - r;
    boost = gap < 260 && c.m > 30 && rnd() < 0.4 * c.pers.greed;
    // splitsen om te vangen, zoals in agar.io
    const half = c.m / 2;
    if (c.m >= SPLIT_MIN && half >= prey.m * 1.25 && prey.m >= Math.max(6, c.m * 0.12) && now > c.splitT
      && (fams.get(fam) || 1) < SPLIT_CELLS && gap < splitReach(half) && gap > r * 0.5 && rnd() < 0.35 * c.pers.split) {
      // niet als er een grotere vis vlakbij is die de helften kan opeten
      let risky = false;
      for (const o of fishes) {
        if (o === c || o.dead || o.ghost || (!o.human && famOf(o) === fam)) continue;
        if (o.m >= half * 1.25 && Math.hypot(o.x - c.x, o.y - c.y) < 380) { risky = true; break; }
      }
      if (!risky) { const l = Math.hypot(tx, ty) || 1; c.splitDir = { x: tx / l, y: ty / l }; c.splitT = now + 6000 + rnd() * 6000; }
    }
  } else {
    // visvoer, losse korrels en verrassingsdoosjes zoeken, anders wat rondzwemmen
    let bd = (sight * 0.8) ** 2, bx = 0, by = 0, found = false;
    for (let i = 0; i < FOOD_N; i++) {
      const dx = food.x[i] - c.x, dy = food.y[i] - c.y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; bx = dx; by = dy; found = true; }
    }
    for (const d of net.drops.values()) {
      const dx = d.x - c.x, dy = d.y - c.y, d2 = (dx * dx + dy * dy) * 0.5;
      if (d2 < bd) { bd = d2; bx = dx; by = dy; found = true; }
    }
    for (let i = 0; i < PU_N; i++) {
      const dx = pu.x[i] - c.x, dy = pu.y[i] - c.y, d2 = (dx * dx + dy * dy) * 0.2;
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
  // Kwallen en zee-egels ontwijken als hij groot genoeg is om te ontploffen. Niet elke vis let even goed op,
  // en tijdens een achtervolging of als hij even afgeleid is, ziet hij ze soms niet.
  if (now > c.distracted && rnd() < 0.008 * (1.3 - c.pers.care)) c.distracted = now + 1200 + rnd() * 1500;
  if (c.m >= HAZ_MIN * 0.9 && !ghost && now > c.distracted) {
    const care = c.pers.care * (chasing ? 0.65 : 1), reach = 70 + 90 * care;
    for (const h of HAZARDS) {
      const dx = c.x - h.x, dy = c.y - h.y, d = Math.hypot(dx, dy) || 1, gap = d - r - h.r;
      if (gap < reach) { const w = 2.3 * care * (1 - Math.max(0, gap) / reach); tx += (dx / d) * w; ty += (dy / d) * w; }
    }
  }
  // grote vissen blijven uit de draaikolken: die sleuren je zo tegen een kwal
  if (c.m >= HAZ_MIN * 0.9 && !ghost) for (const w of WHIRLS) {
    const dx = c.x - w.x, dy = c.y - w.y, d = Math.hypot(dx, dy) || 1, gap = d - w.r - r;
    if (gap < 80) { const k = 1.4 * c.pers.care * Math.min(1, (80 - gap) / 120); tx += (dx / d) * k; ty += (dy / d) * k; }
  }
  // weg van het glas
  const dc = Math.hypot(c.x, c.y);
  if (dc > R - r - 140) { const w = (dc - (R - r - 140)) / 140; tx -= (c.x / dc) * w * 1.5; ty -= (c.y / dc) * w * 1.5; }
  // dronken: alle kanten op
  if (fxOn(c, 'dronken', now)) {
    const a = Math.sin(now / 260 + c.x * 0.01) * 1.4, cs = Math.cos(a), sn = Math.sin(a);
    [tx, ty] = [tx * cs - ty * sn, tx * sn + ty * cs];
  }
  l = Math.hypot(tx, ty) || 1;
  c.dx = tx / l; c.dy = ty / l;
  if (boost) c.boostUntil = now + 500 + rnd() * 500;
}

function move(c, dt, now) {
  const pepper = fxOn(c, 'peper', now);
  const boosting = pepper || (now < c.boostUntil && c.m > BOOST_MIN);
  const sp = speedOf(c.m) * c.pers.pace * (boosting ? 1.7 : 1);
  const k = 1 - Math.exp(-dt * 4);
  c.vx += (c.dx * sp - c.vx) * k; c.vy += (c.dy * sp - c.vy) * k;
  c.x += (c.vx + c.lx) * dt; c.y += (c.vy + c.ly) * dt;
  const ld = Math.exp(-dt * 4.5); c.lx *= ld; c.ly *= ld; // de zwiep van het splitsen dooft uit
  if (VIS) { const w = whirlAt(c.x, c.y); if (w) { c.x += w.x * dt; c.y += w.y * dt; } }
  if (boosting && !pepper) c.m -= Math.max(0.4, c.m * 0.025) * dt;
  if (c.m > 150) c.m -= c.m * 0.0012 * dt;
  if (c.m > 1200) c.m -= c.m * 0.003 * dt; // CPU's worden geen onverslaanbare walvissen
  c.b = boosting ? 1 : 0;
  clampBowl(c);
  const vx = c.vx + c.lx, vy = c.vy + c.ly, v = Math.hypot(vx, vy);
  if (v > 6) { c.hx += (vx / v - c.hx) * 0.2; c.hy += (vy / v - c.hy) * 0.2; }
}

export function clampBowl(o) {
  const r = radius(o.m), dc = Math.hypot(o.x, o.y), max = R - r * 0.6;
  if (dc > max) {
    const nx = o.x / dc, ny = o.y / dc;
    o.x = nx * max; o.y = ny * max;
    const vn = o.vx * nx + o.vy * ny;
    if (vn > 0) { o.vx -= nx * vn; o.vy -= ny * vn; }
    const ln = (o.lx || 0) * nx + (o.ly || 0) * ny;
    if (ln > 0) { o.lx -= nx * ln * 1.6; o.ly -= ny * ln * 1.6; }
  }
}

// Een nieuw stuk van dezelfde CPU (zelfde naam, kleur en karakter).
function piece(c, x, y, m, extra) {
  const n = initCpu({ id: newId(), ni: c.ni, fam: famOf(c), pers: c.pers, x, y, m, b: 0, vx: c.vx, vy: c.vy, ...extra });
  G.cpus.set(n.id, n);
  return n;
}
function cpuSplit(c, dir, now) {
  const half = c.m / 2, r = radius(half), v0 = 640 + r * 7, until = now + splitMergeMs(half);
  c.m = half; c.mergeAt = Math.max(c.mergeAt, until);
  piece(c, c.x + dir.x * r, c.y + dir.y * r, half, { lx: dir.x * v0, ly: dir.y * v0, hx: dir.x, hy: dir.y, mergeAt: until, chase: c.chase, chaseT: c.chaseT });
}
function cpuExplode(c, now, fams) {
  const r0 = radius(c.m), free = CPU_CELLS - (fams.get(famOf(c)) || 1) + 1;
  if (free < 2) {
    const lost = c.m * 0.3; c.m -= lost; c.immune = now + 2500;
    spill(c.x, c.y, r0, lost * 0.6, 4);
    return;
  }
  const n = Math.max(2, Math.min(free, 6, Math.floor(c.m / 14)));
  const m = c.m / n, r = radius(m), until = now + blastMergeMs(m), a0 = rnd() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a), v0 = 620 + r * 6;
    const set = { m, lx: ux * v0, ly: uy * v0, hx: ux, hy: uy, mergeAt: until, immune: now + 2500 };
    if (k === 0) Object.assign(c, set);
    else piece(c, c.x + ux * r0 * 0.4, c.y + uy * r0 * 0.4, m, set);
  }
  fams.set(famOf(c), (fams.get(famOf(c)) || 1) + n - 1);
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

// Een verrassingsdoosje opgepikt (door een CPU of door jezelf). Geeft terug wat erin zat.
export function takeBox(i) {
  const kind = puKind(i), g = pu.gen[i] + 1;
  setPu(i, g); queue(`pu/${i}`, g);
  return kind;
}

let nextSpawn = 0, lastSnap = 0, lastClean = 0;

// fishes: CPU's + alle stukken van spelers (ook jezelf), met .human, .prot en .ghost
export function hostStep(dt, now, fishes, humans) {
  const fams = new Map();
  for (const c of G.cpus.values()) fams.set(famOf(c), (fams.get(famOf(c)) || 0) + 1);
  const target = Math.max(7, Math.min(15, 15 - humans));
  if (fams.size < target && now > nextSpawn) { spawnCpu(fishes); nextSpawn = now + (fams.size < target / 2 ? 150 : 1000 + rnd() * 2000); }

  for (const c of [...G.cpus.values()]) {
    initCpu(c);
    c.ghost = fxOn(c, 'spook', now);
    c.e = c.fx && now < c.fx.until ? FX_CODE[c.fx.k] || '' : '';
    if (now > c.think) {
      think(c, fishes, now, fams);
      c.think = now + 110 + rnd() * 150;
      if (c.splitDir) { cpuSplit(c, c.splitDir, now); fams.set(famOf(c), (fams.get(famOf(c)) || 1) + 1); c.splitDir = null; }
    }
    move(c, dt, now);
  }

  // stukken van dezelfde CPU: eerst uit elkaar duwen, na de wachttijd samensmelten
  const list = [...G.cpus.values()];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.dead || b.dead || famOf(a) !== famOf(b)) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, ra = radius(a.m), rb = radius(b.m);
    const wa = b.m / (a.m + b.m);
    if (now > a.mergeAt && now > b.mergeAt) {
      const big = a.m >= b.m ? a : b, small = big === a ? b : a;
      if (d < Math.max(radius(big.m) - radius(small.m) * 0.3, radius(big.m) * 0.55)) {
        big.m += small.m; small.dead = true; G.cpus.delete(small.id);
        big.fam ??= famOf(small); // de familie blijft dezelfde, ook als het eerste stuk opgaat
        continue;
      }
      if (d < (ra + rb) * 2.5) {
        const pull = Math.min(d * 0.5, (90 + d * 0.8) * dt);
        a.x += (dx / d) * pull * wa; a.y += (dy / d) * pull * wa;
        b.x -= (dx / d) * pull * (1 - wa); b.y -= (dy / d) * pull * (1 - wa);
      }
    } else {
      const overlap = ra + rb - d;
      if (overlap <= 0 || Math.hypot(a.lx, a.ly) > 150 || Math.hypot(b.lx, b.ly) > 150) continue;
      const f = overlap * Math.min(1, dt * 12);
      a.x -= (dx / d) * f * wa; a.y -= (dy / d) * f * wa;
      b.x += (dx / d) * f * (1 - wa); b.y += (dy / d) * f * (1 - wa);
    }
  }

  for (const c of [...G.cpus.values()]) {
    if (c.dead) continue;
    const r = radius(c.m), fam = famOf(c);
    // vissen opeten (een spookvis eet niet en wordt niet opgegeten)
    if (!c.ghost) for (const o of fishes) {
      if (o === c || o.dead || o.prot || o.ghost || !canEat(c, o)) continue;
      if (!o.human && famOf(o) === fam) continue;
      const d = Math.hypot(o.x - c.x, o.y - c.y);
      if (!covers(c, o, d)) continue;
      c.m += o.m;
      if (o.mine) G.onMyCellEaten?.(o, cpuName(c));       // een stuk van jezelf (jij bent de host)
      else if (o.human) { hit(o.uid, o.cid, cpuName(c)); markGone(o); }
      else G.cpus.delete(o.id);
      o.dead = true;
    }
    // visvoer (met een magneet van wat verder)
    const fr = r + (fxOn(c, 'magneet', now) ? 90 : 0);
    for (let i = 0; i < FOOD_N; i++) {
      const dx = food.x[i] - c.x; if (dx > fr || dx < -fr) continue;
      const dy = food.y[i] - c.y;
      if (dx * dx + dy * dy < fr * fr) { const g = food.gen[i] + 1; setFood(i, g); queue(`food/${i}`, g); c.m += FOOD_M; }
    }
    for (const [id, d] of net.drops) {
      if ((d.x - c.x) ** 2 + (d.y - c.y) ** 2 < fr * fr) { net.drops.delete(id); queue(`drop/${id}`, null); c.m += d.m; }
    }
    // verrassingsdoosjes
    for (let i = 0; i < PU_N; i++) {
      if (Math.hypot(pu.x[i] - c.x, pu.y[i] - c.y) > r + PU_R) continue;
      const k = takeBox(i);
      if (k === 'mega') c.m += Math.min(80, c.m * 0.4);
      else if (k === 'mini') c.m = Math.max(8, c.m * 0.7);
      else c.fx = { k, until: now + PU[k].ms };
    }
    // ontploffen op een kwal of zee-egel
    if (c.m >= HAZ_MIN && now > c.immune && !c.ghost) {
      for (const h of HAZARDS) {
        if (Math.hypot(h.x - c.x, h.y - c.y) < r + h.r * 0.5) { cpuExplode(c, now, fams); break; }
      }
    }
  }

  if (now - lastSnap > 200) {
    lastSnap = now;
    sendCpus([...G.cpus.values()].map((c) => `${c.id},${Math.round(c.x)},${Math.round(c.y)},${c.m.toFixed(1)},${Math.round(c.vx + c.lx)},${Math.round(c.vy + c.ly)},${c.ni},${c.b | 0},${c.e || ''}`).join(';'));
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

// Een speler heeft een CPU opgegeten (…/ce).
export function hostCpuEaten(id) {
  G.cpus.delete(id);
  clearCe(id);
}
