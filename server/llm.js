// Motor de IA no servidor: "Pergunte ao Company Brain", inferência de indicadores, Plano B e agentes das mesas.
// Usa Google Gemini (@google/genai) por padrão quando GEMINI_API_KEY está configurada,
// mantendo compatibilidade opcional com Anthropic e OpenAI via LLM_PROVIDER.
const { GoogleGenAI, ThinkingLevel } = require('@google/genai');

// Gemini 4 Argon: o modelo principal de raciocínio da geração Gemini 4 na Gemini API.
// Se a chave não tiver acesso a ele, o jogo tenta uma vez o modelo reserva (GEMINI_FALLBACK_MODEL).
const DEFAULT_GEMINI_MODEL = 'gemini-4-argon';
const DEFAULT_FALLBACK_MODEL = 'gemini-3.8-flash';
// O Gemini 4 usa parte do limite de saída para pensar; o guia de migração pede pelo menos 32K.
const GEMINI_MAX_OUTPUT = 32768;

// Cada chamada de IA tem um perfil de acordo com a função. No Gemini 4, a temperatura é ignorada:
// quem controla qualidade, tempo e custo é o nível de raciocínio.
const PERFIS = {
  analista: { thinking: 'high', maxTokens: 4000, timeoutMs: 180000 }, // Pergunte ao Company Brain: leitura profunda e resposta natural
  extracao: { thinking: 'medium', maxTokens: 6000, timeoutMs: 150000 }, // inferência estruturada de indicadores (JSON fiel aos documentos)
  arquivista: { thinking: 'medium', maxTokens: 6000, timeoutMs: 120000 }, // Plano B: organizar o texto colado sem inventar nada
  agente: { thinking: 'low', maxTokens: 1500, timeoutMs: 90000 }, // agentes das mesas sem pessoas: textos de trabalho curtos e rápidos
};
const NIVEL = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
const perfilDe = options => PERFIS[(options && options.perfil) || 'analista'] || PERFIS.analista;

// Instrução de reserva. Cada chamada do jogo envia a própria instrução, de acordo com a função
// (analista do Pergunte ao Company Brain, extração de indicadores, arquivista do Plano B, agente da mesa).
const DEFAULT_SYSTEM_INSTRUCTION = [
  'Você é a IA do business game The AI First Company, que trabalha com o Company Brain da AfroConnect (empresa fictícia).',
  'Responda em português do Brasil, com tom humano e profissional, ancorado no material enviado, sem inventar números ou fatos e sem travessão (—).',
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
        timeout: 180000,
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

function isModelUnavailable(err) {
  const status = Number(err && (err.status || err.statusCode || (err.error && err.error.code)));
  const msg = String((err && err.message) || '');
  return status === 404 || /NOT_FOUND|is not found|not supported for generateContent|model.*(unavailable|not available)/i.test(msg);
}
function isThinkingConfigError(err) {
  return /thinking/i.test(String((err && err.message) || '')) && /INVALID_ARGUMENT|400|not supported|unsupported/i.test(String((err && err.message) || ''));
}

async function askGemini(c, prompt, options = {}) {
  const ai = getGeminiClient(c.key);
  const perfil = perfilDe(options);
  const systemInstruction = options.systemInstruction || DEFAULT_SYSTEM_INSTRUCTION;
  const level = NIVEL[options.thinkingLevel || perfil.thinking] || ThinkingLevel.MEDIUM;
  const config = { systemInstruction, maxOutputTokens: GEMINI_MAX_OUTPUT, thinkingConfig: { thinkingLevel: level } };
  if (options.responseMimeType) config.responseMimeType = options.responseMimeType;
  if (options.responseSchema) config.responseSchema = options.responseSchema;
  let model = c.model;
  const fallback = (process.env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL).trim();
  let lastErr = null;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { ...config, httpOptions: { timeout: perfil.timeoutMs } },
      });
      const text = (response && typeof response.text === 'string' ? response.text : '').trim();
      if (!text) throw new Error('A IA retornou uma resposta vazia.');
      return text;
    } catch (err) {
      lastErr = err;
      // Modelo indisponível para a chave: tenta uma vez o modelo reserva.
      if (attempt < maxAttempts && model !== fallback && fallback && isModelUnavailable(err)) { model = fallback; continue; }
      // Modelo que não aceita o nível de raciocínio pedido: repete sem ele.
      if (attempt < maxAttempts && config.thinkingConfig && isThinkingConfigError(err)) { delete config.thinkingConfig; continue; }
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

  const perfil = perfilDe(options);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), perfil.timeoutMs);
  try {
    if (c.provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: c.model,
          max_tokens: options.maxTokens || perfil.maxTokens,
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
        max_tokens: options.maxTokens || perfil.maxTokens,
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
    perfil: options.perfil || 'extracao',
  });
  return parseJsonPayload(raw);
}

module.exports = { enabled, ask, askJson, info, cfg, DEFAULT_GEMINI_MODEL, DEFAULT_FALLBACK_MODEL, DEFAULT_SYSTEM_INSTRUCTION, PERFIS };
