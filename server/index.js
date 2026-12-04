// Servidor do jogo The AI First Company · Company Brain
const path = require('path');
const fs = require('fs');
try { // .env opcional, sem dependência extra
  const envFile = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* sem .env */ }

const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const store = require('./store');
const game = require('./game');
const agents = require('./agents');
const oauth = require('./oauth');
const llm = require('./llm');
const C = require('./content');
const { allowAbsolute, LOCAL_BASE, makeProvider } = require('./providers');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false } });
app.disable('x-powered-by');
app.use(express.json({ limit: '300kb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
store.load();

// ---------------- Transmissão ----------------
const pending = new Map();
function broadcast(room) {
  if (pending.has(room.id)) return;
  pending.set(room.id, setTimeout(async () => {
    pending.delete(room.id);
    const sockets = await io.in(`room:${room.id}`).fetchSockets();
    const presence = {}; sockets.forEach(s => { if (s.data.role === 'mesa') presence[s.data.area] = (presence[s.data.area] || 0) + 1; });
    room._presence = presence;
    for (const s of sockets) s.emit('state', game.publicState(room, s.data.role, s.data.area));
  }, 150));
}

agents.init({ game, onChange: broadcast });

// ---------------- API ----------------
// Demo pública, determinística e sem escrita nas salas ou nos conectores.
const live = require('./live');
app.get('/api/live', (req, res) => {
  const day = Number(req.query.day ?? 0);
  if (!Number.isInteger(day) || day < 0 || day > live.DAYS) {
    return res.status(400).json({ erro: 'Dia simulado fora do intervalo' });
  }
  const question = typeof req.query.q === 'string' ? req.query.q.slice(0, 160).trim() : '';
  res.set('Cache-Control', question ? 'no-store' : 'public, max-age=120');
  res.json(live.snapshot(day, question));
});

const threeBuild = path.dirname(require.resolve('three'));
for (const file of ['three.module.js', 'three.core.js']) {
  app.get('/vendor/' + file, (_, res) => res.sendFile(path.join(threeBuild, file)));
}
app.get('/live', (_, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.get('/api/config', (req, res) => res.json({ oauth: oauth.available(), llm: llm.info(), allowAbsolute: allowAbsolute(), localBase: LOCAL_BASE(), publicUrl: (process.env.PUBLIC_URL && !/^https?:\/\/localhost(?::\d+)?\/?$/i.test(process.env.PUBLIC_URL)) ? oauth.baseUrl() : '' }));

app.post('/api/rooms', (req, res) => {
  const room = store.createRoom({ name: req.body.name, areas: req.body.areas, agentes: req.body.agentes });
  game.log(room, 'sala', 'Sala criada');
  res.json({ id: room.id, ownerKey: room.ownerKey });
});

app.get('/api/qr', async (req, res) => {
  const t = String(req.query.t || '').slice(0, 300);
  if (!t) return res.status(400).end();
  res.type('png').send(await QRCode.toBuffer(t, { margin: 1, width: 360, color: { dark: '#10302F', light: '#FFFFFF' } }));
});

function roomForKey(id, k) {
  const room = store.rooms.get(id);
  if (!room || !k) return null;
  if (room.ownerKey === k) return { room, role: 'owner' };
  const f = store.findByCode(k);
  return f && f.room.id === id ? f : null;
}

app.get('/api/rooms/:id/download', async (req, res) => {
  const who = roomForKey(req.params.id, String(req.query.k || ''));
  if (!who) return res.status(403).send('Código inválido');
  const { room, role, area } = who;
  const allowed = game.publicState(room, role, area).files.map(f => f.path);
  const p = String(req.query.path || '');
  const file = room.brain.files.find(f => f.path === p);
  if (!file || !allowed.includes(p)) return res.status(404).send('Arquivo não encontrado');
  try {
    const d = await makeProvider(room).download(file);
    res.setHeader('Content-Type', d.mime);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(d.filename)}`);
    res.send(d.buffer);
  } catch (e) { res.status(502).send('Não foi possível baixar: ' + e.message); }
});

app.get('/api/rooms/:id/relatorio.csv', (req, res) => {
  const who = roomForKey(req.params.id, String(req.query.k || ''));
  if (!who) return res.status(403).send('Código inválido');
  const cols = ['pedido', 'cliente', 'qtd', 'preco', 'desconto', 'prazo', 'status', 'estoque', 'compra', 'custo_compra', 'logistica', 'previsao', 'viabilidade', 'custo_real', 'receita', 'custo', 'margem', 'parecer', 'recebido', 'pago', 'decisao', 'margem_aprovacao', 'contato', 'dia_entrega', 'entregues', 'nota', 'ocorrencia'];
  const esc = v => { const s = v === null || v === undefined ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = (who.room.derived.orders || []).map(o => cols.map(c => esc(c === 'margem' && o.margem !== null ? (o.margem * 100).toFixed(2) : o[c])).join(';'));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cockpit_pedidos.csv"');
  res.send('﻿' + [cols.join(';'), ...rows, '', 'alertas', ...(who.room.derived.orders || []).map(o => `${o.pedido};${esc(o.alertas.join(' | '))}`)].join('\n'));
});

app.get('/api/rooms/:id/relatorio.json', (req, res) => {
  const who = roomForKey(req.params.id, String(req.query.k || ''));
  if (!who) return res.status(403).send('Código inválido');
  const r = who.room;
  res.setHeader('Content-Disposition', 'attachment; filename="cockpit_relatorio.json"');
  res.json({ sala: r.name, geradoEm: new Date().toISOString(), kpis: r.derived.kpis, pedidos: r.derived.orders, fotos: r.snapshots, aprendizados: r.derived.learnings, linhaDoTempo: r.timeline });
});

// OAuth Google Drive e OneDrive
app.get('/auth/:kind/start', (req, res) => {
  const { kind } = req.params;
  if (!['gdrive', 'onedrive'].includes(kind) || !oauth.available()[kind]) return res.status(400).send('Conector não configurado no servidor (veja o README).');
  const room = store.findByOwner(String(req.query.room || ''), String(req.query.key || ''));
  if (!room) return res.status(403).send('Sala ou chave inválida');
  const nonce = crypto.randomBytes(16).toString('hex');
  room._oauth = { nonce, kind, rootName: String(req.query.rootName || '').slice(0, 80) || `Company Brain AfroConnect - ${room.name}` };
  res.redirect(oauth.authUrl(kind, `${room.id}.${nonce}`));
});
app.get('/auth/:kind/callback', async (req, res) => {
  const { kind } = req.params;
  const [id, nonce] = String(req.query.state || '').split('.');
  const room = store.rooms.get(id);
  if (!room || !room._oauth || room._oauth.nonce !== nonce || room._oauth.kind !== kind) return res.status(400).send('Login expirado. Volte ao jogo e tente de novo.');
  if (req.query.error) return res.redirect(`/#/sala?erro=${encodeURIComponent(String(req.query.error_description || req.query.error))}`);
  try {
    room._secrets[kind] = await oauth.exchange(kind, String(req.query.code || ''));
    const rootName = room._oauth.rootName; room._oauth = null;
    await game.connectStorage(room, { provider: kind, config: { rootName } });
    broadcast(room);
    res.redirect('/#/sala');
  } catch (e) { res.redirect(`/#/sala?erro=${encodeURIComponent(e.message)}`); }
});

// ---------------- Socket.IO ----------------
io.on('connection', socket => {
  const ctx = () => socket.data.roomId && store.rooms.get(socket.data.roomId);
  const ownerOnly = (fn) => async (payload, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room || socket.data.role !== 'owner') return done({ ok: false, erro: 'Ação permitida só ao mediador' });
    try { const r = await fn(room, payload || {}); done({ ok: true, ...(r || {}) }); } catch (e) { done({ ok: false, erro: e.message }); }
    broadcast(room);
  };

  socket.on('hello', (msg, ack) => {
    const done = typeof ack === 'function' ? ack : () => {};
    let room = null, role = null, area = null;
    if (msg && msg.roomId && msg.ownerKey) { room = store.findByOwner(msg.roomId, msg.ownerKey); role = room ? 'owner' : null; }
    else if (msg && msg.code) { const f = store.findByCode(msg.code); if (f) ({ room, role, area } = f); }
    if (!room) return done({ ok: false, erro: 'Código não encontrado. Confira com o mediador.' });
    socket.data = { roomId: room.id, role, area };
    socket.join(`room:${room.id}`);
    done({ ok: true, role, area, roomId: room.id });
    broadcast(room);
  });

  socket.on('admin:storage', ownerOnly(async (room, p) => {
    if (!['local', 'github'].includes(p.provider)) throw new Error('Use o botão de login para Google Drive e OneDrive');
    const st = await game.connectStorage(room, { provider: p.provider, config: p.config, token: p.token });
    if (!st.connected) throw new Error(st.error || 'Falha ao conectar');
  }));
  socket.on('admin:seed', ownerOnly(async room => { await game.seed(room); }));
  socket.on('admin:areas', ownerOnly(async (room, p) => {
    C.AREA_KEYS.forEach(k => { if (typeof p[k] === 'boolean') { room.mesas[k].active = p[k]; if (!p[k] && room.mesas[k].agente) agents.definirOperador(room, k, false); } });
    if (!C.AREA_KEYS.some(k => room.mesas[k].active)) room.mesas.com.active = true;
    store.save();
  }));
  socket.on('admin:rename', ownerOnly(async (room, p) => { room.name = String(p.name || room.name).slice(0, 80); store.save(); }));
  socket.on('admin:start', ownerOnly(async room => { if (!room.storage.connected) throw new Error('Conecte o Company Brain antes de começar'); await game.start(room); }));
  socket.on('admin:next', ownerOnly(async room => { await game.next(room); }));
  socket.on('admin:prev', ownerOnly(async room => { game.prev(room); }));
  socket.on('admin:pause', ownerOnly(async room => { game.pause(room); }));
  socket.on('admin:resume', ownerOnly(async room => { game.resume(room); }));
  socket.on('admin:scan', ownerOnly(async room => { await game.scan(room, true); }));
  socket.on('admin:decisions', ownerOnly(async (room, p) => { await game.recordDecisions(room, p.rows); }));
  socket.on('admin:spotlight', ownerOnly(async (room, p) => { room.game.spotlight = C.AREA_KEYS.includes(p.area) ? p.area : null; room.game.spotlightAt = Date.now(); store.save(); }));
  socket.on('admin:planB', ownerOnly(async (room, p) => { room.game.planB = !!p.on; store.save(); }));
  socket.on('admin:operador', ownerOnly(async (room, p) => agents.definirOperador(room, p.area, !!p.agente)));
  socket.on('admin:telaoGrafo', ownerOnly(async (room, p) => { room.game.telaoGrafo = !!p.on; store.save(); }));
  socket.on('admin:extra', ownerOnly(async (room, p) => game.addExtra(room, p)));

  socket.on('mesa:scan', async (_, ack) => {
    const room = ctx(); if (!room) return;
    if (Date.now() - (room.brain.lastScan || 0) > 4000) { await game.scan(room); broadcast(room); }
    if (typeof ack === 'function') ack({ ok: true });
  });
  socket.on('mesa:planB', async (p, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room || socket.data.role !== 'mesa') return done({ ok: false, erro: 'Só mesas' });
    try { await game.planB(room, socket.data.area, p && p.name, p && p.text); done({ ok: true }); broadcast(room); } catch (e) { done({ ok: false, erro: e.message }); }
  });
  socket.on('mesa:decisao', async (p, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room || socket.data.role !== 'mesa') return done({ ok: false, erro: 'Só mesas registram a decisão do time' });
    try { const d = await game.mesaDecisao(room, socket.data.area, p || {}); done({ ok: true, decisao: d }); broadcast(room); } catch (e) { done({ ok: false, erro: e.message }); }
  });
  socket.on('ctx', (_, ack) => { const room = ctx(); if (room && typeof ack === 'function') ack({ ok: true, text: game.contextFor(room, socket.data.area) }); });
  socket.on('rag', async (p, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room) return done({ ok: false, erro: 'Sem sala' });
    const q = String((p && p.q) || '').slice(0, 400);
    if (!q.trim()) return done({ ok: false, erro: 'Escreva uma pergunta' });
    try { done({ ok: true, ...(await game.ragQuery(room, q, socket.data.role === 'owner' && p.llm)) }); } catch (e) { done({ ok: false, erro: e.message }); }
  });
  socket.on('disconnect', () => { const room = ctx(); if (room) broadcast(room); });
});

// Leitura automática do Company Brain durante o jogo
const SCAN_MS = Number(process.env.SCAN_INTERVAL_MS || 15000);
setInterval(async () => {
  for (const room of store.rooms.values()) {
    if (!room.storage.connected || !['running', 'paused'].includes(room.game.status) || room.brain.scanning) continue;
    const every = room.storage.provider === 'local' ? Math.min(SCAN_MS, 4000) : SCAN_MS;
    if (Date.now() - (room.brain.lastScan || 0) < every) continue;
    const before = room.brain.files.map(f => f.path + f.version).join('|');
    await game.scan(room);
    if (room.brain.files.map(f => f.path + f.version).join('|') !== before) broadcast(room);
  }
}, 2000).unref();
// Relógio: atualiza telas a cada 15 s (o cronômetro roda no navegador)
setInterval(() => { for (const room of store.rooms.values()) if (room.game.status === 'running') broadcast(room); }, 15000).unref();

const PORT = Number(process.env.PORT || 3000);
if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`Company Brain game em ${oauth.baseUrl()} (porta ${PORT})`));
}
module.exports = { app, server, io };
