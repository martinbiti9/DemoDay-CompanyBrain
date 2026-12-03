// Operação completa: quatro mesas, todas as etapas, decisões dos times, rodadas extras e cockpit final.
// Em cada rodada, cada mesa só usa a própria carta e o que existia no Company Brain quando a rodada começou.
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
const H = Object.fromEntries(AREAS.map(k => [k, C.AREAS[k].colunas.join(';')]));

const REG = {
  r1: { com: ['PED-001;Instituto Horizonte;200;150;10;10;Proposta', 'PED-002;Loja Aroeira;40;150;2;9;Proposta', 'PED-003;Escola Ubuntu;60;150;5;10;Proposta', 'PED-004;Café Dendê;25;150;0;8;Proposta', 'PED-005;Studio Ori;50;150;3;10;Proposta', 'PED-006;Clínica Axé;30;150;0;7;Proposta'] },
  r2: {
    com: ['PED-001;;;;;;Em negociação', 'PED-002;;;;;;Em negociação', 'PED-003;;;;;;Em negociação', 'PED-004;;;;;;Em negociação', 'PED-005;;;;;;Recusado', 'PED-006;;;;;;Em negociação'],
    ops: ['PED-001;120;80;130;1000;9;Viável;', 'PED-002;30;10;100;200;6;Viável;', 'PED-003;30;30;100;300;6;Viável;', 'PED-004;25;0;100;125;2;Viável;', 'PED-005;30;20;100;250;6;Viável;', 'PED-006;30;0;100;150;2;Viável;'],
    fin: [1, 2, 3, 4, 5, 6].map(i => `PED-00${i};Recomendo;;`),
    cs: ['PED-001;Kickoff do onboarding realizado;;;;Não'],
  },
  r3: {
    com: ['PED-001;Instituto Horizonte;200;150;0;10;Em negociação', 'PED-002;;;;;;Aceito', 'PED-003;;;;;;Aceito', 'PED-004;;;;;;Aceito'],
    ops: ['PED-001;;;;;9;Viável;'], fin: ['PED-001;Segurar;;'], cs: ['PED-004;Pedido de embalagem sem plástico registrado;;;;Não'],
  },
  r4: {
    com: ['PED-001;;;;;;Aceito'],
    ops: ['PED-001;;;;;;;21000', 'PED-002;;;;;;;3600', 'PED-003;;;;;;;5850', 'PED-004;;;;;;;2125'],
    fin: ['PED-001;Recomendo;30000;11400', 'PED-002;;5880;1200', 'PED-003;;8550;3450', 'PED-004;;3750;125'],
    cs: ['PED-001;Entregue;9;200;5;Não', 'PED-002;Entregue;6;40;5;Não', 'PED-003;Atraso;11;60;3;Não', 'PED-004;Entregue;2;25;4;Não'],
  },
  ex2: { com: ['PED-007;Feira Kalunga;30;150;5;6;Proposta'], ops: ['PED-007;30;0;100;150;2;Viável;'], fin: ['PED-007;Recomendo;;'], cs: ['PED-007;Ficha criada;;;;Não'] },
};
const RODADA_N = { r1: 1, r2: 2, r3: 3, r4: 4 };

test('operação completa: rodadas sem dependência interna, decisões dos times, rodadas extras e cockpit', async (t) => {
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
  assert.ok(fs.existsSync(path.join(root, '04_PosVendas', '_Kit_Mesa4.md')));
  assert.ok(fs.existsSync(path.join(root, '04_PosVendas', 'Decisões do time')));
  assert.equal(st.areas.cs.nome, 'Pós-Vendas');
  assert.equal((await emit(owner, 'admin:extra', { modelo: 'pergunta', quando: 'agora' })).ok, false, 'rodada extra só depois do play');

  for (const k of AREAS) { mesas[k] = client(url); mesas[k].on('state', s => { ms[k] = s; }); assert.equal((await emit(mesas[k], 'hello', { code: st.mesas[k].code })).area, k); }
  assert.ok((await emit(owner, 'admin:start')).ok);
  await wait(250);

  const write = (k, name, text) => fs.writeFileSync(path.join(root, C.AREAS[k].pasta, name), text);
  const scan = async () => { assert.ok((await emit(owner, 'admin:scan')).ok); await wait(250); };
  const decide = async (rows) => { assert.ok((await emit(owner, 'admin:decisions', { rows })).ok); await wait(250); };

  const visited = [];
  while (st.game.status !== 'ended') {
    const stage = st.stage; visited.push(stage.id);
    const n = RODADA_N[stage.id];
    // 1) No início da etapa: cada mesa já tem tudo de que precisa (carta, fontes de rodadas anteriores, pergunta do time).
    for (const k of AREAS) {
      const ins = ms[k].mesa.instr;
      assert.ok(ins.passos.length >= 2 && ins.prompts.length >= 1 && ins.salvar.length >= 1, `${stage.id}/${k}: ação`);
      assert.ok(ins.decisao && ins.decisao.pergunta, `${stage.id}/${k}: pergunta para o time`);
      if (n) {
        assert.equal(ms[k].mesa.cartas.filter(c => stage.id === 'r' + n && c.rodada === 'R' + n).length, 1, `${stage.id}/${k}: uma carta própria`);
        assert.ok(ins.decisao.opcoes.length >= 2, `${stage.id}/${k}: opções para decidir`);
        for (const f of ms[k].mesa.fontes) {
          assert.ok(f.ok, `${stage.id}/${k}: a fonte ${f.nome} já existia no início da rodada`);
          const m = f.nome.match(/^R(\d)/); if (m) assert.ok(Number(m[1]) < n, `${stage.id}/${k}: ${f.nome} é de rodada anterior`);
        }
        const ctx = await emit(mesas[k], 'ctx');
        for (const f of ms[k].mesa.fontes) for (const p of f.files) assert.ok(ctx.text.includes(p), `${stage.id}/${k}: contexto traz ${p}`);
      }
    }
    // 2) Cada time decide sozinho e registra no jogo; o Prompt 2 pede a decisão.
    for (const k of AREAS) {
      const d = ms[k].mesa.instr.decisao;
      const r = await emit(mesas[k], 'mesa:decisao', d.opcoes.length ? { opcao: d.opcoes[0], porque: 'teste' } : { texto: `resposta de ${k}` });
      assert.ok(r.ok, `${stage.id}/${k}: decisão registrada`);
      if (n) assert.ok(ms[k].mesa.instr.prompts.some(p => p.decisao && p.texto.includes(C.DEC_TAG)), `${stage.id}/${k}: Prompt 2 com a decisão`);
    }
    // 3) Cada mesa salva os próprios arquivos.
    const key = stage.id;
    for (const k of AREAS) {
      for (const sv of ms[k].mesa.instr.salvar) {
        const rows = sv.registro ? ((REG[key] && REG[key][k]) || []) : null;
        write(k, sv.nome, rows ? reg(H[k], rows, `${C.AREAS[k].nome} registrou com a chave do pedido`) : `# ${sv.nome}\nConteúdo produzido pela IA da mesa.\naprendizado: ${C.AREAS[k].nome} em ${stage.id} usou a fonte única\nfonte: Company Brain\n`);
      }
    }
    await scan();
    for (const k of AREAS) assert.ok(st.checks[k].every(c => c.ok), `${stage.id}/${k}: entregas encontradas`);
    for (const k of AREAS) assert.ok(st.decididas[k], `${stage.id}/${k}: decisão aparece no painel`);

    if (stage.id === 'r1') {
      assert.deepEqual(AREAS.map(k => ms[k].mesa.cartas.map(c => c.id)), [['R1com'], ['R1ops'], ['R1fin'], ['R1pv']]);
      assert.ok(fs.existsSync(path.join(root, '04_PosVendas', 'Caixa de entrada', 'Carta R1 - Histórico do cliente âncora.md')));
      assert.equal(st.kpis.pipeline, 56955, 'só o Comercial registrou pedidos nesta rodada');
    }
    if (stage.id === 'r2') {
      const o1 = st.orders.find(o => o.pedido === 'PED-001');
      assert.equal(o1.margem.toFixed(4), '0.2222');
      assert.ok(o1.alertas.includes('Parecer feito com outro número: revisar'));
      const r = await emit(owner, 'admin:extra', { titulo: 'Pergunta do CEO', geral: 'Qual é o maior risco do PED-001?', todas: 'Responda citando a fonte.', pergunta: 'Qual é o maior risco?', alvos: ['fin', 'cs'], min: 3, quando: 'fila' });
      assert.ok(r.ok); await wait(250);
      assert.equal(st.stages[st.game.stageIndex + 1].id, 'ex1');
    }
    if (stage.id === 'ex1') {
      assert.deepEqual(stage.extra.alvos, ['fin', 'cs']);
      assert.match(ms.com.mesa.instr.passos[1], /Avalie o impacto/);
      assert.doesNotMatch(ms.com.mesa.instr.prompts.map(p => p.texto).join('\n'), /Financeiro|Pós-Vendas/, 'quem está fora do alvo não depende do alvo');
      assert.equal(ms.com.mesa.instr.salvar[0].nome, 'EX1 - Impacto - Comercial.md');
      assert.equal(ms.fin.mesa.instr.salvar[0].nome, 'EX1 - Pergunta do CEO - Financeiro.md');
      assert.equal(ms.fin.mesa.instr.decisao.pergunta, 'Qual é o maior risco?');
      assert.ok(fs.existsSync(path.join(root, '01_Comercial', 'Caixa de entrada', 'EX1 - Pergunta do CEO.md')));
    }
    if (stage.id === 'ceo') {
      await decide([{ pedido: 'PED-001', decisao: 'Revisar', margem: '22,22' }, ...['PED-002', 'PED-003', 'PED-004'].map(p => ({ pedido: p, decisao: 'Aprovado', margem: '' }))]);
      assert.ok(fs.existsSync(path.join(root, '05_Diretoria', 'R2 - Registro CEO.md')));
    }
    if (stage.id === 'r3') {
      const o1 = st.orders.find(o => o.pedido === 'PED-001');
      assert.equal(o1.margem.toFixed(4), '0.3000');
      assert.equal(st.orders.find(o => o.pedido === 'PED-002').status, 'Aceito');
      await decide([{ pedido: 'PED-001', decisao: 'Aprovado', margem: '30' }]);
      assert.ok(fs.existsSync(path.join(root, '05_Diretoria', 'R3 - Registro CEO.md')));
      const r = await emit(owner, 'admin:extra', { modelo: 'pedido-urgente', quando: 'agora' });
      assert.ok(r.ok); await wait(250);
      assert.equal(st.stage.id, 'ex2', 'lançar agora muda todas as telas');
      continue;
    }
    if (stage.id === 'ex2') {
      assert.deepEqual(ms.ops.mesa.instr.decisao.opcoes, C.EXTRA_MODELOS.find(m => m.id === 'pedido-urgente').opcoes);
      const p7 = st.orders.find(o => o.pedido === 'PED-007');
      assert.ok(p7 && p7.receita === 4275 && p7.custo === 2550, 'PED-007 entrou pelos registros da rodada extra');
    }
    assert.ok((await emit(owner, 'admin:next')).ok);
    await wait(250);
  }

  assert.deepEqual(visited, ['abertura', 'prova1', 'conexao', 'r1', 'r2', 'ex1', 'ceo', 'r3', 'ex2', 'r4', 'pitch', 'cockpit']);
  for (const [sid, porArea] of Object.entries(st.allChecks)) for (const k of AREAS) assert.ok(porArea[k].every(c => c.ok), `${sid}/${k} completo no fim`);

  const k = st.kpis;
  assert.equal(k.carteira, 48180);
  assert.equal(k.resultado, 15605);
  assert.equal(k.caixa, 32005);
  assert.equal(k.conversao, 0.8);
  assert.equal(k.pontualidade, 0.75);
  assert.equal(k.satisfacao, 4.25);
  assert.equal(k.pipeline, 4500 + 4275);
  assert.equal(st.orders.find(o => o.pedido === 'PED-001').decisao, 'Aprovado');
  assert.deepEqual(st.orders.find(o => o.pedido === 'PED-001').alertas, []);

  // Decisões e aprendizados de todas as etapas chegam ao cockpit
  assert.equal(st.decisoesMesas.length, visited.length * 4);
  assert.equal(ms.cs.decisoesMesas.length, visited.length * 4, 'no fim, todas as mesas veem todas as decisões');
  assert.ok(fs.readdirSync(path.join(root, '03_Financeiro', 'Decisões do time')).length >= visited.length);
  const porEtapa = new Set(st.learnings.map(l => l.stage));
  for (const sid of visited) assert.ok(porEtapa.has(sid), `aprendizado registrado em ${sid}`);
  assert.ok(st.snapshots.length >= visited.length);
  assert.ok(st.timeline.some(e => /Rodada extra 2 lançada agora/.test(e.text)));
});
