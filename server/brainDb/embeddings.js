// Vetores do Company Brain em banco (Gemini Embedding). Um texto por chamada: o modelo multimodal
// junta textos enviados juntos num vetor só. Testes injetam um gerador falso e determinístico.
const MODELO = () => (process.env.COMPANY_BRAIN_EMBED_MODEL || 'gemini-embedding-2').trim();
const DIM = () => { const n = Number(process.env.COMPANY_BRAIN_EMBED_DIM || 768); return Number.isFinite(n) && n >= 128 && n <= 3072 ? Math.round(n) : 768; };
const chave = () => (process.env.GEMINI_API_KEY || (String(process.env.LLM_PROVIDER || '').toLowerCase() === 'gemini' ? process.env.LLM_API_KEY : '') || '').trim();

let injetado = null;
let cliente = null;
function disponivel() { return !!injetado || !!chave(); }
function info() { return { modelo: injetado ? 'teste' : MODELO(), dim: injetado && injetado.dim ? injetado.dim : DIM(), disponivel: disponivel() }; }

async function umTexto(texto, tarefa) {
  const { GoogleGenAI } = require('@google/genai');
  if (!cliente) cliente = new GoogleGenAI({ apiKey: chave(), httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 60000 } });
  const config = { outputDimensionality: DIM(), taskType: tarefa === 'consulta' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT' };
  let r;
  try { r = await cliente.models.embedContent({ model: MODELO(), contents: texto, config }); }
  catch (e) {
    // Alguns modelos não aceitam o tipo de tarefa: tenta de novo sem ele.
    if (/task_?type/i.test(e.message || '')) { delete config.taskType; r = await cliente.models.embedContent({ model: MODELO(), contents: texto, config }); }
    else throw e;
  }
  const v = r && r.embeddings && r.embeddings[0] && r.embeddings[0].values;
  if (!Array.isArray(v) || !v.length) throw new Error('O modelo de vetores não devolveu valores');
  return v;
}

// Gera vetores com no máximo 4 chamadas ao mesmo tempo e uma nova tentativa em limite de uso.
async function gerar(textos, tarefa = 'documento') {
  if (injetado) return Promise.all(textos.map(t => injetado(t, tarefa)));
  if (!chave()) throw new Error('Sem chave do Gemini no servidor: a vetorização fica desligada');
  const out = new Array(textos.length); let i = 0;
  const trabalhador = async () => {
    while (i < textos.length) {
      const k = i++;
      for (let tentativa = 0; ; tentativa++) {
        try { out[k] = await umTexto(textos[k], tarefa); break; }
        catch (e) { if (tentativa < 2 && /429|RESOURCE_EXHAUSTED|rate|5\d\d|timeout/i.test(e.message || '')) { await new Promise(r => setTimeout(r, 1500 * (tentativa + 1))); continue; } throw e; }
      }
    }
  };
  await Promise.all([1, 2, 3, 4].map(trabalhador));
  return out;
}

// Gerador falso para testes: palavras viram posições num vetor (mesmas palavras, vetores próximos).
function falso(dim = DIM()) {
  const fn = async texto => {
    const v = new Array(dim).fill(0);
    const ws = String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
    for (const w of ws) { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0; v[h % dim] += 1; }
    if (!ws.length) v[0] = 1;
    return v;
  };
  fn.dim = dim;
  return fn;
}

module.exports = { gerar, info, disponivel, falso, setParaTestes(fn) { injetado = fn || null; }, DIM, MODELO };
