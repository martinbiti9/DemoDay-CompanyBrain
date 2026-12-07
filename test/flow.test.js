const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-brains-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS;
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

test('fluxo completo com pasta local: códigos, play, cartas, decisão do time, contexto da rodada, CEO, RAG e downloads', async (t) => {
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
  const manual = fs.readFileSync(path.join(root, '00_Conhecimento', 'Manual_AfroConnect.md'), 'utf8');
  assert.match(manual, /BAOBA-26/);
  assert.match(manual, /Dentro de uma rodada, cada área trabalha sozinha/);
  await wait(300);
  const codes = Object.fromEntries(['com', 'ops', 'fin', 'cs'].map(k => [k, st.mesas[k].code]));
  assert.ok(Object.values(codes).every(c => /^[A-Z0-9]{6}$/.test(c)));

  const ops = client(url); let so; ops.on('state', s => { so = s; }); t.after(() => ops.close());
  const com = client(url); let sc; com.on('state', s => { sc = s; }); t.after(() => com.close());
  assert.equal((await emit(ops, 'hello', { code: codes.ops.toLowerCase() })).area, 'ops');
  assert.equal((await emit(com, 'hello', { code: codes.com })).area, 'com');
  await wait(200);
  assert.equal(so.mesas.ops.code, undefined, 'mesa não vê códigos');
  assert.equal(so.mesa.aiGuides.length, 5, 'mesa recebe guias de setup por IA');
  assert.equal(so.mesa.roles.length, 5, 'mesa recebe descrição dos 5 papéis');
  assert.ok(so.mesa.prova1 && so.mesa.install, 'mesa recebe prompts da Prova 1 e instalação');
  assert.match(so.mesa.prova1Action, /00 - Prova 1 Operações\.md/);
  assert.ok(so.mesa.prova1Challenge && so.mesa.prova1Quick.length === 2, 'mesa recebe desafio e prompts de aprofundamento da Prova 1');
  assert.match(so.mesa.install, /Localize sozinho a pasta raiz do Company Brain dentro do repositório GitHub/i);
  assert.match(so.mesa.install, /<RAIZ>\/00_Conhecimento\/Manual_AfroConnect\.md/);
  const C = require('../server/content');
  const ghPrompt = C.installPrompt(C.AREAS.com, { provider: 'github', config: { repo: 'acme/brain', branch: 'main', basePath: 'turma-1' } });
  assert.match(ghPrompt, /repositório acme\/brain, branch main, pasta raiz esperada: turma-1/);

  assert.ok((await emit(owner, 'admin:start')).ok);
  await emit(owner, 'admin:next'); // prova1 (Prova 1 e conexão da IA, com o check-in)
  await wait(250);
  assert.equal(st.stage.id, 'prova1');
  assert.ok(so.mesa.checkinPrompt && so.mesa.checkinFile === '00 - Check-in Mesa 2.md', 'mesa recebe prompt e nome do arquivo de check-in');
  assert.equal((await emit(ops, 'mesa:checkin', { text: 'curto' })).ok, false, 'rejeita check-in vazio/curto');
  assert.equal((await emit(ops, 'mesa:checkin', { text: so.mesa.checkinPrompt })).ok, false, 'rejeita quando mesa cola o prompt em vez da resposta da IA');
  const ckRes = await emit(ops, 'mesa:checkin', { text: '# Check-in Mesa 2 · Operações\nIA usada: Gemini\nCódigo do Manual: BAOBA-26\nPapéis: Ana, João\naprendizado: salvar na fonte única conecta todas as mesas' });
  assert.equal(ckRes.ok, true, 'mesa salva check-in direto mesmo com Plano B desligado');
  assert.equal(ckRes.found, true, 'check-in é detectado imediatamente');
  assert.ok(fs.existsSync(path.join(root, '02_Operacoes', '00 - Check-in Mesa 2.md')));
  fs.writeFileSync(path.join(root, '01_Comercial', '00 - Check in Mesa 1.md'), '# Check-in Mesa 1\nCódigo: BAOBA-26\naprendizado: nome com espaço também funciona');
  const scanRes = await emit(ops, 'mesa:scan');
  assert.equal(scanRes.ok, true);
  assert.equal(scanRes.checkinOk, true);
  await emit(owner, 'admin:scan');
  await wait(250);
  assert.equal(st.checks.ops.find(c => /check-in/i.test(c.nome)).ok, true, 'check-in de Operações encontrado');
  assert.equal(st.checks.com.find(c => /check-in/i.test(c.nome)).ok, true, 'check-in com espaço no nome também é encontrado');

  await emit(owner, 'admin:next'); // r1
  await wait(300);
  assert.equal(st.stage.id, 'r1');
  assert.ok(fs.existsSync(path.join(root, '01_Comercial', 'Caixa de entrada', 'Carta R1 - Um cliente grande na porta.md')));
  assert.deepEqual(so.mesa.cartas.map(c => c.id), ['R1ops'], 'Operações recebe só a própria carta');
  assert.deepEqual(sc.mesa.cartas.map(c => c.id), ['R1com']);
  assert.deepEqual(so.mesa.fontes, [], 'na Rodada 1 ninguém depende de outra mesa');

  // Decisão do time: registrada no jogo e no Company Brain
  assert.equal((await emit(owner, 'mesa:decisao', { texto: 'x' })).ok, false, 'só mesas registram decisão');
  assert.equal((await emit(ops, 'mesa:decisao', { opcao: 'Z) inventada' })).ok, false, 'opção precisa existir');
  const op = so.mesa.instr.decisao.opcoes[1];
  assert.ok((await emit(ops, 'mesa:decisao', { opcao: op, porque: 'cobre a previsão' })).ok);
  await wait(300);
  assert.equal(so.mesa.decisao.opcao, op);
  const decFile = path.join(root, '02_Operacoes', 'Decisões do time', '03 - Rodada 1 vender e preparar.md');
  assert.match(fs.readFileSync(decFile, 'utf8'), /Por quê: cobre a previsão/);
  assert.equal(st.decididas.ops, true); assert.equal(st.decididas.com, false);
  assert.equal(st.checks.ops.length, 2, 'o arquivo de decisão não conta como entrega');

  fs.writeFileSync(path.join(root, '01_Comercial', 'R1 - Registro Comercial.md'), '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Horizonte;200;150;10;10;Proposta\n```\naprendizado: a chave liga as áreas');
  fs.writeFileSync(path.join(root, '02_Operacoes', 'R1 - Pedido de compra PC-001.md'), '# PC-001\n140 kits a R$100, chegada no dia 4.\naprendizado: comprar antes da venda exige previsão');
  assert.ok((await emit(owner, 'admin:scan')).ok);
  await wait(300);
  assert.equal(st.kpis.pipeline, 27000);
  assert.ok(st.checks.com.find(c => c.registro).ok);
  assert.ok(st.learnings.some(l => l.text === 'salvar na fonte única conecta todas as mesas'), 'aprendizado do check-in extraído');
  assert.ok(st.learnings.some(l => l.text === 'a chave liga as áreas'), 'aprendizado da R1 extraído');

  // Rodada 2: Operações usa o que a Rodada 1 deixou; o que o Comercial salva agora não entra no contexto de Operações
  await emit(owner, 'admin:next'); await wait(300);
  assert.equal(st.stage.id, 'r2');
  assert.ok(so.mesa.cartas.some(c => c.id === 'R2ops'), 'carta do fornecedor chega para Operações');
  assert.deepEqual(so.mesa.fontes.map(f => [f.nome, f.ok]), [['R1 - Registro Comercial.md', true], ['R1 - Pedido de compra PC-001.md', true], ['R1 - Plano de capacidade.md', false]]);
  const com1 = sc.timeline.find(e => /entregue a uma das mesas/.test(e.text));
  assert.ok(com1, 'a carta silenciosa não aparece para as outras mesas durante a rodada');
  assert.ok(!sc.timeline.some(e => /fornecedor mudou/.test(e.text)));
  fs.writeFileSync(path.join(root, '01_Comercial', 'R2 - Registro Comercial.md'), '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;;;;;;Em negociação\n```');
  await emit(owner, 'admin:scan'); await wait(300);
  const ctx = await emit(ops, 'ctx');
  assert.match(ctx.text, /01_Comercial\/R1 - Registro Comercial\.md/);
  assert.match(ctx.text, /PED-001;Horizonte;200;150;10;10;Proposta/, 'a tabela de pedidos é a do início da rodada');
  assert.doesNotMatch(ctx.text, /R2 - Registro Comercial/, 'arquivo da mesma rodada não entra no contexto');
  assert.match(ctx.text, /R1 - Plano de capacidade\.md ---\n\(não encontrado/);
  const rag = await emit(ops, 'rag', { q: 'margem mínima desconto' }); assert.ok(rag.hits.length > 0); assert.match(rag.prompt, /TRECHOS RECUPERADOS/);

  assert.equal((await emit(ops, 'mesa:planB', { name: 'x', text: 'y' })).ok, false, 'Plano B desligado');
  await emit(owner, 'admin:planB', { on: true });
  assert.ok((await emit(ops, 'mesa:planB', { name: 'R2 - Registro Operações', text: '```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;130;1000;9;Viável;\n```' })).ok);
  fs.writeFileSync(path.join(root, '03_Financeiro', 'R2 - Registro Financeiro.md'), '```registro\npedido;parecer;recebido;pago\nPED-001;Recomendo;;\n```');
  await emit(owner, 'admin:scan'); await wait(300);
  assert.equal(st.orders[0].margem.toFixed(4), '0.2222');
  assert.ok(st.orders[0].alertas.includes('Parecer feito com outro número: revisar'), 'parecer feito com o custo antigo');

  // Checkpoint do CEO
  await emit(owner, 'admin:next'); await wait(300);
  assert.equal(st.stage.id, 'ceo');
  assert.ok((await emit(owner, 'admin:decisions', { rows: [{ pedido: 'PED-001', decisao: 'Revisar', margem: '22,22' }] })).ok);
  assert.ok(fs.existsSync(path.join(root, '05_Diretoria', 'R2 - Registro CEO.md')));
  await wait(300);
  assert.equal(st.orders[0].decisao, 'Revisar');

  // Rodada 3: a carta do fornecedor já pode aparecer para todos; a ata do CEO é fonte
  await emit(owner, 'admin:next'); await wait(300);
  assert.equal(st.stage.id, 'r3');
  assert.ok(sc.timeline.some(e => /fornecedor mudou/.test(e.text)), 'depois da rodada, a linha do tempo mostra a carta');
  assert.ok(sc.mesa.fontes.find(f => f.nome === 'Decisões do CEO').ok);
  assert.ok(sc.mesa.fontes.find(f => f.nome === 'R2 - Registro Operações.md').ok);

  const p1 = encodeURIComponent('02_Operacoes/R2 - Registro Operações.md');
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/download?k=${codes.ops}&path=${p1}`)).status, 200);
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/download?k=${codes.com}&path=${p1}`)).status, 404, 'outra mesa não baixa');
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/relatorio.csv?k=${codes.com}`)).status, 200);
  assert.equal((await fetch(`${url}/api/rooms/${room.id}/relatorio.csv?k=XXXXXX`)).status, 403);
  assert.ok(st.snapshots.length >= 6);
  assert.equal(st.decisoesMesas.length, 1, 'o mediador vê as decisões das mesas');
  assert.equal(sc.decisoesMesas.length, 0, 'durante o jogo, a mesa só vê as próprias decisões');
});
