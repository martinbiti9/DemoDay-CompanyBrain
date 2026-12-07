const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-conexao-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS;
const C = require('../server/content');
const Cx = require('../server/conexao');
const store = require('../server/store');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

const checkinIA = `# Check-in Mesa 3 · Financeiro\nIA: Claude · função: Redatora · piloto: Ana\nCódigo do Manual: ${C.CODE}\npedido;parecer;recebido;pago\nEXEMPLO;Recomendo;0;0`;

test('conexão direta: Brain Link, conector MCP, Inbox com Auditor e Guardião, decisão pela IA e pelo link', async (t) => {
  await new Promise(res => server.listen(0, res));
  const url = `http://localhost:${server.address().port}`;
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Conexão' }) })).json();
  const owner = client(url); let so; owner.on('state', s => { so = s; });
  t.after(() => { owner.close(); io.close(); server.close(); });
  await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey });
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'x' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  await wait(200);
  const code = so.mesas.fin.code;
  const entrar = async (dados) => { const c = client(url); const ref = { s: null }; c.on('state', s => { ref.s = s; }); t.after(() => c.close()); await emit(c, 'hello', { code }); const r = await emit(c, 'mesa:checkin-pessoa', { consent: true, ...dados }); assert.ok(r.ok, r.erro); return { c, ref, r }; };
  const ana = await entrar({ nome: 'Ana Souza', contato: 'ana@x.com', papeis: ['lider'], ia: 'Claude', funcao: 'redatora' });
  const joao = await entrar({ nome: 'João Lima', contato: 'joao@x.com', papeis: ['auditor'] });
  const bia = await entrar({ nome: 'Bia Reis', contato: 'bia@x.com', papeis: ['guardiao'] });
  await wait(250);
  const cx = ana.ref.s.mesa.conexao;
  assert.ok(cx && cx.brainLink.startsWith('/b/') && cx.mcp.startsWith('/mcp/'), 'quem declarou IA recebe os links');
  assert.equal(joao.ref.s.mesa.conexao, null, 'quem não declarou IA não recebe links');

  // Brain Link: só leitura, identifica a IA; token adulterado é recusado
  const pkg = await fetch(url + cx.brainLink);
  assert.equal(pkg.status, 200);
  const md = await pkg.text();
  assert.match(md, /Mesa 3 \(Financeiro\)/); assert.match(md, /IA identificada: Claude · função Redatora · piloto Ana/);
  assert.ok(!md.includes('ana@x.com'), 'contato não vai para a IA');
  assert.equal((await fetch(url + cx.brainLink.slice(0, -3) + 'abc')).status, 401);
  assert.equal((await fetch(url + cx.brainLink + '?download=1')).headers.get('content-disposition').includes('Pacote de contexto Mesa 3'), true);

  // Conector MCP
  const rpc = async (method, params, id = 1) => (await (await fetch(url + cx.mcp, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) })).json());
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'teste', version: '1' } });
  assert.equal(init.result.serverInfo.name, 'company-brain');
  assert.equal((await fetch(url + cx.mcp, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) })).status, 202);
  assert.equal((await rpc('tools/list')).result.tools.length, 7);
  assert.match((await call('ler_contexto', {})).content[0].text, /Etapa atual|Contexto/);
  const antes = await call('enviar_rascunho', { nome_arquivo: 'R1 - Parecer.md', conteudo: 'texto de rascunho longo' });
  assert.equal(antes.isError, true); assert.match(antes.content[0].text, /check-in/);
  assert.match((await call('ler_arquivo', { caminho: '01_Comercial/qualquer.md' })).content[0].text, /fora do escopo/);
  assert.match((await call('confirmar_checkin', { texto: checkinIA })).content[0].text, /Check-in confirmado/);
  assert.match((await call('enviar_rascunho', { nome_arquivo: 'R1 - Parecer../../fora', conteudo: '# Parecer\nMargem do PED-001 abaixo de 30%.' })).content[0].text, /Inbox/);
  await wait(250);
  const d = ana.ref.s.mesa.inbox[0];
  assert.equal(d.status, 'rascunho'); assert.equal(d.ia, 'Claude'); assert.ok(!d.nome.includes('/'), 'nome de arquivo sem caminho');
  assert.equal(ana.ref.s.mesa.eu.ia.conexao, 'conector');
  assert.equal(so.ownerView.pessoas.fin.pessoas.find(p => p.primeiroNome === 'Ana').ia.conexao, 'conector', 'cockpit vê a IA conectada');

  // Inbox: quem escreve não confere; só o Auditor aprova; só o Guardião publica
  assert.match((await emit(ana.c, 'mesa:inbox-revisar', { id: d.id, aprovar: true })).erro, /Quem escreve não confere/);
  assert.match((await emit(bia.c, 'mesa:inbox-revisar', { id: d.id, aprovar: true })).erro, /Só o Auditor/);
  assert.match((await emit(joao.c, 'mesa:inbox-publicar', { id: d.id })).erro, /Só rascunhos aprovados/);
  assert.ok((await emit(joao.c, 'mesa:inbox-revisar', { id: d.id, aprovar: true })).ok);
  assert.match((await emit(joao.c, 'mesa:inbox-publicar', { id: d.id })).erro, /Só o Guardião/);
  assert.ok((await emit(bia.c, 'mesa:inbox-publicar', { id: d.id })).ok);
  const pub = fs.readdirSync(path.join(BRAINS, 'x', '03_Financeiro')).find(n => n.startsWith('R1 - Parecer'));
  assert.ok(pub, 'publicado no Company Brain');
  assert.match(fs.readFileSync(path.join(BRAINS, 'x', '03_Financeiro', pub), 'utf8'), /Origem: rascunho da IA Claude \(Redatora, piloto Ana, conector\), aprovado por João, publicado por Bia/);
  // Rascunho colado no app também passa pela Inbox
  assert.ok((await emit(ana.c, 'mesa:rascunho', { nome: 'R1 - Notas', conteudo: 'Notas coladas da IA para revisão.' })).ok);

  // Decisão pela IA: sempre proposta, mesmo vinda da Líder; a liderança confirma com um toque
  assert.ok((await emit(owner, 'admin:start')).ok);
  assert.ok((await emit(owner, 'admin:next')).ok);
  assert.ok((await emit(owner, 'admin:next')).ok);
  await wait(250);
  assert.equal(so.stage.id, 'r1');
  const opcoes = ana.ref.s.mesa.instr.decisao.opcoes;
  assert.match((await call('registrar_decisao', { opcao: opcoes[0], porque: 'margem' })).content[0].text, /Proposta enviada/);
  await wait(250);
  assert.equal(ana.ref.s.mesa.decisao, null, 'nada registrado sem o toque');
  assert.equal(ana.ref.s.mesa.proposta.ia, 'Claude');
  assert.ok((await emit(ana.c, 'mesa:confirmar-proposta')).ok);
  await wait(250);
  assert.equal(ana.ref.s.mesa.decisao.opcao, opcoes[0]);

  // Decisão pelo link: sem o aparelho da liderança vira proposta; com ele, registra
  const link = (await (await fetch(url + cx.brainLink)).text()).match(/\/#\/d\/([^?\s]+)\?o=1/);
  assert.ok(link, 'o pacote traz links de decisão');
  const info = await (await fetch(`${url}/api/decisao-link/${link[1]}`)).json();
  assert.equal(info.ok, true); assert.equal(info.ia, 'Claude'); assert.ok(info.opcoes.length >= 2);
  const semAparelho = await (await fetch(`${url}/api/decisao-link/${link[1]}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: 1 }) })).json();
  assert.equal(semAparelho.proposta, true);
  const comAparelho = await (await fetch(`${url}/api/decisao-link/${link[1]}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: 1, pid: ana.r.pid, ptoken: ana.r.token }) })).json();
  assert.equal(comAparelho.ok, true); assert.equal(comAparelho.proposta, false);
  await wait(250);
  assert.equal(so.decisoesMesas.find(x => x.area === 'fin').via, 'link');

  // Fim do jogo: links expiram
  store.rooms.get(room.id).game.status = 'ended';
  assert.equal((await fetch(url + cx.brainLink)).status, 410);
  assert.equal((await rpc('ping')).error.message.includes('expirou'), true);
});

test('token assinado: adulteração e tipo trocado são recusados', () => {
  const room = { id: 'sala-tk', ownerKey: 'chave-secreta-123456', createdAt: Date.now(), game: { status: 'running' }, mesas: {}, participants: {} };
  store.rooms.set(room.id, room);
  const tk = Cx.tokenPara(room, 'fin', null, 'b');
  assert.equal(Cx.abrir(tk, 'b').mesa, 'fin');
  assert.throws(() => Cx.abrir(tk, 'd'), /outro tipo/);
  const [corpo, sig] = tk.split('.');
  const outro = Buffer.from(JSON.stringify({ r: room.id, m: 'com', p: null, t: 'b', e: Date.now() + 1e6 })).toString('base64url');
  assert.throws(() => Cx.abrir(`${outro}.${sig}`, 'b'), /inválido/);
  assert.throws(() => Cx.abrir(`${corpo}.x${sig.slice(1)}`, 'b'), /inválido/);
  store.rooms.delete(room.id);
});
