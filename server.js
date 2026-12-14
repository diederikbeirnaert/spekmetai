// Lokale testserver: `node server.js` en surf naar http://localhost:8080
// Geen dependencies nodig. Toont ook je netwerkadres om met je gsm mee te spelen.
// Daarnaast draait (als `openssl` er is) een https-server op PORT+363 (8443) met een zelfgemaakt certificaat:
// gsm's geven de bewegingssensoren (kantelen om te sturen) enkel vrij op een beveiligde pagina.
const http = require('http');
const https = require('https');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const arcade = require('./arcade-server');

const PORT = +process.env.PORT || 8080;
const HTTPS_PORT = PORT + 363;
const ROOT = __dirname;
const CERT_DIR = path.join(ROOT, '.arcade-cert');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
};

// Alle bruikbare netwerkadressen, beste eerst. Op een Mac staan er vaak ook VPN- (utun), deel- (bridge100),
// VM- (vmnet, docker) en AirDrop-interfaces (awdl, llw) tussen: die zijn voor een gsm onbereikbaar.
const SKIP_IF = /^(utun|bridge|vmnet|docker|awdl|llw|vboxnet|veth|tun|tap|gif|stf|anpi|ap\d)/i;
function lanCandidates() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (SKIP_IF.test(name)) continue;
    for (const i of list || []) {
      if (i.family !== 'IPv4' && i.family !== 4) continue;
      if (i.internal || i.address.startsWith('169.254.')) continue;
      const [a, b] = i.address.split('.').map(Number);
      const priv = a === 192 && b === 168 ? 3 : a === 10 ? 2 : a === 172 && b >= 16 && b <= 31 ? 1 : 0;
      const en = /^en\d+$/.test(name) ? 10 - Math.min(9, +name.slice(2)) : /^(eth|wlan|wl)/i.test(name) ? 5 : 0;
      out.push({ name, address: i.address, score: priv * 100 + en });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
const lanAddress = () => lanCandidates()[0];
// De Bonjour-naam (iOS en recente Android vinden "naam.local"). Op een Mac is LocalHostName de echte naam.
let bonjour = null;
function mdnsName() {
  if (!bonjour && process.platform === 'darwin') {
    try { bonjour = execFileSync('scutil', ['--get', 'LocalHostName'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch {}
  }
  return `${(bonjour || os.hostname()).replace(/\.local\.?$/i, '').replace(/[^a-z0-9-]/gi, '-')}.local`;
}

const handler = (req, res) => {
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
};

// ---------- https met een zelfgemaakt certificaat (voor de gyroscoop op de gsm) ----------
// Het certificaat komt in .arcade-cert/ (staat in .gitignore) en wordt opnieuw gemaakt als het ip-adres verandert.
function loadCert() {
  const ips = lanCandidates().map((c) => c.address);
  const names = ['localhost', mdnsName()];
  const keyFile = path.join(CERT_DIR, 'key.pem'), certFile = path.join(CERT_DIR, 'cert.pem'), sanFile = path.join(CERT_DIR, 'san.json');
  try {
    const old = JSON.parse(fs.readFileSync(sanFile, 'utf8'));
    if (ips.every((ip) => old.ips.includes(ip)) && names.every((n) => old.names.includes(n))) {
      return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
    }
  } catch {}
  try {
    fs.mkdirSync(CERT_DIR, { recursive: true });
    const san = [...names.map((n) => `DNS:${n}`), 'IP:127.0.0.1', ...ips.map((ip) => `IP:${ip}`)].join(',');
    const cnf = path.join(CERT_DIR, 'openssl.cnf');
    fs.writeFileSync(cnf, `[req]\ndistinguished_name=dn\nprompt=no\nx509_extensions=v3\n[dn]\nCN=SpekmetAI Arcade\n` +
      `[v3]\nsubjectAltName=${san}\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n`);
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '825',
      '-keyout', keyFile, '-out', certFile, '-config', cnf], { stdio: 'ignore' });
    fs.writeFileSync(sanFile, JSON.stringify({ ips, names }));
    return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
  } catch (err) {
    console.log(`  (Geen https: certificaat maken lukte niet${err.code === 'ENOENT' ? ', openssl ontbreekt' : ''}. Kantelen op de gsm werkt dan niet.)`);
    return null;
  }
}

let httpsOn = false;
// De links voor de tv, telkens opnieuw berekend als het scherm verbindt (het ip-adres kan veranderen).
function links() {
  const lan = lanAddress();
  const host = mdnsName();
  return {
    lan: lan ? `http://${lan.address}:${PORT}` : null,
    lanHttps: lan && httpsOn ? `https://${lan.address}:${HTTPS_PORT}` : null,
    mdns: `http://${host}:${PORT}`,
    mdnsHttps: httpsOn ? `https://${host}:${HTTPS_PORT}` : null,
    httpsPort: httpsOn ? HTTPS_PORT : null,
    alts: lanCandidates().slice(1).map((c) => `http://${c.address}:${PORT}`),
  };
}

const server = http.createServer(handler);
arcade.attach(server, links);
server.listen(PORT, () => {
  console.log(`\n  🍳 SpekmetAI draait!\n\n  Op deze computer:  http://localhost:${PORT}`);
  const all = lanCandidates();
  all.forEach((c, i) => console.log(`  ${i ? '  of' : 'Op je gsm (zelfde wifi):'} http://${c.address}:${PORT}  (${c.name})`));
  console.log(`  Of met de naam van deze Mac: http://${mdnsName()}:${PORT}`);
  console.log(`\n  🏁 Arcade (op de tv):  http://localhost:${PORT}/arcade`);
  const creds = loadCert();
  if (creds) {
    const secure = https.createServer(creds, handler);
    arcade.attach(secure, links);
    secure.on('error', (err) => console.log(`  (https op poort ${HTTPS_PORT} lukt niet: ${err.code || err.message})`));
    secure.listen(HTTPS_PORT, () => {
      httpsOn = true;
      console.log(`  📱 Met gyroscoop (https): ${all.map((c) => `https://${c.address}:${HTTPS_PORT}`).join('  of  ') || `https://localhost:${HTTPS_PORT}`}`);
      console.log('     (de gsm waarschuwt één keer voor het certificaat: dat is normaal)');
      console.log('\n  Stoppen: Ctrl+C\n');
    });
  } else console.log('\n  Stoppen: Ctrl+C\n');
});
