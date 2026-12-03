// Toda etapa dá ação para todas as mesas, inclusive nas rodadas extras.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../server/content');

test('toda etapa-base tem passos, prompt e arquivo para as quatro mesas', () => {
  for (const st of C.STAGES) for (const k of C.AREA_KEYS) {
    const ins = C.stageMesa(st, k);
    assert.ok(ins.passos.length >= 2 && ins.prompts.length >= 1 && ins.salvar.length >= 1, `${st.id}/${k}`);
    for (const sv of ins.salvar) assert.ok(new RegExp(sv.match, 'i').test(sv.nome), `${st.id}/${k}: o nome ${sv.nome} combina com a própria regra`);
  }
});

test('a mesa 4 é Pós-Vendas em todo o conteúdo', () => {
  assert.equal(C.AREAS.cs.nome, 'Pós-Vendas');
  assert.equal(C.AREAS.cs.pasta, '04_PosVendas');
  assert.doesNotMatch(JSON.stringify({ a: C.AREAS, c: C.CARTAS, s: C.STAGES.map(st => C.AREA_KEYS.map(k => C.stageMesa(st, k))) }), /Mesa Clientes|\bClientes \(Customer/);
});

test('rodada extra: alvo responde, quem está fora apoia e todos salvam no Company Brain', () => {
  for (const m of C.EXTRA_MODELOS) {
    const st = { id: 'ex1', extra: { n: 1, titulo: m.titulo, geral: m.geral, areas: m.areas, todas: m.todas || '', alvos: ['fin'], min: m.min, registro: m.registro } };
    for (const k of C.AREA_KEYS) {
      const ins = C.stageMesa(st, k);
      assert.ok(ins.passos.length >= 2 && ins.prompts.length >= 1 && ins.salvar.length >= 1, `${m.id}/${k}`);
      assert.ok(ins.salvar.every(sv => /^EX1 - /.test(sv.nome) && new RegExp(sv.match, 'i').test(sv.nome)));
      if (k !== 'fin') assert.match(ins.salvar[0].nome, /Apoio/);
    }
  }
});

test('textos sem travessão longo', () => {
  const all = JSON.stringify({ a: C.AREAS, c: C.CARTAS, s: C.STAGES, e: C.EXTRA_MODELOS, x: C.STAGES.map(st => C.AREA_KEYS.map(k => C.stageMesa(st, k))) });
  assert.ok(!all.includes('—'));
});
