// Condução automática da sala e papel de direção configurável.
//
// Condução: quando a etapa passa 3 minutos do tempo, o mediador recebe um alerta com 30 segundos
// para escolher "Continuar" (avança) ou "Aguardar mais 3 min". Sem resposta, a sala avança sozinha
// e as mesas sem decisão ficam como pendência, visível só no cockpit do mediador.
//
// Direção: o papel que decide pelos pedidos (CEO por padrão) tem nome configurável e uma mesa
// substituta (com segunda opção). Se o mediador não registra as decisões da direção até o fim da
// etapa, a liderança da mesa substituta passa a decidir, com o selo "decisão por substituição".
// Um agente de IA nunca exerce a direção.
const C = require('./content');
const Mo = { de: room => require('./modelo').de(room) }; // carregado sob demanda: evita ciclo com scenarios.js
const P = require('./participants');

const ESTOURO_MS = () => Number(process.env.CONDUCAO_ESTOURO_MS || 180000);
const ALERTA_MS = () => Number(process.env.CONDUCAO_ALERTA_MS || 30000);
const ESPERA_MS = () => Number(process.env.CONDUCAO_ESPERA_MS || 180000);
const NOMES_DIRECAO = ['CEO', 'Diretoria', 'Gestor de produto', 'CRO', 'COO', 'Gerente de operações', 'Head comercial'];

function limpaNome(v) { return String(v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40); }

function ensure(room) {
  if (!room.game) return null;
  const g = room.game;
  if (!g.direcao || typeof g.direcao !== 'object') g.direcao = {};
  const d = g.direcao;
  d.nome = limpaNome(d.nome) || 'CEO';
  d.substituta = Mo.de(room).AREA_KEYS.includes(d.substituta) ? d.substituta : null;
  d.segunda = Mo.de(room).AREA_KEYS.includes(d.segunda) && d.segunda !== d.substituta ? d.segunda : null;
  d.exercidaPor = Mo.de(room).AREA_KEYS.includes(d.exercidaPor) ? d.exercidaPor : null; // null = mediador
  if (!d.decididoEm || typeof d.decididoEm !== 'object') d.decididoEm = {};
  if (!Array.isArray(g.pendencias)) g.pendencias = [];
  if (!g.espera || typeof g.espera !== 'object') g.espera = {};
  if (g.alerta && typeof g.alerta !== 'object') g.alerta = null;
  if (g.autoConducao === undefined) g.autoConducao = true;
  return g;
}

function configurarDirecao(room, p = {}) {
  const g = ensure(room); const d = g.direcao;
  if (p.nome !== undefined) d.nome = limpaNome(p.nome) || 'CEO';
  if (p.substituta !== undefined) d.substituta = Mo.de(room).AREA_KEYS.includes(p.substituta) ? p.substituta : null;
  if (p.segunda !== undefined) d.segunda = Mo.de(room).AREA_KEYS.includes(p.segunda) ? p.segunda : null;
  if (d.segunda === d.substituta) d.segunda = null;
  if (p.exercidaPor !== undefined) {
    if (p.exercidaPor === null || p.exercidaPor === 'mediador') d.exercidaPor = null;
    else {
      const k = mesaQuePodeDirigir(room, [p.exercidaPor]);
      if (!k) throw new Error('Essa mesa não pode exercer a direção: precisa estar ativa e com pessoas (agente de IA não decide)');
      d.exercidaPor = k;
    }
  }
  if (p.autoConducao !== undefined) g.autoConducao = !!p.autoConducao;
  return publicoDirecao(room);
}

// Uma mesa só dirige se estiver ativa, não for agente de IA e tiver alguém no check-in (ou aparelho conectado).
function mesaQuePodeDirigir(room, candidatas) {
  for (const k of candidatas) {
    if (!k || !room.mesas[k] || !room.mesas[k].active || room.mesas[k].agente) continue;
    const temGente = P.temCheckin(room, k) || ((room._presence && room._presence[k]) || 0) > 0;
    if (temGente) return k;
  }
  return null;
}

function publicoDirecao(room) {
  const d = ensure(room).direcao;
  return { nome: d.nome, substituta: d.substituta, segunda: d.segunda, exercidaPor: d.exercidaPor, nomes: NOMES_DIRECAO };
}

// Mesas ativas com pessoas que ainda não registraram a decisão da etapa (agentes não ficam pendentes).
function pendentes(room, game, st) {
  if (!st) return [];
  return Mo.de(room).AREA_KEYS.filter(k => {
    const m = room.mesas[k];
    if (!m || !m.active || m.agente) return false;
    // Mesa sem ninguém (sintética) nunca decide: não vira pendência.
    if (!P.temCheckin(room, k) && !((room._presence && room._presence[k]) || 0)) return false;
    const ins = Mo.de(room).stageMesa(st, k, room.storage);
    if (!ins || !ins.decisao) return false;
    return !(room.teamDecisions || []).some(d => d.stage === st.id && d.area === k);
  });
}

function limiarMs(room) {
  const g = ensure(room);
  return ESTOURO_MS() + (g.espera[g.stageIndex] || 0);
}

// Chamado a cada segundo pelo servidor. Devolve true quando algo mudou e as telas precisam ser atualizadas.
async function tick(room, game) {
  const g = ensure(room);
  if (!g || g.status !== 'running') { if (g && g.alerta) { g.alerta = null; return true; } return false; }
  const list = game.stagesOf(room);
  const st = list[g.stageIndex];
  if (!st) return false;
  let mudou = false;
  if (g.alerta && g.alerta.stageIndex !== g.stageIndex) { g.alerta = null; mudou = true; }
  const rest = game.remaining(room);
  // Direção por substituição: o tempo da etapa acabou e o mediador não registrou as decisões da direção.
  if (st.id === 'ceo' && typeof rest === 'number' && rest < 0 && !g.direcao.exercidaPor && !g.direcao.decididoEm[st.id]) {
    const k = mesaQuePodeDirigir(room, [g.direcao.substituta, g.direcao.segunda]);
    if (k) {
      g.direcao.exercidaPor = k;
      const txt = `${g.direcao.nome} sem decisão no tempo: a liderança da Mesa ${Mo.de(room).AREAS[k].n} (${Mo.de(room).AREAS[k].nome}) passa a decidir por substituição`;
      game.log(room, 'conducao', txt);
      P.registrarSelo(room, k, 'direcao', txt, { motivo: 'substituicao' });
      mudou = true;
    }
  }
  const ultima = g.stageIndex >= list.length - 1;
  if (!g.autoConducao || ultima || typeof rest !== 'number') return mudou;
  if (!g.alerta && rest <= -limiarMs(room)) {
    g.alerta = { stageIndex: g.stageIndex, stageId: st.id, stageTitulo: st.titulo, desde: Date.now(), ate: Date.now() + ALERTA_MS(), pendentes: pendentes(room, game, st) };
    game.log(room, 'conducao', `${st.titulo} passou ${Math.round(limiarMs(room) / 60000)} min do tempo: alerta de condução para o mediador`);
    return true;
  }
  if (g.alerta && Date.now() >= g.alerta.ate) {
    await avancar(room, game, 'automatico');
    return true;
  }
  return mudou;
}

async function avancar(room, game, origem) {
  const g = ensure(room);
  const list = game.stagesOf(room);
  const st = list[g.stageIndex];
  const pend = st ? pendentes(room, game, st) : [];
  for (const k of pend) {
    if (!g.pendencias.some(x => x.stageId === st.id && x.area === k)) {
      g.pendencias.push({ stageId: st.id, stageTitulo: st.titulo, rodada: st.rodada, area: k, desde: Date.now(), origem });
      P.registrarSelo(room, k, 'pendencia', `${Mo.de(room).AREAS[k].nome} ficou sem decisão em ${st.titulo} (${origem === 'automatico' ? 'avanço automático' : 'mediador avançou'})`, { stageId: st.id });
    }
  }
  g.alerta = null;
  if (st) game.log(room, 'conducao', origem === 'automatico'
    ? `Sem resposta do mediador em ${Math.round(ALERTA_MS() / 1000)} s: a sala avançou sozinha${pend.length ? ` com ${pend.length} pendência(s)` : ''}`
    : `Mediador escolheu continuar${pend.length ? ` com ${pend.length} pendência(s)` : ''}`);
  return game.next(room);
}

async function acao(room, game, tipo) {
  const g = ensure(room);
  if (tipo === 'continuar') return avancar(room, game, 'mediador');
  if (tipo === 'aguardar') {
    // Mais 3 minutos a partir de agora, mesmo que o mediador tenha respondido no fim dos 30 segundos.
    const atraso = Math.max(0, -(game.remaining(room) || 0));
    g.espera[g.stageIndex] = Math.max(g.espera[g.stageIndex] || 0, atraso - ESTOURO_MS()) + ESPERA_MS();
    g.alerta = null;
    game.log(room, 'conducao', `Mediador pediu mais ${Math.round(ESPERA_MS() / 60000)} min para a etapa`);
    return { aguardando: true };
  }
  throw new Error('Ação de condução desconhecida');
}

// Quando uma decisão chega depois que a etapa ficou pendente, a pendência é marcada como resolvida.
function resolverPendencia(room, stageId, area) {
  const g = ensure(room);
  const p = g.pendencias.find(x => x.stageId === stageId && x.area === area && !x.resolvidaEm);
  if (p) p.resolvidaEm = Date.now();
}

function marcarDecisaoDirecao(room, stageId) {
  const g = ensure(room);
  if (stageId) g.direcao.decididoEm[stageId] = Date.now();
}

function publicoMediador(room) {
  const g = ensure(room);
  return {
    alerta: g.alerta ? { ...g.alerta, restanteMs: Math.max(0, g.alerta.ate - Date.now()) } : null,
    pendencias: g.pendencias.slice(-40),
    espera: g.espera[g.stageIndex] || 0,
    autoConducao: !!g.autoConducao,
    estouroMs: ESTOURO_MS(),
    alertaMs: ALERTA_MS(),
  };
}

module.exports = { ensure, tick, acao, avancar, pendentes, configurarDirecao, publicoDirecao, publicoMediador, mesaQuePodeDirigir, resolverPendencia, marcarDecisaoDirecao, NOMES_DIRECAO };
