const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-synth-'));
process.env.PERSIST = 'false';
process.env.LOCAL_BRAINS_DIR = BRAINS;

const C = require('../server/content');
const synthetic = require('../server/synthetic');
const store = require('../server/store');
const game = require('../server/game');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

test('isSyntheticMesa identifica mesas desmarcadas e mesas sem aparelho conectado', () => {
  // Com a opção de agentes desligada, as mesas desmarcadas recebem os dados sintéticos automáticos.
  const room = store.createRoom({ name: 'Teste Sintético', areas: ['com', 'ops'], agentes: false });
  room._presence = { com: 1, ops: 0 };

  assert.equal(synthetic.isSyntheticMesa(room, 'com'), false);
  assert.equal(synthetic.syntheticReason(room, 'com'), null);

  assert.equal(synthetic.isSyntheticMesa(room, 'ops'), true);
  assert.equal(synthetic.syntheticReason(room, 'ops'), 'sem_aparelho');

  assert.equal(synthetic.isSyntheticMesa(room, 'fin'), true);
  assert.equal(synthetic.syntheticReason(room, 'fin'), 'desmarcada');

  assert.equal(synthetic.isSyntheticMesa(room, 'cs'), true);
  assert.equal(synthetic.syntheticReason(room, 'cs'), 'desmarcada');
});

test('mesa com agente de IA: dados sintéticos pelo agente, sem o gerador automático atropelar no início da etapa', async () => {
  const room = store.createRoom({ name: 'Com agentes', areas: ['com'] });
  room._presence = { com: 1 };
  assert.equal(synthetic.syntheticReason(room, 'fin'), 'agente');
  assert.equal(synthetic.isSyntheticMesa(room, 'fin'), true);
  await game.connectStorage(room, { provider: 'local', config: { folder: 'synth-agentes' } });
  await game.seed(room);
  const r = await game.generateSyntheticForStage(room, { stage: C.STAGES[0] });
  assert.deepEqual(r.areas, [], 'no início da etapa, quem escreve pela mesa é o agente');
  const fim = await game.generateSyntheticForStage(room, { stage: C.STAGES[0], final: true });
  assert.deepEqual(fim.areas.sort(), ['cs', 'fin', 'ops'], 'no fim da etapa, o que o agente não entregou é completado');
  assert.ok(game.publicState(room, 'owner').files.filter(f => f.agente && f.sintetico).length >= 3, 'os arquivos sintéticos aparecem marcados no Grafo');
});

test('geração sintética cobre todas as 10 etapas oficiais com entregas válidas, zero erros de parse e KPIs completos', async () => {
  const room = store.createRoom({ name: 'Simulação Completa', areas: [], agentes: false });
  await game.connectStorage(room, { provider: 'local', config: { folder: 'synth-all' } });
  await game.seed(room);
  await game.start(room);

  for (let i = 0; i < C.STAGES.length; i++) {
    const st = game.stage(room);
    assert.ok(st, `etapa ${i} ativa`);
    for (const k of C.AREA_KEYS) {
      const ck = room.derived.checks[st.id][k];
      assert.ok(ck.length >= 1 && ck.every(c => c.ok), `${st.id}/${k}: todas as entregas sintéticas encontradas`);
    }
    assert.equal(room.derived.parseErrors.length, 0, `${st.id}: zero erros de parse nos registros sintéticos`);
    if (st.id === 'ceo') {
      await game.recordDecisions(room, [
        { pedido: 'PED-001', decisao: 'Revisar', margem: '22.22' },
        { pedido: 'PED-002', decisao: 'Aprovado', margem: '35.00' },
        { pedido: 'PED-003', decisao: 'Aprovado', margem: '31.58' },
        { pedido: 'PED-004', decisao: 'Aprovado', margem: '43.33' },
      ]);
    }
    if (st.id === 'r3') {
      await game.recordDecisions(room, [
        { pedido: 'PED-001', decisao: 'Aprovado', margem: '30.00' },
      ]);
    }
    if (i < C.STAGES.length - 1) await game.next(room);
  }

  const kpis = room.derived.kpis;
  assert.ok(kpis.receitaRealizada > 0, 'receita realizada apurada');
  assert.ok(kpis.pontualidade !== null && kpis.pontualidade > 0, 'pontualidade apurada');
  assert.ok(kpis.satisfacao !== null && kpis.satisfacao > 0, 'satisfação apurada');
  assert.ok(kpis.caixa > 0, 'caixa líquido apurado');
  assert.ok(room.derived.learnings.length >= 12, 'aprendizados sintéticos extraídos');
});

test('integração Socket.IO: mesa conectada permanece humana enquanto desmarcadas e sem aparelho geram dados sintéticos', async (t) => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;

  // Apenas com e ops marcadas; fin e cs desmarcadas
  const created = await (await fetch(url + '/api/rooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Híbrida', areas: ['com', 'ops'], agentes: false }),
  })).json();

  const owner = client(url);
  let st = null;
  owner.on('state', s => { st = s; });
  const com = client(url);
  t.after(() => { owner.close(); com.close(); io.close(); server.close(); });

  await emit(owner, 'hello', { roomId: created.id, ownerKey: created.ownerKey });
  await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'hibrida' } });
  await emit(owner, 'admin:seed');
  await wait(200);

  // Apenas Comercial conecta aparelho; Operações fica marcada porém sem aparelho conectado
  assert.equal((await emit(com, 'hello', { code: st.mesas.com.code })).area, 'com');
  await wait(200);

  assert.equal(st.mesas.com.synthetic, false, 'Comercial conectada não é sintética');
  assert.equal(st.mesas.ops.synthetic, true, 'Operações sem aparelho é sintética');
  assert.equal(st.mesas.ops.syntheticReason, 'sem_aparelho');
  assert.equal(st.mesas.fin.synthetic, true, 'Financeiro desmarcado é sintético');
  assert.equal(st.mesas.fin.syntheticReason, 'desmarcada');
  assert.equal(st.mesas.cs.synthetic, true, 'Pós-Vendas desmarcado é sintético');

  // Inicia o jogo (etapa abertura)
  assert.ok((await emit(owner, 'admin:start')).ok);
  await wait(250);

  assert.equal(st.checks.com[0].ok, false, 'Comercial humana não teve arquivo sobrescrito/gerado automaticamente');
  assert.equal(st.checks.ops[0].ok, true, 'Operações sem aparelho recebeu 00 - Mapa da área.md sintético');
  assert.equal(st.checks.fin[0].ok, true, 'Financeiro desmarcado recebeu 00 - Mapa da área.md sintético');
  assert.equal(st.checks.cs[0].ok, true, 'Pós-Vendas desmarcado recebeu 00 - Mapa da área.md sintético');

  // Avança até R1: Comercial humana publica apenas PED-001; ops/fin/cs recebem R1 sintético
  await emit(owner, 'admin:next'); // prova1
  await emit(owner, 'admin:next'); // conexao
  await emit(owner, 'admin:next'); // r1
  await wait(300);

  assert.equal(st.stage.id, 'r1');
  assert.equal(st.checks.com.every(c => c.ok), false, 'Comercial humana aguarda publicação da mesa');
  assert.equal(st.checks.ops.every(c => c.ok), true, 'Operações recebeu plano e PC-001 sintéticos');
  assert.equal(st.checks.fin.every(c => c.ok), true, 'Financeiro recebeu balanço e projeção sintéticos');
  assert.equal(st.checks.cs.every(c => c.ok), true, 'Pós-Vendas recebeu playbook e ficha sintéticos');

  // Rodada extra também gera arquivos sintéticos para mesas sem aparelho/desmarcadas
  const exRes = await emit(owner, 'admin:extra', { modelo: 'pergunta', quando: 'agora' });
  assert.ok(exRes.ok);
  await wait(250);
  assert.equal(st.checks.com[0].ok, false, 'Comercial humana continua aguardando ação humana na extra');
  assert.equal(st.checks.ops[0].ok, true, 'Operações gerou resposta sintética na extra');
  assert.equal(st.checks.fin[0].ok, true, 'Financeiro gerou resposta sintética na extra');
  assert.equal(st.checks.cs[0].ok, true, 'Pós-Vendas gerou resposta sintética na extra');
});

test('proteção contra múltiplos cliques simultâneos em próxima etapa avança apenas 1 etapa por vez', async () => {
  const room = store.createRoom({ name: 'Teste Cliques Simultâneos', areas: [] });
  await game.connectStorage(room, { provider: 'local', config: { folder: 'synth-lock' } });
  await game.seed(room);
  await game.start(room);
  assert.equal(room.game.stageIndex, 0);

  const results = await Promise.all([
    game.next(room),
    game.next(room),
    game.next(room),
    game.next(room),
    game.next(room),
  ]);

  assert.equal(room.game.stageIndex, 1, 'múltiplos disparos simultâneos avançam exatamente 1 etapa');
  const ignoredCount = results.filter(r => r && r.ignored).length;
  assert.equal(ignoredCount, 4, 'os 4 disparos concorrentes extras são ignorados pelo lock');
});

