// Salas em memória com gravação em disco (data/rooms.json). Sem login: dono tem uma chave secreta; mesas têm códigos curtos.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const C = require('./content');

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
    const arr = [...rooms.values()].map(r => { const { _texts, _index, _oauth, ...rest } = r; return rest; });
    fs.writeFileSync(FILE, JSON.stringify(arr), { encoding: 'utf8', mode: 0o600 });
  }, 400);
}

function createRoom({ name, areas, agentes }) {
  const id = crypto.randomBytes(5).toString('hex');
  // Mesas sem pessoas viram agentes de IA (a não ser que o mediador desligue a opção): nenhum processo fica sem dono.
  // Sem nenhuma mesa humana e com agentes, os quatro agentes jogam e o mediador assiste como CEO.
  const completar = agentes !== false;
  const lista = Array.isArray(areas) ? areas.filter(a => C.AREA_KEYS.includes(a)) : C.AREA_KEYS;
  const active = lista.length || completar ? lista : C.AREA_KEYS;
  const mesas = {};
  C.AREA_KEYS.forEach(k => { const humana = active.includes(k); mesas[k] = { code: uniqueCode(), active: humana || completar, agente: !humana && completar }; });
  const room = {
    id, name: String(name || 'Sessão Company Brain').slice(0, 80), createdAt: Date.now(),
    ownerKey: crypto.randomBytes(18).toString('hex'), telaoCode: uniqueCode(), mesas,
    storage: { provider: null, config: {}, connected: false, account: null, root: null, seeded: false, error: null, state: {} },
    _secrets: {},
    game: { status: 'setup', stageIndex: -1, stageStartedAt: null, remainingMs: null, delivered: {}, spotlight: null, spotlightAt: null, planB: false },
    brain: { files: [], lastScan: null, scanning: false, error: null, seen: {} },
    derived: { orders: [], kpis: null, learnings: [], checks: {}, registros: [], parseErrors: [] },
    snapshots: [], timeline: [], decisions: {},
    _texts: {},
  };
  rooms.set(id, room); save();
  return room;
}
function findByCode(c) {
  const v = String(c || '').trim().toUpperCase();
  if (!v) return null;
  for (const r of rooms.values()) {
    if (r.telaoCode === v) return { room: r, role: 'telao' };
    for (const k of C.AREA_KEYS) if (r.mesas[k].code === v && r.mesas[k].active) return { room: r, role: 'mesa', area: k };
  }
  return null;
}
function findByOwner(id, key) { const r = rooms.get(id); return r && key && r.ownerKey === key ? r : null; }

module.exports = { rooms, load, save, createRoom, findByCode, findByOwner, DATA_DIR };
