// Tekenen op het canvas: de bokaal, visjes, visvoer, kwallen, zee-egels en het kantoorgerief.
import { R, COLORS, FOOD_N, FOOD_COLS, food, PLANTS, URCHINS, JELLIES, FLOATERS, hash } from './world.js?v=2';

export function drawBowl(ctx, v, t) {
  const g = ctx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
  g.addColorStop(0, '#2b9bc9'); g.addColorStop(0.6, '#167aa8'); g.addColorStop(1, '#0c4f7a');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.clip();
  // kiezeltjes op de bodem: geven gevoel van beweging
  const C = 130, x0 = Math.floor(v.l / C), x1 = Math.ceil(v.r / C), y0 = Math.floor(v.t / C), y1 = Math.ceil(v.b / C);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const h = hash(cx, cy, 5);
    if (h > 0.6) continue;
    const px = (cx + hash(cx, cy, 6)) * C, py = (cy + hash(cx, cy, 7)) * C, s = 4 + hash(cx, cy, 8) * 9;
    ctx.fillStyle = h < 0.2 ? 'rgba(255,255,255,.07)' : h < 0.4 ? 'rgba(4,40,70,.16)' : 'rgba(255,230,180,.07)';
    ctx.beginPath(); ctx.ellipse(px, py, s, s * 0.7, h * 6, 0, Math.PI * 2); ctx.fill();
  }
  // zachte lichtstralen
  const s = t / 1000;
  ctx.fillStyle = 'rgba(255,255,255,.035)';
  for (let i = 0; i < 5; i++) {
    const x = -R + ((i * 640 + s * 18) % (2 * R + 600)) - 300;
    ctx.beginPath(); ctx.moveTo(x, -R); ctx.lineTo(x + 180, -R); ctx.lineTo(x + 520, R); ctx.lineTo(x + 300, R); ctx.fill();
  }
  // waterplanten langs het glas
  ctx.lineCap = 'round';
  for (const p of PLANTS) {
    if (p.x < v.l - 150 || p.x > v.r + 150 || p.y < v.t - 150 || p.y > v.b + 150) continue;
    const ang = Math.atan2(-p.y, -p.x);
    for (let k = 0; k < p.n; k++) {
      const sway = Math.sin(s * 1.1 + p.ph + k) * 14, len = p.h * (0.7 + k * 0.18);
      const bx = p.x + Math.cos(ang + 1.57) * (k - 1) * 10, by = p.y + Math.sin(ang + 1.57) * (k - 1) * 10;
      const ex = bx + Math.cos(ang) * len + Math.cos(ang + 1.57) * sway, ey = by + Math.sin(ang) * len + Math.sin(ang + 1.57) * sway;
      ctx.strokeStyle = p.hue < 0.5 ? '#2f9e5b' : p.hue < 0.8 ? '#4fb06a' : '#1f7a55';
      ctx.lineWidth = 8 - k;
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + Math.cos(ang) * len * 0.5 - Math.cos(ang + 1.57) * sway, by + Math.sin(ang) * len * 0.5 - Math.sin(ang + 1.57) * sway, ex, ey);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawRim(ctx) {
  ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(190,235,255,.35)';
  ctx.beginPath(); ctx.arc(0, 0, R + 8, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.arc(0, 0, R - 14, -2.5, -1.4); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.22)';
  ctx.beginPath(); ctx.arc(0, 0, R - 30, 0.4, 0.9); ctx.stroke();
}

const inView = (v, x, y, pad) => x > v.l - pad && x < v.r + pad && y > v.t - pad && y < v.b + pad;

export function drawFood(ctx, v) {
  for (let i = 0; i < FOOD_N; i++) {
    const x = food.x[i], y = food.y[i];
    if (!inView(v, x, y, 10)) continue;
    ctx.fillStyle = FOOD_COLS[food.col[i]];
    ctx.save(); ctx.translate(x, y); ctx.rotate(food.rot[i]);
    ctx.beginPath(); ctx.roundRect(-5, -3.5, 10, 7, 2.5); ctx.fill();
    ctx.restore();
  }
}

export function drawDrops(ctx, v, drops, t) {
  for (const d of drops.values()) {
    if (!inView(v, d.x, d.y, 20)) continue;
    const r = 4 + Math.sqrt(d.m) * 2.2;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(d.x, d.y + Math.sin(t / 400 + d.x) * 1.5, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.arc(d.x - r * 0.3, d.y - r * 0.3, r * 0.35, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawUrchins(ctx, v, t, warn) {
  for (const u of URCHINS) {
    if (!inView(v, u.x, u.y, 80)) continue;
    ctx.save(); ctx.translate(u.x, u.y); ctx.rotate(u.rot + Math.sin(t / 1500 + u.rot) * 0.05);
    ctx.strokeStyle = warn ? '#ff4d6d' : '#3c1f57'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
    for (let k = 0; k < 22; k++) {
      const a = (k / 22) * Math.PI * 2, l = u.r * (1.25 + (k % 2) * 0.35);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * u.r * 0.5, Math.sin(a) * u.r * 0.5); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); ctx.stroke();
    }
    ctx.fillStyle = '#5b2a86'; ctx.beginPath(); ctx.arc(0, 0, u.r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.arc(-u.r * 0.25, -u.r * 0.25, u.r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

export function drawJellies(ctx, v, t, warn) {
  const s = t / 1000;
  for (const j of JELLIES) {
    if (!inView(v, j.x, j.y, 120)) continue;
    const pulse = 1 + Math.sin(s * 2.4 + j.ph) * 0.08;
    ctx.save(); ctx.translate(j.x, j.y);
    ctx.strokeStyle = warn ? 'rgba(255,90,120,.7)' : 'rgba(255,190,230,.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const x = (k - 2.5) * j.r * 0.28;
      ctx.beginPath(); ctx.moveTo(x, 0);
      for (let q = 1; q <= 4; q++) ctx.lineTo(x + Math.sin(s * 3 + k + q) * 6, q * j.r * 0.38);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(0, -j.r * 0.3, 2, 0, 0, j.r * pulse);
    g.addColorStop(0, 'rgba(255,220,245,.95)'); g.addColorStop(1, warn ? 'rgba(255,80,130,.6)' : 'rgba(240,120,200,.5)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, j.r * pulse, j.r * 0.75 / pulse, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

/* ---------- Kantoorgerief ---------- */
// Het Software Buro-logo op de schermen van monitors en laptops.
const logo = new Image();
logo.src = new URL('logo.png?v=1', import.meta.url).href;
function screenLogo(ctx, x, y, w, h) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e3ecf8');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
  if (logo.complete && logo.naturalWidth) {
    const pad = Math.min(w, h) * 0.12, aw = w - pad * 2, ah = h - pad * 2;
    const s = Math.min(aw / logo.naturalWidth, ah / logo.naturalHeight);
    const lw = logo.naturalWidth * s, lh = logo.naturalHeight * s;
    ctx.drawImage(logo, x + (w - lw) / 2, y + (h - lh) / 2, lw, lh);
  }
  // glans op het glas
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.moveTo(x + 3, y + 3); ctx.lineTo(x + w * 0.28, y + 3); ctx.lineTo(x + w * 0.1, y + h - 3); ctx.lineTo(x + 3, y + h - 3); ctx.fill();
}
export function drawFloaters(ctx, v) {
  for (const f of FLOATERS) {
    if (!inView(v, f.x, f.y, 90)) continue;
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
    ctx.globalAlpha = 0.95;
    if (f.kind === 'laptop') laptop(ctx, f);
    else if (f.kind === 'monitor') monitor(ctx, f);
    else if (f.kind === 'keyboard') keyboard(ctx, f);
    else mouse(ctx, f);
    ctx.restore();
  }
}
function laptop(ctx, f) {
  const w = f.w, h = f.h;
  // scherm (open, bovenaan) en onderkant met toetsen
  ctx.fillStyle = f.col < 0.5 ? '#c9ced6' : '#3a3f4b';
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h * 0.55, 6); ctx.fill();
  screenLogo(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h * 0.55 - 7);
  ctx.fillStyle = f.col < 0.5 ? '#b3b9c3' : '#2c313b';
  ctx.beginPath(); ctx.roundRect(-w / 2 - 3, -h / 2 + h * 0.57, w + 6, h * 0.43, 6); ctx.fill();
  ctx.fillStyle = f.col < 0.5 ? '#8f96a3' : '#1b1f27';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) ctx.fillRect(-w / 2 + 6 + c * (w - 12) / 9, -h / 2 + h * 0.62 + r * 6, (w - 12) / 9 - 2, 4);
  ctx.fillRect(-w * 0.13, h / 2 - 9, w * 0.26, 6);
}
function monitor(ctx, f) {
  const w = f.w, h = f.h;
  ctx.fillStyle = '#23262e';
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h * 0.82, 6); ctx.fill();
  screenLogo(ctx, -w / 2 + 5, -h / 2 + 5, w - 10, h * 0.82 - 10);
  ctx.fillStyle = '#23262e';
  ctx.fillRect(-5, h * 0.32, 10, h * 0.1);
  ctx.beginPath(); ctx.roundRect(-w * 0.2, h * 0.41, w * 0.4, 7, 3); ctx.fill();
}
function keyboard(ctx, f) {
  const w = f.w, h = f.h;
  ctx.fillStyle = f.col < 0.5 ? '#e9ecf1' : '#2d3039';
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 6); ctx.fill();
  ctx.fillStyle = f.col < 0.5 ? '#c3c9d3' : '#4a4f5c';
  const kw = (w - 10) / 12;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 12; c++) ctx.fillRect(-w / 2 + 5 + c * kw + (r % 2) * 2, -h / 2 + 5 + r * ((h - 10) / 4), kw - 2, (h - 10) / 4 - 2);
  ctx.fillRect(-w * 0.25, -h / 2 + 5 + 3 * ((h - 10) / 4), w * 0.5, (h - 10) / 4 - 2);
}
function mouse(ctx, f) {
  const w = f.w, h = f.h;
  // het snoer
  ctx.strokeStyle = 'rgba(40,40,50,.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.bezierCurveTo(8, -h, -10, -h * 1.3, 4, -h * 1.7); ctx.stroke();
  ctx.fillStyle = f.col < 0.5 ? '#f1f3f6' : '#2b2e36';
  ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = f.col < 0.5 ? '#b7bec9' : '#555b68'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, -h * 0.08); ctx.stroke();
  ctx.fillStyle = '#ff5d8f'; ctx.beginPath(); ctx.roundRect(-2, -h * 0.32, 4, 7, 2); ctx.fill();
}

/* ---------- Vis ---------- */
// r: botsstraal. Het lijf is iets langer dan breed; de staart steekt er achteraan uit.
export function drawFish(ctx, x, y, r, hx, hy, ci, t, seed, speed, alpha = 1) {
  const [body, dark, light] = COLORS[ci % COLORS.length];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(hy, hx));
  if (hx < 0) ctx.scale(1, -1);
  const wig = Math.sin(t * (0.008 + Math.min(speed, 300) * 0.00004) + seed) * (0.18 + Math.min(speed, 300) / 900);
  // staart
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, 0);
  ctx.lineTo(-r * 1.6, -r * 0.62 + wig * r);
  ctx.quadraticCurveTo(-r * 1.32, wig * r * 0.5, -r * 1.6, r * 0.62 + wig * r);
  ctx.closePath(); ctx.fill();
  // rugvin
  ctx.beginPath();
  ctx.moveTo(-r * 0.45, -r * 0.66);
  ctx.quadraticCurveTo(-r * 0.05, -r * 1.2, r * 0.38, -r * 0.7);
  ctx.closePath(); ctx.fill();
  // lijf
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.06, r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.06); ctx.strokeStyle = dark; ctx.stroke();
  // buik
  ctx.fillStyle = light; ctx.globalAlpha = alpha * 0.55;
  ctx.beginPath(); ctx.ellipse(r * 0.1, r * 0.34, r * 0.7, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = alpha;
  // zijvin
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.ellipse(-r * 0.05, r * 0.2, r * 0.32, r * 0.14, 0.5 + wig, 0, Math.PI * 2); ctx.fill();
  // oog
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(r * 0.5, -r * 0.2, r * 0.23, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1b1b2f';
  ctx.beginPath(); ctx.arc(r * 0.58, -r * 0.2, r * 0.12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(r * 0.62, -r * 0.25, r * 0.04, 0, Math.PI * 2); ctx.fill();
  // mondje
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, r * 0.06); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(r * 0.86, r * 0.16, r * 0.12, 0.2, 1.6); ctx.stroke();
  ctx.restore();
}

export function drawLabel(ctx, text, x, y, size, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 ${size}px Fredoka, Nunito, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.22; ctx.strokeStyle = 'rgba(6,30,50,.75)'; ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#fff'; ctx.fillText(text, x, y);
  ctx.restore();
}
