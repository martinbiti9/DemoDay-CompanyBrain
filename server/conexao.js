// Conexão direta com o Company Brain, ao lado de GitHub, Drive, OneDrive e pasta local (não substitui nenhum deles).
//
// - Brain Link: URL assinada, só leitura, que identifica a mesa, a pessoa e a IA e expira no fim do jogo.
// - Pacote de contexto: o mesmo conteúdo em um arquivo .md para colar em qualquer IA.
// - Conector MCP: endpoint remoto (JSON-RPC por HTTP) com ferramentas de leitura, check-in da IA,
//   rascunho para a Inbox e proposta de decisão. Nada é publicado nem decidido sem uma pessoa.
// - Inbox: rascunhos com selo de origem; o Auditor aprova (quem escreve não confere) e o Guardião publica.
// - Decisão pelo link: a IA devolve um link; a liderança abre no app e confirma com um toque.
const crypto = require('crypto');
const C = require('./content');
const P = require('./participants');
const store = require('./store');
const { makeProvider } = require('./providers');
const News = require('./news');

const VALIDADE_MAX_MS = 24 * 3600000;
const LIMITE_POR_MIN = Number(process.env.CONEXAO_LIMITE_MIN || 90);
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
  if (!C.AREA_KEYS.includes(pl.m)) throw erro(401, 'Mesa inválida');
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

// ---------------- Leitura no escopo da mesa ----------------
function arquivosDaMesa(room, mesa) {
  return (room.brain.files || []).filter(f => f.area === mesa || f.area === 'conhecimento' || f.area === 'raiz' || (f.area === 'ceo' && f.kind === 'registro'))
    .map(f => ({ caminho: f.path, nome: f.name, area: f.area, tipo: f.kind, tamanho: f.size || 0 }));
}
function lerArquivo(room, mesa, caminho) {
  const ok = arquivosDaMesa(room, mesa).find(f => f.caminho === caminho || f.nome === caminho);
  if (!ok) throw erro(403, 'Arquivo fora do escopo desta mesa ou inexistente');
  const t = room._texts && room._texts[ok.caminho] && room._texts[ok.caminho].text;
  return { caminho: ok.caminho, texto: t || '(arquivo ainda não lido pelo Company Brain)' };
}

function pacote(room, mesa, pessoa, game, base = '') {
  const a = C.AREAS[mesa]; const st = game.stage(room);
  const ins = st ? C.stageMesa(st, mesa, room.storage) : null;
  const dec = ins && ins.decisao;
  const ia = pessoa && pessoa.ia;
  const linhas = [
    `# Company Brain · Mesa ${a.n} (${a.nome})`,
    `Empresa: AfroConnect · Sala: ${room.name}`,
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
  for (const f of arquivosDaMesa(room, mesa)) {
    const t = (room._texts[f.caminho] && room._texts[f.caminho].text) || '';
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
  const a = C.AREAS[mesa];
  if (!pessoa || pessoa.mesa !== mesa) throw erro(403, 'Faça o check-in na mesa antes');
  if (!pessoa.ia) throw erro(403, 'Só quem declarou uma IA no check-in envia rascunhos');
  if (!pessoa.ia.confirmada) throw erro(403, 'A IA ainda não confirmou o check-in: os rascunhos ficam liberados depois dele');
  const texto = String(conteudo || '').slice(0, 20000);
  if (texto.trim().length < 10) throw erro(400, 'Rascunho vazio');
  room.inbox = Array.isArray(room.inbox) ? room.inbox : [];
  if (inboxDe(room, mesa).filter(d => d.status === 'rascunho').length >= 20) throw erro(429, 'A Inbox da mesa tem 20 rascunhos esperando revisão');
  const d = { id: crypto.randomBytes(5).toString('hex'), mesa, nome: nomeSeguro(nome, a), texto, pid: pessoa.id, autor: P.primeiroNome(pessoa.nome), ia: pessoa.ia.nome, funcao: pessoa.ia.funcao, via, status: 'rascunho', at: now() };
  room.inbox.push(d);
  News.marcarCitacoes(room, mesa, texto);
  if (room.inbox.length > 200) room.inbox.splice(0, room.inbox.length - 200);
  P.registrarSelo(room, mesa, 'rascunho', `${d.ia} (${P.nomeFuncao(d.funcao)}) enviou "${d.nome}" para a Inbox`, { pid: pessoa.id });
  store.save();
  return d;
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
  const a = C.AREAS[mesa];
  const origem = `\n\n---\nOrigem: rascunho da IA ${d.ia} (${P.nomeFuncao(d.funcao)}, piloto ${d.autor}, ${d.via}), aprovado por ${d.revisadoPor}${d.autovalidado ? ' (autovalidado)' : ''}, publicado por ${P.primeiroNome(pessoa.nome)} em ${new Date().toISOString()}.\n`;
  await makeProvider(room).writeText(`${a.pasta}/${d.nome}`, d.texto.replace(/\s+$/, '') + origem);
  d.status = 'publicado'; d.publicadoPor = P.primeiroNome(pessoa.nome); d.publicadoEm = now();
  P.registrarSelo(room, mesa, 'publicado', `${d.publicadoPor} publicou "${d.nome}" no Company Brain`, { pid });
  game.log(room, 'brain', `${a.nome}: "${d.nome}" publicado a partir da Inbox (IA ${d.ia})`, mesa);
  await game.scan(room, true, { skipAi: true });
  store.save();
  return d;
}
function inboxPublico(room, mesa) {
  return inboxDe(room, mesa).slice(-30).map(d => ({ id: d.id, nome: d.nome, texto: d.texto.slice(0, 4000), autor: d.autor, pid: d.pid, ia: d.ia, funcao: d.funcao, via: d.via, status: d.status, at: d.at, revisadoPor: d.revisadoPor || null, autovalidado: !!d.autovalidado, motivo: d.motivo || null, publicadoPor: d.publicadoPor || null }));
}

// ---------------- Decisão pelo link ----------------
function infoDecisao(token, game) {
  const { room, mesa, pessoa } = abrir(token, 'd');
  const st = game.stage(room); const ins = st ? C.stageMesa(st, mesa, room.storage) : null;
  const dec = ins && ins.decisao;
  return { room, mesa, pessoa, st, dec, publico: { mesa: `Mesa ${C.AREAS[mesa].n} · ${C.AREAS[mesa].nome}`, code: room.mesas[mesa].code, etapa: st ? st.titulo : null, pergunta: dec ? dec.pergunta : null, opcoes: dec ? dec.opcoes || [] : [], ia: pessoa && pessoa.ia ? pessoa.ia.nome : null, piloto: pessoa ? P.primeiroNome(pessoa.nome) : null } };
}

// ---------------- Conector MCP (Streamable HTTP, respostas JSON) ----------------
const FERRAMENTAS = [
  { name: 'ler_contexto', description: 'Lê o pacote de contexto da mesa: regras, etapa atual, pergunta de decisão, pedidos vigentes e arquivos que a mesa pode ler.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'listar_arquivos', description: 'Lista os arquivos do Company Brain que esta mesa pode ler.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'ler_arquivo', description: 'Lê um arquivo do Company Brain no escopo da mesa.', inputSchema: { type: 'object', properties: { caminho: { type: 'string', description: 'Caminho ou nome do arquivo, como aparece em listar_arquivos' } }, required: ['caminho'] }, annotations: { readOnlyHint: true } },
  { name: 'buscar', description: 'Busca trechos no Company Brain da empresa e devolve os mais relevantes com a fonte.', inputSchema: { type: 'object', properties: { pergunta: { type: 'string' } }, required: ['pergunta'] }, annotations: { readOnlyHint: true } },
  { name: 'confirmar_checkin', description: 'Envia o check-in da IA: registro com o código do Manual, o cabeçalho do registro da mesa e o título "# Check-in Mesa N · Área". É a primeira tarefa da IA.', inputSchema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] } },
  { name: 'enviar_rascunho', description: 'Envia um rascunho de arquivo para a Inbox da mesa. O Auditor aprova e o Guardião publica; a IA nunca publica sozinha.', inputSchema: { type: 'object', properties: { nome_arquivo: { type: 'string', description: 'Ex.: "R1 - Registro Financeiro.md"' }, conteudo: { type: 'string' } }, required: ['nome_arquivo', 'conteudo'] } },
  { name: 'registrar_decisao', description: 'Propõe a decisão da mesa na etapa atual. A liderança confirma com um toque no app; nada é registrado sem essa confirmação.', inputSchema: { type: 'object', properties: { opcao: { type: 'string', description: 'Texto exato de uma das opções da etapa (ou a decisão escrita, se a etapa não tiver opções)' }, porque: { type: 'string' } }, required: ['opcao'] } },
];

async function chamarFerramenta(nome, args, ctx, deps) {
  const { room, mesa, pessoa, base } = ctx; const { game, broadcast } = deps;
  args = args || {};
  switch (nome) {
    case 'ler_contexto': marcarConexao(room, pessoa, 'conector'); return pacote(room, mesa, pessoa, game, base);
    case 'listar_arquivos': return arquivosDaMesa(room, mesa).map(f => `${f.caminho} (${f.tipo})`).join('\n') || 'Nenhum arquivo ainda.';
    case 'ler_arquivo': { const r = lerArquivo(room, mesa, String(args.caminho || '')); return `--- ${r.caminho} ---\n${r.texto}`; }
    case 'buscar': {
      const r = await game.ragQuery(room, String(args.pergunta || '').slice(0, 300), false);
      const permitidos = new Set(arquivosDaMesa(room, mesa).map(f => f.caminho));
      const hits = (r.hits || []).filter(h => permitidos.has(h.path)).slice(0, 6);
      return hits.length ? hits.map(h => `--- ${h.path} ---\n${String(h.text || '').slice(0, 900)}`).join('\n\n') : 'Nada encontrado no escopo da mesa.';
    }
    case 'confirmar_checkin': {
      if (!pessoa) throw erro(403, 'Link sem participante');
      const r = await game.confirmarCheckinIA(room, mesa, pessoa.id, String(args.texto || ''), 'conector');
      broadcast(room);
      return r.ok && r.checks.every(c => c.ok) ? `Check-in confirmado: ${r.checks.map(c => c.nome).join(', ')}. Agora você pode enviar rascunhos à Inbox.` : `Check-in não confirmado: ${r.motivo || (r.checks || []).filter(c => !c.ok).map(c => c.msg).join('; ')}`;
    }
    case 'enviar_rascunho': {
      const d = criarRascunho(room, mesa, pessoa, { nome: args.nome_arquivo, conteudo: args.conteudo }, 'conector');
      broadcast(room);
      return `Rascunho "${d.nome}" na Inbox da Mesa ${C.AREAS[mesa].n}. O Auditor aprova e o Guardião publica.`;
    }
    case 'registrar_decisao': {
      if (!pessoa) throw erro(403, 'Link sem participante');
      const r = await game.mesaDecisao(room, mesa, { opcao: args.opcao, texto: args.opcao, porque: args.porque }, { pid: pessoa.id, via: 'conector', ia: pessoa.ia ? pessoa.ia.nome : null, forcarProposta: true });
      broadcast(room);
      return `Proposta enviada: "${r.opcao}". A liderança da mesa confirma com um toque no app.`;
    }
    default: throw erro(404, `Ferramenta desconhecida: ${nome}`);
  }
}

async function mcp(req, res, deps) {
  if (req.method !== 'POST') return res.status(405).set('Allow', 'POST').json({ erro: 'Use POST (MCP Streamable HTTP)' });
  let ctx;
  try { ctx = abrir(req.params.token, 'b'); } catch (e) { return res.status(e.status || 401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: e.message } }); }
  ctx.base = deps.base(req);
  const umaChamada = async (msg) => {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return { jsonrpc: '2.0', id: msg && msg.id !== undefined ? msg.id : null, error: { code: -32600, message: 'Requisição inválida' } };
    const id = msg.id;
    if (id === undefined) return null; // notificação
    try {
      switch (msg.method) {
        case 'initialize': {
          marcarConexao(ctx.room, ctx.pessoa, 'conector'); store.save(); deps.broadcast(ctx.room);
          const a = C.AREAS[ctx.mesa];
          return { jsonrpc: '2.0', id, result: { protocolVersion: (msg.params && msg.params.protocolVersion) || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'company-brain', title: `Company Brain · Mesa ${a.n} ${a.nome}`, version: '1.0.0' }, instructions: `Conector da Mesa ${a.n} (${a.nome}). Comece por ler_contexto. Se o check-in da IA estiver pendente, use confirmar_checkin. Rascunhos vão para a Inbox e decisões são só propostas: pessoas aprovam, publicam e confirmam.` } };
        }
        case 'ping': return { jsonrpc: '2.0', id, result: {} };
        case 'tools/list': return { jsonrpc: '2.0', id, result: { tools: FERRAMENTAS } };
        case 'tools/call': {
          const p = msg.params || {};
          try {
            const texto = await chamarFerramenta(p.name, p.arguments, ctx, deps);
            return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(texto) }] } };
          } catch (e) {
            return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: e.message }], isError: true } };
          }
        }
        default: return { jsonrpc: '2.0', id, error: { code: -32601, message: `Método não suportado: ${msg.method}` } };
      }
    } catch (e) { return { jsonrpc: '2.0', id, error: { code: -32603, message: e.message } }; }
  };
  const body = req.body;
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(umaChamada))).filter(Boolean);
    return out.length ? res.json(out) : res.status(202).end();
  }
  const r = await umaChamada(body);
  return r ? res.json(r) : res.status(202).end();
}

// Teste do conector para o mediador: faz o mesmo caminho de uma IA (HTTP, JSON-RPC, ferramentas) com um link só de leitura.
const ehLocal = base => /^http:\/\//.test(base) || /\/\/(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)/.test(base);
async function rpc(url, method, params, id, ms = 6000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: ctl.signal });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw new Error(`HTTP ${r.status}`);
    if (j.error) throw new Error(j.error.message);
    return j.result;
  } finally { clearTimeout(t); }
}
async function testar(room, { local, base }) {
  const mesa = C.AREA_KEYS.find(k => room.mesas && room.mesas[k] && room.mesas[k].active) || C.AREA_KEYS[0];
  const tk = tokenPara(room, mesa, null, 'b');
  const passos = [];
  try { abrir(tk, 'b'); passos.push({ nome: 'Link assinado da mesa', ok: true, msg: 'aceito pelo servidor' }); }
  catch (e) { passos.push({ nome: 'Link assinado da mesa', ok: false, msg: e.message }); }
  const url = `${local}/mcp/${tk}`;
  try {
    const ini = await rpc(url, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'teste-mediador', version: '1' } }, 1);
    passos.push({ nome: 'Handshake MCP (initialize)', ok: true, msg: `${ini.serverInfo.title} · protocolo ${ini.protocolVersion}` });
    const lista = await rpc(url, 'tools/list', {}, 2);
    passos.push({ nome: 'Ferramentas disponíveis', ok: lista.tools.length === FERRAMENTAS.length, msg: `${lista.tools.length}: ${lista.tools.map(f => f.name).join(', ')}` });
    const ctx = await rpc(url, 'tools/call', { name: 'ler_contexto', arguments: {} }, 3);
    const txt = (ctx.content && ctx.content[0] && ctx.content[0].text) || '';
    passos.push({ nome: 'Leitura do contexto (ler_contexto)', ok: !ctx.isError && txt.length > 0, msg: ctx.isError ? txt : `${txt.length} caracteres da Mesa ${C.AREAS[mesa].n}` });
  } catch (e) { passos.push({ nome: 'Handshake MCP (initialize)', ok: false, msg: e.message }); }
  let publico;
  if (ehLocal(base)) {
    const semHttps = /^http:\/\//.test(base) && !/\/\/(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)/.test(base);
    publico = { nome: 'Acesso pela internet', ok: false, aviso: true, msg: semHttps
      ? `O jogo responde em ${base}, sem HTTPS. As IAs na nuvem exigem HTTPS para o conector; publique com certificado ou use o pacote.`
      : 'Este endereço é local. ChatGPT, Claude, Gemini e Grok conectam a partir dos servidores deles e não alcançam este computador. Use o jogo publicado (HTTPS) ou o pacote de contexto.' };
  }
  else {
    try { await rpc(`${base}/mcp/${tk}`, 'ping', {}, 4, 8000); publico = { nome: 'Acesso pela internet', ok: true, msg: `${base} responde em HTTPS` }; }
    catch (e) { publico = { nome: 'Acesso pela internet', ok: false, aviso: true, msg: `Não confirmei pelo endereço público (${e.message}). O teste interno passou; confira se o domínio está no ar.` }; }
  }
  passos.push(publico);
  const essenciais = passos.filter(p => !p.aviso);
  return { ok: essenciais.every(p => p.ok), publicoOk: !!publico.ok, passos, mesa, enderecoTeste: `${base}/mcp/${tk}` };
}

module.exports = { testar, tokenPara, abrir, linksDe, pacote, arquivosDaMesa, lerArquivo, criarRascunho, revisar, publicar, inboxPublico, inboxDe, infoDecisao, mcp, marcarConexao, FERRAMENTAS };
