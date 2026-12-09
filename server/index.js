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
const P = require('./participants');
const Cond = require('./conducao');
const Cx = require('./conexao');
const News = require('./news');
const Scen = require('./scenarios');
game.onStageStart(room => News.prepararEtapa(room, game.stage(room), broadcast));
const agents = require('./agents');
const oauth = require('./oauth');
const llm = require('./llm');
const C = require('./content');
const Mo = require('./modelo');
const { allowAbsolute, LOCAL_BASE, makeProvider } = require('./providers');
const adminConfig = require('./adminConfig');
const adminAuth = require('./adminAuth');
const BrainDB = require('./brainDb');
BrainDB.carregarPolitica();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false } });
app.disable('x-powered-by');
app.set('trust proxy', true);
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
    for (const s of sockets) s.emit('state', game.publicState(room, s.data.role, s.data.area, s.data.pid));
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
  analytics: adminConfig.getAnalyticsConfig(),
  companyBrainDb: (() => { const c = BrainDB.config(); return { backend: c.backend, persistente: c.persistente, vetorDisponivel: c.vetor.disponivel, modeloVetor: c.vetor.modelo }; })(),
}));

// ---------------- Conexão direta (Brain Link, pacote de contexto, conector MCP, decisão pelo link) ----------------
const baseDe = req => {
  const pub = String(process.env.PUBLIC_URL || '').trim().replace(/\/$/, '');
  if (pub && !/^https?:\/\/localhost(?::\d+)?$/i.test(pub)) return pub;
  const host = String(req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  let proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
  if (host && /\.run\.app$/i.test(host)) proto = 'https';
  return host ? `${proto}://${host}` : oauth.baseUrl();
};
app.get('/b/:token', async (req, res) => {
  try {
    const { room, mesa, pessoa } = Cx.abrir(req.params.token, 'b');
    await Cx.garantirLeitura(room, game);
    Cx.marcarConexao(room, pessoa, req.query.download ? 'pacote' : 'brain-link');
    store.save();
    const texto = Cx.pacote(room, mesa, pessoa, game, baseDe(req));
    res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex, nofollow'); res.set('Referrer-Policy', 'no-referrer');
    if (req.query.formato === 'json') return res.json({ mesa, arquivos: Cx.arquivosDaMesa(room, mesa), pacote: texto });
    if (req.query.download) res.set('Content-Disposition', `attachment; filename="Pacote de contexto Mesa ${Mo.de(room).AREAS[mesa].n}.md"`);
    res.type('text/markdown; charset=utf-8').send(texto);
    broadcast(room);
  } catch (e) { res.status(e.status || 400).type('text/plain; charset=utf-8').send(e.message); }
});
app.all('/mcp/:token', (req, res, nextFn) => {
  // Conectores remotos chamam do servidor; a liberação de origem atende inspetores no navegador. O acesso vem do token assinado, sem cookies.
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id');
  res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.set('Access-Control-Expose-Headers', 'mcp-session-id, mcp-protocol-version');
  if (req.method === 'OPTIONS') return res.status(204).end();
  nextFn();
}, (req, res) => Cx.mcp(req, res, { game, broadcast, base: baseDe }).catch(e => res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: e.message } })));
// Ponte MCP integrada ao backend: executa as ferramentas do conector MCP no servidor para o participante.
app.post('/api/mcp/:token/executar', async (req, res) => {
  try {
    const { room, mesa, pessoa } = Cx.abrir(req.params.token, 'b');
    if (!pessoa) return res.status(403).json({ ok: false, erro: 'Token sem participante' });
    const out = await Cx.executarPonteMcp(room, mesa, pessoa.id, req.body || {}, { game, broadcast, base: baseDe(req) });
    res.json(out);
  } catch (e) { res.status(e.status || 400).json({ ok: false, erro: e.message }); }
});
// Mediador testa o conector MCP e recebe um endereço de teste (só leitura) para experimentar na própria IA.
app.post('/api/rooms/:id/mcp-teste', async (req, res) => {
  const room = ownerRoomFromReq(req);
  if (!room) return res.status(403).json({ ok: false, erro: 'Acesso negado' });
  try { res.json(await Cx.testar(room, { local: `http://127.0.0.1:${server.address().port}`, base: baseDe(req), game })); } catch (e) { res.status(500).json({ ok: false, erro: e.message }); }
});
app.get('/api/decisao-link/:token', (req, res) => {
  try { res.set('Cache-Control', 'no-store'); res.json({ ok: true, ...Cx.infoDecisao(req.params.token, game).publico }); } catch (e) { res.status(e.status || 400).json({ ok: false, erro: e.message }); }
});
app.post('/api/decisao-link/:token', async (req, res) => {
  try {
    const { room, mesa, pessoa, dec } = Cx.infoDecisao(req.params.token, game);
    const opcoes = (dec && dec.opcoes) || [];
    const opcao = opcoes.length ? opcoes[Number(req.body.o)] : String(req.body.texto || '').slice(0, 600);
    if (!opcao) throw Object.assign(new Error('Opção inválida para a etapa atual'), { status: 400 });
    // Quem confirma é a pessoa do aparelho (pid e token do check-in). Sem liderança, vira proposta.
    const quem = req.body.pid && req.body.ptoken ? P.porToken(room, String(req.body.pid), String(req.body.ptoken)) : null;
    const pidConfirma = quem && quem.mesa === mesa ? quem.id : null;
    const r = await game.mesaDecisao(room, mesa, { opcao, texto: opcao, porque: req.body.porque }, { pid: pidConfirma, via: 'link', ia: pessoa && pessoa.ia ? pessoa.ia.nome : null, forcarProposta: !pidConfirma });
    broadcast(room);
    res.json({ ok: true, proposta: !!r.proposta, opcao });
  } catch (e) { res.status(e.status || 400).json({ ok: false, erro: e.message }); }
});

// Cenários públicos para a tela de criar sala.
app.get('/api/cenarios', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ cenarios: Scen.paraCriarSala() }); });

app.post('/api/rooms', (req, res) => {
  const scenarioId = String(req.body.scenarioId || 'afroconnect');
  const sc = Scen.porId(scenarioId);
  if (!sc || !sc.publico) return res.status(400).json({ erro: 'Cenário não disponível' });
  if (!sc.jogavel) return res.status(400).json({ erro: `O cenário ${sc.nome} ainda não passou no ensaio dos agentes. Escolha outro cenário.` });
  const room = store.createRoom({ name: req.body.name, areas: req.body.areas, agentes: req.body.agentes, planB: req.body.planB, scenarioId: sc.id });
  room.scenarioId = sc.id; room.companyName = sc.empresa.nome; room.companyType = sc.empresa.tipo;
  // Participação escolhida na criação (um aparelho por mesa ou cada pessoa no seu), dentro dos limites do jogo.
  const lim = req.body.limites && typeof req.body.limites === 'object' ? req.body.limites : {};
  room.limites = P.limitesDe({ limites: { pessoasPorMesa: Number(lim.pessoasPorMesa), iasPorMesa: Number(lim.iasPorMesa), pessoasPorSala: Number(lim.pessoasPorSala) } });
  Cond.configurarDirecao(room, { nome: sc.direcao.nome, substituta: sc.direcao.substituta, segunda: sc.direcao.segunda });
  if (req.body.direcao && typeof req.body.direcao === 'object') {
    try { Cond.configurarDirecao(room, { nome: req.body.direcao.nome, substituta: req.body.direcao.substituta, segunda: req.body.direcao.segunda }); } catch { /* configuração opcional */ }
  }
  game.log(room, 'sala', 'Sala criada');
  adminConfig.logAccess({
    type: 'room_create',
    route: '#/criar',
    roomCode: room.id,
    detail: `Sala criada: ${room.name}`,
    userAgent: req.headers['user-agent'] || '',
  });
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
    // Company Brain no banco: os arquivos continuam lá; basta reler para o cockpit voltar com a partida.
    if (!alreadyLoaded && room.storage.provider === 'banco') {
      try { await game.scan(room, true, { skipAi: true }); } catch { reconnected = false; }
    }
    if (!alreadyLoaded) {
      game.log(room, 'sala', 'Partida restaurada do banco de dados');
      store.save();
    }
    adminConfig.logAccess({
      type: 'room_restore',
      route: '#/jogos',
      roomCode: room.id,
      email: (req.body && req.body.ownerEmail) || '',
      name: (req.body && req.body.ownerName) || '',
      detail: `Sala restaurada: ${room.name}`,
      userAgent: req.headers['user-agent'] || '',
    });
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
  const cen = who.room.derived.cenario;
  if (cen) {
    // Cenário: uma linha por informação registrada (chave, coluna, valor, mesa e rodada) e a conferência com o gabarito.
    const linhas = (cen.objetos || []).flatMap(o => Object.entries(o.colunas).map(([c, v]) => [o.chave, c, v.valor, v.mesa === '_direcao' ? 'direcao' : v.mesa, v.rodada ? `R${v.rodada}` : ''].map(esc).join(';')));
    const conf = (cen.conferencia || []).map(x => [`R${x.n}`, x.mesa === '_direcao' ? 'direcao' : x.mesa, x.status, `${x.acertos}/${x.total}`, x.faltando.join(' | '), x.divergencias.map(d => `${d.coluna}: ${d.registrado} (esperado ${d.esperado})`).join(' | ')].map(esc).join(';'));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cockpit_registros.csv"');
    return res.send('\ufeff' + ['chave;coluna;valor;mesa;rodada', ...linhas, '', 'rodada;mesa;conferencia;acertos;faltando;divergencias', ...conf].join('\n'));
  }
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
  res.json({ sala: r.name, cenario: r.scenarioId || 'afroconnect', empresa: r.companyName || 'AfroConnect', geradoEm: new Date().toISOString(), kpis: r.derived.kpis, cockpitCenario: r.derived.cenario || undefined, ai: r.derived.ai, pedidos: r.derived.orders, decisoesDirecao: r.decisions, fotos: r.snapshots, aprendizados: r.derived.learnings, linhaDoTempo: r.timeline });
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
  const rootName = String((req.body && req.body.rootName) || '').trim().slice(0, 120) || `Company Brain ${room.companyName || 'AfroConnect'} - ${room.name}`;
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
    room._ultimoErroSync = null;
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
  // Google Drive pelo servidor só quando há credenciais: a sessão se renova sozinha (acesso offline), sem o limite de 1 hora do login no navegador.
  if (!['gdrive', 'onedrive'].includes(kind) || !oauth.available()[kind]) return res.status(400).send(kind === 'gdrive' ? 'Use o botão "Conectar com Google Drive" dentro da aba Preparação.' : 'Conector não configurado no servidor (veja o README).');
  const room = store.findByOwner(String(req.query.room || ''), String(req.query.key || ''));
  if (!room) return res.status(403).send('Sala ou chave inválida');
  const nonce = crypto.randomBytes(16).toString('hex');
  const rootId = String(req.query.rootId || '').trim();
  room._oauth = { nonce, kind, rootName: String(req.query.rootName || '').slice(0, 80) || `Company Brain ${room.companyName || 'AfroConnect'} - ${room.name}`, rootId: /^[a-zA-Z0-9_-]{8,160}$/.test(rootId) ? rootId : '' };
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
    const rootName = room._oauth.rootName; const rootId = room._oauth.rootId; room._oauth = null;
    await game.connectStorage(room, { provider: kind, config: rootId ? { rootName, rootId } : { rootName } });
    if (room.storage.connected) await game.scan(room, true, { skipAi: true });
    broadcast(room);
    res.redirect('/#/sala');
  } catch (e) { res.redirect(`/#/sala?erro=${encodeURIComponent(e.message)}`); }
});

// ---------------- Administração & RBAC (usuario | admin) ----------------
app.get('/api/auth/role', adminAuth.requireAuth, (req, res) => {
  const entry = adminConfig.registerOrTouchUser({
    email: req.authUser.email,
    name: req.authUser.name,
    uid: req.authUser.uid,
    photoURL: req.authUser.picture,
  });
  res.json({
    ok: true,
    email: req.authUser.email,
    role: entry.role,
    isAdmin: entry.role === 'admin',
    isBootstrapAdmin: adminConfig.isBootstrapAdmin(req.authUser.email),
  });
});

app.post('/api/access-events', async (req, res) => {
  try {
    let authUser = null;
    try {
      const decoded = await adminAuth.verifyBearerToken(req);
      if (decoded && decoded.email) {
        const email = adminConfig.normalizeEmail(decoded.email);
        authUser = {
          uid: decoded.uid || decoded.sub || '',
          email,
          name: decoded.name || email.split('@')[0],
          role: adminConfig.getRoleForEmail(email),
        };
      }
    } catch (_) { /* permite log anônimo ou autenticado */ }

    const b = req.body || {};
    const email = authUser ? authUser.email : adminConfig.normalizeEmail(b.email || '');
    const role = authUser ? authUser.role : (email ? adminConfig.getRoleForEmail(email) : 'visitante');
    if (authUser) {
      adminConfig.registerOrTouchUser({
        email: authUser.email,
        name: b.name || authUser.name,
        uid: authUser.uid,
        domain: b.domain || '',
      });
    }
    const entry = adminConfig.logAccess({
      type: b.type || 'page_view',
      email,
      name: b.name || (authUser && authUser.name) || '',
      company: b.company || '',
      domain: b.domain || '',
      role,
      route: b.route || '',
      roomCode: b.roomCode || '',
      detail: b.detail || '',
      userAgent: req.headers['user-agent'] || '',
    });
    res.json({ ok: true, id: entry.id });
  } catch (e) {
    res.status(400).json({ ok: false, erro: e.message || 'Erro ao registrar acesso' });
  }
});

function summarizeActiveRoomsForAdmin() {
  const list = [];
  for (const r of store.rooms.values()) {
    const st = game.stage(r);
    const k = (r.derived && r.derived.kpis) || {};
    const mesasOnline = Mo.de(r).AREA_KEYS.reduce((s, areaKey) => s + ((r._presence && r._presence[areaKey]) || 0), 0);
    const onlineTotal = mesasOnline + ((r._presence && r._presence.telao) || 0) + ((r._presence && r._presence.owner) || 0);
    const agentesAtivos = Mo.de(r).AREA_KEYS.filter(areaKey => r.mesas && r.mesas[areaKey] && r.mesas[areaKey].agente).length;
    const filesCount = (r.brain && r.brain.files && r.brain.files.length) || 0;
    list.push({
      id: r.id,
      name: r.name,
      ownerKey: r.ownerKey,
      createdAt: r.createdAt,
      status: r.game.status,
      stageIndex: r.game.stageIndex,
      stageId: st ? st.id : 'setup',
      stageRodada: st ? st.rodada : (r.game.status === 'ended' ? 'Final' : 'Setup'),
      stageTitle: st ? `${st.rodada}: ${st.titulo}` : (r.game.status === 'ended' ? 'Encerrado' : 'Preparação'),
      telaoCode: r.telaoCode || '',
      provider: r.storage.provider || '',
      connected: !!r.storage.connected,
      root: r.storage.root || '',
      storage: {
        provider: r.storage.provider,
        connected: !!r.storage.connected,
        root: r.storage.root || '',
        seeded: !!r.storage.seeded,
      },
      filesCount,
      brainTotal: filesCount,
      ordersCount: (r.derived && r.derived.orders && r.derived.orders.length) || 0,
      mesasOnline,
      onlineTotal,
      agentesAtivos,
      kpis: {
        carteira: k.carteira ?? null,
        receitaRealizada: k.receitaRealizada ?? null,
        resultado: k.resultado ?? null,
        caixa: k.caixa ?? null,
        alertas: k.alertas ?? 0,
      },
      codes: {
        telao: r.telaoCode,
        mesas: Object.fromEntries(Mo.de(r).AREA_KEYS.map(ak => [ak, r.mesas[ak] ? r.mesas[ak].code : ''])),
      },
    });
  }
  return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// ---------------- Cenários (biblioteca do admin) ----------------
app.get('/api/admin/cenarios', adminAuth.requireAdmin, (req, res) => { res.json({ cenarios: Scen.todos().map(Scen.resumo) }); });
app.get('/api/admin/cenarios/:id', adminAuth.requireAdmin, (req, res) => {
  const sc = Scen.porId(req.params.id); if (!sc) return res.status(404).json({ erro: 'Cenário não encontrado' });
  res.json({ cenario: sc, validacao: Scen.validar(sc), ensaio: Scen.ensaiar(sc), resumo: Scen.resumo(sc) });
});
app.put('/api/admin/cenarios/:id/publico', adminAuth.requireAdmin, (req, res) => {
  try {
    const r = Scen.definirPublico(req.params.id, !!req.body.publico, req.authUser.email);
    adminConfig.logAccess({ type: 'admin_cenario', email: req.authUser.email, detail: `Cenário ${req.params.id} ${req.body.publico ? 'público' : 'privado'}` });
    res.json({ ok: true, resumo: r });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/admin/cenarios/importar', adminAuth.requireAdmin, (req, res) => {
  try { res.json({ ok: true, ...Scen.importar(req.body.cenario || req.body.json, req.authUser.email) }); } catch (e) { res.status(400).json({ erro: e.message }); }
});
app.post('/api/admin/cenarios/gerar', adminAuth.requireAdmin, async (req, res) => {
  try {
    if (!llm.enabled()) return res.status(400).json({ erro: 'IA do servidor não configurada: use a importação por JSON.' });
    const descricao = String(req.body.descricao || '').slice(0, 2000);
    if (descricao.length < 20) return res.status(400).json({ erro: 'Descreva a empresa em pelo menos uma frase' });
    const modelo = JSON.stringify(Scen.porId('sankofa'));
    const proposta = await llm.askJson(`Monte um cenário do business game no MESMO formato JSON deste modelo, para a empresa descrita abaixo. Tudo fictício, sem nomes reais. De 2 a 8 mesas, 4 rodadas, uma virada na rodada 2, gabarito por estado que feche com as fórmulas e um registro esperado para cada mesa que grava em cada rodada. Use um id novo em minúsculas.\n\nEMPRESA: ${descricao}\n\nMODELO:\n${modelo}`, { perfil: 'profundo', maxOutputTokens: 8000 });
    res.json({ ok: true, ...Scen.importar(proposta, req.authUser.email), origem: 'ia' });
  } catch (e) { res.status(400).json({ erro: e.message }); }
});

// ---------------- Painel do admin: leituras no formato que a tela usa ----------------
// A tela do painel (public/admin.js) usa nomes de campo próprios (model, profiles, ga4Enabled...).
// Estas rotas traduzem do formato do servidor (adminConfig) e as rotas PUT aceitam os dois formatos.
function aiParaPainel() {
  const ov = adminConfig.getAiOverrides(); const c = llm.cfg();
  const perfil = (k, thinking) => ({ thinking, timeoutMs: ov.timeoutMs || llm.PERFIS[k].timeoutMs, maxOutputTokens: ov.maxOutputTokens || 0 });
  const isEnabled = llm.enabled();
  return {
    ok: true,
    config: { model: ov.primaryModel || '', fallbackModel: ov.fallbackModel || '', autoInfer: ov.autoInfer !== false, agentAiText: ov.agentAiText !== false,
      profiles: { analista: perfil('analista', ov.thinkingBalanced || 'medium'), extracao: perfil('extracao', ov.thinkingFast || 'low'), arquivista: perfil('arquivista', ov.thinkingFast || 'low'), agente: perfil('agente', ov.thinkingFast || 'low') } },
    effective: { model: llm.normalizeGeminiModel(c.model) || llm.DEFAULT_GEMINI_MODEL, fallbackModel: llm.normalizeGeminiModel(ov.fallbackModel) || llm.DEFAULT_FALLBACK_MODEL, provider: c.provider || null, enabled: isEnabled, apiKeyConfigured: isEnabled },
    defaultProfiles: Object.fromEntries(Object.entries(llm.PERFIS).map(([k, v]) => [k, { thinking: v.thinking, timeoutMs: v.timeoutMs, maxOutputTokens: v.maxTokens }])),
    recommendedModels: adminConfig.RECOMMENDED_GEMINI_MODELS,
    secretStatus: llm.secretStatus(),
  };
}
function aiDoPainel(body = {}) {
  const p = { ...body };
  if (body.model !== undefined && body.primaryModel === undefined) p.primaryModel = body.model;
  const pr = body.profiles || {};
  if (pr.analista && pr.analista.thinking) p.thinkingBalanced = pr.analista.thinking;
  const rapido = (pr.agente && pr.agente.thinking) || (pr.extracao && pr.extracao.thinking);
  if (rapido) p.thinkingFast = rapido;
  const t = pr.analista && Number(pr.analista.timeoutMs);
  if (t) p.timeoutMs = Math.min(120000, Math.max(3000, t));
  const m = pr.analista && Number(pr.analista.maxOutputTokens);
  if (m >= 128 && m <= 8192) p.maxOutputTokens = m;
  delete p.model; delete p.profiles;
  return p;
}
function analyticsParaPainel() {
  const a = adminConfig.getAnalyticsConfig();
  return { ...a, ga4Enabled: !!(a.enabled && a.ga4MeasurementId), gtmEnabled: !!(a.enabled && a.gtmContainerId), metaPixelEnabled: !!(a.enabled && a.metaPixelId) };
}
function analyticsDoPainel(body = {}) {
  if (body.ga4Enabled === undefined && body.gtmEnabled === undefined && body.metaPixelEnabled === undefined) return body;
  const p = { ...body };
  p.ga4MeasurementId = body.ga4Enabled ? body.ga4MeasurementId || '' : '';
  p.gtmContainerId = body.gtmEnabled ? body.gtmContainerId || '' : '';
  p.metaPixelId = body.metaPixelEnabled ? body.metaPixelId || '' : '';
  p.enabled = !!(body.ga4Enabled || body.gtmEnabled || body.metaPixelEnabled);
  delete p.ga4Enabled; delete p.gtmEnabled; delete p.metaPixelEnabled;
  return p;
}
const promptsLista = () => Object.values(adminConfig.getPromptsWithMeta());
app.get('/api/admin/ai', adminAuth.requireAdmin, (req, res) => res.json(aiParaPainel()));
app.get('/api/admin/prompts', adminAuth.requireAdmin, (req, res) => res.json({ ok: true, prompts: promptsLista() }));
app.get('/api/admin/analytics', adminAuth.requireAdmin, (req, res) => res.json({ ok: true, analytics: analyticsParaPainel() }));
app.get('/api/admin/accesses', adminAuth.requireAdmin, (req, res) => res.json({ ok: true, logs: adminConfig.queryAccessLogs({ limit: Math.min(Number(req.query.limit) || 500, 2000) }) }));
app.put('/api/admin/prompts/:key', adminAuth.requireAdmin, (req, res) => {
  try {
    const key = req.params.key;
    if (!adminConfig.DEFAULT_PROMPTS_META[key]) return res.status(404).json({ ok: false, erro: 'Prompt desconhecido' });
    if (req.body && req.body.reset) adminConfig.resetPrompt(key, req.authUser.email);
    else adminConfig.updatePrompts({ [key]: String((req.body && req.body.text) || '') }, req.authUser.email);
    adminConfig.logAccess({ type: 'admin_prompts_update', email: req.authUser.email, name: req.authUser.name, role: 'admin', route: '#/admin', detail: `Prompt ${key} ${req.body && req.body.reset ? 'restaurado' : 'atualizado'}`, userAgent: req.headers['user-agent'] || '' });
    const prompts = promptsLista();
    res.json({ ok: true, prompts, prompt: prompts.find(x => x.key === key) });
  } catch (e) { res.status(e.statusCode || 400).json({ ok: false, erro: e.message }); }
});

app.get('/api/admin/overview', adminAuth.requireAdmin, (req, res) => {
  const rooms = summarizeActiveRoomsForAdmin();
  res.json({
    ok: true,
    me: req.authUser,
    ai: {
      overrides: adminConfig.getAiOverrides(),
      secretStatus: llm.secretStatus(),
      recommendedModels: adminConfig.RECOMMENDED_GEMINI_MODELS,
      activeSummary: llm.info(),
    },
    prompts: adminConfig.getPromptsWithMeta(),
    analytics: adminConfig.getAnalyticsConfig(),
    roles: adminConfig.listRoles(),
    activeRooms: rooms,
    accessLogs: adminConfig.queryAccessLogs({ limit: 300 }),
    storage: adminConfig.getStorageDiagnostics(store),
  });
});

app.put('/api/admin/ai', adminAuth.requireAdmin, (req, res) => {
  try {
    const overrides = adminConfig.updateAiConfig(aiDoPainel(req.body || {}), req.authUser.email);
    adminConfig.logAccess({
      type: 'admin_ai_config',
      email: req.authUser.email,
      name: req.authUser.name,
      role: 'admin',
      route: '#/admin',
      detail: `IA atualizada: modelo=${overrides.primaryModel || 'padrão'}, fallback=${overrides.fallbackModel || 'padrão'}`,
      userAgent: req.headers['user-agent'] || '',
    });
    const painel = aiParaPainel();
    res.json({
      ok: true,
      overrides,
      secretStatus: llm.secretStatus(),
      activeSummary: llm.info(),
      config: painel.config,
      effective: painel.effective,
    });
  } catch (e) {
    res.status(e.statusCode || 400).json({ ok: false, erro: e.message });
  }
});

app.post('/api/admin/ai/test', adminAuth.requireAdmin, async (req, res) => {
  const result = await llm.testConnection();
  res.json(result);
});

app.put('/api/admin/prompts', adminAuth.requireAdmin, (req, res) => {
  try {
    const prompts = adminConfig.updatePrompts((req.body && req.body.prompts) || req.body || {}, req.authUser.email);
    adminConfig.logAccess({
      type: 'admin_prompts_update',
      email: req.authUser.email,
      name: req.authUser.name,
      role: 'admin',
      route: '#/admin',
      detail: 'Prompts da aplicação atualizados',
      userAgent: req.headers['user-agent'] || '',
    });
    res.json({ ok: true, prompts });
  } catch (e) {
    res.status(e.statusCode || 400).json({ ok: false, erro: e.message });
  }
});

app.post('/api/admin/prompts/reset', adminAuth.requireAdmin, (req, res) => {
  try {
    const key = String((req.body && req.body.key) || 'all');
    const prompts = adminConfig.resetPrompt(key, req.authUser.email);
    adminConfig.logAccess({
      type: 'admin_prompts_reset',
      email: req.authUser.email,
      name: req.authUser.name,
      role: 'admin',
      route: '#/admin',
      detail: `Prompt restaurado para padrão: ${key}`,
      userAgent: req.headers['user-agent'] || '',
    });
    res.json({ ok: true, prompts });
  } catch (e) {
    res.status(e.statusCode || 400).json({ ok: false, erro: e.message });
  }
});

app.put('/api/admin/analytics', adminAuth.requireAdmin, (req, res) => {
  try {
    const analytics = adminConfig.updateAnalyticsConfig(analyticsDoPainel(req.body || {}), req.authUser.email);
    adminConfig.logAccess({
      type: 'admin_analytics_config',
      email: req.authUser.email,
      name: req.authUser.name,
      role: 'admin',
      route: '#/admin',
      detail: `Analytics atualizado (ativo=${analytics.enabled})`,
      userAgent: req.headers['user-agent'] || '',
    });
    res.json({ ok: true, analytics: { ...analytics, ...analyticsParaPainel() }, publicAnalytics: adminConfig.getPublicConfig().analytics });
  } catch (e) {
    res.status(e.statusCode || 400).json({ ok: false, erro: e.message });
  }
});

app.get('/api/admin/roles', adminAuth.requireAdmin, (req, res) => {
  res.json({ ok: true, roles: adminConfig.listRoles() });
});

app.put('/api/admin/roles', adminAuth.requireAdmin, (req, res) => {
  try {
    const b = req.body || {};
    const entry = adminConfig.setUserRole({
      targetEmail: b.email,
      role: b.role,
      name: b.name || b.displayName,
      displayName: b.displayName || b.name,
      actorEmail: req.authUser.email,
    });
    adminConfig.logAccess({
      type: 'admin_role_change',
      email: req.authUser.email,
      name: req.authUser.name,
      role: 'admin',
      route: '#/admin',
      detail: `Permissão de ${entry.email} definida como ${entry.role}`,
      userAgent: req.headers['user-agent'] || '',
    });
    res.json({ ok: true, entry, roles: adminConfig.listRoles() });
  } catch (e) {
    res.status(e.statusCode || 400).json({ ok: false, erro: e.message });
  }
});

app.get('/api/admin/access-logs', adminAuth.requireAdmin, (req, res) => {
  const logs = adminConfig.queryAccessLogs({
    type: req.query.type,
    email: req.query.email,
    domain: req.query.domain,
    search: req.query.search,
    fromTs: req.query.fromTs,
    toTs: req.query.toTs,
    limit: req.query.limit || 500,
  });
  res.json({ ok: true, logs });
});

app.get('/api/admin/rooms', adminAuth.requireAdmin, (req, res) => {
  res.json({ ok: true, rooms: summarizeActiveRoomsForAdmin() });
});

app.get('/api/admin/rooms/:id', adminAuth.requireAdmin, (req, res) => {
  const room = store.rooms.get(req.params.id);
  if (!room) return res.status(404).json({ ok: false, erro: 'Sala não encontrada em memória' });
  const files = (room.brain && room.brain.files ? room.brain.files : []).map(f => ({
    path: f.path,
    name: f.name,
    area: f.area,
    kind: f.kind,
    size: (room._texts && room._texts[f.path] && room._texts[f.path].text ? room._texts[f.path].text.length : 0),
    preview: (room._texts && room._texts[f.path] && room._texts[f.path].text ? room._texts[f.path].text.slice(0, 600) : ''),
  }));
  res.json({
    ok: true,
    room: {
      id: room.id,
      name: room.name,
      ownerKey: room.ownerKey,
      createdAt: room.createdAt,
      status: room.game.status,
      stageIndex: room.game.stageIndex,
      storage: room.storage,
      kpis: room.derived && room.derived.kpis,
      orders: room.derived && room.derived.orders,
      decisions: room.decisions,
      teamDecisions: room.teamDecisions,
      timeline: (room.timeline || []).slice(-60),
      files,
    },
  });
});

// ---------------- Company Brain em banco: pipeline de dados e auditoria (administrador do ambiente) ----------------
const atorAdmin = req => ({ tipo: 'admin', nome: (req.authUser && (req.authUser.name || req.authUser.email)) || 'admin', email: (req.authUser && req.authUser.email) || null });
const cbRota = fn => async (req, res) => { try { await fn(req, res); } catch (e) { res.status(e.status || 400).json({ ok: false, erro: e.message }); } };
app.get('/api/admin/cb/status', adminAuth.requireAdmin, cbRota(async (req, res) => {
  const c = BrainDB.config();
  let brains = []; let erro = null;
  try { brains = await BrainDB.listarBrains(); } catch (e) { erro = e.message; }
  const salas = new Map([...store.rooms.values()].map(r => [r.id, r]));
  brains = brains.map(b => ({ ...b, salaAtiva: !!(b.roomId && salas.has(b.roomId)), salaStatus: b.roomId && salas.has(b.roomId) ? salas.get(b.roomId).game.status : null }));
  let retencao = []; try { retencao = (await BrainDB.candidatosRetencao()).map(b => b.brainId); } catch (_) {}
  res.json({ ok: true, config: c, firestore: { projeto: adminAuth.getFirebaseProjectId(), banco: adminAuth.firestoreDatabaseId() }, brains, retencao, erro });
}));
app.post('/api/admin/cb/diagnostico', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, ...(await BrainDB.diagnostico()) })));
app.get('/api/admin/cb/brains/:id', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, status: await BrainDB.status(req.params.id), documentos: await BrainDB.documentos(req.params.id) })));
app.get('/api/admin/cb/brains/:id/versoes', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, versoes: await BrainDB.versoes(req.params.id, String(req.query.caminho || '')) })));
app.get('/api/admin/cb/brains/:id/auditoria', adminAuth.requireAdmin, cbRota(async (req, res) => {
  const limite = Math.max(1, Math.min(500, Number(req.query.limite) || 100));
  const antesDeSeq = req.query.antes ? Number(req.query.antes) : null;
  let lista = await BrainDB.auditoria(req.params.id, { limite: req.query.acao || req.query.mesa || req.query.ator ? 500 : limite, antesDeSeq });
  if (req.query.acao) lista = lista.filter(e => e.acao === req.query.acao);
  if (req.query.ator) lista = lista.filter(e => e.ator && e.ator.tipo === req.query.ator);
  if (req.query.mesa) lista = lista.filter(e => (e.alvo && String(e.alvo.path || '').startsWith(String(req.query.mesa))) || (e.detalhes && e.detalhes.mesa === req.query.mesa));
  res.json({ ok: true, registros: lista.slice(0, limite) });
}));
app.get('/api/admin/cb/brains/:id/auditoria/verificar', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, verificacao: await BrainDB.verificarAuditoria(req.params.id) })));
app.get('/api/admin/cb/brains/:id/auditoria.:fmt', adminAuth.requireAdmin, cbRota(async (req, res) => {
  const lista = (await BrainDB.auditoria(req.params.id, { limite: 100000 })).reverse();
  if (req.params.fmt === 'jsonl') { res.set('Content-Type', 'application/x-ndjson; charset=utf-8'); res.set('Content-Disposition', `attachment; filename="auditoria-${req.params.id}.jsonl"`); return res.send(lista.map(e => JSON.stringify(e)).join('\n') + '\n'); }
  const q = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const linhas = [['seq', 'em', 'acao', 'ator_tipo', 'ator', 'ia', 'via', 'caminho', 'versao', 'detalhes', 'hash_conteudo', 'hash_anterior', 'hash'].join(';')]
    .concat(lista.map(e => [e.seq, e.em, e.acao, e.ator && e.ator.tipo, e.ator && e.ator.nome, e.ator && e.ator.ia, e.via, e.alvo && e.alvo.path, e.alvo && e.alvo.versao, JSON.stringify(e.detalhes || {}), e.hashConteudo, e.hashAnterior, e.hash].map(q).join(';')));
  res.set('Content-Type', 'text/csv; charset=utf-8'); res.set('Content-Disposition', `attachment; filename="auditoria-${req.params.id}.csv"`);
  res.send('﻿' + linhas.join('\n'));
}));
app.get('/api/admin/cb/brains/:id/exportar', adminAuth.requireAdmin, cbRota(async (req, res) => {
  const buf = await BrainDB.exportar(req.params.id, atorAdmin(req));
  res.set('Content-Type', 'application/zip'); res.set('Content-Disposition', `attachment; filename="company-brain-${req.params.id}.zip"`); res.send(buf);
}));
app.post('/api/admin/cb/brains/:id/reindexar', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, status: await BrainDB.reindexar(req.params.id, atorAdmin(req)) })));
app.post('/api/admin/cb/brains/:id/reprocessar', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, status: await BrainDB.reprocessarFalhas(req.params.id, atorAdmin(req)) })));
app.post('/api/admin/cb/brains/:id/pausar', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, status: await BrainDB.pausar(req.params.id, !!(req.body && req.body.pausado), atorAdmin(req)) })));
app.post('/api/admin/cb/brains/:id/modo', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, status: await BrainDB.definirModo(req.params.id, req.body && req.body.modo, atorAdmin(req)) })));
app.post('/api/admin/cb/brains/:id/teste-busca', adminAuth.requireAdmin, cbRota(async (req, res) => {
  const pergunta = String((req.body && req.body.pergunta) || '').trim().slice(0, 300);
  if (!pergunta) throw new Error('Escreva uma pergunta');
  const r = await BrainDB.buscar(req.params.id, pergunta, { k: 8 });
  await BrainDB.auditar(req.params.id, { ator: atorAdmin(req), acao: 'teste_busca', via: 'admin', detalhes: { pergunta, modo: r.modo, resultados: r.hits.map(h => h.path) } });
  res.json({ ok: true, ...r });
}));
app.post('/api/admin/cb/brains/:id/expurgar', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, status: await BrainDB.expurgar(req.params.id, { ator: atorAdmin(req), confirmacao: req.body && req.body.confirmacao, incluirAuditoria: !!(req.body && req.body.incluirAuditoria) }) })));
app.get('/api/admin/cb/politica', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, politica: BrainDB.getPolitica() })));
app.put('/api/admin/cb/politica', adminAuth.requireAdmin, cbRota(async (req, res) => res.json({ ok: true, politica: BrainDB.setPolitica(req.body || {}) })));

app.get('/api/admin/rooms/:id/inspect', adminAuth.requireAdmin, (req, res) => {
  const room = store.rooms.get(req.params.id);
  if (!room) return res.status(404).json({ ok: false, erro: 'Sala não encontrada em memória' });
  const files = (room.brain && room.brain.files ? room.brain.files : []).map(f => ({
    path: f.path,
    name: f.name,
    area: f.area,
    kind: f.kind,
    size: (room._texts && room._texts[f.path] && room._texts[f.path].text ? room._texts[f.path].text.length : (f.size || 0)),
    preview: (room._texts && room._texts[f.path] && room._texts[f.path].text ? room._texts[f.path].text.slice(0, 600) : ''),
  }));
  const requestedFile = String(req.query.file || '').trim();
  let fileText = null;
  if (requestedFile && room._texts && room._texts[requestedFile] && typeof room._texts[requestedFile].text === 'string') {
    fileText = room._texts[requestedFile].text;
  }
  res.json({
    ok: true,
    snapshot: game.exportSnapshot(room),
    files,
    fileText,
  });
});

app.post('/api/admin/rooms/:id/action', adminAuth.requireAdmin, async (req, res) => {
  const room = store.rooms.get(req.params.id);
  if (!room) return res.status(404).json({ ok: false, erro: 'Sala não encontrada em memória' });
  const action = String((req.body && req.body.action) || '');
  try {
    if (action === 'delete') {
      const roomName = room.name;
      store.rooms.delete(req.params.id);
      store.save();
      adminConfig.logAccess({
        type: 'admin_game_delete',
        email: req.authUser.email,
        name: req.authUser.name,
        role: 'admin',
        route: '#/admin',
        roomCode: req.params.id,
        detail: `Sala "${roomName}" removida da memória do servidor`,
        userAgent: req.headers['user-agent'] || '',
      });
      return res.json({ ok: true, rooms: summarizeActiveRoomsForAdmin() });
    }
    if (action === 'pause') game.pause(room);
    else if (action === 'resume') game.resume(room);
    else if (action === 'next') await game.next(room);
    else if (action === 'prev') await game.prev(room);
    else if (action === 'scan') await game.scan(room, true, { onAiUpdate: () => broadcast(room) });
    else if (action === 'end') {
      room.game.status = 'ended';
      room.game.remainingMs = 0;
      game.log(room, 'etapa', 'Jogo encerrado pelo administrador');
      store.save();
    } else {
      return res.status(400).json({ ok: false, erro: 'Ação desconhecida' });
    }
    broadcast(room);
    adminConfig.logAccess({
      type: 'admin_game_action',
      email: req.authUser.email,
      name: req.authUser.name,
      role: 'admin',
      route: '#/admin',
      roomCode: room.id,
      detail: `Ação "${action}" executada na sala "${room.name}"`,
      userAgent: req.headers['user-agent'] || '',
    });
    res.json({ ok: true, rooms: summarizeActiveRoomsForAdmin() });
  } catch (e) {
    res.status(400).json({ ok: false, erro: e.message || 'Falha ao executar ação na sala' });
  }
});

app.delete('/api/admin/rooms/:id', adminAuth.requireAdmin, (req, res) => {
  const room = store.rooms.get(req.params.id);
  if (!room) return res.status(404).json({ ok: false, erro: 'Sala não encontrada em memória' });
  const roomName = room.name;
  store.rooms.delete(req.params.id);
  store.save();
  adminConfig.logAccess({
    type: 'admin_game_delete',
    email: req.authUser.email,
    name: req.authUser.name,
    role: 'admin',
    route: '#/admin',
    roomCode: req.params.id,
    detail: `Sala "${roomName}" removida da memória do servidor`,
    userAgent: req.headers['user-agent'] || '',
  });
  res.json({ ok: true, rooms: summarizeActiveRoomsForAdmin() });
});

app.get('/api/admin/storage', adminAuth.requireAdmin, (req, res) => {
  const name = String(req.query.file || '').trim();
  if (!name) {
    const diag = adminConfig.getStorageDiagnostics(store);
    return res.json({ ok: true, ...diag, storage: diag });
  }
  const allowedFiles = {
    'data/rooms.json': path.join(__dirname, '..', 'data', 'rooms.json'),
    'data/admin-config.json': path.join(__dirname, '..', 'data', 'admin-config.json'),
    'data/access-logs.json': path.join(__dirname, '..', 'data', 'access-logs.json'),
  };
  const target = allowedFiles[name];
  if (!target) return res.status(400).json({ ok: false, erro: 'Arquivo de diagnóstico não permitido' });
  let content = null;
  try {
    if (fs.existsSync(target)) {
      const raw = JSON.parse(fs.readFileSync(target, 'utf8'));
      if (name === 'data/rooms.json' && Array.isArray(raw)) {
        content = raw.map(r => ({
          id: r.id,
          name: r.name,
          createdAt: r.createdAt,
          game: r.game,
          storage: r.storage,
          filesCount: (r.brain && r.brain.files && r.brain.files.length) || 0,
        }));
      } else {
        content = raw;
      }
    }
  } catch (e) {
    return res.status(500).json({ ok: false, erro: e.message });
  }
  res.json({ ok: true, file: name, content });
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
    // Volta da pessoa à mesa: o aparelho guarda o id e o token do check-in.
    if (role === 'mesa' && msg.pid && msg.token) {
      const pessoa = P.porToken(room, String(msg.pid), String(msg.token));
      if (pessoa && pessoa.mesa === area) { socket.data.pid = pessoa.id; P.marcarPresenca(room, pessoa.id, true); }
    }
    socket.join(`room:${room.id}`);
    adminConfig.logAccess({
      type: role === 'owner' ? 'room_owner_join' : role === 'telao' ? 'room_telao_join' : 'room_mesa_join',
      roomCode: room.id,
      route: role === 'owner' ? '#/sala' : role === 'telao' ? '#/telao' : '#/mesa',
      detail: `Conexão na sala "${room.name}" como ${role}${area ? ` (${area})` : ''}`,
    });
    done({ ok: true, role, area, roomId: room.id, pid: socket.data.pid || null });
    broadcast(room);
  });

  const mesaOnly = (fn) => async (payload, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room || socket.data.role !== 'mesa') return done({ ok: false, erro: 'Ação da mesa' });
    try { const r = await fn(room, payload || {}); done({ ok: true, ...(r || {}) }); } catch (e) { done({ ok: false, erro: e.message }); }
    broadcast(room);
  };
  socket.on('mesa:decisoes-direcao', mesaOnly(async (room, p) => {
    const area = socket.data.area; Cond.ensure(room);
    if (room.game.direcao.exercidaPor !== area) throw new Error('A direção está com o mediador');
    if (room.mesas[area].agente) throw new Error('Agente de IA não exerce a direção');
    if (!P.podeDecidir(room, area, socket.data.pid)) throw new Error('Só a liderança da mesa registra as decisões da direção');
    const pessoa = socket.data.pid && room.participants && room.participants[socket.data.pid];
    await game.recordDecisions(room, p.rows, { mesa: area, autor: pessoa ? P.primeiroNome(pessoa.nome) : null });
    return {};
  }));
  const pessoaAtual = room => socket.data.pid && room.participants && room.participants[socket.data.pid];
  socket.on('mesa:declarar-ia', mesaOnly(async (room, p) => { const pe = P.declararIA(room, socket.data.area, socket.data.pid, { ia: p.ia, funcao: p.funcao }); store.save(); return { eu: P.publico(pe) }; }));
  socket.on('mesa:noticia-aberta', mesaOnly(async (room, p) => { const pe = pessoaAtual(room); News.marcarAberta(room, String(p.id || ''), socket.data.area, pe ? P.primeiroNome(pe.nome) : 'mesa'); return {}; }));
  socket.on('mesa:rascunho', mesaOnly(async (room, p) => ({ rascunho: Cx.criarRascunho(room, socket.data.area, pessoaAtual(room), { nome: p.nome, conteudo: p.conteudo }, 'colado') })));
  socket.on('mesa:inbox-revisar', mesaOnly(async (room, p) => ({ rascunho: Cx.revisar(room, socket.data.area, socket.data.pid, p.id, !!p.aprovar, p.motivo) })));
  socket.on('mesa:inbox-publicar', mesaOnly(async (room, p) => ({ rascunho: await Cx.publicar(room, socket.data.area, socket.data.pid, p.id, game) })));
  socket.on('mesa:gravacao-decidir', mesaOnly(async (room, p) => ({ rascunho: await Cx.decidirGravacao(room, socket.data.area, socket.data.pid, p.id, !!p.confirmar, p.motivo, game) })));
  socket.on('mesa:versao-reverter', mesaOnly(async (room, p) => ({ reversao: await Cx.reverterArquivo(room, socket.data.area, socket.data.pid, p.nome, p.motivo, game) })));
  socket.on('mesa:checkin-pessoa', mesaOnly(async (room, p) => {
    const r = P.checkin(room, socket.data.area, p);
    socket.data.pid = r.participante.id;
    P.marcarPresenca(room, r.participante.id, true);
    store.save();
    return { pid: r.participante.id, token: r.participante.token, retomado: r.retomado, participante: P.publico(r.participante) };
  }));
  socket.on('mesa:assumir-lideranca', mesaOnly(async room => {
    const st = game.stage(room);
    const rest = game.remaining(room);
    const decidida = !!(st && (room.teamDecisions || []).some(d => d.stage === st.id && d.area === socket.data.area));
    const r = P.assumirLideranca(room, socket.data.area, socket.data.pid, { tempoEstourado: typeof rest === 'number' && rest < 0, decidida });
    store.save();
    return { motivo: r.motivo || null };
  }));
  socket.on('mesa:ia-confirmar', mesaOnly(async (room, p) => game.confirmarCheckinIA(room, socket.data.area, socket.data.pid, p.text, p.via || 'colado')));
  socket.on('mesa:mcp-executar', mesaOnly(async (room, p) => Cx.executarPonteMcp(room, socket.data.area, socket.data.pid, p || {}, { game, broadcast, base: oauth.baseUrl() })));
  socket.on('mesa:confirmar-proposta', mesaOnly(async room => {
    const st = game.stage(room);
    const prop = st && P.propostaDe(room, socket.data.area, st.id);
    if (!prop) throw new Error('Não há proposta para confirmar');
    if (!P.podeDecidir(room, socket.data.area, socket.data.pid)) throw new Error('Só a liderança confirma a decisão');
    const d = await game.mesaDecisao(room, socket.data.area, prop, { pid: socket.data.pid, via: prop.via, ia: prop.ia });
    return { decisao: d };
  }));

  socket.on('admin:storage', ownerOnly(async (room, p) => {
    if (p.provider === 'banco') {
      const modo = p.config && p.config.modo === 'vetorizado' ? 'vetorizado' : 'texto';
      const st = await game.connectStorage(room, { provider: 'banco', config: { modo, brainId: (room.storage && room.storage.provider === 'banco' && room.storage.config && room.storage.config.brainId) || `sala-${room.id}` } });
      if (!st.connected) throw new Error(st.error || 'Falha ao abrir o Company Brain no banco');
      return { modo, banco: BrainDB.config() };
    }
    if (!['local', 'github'].includes(p.provider)) throw new Error('Use o botão de login para Google Drive e OneDrive');
    const st = await game.connectStorage(room, { provider: p.provider, config: p.config, token: p.token });
    if (!st.connected) throw new Error(st.error || 'Falha ao conectar');
  }));
  socket.on('admin:seed', ownerOnly(async room => { await game.seed(room); }));
  socket.on('admin:areas', ownerOnly(async (room, p) => {
    // Desmarcar uma mesa desliga o agente dela: a mesa fica inativa e recebe os dados sintéticos automáticos.
    Mo.de(room).AREA_KEYS.forEach(k => { if (typeof p[k] === 'boolean') { if (!p[k] && room.mesas[k].agente) agents.definirOperador(room, k, false); room.mesas[k].active = p[k]; } });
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
  socket.on('admin:conducao', ownerOnly(async (room, p) => Cond.acao(room, game, p.acao)));
  socket.on('admin:noticia', ownerOnly(async (room, p) => News.acaoMediador(room, game, p)));
  socket.on('admin:direcao', ownerOnly(async (room, p) => ({ direcao: Cond.configurarDirecao(room, p) })));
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
  socket.on('admin:spotlight', ownerOnly(async (room, p) => { room.game.spotlight = Mo.de(room).AREA_KEYS.includes(p.area) ? p.area : null; room.game.spotlightAt = Date.now(); store.save(); }));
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
    const ck = area && room.derived && room.derived.checks && room.derived.checks.prova1 && room.derived.checks.prova1[area];
    done({ ok: true, scanned, total: room.brain.files.length, lastScan: room.brain.lastScan, checkinOk: !!(ck && ck.some(c => c.ok && /check[\s_-]?in/i.test(c.nome || c.name || ''))), error: room.brain.error || null });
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
    try { const d = await game.mesaDecisao(room, socket.data.area, p || {}, { pid: socket.data.pid }); done({ ok: true, decisao: d, proposta: !!(d && d.proposta) }); broadcast(room); } catch (e) { done({ ok: false, erro: e.message }); }
  });
  socket.on('ctx', (_, ack) => { const room = ctx(); if (room && typeof ack === 'function') ack({ ok: true, text: game.contextFor(room, socket.data.area) }); });
  socket.on('rag', async (p, ack) => {
    const room = ctx(); const done = typeof ack === 'function' ? ack : () => {};
    if (!room) return done({ ok: false, erro: 'Sem sala' });
    const q = String((p && p.q) || '').slice(0, 400);
    if (!q.trim()) return done({ ok: false, erro: 'Escreva uma pergunta' });
    try { done({ ok: true, ...(await game.ragQuery(room, q, !!(p && p.llm), p && p.historico)) }); } catch (e) { done({ ok: false, erro: e.message }); }
  });
  socket.on('disconnect', () => { const room = ctx(); if (room) { if (socket.data.pid) P.marcarPresenca(room, socket.data.pid, false); broadcast(room); } });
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
// Condução automática: alerta de 3 min, avanço sem resposta e direção por substituição.
let conduzindo = false;
setInterval(async () => {
  if (conduzindo) return; conduzindo = true;
  try {
    for (const room of store.rooms.values()) {
      if (!['running', 'paused'].includes(room.game.status)) continue;
      try { if (await Cond.tick(room, game)) { store.save(); broadcast(room); } } catch (e) { game.log(room, 'erro', `Condução: ${e.message}`); }
      try { if (await News.tick(room, game)) broadcast(room); } catch (e) { game.log(room, 'erro', `Notícias: ${e.message}`); }
      try { if (Cx.ehBanco(room) && Cx.expirarPendencias(room)) broadcast(room); } catch (_) {}
    }
  } finally { conduzindo = false; }
}, 1000).unref();
// Retenção de dados pessoais: verifica na subida e a cada hora.
const reterDados = () => { let mudou = false; for (const room of store.rooms.values()) if (P.aplicarRetencao(room)) mudou = true; if (mudou) store.save(); };
reterDados();
setInterval(reterDados, 3600000).unref();
// Relógio: atualiza telas a cada 15 s (o cronômetro roda no navegador)
setInterval(() => { for (const room of store.rooms.values()) if (room.game.status === 'running') broadcast(room); }, 15000).unref();

const PORT = Number(process.env.PORT || 3000);
if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`Company Brain game em ${oauth.baseUrl()} (porta ${PORT})`));
}
module.exports = { app, server, io };
