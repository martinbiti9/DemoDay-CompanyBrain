const test = require('node:test');
const assert = require('node:assert');
const { parseRegistro, parseNumber, extractLearning, stageRank } = require('../server/parser');

test('lê bloco com ponto e vírgula, R$, %, vírgula decimal e status em minúsculas', () => {
  const t = '# Registro\n```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Instituto Horizonte (educação);200;R$ 150,00;10%;dia 10;proposta\nPED-2;Loja;40;150;2;9;aceita\n```\naprendizado: A chave liga tudo.\nfonte: Carta A';
  const r = parseRegistro(t, 'com');
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { pedido: 'PED-001', cliente: 'Instituto Horizonte (educação)', qtd: 200, preco: 150, desconto: 10, prazo: 10, status: 'Proposta' });
  assert.equal(r.rows[1].pedido, 'PED-002');
  assert.equal(r.rows[1].status, 'Aceito');
  assert.equal(r.aprendizado, 'A chave liga tudo.');
  assert.equal(r.fonte, 'Carta A');
});

test('lê tabela Markdown com nomes de coluna por extenso', () => {
  const md = '| Pedido | Kits do estoque | Kits comprados | Custo compra (R$/kit) | Logística | Previsão | Viabilidade | Custo real |\n|---|---|---|---|---|---|---|---|\n| PED-001 | 120 | 80 | 130 | 1.000 | 9 | viável | |';
  const r = parseRegistro(md, 'ops');
  assert.deepEqual(r.rows[0], { pedido: 'PED-001', estoque: 120, compra: 80, custo_compra: 130, logistica: 1000, previsao: 9, viabilidade: 'Viável' });
});

test('ignora colunas de outra área e aponta valores inválidos', () => {
  const t = 'pedido;parecer;recebido;pago;qtd\nPED-001;talvez;abc;10;999';
  const r = parseRegistro(t, 'fin');
  assert.equal(r.rows[0].qtd, undefined);
  assert.equal(r.rows[0].pago, 10);
  assert.equal(r.errors.length, 2);
});

test('números em formato brasileiro e vazios', () => {
  assert.equal(parseNumber('R$ 1.234,50'), 1234.5);
  assert.equal(parseNumber('1.000'), 1000);
  assert.equal(parseNumber('31,11%'), 31.11);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('...'), null);
});

test('aprendizado de modelo não conta e ordem das etapas', () => {
  assert.equal(extractLearning('aprendizado: (uma frase sobre o que muda)'), null);
  assert.equal(extractLearning('**Aprendizado:** fonte única evita erro'), 'fonte única evita erro');
  assert.ok(stageRank('R2B - Registro Comercial final.md') > stageRank('R2B - Registro Comercial.md'));
  assert.ok(stageRank('R3 - Registro.md') > stageRank('R2A - Registro.md'));
});
