// De garage: personages, karts, banden en kleuren voor Pannenrace 3D.
// Gedeeld door de gsm (pad.js), de tv (host.js, voor toetsenbordspelers) en de race (games/kart3d).
// Stats gaan van 0 tot 6. Het personage (gewicht), de kart en de banden tellen samen.

export const STATS = [
  { key: 'speed', label: 'Topsnelheid' },
  { key: 'accel', label: 'Acceleratie' },
  { key: 'weight', label: 'Gewicht' },
  { key: 'handling', label: 'Wendbaarheid' },
  { key: 'grip', label: 'Grip' },
  { key: 'offroad', label: 'Offroad' },
  { key: 'mt', label: 'Mini-turbo' },
];

const WEIGHTS = {
  licht: { label: 'Licht', st: { speed: -1, accel: 1, weight: -2, handling: 1, mt: 1 } },
  middel: { label: 'Middel', st: {} },
  zwaar: { label: 'Zwaar', st: { speed: 1, accel: -1, weight: 2, handling: -1, mt: -1 } },
};

export const CHARACTERS = [
  { id: 'eitje', name: 'Eitje', emoji: '🥚', weight: 'licht', shape: 'egg', color: '#fffdf6', accent: '#ffb703' },
  { id: 'tomaat', name: 'Tante Tomaat', emoji: '🍅', weight: 'licht', shape: 'tomato', color: '#e63946', accent: '#2e9e5b' },
  { id: 'champi', name: 'Champi', emoji: '🍄', weight: 'licht', shape: 'mushroom', color: '#e63946', accent: '#fff4e0' },
  { id: 'spekkie', name: 'Spekkie', emoji: '🥓', weight: 'middel', shape: 'bacon', color: '#d1495b', accent: '#ffe1d0' },
  { id: 'pien', name: 'Pien Pannenkoek', emoji: '🥞', weight: 'middel', shape: 'pancake', color: '#d9a25f', accent: '#ffe08a' },
  { id: 'croissant', name: 'Monsieur Croissant', emoji: '🥐', weight: 'middel', shape: 'croissant', color: '#e0a54a', accent: '#8c5a2b' },
  { id: 'toast', name: 'Toast Tom', emoji: '🍞', weight: 'middel', shape: 'toast', color: '#e9c46a', accent: '#a0652e' },
  { id: 'worst', name: 'Worstenridder', emoji: '🌭', weight: 'middel', shape: 'sausage', color: '#b5553a', accent: '#e9c46a' },
  { id: 'wafel', name: 'Wafelwolf', emoji: '🧇', weight: 'zwaar', shape: 'waffle', color: '#d9a25f', accent: '#8c5a2b' },
  { id: 'kaas', name: 'Kaasbaas', emoji: '🧀', weight: 'zwaar', shape: 'cheese', color: '#ffd166', accent: '#e9b949' },
  { id: 'koffie', name: 'Koffiekoning', emoji: '☕', weight: 'zwaar', shape: 'cup', color: '#ffffff', accent: '#5b3a29' },
  { id: 'bea', name: 'Bea Big', emoji: '🐷', weight: 'zwaar', shape: 'pig', color: '#f4a3b5', accent: '#e07a95' },
];

export const BODIES = [
  { id: 'pan', name: 'Standaardpan', emoji: '🍳', blurb: 'Alles een beetje. Altijd een goede keuze.',
    st: { speed: 3, accel: 3, weight: 3, handling: 3, grip: 3, offroad: 3, mt: 3 } },
  { id: 'raket', name: 'Spekraket', emoji: '🚀', blurb: 'Snoeihard op rechte stukken, wat log in de bochten.',
    st: { speed: 5, accel: 2, weight: 3, handling: 2, grip: 3, offroad: 2, mt: 2 } },
  { id: 'buggy', name: 'Eierdoos-buggy', emoji: '🥚', blurb: 'Hoog op de poten: gras en zand deren hem niet.',
    st: { speed: 2, accel: 4, weight: 2, handling: 3, grip: 4, offroad: 5, mt: 3 } },
  { id: 'gietijzer', name: 'Gietijzeren pan', emoji: '🛡️', blurb: 'Zwaar en snel. Duwt iedereen opzij, trekt traag op.',
    st: { speed: 5, accel: 1, weight: 5, handling: 2, grip: 3, offroad: 2, mt: 2 } },
  { id: 'rooster', name: 'Broodrooster', emoji: '🍞', blurb: 'Klein en wendbaar, schiet vooruit na elke klap.',
    st: { speed: 2, accel: 5, weight: 1, handling: 5, grip: 3, offroad: 3, mt: 4 } },
  { id: 'wafelijzer', name: 'Wafelijzer', emoji: '🧇', blurb: 'Gemaakt om te driften: de beste mini-turbo.',
    st: { speed: 3, accel: 3, weight: 3, handling: 4, grip: 2, offroad: 3, mt: 5 } },
];

export const WHEELS = [
  { id: 'standaard', name: 'Standaard', emoji: '⚫', blurb: 'Geen verrassingen.', st: {} },
  { id: 'slicks', name: 'Slicks', emoji: '🏁', blurb: 'Sneller, maar glad en slecht in het gras.', st: { speed: 1, grip: -1, offroad: -1 } },
  { id: 'monster', name: 'Monsterbanden', emoji: '🛞', blurb: 'Over alles heen, maar zwaar.', st: { offroad: 2, accel: -1, handling: -1, weight: 1 } },
  { id: 'rolletjes', name: 'Rolletjes', emoji: '🔘', blurb: 'Snel op gang en betere mini-turbo.', st: { accel: 1, speed: -1, mt: 1 } },
  { id: 'kussens', name: 'Kussenbanden', emoji: '🧁', blurb: 'Plakken aan de weg.', st: { grip: 2, handling: 1, speed: -1 } },
];

export const PAINTS = ['#e63946', '#2a7fb8', '#f4a300', '#2e9e5b', '#9b5de5', '#f15bb5', '#00a6c8', '#ff7f11', '#2b2d42', '#ffffff'];

export const DEFAULT_KART = { char: 'spekkie', body: 'pan', wheels: 'standaard', paint: '#e63946' };

const byId = (list, id) => list.find((x) => x.id === id) || list[0];
export const charOf = (cfg) => byId(CHARACTERS, cfg?.char);
export const bodyOf = (cfg) => byId(BODIES, cfg?.body);
export const wheelsOf = (cfg) => byId(WHEELS, cfg?.wheels);

export function cleanKart(cfg) {
  const c = { ...DEFAULT_KART, ...(cfg || {}) };
  return {
    char: charOf(c).id, body: bodyOf(c).id, wheels: wheelsOf(c).id,
    paint: PAINTS.includes(c.paint) ? c.paint : DEFAULT_KART.paint,
  };
}

export function statsOf(cfg) {
  const ch = charOf(cfg), b = bodyOf(cfg), w = wheelsOf(cfg);
  const out = {};
  for (const { key } of STATS) {
    const v = (b.st[key] || 0) + (w.st[key] || 0) + (WEIGHTS[ch.weight].st[key] || 0);
    out[key] = Math.max(0, Math.min(6, v));
  }
  return out;
}

export function randomKart(rand = Math.random, avoidChars = []) {
  const chars = CHARACTERS.filter((c) => !avoidChars.includes(c.id));
  const pick = (l) => l[Math.floor(rand() * l.length)];
  return { char: pick(chars.length ? chars : CHARACTERS).id, body: pick(BODIES).id, wheels: pick(WHEELS).id, paint: pick(PAINTS) };
}

// ---------- HTML voor het garagescherm (gsm en tv) ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function garageHtml(cfg) {
  const c = cleanKart(cfg);
  const st = statsOf(c);
  const ch = charOf(c), b = bodyOf(c), w = wheelsOf(c);
  return `
  <div class="garage">
    <div class="g-sum" style="--paint:${c.paint}">
      <span class="g-big">${ch.emoji}</span>
      <div><b>${esc(ch.name)}</b><small>${WEIGHTS[ch.weight].label} · ${esc(b.name)} · ${esc(w.name)}</small></div>
    </div>
    <div class="g-stats">${STATS.map((s) => `<div class="g-stat"><span>${s.label}</span>
      <i>${Array.from({ length: 6 }, (_, i) => `<em class="${i < st[s.key] ? 'on' : ''}"></em>`).join('')}</i></div>`).join('')}</div>
    <h3>Personage</h3>
    <div class="g-grid chars">${CHARACTERS.map((x) => `<button class="g-opt${x.id === c.char ? ' on' : ''}" data-g="char" data-v="${x.id}">
      <span class="g-em">${x.emoji}</span><span class="g-nm">${esc(x.name)}</span><small>${WEIGHTS[x.weight].label}</small></button>`).join('')}</div>
    <h3>Kart</h3>
    <div class="g-grid">${BODIES.map((x) => `<button class="g-opt wide${x.id === c.body ? ' on' : ''}" data-g="body" data-v="${x.id}">
      <span class="g-em">${x.emoji}</span><span class="g-nm">${esc(x.name)}</span><small>${esc(x.blurb)}</small></button>`).join('')}</div>
    <h3>Banden</h3>
    <div class="g-grid">${WHEELS.map((x) => `<button class="g-opt wide${x.id === c.wheels ? ' on' : ''}" data-g="wheels" data-v="${x.id}">
      <span class="g-em">${x.emoji}</span><span class="g-nm">${esc(x.name)}</span><small>${esc(x.blurb)}</small></button>`).join('')}</div>
    <h3>Kleur</h3>
    <div class="g-paints">${PAINTS.map((p) => `<button class="g-paint${p === c.paint ? ' on' : ''}" style="--p:${p}" data-g="paint" data-v="${p}" aria-label="kleur"></button>`).join('')}</div>
  </div>`;
}

// Een klik in de garage: geeft de nieuwe configuratie terug, of null als het geen garageknop was.
export function garageClick(cfg, target) {
  const el = target.closest?.('[data-g]');
  if (!el) return null;
  return cleanKart({ ...cfg, [el.dataset.g]: el.dataset.v });
}
