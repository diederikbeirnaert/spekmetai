// Low-poly modellen voor Pannenrace 3D: karts, banden en ontbijtpersonages.
// Lokale assen: vooruit = +x, omhoog = +y, opzij = ±z. Oorsprong op de grond, midden van de kart.
// Elk onderdeel wordt samengevoegd tot één geometrie met vertexkleuren (een paar draw calls per kart)
// en gecachet: karts met hetzelfde personage, dezelfde bak of banden delen geometrie en materialen.
import * as THREE from 'three';
import { cleanKart, charOf, bodyOf, wheelsOf } from '../garage.js';

const PI = Math.PI;

// ---------- Caches ----------
// Materialen: wit met vertexkleuren, enkel 'flat' en de wafeltextuur verschillen.
const MATS = new Map();
function vmat(flat = false, map = null) {
  const key = `${flat ? 1 : 0}|${map ? map.uuid : ''}`;
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: flat, map });
    MATS.set(key, m);
  }
  return m;
}

let waffleTexture = null;
// Grijs wafelrooster; de materiaalkleur kleurt het in.
function waffleTex() {
  if (waffleTexture) return waffleTexture;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#7a7a7a';
  g.fillRect(0, 0, 128, 128);
  const n = 4, s = 128 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * s + 5, y = j * s + 5, w = s - 10;
    g.fillStyle = '#ffffff';
    g.fillRect(x, y, w, w);
    g.fillStyle = '#d6d6d6';
    g.fillRect(x + 4, y + 4, w - 8, w - 8);
  }
  waffleTexture = new THREE.CanvasTexture(cv);
  waffleTexture.colorSpace = THREE.SRGBColorSpace;
  return waffleTexture;
}

// ---------- Geometrie samenvoegen ----------
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

// Bouwer: verzamelt stukken per kleurvlak (slot) met een matrixstapel.
class Parts {
  constructor() { this.slots = {}; this.stack = [new THREE.Matrix4()]; this.src = new Set(); }
  mtx(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
    const sc = Array.isArray(s) ? s : [s, s, s];
    return new THREE.Matrix4().compose(_v.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(sc[0], sc[1], sc[2]));
  }
  add(slot, geo, p, r, s) {
    this.src.add(geo);
    const m = this.stack[this.stack.length - 1].clone().multiply(this.mtx(p, r, s));
    (this.slots[slot] ||= []).push({ geo, m });
    return this;
  }
  // Stukken binnen fn krijgen een extra transformatie.
  at(p, r, fn) {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(this.mtx(p, r, 1)));
    fn();
    this.stack.pop();
  }
  // Cilinder (of kegel) tussen twee punten.
  bar(slot, a, b, r, seg = 6) {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
    const d = Bv.clone().sub(A), len = d.length();
    const geo = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
    this.src.add(geo);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const m = this.stack[this.stack.length - 1].clone().multiply(
      new THREE.Matrix4().compose(A.add(Bv).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
    (this.slots[slot] ||= []).push({ geo, m });
    return this;
  }
  // Samenvoegen per materiaalsoort; spec[slot] = [kleur, flat?, map?]. Geeft [{ geo, flat, map }].
  bake(spec) {
    const groups = new Map();
    for (const k in this.slots) {
      const [c, flat = false, map = null] = spec[k] || ['#ff00ff'];
      const key = `${flat ? 1 : 0}|${map ? map.uuid : ''}`;
      if (!groups.has(key)) groups.set(key, { flat, map, list: [] });
      const col = new THREE.Color(c);
      this.slots[k].forEach((p) => groups.get(key).list.push({ ...p, col }));
    }
    const out = [...groups.values()].map(({ flat, map, list }) => ({ geo: merge(list), flat, map }));
    this.src.forEach((g) => g.dispose());
    this.src.clear();
    return out;
  }
}

function merge(list) {
  const items = list.map(({ geo, m }) => (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m));
  let n = 0;
  items.forEach((g) => (n += g.attributes.position.count));
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  let o = 0;
  items.forEach((g, i) => {
    const c = g.attributes.position.count, { r, g: gg, b } = list[i].col;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    for (let v = o; v < o + c; v++) { col[v * 3] = r; col[v * 3 + 1] = gg; col[v * 3 + 2] = b; }
    o += c;
    g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// Meshes maken uit een gebakken lijst
function meshes(baked, parent = new THREE.Group()) {
  for (const { geo, flat, map } of baked) parent.add(new THREE.Mesh(geo, vmat(flat, map)));
  return parent;
}

// Primitieven met as langs x, y of z
function cyl(rt, rb, h, seg = 12, axis = 'y', open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  if (axis === 'x') g.rotateZ(-PI / 2);
  if (axis === 'z') g.rotateX(PI / 2);
  return g;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const ball = (w = 10, h = 7) => new THREE.SphereGeometry(1, w, h);
// Prisma uit 2D-punten (x, y), uitgetrokken langs z en gecentreerd.
function prism(pts, depth) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------- Gezichtjes ----------
const EYE_W = '#ffffff', PUPIL = '#141414', MOUTH = '#4a2318';
function eyes(B, x, y, sp, r = 0.13) {
  const eye = ball(7, 5), pup = ball(5, 3);
  for (const z of [-sp, sp]) {
    B.add('eye', eye, [x, y, z], [0, 0, 0], r);
    B.add('pupil', pup, [x + r * 0.78, y - r * 0.12, z - Math.sign(z) * r * 0.12], [0, 0, 0], [r * 0.3, r * 0.52, r * 0.52]);
  }
}
function smile(B, x, y, w = 0.09) {
  const g = new THREE.TorusGeometry(1, 0.22, 3, 6, PI);
  g.rotateZ(PI);
  g.rotateY(PI / 2);
  B.add('mouth', g, [x, y, 0], [0, 0, 0], w);
}
function feet(B, slot = 'feet', sp = 0.2, x = 0.05) {
  if (B.noFeet) return;
  const f = ball(6, 4);
  for (const z of [-sp, sp]) B.add(slot, f, [x, 0.08, z], [0, 0, 0], [0.2, 0.09, 0.13]);
}

// ---------- Personages ----------
const darker = (hex, l) => '#' + new THREE.Color(hex).offsetHSL(0, 0, -l).getHexString();
const FEET = '#3a2a22';

const SHAPES = {
  egg(B, c, a) {
    feet(B);
    B.add('main', ball(10, 8), [0, 0.68, 0], [0, 0, 0], [0.5, 0.64, 0.5]);
    // Strikje in eigeel
    const cone = new THREE.ConeGeometry(0.12, 0.2, 6);
    B.at([-0.05, 1.3, 0], [0.35, 0, 0], () => {
      B.add('accent', cone, [0, 0, 0.11], [-PI / 2, 0, 0]);
      B.add('accent', cone, [0, 0, -0.11], [PI / 2, 0, 0]);
      B.add('accent', ball(6, 4), [0, 0, 0], [0, 0, 0], 0.07);
    });
    eyes(B, 0.4, 0.86, 0.15, 0.12);
    smile(B, 0.5, 0.64, 0.08);
  },
  tomato(B, c, a) {
    feet(B);
    B.add('main', ball(12, 8), [0, 0.56, 0], [0, 0, 0], [0.6, 0.48, 0.6]);
    // Groene blaadjeskroon
    const leaf = new THREE.ConeGeometry(0.09, 0.42, 4);
    for (let i = 0; i < 5; i++) {
      const an = (i / 5) * PI * 2;
      B.add('accent', leaf, [Math.cos(an) * 0.17, 1.02, Math.sin(an) * 0.17], [Math.sin(an) * 1.25, 0, -Math.cos(an) * 1.25], [1, 1, 0.5]);
    }
    B.add('accent', cyl(0.04, 0.05, 0.2, 5), [0, 1.12, 0]);
    eyes(B, 0.5, 0.7, 0.16, 0.12);
    smile(B, 0.59, 0.48, 0.08);
  },
  mushroom(B, c, a) {
    feet(B);
    B.add('stem', cyl(0.27, 0.32, 0.8, 9), [0, 0.42, 0]);
    // Hoed met witte stippen
    B.add('main', new THREE.SphereGeometry(1, 11, 4, 0, PI * 2, 0, PI / 2), [0, 0.74, 0], [0, 0, 0], [0.64, 0.5, 0.64]);
    B.add('main', cyl(0.64, 0.5, 0.06, 11, 'y', true), [0, 0.72, 0]);
    const dot = ball(5, 3);
    [[0.35, 0.3, 0], [-0.35, 0.3, 0.12], [0.05, 0.28, 0.42], [0, 0.28, -0.42], [-0.15, 0.48, -0.1], [-0.3, 0.32, -0.32]].forEach(([x, y, z]) => {
      const len = Math.hypot(x / 0.64, y / 0.5, z / 0.64);
      B.add('accent', dot, [x / len, 0.74 + y / len, z / len], [0, 0, 0], [0.11, 0.05, 0.11]);
    });
    eyes(B, 0.22, 0.52, 0.12, 0.1);
    smile(B, 0.3, 0.34, 0.06);
  },
  bacon(B, c, a) {
    feet(B);
    // Golvende reep: segmenten met vlees-vet-vlees
    const seg = box(0.16, 0.3, 0.27), fat = box(0.17, 0.3, 0.2);
    for (let i = 0; i < 5; i++) {
      const y = 0.3 + i * 0.27, x = (i % 2 ? 1 : -1) * 0.07;
      B.at([x, y, 0], [0, 0, (i % 2 ? -1 : 1) * 0.42], () => {
        B.add('main', seg, [0, 0, -0.235]);
        B.add('accent', fat, [0, 0, 0]);
        B.add('main', seg, [0, 0, 0.235]);
      });
    }
    eyes(B, 0.06, 1.4, 0.17, 0.12);
    smile(B, 0.13, 1.17, 0.08);
  },
  pancake(B, c, a) {
    feet(B);
    // Drie pannenkoeken met een randje, de middelste iets bruiner
    const disc = cyl(0.5, 0.58, 0.29, 14);
    [[0.4, 0.02], [0.7, -0.03], [1.0, 0.02]].forEach(([y, x], i) => B.add(i === 1 ? 'ridge' : 'main', disc, [x, y, 0]));
    // Stroop en boter
    B.add('syrup', cyl(0.46, 0.46, 0.04, 12), [0.02, 1.16, 0]);
    B.add('syrup', box(0.08, 0.32, 0.1), [-0.04, 1.0, 0.55]);
    B.add('syrup', box(0.08, 0.2, 0.1), [-0.42, 1.06, -0.36], [0, PI / 4, 0]);
    B.add('syrup', box(0.08, 0.5, 0.1), [-0.56, 0.92, 0.02]);
    B.add('accent', box(0.24, 0.2, 0.24), [0, 1.28, 0], [0, 0.4, 0]);
    eyes(B, 0.56, 0.74, 0.17, 0.12);
    smile(B, 0.59, 0.5, 0.08);
  },
  croissant(B, c, a) {
    feet(B);
    // Halvemaan van 5 segmenten, hoorns omhoog
    const seg = ball(7, 5);
    const segs = [[0, 0.56, 0.42, 0], [0.38, 0.68, 0.31, -0.6], [-0.38, 0.68, 0.31, 0.6], [0.62, 0.98, 0.2, -1.1], [-0.62, 0.98, 0.2, 1.1]];
    segs.forEach(([z, y, r, rot], i) => B.add(i % 2 ? 'ridge' : 'main', seg, [0, y, z], [rot, 0, 0], [r * 0.95, r, r * 1.3]));
    // Snorretje
    const st = ball(6, 4);
    B.add('accent', st, [0.4, 0.5, 0.09], [0.5, 0, 0], [0.05, 0.05, 0.13]);
    B.add('accent', st, [0.4, 0.5, -0.09], [-0.5, 0, 0], [0.05, 0.05, 0.13]);
    eyes(B, 0.33, 0.68, 0.13, 0.11);
  },
  toast(B, c, a) {
    feet(B);
    // Korst rondom, kruim voor en achter
    B.add('accent', box(0.26, 0.82, 1.0), [0, 0.6, 0]);
    B.add('accent', cyl(0.37, 0.37, 0.26, 10, 'x'), [0, 1.0, 0.24]);
    B.add('accent', cyl(0.37, 0.37, 0.26, 10, 'x'), [0, 1.0, -0.24]);
    B.add('main', box(0.3, 0.72, 0.88), [0, 0.62, 0]);
    B.add('main', cyl(0.31, 0.31, 0.3, 10, 'x'), [0, 1.0, 0.24]);
    B.add('main', cyl(0.31, 0.31, 0.3, 10, 'x'), [0, 1.0, -0.24]);
    eyes(B, 0.17, 0.9, 0.2, 0.12);
    smile(B, 0.17, 0.66, 0.09);
  },
  sausage(B, c, a) {
    feet(B);
    B.add('main', new THREE.CapsuleGeometry(0.36, 0.72, 3, 9), [0, 0.82, 0]);
    // Mosterdzigzag voor en achter
    const z = box(0.06, 0.24, 0.07);
    for (let i = 0; i < 3; i++) B.add('accent', z, [0.345, 0.34 + i * 0.16, 0], [(i % 2 ? 1 : -1) * 1.0, 0, 0]);
    for (let i = 0; i < 6; i++) B.add('accent', z, [-0.345, 0.4 + i * 0.17, 0], [(i % 2 ? 1 : -1) * 1.0, 0, 0]);
    eyes(B, 0.32, 1.12, 0.14, 0.12);
    smile(B, 0.36, 0.88, 0.08);
  },
  waffle(B, c, a) {
    feet(B, 'feet', 0.3);
    B.add('main', box(0.3, 1.2, 1.2), [0, 0.82, 0]);
    // Roosterplaten voor en achter
    B.add('grid', new THREE.PlaneGeometry(1.14, 1.14), [0.16, 0.82, 0], [0, PI / 2, 0]);
    B.add('grid', new THREE.PlaneGeometry(1.14, 1.14), [-0.16, 0.82, 0], [0, -PI / 2, 0]);
    // Wolvenoortjes
    const ear = new THREE.ConeGeometry(0.17, 0.32, 4);
    B.add('accent', ear, [0, 1.56, 0.4], [0, PI / 4, -0.15]);
    B.add('accent', ear, [0, 1.56, -0.4], [0, PI / 4, -0.15]);
    eyes(B, 0.2, 1.1, 0.24, 0.14);
    smile(B, 0.17, 0.78, 0.11);
  },
  cheese(B, c, a) {
    feet(B, 'feet', 0.3);
    // Wig: driehoek zichtbaar van voor en achter
    const w = prism([[-0.66, 0], [0.66, 0], [-0.5, 1.3]], 0.8);
    B.add('main', w, [0, 0.16, 0], [0, PI / 2, 0]);
    const hole = new THREE.CircleGeometry(1, 8);
    // Gaatjes achteraan (veel) en vooraan (rond het gezicht); [z, y, r]
    const back = [[0.1, 0.52, 0.13], [-0.3, 0.4, 0.09], [0.45, 0.36, 0.08], [0.3, 0.95, 0.08], [0.42, 1.2, 0.05], [-0.05, 0.27, 0.06]];
    const front = [[-0.22, 0.36, 0.08], [0.48, 0.4, 0.07], [0.36, 1.12, 0.06]];
    back.forEach(([z, y, r]) => B.add('hole', hole, [-0.402, y, z], [0, -PI / 2, 0], r));
    front.forEach(([z, y, r]) => B.add('hole', hole, [0.402, y, z], [0, PI / 2, 0], r));
    // De wig helt naar +z: gezicht iets opzij
    B.at([0, 0, 0.22], [0, 0, 0], () => eyes(B, 0.42, 0.78, 0.15, 0.12));
    B.at([0, 0, 0.16], [0, 0, 0], () => smile(B, 0.41, 0.52, 0.09));
  },
  cup(B, c, a) {
    // Schoteltje, kop, koffie, oor, kroontje
    B.add('saucer', cyl(0.62, 0.5, 0.08, 14), [0, 0.04, 0]);
    B.add('main', cyl(0.56, 0.42, 1.0, 14), [0, 0.6, 0]);
    B.add('accent', cyl(0.5, 0.5, 0.03, 14), [0, 1.105, 0]);
    const h = new THREE.TorusGeometry(0.23, 0.07, 5, 10);
    B.add('main', h, [0, 0.66, -0.58], [0, PI / 2, 0]);
    B.add('gold', cyl(0.26, 0.26, 0.12, 10, 'y', true), [0, 1.19, 0]);
    const pt = new THREE.ConeGeometry(0.065, 0.16, 4);
    for (let i = 0; i < 5; i++) {
      const an = (i / 5) * PI * 2;
      B.add('gold', pt, [Math.cos(an) * 0.24, 1.33, Math.sin(an) * 0.24]);
    }
    eyes(B, 0.47, 0.8, 0.17, 0.13);
    smile(B, 0.49, 0.54, 0.09);
  },
  pig(B, c, a) {
    feet(B, 'feet', 0.25, 0.1);
    B.add('main', ball(11, 8), [0, 0.72, 0], [0, 0, 0], [0.64, 0.62, 0.64]);
    // Snuit met neusgaten, oren, krulstaart
    B.add('accent', cyl(0.18, 0.2, 0.18, 10, 'x'), [0.62, 0.64, 0]);
    const nos = ball(5, 4);
    B.add('mouth', nos, [0.715, 0.65, 0.06], [0, 0, 0], [0.02, 0.045, 0.03]);
    B.add('mouth', nos, [0.715, 0.65, -0.06], [0, 0, 0], [0.02, 0.045, 0.03]);
    const ear = new THREE.ConeGeometry(0.15, 0.3, 4);
    B.add('accent', ear, [0.12, 1.33, 0.3], [0.45, 0, -0.2]);
    B.add('accent', ear, [0.12, 1.33, -0.3], [-0.45, 0, -0.2]);
    B.add('accent', new THREE.TorusGeometry(0.1, 0.035, 4, 8, PI * 1.6), [-0.68, 0.8, 0], [0, PI / 2, 0]);
    eyes(B, 0.52, 0.92, 0.2, 0.12);
  },
};

const DRIVERS = new Map();
// feet = false laat de voetjes weg (zitten toch verstopt in de kart).
function driverData(charId, withFeet = true) {
  const ch = charOf({ char: charId });
  const key = `${ch.id}|${withFeet ? 1 : 0}`;
  let d = DRIVERS.get(key);
  if (d) return d;
  const B = new Parts();
  B.noFeet = !withFeet;
  SHAPES[ch.shape](B, ch.color, ch.accent);
  const c = ch.color, a = ch.accent;
  const baked = B.bake({
    main: [c, ch.shape === 'croissant' || ch.shape === 'cheese' || ch.shape === 'bacon' || ch.shape === 'toast'],
    accent: [a, true], eye: [EYE_W], pupil: [PUPIL], mouth: [MOUTH], feet: [ch.shape === 'pig' ? a : FEET],
    stem: ['#fff4e0'], syrup: ['#8a4317'], ridge: [darker(c, 0.12), true],
    grid: [c, false, waffleTex()],
    hole: [darker(a, 0.22)], saucer: ['#f3e6cf'], gold: ['#f4c430', true],
  });
  let top = 0, tris = 0;
  for (const { geo } of baked) { top = Math.max(top, geo.boundingBox.max.y); tris += geo.attributes.position.count / 3; }
  // Vaste hoogte per gewichtsklasse: lichte personages kleiner, zware groter
  const want = { licht: 1.28, middel: 1.4, zwaar: 1.52 }[ch.weight] || 1.4;
  const full = withFeet ? null : driverData(ch.id, true);
  const scale = full ? full.scale : want / top;
  d = { baked, height: (full ? full.height : want), scale, tris };
  DRIVERS.set(key, d);
  return d;
}

function driverGroup(charId, withFeet) {
  const d = driverData(charId, withFeet);
  const g = new THREE.Group();
  const inner = meshes(d.baked);
  inner.scale.setScalar(d.scale);
  g.add(inner);
  g.userData.height = d.height;
  g.userData.tris = d.tris;
  return g;
}

export function buildDriver(charId) {
  return driverGroup(charId, true);
}

// ---------- Banden ----------
// r = straal, w = breedte, lift = hoeveel de bak hoger (of lager) komt
const WHEEL_DEF = {
  standaard: { r: 0.45, w: 0.38, lift: 0 },
  slicks: { r: 0.45, w: 0.56, lift: 0 },
  monster: { r: 0.7, w: 0.6, lift: 0.33 },
  rolletjes: { r: 0.3, w: 0.26, lift: -0.12 },
  kussens: { r: 0.47, w: 0.44, lift: 0.02 },
};
const WHEELS = new Map();
function wheelData(id, paint) {
  const key = id === 'slicks' ? `${id}|${paint}` : id;
  let d = WHEELS.get(key);
  if (d) return d;
  const B = new Parts();
  const { r, w } = WHEEL_DEF[id];
  if (id === 'standaard') {
    B.add('tyre', cyl(r, r, w, 12, 'z'));
    B.add('hub', cyl(0.2, 0.2, w + 0.04, 6, 'z'));
    B.add('tyre', box(0.3, 0.07, w + 0.06));
  } else if (id === 'slicks') {
    B.add('tyre', cyl(r, r, w, 14, 'z'));
    B.add('rim', cyl(0.27, 0.27, w + 0.04, 5, 'z'));
    B.add('hub', cyl(0.09, 0.09, w + 0.08, 6, 'z'));
  } else if (id === 'monster') {
    // Noppenprofiel: om de andere rand iets naar binnen
    const t = new THREE.CylinderGeometry(r, r, w, 16, 1);
    const pa = t.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i), rr = Math.hypot(x, z);
      if (rr < 0.01) continue;
      const seg = Math.round(((Math.atan2(z, x) + PI * 2) % (PI * 2)) / (PI / 8));
      if (seg % 2) pa.setXYZ(i, x * 0.84, pa.getY(i), z * 0.84);
    }
    t.rotateX(PI / 2);
    B.add('tyre', t);
    B.add('hub', cyl(0.3, 0.3, w + 0.04, 6, 'z'));
    B.add('tyre', box(0.42, 0.09, w + 0.08));
  } else if (id === 'rolletjes') {
    B.add('tyre', cyl(r, r, w, 10, 'z'));
    B.add('hub', cyl(0.12, 0.12, w + 0.04, 5, 'z'));
  } else {
    const t = new THREE.TorusGeometry(0.28, 0.19, 5, 9);
    B.add('tyre', t, [0, 0, 0], [0, 0, 0], [1, 1, 1.15]);
    B.add('hub', cyl(0.15, 0.15, w * 0.8, 5, 'z'));
  }
  const spec = {
    standaard: { tyre: ['#232329', true], hub: ['#c9d1d9', true] },
    slicks: { tyre: ['#1c1c20', true], rim: [paint, true], hub: ['#e8edf2', true] },
    monster: { tyre: ['#26262b', true], hub: ['#ffb703', true] },
    rolletjes: { tyre: ['#f6f6f6', true], hub: ['#2b2d42', true] },
    kussens: { tyre: ['#f7a8c4', true], hub: ['#ffffff', true] },
  }[id];
  d = { baked: B.bake(spec), ...WHEEL_DEF[id] };
  WHEELS.set(key, d);
  return d;
}

// ---------- Kartbakken ----------
// Gebouwd voor standaardbanden (r 0.45). Kleurvlakken: paint, trim, black, metal, seat, cream, lamp, grid.
const BODY_DEF = {
  pan(B) {
    B.add('paint', cyl(1, 0.9, 0.42, 16), [0, 0.55, 0], [0, 0, 0], [1.35, 1, 0.78]);
    B.add('black', cyl(0.93, 0.93, 0.04, 16), [0, 0.76, 0], [0, 0, 0], [1.35, 1, 0.78]);
    // Steel naar achter met ophangoog
    B.add('trim', box(1.15, 0.14, 0.26), [-1.85, 0.8, 0], [0, 0, -0.18]);
    B.add('metal', new THREE.TorusGeometry(0.09, 0.03, 4, 8), [-2.35, 0.9, 0], [PI / 2, 0.18, 0]);
    B.add('trim', box(0.25, 0.22, 1.5), [1.42, 0.45, 0]);
    B.add('seat', box(0.18, 0.5, 0.85), [-0.9, 0.92, 0], [0, 0, 0.15]);
    B.add('metal', cyl(0.1, 0.1, 0.4, 8, 'x'), [-1.2, 0.5, -0.6]);
    return { fx: 1.0, rx: -0.95, half: 0.78, seat: [-0.3, 0.62], steer: [0.48, 1.0], exhaust: [-1.42, 0.5, -0.6], len: 1.9, wid: 1.25 };
  },
  raket(B) {
    B.add('paint', box(2.7, 0.38, 1.15), [-0.1, 0.55, 0]);
    const nose = new THREE.ConeGeometry(0.575, 1.1, 8).rotateZ(-PI / 2).rotateX(PI / 8);
    B.add('paint', nose, [1.8, 0.52, 0], [0, 0, 0], [1, 0.66, 1]);
    B.add('cream', box(2.5, 0.02, 0.16), [-0.1, 0.75, 0.32]);
    B.add('cream', box(2.5, 0.02, 0.16), [-0.1, 0.75, -0.32]);
    B.add('trim', box(0.4, 0.06, 1.8), [1.6, 0.3, 0]);
    // Staartvinnen
    const fin = prism([[0, 0], [0.75, 0], [-0.05, 0.7], [-0.25, 0.7]], 0.07);
    B.add('trim', fin, [-1.35, 0.72, 0.48], [0.3, 0, 0]);
    B.add('trim', fin, [-1.35, 0.72, -0.48], [-0.3, 0, 0]);
    B.add('paint', box(0.5, 0.06, 1.5), [-1.55, 1.4, 0]);
    // Grote uitlaat
    B.add('metal', cyl(0.26, 0.2, 0.5, 10, 'x'), [-1.62, 0.62, 0]);
    B.add('black', cyl(0.19, 0.19, 0.02, 10, 'x'), [-1.88, 0.62, 0]);
    B.add('seat', box(0.18, 0.45, 0.8), [-0.84, 0.88, 0], [0, 0, 0.15]);
    return { fx: 1.15, rx: -1.1, half: 0.62, seat: [-0.25, 0.56], steer: [0.55, 0.95], exhaust: [-1.92, 0.62, 0], len: 2.0, wid: 1.2 };
  },
  buggy(B) {
    B.add('paint', box(2.1, 0.42, 1.25), [0, 0.95, 0]);
    B.add('trim', box(1.7, 0.08, 0.8), [0, 0.7, 0]);
    // Eierdoosbultjes op de motorkap
    const cup = new THREE.SphereGeometry(1, 6, 2, 0, PI * 2, 0, PI / 2);
    for (const x of [0.5, 0.85]) for (const z of [-0.28, 0.28]) B.add('cream', cup, [x, 1.16, z], [0, 0, 0], [0.16, 0.14, 0.16]);
    B.add('lamp', ball(5, 3), [1.06, 1.0, 0.42], [0, 0, 0], 0.09);
    B.add('lamp', ball(5, 3), [1.06, 1.0, -0.42], [0, 0, 0], 0.09);
    // Vering naar de wielen
    for (const x of [1.1, -1.05]) for (const z of [-1, 1]) B.bar('metal', [x, 0.45, z * 0.75], [x * 0.7, 0.95, z * 0.55], 0.05);
    // Rolkooi
    // Rolbeugel achter de bestuurder, geschoord naar achter
    const hx = -1.0, top = 2.05;
    for (const z of [-0.58, 0.58]) {
      B.bar('trim', [hx, 1.15, z], [hx, top, z * 0.85], 0.05);
      B.bar('trim', [hx, top - 0.05, z * 0.85], [-1.5, 0.95, z * 0.85], 0.04);
    }
    B.bar('trim', [hx, top, -0.5], [hx, top, 0.5], 0.05);
    B.add('trim', box(0.12, 0.12, 1.2), [-1.5, 0.95, 0]);
    B.add('seat', box(0.18, 0.45, 0.85), [-0.78, 1.3, 0], [0, 0, 0.12]);
    B.add('metal', cyl(0.09, 0.09, 0.35, 8, 'x'), [-1.15, 0.85, 0.45]);
    return { fx: 1.1, rx: -1.05, half: 0.74, seat: [-0.22, 0.98], steer: [0.5, 1.42], exhaust: [-1.35, 0.85, 0.45], len: 1.8, wid: 1.25 };
  },
  gietijzer(B) {
    B.add('black', cyl(1, 0.92, 0.55, 14), [0, 0.6, 0], [0, 0, 0], [1.3, 1, 0.78]);
    B.add('iron', cyl(0.95, 0.95, 0.03, 14), [0, 0.88, 0], [0, 0, 0], [1.3, 1, 0.78]);
    B.add('paint', cyl(0.99, 0.99, 0.22, 14, 'y', true), [0, 0.66, 0], [0, 0, 0], [1.3, 1, 0.78]);
    // Dikke bumpers en korte steel
    B.add('metal', box(0.42, 0.4, 1.75), [1.38, 0.5, 0]);
    B.add('metal', box(0.36, 0.4, 1.6), [-1.33, 0.5, 0]);
    B.add('black', box(0.75, 0.24, 0.34), [-1.75, 0.82, 0], [0, 0, -0.12]);
    B.add('black', box(0.3, 0.12, 0.5), [1.4, 0.82, 0]);
    B.add('seat', box(0.2, 0.5, 0.95), [-0.92, 1.0, 0], [0, 0, 0.15]);
    B.add('metal', cyl(0.13, 0.13, 0.45, 8, 'x'), [-1.4, 0.38, -0.62]);
    return { fx: 1.05, rx: -1.0, half: 0.84, seat: [-0.3, 0.66], steer: [0.5, 1.08], exhaust: [-1.65, 0.38, -0.62], len: 2.0, wid: 1.35 };
  },
  rooster(B) {
    B.add('paint', box(2.3, 0.85, 1.35), [0.05, 0.75, 0]);
    B.add('paint', cyl(0.425, 0.425, 1.35, 10, 'z'), [1.2, 0.75, 0], [0, 0, 0], [0.45, 1, 1]);
    B.add('paint', cyl(0.425, 0.425, 1.35, 10, 'z'), [-1.1, 0.75, 0], [0, 0, 0], [0.45, 1, 1]);
    B.add('metal', box(2.55, 0.1, 1.45), [0.05, 0.32, 0]);
    B.add('metal', box(2.32, 0.08, 1.37), [0.05, 1.16, 0]);
    // Twee broodsleuven: vooraan een sneetje, achteraan de bestuurder
    B.add('black', box(0.2, 0.04, 1.0), [0.72, 1.19, 0]);
    B.add('toast', box(0.12, 0.26, 0.86), [0.72, 1.26, 0]);
    B.add('black', box(1.05, 0.04, 1.08), [-0.38, 1.19, 0]);
    // Hendel en draaiknop
    B.add('black', box(0.08, 0.55, 0.02), [0.6, 0.78, 0.68]);
    B.add('metal', box(0.26, 0.09, 0.2), [0.6, 0.96, 0.77]);
    B.add('black', cyl(0.1, 0.1, 0.06, 8, 'z'), [0.15, 0.6, 0.69]);
    B.add('metal', cyl(0.09, 0.09, 0.35, 8, 'x'), [-1.25, 0.45, 0.45]);
    return { fx: 0.95, rx: -0.95, half: 0.7, seat: [-0.38, 0.72], steer: [0.32, 1.38], exhaust: [-1.45, 0.45, 0.45], len: 1.8, wid: 1.25 };
  },
  wafelijzer(B) {
    B.add('paint', box(2.5, 0.32, 1.65), [0, 0.5, 0]);
    B.add('grid', box(1.3, 0.06, 1.45), [0.5, 0.69, 0]);
    B.add('black', box(0.45, 0.12, 0.5), [1.42, 0.56, 0]);
    // Opengeklapt deksel als rugleuning, met scharnier
    B.add('black', cyl(0.1, 0.1, 1.5, 8, 'z'), [-1.12, 0.72, 0]);
    B.at([-1.5, 0.96, 0], [0, 0, 1.0], () => {
      B.add('paint', box(0.2, 0.9, 1.65), [0, 0, 0]);
      B.add('grid', box(0.04, 0.78, 1.45), [0.11, 0, 0]);
      B.add('black', box(0.1, 0.1, 0.5), [-0.14, 0.25, 0]);
    });
    B.add('metal', cyl(0.09, 0.09, 0.35, 8, 'x'), [-1.3, 0.42, 0.62]);
    return { feet: true, fx: 1.0, rx: -1.0, half: 0.82, seat: [-0.35, 0.64], steer: [0.38, 1.12], exhaust: [-1.5, 0.42, 0.62], len: 1.9, wid: 1.3 };
  },
};
const trimFor = (paint) => (paint === '#2b2d42' ? '#e9ecef' : '#2b2d42');
const STEER_TILT = -0.6;

// Bak + assen + stuurkolom, per (bak, banden, kleur) gecachet.
const BODIES = new Map();
function bodyData(id, wheelId, paint) {
  const key = `${id}|${wheelId}|${paint}`;
  let d = BODIES.get(key);
  if (d) return d;
  const wd = WHEEL_DEF[wheelId];
  const B = new Parts();
  let meta;
  B.at([0, wd.lift, 0], [0, 0, 0], () => {
    meta = BODY_DEF[id](B);
    B.at([meta.steer[0], meta.steer[1], 0], [0, 0, STEER_TILT], () => B.add('dark', cyl(0.035, 0.035, 0.5, 5, 'x', true), [0.25, 0, 0]));
  });
  const track = meta.half + wd.w / 2 + 0.03;
  for (const x of [meta.fx, meta.rx]) B.add('dark', cyl(0.05, 0.05, track * 2, 5, 'z', true), [x, wd.r, 0]);
  const baked = B.bake({
    paint: [paint, true], trim: [trimFor(paint), true], black: ['#1f1f24', true], iron: ['#3a3a42', true],
    metal: ['#c9d1d9', true], seat: ['#3a3340', true], cream: ['#fff1dc', true], lamp: ['#ffe66d', true],
    toast: ['#e9c46a', true], grid: ['#3a3a42', false, waffleTex()], dark: ['#2b2b30', true],
  });
  d = { baked, meta, track };
  BODIES.set(key, d);
  return d;
}

// ---------- Gedeelde kleine stukken ----------
let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const B = new Parts();
  const t = new THREE.TorusGeometry(0.2, 0.04, 3, 10);
  t.rotateY(PI / 2);
  B.add('wheel', t);
  B.add('wheel', box(0.04, 0.04, 0.38));
  const glove = ball(5, 4);
  B.add('glove', glove, [0, 0.03, 0.2], [0, 0, 0], 0.09);
  B.add('glove', glove, [0, 0.03, -0.2], [0, 0, 0], 0.09);
  // Uitlaatvlam: kegel naar achter (-x), oorsprong aan de basis
  SHARED = {
    steer: B.bake({ wheel: ['#2b2b30', true], glove: ['#ffffff', true] }),
    flame: new THREE.ConeGeometry(0.2, 0.8, 7).rotateZ(PI / 2).translate(-0.4, 0, 0),
    flameIn: new THREE.ConeGeometry(0.11, 0.5, 6).rotateZ(PI / 2).translate(-0.25, 0, 0),
    shadowGeo: new THREE.CircleGeometry(1, 18).rotateX(-PI / 2),
    shadowMat: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    flameMat: new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, depthWrite: false }),
    flameInMat: new THREE.MeshBasicMaterial({ color: 0xffe66d, depthWrite: false }),
  };
  return SHARED;
}

const DRIVER_SCALE = 1.12;

// ---------- De kart ----------
export function buildKartModel(cfg) {
  const k = cleanKart(cfg);
  const ch = charOf(k), bd = bodyOf(k), wh = wheelsOf(k);
  const S = shared();
  const wd = wheelData(wh.id, k.paint);
  const body = bodyData(bd.id, wh.id, k.paint), M = body.meta;
  const lift = wd.lift;

  const group = new THREE.Group();
  group.name = 'kart';
  const tilt = new THREE.Group();
  group.add(tilt);

  // Schaduw (niet mee kantelen)
  const shadow = new THREE.Mesh(S.shadowGeo, S.shadowMat);
  shadow.scale.set(M.len, 1, M.wid + (wd.w - 0.38) * 0.5);
  shadow.position.y = 0.06;
  shadow.renderOrder = -1;
  group.add(shadow);

  // Bak (met assen en stuurkolom)
  tilt.add(meshes(body.baked));

  // Wielen: pivot (sturen/hangen) > spin (draaien) > mesh
  const wheels = [];
  for (const [x, front] of [[M.fx, true], [M.rx, false]]) {
    for (const z of [-body.track, body.track]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, wd.r, z);
      const spin = meshes(wd.baked);
      pivot.add(spin);
      tilt.add(pivot);
      wheels.push({ pivot, spin, front });
    }
  }

  // Stuur met handschoentjes
  const steerG = new THREE.Group();
  steerG.position.set(M.steer[0], M.steer[1] + lift, 0);
  steerG.rotation.z = STEER_TILT;
  const steerWheel = meshes(S.steer);
  steerG.add(steerWheel);
  tilt.add(steerG);

  // Bestuurder (voetjes enkel waar ze zichtbaar zijn)
  const rig = new THREE.Group();
  rig.position.set(M.seat[0], M.seat[1] + lift, 0);
  const driver = driverGroup(ch.id, !!M.feet);
  driver.scale.setScalar(DRIVER_SCALE);
  rig.add(driver);
  tilt.add(rig);
  const height = M.seat[1] + lift + driver.userData.height * DRIVER_SCALE;

  // Uitlaat + boostvlam
  const exhaust = new THREE.Vector3(M.exhaust[0], M.exhaust[1] + lift, M.exhaust[2]);
  const flame = new THREE.Group();
  flame.position.copy(exhaust);
  flame.add(new THREE.Mesh(S.flame, S.flameMat), new THREE.Mesh(S.flameIn, S.flameInMat));
  flame.visible = false;
  tilt.add(flame);

  // ---- animatie ----
  let roll = 0, droop = 0, lean = 0, yaw = 0, steerS = 0;
  const phase = Math.random() * 10;
  const baseY = rig.position.y;
  function animate({ speed = 0, steer = 0, dt = 0.016, t = 0, drift = 0, boost = false, air = false } = {}) {
    const f = Math.min(1, dt * 12);
    roll -= (speed / wd.r) * dt;
    steerS += (steer - steerS) * f;
    droop += ((air ? 0.12 : 0) - droop) * Math.min(1, dt * 8);
    for (const w of wheels) {
      w.spin.rotation.z = roll;
      w.pivot.position.y = wd.r - droop;
      if (w.front) w.pivot.rotation.y = -steerS * 0.4;
    }
    steerWheel.rotation.x = steerS * 1.3;
    // Bestuurder leunt mee in de bocht, bij driften naar buiten
    const tl = drift ? -drift * 0.2 + steerS * 0.06 : steerS * 0.16;
    lean += (tl - lean) * Math.min(1, dt * 6);
    yaw += (-steerS * 0.18 - yaw) * f;
    const sp = Math.min(1, Math.abs(speed) / 20);
    rig.rotation.x = lean;
    rig.rotation.y = yaw;
    rig.position.y = baseY + Math.abs(Math.sin(t * (6 + sp * 8) + phase)) * 0.04 * sp + (air ? 0.06 : 0);
    flame.visible = !!boost;
    if (boost) {
      const fl = 0.8 + Math.abs(Math.sin(t * 47 + phase)) * 0.5;
      flame.scale.set(fl * 1.2, 0.9 + Math.sin(t * 31) * 0.1, 0.9 + Math.cos(t * 29) * 0.1);
    }
  }
  function dispose() {
    // Alle geometrieën en materialen komen uit gedeelde caches: niets vrij te geven.
    group.removeFromParent();
  }
  return { group, tilt, height, exhaust, animate, dispose };
}
