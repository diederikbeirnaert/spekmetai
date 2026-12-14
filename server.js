// Lokale testserver: `node server.js` en surf naar http://localhost:8080
// Geen dependencies nodig. Toont ook je netwerkadres om met je gsm mee te spelen.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const arcade = require('./arcade-server');

const PORT = +process.env.PORT || 8080;
const ROOT = __dirname;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
};

const lanAddress = () => Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // Zoals GitHub Pages: /arcade wordt /arcade/ als die map een index.html heeft.
  if (!p.endsWith('/') && !path.extname(p) && fs.existsSync(path.join(ROOT, path.normalize(p), 'index.html'))) {
    return res.writeHead(301, { Location: p + '/' + (new URL(req.url, 'http://x').search) }).end();
  }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT)) return res.writeHead(403).end();
  fs.readFile(file, (err, data) => {
    // Zoals GitHub Pages: onbekende paden krijgen 404.html (die stuurt korte weekendlinks door).
    if (err) return res.writeHead(404, { 'Content-Type': TYPES['.html'] }).end(fs.readFileSync(path.join(ROOT, '404.html')));
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});
arcade.attach(server, () => { const l = lanAddress(); return l ? `http://${l.address}:${PORT}` : null; });
server.listen(PORT, () => {
  const lan = lanAddress();
  console.log(`\n  🍳 SpekmetAI draait!\n\n  Op deze computer:  http://localhost:${PORT}`);
  if (lan) console.log(`  Op je gsm (zelfde wifi): http://${lan.address}:${PORT}`);
  console.log(`\n  🏁 Arcade (op de tv):  http://localhost:${PORT}/arcade`);
  console.log('\n  Stoppen: Ctrl+C\n');
});
