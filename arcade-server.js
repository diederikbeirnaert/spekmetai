// SpekmetAI Arcade: een kleine WebSocket-relay tussen het grote scherm (host) en de gsm's (pads).
// Geen dependencies: de WebSocket-handshake en frames zijn hier met de hand geschreven.
// Werkt enkel met de lokale server (`node server.js`), niet op GitHub Pages.
//
// Protocol (JSON):
//   host  → verbindt met /arcade-ws?role=host[&code=ABCD]  → krijgt {t:'room', code, lan, lanHttps, mdns, mdnsHttps, httpsPort, alts}
//   pad   → verbindt met /arcade-ws?role=pad&code=ABCD&id=… → krijgt {t:'joined', httpsPort}; host krijgt {t:'join', id}
// Dezelfde relay hangt aan de http- én de https-server (ws en wss): de kamers worden gedeeld.
//   pad stuurt X            → host krijgt {t:'msg', id, d:X}
//   host stuurt {to, d}     → pad `to` (of iedereen bij to:'*') krijgt d
//   pad weg                 → host krijgt {t:'leave', id};  host weg → pads krijgen {t:'hostgone'}
const crypto = require('crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map(); // code -> { host, pads: Map(id -> conn), timer }

// Niet in slaap vallen tijdens het spelen: zolang er een tv-scherm (host) verbonden is, houdt macOS' eigen
// 'caffeinate' het scherm en de Mac wakker. Het stopt 2 minuten nadat het laatste tv-scherm weg is,
// en sowieso samen met de server (-w). Op andere systemen doet dit niets.
const { spawn } = require('child_process');
let caf = null, cafStop = null;
function keepAwake() {
  const hosts = [...rooms.values()].filter((r) => r.host).length;
  clearTimeout(cafStop);
  if (hosts > 0 && !caf && process.platform === 'darwin') {
    try {
      caf = spawn('caffeinate', ['-dis', '-w', String(process.pid)], { stdio: 'ignore' });
      caf.on('error', () => { caf = null; });
      caf.on('exit', () => { caf = null; });
      console.log('  ☕ Arcade open: de Mac blijft wakker zolang er gespeeld wordt');
    } catch { caf = null; }
  } else if (hosts === 0 && caf) {
    cafStop = setTimeout(() => { caf?.kill(); caf = null; console.log('  😴 Arcade dicht: de Mac mag weer slapen'); }, 2 * 60 * 1000);
  }
}

function frame(op, payload) {
  const len = payload.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | op, len]);
  else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payload]);
}

function wsConn(socket, onText, onClose) {
  let buf = Buffer.alloc(0);
  let parts = [];
  let alive = true;
  let lastSeen = Date.now();
  const conn = {
    get open() { return alive; },
    send(str) { if (alive) socket.write(frame(1, Buffer.from(str))); },
    close() { if (alive) { try { socket.end(frame(8, Buffer.alloc(0))); } catch {} } },
  };
  // Houd de verbinding warm en ruim dode gsm's op (scherm uit, wifi weg).
  const ping = setInterval(() => {
    if (Date.now() - lastSeen > 45000) return socket.destroy();
    if (alive) socket.write(frame(9, Buffer.alloc(0)));
  }, 15000);
  socket.on('data', (chunk) => {
    lastSeen = Date.now();
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 1 << 20) return socket.destroy();
      const mask = masked ? buf.subarray(off, off + 4) : null;
      if (masked) off += 4;
      if (buf.length < off + len) return;
      const payload = Buffer.from(buf.subarray(off, off + len));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      buf = buf.subarray(off + len);
      if (op === 8) return conn.close();
      if (op === 9) { socket.write(frame(10, payload)); continue; }
      if (op === 10) continue;
      parts.push(payload);
      if (fin) {
        const text = Buffer.concat(parts).toString('utf8');
        parts = [];
        onText(text);
      }
    }
  });
  const end = () => {
    if (!alive) return;
    alive = false;
    clearInterval(ping);
    onClose();
  };
  socket.on('close', end);
  socket.on('end', end);
  socket.on('error', () => socket.destroy());
  return conn;
}

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
}

// Lege kamers blijven 30 minuten bestaan, zodat een herladen scherm zijn code houdt.
function sweep(code) {
  const room = rooms.get(code);
  if (!room) return;
  clearTimeout(room.timer);
  if (!room.host && room.pads.size === 0) room.timer = setTimeout(() => rooms.delete(code), 30 * 60 * 1000);
}

// getLinks() geeft de adressen voor de tv (zie server.js); een string telt als { lan }.
function linksOf(getLinks) {
  const l = getLinks?.();
  return l && typeof l === 'object' ? l : { lan: l || null };
}

function attach(server, getLinks) {
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x');
    const key = req.headers['sec-websocket-key'];
    if (url.pathname !== '/arcade-ws' || !key) return socket.destroy();
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true); // stuurinput meteen versturen, niet bufferen

    const role = url.searchParams.get('role');
    const want = (url.searchParams.get('code') || '').toUpperCase();

    if (role === 'host') {
      let code = /^[A-Z]{4}$/.test(want) && !(rooms.get(want)?.host?.open) ? want : newCode();
      if (!rooms.has(code)) rooms.set(code, { host: null, pads: new Map(), timer: null });
      const room = rooms.get(code);
      const conn = wsConn(socket, (text) => {
        let m;
        try { m = JSON.parse(text); } catch { return; }
        if (!m || typeof m !== 'object' || m.d === undefined) return;
        const out = JSON.stringify(m.d);
        if (m.to === '*') room.pads.forEach((p) => p.send(out));
        else room.pads.get(String(m.to))?.send(out);
      }, () => {
        if (room.host !== conn) return;
        room.host = null;
        room.pads.forEach((p) => p.send('{"t":"hostgone"}'));
        sweep(code);
        keepAwake();
      });
      room.host = conn;
      keepAwake();
      clearTimeout(room.timer);
      conn.send(JSON.stringify({ t: 'room', code, ...linksOf(getLinks) }));
      room.pads.forEach((_, id) => conn.send(JSON.stringify({ t: 'join', id })));
      return;
    }

    if (role === 'pad') {
      const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
      const room = rooms.get(want);
      const conn = wsConn(socket, (text) => {
        try { JSON.parse(text); } catch { return; }
        if (room?.pads.get(id) === conn) room.host?.send(`{"t":"msg","id":"${id}","d":${text}}`);
      }, () => {
        if (!room || room.pads.get(id) !== conn) return;
        room.pads.delete(id);
        room.host?.send(JSON.stringify({ t: 'leave', id }));
        sweep(want);
      });
      if (!room || !id) {
        conn.send(JSON.stringify({ t: 'error', msg: room ? 'Geen speler-id' : 'Onbekende code' }));
        return conn.close();
      }
      const old = room.pads.get(id);
      room.pads.set(id, conn);
      clearTimeout(room.timer);
      old?.close();
      conn.send(JSON.stringify({ t: 'joined', code: want, host: !!room.host?.open, httpsPort: linksOf(getLinks).httpsPort || null }));
      room.host?.send(JSON.stringify({ t: 'join', id }));
      return;
    }

    socket.destroy();
  });
}

module.exports = { attach };
