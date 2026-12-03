// Lê os registros gerados pelas IAs. Tolerante: aceita ; | tab ou vírgula, tabela Markdown, "R$", "%" e vírgula decimal.
const C = require('./content');

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const ALIASES = {
  pedido: ['pedido', 'id', 'pedido_id', 'order', 'n_pedido', 'codigo'],
  cliente: ['cliente', 'cliente_e_segmento', 'segmento', 'cliente_segmento', 'nome'],
  qtd: ['qtd', 'quantidade', 'kits', 'qtd_kits', 'quant'],
  preco: ['preco', 'preco_kit', 'preco_por_kit', 'preco_r', 'valor_unitario', 'preco_unitario'],
  desconto: ['desconto', 'desconto_pct', 'desc', 'desconto_percentual'],
  prazo: ['prazo', 'prazo_prometido', 'prazo_dia', 'prazo_prometido_dia', 'dia_prometido'],
  status: ['status', 'situacao'],
  estoque: ['estoque', 'kits_do_estoque', 'kits_estoque', 'qtd_estoque'],
  compra: ['compra', 'kits_comprados', 'kits_compra', 'qtd_compra', 'comprados'],
  custo_compra: ['custo_compra', 'custo_da_compra', 'custo_compra_r_kit', 'custo_compra_kit', 'preco_compra'],
  logistica: ['logistica', 'logistica_r', 'frete'],
  previsao: ['previsao', 'previsao_de_entrega', 'previsao_entrega', 'previsao_dia', 'dia_previsto'],
  viabilidade: ['viabilidade', 'status_plano'],
  custo_real: ['custo_real', 'custo_real_r', 'custo_efetivo'],
  parecer: ['parecer', 'recomendacao'],
  recebido: ['recebido', 'recebido_r', 'entrada', 'recebimento'],
  pago: ['pago', 'pago_r', 'saida', 'pagamento'],
  contato: ['contato', 'ultimo_contato', 'ultimo_contato_resumo', 'resumo'],
  dia_entrega: ['dia_entrega', 'dia_da_entrega', 'entrega_dia', 'data_entrega', 'entrega'],
  entregues: ['entregues', 'kits_entregues', 'qtd_entregue', 'entregue'],
  nota: ['nota', 'nota_do_cliente', 'satisfacao', 'nota_cliente'],
  ocorrencia: ['ocorrencia', 'ocorrencia_aberta', 'incidente'],
  decisao: ['decisao', 'decisao_do_ceo', 'acao'],
  margem_aprovacao: ['margem_aprovacao', 'margem_na_aprovacao', 'margem_aprovada', 'margem'],
};
const ALIAS_MAP = {};
for (const [k, list] of Object.entries(ALIASES)) for (const a of list) ALIAS_MAP[a] = k;
const NUMERIC = new Set(['qtd', 'preco', 'desconto', 'prazo', 'estoque', 'compra', 'custo_compra', 'logistica', 'previsao', 'custo_real', 'recebido', 'pago', 'dia_entrega', 'entregues', 'nota', 'margem_aprovacao']);

function parseNumber(v) {
  let s = String(v || '').trim();
  if (!s || /^(-|n\/?a|null|vazio|\.\.\.)$/i.test(s)) return null;
  s = s.replace(/r\$|\s|%|dias?|kits?/gi, '');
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
  if (col === 'status') { if (s.includes('aceit')) return 'Aceito'; if (s.includes('recus')) return 'Recusado'; if (s.includes('negoc')) return 'Em negociação'; if (s.includes('propost') || s.includes('cotac') || s === 'quote') return 'Proposta'; return null; }
  if (col === 'viabilidade') { if (s.includes('inviav')) return 'Inviável'; if (s.includes('risco')) return 'Em risco'; if (s.includes('viav')) return 'Viável'; return null; }
  if (col === 'parecer') { if (s.includes('recomend')) return 'Recomendo'; if (s.includes('segur') || s === 'hold') return 'Segurar'; if (s.includes('rejeit')) return 'Rejeitar'; return null; }
  if (col === 'decisao') { if (s.includes('aprov')) return 'Aprovado'; if (s.includes('revis')) return 'Revisar'; if (s.includes('rejeit')) return 'Rejeitado'; return null; }
  if (col === 'ocorrencia') { if (/^(sim|s|aberta|open|yes)$/.test(s) || s.includes('aberta')) return 'Sim'; if (/^(nao|n|fechada|closed|no)$/.test(s) || s.includes('fechad')) return 'Não'; return null; }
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
      if (NUMERIC.has(col)) { const n = parseNumber(raw); if (n !== null) row[col] = n; else out.errors.push(`${pedido}: valor inválido em ${col} ("${raw}")`); }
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
  if (/\bR3\b/.test(n)) r = 4; else if (/\bR2B\b/.test(n)) r = 3; else if (/\bR2A\b/.test(n) || /\bR2\b/.test(n)) r = 2; else if (/\bR1\b/.test(n)) r = 1;
  if (/FINAL/.test(n)) r += 0.5;
  return r;
}

module.exports = { parseRegistro, extractLearning, parseNumber, canonEnum, normPedido, stageRank, norm };
