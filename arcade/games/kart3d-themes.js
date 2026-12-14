// Thema's voor Pannenrace 3D: kleuren, licht, muurstuk, decor, blikvanger en extra's per circuit.
// Alles low-poly; onderdelen worden samengevoegd met vertexkleuren, zodat één decortype maar 1 à 2 tekenopdrachten kost.
import * as THREE from 'three';

const PI = Math.PI, TAU = PI * 2;

// ---------- Vormen ----------
const cyl = (rt, rb, h, n = 10) => new THREE.CylinderGeometry(rt, rb, h, n);
const cylX = (r, len, n = 10) => cyl(r, r, len, n).rotateZ(PI / 2); // as langs x
const cylZ = (r, len, n = 10) => cyl(r, r, len, n).rotateX(PI / 2); // as langs z
const cone = (r, h, n = 9) => new THREE.ConeGeometry(r, h, n);
const sph = (r, n = 8) => new THREE.SphereGeometry(r, n, Math.max(5, (n / 2) | 0));
const half = (r, n = 10) => new THREE.SphereGeometry(r, n, Math.max(4, (n / 3) | 0), 0, TAU, 0, PI / 2); // bovenste helft
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const rock = (r) => new THREE.DodecahedronGeometry(r, 0);
const ico = (r) => new THREE.IcosahedronGeometry(r, 0);
const oct = (r) => new THREE.OctahedronGeometry(r, 0); // voor kleine dingen (bloemen, lichtjes)
const tor = (R, t, arc = TAU, rs = 6, ts = 14) => new THREE.TorusGeometry(R, t, rs, ts, arc); // in het xy-vlak
const prism = (r, len) => new THREE.CylinderGeometry(r, r, len, 3).rotateZ(PI / 2).rotateX(-PI / 2); // dak langs x, punt omhoog
const disc = (r, n = 20) => new THREE.CircleGeometry(r, n).rotateX(-PI / 2);

// Eén onderdeel: geometrie, kleur, positie, schaal, rotatie, soort materiaal.
// Soorten: l = mat, f = facetten, s = glanzend, m = goud/metaal, t = doorschijnend, g = gloeit (onverlicht)
const I = (g, c, p, s, r, k = 'l') => ({ g, c, p, s, r, k });
const ORDER = ['l', 'f', 's', 'm', 't', 'g'];
let MATS = null;
const mats = () => MATS || (MATS = {
  l: new THREE.MeshLambertMaterial({ vertexColors: true }),
  f: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  s: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x555555 }),
  m: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0xffe9a8, emissive: 0x3a2600 }),
  t: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.72 }),
  g: new THREE.MeshBasicMaterial({ vertexColors: true }),
});

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const mat4 = (p, r, s) => new THREE.Matrix4().compose(
  new THREE.Vector3(...(p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))),
  new THREE.Vector3(...(s || [1, 1, 1])));

// Een groep onderdelen verplaatsen/draaien/schalen (nestbaar).
function tf(items, p, r, s) {
  const m = mat4(p, r, s);
  return items.map((it) => ({ ...it, m: it.m ? m.clone().multiply(it.m) : m }));
}

// Onderdelen samenvoegen tot één geometrie met vertexkleuren (+ groepen per materiaalsoort).
function bake(items) {
  const by = {};
  for (const it of items) {
    const g = it.g.index ? it.g.toNonIndexed() : it.g.clone();
    _m.compose(_p.fromArray(it.p || [0, 0, 0]), _q.setFromEuler(_e.set(...(it.r || [0, 0, 0]))), _s.fromArray(it.s || [1, 1, 1]));
    g.applyMatrix4(_m);
    if (it.m) g.applyMatrix4(it.m);
    _c.set(it.c);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    (by[it.k] || (by[it.k] = [])).push({ pos: g.attributes.position.array, nor: g.attributes.normal.array, col });
  }
  const used = ORDER.filter((k) => by[k]);
  let total = 0;
  used.forEach((k) => by[k].forEach((e) => { total += e.pos.length; }));
  const pos = new Float32Array(total), nor = new Float32Array(total), col = new Float32Array(total);
  const geo = new THREE.BufferGeometry();
  let o = 0;
  used.forEach((k, mi) => {
    const start = o / 3;
    for (const e of by[k]) { pos.set(e.pos, o); nor.set(e.nor, o); col.set(e.col, o); o += e.pos.length; }
    geo.addGroup(start, o / 3 - start, mi);
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (used.length === 1) geo.clearGroups();
  geo.computeBoundingSphere();
  const M = mats();
  return { geometry: geo, material: used.length === 1 ? M[used[0]] : used.map((k) => M[k]) };
}
const bakeMesh = (items) => { const b = bake(items); return new THREE.Mesh(b.geometry, b.material); };
const prop = (w, items) => { const b = bake(items); return { w, parts: [{ geo: b.geometry, mat: b.material }] }; };
const group = (...objs) => { const g = new THREE.Group(); objs.forEach((o) => o && g.add(o)); return g; };
// n onderdelen in een cirkel
const around = (n, R, f) => Array.from({ length: n }, (_, i) => f(Math.cos((i / n) * TAU) * R, Math.sin((i / n) * TAU) * R, i, (i / n) * TAU)).flat();

// Veel kopieën van één samengevoegde vorm (1 tekenopdracht per materiaalsoort).
function instanced(b, list) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(b.geometry, b.material, list.length);
  list.forEach((o, i) => {
    _m.compose(_p.set(o.x, o.y || 0, o.z), _q.setFromEuler(_e.set(0, o.ry || 0, 0)),
      _s.set(o.sx ?? o.k ?? 1, o.sy ?? o.k ?? 1, o.sz ?? o.k ?? 1));
    im.setMatrixAt(i, _m);
    if (o.c != null) im.setColorAt(i, _c.set(o.c));
  });
  return im;
}

// ---------- Hulp voor extra's ----------
function bounds(tr) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of tr.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
}
// Willekeurige plekken op dMin..dMax van de weg, minstens sep uit elkaar.
function spots(api, n, dMin, dMax, sep = 0, ok) {
  const B = bounds(api.tr), out = [];
  for (let t = 0; t < n * 60 && out.length < n; t++) {
    const x = B.x0 - dMax + api.rng() * (B.x1 - B.x0 + 2 * dMax);
    const z = B.z0 - dMax + api.rng() * (B.z1 - B.z0 + 2 * dMax);
    const d = api.distTo(x, z);
    if (d < dMin || d > dMax) continue;
    if (ok && !ok(x, z, d)) continue;
    if (sep && out.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < sep * sep)) continue;
    out.push({ x, z, d });
  }
  return out;
}
// Ronde vlakken (vijvers, poelen, meren) samengevoegd tot één mesh. layers: [[kleur, schaal, soort]], de eerste ligt bovenaan.
function pools(api, n, rMin, rMax, layers, y = 0.05) {
  const items = [];
  for (const s of spots(api, n, rMax * 1.2 + 26, 170, rMax * 2.2)) {
    const r = Math.min(rMin + api.rng() * (rMax - rMin), (s.d - 26) / 1.2), sz = 0.7 + api.rng() * 0.5, ry = api.rng() * PI;
    layers.forEach(([c, k, kind], j) => items.push(I(disc(r * k, 18), c, [s.x, y - j * 0.01, s.z], [1, 1, sz], [0, ry, 0], kind || 'l')));
  }
  return items.length ? bakeMesh(items) : null;
}
// Zon of maan aan de horizon (zonder mist), relatief t.o.v. het midden van het circuit.
function skyDisc(api, color, r, dir, y, glow) {
  const B = bounds(api.tr);
  const g = new THREE.Group();
  const mk = (rad, c, op) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(rad, 32),
      new THREE.MeshBasicMaterial({ color: c, fog: false, transparent: op < 1, opacity: op, depthWrite: false }));
    g.add(m); return m;
  };
  if (glow) { mk(r * 1.9, glow, 0.25).position.z = -2; mk(r * 1.4, glow, 0.35).position.z = -1; }
  mk(r, color, 1);
  g.position.set(B.cx + Math.cos(dir) * 430, y, B.cz + Math.sin(dir) * 430);
  g.lookAt(B.cx, y, B.cz);
  return g;
}
// Sterren op een halve bol.
function stars(api, n, color = 0xffffff) {
  const B = bounds(api.tr), pos = [];
  for (let i = 0; i < n; i++) {
    const a = api.rng() * TAU, e = 0.25 + api.rng() * 1.1;
    pos.push(B.cx + Math.cos(a) * Math.cos(e) * 460, 60 + Math.sin(e) * 380, B.cz + Math.sin(a) * Math.cos(e) * 460);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color, size: 2, sizeAttenuation: false, fog: false }));
}
// Zwevende puntjes (vuurvliegjes, vonken).
function sparks(api, n, color, size, yMin, yMax, dMin = 30) {
  const pos = [];
  for (const s of spots(api, n, dMin, 160)) pos.push(s.x, yMin + api.rng() * (yMax - yMin), s.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
}
const now = () => performance.now() / 1000;

// ======================================================================
// 1. Pannenkoekpark: vriendelijk groen park
// ======================================================================
const park = {
  sky: 0x8fd3ff, fog: 0xc9ecff, fogNear: 90, fogFar: 430,
  hemi: [0xffffff, 0x5d7a3a, 1.5], sun: [0xfff2dc, 1.6],
  ground: '#6fbf5e', ground2: '#63b052', road: '#5a5e73', curb: ['#e63946', '#ffffff'],
  deck: 0x6b6f80, pillar: 0x8d99ae, tunnel: 0x3f8f4f, night: false,
  // Lage haag met bloemetjes
  wall: () => bake([
    I(box(7.8, 1.2, 1.7), 0x2f8f46, [0, 0.6, 0]),
    I(cylX(0.85, 7.8, 8), 0x3aa257, [0, 1.2, 0], [1, 0.75, 1]),
    ...[[-2.8, 0xff6fa8], [-0.9, 0xffe066], [1.1, 0xffffff], [3.0, 0xff9f1c]].map(([x, c], i) => I(oct(0.35), c, [x, 1.85, i % 2 ? -0.4 : 0.45])),
  ]),
  props: () => [
    prop(5, [I(cyl(0.5, 0.7, 3, 7), 0x7a4b2a, [0, 1.5, 0]), I(cone(3, 5, 8), 0x2f8f46, [0, 4.6, 0]), I(cone(2.2, 3.6, 8), 0x3fae58, [0, 6.6, 0])]),
    // Spiegeleibloemperk
    prop(2, [
      I(cyl(5, 5.3, 0.35, 16), 0x6b4a2e, [0, 0.18, 0]),
      I(cyl(3.6, 3.9, 0.5, 16), 0xfffdf6, [0.4, 0.45, 0]), I(cyl(2.4, 2.6, 0.5, 14), 0xfffdf6, [-1.6, 0.45, 1.4]),
      I(sph(1.5, 10), 0xffb703, [0.5, 0.72, 0.2], [1, 0.5, 1], null, 's'),
      ...around(7, 4.5, (x, z, i) => [I(oct(0.5), [0xff6fa8, 0xb5179e, 0xe63946][i % 3], [x, 0.7, z])]),
    ]),
    // Pannenkoekentoren met stroop en boter
    prop(2, [
      ...[0, 1, 2, 3].map((i) => I(cyl(2.6, 2.6, 0.5, 16), i % 2 ? 0xd9a25f : 0xe3b06d, [0, 0.3 + i * 0.55, 0])),
      I(cyl(2.66, 2.5, 0.18, 16), 0x8a4b14, [0, 2.48, 0], null, null, 's'),
      I(box(0.3, 1.1, 0.3), 0x8a4b14, [2.55, 2.0, 0], null, null, 's'), I(box(0.3, 0.8, 0.3), 0x8a4b14, [-1.3, 2.15, 2.25], null, null, 's'),
      I(box(1.2, 0.5, 1.2), 0xffe08a, [0, 2.8, 0], null, [0, 0.4, 0]),
    ]),
    prop(3, [I(sph(1.8, 8), 0x3f9a4f, [0, 1, 0], [1.3, 0.8, 1]), I(sph(1.3, 8), 0x4caf5a, [1.5, 0.8, 0.6])]),
    // Sinaasappelboompje
    prop(2, [
      I(cyl(0.35, 0.5, 3.4, 6), 0x7a4b2a, [0, 1.7, 0]), I(sph(2.6, 10), 0x2f9a4a, [0, 4.6, 0]),
      ...[[1.9, 5.2, 1.2], [-1.6, 4.2, 1.6], [0.4, 6.4, -1.6], [-1.2, 5.6, -1.8], [2.2, 3.9, -0.8]].map((p) => I(oct(0.42), 0xff9f1c, p)),
    ]),
  ],
  // Reuzenpan met spiegelei op een vuurkuil, met een spatel als vlag
  landmark: () => group(bakeMesh([
    I(cyl(13, 14, 4.5, 16), 0x8a817c, [0, 2.25, 0], null, null, 'f'),
    ...around(6, 6, (x, z, i) => [I(cone(2.2, 5, 6), i % 2 ? 0xffd166 : 0xff7b00, [x, 5, z], null, null, 'g')]),
    I(cyl(14, 12, 3, 32), 0x2b2d42, [0, 7.5, 0], null, null, 's'),
    I(cyl(13, 13, 0.2, 32), 0x3d4059, [0, 9.05, 0]),
    I(cyl(8, 8.5, 0.6, 24), 0xfffdf6, [-1, 9.3, 0]), I(cyl(5, 5.4, 0.6, 20), 0xfffdf6, [4, 9.3, 3.5]),
    I(sph(3.4, 16), 0xffb703, [-1.5, 9.8, -0.5], [1, 0.5, 1], null, 's'),
    ...[0, 1, 2, 3].map((i) => I(box(2.8, 0.5, 2.4), 0xc0392b, [2.5 + i * 2.5, 9.6, -7.5], null, [0, 0, i % 2 ? 0.25 : -0.25])),
    ...[0, 1, 2, 3].map((i) => I(box(2.82, 0.52, 0.6), 0xffe1d0, [2.5 + i * 2.5, 9.6, -7.2], null, [0, 0, i % 2 ? 0.25 : -0.25])),
    I(box(15, 1.4, 2.4), 0x3d405b, [20.5, 8, 0]), I(box(6, 1.9, 3), 0x6b3e26, [26, 8, 0]),
    // spatel
    I(box(0.9, 20, 0.5), 0x9c6b3d, [-18, 10, -9]), I(box(7, 9, 0.5), 0xc8ccd4, [-18, 24, -9], null, null, 's'),
    ...[-2, 0, 2].map((x) => I(box(0.6, 5, 0.55), 0x555a66, [-18 + x, 24.5, -9])),
  ])),
  // Vijvers met een zandrand
  extras: (scene, api) => {
    const m = pools(api, 4, 8, 14, [[0x4aa3df, 1, 's'], [0xd9c08c, 1.15]], 0.06);
    if (m) scene.add(m);
  },
};

// ======================================================================
// 2. Spekcanyon: rode woestijn met spekrotsen
// ======================================================================
const baconBand = (len, w, d) => [I(box(len, w, d), 0xc0392b), I(box(len + 0.05, w * 0.28, d + 0.05), 0xffe1d0, [0, w * 0.18, 0])];
const canyon = {
  sky: 0xffb38a, fog: 0xffd2a8, fogNear: 110, fogFar: 480,
  hemi: [0xffe8d0, 0x8a4a30, 1.5], sun: [0xffe2b0, 1.8],
  ground: '#d98b5f', ground2: '#c97b50', road: '#6b5248', curb: ['#d1495b', '#ffe1d0'],
  deck: 0x7a4a36, pillar: 0xb5663e, tunnel: 0x9c4a2e, night: false,
  wall: () => bake([
    I(rock(1.6), 0x9c3b25, [-2.6, 1.1, 0], [1.4, 0.9, 1], [0, 0.4, 0], 'f'),
    I(rock(1.4), 0xb5482c, [0.4, 1.0, 0.15], [1.1, 1, 1], [0.5, 0, 0], 'f'),
    I(rock(1.7), 0x8c2f1b, [3.0, 1.2, -0.1], [1.2, 0.95, 0.9], [0, 1, 0.3], 'f'),
  ]),
  props: () => [
    prop(5, [I(rock(3), 0xc8553d, [0, 3, 0], [1, 2, 1], null, 'f'), I(rock(1.8), 0xd9774e, [0.4, 7.2, 0.2], [1, 1.2, 1], [0.4, 0, 0], 'f')]),
    // Tafelberg met strepen
    prop(3, [
      I(cyl(6, 8, 10, 7), 0xb5663e, [0, 5, 0], null, null, 'f'), I(cyl(7.3, 7.7, 1.4, 7), 0x9c4a2e, [0, 3, 0], null, null, 'f'),
      I(cyl(6.2, 6.2, 0.8, 7), 0xe08a5a, [0, 10.2, 0], null, null, 'f'),
    ]),
    // Golvende spekrots
    prop(2, [0, 1, 2, 3].flatMap((i) => tf(baconBand(3.2, 8, 1), [i * 2.7 - 4, 4, (i % 2) * 1.1], [0, i % 2 ? -0.6 : 0.6, 0]))),
    // Cactus met bloem
    prop(2, [
      I(cyl(0.6, 0.7, 5, 8), 0x4a8f3a, [0, 2.5, 0]), I(sph(0.6, 8), 0x4a8f3a, [0, 5, 0]),
      I(cylX(0.4, 1.4, 8), 0x4a8f3a, [0.9, 2.4, 0]), I(cyl(0.4, 0.4, 1.8, 8), 0x4a8f3a, [1.6, 3.2, 0]),
      I(cylX(0.35, 1.2, 8), 0x4a8f3a, [-0.8, 3.1, 0]), I(cyl(0.35, 0.35, 1.3, 8), 0x4a8f3a, [-1.4, 3.7, 0]),
      I(sph(0.35, 6), 0xff6fa8, [0, 5.55, 0]),
    ]),
    prop(2, [I(ico(1.2), 0x8a8a4a, [0, 0.8, 0], [1.4, 0.8, 1.2], null, 'f'), I(ico(0.8), 0x9a9a5a, [1.2, 0.5, 0.4], null, null, 'f')]),
  ],
  // Losstaande spekboog tussen twee rotszuilen
  landmark: () => {
    const items = [
      ...[-20, 20].flatMap((x, i) => [I(cyl(4.5, 6.5, 30, 7), i ? 0xb5482c : 0xc8553d, [x, 15, 0], null, [0, i, 0], 'f'),
        I(cyl(6.8, 7, 1.6, 7), 0x9c3b25, [x, 9, 0], null, [0, i, 0], 'f'), I(cyl(5.4, 5.6, 1.4, 7), 0xe08a5a, [x, 21, 0], null, [0, i, 0], 'f'),
        I(rock(3), 0xd9774e, [x + 4, 1.5, 4], null, null, 'f')]),
      I(rock(3), 0x9c3b25, [-25, 2, 5], null, null, 'f'), I(rock(2.4), 0xc8553d, [24, 1.5, -6], null, null, 'f'),
      I(rock(2), 0xd9774e, [-14, 1.2, -6], null, null, 'f'),
    ];
    const R = 20, n = 10;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * PI;
      const r = a + PI / 2;
      const p = [Math.cos(a) * R, 28 + Math.sin(a) * R, Math.sin(i * 1.7) * 1.2];
      items.push(I(box(7, 3, 7), 0xc0392b, p, null, [0, 0, r]));
      items.push(I(box(7.05, 0.8, 7.05), 0xffe1d0, [p[0] + Math.cos(a) * 0.6, p[1] + Math.sin(a) * 0.6, p[2]], null, [0, 0, r]));
      items.push(I(box(7.05, 0.5, 7.05), 0xffc2b0, [p[0] - Math.cos(a) * 0.9, p[1] - Math.sin(a) * 0.9, p[2]], null, [0, 0, r]));
    }
    return group(bakeMesh(items));
  },
  // Verre tafelbergen rondom
  extras: (scene, api) => {
    const b = bake([I(cyl(1, 1.25, 1, 7), 0xb5663e, [0, 0.5, 0], null, null, 'f'), I(cyl(1.2, 1.22, 0.12, 7), 0x9c4a2e, [0, 0.35, 0], null, null, 'f'),
      I(cyl(1.02, 1.02, 0.06, 7), 0xe08a5a, [0, 1.0, 0], null, null, 'f')]);
    scene.add(instanced(b, spots(api, 26, 190, 380, 50).map((s) => ({
      x: s.x, z: s.z, ry: api.rng() * TAU, sx: 18 + api.rng() * 30, sy: 25 + api.rng() * 45, sz: 18 + api.rng() * 30,
      c: [0xffffff, 0xf0d0c0, 0xffe0d0][(api.rng() * 3) | 0],
    }))));
  },
};

// ======================================================================
// 3. IJskastcircuit: binnenin een reuzenkoelkast
// ======================================================================
const ice = {
  sky: 0xcfe9ff, fog: 0xeaf6ff, fogNear: 90, fogFar: 430,
  hemi: [0xffffff, 0xa0c8e8, 1.7], sun: [0xffffff, 1.3],
  ground: '#eef7fd', ground2: '#dbeaf5', road: '#7f9bb8', curb: ['#2a7fb8', '#ffffff'],
  deck: 0x9fb8cf, pillar: 0xdbeaf5, tunnel: 0xbfe6ff, night: false,
  // IJsblokken met rijp
  wall: () => bake([
    I(box(3.7, 2.2, 2.2), 0xa8dcff, [-1.95, 1.1, 0], null, [0, 0.05, 0], 't'),
    I(box(3.7, 2.6, 2.0), 0xc4e8ff, [1.95, 1.3, 0], null, [0, -0.04, 0], 't'),
    I(box(3.6, 0.25, 2.1), 0xffffff, [-1.95, 2.3, 0]), I(box(3.6, 0.25, 1.9), 0xffffff, [1.95, 2.7, 0]),
  ]),
  props: () => [
    prop(4, [I(box(4, 4, 4), 0xbfe6ff, [0, 2, 0], null, [0, 0.4, 0], 't'), I(box(2.4, 2.4, 2.4), 0xd6f0ff, [3, 1.2, 1.5], null, [0.3, 0.9, 0.2], 't')]),
    prop(3, [
      I(sph(1.1, 10), 0x5cc45a, [0, 1.1, 0], null, null, 's'), I(sph(1.1, 10), 0x4fb84d, [2, 1.1, 0.6], null, null, 's'),
      I(sph(1.1, 10), 0x67cf63, [0.9, 1.1, -1.6], null, null, 's'), I(sph(1.0, 10), 0x58bf55, [0.8, 2.7, -0.3], null, null, 's'),
    ]),
    // Melkpak
    prop(2, [
      I(box(3, 7, 3), 0xffffff, [0, 3.5, 0]), I(box(3.05, 2, 3.05), 0x2a7fb8, [0, 5, 0]),
      I(prism(1.75, 3.0), 0xffffff, [0, 7.85, 0], [1, 1.1, 1]), I(box(0.3, 1, 3.05), 0x2a7fb8, [0, 9.2, 0]),
    ]),
    prop(3, [I(sph(2.5, 10), 0xffffff, [0, 0.6, 0], [1.4, 0.5, 1.2]), I(sph(1.4, 8), 0xf4fbff, [2.4, 0.4, 0.8], [1.2, 0.5, 1])]),
    // Pakje boter
    prop(2, [I(box(4.2, 1.4, 2.6), 0xffe08a, [0, 0.9, 0]), I(box(4.4, 0.25, 2.8), 0xd8dde6, [0, 0.12, 0], null, null, 's'),
      I(box(4.25, 0.5, 2.65), 0xf4c430, [0, 1.2, 0])]),
  ],
  // Reuzenmelkfles met ijsblokken
  landmark: () => group(bakeMesh([
    I(cyl(7, 7, 26, 24), 0xffffff, [0, 13, 0], null, null, 's'), I(cyl(3, 6.8, 6, 24), 0xffffff, [0, 29, 0], null, null, 's'),
    I(cyl(3.2, 3.2, 2, 24), 0x2a7fb8, [0, 33, 0]), I(cyl(7.1, 7.1, 8, 24), 0x2a7fb8, [0, 13, 0]),
    I(cyl(7.12, 7.12, 1.2, 24), 0xffffff, [0, 13, 0]),
    I(box(6, 6, 6), 0xbfe6ff, [12, 3, 4], null, [0, 0.5, 0], 't'), I(box(5, 5, 5), 0xd6f0ff, [-11, 2.5, -6], null, [0, 1.1, 0], 't'),
    I(box(4, 4, 4), 0xbfe6ff, [11, 8, 3], null, [0.4, 0.2, 0.3], 't'),
  ])),
  // Wanden van de koelkast met glazen schappen en een lichtstrip
  extras: (scene, api) => {
    const B = bounds(api.tr), off = 150;
    const W = B.x1 - B.x0 + off * 2, D = B.z1 - B.z0 + off * 2;
    const wall = (len) => bake([
      I(box(len, 170, 4), 0xf4f9ff, [0, 85, 0]),
      I(box(len, 1.5, 36), 0xbfe6ff, [0, 45, -18], null, null, 't'), I(box(len, 1.5, 36), 0xbfe6ff, [0, 100, -18], null, null, 't'),
      I(box(len, 3, 0.6), 0xe0f4ff, [0, 150, -2.4], null, null, 'g'),
    ]);
    const bx = wall(W), bz = wall(D);
    [[B.cx, B.z0 - off, 0, bx], [B.cx, B.z1 + off, PI, bx], [B.x0 - off, B.cz, PI / 2, bz], [B.x1 + off, B.cz, -PI / 2, bz]].forEach(([x, z, ry, b]) => {
      const m = new THREE.Mesh(b.geometry, b.material);
      m.position.set(x, 0, z); m.rotation.y = ry;
      scene.add(m);
    });
  },
};

// ======================================================================
// 4. Koffiekust: strand bij zonsondergang
// ======================================================================
const beach = {
  sky: 0xff9f80, fog: 0xffc4a3, fogNear: 100, fogFar: 460,
  hemi: [0xffd6c0, 0x9a6a50, 1.5], sun: [0xffc08a, 1.7],
  ground: '#e9c46a', ground2: '#dcb55c', road: '#5d5a6e', curb: ['#f15bb5', '#ffffff'],
  deck: 0x6e5a5a, pillar: 0xd9b38c, tunnel: 0x8a5a3a, night: false,
  // Gestreept windscherm op een zandrichel
  wall: () => bake([
    I(cylX(0.8, 8, 8), 0xe2bc62, [0, 0.1, 0], [1, 0.6, 1.4]),
    ...[-3.9, -1.3, 1.3, 3.9].map((x) => I(cyl(0.12, 0.14, 2.8, 5), 0x8a5a3a, [x, 1.4, 0])),
    ...[-2.6, 0, 2.6].map((x, i) => I(box(2.5, 1.7, 0.14), [0xf15bb5, 0xffffff, 0x4cc9f0][i], [x, 1.55, 0])),
  ]),
  props: () => [
    prop(5, [I(cyl(0.4, 0.6, 9, 7), 0x9c6b3d, [0, 4.5, 0], null, [0, 0, 0.12]),
      ...[0, 1, 2, 3, 4].map((i) => I(box(5, 0.2, 1.2), 0x2e9e5b, [Math.cos(i * 1.26) * 2.2 + 0.5, 8.8, Math.sin(i * 1.26) * 2.2], null, [0, -i * 1.26, -0.35])),
      I(sph(0.45, 6), 0x6b4a2e, [0.9, 8.4, 0.4]), I(sph(0.45, 6), 0x6b4a2e, [0.6, 8.3, -0.5])]),
    prop(2, [I(cyl(2.6, 2.2, 4, 16), 0xffffff, [0, 2, 0]), I(cyl(2.4, 2.4, 0.2, 16), 0x5b3a29, [0, 3.8, 0], null, null, 's'),
      I(tor(1.1, 0.3), 0xffffff, [2.8, 2.2, 0]), I(cyl(3.6, 3.4, 0.25, 16), 0xf3e6cf, [0, 0.12, 0])]),
    // Parasol met strepen
    prop(3, [I(cyl(0.12, 0.12, 4.4, 6), 0xeeeeee, [0, 2.2, 0]),
      I(cone(3.02, 1.42, 12), 0xf15bb5, [0, 4.4, 0]), I(cone(1.8, 0.86, 12), 0xffffff, [0, 4.69, 0]), I(cone(0.7, 0.34, 12), 0xf15bb5, [0, 4.98, 0]),
      I(box(3.4, 0.3, 1.4), 0x4cc9f0, [1.8, 0.4, 1.6], null, [0, 0.4, 0])]),
    prop(2, [I(sph(2, 8), 0xd9a25f, [0, 0.8, 0], [1.6, 0.6, 1]), I(sph(1.3, 8), 0xe6b56f, [2.2, 0.5, 0.8], [1.4, 0.5, 1])]),
    // Zandkasteel van suikerklontjes
    prop(1, [I(box(4, 1.5, 4), 0xf1d9a0, [0, 0.75, 0]), I(box(2.4, 1.5, 2.4), 0xf6e3b4, [0, 2.25, 0]), I(box(1.2, 1.2, 1.2), 0xfff3d6, [0, 3.6, 0]),
      I(cyl(0.05, 0.05, 1.6, 4), 0x444444, [0, 4.8, 0]), I(box(0.9, 0.5, 0.05), 0xe63946, [0.45, 5.3, 0])]),
  ],
  // Reuzenkoffiekop met schotel, lepeltje en stoom
  landmark: () => group(bakeMesh([
    I(cyl(22, 22, 1, 32), 0xf3e6cf, [0, 0.5, 0]), I(cyl(14, 11, 18, 32), 0xffffff, [0, 10, 0], null, null, 's'),
    I(cyl(13.2, 13.2, 0.5, 32), 0x5b3a29, [0, 18.6, 0], null, null, 's'), I(cyl(6, 6, 0.55, 20), 0xd9a25f, [2, 18.7, 2]),
    I(tor(6, 1.8, TAU, 10, 24), 0xffffff, [15, 10, 0]), I(cyl(14.1, 13.6, 2, 32), 0x4cc9f0, [0, 15, 0]),
    I(box(16, 0.6, 2), 0xc8ccd4, [8, 1.4, 15], null, [0, -0.5, 0], 's'),
    I(sph(3, 8), 0xffffff, [0, 23, 0], null, null, 't'), I(sph(3.6, 8), 0xffffff, [2, 28, 1], null, null, 't'), I(sph(4.2, 8), 0xffffff, [-1, 34, 0], null, null, 't'),
  ])),
  // De zee aan de kant met de grootste z, met schuimrand, bootjes en de ondergaande zon
  extras: (scene, api) => {
    const B = bounds(api.tr);
    let seaZ = B.z1 + 45;
    // schuif de kust op zodat ze overal minstens 45 m van de weg ligt
    for (let x = B.x0 - 200; x <= B.x1 + 200; x += 20) while (api.distTo(x, seaZ) < 45) seaZ += 5;
    const W = 2000, D = 900;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-PI / 2), new THREE.MeshPhongMaterial({ color: 0x2a8fc6, shininess: 90, specular: 0xffc4a3 }));
    sea.position.set(B.cx, 0.06, seaZ + 30 + D / 2);
    const shallow = new THREE.Mesh(new THREE.PlaneGeometry(W, 34).rotateX(-PI / 2), new THREE.MeshLambertMaterial({ color: 0x4cc9c0 }));
    shallow.position.set(B.cx, 0.07, seaZ + 15);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(W, 4).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff6ea }));
    foam.position.set(B.cx, 0.08, seaZ);
    scene.add(sea, shallow, foam);
    const boat = bake([I(box(8, 1.6, 3), 0xffffff, [0, 0.8, 0]), I(box(8.1, 0.4, 3.1), 0xe63946, [0, 1.2, 0]),
      I(cyl(0.15, 0.15, 9, 5), 0x8a5a3a, [0, 5.5, 0]), I(cone(3, 7.5, 3), 0xfff6ea, [1.4, 6, 0], [1, 1, 0.15])]);
    scene.add(instanced(boat, [0, 1, 2, 3].map((i) => ({ x: B.cx - 220 + i * 150 + api.rng() * 60, z: seaZ + 90 + api.rng() * 180, ry: api.rng() * TAU }))));
    scene.add(skyDisc(api, 0xffd27a, 38, PI / 2, 26, 0xff8c5a));
    return { keepOut: (x, z) => z > seaZ - 10 };
  },
};

// ======================================================================
// 5. Kippenren: boerenland
// ======================================================================
const farm = {
  sky: 0x9ad8ff, fog: 0xd8f0d0, fogNear: 100, fogFar: 460,
  hemi: [0xffffff, 0x6a7a30, 1.5], sun: [0xfff0c8, 1.7],
  ground: '#8cc152', ground2: '#a9c95a', road: '#6a6158', curb: ['#c0392b', '#f5f0e1'],
  deck: 0x7a5a3a, pillar: 0x9a6a3a, tunnel: 0xa33b2a, night: false,
  // Twee ronde hooibalen met een touwtje
  wall: () => bake([
    ...[-2.1, 2.1].flatMap((x) => [I(cylZ(1.15, 2.3, 8), 0xe9c46a, [x, 1.15, 0]), I(cylZ(0.6, 2.32, 6), 0xc99f45, [x, 1.15, 0])]),
  ]),
  props: () => [
    // Rode schuur
    prop(2, [
      I(box(10, 7, 8), 0xb83b2e, [0, 3.5, 0]), I(prism(4.9, 10.6), 0x6d6875, [0, 9.45, 0]),
      I(box(0.2, 4.6, 3.6), 0xf5f0e1, [5.05, 2.3, 0]), I(box(0.22, 4.2, 3.2), 0x8c2a20, [5.06, 2.1, 0]),
      I(box(0.24, 0.3, 4.4), 0xf5f0e1, [5.07, 2.1, 0], null, [0.84, 0, 0]), I(box(0.24, 0.3, 4.4), 0xf5f0e1, [5.07, 2.1, 0], null, [-0.84, 0, 0]),
      I(box(0.2, 1.4, 1.4), 0xf5f0e1, [5.05, 7.6, 0]),
    ]),
    prop(3, [I(cyl(2.2, 2.6, 2.4, 10), 0xe9c46a, [0, 1.2, 0]), I(cone(2.6, 2.6, 10), 0xdcb050, [0, 3.7, 0])]),
    // Kippenhok met twee kippen
    prop(2, [
      ...[[-1.3, -1], [1.3, -1], [-1.3, 1], [1.3, 1]].map(([x, z]) => I(box(0.25, 1, 0.25), 0x6b4a2e, [x, 0.5, z])),
      I(box(3, 2, 2.4), 0xf2d49b, [0, 2, 0]), I(prism(1.7, 3.4), 0xb83b2e, [0, 3.85, 0], [1, 0.8, 1]),
      I(box(0.1, 0.9, 0.7), 0x3a2a1a, [1.55, 1.8, 0]), I(box(1.6, 0.12, 0.6), 0x9c6b3d, [2.2, 0.6, 0], null, [0, 0, -0.6]),
      ...[[-2.6, 1.2, 1], [2.9, -1.4, -1]].flatMap(([x, z, d]) => [I(sph(0.45, 8), 0xffffff, [x, 0.45, z], [1.2, 1, 0.9]),
        I(sph(0.25, 6), 0xffffff, [x + 0.45 * d, 0.85, z]), I(box(0.12, 0.22, 0.08), 0xe63946, [x + 0.45 * d, 1.12, z]),
        I(cone(0.08, 0.2, 4), 0xffb703, [x + 0.7 * d, 0.85, z], null, [0, 0, -PI / 2 * d])]),
    ]),
    // Eiermand
    prop(2, [I(cyl(1.6, 1.2, 1.2, 10), 0x9c6b3d, [0, 0.6, 0], null, null, 'f'),
      ...[[0, 0], [0.7, 0.4], [-0.6, 0.5], [0.2, -0.7], [-0.5, -0.4]].map(([x, z], i) => I(sph(0.42, 8), i % 2 ? 0xfff3dc : 0xe8c9a0, [x, 1.3, z], [1, 1.3, 1])),
      I(tor(1.5, 0.12, PI, 5, 10), 0x7a4b2a, [0, 1.2, 0])]),
    prop(3, [I(cyl(0.45, 0.6, 3, 6), 0x7a4b2a, [0, 1.5, 0]), I(sph(2.6, 9), 0x4f9a3a, [0, 4.4, 0]), I(sph(1.8, 8), 0x5fae45, [1.4, 5.4, 0.6])]),
  ],
  // Windmolen met draaiende wieken
  landmark: () => {
    const body = bakeMesh([
      I(cyl(5, 8, 24, 8), 0xf5f0e1, [0, 12, 0], null, null, 'f'), I(cone(6.2, 7, 8), 0xb83b2e, [0, 27.5, 0], null, null, 'f'),
      I(cyl(8.6, 8.6, 0.8, 8), 0x8a5a3a, [0, 8, 0]), I(box(3, 5, 0.6), 0x6b4a2e, [0, 2.5, 7.6]),
      I(box(1.6, 2, 0.5), 0x4a90c2, [0, 16, 5.9]), I(box(1.6, 2, 0.5), 0x4a90c2, [0, 11, 6.6]),
      I(cylZ(1.2, 3, 8), 0x6b4a2e, [0, 22, 6.2]),
    ]);
    const blades = bakeMesh([0, 1, 2, 3].flatMap((i) => tf([
      I(box(1, 15, 0.4), 0x8a5a3a, [0, 8.5, 0]), I(box(3.2, 12, 0.2), 0xf5f0e1, [1.4, 9.5, 0]),
      I(box(3.3, 0.3, 0.3), 0xb83b2e, [1.4, 15.4, 0]),
    ], [0, 0, 0], [0, 0, (i * PI) / 2])));
    blades.position.set(0, 22, 7.8);
    blades.onBeforeRender = () => { blades.rotation.z = now() * 0.7; };
    return group(body, blades);
  },
  // Akkers in stroken (graan, sla, geploegd)
  extras: (scene, api) => {
    const tex = (a, b) => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = a; g.fillRect(0, 0, 64, 64);
      g.fillStyle = b; for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 7, 64);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 1);
      return t;
    };
    const kinds = [['#e8c547', '#d4ad32'], ['#4e9a3a', '#6fb84a'], ['#8a5a3a', '#6e452c']];
    const all = spots(api, 18, 60, 170, 70);
    kinds.forEach(([a, b], ki) => {
      const list = all.filter((_, i) => i % 3 === ki);
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
      const im = instanced({ geometry: geo, material: new THREE.MeshLambertMaterial({ map: tex(a, b) }) },
        list.map((s) => { const sz = Math.min(60, (s.d - 26) * 1.2); return { x: s.x, y: 0.04 + ki * 0.005, z: s.z, ry: api.rng() * PI, sx: sz, sy: 1, sz: sz * 0.7 }; }));
      if (im) scene.add(im);
    });
  },
};

// ======================================================================
// 6. Siroopmoeras: mistig ahornsiroopmoeras
// ======================================================================
const swamp = {
  sky: 0x8a9a6a, fog: 0x7f8a5c, fogNear: 30, fogFar: 230,
  hemi: [0xc8d0a0, 0x3a3020, 1.3], sun: [0xe8d8a0, 1.1],
  ground: '#5a5a32', ground2: '#4a4428', road: '#4b4740', curb: ['#b5651d', '#e8d5a3'],
  deck: 0x5a4a34, pillar: 0x4a3a28, tunnel: 0x3a4a2a, night: false,
  // Scheve palen met een boomstam en mos
  wall: () => bake([
    I(cyl(0.3, 0.36, 2.4, 6), 0x5a4330, [-3.2, 1.2, 0], null, [0.08, 0, 0.1], 'f'),
    I(cyl(0.3, 0.36, 2.0, 6), 0x4a3a28, [0, 1.0, 0], null, [-0.1, 0, -0.06], 'f'),
    I(cyl(0.3, 0.36, 2.6, 6), 0x5a4330, [3.2, 1.3, 0], null, [0, 0, 0.12], 'f'),
    I(cylX(0.5, 8, 7), 0x3e3022, [0, 0.5, 0.2], null, null, 'f'),
    I(ico(0.6), 0x6b7a3a, [-1.2, 0.95, 0.2], [1.6, 0.5, 1]), I(ico(0.5), 0x7a8a4a, [2.2, 0.9, 0.3], [1.4, 0.5, 1]),
  ]),
  props: () => [
    // Riet met lisdoddes
    prop(4, [
      ...[[0, 0, 3.6], [0.6, 0.3, 3], [-0.5, 0.4, 4], [0.3, -0.6, 3.3], [-0.4, -0.4, 2.6], [0.9, -0.2, 2.4]]
        .map(([x, z, h]) => I(cyl(0.07, 0.12, h, 4), 0x7a9a3a, [x, h / 2, z])),
      ...[[0, 0, 3.6], [-0.5, 0.4, 4], [0.3, -0.6, 3.3]].map(([x, z, h]) => I(cyl(0.22, 0.22, 0.9, 6), 0x5a3a22, [x, h - 0.2, z])),
    ]),
    // Dode boom met hangend mos
    prop(3, [
      I(cyl(0.45, 0.9, 9, 6), 0x4d4238, [0, 4.5, 0], null, null, 'f'),
      I(cyl(0.15, 0.3, 4, 5), 0x4d4238, [1.4, 6.5, 0], null, [0, 0, -0.9], 'f'),
      I(cyl(0.15, 0.3, 3.5, 5), 0x4d4238, [-1.2, 5.5, 0.3], null, [0.2, 0, 0.9], 'f'),
      I(cyl(0.12, 0.25, 3, 5), 0x4d4238, [0.2, 8, -1], null, [-0.8, 0, 0], 'f'),
      I(box(0.25, 1.8, 0.25), 0x7a8a4a, [2.9, 6.8, 0]), I(box(0.25, 1.4, 0.25), 0x7a8a4a, [-2.4, 5.6, 0.5]),
    ]),
    // Plasje met waterlelies
    prop(3, [
      I(cyl(3.6, 3.6, 0.04, 16), 0x6a3c12, [0, 0.03, 0], null, null, 's'),
      I(cyl(1.4, 1.4, 0.1, 12), 0x4f8a3a, [0.3, 0.09, 0.2]), I(cyl(1, 1, 0.1, 10), 0x5f9a46, [-1.6, 0.09, -1]),
      I(cyl(0.8, 0.8, 0.1, 10), 0x4f8a3a, [1.4, 0.09, -1.8]), I(cone(0.4, 0.5, 6), 0xff8fab, [0.5, 0.35, 0.3]),
    ]),
    // Houten meerpalen met touw
    prop(2, [
      I(cyl(0.35, 0.4, 4, 6), 0x5a4330, [0, 2, 0], null, null, 'f'), I(cyl(0.35, 0.4, 3, 6), 0x4a3a28, [1.2, 1.5, 0.5], null, [0, 0, 0.1], 'f'),
      I(cyl(0.35, 0.4, 2.2, 6), 0x5a4330, [0.4, 1.1, -1.1], null, null, 'f'), I(tor(0.45, 0.08, TAU, 4, 10), 0xc9b38a, [0, 3, 0], null, [PI / 2, 0, 0]),
    ]),
    // Paddenstoelen
    prop(2, [
      I(cyl(0.35, 0.45, 1.6, 6), 0xe8dcc0, [0, 0.8, 0]), I(half(1.2, 8), 0xb5651d, [0, 1.5, 0], [1, 0.7, 1]),
      I(cyl(0.25, 0.3, 1, 6), 0xe8dcc0, [1.1, 0.5, 0.5]), I(half(0.8, 8), 0xc8782a, [1.1, 0.95, 0.5], [1, 0.7, 1]),
    ]),
  ],
  // Reuzenstroopfles die half in het moeras zakt, met een plas siroop
  landmark: () => group(bakeMesh([
    I(cyl(22, 22, 0.1, 24), 0x8a4b14, [0, 0.06, 0], [1, 1, 0.8], null, 's'),
    I(cyl(8, 8, 24, 16), 0xb5651d, [0, 10, 0], null, [0, 0, 0.18], 's'),
    I(cyl(8.1, 8.1, 9, 16), 0xf2e2c0, [0, 10, 0], null, [0, 0, 0.18]),
    I(cyl(3, 7.8, 6, 16), 0xb5651d, [-4.4, 24.5, 0], null, [0, 0, 0.18], 's'),
    I(cyl(3.2, 3.2, 3, 16), 0xc0392b, [-5.4, 28.8, 0], null, [0, 0, 0.18]),
    I(cyl(8.15, 8.15, 2, 16), 0xc0392b, [0, 12, 0], null, [0, 0, 0.18]),
    I(sph(2, 8), 0x8a4b14, [10, 1, 8], [1.5, 0.4, 1], null, 's'),
  ])),
  // Glanzende siroopplassen en vuurvliegjes
  extras: (scene, api) => {
    const m = pools(api, 22, 6, 18, [[0xb8641a, 1, 's'], [0x4a3a1e, 1.12]]);
    if (m) scene.add(m);
    scene.add(sparks(api, 160, 0xfff3a0, 0.6, 1, 6));
  },
};

// ======================================================================
// 7. Broodroostervulkaan: basalt, lava en verbrande toast
// ======================================================================
const toast = [I(box(3.8, 4.2, 0.7), 0x1c100a, [0, 2, 0]), I(box(3.5, 3.9, 0.8), 0x3b2414, [0, 2, 0]),
  I(cylZ(1.15, 0.7, 10), 0x1c100a, [-0.85, 4, 0]), I(cylZ(1.15, 0.7, 10), 0x1c100a, [0.85, 4, 0])];
const volcano = {
  sky: 0x3a1414, fog: 0x5a1e14, fogNear: 60, fogFar: 360,
  hemi: [0xff9a6a, 0x201010, 1.1], sun: [0xff7a40, 1.3],
  ground: '#2e2626', ground2: '#3c2e2a', road: '#3a3434', curb: ['#ff5a1f', '#2b2b2b'],
  deck: 0x2a2222, pillar: 0x3a2e2a, tunnel: 0x4a2a20, night: true,
  // Basaltblokken met een gloeiende spleet
  wall: () => bake([
    I(rock(1.5), 0x2a2424, [-2.7, 1.1, 0], [1.3, 0.9, 1], null, 'f'),
    I(rock(1.4), 0x352c2a, [0.3, 1.0, 0.1], [1.2, 0.95, 1], [0.4, 0.6, 0], 'f'),
    I(rock(1.6), 0x2a2424, [3.0, 1.15, -0.1], [1.1, 0.9, 0.9], [0, 1.2, 0.3], 'f'),
    I(box(7.8, 0.18, 1.2), 0xff6a1a, [0, 0.12, 0], null, null, 'g'),
  ]),
  props: () => [
    prop(4, [...tf(toast, [0, -0.6, 0], [0.3, 0.2, 0.15]), ...tf(toast, [2.6, -0.8, 1.4], [-0.4, 0.9, -0.2], [0.8, 0.8, 0.8])]),
    // Basaltzuilen
    prop(3, [[0, 0, 7], [1.7, 0.4, 5], [-1.6, 0.6, 4], [0.5, -1.6, 3], [-0.8, 1.9, 2.4]].flatMap(([x, z, h]) => [
      I(cyl(1, 1, h, 6), 0x2e2a2e, [x, h / 2, z], null, null, 'f'), I(cyl(0.95, 0.95, 0.1, 6), 0x4a4044, [x, h + 0.05, z], null, null, 'f')])),
    // Lavaspleet in de grond
    prop(3, [
      I(box(5, 0.1, 0.6), 0xff6a1a, [0, 0.05, 0], null, [0, 0.3, 0], 'g'), I(box(4, 0.1, 0.5), 0xffa02a, [4.2, 0.05, -0.6], null, [0, -0.4, 0], 'g'),
      I(box(3, 0.1, 0.4), 0xff6a1a, [-3.8, 0.05, 0.8], null, [0, -0.6, 0], 'g'),
      I(rock(0.8), 0x2a2424, [1.5, 0.3, 1], [1.4, 0.6, 1], null, 'f'), I(rock(0.7), 0x352c2a, [-1.4, 0.3, -0.9], [1.4, 0.6, 1], null, 'f'),
    ]),
    // Rookgat
    prop(2, [
      I(cyl(1.2, 3, 2, 8), 0x2a2424, [0, 1, 0], null, null, 'f'), I(cyl(1.1, 1.1, 0.1, 8), 0xff7a1a, [0, 1.9, 0], null, null, 'g'),
      I(sph(1.4, 8), 0x6a6060, [0, 4, 0], null, null, 't'), I(sph(2.0, 8), 0x7a7070, [0.6, 7, 0.3], null, null, 't'),
      I(sph(2.6, 8), 0x8a8080, [1.4, 10.5, 0.6], null, null, 't'),
    ]),
    // Rots met gloeiende kern
    prop(2, [I(rock(2), 0x2a2424, [0, 1.5, 0], [1.2, 1, 1], null, 'f'), I(ico(1.4), 0xff8a2a, [0.6, 1.6, 0.6], null, null, 'g'),
      I(rock(1.2), 0x352c2a, [1.6, 0.8, -0.6], null, null, 'f')]),
  ],
  // Reuzenbroodrooster op een basaltberg, met verbrande toast, lavastromen en rook
  landmark: () => group(bakeMesh([
    I(cyl(14, 27, 14, 9), 0x2a2424, [0, 7, 0], null, null, 'f'),
    I(box(30, 22, 18), 0xa0a6b2, [0, 25, 0], null, null, 's'),
    I(box(30.4, 1.5, 18.4), 0x3a3e48, [0, 14.8, 0], null, null, 's'),
    I(box(24, 0.4, 3), 0xff7a1a, [0, 36.1, -4.5], null, null, 'g'), I(box(24, 0.4, 3), 0xff7a1a, [0, 36.1, 4.5], null, null, 'g'),
    ...[-4.5, 4.5].flatMap((z, i) => tf(toast, [i ? 2 : -2, 31, z], [0, 0, i ? 0.05 : -0.04], [5.4, 2.6, 3.2])),
    I(box(1.6, 3, 3), 0x1a1a1e, [16, 30, 0]), I(box(3, 1.2, 2), 0x1a1a1e, [17.5, 31.5, 0]),
    I(box(3, 18, 0.4), 0xff6a1a, [-8, 24, 9.2], null, null, 'g'), I(box(2.4, 12, 0.4), 0xffa02a, [6, 27, 9.2], null, null, 'g'),
    I(box(3, 16, 0.4), 0xff6a1a, [4, 23, -9.2], null, null, 'g'),
    I(box(2.5, 0.4, 16), 0xff6a1a, [-8, 13.5, 17], null, [-0.5, 0, 0], 'g'), I(box(2.5, 0.4, 14), 0xff6a1a, [4, 13, -16], null, [0.55, 0, 0], 'g'),
    I(sph(5, 8), 0x5a5050, [0, 44, 0], null, null, 't'), I(sph(7, 8), 0x6a6060, [4, 52, 2], null, null, 't'), I(sph(9, 8), 0x7a7070, [9, 62, 4], null, null, 't'),
  ])),
  // Lava onder de bruggen, lavameren, vonken en verre vulkanen
  extras: (scene, api) => {
    const { tr } = api, N = tr.pts.length, W = 26;
    const low = tr.pts.filter((p, i) => i % 2 === 0 && p.y < 2.5);
    const lowNear = (x, z) => low.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 15 * 15);
    const pos = [];
    for (let i = 0; i < N; i++) {
      const a = tr.pts[i], b = tr.pts[(i + 1) % N];
      if (!(a.fall && b.fall) || a.y < 2 || b.y < 2) continue;
      const q = [[a, -W], [a, W], [b, -W], [b, W]].map(([p, s]) => [p.x + p.nx * s, p.z + p.nz * s]);
      if (q.some(([x, z]) => lowNear(x, z))) continue;
      const v = (k) => pos.push(q[k][0], 0.05, q[k][1]);
      v(0); v(2); v(1); v(1); v(2); v(3);
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff5a14, side: THREE.DoubleSide })));
    }
    const lakes = pools(api, 8, 10, 22, [[0xffa02a, 0.45, 'g'], [0xff5a14, 1, 'g'], [0x4a160a, 1.18]]);
    if (lakes) scene.add(lakes);
    scene.add(sparks(api, 220, 0xffa040, 0.7, 0.5, 14, 26));
    const vb = bake([I(cone(1, 1, 9), 0x2a2020, [0, 0.5, 0], null, null, 'f'), I(cyl(0.16, 0.2, 0.04, 9), 0xff6a1a, [0, 0.9, 0], null, null, 'g')]);
    scene.add(instanced(vb, spots(api, 7, 260, 400, 130).map((s) => { const r = 60 + api.rng() * 50; return { x: s.x, z: s.z, ry: api.rng() * TAU, sx: r, sy: 50 + api.rng() * 50, sz: r }; })));
  },
};
// ======================================================================
// 8. Grote Keuken: piepkleine karts op een reusachtige keukenvloer
// ======================================================================
const kitchen = {
  sky: 0xfff1dc, fog: 0xf5e6cc, fogNear: 120, fogFar: 520,
  hemi: [0xffffff, 0xb0a090, 1.6], sun: [0xfff8e8, 1.4],
  ground: '#f3ede0', ground2: '#6fb7b0', road: '#4a4e69', curb: ['#ff6b6b', '#ffffff'],
  deck: 0xb08968, pillar: 0xc9c9c9, tunnel: 0xd4a373, night: false,
  // Tegelvloer (optioneel: de motor mag dit gebruiken in plaats van ruis)
  groundPaint: (g, w, h) => {
    const n = 4, s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? '#6fb7b0' : '#f3ede0'; g.fillRect(x * s, y * s, s, s); }
    g.fillStyle = '#d8d0c0';
    for (let i = 0; i <= n; i++) { g.fillRect(i * s - 2, 0, 4, h); g.fillRect(0, i * s - 2, w, 4); }
  },
  // Rij suikerklontjes
  wall: () => bake([-3, -1, 1, 3].map((x, i) => I(box(1.8, 1.8, 1.8), [0xffffff, 0xf4efe6, 0xffffff, 0xe8d2b0][i], [x, 0.9, 0], null, [0, (i - 1.5) * 0.12, 0]))),
  props: () => [
    // Mok koffie
    prop(3, [I(cyl(3.6, 3.4, 0.3, 16), 0xffffff, [0, 0.15, 0]), I(cyl(2.8, 2.2, 4.6, 16), 0x4cb5ae, [0, 2.6, 0], null, null, 's'),
      I(cyl(2.55, 2.55, 0.1, 16), 0x4a2c1d, [0, 4.85, 0], null, null, 's'), I(tor(1.2, 0.35), 0x4cb5ae, [3.0, 2.8, 0], null, null, 's')]),
    // Zout- en peperstrooier
    prop(2, [I(cyl(1.1, 1.25, 6, 12), 0xf7f7f7, [-1.4, 3, 0], null, null, 's'), I(half(1.1, 10), 0xc0c4cc, [-1.4, 6, 0], [1, 0.7, 1], null, 's'),
      I(cyl(1.1, 1.25, 6, 12), 0x2b2b2b, [1.4, 3, 0], null, null, 's'), I(half(1.1, 10), 0xc0c4cc, [1.4, 6, 0], [1, 0.7, 1], null, 's')]),
    // Vork in de vloer geprikt en een lepel ernaast
    prop(2, [
      ...tf([...[-0.6, -0.2, 0.2, 0.6].map((x) => I(box(0.22, 2.2, 0.22), 0xc8ccd4, [x, 0.9, 0], null, null, 's')),
        I(box(1.6, 1.2, 0.3), 0xc8ccd4, [0, 2.4, 0], null, null, 's'), I(box(0.7, 8, 0.3), 0xc8ccd4, [0, 7, 0], null, null, 's'),
        I(box(1.1, 1.6, 0.32), 0xc8ccd4, [0, 11.4, 0], null, null, 's')], [0, 0, 0], [0, 0, 0.14]),
      I(box(6, 0.3, 0.7), 0xc8ccd4, [3.5, 0.15, 3], null, [0, 0.4, 0], 's'), I(sph(1.3, 10), 0xc8ccd4, [7.2, 0.3, 1.5], [1.5, 0.28, 1.05], [0, 0.4, 0], 's'),
    ]),
    // Eierdoos met open deksel
    prop(2, [I(box(6.4, 1.4, 3.2), 0xc9b79c, [0, 0.7, 0]),
      ...[-2, 0, 2].flatMap((x) => [-0.8, 0.8].map((z) => I(sph(0.75, 7), 0xfff1d6, [x, 1.6, z], [1, 1.25, 1]))),
      I(box(6.4, 0.2, 3.2), 0xbca98c, [0, 2.96, -1.96], null, [-1.8, 0, 0])]),
    // Sinaasappels
    prop(3, [I(sph(2, 12), 0xff8c1a, [0, 2, 0]), I(cyl(0.1, 0.1, 0.5, 4), 0x6b4a2e, [0, 4.1, 0]), I(box(0.9, 0.1, 0.5), 0x3f9a4f, [0.4, 4.05, 0], null, [0, 0, 0.3]),
      I(new THREE.SphereGeometry(1.6, 12, 4, 0, TAU, PI / 2, PI / 2), 0xff8c1a, [3.6, 1.6, 1]), I(cyl(1.55, 1.55, 0.06, 14), 0xffc04d, [3.6, 1.62, 1]),
      I(cyl(0.3, 0.3, 0.08, 8), 0xfff1d6, [3.6, 1.64, 1])]),
  ],
  // Fornuis met fluitketel
  landmark: () => group(bakeMesh([
    I(box(30, 18, 22), 0xf4f4f0, [0, 9, 0], null, null, 's'), I(box(30.2, 0.6, 22.2), 0x1f1f24, [0, 18.3, 0]),
    ...[[-7.5, -5.5], [7.5, -5.5], [-7.5, 5.5], [7.5, 5.5]].map(([x, z]) => I(cyl(4.5, 4.5, 0.4, 20), 0x34343c, [x, 18.8, z])),
    I(tor(3, 0.35, TAU, 4, 20), 0xff3b1f, [7.5, 19.05, 5.5], null, [PI / 2, 0, 0], 'g'),
    ...[-10.5, -4, 4, 10.5].map((x) => I(cylZ(1.1, 1, 10), 0x1f1f24, [x, 15.5, 11.3])),
    I(box(20, 9, 0.3), 0x2a2a30, [0, 7.5, 11.1]), I(box(16, 6, 0.3), 0xffa94d, [0, 7.5, 11.2], null, null, 'g'),
    I(cylX(0.5, 18, 8), 0xc8ccd4, [0, 13, 11.8], null, null, 's'),
    I(cyl(5, 6.5, 8, 16), 0xe63946, [-7.5, 23, -5.5], null, null, 's'), I(half(5, 16), 0xe63946, [-7.5, 27, -5.5], [1, 0.5, 1], null, 's'),
    I(sph(1, 8), 0x1f1f24, [-7.5, 29.6, -5.5]),
    I(cyl(0.7, 1.5, 7, 8), 0xe63946, [-1.2, 25, -5.5], null, [0, 0, -0.9], 's'),
    I(tor(4.5, 0.6, PI, 6, 12), 0x1f1f24, [-7.5, 29, -5.5]),
    I(sph(1.8, 8), 0xffffff, [2.5, 28, -5.5], null, null, 't'), I(sph(2.6, 8), 0xffffff, [4.5, 32, -5], null, null, 't'),
    I(sph(3.4, 8), 0xffffff, [5, 37.5, -4], null, null, 't'),
  ])),
  // Reuzenpakken in de verte: ontbijtgranen, sap, confituur
  extras: (scene, api) => {
    const kinds = [
      bake([I(box(36, 56, 12), 0xf2a541, [0, 28, 0]), I(box(30, 30, 12.2), 0xe63946, [0, 32, 0]), I(cylZ(9, 12.4, 16), 0xffffff, [0, 20, 0]),
        I(cylZ(7.5, 12.6, 16), 0xf4d35e, [0, 21, 0])]),
      bake([I(box(20, 40, 20), 0xffb347, [0, 20, 0]), I(prism(11.6, 20), 0xffb347, [0, 45.8, 0], [1, 0.9, 1], [0, PI / 2, 0]),
        I(box(20.2, 10, 20.2), 0x3f9a4f, [0, 18, 0]), I(sph(5, 10), 0xff8c1a, [0, 30, 10])]),
      bake([I(cyl(14, 14, 22, 16), 0xb5172f, [0, 11, 0], null, null, 's'), I(cyl(14.5, 14.5, 4, 16), 0xf1f1f1, [0, 24, 0]),
        I(cyl(14.1, 14.1, 8, 16), 0xfff6e0, [0, 11, 0])]),
    ];
    spots(api, 6, 175, 330, 90).forEach((s, i) => {
      const b = kinds[i % kinds.length], m = new THREE.Mesh(b.geometry, b.material);
      m.position.set(s.x, 0, s.z); m.rotation.y = api.rng() * TAU;
      scene.add(m);
    });
  },
};

// ======================================================================
// 9. Croissantstad by night
// ======================================================================
const WARM = 0xffd37a, COOL = 0xcfe0ff;
const cityBlock = (w, h, d, c) => {
  const it = [I(box(w, h, d), c, [0, h / 2, 0])];
  for (let y = 3, k = 0; y < h - 1.5; y += 3.2, k++) if (k % 3 !== 2) it.push(I(box(w + 0.2, 1, d + 0.2), k % 2 ? COOL : WARM, [0, y, 0], null, null, 'g'));
  return it;
};
const city = {
  sky: 0x141a3a, fog: 0x1c2448, fogNear: 80, fogFar: 520,
  hemi: [0x6a7ad0, 0x202030, 0.9], sun: [0x9ab0ff, 0.6],
  ground: '#3a3d4a', ground2: '#2e313c', road: '#2b2d3a', curb: ['#ffd166', '#3a86ff'],
  deck: 0x3a3d4a, pillar: 0x5a5d6a, tunnel: 0x6a4a8a, night: true,
  // Betonnen vangrail met neonstrip (roze en cyaan)
  wall: () => bake([
    I(box(7.8, 1.1, 1.0), 0x4a4e5a, [0, 0.55, 0]), I(box(7.8, 0.3, 0.6), 0x5a5e6a, [0, 1.25, 0]),
    I(box(3.8, 0.16, 1.04), 0xff4fd8, [-1.95, 0.8, 0], null, null, 'g'), I(box(3.8, 0.16, 1.04), 0x3ee8ff, [1.95, 0.8, 0], null, null, 'g'),
  ]),
  props: () => [
    prop(4, [...cityBlock(10, 22, 10, 0x2b2f45), I(box(2, 2, 2), 0x3a3e55, [1.5, 23, -1.5]), I(sph(0.4, 6), 0xff3355, [1.5, 24.5, -1.5], null, null, 'g')]),
    // Straatlantaarn met lichtvlek
    prop(4, [I(cyl(0.15, 0.22, 7, 6), 0x2b2d42, [0, 3.5, 0]), I(box(2, 0.18, 0.18), 0x2b2d42, [1, 7, 0]), I(box(1, 0.35, 0.6), 0x2b2d42, [2, 6.9, 0]),
      I(box(0.8, 0.12, 0.5), 0xfff0b0, [2, 6.68, 0], null, null, 'g'), I(cyl(2.6, 2.6, 0.04, 14), 0x4a4028, [2, 0.04, 0], null, null, 'g')]),
    // Neonbord met croissant
    prop(2, [I(box(0.3, 6, 0.3), 0x2b2d42, [-2.6, 3, 0]), I(box(0.3, 6, 0.3), 0x2b2d42, [2.6, 3, 0]), I(box(6, 3.4, 0.5), 0x15152a, [0, 6.5, 0]),
      I(box(6.2, 0.18, 0.6), 0xff4fd8, [0, 8.2, 0], null, null, 'g'), I(box(6.2, 0.18, 0.6), 0xff4fd8, [0, 4.8, 0], null, null, 'g'),
      I(tor(1, 0.35, PI * 1.2, 5, 10), 0xffb347, [-0.6, 6.2, 0], null, [0, 0, -0.31], 'g'), I(box(0.9, 1.1, 0.7), 0x3ee8ff, [1.7, 6.3, 0], null, null, 'g')]),
    // Bakkerij met luifel en verlichte etalage
    prop(3, [I(box(9, 6, 7), 0x9c5b3f, [0, 3, 0]), I(box(9.4, 0.6, 7.4), 0x5a3325, [0, 6.3, 0]),
      I(box(6, 2.6, 0.2), 0xffc46b, [-0.8, 2.2, 3.55], null, null, 'g'), I(box(1.4, 3, 0.2), 0x3a2418, [3.4, 1.5, 3.55]),
      ...[-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6].map((x, i) => I(box(1.2, 0.15, 2), i % 2 ? 0xffffff : 0xd62828, [x, 4.1, 4.2], null, [0.35, 0, 0])),
      I(tor(1.2, 0.45, PI * 1.2, 5, 10), 0xffb347, [0, 5.5, 3.8], null, [0, 0, -0.31], 'g')]),
    // Boompje met lichtjes
    prop(2, [I(cyl(0.3, 0.4, 3, 6), 0x3a2a1a, [0, 1.5, 0]), I(sph(2.2, 9), 0x1f4a3a, [0, 4.2, 0]),
      ...[[1.6, 4.8, 1], [-1.8, 4, 0.8], [0.4, 5.9, -1.4], [-0.9, 3.4, -1.8], [1.9, 3.6, -0.6], [-0.4, 6.2, 0.9]].map((p, i) => I(oct(0.2), i % 2 ? 0xfff0b0 : 0xff9ff3, p, null, null, 'g'))]),
  ],
  // Toren met een reuzencroissant erop
  landmark: () => {
    const items = [...cityBlock(16, 34, 16, 0x23263a), I(tor(9, 0.45, TAU, 4, 24), 0xff4fd8, [0, 35, 0], null, [PI / 2, 0, 0], 'g')];
    for (let k = 0; k < 7; k++) {
      const a = (20 + (k / 6) * 140) * (PI / 180), s = 1 - (Math.abs(k - 3) / 3) * 0.55;
      items.push(I(sph(4.5, 10), k % 2 ? 0xffb347 : 0xe8912e, [Math.cos(a) * 9, 36 + Math.sin(a) * 9, 0], [s * 1.25, s, s * 0.9], [0, 0, a + PI / 2], 'g'));
    }
    return group(bakeMesh(items));
  },
  // Skyline in de verte, maan en sterren
  extras: (scene, api) => {
    const unit = [I(box(1, 1, 1), 0x262a40, [0, 0.5, 0])];
    for (let k = 0; k < 8; k++) if (k % 3 !== 1) unit.push(I(box(1.02, 0.035, 1.02), k % 2 ? COOL : WARM, [0, 0.08 + k * 0.115, 0], null, null, 'g'));
    scene.add(instanced(bake(unit), spots(api, 150, 150, 400, 16).map((s) => ({
      x: s.x, z: s.z, ry: api.rng() * PI, sx: 16 + api.rng() * 28, sy: 30 + api.rng() * (s.d > 250 ? 140 : 80), sz: 16 + api.rng() * 28,
      c: [0xffffff, 0xd8dcff, 0xffe6cc][(api.rng() * 3) | 0],
    }))));
    scene.add(skyDisc(api, 0xf4f1de, 20, -PI / 4, 180, 0x6a7ad0));
    scene.add(stars(api, 500));
  },
};

// ======================================================================
// 10. Slagroomhemel: zwevende weg boven een wolkenzee bij zonsopgang
// ======================================================================
const CREAM = 0xfffaf0;
const cloudItems = [I(sph(4, 9), 0xffffff, [0, 2, 0]), I(sph(3, 9), 0xfff4f6, [3.6, 1.4, 0.6]), I(sph(3.2, 9), 0xfff8f0, [-3.4, 1.5, -0.4]),
  I(sph(2.6, 8), 0xffffff, [1.2, 3.8, -1]), I(sph(2.4, 8), 0xfff0f4, [-1.4, 1, 2.6])];
const sky = {
  sky: 0xffc8d8, fog: 0xffe0e6, fogNear: 120, fogFar: 600,
  hemi: [0xfff0f5, 0xffd0c0, 1.7], sun: [0xffd2a0, 1.5],
  ground: '#fff6f2', ground2: '#ffd9e3', road: '#8a7fa8', curb: ['#ff8fab', '#ffffff'],
  deck: 0xf4e3ee, pillar: null, tunnel: 0xffffff, night: false,
  groundPaint: (g, w, h) => {
    g.fillStyle = '#fff6f2'; g.fillRect(0, 0, w, h);
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = r() * h, rad = 20 + r() * 60;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, i % 3 ? 'rgba(255,255,255,0.9)' : 'rgba(255,205,220,0.6)'); grd.addColorStop(1, 'rgba(255,240,240,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
  },
  // Slagroomtoefjes met een besje
  wall: () => bake([
    ...[-2.7, 0, 2.7].flatMap((x) => [I(ico(1.2), CREAM, [x, 0.6, 0], [1.3, 0.7, 1.1]), I(ico(0.85), CREAM, [x, 1.25, 0], null, [0.3, 0.5, 0]),
      I(cone(0.6, 1.1, 6), CREAM, [x, 2.0, 0])]),
    I(oct(0.35), 0xe63946, [0, 2.6, 0], null, null, 's'),
  ]),
  props: () => [
    prop(5, cloudItems),
    // Zwevende suikerklontjes
    prop(3, [I(box(2.5, 2.5, 2.5), 0xffffff, [0, 7, 0], null, [0.4, 0.3, 0.2]), I(box(2, 2, 2), 0xfffaf4, [2.4, 10, 1], null, [0.8, 0.1, 0.5]),
      I(box(1.6, 1.6, 1.6), 0xfff0e0, [-1.8, 13, -0.6], null, [0.2, 0.9, 0.6]), I(sph(2.4, 8), 0xffffff, [0, 0.8, 0], [1.6, 0.5, 1.4])]),
    // Meringuetoren
    prop(2, [[5, 6, 3], [4, 5, 7], [3, 4, 10.5], [2, 3, 13.5], [1, 3, 16]].map(([r, h, y], i) => I(cone(r, h, 8), i % 2 ? 0xffe4ec : 0xffd6e0, [0, y, 0], null, [0, i * 0.4, 0], 'f'))),
    // Zwevende macaron
    prop(2, tf([I(sph(2.2, 12), 0xb8e0b0, [0, -0.6, 0], [1, 0.38, 1]), I(cyl(1.9, 1.9, 0.6, 14), 0xfff6e8, [0, 0, 0]),
      I(sph(2.2, 12), 0xb8e0b0, [0, 0.6, 0], [1, 0.38, 1])], [0, 10, 0], [0.4, 0, 0.3])),
    // Aardbei op een wolkje
    prop(2, [I(sph(2.4, 8), 0xffffff, [0, 0.8, 0], [1.6, 0.5, 1.4]), I(sph(1.8, 10), 0xe63946, [0, 3, 0], [1, 1.2, 1], [PI, 0, 0], 's'),
      I(cone(1.4, 0.4, 6), 0x3f9a4f, [0, 5.1, 0]), I(cyl(0.12, 0.12, 0.6, 4), 0x3f9a4f, [0, 5.5, 0])]),
  ],
  // Slagroomtoren met roze glazuur en een aardbei
  landmark: () => {
    const items = [];
    [[20, 14, 0], [14, 12, 14], [9, 10, 26]].forEach(([r, h, y]) => {
      items.push(I(cyl(r, r + 1, h, 24), CREAM, [0, y + h / 2, 0]), I(cyl(r + 0.2, r + 0.2, 1.2, 24), 0xff8fab, [0, y + h - 0.6, 0], null, null, 's'));
      items.push(...around(Math.round(r * 0.9), r - 1.2, (x, z) => [I(sph(1.8, 8), CREAM, [x, y + h + 0.6, z], [1, 0.8, 1]), I(cone(1.2, 1.6, 6), CREAM, [x, y + h + 1.8, z])]));
      items.push(...around(Math.round(r * 0.7), r + 0.4, (x, z) => [I(box(1.4, 3, 0.8), 0xff8fab, [x, y + h - 2, z], null, null, 's')]).filter((_, i) => i % 2 === 0));
    });
    items.push(I(cone(6, 12, 10), CREAM, [0, 42, 0], null, null, 'f'), I(sph(4, 12), 0xe63946, [0, 51, 0], [1, 1.25, 1], null, 's'),
      I(cone(3, 1, 6), 0x3f9a4f, [0, 56, 0]));
    return group(bakeMesh(items));
  },
  // Zwevende wolken, luchtballonnen en de opkomende zon
  extras: (scene, api) => {
    const cb = bake(cloudItems.map((it) => ({ ...it, c: it.c, k: 'l' })));
    scene.add(instanced(cb, spots(api, 80, 55, 280, 24).map((s) => {
      const k = 0.8 + api.rng() * 1.6;
      return { x: s.x, y: api.rng() < 0.5 ? 4 + api.rng() * 18 : 40 + api.rng() * 80, z: s.z, ry: api.rng() * TAU, sx: k * 1.4, sy: k * 0.8, sz: k };
    })));
    const bal = bake([I(sph(6, 12), 0xffffff, [0, 0, 0], [1, 1.15, 1]), I(cone(3.2, 4, 10), 0xffffff, [0, -6.6, 0], null, [PI, 0, 0]),
      I(cyl(0.06, 0.06, 4, 3), 0x6b4a2e, [1.2, -9.5, 0]), I(cyl(0.06, 0.06, 4, 3), 0x6b4a2e, [-1.2, -9.5, 0]),
      I(box(2.6, 1.6, 2.6), 0x9c6b3d, [0, -12, 0])]);
    scene.add(instanced(bal, spots(api, 9, 70, 220, 60).map((s) => ({
      x: s.x, y: 60 + api.rng() * 50, z: s.z, ry: api.rng() * TAU, k: 1 + api.rng() * 0.6,
      c: [0xff8fab, 0xffd166, 0x9bf6ff, 0xcdb4db, 0xb8e0b0][(api.rng() * 5) | 0],
    }))));
    scene.add(skyDisc(api, 0xfff0b0, 42, -PI / 2, 40, 0xffb38a));
  },
};

// ======================================================================
// 11. Kaasberg: gele kaasbergen met gaten
// ======================================================================
const HOLE = 0xc98f1e;
const cheese = {
  sky: 0x9fd6ff, fog: 0xdff1ff, fogNear: 100, fogFar: 480,
  hemi: [0xffffff, 0x8a7a30, 1.5], sun: [0xfff2c0, 1.8],
  ground: '#f3c74f', ground2: '#e2b23c', road: '#6a5f55', curb: ['#e07a1f', '#fff3c4'],
  deck: 0xd9a93a, pillar: 0xe8b84a, tunnel: 0xf2c14e, night: false,
  groundPaint: (g, w, h) => {
    g.fillStyle = '#f3c74f'; g.fillRect(0, 0, w, h);
    let s = 11;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 40; i++) {
      const x = r() * w, y = r() * h, rad = 4 + r() * 16;
      g.fillStyle = '#d9a12e'; g.beginPath(); g.ellipse(x, y, rad, rad * 0.8, 0, 0, TAU); g.fill();
      g.fillStyle = '#c48a1e'; g.beginPath(); g.ellipse(x + rad * 0.15, y + rad * 0.1, rad * 0.75, rad * 0.6, 0, 0, TAU); g.fill();
    }
  },
  // Kaasblokken; de gaten zijn cilinders dwars door het blok
  wall: () => bake([
    I(box(3.8, 2, 2), 0xf2c14e, [-2, 1, 0]), I(box(3.8, 2.4, 2), 0xf5cf5f, [2, 1.2, 0]),
    I(cylZ(0.4, 2.06, 6), HOLE, [-2.9, 1.2, 0]), I(cylZ(0.25, 2.06, 5), HOLE, [-1.4, 0.6, 0]), I(cylZ(0.5, 2.06, 6), HOLE, [2.6, 1.4, 0]),
    I(cylZ(0.3, 2.06, 5), HOLE, [1.2, 0.7, 0]), I(cyl(0.35, 0.35, 2.46, 5), HOLE, [1.4, 1.2, 0.3]),
  ]),
  props: () => [
    // Kaaspunt
    prop(4, [I(cyl(3, 3, 2.4, 3), 0xf5cf5f, [0, 1.2, 0], [1.6, 1, 1], null, 'f'),
      I(cyl(0.45, 0.45, 2.45, 8), HOLE, [0.6, 1.2, 0.3]), I(cyl(0.3, 0.3, 2.45, 8), HOLE, [-0.8, 1.2, -0.4]), I(cyl(0.25, 0.25, 2.45, 8), HOLE, [1.6, 1.2, -0.2])]),
    // Alpenden met sneeuwtop
    prop(5, [I(cyl(0.35, 0.5, 2, 6), 0x6b4a2e, [0, 1, 0]), I(cone(2.4, 4, 8), 0x1f5a3a, [0, 3.6, 0]), I(cone(1.9, 3.4, 8), 0x24683f, [0, 5.6, 0]),
      I(cone(1.3, 2.8, 8), 0x2a7346, [0, 7.4, 0]), I(cone(0.6, 1.2, 8), 0xffffff, [0, 8.6, 0])]),
    // Kaasberg met gaten en sneeuw
    prop(2, [I(cone(14, 22, 8), 0xf2c14e, [0, 11, 0], null, null, 'f'), I(cone(5.6, 8.8, 8), 0xffffff, [0, 18.6, 0], null, null, 'f'),
      I(cylX(1.4, 24, 8), HOLE, [0, 5, 2]), I(cylZ(1.1, 24, 8), HOLE, [-1, 8, 0]), I(cylX(0.8, 18, 8), HOLE, [0, 11, -1.5])]),
    // Kaasblok met muizenholletje
    prop(2, [I(box(8, 6, 6), 0xf5cf5f, [0, 3, 0]), I(cylZ(1.7, 6.06, 12), 0x2a1a0a, [-1, 0, 0]), I(cylZ(0.7, 6.06, 8), HOLE, [2, 4, 0]),
      I(cylX(0.5, 8.06, 8), HOLE, [0, 4.5, -1.2]), I(cyl(0.6, 0.6, 6.06, 8), HOLE, [1.5, 3, 1.5])]),
    // Chalet
    prop(2, [I(box(5, 3.5, 4), 0x8b5a2b, [0, 1.75, 0]), I(prism(3.4, 6.2), 0x6b2e1e, [0, 5.1, 0], [1, 0.65, 1.05]),
      I(box(1.2, 1, 0.1), 0xfff3c4, [-1.2, 2.2, 2.02]), I(box(1.2, 1, 0.1), 0xfff3c4, [1.2, 2.2, 2.02]), I(box(0.6, 1.6, 0.6), 0x5a4a44, [1.5, 6, 0])]),
  ],
  // Reuzenkaaswiel met een stuk eruit, daarop een kleiner wiel en een punt
  landmark: () => {
    const ph = (5 / 6) * TAU;
    const items = [
      I(new THREE.CylinderGeometry(28, 28, 20, 32, 1, false, 0, ph), 0xf2b632, [0, 10, 0]),
      I(box(0.4, 20, 28), 0xffe58a, [0, 10, 14]), I(box(0.4, 20, 28), 0xffe58a, [Math.sin(ph) * 14, 10, Math.cos(ph) * 14], null, [0, ph, 0]),
      I(cylX(2, 0.6, 12), HOLE, [0, 6, 8]), I(cylX(3, 0.6, 12), HOLE, [0, 13, 18]), I(cylX(1.4, 0.6, 10), HOLE, [0, 15, 6]), I(cylX(2.2, 0.6, 10), HOLE, [0, 5, 22]),
      ...[[8, 6, 3], [19, 13, 2.4], [12, 15, 1.6]].map(([d, y, r]) => I(cylX(r, 0.6, 10), HOLE, [Math.sin(ph) * d, y, Math.cos(ph) * d], null, [0, ph, 0])),
      I(cyl(17, 17, 14, 28), 0xf2c14e, [-3, 27, -4]), I(cyl(17.1, 17.1, 1.4, 28), 0xe8a92a, [-3, 33.4, -4]),
      I(cyl(8, 8, 9, 3), 0xf5cf5f, [-3, 38.5, -4], [1.4, 1, 1], null, 'f'), I(cyl(1, 1, 9.1, 8), HOLE, [-1, 38.5, -4]),
      I(cyl(0.25, 0.25, 12, 5), 0x8a8a8a, [-5, 49, -4]), I(box(5, 3, 0.2), 0xe63946, [-2.5, 53, -4]),
    ];
    // gaten in de rondingen
    for (let i = 0; i < 9; i++) {
      const a = 0.4 + i * 0.55;
      if (a > ph - 0.2) break;
      items.push(I(cylX(1.6 + (i % 3) * 0.7, 0.8, 10), HOLE, [Math.sin(a) * 27.9, 4 + ((i * 7) % 13), Math.cos(a) * 27.9], null, [0, a - PI / 2, 0]));
    }
    return group(bakeMesh(items));
  },
  // Verre kaasbergen met sneeuwtoppen
  extras: (scene, api) => {
    const b = bake([I(cone(1, 1, 8), 0xf2c14e, [0, 0.5, 0], null, null, 'f'), I(cone(0.36, 0.36, 8), 0xffffff, [0, 0.82, 0], null, null, 'f'),
      I(cylX(0.07, 1.4, 6), HOLE, [0, 0.25, 0.1]), I(cylZ(0.05, 1.4, 6), HOLE, [0.1, 0.4, 0])]);
    scene.add(instanced(b, spots(api, 20, 190, 380, 70).map((s) => ({ x: s.x, z: s.z, ry: api.rng() * TAU, sx: 60 + api.rng() * 50, sy: 60 + api.rng() * 70, sz: 60 + api.rng() * 50 }))));
  },
};

// ======================================================================
// 12. Gouden Pan Grand Prix: finale in een stadion bij avond
// ======================================================================
const grandprix = {
  sky: 0x0d1030, fog: 0x161a40, fogNear: 100, fogFar: 560,
  hemi: [0x8090ff, 0x203020, 1.0], sun: [0xdfe6ff, 0.8],
  ground: '#2f7d3a', ground2: '#3a8f45', road: '#33343f', curb: ['#ffd700', '#d62828'],
  deck: 0x3d3f4f, pillar: 0x9aa0b0, tunnel: 0x2a2d4a, night: true,
  // Gemaaid gras in stroken
  groundPaint: (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#2f7d3a' : '#378a42'; g.fillRect(0, (i * h) / 8, w, h / 8); }
  },
  // Reclamebord in goud en rood met een lichtlijn
  wall: () => bake([
    I(box(7.8, 1.4, 0.5), 0xf0f0f0, [0, 0.9, 0]), I(box(3.7, 1.0, 0.56), 0xffc300, [-1.95, 0.9, 0]), I(box(3.7, 1.0, 0.56), 0xd62828, [1.95, 0.9, 0]),
    I(box(7.8, 0.12, 0.56), 0xfff6d0, [0, 1.65, 0], null, null, 'g'),
    I(cyl(0.6, 0.6, 0.9, 10), 0x1f1f24, [-3.2, 0.45, 0.9]), I(cyl(0.6, 0.6, 0.9, 10), 0x1f1f24, [3.2, 0.45, 0.9]),
  ]),
  props: () => [
    // Drie vlaggen
    prop(4, [-2, 0, 2].flatMap((x, i) => [I(cyl(0.1, 0.12, 8, 5), 0xc8ccd4, [x, 4, 0], null, null, 's'),
      I(box(2.4, 1.5, 0.06), [0xd62828, 0xffc300, 0x3a86ff][i], [x + 1.25, 7, 0], null, [0, 0, -0.06])])),
    // Lichtmast
    prop(2, [I(cyl(0.4, 0.6, 22, 6), 0x8a90a0, [0, 11, 0]), I(box(5, 3, 1), 0x2a2d3a, [0, 22.5, 0]), I(box(4.6, 2.6, 0.2), 0xfffbe0, [0, 22.5, 0.55], null, null, 'g'),
      I(box(4.6, 2.6, 0.2), 0xfffbe0, [0, 22.5, -0.55], null, null, 'g')]),
    // Vuurwerkpaal
    prop(2, [...[0, 1, 2, 3, 4].map((i) => I(cyl(0.25, 0.25, 1.6, 6), i % 2 ? 0xffffff : 0xd62828, [0, 0.8 + i * 1.6, 0])),
      I(sph(0.6, 8), 0xff4fd8, [0, 8.6, 0], null, null, 'g')]),
    // Groot scherm met de gouden pan
    prop(1, [I(box(0.6, 6, 0.6), 0x2a2d3a, [-5, 3, 0]), I(box(0.6, 6, 0.6), 0x2a2d3a, [5, 3, 0]), I(box(14, 8, 1), 0x15151f, [0, 9, 0]),
      I(box(13, 7, 1.1), 0x2b59c3, [0, 9, 0], null, null, 'g'), I(cylZ(2, 1.2, 16), 0xffc93c, [-1, 9, 0], null, null, 'g'), I(box(4, 0.6, 1.2), 0xffc93c, [2.8, 9, 0], null, null, 'g')]),
    // Podium 1-2-3
    prop(1, [I(box(3, 3, 3), 0xf0f0f0, [0, 1.5, 0]), I(box(3, 2, 3), 0xf0f0f0, [-3, 1, 0]), I(box(3, 1.3, 3), 0xf0f0f0, [3, 0.65, 0]),
      I(box(3.05, 0.3, 3.05), 0xffc93c, [0, 3, 0], null, null, 'm'), I(box(3.05, 0.3, 3.05), 0xc8ccd4, [-3, 2, 0], null, null, 's'),
      I(box(3.05, 0.3, 3.05), 0xcd7f32, [3, 1.3, 0], null, null, 's')]),
  ],
  // De Gouden Pan-trofee
  landmark: () => group(bakeMesh([
    I(box(18, 4, 18), 0x1d1d2c, [0, 2, 0], null, null, 's'), I(box(14, 4, 14), 0x2a2a40, [0, 6, 0], null, null, 's'),
    I(box(8, 2, 0.3), 0xffd36a, [0, 6, 7.1], null, null, 'g'), I(box(8, 2, 0.3), 0xffd36a, [0, 6, -7.1], null, null, 'g'),
    I(cyl(2, 4, 10, 16), 0xffc93c, [0, 13, 0], null, null, 'm'), I(cyl(4.5, 4.5, 1, 16), 0xffc93c, [0, 18.5, 0], null, null, 'm'),
    I(cyl(9, 4, 12, 20), 0xffc93c, [0, 25, 0], null, null, 'm'),
    I(tor(4.5, 1, TAU, 8, 16), 0xffc93c, [-10, 25, 0], null, null, 'm'), I(tor(4.5, 1, TAU, 8, 16), 0xffc93c, [10, 25, 0], null, null, 'm'),
    ...tf([I(cyl(10, 9, 1.6, 24), 0xffc93c, [0, 0, 0], null, null, 'm'), I(box(13, 1, 2), 0xffc93c, [16, 0, 0], null, null, 'm'),
      I(cyl(6, 6.4, 0.5, 20), 0xfffdf6, [-1, 1, 0]), I(sph(2.4, 12), 0xffb703, [-1, 1.4, 0], [1, 0.5, 1], null, 's')], [0, 33, 0], [0.35, 0.6, 0]),
    I(new THREE.OctahedronGeometry(2.5, 0), 0xffe680, [0, 44, 0], [1, 1.4, 1], null, 'g'),
  ])),
  // Tribunes met publiek, lichtmasten op het dak, vuurwerk en sterren
  extras: (scene, api) => {
    const { tr } = api, N = tr.pts.length, L = 56, ROWS = 6;
    const stand = bake([
      ...Array.from({ length: ROWS }, (_, k) => I(box(L, (k + 1) * 1.3, 2.6), k % 2 ? 0x5a5d70 : 0x4a4d60, [0, ((k + 1) * 1.3) / 2, k * 2.6])),
      I(box(L, 12, 1), 0x2a2d3a, [0, 6, ROWS * 2.6]), I(box(L + 2, 0.6, 20), 0x2a2d3a, [0, 13.5, ROWS * 1.3]),
      ...[-L / 2, -L / 4, 0, L / 4, L / 2].map((x) => I(box(0.6, 13.5, 0.6), 0x8a90a0, [x, 6.75, ROWS * 2.6 - 0.5])),
      I(box(L + 2, 0.4, 0.4), 0xffd36a, [0, 13.3, -3.4], null, null, 'g'),
      ...[-L / 3, 0, L / 3].map((x) => I(box(5, 1.2, 0.4), 0xfffbe0, [x, 14.6, -3], null, [0.5, 0, 0], 'g')),
    ]);
    const crowd = [], placed = [];
    const ok = (i, side) => {
      const p = tr.pts[i], ca = Math.cos(p.ang), sa = Math.sin(p.ang);
      for (const a of [-L / 2, -L / 4, 0, L / 4, L / 2]) for (const d of [32, 50]) {
        const x = p.x + ca * a + p.nx * d * side, z = p.z + sa * a + p.nz * d * side;
        if (api.distTo(x, z) < 28) return false;
      }
      return !placed.some((q) => (q.x - p.x - p.nx * 40 * side) ** 2 + (q.z - p.z - p.nz * 40 * side) ** 2 < 70 * 70);
    };
    const pal = [0xd62828, 0xffc300, 0x3a86ff, 0xffffff, 0xff4fd8, 0x3ee8ff, 0xf77f00];
    for (let t = 0; t < 24 && placed.length < 7; t++) {
      const i = Math.floor(((t * 0.37) % 1) * N);
      for (const side of [1, -1]) {
        if (!ok(i, side) || placed.length >= 7) continue;
        const p = tr.pts[i];
        const x = p.x + p.nx * 34 * side, z = p.z + p.nz * 34 * side, ry = -p.ang + (side < 0 ? PI : 0);
        placed.push({ x, z });
        const m = new THREE.Mesh(stand.geometry, stand.material);
        m.position.set(x, 0, z); m.rotation.y = ry;
        scene.add(m);
        const c = Math.cos(ry), s = Math.sin(ry);
        for (let k = 0; k < ROWS; k++) for (let a = -L / 2 + 0.8; a < L / 2 - 0.5; a += 1.15) {
          if (api.rng() < 0.12) continue;
          const lx = a + (api.rng() - 0.5) * 0.3, lz = k * 2.6;
          // lokale x/z naar wereld (draaiing rond y)
          crowd.push({ x: x + lx * c + lz * s, y: (k + 1) * 1.3, z: z - lx * s + lz * c, ry, sy: 0.9 + api.rng() * 0.3, c: pal[(api.rng() * pal.length) | 0] });
        }
        break;
      }
    }
    scene.add(instanced(bake([I(box(0.7, 1, 0.5), 0xffffff, [0, 0.5, 0]), I(oct(0.3), 0xf1c27d, [0, 1.25, 0])]), crowd));
    // Vuurwerk: bollen van vonken die openspatten
    const pts = [];
    for (let i = 0; i < 90; i++) {
      const u = api.rng() * 2 - 1, a = api.rng() * TAU, r = Math.sqrt(1 - u * u);
      pts.push(Math.cos(a) * r, u, Math.sin(a) * r);
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    spots(api, 6, 70, 200, 60).forEach((sp, i) => {
      const mat = new THREE.PointsMaterial({ color: pal[i % pal.length], size: 2.2, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      const fw = new THREE.Points(fg, mat), ph = api.rng() * 3, per = 2.4 + api.rng() * 1.2, y = 70 + api.rng() * 40;
      fw.position.set(sp.x, y, sp.z);
      fw.onBeforeRender = () => {
        const t = ((now() + ph) % per) / per;
        fw.scale.setScalar(1 + t * 20);
        fw.position.y = y - t * t * 8;
        mat.opacity = t < 0.08 ? t / 0.08 : 1 - (t - 0.08) / 0.92;
      };
      scene.add(fw);
    });
    scene.add(stars(api, 300));
  },
};

// ======================================================================
// Water: gedeelde hulp voor de watercircuits
// ======================================================================
// Landpunten: punten van de weg die geen hoge brug zijn; r = hoe breed het land daar is (smaller vlak bij een brug).
function landPts(tr, R) {
  const N = tr.pts.length, br = tr.pts.map((p) => p.fall && p.y >= 1);
  const near = br.map((b) => (b ? 0 : Infinity));
  for (let k = 0; k < 2 * N; k++) { const a = k % N, b = (k + N - 1) % N; near[a] = Math.min(near[a], near[b] + 1); }
  for (let k = 2 * N; k > 0; k--) { const a = k % N, b = (k + 1) % N; near[a] = Math.min(near[a], near[b] + 1); }
  const out = [];
  for (let i = 0; i < N; i += 2) if (!br[i]) out.push({ x: tr.pts[i].x, z: tr.pts[i].z, r: 26 + (R - 26) * Math.min(1, near[i] / 15) });
  return out;
}
// Snel opzoeken via een rooster: kleinste (afstand - r) tot de punten, of 99 als er niets binnen ~48 m ligt.
function nearest(pts, cell = 48) {
  const m = new Map();
  for (const p of pts) { const k = Math.floor(p.x / cell) + ',' + Math.floor(p.z / cell); (m.get(k) || m.set(k, []).get(k)).push(p); }
  return (x, z) => {
    const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
    let best = 99;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = m.get((gx + a) + ',' + (gz + b));
      if (l) for (const p of l) { const d = Math.hypot(p.x - x, p.z - z) - (p.r || 0); if (d < best) best = d; }
    }
    return best;
  };
}
const bridgePts = (tr) => nearest(tr.pts.filter((p, i) => i % 2 === 0 && p.fall && p.y >= 1));
// Aaneengesloten brugstukken
function bridgeRuns(tr) {
  const N = tr.pts.length, f = (i) => tr.pts[i].fall && tr.pts[i].y >= 1;
  let s = 0;
  while (s < N && f(s)) s++;
  if (s === N) return [tr.pts];
  const runs = [];
  let cur = null;
  for (let k = 1; k <= N; k++) {
    const i = (s + k) % N;
    if (f(i)) { if (!cur) runs.push(cur = []); cur.push(tr.pts[i]); } else cur = null;
  }
  return runs;
}
// Afgeronde rechthoek: positief buiten, negatief binnen.
function sdBox(q, x, z) {
  const dx = x - q.x, dz = z - q.z;
  const u = Math.abs(dx * q.c + dz * q.s) - q.hx + q.rr, v = Math.abs(-dx * q.s + dz * q.c) - q.hz + q.rr;
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - q.rr;
}
// Rimpeltextuur (of lichtnet voor zwembaden), wordt vermenigvuldigd met de waterkleur.
function waterTex(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ececec'; g.fillRect(0, 0, 128, 128);
  let s = 3;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = '#ffffff'; g.lineCap = 'round';
  // alles drie keer (verschoven) tekenen zodat de rand naadloos herhaalt
  const wrap = (draw) => { for (const ox of [-128, 0, 128]) for (const oy of [-128, 0, 128]) { g.save(); g.translate(ox, oy); draw(); g.restore(); } };
  const marks = Array.from({ length: kind === 'caustic' ? 22 : 60 }, () => [r() * 128, r() * 128, r(), r(), r(), r()]);
  wrap(() => marks.forEach(([x, y, a, b, c2, d]) => {
    g.globalAlpha = kind === 'caustic' ? 0.85 : 0.25 + a * 0.5;
    g.lineWidth = kind === 'caustic' ? 2 : 1 + b * 2;
    g.beginPath(); g.moveTo(x, y);
    if (kind === 'caustic') { g.bezierCurveTo(x + (a - 0.5) * 50, y + (b - 0.5) * 50, x + (c2 - 0.5) * 50, y + (d - 0.5) * 50, x + (d - 0.5) * 60, y + (a - 0.5) * 60); }
    else { const w = 6 + c2 * 16; g.quadraticCurveTo(x + w / 2, y - 3, x + w, y); }
    g.stroke();
  }));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// Het wateroppervlak: een rooster waarvan de hoogte volgt uit sd(x,z) (> 0 = water). Waar land is, zakt het onder
// de grond (y = 0), zodat de oever vanzelf een zachte lijn wordt. Ondiep water krijgt een lichtere kleur.
function waterSurface(api, w, sd, { outer = true, step = 10, pad = 300, shallow, tex = 'ripple', speed = 1, depth = 30 } = {}) {
  const B = bounds(api.tr);
  const x0 = B.x0 - pad, z0 = B.z0 - pad;
  const nx = Math.ceil((B.x1 - B.x0 + 2 * pad) / step), nz = Math.ceil((B.z1 - B.z0 + 2 * pad) / step);
  const pos = [], col = [], uv = [], idx = [], S = [];
  const deep = new THREE.Color(w.color), sh = new THREE.Color(shallow ?? w.color), c = new THREE.Color();
  const vert = (x, y, z, s) => {
    pos.push(x, y, z); uv.push(x / 30, z / 30);
    c.copy(sh).lerp(deep, Math.min(1, Math.max(0, s / depth)));
    col.push(c.r, c.g, c.b);
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + i * step, z = z0 + j * step, s = sd(x, z);
    S.push(s);
    vert(x, Math.max(-3, Math.min(w.y, s * 0.03)), z, s);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, cc = a + nx + 1, d = cc + 1;
    if (Math.max(S[a], S[b], S[cc], S[d]) < -5) continue; // helemaal onder het land
    idx.push(a, cc, b, b, cc, d);
  }
  if (outer) {
    const x1 = x0 + nx * step, z1 = z0 + nz * step, X0 = B.cx - 1200, X1 = B.cx + 1200, Z0 = B.cz - 1200, Z1 = B.cz + 1200;
    const quad = (xa, za, xb, zb) => {
      const n = pos.length / 3;
      vert(xa, w.y, za, 99); vert(xb, w.y, za, 99); vert(xa, w.y, zb, 99); vert(xb, w.y, zb, 99);
      idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    };
    quad(X0, Z0, X1, z0); quad(X0, z1, X1, Z1); quad(X0, z0, x0, z1); quad(x1, z0, X1, z1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const map = waterTex(tex);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, map, shininess: 80, specular: 0x777777 }));
  // Glinstering: de rimpels schuiven traag
  mesh.onBeforeRender = () => { const t = now() * speed; map.offset.set((t * 0.011) % 1, (t * 0.007) % 1); };
  return mesh;
}
// Laat iets op het water deinen.
const bob = (o, amp = 0.12, speed = 1.4, ph = 0) => { if (o) o.onBeforeRender = () => { o.position.y = Math.sin(now() * speed + ph) * amp; }; return o; };
// Glijbaan als schroeflijn: n stukjes van hoogte y0 naar y1, rond (cx, cz) met straal r.
function spiral(cx, cz, r, y0, y1, n, a0, da, colors) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = a0 + (da * (k + 0.5)) / n, y = y0 + ((y1 - y0) * (k + 0.5)) / n;
    const run = (r * Math.abs(da)) / n, drop = (y0 - y1) / n, len = Math.hypot(run, drop) * 1.1;
    const yaw = da > 0 ? -(a + PI / 2) : -(a - PI / 2);
    out.push(...tf([I(box(len, 0.35, 2), colors[k % colors.length]), I(box(len, 0.6, 0.2), 0xffffff, [0, 0.3, 0.95]), I(box(len, 0.6, 0.2), 0xffffff, [0, 0.3, -0.95])],
      [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [0, yaw, -Math.atan2(drop, run)]));
  }
  return out;
}

// ======================================================================
// 13. Ontbijthaven: zonnige haven met kades, steigers en eierbootjes
// ======================================================================
const eggBoat = [
  I(new THREE.SphereGeometry(1, 12, 5, 0, TAU, PI / 2, PI / 2), 0xfffdf6, [0, 0.6, 0], [3.2, 1.4, 1.8]),
  I(cyl(1, 1, 0.15, 16), 0xfff3dc, [0, 0.65, 0], [3.1, 1, 1.75]), I(half(1.1, 10), 0xffb703, [0.5, 0.7, 0], [1.1, 0.9, 1], null, 's'),
  I(cyl(0.08, 0.08, 4, 4), 0x6b4a2e, [-0.8, 2.6, 0]), I(box(1, 0.6, 0.05), 0xe63946, [-0.3, 4.3, 0]),
];
const cupBoat = [
  I(cyl(2.6, 2.6, 0.3, 16), 0xf1faee, [0, 0.1, 0]), I(cyl(1.8, 1.4, 2, 14), 0xffffff, [0, 0.6, 0], null, null, 's'),
  I(cyl(1.65, 1.65, 0.1, 14), 0x5b3a29, [0, 1.55, 0], null, null, 's'), I(tor(0.6, 0.18, TAU, 5, 10), 0xffffff, [2.0, 0.8, 0]),
  I(cyl(0.07, 0.07, 3.8, 4), 0x6b4a2e, [0, 3.4, 0]), I(box(1.6, 2.4, 0.06), 0x2a9d8f, [0.85, 3.6, 0]),
];
const harbor = {
  sky: 0x7cc6ff, fog: 0xcfeaff, fogNear: 110, fogFar: 520,
  hemi: [0xffffff, 0x4a6a80, 1.5], sun: [0xfff3dc, 1.7],
  ground: '#b9b2a5', ground2: '#a39b8c', road: '#4f5466', curb: ['#1d3557', '#f1faee'],
  deck: 0x6b4a2e, pillar: 0x5a3a22, tunnel: 0x9a3b2e, night: false,
  water: { y: 0.15, color: 0x1f6fb2 },
  // Kasseien
  groundPaint: (g, w, h) => {
    g.fillStyle = '#8f8879'; g.fillRect(0, 0, w, h);
    let s = 5;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const cols = ['#b9b2a5', '#aaa294', '#c4bdb0', '#b0a898'];
    for (let y = 0, row = 0; y < h; y += 20, row++) for (let x = (row % 2) * -16; x < w; x += 32) {
      g.fillStyle = cols[(r() * cols.length) | 0];
      g.beginPath(); g.roundRect(x + 2, y + 2, 28, 16, 5); g.fill();
    }
  },
  // Kaderand met bolders en een hangend touw
  wall: () => bake([
    I(box(7.8, 0.7, 1.6), 0x8a8478, [0, 0.35, 0], null, null, 'f'), I(box(7.8, 0.12, 1.7), 0xf1faee, [0, 0.76, 0]),
    ...[-2.6, 2.6].flatMap((x) => [I(cyl(0.32, 0.38, 1.1, 8), 0x2b2d42, [x, 1.25, 0]), I(cyl(0.5, 0.32, 0.25, 8), 0x2b2d42, [x, 1.9, 0])]),
    I(tor(2.6, 0.08, PI, 4, 10), 0xd9c08c, [0, 1.75, 0], [1, 0.35, 1], [0, 0, PI]),
  ]),
  props: () => [
    // Gestapelde kratten op een pallet
    prop(4, [I(box(5.6, 0.3, 2.8), 0x9c6b3d, [1.3, 0.15, 0]), I(box(2.4, 2.4, 2.4), 0xc0392b, [0, 1.5, 0]), I(box(2.4, 2.4, 2.4), 0x2a9d8f, [2.6, 1.5, 0.1], null, [0, 0.1, 0]),
      I(box(2.4, 2.4, 2.4), 0xe9c46a, [1.3, 3.9, 0], null, [0, -0.2, 0]), I(box(2.45, 0.3, 2.45), 0x6b4a2e, [0, 1.5, 0]), I(box(2.45, 0.3, 2.45), 0x6b4a2e, [2.6, 1.5, 0.1], null, [0, 0.1, 0])]),
    // Vaten
    prop(3, [...[[0, 0], [2, 0.4]].flatMap(([x, z]) => [I(cyl(0.9, 0.9, 2.2, 10), 0x8b5a2b, [x, 1.1, z]), I(cyl(0.95, 0.95, 0.2, 10), 0x3a2a1a, [x, 0.5, z]), I(cyl(0.95, 0.95, 0.2, 10), 0x3a2a1a, [x, 1.7, z])]),
      I(cylZ(0.9, 2.2, 10), 0x8b5a2b, [1, 0.9, 2.2])]),
    // Havenkraan
    prop(1, [...[[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([x, z]) => I(box(0.6, 12, 0.6), 0xf4a261, [x, 6, z])),
      I(box(6.6, 0.6, 0.6), 0xf4a261, [0, 6, -3]), I(box(6.6, 0.6, 0.6), 0xf4a261, [0, 6, 3]), I(box(4, 3, 4), 0xe76f51, [0, 13.5, 0]),
      I(box(12, 0.8, 0.8), 0xf4a261, [4, 16, 0], null, [0, 0, 0.45]), I(box(3, 2.5, 3), 0x3a3e48, [-3.2, 14, 0]),
      I(cyl(0.05, 0.05, 7, 3), 0x2b2d42, [9.4, 15.1, 0]), I(box(0.6, 0.8, 0.3), 0x2b2d42, [9.4, 11.4, 0])]),
    // Havenlantaarn met reddingsboei
    prop(2, [I(cyl(0.15, 0.2, 6, 6), 0x264653, [0, 3, 0]), I(box(0.7, 0.9, 0.7), 0xfff3c4, [0, 6.3, 0]), I(cone(0.6, 0.6, 4), 0x264653, [0, 7.05, 0], null, [0, PI / 4, 0]),
      I(tor(0.6, 0.18, TAU, 5, 12), 0xf77f00, [0, 2.2, 0.35])]),
    // Touwrol en anker
    prop(2, [I(tor(1, 0.3, TAU, 5, 12), 0xd9c08c, [0, 0.3, 0], null, [PI / 2, 0, 0]), I(tor(0.9, 0.28, TAU, 5, 12), 0xcdb37e, [0, 0.85, 0], null, [PI / 2, 0, 0]),
      I(box(0.35, 4, 0.35), 0x2b2d42, [2.6, 2.2, 0]), I(tor(0.45, 0.1, TAU, 4, 8), 0x2b2d42, [2.6, 4.5, 0]), I(box(2, 0.3, 0.3), 0x2b2d42, [2.6, 3.8, 0]),
      I(tor(1.4, 0.18, PI, 4, 10), 0x2b2d42, [2.6, 1.4, 0], null, [0, 0, PI])]),
  ],
  // Vuurtoren op een rots, met een wachtershuisje
  landmark: () => {
    const items = [I(rock(14), 0x7a7570, [0, 0, 0], [1.4, 0.45, 1.3], null, 'f'), I(rock(8), 0x8a8580, [10, 1, 8], [1, 0.6, 1], [0.5, 0, 0], 'f'),
      I(cyl(8.5, 9.5, 2, 16), 0xe9e4da, [0, 6, 0])];
    for (let k = 0; k < 5; k++) items.push(I(cyl(5.6 - k * 0.4, 6 - k * 0.4, 6, 16), k % 2 ? 0xffffff : 0xd62828, [0, 10 + k * 6, 0]));
    items.push(I(cyl(5, 5, 0.6, 16), 0x2b2d42, [0, 37.3, 0]), I(tor(4.8, 0.12, TAU, 4, 20), 0x2b2d42, [0, 38.6, 0], null, [PI / 2, 0, 0]),
      I(cyl(2.8, 2.8, 4, 12), 0xfff3a0, [0, 39.6, 0], null, null, 'g'), I(cone(3.8, 3.5, 12), 0xd62828, [0, 43.4, 0]), I(sph(0.6, 6), 0x2b2d42, [0, 45.5, 0]),
      I(box(7, 4, 5), 0xffffff, [-9, 8.5, 5]), I(prism(3.2, 7.4), 0xd62828, [-9, 12.1, 5], [1, 0.8, 1]), I(box(1.2, 2, 0.1), 0x1d3557, [-9, 7.6, 7.55]));
    return group(bakeMesh(items));
  },
  extras: (scene, api) => {
    const { tr } = api, N = tr.pts.length, R = 42;
    const land = nearest(landPts(tr, R)), brid = bridgePts(tr);
    // Kades: rechthoeken naast de weg
    const quays = [];
    for (let k = 0; k < 9; k++) {
      const p = tr.pts[Math.floor(((k + 0.3) / 9) * N)], side = k % 2 ? 1 : -1;
      if (p.fall) continue;
      const q = { x: p.x + p.nx * side * (R + 18), z: p.z + p.nz * side * (R + 18), c: Math.cos(p.ang), s: Math.sin(p.ang), hx: 26 + api.rng() * 14, hz: 22, rr: 4 };
      const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => [q.x + q.c * a * q.hx - q.s * b * q.hz, q.z + q.s * a * q.hx + q.c * b * q.hz]);
      if (pts.every(([x, z]) => api.distTo(x, z) > 30 && brid(x, z) > 30)) quays.push(q);
    }
    const sd = (x, z) => { let s = land(x, z); for (const q of quays) s = Math.min(s, sdBox(q, x, z)); return s; };
    scene.add(waterSurface(api, harbor.water, sd, { shallow: 0x3aa0c8 }));
    // Steigers met aangemeerde bootjes
    const pier = bake([I(box(36, 0.4, 5), 0x8b5a2b, [18, 1.2, 0]),
      ...[3, 9, 15, 21, 27, 33].flatMap((x) => [I(cyl(0.3, 0.3, 3, 6), 0x5a3a22, [x, 0, 2.6]), I(cyl(0.3, 0.3, 3, 6), 0x5a3a22, [x, 0, -2.6])]),
      I(cyl(0.3, 0.35, 0.8, 6), 0x2b2d42, [35, 1.8, 2]), I(cyl(0.3, 0.35, 0.8, 6), 0x2b2d42, [35, 1.8, -2])]);
    const moored = [];
    for (let k = 0; k < 14; k++) {
      const p = tr.pts[Math.floor(((k + 0.6) / 14) * N)], side = k % 2 ? -1 : 1;
      if (p.fall) continue;
      const dx = p.nx * side, dz = p.nz * side, sx = p.x + dx * (R - 3), sz = p.z + dz * (R - 3);
      const along = (t) => [sx + dx * t, sz + dz * t];
      let ok = sd(...along(36)) > 4;
      for (let t = 0; ok && t <= 36; t += 6) { const [x, z] = along(t); ok = api.distTo(x, z) > 26 && (t < 8 || sd(x, z) > 0); }
      if (!ok) continue;
      const m = new THREE.Mesh(pier.geometry, pier.material);
      m.position.set(sx, 0, sz); m.rotation.y = -Math.atan2(dz, dx);
      scene.add(m);
      for (const [t, l] of [[14, 6.5], [28, -6.5]]) moored.push({ x: sx + dx * t - dz * l, z: sz + dz * t + dx * l, ry: -Math.atan2(dz, dx) });
    }
    const free = spots(api, 16, 50, 260, 30, (x, z) => sd(x, z) > 12).map((s) => ({ x: s.x, z: s.z, ry: api.rng() * TAU }));
    const all = [...moored, ...free];
    scene.add(bob(instanced(bake(eggBoat), all.filter((_, i) => i % 2 === 0)), 0.12, 1.3));
    scene.add(bob(instanced(bake(cupBoat), all.filter((_, i) => i % 2 === 1)), 0.12, 1.5, 1.7));
    const buoy = bake([I(cone(0.6, 1.4, 8), 0xd62828, [0, 0.5, 0]), I(cyl(0.45, 0.45, 0.3, 8), 0xffffff, [0, 0.55, 0]), I(sph(0.25, 6), 0xd62828, [0, 1.35, 0])]);
    scene.add(bob(instanced(buoy, spots(api, 20, 32, 140, 20, (x, z) => sd(x, z) > 6).map((s) => ({ x: s.x, z: s.z }))), 0.15, 1.8, 0.6));
    return { keepOut: (x, z) => sd(x, z) > -4 };
  },
};

// ======================================================================
// 14. Koffierivier: een bruine koffierivier door een groen dal
// ======================================================================
const river = {
  sky: 0x9fd8f0, fog: 0xd5ecd8, fogNear: 100, fogFar: 470,
  hemi: [0xffffff, 0x4a6a30, 1.5], sun: [0xfff0d0, 1.7],
  ground: '#4f9a42', ground2: '#6aa84f', road: '#5b5450', curb: ['#6f4e37', '#f3e5c8'],
  deck: 0x8a5a3a, pillar: 0x7a6a5a, tunnel: 0x6f6a60, night: false,
  water: { y: 0.15, color: 0x6f4e37 },
  // Rivierstenen met mos en een varen
  wall: () => bake([
    I(ico(1.3), 0x8a8478, [-2.6, 0.7, 0], [1.4, 0.75, 1.1]), I(ico(1.1), 0x9a948a, [0.2, 0.6, 0.1], [1.3, 0.8, 1]), I(ico(1.4), 0x7a756c, [2.9, 0.75, -0.1], [1.2, 0.7, 1]),
    I(ico(0.8), 0x5f8a3a, [-2.4, 1.4, 0], [1.4, 0.4, 1]), I(ico(0.7), 0x5f8a3a, [3.0, 1.45, 0], [1.3, 0.4, 1]),
    I(cone(0.9, 1.6, 5), 0x3f8f3f, [1.5, 0.8, 0.6], [1, 1, 0.4], [0.3, 0, 0.3]), I(cone(0.9, 1.4, 5), 0x4f9f4a, [-0.9, 0.7, -0.6], [1, 1, 0.4], [-0.3, 0, -0.3]),
  ]),
  props: () => [
    prop(5, [I(cyl(0.4, 0.6, 3.5, 6), 0x6b4a2e, [0, 1.75, 0]), I(sph(2.6, 9), 0x3f8f3f, [0, 4.6, 0]), I(sph(2, 8), 0x4f9f4a, [1.5, 5.6, 0.6]), I(sph(1.8, 8), 0x357f38, [-1.3, 5.2, -0.8])]),
    // Bemoste kei
    prop(3, [I(rock(2.2), 0x8a8478, [0, 1.3, 0], [1.3, 0.8, 1], null, 'f'), I(half(1.9, 8), 0x5f8a3a, [0, 2.3, 0], [1.3, 0.35, 1]), I(rock(1.1), 0x9a948a, [2.4, 0.6, 0.8], null, null, 'f')]),
    // Koffiestruik met rode bessen
    prop(3, [I(sph(1.6, 8), 0x2f6b3a, [0, 1.4, 0], [1.2, 1, 1]), I(sph(1.2, 8), 0x357a42, [1.2, 1.1, 0.5]),
      ...[[1.2, 2.1, 0.9], [-1.1, 1.8, 0.8], [0.3, 2.7, -0.6], [1.9, 1.5, -0.2], [-0.6, 1.2, -1.4], [0.6, 2.4, 1.2]].map((p) => I(oct(0.22), 0xc0392b, p))]),
    // Kano op de oever met peddels
    prop(1, [I(half(1, 10), 0xf77f00, [0, 0, 0], [3.6, 0.8, 0.85]), I(box(3, 0.1, 0.25), 0x9c6b3d, [0.5, 0.15, 1.6], null, [0, 0.2, 0]), I(box(0.9, 0.12, 0.6), 0x9c6b3d, [2.2, 0.15, 1.9], null, [0, 0.2, 0])]),
    // Tentje met kampvuur
    prop(1, [I(prism(2, 4), 0xe76f51, [0, 1, 0], [1, 1.1, 1]), I(box(0.1, 1.5, 1), 0x3a2a1a, [2.01, 0.75, 0]),
      ...around(6, 0.9, (x, z) => [I(ico(0.3), 0x7a756c, [x + 5, 0.2, z])]), I(cone(0.5, 1.2, 5), 0xff8a2a, [5, 0.6, 0], null, null, 'g')]),
  ],
  // Waterval van koffie die uit een reuzenkoffiepot op een klif stroomt
  landmark: () => {
    const pot = [I(cyl(6, 7.5, 10, 16), 0xc0392b, [0, 0, 0], null, null, 's'), I(cyl(6.2, 6.2, 1, 16), 0x2b2d42, [0, 5.3, 0]), I(sph(1, 8), 0x2b2d42, [0, 6.4, 0]),
      I(tor(3.5, 0.6, PI, 6, 10), 0x2b2d42, [0, 1, -7.2], null, [0, PI / 2, 0]), I(cone(1.4, 5, 10), 0xc0392b, [0, 2, 8.5], null, [PI / 2, 0, 0], 's')];
    const rocks = bakeMesh([
      I(box(40, 30, 14), 0x8a7f72, [0, 15, -6], null, null, 'f'), I(rock(10), 0x7a7066, [-19, 12, -4], [1, 1.4, 1], null, 'f'), I(rock(10), 0x8a7f72, [19, 10, -5], [1, 1.2, 1], [0, 1, 0], 'f'),
      I(rock(6), 0x6f665c, [-12, 30, -8], null, null, 'f'), I(rock(5), 0x6f665c, [14, 29, -7], null, null, 'f'),
      I(half(5, 8), 0x3f8f3f, [-12, 33, -8], [1.2, 0.5, 1.2]), I(half(4, 8), 0x4f9f4a, [14, 32, -7], [1.2, 0.5, 1.2]),
      I(cyl(16, 16, 0.2, 24), 0x6f4e37, [0, 0.25, 8], null, null, 's'), I(new THREE.RingGeometry(5, 8, 20).rotateX(-PI / 2), 0xf3e5c8, [0, 0.4, 4]),
      I(sph(2, 7), 0xfff6e8, [-3, 0.8, 3], null, null, 't'), I(sph(2.4, 7), 0xfff6e8, [2.5, 1, 3], null, null, 't'), I(sph(1.6, 7), 0xfff6e8, [0, 0.6, 5.5], null, null, 't'),
      ...tf(pot, [0, 35, -7], [0.45, 0, 0]),
    ]);
    // Vallende koffie met schuimstrepen die naar beneden schuiven
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#7a5236'; g.fillRect(0, 0, 64, 128);
    let s = 9;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 40; i++) { g.globalAlpha = 0.3 + r() * 0.6; g.fillStyle = r() < 0.5 ? '#f3e5c8' : '#a77b55'; g.fillRect(r() * 64, r() * 128, 2 + r() * 4, 10 + r() * 40); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1.5);
    const fall = new THREE.Mesh(new THREE.BoxGeometry(9, 33, 0.6), new THREE.MeshLambertMaterial({ map: t }));
    fall.position.set(0, 16.5, 1.6);
    fall.onBeforeRender = () => { t.offset.y = (now() * 0.8) % 1; };
    return group(rocks, fall);
  },
  extras: (scene, api) => {
    const { tr } = api, B = bounds(tr);
    const land = nearest(landPts(tr, 28)), brid = bridgePts(tr);
    // De rivier volgt een kronkelende lijn door het midden van elke brug, dwars op de weg
    const runs = bridgeRuns(tr).slice(0, 4);
    const seeds = runs.length ? runs.map((run) => { const m = run[run.length >> 1]; return [m.x, m.z, Math.atan2(m.nz, m.nx)]; })
      : [[B.cx, B.cz, B.x1 - B.x0 > B.z1 - B.z0 ? PI / 2 : 0]];
    const rivers = seeds.map(([sx, sz, h0]) => {
      const leg = (back) => {
        const pts = [];
        let x = sx, z = sz, h = h0 + (back ? PI : 0);
        for (let s = 0; s < 28; s++) {
          h += (api.rng() - 0.5) * 0.45;
          x += Math.cos(h) * 14; z += Math.sin(h) * 14;
          if (s > 2 && land(x, z) < 14) break;
          pts.push([x, z]);
        }
        return pts;
      };
      const line = [...leg(true).reverse(), [sx, sz], ...leg(false)].map(([x, z], i) => ({ x, z, w: 11 + 4 * Math.sin(i * 0.45) }));
      let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
      line.forEach((p) => { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.z); d = Math.max(d, p.z); });
      return { line, x0: a - 30, x1: b + 30, z0: c - 30, z1: d + 30 };
    });
    const sdRiver = (x, z) => {
      let best = -99;
      for (const rv of rivers) {
        if (x < rv.x0 || x > rv.x1 || z < rv.z0 || z > rv.z1) continue;
        const L = rv.line;
        for (let i = 0; i + 1 < L.length; i++) {
          const p = L[i], q = L[i + 1], dx = q.x - p.x, dz = q.z - p.z;
          const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1)));
          const v = p.w + (q.w - p.w) * t - Math.hypot(x - p.x - dx * t, z - p.z - dz * t);
          if (v > best) best = v;
        }
      }
      return best;
    };
    const sd = (x, z) => Math.min(land(x, z), Math.max(sdRiver(x, z), 24 - brid(x, z)));
    scene.add(waterSurface(api, river.water, sd, { outer: false, step: 8, pad: 200, shallow: 0xa07850, speed: 3 }));
    // Stroomversnellingen: schuimvlekken en stenen in de rivier
    const foam = [], stones = [], canoes = [];
    rivers.forEach((rv) => rv.line.forEach((p, i) => {
      if (api.distTo(p.x, p.z) < 32 || sd(p.x, p.z) < 4) return;
      if (i % 2 === 0) foam.push({ x: p.x + (api.rng() - 0.5) * p.w, y: 0.17, z: p.z + (api.rng() - 0.5) * p.w, ry: api.rng() * PI, sx: 2 + api.rng() * 3, sy: 1, sz: 1 + api.rng() * 1.5 });
      if (i % 3 === 1) stones.push({ x: p.x + (api.rng() - 0.5) * p.w, z: p.z + (api.rng() - 0.5) * p.w, ry: api.rng() * PI, k: 0.6 + api.rng() * 0.8 });
      if (i % 7 === 3) canoes.push({ x: p.x, z: p.z, ry: api.rng() * TAU });
    }));
    scene.add(instanced(bake([I(disc(1, 10), 0xf3e5c8), I(disc(0.6, 8), 0xffffff, [0.4, 0.01, 0.2])]), foam));
    scene.add(instanced(bake([I(rock(1.6), 0x8a8478, [0, 0.2, 0], [1.3, 0.7, 1], null, 'f'), I(disc(2.6, 10), 0xf3e5c8, [0, 0.18, 0], [1, 1, 0.7])]), stones));
    scene.add(bob(instanced(bake([I(new THREE.SphereGeometry(1, 10, 4, 0, TAU, PI / 2, PI / 2), 0xf77f00, [0, 0.45, 0], [3.6, 0.8, 0.85]),
      I(box(0.5, 0.8, 0.5), 0x2a9d8f, [0.8, 0.8, 0]), I(sph(0.3, 6), 0xf1c27d, [0.8, 1.4, 0])]), canoes), 0.1, 1.6));
    return { keepOut: (x, z) => sd(x, z) > -4 };
  },
};

// ======================================================================
// 15. Kokoslagune: turquoise lagune met zandeilandjes
// ======================================================================
const palm = (() => {
  const it = [];
  let x = 0, y = 0;
  for (let k = 0; k < 4; k++) {
    const a = 0.1 + k * 0.12, L = 2.6;
    it.push(I(cyl(0.3 - k * 0.03, 0.38 - k * 0.03, L, 6), k % 2 ? 0xa07850 : 0x8b6440, [x + (Math.sin(a) * L) / 2, y + (Math.cos(a) * L) / 2, 0], null, [0, 0, -a]));
    x += Math.sin(a) * L; y += Math.cos(a) * L;
  }
  for (let i = 0; i < 7; i++) {
    const b = (i / 7) * TAU;
    it.push(I(box(5, 0.15, 1.2), i % 2 ? 0x2fbf4a : 0x45d16a, [x + Math.cos(b) * 2.2, y - 0.3, Math.sin(b) * 2.2], null, [0, -b, -0.4]));
  }
  [0, 2.1, 4.2].forEach((b) => it.push(I(sph(0.42, 6), 0x6b4a2e, [x + Math.cos(b) * 0.5, y - 0.6, Math.sin(b) * 0.5])));
  return it;
})();
const lagoon = {
  sky: 0x4fc3f7, fog: 0xbff0ff, fogNear: 120, fogFar: 560,
  hemi: [0xffffff, 0x3aa0a0, 1.6], sun: [0xfffbe0, 1.9],
  ground: '#f6e7b4', ground2: '#ecd798', road: '#6d6a75', curb: ['#ff7f50', '#fff8e7'],
  deck: 0xc9a36b, pillar: 0x8b5a2b, tunnel: 0x3f9a4f, night: false,
  water: { y: 0.15, color: 0x0a8fbf },
  // Bamboehekje met een bloem
  wall: () => bake([
    ...[-3.6, -1.8, 0, 1.8, 3.6].map((x, i) => I(cyl(0.2, 0.22, 2 + (i % 2) * 0.5, 5), i % 2 ? 0xc9b26b : 0xb59a52, [x, 1 + (i % 2) * 0.25, 0])),
    I(cylX(0.14, 8, 5), 0xa58a48, [0, 0.8, 0.25]), I(cylX(0.14, 8, 5), 0xa58a48, [0, 1.6, 0.25]),
    I(oct(0.3), 0xff4d6d, [-1.8, 2.65, 0]),
  ]),
  props: () => [
    prop(5, palm),
    // Kokosnoten, eentje open
    prop(2, [I(sph(0.55, 7), 0x6b4a2e, [0, 0.5, 0]), I(sph(0.55, 7), 0x5a3a22, [1, 0.5, 0.3]), I(sph(0.55, 7), 0x6b4a2e, [0.4, 0.5, -0.9]), I(sph(0.55, 7), 0x5a3a22, [0.5, 1.3, -0.2]),
      I(new THREE.SphereGeometry(0.55, 8, 3, 0, TAU, PI / 2, PI / 2), 0x6b4a2e, [-1.2, 0.55, 0.6]), I(cyl(0.5, 0.5, 0.05, 8), 0xfffdf6, [-1.2, 0.57, 0.6])]),
    // Strandhut op palen met rieten dak
    prop(2, [...[[-2, -2], [2, -2], [-2, 2], [2, 2]].map(([x, z]) => I(cyl(0.2, 0.2, 1.6, 5), 0x8b5a2b, [x, 0.8, z])),
      I(box(5, 0.3, 5), 0xc9a36b, [0, 1.6, 0]), I(box(4.2, 2.8, 4.2), 0xd4a76a, [0, 3.1, 0]), I(box(1.2, 2, 0.1), 0x5a3a22, [0, 2.7, 2.12]),
      I(cone(4.6, 3, 4), 0xe0c072, [0, 5.9, 0], null, [0, PI / 4, 0], 'f')]),
    // Hibiscusstruik
    prop(3, [I(sph(1.6, 8), 0x2f9a4a, [0, 1.3, 0], [1.3, 0.9, 1]), I(sph(1.1, 8), 0x3aad55, [1.4, 1, 0.6]),
      ...[[1, 2, 0.9], [-1.4, 1.7, 0.4], [0.2, 2.4, -0.8], [1.9, 1.5, -0.3], [-0.5, 1.1, 1.3]].map((p, i) => I(oct(0.35), [0xff4d6d, 0xff7f50, 0xff99c8][i % 3], p))]),
    // Tikifakkel
    prop(2, [I(cyl(0.12, 0.15, 3.2, 5), 0x8b5a2b, [0, 1.6, 0]), I(cyl(0.3, 0.2, 0.5, 6), 0x5a3a22, [0, 3.35, 0]), I(cone(0.3, 0.9, 5), 0xff8a2a, [0, 4, 0], null, null, 'g')]),
  ],
  // Tiki-ontbijtbar op een eigen eilandje
  landmark: () => {
    const tiki = [0, 1, 2].flatMap((k) => [I(box(3.5, 4, 3.5), [0x8b5a2b, 0x6b4a2e, 0xa0703c][k], [0, 2 + k * 4, 0]),
      I(box(0.8, 0.8, 0.1), 0xfff8e7, [-0.8, 2.8 + k * 4, 1.8]), I(box(0.8, 0.8, 0.1), 0xfff8e7, [0.8, 2.8 + k * 4, 1.8]),
      I(box(2.2, 0.6, 0.1), 0x2b1a10, [0, 1.3 + k * 4, 1.8])]);
    const items = [
      I(cyl(24, 26, 1, 20), 0xf6e7b4, [0, 0.2, 0]),
      ...[[-8, -6], [8, -6], [-8, 6], [8, 6]].map(([x, z]) => I(cyl(0.45, 0.45, 9, 6), 0x8b5a2b, [x, 5, z])),
      I(box(18, 0.6, 14), 0xc9a36b, [0, 2, 0]), I(box(12, 2.2, 2), 0x8b5a2b, [0, 3.4, 5]), I(box(12.4, 0.3, 2.4), 0xd4a76a, [0, 4.6, 5]),
      I(cone(13, 6, 6), 0xe0c072, [0, 12, 0], null, null, 'f'), I(cone(9, 4, 6), 0xd4b060, [0, 14.5, 0], null, [0, 0.5, 0], 'f'),
      ...[0, 1, 2].map((k) => I(cyl(3, 3, 0.6, 14), k % 2 ? 0xd9a25f : 0xe3b06d, [0, 16.8 + k * 0.6, 0])), I(sph(1.2, 8), 0xe63946, [0, 18.9, 0], [1, 1.2, 1], null, 's'),
      ...tf(tiki, [-15, 0.6, -4]), I(cone(1.5, 3, 5), 0x2fbf4a, [-15, 14.6, -4]),
      I(sph(4, 10), 0x6b4a2e, [13, 4.4, -4]), I(cyl(3.2, 3.2, 0.2, 12), 0xfffdf6, [13, 7.6, -4]), I(cyl(0.25, 0.25, 7, 5), 0xff6fa8, [12, 10, -4], null, [0, 0, 0.3]),
      I(cone(2.2, 0.8, 8), 0xff6fa8, [14.5, 10, -4]), I(cyl(0.08, 0.08, 2.6, 4), 0x8b5a2b, [14.5, 8.8, -4]),
      ...tf(palm, [16, 0.6, 12], [0, 2, 0]), ...tf(palm, [-18, 0.6, 10], [0, -0.6, 0], [1.2, 1.2, 1.2]),
    ];
    return group(bakeMesh(items));
  },
  extras: (scene, api) => {
    const { tr } = api, R = 30;
    const land = nearest(landPts(tr, R));
    const isles = spots(api, 16, 45, 190, 45).map((s) => ({ x: s.x, z: s.z, r: Math.min(10 + api.rng() * 20, s.d - 36) })).filter((s) => s.r >= 8);
    const sd = (x, z) => { let s = land(x, z); for (const i of isles) s = Math.min(s, Math.hypot(x - i.x, z - i.z) - i.r); return s; };
    scene.add(waterSurface(api, lagoon.water, sd, { shallow: 0x3ee0d0 }));
    // Koraal in het ondiepe water rond de eilandjes
    const coral = bake([I(ico(1.2), 0xff7f50, [0, 0, 0], [1.4, 0.8, 1.1], null, 'f'), I(cyl(0.15, 0.25, 1.8, 5), 0xff6fa8, [0.6, 0.6, 0.3], null, [0.3, 0, -0.4]),
      I(cyl(0.15, 0.25, 1.5, 5), 0xff6fa8, [-0.5, 0.5, -0.2], null, [-0.2, 0, 0.5]), I(ico(0.7), 0xffb703, [-0.9, 0.1, 0.8], null, null, 'f')]);
    scene.add(instanced(coral, spots(api, 50, 30, 200, 10, (x, z) => { const s = sd(x, z); return s > 2 && s < 12; }).map((s) => ({ x: s.x, z: s.z, ry: api.rng() * TAU, k: 0.7 + api.rng() * 0.8 }))));
    // Vlerkprauwen
    const canoe = bake([I(new THREE.SphereGeometry(1, 10, 4, 0, TAU, PI / 2, PI / 2), 0xb5651d, [0, 0.4, 0], [3.4, 0.7, 0.7]),
      I(box(0.2, 0.2, 3.6), 0x8b5a2b, [0.8, 0.6, 1.6]), I(box(0.2, 0.2, 3.6), 0x8b5a2b, [-0.8, 0.6, 1.6]), I(cylX(0.25, 3.4, 6), 0xd4a76a, [0, 0.35, 3.3]),
      I(cyl(0.06, 0.06, 4, 4), 0x8b5a2b, [0, 2.4, 0]), I(box(0.06, 2.6, 2), 0xfff8e7, [0, 2.6, 0.2])]);
    scene.add(bob(instanced(canoe, spots(api, 10, 40, 220, 40, (x, z) => sd(x, z) > 10).map((s) => ({ x: s.x, z: s.z, ry: api.rng() * TAU }))), 0.12, 1.4));
    return { keepOut: (x, z) => sd(x, z) > -4 };
  },
};

// ======================================================================
// 16. Ontbijtzwembad: een waterpark met glijbanen en donutbanden
// ======================================================================
const FRUIT = [0xff6fa8, 0xffe066, 0x7ed957, 0xff9f1c, 0x4fc3f7];
const waterpark = {
  sky: 0x8ee3ff, fog: 0xe0f7ff, fogNear: 110, fogFar: 500,
  hemi: [0xffffff, 0x88b0c0, 1.6], sun: [0xffffff, 1.7],
  ground: '#ffe6cc', ground2: '#f7d2ad', road: '#5a6b8c', curb: ['#ff6fa8', '#ffe066'],
  deck: 0xf4f1ea, pillar: 0xff9f1c, tunnel: 0xff6fa8, night: false,
  water: { y: 0.15, color: 0x1fa8e8 },
  // Perzikkleurige tegels
  groundPaint: (g, w, h) => {
    const n = 8, s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? '#ffe6cc' : '#ffdcbc'; g.fillRect(x * s, y * s, s, s); }
    g.fillStyle = '#f0c8a0';
    for (let i = 0; i <= n; i++) { g.fillRect(i * s - 1.5, 0, 3, h); g.fillRect(0, i * s - 1.5, w, 3); }
  },
  // Witte boord met een rij gekleurde drijvers (zoals een baanlijn)
  wall: () => bake([I(box(7.8, 0.5, 1.2), 0xffffff, [0, 0.25, 0]),
    ...[0, 1, 2, 3, 4].map((i) => I(cylX(0.5, 1.5, 6), FRUIT[i], [-3.1 + i * 1.55, 0.95, 0]))]),
  props: () => [
    // Glijbaantje rond een torentje
    prop(1, [...[[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]].map(([x, z]) => I(box(0.4, 8, 0.4), 0xffffff, [x, 4, z])),
      I(box(3, 0.3, 3), 0x4fc3f7, [0, 8, 0]), I(box(3, 1, 0.15), 0xff6fa8, [0, 8.6, -1.45]),
      ...spiral(0, 0, 3.6, 8, 0.6, 8, 0, PI * 1.6, [0xff6fa8, 0xffe066])]),
    // Donutband met spikkels
    prop(3, [I(tor(1.2, 0.55, TAU, 8, 16), 0xff8fab, [0, 0.55, 0], null, [PI / 2, 0, 0]),
      ...[0, 1, 2, 3, 4, 5].map((i) => I(box(0.35, 0.1, 0.1), FRUIT[i % 5], [Math.cos(i) * 1.2, 1.08, Math.sin(i) * 1.2], null, [0, i, 0]))]),
    // Parasol als sinaasappelschijf
    prop(3, [I(cyl(0.1, 0.1, 4.4, 5), 0xffffff, [0, 2.2, 0]), I(cone(3.2, 1, 12), 0xffffff, [0, 4.4, 0]), I(cone(3.0, 0.95, 12), 0xff9f1c, [0, 4.43, 0]),
      I(cone(0.6, 0.2, 8), 0xffffff, [0, 4.95, 0]), I(cyl(0.8, 0.8, 0.3, 8), 0xffffff, [0, 0.15, 0])]),
    // Twee ligstoelen met handdoek
    prop(3, [-1, 1].flatMap((side, i) => [I(box(4, 0.25, 1.4), 0xffffff, [0, 0.6, side * 1.2]), I(box(2.6, 0.2, 1.3), [0xff4d6d, 0x7ed957][i], [-0.4, 0.8, side * 1.2]),
      I(box(1.6, 0.2, 1.3), [0xff4d6d, 0x7ed957][i], [1.9, 1.15, side * 1.2], null, [0, 0, 0.6]),
      ...[[-1.8, -0.6], [-1.8, 0.6], [1.2, -0.6], [1.2, 0.6]].map(([x, z]) => I(box(0.15, 0.6, 0.15), 0xd8dde6, [x, 0.3, side * 1.2 + z]))])),
    // Strandwachtstoel met reddingsboei
    prop(1, [...[[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].map(([x, z]) => I(box(0.25, 4, 0.25), 0xffffff, [x, 2, z])),
      I(box(2, 0.3, 2), 0xff4d6d, [0, 4, 0]), I(box(2, 1.6, 0.25), 0xff4d6d, [0, 4.9, -0.9]), I(tor(0.6, 0.18, TAU, 5, 12), 0xff4d6d, [0, 2.6, 0.95]),
      I(cyl(0.05, 0.05, 2.4, 4), 0xffffff, [0.8, 5.2, 0]), I(cone(1.4, 0.6, 8), 0xffe066, [0.8, 6.4, 0])]),
  ],
  // Grote glijbaantoren met een spiraal en een rechte glijbaan naar een plonsbad
  landmark: () => {
    const items = [
      ...[[-5, -5], [5, -5], [-5, 5], [5, 5]].map(([x, z]) => I(box(1, 31, 1), 0xffffff, [x, 15.5, z])),
      ...[10, 20, 30].map((y, k) => I(box(11, 0.6, 11), FRUIT[k + 2], [0, y, 0])),
      I(box(11, 1.2, 0.3), 0xff6fa8, [0, 31, 5.4]), I(box(11, 1.2, 0.3), 0xff6fa8, [0, 31, -5.4]), I(box(0.3, 1.2, 11), 0xff6fa8, [-5.4, 31, 0]),
      I(cone(8, 5, 4), 0xff6fa8, [0, 34, 0], null, [0, PI / 4, 0], 'f'), I(cyl(0.1, 0.1, 4, 4), 0xffffff, [0, 38, 0]), I(box(2, 1.2, 0.05), 0xffe066, [1, 39.2, 0]),
      ...spiral(0, 0, 11, 30, 1.2, 22, -PI / 2, PI * 2.4, [0xff6fa8, 0xffe066, 0x7ed957]),
      ...tf([I(box(29, 0.4, 2.2), 0x4fc3f7), I(box(29, 0.7, 0.2), 0xffffff, [0, 0.35, 1.05]), I(box(29, 0.7, 0.2), 0xffffff, [0, 0.35, -1.05])], [16, 10.5, 0], [0, 0, -0.71]),
      ...[[11, 14.4], [21, 5.8]].map(([x, h]) => I(box(0.5, h, 0.5), 0xffffff, [x, h / 2, 0])),
      I(cyl(6, 6, 0.6, 20), 0xffffff, [26, 0.3, 0]), I(cyl(5, 5, 0.2, 20), 0x29b6f6, [26, 0.55, 0], null, null, 's'),
      I(cyl(4, 4, 0.2, 16), 0x29b6f6, [11 * Math.cos(-PI / 2 + PI * 2.4), 0.55, 11 * Math.sin(-PI / 2 + PI * 2.4)], null, null, 's'),
    ];
    return group(bakeMesh(items));
  },
  extras: (scene, api) => {
    const { tr } = api;
    const land = nearest(landPts(tr, 28)), brid = bridgePts(tr);
    // Zwembaden: afgeronde rechthoeken, plus water onder elke brug
    const pools = spots(api, 14, 60, 175, 70).map((s) => {
      const a = api.rng() * PI, k = Math.min(1, (s.d - 34) / 36);
      return { x: s.x, z: s.z, c: Math.cos(a), s: Math.sin(a), hx: (14 + api.rng() * 22) * k, hz: (9 + api.rng() * 12) * k, rr: 5 };
    }).filter((q) => q.hz >= 6);
    const sd = (x, z) => {
      let s = 24 - brid(x, z);
      for (const q of pools) s = Math.max(s, -sdBox(q, x, z));
      return Math.min(land(x, z), s);
    };
    scene.add(waterSurface(api, waterpark.water, sd, { outer: false, step: 5, pad: 200, shallow: 0x7fe6ff, tex: 'caustic', speed: 2, depth: 8 }));
    // Witte boord rond elk zwembad
    const rim = [];
    for (const q of pools) {
      const a = Math.atan2(q.s, q.c), ix = q.hx - q.rr, iz = q.hz - q.rr, it = [
        I(box(2 * ix, 0.3, 1.4), 0xffffff, [0, 0.2, q.hz]), I(box(2 * ix, 0.3, 1.4), 0xffffff, [0, 0.2, -q.hz]),
        I(box(1.4, 0.3, 2 * iz), 0xffffff, [q.hx, 0.2, 0]), I(box(1.4, 0.3, 2 * iz), 0xffffff, [-q.hx, 0.2, 0]),
      ];
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        it.push(I(new THREE.RingGeometry(q.rr - 0.7, q.rr + 0.7, 5, 1, Math.atan2(-sz, sx) - PI / 4, PI / 2).rotateX(-PI / 2), 0xffffff, [sx * ix, 0.35, sz * iz]));
      }
      rim.push(...tf(it, [q.x, 0, q.z], [0, -a, 0]));
    }
    if (rim.length) scene.add(bakeMesh(rim));
    // Drijvende donuts en watermeloenschijven
    const float = spots(api, 40, 30, 190, 8, (x, z) => sd(x, z) > 3);
    const donut = bake([I(tor(1.2, 0.55, TAU, 8, 16), 0xffffff, [0, 0.2, 0], null, [PI / 2, 0, 0])]);
    scene.add(bob(instanced(donut, float.filter((_, i) => i % 3 !== 2).map((s) => ({ x: s.x, z: s.z, ry: api.rng() * TAU, c: FRUIT[(api.rng() * 5) | 0] }))), 0.1, 1.7));
    const melon = bake([I(new THREE.CylinderGeometry(2, 2, 0.6, 12, 1, false, 0, PI), 0x7ed957, [0, 0.25, 0]), I(new THREE.CylinderGeometry(1.8, 1.8, 0.62, 12, 1, false, 0, PI), 0xff4d6d, [0, 0.25, 0]),
      I(box(0.05, 0.62, 3.6), 0xff4d6d, [0, 0.25, 0])]);
    scene.add(bob(instanced(melon, float.filter((_, i) => i % 3 === 2).map((s) => ({ x: s.x, z: s.z, ry: api.rng() * TAU }))), 0.1, 1.5, 1));
    return { keepOut: (x, z) => sd(x, z) > -3 };
  },
};

// ======================================================================
// Hulp voor de actiebeker
// ======================================================================
// Gestreepte kegel/cilinder uit taartpunten (voor tenten, daken, parasols)
const slicesCone = (r, h, n, colors, p, k = 'l') => Array.from({ length: n }, (_, i) => I(new THREE.ConeGeometry(r, h, 1, 1, false, (i * TAU) / n, TAU / n), colors[i % colors.length], p, null, null, k));
const slicesCyl = (r, h, n, colors, p, k = 'l') => Array.from({ length: n }, (_, i) => I(new THREE.CylinderGeometry(r, r, h, 1, 1, true, (i * TAU) / n, TAU / n), colors[i % colors.length], p, null, null, k));
// Puntjes die steeds rond de camera hangen en vallen (hagel). Eén tegel herhaalt zich in x, y en z,
// zodat het verschuiven naadloos is; werkt per camera, dus ook in split-screen.
function fallingCloud(api, { n = 320, W = 60, H = 40, v = 18, wind = 6, colors, size = 7, tex }) {
  const pos = [], col = [], c = new THREE.Color();
  const base = Array.from({ length: n }, () => [api.rng() * W, api.rng() * H, api.rng() * W, colors[(api.rng() * colors.length) | 0]]);
  for (const dx of [0, W]) for (const dy of [0, H, 2 * H]) for (const dz of [0, W]) for (const [x, y, z, k] of base) {
    pos.push(x + dx, y + dy, z + dz); c.set(k); col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, map: tex, alphaTest: 0.5 }));
  pts.frustumCulled = false; pts.matrixAutoUpdate = false; pts.matrixWorldAutoUpdate = false;
  pts.onBeforeRender = (r, s, cam) => {
    const e = cam.matrixWorld.elements, t = now(), sx = (t * wind) % W;
    pts.matrixWorld.makeTranslation(Math.floor((e[12] - sx) / W) * W + sx - W / 2, e[13] - 1.5 * H - ((t * v) % H), Math.floor(e[14] / W) * W - W / 2);
  };
  return pts;
}
const canvasTex = (w, h, paint) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

// ======================================================================
// 17. Ontbijtfabriek: lopende banden, buizen en schoorstenen
// ======================================================================
const STEEL = 0xa0a6b2, HAZ = 0xffcc00;
const factory = {
  sky: 0x8a8f96, fog: 0x9a9aa0, fogNear: 60, fogFar: 380,
  hemi: [0xfff4e0, 0x50545a, 1.4], sun: [0xffe8c0, 1.2],
  ground: '#8a8e94', ground2: '#7a7e84', road: '#3c3f46', curb: ['#ffcc00', '#1a1a1a'],
  deck: 0x5a5e66, pillar: 0xd9a400, tunnel: 0x6a6e76, night: false,
  // Traanplaat met gele lijnen
  groundPaint: (g, w, h) => {
    g.fillStyle = '#8a8e94'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9ea2a8';
    for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < w; x += 16) { g.save(); g.translate(x + 4, y + 4); g.rotate(0.7); g.fillRect(-4, -1.5, 8, 3); g.restore(); }
    g.fillStyle = '#6a6e74';
    for (let i = 0; i <= 2; i++) { g.fillRect((i * w) / 2 - 2, 0, 4, h); g.fillRect(0, (i * h) / 2 - 2, w, 4); }
    g.fillStyle = '#d9a400'; g.fillRect(w / 4 - 5, 0, 10, h);
  },
  // Geel-zwarte veiligheidsbarrière
  wall: () => bake([
    I(box(7.8, 1.1, 0.9), HAZ, [0, 0.75, 0]), I(box(7.8, 0.2, 1.1), 0x3a3e46, [0, 0.1, 0]),
    ...[-3, -1.8, -0.6, 0.6, 1.8, 3].flatMap((x) => [I(box(0.35, 1.05, 0.05), 0x1a1a1a, [x, 0.75, 0.46], null, [0, 0, 0.6]), I(box(0.35, 1.05, 0.05), 0x1a1a1a, [x, 0.75, -0.46], null, [0, 0, 0.6])]),
  ]),
  props: () => [
    // Buizen met bocht, flenzen en een kraanwiel
    prop(3, [I(cylX(0.9, 10, 10), STEEL, [0, 2.4, 0], null, null, 's'), I(box(0.4, 2.4, 1.6), 0x5a5e66, [-4, 1.2, 0]), I(box(0.4, 2.4, 1.6), 0x5a5e66, [3.5, 1.2, 0]),
      I(tor(1.6, 0.9, PI / 2, 8, 6), STEEL, [5, 4, 0], null, [0, 0, -PI / 2], 's'), I(cyl(0.9, 0.9, 6, 10), STEEL, [6.6, 7, 0], null, null, 's'),
      I(cylX(1.1, 0.4, 10), 0x6a6e76, [-1.5, 2.4, 0]), I(cyl(1.1, 1.1, 0.4, 10), 0x6a6e76, [6.6, 8.5, 0]), I(tor(0.7, 0.12, TAU, 4, 10), 0xd62828, [1.5, 2.4, 1.3])]),
    // Schoorsteen met stoom
    prop(2, [I(cyl(1.6, 2, 18, 10), 0x8a4a3a, [0, 9, 0]), I(cyl(1.65, 1.65, 1.2, 10), 0xffffff, [0, 15.5, 0]), I(cyl(1.62, 1.62, 1.2, 10), 0xd62828, [0, 16.7, 0]),
      I(sph(2, 8), 0xe8e8ec, [0, 19.6, 0], null, null, 't'), I(sph(2.8, 8), 0xdcdce2, [0.8, 22.4, 0.4], null, null, 't'), I(sph(3.6, 8), 0xd0d0d8, [2, 26, 1], null, null, 't')]),
    // Toasterpers
    prop(2, [I(box(5, 4, 3.5), STEEL, [0, 2, 0], null, null, 's'), I(box(3.6, 0.2, 0.7), 0xff7a1a, [0, 4.05, -0.7], null, null, 'g'), I(box(3.6, 0.2, 0.7), 0xff7a1a, [0, 4.05, 0.7], null, null, 'g'),
      I(box(1.6, 2, 0.4), 0xd9a25f, [-0.8, 4.6, -0.7]), I(box(1.6, 2, 0.4), 0xc98a4a, [0.8, 4.4, 0.7]),
      I(box(0.4, 8, 0.4), HAZ, [-3, 4, 0]), I(box(0.4, 8, 0.4), HAZ, [3, 4, 0]), I(box(6.4, 0.6, 0.6), HAZ, [0, 8, 0]),
      I(cyl(0.35, 0.35, 2, 8), STEEL, [0, 6.8, 0], null, null, 's'), I(box(4, 0.4, 2.4), 0x3a3e46, [0, 5.9, 0])]),
    // Eierkratten op een pallet en een gevarenvat
    prop(3, [I(box(6, 0.3, 3), 0x9c6b3d, [0, 0.15, 0]), I(box(2.8, 1.4, 2.8), 0x9c6b3d, [-1.5, 1, 0]), I(box(2.8, 1.4, 2.8), 0x8b5a2b, [1.5, 1, 0]),
      ...[[-2.2, -0.7], [-0.8, -0.7], [-2.2, 0.7], [-0.8, 0.7], [0.8, 0], [2.2, 0]].map(([x, z]) => I(sph(0.55, 7), 0xfff3dc, [x, 1.9, z], [1, 1.25, 1])),
      I(cyl(0.9, 0.9, 2.2, 10), HAZ, [4.4, 1.1, 1]), I(cyl(0.92, 0.92, 0.4, 10), 0x1a1a1a, [4.4, 1.4, 1])]),
    // Tank met meter en zwaailicht
    prop(2, [I(cyl(2.5, 2.5, 6, 12), STEEL, [0, 4, 0], null, null, 's'), I(half(2.5, 12), STEEL, [0, 7, 0], [1, 0.5, 1], null, 's'),
      ...[[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].map(([x, z]) => I(box(0.3, 1.2, 0.3), 0x5a5e66, [x, 0.6, z])),
      I(cylZ(0.6, 0.15, 10), 0x7ed957, [0, 4.5, 2.5], null, null, 'g'), I(oct(0.45), 0xff7a1a, [0, 8.4, 0], null, null, 'g')]),
  ],
  // Eierkraakmachine: portaalkraan met een reuzenei boven een pan, gevoed door een graansilo
  landmark: () => {
    const items = [
      I(box(30, 1, 22), 0x4a4e56, [0, 0.5, 0]), I(box(30.2, 0.4, 0.4), HAZ, [0, 1.1, 11]), I(box(30.2, 0.4, 0.4), HAZ, [0, 1.1, -11]),
      ...[[-12, -8], [12, -8], [-12, 8], [12, 8]].map(([x, z]) => I(box(1.5, 30, 1.5), HAZ, [x, 15, z])),
      I(box(26, 1.5, 1.5), HAZ, [0, 30, -8]), I(box(26, 1.5, 1.5), HAZ, [0, 30, 8]), I(box(1.5, 1.5, 17.5), HAZ, [0, 30, 0]),
      I(cyl(0.8, 0.8, 6, 8), STEEL, [0, 26.5, 0], null, null, 's'),
      I(sph(6, 16), 0xfff3dc, [0, 17, 0], [1, 1.3, 1], null, 's'),
      I(box(1.2, 10, 1.2), HAZ, [-6.8, 19, 0], null, [0, 0, -0.25]), I(box(1.2, 10, 1.2), HAZ, [6.8, 19, 0], null, [0, 0, 0.25]),
      I(box(2.5, 1, 1.4), 0x3a3e46, [-5.6, 14, 0]), I(box(2.5, 1, 1.4), 0x3a3e46, [5.6, 14, 0]),
      ...Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * TAU; return I(box(2.3, 0.18, 0.18), 0x5a4030, [Math.cos(a) * 6.0, 17.5 + (i % 2 ? 0.3 : -0.3), Math.sin(a) * 6.0], null, [0, -(a + PI / 2), i % 2 ? 0.45 : -0.45]); }),
      I(cyl(10, 9, 2, 24), 0x2b2d42, [0, 2, 0], null, null, 's'), I(cyl(6, 6.3, 0.4, 20), 0xfffdf6, [0, 3.2, 0]), I(half(2.2, 12), 0xffb703, [0, 3.3, 0], [1, 0.6, 1], null, 's'),
      I(box(5, 4, 4), 0x5a5e66, [11, 3, 7]), I(box(3.6, 1.6, 0.1), 0x3ee8ff, [11, 3.8, 9.05], null, null, 'g'),
      ...[[-12, -8], [12, -8], [-12, 8], [12, 8]].map(([x, z]) => I(oct(0.7), 0xff7a1a, [x, 31.4, z], null, null, 'g')),
      I(cyl(5, 5, 24, 12), 0xffffff, [-22, 12, -4]), I(cyl(5.05, 5.05, 6, 12), 0xd62828, [-22, 13, -4]), I(half(5, 12), 0xd9a25f, [-22, 24, -4], [1, 0.6, 1]),
      I(cylX(0.8, 12, 8), STEEL, [-15, 26, -4], null, null, 's'),
    ];
    return group(bakeMesh(items));
  },
  // Lopende banden met eieren en toast, verre fabriekshallen met schoorstenen
  extras: (scene, api) => {
    const belts = [], beltItems = [];
    for (const s of spots(api, 30, 40, 150, 50)) {
      if (belts.length >= 7) break;
      const a = api.rng() * PI, c = Math.cos(a), sn = Math.sin(a), L = 36;
      if (api.distTo(s.x + c * 20, s.z + sn * 20) < 30 || api.distTo(s.x - c * 20, s.z - sn * 20) < 30) continue;
      belts.push({ x: s.x, z: s.z, a, c, s: sn, n: 9 });
      beltItems.push(...tf([
        I(box(L, 0.9, 3), 0x4a4e56, [0, 1.1, 0]), I(box(L, 0.12, 2.6), 0x1f1f24, [0, 1.6, 0]),
        I(box(L, 0.25, 0.2), HAZ, [0, 1.65, 1.5]), I(box(L, 0.25, 0.2), HAZ, [0, 1.65, -1.5]),
        ...[-16, -8, 0, 8, 16].flatMap((x) => [I(box(0.3, 0.7, 0.3), 0x3a3e46, [x, 0.35, 1.2]), I(box(0.3, 0.7, 0.3), 0x3a3e46, [x, 0.35, -1.2])]),
        I(box(3, 3, 3.4), STEEL, [-L / 2 - 1.5, 2.5, 0], null, null, 's'), I(box(3, 2, 3.4), 0x3a3e46, [L / 2 + 1.5, 1, 0]),
      ], [s.x, 0, s.z], [0, -a, 0]));
    }
    if (belts.length) {
      scene.add(bakeMesh(beltItems));
      const n = belts.length * 5;
      const egg = bake([I(sph(0.7, 8), 0xfff3dc, [0, 0.9, 0], [1, 1.3, 1], null, 's')]);
      const toastB = bake([I(box(1.4, 1.6, 0.4), 0xd9a25f, [0, 0.8, 0]), I(box(1.5, 1.7, 0.36), 0x8a5a2b, [0, 0.8, 0])]);
      const eggs = new THREE.InstancedMesh(egg.geometry, egg.material, n), toasts = new THREE.InstancedMesh(toastB.geometry, toastB.material, n);
      eggs.frustumCulled = toasts.frustumCulled = false;
      let last = -1;
      const upd = () => {
        const t = now();
        if (Math.abs(t - last) < 0.005) return;
        last = t;
        let ie = 0, it = 0;
        for (const b of belts) for (let k = 0; k < b.n; k++) {
          const L = b.n * 4, s = ((t * 2.2 + k * 4) % L) - L / 2;
          _m.compose(_p.set(b.x + b.c * s, 1.66, b.z + b.s * s), _q.setFromEuler(_e.set(0, -b.a, 0)), _s.set(1, 1, 1));
          if (k % 2) toasts.setMatrixAt(it++, _m); else eggs.setMatrixAt(ie++, _m);
        }
        eggs.count = ie; toasts.count = it;
        eggs.instanceMatrix.needsUpdate = toasts.instanceMatrix.needsUpdate = true;
      };
      upd();
      eggs.onBeforeRender = upd; toasts.onBeforeRender = upd;
      scene.add(eggs, toasts);
    }
    // Verre hallen met zaagtanddaken
    const hall = bake([I(box(1, 1, 1), 0x7a7e84, [0, 0.5, 0]), ...[-0.33, 0, 0.33].map((x) => I(prism(0.2, 1), 0x9ea2a8, [0, 1.1, x], [1, 1, 0.95], [0, PI / 2, 0]))]);
    const far = spots(api, 26, 180, 380, 60);
    scene.add(instanced(hall, far.map((s) => ({ x: s.x, z: s.z, ry: api.rng() * PI, sx: 40 + api.rng() * 40, sy: 18 + api.rng() * 14, sz: 30 + api.rng() * 30 }))));
    const chim = bake([I(cyl(1, 1.3, 30, 8), 0x8a4a3a, [0, 15, 0]), I(cyl(1.05, 1.05, 2, 8), 0xffffff, [0, 27, 0]), I(sph(3, 7), 0xd0d0d8, [0, 32, 0], null, null, 't'), I(sph(4, 7), 0xc8c8d0, [2, 37, 1], null, null, 't')]);
    scene.add(instanced(chim, far.filter((_, i) => i % 2 === 0).map((s) => ({ x: s.x + 20, z: s.z + 10, k: 1 + api.rng() * 0.6 }))));
  },
};

// ======================================================================
// 18. Pannenkoekkermis: kermis in de schemering
// ======================================================================
const BULB = [0xffe066, 0xff6fa8, 0x3ee8ff, 0x7ed957];
const carousel = () => [
  I(cyl(7, 7.4, 0.8, 16), 0xb5179e, [0, 0.4, 0]), I(cyl(6.6, 6.6, 0.1, 16), 0xffe8c0, [0, 0.85, 0]), I(cyl(0.7, 0.7, 8, 8), 0xffd166, [0, 4.5, 0], null, null, 's'),
  ...slicesCone(8.5, 3.5, 16, [0xe63946, 0xfff3dc], [0, 10.2, 0]), I(cyl(8.6, 8.6, 1, 16), 0xffd166, [0, 8, 0]),
  ...around(16, 8.7, (x, z, i) => [I(oct(0.3), BULB[i % 4], [x, 7.7, z], null, null, 'g')]),
  ...around(8, 5.2, (x, z, i, a) => [I(cyl(0.08, 0.08, 7, 4), 0xffd166, [x, 4.4, z], null, null, 's'),
    i % 2 ? I(sph(0.9, 8), 0xfff3dc, [x, 2.4 + (i % 4) * 0.3, z], [1.1, 1.35, 1.1]) : I(box(1.8, 1.9, 0.5), 0xd9a25f, [x, 2.5 + (i % 4) * 0.3, z], null, [0, -a, 0])]),
  I(cone(0.8, 1.6, 8), 0xffd166, [0, 12.6, 0]),
];
const kermis = {
  sky: 0x4a3470, fog: 0x5a3a6a, fogNear: 80, fogFar: 450,
  hemi: [0xffc8a0, 0x4a3a60, 1.35], sun: [0xff9a6a, 1.0],
  ground: '#7f7c56', ground2: '#8c7a54', road: '#4a4a5a', curb: ['#ff4fd8', '#ffe066'],
  deck: 0x5a4a6a, pillar: 0xffd166, tunnel: 0xb5179e, night: true,
  // Gestreept kermishek met lampjes
  wall: () => bake([
    ...Array.from({ length: 8 }, (_, i) => I(box(0.9, 1.6, 0.15), i % 2 ? 0xfff3dc : 0xe63946, [-3.5 + i, 0.8, 0])),
    I(box(8, 0.15, 0.25), 0xffd166, [0, 1.65, 0]),
    ...[-3, -1, 1, 3].map((x, i) => I(oct(0.2), BULB[i], [x, 1.85, 0], null, null, 'g')),
  ]),
  props: () => [
    // Gestreepte tent met vlaggetje
    prop(3, [...slicesCyl(5, 4, 8, [0xe63946, 0xfff3dc], [0, 2, 0]), ...slicesCone(5.8, 4, 8, [0xfff3dc, 0xe63946], [0, 6, 0]),
      I(cyl(0.06, 0.06, 2, 4), 0xffffff, [0, 8.6, 0]), I(box(1, 0.6, 0.05), 0xffd166, [0.5, 9.3, 0]), I(box(2, 3, 0.1), 0x2a1a30, [0, 1.5, 4.85]),
      ...around(8, 5.85, (x, z, i) => [I(oct(0.22), BULB[i % 4], [x, 4, z], null, null, 'g')])]),
    // Suikerspinkraam
    prop(3, [I(box(3, 1.6, 1.8), 0xff8fab, [0, 1.3, 0]), I(cylZ(0.4, 2, 8), 0x2b2d42, [-0.9, 0.4, 0]), I(cylZ(0.4, 2, 8), 0x2b2d42, [0.9, 0.4, 0]),
      I(cyl(0.06, 0.06, 2.6, 4), 0xffffff, [0, 3.4, 0]), ...slicesCone(2.2, 0.8, 8, [0xff6fa8, 0xffffff], [0, 4.9, 0]),
      ...[-0.9, 0, 0.9].flatMap((x) => [I(cyl(0.04, 0.04, 0.8, 3), 0xffffff, [x, 2.5, 0.5]), I(sph(0.55, 8), 0xffc8dd, [x, 3.1, 0.5])])]),
    // Lampjessnoer tussen twee palen
    prop(4, [I(cyl(0.12, 0.15, 6.5, 5), 0x3a2a40, [-6.5, 3.25, 0]), I(cyl(0.12, 0.15, 6.5, 5), 0x3a2a40, [6.5, 3.25, 0]),
      ...Array.from({ length: 11 }, (_, i) => { const x = -6 + i * 1.2; return I(oct(0.25), BULB[i % 4], [x, 6.2 - 1.3 * (1 - (x / 6.5) ** 2), 0], null, null, 'g'); })]),
    // Schietkraam met luifel en prijzen
    prop(2, [I(box(5, 3.2, 0.3), 0x3a2a50, [0, 1.6, -1.4]), I(box(5, 1.1, 0.6), 0xffd166, [0, 0.55, 1.2]),
      ...[-2, -1, 0, 1, 2].map((x, i) => I(box(1, 0.15, 1.8), i % 2 ? 0xfff3dc : 0x3a86ff, [x, 3.3, 0.6], null, [0.3, 0, 0])),
      ...[[-1.2, 0], [0, 0], [1.2, 0], [-0.6, 1], [0.6, 1], [0, 2]].map(([x, y], i) => I(cyl(0.3, 0.3, 0.9, 6), BULB[i % 4], [x, 1.6 + y * 0.9, -1], null, null, 'g')),
      ...[-2.2, -1.1, 0, 1.1, 2.2].map((x, i) => I(oct(0.18), BULB[(i + 1) % 4], [x, 3.55, 1.5], null, null, 'g'))]),
    // Lantaarn met ballonnen
    prop(2, [I(cyl(0.12, 0.15, 5, 5), 0x3a2a40, [0, 2.5, 0]), I(sph(0.5, 8), 0xfff0b0, [0, 5.2, 0], null, null, 'g'),
      ...[[0.8, 7, 0.2, 0xe63946], [-0.6, 7.6, -0.3, 0x3a86ff], [0.1, 8.2, 0.6, 0xffd166]].flatMap(([x, y, z, c]) => [I(sph(0.6, 8), c, [x, y, z], [1, 1.2, 1], null, 's'),
        I(cyl(0.02, 0.02, y - 5.4, 3), 0xffffff, [x / 2, (y + 5) / 2 - 0.4, z / 2])])]),
  ],
  // Reuzenrad met koffiekopjes als gondels en een pannenkoekennaaf
  landmark: () => {
    const R = 18, NG = 12;
    const frame = bakeMesh([
      ...[-3, 3].flatMap((z) => [I(box(1, 25, 1), 0xffd166, [3.5, 12, z], null, [0, 0, 0.284]), I(box(1, 25, 1), 0xffd166, [-3.5, 12, z], null, [0, 0, -0.284])]),
      I(cylZ(1.2, 7.5, 10), 0x3a2a40, [0, 24, 0]), I(box(18, 0.8, 9), 0xb5179e, [0, 0.4, 0]),
      I(box(4, 3, 3), 0xe63946, [0, 1.5, 6]), I(box(3, 0.8, 0.1), 0xffe066, [0, 2.4, 7.55], null, null, 'g'),
    ]);
    const wheel = bakeMesh([
      ...[-1.2, 1.2].flatMap((z) => [I(tor(R, 0.45, TAU, 5, 40), 0xfff3dc, [0, 0, z]),
        ...Array.from({ length: NG }, (_, i) => { const a = (i / NG) * TAU; return I(box(R, 0.3, 0.3), 0xffd166, [Math.cos(a) * R / 2, Math.sin(a) * R / 2, z], null, [0, 0, a]); })]),
      ...[0, 1, 2].map((k) => I(cylZ(3.2 - k * 0.2, 0.7, 16), k % 2 ? 0xd9a25f : 0xe3b06d, [0, 0, -0.8 + k * 0.75])), I(box(1.2, 0.5, 1.2), 0xffe08a, [0, 0, 1.6], null, [PI / 2, 0, 0.4]),
      ...Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * TAU; return I(oct(0.4), BULB[i % 4], [Math.cos(a) * (R + 0.6), Math.sin(a) * (R + 0.6), 0], null, null, 'g'); }),
    ]);
    wheel.position.set(0, 24, 0);
    const cup = bake([I(box(0.15, 1.6, 0.15), 0xdddddd, [0, -0.8, 0]), I(cyl(1.6, 1.2, 2, 10), 0xffffff, [0, -2.6, 0], null, null, 's'),
      I(tor(0.6, 0.15, TAU, 4, 8), 0xffffff, [1.7, -2.6, 0]), I(cyl(1.45, 1.45, 0.1, 10), 0x5b3a29, [0, -1.65, 0])]);
    const cups = new THREE.InstancedMesh(cup.geometry, cup.material, NG);
    for (let i = 0; i < NG; i++) cups.setColorAt(i, _c.set([0xff6fa8, 0xffe066, 0x7ed957, 0x3ee8ff][i % 4]));
    cups.frustumCulled = false;
    let last = -1;
    const spin = () => {
      const t = now();
      if (Math.abs(t - last) < 0.005) return;
      last = t;
      const r = t * 0.12;
      wheel.rotation.z = r;
      for (let i = 0; i < NG; i++) {
        const a = r + (i / NG) * TAU;
        _m.makeTranslation(Math.cos(a) * R, 24 + Math.sin(a) * R, 0);
        cups.setMatrixAt(i, _m);
      }
      cups.instanceMatrix.needsUpdate = true;
    };
    spin();
    wheel.onBeforeRender = spin; cups.onBeforeRender = spin;
    return group(frame, wheel, cups);
  },
  // Draaiende draaimolens en een paar sterren
  extras: (scene, api) => {
    const b = bake(carousel());
    spots(api, 3, 45, 150, 90).forEach((s, i) => {
      const m = new THREE.Mesh(b.geometry, b.material);
      m.position.set(s.x, 0, s.z);
      m.onBeforeRender = () => { m.rotation.y = now() * 0.5 + i; };
      scene.add(m);
    });
    scene.add(stars(api, 150, 0xffe8d0));
  },
};

// ======================================================================
// 19. Hagelslagstorm: noodweer met chocoladehagel en bliksem
// ======================================================================
const storm = {
  sky: 0x3b3550, fog: 0x4a4560, fogNear: 50, fogFar: 330,
  hemi: [0x9a90b8, 0x2a2530, 1.1], sun: [0xc8c0e0, 0.9],
  ground: '#4a5a3a', ground2: '#3e4c32', road: '#3a3a44', curb: ['#f4a261', '#2b2d42'],
  deck: 0x5a4a3a, pillar: 0x6a6a70, tunnel: 0x5a5048, night: false,
  // Houten stormscherm met zandzakken
  wall: () => bake([
    I(box(0.3, 2.2, 0.3), 0x4a3a2a, [-3.6, 1.1, 0]), I(box(0.3, 2.2, 0.3), 0x4a3a2a, [0, 1.1, 0]), I(box(0.3, 2.2, 0.3), 0x4a3a2a, [3.6, 1.1, 0]),
    I(box(7.8, 0.5, 0.2), 0x6b5440, [0, 1.1, 0.2]), I(box(7.8, 0.5, 0.2), 0x5a4532, [0, 1.75, 0.2]), I(box(4, 0.25, 0.15), 0x4a3a2a, [-1.8, 1.3, 0.35], null, [0, 0, 0.4]),
    ...[-3, -1.5, 0, 1.5, 3].map((x, i) => I(ico(0.6), i % 2 ? 0xc2b280 : 0xb5a571, [x, 0.35, -0.5], [1.4, 0.6, 1])),
  ]),
  props: () => [
    // Gebogen loofboom (de wind trekt de kruin opzij)
    prop(5, [I(cyl(0.35, 0.5, 3, 6), 0x4a3a2a, [0, 1.5, 0], null, [0, 0, -0.15]), I(cyl(0.25, 0.35, 3, 6), 0x4a3a2a, [0.75, 4.2, 0], null, [0, 0, -0.45]),
      I(sph(2.2, 8), 0x3a5a2a, [2.4, 5.8, 0], [1.6, 0.8, 1]), I(sph(1.5, 8), 0x4a6a32, [3.8, 5.2, 0.4], [1.5, 0.7, 1])]),
    // Scheve den
    prop(3, [I(cyl(0.3, 0.45, 6, 6), 0x4a3a2a, [0.5, 3, 0], null, [0, 0, -0.2]), I(cone(2.2, 3.6, 7), 0x2a4a32, [1.3, 4.4, 0], [1, 1, 0.8], [0, 0, -0.35]), I(cone(1.6, 3, 7), 0x325a3a, [1.8, 6.3, 0], [1, 1, 0.8], [0, 0, -0.45])]),
    // Muurtje van zandzakken
    prop(2, [...[-1.8, -0.6, 0.6, 1.8].map((x) => I(ico(0.65), 0xc2b280, [x, 0.4, 0], [1.4, 0.6, 1])), ...[-1.2, 0, 1.2].map((x) => I(ico(0.65), 0xb5a571, [x, 1.0, 0], [1.4, 0.6, 1])), I(ico(0.65), 0xc2b280, [-0.6, 1.6, 0], [1.4, 0.6, 1])]),
    // Plas
    prop(3, [I(cyl(3, 3, 0.04, 14), 0x2a2838, [0, 0.03, 0], [1, 1, 0.6], null, 's'), I(cyl(1.4, 1.4, 0.04, 10), 0x2a2838, [2.8, 0.03, 1], [1, 1, 0.7], null, 's')]),
    // Windzak
    prop(1, [I(cyl(0.1, 0.12, 7, 5), 0xd8d8e0, [0, 3.5, 0]), ...[0, 1, 2].map((k) => I(cylX(0.55 - k * 0.1, 1.1, 8), k % 2 ? 0xffffff : 0xf77f00, [0.6 + k * 1.1, 6.6 - k * 0.15, 0]))]),
  ],
  // Stenen vuurtoren op een rots, met draaiende lichtbundels
  landmark: () => {
    const body = bakeMesh([
      I(rock(16), 0x4a4a52, [0, 2, 0], [1.3, 0.6, 1.2], null, 'f'), I(rock(7), 0x55555e, [12, 3, 8], null, [0.4, 0, 0], 'f'),
      I(cyl(3.6, 5, 22, 8), 0x8a8a92, [0, 22, 0], null, null, 'f'), I(cyl(4.4, 4.6, 1, 8), 0x4a4a52, [0, 18, 0], null, null, 'f'), I(cyl(3.9, 4, 1, 8), 0x4a4a52, [0, 27, 0], null, null, 'f'),
      I(cyl(5.5, 5.5, 0.6, 8), 0x2b2d42, [0, 33.3, 0]), I(cyl(2.8, 2.8, 3.5, 8), 0xfff3a0, [0, 35.5, 0], null, null, 'g'), I(cone(4, 3, 8), 0x2b2d42, [0, 38.8, 0]),
      I(cyl(0.06, 0.06, 3, 3), 0x2b2d42, [0, 41.5, 0]), I(box(1.6, 0.5, 0.06), 0xf77f00, [0.8, 42.6, 0]),
      I(box(5, 3.5, 4), 0x6a6a72, [-8, 11, 4], null, null, 'f'), I(prism(2.6, 5.4), 0x3a3a44, [-8, 14, 4]),
    ]);
    const b = bake([I(cone(5, 45, 12).translate(0, -22.5, 0).rotateZ(PI / 2), 0xfff3a0), I(cone(5, 45, 12).translate(0, -22.5, 0).rotateZ(-PI / 2), 0xfff3a0)]);
    const beam = new THREE.Mesh(b.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.y = 35.5;
    beam.onBeforeRender = () => { beam.rotation.y = now() * 0.9; };
    return group(body, beam);
  },
  // Onweerswolken, hagelslag rond de camera en af en toe een bliksemflits
  extras: (scene, api) => {
    const cloud = bake(cloudItems.map((it, i) => ({ ...it, c: [0x4a4558, 0x55506a, 0x3e3a4c][i % 3] })));
    scene.add(instanced(cloud, spots(api, 70, 0, 320, 40).map((s) => { const k = 2 + api.rng() * 2.5; return { x: s.x, y: 75 + api.rng() * 35, z: s.z, ry: api.rng() * TAU, sx: k * 1.5, sy: k * 0.6, sz: k }; })));
    const sprinkle = canvasTex(32, 32, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(12, 2, 8, 28, 4); g.fill(); });
    const hail = fallingCloud(api, { colors: [0x3b2314, 0x5a3a22, 0x2a1a10, 0x6b4a2e], tex: sprinkle });
    scene.add(hail);
    // Bliksem: hooguit één korte dubbele flits per 6 à 10 s
    const hemi = scene.children.find((o) => o.isHemisphereLight), sun = scene.children.find((o) => o.isDirectionalLight);
    const h0 = hemi?.intensity ?? 1, s0 = sun?.intensity ?? 1;
    const bg0 = scene.background?.isColor ? scene.background.clone() : null, bgF = new THREE.Color(0x8a80b0);
    const bolts = spots(api, 3, 200, 340, 120).map((s) => {
      const it = [];
      let x = 0, y = 110;
      while (y > 0) { const nx = x + (api.rng() - 0.5) * 16, ny = y - 12 - api.rng() * 6; it.push(I(box(0.8, Math.hypot(nx - x, ny - y), 0.8), 0xf4f0ff, [(x + nx) / 2, (y + ny) / 2, 0], null, [0, 0, Math.atan2(x - nx, y - ny)], 'g')); x = nx; y = ny; }
      const m = bakeMesh(it);
      m.position.set(s.x, 0, s.z); m.lookAt(api.tr.pts[0].x, 0, api.tr.pts[0].z); m.visible = false;
      scene.add(m);
      return m;
    });
    const base = hail.onBeforeRender;
    hail.onBeforeRender = (r, s, cam, ...rest) => {
      base(r, s, cam, ...rest);
      const t = now(), cyc = Math.floor(t / 8), o = 1 + (Math.abs(Math.sin(cyc * 12.9898) * 43758.5) % 1) * 4, d = t - cyc * 8 - o;
      const f = d > 0 && d < 0.09 ? 1 : d > 0.2 && d < 0.27 ? 0.6 : 0;
      if (hemi) hemi.intensity = h0 * (1 + 1.4 * f);
      if (sun) sun.intensity = s0 * (1 + 2 * f);
      if (bg0) scene.background.copy(bg0).lerp(bgF, f * 0.6);
      bolts.forEach((b, i) => { b.visible = f > 0 && i === cyc % bolts.length; });
    };
  },
};

// ======================================================================
// 20. Melkweg: ontbijt in de ruimte
// ======================================================================
const space = {
  sky: 0x060818, fog: 0x0a0e24, fogNear: 200, fogFar: 800,
  hemi: [0x9ab0ff, 0x302838, 1.1], sun: [0xfff4e0, 1.5],
  ground: '#d8d2b8', ground2: '#bfb89c', road: '#2a2d48', curb: ['#3ee8ff', '#1a1a3a'],
  deck: 0x3a3e5a, pillar: 0x5a6a8a, tunnel: 0x2a2d48, night: true,
  // Maanbodem vol kraters
  groundPaint: (g, w, h) => {
    g.fillStyle = '#d8d2b8'; g.fillRect(0, 0, w, h);
    let s = 13;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 45; i++) {
      const x = r() * w, y = r() * h, rad = 5 + r() * 26;
      g.fillStyle = '#bfb89c'; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
      g.strokeStyle = '#ece6cc'; g.lineWidth = 2 + rad * 0.12; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.stroke();
      g.fillStyle = '#b0a98c'; g.beginPath(); g.arc(x + rad * 0.2, y + rad * 0.2, rad * 0.6, 0, TAU); g.fill();
    }
  },
  // Energiebarrière: palen met gloeiende strepen en een doorschijnend veld
  wall: () => bake([
    I(box(0.4, 2.2, 0.4), 0x2a2d48, [-3.9, 1.1, 0]), I(box(0.4, 2.2, 0.4), 0x2a2d48, [3.9, 1.1, 0]),
    I(oct(0.3), 0xff4fd8, [-3.9, 2.4, 0], null, null, 'g'), I(oct(0.3), 0xff4fd8, [3.9, 2.4, 0], null, null, 'g'),
    I(box(7.4, 1.8, 0.05), 0x3ee8ff, [0, 1.1, 0], null, null, 't'),
    ...[0.4, 1.1, 1.8].map((y) => I(box(7.4, 0.1, 0.14), 0x3ee8ff, [0, y, 0], null, null, 'g')),
  ]),
  props: () => [
    // Krater
    prop(4, [I(tor(4, 0.9, TAU, 5, 16), 0xe6e0c6, [0, 0, 0], [1, 1, 0.5], [PI / 2, 0, 0], 'f'), I(cyl(3.4, 3.4, 0.06, 14), 0x9a9478, [0, 0.04, 0])]),
    prop(3, [I(rock(1.8), 0xb0aa94, [0, 1, 0], [1.3, 0.8, 1], null, 'f'), I(rock(1), 0x9a9478, [1.8, 0.5, 0.8], null, null, 'f'), I(rock(0.7), 0xc8c2aa, [-1.4, 0.4, -0.9], null, null, 'f')]),
    // Gloeiende kristallen
    prop(2, [I(cone(0.7, 3.5, 5), 0x3ee8ff, [0, 1.6, 0], null, [0, 0, 0.15], 'g'), I(cone(0.5, 2.4, 5), 0xb06bff, [0.9, 1.1, 0.3], null, [0.2, 0, -0.3], 'g'),
      I(cone(0.5, 2, 5), 0x3ee8ff, [-0.8, 0.9, -0.2], null, [-0.2, 0, 0.35], 'g'), I(rock(0.9), 0x8a8470, [0, 0.3, 0], null, null, 'f')]),
    // Schotelantenne
    prop(1, [I(cyl(0.3, 0.5, 3, 6), 0x8a90a0, [0, 1.5, 0]), I(half(2.4, 12), 0xe8eef8, [0, 3.6, 0], [1, 0.4, 1], [PI * 0.8, 0, 0], 's'), I(cyl(0.05, 0.05, 1.6, 3), 0x8a90a0, [0, 3.9, 0.4]),
      I(oct(0.25), 0xff3355, [0, 4.7, 0.6], null, null, 'g')]),
    // Eiercapsule (landingsmodule) op pootjes
    prop(1, [I(sph(1.6, 12), 0xfff3dc, [0, 2.8, 0], [1, 1.3, 1], null, 's'), I(cylZ(0.5, 0.1, 10), 0x3ee8ff, [0, 3.2, 1.55], null, null, 'g'),
      ...around(3, 1.6, (x, z) => [I(cyl(0.08, 0.08, 2, 4), 0x8a90a0, [x, 1, z], null, [z * 0.25, 0, -x * 0.25]), I(cyl(0.35, 0.35, 0.1, 6), 0x8a90a0, [x * 1.3, 0.05, z * 1.3])]),
      I(cone(0.9, 1, 8), 0x5a6a8a, [0, 0.9, 0])]),
  ],
  // Ruimtestation in de vorm van een kom cornflakes, zwevend op een trekstraal
  landmark: () => {
    const items = [
      I(new THREE.SphereGeometry(14, 20, 8, 0, TAU, PI / 2, PI / 2), 0xe8eef8, [0, 22, 0], null, null, 's'),
      I(cyl(13.6, 13.6, 0.4, 24), 0xfffdf6, [0, 21.6, 0]), I(tor(14.2, 0.55, TAU, 6, 32), 0x3ee8ff, [0, 22, 0], null, [PI / 2, 0, 0], 'g'),
      ...Array.from({ length: 12 }, (_, i) => { const a = i * 2.4, r = 3 + (i * 7) % 9; return I(tor(1, 0.45, TAU, 5, 10), [0xff9f1c, 0xe8a92a, 0xd9774e][i % 3], [Math.cos(a) * r, 22, Math.sin(a) * r], null, [PI / 2, 0, 0]); }),
      I(box(22, 0.8, 1.6), 0xc8ccd4, [12, 25, 0], null, [0, 0, 0.4], 's'), I(sph(2.5, 10), 0xc8ccd4, [23.5, 29.8, 0], [1.4, 0.35, 1], [0, 0, 0.4], 's'),
      I(box(16, 0.3, 6), 0x2a4a9a, [-22, 20, 0], null, null, 's'), I(box(16.4, 0.2, 0.3), 0x8a90a0, [-22, 20.2, 0]), I(box(2, 0.6, 0.6), 0x8a90a0, [-14.5, 20, 0]),
      I(cyl(0.12, 0.12, 8, 4), 0x8a90a0, [3, 26, -3]), I(oct(0.5), 0xff3355, [3, 30.2, -3], null, null, 'g'),
      ...around(10, 12.4, (x, z) => [I(box(1.4, 0.8, 0.2), 0xfff3a0, [x, 14.5, z], null, [0, -(Math.atan2(z, x) + PI / 2), 0], 'g')]),
    ];
    const station = bakeMesh(items);
    const beamB = bake([I(new THREE.CylinderGeometry(3, 7, 14, 14, 1, true), 0x3ee8ff, [0, 7, 0])]);
    const beam = new THREE.Mesh(beamB.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    station.onBeforeRender = () => { station.position.y = Math.sin(now() * 0.8) * 0.6; };
    return group(station, beam);
  },
  // Sterren, sinaasappelplaneet, donutplaneet, zwevende rotsblokken en lichtjes langs de brugranden
  extras: (scene, api) => {
    const B = bounds(api.tr);
    scene.add(stars(api, 900), stars(api, 150, 0x9ab0ff));
    const orange = bakeMesh([I(sph(30, 18), 0xff8c1a, [0, 0, 0]), ...Array.from({ length: 6 }, (_, i) => I(tor(30.1, 0.5, TAU, 4, 36), 0xffc04d, [0, 0, 0], null, [0, (i * PI) / 6, 0])),
      I(cyl(0.8, 1, 4, 6), 0x6b4a2e, [0, 31, 0]), I(box(9, 0.6, 4), 0x3f9a4f, [4, 32, 0], null, [0, 0, 0.3])]);
    orange.position.set(B.cx + 230, 170, B.cz - 200);
    const donut = bakeMesh([I(sph(16, 16), 0x7a5af8, [0, 0, 0]), ...tf([I(tor(30, 6, TAU, 10, 40), 0xd9a25f, [0, 0, 0], null, [PI / 2, 0, 0]),
      I(tor(30, 6.1, TAU, 10, 40), 0xff8fab, [0, 1.8, 0], [1, 1, 0.75], [PI / 2, 0, 0]),
      ...Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * TAU, r = 26 + (i % 3) * 4; return I(box(1.6, 0.4, 0.4), BULB[i % 4], [Math.cos(a) * r, 6.6, Math.sin(a) * r], null, [0, i, 0]); })], [0, 0, 0], [0.4, 0, 0.25])]);
    donut.position.set(B.cx - 220, 210, B.cz + 240);
    donut.onBeforeRender = () => { donut.rotation.y = now() * 0.05; };
    scene.add(orange, donut);
    const rocks = bake([I(rock(3), 0x9a9478, [0, 0, 0], [1.3, 0.8, 1], null, 'f'), I(rock(1.4), 0xb0aa94, [3, 1, 1], null, null, 'f')]);
    scene.add(instanced(rocks, spots(api, 40, 45, 260, 30).map((s) => ({ x: s.x, y: 15 + api.rng() * 100, z: s.z, ry: api.rng() * TAU, k: 0.6 + api.rng() * 1.6 }))));
    // Lichtjes langs de open randen
    const lights = [];
    api.tr.pts.forEach((p, i) => {
      if (!p.fall || p.gap || i % 4) return;
      for (const side of [-1, 1]) lights.push({ x: p.x + p.nx * 10.8 * side, y: p.y + 0.35, z: p.z + p.nz * 10.8 * side, c: (i / 4) % 2 ? 0x3ee8ff : 0xff4fd8 });
    });
    scene.add(instanced(bake([I(oct(0.35), 0xffffff, [0, 0, 0], null, null, 'g')]), lights));
  },
};

export const THEMES = { park, canyon, ice, beach, farm, swamp, volcano, kitchen, city, sky, cheese, grandprix, harbor, river, lagoon, waterpark, factory, kermis, storm, space };
