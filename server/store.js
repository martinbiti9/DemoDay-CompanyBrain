// Salas em memória com gravação em disco (data/rooms.json). Sem login: dono tem uma chave secreta; mesas têm códigos curtos.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const C = require('./content');
// Mesas do modelo da sala (AfroConnect ou cenário). Carregado sob demanda para evitar ciclo de módulos.
const chavesDe = scenarioId => require('./modelo').de({ scenarioId }).AREA_KEYS;

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const FILE = path.join(DATA_DIR, 'rooms.json');
const PERSIST = process.env.PERSIST !== 'false';
const MAX_AGE_DAYS = Number(process.env.ROOM_MAX_AGE_DAYS || 7);
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rooms = new Map();

const code = (n = 6) => Array.from(crypto.randomBytes(n), b => ALPH[b % ALPH.length]).join('');
function uniqueCode() { let c; do { c = code(); } while (findByCode(c)); return c; }

function load() {
  if (!PERSIST || !fs.existsSync(FILE)) return;
  try {
    const arr = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
    for (const r of arr) if (r.createdAt > cutoff) { r.brain = { ...(r.brain || {}), scanning: false }; r._texts = {}; rooms.set(r.id, r); }
  } catch (e) { console.error('Não foi possível ler data/rooms.json:', e.message); }
}
let timer = null;
function save() {
  if (!PERSIST) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const arr = [...rooms.values()].map(r => {
      const { _texts, _index, _oauth, ...rest } = r;
      if (rest._secrets && rest._secrets.gdrive && rest._secrets.gdrive.clientManaged) {
        const { gdrive, ...otherSecrets } = rest._secrets;
        return { ...rest, _secrets: otherSecrets };
      }
      return rest;
    });
    fs.writeFileSync(FILE, JSON.stringify(arr), { encoding: 'utf8', mode: 0o600 });
  }, 400);
}

function createRoom({ name, areas, agentes, planB, scenarioId }) {
  const id = crypto.randomBytes(5).toString('hex');
  // Mesas sem pessoas viram agentes de IA (a não ser que o mediador desligue a opção): nenhum processo fica sem dono.
  // Sem nenhuma mesa humana e com agentes, os quatro agentes jogam e o mediador assiste como CEO.
  // Com a opção desligada, as mesas desmarcadas ficam inativas e recebem os dados sintéticos automáticos.
  const completar = agentes !== false;
  const KEYS = chavesDe(scenarioId);
  const lista = Array.isArray(areas) ? areas.filter(a => KEYS.includes(a)) : KEYS;
  const active = lista;
  const mesas = {};
  KEYS.forEach(k => { const humana = active.includes(k); mesas[k] = { code: uniqueCode(), active: humana || completar, agente: !humana && completar }; });
  const room = {
    id, name: String(name || 'Sessão Company Brain').slice(0, 80), createdAt: Date.now(), scenarioId: scenarioId || 'afroconnect',
    ownerKey: crypto.randomBytes(18).toString('hex'), telaoCode: uniqueCode(), mesas,
    storage: { provider: null, config: {}, connected: false, account: null, root: null, seeded: false, error: null, state: {} },
    _secrets: {},
    game: { status: 'setup', stageIndex: -1, stageStartedAt: null, remainingMs: null, delivered: {}, spotlight: null, spotlightAt: null, planB: Boolean(planB), extrasCount: 0, extras: [], stageStart: null },
    brain: { files: [], lastScan: null, scanning: false, error: null, seen: {} },
    derived: { orders: [], kpis: null, learnings: [], checks: {}, registros: [], parseErrors: [] },
    snapshots: [], timeline: [], decisions: {}, teamDecisions: [],
    participants: {}, lideranca: {}, propostas: {}, selos: [],
    _texts: {},
  };
  // Sala de cenário: empresa e direção (nome, mesa substituta e segunda opção) vêm do cenário.
  const mm = require('./modelo').de(room);
  if (mm.cenario) {
    room.companyName = mm.empresa.nome; room.companyType = mm.empresa.tipo || '';
    const d = mm.cenario.direcao || {};
    room.game.direcao = { nome: d.nome || 'CEO', substituta: d.substituta || null, segunda: d.segunda || null };
  }
  rooms.set(id, room); save();
  return room;
}

function restoreRoom(snap) {
  if (!snap || typeof snap !== 'object') throw new Error('Dados da partida inválidos');
  const id = String(snap.id || '').trim();
  const ownerKey = String(snap.ownerKey || '').trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(id) || ownerKey.length < 12) {
    throw new Error('Identificador ou chave da sala inválidos');
  }
  const existing = rooms.get(id);
  if (existing && existing.ownerKey === ownerKey) {
    return { room: existing, alreadyLoaded: true };
  }
  const mesas = {};
  const scenarioId = typeof snap.scenarioId === 'string' ? snap.scenarioId.slice(0, 40) : 'afroconnect';
  const KEYS = chavesDe(scenarioId);
  KEYS.forEach(k => {
    const src = snap.mesas && snap.mesas[k];
    const desiredCode = src && typeof src.code === 'string' && /^[A-Z0-9]{6}$/.test(src.code.toUpperCase())
      ? src.code.toUpperCase()
      : uniqueCode();
    const conflict = findByCode(desiredCode);
    mesas[k] = {
      code: conflict && conflict.room.id !== id ? uniqueCode() : desiredCode,
      active: src && typeof src.active === 'boolean' ? src.active : true,
      agente: !!(src && src.agente === true),
    };
  });
  const desiredTelao = typeof snap.telaoCode === 'string' && /^[A-Z0-9]{6}$/.test(snap.telaoCode.toUpperCase())
    ? snap.telaoCode.toUpperCase()
    : uniqueCode();
  const telaoConflict = findByCode(desiredTelao);
  const telaoCode = telaoConflict && telaoConflict.room.id !== id ? uniqueCode() : desiredTelao;

  const st = snap.storage && typeof snap.storage === 'object' ? snap.storage : {};
  const g = snap.game && typeof snap.game === 'object' ? snap.game : {};
  const validStatus = ['setup', 'running', 'paused', 'ended'].includes(g.status) ? g.status : (['setup', 'running', 'paused', 'ended'].includes(snap.status) ? snap.status : 'setup');
  const files = Array.isArray(snap.filesSummary)
    ? snap.filesSummary.slice(0, 200).map(f => ({
      path: String(f.path || ''),
      name: String(f.name || ''),
      area: String(f.area || 'outro'),
      kind: String(f.kind || 'documento'),
      size: Number(f.size) || 0,
      modified: f.modified || new Date().toISOString(),
      seenAt: Date.parse(f.modified || '') || Date.now(),
      seq: Date.parse(f.modified || '') || Date.now(),
    }))
    : [];

  const room = {
    id,
    name: String(snap.name || 'Sessão Company Brain').slice(0, 80),
    createdAt: Number(snap.createdAtMs) || Date.now(),
    ownerKey,
    telaoCode,
    mesas,
    // A partida salva na nuvem guarda os limites dentro de "game" e o cockpit do cenário dentro de "kpis".
    limites: (snap.limites || (snap.game && snap.game.limites)) && typeof (snap.limites || snap.game.limites) === 'object' ? (l => ({ pessoasPorMesa: Number(l.pessoasPorMesa) || undefined, iasPorMesa: Number(l.iasPorMesa) || undefined, pessoasPorSala: Number(l.pessoasPorSala) || undefined }))(snap.limites || snap.game.limites) : undefined,
    storage: {
      provider: ['local', 'github', 'gdrive', 'onedrive', 'banco'].includes(st.provider) ? st.provider : null,
      config: st.config && typeof st.config === 'object' ? { ...st.config } : {},
      // O Company Brain em banco não depende de credencial do mediador: volta conectado.
      connected: st.provider === 'banco',
      account: st.account || null,
      root: st.root || null,
      seeded: !!st.seeded,
      error: null,
      state: {},
    },
    _secrets: {},
    game: {
      status: validStatus,
      stageIndex: Number.isInteger(g.stageIndex) ? g.stageIndex : (Number.isInteger(snap.stageIndex) ? snap.stageIndex : -1),
      stageStartedAt: typeof g.stageStartedAt === 'number' ? g.stageStartedAt : Date.now(),
      remainingMs: typeof g.remainingMs === 'number' ? g.remainingMs : null,
      delivered: g.delivered && typeof g.delivered === 'object' ? { ...g.delivered } : {},
      spotlight: KEYS.includes(g.spotlight) ? g.spotlight : null,
      spotlightAt: typeof g.spotlightAt === 'number' ? g.spotlightAt : null,
      planB: !!g.planB,
      extrasCount: Number.isInteger(g.extrasCount) ? g.extrasCount : 0,
      extras: Array.isArray(g.extras) ? g.extras.slice(0, 20) : [],
      stageStart: g.stageStart && typeof g.stageStart === 'object' ? g.stageStart : null,
      direcao: g.direcao && typeof g.direcao === 'object' ? { nome: g.direcao.nome, substituta: g.direcao.substituta, segunda: g.direcao.segunda } : undefined,
      pendencias: Array.isArray(g.pendencias) ? g.pendencias.slice(-40) : [],
    },
    scenarioId,
    companyName: typeof snap.companyName === 'string' ? snap.companyName.slice(0, 80) : 'AfroConnect',
    companyType: typeof snap.companyType === 'string' ? snap.companyType.slice(0, 40) : 'produto',
    news: { itens: Array.isArray(snap.news) ? snap.news.slice(-40).map(x => ({ abertaPor: {}, citadaPor: [], ...x })) : [], fila: [], auto: true, seq: Array.isArray(snap.news) ? snap.news.length : 0 },
    brain: {
      files,
      lastScan: typeof snap.lastScan === 'number' ? snap.lastScan : null,
      scanning: false,
      error: null,
      seen: {},
    },
    derived: {
      orders: Array.isArray(snap.orders) ? snap.orders.slice(0, 100) : [],
      kpis: snap.kpis && typeof snap.kpis === 'object' && snap.kpis.tipo !== 'cenario' ? (k => { delete k.cenario; return Object.keys(k).length ? k : null; })({ ...snap.kpis }) : null,
      cenario: snap.cenario && typeof snap.cenario === 'object' ? snap.cenario : (snap.kpis && snap.kpis.cenario && typeof snap.kpis.cenario === 'object' ? snap.kpis.cenario : undefined),
      learnings: Array.isArray(snap.learnings) ? snap.learnings.slice(0, 120) : [],
      checks: snap.checks && typeof snap.checks === 'object' ? { ...snap.checks } : {},
      registros: [],
      parseErrors: [],
    },
    snapshots: Array.isArray(snap.snapshots) ? snap.snapshots.slice(0, 40) : [],
    timeline: Array.isArray(snap.timeline) ? snap.timeline.slice(0, 150) : [],
    decisions: snap.decisions && typeof snap.decisions === 'object' ? { ...snap.decisions } : {},
    teamDecisions: Array.isArray(snap.teamDecisions) ? snap.teamDecisions.slice(0, 120) : [],
    _texts: {},
    // Até a primeira leitura com texto, o cockpit mostra os indicadores da foto (ver derive em game.js).
    _restaurada: true,
  };
  rooms.set(id, room); save();
  return { room, alreadyLoaded: false };
}

function findByCode(c) {
  const v = String(c || '').trim().toUpperCase();
  if (!v) return null;
  for (const r of rooms.values()) {
    if (r.telaoCode === v) return { room: r, role: 'telao' };
    for (const [k, m] of Object.entries(r.mesas || {})) if (m && m.code === v && m.active) return { room: r, role: 'mesa', area: k };
  }
  return null;
}
function findByOwner(id, key) { const r = rooms.get(id); return r && key && r.ownerKey === key ? r : null; }

module.exports = { rooms, load, save, createRoom, restoreRoom, findByCode, findByOwner, DATA_DIR };
