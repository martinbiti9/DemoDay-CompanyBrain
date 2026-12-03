const test = require('node:test');
const assert = require('node:assert/strict');
const { DAYS, snapshot } = require('../server/live');

test('Live Mode incorpora registros somente quando o dia simulado é alcançado', () => {
  const initial = snapshot(0, 'proposta');
  assert.equal(initial.total, 0);
  assert.equal(initial.kpis.receitaRealizada, null);
  assert.deepEqual(initial.hits, []);
  const first = snapshot(1, 'Dandara');
  assert.equal(first.total, 1);
  assert.equal(first.orders[0].status, 'Proposta');
  assert.equal(first.orders[0].fontes.cliente, first.hits[0].path);
  assert.equal(first.kpis.receitaRealizada, null);
  const delivered = snapshot(10);
  assert.ok(delivered.kpis.receitaRealizada > 0);
  assert.ok(delivered.kpis.caixa > 0);
  assert.deepEqual(snapshot(1, 'Dandara'), first);
});

test('Live Mode acompanha o ciclo da AfroConnect até um ano simulado', () => {
  const month = snapshot(30);
  const semester = snapshot(180);
  const year = snapshot(DAYS);
  assert.equal(DAYS, 360);
  assert.ok(semester.total > month.total);
  assert.ok(year.total > semester.total);
  assert.ok(year.kpis.conversao < 1);
  assert.ok(year.kpis.pontualidade < 1);
  assert.equal(year.history.at(-1).caixa, year.kpis.caixa);
  for (const source of year.files) assert.ok(source.day <= DAYS);
});
