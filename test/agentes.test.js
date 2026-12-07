// Agentes de IA nas mesas sem pessoas: partida só com agentes, partida mista, troca de operador, fonte ausente e pausa.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-ag-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS; process.env.AGENT_STEP_MS = '15';
const C = require('../server/content');
const store = require('../server/store');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

let url;
test.before(async () => { await new Promise(r => server.listen(0, r)); url = `http://localhost:${server.address().port}`; });
test.after(() => { io.close(); server.close(); });

async function until(fn, ms = 8000, msg = 'condição') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(25); }
  throw new Error(`tempo esgotado esperando: ${msg}`);
}
async function sala(name, body) {
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, ...body }) })).json();
  const owner = client(url); let st; owner.on('state', s => { st = s; });
  await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey });
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: name } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  return { room, owner, r: store.rooms.get(room.id), root: path.join(BRAINS, name), state: () => st };
}
const sid_ = r => { const st = require('../server/game').stage(r); return st ? st.id : null; };
const agentesProntos = (r, ks) => () => { const st = sid_(r); return ks.every(k => r.agentDone && r.agentDone[st] && r.agentDone[st][k]); };

test('partida só com agentes: todas as etapas, telão e Grafo, com os números do jogo', async () => {
  const { room, owner, r, root, state } = await sala('so-agentes', { areas: [] });
  assert.deepEqual(C.AREA_KEYS.map(k => [r.mesas[k].active, r.mesas[k].agente]), C.AREA_KEYS.map(() => [true, true]), 'sem pessoas, as quatro mesas viram agentes');
  const telao = client(url); let tl; telao.on('state', s => { tl = s; });
  await emit(telao, 'hello', { code: r.telaoCode });
  assert.ok((await emit(owner, 'admin:start')).ok);
  const visitados = [];
  while (r.game.status !== 'ended') {
    const sid = sid_(r); visitados.push(sid);
    await until(agentesProntos(r, C.AREA_KEYS), 8000, `agentes em ${sid}`);
    await game().scan(r, true); await wait(200);
    for (const k of C.AREA_KEYS) assert.ok(state().checks[k].every(c => c.ok), `${sid}/${k}: o agente entregou tudo`);
    for (const k of C.AREA_KEYS) assert.ok(state().decididas[k], `${sid}/${k}: o agente decidiu`);
    assert.ok(tl.agentes.com.atividade.length >= 3, 'o telão recebe a atividade dos agentes');
    if (sid === 'r1') assert.match(tl.agentes.ops.atividade.map(a => a.text).join(' '), /leu a carta "Estoque e fornecedor"/);
    if (sid === 'r2') {
      assert.match(tl.agentes.ops.atividade.map(a => a.text).join(' '), /2 de 3 fonte|3 de 3 fonte/);
      const o1 = state().orders.find(o => o.pedido === 'PED-001');
      assert.equal(o1.margem.toFixed(4), '0.2222', 'o agente de Operações registrou o reajuste');
      assert.ok(o1.alertas.includes('Parecer feito com outro número: revisar'), 'o agente do Financeiro usou o custo do início da rodada');
    }
    if (sid === 'ceo') assert.ok((await emit(owner, 'admin:decisions', { rows: [{ pedido: 'PED-001', decisao: 'Revisar', margem: '22,22' }, ...['PED-002', 'PED-003', 'PED-004'].map(p => ({ pedido: p, decisao: 'Aprovado', margem: '' }))] })).ok);
    if (sid === 'r3') {
      const o1 = state().orders.find(o => o.pedido === 'PED-001');
      assert.equal(o1.margem.toFixed(4), '0.3000', 'o agente Comercial revisou o contrato lendo o registro de Operações');
      assert.ok((await emit(owner, 'admin:decisions', { rows: [{ pedido: 'PED-001', decisao: 'Aprovado', margem: '30' }] })).ok);
    }
    assert.deepEqual(r.derived.parseErrors, [], `${sid}: os registros dos agentes são lidos sem erro`);
    assert.ok((await emit(owner, 'admin:next')).ok);
    await wait(60);
  }
  assert.deepEqual(visitados, C.STAGES.map(s => s.id));
  await wait(250);
  const k = state().kpis;
  assert.deepEqual([k.carteira, k.resultado, k.caixa, k.conversao, k.pontualidade, k.satisfacao, k.pipeline], [48180, 15605, 32005, 0.8, 0.75, 4.25, 4500]);
  assert.equal(state().decisoesMesas.length, C.STAGES.length * 4);
  assert.ok(state().decisoesMesas.every(d => d.agente), 'decisões marcadas como do agente');
  // Artefatos: no Company Brain, marcados como do agente e prontos para o Grafo
  const reg = fs.readFileSync(path.join(root, '02_Operacoes', 'R2 - Registro Operações.md'), 'utf8');
  assert.match(reg, /autor: agente IA da Mesa 2 Operações/);
  assert.match(reg, /PED-001;120;80;130;1000;9;Viável;/);
  const agFiles = state().files.filter(f => f.agente);
  assert.ok(agFiles.length >= 60, `arquivos dos agentes no Grafo: ${agFiles.length}`);
  assert.ok(state().timeline.some(e => e.type === 'agente'));
  // O telão só recebe os arquivos quando o mediador manda o Grafo para lá
  assert.ok(tl.files.every(f => ['conhecimento', 'raiz'].includes(f.area)));
  assert.ok((await emit(owner, 'admin:telaoGrafo', { on: true })).ok); await wait(250);
  assert.ok(tl.game.telaoGrafo && tl.files.filter(f => f.agente).length >= 60);
  telao.close(); owner.close();
});

test('partida mista: os agentes trabalham com o que a mesa humana salvou e com fonte ausente', async () => {
  const { owner, r, root, state } = await sala('mista', { areas: ['com'] });
  assert.deepEqual(C.AREA_KEYS.map(k => r.mesas[k].agente), [false, true, true, true]);
  assert.ok((await emit(owner, 'admin:start')).ok);
  for (let i = 0; i < 2; i++) { await until(agentesProntos(r, ['ops', 'fin', 'cs'])); await emit(owner, 'admin:next'); }
  // R1: o Comercial humano registra só 2 propostas, com outros números
  await until(agentesProntos(r, ['ops', 'fin', 'cs']));
  fs.writeFileSync(path.join(root, '01_Comercial', 'R1 - Registro Comercial.md'), '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Instituto Horizonte;200;150;5;10;Proposta\nPED-002;Feira Livre;80;150;0;10;Proposta\n```');
  await emit(owner, 'admin:scan'); await emit(owner, 'admin:next');
  await until(agentesProntos(r, ['ops', 'fin', 'cs']));
  const ops = fs.readFileSync(path.join(root, '02_Operacoes', 'R2 - Registro Operações.md'), 'utf8');
  assert.match(ops, /PED-001;120;80;130;1000;9;Viável;\nPED-002;30;50;100;400;6;Viável;\n```/, 'Operações planejou exatamente as propostas do humano');
  const fin = fs.readFileSync(path.join(root, '03_Financeiro', 'R2 - Registro Financeiro.md'), 'utf8');
  assert.match(fin, /PED-001;Recomendo;;\nPED-002;Recomendo;;/);
  const pv = fs.readFileSync(path.join(root, '04_PosVendas', 'R2 - Onboarding Instituto Horizonte.md'), 'utf8');
  assert.match(pv, /autor: agente IA/);
  // Fonte ausente não trava: Operações sem o plano de capacidade? Foi salvo pelo agente na R1, então tudo existe
  assert.ok(state().mesa === undefined);
  owner.close();
});

test('fonte ausente: o agente segue com a regra do Manual e registra a lacuna', async () => {
  const { owner, r, root } = await sala('ausente', { areas: ['com'] });
  // O Comercial tem gente e aparelho conectado, mas não salva nada: a fonte do Comercial fica ausente.
  const com = client(url); assert.equal((await emit(com, 'hello', { code: r.mesas.com.code })).area, 'com');
  assert.ok((await emit(owner, 'admin:start')).ok);
  for (let i = 0; i < 3; i++) { await until(agentesProntos(r, ['ops', 'fin', 'cs'])); await emit(owner, 'admin:next'); }
  await until(agentesProntos(r, ['ops', 'fin', 'cs']));
  const atividade = r.agentes.ops.atividade.map(a => a.text).join(' ');
  assert.match(atividade, /Fonte ausente: R1 - Registro Comercial\.md; segue com a regra do Manual/);
  assert.match(fs.readFileSync(path.join(root, '02_Operacoes', 'R2 - Plano de produção.md'), 'utf8'), /Fonte ausente: R1 - Registro Comercial/);
  assert.ok(fs.existsSync(path.join(root, '02_Operacoes', 'R2 - Registro Operações.md')), 'o registro existe, mesmo vazio');
  com.close();
  owner.close();
});

test('o mediador troca pessoas e agente no meio da etapa; a pausa segura os agentes', async () => {
  const { owner, r, root } = await sala('troca', { areas: ['com', 'ops', 'fin', 'cs'] });
  assert.ok(C.AREA_KEYS.every(k => !r.mesas[k].agente));
  // Mesas com pessoas e aparelho conectado: nem o agente nem os dados sintéticos automáticos escrevem por elas.
  const aparelhos = [];
  for (const k of C.AREA_KEYS) { const c = client(url); aparelhos.push(c); assert.equal((await emit(c, 'hello', { code: r.mesas[k].code })).area, k); }
  assert.ok((await emit(owner, 'admin:start')).ok);
  await wait(150);
  assert.ok(!fs.existsSync(path.join(root, '04_PosVendas', '00 - Mapa da área.md')), 'sem agente, ninguém escreve pela mesa');
  assert.ok((await emit(owner, 'admin:operador', { area: 'cs', agente: true })).ok);
  await until(agentesProntos(r, ['cs']));
  assert.ok(fs.existsSync(path.join(root, '04_PosVendas', '00 - Mapa da área.md')), 'o agente assume a etapa atual');
  // Pausa: o agente não avança enquanto o jogo está pausado
  await emit(owner, 'admin:next');
  await emit(owner, 'admin:pause');
  await wait(250);
  assert.ok(!fs.existsSync(path.join(root, '04_PosVendas', '00 - Prova 1.md')), 'pausado, o agente espera');
  await emit(owner, 'admin:resume');
  await until(agentesProntos(r, ['cs']));
  assert.ok(fs.existsSync(path.join(root, '04_PosVendas', '00 - Prova 1.md')));
  // Devolver a mesa às pessoas interrompe o agente
  await emit(owner, 'admin:next'); await wait(5);
  assert.ok((await emit(owner, 'admin:operador', { area: 'cs', agente: false })).ok);
  await wait(300);
  assert.ok(!fs.readdirSync(path.join(root, '04_PosVendas')).some(n => /^R1\b/.test(n)), 'a mesa voltou para as pessoas');
  assert.equal(r.agentes.cs.estado, 'parado');
  aparelhos.forEach(c => c.close());
  owner.close();
});

function game() { return require('../server/game'); }

test('com IA configurada, o agente pede o texto dos documentos à IA; os registros continuam calculados', async () => {
  const http = require('http');
  const pedidos = [];
  const mock = http.createServer((req, res) => {
    let b = ''; req.on('data', c => { b += c; }); req.on('end', () => {
      pedidos.push(JSON.parse(b));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: 'Texto escrito pela IA do agente com dados sintéticos — coerentes com as fontes.\naprendizado: a IA escreveu a partir do contexto do Company Brain\nfonte: Manual' } }] }));
    });
  });
  await new Promise(r => mock.listen(0, r));
  Object.assign(process.env, { LLM_PROVIDER: 'openai', LLM_API_KEY: 'teste', LLM_MODEL: 'mock', LLM_BASE_URL: `http://localhost:${mock.address().port}/v1` });
  try {
    const { owner, r, root } = await sala('com-ia', { areas: [] });
    assert.ok((await emit(owner, 'admin:start')).ok);
    for (let i = 0; i < 3; i++) { await until(agentesProntos(r, C.AREA_KEYS)); if (i < 2) await emit(owner, 'admin:next'); }
    const mapa = fs.readFileSync(path.join(root, '01_Comercial', '00 - Mapa da área.md'), 'utf8');
    assert.match(mapa, /autor: agente IA da Mesa 1 Comercial \(IA openai · mock · dados sintéticos\)/);
    assert.match(mapa, /Texto escrito pela IA do agente/);
    assert.doesNotMatch(mapa, /—/, 'o travessão longo da IA é trocado');
    const reg = fs.readFileSync(path.join(root, '01_Comercial', 'R1 - Registro Comercial.md'), 'utf8');
    assert.match(reg, /gerador sintético/, 'o registro de pedidos não vem da IA');
    assert.match(reg, /PED-001;Instituto Horizonte \(educação\);200;150;10;10;Proposta/);
    assert.ok(pedidos.length >= 8 && pedidos.every(p => p.model === 'mock'));
    const doAgente = pedidos.filter(p => p.messages.some(m => /CONTEXTO DO COMPANY BRAIN/.test(m.content)));
    assert.ok(doAgente.length >= 8, 'os pedidos do agente levam o contexto do Company Brain');
    assert.match(doAgente[0].messages[0].content, /agente de IA que opera uma mesa/);
    assert.ok(Object.values(r.agentFiles).some(f => f.ia));
    owner.close();
  } finally {
    ['LLM_PROVIDER', 'LLM_API_KEY', 'LLM_MODEL', 'LLM_BASE_URL'].forEach(k => delete process.env[k]);
    mock.close();
  }
});
