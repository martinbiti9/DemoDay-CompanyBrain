const test = require('node:test');
const assert = require('node:assert');
const { buildLedger, computeKpis } = require('../server/metrics');

const reg = (area, rank, seq, rows) => ({ area, rank, seq, file: `${area}-${rank}-${seq}`, rows });
const ped1 = (o) => o.find(x => x.pedido === 'PED-001');

test('pedido âncora: 31,11% → 22,22% → 30%, com alertas certos', () => {
  const regs = [
    reg('com', 1, 1, [{ pedido: 'PED-001', cliente: 'Horizonte', qtd: 200, preco: 150, desconto: 10, prazo: 10, status: 'Proposta' }]),
    reg('ops', 1, 2, [{ pedido: 'PED-001', estoque: 120, compra: 80, custo_compra: 100, logistica: 1000, previsao: 9, viabilidade: 'Viável' }]),
  ];
  let { orders } = computeKpis(buildLedger(regs));
  assert.equal(ped1(orders).receita, 27000); assert.equal(ped1(orders).custo, 18600);
  assert.equal(ped1(orders).margem.toFixed(4), '0.3111');
  assert.deepEqual(ped1(orders).alertas, ['Desconto acima de 5% sem aprovação']);

  regs.push(reg('ceo', 1, 3, [{ pedido: 'PED-001', decisao: 'Aprovado', margem_aprovacao: 31.11 }]));
  regs.push(reg('ops', 2, 4, [{ pedido: 'PED-001', custo_compra: 130 }]));
  ({ orders } = computeKpis(buildLedger(regs)));
  assert.equal(ped1(orders).custo, 21000);
  assert.equal(ped1(orders).margem.toFixed(4), '0.2222');
  assert.ok(ped1(orders).alertas.includes('Margem abaixo do mínimo'));
  assert.ok(ped1(orders).alertas.includes('Aprovação feita com outro número: revisar'));

  regs.push(reg('com', 3, 5, [{ pedido: 'PED-001', desconto: 0, status: 'Aceito' }]));
  regs.push(reg('ceo', 3, 6, [{ pedido: 'PED-001', decisao: 'Aprovado', margem_aprovacao: 30 }]));
  ({ orders } = computeKpis(buildLedger(regs)));
  assert.equal(ped1(orders).receita, 30000);
  assert.equal(Math.round(ped1(orders).margem * 10000), 3000);
  assert.deepEqual(ped1(orders).alertas, []);
});

test('fechamento: resultado, caixa, conversão, pontualidade e satisfação', () => {
  const com = [['PED-001', 200, 0, 10, 'Aceito'], ['PED-002', 40, 2, 9, 'Aceito'], ['PED-003', 60, 5, 10, 'Aceito'], ['PED-004', 25, 0, 8, 'Aceito'], ['PED-005', 50, 3, 10, 'Recusado'], ['PED-006', 30, 0, 7, 'Em negociação']]
    .map(([pedido, qtd, desconto, prazo, status]) => ({ pedido, qtd, preco: 150, desconto, prazo, status }));
  const ops = [['PED-001', 120, 80, 130, 1000, 9, 21000], ['PED-002', 30, 10, 100, 200, 6, 3600], ['PED-003', 30, 30, 100, 300, 6, 5850], ['PED-004', 25, 0, 100, 125, 2, 2125], ['PED-005', 30, 20, 100, 250, 6, null], ['PED-006', 30, 0, 100, 150, 2, null]]
    .map(([pedido, estoque, compra, custo_compra, logistica, previsao, custo_real]) => ({ pedido, estoque, compra, custo_compra, logistica, previsao, viabilidade: 'Viável', ...(custo_real ? { custo_real } : {}) }));
  const ceo = ['PED-001', 'PED-002', 'PED-003', 'PED-004', 'PED-005', 'PED-006'].map(pedido => ({ pedido, decisao: 'Aprovado' }));
  const cs = [['PED-001', 9, 200, 5], ['PED-002', 6, 40, 5], ['PED-003', 11, 60, 3], ['PED-004', 2, 25, 4]].map(([pedido, dia_entrega, entregues, nota]) => ({ pedido, dia_entrega, entregues, nota, ocorrencia: 'Não' }));
  const fin = [['PED-001', 30000, 11400], ['PED-002', 5880, 1200], ['PED-003', 8550, 3450], ['PED-004', 3750, 125]].map(([pedido, recebido, pago]) => ({ pedido, recebido, pago }));
  const { kpis, orders } = computeKpis(buildLedger([reg('com', 1, 1, com), reg('ops', 1, 2, ops), reg('ceo', 2, 3, ceo), reg('cs', 4, 4, cs), reg('fin', 4, 5, fin)]));
  assert.equal(kpis.carteira, 48180);
  assert.equal(kpis.receitaRealizada, 48180);
  assert.equal(kpis.custoReal, 32575);
  assert.equal(kpis.resultado, 15605);
  assert.equal(kpis.caixa, 32005);
  assert.equal(kpis.conversao, 0.8);
  assert.equal(kpis.pontualidade, 0.75);
  assert.equal(kpis.satisfacao, 4.25);
  assert.equal(kpis.pipeline, 4500);
  assert.ok(orders.find(o => o.pedido === 'PED-003').alertas.includes('Entregue com atraso'));
});

test('sem registros: indicadores ficam sem dados (null), não zero', () => {
  const { kpis } = computeKpis({});
  for (const k of ['pipeline', 'carteira', 'receitaRealizada', 'resultado', 'caixa', 'conversao', 'pontualidade', 'satisfacao']) assert.equal(kpis[k], null, k);
});
