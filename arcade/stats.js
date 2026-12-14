// Statistieken van de arcade, bewaard in deze browser (localStorage op de Mac aan de tv):
// spelersprofielen met league-rating, records (eregalerij) en bekers.
const KEY = 'arcade.stats.v1';

// De leagues, van laag naar hoog. Je stijgt of daalt met je rating (Elo, start op 1000).
export const LEAGUES = [
  { min: -Infinity, name: 'Rauw Ei', emoji: '🥚', color: '#d9c9a8' },
  { min: 950, name: 'Zachtgekookt', emoji: '🐣', color: '#ffd166' },
  { min: 1050, name: 'Spiegelei', emoji: '🍳', color: '#ffb703' },
  { min: 1150, name: 'Omelet', emoji: '🧈', color: '#fb8500' },
  { min: 1275, name: 'Gouden Pan', emoji: '🏅', color: '#e9c46a' },
  { min: 1400, name: 'Spekmeester', emoji: '👑', color: '#c8553d' },
];
export const leagueOf = (rating) => [...LEAGUES].reverse().find((l) => rating >= l.min);
// CPU's tellen mee als tegenstanders met een vaste rating, afhankelijk van de moeilijkheid.
const CPU_RATING = [880, 1000, 1150];

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && d.profiles) return d;
  } catch {}
  return { profiles: {}, records: {}, cups: [], games: 0 };
}
let data = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(data));

export const profiles = () => Object.values(data.profiles).sort((a, b) => b.rating - a.rating);
export const profile = (id) => data.profiles[id] || null;
export const records = () => data.records;
export const cups = () => data.cups;

function touch(p) {
  const pr = (data.profiles[p.id] ||= {
    id: p.id, name: p.name, emoji: p.emoji, color: p.color,
    rating: 1000, games: 0, wins: 0, podiums: 0, perGame: {}, trophies: [], best: 1000,
  });
  Object.assign(pr, { name: p.name, emoji: p.emoji, color: p.color, seen: Date.now() });
  return pr;
}

// Verwerk één uitslag. entries: [{ id, name, emoji, color, cpu, place }] (alle deelnemers).
// Geeft per mens { id, before, after, delta, promo: 'up' | 'down' | null, league } terug.
export function recordGame(gameId, entries, difficulty = 1) {
  const humans = entries.filter((e) => !e.cpu);
  if (!humans.length) return [];
  data.games++;
  const rating = (e) => (e.cpu ? CPU_RATING[difficulty] ?? 1000 : touch(e).rating);
  const n = entries.length;
  const changes = humans.map((h) => {
    const pr = touch(h);
    const before = pr.rating;
    let delta = 0;
    if (n > 1) {
      for (const o of entries) {
        if (o === h) continue;
        const expected = 1 / (1 + 10 ** ((rating(o) - before) / 400));
        const actual = h.place < o.place ? 1 : h.place === o.place ? 0.5 : 0;
        delta += (40 / (n - 1)) * (actual - expected);
      }
    }
    return { h, pr, before, delta: Math.round(delta) };
  });
  return changes.map(({ h, pr, before, delta }) => {
    pr.rating = before + delta;
    pr.best = Math.max(pr.best || 1000, pr.rating);
    pr.games++;
    if (h.place === 1 && n > 1) pr.wins++;
    if (h.place <= 3 && n > 1) pr.podiums++;
    const g = (pr.perGame[gameId] ||= { played: 0, wins: 0 });
    g.played++;
    if (h.place === 1 && n > 1) g.wins++;
    const a = leagueOf(before), b = leagueOf(pr.rating);
    const promo = a === b ? null : b.min > a.min ? 'up' : 'down';
    save();
    return { id: h.id, before, after: pr.rating, delta, promo, league: b };
  });
}

// Records: per sleutel de top 5. Geeft terug welke inzendingen een nieuw record (plaats 1) of top 5 zijn.
export function submitRecords(list, who) {
  const hits = [];
  for (const r of list || []) {
    const p = who(r.id);
    if (!p || typeof r.value !== 'number' || !isFinite(r.value)) continue;
    const rec = (data.records[r.key] ||= { label: r.label, lower: !!r.lower, top: [] });
    rec.label = r.label;
    const entry = { id: r.id, name: p.name, emoji: p.emoji, color: p.color, value: r.value, display: r.display, date: Date.now() };
    rec.top.push(entry);
    rec.top.sort((a, b) => (rec.lower ? a.value - b.value : b.value - a.value));
    rec.top = rec.top.slice(0, 5);
    const pos = rec.top.indexOf(entry);
    if (pos === 0) hits.push({ ...r, name: p.name, emoji: p.emoji, top: true });
    else if (pos > 0) hits.push({ ...r, name: p.name, emoji: p.emoji, top: false, pos: pos + 1 });
  }
  save();
  return hits;
}

// Een gewonnen beker bewaren (enkel mensen op het podium).
export function recordCup(cup, standings) {
  const date = Date.now();
  data.cups.unshift({ cup, date, podium: standings.slice(0, 3).map((s) => ({ name: s.name, emoji: s.emoji, cpu: !!s.cpu, pts: s.pts })) });
  data.cups = data.cups.slice(0, 50);
  standings.slice(0, 3).forEach((s, i) => {
    if (s.cpu) return;
    const pr = touch(s);
    pr.trophies.unshift({ cup, place: i + 1, date });
  });
  save();
}

export function resetAll() {
  data = { profiles: {}, records: {}, cups: [], games: 0 };
  save();
}
