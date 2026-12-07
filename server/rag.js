// Mini RAG didático: indexa os documentos do Company Brain em trechos e recupera os mais relevantes (BM25).
const STOP = new Set('a o as os um uma uns umas de da do das dos e em no na nos nas por para com sem que se ao aos à às é ser foi são sua seu suas seus como mais menos muito já não sim ou também isso esta este essa esse está pelo pela pelos pelas qual quais quando onde entre sobre até depois antes cada todo toda todos todas ela ele elas eles me te nos lhe the of and to in'.split(' ').map(w => w.normalize('NFD').replace(/[̀-ͯ]/g, '')));

function tokens(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(t => t.length > 1 && !STOP.has(t));
}

function chunk(text, size = 110, overlap = 25) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out = [];
  if (!words.length) return out;
  for (let i = 0; i < words.length; i += size - overlap) {
    out.push(words.slice(i, i + size).join(' '));
    if (i + size >= words.length) break;
  }
  return out;
}

function buildIndex(docs) {
  const chunks = [];
  for (const d of docs) chunk(d.text).forEach((t, i) => chunks.push({ id: `${d.path}#${i + 1}`, path: d.path, area: d.area, text: t, toks: tokens(t) }));
  const df = new Map();
  for (const c of chunks) new Set(c.toks).forEach(t => df.set(t, (df.get(t) || 0) + 1));
  const avg = chunks.reduce((s, c) => s + c.toks.length, 0) / (chunks.length || 1);
  return { chunks, df, avg, n: chunks.length };
}

function search(index, query, k = 5) {
  const q = [...new Set(tokens(query))];
  if (!q.length || !index || !index.n) return [];
  const k1 = 1.5, b = 0.75;
  const scored = index.chunks.map(c => {
    const tf = new Map(); c.toks.forEach(t => tf.set(t, (tf.get(t) || 0) + 1));
    let s = 0;
    for (const t of q) {
      const f = tf.get(t); if (!f) continue;
      const df = index.df.get(t) || 0;
      const idf = Math.log(1 + (index.n - df + 0.5) / (df + 0.5));
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.toks.length / index.avg));
    }
    return { c, s };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k);
  return scored.map((x, i) => ({ n: i + 1, path: x.c.path, area: x.c.area, score: Math.round(x.s * 100) / 100, text: x.c.text }));
}

function augmentedPrompt(question, hits) {
  const adminConfig = require('./adminConfig');
  const ctx = hits.map(h => `[${h.n}] (${h.path})\n${h.text}`).join('\n\n') || '(nenhum trecho encontrado)';
  const meta = adminConfig.getPromptsWithMeta().ragTemplate;
  if (meta && meta.isCustomized && meta.currentText) {
    return meta.currentText
      .replace(/\{\{contexto\}\}/g, ctx)
      .replace(/\{\{pergunta\}\}/g, question);
  }
  return [
    'Você é o analista do CEO da AfroConnect (empresa fictícia).',
    'Responda em português usando APENAS os trechos do Company Brain abaixo. Cite as fontes no formato [n].',
    'Se os trechos não trouxerem evidência suficiente, diga o que falta. Separe FATO de HIPÓTESE.',
    '',
    'TRECHOS RECUPERADOS DO COMPANY BRAIN:',
    ctx,
    '',
    `PERGUNTA: ${question}`,
    '',
    'FEEDBACK OBRIGATÓRIO AO FINAL DA MENSAGEM (PARA O PILOTO DA IA):',
    '- Objetivo da instrução: Responder à pergunta com evidências verificáveis do Company Brain',
    '- Status: [SUCESSO | PARCIAL | PENDENTE]',
    '- Evidências encontradas ou lacunas no repositório: ...',
    '- Próxima ação recomendada ao Piloto: indique se a resposta já sustenta a decisão ou qual dado precisa ser inserido no Company Brain.',
  ].join('\n');
}

module.exports = { tokens, chunk, buildIndex, search, augmentedPrompt };

