// Pannenrace 3D: een kartracer in 3D met een camera achter je kart.
// 1 tot 4 spelers op één tv (split-screen), aangevuld met CPU-chefs tot 8 karts.
// 12 circuits in 3 bekers (kart3d-tracks.js), decor per thema (kart3d-themes.js), karts en personages (kart3d-models.js),
// eigen kart samenstellen in de garage (../garage.js).
//
// Rijden: GAS vasthouden. DRIFT indrukken = hop; blijf DRIFT vasthouden en stuur om te driften (gas hoeft dan niet,
// de kart geeft zelf gas). Hoe langer je drift, hoe sterker de mini-turbo als je loslaat (blauw → oranje → paars).
// Bijna stilstaand is DRIFT zonder gas remmen/achteruit.
// Schansen: druk DRIFT in de lucht voor een trick en een boost bij de landing. Nitropads geven vanzelf een boost.
import * as THREE from 'three';
import { TRACKS, CUPS, buildTrack, STEP } from './kart3d-tracks.js';
import { THEMES } from './kart3d-themes.js';
import { buildKartModel } from './kart3d-models.js';
import { cleanKart, statsOf, randomKart, CHARACTERS } from '../garage.js';

const DT = 1 / 120;
const ACC = 15, BRAKE = 30, REV = 8, TURN = 2.05, GRAV = 28;
const CLASSES = [
  { value: 0, label: '🥚 Zacht ei', max: 23 },
  { value: 1, label: '🍳 Medium', max: 27 },
  { value: 2, label: '🔥 Hardgekookt', max: 32 },
];
const ITEMS = {
  turbo: { emoji: '🥓', name: 'Spekturbo' },
  turbo3: { emoji: '🥓🥓🥓', name: 'Driedubbel spek' },
  ei: { emoji: '🥚', name: 'Ei' },
  tomaat: { emoji: '🍅', name: 'Tomatenraket' },
  boter: { emoji: '🧈', name: 'Botervlek' },
  peper: { emoji: '🌶️', name: 'Hete peper' },
};
const DRIFT_LVL = [
  { at: 1.0, color: 0x4cc9f0, boost: 0.55, text: '💨 Mini-turbo!' },
  { at: 2.0, color: 0xff7f11, boost: 0.95, text: '🔥 Super mini-turbo!' },
  { at: 3.1, color: 0xc77dff, boost: 1.4, text: '💜 Ultra mini-turbo!' },
];
const ROLLER = {
  farm: [0xfffdf6, 'egg'], canyon: [0xb5663e, 'rock'], ice: [0x5cc45a, 'ball'], beach: [0x6b4423, 'ball'], kitchen: [0xff9f1c, 'ball'],
  cheese: [0xffd166, 'wheel'], grandprix: [0xffd166, 'ball'], volcano: [0x3d2b1f, 'rock'], swamp: [0x7a4a1a, 'ball'], city: [0xe0a54a, 'ball'],
  sky: [0xffffff, 'ball'], park: [0xd9a25f, 'ball'],
};
const SLOW_COLOR = { swamp: 0x9c5a1a, beach: 0xe9c46a, farm: 0x6b4a2b, kitchen: 0x7a3e12 };
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const CPU_CHAR = { '🧇': 'wafel', '🥞': 'pien', '🥐': 'croissant', '🍞': 'toast', '🌭': 'worst', '🧀': 'kaas', '🍄': 'champi' };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fmt = (t) => {
  if (t == null) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}
// Kartstats (0–6) omzetten naar factoren voor de fysica
function tune(st) {
  return {
    max: 0.9 + st.speed * 0.033, acc: 0.7 + st.accel * 0.11, mass: 0.7 + st.weight * 0.15,
    turn: 0.85 + st.handling * 0.055, grip: 0.75 + st.grip * 0.09, off: 0.36 + st.offroad * 0.075,
    mt: 0.8 + st.mt * 0.09, mtBoost: 0.85 + st.mt * 0.05,
  };
}

// ---------- Texturen ----------
function canvasTex(w, h, paint, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function noise(g, w, h, colors, n, r) {
  const rand = rng(99);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length];
    g.globalAlpha = 0.15 + rand() * 0.25;
    g.beginPath(); g.arc(rand() * w, rand() * h, rand() * r + 1, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
}
const roadTex = (color) => canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  noise(g, w, h, ['#000', '#fff'], 900, 2);
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillRect(8, 0, 8, h); g.fillRect(w - 16, 0, 8, h);
  g.fillStyle = 'rgba(255,255,255,.45)';
  g.fillRect(w / 2 - 3, 0, 6, h * 0.45);
}, true);
const curbTex = ([a, b]) => canvasTex(32, 64, (g) => {
  g.fillStyle = a; g.fillRect(0, 0, 32, 32);
  g.fillStyle = b; g.fillRect(0, 32, 32, 32);
}, true);
const groundTex = (a, b, paint) => canvasTex(512, 512, (g, w, h) => {
  if (paint) { paint(g, w, h); return; }
  g.fillStyle = a; g.fillRect(0, 0, w, h);
  noise(g, w, h, [b, '#ffffff', '#000000'], 1400, 9);
}, true);
const checkerTex = () => canvasTex(64, 64, (g) => {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
}, true);
const tagTex = (text, color) => canvasTex(256, 64, (g) => {
  g.font = 'bold 34px Nunito, sans-serif';
  const w = Math.min(250, g.measureText(text).width + 30);
  g.fillStyle = color;
  g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 48, 24); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 33, 230);
});
const boxTex = () => canvasTex(128, 128, (g) => {
  const grd = g.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, '#ffe066'); grd.addColorStop(0.5, '#fb8500'); grd.addColorStop(1, '#f15bb5');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#fff'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118);
  g.fillStyle = '#fff'; g.font = 'bold 90px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('?', 64, 70);
});
const bannerTex = () => canvasTex(1024, 128, (g) => {
  g.fillStyle = '#c8553d'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#ffb703'; g.font = 'bold 84px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('🍳 SPEKMETAI GRAND PRIX 🥓', 512, 68);
});
// Nitropad: pijlen die naar voren wijzen (v = rijrichting)
const boostTex = () => canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#ff7f11'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    const y = 20 + i * 80;
    g.fillStyle = i % 2 ? '#ffe066' : '#fff4c2';
    g.beginPath(); g.moveTo(14, y + 60); g.lineTo(64, y + 10); g.lineTo(114, y + 60); g.lineTo(114, y + 80); g.lineTo(64, y + 30); g.lineTo(14, y + 80); g.fill();
  }
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
}, true);
const rampTex = () => canvasTex(128, 128, (g, w, h) => {
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#2b2d42' : '#ffb703'; g.fillRect(0, i * 16, w, 16); }
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.beginPath(); g.moveTo(30, 100); g.lineTo(64, 30); g.lineTo(98, 100); g.fill();
});
const dotTex = () => canvasTex(64, 64, (g) => {
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
});

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const OFF = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide };

// ---------- Geometrie langs het circuit ----------
function geoOf(pos, uv, idx) {
  const geo = new THREE.BufferGeometry();
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}
// Een vlakke strook van 'inner' tot 'outer' naast de middellijn, alleen tussen punten waar keep() waar is.
function strip(tr, inner, outer, dy, vLen, keep) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < tr.N; i++) {
    const j = (i + 1) % tr.N, a = tr.pts[i], b = tr.pts[j];
    if (!keep(a) || !keep(b)) continue;
    const k = pos.length / 3, v0 = (i * STEP) / vLen, v1 = ((i + 1) * STEP) / vLen;
    pos.push(a.x + a.nx * inner, a.y + dy, a.z + a.nz * inner, a.x + a.nx * outer, a.y + dy, a.z + a.nz * outer,
      b.x + b.nx * inner, b.y + dy, b.z + b.nz * inner, b.x + b.nx * outer, b.y + dy, b.z + b.nz * outer);
    uv.push(0, v0, 1, v0, 0, v1, 1, v1);
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  return geoOf(pos, uv, idx);
}
// Een verticale wand op zijafstand 'lat', van de weghoogte + top tot bottom(p).
function skirt(tr, lat, top, bottom, keep) {
  const pos = [], idx = [];
  for (let i = 0; i < tr.N; i++) {
    const j = (i + 1) % tr.N, a = tr.pts[i], b = tr.pts[j];
    if (!keep(a) || !keep(b)) continue;
    const k = pos.length / 3;
    pos.push(a.x + a.nx * lat, a.y + top, a.z + a.nz * lat, a.x + a.nx * lat, bottom(a), a.z + a.nz * lat,
      b.x + b.nx * lat, b.y + top, b.z + b.nz * lat, b.x + b.nx * lat, bottom(b), b.z + b.nz * lat);
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  return geoOf(pos, null, idx);
}

// ---------- De wereld van een circuit bouwen ----------
function buildWorld(def, tr, theme) {
  const scene = new THREE.Scene();
  const HALF = tr.half, WALL = tr.wall;
  scene.background = new THREE.Color(theme.sky);
  scene.fog = new THREE.Fog(theme.fog, theme.fogNear ?? 90, theme.fogFar ?? 430);
  const [hs, hg, hi] = theme.hemi || [0xffffff, 0x666655, 1.6];
  scene.add(new THREE.HemisphereLight(hs, hg, hi));
  const [sc, si] = theme.sun || [0xffffff, 1.6];
  const sun = new THREE.DirectionalLight(sc, si);
  sun.position.set(80, 150, 60);
  scene.add(sun);

  const gt = groundTex(theme.ground, theme.ground2, theme.groundPaint);
  gt.repeat.set(77, 77);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), lam(0xffffff, { map: gt }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Weg, stoepranden, verhoogde bermen, brugdekken
  const onRoad = (p) => !p.gap;
  const rt = roadTex(theme.road);
  scene.add(new THREE.Mesh(strip(tr, -HALF, HALF, 0.02, 14, onRoad), lam(0xffffff, { map: rt, ...OFF })));
  const ct = curbTex(theme.curb || ['#e63946', '#ffffff']);
  for (const [a, b] of [[-HALF - 1.4, -HALF], [HALF, HALF + 1.4]]) {
    scene.add(new THREE.Mesh(strip(tr, a, b, 0.03, 4, onRoad), lam(0xffffff, { map: ct, ...OFF })));
  }
  const deckMat = lam(theme.deck ?? 0x6b6f80, { side: THREE.DoubleSide });
  const raised = (p) => !p.fall && p.y > 0.25;
  const gt2 = groundTex(theme.ground, theme.ground2);
  gt2.repeat.set(1, 1);
  for (const [a, b] of [[-WALL - 1.6, -HALF - 1.4], [HALF + 1.4, WALL + 1.6]]) {
    scene.add(new THREE.Mesh(strip(tr, a, b, -0.02, 18, raised), lam(0xffffff, { map: gt2, side: THREE.DoubleSide })));
  }
  for (const s of [-1, 1]) scene.add(new THREE.Mesh(skirt(tr, s * (WALL + 1.6), -0.02, () => 0, raised), deckMat));
  const bridge = (p) => p.fall && !p.gap;
  for (const s of [-1, 1]) scene.add(new THREE.Mesh(skirt(tr, s * (HALF + 1.4), 0.03, (p) => p.y - 1.5, bridge), deckMat));
  scene.add(new THREE.Mesh(strip(tr, -HALF - 1.4, HALF + 1.4, -1.5, 18, bridge), deckMat));

  // Afstand tot het circuit, ook enkel tot stukken ver van index 'skip' (voor pijlers onder bruggen)
  const distTo = (x, z, skip = -1, skipSpan = 0) => {
    let bd = Infinity;
    for (let i = 0; i < tr.N; i += 3) {
      if (skip >= 0) { const d = Math.abs(i - skip); if (Math.min(d, tr.N - d) < skipSpan) continue; }
      const p = tr.pts[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) bd = d;
    }
    return Math.sqrt(bd);
  };

  // Pijlers onder bruggen
  if (theme.pillar != null) {
    const pil = [];
    for (let i = 0; i < tr.N; i += 6) {
      const p = tr.pts[i];
      if (!bridge(p) || p.y < 2.5) continue;
      if (distTo(p.x, p.z, i, 25) < HALF + 5) continue; // niet midden op een andere weg
      pil.push(p);
    }
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.4, 1.8, 1, 10), lam(theme.pillar), Math.max(1, pil.length));
    pm.count = pil.length;
    const m = new THREE.Matrix4();
    pil.forEach((p, i) => { m.compose(new THREE.Vector3(p.x, (p.y - 1.5) / 2, p.z), new THREE.Quaternion(), new THREE.Vector3(1, p.y - 1.5, 1)); pm.setMatrixAt(i, m); });
    scene.add(pm);
  }

  // Tunnels: een halve buis over de weg, met ribben
  const tunMat = lam(theme.tunnel ?? 0x8d6e63, { side: THREE.DoubleSide });
  const R = HALF + 3.5, K = 12;
  {
    const pos = [], idx = [];
    for (let i = 0; i < tr.N; i++) {
      const j = (i + 1) % tr.N, a = tr.pts[i], b = tr.pts[j];
      if (!a.tunnel || !b.tunnel) continue;
      const k0 = pos.length / 3;
      for (const p of [a, b]) for (let q = 0; q <= K; q++) {
        const th = (q / K) * Math.PI;
        pos.push(p.x + p.nx * Math.cos(th) * R, p.y + Math.sin(th) * R * 0.75, p.z + p.nz * Math.cos(th) * R);
      }
      for (let q = 0; q < K; q++) idx.push(k0 + q, k0 + q + 1, k0 + K + 1 + q, k0 + q + 1, k0 + K + 2 + q, k0 + K + 1 + q);
    }
    if (idx.length) scene.add(new THREE.Mesh(geoOf(pos, null, idx), tunMat));
    const ribs = tr.pts.filter((p, i) => p.tunnel && i % 4 === 0);
    if (ribs.length) {
      const rg = new THREE.TorusGeometry(R, 0.7, 6, 18, Math.PI);
      const rm = new THREE.InstancedMesh(rg, lam(new THREE.Color(theme.tunnel ?? 0x8d6e63).multiplyScalar(0.7)), ribs.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion();
      ribs.forEach((p, i) => {
        q.setFromEuler(new THREE.Euler(0, Math.atan2(-p.nz, p.nx), 0));
        m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(1, 0.75, 1));
        rm.setMatrixAt(i, m);
      });
      scene.add(rm);
    }
  }

  // Start/finish: dambord en een poort
  const s0 = tr.pts[0];
  const chk = checkerTex();
  chk.repeat.set(tr.width / 2, 1);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(3, tr.width), lam(0xffffff, { map: chk, ...OFF }));
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -s0.ang;
  line.position.set(s0.x, s0.y + 0.05, s0.z);
  scene.add(line);
  const gate = new THREE.Group();
  [-1, 1].forEach((side) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1, 9, 1), lam(0x2b2d42));
    post.position.set(0, 4.5, side * (HALF + 2.5));
    gate.add(post);
  });
  const bt = bannerTex();
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.4, tr.width + 6), [
    lam(0xc8553d), lam(0xc8553d), lam(0xc8553d), lam(0xc8553d), lam(0xffffff, { map: bt }), lam(0xffffff, { map: bt }),
  ]);
  banner.position.y = 8.6;
  banner.rotation.y = Math.PI / 2;
  const bannerWrap = new THREE.Group();
  bannerWrap.add(banner);
  bannerWrap.rotation.y = -Math.PI / 2;
  gate.add(bannerWrap);
  gate.position.set(s0.x, s0.y, s0.z);
  gate.rotation.y = -s0.ang;
  scene.add(gate);

  // Randen: een muurstuk per 8 m, niet op bruggen en niet waar een ander stuk weg dichtbij ligt
  const wallSpots = [];
  for (let i = 0; i < tr.N; i += 4) {
    const p = tr.pts[i];
    if (p.fall) continue;
    for (const side of [-1, 1]) {
      const x = p.x + p.nx * (WALL + 1.2) * side, z = p.z + p.nz * (WALL + 1.2) * side;
      if (distTo(x, z) < WALL - 1) continue;
      wallSpots.push([x, p.y, z, p.ang]);
    }
  }
  const wp = theme.wall ? theme.wall() : { geometry: new THREE.CylinderGeometry(1, 1, 8, 10).rotateZ(Math.PI / 2).translate(0, 1, 0), material: lam(0xe9c46a) };
  const wallMesh = new THREE.InstancedMesh(wp.geometry, wp.material, Math.max(1, wallSpots.length));
  wallMesh.count = wallSpots.length;
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    wallSpots.forEach(([x, y, z, ang], i) => {
      q.setFromEuler(new THREE.Euler(0, -ang, 0));
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      wallMesh.setMatrixAt(i, m);
    });
  }
  scene.add(wallMesh);

  let keepOut = null;
  try { keepOut = theme.extras?.(scene, { tr, distTo: (x, z) => distTo(x, z), rng: rng(7), lam })?.keepOut || null; } catch (e) { console.warn('extras', e); }

  // Decor
  const G = {
    cyl: (rt, rb, h, n = 10) => new THREE.CylinderGeometry(rt, rb, h, n),
    cone: (r, h, n = 9) => new THREE.ConeGeometry(r, h, n),
    sph: (r, n = 12) => new THREE.SphereGeometry(r, n, Math.max(6, n / 2 | 0)),
    box: (x, y, z) => new THREE.BoxGeometry(x, y, z),
    rock: (r) => new THREE.DodecahedronGeometry(r, 0),
  };
  const types = theme.props ? theme.props(G, lam) : [];
  if (types.length) {
    const bag = types.map(() => []);
    const total = types.reduce((s, t) => s + t.w, 0);
    const rand = rng(def.name.length * 97 + 13);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    tr.pts.forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); });
    for (let tries = 0, placed = 0; tries < 5000 && placed < 260; tries++) {
      const x = minX - 150 + rand() * (maxX - minX + 300), z = minZ - 150 + rand() * (maxZ - minZ + 300);
      const d = distTo(x, z);
      if (d < WALL + 6 || d > 170 || keepOut?.(x, z)) continue;
      let r = rand() * total, ti = 0;
      while (r > types[ti].w) { r -= types[ti].w; ti++; }
      bag[ti].push({ x, z, rot: rand() * Math.PI * 2, k: 0.7 + rand() * 0.8 });
      placed++;
    }
    const P = new THREE.Matrix4(), Q = new THREE.Matrix4();
    types.forEach((t, ti) => {
      t.parts.forEach((part) => {
        const im = new THREE.InstancedMesh(part.geo, part.mat, Math.max(1, bag[ti].length));
        im.count = bag[ti].length;
        bag[ti].forEach((o, i) => {
          P.compose(new THREE.Vector3(o.x, 0, o.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, o.rot, 0)), new THREE.Vector3(o.k, o.k, o.k));
          const pp = part.p || [0, 0, 0], ps = part.s || [1, 1, 1], pr = part.r || [0, 0, 0];
          Q.compose(new THREE.Vector3(...pp), new THREE.Quaternion().setFromEuler(new THREE.Euler(...pr)), new THREE.Vector3(...ps));
          im.setMatrixAt(i, P.clone().multiply(Q));
        });
        scene.add(im);
      });
    });
  }

  // Een blikvanger in de buurt van de start, ver genoeg van de weg
  if (theme.landmark) {
    const lm = theme.landmark();
    for (let i = 0; i < tr.N; i += 10) {
      const p = tr.pts[(i + Math.floor(tr.N * 0.12)) % tr.N];
      const x = p.x + p.nx * 70, z = p.z + p.nz * 70;
      if (distTo(x, z) > 60) { lm.position.set(x, 0, z); break; }
    }
    scene.add(lm);
  }
  return scene;
}

// ---------- De race ----------
function createRace(ctx) {
  const trackId = TRACKS[ctx.options.track] ? ctx.options.track : 'pannenkoekpark';
  const def = TRACKS[trackId];
  const theme = THEMES[def.theme] || THEMES.park;
  const tr = buildTrack(def);
  const P = tr.pts, N = tr.N, HALF = tr.half, WALL = tr.wall;
  const laps = +ctx.options.laps || 3;
  const klasse = CLASSES.find((c) => String(c.value) === String(ctx.options.klasse)) || CLASSES[1];
  const MAX = klasse.max;
  const diff = ctx.difficulty ?? 1;
  const send = ctx.send;

  // ---- helpers op het circuit ----
  const wrapI = (i) => ((i % N) + N) % N;
  const at = (i, lat = 0) => {
    const p = P[wrapI(i)];
    return { x: p.x + p.nx * lat, y: p.y, z: p.z + p.nz * lat, ang: p.ang, nx: p.nx, nz: p.nz };
  };
  const nearestGlobal = (x, z, y) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < N; i++) {
      const p = P[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2 + (y == null ? 0 : (p.y - y) ** 2 * 0.5);
      if (d < bd) { bd = d; bi = i; }
    }
    return { i: bi, d: Math.sqrt(bd) };
  };
  const nearestLocal = (x, z, y, from, span) => {
    let bi = from, bd = Infinity;
    for (let j = -span; j <= span; j++) {
      const i = wrapI(from + j);
      const p = P[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2 + (y == null ? 0 : (p.y - y) ** 2 * 0.5);
      if (d < bd) { bd = d; bi = i; }
    }
    return { i: bi, d: Math.sqrt(bd) };
  };
  const circDiff = (a, b) => ((((a - b) % N) + N + N / 2) % N) - N / 2;
  // Hoogte van de weg onder (x,z) rond punt i, en de zijwaartse afstand.
  const surface = (x, z, i) => {
    const p = P[i];
    const along = (x - p.x) * Math.cos(p.ang) + (z - p.z) * Math.sin(p.ang);
    const lat = (x - p.x) * p.nx + (z - p.z) * p.nz;
    const q = P[wrapI(i + (along >= 0 ? 1 : -1))];
    const y = p.y + (q.y - p.y) * Math.min(1, Math.abs(along) / STEP);
    const solid = !p.gap && !(p.fall && Math.abs(lat) > HALF + 1.6);
    return { y, lat, solid };
  };

  // ---- karts ----
  const humans = ctx.players.filter((p) => !p.cpu);
  const usedChars = humans.map((h) => cleanKart(h.kart).char);
  const karts = ctx.players.map((r, i) => {
    const back = 10 + Math.floor(i / 2) * 9;
    const idx = Math.round((tr.L - back) / STEP);
    const p = at(idx, i % 2 ? 3.5 : -3.5);
    let kart;
    if (r.cpu) {
      const want = CPU_CHAR[r.emoji];
      kart = randomKart(Math.random, usedChars);
      if (want && !usedChars.includes(want)) kart.char = want;
      usedChars.push(kart.char);
    } else kart = cleanKart(r.kart);
    return {
      ...r, kart, tn: tune(statsOf(kart)), x: p.x, y: p.y, z: p.z, a: p.ang, vx: 0, vz: 0, vy: 0, air: false,
      seg: wrapI(idx), lastSeg: wrapI(idx), prog: -back, maxProg: -back, off: false, lat: 0,
      spin: 0, spinA: 0, squash: 0, boost: 0, star: 0, item: null, ammo: 0, ghost: 0, fallT: 0, fallRef: p.y,
      drift: 0, charge: 0, hopDir: 0, prevB: false, trick: false, trickWin: 0, trickT: 0, rampAir: false, padCd: 0,
      done: false, time: 0, place: i + 1, finishPlace: 0,
      lapsDone: -1, lapStart: 0, best: null, gasStart: null, steerVis: 0, dv: 0, pitch: 0,
      maxMul: r.cpu ? [0.86, 0.93, 0.985][diff] + Math.random() * 0.03 : 1,
      lane: (Math.random() - 0.5) * 8, botItemT: 0, ai: { s: 0, g: 0, b: 0 }, seekPads: Math.random() < 0.3 + diff * 0.25,
      hud: '', wrongT: 0, lastLapShown: false,
    };
  });
  const views = humans.map((h) => karts.find((k) => k.id === h.id));

  // ---- three.js ----
  const scene = buildWorld(def, tr, theme);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, views.length > 1 ? 1.25 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const wrap = document.createElement('div');
  wrap.className = 'k3';
  wrap.appendChild(renderer.domElement);
  ctx.stage.appendChild(wrap);

  const kartObjs = karts.map((k) => {
    const m = buildKartModel(k.kart);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex(k.name, k.cpu ? 'rgba(43,45,66,.85)' : k.color), depthTest: false }));
    tag.scale.set(4, 1, 1);
    tag.position.y = (m.height || 2.4) + 1.1;
    tag.renderOrder = 5;
    m.group.add(tag);
    const aura = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 10), new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.25, depthWrite: false }));
    aura.position.y = 1.1;
    aura.visible = false;
    m.group.add(aura);
    scene.add(m.group);
    return { ...m, tag, aura };
  });
  // Je eigen naamlabel zie je niet in je eigen beeld (laag 2 + i).
  views.forEach((k, i) => kartObjs[karts.indexOf(k)].tag.layers.set(2 + i));
  kartObjs.forEach((o, i) => { if (!views.includes(karts[i])) o.tag.layers.set(1); });

  const cams = views.map((k, i) => {
    const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 800);
    cam.layers.enable(1);
    views.forEach((_, j) => { if (j !== i) cam.layers.enable(2 + j); });
    return cam;
  });

  // ---- onderdelen op de weg ----
  const place = (i, lat, mesh, dy = 0) => {
    const p = at(i, lat);
    mesh.position.set(p.x, p.y + dy, p.z);
    mesh.rotation.y = -p.ang;
    scene.add(mesh);
    return p;
  };
  // Itemdozen
  const boxGeo = new THREE.BoxGeometry(1.6, 1.6, 1.6);
  const boxMat = new THREE.MeshBasicMaterial({ map: boxTex(), transparent: true, opacity: 0.92 });
  const boxes = [];
  tr.items.forEach((idx) => {
    [-6, -2, 2, 6].forEach((l) => {
      const lat = (l * HALF) / 9;
      const mesh = new THREE.Mesh(boxGeo, boxMat);
      const p = place(idx, lat, mesh, 1.4);
      boxes.push({ x: p.x, y: p.y, z: p.z, t: 0, mesh });
    });
  });
  // Nitropads
  const bTex = boostTex();
  bTex.repeat.set(1, 1);
  const padMat = new THREE.MeshBasicMaterial({ map: bTex, ...OFF });
  tr.boosts.forEach((b) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 7), padMat);
    const g = new THREE.Group();
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -Math.PI / 2;
    g.add(mesh);
    place(b.i, b.lat, g, 0.06);
  });
  // Schansen: een wig van 7 m die oploopt tot 1.5 m
  const rampMat = lam(0xffffff, { map: rampTex(), side: THREE.DoubleSide });
  tr.ramps.forEach((r) => {
    const L = 7, H = 1.5, w = r.w / 2;
    const pos = [-L, 0, -w, -L, 0, w, 0, H, -w, 0, H, w, 0, 0, -w, 0, 0, w];
    const idx = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 0, 2, 4, 1, 5, 3];
    const uv = [0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0];
    const mesh = new THREE.Mesh(geoOf(pos, uv, idx), rampMat);
    const p = place(r.i, r.lat, mesh, 0.02);
    r.y = p.y;
  });
  // Stroop/modder
  const slowMat = new THREE.MeshLambertMaterial({ color: SLOW_COLOR[def.theme] ?? 0x6b4a2b, transparent: true, opacity: 0.85, ...OFF });
  const slows = tr.slow.map((s) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(s.r, 22), slowMat);
    mesh.rotation.x = -Math.PI / 2;
    const g = new THREE.Group();
    g.add(mesh);
    const p = place(s.i, s.lat, g, 0.05);
    return { ...s, x: p.x, z: p.z, y: p.y };
  });
  // Obstakels
  const [rCol, rShape] = ROLLER[def.theme] || [0xd1495b, 'ball'];
  const hazards = tr.hazards.map((h) => {
    const p = at(h.i, h.lat);
    const o = { ...h, x: p.x, y: p.y, z: p.z, p, r: h.r || 2, t: h.phase || 0 };
    if (h.kind === 'roller') {
      const g = rShape === 'wheel' ? new THREE.CylinderGeometry(o.r, o.r, 1.6, 18).rotateX(Math.PI / 2)
        : rShape === 'rock' ? new THREE.DodecahedronGeometry(o.r, 0) : new THREE.SphereGeometry(o.r, 16, 12);
      o.mesh = new THREE.Mesh(g, lam(rCol, { flatShading: rShape === 'rock' }));
      if (rShape === 'egg') o.mesh.scale.set(1, 1.25, 1);
      scene.add(o.mesh);
    } else if (h.kind === 'stomp') {
      o.mesh = new THREE.Group();
      const block = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 5), lam(0xc0c7d1));
      const slot = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.3, 1), lam(0x2b2d42));
      slot.position.y = 1.55;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.5, 5.05), new THREE.MeshBasicMaterial({ color: 0xff5a1f }));
      glow.position.y = -1.3;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 14, 8), lam(0x2b2d42));
      rod.position.y = 8.5;
      o.mesh.add(block, slot, glow, rod);
      scene.add(o.mesh);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, tr.width + 8), lam(0x2b2d42));
      const beamG = new THREE.Group();
      beamG.add(beam);
      place(h.i, 0, beamG, 15.5);
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1, 16, 1), lam(0x2b2d42));
        post.position.set(0, 0, s * (HALF + 3.5));
        const pg = new THREE.Group();
        pg.add(post);
        place(h.i, 0, pg, 8).y;
        post.position.y = 0;
      }
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false, ...OFF }));
      sh.rotation.x = -Math.PI / 2;
      o.shadow = new THREE.Group();
      o.shadow.add(sh);
      place(h.i, h.lat, o.shadow, 0.07);
    } else {
      o.mesh = new THREE.Group();
      const col = new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r * 1.1, 6, 14), lam(def.theme === 'kitchen' ? 0xffffff : theme.pillar ?? 0x8d99ae));
      col.position.y = 3;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.8, o.r, 1.4, 14), lam(def.theme === 'kitchen' ? 0x9aa0a6 : 0xe63946));
      cap.position.y = 6.7;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 1.02, o.r * 1.02, 0.8, 14), lam(0xffb703));
      band.position.y = 1.2;
      o.mesh.add(col, cap, band);
      place(h.i, h.lat, o.mesh);
    }
    return o;
  });

  const shots = []; // eieren en tomaten
  const butter = [];
  const shotGeo = { ei: new THREE.SphereGeometry(0.6, 14, 10), tomaat: new THREE.SphereGeometry(0.75, 14, 10) };
  const shotMat = { ei: lam(0xfffdf6), tomaat: lam(0xe63946) };
  const butterGeo = new THREE.BoxGeometry(2.2, 0.5, 1.6);
  const butterMat = lam(0xffe066);
  const puddleGeo = new THREE.CircleGeometry(2.4, 20);
  const puddleMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.6, depthWrite: false });

  // Deeltjes: vonken, rook, vlammen
  const sparks = [];
  const sparkPool = [];
  const dot = dotTex();
  for (let i = 0; i < 260; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xffffff, transparent: true, depthWrite: false }));
    s.visible = false;
    scene.add(s);
    sparkPool.push(s);
  }
  let sparkCursor = 0;
  function spark(x, y, z, color, speed = 3, life = 0.4, size = 0.5) {
    let s = null;
    for (let n = 0; n < sparkPool.length; n++) {
      const c = sparkPool[(sparkCursor + n) % sparkPool.length];
      if (!c.visible) { s = c; sparkCursor = (sparkCursor + n + 1) % sparkPool.length; break; }
    }
    if (!s) return;
    s.visible = true;
    s.material.color.set(color);
    s.position.set(x, y, z);
    s.scale.set(size, size, 1);
    const a = Math.random() * Math.PI * 2, v = Math.random() * speed;
    sparks.push({ s, vx: Math.cos(a) * v, vy: Math.random() * speed, vz: Math.sin(a) * v, life, max: life, size });
  }

  // ---- HUD ----
  const hudEls = views.map((k) => {
    const el = document.createElement('div');
    el.className = 'k3-view';
    el.innerHTML = `<div class="k3-top"><span class="k3-lap"></span><span class="k3-time"></span></div>
      <div class="k3-item"><span></span></div>
      <div class="k3-place"></div>
      <div class="k3-msg"></div>
      <div class="k3-who" style="--c:${k.color}">${k.emoji} ${k.name.replace(/[<>&]/g, '')}</div>`;
    wrap.appendChild(el);
    return { el, lap: el.querySelector('.k3-lap'), time: el.querySelector('.k3-time'), item: el.querySelector('.k3-item span'),
      itemBox: el.querySelector('.k3-item'), place: el.querySelector('.k3-place'), msg: el.querySelector('.k3-msg'), cache: {} };
  });
  const mapBox = document.createElement('div');
  mapBox.className = 'k3-map';
  mapBox.innerHTML = '<canvas width="260" height="260"></canvas><ol class="k3-stand"></ol>';
  wrap.appendChild(mapBox);
  const mapCtx = mapBox.querySelector('canvas').getContext('2d');
  const standEl = mapBox.querySelector('ol');
  const countEl = document.createElement('div');
  countEl.className = 'k3-count';
  wrap.appendChild(countEl);
  const titleEl = document.createElement('div');
  titleEl.className = 'k3-title';
  const cupName = ctx.options.cupName ? ` · ${ctx.options.cupName}` : '';
  titleEl.innerHTML = `<b>${def.emoji} ${def.name}</b><span>${laps} rondes · ${klasse.label}${cupName}</span>`;
  wrap.appendChild(titleEl);

  // Kaartje van het circuit (een vast beeld; de karts tekenen we er elke frame op)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  P.forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); });
  const mScale = 220 / Math.max(maxX - minX, maxZ - minZ);
  const mx = (x) => 20 + (x - minX) * mScale + (220 - (maxX - minX) * mScale) / 2;
  const mz = (z) => 20 + (z - minZ) * mScale + (220 - (maxZ - minZ) * mScale) / 2;
  const mapBg = document.createElement('canvas');
  mapBg.width = mapBg.height = 260;
  {
    const g = mapBg.getContext('2d');
    g.lineJoin = g.lineCap = 'round';
    const segs = [];
    for (let i = 0; i < N; i++) if (!P[i].gap && !P[wrapI(i + 1)].gap) segs.push(i);
    segs.sort((a, b) => P[a].y - P[b].y); // hoge stukken (bruggen) bovenaan
    for (const pass of [0, 1]) {
      for (const i of segs) {
        const a = P[i], b = P[wrapI(i + 1)];
        g.strokeStyle = pass ? (a.fall ? 'rgba(90,94,120,.95)' : 'rgba(43,45,66,.95)') : 'rgba(255,255,255,.95)';
        g.lineWidth = pass ? 5 : 9;
        g.beginPath(); g.moveTo(mx(a.x), mz(a.z)); g.lineTo(mx(b.x), mz(b.z)); g.stroke();
      }
    }
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(mx(P[0].x), mz(P[0].z), 4, 0, Math.PI * 2); g.fill();
  }

  const msgs = new Map(); // id -> { text, t }
  const flash = (k, text, t = 1.6) => { if (!k.cpu) msgs.set(k.id, { text, t }); };

  // ---- spelregels ----
  let T = -3.6;
  let acc = 0;
  let finished = 0;
  let endT = null;
  let ended = false;
  let hudT = 0;
  let goDone = false;

  function rollItem(k) {
    const n = karts.length;
    const back = n > 1 ? (k.place - 1) / (n - 1) : 0.5; // 0 = eerste, 1 = laatste
    const table = [
      ['turbo', 0.15 + 0.25 * back], ['turbo3', 0.25 * back * back], ['ei', 0.35 - 0.15 * back],
      ['tomaat', back > 0.1 ? 0.22 : 0], ['boter', 0.3 - 0.2 * back], ['peper', back > 0.6 ? 0.12 * back : 0],
    ];
    const total = table.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [id, w] of table) { if ((r -= w) <= 0) return id; }
    return 'ei';
  }
  function giveItem(k, item) {
    k.item = item;
    k.ammo = item === 'turbo3' ? 3 : 1;
    if (k.cpu) k.botItemT = 0.5 + Math.random() * 2.5;
    else send(k.id, { t: 'item', item: ITEMS[item].emoji });
  }
  function endDrift(k) { k.drift = 0; k.charge = 0; k.hopDir = 0; }
  function spin(k, t, why, squash = false) {
    if (k.spin > 0 || k.star > 0 || k.done || k.ghost > 0 || k.fallT > 0) return;
    k.spin = t;
    endDrift(k);
    if (squash) k.squash = t;
    else if (!k.air) { k.vy = 5; k.air = true; }
    if (!k.cpu) { send(k.id, { t: 'buzz', ms: 250 }); flash(k, why || '💫 Oei!'); }
    for (let i = 0; i < 14; i++) spark(k.x, k.y + 1.2, k.z, i % 2 ? 0xffe066 : 0xffffff, 6, 0.6, 0.7);
  }
  function useItem(k) {
    if (!k.item || T < 0 || k.done || k.fallT > 0) return;
    const item = k.item;
    const fx = Math.cos(k.a), fz = Math.sin(k.a);
    k.ammo--;
    if (k.ammo <= 0) k.item = null;
    if (!k.cpu) send(k.id, { t: 'item', item: k.item ? '🥓'.repeat(k.ammo) : null });
    if (item === 'turbo' || item === 'turbo3') {
      k.boost = Math.max(k.boost, 1.3);
      flash(k, '🥓 Spekturbo!', 1);
    } else if (item === 'peper') {
      k.star = 6;
      flash(k, '🌶️ Hete peper!', 1.5);
    } else if (item === 'ei' || item === 'tomaat') {
      const fwd = Math.max(0, k.vx * fx + k.vz * fz);
      const speed = item === 'ei' ? fwd + 30 : 46;
      const mesh = new THREE.Mesh(shotGeo[item], shotMat[item]);
      if (item === 'ei') mesh.scale.set(1, 1.3, 1);
      scene.add(mesh);
      const target = item === 'tomaat' ? karts.find((o) => o.place === k.place - 1) : null;
      shots.push({ kind: item, x: k.x + fx * 3, z: k.z + fz * 3, y: k.y, vx: fx * speed, vz: fz * speed, speed, life: item === 'ei' ? 5 : 7, owner: k, age: 0, target, seg: k.seg, mesh });
    } else if (item === 'boter') {
      const g = new THREE.Group();
      const pud = new THREE.Mesh(puddleGeo, puddleMat);
      pud.rotation.x = -Math.PI / 2;
      pud.position.y = 0.07;
      const blk = new THREE.Mesh(butterGeo, butterMat);
      blk.position.y = 0.3;
      g.add(pud, blk);
      const x = k.x - fx * 3.5, z = k.z - fz * 3.5;
      const sf = surface(x, z, k.seg);
      if (!sf.solid) return;
      g.position.set(x, sf.y, z);
      scene.add(g);
      butter.push({ x, y: sf.y, z, life: 25, owner: k, age: 0, mesh: g });
    }
  }

  // ---- CPU ----
  const ahead = (k, i, max) => { const d = circDiff(i, k.seg); return d > 0 && d < max; };
  function bot(k, dt) {
    const fx = Math.cos(k.a), fz = Math.sin(k.a);
    const fwd = k.vx * fx + k.vz * fz;
    const look = 4 + Math.floor(Math.max(0, fwd) / 2.4);
    let lane = k.lane;
    // Op bruggen en bij schansen dicht bij het midden blijven
    if (P[wrapI(k.seg + look)].fall || P[k.seg].fall) lane = clamp(lane, -2.5, 2.5);
    for (const r of tr.ramps) if (ahead(k, r.i, 40)) lane = r.lat + clamp(lane, -r.w / 4, r.w / 4);
    // Obstakels ontwijken
    for (const h of hazards) {
      if (h.kind === 'roller' || !ahead(k, h.i, 35)) continue;
      if (Math.abs(lane - h.lat) < h.r + 3) lane = h.lat > 0 ? h.lat - h.r - 4 : h.lat + h.r + 4;
    }
    // Nitropads opzoeken
    if (k.seekPads) for (const b of tr.boosts) if (ahead(k, b.i, 45)) lane = b.lat;
    lane = clamp(lane, -HALF + 2, HALF - 2);
    const tp = at(k.seg + look, lane);
    const diffA = wrapAngle(Math.atan2(tp.z - k.z, tp.x - k.x) - k.a);
    const turnAhead = wrapAngle(at(k.seg + look * 2).ang - at(k.seg).ang);
    const curve = Math.abs(turnAhead);
    k.ai.s = clamp(diffA * 2.6, -1, 1);
    k.ai.g = Math.abs(diffA) > 1.6 && fwd > 4 ? 0 : 1;
    // Driften in lange bochten (niet op bruggen zonder rand)
    const risky = P[k.seg].fall || P[wrapI(k.seg + look)].fall || P[wrapI(k.seg + look * 2)].fall;
    if (risky && k.drift) k.ai.b = 0;
    else if (!k.drift && !k.air && !risky && curve > 0.5 && fwd > 15 && Math.random() < dt * (1.5 + diff * 2)) {
      k.ai.b = 1;
      k.ai.s = Math.sign(turnAhead) || 1;
    } else if (k.drift && (curve < 0.22 || Math.sign(turnAhead) !== k.drift)) k.ai.b = 0;
    else if (!k.drift && !k.air) k.ai.b = 0;
    // Trick op een schans
    if (k.air && k.rampAir && !k.trick && k.trickWin < 0.45) k.ai.b = Math.random() < 0.4 + diff * 0.25 ? 1 : 0;
    if (k.item && !k.done) {
      k.botItemT -= dt;
      if (k.botItemT <= 0) { useItem(k); k.botItemT = 0.4 + Math.random(); }
    }
    if (Math.random() < dt * 0.25) k.lane = clamp(k.lane + (Math.random() - 0.5) * 6, -HALF + 3, HALF - 3);
    // Een beetje 'elastiek' zodat races spannend blijven
    if (humans.length && !k.done) {
      const best = Math.max(...views.map((v) => v.prog));
      const gap = best - k.prog;
      k.band = gap > 60 ? 1.07 : gap < -90 ? 0.94 : 1;
    }
  }

  // ---- vallen en terugzetten ----
  function respawn(k) {
    let i = k.seg;
    if (P[i].gap) { let n = 0; while (P[i].gap && n++ < 40) i = wrapI(i + 1); i = wrapI(i + 3); }
    else i = wrapI(i - 2);
    while (P[i].gap) i = wrapI(i + 1);
    const p = P[i];
    k.prog += circDiff(i, k.seg) * STEP;
    k.seg = k.lastSeg = i;
    k.x = p.x; k.z = p.z; k.y = p.y + 3; k.a = p.ang;
    k.vx = k.vz = 0; k.vy = 0; k.air = true; k.fallT = 0; k.ghost = 2; k.spin = 0; k.spinA = 0;
    k.rampAir = false; k.trick = false;
    flash(k, '🥄 De spatel zet je terug', 1.4);
  }

  function physics(k, dt) {
    const auto = k.cpu || k.done;
    if (auto) bot(k, dt);
    const raw = k.input || {};
    const inp = T < 0 ? { s: 0, g: 0, b: 0 } : auto ? k.ai : { s: raw.x || 0, g: raw.a || 0, b: raw.b || 0 };
    const bEdge = !!inp.b && !k.prevB;
    k.prevB = !!inp.b;
    // Raketstart: gas geven net voor GO
    if (T < 0 && !auto) {
      if (raw.a && k.gasStart == null) k.gasStart = T;
      if (!raw.a) k.gasStart = null;
    }
    if (k.ghost > 0) k.ghost -= dt;
    if (k.padCd > 0) k.padCd -= dt;
    if (k.squash > 0) k.squash -= dt;
    // Aan het vallen: geen controle meer
    if (k.fallT > 0) {
      k.fallT -= dt;
      k.vy -= GRAV * dt;
      k.y += k.vy * dt;
      k.x += k.vx * dt * 0.6; k.z += k.vz * dt * 0.6;
      if (k.fallT <= 0) respawn(k);
      return;
    }
    const tn = k.tn;
    let fx = Math.cos(k.a), fz = Math.sin(k.a);
    let fwd = k.vx * fx + k.vz * fz;
    let lat = -k.vx * fz + k.vz * fx;
    const mul = (k.done && !k.cpu ? 0.6 : k.maxMul) * (k.band || 1);
    const boosting = k.boost > 0 || k.star > 0;
    const maxK = MAX * tn.max * mul * (k.boost > 0 ? 1.35 : 1) * (k.star > 0 ? 1.12 : 1) * (k.off && !boosting ? tn.off : 1);
    if (k.spin > 0) {
      k.spin -= dt;
      k.spinA += 12 * dt;
      fwd *= Math.exp(-dt * 3);
      if (k.spin <= 0) k.spinA = 0;
    } else {
      const s = clamp(+inp.s || 0, -1, 1);
      k.steerVis += (s - k.steerVis) * Math.min(1, dt * 10);
      // DRIFT bij snelheid = gas blijft aan (op de gsm kan je duim niet op twee knoppen tegelijk).
      // Enkel (bijna) stilstaand is DRIFT zonder gas remmen en achteruit.
      const driftKey = !!inp.b && fwd > 8;
      const gas = !!inp.g || driftKey;
      // Hop bij het indrukken van DRIFT
      if (bEdge && !k.air && fwd > 5) { k.vy = 4.6; k.air = true; k.hopDir = 0; }
      // Trick in de lucht na een schans
      if (bEdge && k.air && k.rampAir && !k.trick && k.trickWin > 0) {
        k.trick = true; k.trickT = 0;
        flash(k, '✨ Trick!', 0.8);
        for (let i = 0; i < 10; i++) spark(k.x, k.y + 1, k.z, i % 2 ? 0xffe066 : 0x4cc9f0, 5, 0.5, 0.6);
      }
      if (k.air && inp.b && Math.abs(s) > 0.25) k.hopDir = Math.sign(s);
      // Drift starten: DRIFT vasthouden + gas + sturen (tijdens de hop of erna: niet opnieuw klikken)
      if (!k.drift && inp.b && !k.air && fwd > 8) {
        const dir = k.hopDir || (Math.abs(s) > 0.3 ? Math.sign(s) : 0);
        if (dir) { k.drift = dir; k.charge = 0; k.hopDir = 0; }
      }
      if (k.drift) {
        if (!inp.b || fwd < 6) {
          const lvl = [...DRIFT_LVL].reverse().find((l) => k.charge >= l.at);
          if (lvl && fwd >= 6) {
            k.boost = Math.max(k.boost, lvl.boost * tn.mtBoost);
            flash(k, lvl.text, 0.8);
            if (!k.cpu) send(k.id, { t: 'buzz', ms: 40 });
          }
          endDrift(k);
        } else {
          // In de drift: naar binnen sturen = krapper (en sneller opladen), naar buiten = wijder.
          const rel = clamp(s * k.drift, -1, 1);
          const f = 0.45 + 0.37 * (rel + 1);
          k.a += k.drift * TURN * tn.turn * f * dt * (k.air ? 0.4 : 1);
          if (!k.air) k.charge += dt * tn.mt * (0.75 + 0.5 * Math.max(0, rel));
          const lvl = [...DRIFT_LVL].reverse().find((l) => k.charge >= l.at);
          if (Math.random() < 0.7) {
            const col = lvl ? lvl.color : 0xdddddd;
            for (const side of [-1, 1]) spark(k.x - fx * 1.4 + -fz * 1 * side, k.y + 0.35, k.z - fz * 1.4 + fx * 1 * side, col, 2, 0.25, lvl ? 0.6 : 0.35);
          }
        }
      } else {
        const air = k.air ? 0.35 : 1;
        k.a += s * TURN * tn.turn * clamp(fwd / 7, -1, 1) * air * (1 - 0.18 * clamp(fwd / MAX, 0, 1)) * dt;
      }
      if (!k.air) {
        if (gas) fwd += ACC * tn.acc * (boosting ? 2.2 : 1) * (1 - 0.35 * clamp(fwd / maxK, 0, 1)) * dt;
        else if (inp.b) fwd -= (fwd > 1 ? BRAKE : ACC * 0.5) * dt;
        else fwd *= Math.exp(-dt * 0.7);
        // Bergop trager, bergaf sneller
        const sl = P[k.seg].slope * Math.cos(k.a - P[k.seg].ang);
        fwd -= sl * 9 * dt;
        if (fwd > maxK) fwd = maxK + (fwd - maxK) * Math.exp(-dt * 4);
        if (fwd < -REV) fwd = -REV;
      } else if (k.boost > 0 && fwd < maxK) fwd += ACC * dt;
    }
    if (k.boost > 0) k.boost -= dt;
    if (k.star > 0) k.star -= dt;
    lat *= Math.exp(-dt * (k.air ? 0.3 : k.drift ? 2.6 : k.off ? 4 : def.grip * tn.grip));
    fx = Math.cos(k.a); fz = Math.sin(k.a);
    k.vx = fx * fwd - fz * lat;
    k.vz = fz * fwd + fx * lat;
    k.x += k.vx * dt;
    k.z += k.vz * dt;

    // Waar op het circuit? Afsteken levert geen vooruitgang op.
    k.lastSeg = k.seg;
    const l = nearestLocal(k.x, k.z, k.y, k.seg, 12);
    if (l.d < WALL + 12) {
      k.prog += circDiff(l.i, k.seg) * STEP;
      k.seg = l.i;
    } else {
      const g = nearestGlobal(k.x, k.z, k.y);
      k.prog += circDiff(g.i, k.seg) * STEP;
      k.seg = g.i;
    }
    let sf = surface(k.x, k.z, k.seg);
    // Randen (behalve op bruggen)
    const p = P[k.seg];
    if (!p.fall && Math.abs(sf.lat) > WALL) {
      const side = Math.sign(sf.lat);
      const push = Math.abs(sf.lat) - WALL;
      k.x -= p.nx * side * push; k.z -= p.nz * side * push;
      const vn = (k.vx * p.nx + k.vz * p.nz) * side;
      if (vn > 0) { k.vx -= p.nx * side * vn * 1.5; k.vz -= p.nz * side * vn * 1.5; k.vx *= 0.8; k.vz *= 0.8; }
      if (k.drift && vn > 6) endDrift(k);
      sf = surface(k.x, k.z, k.seg);
    }
    k.lat = sf.lat;
    k.off = Math.abs(sf.lat) > HALF + 0.6;
    for (const s of slows) if ((k.x - s.x) ** 2 + (k.z - s.z) ** 2 < s.r * s.r && Math.abs(k.y - s.y) < 2) k.off = true;

    // Hoogte: op de weg blijven, of vliegen
    if (!k.air) {
      if (!sf.solid) { k.air = true; k.vy = 0; }
      else {
        const vyG = (sf.y - k.y) / dt;
        if (k.y + (k.vyG || 0) * dt - sf.y > 0.15 && (k.vyG || 0) > 1.5) { k.air = true; k.vy = k.vyG; }
        else { k.vyG = clamp(vyG, -20, 20); k.y = sf.y; }
      }
    }
    if (k.air) {
      k.vy -= GRAV * dt;
      k.y += k.vy * dt;
      if (k.trickWin > 0) k.trickWin -= dt;
      if (k.trick) k.trickT += dt;
      if (sf.solid && k.y <= sf.y && k.vy <= 0) {
        k.y = sf.y; k.air = false; k.vyG = 0;
        if (k.rampAir) {
          k.boost = Math.max(k.boost, k.trick ? 1.1 : 0.45);
          if (k.trick) flash(k, '✨ Trick-boost!', 0.9);
          k.rampAir = false; k.trick = false;
        }
        for (let i = 0; i < 6; i++) spark(k.x, k.y + 0.3, k.z, 0xffffff, 3, 0.35, 0.6);
      } else if (!sf.solid && k.y < P[k.seg].y - 5) {
        k.fallT = 1.0; k.fallRef = P[k.seg].y; endDrift(k);
        if (!k.cpu) { send(k.id, { t: 'buzz', ms: 300 }); flash(k, '🫠 Naar beneden!', 1.2); }
      }
    }
    // Schansen (ook als je net een klein hopje maakt over een heuveltop)
    if (!k.rampAir && k.y - P[k.seg].y < 1.5) {
      for (const r of tr.ramps) {
        if (circDiff(k.seg, r.i) >= 0 && circDiff(k.lastSeg, r.i) < 0 && Math.abs(sf.lat - r.lat) < r.w / 2 + 0.5 && fwd > 4) {
          k.air = true; k.vy = 7 + Math.max(0, fwd) * 0.24; k.rampAir = true; k.trick = false; k.trickWin = 0.8; endDrift(k);
          if (!k.cpu) send(k.id, { t: 'buzz', ms: 60 });
        }
      }
    }
    if (!k.air) {
      // Nitropads
      for (const b of tr.boosts) {
        if (Math.abs(circDiff(k.seg, b.i)) <= 2 && Math.abs(sf.lat - b.lat) < 2.8) {
          k.boost = Math.max(k.boost, 1.2);
          if (k.padCd <= 0) { flash(k, '⚡ Nitro!', 0.7); if (!k.cpu) send(k.id, { t: 'buzz', ms: 50 }); }
          k.padCd = 0.5;
        }
      }
    }

    const speed = Math.hypot(k.vx, k.vz);
    if (k.off && !k.air && speed > 6 && Math.random() < 0.4) spark(k.x - fx * 1.5, k.y + 0.5, k.z - fz * 1.5, def.theme === 'ice' || def.theme === 'sky' ? 0xffffff : 0xb08455, 2, 0.5, 0.9);
    if (k.boost > 0 && Math.random() < 0.8) spark(k.x - fx * 2, k.y + 0.7, k.z - fz * 2, Math.random() < 0.5 ? 0xfb8500 : 0xffb703, 2, 0.3, 0.7);
    if (k.star > 0 && Math.random() < 0.5) spark(k.x, k.y + 1.2, k.z, 0xff5a1f, 4, 0.4, 0.6);

    if (k.prog > k.maxProg) k.maxProg = k.prog;
    k.wrongT = k.prog < k.maxProg - 20 ? k.wrongT + dt : 0;
    // Rondes
    const lapNow = Math.floor(k.prog / tr.L);
    if (lapNow > k.lapsDone && T > 0) {
      if (lapNow >= 1 && k.lapsDone >= 0) {
        const lt = T - k.lapStart;
        k.best = Math.min(k.best ?? Infinity, lt);
        if (!k.done && lapNow < laps) flash(k, `Ronde ${lapNow + 1}/${laps} · ${fmt(lt)}`, 1.6);
      }
      k.lapsDone = lapNow;
      k.lapStart = T;
      if (lapNow === laps - 1 && !k.lastLapShown && laps > 1) { k.lastLapShown = true; flash(k, '🔔 Laatste ronde!', 2); }
    }
    if (!k.done && k.prog >= laps * tr.L) {
      k.done = true;
      k.time = T;
      k.finishPlace = ++finished;
      k.item = null;
      endDrift(k);
      if (!k.cpu) {
        send(k.id, { t: 'buzz', ms: 400 });
        send(k.id, { t: 'item', item: null });
        flash(k, `🏁 FINISH! ${k.finishPlace}e`, 99);
      }
      for (let i = 0; i < 30; i++) spark(k.x, k.y + 2, k.z, [0xffb703, 0xe63946, 0xffffff, 0x2a7fb8][i % 4], 8, 1.2, 0.8);
    }
  }

  function collide() {
    for (let i = 0; i < karts.length; i++) {
      for (let j = i + 1; j < karts.length; j++) {
        const a = karts[i], b = karts[j];
        if (a.ghost > 0 || b.ghost > 0 || a.fallT > 0 || b.fallT > 0 || Math.abs(a.y - b.y) > 2) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= 2.6 || d === 0) continue;
        if (a.star > 0 && b.star <= 0) spin(b, 1.2, '🌶️ Aangebrand!');
        if (b.star > 0 && a.star <= 0) spin(a, 1.2, '🌶️ Aangebrand!');
        const ma = a.tn.mass, mb = b.tn.mass, wa = mb / (ma + mb), wb = ma / (ma + mb);
        const nx = dx / d, nz = dz / d, push = 2.6 - d;
        a.x -= nx * push * wa; a.z -= nz * push * wa; b.x += nx * push * wb; b.z += nz * push * wb;
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel < 0) {
          const imp = -rel * 1.8;
          a.vx -= nx * imp * wa; a.vz -= nz * imp * wa;
          b.vx += nx * imp * wb; b.vz += nz * imp * wb;
        }
      }
    }
  }

  function hazardStep(dt) {
    for (const h of hazards) {
      h.t += dt;
      if (h.kind === 'roller') {
        const lat = (HALF - h.r - 0.5) * Math.sin((h.t / h.period) * Math.PI * 2);
        const p = at(h.i, lat);
        const roll = (lat - (h.lat || 0)) / h.r;
        h.x = p.x; h.z = p.z; h.y = p.y + h.r; h.lat = lat;
        h.mesh.position.set(h.x, h.y, h.z);
        h.mesh.rotation.set(0, -p.ang, 0);
        h.mesh.rotateX(roll);
      } else if (h.kind === 'stomp') {
        const c = h.t % 2.8; // omhoog 1.5 s, val 0.15 s, onder 0.6 s, omhoog 0.55 s
        const yUp = 7, y = c < 1.5 ? yUp : c < 1.65 ? yUp * (1 - (c - 1.5) / 0.15) : c < 2.25 ? 0 : yUp * ((c - 2.25) / 0.55);
        h.down = y < 1.4;
        h.mesh.position.set(h.x, h.p.y + 1.5 + y, h.z);
        h.mesh.rotation.y = -h.p.ang;
        h.shadow.children[0].material.opacity = 0.15 + 0.4 * (1 - y / yUp);
      }
    }
    for (const k of karts) {
      if (k.fallT > 0 || k.ghost > 0) continue;
      for (const h of hazards) {
        const dx = k.x - h.x, dz = k.z - h.z;
        if (h.kind === 'roller') {
          if (dx * dx + dz * dz < (h.r + 1.2) ** 2 && Math.abs(k.y - h.p.y) < 3) spin(k, 1.3, '💥 Aangereden!');
        } else if (h.kind === 'stomp') {
          const p = h.p, along = dx * Math.cos(p.ang) + dz * Math.sin(p.ang), lat = dx * p.nx + dz * p.nz;
          if (h.down && Math.abs(along) < 3.2 && Math.abs(lat) < 3.2 && Math.abs(k.y - p.y) < 3) spin(k, 1.6, '🍞 Platgedrukt!', true);
        } else {
          const d = Math.hypot(dx, dz), min = h.r + 1.3;
          if (d < min && d > 0 && Math.abs(k.y - h.y) < 4) {
            const nx = dx / d, nz = dz / d;
            k.x = h.x + nx * min; k.z = h.z + nz * min;
            const vn = k.vx * nx + k.vz * nz;
            if (vn < 0) { k.vx -= nx * vn * 1.6; k.vz -= nz * vn * 1.6; k.vx *= 0.7; k.vz *= 0.7; }
            if (k.drift) endDrift(k);
          }
        }
      }
    }
  }

  function step(dt) {
    T += dt;
    if (!goDone && T >= 0) {
      goDone = true;
      karts.forEach((k) => {
        if (k.cpu) { if (Math.random() < 0.3 + diff * 0.2) k.boost = 0.8; return; }
        send(k.id, { t: 'buzz', ms: 150 });
        if (k.gasStart != null && k.gasStart > -1.25 && k.gasStart < -0.45) { k.boost = 1.0; flash(k, '🚀 Raketstart!', 1.4); }
        else if (k.gasStart != null && k.gasStart <= -2.2) { k.spin = 0.7; flash(k, '💨 Doorslaande wielen!', 1.4); }
      });
    }
    karts.forEach((k) => physics(k, dt));
    collide();
    hazardStep(dt);
    // Itemdozen
    for (const bx of boxes) {
      if (bx.t > 0) { bx.t -= dt; continue; }
      for (const k of karts) {
        if (k.done || k.item || k.fallT > 0) continue;
        if ((k.x - bx.x) ** 2 + (k.z - bx.z) ** 2 < 2.6 * 2.6 && Math.abs(k.y - bx.y) < 3.5) {
          bx.t = 3;
          giveItem(k, rollItem(k));
          for (let i = 0; i < 10; i++) spark(bx.x, bx.y + 1.4, bx.z, [0xffe066, 0xf15bb5, 0xfb8500][i % 3], 5, 0.5, 0.6);
          break;
        }
      }
    }
    // Eieren en tomaten
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.age += dt; s.life -= dt;
      const l = nearestLocal(s.x, s.z, s.y, s.seg, 8);
      s.seg = l.i;
      if (s.kind === 'tomaat') {
        // Volg de weg, en stuur op het einde naar je doelwit
        let tx, tz;
        const t = s.target;
        if (t && !t.done && Math.hypot(t.x - s.x, t.z - s.z) < 30) { tx = t.x; tz = t.z; }
        else { const p = at(s.seg + 6); tx = p.x; tz = p.z; }
        const want = Math.atan2(tz - s.z, tx - s.x);
        const cur = Math.atan2(s.vz, s.vx);
        const na = cur + clamp(wrapAngle(want - cur), -4 * dt, 4 * dt);
        s.vx = Math.cos(na) * s.speed; s.vz = Math.sin(na) * s.speed;
      }
      s.x += s.vx * dt; s.z += s.vz * dt;
      const sf = surface(s.x, s.z, s.seg);
      if (s.kind === 'ei' && !P[s.seg].fall && Math.abs(sf.lat) > WALL) {
        const p = P[s.seg], side = Math.sign(sf.lat);
        const vn = (s.vx * p.nx + s.vz * p.nz) * side;
        if (vn > 0) { s.vx -= 2 * vn * p.nx * side; s.vz -= 2 * vn * p.nz * side; }
      }
      s.y = sf.y;
      let hit = false;
      for (const k of karts) {
        if (k === s.owner && s.age < 0.5) continue;
        if ((k.x - s.x) ** 2 + (k.z - s.z) ** 2 < 2.2 * 2.2 && Math.abs(k.y - s.y) < 3) {
          spin(k, s.kind === 'tomaat' ? 1.5 : 1.2, s.kind === 'tomaat' ? '🍅 Tomaat in je gezicht!' : '🥚 Geraakt door een ei!');
          hit = true;
          break;
        }
      }
      s.mesh.position.set(s.x, s.y + 0.8 + Math.abs(Math.sin(s.age * 8)) * (s.kind === 'ei' ? 0.4 : 0.2), s.z);
      s.mesh.rotation.y += dt * 10;
      if (hit || s.life <= 0 || !sf.solid) {
        for (let j = 0; j < 10; j++) spark(s.x, s.y + 1, s.z, s.kind === 'ei' ? (j % 2 ? 0xffffff : 0xffb703) : 0xe63946, 5, 0.5, 0.6);
        scene.remove(s.mesh);
        shots.splice(i, 1);
      }
    }
    // Boter
    for (let i = butter.length - 1; i >= 0; i--) {
      const b = butter[i];
      b.age += dt; b.life -= dt;
      let hit = false;
      for (const k of karts) {
        if (k === b.owner && b.age < 1) continue;
        if ((k.x - b.x) ** 2 + (k.z - b.z) ** 2 < 2.4 * 2.4 && !k.air && Math.abs(k.y - b.y) < 2) { spin(k, 1.1, '🧈 Uitgegleden!'); hit = true; break; }
      }
      if (hit || b.life <= 0) { scene.remove(b.mesh); butter.splice(i, 1); }
    }
    // Plaatsen
    const order = [...karts].sort((a, b) =>
      (a.done && b.done) ? a.finishPlace - b.finishPlace : a.done ? -1 : b.done ? 1 : b.prog - a.prog);
    order.forEach((k, i) => (k.place = i + 1));
    for (const [id, m] of msgs) { m.t -= dt; if (m.t <= 0) msgs.delete(id); }

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25;
      views.forEach((k) => {
        const lap = clamp(Math.floor(k.prog / tr.L) + 1, 1, laps);
        const hud = `${k.place}|${lap}|${k.done}`;
        if (hud !== k.hud) {
          k.hud = hud;
          send(k.id, { t: 'hud', left: k.done ? `🏁 ${k.place}e` : `${k.place}e`, right: k.done ? 'Klaar!' : `Ronde ${lap}/${laps}` });
        }
      });
    }
    // Einde: alle mensen binnen, of 30 s na de eerste aankomst, of na 12 minuten.
    if (endT === null && (views.every((k) => k.done) || (finished && T - order[0].time > 30) || T > 720)) endT = T + 3;
    if (endT !== null && T >= endT && !ended) {
      ended = true;
      const records = [];
      views.forEach((k) => {
        if (k.done) records.push({ key: `kart3d:${trackId}:race:${laps}:${klasse.value}`, label: `3D · ${def.name} · ${laps} rondes · ${klasse.label}`, id: k.id, value: k.time, lower: true, display: fmt(k.time) });
        if (k.best) records.push({ key: `kart3d:${trackId}:lap`, label: `3D · ${def.name} · snelste ronde`, id: k.id, value: k.best, lower: true, display: fmt(k.best) });
      });
      ctx.end({ results: order.map((k) => ({ id: k.id, place: k.place, value: k.done ? fmt(k.time) : 'niet binnen' })), records });
    }
  }

  // ---- tekenen ----
  const viewRects = () => {
    const w = innerWidth, h = innerHeight, n = views.length;
    if (n === 1) return [[0, 0, w, h]];
    if (n === 2) return [[0, 0, w, h / 2], [0, h / 2, w, h / 2]];
    return [[0, 0, w / 2, h / 2], [w / 2, 0, w / 2, h / 2], [0, h / 2, w / 2, h / 2], [w / 2, h / 2, w / 2, h / 2]].slice(0, n);
  };
  let lastSize = '';
  function layout() {
    const size = `${innerWidth}x${innerHeight}`;
    if (size === lastSize) return;
    lastSize = size;
    renderer.setSize(innerWidth, innerHeight);
    viewRects().forEach(([x, y, w, h], i) => {
      cams[i].aspect = w / h;
      cams[i].fov = views.length === 2 ? 55 : 70;
      cams[i].updateProjectionMatrix();
      Object.assign(hudEls[i].el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    });
    // Het kaartje: bij 3 spelers in het lege vak, anders klein in een hoek
    const big = views.length === 3;
    mapBox.classList.toggle('big', big);
    if (big) Object.assign(mapBox.style, { left: `${innerWidth / 2}px`, top: `${innerHeight / 2}px`, width: `${innerWidth / 2}px`, height: `${innerHeight / 2}px`, right: '', bottom: '' });
    else Object.assign(mapBox.style, { left: '', top: '16px', right: '16px', bottom: '', width: '', height: '' });
  }

  const fwdV = new THREE.Vector3();
  let lastRender = performance.now();
  let padScroll = 0;
  function render() {
    const now = performance.now();
    const rdt = Math.min(0.1, (now - lastRender) / 1000);
    lastRender = now;
    layout();
    // Karts bijwerken
    karts.forEach((k, i) => {
      const o = kartObjs[i];
      o.group.position.set(k.x, k.y, k.z);
      k.dv += (k.drift * 0.42 - k.dv) * Math.min(1, rdt * 8);
      o.group.rotation.y = -(k.a + k.spinA + k.dv);
      const p = P[k.seg];
      const wantPitch = k.air ? clamp(k.vy * 0.03, -0.45, 0.35) : Math.atan(p.slope * Math.cos(k.a - p.ang));
      k.pitch += (wantPitch - k.pitch) * Math.min(1, rdt * 8);
      o.tilt.rotation.z = k.pitch;
      o.tilt.rotation.x = -k.steerVis * 0.05 - k.drift * 0.1 + (k.trick ? Math.min(1, k.trickT / 0.45) * Math.PI * 2 : 0);
      o.tilt.scale.y = k.squash > 0 ? 0.35 : 1;
      const spd = k.vx * Math.cos(k.a) + k.vz * Math.sin(k.a);
      o.animate?.({ speed: spd, steer: k.steerVis, dt: rdt, t: T, drift: k.drift, boost: k.boost > 0, air: k.air });
      o.aura.visible = k.star > 0;
      if (k.star > 0) o.aura.scale.setScalar(1 + Math.sin(T * 20) * 0.08);
    });
    boxes.forEach((b) => {
      b.mesh.visible = b.t <= 0;
      b.mesh.rotation.y = T * 1.5;
      b.mesh.rotation.x = T * 0.7;
      b.mesh.position.y = b.y + 1.4 + Math.sin(T * 3 + b.x) * 0.2;
    });
    padScroll = (padScroll + rdt * 1.6) % 1;
    bTex.offset.y = -padScroll;
    // Deeltjes
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= rdt;
      p.s.position.x += p.vx * rdt; p.s.position.y += p.vy * rdt; p.s.position.z += p.vz * rdt;
      p.vy -= 9 * rdt;
      p.s.material.opacity = Math.max(0, p.life / p.max);
      if (p.life <= 0) { p.s.visible = false; sparks.splice(i, 1); }
    }
    // Camera's
    const rects = viewRects();
    renderer.setScissorTest(true);
    views.forEach((k, i) => {
      const cam = cams[i];
      // De camera hangt vast achter de kart en draait soepel mee (ook bij driften en tollen).
      if (k.camA == null) { k.camA = k.a; k.camY = k.y; }
      k.camA += wrapAngle(k.a - k.camA) * (1 - Math.exp(-rdt * 6));
      const baseY = k.fallT > 0 ? Math.max(k.y, k.fallRef - 2) : k.y;
      k.camY += (baseY - k.camY) * (1 - Math.exp(-rdt * 7));
      const back = k.done ? 10 : 7.5;
      cam.position.set(k.x - Math.cos(k.camA) * back, k.camY + 3.8, k.z - Math.sin(k.camA) * back);
      fwdV.set(k.x + Math.cos(k.camA) * 5, k.camY + 1.5, k.z + Math.sin(k.camA) * 5);
      cam.lookAt(fwdV);
      const wantFov = (views.length === 2 ? 55 : 70) + (k.boost > 0 ? 10 : 0);
      if (Math.abs(cam.fov - wantFov) > 0.1) { cam.fov += (wantFov - cam.fov) * 0.1; cam.updateProjectionMatrix(); }
      // Karts en naamlabels vlak voor de camera verbergen, anders vullen ze het hele beeld.
      karts.forEach((o, j) => {
        const d = Math.hypot(o.x - cam.position.x, o.z - cam.position.z);
        const blink = o.ghost > 0 && Math.floor(T * 12) % 2 === 0;
        kartObjs[j].group.visible = (o === k || d > 4.5) && !blink;
        kartObjs[j].tag.visible = d > 14;
      });
      const [x, y, w, h] = rects[i];
      const yy = innerHeight - y - h; // WebGL telt van onder
      renderer.setViewport(x, yy, w, h);
      renderer.setScissor(x, yy, w, h);
      renderer.render(scene, cam);
    });
    renderer.setScissorTest(false);
    drawHud();
  }

  function setText(h, key, el, text) {
    if (h.cache[key] === text) return;
    h.cache[key] = text;
    el.innerHTML = text;
  }
  function drawHud() {
    views.forEach((k, i) => {
      const h = hudEls[i];
      const lap = clamp(Math.floor(k.prog / tr.L) + 1, 1, laps);
      setText(h, 'lap', h.lap, k.done ? '🏁 Klaar' : `Ronde <b>${lap}</b>/${laps}`);
      setText(h, 'time', h.time, fmt(Math.max(0, k.done ? k.time : T)));
      setText(h, 'item', h.item, k.item ? (k.item === 'turbo3' ? '🥓'.repeat(k.ammo) : ITEMS[k.item].emoji) : '');
      h.itemBox.classList.toggle('empty', !k.item);
      setText(h, 'place', h.place, `${k.place}<sup>e</sup>`);
      const m = msgs.get(k.id);
      const wrong = k.wrongT > 1 && !k.done ? '⚠️ Verkeerde richting!' : '';
      setText(h, 'msg', h.msg, wrong || (m ? m.text : ''));
    });
    // Aftellen
    let c = '';
    if (T < 0 && T > -3) c = String(Math.ceil(-T));
    else if (T >= 0 && T < 0.8) c = 'GO!';
    if (countEl.dataset.c !== c) {
      countEl.dataset.c = c;
      countEl.textContent = c;
      countEl.classList.remove('pop');
      void countEl.offsetWidth;
      if (c) countEl.classList.add('pop');
    }
    titleEl.classList.toggle('hidden', T > -0.5);
    // Kaartje en stand
    mapCtx.clearRect(0, 0, 260, 260);
    mapCtx.drawImage(mapBg, 0, 0);
    [...karts].sort((a, b) => b.place - a.place).forEach((k) => {
      mapCtx.fillStyle = k.color;
      mapCtx.beginPath(); mapCtx.arc(mx(k.x), mz(k.z), k.cpu ? 5 : 8, 0, Math.PI * 2); mapCtx.fill();
      if (!k.cpu) { mapCtx.strokeStyle = '#fff'; mapCtx.lineWidth = 2.5; mapCtx.stroke(); }
    });
    const stand = [...karts].sort((a, b) => a.place - b.place)
      .map((k) => `<li class="${k.cpu ? '' : 'me'}" style="--c:${k.color}">${k.place}. ${k.emoji} ${k.name.replace(/[<>&]/g, '')}${k.done ? ' 🏁' : ''}</li>`).join('');
    if (standEl.dataset.s !== stand) { standEl.dataset.s = stand; standEl.innerHTML = stand; }
  }

  return {
    update(dt) {
      acc = Math.min(acc + dt, 0.25);
      while (acc >= DT) { step(DT); acc -= DT; }
    },
    render,
    press(id, key) {
      const k = karts.find((x) => x.id === id);
      if (k && key === 'c') useItem(k);
    },
    refresh(id) {
      const k = karts.find((x) => x.id === id);
      if (!k) return;
      k.hud = '';
      send(id, { t: 'item', item: k.item ? (k.item === 'turbo3' ? '🥓'.repeat(k.ammo) : ITEMS[k.item].emoji) : null });
    },
    destroy() {
      // Kartmodellen delen geometrie en materialen (caches): eerst uit de scène halen, enkel label en aura opruimen.
      kartObjs.forEach((o) => {
        o.tag.material.map?.dispose(); o.tag.material.dispose();
        o.aura.geometry.dispose(); o.aura.material.dispose();
        o.dispose?.();
        o.group.removeFromParent();
      });
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((m) => { m.map?.dispose?.(); m.dispose?.(); });
      });
      renderer.dispose();
      renderer.forceContextLoss?.();
      wrap.remove();
    },
    // Voor tests en debugging
    _debug: { karts, tr, hazards, get T() { return T; } },
  };
}

export default {
  id: 'kart3d',
  title: 'Pannenrace 3D',
  emoji: '🏎️',
  blurb: 'Kartracen in 3D: 12 circuits, 3 bekers, je eigen kart en personage, driften, schansen en nitro. Tot 4 spelers in split-screen.',
  minPlayers: 1,
  maxPlayers: 8,
  maxHumans: 4,
  cpuFill: 8,
  controls: 'race',
  buttons: { a: 'GAS', b: 'DRIFT', c: 'ITEM' },
  garage: true,
  options: [
    { key: 'track', label: 'Circuit', choices: Object.entries(TRACKS).map(([value, t]) => ({ value, label: `${t.emoji} ${t.name}` })) },
    { key: 'klasse', label: 'Klasse', choices: CLASSES.map(({ value, label }) => ({ value, label })) },
    { key: 'laps', label: 'Rondes', choices: [{ value: 3, label: '3' }, { value: 2, label: '2' }, { value: 5, label: '5' }] },
  ],
  cups: CUPS,
  trackName: (id) => (TRACKS[id] ? `${TRACKS[id].emoji} ${TRACKS[id].name}` : id),
  create: (ctx) => createRace(ctx),
};

export { CHARACTERS };
