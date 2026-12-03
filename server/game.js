// Motor do jogo: etapas, cartas, leitura do Company Brain, fotos, linha do tempo e estado público por papel.
const C = require('./content');
const store = require('./store');
const { makeProvider } = require('./providers');
const { FOLDERS, seedFiles } = require('./seed');
const { parseRegistro, extractLearning, stageRank } = require('./parser');
const { buildLedger, computeKpis } = require('./metrics');
const { isReadable } = require('./extract');
const rag = require('./rag');
const llm = require('./llm');

const AREA_BY_FOLDER = {};
C.AREA_KEYS.forEach(k => { AREA_BY_FOLDER[C.AREAS[k].pasta] = k; });
AREA_BY_FOLDER[C.CEO_AREA.pasta] = 'ceo';
AREA_BY_FOLDER['00_Conhecimento'] = 'conhecimento';

const stage = room => C.STAGES[room.game.stageIndex] || null;
const now = () => Date.now();
function log(room, type, text, area) {
  room.timeline.push({ at: now(), type, text, area: area || null, stage: stage(room) ? stage(room).id : null });
  if (room.timeline.length > 400) room.timeline.splice(0, room.timeline.length - 400);
}
function areaName(k) { return k === 'ceo' ? 'CEO' : (C.AREAS[k] ? C.AREAS[k].nome : k); }

// ---------------- Company Brain ----------------
async function connectStorage(room, { provider, config, token }) {
  room.storage = { provider, config: config || {}, connected: false, account: null, root: null, seeded: false, error: null, state: {} };
  if (provider === 'github' && token) room._secrets.githubToken = token;
  try {
    const p = makeProvider(room);
    const info = await p.info();
    Object.assign(room.storage, { connected: true, account: info.account, root: info.root });
    log(room, 'brain', `Company Brain conectado: ${info.root}`);
  } catch (e) { room.storage.error = e.message; }
  store.save();
  return room.storage;
}

async function seed(room) {
  const p = makeProvider(room);
  for (const f of FOLDERS) await p.ensureFolder(f);
  for (const f of seedFiles(room.name)) await p.writeText(f.path, f.content);
  room.storage.seeded = true;
  log(room, 'brain', 'Estrutura do Company Brain criada: Manual, pastas das mesas e kits.');
  store.save();
  await scan(room, true);
}

function classify(f) {
  const top = f.path.split('/')[0];
  const area = AREA_BY_FOLDER[top] || (f.path.includes('/') ? 'outro' : 'raiz');
  let kind = 'documento';
  if (area === 'conhecimento') kind = 'conhecimento';
  else if (/caixa de entrada/i.test(f.path)) kind = 'carta';
  else if (/^_kit/i.test(f.name) || f.name === 'LEIA-ME.md') kind = 'kit';
  else if (/registro/i.test(f.name)) kind = 'registro';
  else if (/check-?in/i.test(f.name)) kind = 'checkin';
  return { area, kind };
}

async function scan(room, force) {
  if (!room.storage.connected || room.brain.scanning) return;
  room.brain.scanning = true;
  try {
    const p = makeProvider(room);
    const files = await p.list();
    const seen = room.brain.seen || (room.brain.seen = {});
    room._texts = room._texts || {};
    const list = [];
    for (const f of files) {
      const meta = { ...f, ...classify(f) };
      const prev = seen[f.path];
      const changed = !prev || prev.version !== f.version;
      if (changed) seen[f.path] = { version: f.version, seenAt: now() };
      meta.seenAt = seen[f.path].seenAt;
      meta.seq = Date.parse(f.modified || '') || meta.seenAt;
      const cached = room._texts[f.path];
      if ((changed || !cached || cached.version !== f.version) && isReadable(f.name, f.mime) && (f.size || 0) < 1.5e6) {
        try { room._texts[f.path] = { version: f.version, text: await p.readText(f) }; } catch (e) { room._texts[f.path] = { version: f.version, text: '', error: e.message }; }
      }
      const firstScan = !room.brain.lastScan;
      if (changed && !firstScan && !['kit', 'conhecimento', 'carta'].includes(meta.kind) && (C.AREA_KEYS.includes(meta.area) || meta.area === 'ceo')) {
        log(room, 'arquivo', `${areaName(meta.area)} ${prev ? 'atualizou' : 'publicou'} "${f.name}"`, meta.area);
      }
      list.push(meta);
    }
    room.brain.files = list.sort((a, b) => a.path.localeCompare(b.path));
    room.brain.lastScan = now(); room.brain.error = null;
    derive(room);
  } catch (e) {
    room.brain.error = e.message;
  } finally { room.brain.scanning = false; store.save(); }
}

function derive(room) {
  const registros = []; const learnings = []; const parseErrors = [];
  for (const f of room.brain.files) {
    const t = room._texts[f.path] && room._texts[f.path].text;
    if (!t) continue;
    if (f.kind === 'registro' && (C.AREA_KEYS.includes(f.area) || f.area === 'ceo')) {
      const r = parseRegistro(t, f.area);
      registros.push({ area: f.area, rank: stageRank(f.name), seq: f.seq, file: f.path, rows: r.rows });
      r.errors.forEach(e => parseErrors.push({ file: f.path, area: f.area, erro: e }));
    }
    if (C.AREA_KEYS.includes(f.area) && f.kind !== 'kit' && f.kind !== 'carta') {
      const l = extractLearning(t);
      if (l) learnings.push({ area: f.area, file: f.path, name: f.name, rank: stageRank(f.name), text: l, at: f.seenAt });
    }
  }
  const ledger = buildLedger(registros);
  const { orders, kpis } = computeKpis(ledger);
  room.derived = { orders, kpis, learnings: learnings.sort((a, b) => a.rank - b.rank || a.at - b.at), registros: registros.map(r => ({ area: r.area, file: r.file, rows: r.rows.length })), parseErrors: parseErrors.slice(0, 30), checks: checks(room) };
}

function checks(room) {
  const out = {};
  C.STAGES.forEach(st => {
    out[st.id] = {};
    C.AREA_KEYS.forEach(k => {
      const { salvar } = C.stageMesa(st, k);
      out[st.id][k] = salvar.map(s => {
        const re = new RegExp(s.match, 'i');
        const f = room.brain.files.find(x => x.area === k && re.test(x.name));
        return { nome: s.nome, ok: !!f, file: f ? f.path : null, registro: !!s.registro };
      });
    });
  });
  return out;
}

// ---------------- Jogo ----------------
function snapshot(room, label) {
  const k = room.derived.kpis || {};
  room.snapshots.push({ label, stage: stage(room) ? stage(room).id : null, at: now(), kpis: { ...k }, arquivos: room.brain.files.filter(f => C.AREA_KEYS.includes(f.area) || f.area === 'ceo').filter(f => !['kit', 'carta'].includes(f.kind)).length });
}

async function deliverCards(room) {
  const st = stage(room);
  if (!st || !st.cartas) return;
  for (const id of st.cartas) {
    if (room.game.delivered[id]) continue;
    const carta = C.CARTAS[id];
    room.game.delivered[id] = now();
    log(room, 'carta', `Carta ${id} · ${carta.titulo} entregue a ${carta.para.map(areaName).join(', ')}`);
    if (room.storage.connected) {
      try {
        const p = makeProvider(room);
        for (const k of carta.para) await p.writeText(`${C.AREAS[k].pasta}/Caixa de entrada/${carta.arquivo}`, `# Carta ${id} · ${carta.titulo}\n\n${carta.texto}\n`);
      } catch (e) { log(room, 'erro', `Não foi possível gravar a Carta ${id} no Company Brain: ${e.message}`); }
    }
  }
}

function setStage(room, idx) {
  room.game.stageIndex = idx; room.game.stageStartedAt = now(); room.game.remainingMs = null; room.game.spotlight = null;
  log(room, 'etapa', `Etapa: ${stage(room).titulo}`);
}
async function start(room) {
  if (room.game.status === 'running' || room.game.status === 'paused') return;
  await scan(room, true);
  snapshot(room, 'Antes (minuto zero)');
  room.game.status = 'running';
  setStage(room, 0);
  await deliverCards(room); store.save();
}
async function next(room) {
  const st = stage(room);
  if (!st) return start(room);
  await scan(room, true);
  snapshot(room, `Fim: ${st.titulo}`);
  if (room.game.stageIndex >= C.STAGES.length - 1) { room.game.status = 'ended'; log(room, 'etapa', 'Jogo encerrado'); store.save(); return; }
  setStage(room, room.game.stageIndex + 1);
  if (room.game.status === 'paused') room.game.status = 'running';
  await deliverCards(room); store.save();
}
function prev(room) { if (room.game.stageIndex > 0) { setStage(room, room.game.stageIndex - 1); if (room.game.status === 'ended') room.game.status = 'running'; store.save(); } }
function pause(room) {
  if (room.game.status !== 'running' || !stage(room)) return;
  room.game.remainingMs = remaining(room); room.game.status = 'paused'; store.save();
}
function resume(room) {
  if (room.game.status !== 'paused') return;
  const st = stage(room); room.game.stageStartedAt = now() - (st.min * 60000 - room.game.remainingMs); room.game.remainingMs = null; room.game.status = 'running'; store.save();
}
function remaining(room) {
  const st = stage(room); if (!st) return null;
  if (room.game.status === 'paused') return room.game.remainingMs;
  return st.min * 60000 - (now() - room.game.stageStartedAt);
}

async function recordDecisions(room, rows) {
  const clean = [];
  for (const r of rows || []) {
    if (!/^PED-\d{3}$/.test(r.pedido) || !C.VALORES.decisao.includes(r.decisao)) continue;
    const m = r.margem === '' || r.margem === null || r.margem === undefined ? '' : Number(String(r.margem).replace(',', '.'));
    room.decisions[r.pedido] = { decisao: r.decisao, margem: Number.isFinite(m) ? m : '' };
  }
  for (const [pedido, d] of Object.entries(room.decisions).sort()) clean.push(`${pedido};${d.decisao};${d.margem === '' ? '' : d.margem}`);
  const st = stage(room);
  const r1 = C.STAGES.findIndex(x => x.id === 'r1');
  const rodada = st && /^R\d/.test(st.rodada) ? st.rodada : (room.game.stageIndex < r1 ? 'R1' : 'R3');
  const text = `# Registro | CEO | ${rodada}\nAta de decisões gravada pelo aplicativo do jogo.\n\n\`\`\`registro\n${C.CEO_AREA.colunas.join(';')}\n${clean.join('\n')}\n\`\`\`\n`;
  const p = makeProvider(room);
  await p.writeText(`${C.CEO_AREA.pasta}/${rodada} - Registro CEO.md`, text);
  log(room, 'decisao', `CEO registrou decisões: ${Object.entries(room.decisions).map(([k, v]) => `${k} ${v.decisao}`).join(', ')}`, 'ceo');
  await scan(room, true);
}

async function planB(room, area, name, text) {
  if (!room.game.planB) throw new Error('O Plano B está desligado pelo mediador');
  const safe = String(name || '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 90) || 'Arquivo';
  const fname = /\.[a-z0-9]{2,4}$/i.test(safe) ? safe : safe + '.md';
  const p = makeProvider(room);
  await p.writeText(`${C.AREAS[area].pasta}/${fname}`, String(text || '').slice(0, 200000));
  log(room, 'arquivo', `${areaName(area)} salvou "${fname}" pelo Plano B (colado no app)`, area);
  await scan(room, true);
}

function contextFor(room, area) {
  const lines = ['CONTEXTO RECUPERADO DO COMPANY BRAIN (cópia manual: é o que um RAG faria automaticamente)', ''];
  const fmt = v => (v === null || v === undefined || v === '' ? '' : v);
  const o = room.derived.orders || [];
  if (o.length) {
    lines.push('Pedidos (versão vigente, consolidada dos registros):');
    lines.push('pedido;cliente;qtd;preco;desconto;prazo;status;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real;receita;custo;margem%;parecer;recebido;pago;decisao;contato;dia_entrega;entregues;nota;ocorrencia');
    o.forEach(x => lines.push([x.pedido, x.cliente, x.qtd, x.preco, x.desconto, x.prazo, x.status, x.estoque, x.compra, x.custo_compra, x.logistica, x.previsao, x.viabilidade, x.custo_real, x.receita, x.custo, x.margem === null ? '' : (x.margem * 100).toFixed(2), x.parecer, x.recebido, x.pago, x.decisao, x.contato, x.dia_entrega, x.entregues, x.nota, x.ocorrencia].map(fmt).join(';')));
    lines.push('');
  } else lines.push('Ainda não há registros de pedidos no Company Brain.', '');
  const recent = room.brain.files.filter(f => (C.AREA_KEYS.includes(f.area) || f.area === 'ceo') && !['kit'].includes(f.kind)).sort((a, b) => b.seq - a.seq).slice(0, 8);
  if (recent.length) {
    lines.push('Arquivos mais recentes:');
    for (const f of recent) {
      if (f.kind === 'carta' && area && C.AREAS[area] && !f.path.startsWith(C.AREAS[area].pasta)) continue; // cartas só para quem recebeu
      const t = (room._texts[f.path] && room._texts[f.path].text) || '';
      lines.push(`--- ${f.path} ---`, t.slice(0, 1200), '');
    }
  }
  lines.push('fonte: Company Brain AfroConnect');
  return lines.join('\n');
}

async function ragQuery(room, q, useLlm) {
  const docs = room.brain.files.filter(f => room._texts[f.path] && room._texts[f.path].text && f.kind !== 'kit').map(f => ({ path: f.path, area: f.area, text: room._texts[f.path].text }));
  const index = rag.buildIndex(docs);
  const hits = rag.search(index, q, 5);
  const prompt = rag.augmentedPrompt(q, hits);
  let answer = null, error = null;
  if (useLlm && llm.enabled()) { try { answer = await llm.ask(prompt); } catch (e) { error = e.message; } }
  return { q, chunks: index.n, docs: docs.length, hits, prompt, answer, error };
}

// ---------------- Estado público ----------------
function filesFor(room, role, area) {
  const all = room.brain.files.map(f => ({ path: f.path, name: f.name, area: f.area, kind: f.kind, size: f.size, modified: f.modified || new Date(f.seenAt).toISOString() }));
  if (role === 'owner') return all;
  if (role === 'mesa') return all.filter(f => f.area === area || f.area === 'conhecimento' || f.area === 'raiz' || (f.area === 'ceo' && f.kind === 'registro'));
  return all.filter(f => f.area === 'conhecimento' || f.area === 'raiz');
}

function publicState(room, role, area) {
  const st = stage(room);
  const isOwner = role === 'owner';
  const base = {
    role, area: area || null, now: now(),
    room: { id: room.id, name: room.name, createdAt: room.createdAt },
    mesas: Object.fromEntries(C.AREA_KEYS.map(k => [k, { active: room.mesas[k].active, code: isOwner ? room.mesas[k].code : undefined, online: (room._presence && room._presence[k]) || 0 }])),
    telaoCode: isOwner ? room.telaoCode : undefined,
    storage: { provider: room.storage.provider, connected: room.storage.connected, account: room.storage.account, root: room.storage.root, seeded: room.storage.seeded, error: isOwner ? room.storage.error : undefined, config: isOwner ? room.storage.config : undefined, hasGithubToken: isOwner ? !!room._secrets.githubToken : undefined },
    game: { status: room.game.status, stageIndex: room.game.stageIndex, remainingMs: remaining(room), stageMin: st ? st.min : null, spotlight: room.game.spotlight, spotlightAt: room.game.spotlightAt, planB: room.game.planB, delivered: Object.keys(room.game.delivered) },
    stages: C.STAGES.map(s => ({ id: s.id, titulo: s.titulo, rodada: s.rodada, fase: s.fase, min: s.min, conceito: s.conceito })),
    stage: st ? { id: st.id, titulo: st.titulo, rodada: st.rodada, fase: st.fase, min: st.min, conceito: st.conceito, ceo: st.ceo, cartas: st.cartas || [] } : null,
    brain: { lastScan: room.brain.lastScan, error: room.brain.error, scanning: room.brain.scanning, total: room.brain.files.length, porArea: Object.fromEntries([...C.AREA_KEYS, 'ceo'].map(k => [k, room.brain.files.filter(f => f.area === k && !['kit', 'carta'].includes(f.kind)).length])) },
    files: filesFor(room, role, area),
    checks: st ? room.derived.checks[st.id] : null,
    allChecks: room.derived.checks,
    kpis: room.derived.kpis, orders: room.derived.orders, snapshots: room.snapshots,
    learnings: room.derived.learnings, parseErrors: isOwner ? room.derived.parseErrors : (room.derived.parseErrors || []).filter(e => e.area === area),
    timeline: room.timeline.slice(-60).filter(ev => role === 'owner' || ev.type !== 'erro').map(ev => (ev.type === 'carta' && role !== 'owner' && /Carta B/.test(ev.text) && area !== 'ops' && room.game.stageIndex <= C.STAGES.findIndex(s => s.id === 'r2a') ? { ...ev, text: 'Uma carta foi entregue a uma das mesas' } : ev)),
    decisions: room.decisions,
    llm: llm.info(), desafio: C.DESAFIO7, perguntas: C.PERGUNTAS_CEO, code: C.CODE,
    areas: Object.fromEntries(C.AREA_KEYS.map(k => [k, { ...C.AREAS[k] }])),
  };
  if (role === 'mesa' && area) {
    const a = C.AREAS[area];
    base.mesa = { ...a, install: C.installPrompt(a), instr: st ? C.stageMesa(st, area) : null,
      cartas: Object.keys(room.game.delivered).filter(id => C.CARTAS[id].para.includes(area)).map(id => ({ id, titulo: C.CARTAS[id].titulo, texto: C.CARTAS[id].texto, fala: C.CARTAS[id].fala || null })) };
  }
  if (isOwner) {
    base.ownerView = { instr: st ? Object.fromEntries(C.AREA_KEYS.map(k => [k, C.stageMesa(st, k)])) : null,
      cartas: Object.keys(C.CARTAS).map(id => ({ id, titulo: C.CARTAS[id].titulo, para: C.CARTAS[id].para, delivered: !!room.game.delivered[id], texto: C.CARTAS[id].texto, fala: C.CARTAS[id].fala || null })) };
  }
  if (room.game.spotlight) base.spotlightFiles = room.brain.files.filter(f => f.area === room.game.spotlight && !['kit', 'carta'].includes(f.kind)).map(f => f.name);
  if (role === 'telao' && st && st.cartas) base.telaoCartas = st.cartas.filter(id => !C.CARTAS[id].silenciosa).map(id => ({ id, titulo: C.CARTAS[id].titulo, fala: C.CARTAS[id].fala || null }));
  return base;
}

module.exports = { connectStorage, seed, scan, start, next, prev, pause, resume, recordDecisions, planB, contextFor, ragQuery, publicState, log, stage };
