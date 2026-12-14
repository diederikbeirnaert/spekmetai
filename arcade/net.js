// Verbinding met de lokale arcade-relay (arcade-server.js), met automatisch herverbinden.
export function connect({ role, code = '', id = '', onMsg, onState = () => {} }) {
  let ws;
  let tries = 0;
  let stopped = false;
  const url = () => {
    const q = new URLSearchParams({ role });
    if (code) q.set('code', code);
    if (id) q.set('id', id);
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/arcade-ws?${q}`;
  };
  function open() {
    ws = new WebSocket(url());
    ws.onopen = () => { tries = 0; onState('open'); };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'room') code = m.code;
      if (m.t === 'error') stopped = true;
      onMsg(m);
    };
    ws.onclose = () => {
      onState('closed');
      if (!stopped) setTimeout(open, Math.min(4000, 250 * 2 ** tries++));
    };
  }
  open();
  return {
    send(o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); },
    get code() { return code; },
    get ready() { return ws.readyState === 1; },
  };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
