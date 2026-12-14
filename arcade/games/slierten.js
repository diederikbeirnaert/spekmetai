// Spekslierten: stuur je spekreep, laat een spoor achter en crash niet. Wie het langst blijft leven, scoort.
const W = 1920, H = 1080;
const TOP = 84; // HUD-strook bovenaan
const WALL = 10;
const X0 = WALL, X1 = W - WALL, Y0 = TOP + WALL, Y1 = H - WALL;
const CELL = 5, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL);
const DT = 1 / 120;
const SPEED = 200, TURN = 3.2, TR = 5; // snelheid, draaisnelheid, halve spoorbreedte
const TURBO_T = 0.7, TURBO_MUL = 1.75, TURBO_CD = 3;
const GAP_T = 0.22;
const SELF_IGNORE = 0.35;
const COUNT = 3, GRACE = 1.0;
const FAST_AT = 40, ROUND_CAP = 120;
const SETTLE = 1.2, INTER = 2.8, FINAL = 3.4;
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TITLE_FONT = 'Fredoka, Nunito, sans-serif';
const TEXT_FONT = 'Nunito, sans-serif';

// CPU per moeilijkheid
const REACT = [0.16, 0.09, 0.04];
const LOOKAHEAD = [170, 300, 480];
const NOISE = [70, 28, 6];
const STEERS = [-1, -0.6, -0.25, 0, 0.25, 0.6, 1];
const W_RAY = 7; // halve breedte van een CPU-voelstraal

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;

function fit(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
// Kleur mengen met wit (t > 0) of zwart (t < 0)
function shade(hex, t) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return t > 0 ? '#fff3e0' : '#3a1f14';
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(t > 0 ? v + (255 - v) * t : v * (1 + t)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export default {
  id: 'slierten',
  title: 'Spekslierten',
  emoji: '🥓',
  blurb: 'Stuur je spekreep en laat een spoor achter. Raak niets, en overleef de rest!',
  minPlayers: 1,
  maxPlayers: 8,
  cpuFill: 4,
  controls: 'race',
  buttons: { a: 'TURBO', b: null, c: null },
  options: [
    { key: 'rounds', label: 'Rondes', choices: [{ value: 5, label: '5' }, { value: 3, label: '3' }, { value: 8, label: '8' }] },
  ],
  create(ctx) {
    return createSlierten(ctx);
  },
};

function createSlierten(ctx) {
  const rounds = [3, 5, 8].includes(+ctx.options?.rounds) ? +ctx.options.rounds : 5;
  const diff = clamp(Math.round(+ctx.difficulty || 0), 0, 2);
  const send = (id, data) => { try { ctx.send?.(id, data); } catch (e) { /* gsm weg */ } };
  const solo = ctx.players.length === 1;

  const occ = new Uint8Array(GW * GH); // 0 = vrij, anders spelerindex + 1
  const stamp = new Float32Array(GW * GH); // wanneer de cel geverfd werd

  const players = ctx.players.map((p, i) => ({
    id: p.id, name: String(p.name ?? 'Chef'), emoji: p.emoji || '🥓', color: p.color || '#c8553d',
    cpu: !!p.cpu, input: p.input || null, idx: i,
    light: shade(p.color || '#c8553d', 0.55), dark: shade(p.color || '#c8553d', -0.45),
    x: 0, y: 0, a: 0, alive: true, deadAt: 0,
    turboT: 0, turboCd: 0, gapIn: 0, gapT: 0,
    segs: [], seg: null, lx: 0, ly: 0,
    points: 0, survived: 0, prevA: 0, hud: '',
    ai: { t: 0, steer: 0 },
  }));
  const humans = players.filter((p) => !p.cpu);

  const parts = [];
  const pops = [];
  const banners = [];

  let phase = 'count'; // count | play | settle | inter | final | done
  let phaseT = 0;
  let round = 1;
  let roundT = 0; // tijd sinds GO
  let T = 0;
  let fastSaid = false;
  let roundWinner = null;
  let roundNote = '';
  let acc = 0;
  let ended = false;
  let destroyed = false;
  let hudT = 0;

  const banner = (text, color = '#ffb703') => { banners.push({ text, color, t: 0 }); if (banners.length > 3) banners.shift(); };
  const buzz = (p, ms) => { if (!p.cpu) send(p.id, { t: 'buzz', ms }); };
  const alive = () => players.filter((p) => p.alive);
  const speedMul = () => (roundT > FAST_AT ? Math.min(1.6, 1 + (roundT - FAST_AT) * 0.012) : 1);
  const speedOf = (p) => SPEED * speedMul() * (p.turboT > 0 ? TURBO_MUL : 1);

  function puff(x, y, color, speed = 80, life = 0.5, r = 5) {
    if (parts.length > 600) return;
    const a = Math.random() * TAU, v = Math.random() * speed;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color, r });
  }

  function startRound() {
    occ.fill(0); stamp.fill(0);
    const placed = [];
    for (const p of players) {
      let x = W / 2, y = (Y0 + Y1) / 2;
      for (let t = 0; t < 200; t++) {
        x = X0 + 220 + Math.random() * (X1 - X0 - 440);
        y = Y0 + 180 + Math.random() * (Y1 - Y0 - 360);
        const minD = t < 150 ? 260 : 140;
        if (placed.every(([px, py]) => Math.hypot(px - x, py - y) > minD)) break;
      }
      placed.push([x, y]);
      // Ongeveer naar het midden kijken
      p.x = x; p.y = y;
      p.a = Math.atan2((Y0 + Y1) / 2 - y, W / 2 - x) + (Math.random() - 0.5) * 2;
      p.alive = true; p.deadAt = 0;
      p.turboT = 0; p.turboCd = 0;
      p.gapIn = GRACE + 1.5 + Math.random() * 1.5; p.gapT = 0;
      p.segs = []; p.seg = null;
      p.ai.t = 0; p.ai.steer = 0;
    }
    roundT = 0; fastSaid = false;
    roundWinner = null; roundNote = '';
    phase = 'count'; phaseT = 0;
    parts.length = 0; pops.length = 0;
  }

  // ---------- Raster ----------
  function paint(p) {
    const v = p.idx + 1;
    const gx0 = Math.max(0, Math.floor((p.x - TR) / CELL)), gx1 = Math.min(GW - 1, Math.floor((p.x + TR) / CELL));
    const gy0 = Math.max(0, Math.floor((p.y - TR) / CELL)), gy1 = Math.min(GH - 1, Math.floor((p.y + TR) / CELL));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const cx = (gx + 0.5) * CELL - p.x, cy = (gy + 0.5) * CELL - p.y;
        if (cx * cx + cy * cy > (TR + 1) * (TR + 1)) continue;
        const k = gy * GW + gx;
        if (!occ[k]) { occ[k] = v; stamp[k] = roundT; }
      }
    }
  }
  function blocked(p, x, y) {
    if (x < X0 || x > X1 || y < Y0 || y > Y1) return true;
    const k = Math.floor(y / CELL) * GW + Math.floor(x / CELL);
    const o = occ[k];
    if (!o) return false;
    if (o === p.idx + 1 && roundT - stamp[k] < SELF_IGNORE) return false;
    return true;
  }

  function turbo(p) {
    if (phase !== 'play' || !p.alive || p.turboCd > 0) return;
    p.turboT = TURBO_T; p.turboCd = TURBO_CD;
    for (let i = 0; i < 10; i++) puff(p.x, p.y, i % 2 ? '#ffb703' : p.light, 120, 0.4, 5);
  }

  // ---------- CPU ----------
  function freeDist(p, steer, L) {
    let x = p.x, y = p.y, a = p.a;
    const stepLen = 6;
    const turn = (steer * TURN * stepLen) / speedOf(p);
    const arc = 150;
    let d = 0;
    while (d < L) {
      if (d < arc) a += turn;
      const ca = Math.cos(a), sa = Math.sin(a);
      x += ca * stepLen; y += sa * stepLen; d += stepLen;
      // Straal met breedte: midden en beide zijkanten
      if (d > TR && (blocked(p, x, y) || blocked(p, x - sa * W_RAY, y + ca * W_RAY) || blocked(p, x + sa * W_RAY, y - ca * W_RAY))) return d;
    }
    return L;
  }
  function bot(p, dt) {
    const ai = p.ai;
    ai.t -= dt;
    if (ai.t > 0) return;
    ai.t = REACT[diff] * (0.7 + Math.random() * 0.6);
    const L = LOOKAHEAD[diff];
    let best = -Infinity, bestS = 0, straight = 0;
    for (const s of STEERS) {
      const d = freeDist(p, s, L);
      if (s === 0) straight = d;
      const score = d + Math.random() * NOISE[diff] + (s === ai.steer ? 12 : 0) - Math.abs(s) * 4;
      if (score > best) { best = score; bestS = s; }
    }
    ai.steer = bestS;
    if (p.turboCd <= 0 && straight >= L && bestS === 0 && Math.random() < [0.01, 0.05, 0.12][diff]) turbo(p);
  }

  // ---------- Spel ----------
  function kill(p, why) {
    p.alive = false;
    p.deadAt = roundT;
    p.survived += roundT;
    buzz(p, 350);
    for (let i = 0; i < 26; i++) puff(p.x, p.y, ['#fff8ec', p.color, '#ffb703', '#555'][i % 4], 260, 0.8, 6);
    const others = players.filter((o) => o.alive);
    for (const o of others) {
      o.points++;
      pops.push({ x: o.x, y: o.y - 40, text: '+1', color: '#2e9e5b', t: 0 });
    }
    if (!solo && others.length > 1) banner(`💥 ${p.emoji} ${p.name} ${why}`, p.color);
    hudT = 0;
  }

  function move(p, dt) {
    let steer = 0;
    if (p.cpu) { bot(p, dt); steer = p.ai.steer; }
    else if (p.input) {
      steer = clamp(+p.input.x || 0, -1, 1);
      if (Math.abs(steer) < 0.08) steer = 0;
      const a = p.input.a ? 1 : 0;
      if (a && !p.prevA) turbo(p); // reserve als press() niet komt
      p.prevA = a;
    }
    const v = speedOf(p);
    p.a += steer * TURN * dt * (p.turboT > 0 ? 0.85 : 1);
    p.x += Math.cos(p.a) * v * dt;
    p.y += Math.sin(p.a) * v * dt;
    if (p.turboT > 0) { p.turboT -= dt; if (Math.random() < 0.5) puff(p.x, p.y, '#ffb703', 30, 0.3, 4); }
    if (p.turboCd > 0) p.turboCd -= dt;
    const grace = roundT < GRACE;
    // Gaten in het spoor
    if (!grace) {
      if (p.gapT > 0) {
        p.gapT -= dt;
        if (p.gapT <= 0) { p.gapIn = 2 + Math.random(); p.seg = null; }
      } else {
        p.gapIn -= dt;
        if (p.gapIn <= 0) { p.gapT = GAP_T; endSeg(p); }
      }
    }
    // Botsing: drie voelsprieten vooraan
    const fx = Math.cos(p.a), fy = Math.sin(p.a);
    const hx = p.x + fx * (TR + 2), hy = p.y + fy * (TR + 2);
    const sx = -fy * (TR - 2.5), sy = fx * (TR - 2.5);
    const wall = hx < X0 || hx > X1 || hy < Y0 || hy > Y1;
    if (wall) { kill(p, 'knalt tegen de pan!'); return; }
    if (!grace && (blocked(p, hx, hy) || blocked(p, p.x + fx * TR + sx, p.y + fy * TR + sy) || blocked(p, p.x + fx * TR - sx, p.y + fy * TR - sy))) {
      kill(p, 'crasht in het spek!');
      return;
    }
    // Spoor verven en tekenen
    if (!grace && p.gapT <= 0) {
      paint(p);
      if (!p.seg) { p.seg = [p.x, p.y]; p.segs.push(p.seg); p.lx = p.x; p.ly = p.y; }
      else if ((p.x - p.lx) ** 2 + (p.y - p.ly) ** 2 > 36) { p.seg.push(p.x, p.y); p.lx = p.x; p.ly = p.y; }
    }
  }
  function endSeg(p) {
    if (p.seg) p.seg.push(p.x, p.y);
    p.seg = null;
  }

  function step(dt) {
    T += dt;
    phaseT += dt;
    if (phase === 'count') {
      if (phaseT >= COUNT) {
        phase = 'play'; phaseT = 0;
        humans.forEach((p) => send(p.id, { t: 'buzz', ms: 150 }));
      }
    } else if (phase === 'play') {
      roundT += dt;
      if (roundT > FAST_AT && !fastSaid) { fastSaid = true; banner('🔥 Het spek wordt krokant: sneller!', '#fb8500'); }
      // Willekeurige volgorde: niemand heeft voordeel bij een frontale botsing
      const order = players.filter((p) => p.alive);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const p of order) if (p.alive) move(p, dt);
      checkRound();
    } else if (phase === 'settle' && phaseT >= SETTLE) {
      phase = round >= rounds ? 'final' : 'inter';
      phaseT = 0;
    } else if (phase === 'inter' && phaseT >= INTER) {
      round++;
      startRound();
    } else if (phase === 'final' && phaseT >= FINAL) {
      finish();
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.95; q.vy *= 0.95;
      if (q.life <= 0) parts.splice(i, 1);
    }
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; pops[i].y -= 50 * dt; if (pops[i].t > 1) pops.splice(i, 1); }
    banners.forEach((b) => (b.t += dt));
    while (banners.length && banners[0].t > 3) banners.shift();

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25;
      for (const p of humans) {
        const left = `Ronde ${Math.min(round, rounds)}/${rounds}`, right = `${p.points} pt`;
        const k = left + '|' + right;
        if (k !== p.hud) { p.hud = k; send(p.id, { t: 'hud', left, right }); }
      }
    }
  }

  function checkRound() {
    const al = alive();
    let over = false;
    if (solo) {
      if (al.length === 0) {
        over = true;
        const p = players[0];
        const s = Math.floor(p.deadAt);
        p.points += s;
        roundNote = `${p.emoji} ${p.name} hield ${s} s vol: +${s} pt`;
      } else if (roundT >= ROUND_CAP) {
        over = true;
        const p = players[0];
        p.points += Math.floor(roundT); p.survived += roundT;
        roundWinner = p;
      }
    } else if (al.length <= 1) {
      over = true;
      roundWinner = al[0] || null;
      if (roundWinner) roundWinner.survived += roundT;
      else roundNote = 'Iedereen tegelijk gecrasht!';
    } else if (roundT >= ROUND_CAP) {
      over = true;
      for (const p of al) p.survived += roundT;
      roundNote = 'Tijd! Wie nog leeft, mag trots zijn.';
    }
    if (!over) return;
    if (roundWinner) {
      buzz(roundWinner, 300);
      for (let i = 0; i < 40; i++) puff(roundWinner.x, roundWinner.y, ['#ffb703', '#e63946', '#fff', '#2e9e5b'][i % 4], 320, 1.1, 7);
    }
    players.forEach(endSeg);
    phase = 'settle'; phaseT = 0;
    hudT = 0;
  }

  function ranking() {
    const order = [...players].sort((a, b) => b.points - a.points || b.survived - a.survived);
    let place = 0;
    return order.map((p, i) => {
      const prev = order[i - 1];
      if (!prev || prev.points !== p.points || Math.abs(prev.survived - p.survived) > 0.001) place = i + 1;
      return { p, place };
    });
  }

  function finish() {
    if (ended) return;
    ended = true;
    phase = 'done';
    const pt = (n) => `${n} ${n === 1 ? 'punt' : 'punten'}`;
    const results = ranking().map(({ p, place }) => ({ id: p.id, place, value: pt(p.points) }));
    const records = humans.map((p) => ({
      key: 'slierten:punten', label: 'Spekslierten · meeste punten',
      id: p.id, value: p.points, lower: false, display: pt(p.points),
    }));
    try { ctx.end({ results, records }); } catch (e) { console.error(e); }
  }

  // ---------- Tekenen ----------
  function trailPath(g, p) {
    g.beginPath();
    for (const s of p.segs) {
      if (s.length < 2) continue;
      g.moveTo(s[0], s[1]);
      for (let i = 2; i < s.length; i += 2) g.lineTo(s[i], s[i + 1]);
      if (s === p.seg) g.lineTo(p.x, p.y);
    }
  }
  function drawTrails(g) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const p of players) {
      if (!p.segs.length) continue;
      trailPath(g, p);
      g.strokeStyle = p.dark; g.lineWidth = TR * 2 + 3; g.stroke();
      g.strokeStyle = p.color; g.lineWidth = TR * 2 - 1; g.stroke();
      g.strokeStyle = p.light; g.lineWidth = 3; g.stroke(); // het vetrandje
    }
  }

  function drawHead(g, p) {
    g.save();
    g.translate(p.x, p.y);
    const dead = !p.alive;
    g.globalAlpha = dead ? 0.55 : 1;
    // Turbo-gloed
    if (p.turboT > 0) {
      g.fillStyle = 'rgba(255,183,3,.35)';
      g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.fill();
    }
    g.save();
    g.rotate(p.a);
    // Spekreepje als kop
    g.fillStyle = p.dark;
    g.beginPath(); g.roundRect(-16, -11, 32, 22, 8); g.fill();
    g.fillStyle = p.color;
    g.beginPath(); g.roundRect(-14, -9, 28, 18, 7); g.fill();
    g.fillStyle = p.light;
    g.fillRect(-12, -2, 24, 4);
    g.restore();
    g.font = `34px ${EMOJI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(dead ? '💥' : p.emoji, 0, 1);
    g.restore();
    // Naamlabel
    if (p.alive || phase === 'settle') {
      g.font = `bold 20px ${TEXT_FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const name = fit(g, p.name, 160);
      const tw = g.measureText(name).width + 20;
      const ny = p.y - 44 < TOP + 16 ? p.y + 44 : p.y - 44;
      g.globalAlpha = p.alive ? 0.95 : 0.5;
      g.fillStyle = p.cpu ? 'rgba(29,31,48,.8)' : p.color;
      g.beginPath(); g.roundRect(p.x - tw / 2, ny - 14, tw, 28, 14); g.fill();
      g.fillStyle = '#fff';
      g.fillText(name, p.x, ny + 1);
      g.globalAlpha = 1;
    }
  }

  function drawArena(g) {
    // Bakplaat
    const bg = g.createLinearGradient(0, TOP, 0, H);
    bg.addColorStop(0, '#2f3247'); bg.addColorStop(1, '#22243a');
    g.fillStyle = bg;
    g.fillRect(0, TOP, W, H - TOP);
    g.strokeStyle = 'rgba(255,255,255,.04)'; g.lineWidth = 2;
    for (let x = 60; x < W; x += 80) { g.beginPath(); g.moveTo(x, TOP); g.lineTo(x, H); g.stroke(); }
    for (let y = TOP + 60; y < H; y += 80) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // Boterplasjes
    g.fillStyle = 'rgba(255,214,90,.06)';
    [[300, 300, 140], [1500, 820, 180], [1100, 330, 110], [500, 880, 120]].forEach(([x, y, r]) => {
      g.beginPath(); g.ellipse(x, y, r, r * 0.7, 0.4, 0, TAU); g.fill();
    });
    // Panrand
    g.strokeStyle = '#fb8500'; g.lineWidth = WALL * 2;
    g.strokeRect(0, TOP, W, H - TOP);
    g.strokeStyle = 'rgba(255,248,236,.5)'; g.lineWidth = 3;
    g.strokeRect(WALL, TOP + WALL, W - WALL * 2, H - TOP - WALL * 2);
  }

  function drawTop(g) {
    g.fillStyle = '#1d1f30';
    g.fillRect(0, 0, W, TOP);
    g.fillStyle = '#fb8500';
    g.fillRect(0, TOP - 4, W, 4);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = '#ffb703';
    g.font = `bold 34px ${TITLE_FONT}`;
    g.fillText(`🥓 Ronde ${Math.min(round, rounds)}/${rounds}`, 145, TOP / 2);
    const order = [...players].sort((a, b) => b.points - a.points || a.idx - b.idx);
    const n = order.length;
    const w = Math.min(220, (W - 310) / n - 10);
    order.forEach((p, i) => {
      const x = 300 + i * (w + 10), y = 10;
      g.globalAlpha = p.alive || phase === 'count' ? 1 : 0.45;
      g.fillStyle = 'rgba(255,255,255,.08)';
      g.beginPath(); g.roundRect(x, y, w, TOP - 22, 16); g.fill();
      g.fillStyle = p.color;
      g.beginPath(); g.roundRect(x + 5, y + 5, 52, TOP - 32, 12); g.fill();
      g.font = `30px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.fillText(p.alive ? p.emoji : '💥', x + 31, y + (TOP - 22) / 2 + 1);
      g.textAlign = 'left';
      g.font = `bold 19px ${TEXT_FONT}`;
      g.fillText(fit(g, p.name, w - 72), x + 66, y + 18);
      g.fillStyle = '#ffb703';
      g.font = `bold 24px ${TITLE_FONT}`;
      g.fillText(`${p.points} pt`, x + 66, y + 44);
      g.globalAlpha = 1;
    });
  }

  function drawCard(g, title, sub, color) {
    const cy = (TOP + H) / 2;
    g.font = `bold 72px ${TITLE_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = Math.max(g.measureText(title).width, 560) + 120;
    g.fillStyle = 'rgba(29,31,48,.92)';
    g.beginPath(); g.roundRect(W / 2 - tw / 2, cy - 110, tw, sub ? 220 : 160, 36); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.fillStyle = color;
    g.fillText(title, W / 2, cy - 40);
    if (sub) {
      g.font = `bold 36px ${TEXT_FONT}`;
      g.fillStyle = '#fff8ec';
      g.fillText(sub, W / 2, cy + 50);
    }
  }

  function drawOverlay(g) {
    const cy = (TOP + H) / 2;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (phase === 'count') {
      // Richtingspijlen bij de start
      for (const p of players) {
        g.save();
        g.translate(p.x, p.y); g.rotate(p.a);
        g.globalAlpha = 0.6 + 0.4 * Math.sin(T * 8);
        g.fillStyle = p.color;
        g.beginPath(); g.moveTo(30, -14); g.lineTo(62, 0); g.lineTo(30, 14); g.closePath(); g.fill();
        g.restore();
      }
      g.globalAlpha = 1;
      const c = Math.ceil(COUNT - phaseT);
      const f = c - (COUNT - phaseT);
      g.save();
      g.globalAlpha = clamp(1.3 - f, 0, 1);
      g.font = `bold ${200 + f * 80}px ${TITLE_FONT}`;
      g.lineWidth = 16; g.strokeStyle = '#c8553d';
      g.strokeText(String(c), W / 2, cy - 60);
      g.fillStyle = '#ffb703';
      g.fillText(String(c), W / 2, cy - 60);
      g.restore();
      if (round === 1) {
        const y = cy + 190;
        g.fillStyle = 'rgba(29,31,48,.92)';
        g.beginPath(); g.roundRect(W / 2 - 600, y - 80, 1200, 170, 32); g.fill();
        g.strokeStyle = '#ffb703'; g.lineWidth = 5; g.stroke();
        g.fillStyle = '#ffb703';
        g.font = `bold 46px ${TITLE_FONT}`;
        g.fillText('↔️ Links/rechts = sturen  ·  Ⓐ TURBO = even sneller', W / 2, y - 24);
        g.fillStyle = '#fff8ec';
        g.font = `bold 32px ${TEXT_FONT}`;
        g.fillText(solo ? 'Raak geen spek of rand. Elke seconde overleven = 1 punt!' : 'Raak geen spek of rand. Crasht iemand? Wie nog leeft krijgt +1!', W / 2, y + 38);
      } else {
        g.font = `bold 44px ${TITLE_FONT}`;
        g.fillStyle = '#fff8ec';
        g.fillText(`Ronde ${round} van ${rounds}`, W / 2, cy + 110);
      }
    } else if (phase === 'play' && phaseT < 0.8) {
      g.save();
      g.globalAlpha = clamp(1.2 - phaseT * 1.5, 0, 1);
      g.font = `bold ${220 + phaseT * 120}px ${TITLE_FONT}`;
      g.lineWidth = 16; g.strokeStyle = '#c8553d';
      g.strokeText('GO!', W / 2, cy - 60);
      g.fillStyle = '#2e9e5b';
      g.fillText('GO!', W / 2, cy - 60);
      g.restore();
    } else if (phase === 'inter' || (phase === 'final' && phaseT < 1.6)) {
      if (roundWinner) drawCard(g, `🥓 ${roundWinner.emoji} ${roundWinner.name}`, solo ? `houdt het ${ROUND_CAP} s vol!` : `overleeft ronde ${round}!`, roundWinner.color);
      else drawCard(g, solo ? '💥 Gecrasht!' : '💥 Krak!', roundNote, '#ffb703');
    } else if (phase === 'final' || phase === 'done') {
      const rk = ranking();
      const h = 130 + Math.min(rk.length, 8) * 62;
      const y0 = cy - h / 2;
      g.fillStyle = 'rgba(29,31,48,.95)';
      g.beginPath(); g.roundRect(W / 2 - 420, y0, 840, h, 36); g.fill();
      g.strokeStyle = '#ffb703'; g.lineWidth = 6; g.stroke();
      g.fillStyle = '#ffb703';
      g.font = `bold 60px ${TITLE_FONT}`;
      g.fillText('🥓 Eindstand', W / 2, y0 + 62);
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
        g.fillText(`${p.points} pt`, W / 2 + 370, y);
        g.textAlign = 'center';
      });
    }
    banners.forEach((b, i) => {
      const a = b.t < 0.3 ? b.t / 0.3 : b.t > 2.6 ? (3 - b.t) / 0.4 : 1;
      g.globalAlpha = clamp(a, 0, 1);
      g.font = `bold 38px ${TITLE_FONT}`;
      const tw = g.measureText(b.text).width + 60;
      const y = H - 60 - i * 68;
      g.fillStyle = 'rgba(29,31,48,.88)';
      g.beginPath(); g.roundRect(W / 2 - tw / 2, y - 29, tw, 58, 29); g.fill();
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
    drawArena(g);
    drawTrails(g);
    for (const q of parts) {
      g.globalAlpha = Math.max(0, q.life / q.max);
      g.fillStyle = q.color;
      g.beginPath(); g.arc(q.x, q.y, q.r, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    players.filter((p) => !p.alive).forEach((p) => drawHead(g, p));
    players.filter((p) => p.alive).forEach((p) => drawHead(g, p));
    for (const q of pops) {
      g.globalAlpha = clamp(1.4 - q.t * 1.4, 0, 1);
      g.font = `bold 34px ${TITLE_FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 6; g.strokeStyle = '#1d1f30';
      g.strokeText(q.text, q.x, q.y);
      g.fillStyle = q.color;
      g.fillText(q.text, q.x, q.y);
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
    if (p && !p.cpu) turbo(p);
  }

  function destroy() {
    destroyed = true;
    parts.length = 0; pops.length = 0; banners.length = 0;
    players.forEach((p) => { p.segs = []; p.seg = null; });
  }

  startRound();
  return { update, draw, press, destroy };
}
