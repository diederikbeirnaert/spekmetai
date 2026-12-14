// Pan-Sumo: duw iedereen uit de pan. Wie het laatst overblijft, wint de ronde.
const W = 1920, H = 1080;
const CX = 960, CY = 570, R0 = 420; // de pan
const PR = 34; // straal van een speler
const DT = 1 / 120; // vaste natuurkundestap
const ACC = 1150, DRAG = 2.3; // topsnelheid ~500 px/s
const DASH_V = 760, DASH_CD = 1.2, DASH_T = 0.25;
const COUNT = 3; // aftellen
const HEAT_AT = 20, SHRINK = 16, R_MIN = 110; // de pan wordt heet
const SOLO_LIMIT = 40, ROUND_CAP = 90;
const SETTLE = 1.0, INTER = 2.8, FINAL = 3.4;
const FALL_T = 0.9;
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TITLE_FONT = 'Fredoka, Nunito, sans-serif';
const TEXT_FONT = 'Nunito, sans-serif';

// CPU-instellingen per moeilijkheid (0, 1, 2)
const REACT = [0.3, 0.16, 0.07];
const LOOK = [0.12, 0.25, 0.4];
const NOISE = [0.7, 0.32, 0.1];
const POWER = [0.75, 0.9, 1];
const DASH_P = [0.25, 0.6, 0.95];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;

function fit(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}

export default {
  id: 'sumo',
  title: 'Pan-Sumo',
  emoji: '🍳',
  blurb: 'Duw iedereen uit de pan. Wie het laatst overblijft, wint de ronde.',
  minPlayers: 1,
  maxPlayers: 8,
  cpuFill: 4,
  controls: 'stick',
  buttons: { a: 'DASH', b: null, c: null },
  options: [
    { key: 'rounds', label: 'Rondes', choices: [{ value: 5, label: '5' }, { value: 3, label: '3' }, { value: 7, label: '7' }] },
  ],
  create(ctx) {
    return createSumo(ctx);
  },
};

function createSumo(ctx) {
  const rounds = [3, 5, 7].includes(+ctx.options?.rounds) ? +ctx.options.rounds : 5;
  const diff = clamp(Math.round(+ctx.difficulty || 0), 0, 2);
  const send = (id, data) => { try { ctx.send?.(id, data); } catch (e) { /* gsm weg */ } };
  const solo = ctx.players.length === 1;

  const players = ctx.players.map((p, i) => ({
    id: p.id, name: String(p.name ?? 'Chef'), emoji: p.emoji || '🍳', color: p.color || '#ffb703',
    cpu: !!p.cpu, input: p.input || null, idx: i,
    x: CX, y: CY, vx: 0, vy: 0, face: 0,
    alive: true, fall: 0, fallRot: 0, out: false,
    wins: 0, surv: 0, roundSurv: 0,
    dashCd: 0, dashT: 0, prevA: 0, hud: '',
    ai: { t: 0, ax: 0, ay: 0 },
  }));
  const humans = players.filter((p) => !p.cpu);

  const parts = [];
  const banners = [];
  const bubbles = [];
  // Boterspikkels op de pan (vast patroon)
  const specks = Array.from({ length: 46 }, () => {
    const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * (R0 - 30);
    return { a, d, r: 4 + Math.random() * 12, ph: Math.random() * TAU, sp: 0.5 + Math.random() * 1.5 };
  });

  let phase = 'count'; // count | play | settle | inter | final | done
  let phaseT = 0;
  let round = 1;
  let roundT = 0;
  let T = 0; // totale tijd (animaties)
  let radius = R0;
  let heatSaid = false;
  let tiltSaid = false;
  let tiltA = Math.random() * TAU, tiltTarget = tiltA, tiltMag = 0;
  let roundWinner = null; // speler of null
  let roundNote = '';
  let acc = 0;
  let ended = false;
  let destroyed = false;
  let hudT = 0;
  let lastCount = 4;

  const banner = (text, color = '#ffb703') => { banners.push({ text, color, t: 0 }); if (banners.length > 3) banners.shift(); };
  const buzz = (p, ms) => { if (!p.cpu) send(p.id, { t: 'buzz', ms }); };
  const standing = () => players.filter((p) => p.alive && !p.fall);

  function puff(x, y, color, speed = 80, life = 0.5, r = 5) {
    if (parts.length > 600) return;
    const a = Math.random() * TAU, v = Math.random() * speed;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color, r });
  }

  function startRound() {
    const n = players.length;
    const off = Math.random() * TAU;
    const ring = n === 1 ? 0 : R0 * 0.55;
    players.forEach((p, i) => {
      const a = off + (i / n) * TAU;
      p.x = CX + Math.cos(a) * ring;
      p.y = CY + Math.sin(a) * ring;
      p.vx = p.vy = 0;
      p.face = a + Math.PI;
      p.alive = true; p.fall = 0; p.fallRot = 0; p.out = false;
      p.roundSurv = 0; p.dashCd = 0; p.dashT = 0;
      p.ai.t = Math.random() * 0.3; p.ai.ax = p.ai.ay = 0;
    });
    radius = R0;
    heatSaid = false; tiltSaid = false;
    tiltA = Math.random() * TAU; tiltTarget = tiltA; tiltMag = 0;
    roundWinner = null; roundNote = '';
    roundT = 0;
    phase = 'count'; phaseT = 0; lastCount = 4;
    parts.length = 0;
  }

  function dash(p, dx, dy) {
    if (phase !== 'play' && phase !== 'settle') return;
    if (!p.alive || p.fall || p.dashCd > 0) return;
    let d = Math.hypot(dx, dy);
    if (d < 0.2) { dx = p.vx; dy = p.vy; d = Math.hypot(dx, dy); }
    if (d < 1) { dx = Math.cos(p.face); dy = Math.sin(p.face); d = 1; }
    dx /= d; dy /= d;
    p.vx = p.vx * 0.45 + dx * DASH_V;
    p.vy = p.vy * 0.45 + dy * DASH_V;
    p.dashT = DASH_T;
    p.dashCd = DASH_CD;
    for (let i = 0; i < 10; i++) puff(p.x - dx * PR, p.y - dy * PR, i % 2 ? '#fff8ec' : p.color, 140, 0.4, 6);
  }

  function humanDash(p) {
    const inp = p.input || {};
    dash(p, +inp.x || 0, +inp.y || 0);
  }

  // ---------- CPU ----------
  function bot(p, dt) {
    const ai = p.ai;
    ai.t -= dt;
    if (ai.t > 0) return;
    ai.t = REACT[diff] * (0.7 + Math.random() * 0.6);
    const px = p.x + p.vx * LOOK[diff], py = p.y + p.vy * LOOK[diff];
    const pd = Math.hypot(px - CX, py - CY);
    const danger = clamp((pd - radius * 0.6) / (radius * 0.34), 0, 1.6);
    // Dichtstbijzijnde tegenstander
    let tgt = null, best = Infinity;
    for (const o of players) {
      if (o === p || !o.alive || o.fall) continue;
      const d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2;
      if (d < best) { best = d; tgt = o; }
    }
    let dx = 0, dy = 0;
    if (tgt) {
      // Mik op de kant van het doelwit die naar het midden kijkt: zo duw je het naar de rand.
      const ox = tgt.x - CX, oy = tgt.y - CY, od = Math.hypot(ox, oy) || 1;
      const ax = tgt.x - (ox / od) * PR * 0.9, ay = tgt.y - (oy / od) * PR * 0.9;
      dx = ax - p.x; dy = ay - p.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
    } else {
      // Alleen in de pan: blijf in het midden
      dx = CX - p.x; dy = CY - p.y;
      const d = Math.hypot(dx, dy) || 1;
      dx = d > 30 ? dx / d : 0; dy = d > 30 ? dy / d : 0;
    }
    // Weg van de rand: sterke voorrang
    const cx = CX - px, cy = CY - py, cd = Math.hypot(cx, cy) || 1;
    const w = danger * danger * 3;
    dx += (cx / cd) * w; dy += (cy / cd) * w;
    // Tegen de kanteling in (solo)
    if (tiltMag > 0) { dx -= Math.cos(tiltA) * tiltMag / ACC; dy -= Math.sin(tiltA) * tiltMag / ACC; }
    const m = Math.hypot(dx, dy) || 1;
    dx /= m; dy /= m;
    const n = (Math.random() - 0.5) * NOISE[diff];
    const c = Math.cos(n), s = Math.sin(n);
    ai.ax = (dx * c - dy * s) * POWER[diff];
    ai.ay = (dx * s + dy * c) * POWER[diff];
    if (p.dashCd > 0) return;
    // Noodsprong terug naar het midden
    const outward = ((p.x - CX) * p.vx + (p.y - CY) * p.vy) > 0;
    if (danger > 1.05 && outward && diff > 0 && Math.random() < DASH_P[diff]) { dash(p, cx, cy); return; }
    // Aanvalssprong
    if (tgt && danger < 0.75) {
      const tx = tgt.x - p.x, ty = tgt.y - p.y, td = Math.hypot(tx, ty) || 1;
      const aligned = (tx / td) * ai.ax + (ty / td) * ai.ay;
      // Niet springen als we zelf over de rand zouden schieten
      const lx = p.x + (tx / td) * 230 - CX, ly = p.y + (ty / td) * 230 - CY;
      const safe = Math.hypot(lx, ly) < radius * 0.85;
      if (td < 230 && aligned > 0.75 * POWER[diff] && safe && Math.random() < DASH_P[diff]) dash(p, tx, ty);
    }
  }

  // ---------- Natuurkunde ----------
  function step(dt) {
    T += dt;
    phaseT += dt;
    if (phase === 'count') {
      const c = Math.ceil(COUNT - phaseT);
      if (c !== lastCount) { lastCount = c; }
      if (phaseT >= COUNT) {
        phase = 'play'; phaseT = 0;
        humans.forEach((p) => send(p.id, { t: 'buzz', ms: 150 }));
      }
    } else if (phase === 'play' || phase === 'settle') {
      roundT += dt;
      // De pan wordt heet
      if (roundT > HEAT_AT) {
        if (!heatSaid) { heatSaid = true; banner('🔥 De pan wordt heet!', '#fb8500'); }
        // Solo krimpt rustig tot een minimum; met meer spelers krimpt de pan steeds sneller tot niets
        const rate = solo ? SHRINK : SHRINK + (roundT - HEAT_AT) * 1.2;
        radius = Math.max(solo ? R_MIN : 0, radius - rate * dt);
        if (Math.random() < dt * 30) {
          const a = Math.random() * TAU, d = radius + Math.random() * (R0 - radius);
          puff(CX + Math.cos(a) * d, CY + Math.sin(a) * d, 'rgba(90,90,90,.6)', 20, 1.2, 8);
        }
      }
      // Solo: de pan kantelt
      if (solo) {
        if (!tiltSaid && roundT > 2) { tiltSaid = true; banner('↗️ De pan kantelt! Blijf erin!', '#ffb703'); }
        if (Math.random() < dt * 0.6) tiltTarget = Math.random() * TAU;
        const da = Math.atan2(Math.sin(tiltTarget - tiltA), Math.cos(tiltTarget - tiltA));
        tiltA += clamp(da, -1, 1) * dt * 0.9;
        tiltMag = Math.min(820, 120 + roundT * 17);
      }
    }
    if (phase === 'play' || phase === 'settle' || phase === 'inter') physics(dt);
    if (phase === 'play') checkRound();
    else if (phase === 'settle' && phaseT >= SETTLE) {
      phase = 'inter'; phaseT = 0;
      if (round >= rounds) { phase = 'final'; }
    } else if (phase === 'inter' && phaseT >= INTER) {
      round++;
      startRound();
    } else if (phase === 'final' && phaseT >= FINAL) {
      finish();
    }

    // Bubbels in de boter
    if (radius > 50 && Math.random() < dt * 14 && bubbles.length < 40) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * (radius - 20);
      bubbles.push({ x: CX + Math.cos(a) * d, y: CY + Math.sin(a) * d, t: 0, max: 0.4 + Math.random() * 0.5, r: 3 + Math.random() * 6 });
    }
    for (let i = bubbles.length - 1; i >= 0; i--) { bubbles[i].t += dt; if (bubbles[i].t > bubbles[i].max) bubbles.splice(i, 1); }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.95; q.vy *= 0.95;
      if (q.life <= 0) parts.splice(i, 1);
    }
    banners.forEach((b) => (b.t += dt));
    while (banners.length && banners[0].t > 3) banners.shift();

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25;
      for (const p of humans) {
        const left = `Ronde ${Math.min(round, rounds)}/${rounds}`, right = `🏆 ${p.wins}`;
        const k = left + '|' + right;
        if (k !== p.hud) { p.hud = k; send(p.id, { t: 'hud', left, right }); }
      }
    }
  }

  function physics(dt) {
    const live = phase === 'play' || phase === 'settle';
    for (const p of players) {
      if (!p.alive) continue;
      if (p.fall) {
        p.fall += dt;
        p.fallRot += dt * 9;
        p.x += p.vx * dt * 0.6; p.y += p.vy * dt * 0.6;
        if (p.fall >= FALL_T) { p.alive = false; p.out = true; }
        continue;
      }
      let ax = 0, ay = 0;
      if (live) {
        if (p.cpu) { bot(p, dt); ax = p.ai.ax; ay = p.ai.ay; }
        else if (p.input) {
          ax = clamp(+p.input.x || 0, -1, 1); ay = clamp(+p.input.y || 0, -1, 1);
          const a = p.input.a ? 1 : 0;
          if (a && !p.prevA) humanDash(p); // reserve als press() niet komt
          p.prevA = a;
        }
        const m = Math.hypot(ax, ay);
        if (m < 0.12) { ax = ay = 0; } else if (m > 1) { ax /= m; ay /= m; }
      }
      p.vx += ax * ACC * dt; p.vy += ay * ACC * dt;
      if (tiltMag > 0 && live) { p.vx += Math.cos(tiltA) * tiltMag * dt; p.vy += Math.sin(tiltA) * tiltMag * dt; }
      const drag = Math.exp(-DRAG * dt);
      p.vx *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.dashT > 0) {
        p.dashT -= dt;
        if (Math.random() < 0.6) puff(p.x, p.y, p.color, 30, 0.35, 10);
      }
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 30) p.face = Math.atan2(p.vy, p.vx);
      // Uit de pan?
      if (live && Math.hypot(p.x - CX, p.y - CY) > radius) {
        p.fall = 0.0001;
        p.roundSurv = roundT;
        buzz(p, 320);
        for (let i = 0; i < 18; i++) puff(p.x, p.y, i % 3 ? '#fff8ec' : p.color, 220, 0.7, 7);
        banner(`💨 ${p.emoji} ${p.name} vliegt uit de pan!`, p.color);
      }
    }
    // Botsingen
    for (let i = 0; i < players.length; i++) {
      const a = players[i];
      if (!a.alive || a.fall) continue;
      for (let j = i + 1; j < players.length; j++) {
        const b = players[j];
        if (!b.alive || b.fall) continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= PR * 2) continue;
        if (d < 0.001) { dx = 1; dy = 0; d = 1; }
        const nx = dx / d, ny = dy / d;
        const ma = a.dashT > 0 ? 2.2 : 1, mb = b.dashT > 0 ? 2.2 : 1;
        const ia = 1 / ma, ib = 1 / mb;
        const over = PR * 2 - d;
        a.x -= nx * over * ia / (ia + ib); a.y -= ny * over * ia / (ia + ib);
        b.x += nx * over * ib / (ia + ib); b.y += ny * over * ib / (ia + ib);
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const j2 = (-(1 + 0.95) * rel) / (ia + ib) + 40; // stevige terugslag
          a.vx -= nx * j2 * ia; a.vy -= ny * j2 * ia;
          b.vx += nx * j2 * ib; b.vy += ny * j2 * ib;
          if (-rel > 250) {
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            for (let k = 0; k < 8; k++) puff(mx, my, k % 2 ? '#ffe066' : '#fff', 200, 0.35, 5);
            if (-rel > 450) { buzz(a, 80); buzz(b, 80); }
          }
        }
      }
    }
  }

  function checkRound() {
    const st = standing();
    let over = false;
    if (solo) {
      if (st.length === 0) { over = true; roundNote = `${players[0].emoji} ${players[0].name} overleefde ${roundT.toFixed(1)} s`; }
      else if (roundT >= SOLO_LIMIT) { over = true; roundWinner = st[0]; }
    } else if (st.length <= 1) {
      over = true;
      roundWinner = st[0] || null;
    } else if (roundT >= ROUND_CAP) {
      // Te lang: wie het dichtst bij het midden staat, wint
      over = true;
      roundWinner = st.reduce((b, p) => (Math.hypot(p.x - CX, p.y - CY) < Math.hypot(b.x - CX, b.y - CY) ? p : b));
    }
    if (!over) return;
    for (const p of players) {
      if (p.alive && !p.fall) p.roundSurv = roundT;
      p.surv += p.roundSurv;
    }
    if (roundWinner) {
      roundWinner.wins++;
      buzz(roundWinner, 300);
      for (let i = 0; i < 40; i++) puff(roundWinner.x, roundWinner.y, ['#ffb703', '#e63946', '#fff', '#2e9e5b'][i % 4], 320, 1.1, 7);
    } else if (!roundNote) roundNote = 'Iedereen eruit! Niemand wint.';
    phase = 'settle'; phaseT = 0;
    hudT = 0;
  }

  function ranking() {
    const order = [...players].sort((a, b) => b.wins - a.wins || b.surv - a.surv);
    let place = 0;
    return order.map((p, i) => {
      const prev = order[i - 1];
      if (!prev || prev.wins !== p.wins || Math.abs(prev.surv - p.surv) > 0.001) place = i + 1;
      return { p, place };
    });
  }

  function finish() {
    if (ended) return;
    ended = true;
    phase = 'done';
    const rk = ranking();
    const rondes = (n) => `${n} ${n === 1 ? 'ronde' : 'rondes'}`;
    const results = rk.map(({ p, place }) => ({
      id: p.id, place,
      value: solo ? `${rondes(p.wins)} · ${Math.round(p.surv)} s` : rondes(p.wins),
    }));
    const records = humans.map((p) => ({
      key: 'sumo:rondes', label: 'Pan-Sumo · meeste gewonnen rondes',
      id: p.id, value: p.wins, lower: false, display: rondes(p.wins),
    }));
    try { ctx.end({ results, records }); } catch (e) { console.error(e); }
  }

  // ---------- Tekenen ----------
  function drawPan(g) {
    // Fornuisgloed
    const heat = clamp((roundT - HEAT_AT + 4) / 10, 0, 1) * (phase === 'count' ? 0 : 1);
    const glow = g.createRadialGradient(CX, CY, R0 * 0.6, CX, CY, R0 + 170);
    glow.addColorStop(0, `rgba(251,133,0,${0.15 + heat * 0.35})`);
    glow.addColorStop(1, 'rgba(251,133,0,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(CX, CY, R0 + 170, 0, TAU); g.fill();
    // Schaduw
    g.fillStyle = 'rgba(0,0,0,.45)';
    g.beginPath(); g.ellipse(CX + 16, CY + 24, R0 + 32, R0 + 30, 0, 0, TAU); g.fill();
    // Steel
    g.save();
    g.translate(CX, CY);
    g.rotate(-0.12);
    g.fillStyle = 'rgba(0,0,0,.4)';
    g.beginPath(); g.roundRect(R0 + 4, -26, 400, 70, 32); g.fill();
    const sg = g.createLinearGradient(0, -34, 0, 34);
    sg.addColorStop(0, '#5a5e78'); sg.addColorStop(1, '#2b2d42');
    g.fillStyle = sg;
    g.beginPath(); g.roundRect(R0 - 10, -30, 230, 60, 20); g.fill();
    const wg = g.createLinearGradient(0, -38, 0, 38);
    wg.addColorStop(0, '#a8683a'); wg.addColorStop(1, '#6b3d1c');
    g.fillStyle = wg;
    g.beginPath(); g.roundRect(R0 + 190, -38, 210, 76, 36); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 4;
    for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(R0 + 225 + k * 34, -28); g.lineTo(R0 + 235 + k * 34, 28); g.stroke(); }
    g.fillStyle = '#1d1f30';
    g.beginPath(); g.arc(R0 + 368, 0, 11, 0, TAU); g.fill();
    g.restore();
    // Rand
    const rg = g.createLinearGradient(CX - R0, CY - R0, CX + R0, CY + R0);
    rg.addColorStop(0, '#6b7090'); rg.addColorStop(0.5, '#3a3d55'); rg.addColorStop(1, '#1d1f30');
    g.fillStyle = rg;
    g.beginPath(); g.arc(CX, CY, R0 + 30, 0, TAU); g.fill();
    g.fillStyle = '#181926';
    g.beginPath(); g.arc(CX, CY, R0 + 8, 0, TAU); g.fill();
    // Bakvlak
    const fg = g.createRadialGradient(CX - 90, CY - 110, 40, CX, CY, R0);
    fg.addColorStop(0, '#4a4e68'); fg.addColorStop(1, '#25273a');
    g.fillStyle = fg;
    g.beginPath(); g.arc(CX, CY, R0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.045)'; g.lineWidth = 3;
    for (let r = 60; r < R0; r += 46) { g.beginPath(); g.arc(CX, CY, r, 0, TAU); g.stroke(); }
    // Boter
    for (const s of specks) {
      const d = s.d;
      if (d > radius - s.r) continue;
      const wob = Math.sin(T * s.sp + s.ph);
      g.fillStyle = `rgba(255,214,90,${0.18 + 0.08 * wob})`;
      g.beginPath();
      g.ellipse(CX + Math.cos(s.a) * d, CY + Math.sin(s.a) * d, s.r * (1 + 0.15 * wob), s.r * 0.7, s.a, 0, TAU);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,248,236,.55)'; g.lineWidth = 2;
    for (const b of bubbles) {
      const f = b.t / b.max;
      g.globalAlpha = 1 - f;
      g.beginPath(); g.arc(b.x, b.y, b.r * (0.5 + f), 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;
    // Aangebrande rand
    if (radius < R0 - 0.5) {
      g.fillStyle = '#0c0806';
      g.beginPath(); g.arc(CX, CY, R0 + 1, 0, TAU); g.arc(CX, CY, radius, 0, TAU, true); g.fill();
      const pulse = 0.55 + 0.3 * Math.sin(T * 8);
      g.strokeStyle = `rgba(251,133,0,${pulse * 0.35})`; g.lineWidth = 26;
      g.beginPath(); g.arc(CX, CY, radius + 8, 0, TAU); g.stroke();
      g.strokeStyle = `rgba(255,183,3,${pulse})`; g.lineWidth = 7;
      g.beginPath(); g.arc(CX, CY, radius, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(230,57,70,.5)';
      for (let k = 0; k < 28; k++) {
        const a = k * 0.61 + 0.3, d = radius + 18 + ((k * 37) % Math.max(1, R0 - radius - 20));
        if (d > R0 - 6) continue;
        g.beginPath(); g.arc(CX + Math.cos(a) * d, CY + Math.sin(a) * d, 3 + (k % 3), 0, TAU); g.fill();
      }
    } else if (phase === 'play' && roundT > HEAT_AT - 3) {
      g.strokeStyle = `rgba(251,133,0,${0.4 + 0.4 * Math.sin(T * 14)})`; g.lineWidth = 8;
      g.beginPath(); g.arc(CX, CY, R0 - 4, 0, TAU); g.stroke();
    }
    // Kantelpijl (solo)
    if (tiltMag > 0 && (phase === 'play' || phase === 'settle')) {
      g.save();
      g.translate(CX, CY); g.rotate(tiltA);
      g.globalAlpha = 0.18 + 0.25 * (tiltMag / 820);
      g.fillStyle = '#ffb703';
      g.beginPath(); g.moveTo(-60, -22); g.lineTo(60, -22); g.lineTo(60, -50); g.lineTo(130, 0); g.lineTo(60, 50); g.lineTo(60, 22); g.lineTo(-60, 22); g.closePath(); g.fill();
      g.restore();
      g.globalAlpha = 1;
    }
  }

  function drawPlayer(g, p) {
    let s = 1, rot = 0, alpha = 1;
    if (p.fall) { const f = clamp(p.fall / FALL_T, 0, 1); s = 1 - f * 0.85; rot = p.fallRot; alpha = 1 - f * 0.7; }
    g.save();
    g.translate(p.x, p.y);
    g.globalAlpha = alpha;
    // Schaduw
    if (!p.fall) {
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.beginPath(); g.ellipse(5, 9, PR, PR * 0.9, 0, 0, TAU); g.fill();
    }
    g.scale(s, s);
    g.rotate(rot);
    // Dash-ring
    if (!p.fall && (phase === 'play' || phase === 'settle')) {
      if (p.dashCd <= 0) {
        g.strokeStyle = `rgba(255,183,3,${0.65 + 0.35 * Math.sin(T * 7 + p.idx)})`;
        g.lineWidth = 5;
        g.beginPath(); g.arc(0, 0, PR + 8, 0, TAU); g.stroke();
      } else {
        g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 5;
        g.beginPath(); g.arc(0, 0, PR + 8, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.dashCd / DASH_CD)); g.stroke();
      }
    }
    g.fillStyle = p.color;
    g.beginPath(); g.arc(0, 0, PR, 0, TAU); g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.beginPath(); g.arc(4, 5, PR - 5, 0, TAU); g.fill();
    g.fillStyle = p.color;
    g.beginPath(); g.arc(0, 0, PR - 6, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.3)';
    g.beginPath(); g.ellipse(-10, -14, 13, 8, -0.6, 0, TAU); g.fill();
    g.strokeStyle = p.dashT > 0 ? '#ffb703' : '#fff8ec'; g.lineWidth = 4;
    g.beginPath(); g.arc(0, 0, PR, 0, TAU); g.stroke();
    // Kijkrichting
    g.fillStyle = '#fff8ec';
    g.beginPath(); g.arc(Math.cos(p.face) * (PR - 2), Math.sin(p.face) * (PR - 2), 5, 0, TAU); g.fill();
    g.font = `38px ${EMOJI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(p.emoji, 0, 2);
    g.restore();
    // Naamlabel (rechtop)
    if (!p.fall) {
      g.save();
      g.font = `bold 22px ${TEXT_FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const name = fit(g, p.name, 180);
      const tw = g.measureText(name).width + 22;
      g.fillStyle = p.cpu ? 'rgba(29,31,48,.75)' : p.color;
      g.beginPath(); g.roundRect(p.x - tw / 2, p.y - PR - 46, tw, 30, 15); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#fff';
      g.fillText(name, p.x, p.y - PR - 30);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  function drawTop(g) {
    // Rondelabel
    g.fillStyle = 'rgba(29,31,48,.88)';
    g.beginPath(); g.roundRect(20, 16, 230, 60, 18); g.fill();
    g.fillStyle = '#ffb703';
    g.font = `bold 32px ${TITLE_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`Ronde ${Math.min(round, rounds)}/${rounds}`, 135, 47);
    // Spelers
    const order = [...players].sort((a, b) => b.wins - a.wins || a.idx - b.idx);
    const n = order.length;
    const w = Math.min(220, (W - 290 - 20) / n - 10);
    order.forEach((p, i) => {
      const x = 270 + i * (w + 10), y = 16;
      const outNow = !p.alive || p.fall;
      g.globalAlpha = outNow && phase !== 'count' ? 0.45 : 1;
      g.fillStyle = 'rgba(29,31,48,.88)';
      g.beginPath(); g.roundRect(x, y, w, 60, 18); g.fill();
      g.fillStyle = p.color;
      g.beginPath(); g.roundRect(x + 6, y + 6, 48, 48, 14); g.fill();
      g.font = `30px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.fillText(p.emoji, x + 30, y + 32);
      g.textAlign = 'left';
      g.font = `bold 20px ${TEXT_FONT}`;
      g.fillText(fit(g, p.name, w - 70), x + 62, y + 20);
      g.fillStyle = '#ffb703';
      g.font = `bold 24px ${TITLE_FONT}`;
      g.fillText(`🏆 ${p.wins}`, x + 62, y + 44);
      g.globalAlpha = 1;
    });
    // Tijd tot de pan heet wordt / solo-doel
    if (phase === 'play') {
      let txt = null;
      if (solo) txt = `⏱️ ${Math.max(0, SOLO_LIMIT - roundT).toFixed(0)} s`;
      else if (roundT < HEAT_AT) txt = `🔥 over ${Math.ceil(HEAT_AT - roundT)} s`;
      if (txt) {
        g.font = `bold 28px ${TITLE_FONT}`;
        g.textAlign = 'center';
        const tw = g.measureText(txt).width + 40;
        g.fillStyle = 'rgba(29,31,48,.8)';
        g.beginPath(); g.roundRect(W - 20 - tw, H - 74, tw, 54, 27); g.fill();
        g.fillStyle = '#fff8ec';
        g.fillText(txt, W - 20 - tw / 2, H - 46);
      }
    }
  }

  function drawCenterCard(g, title, sub, color) {
    g.font = `bold 72px ${TITLE_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = Math.max(g.measureText(title).width, 500) + 120;
    g.fillStyle = 'rgba(29,31,48,.9)';
    g.beginPath(); g.roundRect(W / 2 - tw / 2, CY - 110, tw, sub ? 220 : 160, 36); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.fillStyle = color;
    g.fillText(title, W / 2, CY - 40);
    if (sub) {
      g.font = `bold 36px ${TEXT_FONT}`;
      g.fillStyle = '#fff8ec';
      g.fillText(sub, W / 2, CY + 50);
    }
  }

  function drawOverlay(g) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (phase === 'count') {
      const c = Math.ceil(COUNT - phaseT);
      const f = c - (COUNT - phaseT);
      g.save();
      g.globalAlpha = clamp(1.3 - f, 0, 1);
      g.font = `bold ${200 + f * 80}px ${TITLE_FONT}`;
      g.lineWidth = 16; g.strokeStyle = '#c8553d';
      g.strokeText(String(c), CX, CY - 40);
      g.fillStyle = '#ffb703';
      g.fillText(String(c), CX, CY - 40);
      g.restore();
      // Uitleg in de eerste ronde
      if (round === 1) {
        const y = CY + 170;
        g.fillStyle = 'rgba(29,31,48,.92)';
        g.beginPath(); g.roundRect(W / 2 - 560, y - 80, 1120, 170, 32); g.fill();
        g.strokeStyle = '#ffb703'; g.lineWidth = 5; g.stroke();
        g.fillStyle = '#ffb703';
        g.font = `bold 46px ${TITLE_FONT}`;
        g.fillText('🕹️ Joystick = bewegen  ·  Ⓐ DASH = duwen', W / 2, y - 24);
        g.fillStyle = '#fff8ec';
        g.font = `bold 32px ${TEXT_FONT}`;
        g.fillText(solo ? 'De pan kantelt en krimpt: blijf er zo lang mogelijk in!' : 'Duw iedereen uit de pan. Wie het laatst blijft staan, wint de ronde!', W / 2, y + 38);
      } else {
        g.font = `bold 44px ${TITLE_FONT}`;
        g.fillStyle = '#fff8ec';
        g.fillText(`Ronde ${round} van ${rounds}`, CX, CY + 130);
      }
    } else if (phase === 'play' && phaseT < 0.8) {
      g.save();
      g.globalAlpha = clamp(1.2 - phaseT * 1.5, 0, 1);
      g.font = `bold ${220 + phaseT * 120}px ${TITLE_FONT}`;
      g.lineWidth = 16; g.strokeStyle = '#c8553d';
      g.strokeText('GO!', CX, CY - 40);
      g.fillStyle = '#2e9e5b';
      g.fillText('GO!', CX, CY - 40);
      g.restore();
    } else if (phase === 'inter' || (phase === 'final' && phaseT < 1.6)) {
      if (roundWinner) {
        drawCenterCard(g, `🏆 ${roundWinner.emoji} ${roundWinner.name}`, solo ? `overleeft ronde ${round}!` : `wint ronde ${round}!`, roundWinner.color);
      } else {
        drawCenterCard(g, solo ? '💨 Uit de pan!' : '🍳 Gelijkspel!', roundNote, '#ffb703');
      }
    } else if (phase === 'final' || phase === 'done') {
      const rk = ranking();
      const h = 130 + Math.min(rk.length, 8) * 62;
      const y0 = CY - h / 2;
      g.fillStyle = 'rgba(29,31,48,.94)';
      g.beginPath(); g.roundRect(W / 2 - 420, y0, 840, h, 36); g.fill();
      g.strokeStyle = '#ffb703'; g.lineWidth = 6; g.stroke();
      g.fillStyle = '#ffb703';
      g.font = `bold 60px ${TITLE_FONT}`;
      g.fillText('🍳 Eindstand', W / 2, y0 + 62);
      rk.slice(0, 8).forEach(({ p, place }, i) => {
        const y = y0 + 140 + i * 62;
        g.textAlign = 'left';
        g.fillStyle = place === 1 ? '#ffb703' : '#fff8ec';
        g.font = `bold 38px ${TITLE_FONT}`;
        g.fillText(`${place}.`, W / 2 - 370, y);
        g.font = `34px ${EMOJI_FONT}`;
        g.fillText(p.emoji, W / 2 - 300, y);
        g.font = `bold 34px ${TEXT_FONT}`;
        g.fillStyle = p.color;
        g.fillText(fit(g, p.name, 360), W / 2 - 240, y);
        g.textAlign = 'right';
        g.fillStyle = '#fff8ec';
        g.fillText(`🏆 ${p.wins}`, W / 2 + 370, y);
        g.textAlign = 'center';
      });
    }
    // Meldingen
    banners.forEach((b, i) => {
      const a = b.t < 0.3 ? b.t / 0.3 : b.t > 2.6 ? (3 - b.t) / 0.4 : 1;
      g.globalAlpha = clamp(a, 0, 1);
      g.font = `bold 40px ${TITLE_FONT}`;
      const tw = g.measureText(b.text).width + 60;
      const y = 130 + i * 70;
      g.fillStyle = 'rgba(29,31,48,.88)';
      g.beginPath(); g.roundRect(W / 2 - tw / 2, y - 30, tw, 60, 30); g.fill();
      g.fillStyle = b.color;
      g.fillText(b.text, W / 2, y + 2);
      g.globalAlpha = 1;
    });
  }

  function draw(g, view) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#13141d';
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(view.s, 0, 0, view.s, view.ox, view.oy);
    g.save();
    g.beginPath(); g.rect(0, 0, W, H); g.clip();
    // Fornuisplaat met tegeltjes
    g.fillStyle = '#1d1f2b';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 2;
    for (let x = 0; x <= W; x += 120) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += 120) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    drawPan(g);
    // Vallende spelers eerst, dan de rest van boven naar onder
    const vis = players.filter((p) => p.alive);
    vis.sort((a, b) => (b.fall ? 1 : 0) - (a.fall ? 1 : 0) || a.y - b.y).forEach((p) => drawPlayer(g, p));
    for (const q of parts) {
      g.globalAlpha = Math.max(0, q.life / q.max);
      g.fillStyle = q.color;
      g.beginPath(); g.arc(q.x, q.y, q.r, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    drawTop(g);
    drawOverlay(g);
    g.restore();
  }

  function update(dt) {
    if (destroyed || ended) return;
    dt = clamp(+dt || 0, 0, 0.1);
    acc = Math.min(acc + dt, 0.25);
    while (acc >= DT && !ended) { step(DT); acc -= DT; }
  }

  function press(id, key) {
    if (key !== 'a') return;
    const p = players.find((q) => q.id === id);
    if (p && !p.cpu) humanDash(p);
  }

  function destroy() {
    destroyed = true;
    parts.length = 0; banners.length = 0; bubbles.length = 0;
  }

  startRound();
  return { update, draw, press, destroy };
}
