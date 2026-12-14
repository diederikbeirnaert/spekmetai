// Alle games van de arcade, in de volgorde van het menu.
// Een game die niet laadt (bv. 3D zonder internet voor three.js), wordt overgeslagen in plaats van alles te breken.
const NAMES = ['kart3d', 'kart2d', 'sumo', 'slierten', 'vangers'];

const loaded = await Promise.allSettled(NAMES.map((n) => import(`./${n}.js`)));
export const GAMES = [];
loaded.forEach((r, i) => {
  if (r.status === 'fulfilled' && r.value.default) GAMES.push(r.value.default);
  else console.warn(`Arcade: game "${NAMES[i]}" niet geladen`, r.reason);
});
