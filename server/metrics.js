// Livro de pedidos, indicadores e alertas. Mesmas contas do Manual. null = "sem dados" (não é zero).
const C = require('./content');
const P = C.PARAMS;
const OWN = { com: C.AREAS.com.colunas, ops: C.AREAS.ops.colunas, fin: C.AREAS.fin.colunas, cs: C.AREAS.cs.colunas, ceo: C.CEO_AREA.colunas };
const ALL_COLS = [...new Set(Object.values(OWN).flat().filter(c => c !== 'pedido'))];
const r2 = x => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const has = v => v !== null && v !== undefined && v !== '';

// registros: [{ area, rank, seq, file, rows }] → { 'PED-001': { campos..., _src: {campo: arquivo}, _ai: Set } }
// supplementary: fontes secundárias (relatórios/prosa/IA) que só preenchem campos ausentes nos registros oficiais.
function buildLedger(registros, supplementary = []) {
  const sorted = [...registros].sort((a, b) => a.rank - b.rank || a.seq - b.seq);
  const ledger = {};
  for (const reg of sorted) {
    const own = OWN[reg.area] || [];
    for (const row of reg.rows || []) {
      const p = ledger[row.pedido] || (ledger[row.pedido] = { pedido: row.pedido, _src: {}, _ai: new Set(), _extraAlerts: [] });
      for (const col of own) {
        if (col === 'pedido' || !has(row[col])) continue;
        p[col] = row[col];
        p._src[col] = reg.file;
      }
      if (row.entregue_completo && !has(p.entregues)) p.entregue_completo = true;
    }
  }
  const supSorted = [...supplementary].sort((a, b) => (a.priority || 0) - (b.priority || 0) || (a.rank || 0) - (b.rank || 0) || (a.seq || 0) - (b.seq || 0));
  for (const reg of supSorted) {
    for (const row of reg.rows || []) {
      if (!row || !row.pedido) continue;
      const p = ledger[row.pedido] || (ledger[row.pedido] = { pedido: row.pedido, _src: {}, _ai: new Set(), _extraAlerts: [] });
      for (const col of ALL_COLS) {
        if (!has(row[col]) || has(p[col])) continue;
        p[col] = row[col];
        p._src[col] = reg.file;
        if (reg.isAi) p._ai.add(col);
      }
      if (row.entregue_completo && !has(p.entregues)) {
        p.entregue_completo = true;
        if (reg.isAi) p._ai.add('entregues');
        if (!p._src.entregues) p._src.entregues = reg.file;
      }
      if (Array.isArray(row.alertas_extras)) {
        for (const msg of row.alertas_extras) {
          const clean = String(msg || '').trim();
          if (clean && !p._extraAlerts.includes(clean)) p._extraAlerts.push(clean);
        }
      }
    }
  }
  return ledger;
}

function computeOrder(o) {
  const out = { ...o };
  const aiCols = o._ai instanceof Set ? [...o._ai] : [];
  const extraAlerts = Array.isArray(o._extraAlerts) ? o._extraAlerts : [];
  out.receita = has(o.qtd) && has(o.preco) ? r2(o.qtd * o.preco * (1 - (o.desconto || 0) / 100)) : null;
  out.custo = has(o.estoque) && has(o.compra) && has(o.logistica) ? r2(o.estoque * P.custoEstoque + o.compra * (o.custo_compra || 0) + o.logistica) : null;
  out.margem = out.receita && out.custo !== null ? (out.receita - out.custo) / out.receita : null;
  out.aprovado = o.status === 'Aceito' && o.decisao === 'Aprovado';
  const paidInFull = has(o.recebido) && out.receita && out.recebido >= out.receita * 0.99;
  const inferredComplete = out.aprovado && has(o.qtd) && !has(o.entregues) && (
    o.entregue_completo === true ||
    has(o.dia_entrega) ||
    (paidInFull && (has(o.custo_real) || has(o.nota) || out.receita > 0))
  );
  out.entregueCompleto = (out.aprovado && has(o.entregues) && has(o.qtd) && o.entregues === o.qtd) || inferredComplete;
  if (inferredComplete && !has(out.entregues)) {
    out.entregues = o.qtd;
    out.entregueInferido = true;
  }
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
  for (const msg of extraAlerts) {
    if (!al.some(existing => existing.toLowerCase() === msg.toLowerCase())) al.push(msg);
  }
  out.alertas = al;
  delete out._src; delete out._ai; delete out._extraAlerts; delete out.entregue_completo;
  out.fontes = o._src || {};
  if (aiCols.length) out.aiCols = aiCols;
  return out;
}

function computeKpis(ledger, aiExtras = null) {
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
  const entreguesComDia = entregues.filter(o => has(o.dia_entrega) && has(o.prazo));
  const noPrazo = entreguesComDia.filter(o => o.dia_entrega <= o.prazo).length;
  const pontualidadeDen = entreguesComDia.length ? entreguesComDia.length : 0;
  const ancora = orders.find(o => o.pedido === 'PED-001');
  const inferredFields = new Set();
  if (orders.some(o => o.entregueInferido || (o.aiCols && o.aiCols.includes('entregues')))) inferredFields.add('receitaRealizada');
  if (orders.some(o => o.aiCols && (o.aiCols.includes('custo_real') || o.aiCols.includes('entregues')))) inferredFields.add('resultado');
  if (orders.some(o => o.aiCols && (o.aiCols.includes('dia_entrega') || o.aiCols.includes('prazo')))) inferredFields.add('pontualidade');
  if (orders.some(o => o.aiCols && o.aiCols.includes('nota'))) inferredFields.add('satisfacao');
  if (orders.some(o => o.aiCols && (o.aiCols.includes('recebido') || o.aiCols.includes('pago')))) inferredFields.add('caixa');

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
    pontualidade: pontualidadeDen ? noPrazo / pontualidadeDen : null, pontualidadeBase: `${noPrazo} de ${pontualidadeDen}`,
    satisfacao: notas.length ? sum(notas, o => o.nota) / notas.length : null, satisfacaoN: notas.length,
    ocorrencias: orders.some(o => has(o.ocorrencia)) ? orders.filter(o => o.ocorrencia === 'Sim').length : null,
    margemAncora: ancora ? ancora.margem : null,
    alertas: orders.reduce((s, o) => s + o.alertas.length, 0),
  };

  // Fallback agregado inferido por IA somente para indicadores que continuaram sem dados (null)
  const ov = aiExtras && aiExtras.kpi_overrides ? aiExtras.kpi_overrides : null;
  if (ov) {
    if (k.receitaRealizada === null && has(ov.receitaRealizada)) {
      k.receitaRealizada = r2(ov.receitaRealizada);
      if (has(ov.entreguesN)) k.entreguesN = ov.entreguesN;
      inferredFields.add('receitaRealizada');
    }
    if (k.resultado === null && has(ov.resultado)) {
      k.resultado = r2(ov.resultado);
      if (k.receitaRealizada) k.margemRealizada = k.resultado / k.receitaRealizada;
      inferredFields.add('resultado');
    }
    if (k.caixa === null && has(ov.caixa)) { k.caixa = r2(ov.caixa); inferredFields.add('caixa'); }
    if (k.carteira === null && has(ov.carteira)) { k.carteira = r2(ov.carteira); inferredFields.add('carteira'); }
    if (k.pipeline === null && has(ov.pipeline)) { k.pipeline = r2(ov.pipeline); inferredFields.add('pipeline'); }
    if (k.conversao === null && has(ov.conversao)) { k.conversao = ov.conversao; inferredFields.add('conversao'); }
    if (k.pontualidade === null && has(ov.pontualidade)) {
      k.pontualidade = ov.pontualidade;
      if (ov.pontualidadeBase) k.pontualidadeBase = ov.pontualidadeBase;
      inferredFields.add('pontualidade');
    }
    if (k.satisfacao === null && has(ov.satisfacao)) {
      k.satisfacao = ov.satisfacao;
      if (has(ov.satisfacaoN)) k.satisfacaoN = ov.satisfacaoN;
      inferredFields.add('satisfacao');
    }
    if (Array.isArray(ov.alertas_gerais) && ov.alertas_gerais.length) {
      k.alertas += ov.alertas_gerais.length;
      inferredFields.add('alertas');
    }
  }
  if (orders.some(o => o.aiCols && o.aiCols.includes('ocorrencia'))) inferredFields.add('alertas');
  if (inferredFields.size) k.inferredFields = [...inferredFields];
  return { orders, kpis: k };
}

module.exports = { buildLedger, computeOrder, computeKpis };
