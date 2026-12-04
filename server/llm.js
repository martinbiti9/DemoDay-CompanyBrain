// Motor de IA no servidor para "Pergunte ao Company Brain".
// Usa Google Gemini (@google/genai) por padrão quando GEMINI_API_KEY está configurada,
// mantendo compatibilidade opcional com Anthropic e OpenAI via LLM_PROVIDER.
const { GoogleGenAI } = require('@google/genai');

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

const DEFAULT_SYSTEM_INSTRUCTION = [
  'Você é o analista executivo do Company Brain da AfroConnect (empresa fictícia do business game The AI First Company).',
  'Responda sempre em português do Brasil, de forma clara, objetiva e concisa.',
  'Ancore suas respostas estritamente nos trechos recuperados do Company Brain e no resumo executivo fornecido.',
  'Cite as fontes inline usando colchetes no formato [1], [2], etc., correspondendo aos trechos recuperados.',
  'Separe explicitamente o que é FATO (consta nos documentos) do que é RECOMENDAÇÃO ou HIPÓTESE, quando pertinente.',
  'Se os documentos disponíveis até o momento não tiverem evidência suficiente para responder, informe exatamente o que ainda falta registrar sem inventar números ou fatos.',
  'Use parágrafos curtos ou listas simples quando facilitar a leitura executiva.',
].join('\n');

let cachedGeminiKey = null;
let cachedGeminiClient = null;

function getGeminiClient(apiKey) {
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedGeminiClient;
}

function cfg() {
  const explicitProvider = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  const explicitKey = (process.env.LLM_API_KEY || '').trim();
  const explicitModel = (process.env.LLM_MODEL || '').trim();

  if ((explicitProvider === 'anthropic' || explicitProvider === 'openai') && explicitKey && explicitModel) {
    return { provider: explicitProvider, key: explicitKey, model: explicitModel };
  }

  const geminiKey = (process.env.GEMINI_API_KEY || (explicitProvider === 'gemini' ? explicitKey : '')).trim();
  if (geminiKey) {
    const model = (process.env.GEMINI_MODEL || (explicitProvider === 'gemini' ? explicitModel : '') || DEFAULT_GEMINI_MODEL).trim();
    return { provider: 'gemini', key: geminiKey, model };
  }

  return { provider: explicitProvider, key: explicitKey, model: explicitModel };
}

function enabled() {
  const c = cfg();
  return !!(c.provider && c.key && c.model);
}

function info() {
  if (!enabled()) return null;
  const c = cfg();
  const label = c.provider === 'gemini' ? 'Gemini' : c.provider;
  return `${label} · ${c.model}`;
}

function isRetryableError(err) {
  const status = err && (err.status || err.statusCode || (err.error && err.error.code));
  if ([429, 500, 502, 503, 504].includes(Number(status))) return true;
  const msg = String((err && err.message) || '');
  return /\b(429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
}

function formatError(err) {
  const msg = String((err && err.message) || 'Erro desconhecido ao consultar a IA');
  if (/API_KEY_INVALID|API key not valid|401|403/i.test(msg)) {
    return 'Chave da API Gemini inválida ou sem permissão no servidor.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return 'Limite temporário da API Gemini atingido. Tente novamente em alguns segundos.';
  }
  if (/AbortError|aborted|timeout/i.test(msg)) {
    return 'Tempo limite excedido ao consultar a IA. Tente novamente.';
  }
  return `Não foi possível gerar resposta com a IA: ${msg}`;
}

async function askGemini(c, prompt, options = {}) {
  const ai = getGeminiClient(c.key);
  const systemInstruction = options.systemInstruction || DEFAULT_SYSTEM_INSTRUCTION;
  const config = { systemInstruction };
  if (options.responseMimeType) config.responseMimeType = options.responseMimeType;
  if (options.responseSchema) config.responseSchema = options.responseSchema;
  let lastErr = null;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: c.model,
        contents: prompt,
        config,
      });
      const text = (response && typeof response.text === 'string' ? response.text : '').trim();
      if (!text) throw new Error('A IA retornou uma resposta vazia.');
      return text;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        await new Promise(r => setTimeout(r, attempt * 700));
        continue;
      }
      throw new Error(formatError(err));
    }
  }
  throw new Error(formatError(lastErr));
}

async function ask(prompt, options = {}) {
  const c = cfg();
  if (!enabled()) {
    throw new Error('IA Gemini não configurada no servidor (defina GEMINI_API_KEY).');
  }

  if (c.provider === 'gemini') {
    return askGemini(c, prompt, options);
  }

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 45000);
  try {
    if (c.provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: c.model,
          max_tokens: options.maxTokens || 1400,
          system: options.systemInstruction || DEFAULT_SYSTEM_INSTRUCTION,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ? j.error.message : `HTTP ${r.status}`);
      return (j.content || []).map(x => x.text || '').join('\n').trim();
    }
    if (c.provider === 'openai') {
      const body = {
        model: c.model,
        messages: [
          { role: 'system', content: options.systemInstruction || DEFAULT_SYSTEM_INSTRUCTION },
          { role: 'user', content: prompt },
        ],
      };
      if (options.responseMimeType === 'application/json') {
        body.response_format = { type: 'json_object' };
      }
      const r = await fetch(`${process.env.LLM_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { Authorization: `Bearer ${c.key}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ? j.error.message : `HTTP ${r.status}`);
      return j.choices[0].message.content.trim();
    }
    throw new Error('Provedor de IA inválido. Configure GEMINI_API_KEY ou LLM_PROVIDER (gemini, anthropic ou openai).');
  } finally {
    clearTimeout(t);
  }
}

function parseJsonPayload(raw) {
  const cleaned = String(raw || '').trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('A IA não retornou um JSON válido para os indicadores.');
  }
}

async function askJson(prompt, options = {}) {
  const raw = await ask(prompt, {
    ...options,
    responseMimeType: 'application/json',
    maxTokens: options.maxTokens || 2400,
  });
  return parseJsonPayload(raw);
}

module.exports = { enabled, ask, askJson, info, DEFAULT_GEMINI_MODEL, DEFAULT_SYSTEM_INSTRUCTION };
