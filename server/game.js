// Motor do jogo: etapas, cartas, leitura do Company Brain, fotos, linha do tempo e estado público por papel.
const C = require('./content');
const Mo = require('./modelo');
const M = room => Mo.de(room);
const store = require('./store');
const { makeProvider, enviarPendentes, erroTransitorio } = require('./providers');
const { FOLDERS, seedFiles } = require('./seed');
const { parseRegistro, parseAnyTables, extractProseOrderFacts, extractLearning, stageRank } = require('./parser');
const { buildLedger, computeKpis } = require('./metrics');
const { isReadable } = require('./extract');
const rag = require('./rag');
const BrainDB = require('./brainDb');
const BancoProvider = require('./providers/banco');
const llm = require('./llm');
const infer = require('./infer');
const planb = require('./planb');
const synthetic = require('./synthetic');
const Motor = require('./cenarioMotor');
const ehCenario = room => M(room).tipo === 'cenario';
const analista = require('./analista');

const AREA_BY_FOLDER = {};
C.AREA_KEYS.forEach(k => { AREA_BY_FOLDER[C.AREAS[k].pasta] = k; });
AREA_BY_FOLDER['04_PosVendas'] = 'cs';
AREA_BY_FOLDER['04_Pos_Vendas'] = 'cs';
AREA_BY_FOLDER['04_Clientes'] = 'cs';
AREA_BY_FOLDER[C.CEO_AREA.pasta] = 'ceo';
AREA_BY_FOLDER['00_Conhecimento'] = 'conhecimento';

function foldKey(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function areaFromFolder(seg, room) {
  if (!seg) return null;
  if (room && M(room).tipo === 'cenario') return M(room).areaPorPasta(seg);
  if (AREA_BY_FOLDER[seg]) return AREA_BY_FOLDER[seg];
  const f = foldKey(seg);
  if (/^00conhecimento|conhecimento$/.test(f)) return 'conhecimento';
  if (/^01|comercial|vendas/.test(f)) return 'com';
  if (/^02|operac|logist|suprimento/.test(f)) return 'ops';
  if (/^03|financ|controladoria/.test(f)) return 'fin';
  if (/^04|posvenda|cliente|sucesso/.test(f)) return 'cs';
  if (/^05|diretoria|ceo/.test(f)) return 'ceo';
  return null;
}

const P = require('./participants');
const Cond = require('./conducao');
const Cx = require('./conexao');
const News = require('./news');

function stagesOf(room) {
  const list = [...M(room).STAGES];
  const extras = (room && room.game && Array.isArray(room.game.extras)) ? room.game.extras : [];
  for (const item of extras) {
    if (!item || !item.stage) continue;
    const at = Number.isInteger(item.insertAt) ? Math.max(0, Math.min(list.length, item.insertAt)) : list.length;
    list.splice(at, 0, item.stage);
  }
  return list;
}

const stage = room => stagesOf(room)[room.game.stageIndex] || null;
const now = () => Date.now();
function log(room, type, text, area) {
  room.timeline.push({ at: now(), type, text, area: area || null, stage: stage(room) ? stage(room).id : null });
  if (room.timeline.length > 400) room.timeline.splice(0, room.timeline.length - 400);
}
function areaName(k, room) { const mm = room ? M(room) : C; return k === 'ceo' ? mm.CEO_AREA.nome : (mm.AREAS[k] ? mm.AREAS[k].nome : k); }

// ---------------- Company Brain ----------------
async function connectStorage(room, { provider, config, token, gdriveToken }) {
  // Reconectar o mesmo tipo de pasta não descarta o que está na fila de gravação.
  const anterior = room.storage && room.storage.provider === provider ? room.storage : null;
  room.storage = { provider, config: config || {}, connected: false, account: null, root: null, seeded: anterior ? !!anterior.seeded : false, error: null, state: {},
    pendentes: anterior && Array.isArray(anterior.pendentes) ? anterior.pendentes : [], syncParadaDesde: anterior ? anterior.syncParadaDesde || null : null };
  if (provider === 'github' && token) room._secrets.githubToken = token;
  if (provider === 'gdrive' && gdriveToken) {
    room._secrets.gdrive = { access_token: gdriveToken, expires_at: Date.now() + 55 * 60 * 1000, clientManaged: true };
  }
  try {
    const p = makeProvider(room);
    const info = await p.info();
    if (info.rootId) {
      room.storage.state.rootId = info.rootId;
      room.storage.config.rootId = info.rootId;
    }
    Object.assign(room.storage, { connected: true, account: info.account, root: info.root });
    log(room, 'brain', `Company Brain conectado: ${info.root}`);
  } catch (e) { room.storage.error = e.message; }
  store.save();
  return room.storage;
}

async function seed(room) {
  const p = makeProvider(room);
  const mm = M(room);
  const pastas = ehCenario(room) ? mm.FOLDERS : FOLDERS;
  const arquivos = ehCenario(room) ? mm.seedFiles(room.name, room.storage) : seedFiles(room.name, room.storage);
  for (const f of pastas) await p.ensureFolder(f);
  for (const f of arquivos) await p.writeText(f.path, f.content);
  room.storage.seeded = true;
  log(room, 'brain', 'Estrutura do Company Brain criada: Manual, pastas das mesas e kits.');
  store.save();
  await scan(room, true);
}

function classify(f, room) {
  const parts = String(f.path || '').split('/').filter(Boolean);
  let area = null;
  for (let i = 0; i < Math.min(parts.length - 1, 2); i++) {
    area = areaFromFolder(parts[i], room);
    if (area) break;
  }
  if (!area) area = parts.length > 1 ? 'outro' : 'raiz';
  let kind = 'documento';
  if (area === 'conhecimento') kind = 'conhecimento';
  else if (/decis[õo]es do time/i.test(f.path)) kind = 'decisao';
  else if (/caixa de entrada/i.test(f.path)) kind = 'carta';
  else if (/^_kit/i.test(f.name) || f.name === 'LEIA-ME.md') kind = 'kit';
  else if (/registro/i.test(f.name)) kind = 'registro';
  else if (/check[\s_-]?in/i.test(f.name)) kind = 'checkin';
  return { area, kind };
}

function stageIdFromFile(room, f) {
  const name = String((f && f.name) || '');
  const list = stagesOf(room);
  for (const st of list) {
    if (!M(room).AREA_KEYS.includes(f.area)) continue;
    const { salvar } = M(room).stageMesa(st, f.area);
    for (const s of salvar) {
      try {
        if (new RegExp(s.match, 'i').test(name)) return st.id;
      } catch { /* ignore invalid regex */ }
    }
  }
  const ex = name.match(/^ex(\d+)\b/i);
  if (ex) return `ex${ex[1]}`;
  if (/^00\b.*mapa/i.test(name)) return 'abertura';
  if (/^00\b.*prova/i.test(name)) return 'prova1';
  if (/^00\b.*check[\s_-]?in/i.test(name)) return 'prova1';
  if (/^r2\b.*briefing/i.test(name)) return 'ceo';
  const rn = name.match(/^r([1-4])\b/i);
  if (rn) return `r${rn[1]}`;
  if (/^(pitch|demo\s*day)\b/i.test(name)) return 'pitch';
  if (/^final\b/i.test(name)) return 'cockpit';
  return null;
}

// Acesso ao Google Drive pelo login do navegador vale cerca de 1 hora e não renova sozinho.
function driveVencido(room) {
  const t = room.storage.provider === 'gdrive' && room._secrets && room._secrets.gdrive;
  return !!(t && !t.refresh_token && t.expires_at && Date.now() >= t.expires_at);
}
function syncParou(room, msg) {
  room.brain.error = msg;
  if (!room.storage.syncParadaDesde) room.storage.syncParadaDesde = now();
  if (room._ultimoErroSync !== msg) { room._ultimoErroSync = msg; log(room, 'erro', msg); }
}
function syncVoltou(room) {
  if (room.storage.syncParadaDesde && !(room.storage.pendentes || []).length) {
    log(room, 'brain', 'Sincronização com o Company Brain retomada');
    room.storage.syncParadaDesde = null;
  }
  room._ultimoErroSync = null;
}

async function scan(room, force, opts = {}) {
  if (!room.storage.connected || room.brain.scanning) return;
  if (driveVencido(room)) {
    const t = room._secrets.gdrive;
    syncParou(room, `O acesso ao Google Drive venceu às ${new Date(t.expires_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}. Renove o acesso para voltar a sincronizar as pastas; o que for gravado até lá fica na fila.`);
    return;
  }
  room.brain.scanning = true;
  try {
    // Primeiro envia o que ficou na fila enquanto o acesso estava fora.
    if ((room.storage.pendentes || []).length) {
      const r = await enviarPendentes(room);
      if (r.enviados) log(room, 'brain', `${r.enviados} arquivo(s) da fila enviados ao Company Brain`);
      (r.descartados || []).forEach(d => log(room, 'erro', `Não foi possível gravar ${d.rel}: ${d.erro}`));
    }
    const p = makeProvider(room);
    const files = await p.list();
    // Uma partida nunca apaga todos os arquivos. Se a pasta volta vazia depois de ter tido arquivos, é o
    // armazenamento que sumiu (servidor reiniciado sem disco, outra instância, pasta trocada): o painel
    // mantém o que já tinha em vez de zerar os indicadores.
    if (!files.length && room.brain.files.length) {
      const msg = 'A pasta do Company Brain voltou vazia neste servidor (reinício ou outra instância). O cockpit mantém os últimos dados lidos; reconecte a pasta para voltar a ler arquivos novos.';
      if (room.brain.error !== msg) log(room, 'erro', msg);
      room.brain.error = msg; room.brain.vazia = true;
      return;
    }
    room.brain.vazia = false;
    const seen = room.brain.seen || (room.brain.seen = {});
    room._texts = room._texts || {};
    const list = [];
    for (const f of files) {
      const meta = { ...f, ...classify(f, room) };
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
      if (changed && !firstScan && !['kit', 'conhecimento', 'carta', 'decisao'].includes(meta.kind) && (M(room).AREA_KEYS.includes(meta.area) || meta.area === 'ceo')) {
        log(room, 'arquivo', `${areaName(meta.area, room)} ${prev ? 'atualizou' : 'publicou'} "${f.name}"`, meta.area);
      }
      list.push(meta);
    }
    room.brain.files = list.sort((a, b) => a.path.localeCompare(b.path));
    room.brain.lastScan = now(); room.brain.error = null; syncVoltou(room);
    derive(room);
    if (!opts.skipAi && !ehCenario(room) && !room._aiInferring && infer.shouldAutoInfer(room, room.derived.kpis, room.derived.orders)) {
      inferMetrics(room, { force: false, silentError: true, onUpdate: opts.onAiUpdate }).catch(() => {});
    }
  } catch (e) {
    if (erroTransitorio(e)) syncParou(room, `Sincronização com o Company Brain parada: ${e.message}`);
    else room.brain.error = e.message;
  } finally { room.brain.scanning = false; store.save(); }
}

async function inferMetrics(room, { force = false, silentError = false, onUpdate = null } = {}) {
  if (room._aiInferring) return room.derived && room.derived.ai;
  // Nos cenários, os indicadores vêm das fórmulas do Manual: não há inferência de pedidos pela IA.
  if (ehCenario(room)) { derive(room); return room.derived.ai; }
  room._aiInferring = true;
  if (room.derived && room.derived.ai) {
    room.derived.ai = { ...room.derived.ai, status: 'running', error: null };
  }
  if (typeof onUpdate === 'function') onUpdate();
  try {
    const entry = await infer.inferFromBrain(room, {
      force,
      orders: (room.derived && room.derived.orders) || [],
      kpis: (room.derived && room.derived.kpis) || null,
    });
    derive(room);
    if (!entry.cached && entry.result) {
      const nOrd = (entry.result.orders || []).length;
      const nInf = (room.derived.kpis && room.derived.kpis.inferredFields ? room.derived.kpis.inferredFields.length : 0);
      if (nOrd > 0 || nInf > 0 || (entry.result.kpi_overrides && entry.result.kpi_overrides.alertas_gerais && entry.result.kpi_overrides.alertas_gerais.length)) {
        log(room, 'brain', `IA Gemini inferiu indicadores do repositório (${nOrd} pedido(s) analisado(s))`);
      }
    }
    store.save();
    if (typeof onUpdate === 'function') onUpdate();
    return room.derived.ai;
  } catch (e) {
    room._aiCache = {
      ...(room._aiCache || {}),
      fingerprint: infer.brainFingerprint(room),
      attemptedAt: now(),
      error: e.message,
    };
    derive(room);
    if (typeof onUpdate === 'function') onUpdate();
    if (!silentError) throw e;
    return room.derived.ai;
  } finally {
    room._aiInferring = false;
    if (room.derived && room.derived.ai && room.derived.ai.status === 'running') {
      room.derived.ai.status = room._aiCache && room._aiCache.result ? 'ready' : (room._aiCache && room._aiCache.error ? 'error' : 'idle');
    }
  }
}

function derive(room) {
  // Sala restaurada da nuvem: a foto traz os indicadores, mas os textos dos arquivos ainda não foram lidos.
  // Recalcular agora zeraria o cockpit; espera a primeira leitura com texto.
  const temTexto = room.brain.files.some(f => room._texts && room._texts[f.path] && room._texts[f.path].text);
  if (!temTexto && room._restaurada && room.derived && (room.derived.kpis || room.derived.cenario || (room.derived.orders || []).length)) return;
  if (temTexto) room._restaurada = false;
  if (ehCenario(room)) return deriveCenario(room);
  const registros = []; const supplementary = []; const learnings = []; const parseErrors = [];
  for (const f of room.brain.files) {
    const t = room._texts[f.path] && room._texts[f.path].text;
    if (!t) continue;
    const isAreaDoc = M(room).AREA_KEYS.includes(f.area) || f.area === 'ceo';
    if (f.kind === 'registro' && isAreaDoc) {
      const r = parseRegistro(t, f.area);
      registros.push({ area: f.area, rank: stageRank(f.name), seq: f.seq, file: f.path, rows: r.rows });
      r.errors.forEach(e => parseErrors.push({ file: f.path, area: f.area, erro: e }));
    }
    if (!['kit', 'carta', 'conhecimento', 'checkin', 'decisao'].includes(f.kind) && (isAreaDoc || /PED-\d{1,3}/i.test(t))) {
      const tbl = parseAnyTables(t);
      if (tbl.length) {
        supplementary.push({ area: f.area, rank: stageRank(f.name), seq: f.seq, file: f.path, rows: tbl, priority: 1, isAi: false });
      }
      const prose = extractProseOrderFacts(t);
      if (prose.length) {
        supplementary.push({ area: f.area, rank: stageRank(f.name), seq: f.seq, file: f.path, rows: prose, priority: 2, isAi: false });
      }
    }
    if (M(room).AREA_KEYS.includes(f.area) && !['kit', 'carta', 'decisao'].includes(f.kind)) {
      const l = extractLearning(t);
      if (l) learnings.push({ area: f.area, file: f.path, name: f.name, stage: stageIdFromFile(room, f), rank: stageRank(f.name), text: l, at: f.seenAt });
    }
  }
  const aiCache = room._aiCache && room._aiCache.result ? room._aiCache : null;
  if (aiCache && Array.isArray(aiCache.result.orders) && aiCache.result.orders.length) {
    supplementary.push({
      area: 'ia',
      rank: 5,
      seq: aiCache.updatedAt || now(),
      file: `IA (${aiCache.model || 'Gemini'})`,
      rows: aiCache.result.orders,
      priority: 3,
      isAi: true,
    });
  }
  const ledger = buildLedger(registros, supplementary);
  const { orders, kpis } = computeKpis(ledger, aiCache ? aiCache.result : null);
  const aiState = {
    enabled: llm.enabled(),
    status: room._aiInferring ? 'running' : (aiCache ? 'ready' : (room._aiCache && room._aiCache.error ? 'error' : 'idle')),
    model: (aiCache && aiCache.model) || llm.info(),
    updatedAt: aiCache ? aiCache.updatedAt : null,
    summary: (aiCache && aiCache.result && aiCache.result.resumo) || '',
    inferredFields: kpis.inferredFields || [],
    alerts: (aiCache && aiCache.result && aiCache.result.kpi_overrides && aiCache.result.kpi_overrides.alertas_gerais) || [],
    error: (room._aiCache && room._aiCache.error) || null,
  };
  room.derived = {
    orders,
    kpis,
    ai: aiState,
    learnings: learnings.sort((a, b) => a.rank - b.rank || a.at - b.at),
    registros: registros.map(r => ({ area: r.area, file: r.file, rows: r.rows.length })),
    parseErrors: parseErrors.slice(0, 30),
    checks: checks(room),
  };
}

// Cenário (Fábrica de software, Área em foco ou outra empresa): registros pelas colunas do cenário.
function deriveCenario(room) {
  const mm = M(room);
  const entradas = []; const learnings = [];
  for (const f of room.brain.files) {
    const t = room._texts[f.path] && room._texts[f.path].text;
    if (!t) continue;
    const ehMesa = mm.AREA_KEYS.includes(f.area) || f.area === 'ceo';
    if (f.kind === 'registro' && ehMesa) entradas.push({ area: f.area, name: f.name, path: f.path, seq: f.seq, text: t });
    if (mm.AREA_KEYS.includes(f.area) && !['kit', 'carta', 'decisao'].includes(f.kind)) {
      const l = extractLearning(t);
      if (l) learnings.push({ area: f.area, file: f.path, name: f.name, stage: stageIdFromFile(room, f), rank: stageRank(f.name), text: l, at: f.seenAt });
    }
  }
  const nAtual = Motor.rodadaAtual(mm.cenario, stagesOf(room), room.game.stageIndex);
  const cen = Motor.derivar(mm.cenario, mm, entradas, { rodadaAtual: nAtual });
  room.derived = {
    orders: [], kpis: null,
    ai: { enabled: llm.enabled(), status: 'idle', model: llm.info(), updatedAt: null, summary: '', inferredFields: [], alerts: [], error: null },
    cenario: cen,
    learnings: learnings.sort((a, b) => a.rank - b.rank || a.at - b.at),
    registros: cen.registros.map(r => ({ area: r.area, file: r.file, rows: r.linhas })),
    parseErrors: cen.erros,
    checks: checks(room),
  };
}

function checks(room) {
  const out = {};
  stagesOf(room).forEach(st => {
    out[st.id] = {};
    M(room).AREA_KEYS.forEach(k => {
      const { salvar } = M(room).stageMesa(st, k);
      out[st.id][k] = salvar.map(s => {
        const re = new RegExp(s.match, 'i');
        const f = room.brain.files.find(x => x.area === k && !['kit', 'carta', 'decisao'].includes(x.kind) && re.test(x.name));
        return { nome: s.nome, ok: !!f, file: f ? f.path : null, registro: !!s.registro };
      });
    });
  });
  return out;
}

// ---------------- Jogo ----------------
// Ganchos chamados quando uma etapa começa (a foto do início da etapa já foi tirada). Os agentes de IA usam isto.
const stageHooks = [];
function onStageStart(fn) { stageHooks.push(fn); }
function runStageHooks(room) {
  for (const fn of stageHooks) { try { fn(room); } catch (e) { log(room, 'erro', `Agente: ${e.message}`); } }
}
async function writeBrain(room, rel, text) { await makeProvider(room).writeText(rel, text); }
// Instruções da mesa na etapa e fontes disponíveis no início dela (usadas pelos agentes).
const instrFor = (room, st, area) => (st ? M(room).stageMesa(st, area, room.storage) : null);
function fontesStatus(room, st, area) {
  return fontesFor(room, st, area).map(f => ({ ...f, areaNome: areaName(f.area, room) }));
}
// Mesa operada por um agente de IA (desmarcada na criação da sala ou trocada para o agente pelo mediador).
const operadaPorAgente = (room, k) => !!(room.mesas[k] && room.mesas[k].active && room.mesas[k].agente);

function snapshot(room, label) {
  const k = room.derived.kpis || {};
  room.snapshots.push({ label, stage: stage(room) ? stage(room).id : null, at: now(), kpis: { ...k }, arquivos: room.brain.files.filter(f => M(room).AREA_KEYS.includes(f.area) || f.area === 'ceo').filter(f => !['kit', 'carta', 'decisao'].includes(f.kind)).length });
}

async function deliverCards(room) {
  const st = stage(room);
  if (!st || !st.cartas) return;
  for (const id of st.cartas) {
    if (room.game.delivered[id]) continue;
    const carta = M(room).CARTAS[id];
    if (!carta) continue;
    room.game.delivered[id] = now();
    log(room, 'carta', `Carta ${id} · ${carta.titulo} entregue a ${carta.para.map(k => areaName(k, room)).join(', ')}`);
    if (room.storage.connected) {
      try {
        const p = makeProvider(room);
        for (const k of carta.para) await p.writeText(`${M(room).AREAS[k].pasta}/Caixa de entrada/${carta.arquivo}`, `# Carta ${id} · ${carta.titulo}\n\n${carta.texto}\n`);
      } catch (e) { log(room, 'erro', `Não foi possível gravar a Carta ${id} no Company Brain: ${e.message}`); }
    }
  }
}

async function generateSyntheticForStage(room, opts = {}) {
  const st = opts.stage || stage(room);
  if (!st || !room.storage.connected) return { generated: [], areas: [] };
  const targetAreas = Array.isArray(opts.areas)
    ? opts.areas.filter(k => M(room).AREA_KEYS.includes(k))
    : M(room).AREA_KEYS.filter(k => synthetic.isSyntheticMesa(room, k) && (opts.final || !operadaPorAgente(room, k)));
  if (!targetAreas.length) return { generated: [], areas: [] };

  const prov = makeProvider(room);
  const generated = [];
  const touchedAreas = new Set();

  for (const k of targetAreas) {
    const a = M(room).AREAS[k];
    const ins = M(room).stageMesa(st, k, room.storage);
    const expected = (ins && Array.isArray(ins.salvar)) ? ins.salvar : [];
    const candidates = ehCenario(room)
      ? Motor.arquivosDaEtapa(room, M(room), st, k, `modo sintético (${synthetic.syntheticReason(room, k) === 'desmarcada' ? 'mesa desmarcada na preparação' : 'mesa sem aparelho conectado'})`).map(x => ({ name: x.nome, content: x.texto }))
      : synthetic.generateFilesForStageArea(room, st, k);
    for (const file of candidates) {
      const fullPath = `${a.pasta}/${file.name}`;
      if (!opts.force) {
        const matchRule = expected.find(s => new RegExp(s.match, 'i').test(file.name));
        const alreadyExists = (room.brain.files || []).some(x => (
          x.area === k
          && !['kit', 'carta', 'decisao'].includes(x.kind)
          && (x.path === fullPath || (matchRule && new RegExp(matchRule.match, 'i').test(x.name)))
        ));
        if (alreadyExists) continue;
      }
      try {
        await prov.writeText(fullPath, file.content);
        room.syntheticFiles = room.syntheticFiles || {};
        room.syntheticFiles[fullPath] = { area: k, stage: st.id, at: now() };
        generated.push({ area: k, path: fullPath, name: file.name });
        touchedAreas.add(k);
      } catch (e) {
        log(room, 'erro', `Não foi possível gerar dado sintético (${fullPath}): ${e.message}`);
      }
    }
  }

  if (generated.length) {
    const areas = [...touchedAreas];
    log(room, 'brain', `Dados sintéticos (${st.rodada}) gerados automaticamente para: ${areas.map(k => areaName(k, room)).join(', ')} (${generated.length} arquivo(s)).`);
    await scan(room, true, { skipAi: true });
    store.save();
    return { generated, areas };
  }
  return { generated: [], areas: [] };
}

const stageLocks = new Set();
async function withStageLock(room, fn) {
  if (!room || stageLocks.has(room.id)) return { busy: true, ignored: true };
  stageLocks.add(room.id);
  try {
    return (await fn()) || {};
  } finally {
    stageLocks.delete(room.id);
  }
}

function setStage(room, idx) {
  room.game.stageIndex = idx; room.game.stageStartedAt = now(); room.game.remainingMs = null; room.game.spotlight = null;
  room.game.stageStart = {
    orders: JSON.parse(JSON.stringify((room.derived && room.derived.orders) || [])),
    objetos: JSON.parse(JSON.stringify((room.derived && room.derived.cenario && room.derived.cenario.objetos) || [])),
    files: (room.brain && room.brain.files ? room.brain.files : []).map(f => f.path),
  };
  log(room, 'etapa', `Etapa: ${stage(room).titulo}`);
  runStageHooks(room);
}
async function start(room) {
  return withStageLock(room, async () => {
    if (room.game.status === 'running' || room.game.status === 'paused') return { ignored: true };
    await scan(room, true);
    snapshot(room, 'Antes (minuto zero)');
    room.game.status = 'running';
    setStage(room, 0);
    await deliverCards(room);
    await generateSyntheticForStage(room);
    store.save();
    return { stageIndex: room.game.stageIndex };
  });
}
async function next(room) {
  return withStageLock(room, async () => {
    const st = stage(room);
    if (!st) {
      if (room.game.status === 'ended') return { ignored: true };
      await scan(room, true);
      snapshot(room, 'Antes (minuto zero)');
      room.game.status = 'running';
      setStage(room, 0);
      await deliverCards(room);
      await generateSyntheticForStage(room);
      store.save();
      return { stageIndex: room.game.stageIndex };
    }
    await generateSyntheticForStage(room, { final: true });
    await scan(room, true);
    snapshot(room, `Fim: ${st.titulo}`);
    const list = stagesOf(room);
    if (room.game.stageIndex >= list.length - 1) { room.game.status = 'ended'; room.game.endedAt = now(); log(room, 'etapa', 'Jogo encerrado'); store.save(); return { ended: true }; }
    setStage(room, room.game.stageIndex + 1);
    if (room.game.status === 'paused') room.game.status = 'running';
    await deliverCards(room);
    await generateSyntheticForStage(room);
    store.save();
    return { stageIndex: room.game.stageIndex };
  });
}
function prev(room) {
  if (!room || stageLocks.has(room.id)) return { busy: true, ignored: true };
  if (room.game.stageIndex > 0) { setStage(room, room.game.stageIndex - 1); if (room.game.status === 'ended') room.game.status = 'running'; store.save(); }
  return { stageIndex: room.game.stageIndex };
}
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

async function addExtra(room, p = {}) {
  if (!['running', 'paused'].includes(room.game.status)) {
    throw new Error('Rodada extra só pode ser lançada depois do play');
  }
  const mod = p.modelo ? M(room).EXTRA_MODELOS.find(m => m.id === p.modelo) : null;
  const n = (room.game.extrasCount || 0) + 1;
  const id = `ex${n}`;
  const titulo = String(p.titulo || (mod && mod.titulo) || `Rodada extra ${n}`).trim().slice(0, 80);
  const geral = String(p.geral !== undefined ? p.geral : (mod && mod.geral) || '').trim().slice(0, 1200);
  const todas = String(p.todas !== undefined ? p.todas : (mod && mod.todas) || '').trim().slice(0, 800);
  const areas = p.areas && typeof p.areas === 'object' ? p.areas : ((mod && mod.areas) || {});
  const pergunta = String(p.pergunta !== undefined ? p.pergunta : (mod && mod.pergunta) || 'Qual é a resposta do time à situação?').trim().slice(0, 240);
  const opcoes = Array.isArray(p.opcoes) ? p.opcoes.map(x => String(x).trim()).filter(Boolean) : ((mod && mod.opcoes) || []);
  const alvos = Array.isArray(p.alvos) ? p.alvos.filter(k => M(room).AREA_KEYS.includes(k)) : [];
  const min = Math.max(1, Math.min(30, Number(p.min || (mod && mod.min) || 5)));
  const registro = p.registro !== undefined ? !!p.registro : !!(mod && mod.registro);
  const conceito = (p.conceito && p.conceito.nome) ? p.conceito : ((mod && mod.conceito) || M(room).EXTRA_CONCEITO);
  const extra = { n, titulo, geral, todas, areas, pergunta, opcoes, alvos, registro };
  const extraStage = {
    id,
    rodada: `Extra ${n}`,
    titulo,
    fase: 'Operar',
    min,
    conceito,
    ceo: [
      `Situação lançada: ${geral || titulo}`,
      'Acompanhe as mesas trabalhando de forma independente com o que já está no Company Brain.',
      'Ao final, compare as respostas e decisões das quatro áreas.',
    ],
    extra,
  };
  const insertAt = room.game.stageIndex + 1;
  room.game.extrasCount = n;
  room.game.extras = Array.isArray(room.game.extras) ? room.game.extras : [];
  room.game.extras.push({ insertAt, stage: extraStage });

  if (room.storage.connected) {
    try {
      const prov = makeProvider(room);
      const safeTitle = titulo.replace(/[\\/:*?"<>|]+/g, ' ').trim();
      for (const k of M(room).AREA_KEYS) {
        if (!room.mesas[k] || !room.mesas[k].active) continue;
        const ins = M(room).extraStageMesa(extra, k);
        const content = [
          `# Rodada Extra ${n} · ${titulo}`,
          '',
          geral ? `**Situação:** ${geral}` : '',
          '',
          `## Para a Mesa ${M(room).AREAS[k].nome}`,
          ...ins.passos.map((s, i) => `${i + 1}. ${s}`),
          '',
          `Pergunta do time: ${ins.decisao.pergunta}`,
        ].filter(Boolean).join('\n') + '\n';
        await prov.writeText(`${M(room).AREAS[k].pasta}/Caixa de entrada/EX${n} - ${safeTitle}.md`, content);
      }
    } catch (e) {
      log(room, 'erro', `Não foi possível gravar a Rodada extra ${n} na caixa de entrada: ${e.message}`);
    }
  }

  if (p.quando === 'agora') {
    const cur = stage(room);
    await scan(room, true, { skipAi: true });
    if (cur) snapshot(room, `Fim: ${cur.titulo}`);
    setStage(room, insertAt);
    if (room.game.status === 'paused') room.game.status = 'running';
    log(room, 'etapa', `Rodada extra ${n} lançada agora: ${titulo}`);
    await generateSyntheticForStage(room);
  } else {
    log(room, 'etapa', `Rodada extra ${n} na fila: ${titulo}`);
  }
  derive(room);
  store.save();
  return { id, stage: extraStage };
}

function findTeamDecision(room, stageId, area) {
  const list = Array.isArray(room.teamDecisions) ? room.teamDecisions : [];
  return list.find(d => d.stage === stageId && d.area === area) || null;
}

async function mesaDecisao(room, area, p = {}, opts = {}) {
  const st = stage(room);
  const a = M(room).AREAS[area];
  if (!st || !a) throw new Error('Etapa ou mesa inválida');
  const viaIA = opts.via && opts.via !== 'app';
  const ins = M(room).stageMesa(st, area);
  const dec = ins && ins.decisao;
  const opcoes = (dec && Array.isArray(dec.opcoes)) ? dec.opcoes : [];
  let opcao = String(p.opcao || '').trim();
  let texto = String(p.texto || '').trim();
  const porque = String(p.porque || '').trim().slice(0, 600);
  if (opcoes.length) {
    if (!opcoes.includes(opcao)) throw new Error('Escolha uma das opções válidas da etapa');
    if (!texto) texto = opcao;
  } else {
    texto = (texto || opcao).slice(0, 600);
    if (!texto) throw new Error('Escreva a decisão do time antes de registrar');
    opcao = texto;
  }
  // Só a liderança ativa envia a decisão; quem não lidera deixa uma proposta para a Líder confirmar.
  // Decisão que chega pela IA (conector) é sempre proposta: a liderança confirma com um toque.
  if (!opts.agente && (opts.forcarProposta || !P.podeDecidir(room, area, opts.pid))) {
    const prop = P.proporDecisao(room, area, st.id, opts.pid, { opcao, texto, porque, pergunta: (dec && dec.pergunta) || '', ia: opts.ia || null }, opts.via || 'app');
    log(room, 'proposta', `${a.nome}: proposta de decisão de ${prop.autor || 'participante'}${viaIA ? ` via ${opts.ia || 'IA'}` : ''} aguardando a liderança`, area);
    store.save();
    return { proposta: true, ...prop };
  }
  P.limparProposta(room, area, st.id);
  const rest = remaining(room);
  room.teamDecisions = Array.isArray(room.teamDecisions) ? room.teamDecisions : [];
  const entry = {
    stage: st.id,
    stageTitle: st.titulo,
    rodada: st.rodada,
    area,
    pergunta: (dec && dec.pergunta) || '',
    opcao,
    texto,
    porque,
    at: now(),
    agente: !!opts.agente,
    via: opts.agente ? 'agente' : (opts.via || 'app'),
    ia: opts.ia || null,
    pid: opts.pid || null,
    foraDoPrazo: !opts.agente && typeof rest === 'number' && rest < 0,
  };
  const idx = room.teamDecisions.findIndex(d => d.stage === st.id && d.area === area);
  if (idx >= 0) room.teamDecisions[idx] = entry;
  else room.teamDecisions.push(entry);
  Cond.resolverPendencia(room, st.id, area);
  News.marcarCitacoes(room, area, `${texto} ${porque}`);
  if (entry.foraDoPrazo) P.registrarSelo(room, area, 'fora-do-prazo', `${a.nome} registrou a decisão de ${st.titulo} fora do prazo`, { stageId: st.id });

  if (room.storage.connected) {
    const num = String(room.game.stageIndex + 1).padStart(2, '0');
    const safeTitle = st.titulo.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim();
    const relPath = `${a.pasta}/Decisões do time/${num} - ${safeTitle}.md`;
    const body = [
      `# Decisão ${entry.agente ? 'do agente IA' : 'do time'} · ${st.titulo}`,
      `Mesa: ${a.nome}${entry.agente ? ' (operada por agente IA, sem pessoas)' : ''}`,
      dec && dec.pergunta ? `Pergunta: ${dec.pergunta}` : '',
      `Decisão: ${opcao}`,
      porque ? `Por quê: ${porque}` : '',
      entry.foraDoPrazo ? 'Selo: fora do prazo' : '',
      entry.via && !['app', 'agente'].includes(entry.via) ? `Origem: ${entry.ia || 'IA'} (${entry.via}), confirmada pela liderança` : '',
      `Registrado em: ${new Date(entry.at).toISOString()}`,
    ].filter(Boolean).join('\n') + '\n';
    try {
      const prov = makeProvider(room);
      await prov.writeText(relPath, body);
      await scan(room, true, { skipAi: true });
    } catch (e) {
      log(room, 'erro', `Não foi possível gravar a decisão da mesa ${a.nome}: ${e.message}`);
    }
  }
  log(room, 'decisao', `${a.nome}${entry.agente ? ' (agente IA)' : ''} registrou decisão em ${st.titulo}`, area);
  store.save();
  return entry;
}

async function recordDecisions(room, rows, opts = {}) {
  Cond.ensure(room);
  if (ehCenario(room)) return recordDecisionsCenario(room, rows, opts);
  const dir = room.game.direcao;
  const clean = [];
  for (const r of rows || []) {
    if (!/^PED-\d{3}$/.test(r.pedido) || !M(room).VALORES.decisao.includes(r.decisao)) continue;
    const m = r.margem === '' || r.margem === null || r.margem === undefined ? '' : Number(String(r.margem).replace(',', '.'));
    room.decisions[r.pedido] = { decisao: r.decisao, margem: Number.isFinite(m) ? m : '' };
  }
  for (const [pedido, d] of Object.entries(room.decisions).sort()) clean.push(`${pedido};${d.decisao};${d.margem === '' ? '' : d.margem}`);
  const st = stage(room);
  let rodada = 'R2';
  if (st) {
    if (/^R\d/i.test(st.rodada)) rodada = st.rodada;
    else if (st.id === 'ceo') rodada = 'R2';
    else if (st.id === 'r3') rodada = 'R3';
    else if (st.id === 'r4') rodada = 'R4';
    else {
      const r1Idx = stagesOf(room).findIndex(x => x.id === 'r1');
      rodada = room.game.stageIndex <= r1Idx ? 'R1' : 'R3';
    }
  }
  const subst = opts.mesa ? `Decisão por substituição: liderança da Mesa ${M(room).AREAS[opts.mesa].n} (${M(room).AREAS[opts.mesa].nome})${opts.autor ? `, ${opts.autor}` : ''}, no papel de ${dir.nome}.\n` : '';
  const text = `# Registro | CEO | ${rodada}\nAta de decisões de ${dir.nome} gravada pelo aplicativo do jogo.\n${subst}\n\`\`\`registro\n${M(room).CEO_AREA.colunas.join(';')}\n${clean.join('\n')}\n\`\`\`\n`;
  const p = makeProvider(room);
  await p.writeText(`${M(room).CEO_AREA.pasta}/${rodada} - Registro CEO.md`, text, { ator: { tipo: opts.mesa ? 'pessoa' : 'mediador', nome: opts.autor || dir.nome }, via: 'app', motivo: `decisões de ${dir.nome}` });
  Cond.marcarDecisaoDirecao(room, st && st.id);
  if (opts.mesa) P.registrarSelo(room, opts.mesa, 'decisao-substituicao', `Decisão por substituição: ${opts.autor || 'liderança'} registrou as decisões de ${dir.nome}`, { stageId: st && st.id });
  log(room, 'decisao', `${opts.mesa ? `${dir.nome} (por substituição, Mesa ${M(room).AREAS[opts.mesa].nome})` : dir.nome} registrou decisões: ${Object.entries(room.decisions).map(([k, v]) => `${k} ${v.decisao}`).join(', ')}`, 'ceo');
  await scan(room, true);
}

// Decisões da direção num cenário: uma linha por chave (release, oportunidade, proposta...) com as colunas da direção.
async function recordDecisionsCenario(room, rows, opts = {}) {
  const mm = M(room); const dir = room.game.direcao;
  const cols = mm.CEO_AREA.colunas;
  const chaveCol = cols[0];
  const chaves = Motor.chavesDe(mm.cenario);
  const prefixo = chaves[chaveCol];
  const tipos = Motor.tiposDe(mm.cenario);
  let validas = 0;
  for (const r of rows || []) {
    if (!r || typeof r !== 'object') continue;
    const bruto = String(r[chaveCol] || r.chave || '').trim().toUpperCase();
    const chave = prefixo ? (new RegExp(`^${prefixo}-\\d{3}$`).test(bruto) ? bruto : null) : bruto.slice(0, 40);
    if (!chave || !mm.VALORES.decisao.includes(r.decisao)) continue;
    const linha = { decisao: r.decisao };
    cols.slice(1).filter(c => c !== 'decisao').forEach(c => {
      let v = r[c];
      if (v === undefined || v === null || v === '') { linha[c] = ''; return; }
      if (tipos[c] === 'numero' || tipos[c] === 'fracao') { const n = Number(String(v).replace('%', '').replace(',', '.')); linha[c] = Number.isFinite(n) ? n : ''; return; }
      linha[c] = String(v).replace(/[;\n]+/g, ',').trim().slice(0, 200);
    });
    room.decisions[chave] = linha; validas += 1;
  }
  if (!validas && !(rows || []).length) throw new Error('Nenhuma decisão para registrar');
  const st = stage(room);
  const idx = st ? mm.cenario.rodadas.findIndex(r => r.id === st.id) : -1;
  const nDir = mm.cenario.rodadas.findIndex(r => r.grava && r.grava._direcao) + 1;
  const n = idx >= 0 ? idx + 1 : (nDir || 1);
  const linhas = Object.entries(room.decisions).sort(([a], [b]) => a.localeCompare(b)).map(([k, d]) => [k, ...cols.slice(1).map(c => (c === 'decisao' ? d.decisao : (d[c] === undefined ? '' : String(d[c]).replace('.', ','))))].join(';'));
  const subst = opts.mesa ? `Decisão por substituição: liderança da Mesa ${mm.AREAS[opts.mesa].n} (${mm.AREAS[opts.mesa].nome})${opts.autor ? `, ${opts.autor}` : ''}, no papel de ${dir.nome}.\n` : '';
  const text = `# Registro | ${dir.nome} | R${n}\nAta de decisões de ${dir.nome} gravada pelo aplicativo do jogo.\n${subst}\n\`\`\`registro\n${cols.join(';')}\n${linhas.join('\n')}\n\`\`\`\n`;
  const p = makeProvider(room);
  await p.writeText(`${mm.CEO_AREA.pasta}/R${n} - Registro ${mm.CEO_AREA.nome}.md`, text, { ator: { tipo: opts.mesa ? 'pessoa' : 'mediador', nome: opts.autor || dir.nome }, via: 'app', motivo: `decisões de ${dir.nome}` });
  Cond.marcarDecisaoDirecao(room, st && st.id);
  if (opts.mesa) P.registrarSelo(room, opts.mesa, 'decisao-substituicao', `Decisão por substituição: ${opts.autor || 'liderança'} registrou as decisões de ${dir.nome}`, { stageId: st && st.id });
  log(room, 'decisao', `${opts.mesa ? `${dir.nome} (por substituição, Mesa ${mm.AREAS[opts.mesa].nome})` : dir.nome} registrou decisões: ${Object.entries(room.decisions).map(([k, v]) => `${k} ${v.decisao}`).join(', ')}`, 'ceo');
  await scan(room, true);
}

async function saveCheckin(room, area, text) {
  if (!room.storage.connected) throw new Error('O Company Brain ainda não está conectado pelo mediador.');
  const a = M(room).AREAS[area];
  if (!a) throw new Error('Mesa inválida');
  const clean = String(text || '').trim();
  if (clean.length < 15) throw new Error('Cole a resposta gerada pela IA antes de clicar em Salvar.');
  if (/^(SKILL CHECK-IN\b|Usando o Company Brain \(Manual [^)]+\), gere o arquivo de check-in)/i.test(clean)) {
    throw new Error('Você colou o prompt em vez da resposta da IA. Cole o prompt na Conversa B da IA, copie o texto que ela gerar e cole aqui.');
  }
  const fname = `00 - Check-in Mesa ${a.n}.md`;
  const relPath = `${a.pasta}/${fname}`;
  const p = makeProvider(room);
  await p.writeText(relPath, clean.slice(0, 60000), { ator: { tipo: 'pessoa', nome: `Mesa ${a.n}` }, via: 'app', motivo: 'check-in colado na mesa' });
  log(room, 'arquivo', `${areaName(area, room)} salvou o check-in "${fname}" no Company Brain`, area);
  await scan(room, true);
  const ck = room.derived && room.derived.checks && room.derived.checks.prova1 && room.derived.checks.prova1[area];
  return { path: relPath, file: fname, found: !!(ck && ck.some(c => c.ok && /check[\s_-]?in/i.test(c.nome || c.name || ''))) };
}

async function confirmarCheckinIA(room, area, pid, texto, via = 'colado') {
  const r = P.confirmarIA(room, area, pid, texto, via);
  if (r.ok && room.storage.connected) {
    const pessoa = room.participants[pid];
    const fname = P.nomeArquivoCheckinIA(area, pessoa, room);
    const relPath = `${M(room).AREAS[area].pasta}/${fname}`;
    try {
      await makeProvider(room).writeText(relPath, String(texto).replace(/\r/g, '').slice(0, 20000).trim() + `\n\norigem: check-in da IA ${pessoa.ia.nome} (${P.nomeFuncao(pessoa.ia.funcao)}), piloto ${P.primeiroNome(pessoa.nome)}, via ${via}\n`, { ator: { tipo: 'ia', nome: pessoa.ia.nome, pid, ia: pessoa.ia.nome, funcao: pessoa.ia.funcao }, via: via === 'conector' ? 'mcp' : via, confirmadoPor: P.primeiroNome(pessoa.nome), motivo: 'check-in da IA' });
      log(room, 'arquivo', `${areaName(area, room)}: ${pessoa.ia.nome} gravou o check-in da IA "${fname}"`, area);
      await scan(room, true, { skipAi: true });
      r.arquivo = relPath;
    } catch (e) { log(room, 'erro', `Check-in da IA não gravado: ${e.message}`, area); }
  }
  store.save();
  return r;
}

async function planB(room, area, payloadOrName, legacyText) {
  if (!room.game.planB) throw new Error('O Plano B está desligado pelo mediador');
  if (!room.storage.connected) throw new Error('O Company Brain ainda não está conectado pelo mediador.');
  const a = M(room).AREAS[area];
  if (!a) throw new Error('Mesa inválida');

  const opts = (payloadOrName && typeof payloadOrName === 'object')
    ? payloadOrName
    : { name: payloadOrName, text: legacyText, useAi: false };

  const clean = String(opts.text || '').trim();
  if (!clean) throw new Error('Cole o texto gerado pela IA antes de salvar.');

  const st = stage(room);
  const expectedFiles = st ? (M(room).stageMesa(st, area, room.storage).salvar || []) : [];
  const decision = st ? findTeamDecision(room, st.id, area) : null;
  const p = makeProvider(room);

  let mode = 'direct';
  let resumo = '';
  let filesToSave = [];

  if (opts.useAi === true) {
    if (!llm.enabled()) {
      throw new Error('IA do aplicativo não configurada no servidor (defina GEMINI_API_KEY) ou use "Salvar texto direto".');
    }
    const organized = await planb.organizeWithAi({
      stage: st,
      areaObj: a,
      expectedFiles,
      decision,
      text: clean,
    });
    mode = 'ai';
    resumo = organized.resumo;
    filesToSave = organized.files;
  } else {
    const manualName = String(opts.name || '').trim();
    const marked = !manualName ? planb.splitMarkedFiles(clean, expectedFiles) : [];
    if (marked.length) {
      filesToSave = marked;
      resumo = `Texto dividido pelos marcadores ### ARQUIVO em ${marked.length} arquivo(s) na pasta ${a.pasta}.`;
    } else {
      const fname = manualName
        ? planb.sanitizeFilename(manualName)
        : planb.pickBestExpectedFilename(clean, expectedFiles, st ? `${st.rodada} - ${a.nome}.md` : 'Arquivo.md');
      filesToSave = [{ filename: fname, content: clean.slice(0, 200000) }];
      resumo = `Texto salvo diretamente em ${a.pasta}/${fname}.`;
    }
  }

  const saved = [];
  for (const f of filesToSave) {
    const relPath = `${a.pasta}/${f.filename}`;
    await p.writeText(relPath, f.content.slice(0, 200000));
    saved.push({ filename: f.filename, path: relPath, chars: f.content.length });
  }

  const namesList = saved.map(s => `"${s.filename}"`).join(', ');
  log(
    room,
    'arquivo',
    `${areaName(area, room)} salvou ${namesList} pelo Plano B (${mode === 'ai' ? 'organizado pela IA do app' : 'salvo direto no app'})`,
    area,
  );
  await scan(room, true);
  return {
    mode,
    model: mode === 'ai' ? llm.info() : null,
    resumo,
    saved,
  };
}

function fontesFor(room, st, area) {
  if (!st || !area || !M(room).AREAS[area]) return [];
  const ins = M(room).stageMesa(st, area);
  const ler = (ins && Array.isArray(ins.ler)) ? ins.ler : [];
  const stageStartFiles = room.game && room.game.stageStart && Array.isArray(room.game.stageStart.files)
    ? new Set(room.game.stageStart.files)
    : null;
  return ler.map(l => {
    const re = new RegExp(l.match, 'i');
    const matched = (room.brain.files || []).filter(f =>
      f.area === l.area
      && !['kit', 'carta', 'decisao'].includes(f.kind)
      && re.test(f.name)
      && (!stageStartFiles || stageStartFiles.has(f.path))
    );
    return {
      nome: l.nome,
      area: l.area,
      ok: matched.length > 0,
      files: matched.map(f => f.path),
    };
  });
}

function contextFor(room, area) {
  const lines = ['CONTEXTO RECUPERADO DO COMPANY BRAIN (cópia manual: é o que um RAG faria automaticamente)', ''];
  const fmt = v => (v === null || v === undefined || v === '' ? '' : v);
  const st = stage(room);
  const useStageStart = st && (/^r[1-4]$/.test(st.id) || /^ex\d+$/.test(st.id)) && room.game && room.game.stageStart;
  const o = useStageStart ? (room.game.stageStart.orders || []) : (room.derived.orders || []);
  if (ehCenario(room)) {
    const objs = useStageStart ? (room.game.stageStart.objetos || []) : ((room.derived.cenario && room.derived.cenario.objetos) || []);
    if (objs.length) {
      lines.push(`${M(room).objeto.nome} e demais chaves (versão vigente, consolidada dos registros):`);
      objs.forEach(x => lines.push(`${x.chave}: ${Object.entries(x.colunas).map(([c, v]) => `${c}=${v.valor}`).join('; ')}`));
      lines.push('');
    } else lines.push(`Ainda não há registros com chave (${M(room).objeto.prefixo}-001) no Company Brain.`, '');
  } else if (o.length) {
    lines.push('Pedidos (versão vigente, consolidada dos registros):');
    lines.push('pedido;cliente;qtd;preco;desconto;prazo;status;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real;receita;custo;margem%;parecer;recebido;pago;decisao;contato;dia_entrega;entregues;nota;ocorrencia');
    o.forEach(x => lines.push([x.pedido, x.cliente, x.qtd, x.preco, x.desconto, x.prazo, x.status, x.estoque, x.compra, x.custo_compra, x.logistica, x.previsao, x.viabilidade, x.custo_real, x.receita, x.custo, x.margem === null ? '' : (x.margem * 100).toFixed(2), x.parecer, x.recebido, x.pago, x.decisao, x.contato, x.dia_entrega, x.entregues, x.nota, x.ocorrencia].map(fmt).join(';')));
    lines.push('');
  } else lines.push('Ainda não há registros de pedidos no Company Brain.', '');

  const fontes = st && area ? fontesFor(room, st, area) : [];
  if (fontes.length) {
    lines.push('Fontes desta etapa:');
    for (const src of fontes) {
      if (!src.files.length) {
        lines.push(`--- ${src.nome} ---`, '(não encontrado no Company Brain)', '');
      } else {
        for (const p of src.files) {
          const t = (room._texts[p] && room._texts[p].text) || '';
          lines.push(`--- ${p} ---`, t.slice(0, 1200), '');
        }
      }
    }
  } else {
    const allowedAtStart = useStageStart && Array.isArray(room.game.stageStart.files)
      ? new Set(room.game.stageStart.files)
      : null;
    const recent = room.brain.files
      .filter(f => (M(room).AREA_KEYS.includes(f.area) || f.area === 'ceo') && !['kit', 'decisao'].includes(f.kind))
      .filter(f => !allowedAtStart || allowedAtStart.has(f.path))
      .sort((a, b) => b.seq - a.seq)
      .slice(0, 8);
    if (recent.length) {
      lines.push('Arquivos mais recentes:');
      for (const f of recent) {
        if (f.kind === 'carta' && area && M(room).AREAS[area] && !f.path.startsWith(M(room).AREAS[area].pasta)) continue;
        const t = (room._texts[f.path] && room._texts[f.path].text) || '';
        lines.push(`--- ${f.path} ---`, t.slice(0, 1200), '');
      }
    }
  }
  const noticias = News.paraContexto(room);
  if (noticias) lines.push(noticias);
  lines.push(`fonte: Company Brain ${M(room).empresa.nome}`);
  return lines.join('\n');
}

// Visão da partida para o analista do "Pergunte ao Company Brain": tudo o que um gestor atento olharia.
function visaoAnalista(room) {
  const list = stagesOf(room);
  const st = stage(room);
  const status = { setup: 'antes do play', running: 'em andamento', paused: 'pausado', ended: 'encerrado' }[room.game.status] || room.game.status;
  const ag = room.agentFiles || {}; const syn = room.syntheticFiles || {};
  return {
    empresa: `${M(room).empresa.nome} · sala "${room.name}"`,
    momento: st ? `${st.rodada} · ${st.titulo} (etapa ${room.game.stageIndex + 1} de ${list.length}); jogo ${status}` : `jogo ${status}`,
    mesas: M(room).AREA_KEYS.map(k => {
      const m = room.mesas[k]; const on = (room._presence && room._presence[k]) || 0;
      const quem = m.active && m.agente ? 'agente de IA' : !m.active ? 'sem pessoas, dados sintéticos automáticos' : on > 0 ? `pessoas (${on} aparelho(s))` : 'pessoas, sem aparelho conectado (dados sintéticos automáticos)';
      return `${areaName(k, room)}: ${quem}`;
    }),
    kpis: room.derived.kpis,
    cenario: room.derived.cenario || null,
    vars: require('./scenarios').varsDe(room),
    areasNomes: ehCenario(room) ? { ...Object.fromEntries(M(room).AREA_KEYS.map(k => [k, M(room).AREAS[k].nome])), ceo: room.game.direcao.nome } : null,
    snapshots: room.snapshots,
    orders: room.derived.orders,
    decisoesCeo: room.decisions,
    decisoesMesas: room.teamDecisions,
    etapas: list.map(x => ({ id: x.id, titulo: x.titulo })),
    checks: room.derived.checks,
    learnings: room.derived.learnings,
    timeline: room.timeline,
    inferencia: room.derived.ai && room.derived.ai.result ? room.derived.ai.result : (room._aiCache && room._aiCache.result) || null,
    files: room.brain.files.filter(f => f.kind !== 'kit' && room._texts[f.path] && room._texts[f.path].text)
      .map(f => ({ path: f.path, area: f.area, kind: f.kind, text: room._texts[f.path].text, agente: !!ag[f.path] || !!syn[f.path], sintetico: !!syn[f.path] && !ag[f.path] })),
  };
}

async function ragQuery(room, q, useLlm, historico) {
  const docs = room.brain.files.filter(f => room._texts[f.path] && room._texts[f.path].text && f.kind !== 'kit').map(f => ({ path: f.path, area: f.area, text: room._texts[f.path].text }));
  let index = null; let hits; let busca = null;
  if (room.storage && room.storage.provider === 'banco' && room.storage.connected) {
    // Company Brain em banco: busca híbrida (palavras + significado) direto no índice do banco.
    const permitidos = new Set(docs.map(d => d.path));
    busca = await BrainDB.buscar(BancoProvider.brainIdDe(room), q, { k: 8, permitidos });
    hits = busca.hits;
  } else { index = rag.buildIndex(docs); hits = rag.search(index, q, 8); }
  const prompt = rag.augmentedPrompt(q, hits);
  const model = llm.info();
  let answer = null, error = null, dossie = null;
  if (useLlm) {
    if (!llm.enabled()) {
      error = 'IA Gemini não configurada no servidor (defina GEMINI_API_KEY).';
    } else {
      try {
        const r = await analista.responder({ pergunta: q, trechos: hits, view: visaoAnalista(room), historico });
        answer = r.texto; dossie = r.tamanhoDossie;
      } catch (e) {
        error = e.message;
      }
    }
  }
  return { q, chunks: index ? index.n : (busca ? busca.trechos : 0), docs: docs.length, hits, prompt, answer, model, error, dossie, modoBusca: busca ? busca.modo : 'texto', avisoBusca: busca ? busca.aviso : null };
}

// ---------------- Exportação para banco de dados (Firestore) ----------------
function cleanObj(v) {
  if (v === undefined) return null;
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(cleanObj);
  const out = {};
  for (const [k, val] of Object.entries(v)) {
    if (val !== undefined) out[k] = cleanObj(val);
  }
  return out;
}

function exportSnapshot(room) {
  const st = stage(room);
  const safeConfig = {};
  if (room.storage && room.storage.config) {
    for (const k of ['repo', 'branch', 'basePath', 'folder', 'rootName', 'rootId', 'modo', 'brainId']) {
      if (typeof room.storage.config[k] === 'string' && room.storage.config[k]) {
        safeConfig[k] = room.storage.config[k].slice(0, 160);
      }
    }
  }
  return cleanObj({
    id: room.id,
    name: String(room.name || 'Sessão Company Brain').slice(0, 80),
    createdAtMs: Number(room.createdAt) || now(),
    status: room.game.status || 'setup',
    stageIndex: Number.isInteger(room.game.stageIndex) ? room.game.stageIndex : -1,
    stageId: st ? String(st.id).slice(0, 40) : '',
    stageTitle: st ? String(st.titulo).slice(0, 120) : (room.game.status === 'ended' ? 'Jogo encerrado' : 'Antes de começar'),
    stageRodada: st ? String(st.rodada).slice(0, 40) : '',
    telaoCode: String(room.telaoCode || '').slice(0, 16),
    mesas: Object.fromEntries(M(room).AREA_KEYS.map(k => [k, { code: room.mesas[k].code, active: !!room.mesas[k].active, agente: !!room.mesas[k].agente, nome: M(room).AREAS[k].nome }])),
    direcaoNome: room.game.direcao && room.game.direcao.nome ? room.game.direcao.nome : undefined,
    limites: room.limites ? { ...room.limites } : undefined,
    storage: {
      provider: room.storage.provider || '',
      connected: !!room.storage.connected,
      account: String(room.storage.account || '').slice(0, 120),
      root: String(room.storage.root || '').slice(0, 200),
      seeded: !!room.storage.seeded,
      config: safeConfig,
    },
    game: {
      status: room.game.status || 'setup',
      stageIndex: Number.isInteger(room.game.stageIndex) ? room.game.stageIndex : -1,
      stageStartedAt: typeof room.game.stageStartedAt === 'number' ? room.game.stageStartedAt : null,
      remainingMs: typeof room.game.remainingMs === 'number' ? room.game.remainingMs : remaining(room),
      delivered: room.game.delivered || {},
      spotlight: room.game.spotlight || null,
      spotlightAt: typeof room.game.spotlightAt === 'number' ? room.game.spotlightAt : null,
      planB: !!room.game.planB,
      extrasCount: Number.isInteger(room.game.extrasCount) ? room.game.extrasCount : 0,
      extras: Array.isArray(room.game.extras) ? room.game.extras.slice(0, 20) : [],
      direcao: room.game.direcao ? { nome: room.game.direcao.nome, substituta: room.game.direcao.substituta, segunda: room.game.direcao.segunda } : null,
      pendencias: Array.isArray(room.game.pendencias) ? room.game.pendencias.slice(-40) : [],
      stageStart: room.game.stageStart ? {
        orders: Array.isArray(room.game.stageStart.orders) ? room.game.stageStart.orders.slice(0, 80) : [],
        files: Array.isArray(room.game.stageStart.files) ? room.game.stageStart.files.slice(0, 200) : [],
      } : null,
    },
    decisions: room.decisions || {},
    teamDecisions: (Array.isArray(room.teamDecisions) ? room.teamDecisions : []).slice(0, 120),
    participantCount: Object.keys(room.participants || {}).length,
    participants: P.paraPersistir(room).slice(0, 200),
    news: News.paraPersistir(room),
    scenarioId: room.scenarioId || 'afroconnect',
    companyName: room.companyName || 'AfroConnect',
    companyType: room.companyType || 'produto',
    kpis: room.derived && room.derived.kpis ? room.derived.kpis : null,
    cenario: room.derived && room.derived.cenario ? room.derived.cenario : undefined,
    orders: ((room.derived && room.derived.orders) || []).slice(0, 80),
    snapshots: (room.snapshots || []).slice(-40),
    learnings: ((room.derived && room.derived.learnings) || []).slice(0, 100),
    timeline: (room.timeline || []).slice(-120).filter(ev => ev.type !== 'erro'),
    filesSummary: (room.brain.files || []).slice(0, 200).map(f => ({
      path: String(f.path || '').slice(0, 200),
      name: String(f.name || '').slice(0, 120),
      area: String(f.area || 'outro').slice(0, 32),
      kind: String(f.kind || 'documento').slice(0, 32),
      size: Number(f.size) || 0,
      modified: String(f.modified || new Date(f.seenAt || now()).toISOString()).slice(0, 40),
    })),
    brainTotal: (room.brain.files || []).length,
    lastScan: typeof room.brain.lastScan === 'number' ? room.brain.lastScan : null,
  });
}

// ---------------- Estado público ----------------
function filesFor(room, role, area) {
  const ag = room.agentFiles || {};
  const syn = room.syntheticFiles || {};
  const decAgente = new Set((room.teamDecisions || []).filter(d => d.agente).map(d => d.area));
  const all = room.brain.files.map(f => ({
    id: role === 'owner' ? (f.id || null) : undefined, path: f.path, name: f.name, area: f.area, kind: f.kind, size: f.size, modified: f.modified || new Date(f.seenAt).toISOString(),
    agente: !!ag[f.path] || !!syn[f.path] || (f.kind === 'decisao' && decAgente.has(f.area) && !!(room.mesas[f.area] && room.mesas[f.area].agente)),
    sintetico: !!syn[f.path] && !ag[f.path],
  }));
  if (role === 'owner' || (role === 'telao' && room.game.telaoGrafo)) return all;
  if (role === 'mesa') return all.filter(f => f.area === area || f.area === 'conhecimento' || f.area === 'raiz' || (f.area === 'ceo' && f.kind === 'registro'));
  return all.filter(f => f.area === 'conhecimento' || f.area === 'raiz');
}

function publicState(room, role, area, pid) {
  Cond.ensure(room);
  const list = stagesOf(room);
  const st = list[room.game.stageIndex] || null;
  const isOwner = role === 'owner';
  const showAllDecisions = isOwner || room.game.status === 'ended' || (st && st.id === 'cockpit');
  const allTeamDecs = Array.isArray(room.teamDecisions) ? room.teamDecisions : [];
  const r2Idx = list.findIndex(s => s.id === 'r2a' || s.id === 'r2');
  const gdriveTok = room._secrets && room._secrets.gdrive;
  const hasGdriveToken = !!(gdriveTok && gdriveTok.access_token && Date.now() < (gdriveTok.expires_at || 0));
  const base = {
    role, area: area || null, now: now(),
    room: { id: room.id, name: room.name, createdAt: room.createdAt, scenarioId: room.scenarioId || 'afroconnect', companyName: room.companyName || 'AfroConnect' },
    mesas: Object.fromEntries(M(room).AREA_KEYS.map(k => [k, {
      active: room.mesas[k].active,
      agente: !!room.mesas[k].agente,
      code: isOwner ? room.mesas[k].code : undefined,
      online: (room._presence && room._presence[k]) || 0,
      synthetic: synthetic.isSyntheticMesa(room, k),
      syntheticReason: synthetic.syntheticReason(room, k),
    }])),
    agentes: agentesPublico(room),
    telaoCode: isOwner ? room.telaoCode : undefined,
    storage: {
      provider: room.storage.provider,
      connected: room.storage.connected,
      account: room.storage.account,
      root: room.storage.root,
      seeded: room.storage.seeded,
      error: isOwner ? room.storage.error : undefined,
      config: isOwner ? room.storage.config : undefined,
      hasGithubToken: isOwner ? !!room._secrets.githubToken : undefined,
      hasGdriveToken: isOwner ? hasGdriveToken : undefined,
      gdriveExpiraEm: isOwner && gdriveTok && !gdriveTok.refresh_token ? gdriveTok.expires_at || null : undefined,
      gdriveRenovaSozinho: isOwner ? !!(gdriveTok && gdriveTok.refresh_token) : undefined,
      pendentes: isOwner ? (room.storage.pendentes || []).length : undefined,
      syncParadaDesde: isOwner ? room.storage.syncParadaDesde || null : undefined,
      gdriveRootId: isOwner ? ((room.storage.state && room.storage.state.rootId) || (room.storage.config && room.storage.config.rootId) || null) : undefined,
    },
    game: { status: room.game.status, stageIndex: room.game.stageIndex, remainingMs: remaining(room), stageMin: st ? st.min : null, spotlight: room.game.spotlight, spotlightAt: room.game.spotlightAt, planB: room.game.planB, telaoGrafo: !!room.game.telaoGrafo, delivered: Object.keys(room.game.delivered), stageBusy: stageLocks.has(room.id) },
    stages: list.map(s => ({ id: s.id, titulo: s.titulo, rodada: s.rodada, fase: s.fase, min: s.min, conceito: s.conceito, extra: s.extra || null })),
    stage: st ? { id: st.id, titulo: st.titulo, rodada: st.rodada, fase: st.fase, min: st.min, conceito: st.conceito, ceo: st.ceo, cartas: st.cartas || [], extra: st.extra || null } : null,
    brain: { lastScan: room.brain.lastScan, error: isOwner ? room.brain.error : undefined, syncParada: !!room.storage.syncParadaDesde, vazia: !!room.brain.vazia, restaurada: !!room._restaurada, scanning: room.brain.scanning, total: room.brain.files.length, porArea: Object.fromEntries([...M(room).AREA_KEYS, 'ceo'].map(k => [k, room.brain.files.filter(f => f.area === k && !['kit', 'carta', 'decisao'].includes(f.kind)).length])) },
    files: filesFor(room, role, area),
    checks: st ? room.derived.checks[st.id] : null,
    allChecks: room.derived.checks,
    decididas: Object.fromEntries(M(room).AREA_KEYS.map(k => [k, !!(st && findTeamDecision(room, st.id, k))])),
    decisoesMesas: showAllDecisions ? allTeamDecs : allTeamDecs.filter(d => d.area === area),
    kpis: room.derived.kpis, ai: room.derived.ai, orders: room.derived.orders, snapshots: room.snapshots,
    learnings: room.derived.learnings, parseErrors: isOwner ? room.derived.parseErrors : (room.derived.parseErrors || []).filter(e => e.area === area),
    direcao: { nome: room.game.direcao.nome },
    noticias: News.publico(room, role),
    timeline: room.timeline.slice(-60).filter(ev => role === 'owner' || !['erro', 'conducao', 'proposta'].includes(ev.type)).map(ev => (
      ev.type === 'carta' && role !== 'owner' && /Carta (B|R2ops)\b/.test(ev.text) && area !== 'ops' && r2Idx >= 0 && room.game.stageIndex <= r2Idx
        ? { ...ev, text: 'Uma carta foi entregue a uma das mesas' }
        : ev
    )),
    decisions: room.decisions,
    llm: llm.info(), desafio: M(room).DESAFIO7, perguntas: M(room).PERGUNTAS_CEO, code: M(room).CODE,
    areas: Object.fromEntries(M(room).AREA_KEYS.map(k => [k, { ...M(room).AREAS[k] }])),
    modelo: modeloPublico(room),
    cenario: room.derived.cenario || null,
  };
  if (role === 'mesa' && area) {
    const a = M(room).AREAS[area];
    base.mesa = {
      ...a,
      install: M(room).installPrompt(a, room.storage),
      prova1: M(room).PROVA1,
      prova1Challenge: M(room).PROVA1_AREA_CHALLENGE[area] || '',
      prova1Action: M(room).prova1ActionPrompt(a, room.storage),
      prova1Quick: M(room).prova1QuickPrompts(a),
      checkinPrompt: M(room).checkinPrompt(a, room.storage),
      checkinFile: `00 - Check-in Mesa ${a.n}.md`,
      checkinManualTip: M(room).checkinManualSaveTip(room.storage, a),
      roles: M(room).MESA_ROLES,
      aiGuides: M(room).AI_SETUP_GUIDES,
      instr: st ? M(room).stageMesa(st, area, room.storage) : null,
      fontes: st ? fontesFor(room, st, area) : [],
      decisao: st ? findTeamDecision(room, st.id, area) : null,
      proposta: st ? P.propostaDe(room, area, st.id) : null,
      pessoas: P.resumoMesa(room, area),
      eu: pid && room.participants && room.participants[pid] ? { ...P.publico(room.participants[pid]), checkinIA: room.participants[pid].ia ? P.textoCheckinIA(room, area, room.participants[pid]) : null } : null,
      podeDecidir: P.podeDecidir(room, area, pid),
      conexao: Cx.linksDe(room, area, pid),
      inbox: Cx.inboxPublico(room, area),
      podeAssumir: !!(pid && room.participants && room.participants[pid]) && !P.podeDecidir(room, area, pid) && !!P.motivoParaAssumir(room, area, { tempoEstourado: typeof remaining(room) === 'number' && remaining(room) < 0, decidida: !!(st && findTeamDecision(room, st.id, area)) }),
      checkinConfig: { papeis: P.PAPEIS, funcoes: P.FUNCOES_IA, ias: P.IAS, limites: P.limitesDe(room), toleranciaMs: P.toleranciaLider() },
      direcao: (() => {
        const d = room.game.direcao; const exerce = d.exercidaPor === area;
        return { nome: d.nome, exercendo: exerce, podeRegistrar: exerce && P.podeDecidir(room, area, pid), decisoes: exerce ? room.decisions : undefined };
      })(),
      cartas: Object.keys(room.game.delivered)
        .filter(id => M(room).CARTAS[id] && M(room).CARTAS[id].para.includes(area))
        .map(id => ({ id, rodada: M(room).CARTAS[id].rodada, titulo: M(room).CARTAS[id].titulo, texto: M(room).CARTAS[id].texto, fala: M(room).CARTAS[id].fala || null })),
    };
  }
  if (isOwner) {
    base.ownerView = {
      instr: st ? Object.fromEntries(M(room).AREA_KEYS.map(k => [k, M(room).stageMesa(st, k, room.storage)])) : null,
      cartas: Object.keys(M(room).CARTAS).map(id => ({ id, rodada: M(room).CARTAS[id].rodada, titulo: M(room).CARTAS[id].titulo, para: M(room).CARTAS[id].para, delivered: !!room.game.delivered[id], texto: M(room).CARTAS[id].texto, fala: M(room).CARTAS[id].fala || null })),
      extraModelos: M(room).EXTRA_MODELOS,
      pessoas: Object.fromEntries(M(room).AREA_KEYS.map(k => [k, P.resumoMesa(room, k)])),
      propostas: Object.fromEntries(M(room).AREA_KEYS.map(k => [k, st ? P.propostaDe(room, k, st.id) : null])),
      selos: (room.selos || []).slice(-60),
      conducao: Cond.publicoMediador(room),
      inbox: Object.fromEntries(M(room).AREA_KEYS.map(k => { const l = Cx.inboxDe(room, k); return [k, { rascunho: l.filter(d => d.status === 'rascunho').length, aprovado: l.filter(d => d.status === 'aprovado').length, publicado: l.filter(d => d.status === 'publicado').length }]; })),
      direcao: Cond.publicoDirecao(room),
      podeDirigir: Object.fromEntries(M(room).AREA_KEYS.map(k => [k, !!Cond.mesaQuePodeDirigir(room, [k])])),
    };
    base.persist = exportSnapshot(room);
  }
  if (room.game.spotlight) base.spotlightFiles = room.brain.files.filter(f => f.area === room.game.spotlight && !['kit', 'carta', 'decisao'].includes(f.kind)).map(f => f.name);
  if (role === 'telao' && st && st.cartas) base.telaoCartas = st.cartas.filter(id => M(room).CARTAS[id] && !M(room).CARTAS[id].silenciosa).map(id => ({ id, titulo: M(room).CARTAS[id].titulo, fala: M(room).CARTAS[id].fala || null }));
  return base;
}

// O que o app precisa saber do modelo da sala para desenhar mesas, cores, direção e cockpit.
function modeloPublico(room) {
  const mm = M(room);
  const Mo2 = require('./modelo');
  const modo = Mo2.MODOS.find(x => x.id === mm.modo) || Mo2.MODOS[0];
  const sc = mm.cenario;
  return {
    tipo: mm.tipo, modo: modo.id, modoNome: modo.nome, empresa: mm.empresa.nome, code: mm.CODE,
    ordem: mm.AREA_KEYS.slice(),
    objeto: { nome: mm.objeto.nome, prefixo: mm.objeto.prefixo, chave: mm.objeto.chave, agrupador: mm.objeto.agrupador || null },
    direcao: { nome: room.game.direcao.nome, pasta: mm.CEO_AREA.pasta, colunas: mm.CEO_AREA.colunas.slice(), decisoes: (mm.VALORES.decisao || []).slice() },
    pergunta: sc && sc.apresentacao ? sc.apresentacao.pergunta : null,
    // Chaves que a direção costuma decidir (do gabarito), para o formulário já abrir com elas.
    chavesDirecao: sc ? [...new Set(((sc.gabarito && sc.gabarito.registros) || []).filter(x => x.mesa === '_direcao').map(x => x.linha[mm.CEO_AREA.colunas[0]]).filter(Boolean))] : null,
    indicadores: sc ? (sc.indicadores || []).map(i => ({ id: i.id, nome: i.nome, unidade: i.unidade })) : null,
  };
}

// Estado público dos agentes (o módulo de agentes registra a função ao iniciar).
let agentesPublico = () => ({});
function setAgentesPublico(fn) { agentesPublico = fn; }

module.exports = { confirmarCheckinIA, remaining, connectStorage, seed, scan, inferMetrics, classify, derive, start, next, prev, pause, resume, addExtra, mesaDecisao, recordDecisions, saveCheckin, planB, generateSyntheticForStage, contextFor, ragQuery, visaoAnalista, exportSnapshot, publicState, log, stage, stagesOf, onStageStart, writeBrain, instrFor, fontesStatus, fontesFor, setAgentesPublico };
