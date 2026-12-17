// De bokaal: gedeelde constanten, de deterministische wereld (visvoer, gevaren, drijvend kantoorgerief, decor)
// en de spelstatus. Alles wat elke gsm zelf kan uitrekenen, wordt niet over het netwerk gestuurd.

// Twee spellen met dezelfde code: de bokaal (/bokaal, kantoor) en de vissenkom (/vis, met de vrienden).
// De pagina kiest via <html data-mode="…">; elk spel heeft zijn eigen data en leaderboard.
export const MODE = document.documentElement.dataset.mode === 'vis' ? 'vis' : 'bokaal';
export const VIS = MODE === 'vis';
export const PLACE = VIS
  ? { name: 'De Vissenkom', the: 'de vissenkom', logo: '🐠' }
  : { name: 'De Bokaal', the: 'de bokaal', logo: '🐟' };

export const R = 1500;          // straal van de bokaal
export const FOOD_N = 450;      // aantal korrels visvoer
export const FOOD_M = 1;        // gewicht van één korrel
export const START_M = 12;      // startgewicht (gram)
export const BOOST_MIN = 16;    // turbo kan pas vanaf dit gewicht
export const HAZ_MIN = 60;      // kwallen en zee-egels steken pas vanaf dit gewicht
export const PROTECT_MS = 3000; // bescherming na het inzwemmen
export const SLEEP_MS = 2500;   // zo lang geen update: de vis "slaapt" (gsm weggelegd)
export const LEAVE_MS = 10000;  // na zo lang weg is je run voorbij
export const STALE_MS = 11500;  // daarna ruimt de host de vis op
export const MAX_CELLS = 16;    // je vis kan in zoveel stukken uiteenvallen
export const SPLIT_MIN = 24;    // splitsen kan per stuk vanaf dit gewicht (elke helft houdt er 12)
// Na splitsen of ontploffen smelten de stukken pas na een tijdje weer samen (zwaardere stukken wachten langer).
export const splitMergeMs = (m) => Math.min(30000, 9000 + m * 25);
export const blastMergeMs = (m) => Math.min(32000, 14000 + m * 25);

export const radius = (m) => 4 + 5 * Math.sqrt(m);
// Grote vissen zwemmen trager.
export const speedOf = (m) => Math.max(50, 240 * Math.pow(START_M / Math.max(m, START_M), 0.33));
export const canEat = (a, b) => a.m >= b.m * 1.25;
// Opgegeten als het midden van de kleine vis goed binnen de grote zit.
export const covers = (a, b, d) => d < radius(a.m) - radius(b.m) * 0.35;

// Deterministische hash naar [0, 1): op elk toestel dezelfde wereld.
export function hash(...ns) {
  let h = 2166136261;
  for (const n of ns) {
    h ^= n | 0; h = Math.imul(h, 16777619);
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export const strHash = (s) => { let h = 0; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 2654435761); return h >>> 0; };
export function diskPoint(u, v, maxR) {
  const r = Math.sqrt(u) * maxR, a = v * Math.PI * 2;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

/* ---------- Kleuren en namen ---------- */
export const COLORS = [
  ['#ff8c42', '#c4581a', '#ffd2a8'], // goudvis
  ['#ffd23f', '#c99a00', '#fff3b0'],
  ['#ff5d8f', '#c22d5e', '#ffc2d6'],
  ['#3ec1d3', '#1b8796', '#bff1f7'],
  ['#8ac926', '#5a8a12', '#dcf5b0'],
  ['#9b5de5', '#6a2fb3', '#e0ccf9'],
  ['#ff595e', '#b8272c', '#ffc9ca'],
  ['#f4f1de', '#b0ab8c', '#ffffff'],
  ['#4d96ff', '#1f5fc2', '#cfe1ff'],
  ['#f7b267', '#c47a2c', '#fde3c3'],
  ['#2ec4b6', '#178a7f', '#c4f3ee'],
  ['#e0aaff', '#a35ad1', '#f6e8ff'],
];
export const CPU_NAMES = [
  'Karel de Karper', 'Goudvis Gerda', 'Snoekie', 'Baarsje Bart', 'Paling Pol', 'Zalm Zoë', 'Tonijn Toon',
  'Kabeljauw Koen', 'Haring Henk', 'Forel Fien', 'Meerval Marcel', 'Sardientje', 'Guppy Gust', 'Neon Nina',
  'Piranha Paul', 'Platvis Pieter', 'Schol Sofie', 'Brasem Bram', 'Zeebaars Zeno', 'Ansjovis Anna',
  'Blobvis Bob', 'Steur Stan', 'Kwabaal Kris', 'Snoekbaars Sam',
];
export const cpuName = (c) => CPU_NAMES[c.ni % CPU_NAMES.length];
export const cpuColor = (c) => (c.ni * 5 + 3) % COLORS.length;

/* ---------- Visvoer: positie volgt uit (korrel, generatie) ---------- */
export const FOOD_COLS = ['#ffb703', '#fb8500', '#ff6b6b', '#ffd166', '#e76f51', '#f4a261', '#c8553d'];
export const food = {
  gen: new Int32Array(FOOD_N), x: new Float32Array(FOOD_N), y: new Float32Array(FOOD_N),
  col: new Uint8Array(FOOD_N), rot: new Float32Array(FOOD_N),
};
export function setFood(i, g) {
  food.gen[i] = g;
  const p = diskPoint(hash(i, g, 11), hash(i, g, 12), R - 40);
  food.x[i] = p.x; food.y[i] = p.y;
  food.col[i] = (hash(i, g, 13) * FOOD_COLS.length) | 0;
  food.rot[i] = hash(i, g, 14) * Math.PI;
}
for (let i = 0; i < FOOD_N; i++) setFood(i, 0);

/* ---------- Gevaren: zee-egels liggen stil, kwallen drijven op een vaste baan ---------- */
export const URCHINS = Array.from({ length: 7 }, (_, i) => {
  const p = diskPoint(0.08 + hash(900 + i, 1) * 0.92, (i + hash(900 + i, 2) * 0.7) / 7, R - 200);
  return { kind: 'u', x: p.x, y: p.y, r: 34, rot: hash(900 + i, 3) * 6.28 };
});
export const JELLIES = Array.from({ length: 5 }, (_, i) => {
  const p = diskPoint(0.05 + hash(800 + i, 1) * 0.6, (i + hash(800 + i, 2)) / 5, R - 380);
  return {
    kind: 'j', cx: p.x, cy: p.y, ax: 120 + hash(800 + i, 3) * 220, ay: 120 + hash(800 + i, 4) * 220,
    sp: 0.05 + hash(800 + i, 5) * 0.07, ph: hash(800 + i, 6) * 6.28, r: 42, x: p.x, y: p.y,
  };
});
export const HAZARDS = [...URCHINS, ...JELLIES];
export function updateHazards(t) {
  const s = t / 1000;
  for (const j of JELLIES) {
    j.x = j.cx + j.ax * Math.sin(s * j.sp + j.ph);
    j.y = j.cy + j.ay * Math.sin(s * j.sp * 1.31 + j.ph * 2);
  }
  return HAZARDS;
}

/* ---------- Drijvend kantoorgerief: onschuldig, botst zacht weg ----------
   Elk voorwerp volgt een trage, vaste drijfbaan (op elke gsm dezelfde). Een duw van een vis geeft een lokale
   verschuiving die het water afremt en die heel traag terugdrijft naar de baan, zodat alle toestellen gelijk blijven. */
const FLOAT_KINDS = [
  { kind: 'laptop', r: 46, w: 92, h: 64 },
  { kind: 'monitor', r: 50, w: 104, h: 74 },
  { kind: 'keyboard', r: 44, w: 110, h: 38 },
  { kind: 'mouse', r: 16, w: 24, h: 34 },
];
const FLOAT_LIST = ['laptop', 'monitor', 'keyboard', 'mouse', 'laptop', 'mouse', 'keyboard', 'monitor', 'mouse', 'laptop', 'keyboard', 'mouse', 'monitor', 'laptop'];
// In de vissenkom: strandspullen en feestgerief. De strandbal is licht en kaatst ver weg.
const VIS_KINDS = [
  { kind: 'duck', r: 30, w: 64, h: 56 },
  { kind: 'ball', r: 38, w: 76, h: 76, light: 0.35 },
  { kind: 'flipflop', r: 26, w: 34, h: 72 },
  { kind: 'can', r: 18, w: 26, h: 44 },
  { kind: 'ring', r: 44, w: 88, h: 88 },
  { kind: 'pizza', r: 30, w: 62, h: 62 },
];
const VIS_LIST = ['duck', 'ball', 'flipflop', 'can', 'ring', 'pizza', 'duck', 'can', 'ball', 'duck', 'flipflop', 'pizza', 'can', 'duck'];
export const FLOATERS = (VIS ? VIS_LIST : FLOAT_LIST).map((k, i) => {
  const spec = (VIS ? VIS_KINDS : FLOAT_KINDS).find((f) => f.kind === k);
  const p = diskPoint(0.04 + hash(700 + i, 1) * 0.8, (i + hash(700 + i, 2) * 0.8) / FLOAT_LIST.length, R - 260);
  return {
    ...spec, cx: p.x, cy: p.y,
    ax: 140 + hash(700 + i, 3) * 260, ay: 140 + hash(700 + i, 4) * 260,
    sp: 0.025 + hash(700 + i, 5) * 0.04, ph: hash(700 + i, 6) * 6.28,
    wob: 0.15 + hash(700 + i, 7) * 0.2, rot0: (hash(700 + i, 8) - 0.5) * (VIS ? 6 : 0.8), // kantoorgerief blijft rechtop: het logo blijft leesbaar
    col: hash(700 + i, 9),
    x: p.x, y: p.y, ox: 0, oy: 0, vx: 0, vy: 0, rot: 0, ra: 0, va: 0,
  };
});
// fishes: [{x, y, m, vx, vy}] — alle vissen die dit toestel ziet.
export function updateFloaters(t, dt, fishes) {
  const s = t / 1000;
  const drag = Math.exp(-dt * 1.1), spring = 0.06 * dt;
  for (const f of FLOATERS) {
    const bx = f.cx + f.ax * Math.sin(s * f.sp + f.ph);
    const by = f.cy + f.ay * Math.sin(s * f.sp * 1.27 + f.ph * 1.7);
    for (const o of fishes) {
      const ro = radius(o.m);
      const dx = f.x - o.x, dy = f.y - o.y, d = Math.hypot(dx, dy) || 1;
      const overlap = ro + f.r - d;
      if (overlap <= 0) continue;
      // Hoe groter de vis, hoe harder de duw; zware toetsenborden schuiven minder dan muisjes.
      const mass = Math.max(1.6, f.r * f.r / 400) * (f.light || 1);
      const push = Math.min(260, overlap * 6 + Math.hypot(o.vx || 0, o.vy || 0) * 0.5) * (1 + ro / 80) / mass;
      f.vx += (dx / d) * push * dt * 4;
      f.vy += (dy / d) * push * dt * 4;
      // draaien bij een schampende botsing
      const tang = ((o.vx || 0) * -dy + (o.vy || 0) * dx) / d;
      f.va += tang * 0.0006 * dt * 60 / mass;
      // een beetje uit elkaar schuiven zodat het niet door de vis heen glijdt
      f.ox += (dx / d) * overlap * 0.25; f.oy += (dy / d) * overlap * 0.25;
    }
    // draaikolken nemen het drijfgoed mee
    if (VIS) { const w = whirlAt(f.x, f.y); if (w) { f.vx += w.x * dt * 2.5; f.vy += w.y * dt * 2.5; f.va += w.spin * dt * 0.8; } }
    f.vx *= drag; f.vy *= drag;
    f.va *= Math.exp(-dt * 0.9);
    f.ox += f.vx * dt - f.ox * spring; f.oy += f.vy * dt - f.oy * spring;
    f.ra += f.va * dt - f.ra * spring * 4; // na een botsing draait het en komt het rustig terug recht
    f.x = bx + f.ox; f.y = by + f.oy;
    // zacht terugkaatsen tegen het glas
    const dc = Math.hypot(f.x, f.y), max = R - f.r - 6;
    if (dc > max) {
      const nx = f.x / dc, ny = f.y / dc;
      f.ox -= nx * (dc - max); f.oy -= ny * (dc - max);
      const vn = f.vx * nx + f.vy * ny;
      if (vn > 0) { f.vx -= nx * vn * 1.6; f.vy -= ny * vn * 1.6; }
      f.x = bx + f.ox; f.y = by + f.oy;
    }
    f.rot = f.rot0 + Math.sin(s * 0.4 + f.ph) * f.wob + f.ra;
  }
}

/* ---------- Vissenkom: draaikolken ----------
   Ze drijven traag rond op een vaste baan. Wie erin komt, wordt rondgedraaid en een beetje naar binnen getrokken. */
export const WHIRLS = VIS ? Array.from({ length: 2 }, (_, i) => {
  const p = diskPoint(0.1 + hash(500 + i, 1) * 0.35, (i + hash(500 + i, 2)) / 2, R - 500);
  return { cx: p.x, cy: p.y, ax: 260 + hash(500 + i, 3) * 200, ay: 260 + hash(500 + i, 4) * 200, sp: 0.03 + hash(500 + i, 5) * 0.03, ph: hash(500 + i, 6) * 6.28, r: 250, dir: i ? -1 : 1, x: p.x, y: p.y };
}) : [];
export function updateWhirls(t) {
  const s = t / 1000;
  for (const w of WHIRLS) { w.x = w.cx + w.ax * Math.sin(s * w.sp + w.ph); w.y = w.cy + w.ay * Math.sin(s * w.sp * 1.4 + w.ph * 3); }
}
// Extra snelheid (px/s) op dit punt, of null buiten een draaikolk.
export function whirlAt(x, y) {
  for (const w of WHIRLS) {
    const dx = x - w.x, dy = y - w.y, d = Math.hypot(dx, dy);
    if (d >= w.r || d < 1) continue;
    const k = 1 - d / w.r, tang = 300 * k * Math.min(1, d / 40), pull = 90 * k;
    return { x: (-dy / d) * tang * w.dir - (dx / d) * pull, y: (dx / d) * tang * w.dir - (dy / d) * pull, spin: w.dir * k * 3 };
  }
  return null;
}

/* ---------- Vissenkom: verrassingsdoosjes (power-ups) ----------
   Net als het visvoer volgt de plek uit (doosje, generatie). Wat erin zit, weet je pas als je het opeet. */
export const PU_N = VIS ? 6 : 0;
export const PU_R = 22;
export const PU = {
  peper: { icon: '🌶️', ms: 6000, text: 'Pepervis! Gratis turbo' },
  spook: { icon: '👻', ms: 7000, text: 'Spookvis! Niemand kan je opeten (jij hen ook niet)' },
  magneet: { icon: '🧲', ms: 9000, text: 'Magneet! Visvoer vliegt naar je toe' },
  dronken: { icon: '🥴', ms: 7000, text: 'Oei, dronken vis! Je zwemt alle kanten op' },
  mega: { icon: '🍄', ms: 0, text: 'Megapaddenstoel!' },
  mini: { icon: '🐜', ms: 0, text: 'Krimpdoos! Je verliest een stuk' },
};
const PU_BAG = ['peper', 'peper', 'spook', 'magneet', 'magneet', 'dronken', 'dronken', 'mega', 'mega', 'mini'];
export const pu = { gen: new Int32Array(PU_N), x: new Float32Array(PU_N), y: new Float32Array(PU_N) };
export function setPu(i, g) {
  pu.gen[i] = g;
  const p = diskPoint(0.05 + hash(i, g, 31) * 0.95, hash(i, g, 32), R - 140);
  pu.x[i] = p.x; pu.y[i] = p.y;
}
export const puKind = (i) => PU_BAG[(hash(i, pu.gen[i], 33) * PU_BAG.length) | 0];
for (let i = 0; i < PU_N; i++) setPu(i, 0);
// effectcode over het netwerk: één letter per actief effect
export const FX_CODE = { peper: 'p', spook: 'g', magneet: 'm', dronken: 'd' };
export const FX_ICON = { p: '🌶️', g: '👻', m: '🧲', d: '🥴' };

/* ---------- Decor ---------- */
export const PLANTS = Array.from({ length: 30 }, (_, i) => {
  const a = (i + hash(600 + i, 1) * 0.6) / 30 * Math.PI * 2, rr = R - 40 - hash(600 + i, 2) * 90;
  return { x: Math.cos(a) * rr, y: Math.sin(a) * rr, h: 50 + hash(600 + i, 3) * 90, n: 2 + ((hash(600 + i, 4) * 3) | 0), ph: hash(600 + i, 5) * 6.28, hue: hash(600 + i, 6) };
});

/* ---------- Spelstatus ---------- */
export const G = {
  // Je eigen vis: een of meer stukken (cells). x, y en m zijn het zwaartepunt en het totaalgewicht.
  me: { alive: false, id: 'me', cells: [], nextCid: 0, x: 0, y: 0, hx: 1, hy: 0, m: START_M, spread: 0, n: '', c: 0, s: 0, maxM: 0, kills: 0 },
  cpus: new Map(),        // id → cpu (bij de host met AI-velden)
  eatenCpus: new Map(),   // id → tot wanneer negeren (net opgegeten, de host weet het nog niet)
  floats: [],             // zwevende "+12"-tekstjes
  bubbles: [],
  onMyCellEaten: null,    // (stuk, door wie) → door de game ingevuld
};

// Vrije plek: zo ver mogelijk van vissen die jou kunnen opeten.
export function spawnPoint(fishes, m) {
  let best = null, bestD = -1;
  for (let k = 0; k < 14; k++) {
    const p = diskPoint(Math.random(), Math.random(), R - 120);
    let dmin = 1e9;
    for (const o of fishes) if (o.m > m * 1.1) dmin = Math.min(dmin, Math.hypot(o.x - p.x, o.y - p.y) - radius(o.m));
    for (const h of HAZARDS) dmin = Math.min(dmin, Math.hypot(h.x - p.x, h.y - p.y) + 150);
    if (dmin > bestD) { bestD = dmin; best = p; }
  }
  return best;
}

export const fmtTime = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
export const fmtMass = (m) => (m < 1000 ? `${Math.round(m)} g` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1).replace('.', ',')} kg`);
