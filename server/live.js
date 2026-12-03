const { PARAMS: P, AREAS, CEO_AREA } = require('./content');
const { buildLedger, computeOrder, computeKpis } = require('./metrics');
const rag = require('./rag');

const DAYS = 360;
const STEPS = [
  { area: 'com', label: 'Proposta', title: 'Proposta registrada' },
  { area: 'ops', label: 'Suprimentos e produção', title: 'Estoque e suprimentos planejados' },
  { area: 'ceo', label: 'Aprovação', title: 'Decisão registrada' },
  { area: 'cs', label: 'Entrega', title: 'Entrega e satisfação registradas' },
  { area: 'fin', label: 'Liquidação', title: 'Recebimento e custo conciliados' },
];
const departments = { ...AREAS, ceo: CEO_AREA };
const areas = STEPS.map(s => ({ id: s.area, name: departments[s.area].nome, process: s.label }));
const clients = ['Cooperativa Dandara', 'Rede Baobá', 'Instituto Sankofa', 'Casa Nzinga', 'Coletivo Aurora', 'Fundação Quilombo'];
const seriesKeys = ['receitaRealizada', 'caixa', 'pontualidade', 'satisfacao'];

function makeOrder(number, day) {
  const qtd = 12 + number * 17 % 54;
  const desconto = number % 7 === 0 ? 9 : number % 5;
  const estoque = Math.min(qtd, P.capacidade - number % 12);
  const compra = qtd - estoque;
  const urgentPurchase = compra > 0 && number % 8 === 0;
  const custo_compra = P.compraPadrao + number * 7 % 19 - 9 + (urgentPurchase ? 39 : 0);
  const logistica = P.logisticaKit * qtd;
  const prazo = day + 7;
  const previsao = day + (compra ? P.chegadaCompra + 1 : 3);
  const commercial = { cliente: clients[(number - 1) % clients.length], qtd, preco: P.preco, desconto, prazo, status: 'Proposta' };
  const operations = { estoque, compra, custo_compra, logistica, previsao, viabilidade: 'Viável' };
  const quote = computeOrder({ ...commercial, ...operations });
  const approved = Math.round(quote.margem * 10000) / 10000 >= P.margemMinima;
  const delayed = number % 6 === 0;
  const dia_entrega = delayed ? prazo + 2 : previsao;
  const custo_real = quote.custo + (delayed ? 2 * qtd : 0);
  const decision = { decisao: approved ? 'Aprovado' : 'Recusado', margem_aprovacao: Math.round(quote.margem * 10000) / 100 };
  return [
    [day, 0, commercial],
    [day + 1, 1, operations],
    [day + 2, 2, decision],
    [day + 2, 0, { status: approved ? 'Aceito' : 'Recusado' }],
    ...(approved ? [
      [dia_entrega, 1, { custo_real }],
      [dia_entrega, 3, { contato: 'Entrega confirmada', dia_entrega, entregues: qtd, nota: delayed ? 6 : 8 + number % 3, ocorrencia: delayed ? 'Sim' : 'Não' }],
      [dia_entrega + 2, 4, { parecer: 'Conciliado', recebido: quote.receita, pago: custo_real }],
    ] : []),
  ];
}

const events = [];
for (let start = 1, number = 1; start <= DAYS; number++) {
  const pedido = 'PED-' + String(number).padStart(3, '0');
  for (const [day, step, fields] of makeOrder(number, start)) {
    const { area, label, title } = STEPS[step];
    const seq = events.length;
    const path = `Simulação/${departments[area].pasta}/${pedido}-${seq}.txt`;
    const summary = fields.status ? `Status: ${fields.status}` : fields.decisao || (fields.custo_real ? 'Custo real apurado' : title);
    const text = `${pedido} · ${departments[area].nome} · Dia ${day}. ${summary}. ${Object.entries(fields).map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`).join('. ')}.`;
    events.push({ day, area, process: label, pedido, name: summary, path, text,
      record: { area, rank: day, seq, file: path, rows: [{ pedido, ...fields }] } });
  }
  // Alterna cadência de demanda e preserva um primeiro mês legível no telão.
  start += [3, 5, 4, 2, 6][number % 5];
}
events.sort((a, b) => a.day - b.day || a.record.seq - b.record.seq);

function snapshot(day, question) {
  const available = events.filter(e => e.day <= day);
  const { orders, kpis } = computeKpis(buildLedger(available.map(e => e.record)));
  const sampleDays = new Set([day]);
  for (let d = Math.max(0, day - 90); d < day; d += Math.max(1, Math.ceil(Math.min(day, 90) / 25))) sampleDays.add(d);
  const history = [...sampleDays].sort((a, b) => a - b).map(d => {
    const { kpis: sample } = computeKpis(buildLedger(available.filter(e => e.day <= d).map(e => e.record)));
    return { day: d, ...Object.fromEntries(seriesKeys.map(key => [key, sample[key]])) };
  });
  const recent = available.slice(-45).map(({ record, ...event }) => event);
  // Fontes de pedidos recentes incluem os documentos anteriores aos últimos eventos.
  const recentOrders = new Set(recent.map(e => e.pedido));
  const files = available.filter(e => recentOrders.has(e.pedido)).map(({ record, ...event }) => event);
  return {
    day, maxDay: DAYS, areas, kpis, history, recent: recent.slice(-8).reverse(),
    files, orders: orders.filter(o => recentOrders.has(o.pedido)), total: available.length,
    hits: question ? rag.search(rag.buildIndex(available), question, 5) : undefined,
  };
}

module.exports = { DAYS, snapshot };
