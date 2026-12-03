const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-brains-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS;
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

test('fluxo completo com pasta local: códigos, play, cartas, registros, CEO, RAG e downloads', async (t) => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Teste' }) })).json();
  const owner = client(url); let st; owner.on('state', s => { st = s; });
  t.after(() => { owner.close(); io.close(); server.close(); });
  assert.equal((await emit(owner, 'hello', { roomId: room.id, ownerKey: 'errada' })).ok, false);
  assert.equal((await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey })).role, 'owner');
  assert.equal((await emit(owner, 'admin:start')).ok, false, 'não começa sem Company Brain');
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'brain' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  const root = path.join(BRAINS, 'brain');
  assert.ok(fs.existsSync(path.join(root, '00_Conhecimento', 'Manual_AfroConnect.md')));
  assert.match(fs.readFileSync(path.join(root, '00_Conhecimento', 'Manual_AfroConnect.md'), 'utf8'), /BAOBA-26/);
  await wait(300);
  const codes = Object.fromEntries(['com', 'ops', 'fin', 'cs'].map(k => [k, st.mesas[k].code]));
  assert.ok(Object.values(codes).every(c => /^[A-Z0-9]{6}$/.test(c)));

  const ops = client(url); let so; ops.on('state', s => { so = s; }); t.after(() => ops.close());
  const hi = await emit(ops, 'hello', { code: codes.ops.toLowerCase() });
  assert.equal(hi.area, 'ops');
  await wait(200);
  assert.equal(so.mesas.ops.code, undefined, 'mesa não vê códigos');

  assert.ok((await emit(owner, 'admin:start')).ok);
  for (let i = 0; i < 3; i++) await emit(owner, 'admin:next');
  await wait(300);
  assert.equal(st.stage.id, 'r1');
  assert.ok(fs.existsSync(path.join(root, '01_Comercial', 'Caixa de entrada', 'Carta A - E-mail do Instituto Horizonte.md')), 'carta A gravada na caixa de entrada');
  assert.deepEqual(so.mesa.cartas.map(c => c.id), ['BR1ops'], 'Operações recebe só o próprio briefing, não a Carta A');
  assert.ok(fs.existsSync(path.join(root, '02_Operacoes', 'Caixa de entrada', 'Briefing - Inventário e fornecedor.md')));

  fs.writeFileSync(path.join(root, '01_Comercial', 'R1 - Registro Comercial.md'), '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Horizonte;200;150;10;10;Proposta\n```\naprendizado: a chave liga as áreas');
  fs.writeFileSync(path.join(root, '02_Operacoes', 'R1 - Registro Operações.md'), '```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;100;1000;9;Viável;\n```');
  assert.ok((await emit(owner, 'admin:scan')).ok);
  await wait(300);
  assert.equal(st.kpis.pipeline, 27000);
  assert.equal(st.orders[0].margem.toFixed(4), '0.3111');
  assert.ok(st.checks.com.find(c => c.registro).ok);
  assert.equal(st.learnings[0].text, 'a chave liga as áreas');

  assert.ok((await emit(owner, 'admin:decisions', { rows: [{ pedido: 'PED-001', decisao: 'Aprovado', margem: '31,11' }] })).ok);
  assert.ok(fs.existsSync(path.join(root, '05_Diretoria', 'R1 - Registro CEO.md')));
  await wait(300);
  assert.equal(st.orders[0].decisao, 'Aprovado');
  assert.deepEqual(st.orders[0].alertas, []);

  await emit(owner, 'admin:next'); await emit(owner, 'admin:next'); await wait(300);
  assert.equal(st.stage.id, 'r2a');
  assert.ok(so.mesa.cartas.some(c => c.id === 'B'), 'Carta B chega para Operações');

  const ctx = await emit(ops, 'ctx'); assert.match(ctx.text, /PED-001;Horizonte;200/);
  const rag = await emit(ops, 'rag', { q: 'margem mínima desconto' }); assert.ok(rag.hits.length > 0); assert.match(rag.prompt, /TRECHOS RECUPERADOS/);

  assert.equal((await emit(ops, 'mesa:planB', { name: 'x', text: 'y' })).ok, false, 'Plano B desligado');
  await emit(owner, 'admin:planB', { on: true });
  assert.ok((await emit(ops, 'mesa:planB', { name: 'R2A - Registro Operações', text: '```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;130;1000;9;Viável;\n```' })).ok);
  await wait(300);
  assert.equal(st.orders[0].margem.toFixed(4), '0.2222');
  assert.ok(st.orders[0].alertas.includes('Aprovação feita com outro número: revisar'));

  const p1 = encodeURIComponent('02_Operacoes/R2A - Registro Operações.md');
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/download?k=${codes.ops}&path=${p1}`)).status, 200);
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/download?k=${codes.com}&path=${p1}`)).status, 404, 'outra mesa não baixa');
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/relatorio.csv?k=${codes.com}`)).status, 200);
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/relatorio.csv?k=XXXXXX`)).status, 403);
  assert.ok(st.snapshots.length >= 5);
});
