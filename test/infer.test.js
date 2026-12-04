const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const game = require('../server/game');
const { sanitizeInference } = require('../server/infer');
const { buildLedger, computeKpis } = require('../server/metrics');

function makeRoom(filesMap) {
  const files = [];
  const texts = {};
  let i = 1;
  for (const [p, text] of Object.entries(filesMap)) {
    const name = p.split('/').pop();
    const meta = { path: p, name, version: `v${i}`, size: text.length, seq: i * 1000, seenAt: i * 1000, ...game.classify({ path: p, name }) };
    files.push(meta);
    texts[p] = { version: meta.version, text };
    i++;
  }
  return {
    id: 'test-room',
    name: 'Teste Inferência',
    storage: { provider: 'github', connected: true },
    game: { status: 'running', stageIndex: 5, delivered: {} },
    brain: { files, seen: {}, lastScan: Date.now() },
    _texts: texts,
    derived: {},
    decisions: {},
    snapshots: [],
    timeline: [],
    mesas: { com: { active: true }, ops: { active: true }, fin: { active: true }, cs: { active: true } },
  };
}

describe('Classificação de pastas e extração de documentos do GitHub', () => {
  it('classifica tanto 04_PosVendas quanto 04_Clientes como área cs', () => {
    assert.equal(game.classify({ path: '04_PosVendas/R3 - Registro PosVendas.md', name: 'R3 - Registro PosVendas.md' }).area, 'cs');
    assert.equal(game.classify({ path: '04_Clientes/R3 - Registro Clientes.md', name: 'R3 - Registro Clientes.md' }).area, 'cs');
    assert.equal(game.classify({ path: 'CompanyBrain/04_PosVendas/R3 - Fechamento.md', name: 'R3 - Fechamento.md' }).area, 'cs');
    assert.equal(game.classify({ path: '02_Operacoes/R3 - Relatório de expedição.md', name: 'R3 - Relatório de expedição.md' }).area, 'ops');
  });

  it('extrai Receita realizada, Pontualidade, Satisfação e Alertas de 04_PosVendas e relatórios sem bloco registro', () => {
    const room = makeRoom({
      '01_Comercial/R1 - Registro Comercial.md': '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Zumbi Tech;200;150;0;12;aceito\nPED-002;Baobá Moda;30;150;0;8;aceito\n```',
      '05_Diretoria/R1 - Registro CEO.md': '```registro\npedido;decisao;margem_aprovacao\nPED-001;aprovar;30\nPED-002;aprovar;30\n```',
      '02_Operacoes/R3 - Relatório de expedição.md': '# Expedição R3\n- PED-001: entregue completo no dia 14 (atraso de 2 dias), custo real R$ 21.000.\n- PED-002: 30 entregues no dia 7, custo real R$ 2.500.\n',
      '04_PosVendas/R3 - Pesquisa de satisfação.md': '| pedido | dia_entrega | nota | ocorrencia |\n| --- | --- | --- | --- |\n| PED-001 | 14 | 4/5 | atraso |\n| PED-002 | 7 | 5/5 | nenhuma |\n',
    });
    game.derive(room);
    const { kpis, orders } = room.derived;
    assert.equal(kpis.receitaRealizada, 34500);
    assert.equal(kpis.resultado, 11000);
    assert.equal(kpis.pontualidade, 0.5);
    assert.equal(kpis.satisfacao, 4.5);
    assert.equal(kpis.satisfacaoN, 2);
    assert.ok(kpis.alertas >= 1);
    const p1 = orders.find(o => o.pedido === 'PED-001');
    assert.equal(p1.nota, 4);
    assert.equal(p1.dia_entrega, 14);
  });

  it('infere entrega completa quando pedido aprovado já teve 100% recebido no Financeiro sem coluna entregues', () => {
    const room = makeRoom({
      '01_Comercial/R1 - Registro Comercial.md': '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Zumbi Tech;200;150;0;12;aceito\nPED-002;Baobá Moda;30;150;0;8;aceito\n```',
      '03_Financeiro/R3 - Registro Financeiro.md': '```registro\npedido;parecer;recebido;pago\nPED-001;ok;30000;21000\nPED-002;ok;4500;2500\n```',
      '05_Diretoria/R1 - Registro CEO.md': '```registro\npedido;decisao;margem_aprovacao\nPED-001;aprovar;30\nPED-002;aprovar;30\n```',
    });
    game.derive(room);
    assert.equal(room.derived.kpis.receitaRealizada, 34500);
    assert.equal(room.derived.kpis.entreguesN, 2);
  });
});

describe('Inferência estruturada por IA (Gemini)', () => {
  it('sanitiza saída da IA, normaliza taxas, preenche faltantes e preserva registros oficiais', () => {
    const sanitized = sanitizeInference({
      orders: [
        {
          pedido: 'ped 1',
          qtd: 999, // NÃO deve sobrescrever o registro oficial (200)
          entregues: 200,
          dia_entrega: 11,
          nota: '4,5/5',
          custo_real: 21000,
          alertas_extras: ['Atraso de fornecedor absorvido com frete expresso'],
        },
      ],
      kpi_overrides: {
        pontualidade: 80, // normaliza para 0.8 (se não houver cálculo por pedido)
        satisfacao: 4.5,
        alertas_gerais: ['Risco de ruptura de estoque na próxima semana'],
      },
      resumo: 'Entregas e avaliação inferidas a partir dos relatórios da R3.',
    });

    assert.equal(sanitized.orders[0].pedido, 'PED-001');
    assert.equal(sanitized.orders[0].nota, 4.5);
    assert.equal(sanitized.kpi_overrides.pontualidade, 0.8);

    const ledger = buildLedger(
      [
        {
          area: 'com',
          rank: 1,
          seq: 1000,
          file: '01_Comercial/R1 - Registro Comercial.md',
          rows: [{ pedido: 'PED-001', cliente: 'Zumbi Tech', qtd: 200, preco: 150, desconto: 0, prazo: 12, status: 'Aceito' }],
        },
        {
          area: 'ceo',
          rank: 1,
          seq: 1100,
          file: '05_Diretoria/R1 - Registro CEO.md',
          rows: [{ pedido: 'PED-001', decisao: 'Aprovado' }],
        },
      ],
      [
        {
          area: 'ia',
          rank: 5,
          seq: 2000,
          file: 'IA (Gemini)',
          rows: sanitized.orders,
          priority: 3,
          isAi: true,
        },
      ]
    );

    const { orders, kpis } = computeKpis(ledger, sanitized);
    assert.equal(orders[0].qtd, 200); // registro oficial preservado
    assert.equal(orders[0].entregues, 200); // inferido por IA
    assert.equal(orders[0].nota, 4.5); // inferido por IA
    assert.equal(kpis.receitaRealizada, 30000);
    assert.equal(kpis.resultado, 9000);
    assert.equal(kpis.pontualidade, 1); // calculado por pedido (dia 11 <= prazo 12) prevalece sobre override 0.8
    assert.equal(kpis.satisfacao, 4.5);
    assert.ok(kpis.alertas >= 2);
    assert.ok(kpis.inferredFields.includes('receitaRealizada'));
    assert.ok(kpis.inferredFields.includes('pontualidade'));
    assert.ok(kpis.inferredFields.includes('satisfacao'));
    assert.ok(kpis.inferredFields.includes('alertas'));
  });
});
