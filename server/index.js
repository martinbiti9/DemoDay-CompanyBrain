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
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
store.load();

// ---------------- Transmissão ----------------
const pending = new Map();
async function syncPresence(room) {
  const sockets = await io.in(`room:${room.id}`).fetchSockets();
  const presence = {};
  sockets.forEach(s => { if (s.data.role === 'mesa') presence[s.data.area] = (presence[s.data.area] || 0) + 1; });
  room._presence = presence;
  return sockets;
}
function broadcast(room) {
  if (pending.has(room.id)) return;
  pending.set(room.id, setTimeout(async () => {
    pending.delete(room.id);
    const sockets = await syncPresence(room);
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

const demo = require('./demo');
app.get('/api/demo', (req, res) => {
  const step = Number(req.query.step ?? 0);
  if (!Number.isInteger(step) || step < 0 || step >= demo.TOTAL_STEPS) {
    return res.status(400).json({ erro: 'Etapa da demo fora do intervalo' });
  }
  res.set('Cache-Control', 'public, max-age=120');
  res.json(demo.getStep(step));
});
async function handleDemoRag(req, res) {
  const src = req.method === 'POST' ? (req.body || {}) : req.query;
  const step = Number(src.step ?? demo.TOTAL_STEPS - 1);
  if (!Number.isInteger(step) || step < 0 || step >= demo.TOTAL_STEPS) {
    return res.status(400).json({ erro: 'Etapa da demo fora do intervalo' });
  }
  const q = typeof src.q === 'string' ? src.q.slice(0, 300).trim() : '';
  if (!q) return res.status(400).json({ erro: 'Escreva uma pergunta' });
  const useLlm = src.llm !== '0' && src.llm !== false;
  res.set('Cache-Control', 'no-store');
  try {
    const result = await demo.askRag(step, q, { useLlm, historico: req.method === 'POST' ? src.historico : undefined });
    res.json(result);
  } catch (e) {
    res.status(502).json({ erro: e.message || 'Erro ao consultar o Company Brain' });
  }
}
app.get('/api/demo/rag', handleDemoRag);
app.post('/api/demo/rag', handleDemoRag);

const firebaseDir = path.dirname(require.resolve('firebase/package.json'));
const firebaseCache = new Map();
const ALLOWED_FIREBASE_FILES = new Set(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js']);
app.get('/vendor/firebase/:file', (req, res) => {
  const file = req.params.file;
  if (!ALLOWED_FIREBASE_FILES.has(file)) return res.status(404).end();
  if (!firebaseCache.has(file)) {
    const raw = fs.readFileSync(path.join(firebaseDir, file), 'utf8');
    firebaseCache.set(file, raw.replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/firebase-app\.js/g, '/vendor/firebase/firebase-app.js'));
  }
  res.type('application/javascript; charset=utf-8').set('Cache-Control', 'public, max-age=86400').send(firebaseCache.get(file));
});

const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-demodaycompanybr-1cd09971-7d2c-4084-8010-9933acdbaf45';
let firebaseClientConfig = null;
try {
  const cfgPath = path.join(__dirname, '..', 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) firebaseClientConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
} catch { firebaseClientConfig = null; }

app.get('/api/firebase-config', (_, res) => {
  if (!firebaseClientConfig) return res.status(404).json({ erro: 'Firebase não configurado' });
  res.set('Cache-Control', 'public, max-age=300').json({
    ...firebaseClientConfig,
    firestoreDatabaseId: firebaseClientConfig.firestoreDatabaseId || DEFAULT_FIRESTORE_DATABASE_ID,
  });
});

const threeBuild = path.dirname(require.resolve('three'));
for (const file of ['three.module.js', 'three.core.js']) {
  app.get('/vendor/' + file, (_, res) => res.sendFile(path.join(threeBuild, file)));
}
app.get('/live', (_, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.get('/demo', (_, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.get('/api/config', (req, res) => res.json({
  oauth: { ...oauth.available(), gdriveClient: !!firebaseClientConfig },
  llm: llm.info(),
  allowAbsolute: allowAbsolute(),
  localBase: LOCAL_BASE(),
  publicUrl: (process.env.PUBLIC_URL && !/^https?:\/\/localhost(?::\d+)?\/?$/i.test(process.env.PUBLIC_URL)) ? oauth.baseUrl() : '',
  firebaseAuth: !!firebaseClientConfig,
}));

app.post('/api/rooms', (req, res) => {
  const room = store.createRoom({ name: req.body.name, areas: req.body.areas, agentes: req.body.agentes, planB: req.body.planB });
  game.log(room, 'sala', 'Sala criada');
  res.json({ id: room.id, ownerKey: room.ownerKey, persist: game.exportSnapshot(room) });
});

app.post('/api/rooms/restore', async (req, res) => {
  try {
    const { room, alreadyLoaded } = store.restoreRoom(req.body);
    let reconnected = !!room.storage.connected;
    if (!alreadyLoaded && room.storage.provider === 'local' && room.storage.config && room.storage.config.folder) {
      const prevSeeded = room.storage.seeded;
      const st = await game.connectStorage(room, { provider: 'local', config: room.storage.config });
      room.storage.seeded = prevSeeded;
      reconnected = !!st.connected;
      if (reconnected) await game.scan(room, true, { skipAi: true });
    }
    if (!alreadyLoaded) {
      game.log(room, 'sala', 'Partida restaurada do banco de dados');
      store.save();
    }
    res.json({ ok: true, id: room.id, ownerKey: room.ownerKey, name: room.name, alreadyLoaded, reconnected });
  } catch (e) {
    res.status(400).json({ ok: false, erro: e.message || 'Não foi possível restaurar a partida' });
  }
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
  res.json({ sala: r.name, geradoEm: new Date().toISOString(), kpis: r.derived.kpis, ai: r.derived.ai, pedidos: r.derived.orders, fotos: r.snapshots, aprendizados: r.derived.learnings, linhaDoTempo: r.timeline });
});

app.post('/api/rooms/:id/infer', async (req, res) => {
  const key = String((req.query.k || (req.body && req.body.k)) || '');
  const who = roomForKey(req.params.id, key);
  if (!who || who.role !== 'owner') return res.status(403).json({ erro: 'Ação permitida só ao mediador' });
  const { room } = who;
  if (!room.storage.connected) return res.status(400).json({ erro: 'Conecte o Company Brain antes de inferir indicadores.' });
  try {
    await game.scan(room, true, { skipAi: true });
    const ai = await game.inferMetrics(room, { force: true, onUpdate: () => broadcast(room) });
    broadcast(room);
    res.json({ ok: true, ai, kpis: room.derived.kpis, orders: room.derived.orders });
  } catch (e) {
    res.status(502).json({ erro: e.message || 'Erro ao inferir indicadores com IA' });
  }
});

function extractBearerToken(req) {
  const h = String(req.headers.authorization || '');
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function ownerRoomFromReq(req) {
  const key = String(req.headers['x-owner-key'] || (req.body && req.body.ownerKey) || req.query.k || '').trim();
  return store.findByOwner(req.params.id, key);
}

// Google Drive via OAuth client-side (token recebido em Authorization: Bearer <token>, apenas em memória)
app.post('/api/rooms/:id/gdrive/connect', async (req, res) => {
  const room = ownerRoomFromReq(req);
  if (!room) return res.status(403).json({ ok: false, erro: 'Ação permitida só ao mediador' });
  const token = extractBearerToken(req);
  if (!token) return res.status(401).json({ ok: false, erro: 'Token OAuth do Google Drive ausente. Clique em "Conectar com Google Drive".' });
  const rootName = String((req.body && req.body.rootName) || '').trim().slice(0, 120) || `Company Brain AfroConnect - ${room.name}`;
  const rootId = String((req.body && req.body.rootId) || '').trim().slice(0, 160);
  if (rootId && !/^[a-zA-Z0-9_-]{8,160}$/.test(rootId)) {
    return res.status(400).json({ ok: false, erro: 'ID de pasta do Google Drive inválido.' });
  }
  const st = await game.connectStorage(room, {
    provider: 'gdrive',
    config: rootId ? { rootName, rootId } : { rootName },
    gdriveToken: token,
  });
  if (!st.connected) {
    broadcast(room);
    return res.status(400).json({ ok: false, erro: st.error || 'Não foi possível conectar o Google Drive.' });
  }
  await game.scan(room, true, { skipAi: true });
  broadcast(room);
  res.json({ ok: true, storage: game.publicState(room, 'owner').storage, filesCount: room.brain.files.length });
});

app.post('/api/rooms/:id/gdrive/refresh-token', async (req, res) => {
  const room = ownerRoomFromReq(req);
  if (!room) return res.status(403).json({ ok: false, erro: 'Ação permitida só ao mediador' });
  if (room.storage.provider !== 'gdrive') return res.status(400).json({ ok: false, erro: 'Esta sala não está conectada ao Google Drive.' });
  const token = extractBearerToken(req);
  if (!token) return res.status(401).json({ ok: false, erro: 'Token OAuth do Google Drive ausente.' });
  room._secrets.gdrive = { access_token: token, expires_at: Date.now() + 55 * 60 * 1000, clientManaged: true };
  try {
    const info = await makeProvider(room).info();
    room.storage.connected = true;
    room.storage.error = null;
    room.storage.account = info.account;
    room.storage.root = info.root;
    if (info.rootId) {
      room.storage.state.rootId = info.rootId;
      room.storage.config.rootId = info.rootId;
    }
    await game.scan(room, true, { skipAi: true });
    broadcast(room);
    res.json({ ok: true, storage: game.publicState(room, 'owner').storage });
  } catch (e) {
    room.storage.error = e.message;
    broadcast(room);
    res.status(400).json({ ok: false, erro: e.message || 'Falha ao renovar acesso ao Google Drive.' });
  }
});

app.post('/api/rooms/:id/gdrive/upload', async (req, res) => {
  const room = ownerRoomFromReq(req);
  if (!room) return res.status(403).json({ ok: false, erro: 'Ação permitida só ao mediador' });
  if (room.storage.provider !== 'gdrive' || !room.storage.connected) {
    return res.status(400).json({ ok: false, erro: 'Conecte o Google Drive nesta sala antes de enviar arquivos.' });
  }
  const bearer = extractBearerToken(req);
  if (bearer) room._secrets.gdrive = { access_token: bearer, expires_at: Date.now() + 55 * 60 * 1000, clientManaged: true };
  const rawPath = String((req.body && req.body.relPath) || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  const content = String((req.body && req.body.content) || '');
  if (!rawPath || rawPath.includes('..') || rawPath.length > 200) {
    return res.status(400).json({ ok: false, erro: 'Caminho de arquivo inválido.' });
  }
  if (!content.trim() || content.length > 200000) {
    return res.status(400).json({ ok: false, erro: 'Conteúdo do arquivo vazio ou excede o limite de 200 KB.' });
  }
  try {
    await makeProvider(room).writeText(rawPath, content);
    game.log(room, 'arquivo', `Mediador salvou "${rawPath}" no Google Drive`);
    await game.scan(room, true, { skipAi: true });
    broadcast(room);
    res.json({ ok: true, path: rawPath });
  } catch (e) {
    res.status(502).json({ ok: false, erro: e.message || 'Falha ao salvar arquivo no Google Drive.' });
  }
});

app.post('/api/rooms/:id/gdrive/trash', async (req, res) => {
  const room = ownerRoomFromReq(req);
  if (!room) return res.status(403).json({ ok: false, erro: 'Ação permitida só ao mediador' });
  if (room.storage.provider !== 'gdrive' || !room.storage.connected) {
    return res.status(400).json({ ok: false, erro: 'Esta sala não está conectada ao Google Drive.' });
  }
  const bearer = extractBearerToken(req);
  if (bearer) room._secrets.gdrive = { access_token: bearer, expires_at: Date.now() + 55 * 60 * 1000, clientManaged: true };
  const targetPath = String((req.body && req.body.path) || '').trim();
  const file = room.brain.files.find(f => f.path === targetPath && f.id);
  if (!file) return res.status(404).json({ ok: false, erro: 'Arquivo não encontrado na pasta do Company Brain.' });
  try {
    await makeProvider(room).trashFile(file.id);
    game.log(room, 'arquivo', `Mediador moveu "${file.path}" para a lixeira do Google Drive`);
    await game.scan(room, true, { skipAi: true });
    broadcast(room);
    res.json({ ok: true, trashed: file.path });
  } catch (e) {
    res.status(502).json({ ok: false, erro: e.message || 'Não foi possível mover o arquivo para a lixeira.' });
  }
});

// OAuth OneDrive (Microsoft Graph) — Google Drive usa OAuth client-side via Firebase Auth
app.get('/auth/:kind/start', (req, res) => {
  const { kind } = req.params;
  if (kind === 'gdrive') return res.status(400).send('Use o botão "Conectar com Google Drive" dentro da aba Preparação.');
  if (kind !== 'onedrive' || !oauth.available().onedrive) return res.status(400).send('Conector não configurado no servidor (veja o README).');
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
    try { await syncPresence(room); const r = await fn(room, payload || {}); done({ ok: true, ...(r || {}) }); } catch (e) { done({ ok: false, erro: e.message }); }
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
    // Desmarcar uma mesa desliga o agente dela: a mesa fica inativa e recebe os dados sintéticos automáticos.
    C.AREA_KEYS.forEach(k => { if (typeof p[k] === 'boolean') { if (!p[k] && room.mesas[k].agente) agents.definirOperador(room, k, false); room.mesas[k].active = p[k]; } });
    store.save();
    if (['running', 'paused'].includes(room.game.status) && room.storage.connected) {
      await game.generateSyntheticForStage(room);
    }
  }));
  socket.on('admin:synthetic', ownerOnly(async (room, p) => {
    if (!room.storage.connected) throw new Error('Conecte o Company Brain antes de gerar dados sintéticos.');
    return game.generateSyntheticForStage(room, { force: !!(p && p.force), areas: Array.isArray(p && p.areas) ? p.areas : undefined });
  }));
  socket.on('admin:rename', ownerOnly(async (room, p) => { room.name = String(p.name || room.name).slice(0, 80); store.save(); }));
  socket.on('admin:start', ownerOnly(async room => { if (!room.storage.connected) throw new Error('Conecte o Company Brain antes de começar'); return game.start(room); }));
  socket.on('admin:next', ownerOnly(async room => game.next(room)));
  socket.on('admin:prev', ownerOnly(async room => game.prev(room)));
  socket.on('admin:pause', ownerOnly(async room => { game.pause(room); }));
  socket.on('admin:resume', ownerOnly(async room => { game.resume(room); }));
  socket.on('admin:scan', ownerOnly(async room => { await game.scan(room, true, { onAiUpdate: () => broadcast(room) }); }));
  socket.on('admin:infer', ownerOnly(async room => {
    if (!room.storage.connected) throw new Error('Conecte o Company Brain antes de inferir indicadores.');
    await game.scan(room, true, { skipAi: true });
    const ai = await game.inferMetrics(room, { force: true, onUpdate: () => broadcast(room) });
    return { ai };
  }));
  socket.on('admin:decisions', ownerOnly(async (room, p) => { await game.recordDecisions(room, p.rows); }));
  socket.on('admin:spotlight', ownerOnly(async (room, p) => { room.game.spotlight = C.AREA_KEYS.includes(p.area) ? p.area : null; room.game.spotlightAt = Date.now(); store.save(); }));
  socket.on('admin:planB', ownerOnly(async (room, p) => { room.game.planB = !!p.on; store.save(); }));
  socket.on('admin:operador', ownerOnly(async (room, p) => agents.definirOperador(room, p.area, !!p.agente)));
  socket.on('admin:telaoGrafo', ownerOnly(async (room, p) => { room.game.telaoGrafo = !!p.on; store.save(); }));
  socket.on('admin:extra', ownerOnly(async (room, p) => game.addExtra(room, p)));

  socket.on('mesa:scan', async (_, ack) => {
    const room = ctx();
    const done = typeof ack === 'function' ? ack : () => {};
    if (!room) return done({ ok: false, erro: 'Sem sala' });
    let scanned = false;
    if (room.storage.connected && !room.brain.scanning && Date.now() - (room.brain.lastScan || 0) > 1000) {
      await game.scan(room, true, { onAiUpdate: () => broadcast(room) });
      broadcast(room);
      scanned = true;
    }
    const area = socket.data.area;
    const ck = area && room.derived && room.derived.checks && room.derived.checks.conexao && room.derived.checks.conexao[area];
    done({ ok: true, scanned, total: room.brain.files.length, lastScan: room.brain.lastScan, checkinOk: !!(ck && ck.some(c => c.ok)), error: room.brain.error || null });
  });
  socket.on('mesa:checkin', async (p, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room || socket.data.role !== 'mesa') return done({ ok: false, erro: 'Só mesas' });
    try {
      const res = await game.saveCheckin(room, socket.data.area, p && p.text);
      broadcast(room);
      done({ ok: true, ...res });
    } catch (e) { done({ ok: false, erro: e.message }); }
  });
  socket.on('mesa:planB', async (p, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room || socket.data.role !== 'mesa') return done({ ok: false, erro: 'Só mesas' });
    try {
      const res = await game.planB(room, socket.data.area, p || {});
      done({ ok: true, ...res });
      broadcast(room);
    } catch (e) { done({ ok: false, erro: e.message }); }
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
    try { done({ ok: true, ...(await game.ragQuery(room, q, !!(p && p.llm), p && p.historico)) }); } catch (e) { done({ ok: false, erro: e.message }); }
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
    await game.scan(room, false, { onAiUpdate: () => broadcast(room) });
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
