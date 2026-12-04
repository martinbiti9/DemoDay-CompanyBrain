// Lê os registros gerados pelas IAs. Tolerante: aceita ; | tab ou vírgula, tabela Markdown, "R$", "%" e vírgula decimal.
const C = require('./content');

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const ALIASES = {
  pedido: ['pedido', 'id', 'pedido_id', 'order', 'n_pedido', 'codigo', 'cod_pedido'],
  cliente: ['cliente', 'cliente_e_segmento', 'segmento', 'cliente_segmento', 'nome', 'empresa'],
  qtd: ['qtd', 'quantidade', 'kits', 'qtd_kits', 'quant', 'qtd_pedida', 'unidades'],
  preco: ['preco', 'preco_kit', 'preco_por_kit', 'preco_r', 'valor_unitario', 'preco_unitario'],
  desconto: ['desconto', 'desconto_pct', 'desc', 'desconto_percentual'],
  prazo: ['prazo', 'prazo_prometido', 'prazo_dia', 'prazo_prometido_dia', 'dia_prometido', 'prazo_entrega'],
  status: ['status', 'situacao', 'status_pedido', 'estado'],
  estoque: ['estoque', 'kits_do_estoque', 'kits_estoque', 'qtd_estoque'],
  compra: ['compra', 'kits_comprados', 'kits_compra', 'qtd_compra', 'comprados'],
  custo_compra: ['custo_compra', 'custo_da_compra', 'custo_compra_r_kit', 'custo_compra_kit', 'preco_compra'],
  logistica: ['logistica', 'logistica_r', 'frete', 'custo_logistica'],
  previsao: ['previsao', 'previsao_de_entrega', 'previsao_entrega', 'previsao_dia', 'dia_previsto'],
  viabilidade: ['viabilidade', 'status_plano'],
  custo_real: ['custo_real', 'custo_real_r', 'custo_efetivo', 'custo_final', 'custo_realizado', 'custo_total_real'],
  parecer: ['parecer', 'recomendacao', 'parecer_financeiro'],
  recebido: ['recebido', 'recebido_r', 'entrada', 'recebimento', 'valor_recebido', 'receita_recebida'],
  pago: ['pago', 'pago_r', 'saida', 'pagamento', 'valor_pago', 'desembolso'],
  contato: ['contato', 'ultimo_contato', 'ultimo_contato_resumo', 'resumo', 'feedback', 'observacao'],
  dia_entrega: ['dia_entrega', 'dia_da_entrega', 'entrega_dia', 'data_entrega', 'entrega', 'dia_entregue', 'entregue_em', 'dia_real', 'dia_realizado'],
  entregues: ['entregues', 'kits_entregues', 'qtd_entregue', 'entregue', 'qtd_entregues', 'unidades_entregues'],
  nota: ['nota', 'nota_do_cliente', 'satisfacao', 'nota_cliente', 'avaliacao', 'csat', 'nps', 'score'],
  ocorrencia: ['ocorrencia', 'ocorrencia_aberta', 'incidente', 'reclamacao', 'problema'],
  decisao: ['decisao', 'decisao_do_ceo', 'acao', 'aprovacao'],
  margem_aprovacao: ['margem_aprovacao', 'margem_na_aprovacao', 'margem_aprovada', 'margem'],
};
const ALIAS_MAP = {};
for (const [k, list] of Object.entries(ALIASES)) for (const a of list) ALIAS_MAP[a] = k;
const NUMERIC = new Set(['qtd', 'preco', 'desconto', 'prazo', 'estoque', 'compra', 'custo_compra', 'logistica', 'previsao', 'custo_real', 'recebido', 'pago', 'dia_entrega', 'entregues', 'nota', 'margem_aprovacao']);

function parseNumber(v, col) {
  let s = String(v || '').trim();
  if (!s || /^(-|—|–|n\/?a|null|vazio|\.\.\.|sem\s+dados)$/i.test(s)) return null;
  if (col === 'nota') {
    const frac = s.match(/(\d+(?:[.,]\d+)?)\s*(?:\/\s*5|de\s*5|estrelas?)/i);
    if (frac) s = frac[1];
  }
  s = s.replace(/r\$|\s|%|dias?|kits?|unidades?|estrelas?/gi, '').replace(/[.,;:]+$/, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s.replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) && /\d/.test(s) ? n : null;
}
function canonEnum(col, v) {
  const s = norm(v);
  if (!s) return null;
  if (col === 'status') { if (s.includes('aceit') || s.includes('fechad') || s.includes('confirmad')) return 'Aceito'; if (s.includes('recus') || s.includes('perdid') || s.includes('cancel')) return 'Recusado'; if (s.includes('negoc')) return 'Em negociação'; if (s.includes('propost') || s.includes('cotac') || s === 'quote') return 'Proposta'; return null; }
  if (col === 'viabilidade') { if (s.includes('inviav')) return 'Inviável'; if (s.includes('risco')) return 'Em risco'; if (s.includes('viav')) return 'Viável'; return null; }
  if (col === 'parecer') { if (s.includes('recomend')) return 'Recomendo'; if (s.includes('segur') || s === 'hold') return 'Segurar'; if (s.includes('rejeit')) return 'Rejeitar'; return null; }
  if (col === 'decisao') { if (s.includes('aprov')) return 'Aprovado'; if (s.includes('revis')) return 'Revisar'; if (s.includes('rejeit')) return 'Rejeitado'; return null; }
  if (col === 'ocorrencia') { if (/^(sim|s|aberta|open|yes|atraso|atrasado)$/.test(s) || s.includes('aberta')) return 'Sim'; if (/^(nao|n|fechada|closed|no|nenhuma|sem)$/.test(s) || s.includes('fechad') || s.includes('resolv')) return 'Não'; return null; }
  return null;
}
const ENUMS = new Set(['status', 'viabilidade', 'parecer', 'decisao', 'ocorrencia']);

function splitLine(line, delim) {
  let l = line.trim();
  if (delim === '|') l = l.replace(/^\|/, '').replace(/\|$/, '');
  return l.split(delim).map(x => x.trim());
}
function detectDelim(line) {
  const counts = [[';', (line.match(/;/g) || []).length], ['|', (line.match(/\|/g) || []).length], ['\t', (line.match(/\t/g) || []).length], [',', (line.match(/,/g) || []).length]];
  const best = counts.find(([, n]) => n >= 1 && n === Math.max(...counts.map(c => c[1])));
  return best ? best[0] : null;
}
function normPedido(v) {
  const m = String(v || '').match(/PED\s*-?\s*(\d{1,4})/i);
  return m ? `PED-${m[1].padStart(3, '0')}` : null;
}

function parseRegistro(text, areaKey) {
  const out = { rows: [], aprendizado: null, fonte: null, errors: [] };
  if (!text) return out;
  const allowed = new Set(areaKey === 'ceo' ? C.CEO_AREA.colunas : (C.AREAS[areaKey] ? C.AREAS[areaKey].colunas : Object.keys(ALIASES)));
  const lines = text.split(/\r?\n/);
  let header = null, delim = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!header) {
      const d = detectDelim(line);
      if (!d) continue;
      const cols = splitLine(line, d).map(c => ALIAS_MAP[norm(c)] || null);
      if (cols.includes('pedido') && cols.filter(Boolean).length >= 2) { header = cols; delim = d; }
      continue;
    }
    if (/^\s*```/.test(line)) { header = null; continue; }
    if (!line.trim()) { if (out.rows.length) header = null; continue; }
    if (/^\s*\|?\s*:?-{2,}/.test(line)) continue;
    const cells = splitLine(line, delim);
    const pi = header.indexOf('pedido');
    const pedido = normPedido(cells[pi]);
    if (!pedido) continue;
    const row = { pedido };
    header.forEach((col, j) => {
      if (!col || col === 'pedido' || !allowed.has(col)) return;
      const raw = cells[j];
      if (raw === undefined || String(raw).trim() === '') return;
      if (col === 'entregues' && /^(sim|completo|completa|total|entregue|ok|100%)$/i.test(String(raw).trim())) {
        row.entregue_completo = true;
        return;
      }
      if (NUMERIC.has(col)) { const n = parseNumber(raw, col); if (n !== null) row[col] = n; else out.errors.push(`${pedido}: valor inválido em ${col} ("${raw}")`); }
      else if (ENUMS.has(col)) { const e = canonEnum(col, raw); if (e) row[col] = e; else out.errors.push(`${pedido}: valor fora da lista em ${col} ("${raw}")`); }
      else row[col] = String(raw).trim();
    });
    out.rows.push(row);
  }
  const ap = text.match(/^\s*[*_]*aprendizado[*_]*\s*[:\-]\s*[*_]*\s*(.+)$/im);
  if (ap) out.aprendizado = ap[1].replace(/[*_]+$/, '').trim();
  const fo = text.match(/^\s*[*_]*fontes?[*_]*\s*[:\-]\s*[*_]*\s*(.+)$/im);
  if (fo) out.fonte = fo[1].trim();
  return out;
}

// Extrai tabelas de pedidos em relatórios/documentos narrativos (qualquer coluna válida de pedido).
function parseAnyTables(text) {
  return parseRegistro(text, null).rows;
}

// Extrai fatos explícitos por pedido em textos narrativos/listas Markdown (ex.: "PED-001 entregue no dia 9, nota 5").
function extractProseOrderFacts(text) {
  if (!text) return [];
  const byPed = new Map();
  const ensure = p => {
    if (!byPed.has(p)) byPed.set(p, { pedido: p });
    return byPed.get(p);
  };
  let activePed = null;
  let inCode = false;
  const lines = String(text).split(/\r?\n/);

  for (const rawLine of lines) {
    if (/^\s*```/.test(rawLine)) { inCode = !inCode; continue; }
    if (inCode) continue;
    const line = rawLine.trim();
    if (!line) continue;

    // Cabeçalho ou item dedicado a um único pedido
    const peds = [...line.matchAll(/\bPED\s*-?\s*(\d{1,4})\b/gi)].map(m => `PED-${m[1].padStart(3, '0')}`);
    const uniquePeds = [...new Set(peds)];
    if (/^#{1,4}\s+/.test(line)) {
      activePed = uniquePeds.length === 1 ? uniquePeds[0] : null;
    }
    const targetPed = uniquePeds.length === 1 ? uniquePeds[0] : (uniquePeds.length === 0 ? activePed : null);
    if (!targetPed) continue;

    // Ignorar linhas puramente de tabela já cobertas por parseAnyTables
    if ((line.match(/\|/g) || []).length >= 3 || (line.match(/;/g) || []).length >= 3) continue;

    const row = ensure(targetPed);

    // Dia de entrega: "entregue no dia 9", "entrega: dia 11", "dia de entrega: 9"
    const mDia = line.match(/(?:entregue[s]?\s+(?:no\s+)?dia|dia\s+(?:de|da)\s+entrega\s*[:\-]?\s*(?:dia\s*)?|entrega\s+realizada\s+(?:no\s+)?dia)\s*(\d{1,2})\b/i);
    if (mDia && row.dia_entrega === undefined) {
      const d = Number(mDia[1]);
      if (d >= 1 && d <= 31) row.dia_entrega = d;
    }

    // Kits entregues: "200 kits entregues", "entregues: 200", "entrega completa"
    const mEnt = line.match(/(?:entregues?\s*[:\-]\s*(\d+)\b|(\d+)\s*kits?\s+entregues?)/i);
    if (mEnt && row.entregues === undefined) {
      const q = Number(mEnt[1] || mEnt[2]);
      if (q > 0 && q <= 10000) row.entregues = q;
    } else if (/entregue[s]?\s+complet[oa]s?|entrega\s+completa/i.test(line) && row.entregues === undefined) {
      row.entregue_completo = true;
    }

    // Nota / satisfação (1 a 5): "Nota 5", "Nota: 4/5", "satisfação: 3"
    const mNota = line.match(/(?:nota(?:\s+do\s+cliente)?|satisfa[çc][ãa]o|avalia[çc][ãa]o|csat)\s*[:\-]?\s*([1-5](?:[.,]\d+)?)(?:\s*\/\s*5|\s*estrelas?)?\b/i);
    if (mNota && row.nota === undefined) {
      const n = Number(mNota[1].replace(',', '.'));
      if (n >= 1 && n <= 5) row.nota = n;
    }

    // Custo real: "custo real: R$ 21.000", "custo real de R$ 5.850"
    const mCusto = line.match(/custo\s+real\s*(?:[:\-]|de)?\s*R?\$?\s*([\d.,]+)/i);
    if (mCusto && row.custo_real === undefined) {
      const c = parseNumber(mCusto[1]);
      if (c !== null && c >= 0) row.custo_real = c;
    }

    // Recebido / Pago
    const mRec = line.match(/(?:valor\s+)?recebido\s*(?:[:\-]|de)?\s*R?\$?\s*([\d.,]+)/i);
    if (mRec && row.recebido === undefined) {
      const v = parseNumber(mRec[1]);
      if (v !== null && v >= 0) row.recebido = v;
    }
    const mPago = line.match(/(?:valor\s+)?pago\s*(?:[:\-]|de)?\s*R?\$?\s*([\d.,]+)/i);
    if (mPago && row.pago === undefined) {
      const v = parseNumber(mPago[1]);
      if (v !== null && v >= 0) row.pago = v;
    }

    // Ocorrência explícita
    const mOc = line.match(/ocorr[êe]ncia\s*[:\-]\s*(sim|n[ãa]o|aberta|fechada|resolvida)/i);
    if (mOc && row.ocorrencia === undefined) {
      const e = canonEnum('ocorrencia', mOc[1]);
      if (e) row.ocorrencia = e;
    }
  }

  return [...byPed.values()].filter(r => Object.keys(r).length > 1);
}

function extractLearning(text) {
  const ap = String(text || '').match(/^\s*[*_]*aprendizado[*_]*\s*[:\-]\s*[*_]*\s*(.+)$/im);
  if (!ap) return null;
  const t = ap[1].replace(/[*_]+$/, '').trim();
  if (!t || /^\(?uma frase/i.test(t)) return null;
  return t;
}

function stageRank(name) {
  const n = String(name || '').toUpperCase();
  let r = 0;
  if (/\bR4\b/.test(n)) r = 4; else if (/\bR3\b/.test(n)) r = 3; else if (/\bR2[AB]?\b/.test(n)) r = 2; else if (/\bR1\b/.test(n)) r = 1;
  if (/FINAL/.test(n)) r += 0.5;
  return r;
}

module.exports = { parseRegistro, parseAnyTables, extractProseOrderFacts, extractLearning, parseNumber, canonEnum, normPedido, stageRank, norm };
