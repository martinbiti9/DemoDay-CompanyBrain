const path = require('path');
const LocalProvider = require('./local');
const GitHubProvider = require('./github');
const GDriveProvider = require('./gdrive');
const OneDriveProvider = require('./onedrive');
const BancoProvider = require('./banco');

const LOCAL_BASE = () => path.resolve(process.env.LOCAL_BRAINS_DIR || path.join(__dirname, '..', '..', 'brains'));
const allowAbsolute = () => process.env.ALLOW_LOCAL_ABSOLUTE === 'true';

function localRoot(folder, roomId) {
  const f = String(folder || '').trim();
  if (f && path.isAbsolute(f)) {
    if (!allowAbsolute()) throw new Error('Caminho absoluto desativado neste servidor (ALLOW_LOCAL_ABSOLUTE=false). Use só um nome de pasta.');
    return f;
  }
  const safe = (f || `sala-${roomId}`).replace(/[^\w\- ]+/g, '').trim() || `sala-${roomId}`;
  return path.join(LOCAL_BASE(), safe);
}

function criarProvider(room) {
  const st = room.storage; const sec = room._secrets || {};
  if (!st || !st.provider) throw new Error('Escolha onde fica o Company Brain');
  st.state = st.state || {};
  if (st.provider === 'local') return new LocalProvider({ root: localRoot(st.config.folder, room.id) });
  if (st.provider === 'github') return new GitHubProvider(st.config, sec);
  if (st.provider === 'gdrive') return new GDriveProvider(st.config, sec, st.state);
  if (st.provider === 'onedrive') return new OneDriveProvider(st.config, sec);
  if (st.provider === 'banco') return new BancoProvider(room);
  throw new Error('Conector desconhecido');
}

// ---------------- Fila de gravação ----------------
// 1) Uma gravação por vez em cada sala: duas mesas (ou um agente e uma notícia) gravando ao mesmo tempo
//    numa pasta nova criavam pastas duplicadas no Google Drive, e os arquivos se dividiam entre elas.
// 2) Quando o acesso venceu (token do Drive de 1 hora) ou a rede falhou, o arquivo espera na fila em vez
//    de se perder, e é enviado assim que o acesso volta (renovação, reconexão ou próxima leitura).
const MAX_PENDENTES = 300;
function erroTransitorio(e) {
  const m = String((e && e.message) || e || '');
  return /expirou|expirada|vencid|Conecte sua conta|conecte a conta|\b401\b|\b429\b|rateLimit|\b5\d\d\b|fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network|AbortError|timeout/i.test(m);
}
function enfileirar(room, rel, text, motivo, meta) {
  const st = room.storage; if (!st) return;
  st.pendentes = Array.isArray(st.pendentes) ? st.pendentes.filter(x => x.rel !== rel) : [];
  st.pendentes.push({ rel, text: String(text), at: Date.now(), motivo: String(motivo || '').slice(0, 200), meta: meta || null });
  if (st.pendentes.length > MAX_PENDENTES) st.pendentes.splice(0, st.pendentes.length - MAX_PENDENTES);
  if (!st.syncParadaDesde) st.syncParadaDesde = Date.now();
}
function naFila(room, tarefa) {
  const prox = (room._filaEscrita || Promise.resolve()).then(tarefa);
  room._filaEscrita = prox.catch(() => {});
  return prox;
}

function makeProvider(room) {
  const prov = criarProvider(room);
  const escrever = prov.writeText.bind(prov);
  prov.writeText = (rel, text, meta) => naFila(room, async () => {
    try {
      const r = await escrever(rel, text, meta);
      // Um arquivo novo na fila não pode ser sobrescrito depois por uma versão antiga pendente.
      if (Array.isArray(room.storage.pendentes)) room.storage.pendentes = room.storage.pendentes.filter(x => x.rel !== rel);
      return { ...(r && typeof r === 'object' ? r : {}), ok: true };
    } catch (e) {
      if (!erroTransitorio(e)) throw e;
      enfileirar(room, rel, text, e.message, meta);
      return { ok: false, pendente: true, motivo: e.message };
    }
  });
  return prov;
}

// Envia o que ficou na fila. Para no primeiro erro transitório (o acesso ainda não voltou).
async function enviarPendentes(room) {
  const st = room.storage;
  if (!st || !st.connected || !Array.isArray(st.pendentes) || !st.pendentes.length) return { enviados: 0, restantes: (st && st.pendentes && st.pendentes.length) || 0 };
  return naFila(room, async () => {
    let enviados = 0; const descartados = [];
    let prov;
    try { prov = criarProvider(room); } catch (e) { return { enviados: 0, restantes: st.pendentes.length, erro: e.message }; }
    while (st.pendentes.length) {
      const item = st.pendentes[0];
      try { await prov.writeText(item.rel, item.text, item.meta || undefined); enviados++; st.pendentes.shift(); }
      catch (e) {
        if (erroTransitorio(e)) return { enviados, restantes: st.pendentes.length, erro: e.message };
        descartados.push({ rel: item.rel, erro: e.message }); st.pendentes.shift();
      }
    }
    return { enviados, restantes: 0, descartados };
  });
}

module.exports = { makeProvider, criarProvider, enviarPendentes, erroTransitorio, allowAbsolute, LOCAL_BASE };
