// Pannenrace Classic: een 2D-kartracer van bovenaf. Het hele circuit staat op één scherm (1920×1080).
// Werkt met mensen (input via gsm of toetsenbord) en CPU-chefs. Spelcontract: zie games/README.md.
export const W = 1920;
export const H = 1080;
const ROAD = 150; // breedte van de weg
const STEP = 12; // afstand tussen punten op de middellijn
const DT = 1 / 120; // vaste natuurkundestap

const MAX = 470, ACC = 620, BRAKE = 1150, REV = 170, TURN = 3.1;

// De circuits: controlepunten van de middellijn, met de klok mee. De start ligt op het eerste punt.
const CIRCUITS = {
  pannenring: {
    name: 'Pannenring', emoji: '🍳', seed: 7, grass: '#6fbf5e',
    pts: [[560, 185], [800, 160], [1150, 260], [1300, 480], [1550, 300], [1720, 420], [1700, 800],
      [1400, 920], [1000, 860], [800, 640], [560, 760], [420, 930], [220, 820], [180, 500], [300, 220]],
  },
  spekbocht: {
    name: 'Spekbochten', emoji: '🥓', seed: 21, grass: '#8cc063',
    pts: [[600, 160], [1200, 150], [1620, 190], [1770, 330], [1600, 440], [1000, 440], [740, 560], [1000, 680],
      [1600, 680], [1770, 820], [1600, 950], [900, 950], [320, 920], [170, 720], [290, 560], [170, 380], [300, 200]],
  },
  ontbijtlus: {
    name: 'Ontbijtlus', emoji: '🥐', seed: 33, grass: '#79b85a',
    pts: [[500, 200], [1400, 200], [1720, 330], [1750, 600], [1500, 700], [1300, 600], [1100, 700], [1300, 880],
      [900, 930], [400, 900], [180, 700], [200, 400]],
  },
};

const ITEM_EMOJI = { turbo: '🥓', ei: '🥚', boter: '🧈' };
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function buildTrack(ctrl) {
  const dense = [];
  const n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let j = 0; j < 40; j++) {
      const t = j / 40, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
        + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      dense.push([f(0), f(1)]);
    }
  }
  // Gelijkmatig herbemonsteren: elke STEP pixels een punt.
  const pts = [dense[0]];
  let prev = dense[0];
  let need = STEP;
  for (let i = 1; i <= dense.length; i++) {
    const cur = dense[i % dense.length];
    let dx = cur[0] - prev[0], dy = cur[1] - prev[1], len = Math.hypot(dx, dy);
    while (len >= need) {
      const t = need / len;
      prev = [prev[0] + dx * t, prev[1] + dy * t];
      pts.push(prev);
      dx = cur[0] - prev[0]; dy = cur[1] - prev[1]; len = Math.hypot(dx, dy);
      need = STEP;
    }
    need -= len;
    prev = cur;
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - pts[0][0], last[1] - pts[0][1]) < STEP / 2) pts.pop();
  const N = pts.length;
  const track = pts.map(([x, y], i) => {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return { x, y, ang, nx: -Math.sin(ang), ny: Math.cos(ang) };
  });
  return { pts: track, N, L: N * STEP };
}

const BUILT = {};
const trackFor = (id) => (BUILT[id] ||= buildTrack((CIRCUITS[id] || CIRCUITS.pannenring).pts));
// Het actieve circuit. Elke race zet dit bij update() en draw(), zodat de helpers hieronder het juiste gebruiken.
let TRACK = trackFor('pannenring');

// Dichtstbijzijnde punt in een venster rond `from` (zo kan een kart niet 'verspringen' naar een ander stuk weg).
function nearest(x, y, from, span) {
  const { pts, N } = TRACK;
  let bi = from, bd = Infinity;
  for (let j = -span; j <= span; j++) {
    const i = (((from + j) % N) + N) % N;
    const p = pts[i];
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) { bd = d; bi = i; }
  }
  return { i: bi, d: Math.sqrt(bd) };
}
function nearestGlobal(x, y) {
  const { pts } = TRACK;
  let bi = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
    if (d < bd) { bd = d; bi = i; }
  }
  return { i: bi, d: Math.sqrt(bd) };
}
const circDiff = (a, b) => {
  const N = TRACK.N;
  return ((((a - b) % N) + N + N / 2) % N) - N / 2;
};
const at = (i, lateral = 0) => {
  const p = TRACK.pts[((i % TRACK.N) + TRACK.N) % TRACK.N];
  return { x: p.x + p.nx * lateral, y: p.y + p.ny * lateral, ang: p.ang };
};

// ---------- Vast decor: één keer tekenen ----------
const staticLayers = {};
const STATIC_Q = 1.5;
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}
function drawStatic(meta) {
  const c = document.createElement('canvas');
  c.width = W * STATIC_Q; c.height = H * STATIC_Q;
  const g = c.getContext('2d');
  g.scale(STATIC_Q, STATIC_Q);
  // Gras met maaistroken
  g.fillStyle = meta.grass;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.05)';
  for (let x = -H; x < W; x += 140) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 70, 0); g.lineTo(x + 70 + H * 0.5, H); g.lineTo(x + H * 0.5, H); g.fill();
  }
  const rand = rng(meta.seed);
  const free = (x, y, m) => nearestGlobal(x, y).d > ROAD / 2 + m;
  // Spiegeleieren in het gras
  const eggSpots = [];
  for (let t = 0; t < 200 && eggSpots.length < 4; t++) {
    const x = 120 + rand() * (W - 240), y = 140 + rand() * (H - 240);
    if (!free(x, y, 95) || eggSpots.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 200)) continue;
    eggSpots.push([x, y]);
    g.fillStyle = 'rgba(0,0,0,.12)';
    blob(g, x + 6, y + 8, 64, rand);
    g.fillStyle = '#fffdf6';
    blob(g, x, y, 64, rand);
    g.fillStyle = '#ffb703';
    g.beginPath(); g.arc(x + 6, y - 4, 24, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.6)';
    g.beginPath(); g.arc(x - 2, y - 12, 7, 0, Math.PI * 2); g.fill();
  }
  // Bomen
  for (let t = 0; t < 400; t++) {
    const x = 30 + rand() * (W - 60), y = 100 + rand() * (H - 130);
    const r = 18 + rand() * 18;
    if (!free(x, y, r + 22) || eggSpots.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 75 + r)) continue;
    if (rand() < 0.55) continue;
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.beginPath(); g.arc(x + 6, y + 8, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f7d3f';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3f9a4f';
    g.beginPath(); g.arc(x - r * 0.25, y - r * 0.25, r * 0.65, 0, Math.PI * 2); g.fill();
  }
  // De weg
  const path = () => {
    g.beginPath();
    TRACK.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
  };
  g.lineJoin = 'round'; g.lineCap = 'round';
  path(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = ROAD + 44; g.stroke();
  path(); g.strokeStyle = '#ffffff'; g.lineWidth = ROAD + 24; g.stroke();
  g.setLineDash([22, 22]);
  path(); g.strokeStyle = '#e63946'; g.stroke();
  g.setLineDash([]);
  path(); g.strokeStyle = '#5a5e73'; g.lineWidth = ROAD; g.stroke();
  g.setLineDash([28, 34]);
  path(); g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 4; g.stroke();
  g.setLineDash([]);
  // Start/finish: dambord over de weg
  const s = TRACK.pts[0];
  g.save();
  g.translate(s.x, s.y);
  g.rotate(s.ang);
  const sq = 15, rows = Math.round(ROAD / sq);
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < 2; col++) {
      g.fillStyle = (r + col) % 2 ? '#222' : '#fff';
      g.fillRect(-sq + col * sq, -ROAD / 2 + r * sq, sq, sq);
    }
  }
  g.restore();
  return c;
}
function blob(g, x, y, r, rand) {
  g.beginPath();
  const n = 10;
  const rs = Array.from({ length: n }, () => r * (0.8 + rand() * 0.3));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = rs[i % n];
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.85;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.closePath();
  g.fill();
}

// ---------- De race ----------
// racers: [{ id, name, emoji, color, cpu, input: {s,g,b} }]
// hooks: send(id, data) naar een gsm, onEnd(results)
function createRace({ racers, laps = 3, demo = false, track = 'pannenring', difficulty = 1, hooks = {} }) {
  const send = hooks.send || (() => {});
  const trackId = CIRCUITS[track] ? track : 'pannenring';
  const meta = CIRCUITS[trackId];
  const myTrack = trackFor(trackId);
  TRACK = myTrack;
  const karts = racers.map((r, i) => {
    const back = 40 + Math.floor(i / 2) * 58;
    const idx = Math.round((TRACK.L - back) / STEP);
    const p = at(idx, i % 2 ? 34 : -34);
    return {
      ...r,
      x: p.x, y: p.y, a: p.ang, vx: 0, vy: 0,
      seg: idx % TRACK.N, prog: -back, off: false,
      spin: 0, spinA: 0, boost: 0, item: null,
      done: false, time: 0, place: i + 1, finishPlace: 0,
      maxMul: r.cpu ? (demo ? 0.95 : [0.8, 0.87, 0.94][difficulty] + Math.random() * 0.06) : 1,
      lapsDone: -1, lapStart: 0, best: null,
      lane: (Math.random() - 0.5) * 50,
      botItemT: 0, hud: '',
      ai: { s: 0, g: 0, b: 0 },
    };
  });
  const boxes = [];
  [0.27, 0.61, 0.86].forEach((f) => {
    const idx = Math.round(TRACK.N * f);
    [-46, 0, 46].forEach((lat) => boxes.push({ ...at(idx, lat), t: 0 }));
  });
  const eggs = [];
  const butter = [];
  const parts = [];
  const banners = [];
  let T = demo ? 1 : -3.2; // racetijd; negatief = aftellen
  let acc = 0;
  let finished = 0;
  let endT = null;
  let ended = false;
  let hudT = 0;
  let lastCount = null;

  const humans = () => karts.filter((k) => !k.cpu);
  const banner = (text, color = '#ffb703') => banners.push({ text, color, t: 0 });

  function spin(k, t) {
    if (k.spin > 0 || k.done) return;
    k.spin = t;
    if (!k.cpu) send(k.id, { t: 'buzz', ms: 220 });
    for (let i = 0; i < 12; i++) puff(k.x, k.y, '#ffe066', 160, 0.6);
  }
  function puff(x, y, color, speed = 60, life = 0.5, r = 5) {
    if (parts.length > 500) return;
    const a = Math.random() * Math.PI * 2, v = Math.random() * speed;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color, r });
  }
  function rollItem(k) {
    const n = karts.length;
    const back = n > 1 ? (k.place - 1) / (n - 1) : 0.5; // 0 = eerste, 1 = laatste
    const r = Math.random();
    const pTurbo = 0.15 + 0.5 * back, pEi = 0.45 - 0.15 * back;
    return r < pTurbo ? 'turbo' : r < pTurbo + pEi ? 'ei' : 'boter';
  }
  function giveItem(k, item) {
    k.item = item;
    if (k.cpu) k.botItemT = 0.6 + Math.random() * 2.5;
    else send(k.id, { t: 'item', item: ITEM_EMOJI[item] });
  }
  function useItem(k) {
    if (!k.item || T < 0 || k.done) return;
    const item = k.item;
    k.item = null;
    if (!k.cpu) send(k.id, { t: 'item', item: null });
    const fx = Math.cos(k.a), fy = Math.sin(k.a);
    if (item === 'turbo') {
      k.boost = 1.5;
      k.vx += fx * 140; k.vy += fy * 140;
    } else if (item === 'ei') {
      const fwd = Math.max(0, k.vx * fx + k.vy * fy);
      eggs.push({ x: k.x + fx * 34, y: k.y + fy * 34, vx: fx * (fwd + 640), vy: fy * (fwd + 640), life: 2.6, owner: k, age: 0, rot: 0 });
    } else if (item === 'boter') {
      butter.push({ x: k.x - fx * 40, y: k.y - fy * 40, life: 20, owner: k, age: 0 });
    }
  }

  function bot(k, dt) {
    const fwd = k.vx * Math.cos(k.a) + k.vy * Math.sin(k.a);
    const look = 6 + Math.floor(Math.max(0, fwd) / 55);
    const tp = at(k.seg + look, k.lane);
    const diff = wrapAngle(Math.atan2(tp.y - k.y, tp.x - k.x) - k.a);
    const ahead = at(k.seg + look * 2);
    const curve = Math.abs(wrapAngle(ahead.ang - at(k.seg).ang));
    k.ai.s = clamp(diff * 2.4, -1, 1);
    k.ai.g = 1;
    k.ai.b = curve > 1.1 && fwd > 320 ? 1 : 0;
    if (Math.abs(diff) > 1.6) k.ai.g = 0; // helemaal verkeerd: eerst draaien
    if (k.item) {
      k.botItemT -= dt;
      if (k.botItemT <= 0) useItem(k);
    }
    // Af en toe van baan wisselen, zodat niet alle CPU's in een rij rijden.
    if (Math.random() < dt * 0.3) k.lane = clamp(k.lane + (Math.random() - 0.5) * 40, -40, 40);
  }

  function physics(k, dt) {
    const auto = k.cpu || k.done;
    if (auto) bot(k, dt);
    const raw = k.input || {};
    const inp = T < 0 ? { s: 0, g: 0, b: 0 } : auto ? k.ai : { s: raw.x, g: raw.a, b: raw.b };
    let fx = Math.cos(k.a), fy = Math.sin(k.a);
    let fwd = k.vx * fx + k.vy * fy;
    let lat = -k.vx * fy + k.vy * fx;
    const maxMul = k.done && !k.cpu ? 0.55 : k.maxMul;
    if (k.spin > 0) {
      k.spin -= dt;
      k.spinA += 13 * dt;
      fwd *= Math.exp(-dt * 3.5);
      if (k.spin <= 0) k.spinA = 0;
    } else {
      const s = clamp(+inp.s || 0, -1, 1);
      k.a += s * TURN * clamp(fwd / 170, -1, 1) * dt;
      const boost = k.boost > 0;
      const max = MAX * maxMul * (boost ? 1.45 : 1) * (k.off && !boost ? 0.42 : 1);
      if (inp.g) fwd += ACC * (boost ? 1.8 : 1) * dt;
      if (inp.b) fwd -= (fwd > 20 ? BRAKE : ACC * 0.6) * dt;
      if (!inp.g && !inp.b) fwd *= Math.exp(-dt * 1.3);
      if (fwd > max) fwd = max + (fwd - max) * Math.exp(-dt * 5);
      if (fwd < -REV) fwd = -REV;
    }
    if (k.boost > 0) k.boost -= dt;
    lat *= Math.exp(-dt * (k.off ? 5 : 9));
    fx = Math.cos(k.a); fy = Math.sin(k.a);
    k.vx = fx * fwd - fy * lat;
    k.vy = fy * fwd + fx * lat;
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    // Rand van de wereld: terugkaatsen
    if (k.x < 22) { k.x = 22; k.vx = Math.abs(k.vx) * 0.3; }
    if (k.x > W - 22) { k.x = W - 22; k.vx = -Math.abs(k.vx) * 0.3; }
    if (k.y < 22) { k.y = 22; k.vy = Math.abs(k.vy) * 0.3; }
    if (k.y > H - 22) { k.y = H - 22; k.vy = -Math.abs(k.vy) * 0.3; }

    // Waar op het circuit? Vooruitgang telt enkel als je de weg volgt: afsteken levert niets op.
    const g = nearestGlobal(k.x, k.y);
    const l = nearest(k.x, k.y, k.seg, 15);
    if (l.d <= g.d + 30) {
      k.prog += circDiff(l.i, k.seg) * STEP;
      k.seg = l.i;
    } else {
      k.seg = g.i;
    }
    k.off = g.d > ROAD / 2 + 4;
    // Rondetijden
    const lapNow = Math.floor(k.prog / TRACK.L);
    if (lapNow > k.lapsDone && T > 0) {
      if (lapNow >= 1 && k.lapsDone >= 0) k.best = Math.min(k.best ?? Infinity, T - k.lapStart);
      k.lapsDone = lapNow;
      k.lapStart = T;
    }
    const speed = Math.hypot(k.vx, k.vy);
    if (k.off && speed > 80 && Math.random() < 0.5) puff(k.x - fx * 20, k.y - fy * 20, '#a77b4f', 40, 0.4, 6);
    if (k.boost > 0) puff(k.x - fx * 26, k.y - fy * 26, Math.random() < 0.5 ? '#fb8500' : '#ffb703', 50, 0.35, 7);

    if (!demo && !k.done && k.prog >= laps * TRACK.L) {
      k.done = true;
      k.time = T;
      k.finishPlace = ++finished;
      k.item = null;
      banner(`${k.emoji} ${k.name} is binnen als ${k.finishPlace}e!`, k.color);
      if (!k.cpu) send(k.id, { t: 'buzz', ms: 400 });
      if (finished === 1) for (let i = 0; i < 40; i++) puff(k.x, k.y, ['#ffb703', '#e63946', '#fff', '#2a7fb8'][i % 4], 260, 1.2, 6);
    }
  }

  function collide() {
    for (let i = 0; i < karts.length; i++) {
      for (let j = i + 1; j < karts.length; j++) {
        const a = karts[i], b = karts[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= 40 || d === 0) continue;
        const nx = dx / d, ny = dy / d, push = (40 - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const imp = -rel * 0.8;
          a.vx -= nx * imp * 0.5; a.vy -= ny * imp * 0.5;
          b.vx += nx * imp * 0.5; b.vy += ny * imp * 0.5;
        }
      }
    }
  }

  function step(dt) {
    T += dt;
    if (!demo && T >= 0 && lastCount !== 'go') {
      lastCount = 'go';
      humans().forEach((k) => send(k.id, { t: 'buzz', ms: 150 }));
    }
    karts.forEach((k) => physics(k, dt));
    collide();
    // Itemdozen
    boxes.forEach((bx) => {
      if (bx.t > 0) { bx.t -= dt; return; }
      for (const k of karts) {
        if (k.done || k.item) continue;
        if ((k.x - bx.x) ** 2 + (k.y - bx.y) ** 2 < 34 * 34) {
          bx.t = 3;
          giveItem(k, rollItem(k));
          for (let i = 0; i < 8; i++) puff(bx.x, bx.y, '#ffe066', 120, 0.4);
          break;
        }
      }
    });
    // Eieren
    for (let i = eggs.length - 1; i >= 0; i--) {
      const e = eggs[i];
      e.age += dt; e.life -= dt; e.rot += dt * 14;
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.x < 10 || e.x > W - 10) e.vx *= -1;
      if (e.y < 10 || e.y > H - 10) e.vy *= -1;
      let hit = false;
      for (const k of karts) {
        if (k === e.owner && e.age < 0.4) continue;
        if ((k.x - e.x) ** 2 + (k.y - e.y) ** 2 < 30 * 30) { spin(k, 1.2); hit = true; break; }
      }
      if (hit || e.life <= 0) {
        for (let j = 0; j < 10; j++) puff(e.x, e.y, j % 2 ? '#fff' : '#ffb703', 120, 0.5, 6);
        eggs.splice(i, 1);
      }
    }
    // Botervlekken
    for (let i = butter.length - 1; i >= 0; i--) {
      const b = butter[i];
      b.age += dt; b.life -= dt;
      let hit = false;
      for (const k of karts) {
        if (k === b.owner && b.age < 0.8) continue;
        if ((k.x - b.x) ** 2 + (k.y - b.y) ** 2 < 36 * 36) { spin(k, 1.0); hit = true; break; }
      }
      if (hit || b.life <= 0) butter.splice(i, 1);
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
      if (p.life <= 0) parts.splice(i, 1);
    }
    banners.forEach((b) => (b.t += dt));
    while (banners.length && banners[0].t > 3) banners.shift();

    // Plaatsen
    const order = [...karts].sort((a, b) =>
      (a.done && b.done) ? a.finishPlace - b.finishPlace : a.done ? -1 : b.done ? 1 : b.prog - a.prog);
    order.forEach((k, i) => (k.place = i + 1));
    if (demo) return;

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25;
      humans().forEach((k) => {
        const lap = clamp(Math.floor(k.prog / TRACK.L) + 1, 1, laps);
        const hud = `${k.place}|${lap}|${k.done}`;
        if (hud !== k.hud) {
          k.hud = hud;
          send(k.id, { t: 'hud', left: k.done ? `🏁 ${k.place}e` : `${k.place}e`, right: k.done ? 'Klaar!' : `Ronde ${lap}/${laps}` });
        }
      });
    }
    // Laatste ronde aankondigen
    const leader = order[0];
    if (leader && !leader.done && !leader.lastLap && leader.prog >= (laps - 1) * TRACK.L) {
      leader.lastLap = true;
      banner('🔔 Laatste ronde!');
    }
    // Einde: alle mensen binnen, of 20 s na de eerste aankomst, of na 5 minuten.
    const hs = humans();
    if (endT === null && ((hs.length && hs.every((k) => k.done)) || (finished && T - karts.find((k) => k.finishPlace === 1).time > 20) || T > 300)) {
      endT = T + 2.2;
    }
    if (endT !== null && T >= endT && !ended) {
      ended = true;
      const records = [];
      karts.filter((k) => !k.cpu).forEach((k) => {
        if (k.done) records.push({ key: `kart2d:${trackId}:race:${laps}`, label: `Classic · ${meta.name} · ${laps} rondes`, id: k.id, value: k.time, lower: true, display: fmt(k.time) });
        if (k.best) records.push({ key: `kart2d:${trackId}:lap`, label: `Classic · ${meta.name} · snelste ronde`, id: k.id, value: k.best, lower: true, display: fmt(k.best) });
      });
      hooks.onEnd?.({
        results: order.map((k) => ({ id: k.id, place: k.place, value: k.done ? fmt(k.time) : 'niet binnen' })),
        records,
      });
    }
  }

  function update(dt) {
    TRACK = myTrack;
    acc = Math.min(acc + dt, 0.25);
    while (acc >= DT) { step(DT); acc -= DT; }
  }

  function draw(ctx, view) {
    TRACK = myTrack;
    const staticLayer = (staticLayers[trackId] ||= drawStatic(meta));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1d3b2a';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(view.s, 0, 0, view.s, view.ox, view.oy);
    ctx.drawImage(staticLayer, 0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Itemdozen
    const bob = Math.sin(T * 4) * 3;
    boxes.forEach((b) => {
      if (b.t > 0) return;
      ctx.save();
      ctx.translate(b.x, b.y + bob);
      ctx.rotate(Math.sin(T * 2) * 0.2);
      ctx.fillStyle = 'rgba(0,0,0,.2)';
      ctx.beginPath(); ctx.roundRect(-14, -10, 30, 30, 8); ctx.fill();
      const grd = ctx.createLinearGradient(-16, -16, 16, 16);
      grd.addColorStop(0, '#ffe066'); grd.addColorStop(1, '#fb8500');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.roundRect(-16, -16, 32, 32, 8); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 22px Fredoka, sans-serif';
      ctx.fillText('?', 0, 1);
      ctx.restore();
    });
    // Boter
    butter.forEach((b) => {
      ctx.globalAlpha = Math.min(1, b.life);
      ctx.fillStyle = 'rgba(255,224,102,.75)';
      ctx.beginPath(); ctx.ellipse(b.x, b.y, 32, 24, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.ellipse(b.x - 8, b.y - 6, 10, 6, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.font = `24px ${EMOJI_FONT}`;
      ctx.fillText('🧈', b.x, b.y);
      ctx.globalAlpha = 1;
    });
    // Deeltjes
    parts.forEach((p) => {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // Karts, van boven naar onder zodat ze mooi overlappen
    [...karts].sort((a, b) => a.y - b.y).forEach((k) => drawKart(ctx, k, demo));
    // Eieren
    eggs.forEach((e) => {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.rot);
      ctx.font = `26px ${EMOJI_FONT}`;
      ctx.fillText('🥚', 0, 0);
      ctx.restore();
    });
    if (!demo) drawHud(ctx);
  }

  function drawHud(ctx) {
    // Stand bovenaan
    const order = [...karts].sort((a, b) => a.place - b.place);
    const w = Math.min(230, (W - 40) / order.length - 10);
    order.forEach((k, i) => {
      const x = 20 + i * (w + 10), y = 14;
      ctx.fillStyle = 'rgba(29,31,48,.78)';
      ctx.beginPath(); ctx.roundRect(x, y, w, 52, 14); ctx.fill();
      ctx.fillStyle = k.color;
      ctx.beginPath(); ctx.roundRect(x + 6, y + 6, 40, 40, 10); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 24px Fredoka, sans-serif';
      ctx.fillText(k.place, x + 26, y + 27);
      ctx.font = `24px ${EMOJI_FONT}`;
      ctx.fillText(k.emoji, x + 68, y + 27);
      ctx.textAlign = 'left';
      ctx.font = 'bold 17px Nunito, sans-serif';
      ctx.fillText(fit(ctx, k.name, w - 100), x + 88, y + 18);
      ctx.font = '700 15px Nunito, sans-serif';
      ctx.fillStyle = k.done ? '#ffb703' : 'rgba(255,255,255,.75)';
      const lap = clamp(Math.floor(k.prog / TRACK.L) + 1, 1, laps);
      ctx.fillText(k.done ? `🏁 ${fmt(k.time)}` : `Ronde ${lap}/${laps}`, x + 88, y + 38);
    });
    ctx.textAlign = 'center';
    // Aftellen
    if (T < 0.9) {
      const txt = T < 0 ? String(Math.ceil(-T)) : 'GO!';
      const f = T < 0 ? Math.ceil(-T) + T : T;
      if (T < 0 && -T > 3) return;
      ctx.save();
      ctx.globalAlpha = clamp(1.2 - f, 0, 1);
      ctx.font = `bold ${200 + f * 80}px Fredoka, sans-serif`;
      ctx.lineWidth = 16; ctx.strokeStyle = '#c8553d';
      ctx.strokeText(txt, W / 2, H / 2);
      ctx.fillStyle = T < 0 ? '#ffb703' : '#2e9e5b';
      ctx.fillText(txt, W / 2, H / 2);
      ctx.restore();
    }
    // Meldingen
    banners.forEach((b, i) => {
      const a = b.t < 0.3 ? b.t / 0.3 : b.t > 2.6 ? (3 - b.t) / 0.4 : 1;
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.font = 'bold 44px Fredoka, sans-serif';
      const tw = ctx.measureText(b.text).width + 60;
      const y = H - 90 - i * 72;
      ctx.fillStyle = 'rgba(29,31,48,.85)';
      ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, y - 32, tw, 64, 32); ctx.fill();
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, W / 2, y + 2);
      ctx.globalAlpha = 1;
    });
  }

  return {
    update,
    draw,
    useItem: (id) => { const k = karts.find((x) => x.id === id); if (k) useItem(k); },
    // Een gsm die opnieuw verbindt, krijgt zijn plaats en item opnieuw.
    refresh: (id) => { const k = karts.find((x) => x.id === id); if (k) { k.hud = ''; send(id, { t: 'item', item: ITEM_EMOJI[k.item] || null }); } },
    get time() { return T; },
  };
}

function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
export const fmt = (t) => {
  if (t == null) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};

function drawKart(ctx, k, demo) {
  ctx.save();
  ctx.translate(k.x, k.y);
  ctx.save();
  ctx.rotate(k.a + k.spinA);
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.beginPath(); ctx.roundRect(-20, -9, 48, 30, 10); ctx.fill();
  ctx.fillStyle = '#1f1f24';
  [[-18, -18], [8, -18], [-18, 12], [8, 12]].forEach(([x, y]) => { ctx.beginPath(); ctx.roundRect(x, y, 13, 6, 3); ctx.fill(); });
  ctx.fillStyle = k.color;
  ctx.beginPath(); ctx.roundRect(-24, -14, 48, 28, 10); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  ctx.beginPath(); ctx.roundRect(-21, -12, 40, 8, 4); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.roundRect(18, -11, 8, 22, 4); ctx.fill();
  if (k.boost > 0) {
    ctx.fillStyle = '#fb8500';
    ctx.beginPath(); ctx.moveTo(-24, -7); ctx.lineTo(-40 - Math.random() * 12, 0); ctx.lineTo(-24, 7); ctx.fill();
  }
  ctx.restore();
  // De bestuurder blijft rechtop staan
  ctx.font = `26px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(k.emoji, 0, 1);
  if (!demo) {
    ctx.font = 'bold 16px Nunito, sans-serif';
    const name = k.name.length > 12 ? k.name.slice(0, 11) + '…' : k.name;
    const tw = ctx.measureText(name).width + 16;
    ctx.fillStyle = k.cpu ? 'rgba(29,31,48,.6)' : k.color;
    ctx.beginPath(); ctx.roundRect(-tw / 2, -50, tw, 22, 11); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(name, 0, -38);
    if (k.item) {
      ctx.font = `18px ${EMOJI_FONT}`;
      ctx.fillText(ITEM_EMOJI[k.item], tw / 2 + 12, -39);
    }
  }
  ctx.restore();
}

// ---------- Spelcontract ----------
const choicesOf = () => Object.entries(CIRCUITS).map(([value, c]) => ({ value, label: `${c.emoji} ${c.name}` }));

export function createDemo(racers, track = 'pannenring') {
  return createRace({ racers, laps: 999, demo: true, track });
}

export default {
  id: 'kart2d',
  title: 'Pannenrace Classic',
  emoji: '🏁',
  blurb: 'Kartracen van bovenaf, het hele circuit op één scherm. Tot 8 spelers, met items.',
  minPlayers: 1,
  maxPlayers: 8,
  cpuFill: 4,
  controls: 'race',
  buttons: { a: 'GAS', b: 'REM', c: 'ITEM' },
  options: [
    { key: 'track', label: 'Circuit', choices: choicesOf() },
    { key: 'laps', label: 'Rondes', choices: [{ value: 3, label: '3' }, { value: 5, label: '5' }] },
  ],
  cups: [{ id: 'classic', name: 'Klassieke Ontbijtbeker', emoji: '🏆', tracks: Object.keys(CIRCUITS) }],
  trackName: (id) => (CIRCUITS[id] ? `${CIRCUITS[id].emoji} ${CIRCUITS[id].name}` : id),
  create(ctx) {
    const race = createRace({
      racers: ctx.players.map((p) => ({ ...p })),
      laps: +ctx.options.laps || 3,
      track: ctx.options.track,
      difficulty: ctx.difficulty ?? 1,
      hooks: { send: ctx.send, onEnd: (payload) => ctx.end(payload) },
    });
    return {
      update: race.update,
      draw: race.draw,
      press: (id, key) => { if (key === 'c') race.useItem(id); },
      refresh: race.refresh,
      destroy() {},
    };
  },
};
