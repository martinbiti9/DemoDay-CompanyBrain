// Motor de IA no servidor: "Pergunte ao Company Brain", inferência de indicadores, Plano B e agentes das mesas.
// Usa Google Gemini (@google/genai) por padrão quando GEMINI_API_KEY está configurada,
// mantendo compatibilidade opcional com Anthropic e OpenAI via LLM_PROVIDER.
const { GoogleGenAI, ThinkingLevel } = require('@google/genai');
const adminConfig = require('./adminConfig');

// Gemini 4 Hydrogen: modelo padrão da geração Gemini 4 na Gemini API (rápido, alta qualidade e compatível com chaves gratuitas e pagas).
// Se o modelo principal estiver indisponível ou atingir limite de cota, a chamada tenta o modelo reserva (GEMINI_FALLBACK_MODEL).
const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEFAULT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-3.8-flash',
]);

function normalizeGeminiModel(raw) {
  const cleaned = String(raw || '').trim().replace(/^models\//i, '');
  if (!cleaned) return '';
  if (!/^gemini-[a-z0-9]+(?:[._-][a-z0-9]+)*$/i.test(cleaned)) return '';
  if (DEPRECATED_GEMINI_MODELS.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

// Cada chamada de IA tem um perfil de acordo com a função. No Gemini 4, não enviamos temperatura nem maxOutputTokens fixo
// (o tamanho da resposta é orientado na systemInstruction): quem controla qualidade, tempo e custo é o nível de raciocínio.
const PERFIS = {
  analista: { thinking: 'medium', maxTokens: 4000, timeoutMs: 120000 }, // Pergunte ao Company Brain: leitura profunda com boa velocidade
  extracao: { thinking: 'low', maxTokens: 6000, timeoutMs: 120000 }, // inferência estruturada de indicadores (JSON fiel aos documentos)
  arquivista: { thinking: 'low', maxTokens: 6000, timeoutMs: 90000 }, // Plano B: organizar o texto colado sem inventar nada
  agente: { thinking: 'low', maxTokens: 1500, timeoutMs: 60000 }, // agentes das mesas sem pessoas: textos de trabalho curtos e rápidos
};
const NIVEL = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };

function perfilDe(options) {
  const pKey = (options && options.perfil) || 'analista';
  const base = PERFIS[pKey] || PERFIS.analista;
  const ov = adminConfig.getAiOverrides();
  const profs = ov.profiles || {};
  const directProf = profs[pKey] || null;
  let profGroup = directProf || profs.balanced || {};
  let thinking = base.thinking;
  if (directProf && directProf.thinking) {
    thinking = directProf.thinking;
  } else if (pKey === 'agente' || pKey === 'arquivista' || pKey === 'extracao') {
    profGroup = profs.fast || {};
    thinking = profGroup.thinking || ov.thinkingFast || base.thinking;
  } else if (pKey === 'analista') {
    profGroup = profs.balanced || {};
    thinking = profGroup.thinking || ov.thinkingBalanced || base.thinking;
  } else if (pKey === 'deep') {
    profGroup = profs.deep || {};
    thinking = profGroup.thinking || ov.thinkingDeep || 'high';
  }
  const rawTimeout = Number((directProf && directProf.timeoutMs) || profGroup.timeoutMs || ov.timeoutMs);
  const rawMaxTokens = Number((directProf && (directProf.maxOutputTokens || directProf.maxTokens)) || profGroup.maxTokens || ov.maxOutputTokens);
  const rawMaxOutputTokens = Number((directProf && directProf.maxOutputTokens) || 0);
  const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout >= 3000 ? rawTimeout : base.timeoutMs;
  const maxTokens = Number.isFinite(rawMaxTokens) && rawMaxTokens >= 128 ? rawMaxTokens : base.maxTokens;
  const maxOutputTokens = Number.isFinite(rawMaxOutputTokens) && rawMaxOutputTokens > 0 ? rawMaxOutputTokens : 0;
  return { thinking, maxTokens, maxOutputTokens, timeoutMs };
}

// Instrução de reserva. Cada chamada do jogo envia a própria instrução, de acordo com a função
// (analista do Pergunte ao Company Brain, extração de indicadores, arquivista do Plano B, agente da mesa).
const DEFAULT_SYSTEM_INSTRUCTION = [
  'Você é a IA do business game The AI First Company, que trabalha com o Company Brain da AfroConnect (empresa fictícia).',
  'Responda em português do Brasil, com tom humano e profissional, ancorado no material enviado, sem inventar números ou fatos e sem travessão (—).',
].join('\n');

function getDefaultSystemInstruction() {
  return adminConfig.getPrompt('defaultSystem') || DEFAULT_SYSTEM_INSTRUCTION;
}

let cachedGeminiKey = null;
let cachedGeminiClient = null;

function getGeminiClient(apiKey) {
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 120000,
      },
    });
  }
  return cachedGeminiClient;
}

function cfg() {
  const ov = adminConfig.getAiOverrides();
  const explicitProvider = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  const explicitKey = (process.env.LLM_API_KEY || '').trim();
  const explicitModel = (process.env.LLM_MODEL || '').trim();

  if ((explicitProvider === 'anthropic' || explicitProvider === 'openai') && explicitKey && explicitModel) {
    return { provider: explicitProvider, key: explicitKey, model: ov.primaryModel || explicitModel };
  }

  const geminiKey = (process.env.GEMINI_API_KEY || (explicitProvider === 'gemini' ? explicitKey : '')).trim();
  if (geminiKey) {
    const model = normalizeGeminiModel(ov.primaryModel)
      || normalizeGeminiModel(process.env.GEMINI_MODEL)
      || (explicitProvider === 'gemini' ? normalizeGeminiModel(explicitModel) : '')
      || DEFAULT_GEMINI_MODEL;
    const fallbackModel = normalizeGeminiModel(ov.fallbackModel)
      || normalizeGeminiModel(process.env.GEMINI_FALLBACK_MODEL)
      || DEFAULT_FALLBACK_MODEL;
    return { provider: 'gemini', key: geminiKey, model, fallbackModel };
  }

  return { provider: explicitProvider, key: explicitKey, model: ov.primaryModel || explicitModel };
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

function secretStatus() {
  const c = cfg();
  return {
    configured: !!(c.provider && c.key),
    provider: c.provider || 'gemini',
    effectivePrimaryModel: c.model || DEFAULT_GEMINI_MODEL,
    effectiveFallbackModel: c.fallbackModel || normalizeGeminiModel(process.env.GEMINI_FALLBACK_MODEL) || DEFAULT_FALLBACK_MODEL,
  };
}

function isRetryableError(err) {
  const status = err && (err.status || err.statusCode || (err.error && err.error.code));
  if ([429, 500, 502, 503, 504].includes(Number(status))) return true;
  const msg = String((err && err.message) || '');
  return /\b(429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
}

function formatError(err) {
  const msg = String((err && err.message) || 'Erro desconhecido ao consultar a IA');
  if (/API_KEY_INVALID|API key not valid|401|403|PERMISSION_DENIED/i.test(msg)) {
    return 'Chave da API Gemini inválida ou sem permissão no servidor. Verifique a chave em Settings > Secrets.';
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
  return status === 404
    || status === 403
    || /NOT_FOUND|is not found|not supported for generateContent|model.*(unavailable|not available)|PERMISSION_DENIED|invalid model parameter/i.test(msg);
}
function isQuotaError(err) {
  const status = Number(err && (err.status || err.statusCode || (err.error && err.error.code)));
  const msg = String((err && err.message) || '');
  return status === 429 || /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg);
}
function isThinkingConfigError(err) {
  const msg = String((err && err.message) || '');
  return /thinking/i.test(msg) && /INVALID_ARGUMENT|400|not supported|unsupported/i.test(msg);
}
function isMaxTokensError(err) {
  const msg = String((err && err.message) || '');
  return /max_?output_?tokens|maxOutputTokens/i.test(msg) && /INVALID_ARGUMENT|400|exceeds|limit/i.test(msg);
}

async function askGemini(c, prompt, options = {}) {
  const ai = getGeminiClient(c.key);
  const perfil = perfilDe(options);
  const systemInstruction = options.systemInstruction || getDefaultSystemInstruction();
  const level = NIVEL[options.thinkingLevel || perfil.thinking] || ThinkingLevel.LOW;
  const config = { systemInstruction, thinkingConfig: { thinkingLevel: level } };
  if (Number.isFinite(options.maxOutputTokens) && options.maxOutputTokens > 0) {
    config.maxOutputTokens = options.maxOutputTokens;
  }
  if (options.responseMimeType) config.responseMimeType = options.responseMimeType;
  if (options.responseSchema) config.responseSchema = options.responseSchema;
  if (Array.isArray(options.tools) && options.tools.length) config.tools = options.tools;
  let model = normalizeGeminiModel(c.model) || DEFAULT_GEMINI_MODEL;
  const ov = adminConfig.getAiOverrides();
  const fallback = normalizeGeminiModel(ov.fallbackModel)
    || normalizeGeminiModel(process.env.GEMINI_FALLBACK_MODEL)
    || DEFAULT_FALLBACK_MODEL;
  let lastErr = null;
  const maxAttempts = 4;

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
      // Modelo indisponível, inválido, sem permissão ou sem cota: troca para o modelo reserva.
      if (attempt < maxAttempts && model !== fallback && fallback && (isModelUnavailable(err) || isQuotaError(err))) {
        model = fallback;
        if (/flash-lite/i.test(model)) delete config.thinkingConfig;
        continue;
      }
      // Modelo que não aceita o nível de raciocínio pedido: repete sem ele.
      if (attempt < maxAttempts && config.thinkingConfig && isThinkingConfigError(err)) {
        delete config.thinkingConfig;
        continue;
      }
      // Limite explícito de tokens rejeitado: repete sem maxOutputTokens.
      if (attempt < maxAttempts && config.maxOutputTokens && isMaxTokensError(err)) {
        delete config.maxOutputTokens;
        continue;
      }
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
          system: options.systemInstruction || getDefaultSystemInstruction(),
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
          { role: 'system', content: options.systemInstruction || getDefaultSystemInstruction() },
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

async function testConnection() {
  const started = Date.now();
  const st = secretStatus();
  if (!st.configured) {
    const errMsg = 'Chave da API Gemini não configurada no ambiente do servidor (Settings > Secrets).';
    return {
      ok: false,
      latencyMs: 0,
      elapsedMs: 0,
      provider: st.provider || 'gemini',
      model: st.effectivePrimaryModel,
      error: errMsg,
      erro: errMsg,
    };
  }
  try {
    const reply = await ask('Responda apenas com a frase curta: "Conexão Company Brain ativa."', {
      perfil: 'agente',
      maxOutputTokens: 64,
    });
    const elapsed = Date.now() - started;
    const cleanReply = String(reply || '').slice(0, 180);
    return {
      ok: true,
      latencyMs: elapsed,
      elapsedMs: elapsed,
      provider: st.provider || 'gemini',
      model: st.effectivePrimaryModel,
      reply: cleanReply,
      preview: cleanReply,
    };
  } catch (err) {
    const elapsed = Date.now() - started;
    const errMsg = err.message || 'Falha ao testar conexão com o modelo.';
    return {
      ok: false,
      latencyMs: elapsed,
      elapsedMs: elapsed,
      provider: st.provider || 'gemini',
      model: st.effectivePrimaryModel,
      error: errMsg,
      erro: errMsg,
    };
  }
}

module.exports = { enabled, ask, askJson, info, cfg, secretStatus, testConnection, normalizeGeminiModel, DEFAULT_GEMINI_MODEL, DEFAULT_FALLBACK_MODEL, DEFAULT_SYSTEM_INSTRUCTION, PERFIS };

