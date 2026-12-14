// Eiervangers: vang wat uit de lucht valt met je pan. Eieren en spek zijn goed, aangebrand brood en vuurwerk niet!
const W = 1920, H = 1080;
const GROUND = 1004; // bovenkant van het aanrecht
const BODY_Y = 962; // midden van een speler
const PAN_Y = 892; // hoogte van de pan
const PR = 42; // halve breedte van een speler
const CATCH = 70; // halve breedte van de pan
const XMIN = 60, XMAX = W - 60;
const DT = 1 / 120;
const VMAX = 760, DASH_V = 1750, DASH_T = 0.18, DASH_CD = 0.9;
const STUN = 1.0;
const COUNT = 3, FINAL = 3.6;
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TITLE_FONT = 'Fredoka, Nunito, sans-serif';
const TEXT_FONT = 'Nunito, sans-serif';

// Wat er valt: waarde, kans, valsnelheid
const TYPES = {
  ei: { v: 1, w: 60, vy: [290, 370], good: true },
  spek: { v: 2, w: 26, vy: [350, 430], good: true },
  goud: { v: 5, w: 4, vy: [640, 760], good: true },
  toast: { v: -3, w: 10, vy: [320, 420], good: false },
  knal: { v: -3, w: 5, vy: [340, 440], good: false },
};

// CPU per moeilijkheid
const REACT = [0.32, 0.18, 0.08];
const SPEED_MUL = [0.72, 0.86, 1];
const AIM_ERR = [55, 26, 8];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;

function fit(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
const clock = (s) => {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export default {
  id: 'vangers',
  title: 'Eiervangers',
  emoji: '🥚',
  blurb: 'Vang eieren en spek met je pan. Pas op voor aangebrand brood en vuurwerk!',
  minPlayers: 1,
  maxPlayers: 8,
  cpuFill: 4,
  controls: 'stick',
  buttons: { a: 'DASH', b: null, c: null },
  options: [
    { key: 'duration', label: 'Speeltijd', choices: [{ value: 60, label: '60 s' }, { value: 90, label: '90 s' }] },
  ],
  create(ctx) {
    return createVangers(ctx);
  },
};

function createVangers(ctx) {
  const duration = [60, 90].includes(+ctx.options?.duration) ? +ctx.options.duration : 60;
  const diff = clamp(Math.round(+ctx.difficulty || 0), 0, 2);
  const send = (id, data) => { try { ctx.send?.(id, data); } catch (e) { /* gsm weg */ } };
  const n = ctx.players.length;

  const players = ctx.players.map((p, i) => ({
    id: p.id, name: String(p.name ?? 'Chef'), emoji: p.emoji || '🍳', color: p.color || '#ffb703',
    cpu: !!p.cpu, input: p.input || null, idx: i,
    x: XMIN + ((i + 0.5) / n) * (XMAX - XMIN), vx: 0, face: 1,
    dashT: 0, dashCd: 0, stun: 0, flash: 0, wob: 0,
    score: 0, caught: 0, prevA: 0, hud: '',
    ai: { t: 0, tx: 0 },
  }));
  players.forEach((p) => (p.ai.tx = p.x));
  const humans = players.filter((p) => !p.cpu);

  const items = [];
  const parts = [];
  const pops = [];
  const splats = [];
  const banners = [];

  let phase = 'count'; // count | play | final | done
  let phaseT = 0;
  let T = 0; // speeltijd sinds GO
  let anim = 0;
  let spawnT = 0.6;
  let rainAt = 12 + Math.random() * 5, rainT = 0;
  let acc = 0;
  let ended = false;
  let destroyed = false;
  let hudT = 0;

  const banner = (text, color = '#ffb703') => { banners.push({ text, color, t: 0 }); if (banners.length > 3) banners.shift(); };
  const buzz = (p, ms) => { if (!p.cpu) send(p.id, { t: 'buzz', ms }); };
  const rand = (a, b) => a + Math.random() * (b - a);

  function puff(x, y, color, speed = 80, life = 0.5, r = 5, grav = 0) {
    if (parts.length > 600) return;
    const a = Math.random() * TAU, v = Math.random() * speed;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color, r, grav });
  }

  function pickType() {
    const prog = clamp(T / duration, 0, 1);
    const w = { ...Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, t.w])) };
    w.toast += prog * 6; w.knal += prog * 4; w.goud += prog * 2;
    let total = 0;
    for (const k in w) total += w[k];
    let r = Math.random() * total;
    for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return 'ei';
  }
  function spawn(type) {
    const t = TYPES[type];
    const prog = clamp(T / duration, 0, 1);
    items.push({
      type, x: rand(90, W - 90), y: -50, py: -50,
      vy: rand(t.vy[0], t.vy[1]) * (1 + prog * 0.25), vx: rand(-25, 25),
      rot: rand(0, TAU), vr: rand(-2.5, 2.5), age: 0,
    });
  }

  function dash(p, dir) {
    if (phase !== 'play' || p.stun > 0 || p.dashCd > 0) return;
    if (!dir) dir = Math.abs(p.vx) > 40 ? Math.sign(p.vx) : p.face;
    p.face = dir;
    p.vx = dir * DASH_V;
    p.dashT = DASH_T; p.dashCd = DASH_CD;
    for (let i = 0; i < 10; i++) puff(p.x - dir * PR, BODY_Y + rand(-20, 20), i % 2 ? '#fff8ec' : p.color, 120, 0.35, 6);
  }
  function humanDash(p) {
    const x = +(p.input?.x) || 0;
    dash(p, Math.abs(x) > 0.2 ? Math.sign(x) : 0);
  }

  // ---------- CPU ----------
  function bot(p, dt) {
    const ai = p.ai;
    ai.t -= dt;
    if (ai.t <= 0) {
      ai.t = REACT[diff] * rand(0.7, 1.3);
      const sp = VMAX * SPEED_MUL[diff];
      let best = null, bestScore = -Infinity;
      for (const it of items) {
        const ty = TYPES[it.type];
        if (!ty.good || it.y > PAN_Y) continue;
        const t = (PAN_Y - it.y) / it.vy;
        const lx = clamp(it.x + it.vx * t, XMIN, XMAX);
        const need = Math.abs(lx - p.x) - CATCH * 0.6;
        if (need > sp * t + (p.dashCd <= 0 && diff > 0 ? 160 : 0)) continue;
        // Slecht spul dat tegelijk op dezelfde plek valt? Dan niet.
        let risky = false;
        for (const b of items) {
          if (TYPES[b.type].good || b.y > PAN_Y) continue;
          const tb = (PAN_Y - b.y) / b.vy;
          if (Math.abs(tb - t) < 0.45 && Math.abs(b.x + b.vx * tb - lx) < CATCH + 30) { risky = true; break; }
        }
        if (risky) continue;
        // Anderen dichterbij? Iets minder interessant.
        let crowd = 0;
        for (const o of players) if (o !== p && Math.abs(o.x - lx) < Math.abs(p.x - lx) - 40) crowd += 0.35;
        const score = (ty.v * 10) / (t + 0.6) / (1 + crowd) - Math.max(0, need) * 0.004;
        if (score > bestScore) { bestScore = score; best = lx; }
      }
      ai.tx = best != null ? best + rand(-1, 1) * AIM_ERR[diff] : ai.tx;
      if (best == null && Math.random() < 0.3) ai.tx = clamp(p.x + rand(-250, 250), XMIN, XMAX);
      // Ontwijken
      for (const b of items) {
        if (TYPES[b.type].good || b.y > PAN_Y) continue;
        const tb = (PAN_Y - b.y) / b.vy;
        const bx = b.x + b.vx * tb;
        if (tb < 1.1 && Math.abs(bx - ai.tx) < CATCH + 40) {
          const side = p.x < bx ? -1 : 1;
          let nx = bx + side * (CATCH + 110);
          if (nx < XMIN || nx > XMAX) nx = bx - side * (CATCH + 110);
          ai.tx = clamp(nx, XMIN, XMAX);
        }
      }
      ai.tx = clamp(ai.tx, XMIN, XMAX);
      const far = ai.tx - p.x;
      if (diff > 0 && Math.abs(far) > 320 && p.dashCd <= 0 && Math.random() < (diff === 2 ? 0.8 : 0.35)) dash(p, Math.sign(far));
    }
    const far = ai.tx - p.x;
    return clamp(far / 70, -1, 1) * SPEED_MUL[diff];
  }

  // ---------- Spel ----------
  function catchItem(p, it) {
    const ty = TYPES[it.type];
    const before = p.score;
    p.score = Math.max(0, p.score + ty.v);
    const gain = p.score - before;
    if (ty.good) {
      p.caught++;
      p.wob = 1;
      pops.push({ x: it.x, y: PAN_Y - 50, text: `+${ty.v}`, color: it.type === 'goud' ? '#ffd23f' : '#2e9e5b', t: 0, big: it.type === 'goud' });
      const cols = it.type === 'goud' ? ['#ffd23f', '#fff', '#ffb703'] : it.type === 'spek' ? ['#c8553d', '#fff8ec'] : ['#fff8ec', '#ffb703'];
      for (let i = 0; i < (it.type === 'goud' ? 28 : 10); i++) puff(it.x, PAN_Y - 10, cols[i % cols.length], it.type === 'goud' ? 300 : 150, 0.5, 5, 400);
      if (it.type === 'goud') { buzz(p, 120); banner(`✨ ${p.emoji} ${p.name} vangt een gouden ei! +5`, '#ffd23f'); }
    } else {
      p.stun = STUN;
      p.flash = 0.4;
      p.vx *= 0.2;
      pops.push({ x: it.x, y: PAN_Y - 50, text: `−${Math.abs(ty.v)}`, color: '#e63946', t: 0, big: false });
      for (let i = 0; i < 18; i++) puff(it.x, PAN_Y - 10, ['#333', '#777', '#e63946', '#fb8500'][i % 4], 220, 0.6, 7, 0);
      buzz(p, 300);
      if (gain === 0 && before === 0) pops[pops.length - 1].text = '💫';
    }
  }

  function step(dt) {
    anim += dt;
    phaseT += dt;
    if (phase === 'count') {
      if (phaseT >= COUNT) {
        phase = 'play'; phaseT = 0;
        humans.forEach((p) => send(p.id, { t: 'buzz', ms: 150 }));
      }
    } else if (phase === 'play') {
      T += dt;
      // Spawnen
      const prog = clamp(T / duration, 0, 1);
      const crowd = 1 / (0.7 + 0.15 * n);
      spawnT -= dt;
      if (spawnT <= 0) {
        spawn(pickType());
        spawnT = (0.85 - 0.47 * prog) * crowd * rand(0.7, 1.3);
      }
      // Ei-regen
      if (rainT > 0) {
        rainT -= dt;
        if (Math.random() < dt * 14 * (0.6 + 0.1 * n)) spawn(Math.random() < 0.8 ? 'ei' : Math.random() < 0.85 ? 'spek' : 'goud');
      } else if (T >= rainAt && duration - T > 6) {
        rainT = 3.2;
        rainAt = T + rand(14, 20);
        banner('🥚 Ei-regen!', '#ffb703');
        humans.forEach((p) => send(p.id, { t: 'buzz', ms: 100 }));
      }
      if (T >= duration) {
        phase = 'final'; phaseT = 0;
        banner('⏰ Tijd! Pannen neer!', '#e63946');
        humans.forEach((p) => send(p.id, { t: 'buzz', ms: 400 }));
        hudT = 0;
      }
    } else if (phase === 'final' && phaseT >= FINAL) {
      finish();
    }
    const live = phase === 'play';

    // Spelers
    for (const p of players) {
      let ix = 0;
      if (live && p.stun <= 0) {
        if (p.cpu) ix = bot(p, dt);
        else if (p.input) {
          ix = clamp(+p.input.x || 0, -1, 1);
          if (Math.abs(ix) < 0.1) ix = 0;
          const a = p.input.a ? 1 : 0;
          if (a && !p.prevA) humanDash(p); // reserve als press() niet komt
          p.prevA = a;
        }
      }
      if (p.dashT > 0) {
        p.dashT -= dt;
        if (Math.random() < 0.7) puff(p.x, BODY_Y + rand(-25, 25), p.color, 30, 0.3, 8);
      } else if (p.stun > 0) {
        p.vx *= Math.exp(-8 * dt);
      } else {
        const target = ix * VMAX * (p.cpu ? 1 : 1);
        p.vx += (target - p.vx) * Math.min(1, dt * 12);
      }
      if (ix) p.face = Math.sign(ix);
      p.x += p.vx * dt;
      if (p.x < XMIN) { p.x = XMIN; p.vx = Math.abs(p.vx) * 0.4; }
      if (p.x > XMAX) { p.x = XMAX; p.vx = -Math.abs(p.vx) * 0.4; }
      if (p.stun > 0) p.stun -= dt;
      if (p.flash > 0) p.flash -= dt;
      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.wob > 0) p.wob = Math.max(0, p.wob - dt * 4);
    }
    // Elkaar opzij duwen
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i], b = players[j];
        let d = b.x - a.x;
        if (Math.abs(d) >= PR * 2) continue;
        const s = d >= 0 ? 1 : -1;
        const over = PR * 2 - Math.abs(d);
        a.x -= s * over / 2; b.x += s * over / 2;
        const rel = (b.vx - a.vx) * s;
        if (rel < 0) {
          const ma = a.dashT > 0 ? 2.5 : 1, mb = b.dashT > 0 ? 2.5 : 1;
          const imp = (-1.9 * rel) / (1 / ma + 1 / mb);
          a.vx -= s * imp / ma; b.vx += s * imp / mb;
          if (-rel > 600) {
            for (let k = 0; k < 8; k++) puff((a.x + b.x) / 2, BODY_Y - 10, k % 2 ? '#ffe066' : '#fff', 180, 0.35, 5);
            if (a.dashT > 0 && b.dashT <= 0) { b.stun = Math.max(b.stun, 0.25); buzz(b, 80); }
            if (b.dashT > 0 && a.dashT <= 0) { a.stun = Math.max(a.stun, 0.25); buzz(a, 80); }
          }
        }
        a.x = clamp(a.x, XMIN, XMAX); b.x = clamp(b.x, XMIN, XMAX);
      }
    }
    // Vallende spullen
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.py = it.y;
      it.age += dt;
      it.vy += 90 * dt;
      it.y += it.vy * dt;
      it.x = clamp(it.x + it.vx * dt, 40, W - 40);
      it.rot += it.vr * dt;
      if (it.type === 'goud' && Math.random() < 0.5) puff(it.x + rand(-20, 20), it.y + rand(-25, 25), '#ffd23f', 20, 0.4, 3);
      if (it.type === 'knal' && Math.random() < 0.6) puff(it.x + 14, it.y - 26, Math.random() < 0.5 ? '#ffb703' : '#e63946', 60, 0.25, 3);
      if (it.type === 'toast' && Math.random() < 0.25) puff(it.x, it.y - 30, 'rgba(90,90,90,.5)', 15, 0.7, 7);
      if (live && it.py < PAN_Y && it.y >= PAN_Y) {
        let who = null, bd = CATCH;
        for (const p of players) {
          const d = Math.abs(p.x - it.x);
          if (d < bd) { bd = d; who = p; }
        }
        if (who) { catchItem(who, it); items.splice(i, 1); continue; }
      }
      if (it.y > GROUND - 8) {
        if (it.type === 'ei' || it.type === 'goud') splats.push({ x: it.x, t: 0, gold: it.type === 'goud' });
        const col = it.type === 'knal' ? '#e63946' : it.type === 'toast' ? '#3a2414' : it.type === 'spek' ? '#c8553d' : '#fff8ec';
        for (let k = 0; k < 8; k++) puff(it.x, GROUND - 4, col, 120, 0.4, 5, 300);
        items.splice(i, 1);
      }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt; q.vy += q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.96;
      if (q.life <= 0) parts.splice(i, 1);
    }
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; pops[i].y -= 70 * dt; if (pops[i].t > 1.1) pops.splice(i, 1); }
    for (let i = splats.length - 1; i >= 0; i--) { splats[i].t += dt; if (splats[i].t > 2.5) splats.splice(i, 1); }
    banners.forEach((b) => (b.t += dt));
    while (banners.length && banners[0].t > 3) banners.shift();

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25;
      const left = clock(phase === 'count' ? duration : duration - T);
      for (const p of humans) {
        const right = `${p.score} 🥚`;
        const k = left + '|' + right;
        if (k !== p.hud) { p.hud = k; send(p.id, { t: 'hud', left, right }); }
      }
    }
  }

  function ranking() {
    const order = [...players].sort((a, b) => b.score - a.score || b.caught - a.caught);
    let place = 0;
    return order.map((p, i) => {
      const prev = order[i - 1];
      if (!prev || prev.score !== p.score || prev.caught !== p.caught) place = i + 1;
      return { p, place };
    });
  }

  function finish() {
    if (ended) return;
    ended = true;
    phase = 'done';
    const pt = (s) => `${s} ${s === 1 ? 'punt' : 'punten'}`;
    const results = ranking().map(({ p, place }) => ({ id: p.id, place, value: pt(p.score) }));
    const records = humans.map((p) => ({
      key: 'vangers:score:' + duration, label: 'Eiervangers (' + duration + ' s) · hoogste score',
      id: p.id, value: p.score, lower: false, display: pt(p.score),
    }));
    try { ctx.end({ results, records }); } catch (e) { console.error(e); }
  }

  // ---------- Tekenen ----------
  function eggPath(g, w, h) {
    g.beginPath();
    g.moveTo(0, -h);
    g.bezierCurveTo(w * 0.95, -h, w, h * 0.35, w, h * 0.3);
    g.bezierCurveTo(w, h * 0.85, w * 0.55, h, 0, h);
    g.bezierCurveTo(-w * 0.55, h, -w, h * 0.85, -w, h * 0.3);
    g.bezierCurveTo(-w, h * 0.35, -w * 0.95, -h, 0, -h);
    g.closePath();
  }
  function drawItem(g, it) {
    g.save();
    g.translate(it.x, it.y);
    if (it.type === 'goud') {
      const gl = g.createRadialGradient(0, 0, 5, 0, 0, 60);
      gl.addColorStop(0, 'rgba(255,210,63,.6)'); gl.addColorStop(1, 'rgba(255,210,63,0)');
      g.fillStyle = gl;
      g.beginPath(); g.arc(0, 0, 60, 0, TAU); g.fill();
      g.rotate(Math.sin(it.age * 6) * 0.3);
      const eg = g.createLinearGradient(-22, -30, 22, 30);
      eg.addColorStop(0, '#fff6c2'); eg.addColorStop(0.45, '#ffd23f'); eg.addColorStop(1, '#c98a00');
      g.fillStyle = eg;
      eggPath(g, 24, 31); g.fill();
      g.strokeStyle = '#8a5a00'; g.lineWidth = 3; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.beginPath(); g.ellipse(-8, -12, 6, 10, -0.4, 0, TAU); g.fill();
      g.rotate(-Math.sin(it.age * 6) * 0.3);
      g.font = `26px ${EMOJI_FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('✨', 30 * Math.cos(it.age * 5), -30 + 6 * Math.sin(it.age * 7));
    } else if (it.type === 'toast') {
      g.rotate(it.rot * 0.4);
      // Aangebrande boterham
      g.fillStyle = '#140b05';
      g.beginPath();
      g.moveTo(-30, 30); g.lineTo(-30, -12);
      g.bezierCurveTo(-42, -40, -10, -46, 0, -34);
      g.bezierCurveTo(10, -46, 42, -40, 30, -12);
      g.lineTo(30, 30); g.closePath(); g.fill();
      g.fillStyle = '#3b2414';
      g.beginPath();
      g.moveTo(-23, 24); g.lineTo(-23, -10);
      g.bezierCurveTo(-32, -32, -8, -36, 0, -26);
      g.bezierCurveTo(8, -36, 32, -32, 23, -10);
      g.lineTo(23, 24); g.closePath(); g.fill();
      g.fillStyle = '#0d0603';
      [[-8, -6, 7], [9, 6, 6], [-4, 14, 5], [12, -14, 4]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
      g.strokeStyle = '#e63946'; g.lineWidth = 4;
      g.beginPath(); g.arc(0, 0, 44, 0, TAU); g.stroke();
    } else {
      g.rotate(it.type === 'knal' ? Math.sin(it.age * 10) * 0.3 : it.rot * 0.3);
      if (it.type === 'knal') {
        g.strokeStyle = '#e63946'; g.lineWidth = 4;
        g.beginPath(); g.arc(0, 0, 40, 0, TAU); g.stroke();
      }
      g.font = `56px ${EMOJI_FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(it.type === 'ei' ? '🥚' : it.type === 'spek' ? '🥓' : '🧨', 0, 2);
    }
    g.restore();
  }

  function drawPlayer(g, p) {
    const x = p.x;
    const bob = p.stun > 0 ? 0 : Math.abs(Math.sin(anim * 12)) * Math.min(1, Math.abs(p.vx) / 300) * 6;
    g.save();
    // Schaduw
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.beginPath(); g.ellipse(x, GROUND + 6, PR, 9, 0, 0, TAU); g.fill();
    // Dash-klaar balkje
    g.fillStyle = 'rgba(29,31,48,.5)';
    g.beginPath(); g.roundRect(x - 34, GROUND + 50, 68, 8, 4); g.fill();
    g.fillStyle = p.dashCd <= 0 ? '#ffb703' : 'rgba(255,248,236,.6)';
    g.beginPath(); g.roundRect(x - 34, GROUND + 50, 68 * clamp(1 - p.dashCd / DASH_CD, 0, 1), 8, 4); g.fill();
    // Arm naar de pan
    const by = BODY_Y - bob;
    const py = PAN_Y - bob + p.wob * 8;
    g.strokeStyle = p.color; g.lineWidth = 10; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x + p.face * 26, by - 14); g.lineTo(x + p.face * 70, py + 6); g.stroke();
    // Lichaam
    g.fillStyle = p.flash > 0 ? '#e63946' : p.color;
    g.beginPath(); g.arc(x, by, PR - 2, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.28)';
    g.beginPath(); g.ellipse(x - 12, by - 16, 13, 8, -0.5, 0, TAU); g.fill();
    g.strokeStyle = '#fff8ec'; g.lineWidth = 4;
    g.beginPath(); g.arc(x, by, PR - 2, 0, TAU); g.stroke();
    g.font = `44px ${EMOJI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.globalAlpha = p.stun > 0 ? 0.6 : 1;
    g.fillText(p.emoji, x, by + 2);
    g.globalAlpha = 1;
    // Pan (zijaanzicht): steel naar de hand
    g.strokeStyle = '#3a3d55'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(x + p.face * 50, py + 4); g.lineTo(x + p.face * 84, py + 10); g.stroke();
    g.fillStyle = '#1d1f30';
    g.beginPath(); g.ellipse(x, py + 6, CATCH, 13, 0, 0, Math.PI); g.fill();
    g.fillStyle = '#4a4e68';
    g.beginPath(); g.ellipse(x, py, CATCH, 11, 0, 0, TAU); g.fill();
    g.fillStyle = '#25273a';
    g.beginPath(); g.ellipse(x, py + 1, CATCH - 8, 7, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,214,90,.35)';
    g.beginPath(); g.ellipse(x - 14, py + 1, 16, 3, 0, 0, TAU); g.fill();
    // Versuft
    if (p.stun > 0) {
      g.font = `30px ${EMOJI_FONT}`;
      for (let k = 0; k < 3; k++) {
        const a = anim * 5 + (k * TAU) / 3;
        g.fillText('💫', x + Math.cos(a) * 34, by - 56 + Math.sin(a) * 8);
      }
    }
    // Naam onderaan
    g.font = `bold 21px ${TEXT_FONT}`;
    const name = fit(g, p.name, 150);
    const tw = g.measureText(name).width + 20;
    g.fillStyle = p.cpu ? 'rgba(29,31,48,.8)' : p.color;
    g.beginPath(); g.roundRect(x - tw / 2, GROUND + 14, tw, 30, 15); g.fill();
    g.fillStyle = '#fff';
    g.fillText(name, x, GROUND + 30);
    g.restore();
  }

  function drawBackground(g) {
    // Keukenmuur met tegeltjes
    const wall = g.createLinearGradient(0, 0, 0, GROUND);
    wall.addColorStop(0, '#ffe9c7'); wall.addColorStop(1, '#ffd79a');
    g.fillStyle = wall;
    g.fillRect(0, 0, W, GROUND);
    g.strokeStyle = 'rgba(200,85,61,.12)'; g.lineWidth = 3;
    for (let x = 0; x <= W; x += 96) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, GROUND); g.stroke(); }
    for (let y = 0; y <= GROUND; y += 96) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // Raam met zon
    g.fillStyle = '#bfe6ff';
    g.beginPath(); g.roundRect(1420, 150, 360, 260, 24); g.fill();
    g.fillStyle = '#ffb703';
    g.beginPath(); g.arc(1660, 240, 46, 0, TAU); g.fill();
    g.strokeStyle = '#fff8ec'; g.lineWidth = 14;
    g.beginPath(); g.roundRect(1420, 150, 360, 260, 24); g.stroke();
    g.beginPath(); g.moveTo(1600, 150); g.lineTo(1600, 410); g.moveTo(1420, 280); g.lineTo(1780, 280); g.stroke();
    // Plankje met potjes
    g.fillStyle = '#a8683a';
    g.fillRect(140, 300, 420, 18);
    g.font = `60px ${EMOJI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.globalAlpha = 0.8;
    g.fillText('🫙', 210, 296); g.fillText('🧂', 330, 296); g.fillText('☕', 470, 296);
    g.globalAlpha = 1;
    // Aanrecht
    const ct = g.createLinearGradient(0, GROUND, 0, H);
    ct.addColorStop(0, '#a8683a'); ct.addColorStop(1, '#6b3d1c');
    g.fillStyle = ct;
    g.fillRect(0, GROUND, W, H - GROUND);
    g.fillStyle = '#c98552';
    g.fillRect(0, GROUND, W, 8);
    // Eiersplatten
    for (const s of splats) {
      g.globalAlpha = clamp(2.5 - s.t, 0, 1);
      g.fillStyle = '#fffdf6';
      g.beginPath(); g.ellipse(s.x, GROUND + 4, 46, 10, 0, 0, TAU); g.fill();
      g.fillStyle = s.gold ? '#ffd23f' : '#ffb703';
      g.beginPath(); g.ellipse(s.x + 6, GROUND + 2, 15, 7, 0, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }

  function drawTop(g) {
    // Klok in het midden
    const left = duration - (phase === 'count' ? 0 : T);
    const urgent = phase === 'play' && left <= 10;
    g.fillStyle = urgent && Math.sin(anim * 10) > 0 ? '#e63946' : 'rgba(29,31,48,.9)';
    g.beginPath(); g.roundRect(W / 2 - 110, 12, 220, 76, 24); g.fill();
    g.fillStyle = '#fff8ec';
    g.font = `bold 54px ${TITLE_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(clock(left), W / 2, 52);
    // Scores links en rechts van de klok
    const leader = Math.max(...players.map((p) => p.score));
    const half = Math.ceil(players.length / 2);
    const w = Math.min(230, (W / 2 - 140 - 20) / half - 10);
    players.forEach((p, i) => {
      const right = i >= half;
      const k = right ? i - half : half - 1 - i;
      const x = right ? W / 2 + 130 + k * (w + 10) : W / 2 - 130 - (k + 1) * (w + 10) + 10;
      const y = 16;
      g.fillStyle = 'rgba(29,31,48,.88)';
      g.beginPath(); g.roundRect(x, y, w, 66, 18); g.fill();
      g.fillStyle = p.color;
      g.beginPath(); g.roundRect(x + 6, y + 6, 54, 54, 14); g.fill();
      g.font = `32px ${EMOJI_FONT}`;
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.fillText(p.emoji, x + 33, y + 35);
      if (leader > 0 && p.score === leader) { g.font = `24px ${EMOJI_FONT}`; g.fillText('👑', x + 33, y + 4); }
      g.textAlign = 'left';
      g.font = `bold 19px ${TEXT_FONT}`;
      g.fillText(fit(g, p.name, w - 76), x + 68, y + 20);
      g.fillStyle = '#ffb703';
      g.font = `bold 30px ${TITLE_FONT}`;
      g.fillText(`${p.score}`, x + 68, y + 47);
    });
  }

  function drawOverlay(g) {
    const cy = 470;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (phase === 'count') {
      const c = Math.ceil(COUNT - phaseT);
      const f = c - (COUNT - phaseT);
      g.save();
      g.globalAlpha = clamp(1.3 - f, 0, 1);
      g.font = `bold ${200 + f * 80}px ${TITLE_FONT}`;
      g.lineWidth = 16; g.strokeStyle = '#c8553d';
      g.strokeText(String(c), W / 2, cy - 140);
      g.fillStyle = '#ffb703';
      g.fillText(String(c), W / 2, cy - 140);
      g.restore();
      const y = cy + 110;
      g.fillStyle = 'rgba(29,31,48,.92)';
      g.beginPath(); g.roundRect(W / 2 - 620, y - 90, 1240, 190, 32); g.fill();
      g.strokeStyle = '#ffb703'; g.lineWidth = 5; g.stroke();
      g.fillStyle = '#ffb703';
      g.font = `bold 46px ${TITLE_FONT}`;
      g.fillText('🕹️ Joystick = lopen  ·  Ⓐ DASH = zijsprong', W / 2, y - 34);
      g.fillStyle = '#fff8ec';
      g.font = `bold 32px ${TEXT_FONT}`;
      g.fillText('🥚 +1   🥓 +2   gouden ei +5', W / 2, y + 18);
      g.fillStyle = '#ffb4a2';
      g.fillText('Ontwijk aangebrand brood en 🧨: −3 en even versuft!', W / 2, y + 62);
    } else if (phase === 'play' && phaseT < 0.8) {
      g.save();
      g.globalAlpha = clamp(1.2 - phaseT * 1.5, 0, 1);
      g.font = `bold ${220 + phaseT * 120}px ${TITLE_FONT}`;
      g.lineWidth = 16; g.strokeStyle = '#c8553d';
      g.strokeText('GO!', W / 2, cy - 60);
      g.fillStyle = '#2e9e5b';
      g.fillText('GO!', W / 2, cy - 60);
      g.restore();
    } else if (phase === 'final' || phase === 'done') {
      const rk = ranking();
      const h = 130 + Math.min(rk.length, 8) * 62;
      const y0 = Math.max(110, cy - h / 2);
      g.fillStyle = 'rgba(29,31,48,.95)';
      g.beginPath(); g.roundRect(W / 2 - 420, y0, 840, h, 36); g.fill();
      g.strokeStyle = '#ffb703'; g.lineWidth = 6; g.stroke();
      g.fillStyle = '#ffb703';
      g.font = `bold 60px ${TITLE_FONT}`;
      g.fillText('🥚 Eindstand', W / 2, y0 + 62);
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
        g.fillText(`${p.score} 🥚`, W / 2 + 370, y);
        g.textAlign = 'center';
      });
    }
    banners.forEach((b, i) => {
      const a = b.t < 0.3 ? b.t / 0.3 : b.t > 2.6 ? (3 - b.t) / 0.4 : 1;
      g.globalAlpha = clamp(a, 0, 1);
      g.font = `bold ${b.text.startsWith('🥚') ? 64 : 40}px ${TITLE_FONT}`;
      const tw = g.measureText(b.text).width + 70;
      const hh = b.text.startsWith('🥚') ? 84 : 60;
      const y = 150 + i * 80;
      g.fillStyle = 'rgba(29,31,48,.88)';
      g.beginPath(); g.roundRect(W / 2 - tw / 2, y - hh / 2, tw, hh, hh / 2); g.fill();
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
    drawBackground(g);
    for (const it of items) drawItem(g, it);
    for (const p of players) drawPlayer(g, p);
    for (const q of parts) {
      g.globalAlpha = Math.max(0, q.life / q.max);
      g.fillStyle = q.color;
      g.beginPath(); g.arc(q.x, q.y, q.r, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    for (const q of pops) {
      g.globalAlpha = clamp(1.5 - q.t * 1.4, 0, 1);
      g.font = `bold ${q.big ? 64 : 46}px ${TITLE_FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = '#1d1f30';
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
    if (p && !p.cpu) humanDash(p);
  }

  function destroy() {
    destroyed = true;
    items.length = 0; parts.length = 0; pops.length = 0; splats.length = 0; banners.length = 0;
  }

  return { update, draw, press, destroy };
}
