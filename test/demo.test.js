const test = require('node:test');
const assert = require('node:assert');

process.env.PERSIST = 'false';
const demo = require('../server/demo');
const { server } = require('../server/index');

test('modo demo percorre as 10 etapas com a curva real do PED-001 (31,11% → 22,22% → 30,00%)', () => {
  assert.equal(demo.TOTAL_STEPS, 10);

  const s0 = demo.getStep(0);
  assert.equal(s0.stage.id, 'abertura');
  assert.equal(s0.orders.length, 0);
  assert.equal(s0.kpis.margemAncora, null);

  const s1 = demo.getStep(1);
  assert.equal(s1.stage.id, 'prova1');
  assert.ok(s1.prova1Comparison && s1.prova1Comparison.comContexto.resposta.includes('31,11%'));

  const s3 = demo.getStep(3);
  assert.equal(s3.stage.id, 'r1');
  assert.equal(s3.orders.length, 6);
  const ped1R1 = s3.orders.find(o => o.pedido === 'PED-001');
  assert.equal(ped1R1.margem.toFixed(4), '0.3111');
  assert.equal(s3.botActions.length, 4);

  const s5 = demo.getStep(5);
  assert.equal(s5.stage.id, 'r2a');
  const ped1R2A = s5.orders.find(o => o.pedido === 'PED-001');
  assert.equal(ped1R2A.margem.toFixed(4), '0.2222');
  assert.ok(ped1R2A.alertas.some(a => /aprovação feita com outro número/i.test(a)));

  const s6 = demo.getStep(6);
  assert.equal(s6.stage.id, 'r2b');
  const ped1R2B = s6.orders.find(o => o.pedido === 'PED-001');
  assert.equal(ped1R2B.margem.toFixed(4), '0.3000');
  assert.equal(ped1R2B.decisao, 'Aprovado');
  assert.deepEqual(ped1R2B.alertas, []);

  const s7 = demo.getStep(7);
  assert.equal(s7.stage.id, 'r3');
  assert.equal(s7.kpis.receitaRealizada, 47400);
  assert.equal(s7.kpis.resultado, 13650);
  assert.equal(s7.kpis.caixa, 23250);
  assert.equal(s7.kpis.pontualidade, 0.75);
  assert.equal(s7.kpis.satisfacao, 4.25);

  const ragRes = demo.queryRag(9, 'Por que o caixa é maior que o resultado?');
  assert.ok(ragRes.hits.length > 0);
  assert.ok(ragRes.chunks > 0);
  assert.ok(ragRes.hits.some(h => /Fechamento/i.test(h.path)));
});

test('rotas HTTP de demo, RAG (GET/POST), firebase-config e vendor/firebase respondem corretamente', async (t) => {
  await new Promise(r => server.listen(0, r));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;

  const rStep = await fetch(`${url}/api/demo?step=5`);
  assert.equal(rStep.status, 200);
  const body = await rStep.json();
  assert.equal(body.stage.id, 'r2a');

  const rBad = await fetch(`${url}/api/demo?step=99`);
  assert.equal(rBad.status, 400);

  const rRag = await fetch(`${url}/api/demo/rag?step=9&q=margem+PED-001&llm=0`);
  assert.equal(rRag.status, 200);
  const ragJson = await rRag.json();
  assert.ok(ragJson.hits.length > 0);
  assert.ok(ragJson.chunks > 0);
  assert.equal(ragJson.answer, null);

  const rRagPost = await fetch(`${url}/api/demo/rag`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ step: 9, q: 'Por que o caixa é maior que o resultado?', llm: false }),
  });
  assert.equal(rRagPost.status, 200);
  const ragPostJson = await rRagPost.json();
  assert.ok(ragPostJson.hits.length > 0);
  assert.ok(ragPostJson.prompt.includes('TRECHOS RECUPERADOS'));

  const rCfg = await fetch(`${url}/api/firebase-config`);
  assert.equal(rCfg.status, 200);
  const cfg = await rCfg.json();
  assert.ok(cfg.projectId && cfg.firestoreDatabaseId);

  const rAuthJs = await fetch(`${url}/vendor/firebase/firebase-auth.js`);
  assert.equal(rAuthJs.status, 200);
  const authSrc = await rAuthJs.text();
  assert.ok(!authSrc.includes('https://www.gstatic.com/firebasejs/'));
  assert.ok(authSrc.includes('/vendor/firebase/firebase-app.js'));
});

test('módulo llm reconhece GEMINI_API_KEY com o modelo Gemini 4 Hydrogen e reporta erro claro sem chave', async () => {
  const llm = require('../server/llm');
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevProvider = process.env.LLM_PROVIDER;
  const prevModel = process.env.GEMINI_MODEL;
  try {
    delete process.env.GEMINI_API_KEY;
    delete process.env.LLM_PROVIDER;
    delete process.env.GEMINI_MODEL;
    assert.equal(llm.enabled(), false);
    assert.equal(llm.info(), null);
    await assert.rejects(() => llm.ask('Teste'), /GEMINI_API_KEY/);

    process.env.GEMINI_API_KEY = 'chave-teste-local';
    assert.equal(llm.enabled(), true);
    assert.equal(llm.info(), `Gemini · ${llm.DEFAULT_GEMINI_MODEL}`);
    assert.equal(llm.DEFAULT_GEMINI_MODEL, 'gemini-4-hydrogen');
  } finally {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevGemini;
    if (prevProvider === undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER = prevProvider;
    if (prevModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = prevModel;
  }
});
