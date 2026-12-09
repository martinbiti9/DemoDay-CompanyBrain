// Check-in das pessoas na mesa: nome, contato, papéis, IA declarada e função da IA.
// Regras do jogo aplicadas aqui: Líder único, uma IA por função, quem escreve não confere,
// liderança substituta e confirmação da IA pelo próprio registro de check-in.
const crypto = require('crypto');
const C = require('./content');
const Mo = { de: room => require('./modelo').de(room) }; // carregado sob demanda: evita ciclo com scenarios.js

const PAPEIS = [
  { id: 'lider', nome: 'Líder', resumo: 'Conduz a mesa e envia a decisão' },
  { id: 'piloto', nome: 'Piloto da IA', resumo: 'Opera uma IA e responde por ela' },
  { id: 'guardiao', nome: 'Guardião dos dados', resumo: 'Publica rascunhos validados' },
  { id: 'auditor', nome: 'Auditor', resumo: 'Aprova ou devolve rascunhos' },
  { id: 'portavoz', nome: 'Porta-voz', resumo: 'Apresenta decisões e o pitch' },
];
const FUNCOES_IA = [
  { id: 'analista', nome: 'Analista', resumo: 'Lê as fontes, faz contas e responde com citação', escreve: false },
  { id: 'redatora', nome: 'Redatora', resumo: 'Escreve os registros e envia rascunhos à Inbox', escreve: true },
  { id: 'auditora', nome: 'Auditora', resumo: 'Confere contas e citações dos rascunhos', escreve: false },
  { id: 'apresentadora', nome: 'Apresentadora', resumo: 'Monta o pitch com o que foi publicado', escreve: false },
];
const IAS = ['ChatGPT', 'Gemini', 'Claude', 'Grok', 'Muse', 'DeepSeek', 'Manus', 'Copilot', 'Outra'];
const LIMITES = { pessoasPorMesa: 8, iasPorMesa: 4, pessoasPorSala: 40 };
// Limites da sala (escolhidos na criação), sempre dentro dos limites do jogo.
function limitesDe(room) {
  const l = (room && room.limites) || {};
  const fx = (v, max) => (Number.isInteger(v) && v >= 1 ? Math.min(v, max) : max);
  return { pessoasPorMesa: fx(l.pessoasPorMesa, LIMITES.pessoasPorMesa), iasPorMesa: fx(l.iasPorMesa, LIMITES.iasPorMesa), pessoasPorSala: fx(l.pessoasPorSala, LIMITES.pessoasPorSala) };
}
const toleranciaLider = () => Number(process.env.LIDER_TOLERANCIA_MS || 120000);

const now = () => Date.now();
const limpa = (v, max) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const primeiroNome = nome => limpa(nome, 60).split(' ')[0] || 'Participante';

function ensure(room) {
  if (!room.participants || typeof room.participants !== 'object') room.participants = {};
  if (!room.lideranca || typeof room.lideranca !== 'object') room.lideranca = {};
  if (!room.propostas || typeof room.propostas !== 'object') room.propostas = {};
  if (!Array.isArray(room.selos)) room.selos = [];
  return room;
}

// Contato nunca é guardado em claro: só um hash com o id da sala, usado para a pessoa voltar à mesa.
function normalizaContato(contato) {
  const c = limpa(contato, 120).toLowerCase();
  if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(c)) return { tipo: 'email', valor: c };
  const dig = c.replace(/\D/g, '');
  if (dig.length >= 10 && dig.length <= 13) return { tipo: 'celular', valor: dig };
  return null;
}
const hashContato = (room, valor) => crypto.createHash('sha256').update(`${room.id}:${valor}`).digest('hex').slice(0, 32);

function daMesa(room, mesa) { ensure(room); return Object.values(room.participants).filter(p => p.mesa === mesa); }
function online(p) { return !!(p && p.online); }

function liderDe(room, mesa) {
  ensure(room);
  const ativa = room.lideranca[mesa];
  if (ativa && room.participants[ativa.pid]) return room.participants[ativa.pid];
  return daMesa(room, mesa).find(p => p.papeis.includes('lider')) || null;
}

function publico(p) {
  if (!p) return null;
  return {
    id: p.id, mesa: p.mesa, nome: p.nome, primeiroNome: primeiroNome(p.nome), papeis: [...p.papeis], online: online(p),
    offlineDesde: p.online ? null : p.offlineDesde || null, contatoTipo: p.contatoTipo,
    ia: p.ia ? { nome: p.ia.nome, funcao: p.ia.funcao, confirmada: !!p.ia.confirmada, confirmadaEm: p.ia.confirmadaEm || null, conexao: p.ia.conexao || null, motivo: p.ia.motivo || null } : null,
    createdAt: p.createdAt,
  };
}

function registrarSelo(room, mesa, tipo, texto, extra = {}) {
  ensure(room);
  room.selos.push({ at: now(), mesa, tipo, texto, ...extra });
  if (room.selos.length > 200) room.selos.splice(0, room.selos.length - 200);
}

function validarCheckin(room, mesa, p, existenteId) {
  const nome = limpa(p.nome, 60);
  if (nome.length < 2) throw new Error('Informe o seu nome');
  const contato = normalizaContato(p.contato);
  if (!contato) throw new Error('Informe um e-mail ou celular válido');
  if (p.consent !== true) throw new Error('É preciso autorizar o uso do nome e do contato nesta partida');
  const papeis = [...new Set((Array.isArray(p.papeis) ? p.papeis : []).filter(x => PAPEIS.some(r => r.id === x)))];
  let ia = null;
  if (p.ia) {
    const nomeIa = IAS.includes(p.ia) ? p.ia : limpa(p.ia, 30) || 'Outra';
    const funcao = FUNCOES_IA.some(f => f.id === p.funcao) ? p.funcao : null;
    if (!funcao) throw new Error('Escolha a função da IA na mesa');
    ia = { nome: nomeIa, funcao };
    if (!papeis.includes('piloto')) papeis.push('piloto');
  }
  if (!papeis.length) throw new Error('Escolha pelo menos um papel');
  const outros = daMesa(room, mesa).filter(x => x.id !== existenteId);
  const LIM = limitesDe(room);
  if (papeis.includes('lider')) {
    const lider = outros.find(x => x.papeis.includes('lider'));
    if (lider) throw new Error(`A mesa já tem Líder: ${primeiroNome(lider.nome)}. Escolha outro papel; a liderança pode ser assumida se a Líder ficar ausente.`);
  }
  if (ia) {
    const ocupada = outros.find(x => x.ia && x.ia.funcao === ia.funcao);
    if (ocupada) throw new Error(`A função ${nomeFuncao(ia.funcao)} já é exercida por ${ocupada.ia.nome}, pilotada por ${primeiroNome(ocupada.nome)}`);
    if (outros.filter(x => x.ia).length >= LIM.iasPorMesa) throw new Error(`A mesa já tem ${LIM.iasPorMesa} ${LIM.iasPorMesa === 1 ? 'IA conectada' : 'IAs conectadas'}`);
  }
  if (!existenteId) {
    if (outros.length >= LIM.pessoasPorMesa) throw new Error(LIM.pessoasPorMesa === 1 ? 'Esta sala joga com um aparelho por mesa: a mesa já tem o seu' : `A mesa já tem ${LIM.pessoasPorMesa} pessoas`);
    if (Object.keys(room.participants).length >= LIM.pessoasPorSala) throw new Error(`A sala chegou ao limite de ${LIM.pessoasPorSala} pessoas`);
  }
  return { nome, contato, papeis, ia };
}
const nomeFuncao = id => (FUNCOES_IA.find(f => f.id === id) || { nome: id }).nome;
const nomePapel = id => (PAPEIS.find(f => f.id === id) || { nome: id }).nome;

// Check-in: cria a pessoa ou, com o mesmo nome e contato, devolve a pessoa que já estava na mesa.
function checkin(room, mesa, p = {}) {
  ensure(room);
  if (!Mo.de(room).AREAS[mesa]) throw new Error('Mesa inválida');
  const contato = normalizaContato(p.contato);
  const hash = contato ? hashContato(room, contato.valor) : null;
  const nomeLimpo = limpa(p.nome, 60).toLowerCase();
  const anterior = hash && daMesa(room, mesa).find(x => x.contatoHash === hash && x.nome.toLowerCase() === nomeLimpo);
  if (anterior && !p.papeis && !p.ia) return { participante: anterior, retomado: true };
  const v = validarCheckin(room, mesa, p, anterior ? anterior.id : null);
  const pessoa = anterior || { id: crypto.randomBytes(6).toString('hex'), mesa, token: crypto.randomBytes(16).toString('hex'), createdAt: now() };
  Object.assign(pessoa, { nome: v.nome, contatoHash: hashContato(room, v.contato.valor), contatoTipo: v.contato.tipo, consent: true, papeis: v.papeis, online: true, offlineDesde: null, lastSeen: now() });
  const iaAntes = pessoa.ia;
  if (v.ia) {
    const mesmaIa = iaAntes && iaAntes.nome === v.ia.nome && iaAntes.funcao === v.ia.funcao;
    pessoa.ia = mesmaIa ? iaAntes : { ...v.ia, confirmada: false, confirmadaEm: null, conexao: null, motivo: null, declaradaEm: now() };
  } else pessoa.ia = null;
  room.participants[pessoa.id] = pessoa;
  registrarSelo(room, mesa, 'checkin', `${primeiroNome(pessoa.nome)} fez check-in como ${pessoa.papeis.map(nomePapel).join(' e ')}${pessoa.ia ? ` com ${pessoa.ia.nome} ${nomeFuncao(pessoa.ia.funcao)}` : ''}`);
  return { participante: pessoa, retomado: !!anterior };
}

// Declarar (ou trocar) a IA depois do check-in: quem entrou só com papel também pode conectar uma IA.
function declararIA(room, mesa, pid, { ia, funcao } = {}) {
  ensure(room);
  const pessoa = room.participants[pid];
  if (!pessoa || pessoa.mesa !== mesa) throw new Error('Faça o check-in na mesa antes');
  if (!ia) throw new Error('Escolha a IA');
  const nomeIa = IAS.includes(ia) ? ia : limpa(ia, 30) || 'Outra';
  if (!FUNCOES_IA.some(f => f.id === funcao)) throw new Error('Escolha a função da IA na mesa');
  const outros = daMesa(room, mesa).filter(x => x.id !== pid);
  const ocupada = outros.find(x => x.ia && x.ia.funcao === funcao);
  if (ocupada) throw new Error(`A função ${nomeFuncao(funcao)} já é exercida por ${ocupada.ia.nome}, pilotada por ${primeiroNome(ocupada.nome)}`);
  const LIM = limitesDe(room);
  if (!pessoa.ia && outros.filter(x => x.ia).length >= LIM.iasPorMesa) throw new Error(`A mesa já tem ${LIM.iasPorMesa} ${LIM.iasPorMesa === 1 ? 'IA conectada' : 'IAs conectadas'}`);
  const mesma = pessoa.ia && pessoa.ia.nome === nomeIa && pessoa.ia.funcao === funcao;
  if (!mesma) pessoa.ia = { nome: nomeIa, funcao, confirmada: false, confirmadaEm: null, conexao: null, motivo: null, declaradaEm: now() };
  if (!pessoa.papeis.includes('piloto')) pessoa.papeis.push('piloto');
  registrarSelo(room, mesa, 'checkin', `${primeiroNome(pessoa.nome)} declarou ${nomeIa} ${nomeFuncao(funcao)}`);
  return pessoa;
}

function porToken(room, pid, token) {
  ensure(room);
  const p = room.participants[pid];
  return p && token && p.token === token ? p : null;
}

function marcarPresenca(room, pid, on) {
  ensure(room);
  const p = room.participants[pid];
  if (!p) return;
  if (on) { p.online = true; p.offlineDesde = null; }
  else if (p.online) { p.online = false; p.offlineDesde = now(); }
  p.lastSeen = now();
}

function temCheckin(room, mesa) { return daMesa(room, mesa).length > 0; }

// Quem pode decidir pela mesa: a liderança ativa. Mesas sem check-in (aparelhos antigos, testes) seguem abertas.
function podeDecidir(room, mesa, pid) {
  if (!temCheckin(room, mesa)) return true;
  const lider = liderDe(room, mesa);
  if (!lider) return true;
  return !!pid && lider.id === pid;
}

// Liderança substituta: ausência prolongada da Líder ou estouro do tempo sem decisão.
function motivoParaAssumir(room, mesa, ctx = {}) {
  const lider = liderDe(room, mesa);
  if (!lider) return 'sem-lider';
  if (!online(lider) && lider.offlineDesde && now() - lider.offlineDesde >= toleranciaLider()) return 'ausencia';
  if (ctx.tempoEstourado && !ctx.decidida) return 'estouro';
  return null;
}
function assumirLideranca(room, mesa, pid, ctx = {}) {
  ensure(room);
  const p = room.participants[pid];
  if (!p || p.mesa !== mesa) throw new Error('Faça o check-in na mesa antes');
  if (!online(p)) throw new Error('Só quem está online pode assumir');
  const atual = liderDe(room, mesa);
  if (atual && atual.id === pid) return { lider: p, mantido: true };
  const original = daMesa(room, mesa).find(x => x.papeis.includes('lider'));
  const retomada = original && original.id === pid;
  const motivo = retomada ? 'retorno' : motivoParaAssumir(room, mesa, ctx);
  if (!motivo) throw new Error('A Líder está online e a etapa ainda está no tempo');
  room.lideranca[mesa] = { pid, desde: now(), motivo };
  const texto = motivo === 'retorno' ? `${primeiroNome(p.nome)} retomou a liderança` : `Liderança assumida por ${primeiroNome(p.nome)} (${motivo === 'ausencia' ? 'ausência prolongada da Líder' : motivo === 'estouro' ? 'estouro do tempo' : 'mesa sem Líder'})`;
  registrarSelo(room, mesa, 'lideranca', texto, { pid, motivo });
  return { lider: p, motivo };
}

// Confirmação da IA: o registro de check-in prova leitura (código do Manual), formato (cabeçalho do registro) e chave (mesa).
function textoCheckinIA(room, mesa, pessoa) {
  const a = Mo.de(room).AREAS[mesa];
  return [
    `CHECK-IN DA IA · MESA ${a.n} ${a.nome.toUpperCase()}`,
    `Você é a IA ${pessoa.ia.nome}, com a função ${nomeFuncao(pessoa.ia.funcao)} na Mesa ${a.n} (${a.nome}), pilotada por ${primeiroNome(pessoa.nome)}.`,
    'Leia o Company Brain da empresa (o Manual fica em 00_Conhecimento) e responda só com o bloco abaixo, preenchido:',
    '',
    `# Check-in Mesa ${a.n} · ${a.nome}`,
    `IA: ${pessoa.ia.nome} · função: ${nomeFuncao(pessoa.ia.funcao)} · piloto: ${primeiroNome(pessoa.nome)}`,
    'Código do Manual: [o código escrito no Manual]',
    a.colunas.join(';'),
    ['EXEMPLO', ...a.colunas.slice(1).map(() => '')].join(';'),
  ].join('\n');
}

function validarCheckinIA(room, mesa, texto) {
  const a = Mo.de(room).AREAS[mesa];
  const t = String(texto || '');
  const checks = [
    { id: 'leitura', nome: 'Leu a fonte', ok: t.toUpperCase().includes(Mo.de(room).CODE), msg: `cita o código do Manual ${Mo.de(room).CODE}` },
    { id: 'formato', nome: 'Formato certo', ok: t.split(/\r?\n/).some(l => l.replace(/\s/g, '').toLowerCase().startsWith(a.colunas.join(';').toLowerCase())), msg: `traz o cabeçalho do registro: ${a.colunas.join(';')}` },
    { id: 'chave', nome: 'Chave e origem', ok: new RegExp(`mesa\\s*${a.n}\\b`, 'i').test(t) || t.toLowerCase().includes(a.nome.toLowerCase()), msg: `identifica a Mesa ${a.n} (${a.nome})` },
  ];
  const instrucao = /você é a ia|responda só com o bloco/i.test(t) && /\[o código escrito no Manual\]/i.test(t);
  if (instrucao) checks.forEach(c => { if (c.id === 'leitura') { c.ok = false; c.msg = 'colou o pedido de check-in em vez da resposta da IA'; } });
  const falhas = checks.filter(c => !c.ok);
  return { ok: !falhas.length, checks, motivo: falhas.length ? `Falta: ${falhas.map(f => f.msg).join('; ')}` : null };
}

function confirmarIA(room, mesa, pid, texto, via = 'colado') {
  ensure(room);
  const p = room.participants[pid];
  if (!p || p.mesa !== mesa) throw new Error('Faça o check-in na mesa antes');
  if (!p.ia) throw new Error('Você não declarou uma IA no check-in');
  const r = validarCheckinIA(room, mesa, texto);
  p.ia.ultimaTentativa = now();
  if (r.ok) {
    Object.assign(p.ia, { confirmada: true, confirmadaEm: now(), conexao: via, motivo: null });
    registrarSelo(room, mesa, 'ia', `${p.ia.nome} ${nomeFuncao(p.ia.funcao)} confirmada pelo check-in da IA (${via})`, { pid });
  } else {
    p.ia.motivo = r.motivo;
  }
  return { ...r, participante: publico(p) };
}

function nomeArquivoCheckinIA(mesa, pessoa, room) {
  const a = (room ? Mo.de(room) : C).AREAS[mesa];
  return `00 - Check-in Mesa ${a.n} · ${pessoa.ia.nome} ${nomeFuncao(pessoa.ia.funcao)}.md`.replace(/[\\/:*?"<>|]+/g, '');
}

// Proposta de decisão de quem não lidera: fica esperando a confirmação da liderança.
function proporDecisao(room, mesa, stageId, pid, dados, via = 'app') {
  ensure(room);
  room.propostas[mesa] = room.propostas[mesa] || {};
  const p = room.participants[pid];
  room.propostas[mesa][stageId] = { ...dados, pid: pid || null, autor: p ? primeiroNome(p.nome) : null, via, at: now() };
  return room.propostas[mesa][stageId];
}
function propostaDe(room, mesa, stageId) { ensure(room); return (room.propostas[mesa] || {})[stageId] || null; }
function limparProposta(room, mesa, stageId) { ensure(room); if (room.propostas[mesa]) delete room.propostas[mesa][stageId]; }

// Quem escreve não confere: valida se a pessoa pode aprovar um rascunho.
function podeValidar(room, mesa, pid, rascunho) {
  if (!temCheckin(room, mesa)) return true;
  const p = room.participants[pid];
  if (!p || p.mesa !== mesa) return false;
  const pessoasOnline = daMesa(room, mesa).filter(online).length;
  if (rascunho && rascunho.pid === pid && pessoasOnline > 1) return false;
  const lider = liderDe(room, mesa);
  if (p.papeis.includes('auditor') || p.papeis.includes('guardiao')) return true;
  const temAuditor = daMesa(room, mesa).some(x => online(x) && (x.papeis.includes('auditor') || x.papeis.includes('guardiao')));
  return !temAuditor && !!lider && lider.id === pid;
}

function resumoMesa(room, mesa) {
  const lista = daMesa(room, mesa);
  const lider = liderDe(room, mesa);
  return {
    pessoas: lista.map(publico),
    online: lista.filter(online).length,
    lider: lider ? { id: lider.id, primeiroNome: primeiroNome(lider.nome), online: online(lider), offlineDesde: lider.offlineDesde || null, substituta: !!room.lideranca[mesa] } : null,
    ias: lista.filter(p => p.ia).map(p => ({ pid: p.id, piloto: primeiroNome(p.nome), nome: p.ia.nome, funcao: p.ia.funcao, confirmada: !!p.ia.confirmada, motivo: p.ia.motivo || null, conexao: p.ia.conexao || null })),
  };
}

// Versão sem contato, sem token e só com o primeiro nome para salvar a partida na nuvem (material de debrief).
function paraPersistir(room) {
  ensure(room);
  return Object.values(room.participants).map(p => ({ ...publico(p), nome: primeiroNome(p.nome), online: false }));
}

// Retenção: 30 dias depois do fim da partida (ou da criação, se ela nunca terminou), o contato e o token
// saem e fica só o primeiro nome. Retomar a partida pelo contato deixa de funcionar.
const RETENCAO_MS = () => Number(process.env.RETENCAO_DIAS || 30) * 86400000;
function aplicarRetencao(room, agora = Date.now()) {
  ensure(room);
  const base = (room.game && room.game.endedAt) || room.createdAt || agora;
  if (room._retencaoAplicada || agora - base < RETENCAO_MS()) return false;
  for (const p of Object.values(room.participants)) {
    delete p.contatoHash; delete p.token; p.nome = primeiroNome(p.nome);
  }
  room._retencaoAplicada = agora;
  return true;
}

module.exports = {
  PAPEIS, FUNCOES_IA, IAS, LIMITES, limitesDe, ensure, checkin, porToken, marcarPresenca, liderDe, podeDecidir, motivoParaAssumir, assumirLideranca,
  declararIA, textoCheckinIA, validarCheckinIA, confirmarIA, nomeArquivoCheckinIA, proporDecisao, propostaDe, limparProposta, podeValidar,
  resumoMesa, publico, primeiroNome, nomeFuncao, nomePapel, registrarSelo, temCheckin, daMesa, paraPersistir, toleranciaLider, aplicarRetencao,
};
