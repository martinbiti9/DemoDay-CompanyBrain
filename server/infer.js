// Motor de inferência estruturada por IA (Gemini) sobre os documentos do Company Brain (GitHub/Drive/Local).
// Extrai e infere campos faltantes dos pedidos (entregas, prazos, notas de satisfação, custos reais,
// recebimentos, pagamentos, ocorrências) e indicadores/alertas executivos sem sobrescrever registros oficiais.
const crypto = require('crypto');
const { Type } = require('@google/genai');
const llm = require('./llm');
const { canonEnum, parseNumber } = require('./parser');
const C = require('./content');

const INFER_SYSTEM_INSTRUCTION = [
  'Você é o motor de extração e inferência executiva do Company Brain da AfroConnect.',
  'Sua tarefa é analisar TODOS os documentos disponíveis do repositório (relatórios, atas, fechamentos, registros, e-mails de pós-venda, ocorrências, planos operacionais e financeiros) e extrair ou inferir de forma fiel os dados dos pedidos (PED-001, PED-002, etc.) e os KPIs executivos que ainda não foram preenchidos pelo parser determinístico.',
  'Regras obrigatórias:',
  '1. Ancore cada número ou alerta em evidência concreta nos documentos. Nunca invente valores sem base nos arquivos.',
  '2. Se um relatório indicar que um pedido foi entregue/expedido integralmente, preencha entregues (quantidade) e/ou entregue_completo=true e dia_entrega (número do dia do mês, 1 a 31).',
  '3. Se houver avaliação do cliente, NPS/CSAT, estrelas ou nota (1 a 5), preencha nota em escala de 1 a 5.',
  '4. Se houver atraso, entrega parcial, reclamação, crise, estorno, multa, margem negativa, risco de estoque ou incidente, preencha ocorrencia (aberta/resolvida/atraso) e adicione descrições objetivas em alertas_extras (por pedido) ou kpi_overrides.alertas_gerais (alertas gerais da empresa).',
  '5. Só preencha kpi_overrides quando houver base documental para o indicador agregado (por exemplo, satisfação média citada no texto sem nota por pedido, pontualidade consolidada em % ou fração 0..1, receita realizada total citada no fechamento).',
  '6. Em campos onde não houver qualquer evidência nos arquivos, omita ou retorne null.',
  '7. Escreva alertas e resumo em português do Brasil, de forma curta e executiva.',
].join('\n');

const INFER_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    orders: {
      type: Type.ARRAY,
      description: 'Pedidos encontrados ou inferidos nos documentos do repositório.',
      items: {
        type: Type.OBJECT,
        properties: {
          pedido: { type: Type.STRING, description: 'Código do pedido no formato PED-001' },
          cliente: { type: Type.STRING, nullable: true },
          qtd: { type: Type.NUMBER, nullable: true },
          preco: { type: Type.NUMBER, nullable: true },
          desconto: { type: Type.NUMBER, nullable: true },
          prazo: { type: Type.NUMBER, nullable: true, description: 'Dia prometido de entrega (1 a 31)' },
          status: { type: Type.STRING, nullable: true, description: 'Proposta, Em negociação, Aceito ou Recusado' },
          estoque: { type: Type.NUMBER, nullable: true },
          compra: { type: Type.NUMBER, nullable: true },
          custo_compra: { type: Type.NUMBER, nullable: true },
          logistica: { type: Type.NUMBER, nullable: true },
          previsao: { type: Type.NUMBER, nullable: true },
          viabilidade: { type: Type.STRING, nullable: true, description: 'Viável, Em risco ou Inviável' },
          custo_real: { type: Type.NUMBER, nullable: true },
          parecer: { type: Type.STRING, nullable: true, description: 'Recomendo, Segurar ou Rejeitar' },
          recebido: { type: Type.NUMBER, nullable: true },
          pago: { type: Type.NUMBER, nullable: true },
          decisao: { type: Type.STRING, nullable: true, description: 'Aprovado, Revisar ou Rejeitado' },
          contato: { type: Type.STRING, nullable: true, description: 'Resumo curto do último contato com o cliente' },
          dia_entrega: { type: Type.NUMBER, nullable: true, description: 'Dia real da entrega (1 a 31)' },
          entregues: { type: Type.NUMBER, nullable: true, description: 'Quantidade efetivamente entregue' },
          entregue_completo: { type: Type.BOOLEAN, nullable: true, description: 'True se o documento confirmar entrega integral mesmo sem repetir a quantidade' },
          nota: { type: Type.NUMBER, nullable: true, description: 'Nota de satisfação do cliente de 1 a 5' },
          ocorrencia: { type: Type.STRING, nullable: true, description: 'Sim (ocorrência aberta/atraso) ou Não (sem ocorrência/resolvida)' },
          alertas_extras: {
            type: Type.ARRAY,
            nullable: true,
            items: { type: Type.STRING },
            description: 'Alertas operacionais, financeiros ou de cliente identificados nos textos para este pedido',
          },
          evidencias: {
            type: Type.ARRAY,
            nullable: true,
            items: { type: Type.STRING },
            description: 'Caminhos dos arquivos que embasam a inferência',
          },
        },
        required: ['pedido'],
      },
    },
    kpi_overrides: {
      type: Type.OBJECT,
      nullable: true,
      description: 'Indicadores agregados inferidos diretamente de relatórios executivos caso não possam ser calculados pedido a pedido.',
      properties: {
        receitaRealizada: { type: Type.NUMBER, nullable: true },
        resultado: { type: Type.NUMBER, nullable: true },
        caixa: { type: Type.NUMBER, nullable: true },
        carteira: { type: Type.NUMBER, nullable: true },
        pipeline: { type: Type.NUMBER, nullable: true },
        conversao: { type: Type.NUMBER, nullable: true, description: 'Taxa de conversão entre 0 e 1 (ex.: 0.8)' },
        pontualidade: { type: Type.NUMBER, nullable: true, description: 'Taxa de pontualidade entre 0 e 1 (ex.: 0.75)' },
        satisfacao: { type: Type.NUMBER, nullable: true, description: 'Nota média de satisfação de 1 a 5' },
        satisfacaoAmostra: { type: Type.NUMBER, nullable: true },
        entregues: { type: Type.NUMBER, nullable: true },
        noPrazo: { type: Type.NUMBER, nullable: true },
        alertas_gerais: {
          type: Type.ARRAY,
          nullable: true,
          items: { type: Type.STRING },
          description: 'Alertas executivos, riscos ou crises citados no repositório sem vínculo a um único PED-XXX',
        },
      },
    },
    resumo: {
      type: Type.STRING,
      nullable: true,
      description: 'Síntese curta (1 a 2 frases) do que foi inferido a partir dos documentos do repositório.',
    },
  },
  required: ['orders'],
};

const RELEVANT_AREAS = new Set([...C.AREA_KEYS, 'ceo', 'outro', 'raiz']);

function relevantFiles(room) {
  const files = (room && room.brain && room.brain.files) || [];
  const texts = (room && room._texts) || {};
  return files.filter(f => {
    if (!RELEVANT_AREAS.has(f.area)) return false;
    if (f.kind === 'kit' || f.kind === 'conhecimento') return false;
    const t = texts[f.path] && texts[f.path].text;
    return !!(t && t.trim().length > 0);
  });
}

function brainFingerprint(room) {
  const files = relevantFiles(room)
    .map(f => `${f.path}|${f.version || ''}|${(room._texts[f.path] && room._texts[f.path].text.length) || 0}`)
    .sort();
  return crypto.createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 20);
}

function shouldAutoInfer(room, kpis, orders) {
  const adminConfig = require('./adminConfig');
  if (adminConfig.getAiOverrides().autoInfer === false) return false;
  if (!llm.enabled()) return false;
  const files = relevantFiles(room);
  const nonCardFiles = files.filter(f => f.kind !== 'carta' && f.kind !== 'checkin');
  if (!nonCardFiles.length) return false;
  const fp = brainFingerprint(room);
  if (room._aiCache && room._aiCache.fingerprint === fp && (room._aiCache.result || room._aiCache.attemptedAt)) {
    return false;
  }
  const missingCore = !kpis
    || kpis.receitaRealizada === null
    || kpis.resultado === null
    || kpis.pontualidade === null
    || kpis.satisfacao === null
    || kpis.caixa === null
    || kpis.carteira === null
    || (kpis.alertas === 0 && nonCardFiles.some(f => f.kind !== 'registro'));
  const hasNarrativeDocs = nonCardFiles.some(f => f.kind !== 'registro');
  const hasIncompleteOrders = (orders || []).some(o =>
    o.status === 'aceito' && (o.entregues === null || o.dia_entrega === null || o.nota === null || o.custo_real === null)
  );
  return missingCore || hasNarrativeDocs || hasIncompleteOrders;
}

function filePriority(f) {
  if (f.kind === 'registro') return 1;
  if (/fechamento|relat|expedi|entrega|ocorrencia|ocorrência|pos.?venda|cliente|satisf|pesquisa|nota|ata|balanco|balanço|financeiro|risco/i.test(f.path)) return 2;
  if (f.area === 'cs' || f.area === 'ops' || f.area === 'fin' || f.area === 'ceo') return 3;
  if (f.area === 'com') return 4;
  if (f.kind === 'carta') return 6;
  return 5;
}

function buildRepoDossier(room, orders, kpis) {
  const files = relevantFiles(room).slice().sort((a, b) => filePriority(a) - filePriority(b) || b.seq - a.seq);
  const lines = [];

  lines.push('=== ESTADO ATUAL JÁ EXTRAÍDO PELO PARSER DETERMINÍSTICO ===');
  if (orders && orders.length) {
    lines.push('Pedidos já identificados (preencha apenas o que estiver faltando ou complementar nos documentos):');
    orders.forEach(o => {
      lines.push(
        `- ${o.pedido} (${o.cliente || '—'}): status=${o.status ?? '—'}, decisao=${o.decisao ?? '—'}, qtd=${o.qtd ?? '—'}, preco=${o.preco ?? '—'}, desconto=${o.desconto ?? '—'}, prazo=${o.prazo ?? '—'}, custo_real=${o.custo_real ?? '—'}, recebido=${o.recebido ?? '—'}, pago=${o.pago ?? '—'}, dia_entrega=${o.dia_entrega ?? '—'}, entregues=${o.entregues ?? '—'}, nota=${o.nota ?? '—'}, ocorrencia=${o.ocorrencia ?? '—'}`
      );
    });
  } else {
    lines.push('Nenhum pedido extraído ainda pelo parser determinístico.');
  }

  if (kpis) {
    lines.push(
      `KPIs determinísticos atuais: carteira=${kpis.carteira ?? 'null'}, pipeline=${kpis.pipeline ?? 'null'}, receitaRealizada=${kpis.receitaRealizada ?? 'null'}, resultado=${kpis.resultado ?? 'null'}, caixa=${kpis.caixa ?? 'null'}, conversao=${kpis.conversao ?? 'null'}, pontualidade=${kpis.pontualidade ?? 'null'}, satisfacao=${kpis.satisfacao ?? 'null'}, alertas=${kpis.alertas ?? 0}`
    );
  }

  lines.push('', '=== DOCUMENTOS DO REPOSITÓRIO COMPANY BRAIN ===');
  const MAX_TOTAL_CHARS = 58000;
  const MAX_FILE_CHARS = 6500;
  let used = 0;

  for (const f of files) {
    const raw = (room._texts[f.path] && room._texts[f.path].text) || '';
    if (!raw.trim()) continue;
    const snippet = raw.length > MAX_FILE_CHARS ? `${raw.slice(0, MAX_FILE_CHARS)}\n[...truncado]` : raw;
    const block = `\n--- ARQUIVO: ${f.path} (area=${f.area}, tipo=${f.kind}) ---\n${snippet}`;
    if (used + block.length > MAX_TOTAL_CHARS) {
      const remaining = MAX_TOTAL_CHARS - used;
      if (remaining > 600) {
        lines.push(block.slice(0, remaining) + '\n[...limite de contexto atingido]');
      }
      break;
    }
    lines.push(block);
    used += block.length;
  }

  return lines.join('\n');
}

function normRate(v) {
  const n = parseNumber(v);
  if (n === null) return null;
  if (n > 1 && n <= 100) return Math.round((n / 100) * 10000) / 10000;
  if (n >= 0 && n <= 1) return Math.round(n * 10000) / 10000;
  return null;
}

function normDay(v) {
  const n = parseNumber(v);
  if (n === null) return null;
  const d = Math.round(n);
  return d >= 1 && d <= 31 ? d : null;
}

function normNota(v) {
  const n = parseNumber(v, 'nota');
  if (n === null) return null;
  if (n >= 1 && n <= 5) return Math.round(n * 100) / 100;
  return null;
}

function normNonNeg(v, col) {
  const n = parseNumber(v, col);
  if (n === null || n < 0) return null;
  return n;
}

function normAnyNum(v, col) {
  const n = parseNumber(v, col);
  return n === null ? null : n;
}

function normPedidoId(raw) {
  const m = String(raw || '').toUpperCase().match(/PED[-\s_]?(\d{1,3})/);
  if (!m) return null;
  return `PED-${String(Number(m[1])).padStart(3, '0')}`;
}

function sanitizeAlerts(arr, maxLen = 8) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const text = String(item || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!text || text.length < 4) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizeInference(raw) {
  const safe = { orders: [], kpi_overrides: null, resumo: '' };
  if (!raw || typeof raw !== 'object') return safe;

  if (Array.isArray(raw.orders)) {
    const byPed = new Map();
    for (const item of raw.orders) {
      if (!item || typeof item !== 'object') continue;
      const pedido = normPedidoId(item.pedido);
      if (!pedido) continue;
      const row = byPed.get(pedido) || { pedido };

      if (item.cliente && !row.cliente) row.cliente = String(item.cliente).trim().slice(0, 80);

      const numNonNegCols = ['qtd', 'preco', 'desconto', 'estoque', 'compra', 'custo_compra', 'logistica', 'custo_real', 'recebido', 'pago', 'entregues'];
      for (const col of numNonNegCols) {
        const val = normNonNeg(item[col], col);
        if (val !== null) row[col] = val;
      }

      const prazo = normDay(item.prazo);
      if (prazo !== null) row.prazo = prazo;
      const previsao = normDay(item.previsao);
      if (previsao !== null) row.previsao = previsao;
      const diaEntrega = normDay(item.dia_entrega);
      if (diaEntrega !== null) row.dia_entrega = diaEntrega;

      const nota = normNota(item.nota);
      if (nota !== null) row.nota = nota;

      if (item.entregue_completo === true) row.entregue_completo = true;
      if (item.contato && !row.contato) row.contato = String(item.contato).replace(/\s+/g, ' ').trim().slice(0, 140);

      for (const enumCol of ['status', 'viabilidade', 'parecer', 'decisao', 'ocorrencia']) {
        const val = canonEnum(enumCol, item[enumCol]);
        if (val) row[enumCol] = val;
      }

      const extras = sanitizeAlerts(item.alertas_extras, 6);
      if (extras.length) {
        row.alertas_extras = sanitizeAlerts([...(row.alertas_extras || []), ...extras], 6);
      }

      if (Array.isArray(item.evidencias)) {
        const ev = item.evidencias.map(x => String(x || '').trim()).filter(Boolean).slice(0, 4);
        if (ev.length) row.evidencias = ev;
      }

      if (Object.keys(row).length > 1) byPed.set(pedido, row);
    }
    safe.orders = [...byPed.values()];
  }

  if (raw.kpi_overrides && typeof raw.kpi_overrides === 'object') {
    const ko = raw.kpi_overrides;
    const out = {};
    const receitaRealizada = normNonNeg(ko.receitaRealizada);
    if (receitaRealizada !== null) out.receitaRealizada = receitaRealizada;
    const resultado = normAnyNum(ko.resultado);
    if (resultado !== null) out.resultado = resultado;
    const caixa = normAnyNum(ko.caixa);
    if (caixa !== null) out.caixa = caixa;
    const carteira = normNonNeg(ko.carteira);
    if (carteira !== null) out.carteira = carteira;
    const pipeline = normNonNeg(ko.pipeline);
    if (pipeline !== null) out.pipeline = pipeline;
    const conversao = normRate(ko.conversao);
    if (conversao !== null) out.conversao = conversao;
    const pontualidade = normRate(ko.pontualidade);
    if (pontualidade !== null) out.pontualidade = pontualidade;
    const satisfacao = normNota(ko.satisfacao);
    if (satisfacao !== null) out.satisfacao = satisfacao;
    const satisfacaoAmostra = normNonNeg(ko.satisfacaoAmostra);
    if (satisfacaoAmostra !== null) out.satisfacaoN = Math.round(satisfacaoAmostra);
    const entregues = normNonNeg(ko.entregues);
    if (entregues !== null) out.entreguesN = Math.round(entregues);
    const noPrazo = normNonNeg(ko.noPrazo);
    if (noPrazo !== null && entregues !== null && entregues > 0) {
      out.pontualidadeBase = `${Math.round(noPrazo)} de ${Math.round(entregues)}`;
    }
    const alertasGerais = sanitizeAlerts(ko.alertas_gerais, 10);
    if (alertasGerais.length) out.alertas_gerais = alertasGerais;

    if (Object.keys(out).length) safe.kpi_overrides = out;
  }

  if (typeof raw.resumo === 'string') {
    safe.resumo = raw.resumo.replace(/\s+/g, ' ').trim().slice(0, 320);
  }

  return safe;
}

async function inferFromBrain(room, { force = false, orders = [], kpis = null } = {}) {
  if (!llm.enabled()) {
    throw new Error('IA Gemini não configurada no servidor (defina GEMINI_API_KEY).');
  }
  const files = relevantFiles(room);
  const nonCardFiles = files.filter(f => f.kind !== 'carta');
  if (!nonCardFiles.length) {
    throw new Error('Ainda não há documentos das mesas no Company Brain para inferir indicadores.');
  }

  const fp = brainFingerprint(room);
  if (!force && room._aiCache && room._aiCache.fingerprint === fp && room._aiCache.result) {
    return { ...room._aiCache, cached: true };
  }

  const dossier = buildRepoDossier(room, orders, kpis);
  const prompt = [
    'Analise o dossiê do Company Brain abaixo e retorne o JSON estruturado com os dados de pedidos (orders), indicadores agregados faltantes (kpi_overrides) e um resumo executivo curto (resumo).',
    'Preste atenção especial em: entregas realizadas (Receita realizada), datas de entrega x prazo (Pontualidade), notas/avaliações de clientes (Satisfação), custos reais/recebimentos/pagamentos (Resultado e Caixa) e ocorrências/riscos (Alertas).',
    '',
    dossier,
  ].join('\n');

  const adminConfig = require('./adminConfig');
  const sysPrompt = adminConfig.getPrompt('infer') || INFER_SYSTEM_INSTRUCTION;
  const raw = await llm.askJson(prompt, {
    systemInstruction: sysPrompt,
    responseSchema: INFER_RESPONSE_SCHEMA,
    perfil: 'extracao',
  });
  const result = sanitizeInference(raw);
  const entry = {
    fingerprint: fp,
    result,
    model: llm.info(),
    updatedAt: Date.now(),
    attemptedAt: Date.now(),
    error: null,
  };
  room._aiCache = entry;
  return { ...entry, cached: false };
}

module.exports = {
  brainFingerprint,
  shouldAutoInfer,
  buildRepoDossier,
  sanitizeInference,
  inferFromBrain,
  INFER_RESPONSE_SCHEMA,
};
