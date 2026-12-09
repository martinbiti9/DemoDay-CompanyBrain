const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-mcpvis-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS;
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

test('MCP visível: teste do conector pelo mediador e IA declarada depois do check-in', async (t) => {
  await new Promise(res => server.listen(0, res));
  const url = `http://localhost:${server.address().port}`;
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'MCP visível' }) })).json();
  const owner = client(url); let so; owner.on('state', s => { so = s; });
  t.after(() => { owner.close(); io.close(); server.close(); });
  await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey });
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'mcpvis' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  await wait(200);

  // Teste do conector: só o mediador
  const negado = await fetch(`${url}/api/rooms/${room.id}/mcp-teste`, { method: 'POST', headers: { 'x-owner-key': 'errada' } });
  assert.equal(negado.status, 403);
  const r = await (await fetch(`${url}/api/rooms/${room.id}/mcp-teste`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-owner-key': room.ownerKey }, body: '{}' })).json();
  assert.equal(r.ok, true, JSON.stringify(r.passos));
  const nomes = r.passos.map(p => p.nome);
  for (const n of ['Link assinado da mesa', 'Handshake MCP (initialize)', 'Ferramentas disponíveis', 'Leitura do contexto (ler_contexto)', 'Acesso pela internet']) assert.ok(nomes.includes(n), n);
  assert.match(r.passos.find(p => p.nome === 'Ferramentas disponíveis').msg, /^7: ler_contexto/);
  const pub = r.passos.find(p => p.nome === 'Acesso pela internet');
  assert.equal(pub.aviso, true, 'localhost vira aviso, não falha'); assert.match(pub.msg, /local/);
  assert.equal(r.publicoOk, false);

  // O endereço de teste funciona como um conector, mas só lê
  const caminho = new URL(r.enderecoTeste).pathname;
  const rpc = async (method, params) => (await (await fetch(url + caminho, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
  assert.equal((await rpc('tools/list')).tools.length, 7);
  const grava = await rpc('tools/call', { name: 'confirmar_checkin', arguments: { texto: 'x' } });
  assert.equal(grava.isError, true, 'endereço de teste não grava');

  // Participante entra sem IA e declara depois
  const code = so.mesas.ops.code;
  const c = client(url); let sm; c.on('state', s => { sm = s; }); t.after(() => c.close());
  await emit(c, 'hello', { code });
  assert.ok((await emit(c, 'mesa:checkin-pessoa', { consent: true, nome: 'Rui Prado', contato: 'rui@x.com', papeis: ['lider'] })).ok);
  await wait(250);
  assert.equal(sm.mesa.conexao, null, 'sem IA, sem endereços');
  const outra = client(url); t.after(() => outra.close());
  await emit(outra, 'hello', { code });
  assert.ok((await emit(outra, 'mesa:checkin-pessoa', { consent: true, nome: 'Lia Mota', contato: 'lia@x.com', papeis: ['auditor'], ia: 'Claude', funcao: 'analista' })).ok);
  const ocupada = await emit(c, 'mesa:declarar-ia', { ia: 'ChatGPT', funcao: 'analista' });
  assert.equal(ocupada.ok, false); assert.match(ocupada.erro, /Analista já é exercida por Claude/);
  const r2 = await emit(c, 'mesa:declarar-ia', { ia: 'ChatGPT', funcao: 'redatora' });
  assert.ok(r2.ok, r2.erro);
  await wait(250);
  assert.equal(sm.mesa.eu.ia.nome, 'ChatGPT'); assert.equal(sm.mesa.eu.ia.confirmada, false);
  assert.ok(sm.mesa.eu.papeis.includes('piloto'));
  assert.ok(sm.mesa.conexao && sm.mesa.conexao.mcp.startsWith('/mcp/'), 'depois de declarar, recebe os endereços');
  // O mediador vê a IA e, quando ela conecta, por qual caminho
  const init = await (await fetch(url + sm.mesa.conexao.mcp, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) })).json();
  assert.equal(init.result.serverInfo.name, 'company-brain');
  await wait(250);
  const iaOps = so.ownerView.pessoas.ops.ias.find(x => x.nome === 'ChatGPT');
  assert.equal(iaOps.conexao, 'conector');
  assert.equal(so.ownerView.pessoas.ops.ias.find(x => x.nome === 'Claude').conexao, null);
  // Quem não está na sala não declara
  const intruso = client(url); t.after(() => intruso.close());
  await emit(intruso, 'hello', { code });
  assert.equal((await emit(intruso, 'mesa:declarar-ia', { ia: 'Grok', funcao: 'auditora' })).ok, false);
});
