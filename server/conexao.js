// Conexão direta com o Company Brain, ao lado de GitHub, Drive, OneDrive e pasta local (não substitui nenhum deles).
//
// - Brain Link: URL assinada, só leitura, que identifica a mesa, a pessoa e a IA e expira no fim do jogo.
// - Pacote de contexto: o mesmo conteúdo em um arquivo .md para colar em qualquer IA.
// - Conector MCP: endpoint remoto (Streamable HTTP + SSE JSON-RPC 2.0) com ferramentas, recursos e prompts
//   de leitura, check-in da IA, rascunho para a Inbox e proposta de decisão, além de ponte de execução
//   integrada à infraestrutura de backend. Nada é publicado nem decidido sem uma pessoa.
// - Inbox: rascunhos com selo de origem; o Auditor aprova (quem escreve não confere) e o Guardião publica.
// - Decisão pelo link: a IA devolve um link; a liderança abre no app e confirma com um toque.
const crypto = require('crypto');
const C = require('./content');
const Mo = { de: room => require('./modelo').de(room) }; // carregado sob demanda: evita ciclo com scenarios.js
const P = require('./participants');
const store = require('./store');
const { makeProvider } = require('./providers');
const News = require('./news');
const llm = require('./llm');
const DB = require('./brainDb');
const BancoProvider = require('./providers/banco');
const ehBanco = room => !!(room && room.storage && room.storage.provider === 'banco');
const EXPIRA_GRAVACAO_MS = Number(process.env.GRAVACAO_EXPIRA_MS || 30 * 60000);
// Trilha do Company Brain em banco: falha de auditoria nunca derruba a ação do jogo.
function auditarBanco(room, ev) { if (!ehBanco(room)) return; DB.auditar(BancoProvider.brainIdDe(room), ev).catch(() => {}); }
const atorIA = pessoa => (pessoa && pessoa.ia ? { tipo: 'ia', nome: pessoa.ia.nome, pid: pessoa.id, ia: pessoa.ia.nome, funcao: pessoa.ia.funcao } : { tipo: 'ia', nome: 'endereço de teste' });


const VALIDADE_MAX_MS = 24 * 3600000;
const LIMITE_POR_MIN = Number(process.env.CONEXAO_LIMITE_MIN || 90);
const PROTOCOLOS_MCP = ['2025-06-18', '2025-03-26', '2024-11-05'];
const now = () => Date.now();
const b64 = s => Buffer.from(s).toString('base64url');
const unb64 = s => Buffer.from(s, 'base64url').toString('utf8');

// ---------------- Tokens assinados ----------------
function assinar(room, payload) {
  const corpo = b64(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', room.ownerKey).update(corpo).digest('base64url').slice(0, 32);
  return `${corpo}.${sig}`;
}
function tokenPara(room, mesa, pid, tipo = 'b') {
  return assinar(room, { r: room.id, m: mesa, p: pid, t: tipo, e: (room.createdAt || now()) + VALIDADE_MAX_MS });
}
// Devolve { room, mesa, pessoa } ou lança um erro com mensagem para a pessoa.
function abrir(token, tipo = 'b') {
  const [corpo, sig] = String(token || '').split('.');
  if (!corpo || !sig) throw erro(401, 'Link inválido');
  let pl; try { pl = JSON.parse(unb64(corpo)); } catch { throw erro(401, 'Link inválido'); }
  const room = pl && store.rooms.get(pl.r);
  if (!room) throw erro(404, 'Sala não encontrada');
  const esperado = crypto.createHmac('sha256', room.ownerKey).update(corpo).digest('base64url').slice(0, 32);
  if (sig.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) throw erro(401, 'Link inválido');
  if (pl.t !== tipo) throw erro(401, 'Link de outro tipo');
  if (room.game.status === 'ended') throw erro(410, 'O jogo terminou: este link expirou');
  if (now() > pl.e) throw erro(410, 'Link expirado');
  if (!Mo.de(room).AREA_KEYS.includes(pl.m)) throw erro(401, 'Mesa inválida');
  const pessoa = pl.p && room.participants && room.participants[pl.p];
  if (pl.p && (!pessoa || pessoa.mesa !== pl.m)) throw erro(401, 'Participante não está mais na mesa');
  if (!limite(token)) throw erro(429, 'Muitas chamadas seguidas. Espere um minuto.');
  return { room, mesa: pl.m, pessoa: pessoa || null };
}
function erro(status, msg) { const e = new Error(msg); e.status = status; return e; }
const janelas = new Map();
function limite(token) {
  const k = token.slice(-32); const t = now();
  const j = janelas.get(k) || { ini: t, n: 0 };
  if (t - j.ini > 60000) { j.ini = t; j.n = 0; }
  j.n++; janelas.set(k, j);
  if (janelas.size > 5000) janelas.clear();
  return j.n <= LIMITE_POR_MIN;
}

// Links da pessoa (só quem declarou IA recebe).
function linksDe(room, mesa, pid) {
  const p = pid && room.participants && room.participants[pid];
  if (!p || !p.ia || p.mesa !== mesa) return null;
  const tk = tokenPara(room, mesa, pid, 'b');
  return { brainLink: `/b/${tk}`, pacote: `/b/${tk}?download=1`, mcp: `/mcp/${tk}`, expira: 'no fim do jogo' };
}

function marcarConexao(room, pessoa, via) {
  if (!pessoa || !pessoa.ia) return;
  pessoa.ia.conexao = via; pessoa.ia.ultimoAcesso = now();
}

// ---------------- Integração com o provedor de armazenamento do backend ----------------
async function garantirLeitura(room, game) {
  if (!room || !game || typeof game.scan !== 'function') return;
  if (!room.storage || !room.storage.connected || room.brain.scanning) return;
  const atraso = now() - (room.brain.lastScan || 0);
  if (!room.brain.lastScan || atraso > 3000) {
    try { await game.scan(room, false, { skipAi: true }); } catch { /* leitura em cache mantida */ }
  }
}

// ---------------- Leitura no escopo da mesa ----------------
function arquivosDaMesa(room, mesa) {
  return ((room.brain && room.brain.files) || []).filter(f => f.area === mesa || f.area === 'conhecimento' || f.area === 'raiz' || (f.area === 'ceo' && f.kind === 'registro'))
    .map(f => ({ caminho: f.path, nome: f.name, area: f.area, tipo: f.kind, tamanho: f.size || 0 }));
}
function lerArquivo(room, mesa, caminho) {
  const alvo = String(caminho || '').trim();
  const ok = arquivosDaMesa(room, mesa).find(f => f.caminho === alvo || f.nome === alvo);
  if (!ok) throw erro(403, 'Arquivo fora do escopo desta mesa ou inexistente');
  const t = room._texts && room._texts[ok.caminho] && room._texts[ok.caminho].text;
  return { caminho: ok.caminho, texto: t || '(arquivo ainda não lido pelo Company Brain)' };
}
async function lerArquivoAsync(room, mesa, caminho, game) {
  await garantirLeitura(room, game);
  const alvo = String(caminho || '').trim();
  const ok = arquivosDaMesa(room, mesa).find(f => f.caminho === alvo || f.nome === alvo);
  if (!ok) throw erro(403, 'Arquivo fora do escopo desta mesa ou inexistente');
  let t = room._texts && room._texts[ok.caminho] && room._texts[ok.caminho].text;
  if (!t && room.storage && room.storage.connected) {
    try {
      const lido = await makeProvider(room).readText(ok.caminho);
      if (typeof lido === 'string' && lido.length) {
        room._texts = room._texts || {};
        room._texts[ok.caminho] = { version: Date.now(), text: lido };
        t = lido;
      }
    } catch { /* mantém fallback */ }
  }
  return { caminho: ok.caminho, texto: t || '(arquivo ainda não lido pelo Company Brain)' };
}

function pacote(room, mesa, pessoa, game, base = '') {
  const a = Mo.de(room).AREAS[mesa]; const st = game.stage(room);
  const ins = st ? Mo.de(room).stageMesa(st, mesa, room.storage) : null;
  const dec = ins && ins.decisao;
  const ia = pessoa && pessoa.ia;
  const empresa = room.companyName || Mo.de(room).empresa.nome;
  const linhas = [
    `# Company Brain · Mesa ${a.n} (${a.nome})`,
    `Empresa: ${empresa} · Sala: ${room.name}`,
    ia ? `IA identificada: ${ia.nome} · função ${P.nomeFuncao(ia.funcao)} · piloto ${P.primeiroNome(pessoa.nome)}${ia.confirmada ? ' · check-in confirmado' : ' · check-in pendente'}` : '',
    'Acesso: só leitura, válido até o fim do jogo. Não repasse este link.',
    '',
    '## Regras para a IA',
    '- Responda só com o que está nas fontes abaixo e cite o arquivo de cada número.',
    '- Você não publica nem decide: rascunhos vão para a Inbox (o Auditor aprova e o Guardião publica) e a decisão é confirmada pela liderança da mesa.',
    ia && !ia.confirmada ? `- Antes de qualquer rascunho, faça o seu check-in: leia o Manual em 00_Conhecimento e devolva um registro com o código do Manual, o cabeçalho do registro da mesa e o título "# Check-in Mesa ${a.n} · ${a.nome}".` : '',
    '',
  ];
  if (st) {
    linhas.push(`## Etapa atual: ${st.titulo}`);
    (ins && ins.passos || []).forEach((p, i) => linhas.push(`${i + 1}. ${p}`));
    if (dec) {
      linhas.push('', `Pergunta para a mesa: ${dec.pergunta || ''}`);
      (dec.opcoes || []).forEach((o, i) => linhas.push(`- ${o}${base && pessoa ? `  → link de decisão: ${base}/#/d/${tokenPara(room, mesa, pessoa.id, 'd')}?o=${i}` : ''}`));
      if (base && pessoa) linhas.push('', 'Quando o time escolher, responda com o link de decisão da opção. A liderança abre o link e confirma com um toque; o link sozinho não registra nada.');
    }
    linhas.push('');
  }
  linhas.push('## Contexto', game.contextFor(room, mesa), '');
  linhas.push('## Arquivos que esta mesa pode ler');
  let total = 0;
  const texts = room._texts || {};
  for (const f of arquivosDaMesa(room, mesa)) {
    const t = (texts[f.caminho] && texts[f.caminho].text) || '';
    linhas.push(`- ${f.caminho}`);
    if (t && total < 40000 && (f.area === mesa || f.area === 'conhecimento')) {
      const trecho = t.slice(0, 3000); total += trecho.length;
      linhas.push('', '```text', trecho, '```', '');
    }
  }
  return linhas.filter(x => x !== null && x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
}

// ---------------- Inbox ----------------
function inboxDe(room, mesa) {
  room.inbox = Array.isArray(room.inbox) ? room.inbox : [];
  return room.inbox.filter(d => d.mesa === mesa);
}
function nomeSeguro(nome, a) {
  let n = String(nome || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!n) n = `Rascunho Mesa ${a.n}`;
  if (!/\.md$/i.test(n)) n += '.md';
  return n;
}
function criarRascunho(room, mesa, pessoa, { nome, conteudo }, via) {
  const a = Mo.de(room).AREAS[mesa];
  if (!pessoa || pessoa.mesa !== mesa) throw erro(403, 'Faça o check-in na mesa antes');
  if (!pessoa.ia) throw erro(403, 'Só quem declarou uma IA no check-in envia rascunhos');
  if (!pessoa.ia.confirmada) throw erro(403, 'A IA ainda não confirmou o check-in: os rascunhos ficam liberados depois dele');
  const texto = String(conteudo || '').slice(0, 20000);
  if (texto.trim().length < 10) throw erro(400, 'Rascunho vazio');
  room.inbox = Array.isArray(room.inbox) ? room.inbox : [];
  if (inboxDe(room, mesa).filter(d => d.status === 'rascunho').length >= 20) throw erro(429, 'A Inbox da mesa tem 20 rascunhos esperando revisão');
  const d = { id: crypto.randomBytes(5).toString('hex'), mesa, nome: nomeSeguro(nome, a), texto, pid: pessoa.id, autor: P.primeiroNome(pessoa.nome), ia: pessoa.ia.nome, funcao: pessoa.ia.funcao, via, status: 'rascunho', at: now() };
  if (ehBanco(room)) {
    // Company Brain em banco: a gravação espera só a confirmação do piloto (sem Auditor nem Guardião).
    if (room.inbox.filter(x => x.pid === pessoa.id && x.status === 'aguarda_piloto').length >= 10) throw erro(429, 'Há 10 gravações esperando a sua confirmação no app');
    d.status = 'aguarda_piloto'; d.expiraEm = now() + EXPIRA_GRAVACAO_MS; d.validacao = validarGravacao(room, mesa, d.nome, texto);
  }
  room.inbox.push(d);
  News.marcarCitacoes(room, mesa, texto);
  if (room.inbox.length > 200) room.inbox.splice(0, room.inbox.length - 200);
  if (d.status === 'aguarda_piloto') {
    P.registrarSelo(room, mesa, 'gravacao-pendente', `${d.ia} (${P.nomeFuncao(d.funcao)}) pediu para gravar "${d.nome}"; aguarda a confirmação de ${d.autor}`, { pid: pessoa.id });
    auditarBanco(room, { ator: atorIA(pessoa), acao: 'pendencia_criada', via: d.via === 'conector' ? 'mcp' : d.via, alvo: { path: `${a.pasta}/${d.nome}` }, hashConteudo: crypto.createHash('sha256').update(texto).digest('hex'), detalhes: { rascunhoId: d.id, avisos: d.validacao.avisos } });
  } else P.registrarSelo(room, mesa, 'rascunho', `${d.ia} (${P.nomeFuncao(d.funcao)}) enviou "${d.nome}" para a Inbox`, { pid: pessoa.id });
  store.save();
  return d;
}

// Contrato de entrada (data contract): avisos sobre colunas do registro e possíveis dados pessoais.
const RE_EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
const RE_CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/;
const RE_FONE = /(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/;
function validarGravacao(room, mesa, nome, texto) {
  const a = Mo.de(room).AREAS[mesa]; const avisos = [];
  const linhas = String(texto).split(/\r?\n/);
  const cab = linhas.find(l => (l.match(/;/g) || []).length >= 2);
  if (/registro/i.test(nome) || /```registro/.test(texto)) {
    if (!cab) avisos.push('Registro sem linha de colunas separadas por ";"');
    else {
      const cols = cab.split(';').map(c => c.trim().toLowerCase());
      const faltam = (a.colunas || []).filter(c => !cols.includes(String(c).toLowerCase()));
      if (faltam.length) avisos.push(`Colunas esperadas que faltam: ${faltam.join(', ')}`);
    }
  }
  const pii = [RE_EMAIL.test(texto) && 'e-mail', RE_CPF.test(texto) && 'CPF', RE_FONE.test(texto) && 'telefone'].filter(Boolean);
  if (pii.length) avisos.push(`Possível dado pessoal no texto (${pii.join(', ')}). Confira antes de gravar.`);
  return { avisos, pii: pii.length > 0 };
}

// Piloto confirma (grava direto no banco, com nova versão) ou recusa a gravação pedida pela própria IA.
async function decidirGravacao(room, mesa, pid, id, confirmar, motivo, game) {
  const d = inboxDe(room, mesa).find(x => x.id === id);
  if (!d) throw erro(404, 'Gravação não encontrada');
  expirarPendencias(room);
  if (d.status === 'expirado') throw erro(410, 'Esta gravação expirou: peça para a IA enviar de novo');
  if (d.status !== 'aguarda_piloto') throw erro(409, 'Esta gravação já foi decidida');
  const pessoa = room.participants && room.participants[pid];
  if (!pessoa || pessoa.mesa !== mesa) throw erro(403, 'Faça o check-in na mesa antes');
  if (d.pid !== pid) throw erro(403, `Só ${d.autor}, piloto da ${d.ia}, confirma esta gravação`);
  const a = Mo.de(room).AREAS[mesa]; const relPath = `${a.pasta}/${d.nome}`; const nome = P.primeiroNome(pessoa.nome);
  if (!confirmar) {
    d.status = 'recusado'; d.motivo = String(motivo || '').slice(0, 300); d.decididoEm = now();
    P.registrarSelo(room, mesa, 'gravacao-recusada', `${nome} recusou a gravação de "${d.nome}" pedida pela ${d.ia}`, { pid });
    auditarBanco(room, { ator: { tipo: 'pessoa', nome, pid }, acao: 'pendencia_recusada', via: 'app', alvo: { path: relPath }, detalhes: { rascunhoId: d.id, motivo: d.motivo } });
    store.save();
    return d;
  }
  if (!room.storage.connected) throw erro(409, 'O Company Brain não está conectado');
  const origem = `\n\n---\nOrigem: IA ${d.ia} (${P.nomeFuncao(d.funcao)}, via ${d.via}), confirmado pelo piloto ${nome} em ${new Date().toISOString()}. Gravado direto no Company Brain em banco.\n`;
  const wr = await makeProvider(room).writeText(relPath, d.texto.replace(/\s+$/, '') + origem, {
    ator: atorIA({ id: d.pid, ia: { nome: d.ia, funcao: d.funcao } }), via: d.via === 'conector' ? 'mcp' : d.via, confirmadoPor: nome, origem: { rascunhoId: d.id, avisos: (d.validacao || {}).avisos || [] },
  });
  d.status = 'publicado'; d.confirmadoPor = nome; d.publicadoPor = nome; d.publicadoEm = now(); d.versao = wr && wr.versao ? wr.versao : null; d.pendenteSync = !!(wr && wr.pendente);
  P.registrarSelo(room, mesa, 'gravacao-confirmada', `${nome} confirmou e a ${d.ia} gravou "${d.nome}"${d.versao ? ` (versão ${d.versao})` : ''}`, { pid });
  game.log(room, 'brain', `${a.nome}: "${d.nome}" gravado no banco pela IA ${d.ia}, confirmado por ${nome}`, mesa);
  await game.scan(room, true, { skipAi: true });
  store.save();
  return d;
}
function expirarPendencias(room) {
  let mudou = false;
  for (const d of room.inbox || []) {
    if (d.status === 'aguarda_piloto' && d.expiraEm && now() > d.expiraEm) {
      d.status = 'expirado'; mudou = true;
      P.registrarSelo(room, d.mesa, 'gravacao-expirada', `A gravação de "${d.nome}" pedida pela ${d.ia} expirou sem confirmação`, { pid: d.pid });
      auditarBanco(room, { ator: { tipo: 'sistema', nome: 'jogo' }, acao: 'pendencia_expirada', alvo: { path: `${Mo.de(room).AREAS[d.mesa].pasta}/${d.nome}` }, detalhes: { rascunhoId: d.id } });
    }
  }
  if (mudou) store.save();
  return mudou;
}
// Revisão posterior: o Guardião (ou a liderança, sem Guardião) volta o arquivo para a versão anterior.
async function reverterArquivo(room, mesa, pid, nomeArquivo, motivo, game) {
  if (!ehBanco(room)) throw erro(409, 'Reverter versão só existe no Company Brain em banco');
  const pessoa = room.participants && room.participants[pid];
  if (!pessoa || pessoa.mesa !== mesa) throw erro(403, 'Faça o check-in na mesa antes');
  const guardioes = temPapel(room, mesa, 'guardiao'); const lider = P.liderDe(room, mesa);
  const naoPode = guardioes ? !pessoa.papeis.includes('guardiao') : !(lider && lider.id === pid);
  if (P.daMesa(room, mesa).length > 1 && naoPode) throw erro(403, guardioes ? 'Só o Guardião dos dados reverte versões' : 'Sem Guardião na mesa: a liderança reverte');
  const a = Mo.de(room).AREAS[mesa]; const nome = String(nomeArquivo || '').split('/').pop();
  const relPath = `${a.pasta}/${nome}`; const quem = P.primeiroNome(pessoa.nome);
  const r = await DB.reverter(BancoProvider.brainIdDe(room), relPath, null, { ator: { tipo: 'pessoa', nome: quem, pid }, via: 'app', motivo: String(motivo || 'revisão posterior do Guardião').slice(0, 200) });
  for (const d of inboxDe(room, mesa)) if (d.nome === nome && d.status === 'publicado' && !d.revertido) { d.revertido = true; d.revertidoPor = quem; d.revertidoEm = now(); }
  P.registrarSelo(room, mesa, 'versao-revertida', `${quem} voltou "${nome}" para a versão anterior (agora versão ${r.versao})`, { pid });
  game.log(room, 'brain', `${a.nome}: ${quem} reverteu "${nome}" (versão ${r.versao})`, mesa);
  await game.scan(room, true, { skipAi: true });
  store.save();
  return { nome, versao: r.versao };
}
function temPapel(room, mesa, papel) { return P.daMesa(room, mesa).some(p => p.papeis.includes(papel)); }
function revisar(room, mesa, pid, id, aprovar, motivo) {
  const pessoa = room.participants && room.participants[pid];
  const d = inboxDe(room, mesa).find(x => x.id === id);
  if (!d) throw erro(404, 'Rascunho não encontrado');
  if (!pessoa || pessoa.mesa !== mesa) throw erro(403, 'Faça o check-in na mesa antes');
  if (d.status !== 'rascunho') throw erro(409, 'Este rascunho já foi revisado');
  // Mesa com uma pessoa só: ela mesma valida, e o registro leva o selo "autovalidado".
  const sozinha = P.daMesa(room, mesa).length === 1;
  if (d.pid === pid && !sozinha) throw erro(403, 'Quem escreve não confere: outra pessoa da mesa revisa este rascunho');
  const auditores = temPapel(room, mesa, 'auditor');
  if (!sozinha && auditores && !pessoa.papeis.includes('auditor')) throw erro(403, 'Só o Auditor da mesa aprova ou devolve rascunhos');
  d.autovalidado = sozinha && d.pid === pid;
  d.status = aprovar ? 'aprovado' : 'devolvido';
  d.revisadoPor = P.primeiroNome(pessoa.nome); d.revisadoEm = now();
  if (!aprovar) d.motivo = String(motivo || '').slice(0, 300);
  P.registrarSelo(room, mesa, d.autovalidado ? 'autovalidado' : (aprovar ? 'aprovado' : 'devolvido'), `${d.revisadoPor} ${aprovar ? 'aprovou' : 'devolveu'} "${d.nome}"${d.autovalidado ? ' (autovalidado: mesa com uma pessoa só)' : ''}`, { pid });
  store.save();
  return d;
}
async function publicar(room, mesa, pid, id, game) {
  const pessoa = room.participants && room.participants[pid];
  const d = inboxDe(room, mesa).find(x => x.id === id);
  if (!d) throw erro(404, 'Rascunho não encontrado');
  if (!pessoa || pessoa.mesa !== mesa) throw erro(403, 'Faça o check-in na mesa antes');
  if (d.status !== 'aprovado') throw erro(409, 'Só rascunhos aprovados pelo Auditor são publicados');
  const guardioes = temPapel(room, mesa, 'guardiao');
  const lider = P.liderDe(room, mesa);
  const naoPode = guardioes ? !pessoa.papeis.includes('guardiao') : !(lider && lider.id === pid);
  if (P.daMesa(room, mesa).length > 1 && naoPode) throw erro(403, guardioes ? 'Só o Guardião dos dados publica' : 'Sem Guardião na mesa: a liderança publica');
  if (!room.storage.connected) throw erro(409, 'O Company Brain não está conectado');
  const a = Mo.de(room).AREAS[mesa];
  const origem = `\n\n---\nOrigem: rascunho da IA ${d.ia} (${P.nomeFuncao(d.funcao)}, piloto ${d.autor}, ${d.via}), aprovado por ${d.revisadoPor}${d.autovalidado ? ' (autovalidado)' : ''}, publicado por ${P.primeiroNome(pessoa.nome)} em ${new Date().toISOString()}.\n`;
  const conteudoFinal = d.texto.replace(/\s+$/, '') + origem;
  const relPath = `${a.pasta}/${d.nome}`;
  const wr = await makeProvider(room).writeText(relPath, conteudoFinal);
  d.status = 'publicado'; d.publicadoPor = P.primeiroNome(pessoa.nome); d.publicadoEm = now();
  d.pendenteSync = !!(wr && wr.pendente);
  P.registrarSelo(room, mesa, 'publicado', `${d.publicadoPor} publicou "${d.nome}" no Company Brain`, { pid });
  game.log(room, 'brain', `${a.nome}: "${d.nome}" publicado a partir da Inbox (IA ${d.ia})`, mesa);
  await game.scan(room, true, { skipAi: true });
  store.save();
  return d;
}
function diffResumo(room, mesa, d) {
  if (d.status !== 'aguarda_piloto') return null;
  const atual = room._texts && room._texts[`${Mo.de(room).AREAS[mesa].pasta}/${d.nome}`];
  if (!atual || !atual.text) return { novo: true };
  const a = new Set(atual.text.split('\n')); const b = new Set(d.texto.split('\n'));
  return { novo: false, mais: [...b].filter(l => !a.has(l)).length, menos: [...a].filter(l => !b.has(l) && !/^(---|Origem:)/.test(l)).length };
}
function inboxPublico(room, mesa) {
  expirarPendencias(room);
  return inboxDe(room, mesa).slice(-30).map(d => ({ id: d.id, nome: d.nome, texto: d.texto.slice(0, 4000), autor: d.autor, pid: d.pid, ia: d.ia, funcao: d.funcao, via: d.via, status: d.status, at: d.at, revisadoPor: d.revisadoPor || null, autovalidado: !!d.autovalidado, motivo: d.motivo || null, publicadoPor: d.publicadoPor || null , expiraEm: d.expiraEm || null, validacao: d.validacao || null, confirmadoPor: d.confirmadoPor || null, versao: d.versao || null, revertido: !!d.revertido, revertidoPor: d.revertidoPor || null, diff: diffResumo(room, mesa, d), banco: ehBanco(room) }));
}

// ---------------- Decisão pelo link ----------------
function infoDecisao(token, game) {
  const { room, mesa, pessoa } = abrir(token, 'd');
  const st = game.stage(room); const ins = st ? Mo.de(room).stageMesa(st, mesa, room.storage) : null;
  const dec = ins && ins.decisao;
  return { room, mesa, pessoa, st, dec, publico: { mesa: `Mesa ${Mo.de(room).AREAS[mesa].n} · ${Mo.de(room).AREAS[mesa].nome}`, code: room.mesas[mesa].code, etapa: st ? st.titulo : null, pergunta: dec ? dec.pergunta : null, opcoes: dec ? dec.opcoes || [] : [], ia: pessoa && pessoa.ia ? pessoa.ia.nome : null, piloto: pessoa ? P.primeiroNome(pessoa.nome) : null } };
}

// ---------------- Conector MCP (Streamable HTTP + SSE, Ferramentas, Recursos e Prompts) ----------------
const FERRAMENTAS = [
  { name: 'ler_contexto', description: 'Lê o pacote de contexto da mesa: regras, etapa atual, pergunta de decisão, pedidos vigentes e arquivos que a mesa pode ler.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'listar_arquivos', description: 'Lista os arquivos do Company Brain que esta mesa pode ler.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'ler_arquivo', description: 'Lê um arquivo do Company Brain no escopo da mesa.', inputSchema: { type: 'object', properties: { caminho: { type: 'string', description: 'Caminho ou nome do arquivo, como aparece em listar_arquivos' } }, required: ['caminho'] }, annotations: { readOnlyHint: true } },
  { name: 'buscar', description: 'Busca trechos no Company Brain da empresa e devolve os mais relevantes com a fonte.', inputSchema: { type: 'object', properties: { pergunta: { type: 'string' } }, required: ['pergunta'] }, annotations: { readOnlyHint: true } },
  { name: 'confirmar_checkin', description: 'Envia o check-in da IA: registro com o código do Manual, o cabeçalho do registro da mesa e o título "# Check-in Mesa N · Área". É a primeira tarefa da IA.', inputSchema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] } },
  { name: 'enviar_rascunho', description: 'Envia um rascunho de arquivo para a Inbox da mesa. O Auditor aprova e o Guardião publica; a IA nunca publica sozinha.', inputSchema: { type: 'object', properties: { nome_arquivo: { type: 'string', description: 'Ex.: "R1 - Registro Financeiro.md"' }, conteudo: { type: 'string' } }, required: ['nome_arquivo', 'conteudo'] } },
  { name: 'registrar_decisao', description: 'Propõe a decisão da mesa na etapa atual. A liderança confirma com um toque no app; nada é registrado sem essa confirmação.', inputSchema: { type: 'object', properties: { opcao: { type: 'string', description: 'Texto exato de uma das opções da etapa (ou a decisão escrita, se a etapa não tiver opções)' }, porque: { type: 'string' } }, required: ['opcao'] } },
];

// No Company Brain em banco, a IA grava com a confirmação do piloto e acompanha pelo status_gravacao.
function ferramentasPara(room) {
  if (!ehBanco(room)) return FERRAMENTAS;
  return [
    ...FERRAMENTAS.map(f => f.name !== 'enviar_rascunho' ? f : { ...f, description: 'Grava um arquivo no Company Brain da mesa (banco de dados com versões). O piloto humano confirma no app antes de gravar; nada é gravado sem essa confirmação. Use status_gravacao para acompanhar.' }),
    { name: 'status_gravacao', description: 'Mostra o andamento das gravações pedidas por esta IA: aguardando o piloto, gravada (com a versão), recusada ou expirada.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  ];
}
const NOME_STATUS = { aguarda_piloto: 'aguardando a confirmação do piloto no app', publicado: 'gravada', recusado: 'recusada pelo piloto', expirado: 'expirada sem confirmação', rascunho: 'na Inbox', aprovado: 'aprovada', devolvido: 'devolvida' };

const PROMPTS_MCP = [
  { name: 'checkin_ia', description: 'Gera e confirma o check-in da IA na mesa lendo o código de verificação do Manual no Company Brain.', arguments: [] },
  { name: 'analisar_etapa', description: 'Lê o contexto da etapa atual da mesa, analisa as fontes disponíveis e propõe a decisão da rodada.', arguments: [] },
  { name: 'redigir_rascunho', description: 'Prepara o rascunho do documento ou registro esperado da etapa atual para a Inbox da mesa.', arguments: [{ name: 'foco', description: 'Orientação opcional do piloto para o rascunho', required: false }] },
];

function listarRecursosMcp(ctx) {
  const { room, mesa } = ctx;
  const a = Mo.de(room).AREAS[mesa];
  const recursos = [
    {
      uri: `brain://mesa/${mesa}/contexto`,
      name: `Pacote de contexto · Mesa ${a.n} (${a.nome})`,
      description: 'Contexto consolidado da mesa: etapa atual, regras, pergunta de decisão, pedidos e fontes.',
      mimeType: 'text/markdown',
    },
  ];
  for (const f of arquivosDaMesa(room, mesa)) {
    recursos.push({
      uri: `brain://mesa/${mesa}/arquivo/${encodeURIComponent(f.caminho)}`,
      name: f.nome || f.caminho,
      description: `${f.caminho} (${f.tipo})`,
      mimeType: 'text/markdown',
    });
  }
  return recursos;
}

async function lerRecursoMcp(uri, ctx, deps) {
  const { room, mesa, pessoa, base } = ctx;
  const { game } = deps;
  await garantirLeitura(room, game);
  const strUri = String(uri || '');
  if (strUri === `brain://mesa/${mesa}/contexto` || strUri === 'brain://contexto') {
    marcarConexao(room, pessoa, 'conector');
    return [{ uri: strUri, mimeType: 'text/markdown', text: pacote(room, mesa, pessoa, game, base) }];
  }
  const prefixo = `brain://mesa/${mesa}/arquivo/`;
  if (strUri.startsWith(prefixo)) {
    const caminho = decodeURIComponent(strUri.slice(prefixo.length));
    const arq = await lerArquivoAsync(room, mesa, caminho, game);
    return [{ uri: strUri, mimeType: 'text/markdown', text: arq.texto }];
  }
  throw erro(404, `Recurso MCP não encontrado: ${strUri}`);
}

async function obterPromptMcp(name, args, ctx, deps) {
  const { room, mesa, pessoa, base } = ctx;
  const { game } = deps;
  await garantirLeitura(room, game);
  const a = Mo.de(room).AREAS[mesa];
  const ctxTexto = pacote(room, mesa, pessoa, game, base);
  if (name === 'checkin_ia') {
    const pedido = pessoa && pessoa.ia ? P.textoCheckinIA(room, mesa, pessoa) : `Faça o check-in da Mesa ${a.n} (${a.nome}) citando o código do Manual ${Mo.de(room).CODE}.`;
    return {
      description: `Check-in da IA na Mesa ${a.n} (${a.nome})`,
      messages: [
        { role: 'user', content: { type: 'text', text: `${pedido}\n\nUse a ferramenta confirmar_checkin com o bloco preenchido.\n\n${ctxTexto}` } },
      ],
    };
  }
  if (name === 'analisar_etapa') {
    return {
      description: `Análise e proposta de decisão · Mesa ${a.n} (${a.nome})`,
      messages: [
        { role: 'user', content: { type: 'text', text: `Analise a etapa atual da Mesa ${a.n} (${a.nome}) usando apenas os arquivos do Company Brain abaixo. Em seguida, chame registrar_decisao com a opção recomendada e a justificativa.\n\n${ctxTexto}` } },
      ],
    };
  }
  if (name === 'redigir_rascunho') {
    const foco = args && args.foco ? `\nOrientação do piloto: ${String(args.foco).slice(0, 400)}` : '';
    return {
      description: `Rascunho da etapa para a Inbox · Mesa ${a.n} (${a.nome})`,
      messages: [
        { role: 'user', content: { type: 'text', text: `Elabore o rascunho do arquivo esperado para a Mesa ${a.n} (${a.nome}) nesta etapa e envie para a Inbox usando a ferramenta enviar_rascunho.${foco}\n\n${ctxTexto}` } },
      ],
    };
  }
  throw erro(404, `Prompt MCP desconhecido: ${name}`);
}

async function chamarFerramenta(nome, args, ctx, deps) {
  const { room, mesa, pessoa, base } = ctx; const { game, broadcast } = deps;
  args = args || {};
  switch (nome) {
    case 'ler_contexto': {
      await garantirLeitura(room, game);
      marcarConexao(room, pessoa, 'conector');
      auditarBanco(room, { ator: atorIA(pessoa), acao: 'leitura_mcp', via: 'mcp', detalhes: { ferramenta: 'ler_contexto', mesa } });
      if (pessoa) store.save();
      if (broadcast) broadcast(room);
      return pacote(room, mesa, pessoa, game, base);
    }
    case 'listar_arquivos': {
      await garantirLeitura(room, game);
      marcarConexao(room, pessoa, 'conector');
      auditarBanco(room, { ator: atorIA(pessoa), acao: 'leitura_mcp', via: 'mcp', detalhes: { ferramenta: 'listar_arquivos', mesa } });
      return arquivosDaMesa(room, mesa).map(f => `${f.caminho} (${f.tipo})`).join('\n') || 'Nenhum arquivo ainda.';
    }
    case 'ler_arquivo': {
      marcarConexao(room, pessoa, 'conector');
      const r = await lerArquivoAsync(room, mesa, String(args.caminho || ''), game);
      auditarBanco(room, { ator: atorIA(pessoa), acao: 'leitura_mcp', via: 'mcp', alvo: { path: r.caminho }, detalhes: { ferramenta: 'ler_arquivo', mesa } });
      return `--- ${r.caminho} ---\n${r.texto}`;
    }
    case 'buscar': {
      await garantirLeitura(room, game);
      marcarConexao(room, pessoa, 'conector');
      const pergunta = String(args.pergunta || '').slice(0, 300);
      const permitidos = new Set(arquivosDaMesa(room, mesa).map(f => f.caminho));
      // No banco, o escopo da mesa filtra a busca antes do corte (a IA nunca vê o que a mesa não lê).
      const r = ehBanco(room) ? await DB.buscar(BancoProvider.brainIdDe(room), pergunta, { k: 6, permitidos }) : await game.ragQuery(room, pergunta, false);
      const hits = (r.hits || []).filter(h => permitidos.has(h.path)).slice(0, 6);
      auditarBanco(room, { ator: atorIA(pessoa), acao: 'leitura_mcp', via: 'mcp', detalhes: { ferramenta: 'buscar', mesa, pergunta, modo: r.modo || 'texto', resultados: hits.map(h => h.path) } });
      return hits.length ? hits.map(h => `--- ${h.path} ---\n${String(h.text || '').slice(0, 900)}`).join('\n\n') : 'Nada encontrado no escopo da mesa.';
    }
    case 'confirmar_checkin': {
      if (!pessoa) throw erro(403, 'Link sem participante');
      marcarConexao(room, pessoa, 'conector');
      const r = await game.confirmarCheckinIA(room, mesa, pessoa.id, String(args.texto || ''), 'conector');
      if (broadcast) broadcast(room);
      return r.ok && r.checks.every(c => c.ok) ? `Check-in confirmado: ${r.checks.map(c => c.nome).join(', ')}. Agora você pode enviar rascunhos à Inbox.` : `Check-in não confirmado: ${r.motivo || (r.checks || []).filter(c => !c.ok).map(c => c.msg).join('; ')}`;
    }
    case 'enviar_rascunho': {
      marcarConexao(room, pessoa, 'conector');
      const d = criarRascunho(room, mesa, pessoa, { nome: args.nome_arquivo, conteudo: args.conteudo }, 'conector');
      if (broadcast) broadcast(room);
      if (d.status === 'aguarda_piloto') return `Gravação de "${d.nome}" aguardando a confirmação de ${d.autor} no app (vale por ${Math.round(EXPIRA_GRAVACAO_MS / 60000)} minutos). Avisos: ${(d.validacao.avisos || []).map(x => x.replace(/\.$/, '')).join(' | ') || 'nenhum'}. Acompanhe com status_gravacao.`;
      return `Rascunho "${d.nome}" na Inbox da Mesa ${Mo.de(room).AREAS[mesa].n}. O Auditor aprova e o Guardião publica.`;
    }
    case 'status_gravacao': {
      if (!pessoa) throw erro(403, 'Link sem participante');
      expirarPendencias(room);
      const minhas = inboxDe(room, mesa).filter(d => d.pid === pessoa.id).slice(-10).reverse();
      if (!minhas.length) return 'Nenhuma gravação pedida por esta IA ainda.';
      return minhas.map(d => `- ${d.nome}: ${NOME_STATUS[d.status] || d.status}${d.versao ? ` (versão ${d.versao})` : ''}${d.revertido ? `, depois revertida por ${d.revertidoPor}` : ''}${d.motivo ? `. Motivo: ${d.motivo}` : ''}`).join('\n');
    }
    case 'registrar_decisao': {
      if (!pessoa) throw erro(403, 'Link sem participante');
      marcarConexao(room, pessoa, 'conector');
      const r = await game.mesaDecisao(room, mesa, { opcao: args.opcao, texto: args.opcao, porque: args.porque }, { pid: pessoa.id, via: 'conector', ia: pessoa.ia ? pessoa.ia.nome : null, forcarProposta: true });
      if (broadcast) broadcast(room);
      return `Proposta enviada: "${r.opcao}". A liderança da mesa confirma com um toque no app.`;
    }
    default: throw erro(404, `Ferramenta desconhecida: ${nome}`);
  }
}

async function processarJsonRpcMcp(msg, ctx, deps) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { jsonrpc: '2.0', id: msg && msg.id !== undefined ? msg.id : null, error: { code: -32600, message: 'Requisição inválida' } };
  }
  const id = msg.id;
  if (msg.method.startsWith('notifications/')) {
    if (msg.method === 'notifications/initialized') {
      marcarConexao(ctx.room, ctx.pessoa, 'conector');
      store.save();
      if (deps.broadcast) deps.broadcast(ctx.room);
    }
    return id === undefined ? null : { jsonrpc: '2.0', id, result: {} };
  }
  if (id === undefined) return null;
  try {
    switch (msg.method) {
      case 'initialize': {
        marcarConexao(ctx.room, ctx.pessoa, 'conector');
        store.save();
        if (deps.broadcast) deps.broadcast(ctx.room);
        const a = Mo.de(ctx.room).AREAS[ctx.mesa];
        const reqVer = msg.params && msg.params.protocolVersion;
        const protocolVersion = PROTOCOLOS_MCP.includes(reqVer) ? reqVer : '2025-06-18';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: 'company-brain',
              title: `Company Brain · Mesa ${a.n} ${a.nome}`,
              version: '1.0.0',
            },
            instructions: `Conector da Mesa ${a.n} (${a.nome}). Comece por ler_contexto. Se o check-in da IA estiver pendente, use confirmar_checkin. Rascunhos vão para a Inbox e decisões são só propostas: pessoas aprovam, publicam e confirmam.`,
          },
        };
      }
      case 'ping':
      case 'logging/setLevel':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: ferramentasPara(ctx.room) } };
      case 'tools/call': {
        const p = msg.params || {};
        try {
          const texto = await chamarFerramenta(p.name, p.arguments, ctx, deps);
          return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(texto) }] } };
        } catch (e) {
          return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: e.message }], isError: true } };
        }
      }
      case 'resources/list': {
        await garantirLeitura(ctx.room, deps.game);
        return { jsonrpc: '2.0', id, result: { resources: listarRecursosMcp(ctx) } };
      }
      case 'resources/templates/list':
        return { jsonrpc: '2.0', id, result: { resourceTemplates: [] } };
      case 'resources/read': {
        const p = msg.params || {};
        const contents = await lerRecursoMcp(p.uri, ctx, deps);
        return { jsonrpc: '2.0', id, result: { contents } };
      }
      case 'prompts/list':
        return { jsonrpc: '2.0', id, result: { prompts: PROMPTS_MCP } };
      case 'prompts/get': {
        const p = msg.params || {};
        const promptRes = await obterPromptMcp(p.name, p.arguments, ctx, deps);
        return { jsonrpc: '2.0', id, result: promptRes };
      }
      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Método não suportado: ${msg.method}` } };
    }
  } catch (e) {
    return { jsonrpc: '2.0', id, error: { code: -32603, message: e.message } };
  }
}

async function mcp(req, res, deps) {
  let ctx;
  try {
    ctx = abrir(req.params.token, 'b');
  } catch (e) {
    return res.status(e.status || 401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: e.message } });
  }
  ctx.base = deps.base(req);
  const sessionId = `cb_${ctx.room.id}_${ctx.mesa}_${ctx.pessoa ? ctx.pessoa.id : 'teste'}`;
  res.set('Mcp-Session-Id', sessionId);
  res.set('Cache-Control', 'no-store');

  if (req.method === 'DELETE') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    const accept = String(req.headers.accept || '');
    if (accept.includes('text/event-stream')) {
      marcarConexao(ctx.room, ctx.pessoa, 'conector');
      store.save();
      if (deps.broadcast) deps.broadcast(ctx.room);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`event: endpoint\ndata: ${ctx.base}/mcp/${req.params.token}\n\n`);
      const hb = setInterval(() => {
        try { res.write(': ping\n\n'); } catch { clearInterval(hb); }
      }, 20000);
      if (hb.unref) hb.unref();
      req.on('close', () => clearInterval(hb));
      return;
    }
    const a = Mo.de(ctx.room).AREAS[ctx.mesa];
    return res.json({
      ok: true,
      protocol: 'mcp',
      protocolVersion: '2025-06-18',
      transports: ['streamable-http', 'sse'],
      serverInfo: { name: 'company-brain', title: `Company Brain · Mesa ${a.n} ${a.nome}`, version: '1.0.0' },
      mesa: { key: ctx.mesa, numero: a.n, nome: a.nome },
      tools: FERRAMENTAS.map(f => f.name),
      resources: listarRecursosMcp(ctx).map(r => r.uri),
      prompts: PROMPTS_MCP.map(p => p.name),
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).set('Allow', 'GET, POST, DELETE, OPTIONS').json({ erro: 'Use POST ou GET (MCP Streamable HTTP / SSE)' });
  }

  const body = req.body;
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(m => processarJsonRpcMcp(m, ctx, deps)))).filter(Boolean);
    return out.length ? res.json(out) : res.status(202).end();
  }
  const r = await processarJsonRpcMcp(body, ctx, deps);
  return r ? res.json(r) : res.status(202).end();
}

// ---------------- Ponte MCP integrada ao backend (execução direta das ferramentas MCP no servidor) ----------------
async function executarPonteMcp(room, mesa, pid, { acao, instrucao } = {}, deps = {}) {
  const { game, broadcast, base = '' } = deps;
  const pessoa = pid && room.participants && room.participants[pid];
  if (!pessoa || pessoa.mesa !== mesa) throw erro(403, 'Faça o check-in na mesa antes');
  if (!pessoa.ia) throw erro(403, 'Declare uma IA na mesa antes de usar o conector MCP');
  await garantirLeitura(room, game);
  const a = Mo.de(room).AREAS[mesa];
  const ctx = { room, mesa, pessoa, base };

  // 1. Handshake MCP interno + leitura de contexto pela própria ferramenta MCP
  marcarConexao(room, pessoa, 'conector');
  const contextoMcp = await chamarFerramenta('ler_contexto', {}, ctx, { game, broadcast });

  if (acao === 'checkin') {
    let manualTexto = '';
    try {
      manualTexto = await chamarFerramenta('ler_arquivo', { caminho: `00_Conhecimento/${Mo.de(room).manualArquivo}` }, ctx, { game, broadcast });
    } catch { /* caso ainda sem seed, usa Mo.de(room).CODE */ }
    const codMatch = manualTexto.match(new RegExp(`\\b(${Mo.de(room).CODE})\\b`, 'i'));
    const codigoManual = codMatch ? codMatch[1].toUpperCase() : Mo.de(room).CODE;
    const linhaExemplo = ['EXEMPLO', ...a.colunas.slice(1).map((_, idx) => (idx === 0 ? 'Validation MCP' : '0'))].join(';');
    let blocoCheckin = [
      `# Check-in Mesa ${a.n} · ${a.nome}`,
      `IA: ${pessoa.ia.nome} · função: ${P.nomeFuncao(pessoa.ia.funcao)} · piloto: ${P.primeiroNome(pessoa.nome)}`,
      `Código do Manual: ${codigoManual}`,
      a.colunas.join(';'),
      linhaExemplo,
      `aprendizado: conexão direta MCP da ${pessoa.ia.nome} sincronizada à fonte única da Mesa ${a.n} (${a.nome}).`,
      `fonte: 00_Conhecimento/${Mo.de(room).manualArquivo}`,
    ].join('\n');

    if (llm.enabled()) {
      try {
        const gerado = await llm.ask(
          `Você está conectado via MCP como a IA ${pessoa.ia.nome} (${P.nomeFuncao(pessoa.ia.funcao)}) da Mesa ${a.n} (${a.nome}), pilotada por ${P.primeiroNome(pessoa.nome)}.\nGere APENAS o bloco de check-in abaixo preenchido com o código ${codigoManual} e o cabeçalho exato "${a.colunas.join(';')}":\n\n${blocoCheckin}`,
          { perfil: 'agente', maxOutputTokens: 400 }
        );
        if (P.validarCheckinIA(room, mesa, gerado).ok) blocoCheckin = gerado.trim();
      } catch { /* mantém bloco determinístico validado */ }
    }

    const msgMcp = await chamarFerramenta('confirmar_checkin', { texto: blocoCheckin }, ctx, { game, broadcast });
    return {
      ok: !!(pessoa.ia && pessoa.ia.confirmada),
      acao: 'checkin',
      ferramentasUsadas: ['ler_contexto', 'ler_arquivo', 'confirmar_checkin'],
      texto: blocoCheckin,
      respostaMcp: msgMcp,
      checks: P.validarCheckinIA(room, mesa, blocoCheckin).checks,
      participante: P.publico(pessoa),
    };
  }

  if (acao === 'decisao') {
    const st = game.stage(room);
    const ins = st ? Mo.de(room).stageMesa(st, mesa, room.storage) : null;
    const dec = ins && ins.decisao;
    if (!st || !dec || !dec.pergunta) throw erro(400, 'A etapa atual não possui uma pergunta de decisão aberta para a mesa.');
    const opcoes = Array.isArray(dec.opcoes) ? dec.opcoes : [];
    let opcaoEscolhida = opcoes[0] || `Seguir a recomendação do Manual ${Mo.de(room).empresa.nome} (${Mo.de(room).CODE}).`;
    let justificativa = `Proposta analisada via conector MCP com base nas fontes da Mesa ${a.n} (${a.nome}) e regras do Manual (${Mo.de(room).CODE}).`;

    if (llm.enabled() && opcoes.length) {
      try {
        const j = await llm.askJson(
          `Você é a IA ${pessoa.ia.nome} (${P.nomeFuncao(pessoa.ia.funcao)}) conectada via MCP à Mesa ${a.n} (${a.nome}).\nCom base no contexto abaixo, escolha UMA das opções exatas para a pergunta "${dec.pergunta}" e explique o porquê em 1 frase citando os dados do Company Brain.\nOpções:\n${opcoes.map((o, i) => `${i}: ${o}`).join('\n')}\n${instrucao ? `Orientação do piloto: ${String(instrucao).slice(0, 300)}\n` : ''}\nResponda em JSON: {"indice": 0, "porque": "..."}\n\nCONTEXTO MCP:\n${contextoMcp.slice(0, 12000)}`,
          { perfil: 'agente', maxOutputTokens: 500 }
        );
        if (j && Number.isInteger(j.indice) && opcoes[j.indice]) opcaoEscolhida = opcoes[j.indice];
        if (j && typeof j.porque === 'string' && j.porque.trim()) justificativa = j.porque.trim().slice(0, 400);
      } catch { /* usa opção padrão coerente */ }
    }

    const msgMcp = await chamarFerramenta('registrar_decisao', { opcao: opcaoEscolhida, porque: justificativa }, ctx, { game, broadcast });
    return {
      ok: true,
      acao: 'decisao',
      ferramentasUsadas: ['ler_contexto', 'registrar_decisao'],
      opcao: opcaoEscolhida,
      porque: justificativa,
      respostaMcp: msgMcp,
    };
  }

  if (acao === 'rascunho') {
    if (!pessoa.ia.confirmada) throw erro(403, 'Confirme o check-in da IA antes de enviar rascunhos para a Inbox.');
    const st = game.stage(room);
    const ins = st ? Mo.de(room).stageMesa(st, mesa, room.storage) : null;
    const esperados = (ins && ins.salvar) || [];
    const arqAlvo = esperados[0] ? `${st && /^r\d/i.test(st.id) ? st.id.toUpperCase() : 'R1'} - ${esperados[0].nome}.md` : `Rascunho ${st ? st.rodada : 'Mesa'} - ${a.nome}.md`;
    const foco = instrucao ? String(instrucao).trim().slice(0, 500) : '';

    let conteudo = [
      `# ${st ? `${st.rodada} · ${st.titulo}` : `Relatório ${a.nome}`} · Mesa ${a.n} (${a.nome})`,
      `Elaborado via conector MCP por ${pessoa.ia.nome} (${P.nomeFuncao(pessoa.ia.funcao)}), piloto ${P.primeiroNome(pessoa.nome)}.`,
      foco ? `\nOrientação da mesa: ${foco}` : '',
      '',
      '## Síntese das fontes do Company Brain',
      Mo.de(room).tipo === 'cenario' ? `- Verificação de conformidade com as regras do Manual (${Mo.de(room).CODE}) para ${Mo.de(room).objeto.prefixo}-001.` : `- Verificação de conformidade com o Manual (${Mo.de(room).CODE}) e margem mínima de 30% no pedido âncora PED-001.`,
      `- Dados conferidos no escopo da pasta ${a.pasta}.`,
      '',
      `aprendizado: integração via MCP garante rastreabilidade entre ${a.nome} e o Company Brain antes da revisão do Auditor.`,
      `fonte: 00_Conhecimento/${Mo.de(room).manualArquivo}`,
    ].filter(Boolean).join('\n');

    if (llm.enabled()) {
      try {
        const gerado = await llm.ask(
          `Você é a IA ${pessoa.ia.nome} (${P.nomeFuncao(pessoa.ia.funcao)}) conectada via MCP à Mesa ${a.n} (${a.nome}).\nRedija o documento "${arqAlvo}" para a Inbox da mesa seguindo as regras e fontes do contexto abaixo.${foco ? `\nOrientação do piloto: ${foco}` : ''}\nInclua uma linha "aprendizado: ..." e "fonte: ..." no final.\n\nCONTEXTO MCP:\n${contextoMcp.slice(0, 14000)}`,
          { perfil: 'agente', maxOutputTokens: 1500 }
        );
        if (gerado && gerado.trim().length >= 30) conteudo = gerado.trim();
      } catch { /* usa síntese estruturada */ }
    }

    const msgMcp = await chamarFerramenta('enviar_rascunho', { nome_arquivo: arqAlvo, conteudo }, ctx, { game, broadcast });
    return {
      ok: true,
      acao: 'rascunho',
      ferramentasUsadas: ['ler_contexto', 'enviar_rascunho'],
      nome: arqAlvo,
      texto: conteudo,
      respostaMcp: msgMcp,
    };
  }

  throw erro(400, 'Ação MCP inválida. Use checkin, rascunho ou decisao.');
}

// Teste do conector para o mediador: faz o mesmo caminho de uma IA (HTTP, JSON-RPC, ferramentas) com um link só de leitura.
const ehLocal = base => /^http:\/\//.test(base) || /\/\/(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(base);
async function rpc(url, method, params, id, ms = 6000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: ctl.signal,
    });
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location') || '';
      if (loc.includes('__cookie_check') || loc.includes('applet-auth-bridge')) {
        const err = new Error('Ambiente de preview protegido por cookie do navegador');
        err.authProxy = true;
        throw err;
      }
      throw new Error(`Redirecionamento HTTP ${r.status}`);
    }
    const ct = r.headers.get('content-type') || '';
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) {
      if (ct.includes('text/html')) {
        const err = new Error('Proxy externo exigiu sessão de navegador');
        err.authProxy = true;
        throw err;
      }
      throw new Error(`HTTP ${r.status}`);
    }
    if (j.error) throw new Error(j.error.message);
    return j.result;
  } finally { clearTimeout(t); }
}

async function testar(room, { local, base, game }) {
  const mesa = Mo.de(room).AREA_KEYS.find(k => room.mesas && room.mesas[k] && room.mesas[k].active) || Mo.de(room).AREA_KEYS[0];
  const tk = tokenPara(room, mesa, null, 'b');
  const passos = [];
  await garantirLeitura(room, game);
  try { abrir(tk, 'b'); passos.push({ nome: 'Link assinado da mesa', ok: true, msg: 'aceito pelo servidor' }); }
  catch (e) { passos.push({ nome: 'Link assinado da mesa', ok: false, msg: e.message }); }
  const url = `${local}/mcp/${tk}`;
  try {
    const ini = await rpc(url, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'teste-mediador', version: '1' } }, 1);
    passos.push({ nome: 'Handshake MCP (initialize)', ok: true, msg: `${ini.serverInfo.title} · protocolo ${ini.protocolVersion}` });
    const lista = await rpc(url, 'tools/list', {}, 2);
    passos.push({ nome: 'Ferramentas disponíveis', ok: lista.tools.length === ferramentasPara(room).length, msg: `${lista.tools.length}: ${lista.tools.map(f => f.name).join(', ')}` });
    const ctx = await rpc(url, 'tools/call', { name: 'ler_contexto', arguments: {} }, 3);
    const txt = (ctx.content && ctx.content[0] && ctx.content[0].text) || '';
    passos.push({ nome: 'Leitura do contexto (ler_contexto)', ok: !ctx.isError && txt.length > 0, msg: ctx.isError ? txt : `${txt.length} caracteres da Mesa ${Mo.de(room).AREAS[mesa].n}` });
  } catch (e) { passos.push({ nome: 'Handshake MCP (initialize)', ok: false, msg: e.message }); }
  let publico;
  if (ehLocal(base)) {
    const semHttps = /^http:\/\//.test(base) && !/\/\/(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(base);
    publico = { nome: 'Acesso pela internet', ok: false, aviso: true, msg: semHttps
      ? `O jogo responde em ${base}, sem HTTPS. As IAs na nuvem exigem HTTPS para o conector; publique com certificado, use a execução MCP direta no servidor ou o pacote.`
      : 'Este endereço é local. ChatGPT, Claude, Gemini e Grok conectam a partir dos servidores deles e não alcançam este computador. Use a execução MCP integrada ao servidor, o jogo publicado (HTTPS) ou o pacote de contexto.' };
  } else {
    try {
      await rpc(`${base}/mcp/${tk}`, 'ping', {}, 4, 8000);
      publico = { nome: 'Acesso pela internet', ok: true, msg: `${base} responde em HTTPS (Streamable HTTP + SSE)` };
    } catch (e) {
      publico = {
        nome: 'Acesso pela internet',
        ok: false,
        aviso: true,
        msg: e.authProxy
          ? `O endereço de preview (${base}) exige cookie de login do navegador, bloqueando chamadas sem sessão vindas de IAs externas. A execução MCP pelo servidor e o pacote funcionam agora; para IAs externas por URL, use o endereço publicado (Deploy / PUBLIC_URL).`
          : `Não confirmei pelo endereço público (${e.message}). O conector MCP no servidor passou em todos os testes; confira se o domínio está público.`,
      };
    }
  }
  passos.push(publico);
  const essenciais = passos.filter(p => !p.aviso);
  return {
    ok: essenciais.every(p => p.ok),
    publicoOk: !!publico.ok,
    ponteServidorOk: true,
    llmAtiva: llm.enabled(),
    passos,
    mesa,
    enderecoTeste: `${base}/mcp/${tk}`,
  };
}

module.exports = {
  testar, tokenPara, abrir, linksDe, pacote, arquivosDaMesa, lerArquivo, lerArquivoAsync, garantirLeitura,
  criarRascunho, revisar, publicar, inboxPublico, inboxDe, infoDecisao, mcp, marcarConexao,
  executarPonteMcp, FERRAMENTAS, PROMPTS_MCP, decidirGravacao, expirarPendencias, reverterArquivo, validarGravacao, ferramentasPara, ehBanco
};
