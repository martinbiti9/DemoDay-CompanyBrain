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

// Ordem das etapas da sala: as etapas-base e as rodadas extras lançadas pelo mediador.
function order(room) {
  if (!Array.isArray(room.game.order) || !room.game.order.length) room.game.order = C.STAGES.map(s => s.id);
  room.extras = room.extras || [];
  return room.game.order;
}
function stageById(room, id) {
  const base = C.STAGES.find(s => s.id === id);
  if (base) return base;
  const ex = (room.extras || []).find(e => `ex${e.n}` === id);
  if (!ex) return null;
  return { id, extra: ex, rodada: `Extra ${ex.n}`, titulo: `Rodada extra ${ex.n}: ${ex.titulo}`, fase: 'Rodada extra', min: ex.min, conceito: ex.conceito || C.EXTRA_CONCEITO,
    ceo: ['Leia a situação em voz alta e diga quais mesas são o alvo. As demais avaliam o impacto na própria área, sem depender do alvo.', 'Acompanhe as decisões e as entregas no painel das mesas.', 'No fim, peça a uma mesa para mostrar a fonte da resposta.'], cartas: [] };
}
const stagesOf = room => order(room).map(id => stageById(room, id)).filter(Boolean);
const stage = room => stagesOf(room)[room.game.stageIndex] || null;
const RANK_BY_ID = { abertura: 0.2, prova1: 0.3, conexao: 0.4, r1: 1, r2: 2, ceo: 2.2, r3: 3, r4: 4, pitch: 4.6, cockpit: 4.8 };
function rankOfStage(room, idx) {
  const st = stagesOf(room)[idx]; if (!st) return 0;
  if (st.extra) return st.extra.rank;
  return RANK_BY_ID[st.id] || 0;
}
// Ordem dos registros: etapa (R1 a R4, rodadas extras logo depois da etapa em que nasceram) e depois o horário do arquivo.
function rankFile(room, name) {
  const m = String(name || '').match(/^\s*EX(\d+)\b/i);
  if (m) { const ex = (room.extras || []).find(e => e.n === Number(m[1])); return (ex ? ex.rank : 5) + (/final/i.test(name) ? 0.05 : 0); }
  return stageRank(name);
}
function mesaInstr(room, st, area) { return st ? C.stageMesa(st, area) : null; }
const now = () => Date.now();
function log(room, type, text, area, extra) {
  room.timeline.push({ at: now(), type, text, area: area || null, stage: stage(room) ? stage(room).id : null, ...(extra || {}) });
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
  else if (/decis(õ|o)es do time/i.test(f.path)) kind = 'decisao';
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
      if (changed) seen[f.path] = { version: f.version, seenAt: now(), firstAt: prev ? (prev.firstAt || prev.seenAt) : now() };
      meta.seenAt = seen[f.path].seenAt; meta.firstAt = seen[f.path].firstAt || meta.seenAt;
      meta.seq = Date.parse(f.modified || '') || meta.seenAt;
      const cached = room._texts[f.path];
      if ((changed || !cached || cached.version !== f.version) && isReadable(f.name, f.mime) && (f.size || 0) < 1.5e6) {
        try { room._texts[f.path] = { version: f.version, text: await p.readText(f) }; } catch (e) { room._texts[f.path] = { version: f.version, text: '', error: e.message }; }
      }
      const firstScan = !room.brain.lastScan;
      if (changed && !firstScan && !['kit', 'conhecimento', 'carta', 'decisao'].includes(meta.kind) && (C.AREA_KEYS.includes(meta.area) || meta.area === 'ceo')) {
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
      registros.push({ area: f.area, rank: rankFile(room, f.name), seq: f.seq, file: f.path, rows: r.rows });
      r.errors.forEach(e => parseErrors.push({ file: f.path, area: f.area, erro: e }));
    }
    if (C.AREA_KEYS.includes(f.area) && !['kit', 'carta', 'decisao'].includes(f.kind)) {
      const l = extractLearning(t);
      if (l) learnings.push({ area: f.area, file: f.path, name: f.name, rank: rankFile(room, f.name), stage: stageForFile(room, f.area, f.name), text: l, at: f.seenAt });
    }
  }
  const ledger = buildLedger(registros);
  const { orders, kpis } = computeKpis(ledger);
  room.derived = { orders, kpis, learnings: learnings.sort((a, b) => a.rank - b.rank || a.at - b.at), registros: registros.map(r => ({ area: r.area, file: r.file, rows: r.rows.length })), parseErrors: parseErrors.slice(0, 30), checks: checks(room) };
}

function checks(room) {
  const out = {};
  const files = room.brain.files.filter(x => !['carta', 'kit', 'decisao'].includes(x.kind));
  stagesOf(room).forEach(st => {
    out[st.id] = {};
    C.AREA_KEYS.forEach(k => {
      out[st.id][k] = mesaInstr(room, st, k).salvar.map(sv => {
        const re = new RegExp(sv.match, 'i');
        const f = files.find(x => x.area === k && re.test(x.name));
        return { nome: sv.nome, ok: !!f, file: f ? f.path : null, registro: !!sv.registro };
      });
    });
  });
  return out;
}
// Etapa a que um arquivo pertence: a primeira cujo nome esperado combina com ele.
function stageForFile(room, area, name) {
  for (const st of stagesOf(room)) {
    if (!C.AREA_KEYS.includes(area)) break;
    if (mesaInstr(room, st, area).salvar.some(sv => new RegExp(sv.match, 'i').test(name))) return st.id;
  }
  return null;
}

// ---------------- Jogo ----------------
function snapshot(room, label) {
  const k = room.derived.kpis || {};
  room.snapshots.push({ label, stage: stage(room) ? stage(room).id : null, at: now(), kpis: { ...k }, arquivos: room.brain.files.filter(f => C.AREA_KEYS.includes(f.area) || f.area === 'ceo').filter(f => !['kit', 'carta', 'decisao'].includes(f.kind)).length });
}

// Ganchos chamados quando uma etapa começa (as cartas já foram entregues). Os agentes de IA usam isto.
const stageHooks = [];
function onStageStart(fn) { stageHooks.push(fn); }
async function deliverCards(room) {
  await entregarCartas(room);
  for (const fn of stageHooks) { try { fn(room); } catch (e) { log(room, 'erro', `Agente: ${e.message}`); } }
}
async function writeBrain(room, rel, text) { await makeProvider(room).writeText(rel, text); }
async function entregarCartas(room) {
  const st = stage(room);
  if (!st) return;
  const p = room.storage.connected ? makeProvider(room) : null;
  if (st.extra) {
    const key = st.id;
    if (room.game.delivered[key]) return;
    room.game.delivered[key] = now();
    log(room, 'carta', `Rodada extra ${st.extra.n} lançada: ${st.extra.titulo}`);
    if (p) {
      try {
        for (const k of C.AREA_KEYS) {
          if (!room.mesas[k].active) continue;
          const ins = mesaInstr(room, st, k);
          await p.writeText(`${C.AREAS[k].pasta}/Caixa de entrada/EX${st.extra.n} - ${st.extra.titulo}.md`, `# Rodada extra ${st.extra.n} · ${st.extra.titulo}\n\n${ins.passos.join('\n')}\n\nEntrega: ${ins.salvar.map(x => x.nome).join(', ')}\n`);
        }
      } catch (e) { log(room, 'erro', `Não foi possível gravar a rodada extra no Company Brain: ${e.message}`); }
    }
    return;
  }
  for (const id of st.cartas || []) {
    if (room.game.delivered[id]) continue;
    const carta = C.CARTAS[id];
    room.game.delivered[id] = now();
    log(room, 'carta', `Carta ${carta.rodada} · ${carta.titulo} entregue a ${carta.para.map(areaName).join(', ')}`, null, carta.silenciosa ? { silenciosa: carta.para[0] } : null);
    if (p) {
      try { for (const k of carta.para) await p.writeText(`${C.AREAS[k].pasta}/Caixa de entrada/${carta.arquivo}`, `# Carta da rodada ${carta.rodada} · ${carta.titulo}\nPara: ${carta.para.map(areaName).join(', ')}\n\n${carta.texto}\n`); }
      catch (e) { log(room, 'erro', `Não foi possível gravar ${carta.arquivo} no Company Brain: ${e.message}`); }
    }
  }
}

// Rodada extra: o mediador lança uma pergunta ou ação nova. "agora" entra já; "fila" entra depois da etapa atual.
async function addExtra(room, p) {
  if (room.game.stageIndex < 0) throw new Error('Dê play no jogo antes de lançar uma rodada extra');
  const modelo = C.EXTRA_MODELOS.find(m => m.id === p.modelo) || null;
  const clean = (v, n) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
  const titulo = clean(p.titulo || (modelo && modelo.titulo), 60).replace(/[\\/:*?"<>|]+/g, ' ');
  if (!titulo) throw new Error('Dê um título à rodada extra');
  const alvos = (Array.isArray(p.alvos) ? p.alvos : C.AREA_KEYS).filter(k => C.AREA_KEYS.includes(k) && room.mesas[k].active);
  if (!alvos.length) throw new Error('Escolha ao menos uma mesa');
  const areas = {};
  C.AREA_KEYS.forEach(k => { const v = clean(p.areas && p.areas[k], 600) || (modelo && modelo.areas[k]) || ''; if (v) areas[k] = v; });
  order(room);
  const n = room.extras.length + 1;
  const extra = {
    n, titulo, geral: clean(p.geral !== undefined ? p.geral : modelo && modelo.geral, 600), areas, todas: clean(p.todas || (modelo && modelo.todas), 600),
    alvos: alvos.length === C.AREA_KEYS.filter(k => room.mesas[k].active).length ? [] : alvos,
    min: Math.max(1, Math.min(20, Number(p.min) || (modelo && modelo.min) || 5)), registro: p.registro !== undefined ? !!p.registro : !!(modelo && modelo.registro),
    pergunta: clean(p.pergunta, 200) || (modelo && modelo.pergunta) || '', opcoes: (Array.isArray(p.opcoes) ? p.opcoes.map(o => clean(o, 120)).filter(Boolean).slice(0, 4) : null) || (modelo && modelo.opcoes) || [],
    conceito: modelo ? modelo.conceito : (clean(p.aprendizado, 400) ? { nome: 'Aprendizado da rodada extra', texto: clean(p.aprendizado, 400), pergunta: C.EXTRA_CONCEITO.pergunta } : C.EXTRA_CONCEITO),
    modelo: modelo ? modelo.id : null, criadaEm: now(), rank: rankOfStage(room, room.game.stageIndex) + 0.3,
  };
  room.extras.push(extra);
  // Insere depois da etapa atual e de rodadas extras já na fila.
  const ord = order(room);
  let pos = Math.min(room.game.stageIndex + 1, ord.length);
  if (p.quando !== 'agora') while (pos < ord.length && /^ex\d+$/.test(ord[pos]) && !room.game.delivered[ord[pos]]) pos++;
  ord.splice(pos, 0, `ex${n}`);
  log(room, 'extra', `Rodada extra ${n} ${p.quando === 'agora' ? 'lançada agora' : 'na fila'}: ${titulo}`);
  if (p.quando === 'agora') {
    await scan(room, true);
    if (stage(room)) snapshot(room, `Fim: ${stage(room).titulo}`);
    if (room.game.status === 'ended' || room.game.status === 'paused') room.game.status = 'running';
    setStage(room, pos);
    await deliverCards(room);
  }
  store.save();
  return { n, posicao: pos };
}

function setStage(room, idx) {
  room.game.stageIndex = idx; room.game.stageStartedAt = now(); room.game.remainingMs = null; room.game.spotlight = null;
  // Base da etapa: o que existia no Company Brain quando ela começou. Dentro da etapa, as mesas só dependem disso.
  room.game.stageOpenedAt = now(); room.game.baseOrders = (room.derived && room.derived.orders) || [];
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
  if (room.game.stageIndex >= stagesOf(room).length - 1) { room.game.status = 'ended'; log(room, 'etapa', 'Jogo encerrado'); store.save(); return; }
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
  const list = stagesOf(room);
  let rodada = 'R1';
  for (let i = Math.min(room.game.stageIndex, list.length - 1); i >= 0; i--) { if (!list[i].extra && /^R\d/.test(list[i].rodada)) { rodada = list[i].rodada; break; } }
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

// Arquivo de uma fonte (rodada anterior) que já existia quando a etapa começou.
function fonteFile(room, l) {
  const opened = room.game.stageOpenedAt || now();
  const re = new RegExp(l.match, 'i');
  return room.brain.files.filter(f => f.area === l.area && !['carta', 'kit', 'decisao'].includes(f.kind) && (f.firstAt || f.seenAt) <= opened && re.test(f.name))
    .sort((a, b) => b.seq - a.seq);
}
// Arquivos que entram no contexto: a versão mais recente da fonte (ou todos os da própria mesa, no briefing ao CEO).
function fonteUsada(room, l) { const fs = fonteFile(room, l); return /\^r\[12\]/.test(l.match) ? fs : fs.slice(0, 1); }
function fontesStatus(room, ins) {
  return ((ins && ins.ler) || []).map(l => {
    const fs = fonteUsada(room, l);
    return { nome: l.nome, area: l.area, areaNome: areaName(l.area), ok: fs.length > 0, files: fs.map(f => f.path) };
  });
}

// Decisão do time: a mesa responde à pergunta da etapa no próprio jogo. Fica no Company Brain, na pasta da mesa.
async function mesaDecisao(room, area, p, opts) {
  const st = stage(room);
  if (!st) throw new Error('O jogo ainda não começou');
  const ins = mesaInstr(room, st, area);
  if (!ins || !ins.decisao) throw new Error('Esta etapa não tem pergunta para o time');
  const clean = (v, n) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);
  const opcao = clean(p.opcao, 160);
  if (opcao && ins.decisao.opcoes.length && !ins.decisao.opcoes.includes(opcao)) throw new Error('Opção inválida');
  const texto = clean(p.texto, 400);
  const porque = clean(p.porque, 400);
  if (!opcao && !texto) throw new Error('Escolha uma opção ou escreva a resposta do time');
  room.mesaDecisoes = room.mesaDecisoes || {};
  const reg = { pergunta: ins.decisao.pergunta, opcao, texto, porque, at: now(), etapa: st.titulo, agente: !!(opts && opts.agente) };
  (room.mesaDecisoes[st.id] = room.mesaDecisoes[st.id] || {})[area] = reg;
  log(room, 'decisao-mesa', `${areaName(area)}${reg.agente ? ' (agente IA)' : ''} registrou a decisão ${reg.agente ? 'da mesa' : 'do time'} em "${st.titulo}"`, area);
  if (room.storage.connected) {
    const idx = stagesOf(room).findIndex(x => x.id === st.id) + 1;
    const nome = `${String(idx).padStart(2, '0')} - ${st.titulo.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.md`;
    const resposta = [opcao, texto].filter(Boolean).join(' · ');
    const txt = `# Decisão ${reg.agente ? 'do agente IA' : 'do time'} · Mesa ${C.AREAS[area].n} ${areaName(area)}\nEtapa: ${st.titulo}\nPergunta: ${reg.pergunta}\nDecisão: ${resposta}\n${porque ? `Por quê: ${porque}\n` : ''}Registrada ${reg.agente ? 'pelo agente IA (mesa sem pessoas)' : 'pelo aplicativo do jogo'} às ${new Date(reg.at).toLocaleTimeString('pt-BR')}.\n`;
    try { await makeProvider(room).writeText(`${C.AREAS[area].pasta}/Decisões do time/${nome}`, txt); }
    catch (e) { log(room, 'erro', `Não foi possível gravar a decisão de ${areaName(area)}: ${e.message}`); }
    await scan(room, true);
  }
  store.save();
  return reg;
}
function decisaoTexto(d) { return d ? [d.opcao, d.texto].filter(Boolean).join(' · ') + (d.porque ? ` (por quê: ${d.porque})` : '') : ''; }
function decisoesLista(room) {
  const out = [];
  stagesOf(room).forEach(st => {
    const porArea = (room.mesaDecisoes || {})[st.id];
    if (porArea) C.AREA_KEYS.forEach(k => { if (porArea[k]) out.push({ stage: st.id, titulo: st.titulo, area: k, pergunta: porArea[k].pergunta, resposta: decisaoTexto(porArea[k]), agente: !!porArea[k].agente }); });
  });
  return out;
}

// Contexto para a IA da mesa: só o que existia no Company Brain quando a etapa começou.
// Dentro de uma rodada, nenhuma mesa depende do que outra está fazendo agora.
function contextFor(room, area) {
  const st = stage(room);
  const ins = area && st ? mesaInstr(room, st, area) : null;
  const opened = room.game.stageOpenedAt || now();
  const lines = ['CONTEXTO DO COMPANY BRAIN NO INÍCIO DESTA ETAPA (cópia manual: é o que um RAG faria automaticamente)', ''];
  const fmt = v => (v === null || v === undefined || v === '' ? '' : v);
  if (ins && ins.ler && ins.ler.length) {
    lines.push('FONTES DESTA RODADA (arquivos de rodadas anteriores):', '');
    for (const l of ins.ler) {
      const fs = fonteUsada(room, l);
      if (!fs.length) { lines.push(`--- ${areaName(l.area)}: ${l.nome} ---`, '(não encontrado no Company Brain: use a regra do Manual e registre esta lacuna)', ''); continue; }
      for (const f of fs) {
        const t = (room._texts[f.path] && room._texts[f.path].text) || '';
        lines.push(`--- ${f.path} ---`, t.slice(0, 3500), '');
      }
    }
  }
  const o = room.game.baseOrders && room.game.baseOrders.length ? room.game.baseOrders : (room.game.stageOpenedAt ? [] : (room.derived.orders || []));
  if (o.length) {
    lines.push('Pedidos (versão vigente no início desta etapa, consolidada dos registros):');
    lines.push('pedido;cliente;qtd;preco;desconto;prazo;status;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real;receita;custo;margem%;parecer;recebido;pago;decisao;contato;dia_entrega;entregues;nota;ocorrencia');
    o.forEach(x => lines.push([x.pedido, x.cliente, x.qtd, x.preco, x.desconto, x.prazo, x.status, x.estoque, x.compra, x.custo_compra, x.logistica, x.previsao, x.viabilidade, x.custo_real, x.receita, x.custo, x.margem === null ? '' : (x.margem * 100).toFixed(2), x.parecer, x.recebido, x.pago, x.decisao, x.contato, x.dia_entrega, x.entregues, x.nota, x.ocorrencia].map(fmt).join(';')));
    lines.push('');
  } else lines.push('Ainda não havia registros de pedidos no Company Brain no início desta etapa.', '');
  if (!(ins && ins.ler && ins.ler.length)) {
    const recent = room.brain.files.filter(f => (C.AREA_KEYS.includes(f.area) || f.area === 'ceo') && !['kit', 'decisao'].includes(f.kind) && (f.firstAt || f.seenAt) <= opened)
      .filter(f => !(f.kind === 'carta' && area && C.AREAS[area] && !f.path.startsWith(C.AREAS[area].pasta)))
      .filter(f => !area || f.area === area || f.area === 'ceo' || (st && (st.id === 'cockpit' || st.extra)))
      .sort((a, b) => b.seq - a.seq).slice(0, 8);
    if (recent.length) {
      lines.push('Arquivos mais recentes:');
      for (const f of recent) lines.push(`--- ${f.path} ---`, ((room._texts[f.path] && room._texts[f.path].text) || '').slice(0, 1200), '');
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
  const ag = room.agentFiles || {};
  const all = room.brain.files.map(f => ({ path: f.path, name: f.name, area: f.area, kind: f.kind, size: f.size, modified: f.modified || new Date(f.seenAt).toISOString(), agente: !!ag[f.path] || (f.kind === 'decisao' && !!(room.mesas[f.area] && room.mesas[f.area].agente)) }));
  if (role === 'owner' || (role === 'telao' && room.game.telaoGrafo)) return all;
  if (role === 'mesa') return all.filter(f => f.area === area || f.area === 'conhecimento' || f.area === 'raiz' || (f.area === 'ceo' && f.kind === 'registro'));
  return all.filter(f => f.area === 'conhecimento' || f.area === 'raiz');
}

function publicState(room, role, area) {
  const st = stage(room);
  const isOwner = role === 'owner';
  const base = {
    role, area: area || null, now: now(),
    room: { id: room.id, name: room.name, createdAt: room.createdAt },
    mesas: Object.fromEntries(C.AREA_KEYS.map(k => [k, { active: room.mesas[k].active, agente: !!room.mesas[k].agente, code: isOwner ? room.mesas[k].code : undefined, online: (room._presence && room._presence[k]) || 0 }])),
    agentes: agentesPublico(room),
    telaoCode: isOwner ? room.telaoCode : undefined,
    storage: { provider: room.storage.provider, connected: room.storage.connected, account: room.storage.account, root: room.storage.root, seeded: room.storage.seeded, error: isOwner ? room.storage.error : undefined, config: isOwner ? room.storage.config : undefined, hasGithubToken: isOwner ? !!room._secrets.githubToken : undefined },
    game: { status: room.game.status, stageIndex: room.game.stageIndex, remainingMs: remaining(room), stageMin: st ? st.min : null, spotlight: room.game.spotlight, spotlightAt: room.game.spotlightAt, planB: room.game.planB, telaoGrafo: !!room.game.telaoGrafo, delivered: Object.keys(room.game.delivered) },
    stages: stagesOf(room).map(s => ({ id: s.id, titulo: s.titulo, rodada: s.rodada, fase: s.fase, min: s.min, conceito: s.conceito, extra: !!s.extra })),
    stage: st ? { id: st.id, titulo: st.titulo, rodada: st.rodada, fase: st.fase, min: st.min, conceito: st.conceito, ceo: st.ceo, cartas: st.cartas || [], extra: st.extra ? { n: st.extra.n, titulo: st.extra.titulo, geral: st.extra.geral, alvos: st.extra.alvos } : null } : null,
    brain: { lastScan: room.brain.lastScan, error: room.brain.error, scanning: room.brain.scanning, total: room.brain.files.length, porArea: Object.fromEntries([...C.AREA_KEYS, 'ceo'].map(k => [k, room.brain.files.filter(f => f.area === k && !['kit', 'carta', 'decisao'].includes(f.kind)).length])) },
    files: filesFor(room, role, area),
    checks: st ? room.derived.checks[st.id] : null,
    allChecks: room.derived.checks,
    kpis: room.derived.kpis, orders: room.derived.orders, snapshots: room.snapshots,
    learnings: room.derived.learnings, parseErrors: isOwner ? room.derived.parseErrors : (room.derived.parseErrors || []).filter(e => e.area === area),
    timeline: room.timeline.slice(-60).filter(ev => role === 'owner' || ev.type !== 'erro').map(ev => (ev.silenciosa && role !== 'owner' && area !== ev.silenciosa && room.game.stageIndex <= order(room).indexOf(ev.stage) ? { ...ev, text: 'Uma carta foi entregue a uma das mesas' } : ev)),
    decididas: st ? Object.fromEntries(C.AREA_KEYS.map(k => [k, !!((room.mesaDecisoes || {})[st.id] || {})[k]])) : {},
    decisoesMesas: isOwner || (st && st.id === 'cockpit') || room.game.status === 'ended' ? decisoesLista(room) : decisoesLista(room).filter(d => d.area === area),
    decisions: room.decisions,
    llm: llm.info(), desafio: C.DESAFIO7, perguntas: C.PERGUNTAS_CEO, code: C.CODE,
    areas: Object.fromEntries(C.AREA_KEYS.map(k => [k, { ...C.AREAS[k] }])),
  };
  if (role === 'mesa' && area) {
    const a = C.AREAS[area];
    const ins = mesaInstr(room, st, area);
    base.mesa = { ...a, install: C.installPrompt(a), instr: ins, fontes: fontesStatus(room, ins),
      decisao: st ? ((room.mesaDecisoes || {})[st.id] || {})[area] || null : null,
      cartas: Object.keys(room.game.delivered).filter(id => C.CARTAS[id] && C.CARTAS[id].para.includes(area)).map(id => ({ id, rodada: C.CARTAS[id].rodada, tipo: C.CARTAS[id].tipo, titulo: C.CARTAS[id].titulo, texto: C.CARTAS[id].texto, fala: C.CARTAS[id].fala || null })) };
  }
  if (isOwner) {
    base.ownerView = { instr: st ? Object.fromEntries(C.AREA_KEYS.map(k => [k, mesaInstr(room, st, k)])) : null,
      modelos: C.EXTRA_MODELOS.map(m => ({ id: m.id, titulo: m.titulo, min: m.min, registro: m.registro, geral: m.geral, areas: m.areas, todas: m.todas || '', pergunta: m.pergunta || '', opcoes: m.opcoes || [] })),
      decisoesAgora: st ? Object.fromEntries(C.AREA_KEYS.map(k => [k, decisaoTexto(((room.mesaDecisoes || {})[st.id] || {})[k])])) : {},
      extras: (room.extras || []).map(e => ({ n: e.n, titulo: e.titulo, min: e.min, alvos: e.alvos, iniciada: !!room.game.delivered[`ex${e.n}`] })),
      cartas: Object.keys(C.CARTAS).map(id => ({ id, rodada: C.CARTAS[id].rodada, tipo: C.CARTAS[id].tipo, titulo: C.CARTAS[id].titulo, para: C.CARTAS[id].para, delivered: !!room.game.delivered[id], texto: C.CARTAS[id].texto, fala: C.CARTAS[id].fala || null })) };
  }
  if (room.game.spotlight) base.spotlightFiles = room.brain.files.filter(f => f.area === room.game.spotlight && !['kit', 'carta', 'decisao'].includes(f.kind)).map(f => f.name);
  if (role === 'telao' && st && st.cartas) base.telaoCartas = st.cartas.filter(id => !C.CARTAS[id].silenciosa).map(id => ({ id, rodada: C.CARTAS[id].rodada, tipo: C.CARTAS[id].tipo, titulo: C.CARTAS[id].titulo, para: C.CARTAS[id].para, fala: C.CARTAS[id].fala || null }));
  return base;
}

// Estado público dos agentes (o módulo de agentes registra a função ao iniciar).
let agentesPublico = () => ({});
function setAgentesPublico(fn) { agentesPublico = fn; }
const instrFor = (room, st, area) => mesaInstr(room, st, area);
module.exports = { connectStorage, seed, scan, start, next, prev, pause, resume, recordDecisions, planB, contextFor, ragQuery, publicState, log, stage, stagesOf, addExtra, mesaDecisao, fontesStatus, onStageStart, writeBrain, instrFor, setAgentesPublico };
