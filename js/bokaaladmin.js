// Admin-tabblad "Bokaal" (alleen de hoofdadmin): het eeuwige leaderboard van spekmetai.tech/bokaal nakijken
// en rijen verwijderen (bv. een ongepaste naam of een testscore). De databaseregels laten dit enkel de hoofdadmin toe.
import { esc, toast } from './common.js?v=w2';
import { db, ref, remove, onValue } from './fb.js?v=w2';

const LISTS = [
  { key: 't', title: '⏱️ Langst overleefd', fmt: (v) => fmtTime(v) },
  { key: 's', title: '🐋 Zwaarste vis', fmt: (v) => fmtMass(v) },
];
const fmtTime = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
const fmtMass = (m) => (m < 1000 ? `${Math.round(m)} g` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1).replace('.', ',')} kg`);
const fmtWhen = (t) => (t ? new Date(t).toLocaleString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

let stops = [];

export function mountBokaalAdmin(el) {
  stops.forEach((f) => f()); stops = [];
  const data = { t: null, s: null };
  let filter = '';

  function render() {
    if (!document.contains(el)) { stops.forEach((f) => f()); stops = []; return; }
    const q = filter.trim().toLowerCase();
    el.innerHTML = `<div class="stack">
      <div class="card stack">
        <div class="row" style="justify-content:space-between">
          <h3 style="margin:0">🐟 De Bokaal</h3>
          <a class="btn small ghost" href="bokaal/" target="_blank" rel="noopener">Open de bokaal ↗</a>
        </div>
        <p class="muted" style="margin:0">Het verstopte vissenspel op <code>spekmetai.tech/bokaal</code>. Hier verwijder je rijen van het eeuwige leaderboard.
          Elke naam heeft één rij per lijst. Wie na het verwijderen opnieuw speelt, komt er gewoon weer op.</p>
        <input class="input" id="bkq" placeholder="Zoek een naam…" value="${esc(filter)}">
      </div>
      ${LISTS.map((l) => {
        const rows = data[l.key];
        const all = rows ? rows.filter((r) => !q || String(r.n).toLowerCase().includes(q)) : [];
        return `<div class="card stack">
          <h3 style="margin:0">${l.title} <span class="muted" style="font-size:.9rem">(${rows ? rows.length : '…'})</span></h3>
          ${!rows ? '<p class="muted">Laden…</p>' : !all.length ? `<p class="muted">${rows.length ? 'Geen naam gevonden.' : 'Nog geen scores.'}</p>`
            : `<div class="list">${all.map((r) => `<div class="list-item">
                <b style="width:2.2em;text-align:right">${r.rank}.</b>
                <div class="grow"><b>${esc(r.n)}</b><div class="muted" style="font-size:.85rem">${esc(fmtWhen(r.at))}${r.k ? ` · ${r.k} vissen gegeten` : ''}</div></div>
                <b>${esc(l.fmt(r.v))}</b>
                <button class="btn small ghost" data-del="${l.key}/${esc(r.key)}" data-name="${esc(r.n)}" data-list="${esc(l.title)}">🗑️ Verwijderen</button>
              </div>`).join('')}</div>`}
        </div>`;
      }).join('')}
    </div>`;
    const inp = el.querySelector('#bkq');
    inp.oninput = () => { filter = inp.value; const pos = inp.selectionStart; render(); const n = el.querySelector('#bkq'); n.focus(); n.setSelectionRange(pos, pos); };
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    if (!confirm(`"${b.dataset.name}" verwijderen uit ${b.dataset.list}? Dit kan je niet ongedaan maken.`)) return;
    b.disabled = true;
    try {
      await remove(ref(db, `bokaal/lb/${b.dataset.del}`));
      toast('Verwijderd 🧹', 'ok');
    } catch (err) {
      b.disabled = false;
      toast(`Verwijderen mislukte: ${err.message}`, 'bad');
    }
  });

  for (const l of LISTS) {
    stops.push(onValue(ref(db, `bokaal/lb/${l.key}`), (s) => {
      const rows = Object.entries(s.val() || {}).map(([key, v]) => ({ key, ...v })).filter((r) => typeof r.v === 'number')
        .sort((a, b) => b.v - a.v);
      rows.forEach((r, i) => { r.rank = i + 1; });
      data[l.key] = rows;
      render();
    }, (err) => { el.innerHTML = `<div class="card notice">Leaderboard laden mislukte: ${esc(err.message)}</div>`; }));
  }
  render();
}
