// Chamadas de IA: modelo Gemini 4, perfil por função (nível de raciocínio e instrução própria) e o analista do
// "Pergunte ao Company Brain" com o dossiê completo da partida e a conversa anterior.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-ia-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS;

const llm = require('../server/llm');
const store = require('../server/store');
const game = require('../server/game');
const analista = require('../server/analista');
const infer = require('../server/infer');

// Intercepta as chamadas HTTP do SDK do Gemini: guarda o pedido e devolve uma resposta pronta.
function mockGemini(responder) {
  const chamadas = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    chamadas.push({ url: String(url), body });
    const r = responder(chamadas.length, body, String(url));
    if (r.status && r.status !== 200) return new Response(JSON.stringify(r.json), { status: r.status, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: r.text }] }, finishReason: 'STOP' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { chamadas, restaurar: () => { globalThis.fetch = orig; } };
}
const comChave = fn => async () => {
  const antes = { ...process.env };
  Object.assign(process.env, { GEMINI_API_KEY: 'teste' });
  delete process.env.GEMINI_MODEL; delete process.env.LLM_PROVIDER;
  try { await fn(); } finally { for (const k of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_MODEL']) { if (antes[k] === undefined) delete process.env[k]; else process.env[k] = antes[k]; } }
};
const textoDe = body => body.contents.map(c => c.parts.map(p => p.text).join('')).join('\n');
const sistemaDe = body => (body.systemInstruction && body.systemInstruction.parts || []).map(p => p.text).join('');

test('modelo padrão é o Gemini 4 Argon, com nível de raciocínio por função e saída de 32K', comChave(async () => {
  assert.equal(llm.DEFAULT_GEMINI_MODEL, 'gemini-4-argon');
  assert.match(llm.info(), /Gemini · gemini-4-argon/);
  const m = mockGemini(() => ({ text: '{"ok":true}' }));
  try {
    await llm.ask('a', { perfil: 'analista', systemInstruction: 'analista' });
    await llm.ask('b', { perfil: 'agente', systemInstruction: 'agente' });
    await llm.askJson('c', { perfil: 'arquivista', systemInstruction: 'arquivista' });
    await llm.askJson('d', { systemInstruction: 'extração' });
  } finally { m.restaurar(); }
  const niveis = m.chamadas.map(c => c.body.generationConfig.thinkingConfig.thinkingLevel);
  assert.deepEqual(niveis, ['HIGH', 'LOW', 'MEDIUM', 'MEDIUM'], 'analista pensa mais; agente responde rápido; extração e Plano B no meio');
  for (const c of m.chamadas) {
    assert.match(c.url, /models\/gemini-4-argon:generateContent/);
    assert.equal(c.body.generationConfig.maxOutputTokens, 32768);
    assert.equal(c.body.generationConfig.temperature, undefined, 'o Gemini 4 ignora temperatura: não é enviada');
  }
  assert.equal(m.chamadas[3].body.generationConfig.responseMimeType, 'application/json');
}));

test('sem acesso ao Gemini 4 Argon, a chamada usa uma vez o modelo reserva', comChave(async () => {
  const m = mockGemini(n => (n === 1 ? { status: 404, json: { error: { code: 404, status: 'NOT_FOUND', message: 'models/gemini-4-argon is not found' } } } : { text: 'ok' }));
  try { assert.equal(await llm.ask('x', { perfil: 'analista', systemInstruction: 's' }), 'ok'); } finally { m.restaurar(); }
  assert.match(m.chamadas[1].url, /gemini-3\.8-flash/);
}));

test('a inferência de indicadores usa a própria instrução e o perfil de extração', comChave(async () => {
  const room = store.createRoom({ name: 'Inferência', areas: ['com'] });
  await game.connectStorage(room, { provider: 'local', config: { folder: 'ia-infer' } });
  await game.seed(room);
  fs.writeFileSync(path.join(BRAINS, 'ia-infer', '04_PosVendas', 'R4 - Resposta ao cliente.md'), '# R4 - Resposta ao cliente\nPED-002 entregue no dia 9, cliente deu nota 4.\n');
  await game.scan(room, true, { skipAi: true });
  const m = mockGemini(() => ({ text: JSON.stringify({ orders: [], resumo: 'Sem pedidos ainda.' }) }));
  try { await infer.inferFromBrain(room, { force: true, orders: [], kpis: null }); } finally { m.restaurar(); }
  assert.equal(m.chamadas[0].body.generationConfig.thinkingConfig.thinkingLevel, 'MEDIUM');
  assert.match(sistemaDe(m.chamadas[0].body), /extração e inferência/);
}));

test('Pergunte ao Company Brain: dossiê completo, conversa anterior e instrução de analista que lê comportamentos', comChave(async () => {
  const room = store.createRoom({ name: 'Analista', areas: ['com', 'ops', 'fin', 'cs'] });
  await game.connectStorage(room, { provider: 'local', config: { folder: 'ia-rag' } });
  await game.seed(room);
  const root = path.join(BRAINS, 'ia-rag');
  fs.writeFileSync(path.join(root, '01_Comercial', 'R1 - Registro Comercial.md'), '# R1 - Registro Comercial\n```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Instituto Horizonte;200;150;10;10;Proposta\n```\naprendizado: registrar a proposta com a chave do pedido\nfonte: Manual\n');
  fs.writeFileSync(path.join(root, '02_Operacoes', 'R2 - Registro Operações.md'), '# R2 - Registro Operações\n```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;130;1000;9;Viável;\n```\naprendizado: o reajuste do fornecedor precisa estar no registro\nfonte: carta do fornecedor\n');
  await game.scan(room, true, { skipAi: true });
  room.teamDecisions = [{ stage: 'r1', stageTitle: 'Rodada 1: vender e preparar', area: 'com', pergunta: 'Qual desconto?', opcao: 'C) 10%', texto: 'C) 10%', porque: 'o cliente pediu', at: Date.now() }];
  game.log(room, 'arquivo', 'Comercial salvou "R1 - Registro Comercial.md"', 'com');

  const m = mockGemini(() => ({ text: 'A margem do PED-001 caiu para **22,22%** — porque Operações registrou o reajuste [1].' }));
  let r;
  try { r = await game.ragQuery(room, 'Por que a margem do PED-001 caiu?', true, [{ pergunta: 'Como está a carteira?', resposta: 'Ainda sem pedidos aprovados.' }]); } finally { m.restaurar(); }
  assert.ok(r.answer && !r.error, r.error);
  assert.doesNotMatch(r.answer, /—/, 'a resposta sai sem travessão');
  assert.ok(r.dossie > 1000, 'a IA leu o dossiê da partida');
  const body = m.chamadas[0].body;
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'HIGH');
  const sys = sistemaDe(body); const pedido = textoDe(body);
  assert.match(sys, /conselheiro experiente/);
  assert.match(sys, /comportamento das pessoas e das áreas/);
  assert.doesNotMatch(sys, /concisa/, 'nada de pedir respostas curtas por padrão');
  for (const parte of [/DOSSIÊ DO COMPANY BRAIN/, /Indicadores agora:/, /Pedidos \(versão vigente/, /PED-001 · Instituto Horizonte/, /custo de compra por kit R\$ 130/, /Decisões das mesas/, /o cliente pediu/, /Linha do tempo da partida/, /Aprendizados escritos pelas mesas/, /=== 02_Operacoes\/R2 - Registro Operações\.md/, /Manual_AfroConnect/, /CONVERSA ANTERIOR NESTA SESSÃO/, /Como está a carteira\?/, /TRECHOS MAIS RELEVANTES/, /\[1\] \(/]) {
    assert.match(pedido, parte);
  }
  assert.ok(pedido.trim().endsWith('o que fazer agora.'), 'a pergunta e o lembrete vêm no fim, depois do dossiê');
  assert.ok(pedido.indexOf('PERGUNTA: Por que a margem do PED-001 caiu?') > pedido.indexOf('DOSSIÊ'), 'dossiê primeiro, pergunta por último');
  assert.doesNotMatch(pedido, /FEEDBACK OBRIGATÓRIO/, 'o bloco de feedback é só do prompt para copiar');
  assert.match(r.prompt, /FEEDBACK OBRIGATÓRIO/, 'o prompt para usar em outra IA continua igual');
}));

test('a conversa anterior é limitada e limpa', () => {
  const h = analista.limparHistorico([...Array(9)].map((_, i) => ({ pergunta: `p${i}`, resposta: `r${i}`.repeat(2000) })).concat([{ pergunta: '', resposta: 'x' }]));
  assert.equal(h.length, 3);
  assert.ok(h.every(x => x.resposta.length <= 2500));
});
