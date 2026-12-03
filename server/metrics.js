// Livro de pedidos, indicadores e alertas. Mesmas contas do Manual. null = "sem dados" (não é zero).
const C = require('./content');
const P = C.PARAMS;
const OWN = { com: C.AREAS.com.colunas, ops: C.AREAS.ops.colunas, fin: C.AREAS.fin.colunas, cs: C.AREAS.cs.colunas, ceo: C.CEO_AREA.colunas };
const r2 = x => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const has = v => v !== null && v !== undefined && v !== '';

// registros: [{ area, rank, seq, file, rows }] → { 'PED-001': { campos..., _src: {campo: arquivo} } }
function buildLedger(registros) {
  const sorted = [...registros].sort((a, b) => a.rank - b.rank || a.seq - b.seq);
  const ledger = {};
  for (const reg of sorted) {
    const own = OWN[reg.area] || [];
    for (const row of reg.rows || []) {
      const p = ledger[row.pedido] || (ledger[row.pedido] = { pedido: row.pedido, _src: {} });
      for (const col of own) {
        if (col === 'pedido' || !has(row[col])) continue;
        p[col] = row[col];
        p._src[col] = reg.file;
      }
    }
  }
  return ledger;
}

function computeOrder(o) {
  const out = { ...o };
  out.receita = has(o.qtd) && has(o.preco) ? r2(o.qtd * o.preco * (1 - (o.desconto || 0) / 100)) : null;
  out.custo = has(o.estoque) && has(o.compra) && has(o.logistica) ? r2(o.estoque * P.custoEstoque + o.compra * (o.custo_compra || 0) + o.logistica) : null;
  out.margem = out.receita && out.custo !== null ? (out.receita - out.custo) / out.receita : null;
  out.aprovado = o.status === 'Aceito' && o.decisao === 'Aprovado';
  out.entregueCompleto = out.aprovado && has(o.entregues) && has(o.qtd) && o.entregues === o.qtd;
  out.receitaRealizada = out.entregueCompleto ? out.receita : 0;
  out.resultado = out.entregueCompleto && has(o.custo_real) ? r2(out.receita - o.custo_real) : null;
  const al = [];
  if (out.margem !== null && Math.round(out.margem * 10000) / 10000 < P.margemMinima) al.push('Margem abaixo do mínimo');
  if (has(o.desconto) && o.desconto > P.descontoAutonomo && o.decisao !== 'Aprovado') al.push('Desconto acima de 5% sem aprovação');
  if (o.status === 'Aceito' && o.decisao !== 'Aprovado') al.push('Aceito sem aprovação do CEO');
  if (o.parecer === 'Recomendo' && out.margem !== null && Math.round(out.margem * 10000) / 10000 < P.margemMinima) al.push('Parecer feito com outro número: revisar');
  if (o.decisao === 'Aprovado' && has(o.margem_aprovacao) && out.margem !== null && Math.abs(out.margem * 100 - o.margem_aprovacao) > 0.5) al.push('Aprovação feita com outro número: revisar');
  if (has(o.qtd) && has(o.estoque) && has(o.compra) && o.estoque + o.compra !== o.qtd) al.push('Estoque + compra diferente da quantidade');
  if (has(o.previsao) && has(o.prazo) && o.previsao > o.prazo) al.push('Previsão depois do prazo');
  if (out.entregueCompleto && !has(o.custo_real)) al.push('Entregue sem custo real');
  if (has(o.entregues) && has(o.qtd) && o.entregues > 0 && o.entregues < o.qtd) al.push('Entrega parcial');
  if (has(o.dia_entrega) && has(o.prazo) && o.dia_entrega > o.prazo) al.push('Entregue com atraso');
  if (o.ocorrencia === 'Sim') al.push('Ocorrência aberta');
  out.alertas = al;
  delete out._src; out.fontes = o._src || {};
  return out;
}

function computeKpis(ledger) {
  const orders = Object.keys(ledger).sort().map(k => computeOrder(ledger[k]));
  const withStatus = orders.filter(o => o.status);
  const sum = (arr, f) => arr.reduce((s, o) => s + (f(o) || 0), 0);
  const abertos = orders.filter(o => o.status === 'Proposta' || o.status === 'Em negociação');
  const aprovados = orders.filter(o => o.aprovado);
  const recusados = orders.filter(o => o.status === 'Recusado');
  const entregues = orders.filter(o => o.entregueCompleto);
  const comCusto = entregues.filter(o => has(o.custo_real));
  const recebidos = orders.filter(o => has(o.recebido)); const pagos = orders.filter(o => has(o.pago));
  const notas = orders.filter(o => has(o.nota));
  const carteira = aprovados.length ? sum(aprovados, o => o.receita) : (orders.some(o => o.status === 'Aceito') ? 0 : null);
  const receitaReal = entregues.length ? sum(entregues, o => o.receita) : (orders.some(o => has(o.entregues)) ? 0 : null);
  const custoReal = entregues.length ? sum(comCusto, o => o.custo_real) : null;
  const custoCompleto = entregues.length > 0 && comCusto.length === entregues.length;
  const resultado = custoCompleto ? r2(receitaReal - custoReal) : null;
  const decididos = aprovados.length + recusados.length;
  const noPrazo = entregues.filter(o => has(o.dia_entrega) && has(o.prazo) && o.dia_entrega <= o.prazo).length;
  const ancora = orders.find(o => o.pedido === 'PED-001');
  const k = {
    pedidos: orders.length,
    pipeline: withStatus.length ? r2(sum(abertos, o => o.receita)) : null, pipelineN: abertos.length,
    carteira: carteira === null ? null : r2(carteira), carteiraN: aprovados.length,
    margemCarteira: aprovados.length && carteira ? (carteira - sum(aprovados, o => o.custo)) / carteira : null,
    conversao: decididos ? aprovados.length / decididos : null, conversaoBase: `${aprovados.length} de ${decididos}`,
    receitaRealizada: receitaReal === null ? null : r2(receitaReal), entreguesN: entregues.length,
    custoReal: custoReal === null ? null : r2(custoReal), custoCompleto,
    resultado, margemRealizada: resultado !== null && receitaReal ? resultado / receitaReal : null,
    entradas: recebidos.length ? r2(sum(recebidos, o => o.recebido)) : null,
    saidas: pagos.length ? r2(sum(pagos, o => o.pago)) : null,
    caixa: recebidos.length || pagos.length ? r2(sum(recebidos, o => o.recebido) - sum(pagos, o => o.pago)) : null,
    pontualidade: entregues.length ? noPrazo / entregues.length : null, pontualidadeBase: `${noPrazo} de ${entregues.length}`,
    satisfacao: notas.length ? sum(notas, o => o.nota) / notas.length : null, satisfacaoN: notas.length,
    ocorrencias: orders.some(o => has(o.ocorrencia)) ? orders.filter(o => o.ocorrencia === 'Sim').length : null,
    margemAncora: ancora ? ancora.margem : null,
    alertas: orders.reduce((s, o) => s + o.alertas.length, 0),
  };
  return { orders, kpis: k };
}

module.exports = { buildLedger, computeOrder, computeKpis };
