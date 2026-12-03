// Operação completa: quatro mesas conectadas, todas as etapas, rodadas extras e cockpit final.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-op-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS;
const C = require('../server/content');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

const AREAS = ['com', 'ops', 'fin', 'cs'];
const reg = (header, rows, ap) => `# Registro\n\`\`\`registro\n${header}\n${rows.join('\n')}\n\`\`\`\naprendizado: ${ap}\nfonte: Company Brain\n`;
const H = { com: C.AREAS.com.colunas.join(';'), ops: C.AREAS.ops.colunas.join(';'), fin: C.AREAS.fin.colunas.join(';'), cs: C.AREAS.cs.colunas.join(';') };

// Conteúdo dos registros de cada etapa (o resto dos arquivos é texto livre com aprendizado).
const REG = {
  r1: {
    com: ['PED-001;Instituto Horizonte;200;150;10;10;Proposta', 'PED-002;Loja Aroeira;40;150;2;9;Proposta', 'PED-003;Escola Ubuntu;60;150;5;10;Proposta', 'PED-004;Café Dendê;25;150;0;8;Proposta', 'PED-005;Studio Ori;50;150;3;10;Proposta', 'PED-006;Clínica Axé;30;150;0;7;Proposta'],
    ops: ['PED-001;120;80;100;1000;9;Viável;', 'PED-002;30;10;100;200;6;Viável;', 'PED-003;30;30;100;300;6;Viável;', 'PED-004;25;0;100;125;2;Viável;', 'PED-005;30;20;100;250;6;Viável;', 'PED-006;30;0;100;150;2;Viável;'],
    fin: ['PED-001;Recomendo;;', 'PED-002;Recomendo;;', 'PED-003;Recomendo;;', 'PED-004;Recomendo;;', 'PED-005;Recomendo;;', 'PED-006;Recomendo;;'],
    cs: ['PED-001;Boas-vindas;;;;Não', 'PED-002;Boas-vindas;;;;Não', 'PED-003;Boas-vindas;;;;Não', 'PED-004;Boas-vindas;;;;Não', 'PED-005;Boas-vindas;;;;Não', 'PED-006;Boas-vindas;;;;Não'],
  },
  r2a: { ops: ['PED-001;120;80;130;1000;9;Viável;'], fin: ['PED-001;Segurar;;'], cs: ['PED-001;Cliente avisado;;;;Sim'] },
  r2b: {
    com: ['PED-001;Instituto Horizonte;200;150;0;10;Em negociação', 'PED-002;;;;;;Aceito', 'PED-003;;;;;;Aceito', 'PED-004;;;;;;Aceito', 'PED-005;;;;;;Recusado', 'PED-006;;;;;;Em negociação'],
    fin: ['PED-001;Recomendo;;'], cs: ['PED-002;Confirmação enviada;;;;Não'],
  },
  r3: {
    ops: ['PED-001;;;;;;;21000', 'PED-002;;;;;;;3600', 'PED-003;;;;;;;5850', 'PED-004;;;;;;;2125'],
    cs: ['PED-001;Entregue;9;200;5;Não', 'PED-002;Entregue;6;40;5;Não', 'PED-003;Atraso;11;60;3;Não', 'PED-004;Entregue;2;25;4;Não'],
    fin: ['PED-001;;30000;11400', 'PED-002;;5880;1200', 'PED-003;;8550;3450', 'PED-004;;3750;125'],
  },
};

test('operação completa: todas as mesas agem em todas as etapas, rodadas extras e cockpit', async (t) => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Operação' }) })).json();
  const owner = client(url); let st; owner.on('state', s => { st = s; });
  const mesas = {}; const ms = {};
  t.after(() => { owner.close(); Object.values(mesas).forEach(m => m.close()); io.close(); server.close(); });
  await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey });
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'op' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  const root = path.join(BRAINS, 'op');
  await wait(250);
  assert.ok(fs.existsSync(path.join(root, '04_PosVendas', '_Kit_Mesa4.md')), 'pasta do Pós-Vendas criada');
  assert.equal(st.areas.cs.nome, 'Pós-Vendas');
  assert.match(fs.readFileSync(path.join(root, '00_Conhecimento', 'Manual_AfroConnect.md'), 'utf8'), /Pós-Vendas/);

  // Rodada extra só depois do play
  assert.equal((await emit(owner, 'admin:extra', { modelo: 'pergunta', quando: 'agora' })).ok, false);

  for (const k of AREAS) { mesas[k] = client(url); mesas[k].on('state', s => { ms[k] = s; }); assert.equal((await emit(mesas[k], 'hello', { code: st.mesas[k].code })).area, k); }
  assert.ok((await emit(owner, 'admin:start')).ok);
  await wait(250);

  const write = (k, name, text) => fs.writeFileSync(path.join(root, C.AREAS[k].pasta, name), text);
  const scan = async () => { assert.ok((await emit(owner, 'admin:scan')).ok); await wait(250); };
  const decide = async (rows) => { assert.ok((await emit(owner, 'admin:decisions', { rows })).ok); await wait(250); };
  const ap = (k, stId) => `aprendizado: ${C.AREAS[k].nome} em ${stId}: a fonte única evitou retrabalho`;

  // Percorre as etapas-base; em cada uma, toda mesa tem instrução e arquivo esperado, e entrega tudo.
  const visited = [];
  let extrasLancadas = 0;
  while (st.game.status !== 'ended') {
    const stage = st.stage; visited.push(stage.id);
    for (const k of AREAS) {
      const ins = ms[k].mesa.instr;
      assert.ok(ins.passos.length >= 2, `${stage.id}/${k}: passos`);
      assert.ok(ins.prompts.length >= 1, `${stage.id}/${k}: prompt`);
      assert.ok(ins.salvar.length >= 1, `${stage.id}/${k}: arquivo esperado no Company Brain`);
      for (const sv of ins.salvar) {
        const id = stage.extra ? 'extra' : stage.id;
        const rows = sv.registro ? (stage.extra ? (k === 'com' ? ['PED-007;Feira Kalunga;30;150;5;6;Proposta'] : k === 'ops' ? ['PED-007;30;0;100;150;2;Viável;'] : k === 'fin' ? ['PED-007;Recomendo;;'] : ['PED-007;Ficha criada;;;;Não'])
          : /final/i.test(sv.nome) ? ['PED-001;Instituto Horizonte;200;150;0;10;Aceito'] : (REG[id] && REG[id][k]) || []) : null;
        write(k, sv.nome, rows ? reg(H[k], rows, `${C.AREAS[k].nome} registrou com a chave do pedido`) : `# ${sv.nome}\nConteúdo produzido pela IA da mesa.\n${ap(k, id)}\nfonte: Company Brain\n`);
      }
    }
    await scan();
    for (const k of AREAS) assert.ok(st.checks[k].every(c => c.ok), `${stage.id}/${k}: todas as entregas encontradas`);
    // Cartas e briefings no lugar certo
    if (stage.id === 'r1') {
      assert.deepEqual(ms.com.mesa.cartas.map(c => c.id), ['A']);
      assert.deepEqual(ms.ops.mesa.cartas.map(c => c.id), ['BR1ops']);
      assert.deepEqual(ms.fin.mesa.cartas.map(c => c.id), ['BR1fin']);
      assert.deepEqual(ms.cs.mesa.cartas.map(c => c.id), ['BR1pv']);
      assert.ok(fs.existsSync(path.join(root, '04_PosVendas', 'Caixa de entrada', 'Briefing - Histórico do Instituto Horizonte.md')));
    }
    if (stage.id === 'r1ceo') {
      assert.equal(st.orders.find(o => o.pedido === 'PED-001').margem.toFixed(4), '0.3111');
      await decide(['PED-001', 'PED-002', 'PED-003', 'PED-004', 'PED-005', 'PED-006'].map(p => ({ pedido: p, decisao: 'Aprovado', margem: p === 'PED-001' ? '31,11' : '' })));
    }
    if (stage.id === 'r2a') {
      assert.ok(ms.ops.mesa.cartas.some(c => c.id === 'B'));
      assert.ok(!ms.fin.mesa.cartas.some(c => c.id === 'B'), 'Carta B é só de Operações');
      assert.ok(ms.com.mesa.cartas.some(c => c.id === 'BR2com') && ms.cs.mesa.cartas.some(c => c.id === 'BR2pv'));
      const o1 = st.orders.find(o => o.pedido === 'PED-001');
      assert.equal(o1.margem.toFixed(4), '0.2222');
      assert.ok(o1.alertas.includes('Aprovação feita com outro número: revisar'));
      await decide([{ pedido: 'PED-001', decisao: 'Revisar', margem: '' }]);
      // Rodada extra na fila: entra depois desta etapa
      const r = await emit(owner, 'admin:extra', { titulo: 'Pergunta do CEO', geral: 'Qual é o maior risco do PED-001?', todas: 'Responda citando a fonte.', alvos: ['fin', 'cs'], min: 3, quando: 'fila' });
      assert.ok(r.ok); extrasLancadas++;
      await wait(250);
      assert.equal(st.stages[st.game.stageIndex + 1].id, 'ex1', 'extra entra logo depois da etapa atual');
    }
    if (stage.id === 'ex1') {
      assert.deepEqual(stage.extra.alvos, ['fin', 'cs']);
      assert.match(ms.com.mesa.instr.passos[1], /Apoie a rodada/, 'mesa fora do alvo apoia');
      assert.equal(ms.com.mesa.instr.salvar[0].nome, 'EX1 - Apoio - Comercial.md');
      assert.equal(ms.fin.mesa.instr.salvar[0].nome, 'EX1 - Pergunta do CEO - Financeiro.md');
      assert.ok(fs.existsSync(path.join(root, '01_Comercial', 'Caixa de entrada', 'EX1 - Pergunta do CEO.md')));
    }
    if (stage.id === 'r2b') {
      await decide([{ pedido: 'PED-001', decisao: 'Aprovado', margem: '30' }]);
      // Rodada extra imediata com modelo e registro de pedidos
      const r = await emit(owner, 'admin:extra', { modelo: 'pedido-urgente', quando: 'agora' });
      assert.ok(r.ok); extrasLancadas++;
      await wait(250);
      assert.equal(st.stage.id, 'ex2', 'lançar agora muda todas as telas');
      continue; // as entregas da extra são feitas na próxima volta do laço
    }
    if (stage.id === 'ex2') {
      assert.ok(ms.ops.mesa.instr.salvar.some(s => s.registro), 'extra com registro');
      const p7 = st.orders.find(o => o.pedido === 'PED-007');
      assert.ok(p7 && p7.receita === 4275 && p7.custo === 2550, 'PED-007 entrou pelo registro da rodada extra');
    }
    assert.ok((await emit(owner, 'admin:next')).ok);
    await wait(250);
  }

  assert.equal(extrasLancadas, 2);
  assert.deepEqual(visited, ['abertura', 'prova1', 'conexao', 'r1', 'r1ceo', 'r2a', 'ex1', 'r2b', 'ex2', 'r3', 'pitch', 'cockpit']);
  // Etapa r2b não registrou entregas da extra 2; a volta seguinte registrou. Todas as etapas ficaram completas:
  for (const [sid, porArea] of Object.entries(st.allChecks)) for (const k of AREAS) assert.ok(porArea[k].every(c => c.ok), `${sid}/${k} completo no fim`);

  const k = st.kpis;
  assert.equal(k.carteira, 48180);
  assert.equal(k.resultado, 15605);
  assert.equal(k.caixa, 32005);
  assert.equal(k.conversao, 0.8);
  assert.equal(k.pontualidade, 0.75);
  assert.equal(k.satisfacao, 4.25);
  assert.equal(k.pipeline, 4500 + 4275, 'propostas em aberto incluem o PED-007 da rodada extra');
  assert.equal(st.orders.find(o => o.pedido === 'PED-001').decisao, 'Aprovado');

  // Aprendizados ligados à etapa certa, incluindo as rodadas extras
  const porEtapa = new Set(st.learnings.map(l => l.stage));
  for (const sid of visited) assert.ok(porEtapa.has(sid), `aprendizado registrado em ${sid}`);
  assert.ok(st.snapshots.length >= visited.length, 'uma foto por etapa');
  assert.ok(st.timeline.some(e => /Rodada extra 2 lançada agora/.test(e.text)));
});
