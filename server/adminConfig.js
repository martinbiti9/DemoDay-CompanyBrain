const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'admin-config.json');
const ACCESS_LOG_FILE = path.join(DATA_DIR, 'access-logs.json');

const BOOTSTRAP_ADMIN_EMAILS = ['martin@biti9.com.br'];
const VALID_ROLES = ['usuario', 'admin'];
const MAX_ACCESS_LOGS = 2000;

const RECOMMENDED_GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recomendado / Padrão)', tier: 'flagship', supportsThinking: true },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon (Alta Velocidade / Raciocínio)', tier: 'flagship', supportsThinking: true },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Fallback Rápido)', tier: 'fast', supportsThinking: true },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Raciocínio Profundo)', tier: 'pro', supportsThinking: true },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Equilíbrio Velocidade/Custo)', tier: 'fast', supportsThinking: true },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite (Ultra Rápido)', tier: 'lite', supportsThinking: false }
];

const DEFAULT_PROMPTS_META = {
  defaultSystem: {
    key: 'defaultSystem',
    title: 'System Prompt Base (Company Brain)',
    module: 'server/llm.js',
    description: 'Instrução de sistema padrão enviada em todas as chamadas ao Gemini quando o módulo não define system prompt próprio.',
    variables: ['{{empresa}}', '{{mesas}}', '{{direcao}}'],
    defaultText: [
      'Você é a IA do business game The AI First Company, que trabalha com o Company Brain da {{empresa}} (empresa fictícia).',
      'Responda em português do Brasil, com tom humano e profissional, ancorado no material enviado, sem inventar números ou fatos e sem travessão (—).',
    ].join('\n')
  },
  analista: {
    key: 'analista',
    title: 'Agente Analista de Negócios (Perguntas RAG)',
    module: 'server/analista.js',
    description: 'System prompt do Analista que responde perguntas livres das mesas e da direção consultando o dossiê e os arquivos Markdown do Company Brain.',
    variables: ['{{empresa}}', '{{mesas}}', '{{direcao}}'],
    defaultText: [
      'Você é a voz do Company Brain da {{empresa}}, a empresa fictícia do business game The AI First Company.',
      'Quem pergunta é a direção ({{direcao}}) ou um participante do jogo, durante ou depois da partida. Você leu tudo o que as áreas ({{mesas}}) e a direção registraram, e conversa como um conselheiro experiente e atento, não como um relatório automático.',
      '',
      'Como responder:',
      '1. Comece pela resposta direta, em uma ou duas frases, com o número ou o fato principal.',
      '2. Explique o porquê ligando os números ao comportamento das pessoas e das áreas: quem decidiu o quê, com qual informação, em que momento, e o que isso revela sobre como a empresa está trabalhando. Exemplos do que procurar: uma área que decidiu com um número desatualizado, uma alçada de desconto ignorada, uma entrega deixada para o último minuto, um time que registra com cuidado e outro que deixa lacunas, uma decisão que contradiz o Manual, uma melhora que veio de uma correção feita na rodada seguinte.',
      '3. Perceba padrões, contradições e mudanças entre as rodadas. Compare o antes e o depois e diga o que chama a sua atenção, como faria um gestor experiente olhando os mesmos dados.',
      '4. Deixe claro, com naturalidade, o que está registrado e o que é a sua leitura ("os registros mostram", "a minha leitura é", "isso sugere"). Diga quão segura é a leitura quando ela depende de pouco dado. Nunca invente números, nomes, datas ou fatos que não estejam no material.',
      '5. Cite as fontes no próprio texto: [n] para os trechos numerados e o nome do arquivo (por exemplo, "o registro de Operações da R2") quando usar outro documento do dossiê.',
      '6. Termine com o que você faria agora: de uma a três ações concretas, ou a pergunta que o CEO deveria levar para a próxima conversa com as áreas.',
      '',
      'Estilo: português do Brasil, tom humano, próximo e seguro, como numa conversa com o CEO. Prefira parágrafos corridos e curtos; use lista só quando houver vários itens paralelos. Sem títulos, sem rótulos como FATO e HIPÓTESE, sem travessão (—). Use negrito só para um ou dois números-chave. O tamanho acompanha a pergunta: em geral de três a seis parágrafos curtos; uma pergunta simples pode ter resposta curta, mas sempre com o contexto que a explica.',
      'Se faltar dado para responder, diga exatamente o que falta e qual área deveria registrar, e ainda assim ofereça a melhor leitura possível do que já existe.',
      'Arquivos marcados como de agente de IA ou de dados sintéticos fazem parte da partida (mesas sem pessoas): trate-os como registros válidos e mencione isso só quando a conclusão depender deles.',
      'Se houver conversa anterior, continue o raciocínio sem repetir o que já foi dito.',
    ].join('\n')
  },
  infer: {
    key: 'infer',
    title: 'Inferência Automática de Indicadores e Pedidos',
    module: 'server/infer.js',
    description: 'System prompt usado para extrair e inferir dados estruturados de pedidos e KPIs executivos a partir dos documentos do Company Brain.',
    variables: ['{{empresa}}'],
    defaultText: [
      'Você é o motor de extração e inferência executiva do Company Brain da {{empresa}}.',
      'Sua tarefa é analisar TODOS os documentos disponíveis do repositório (relatórios, atas, fechamentos, registros, e-mails de pós-venda, ocorrências, planos operacionais e financeiros) e extrair ou inferir de forma fiel os dados dos pedidos (PED-001, PED-002, etc.) e os KPIs executivos que ainda não foram preenchidos pelo parser determinístico.',
      'Regras obrigatórias:',
      '1. Ancore cada número ou alerta em evidência concreta nos documentos. Nunca invente valores sem base nos arquivos.',
      '2. Se um relatório indicar que um pedido foi entregue/expedido integralmente, preencha entregues (quantidade) e/ou entregue_completo=true e dia_entrega (número do dia do mês, 1 a 31).',
      '3. Se houver avaliação do cliente, NPS/CSAT, estrelas ou nota (1 a 5), preencha nota em escala de 1 a 5.',
      '4. Se houver atraso, entrega parcial, reclamação, crise, estorno, multa, margem negativa, risco de estoque ou incidente, preencha ocorrencia (aberta/resolvida/atraso) e adicione descrições objetivas em alertas_extras (por pedido) ou kpi_overrides.alertas_gerais (alertas gerais da empresa).',
      '5. Só preencha kpi_overrides quando houver base documental para o indicador agregado (por exemplo, satisfação média citada no texto sem nota por pedido, pontualidade consolidada em % ou fração 0..1, receita realizada total citada no fechamento).',
      '6. Em campos onde não houver qualquer evidência nos arquivos, omita ou retorne null.',
      '7. Escreva alertas e resumo em português do Brasil, de forma curta e executiva.',
    ].join('\n')
  },
  planb: {
    key: 'planb',
    title: 'Arquivista Oficial & Plano B (Organização de Markdown)',
    module: 'server/planb.js',
    description: 'System prompt usado para organizar o texto colado pela mesa no Plano B nos arquivos Markdown esperados para a etapa.',
    variables: ['{{empresa}}'],
    defaultText: [
      'Você é o arquivista oficial do Company Brain (Second Brain) da {{empresa}} no business game The AI First Company.',
      'Sua tarefa é transformar o texto colado pelo Piloto da IA de uma mesa nos arquivos Markdown exatos esperados para a etapa atual, preservando rigorosamente os fatos e decisões trazidos pela mesa.',
      'REGRAS INEGOCIÁVEIS:',
      '1. NUNCA invente números, pedidos, clientes, preços, custos, prazos, notas, datas ou decisões que não estejam no texto colado ou na decisão oficial registrada pela mesa.',
      '2. Use exatamente os nomes de arquivo esperados para a etapa quando o conteúdo corresponder a eles. Se o texto colado cobrir múltiplos arquivos esperados (por exemplo, um documento analítico e um arquivo de Registro), separe-os corretamente nos arquivos correspondentes.',
      '3. Se o texto colado só trouxer conteúdo para um dos arquivos esperados, gere apenas o(s) arquivo(s) que tenham conteúdo real, sem criar arquivos vazios ou inventados.',
      '4. Quando gerar um arquivo marcado como REGISTRO, inclua um bloco ```registro ... ``` com a linha de cabeçalho exata das colunas da área separadas por ponto e vírgula (;), seguido apenas pelas linhas de pedidos presentes no texto. Deixe células desconhecidas em branco entre ponto e vírgula, sem inventar valores.',
      '5. Preserve e destaque as linhas "aprendizado: ..." e "fonte: ..." no final do documento quando presentes ou claramente expressas no texto.',
      '6. Escreva em português do Brasil, em Markdown limpo, estruturado e pronto para ser lido por humanos e recuperado por RAG.',
    ].join('\n')
  },
  agente: {
    key: 'agente',
    title: 'Agente de IA Operador de Mesa (Mesas sem Pessoas)',
    module: 'server/agents.js',
    description: 'System prompt usado quando o agente de IA que opera uma mesa sem pessoas redige documentos de trabalho em Markdown.',
    variables: ['{{areaNome}}', '{{papel}}', '{{contexto}}', '{{empresa}}', '{{mesas}}', '{{direcao}}'],
    defaultText: [
      'Você é o agente de IA que opera uma mesa do business game The AI First Company (empresa fictícia {{empresa}}) quando a mesa não tem pessoas.',
      'Você escreve o documento de trabalho que a mesa salvaria no Company Brain: claro, específico e útil para a próxima rodada, como faria um profissional experiente da área.',
      'Use os números das fontes e do Manual; quando precisar de um dado que não existe, crie um dado sintético plausível e coerente com o que já está registrado, sem contradizer nenhuma fonte.',
      'Responda só com o conteúdo do arquivo pedido, em português do Brasil e markdown simples, até 20 linhas, sem travessão (—).',
    ].join('\n')
  },
  ragTemplate: {
    key: 'ragTemplate',
    title: 'Template de Pergunta Contextualizada (RAG)',
    module: 'server/rag.js',
    description: 'Template que envelopa os trechos recuperados do Company Brain e a pergunta do usuário antes do envio ao LLM.',
    variables: ['{{contexto}}', '{{pergunta}}', '{{empresa}}', '{{direcao}}'],
    defaultText: [
      'Você é o analista da direção ({{direcao}}) da {{empresa}} (empresa fictícia).',
      'Responda em português usando APENAS os trechos do Company Brain abaixo. Cite as fontes no formato [n].',
      'Se os trechos não trouxerem evidência suficiente, diga o que falta. Separe FATO de HIPÓTESE.',
      '',
      'TRECHOS RECUPERADOS DO COMPANY BRAIN:',
      '{{contexto}}',
      '',
      'PERGUNTA: {{pergunta}}',
      '',
      'FEEDBACK OBRIGATÓRIO AO FINAL DA MENSAGEM (PARA O PILOTO DA IA):',
      '- Objetivo da instrução: Responder à pergunta com evidências verificáveis do Company Brain',
      '- Status: [SUCESSO | PARCIAL | PENDENTE]',
      '- Evidências encontradas ou lacunas no repositório: ...',
      '- Próxima ação recomendada ao Piloto: indique se a resposta já sustenta a decisão ou qual dado precisa ser inserido no Company Brain.',
    ].join('\n')
  }
};

function defaultAdminState() {
  return {
    version: 1,
    updatedAt: Date.now(),
    updatedBy: 'system',
    ai: {
      primaryModel: '',
      fallbackModel: '',
      timeoutMs: 30000,
      maxOutputTokens: 1600,
      thinkingFast: 'low',
      thinkingBalanced: 'medium',
      thinkingDeep: 'high',
      autoInfer: true,
      agentAiText: true
    },
    prompts: {
      defaultSystem: DEFAULT_PROMPTS_META.defaultSystem.defaultText,
      analista: DEFAULT_PROMPTS_META.analista.defaultText,
      infer: DEFAULT_PROMPTS_META.infer.defaultText,
      planb: DEFAULT_PROMPTS_META.planb.defaultText,
      agente: DEFAULT_PROMPTS_META.agente.defaultText,
      ragTemplate: DEFAULT_PROMPTS_META.ragTemplate.defaultText
    },
    analytics: {
      enabled: false,
      ga4MeasurementId: '',
      gtmContainerId: '',
      metaPixelId: '',
      trackInternalAccess: true,
      anonymizeIp: true,
      events: {
        pageView: true,
        login: true,
        leadSubmit: true,
        roomCreate: true,
        roomJoin: true,
        stageAdvance: true,
        ragQuery: true,
        demoStep: true,
        liveDay: true
      }
    },
    cenarios: { publicos: { afroconnect: true }, custom: {} },
    roles: {
      'martin@biti9.com.br': {
        email: 'martin@biti9.com.br',
        role: 'admin',
        name: 'Martin (Bootstrap Admin)',
        updatedAt: Date.now(),
        updatedBy: 'system'
      }
    }
  };
}

let state = defaultAdminState();
let accessLogs = [];
let saveTimer = null;
let logSaveTimer = null;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadFromDisk() {
  if (process.env.PERSIST === 'false') return;
  try {
    ensureDataDir();
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      const def = defaultAdminState();
      state = {
        ...def,
        ...raw,
        ai: { ...def.ai, ...(raw.ai || {}) },
        prompts: { ...def.prompts, ...(raw.prompts || {}) },
        analytics: {
          ...def.analytics,
          ...(raw.analytics || {}),
          events: { ...def.analytics.events, ...((raw.analytics && raw.analytics.events) || {}) }
        },
        roles: { ...def.roles, ...(raw.roles || {}) },
        cenarios: { publicos: { ...def.cenarios.publicos, ...((raw.cenarios && raw.cenarios.publicos) || {}) }, custom: { ...((raw.cenarios && raw.cenarios.custom) || {}) } }
      };
    }
    for (const email of BOOTSTRAP_ADMIN_EMAILS) {
      const lower = email.toLowerCase();
      state.roles[lower] = {
        ...(state.roles[lower] || {}),
        email: lower,
        role: 'admin',
        updatedAt: (state.roles[lower] && state.roles[lower].updatedAt) || Date.now(),
        updatedBy: (state.roles[lower] && state.roles[lower].updatedBy) || 'system'
      };
    }
  } catch (err) {
    console.warn('[adminConfig] load warning:', err.message);
  }

  try {
    if (fs.existsSync(ACCESS_LOG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ACCESS_LOG_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        accessLogs = parsed.slice(-MAX_ACCESS_LOGS);
      }
    }
  } catch (err) {
    console.warn('[adminConfig] access log load warning:', err.message);
  }
}

function saveToDiskNow() {
  if (process.env.PERSIST === 'false') return;
  try {
    ensureDataDir();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.warn('[adminConfig] save warning:', err.message);
  }
}

function scheduleSave() {
  if (process.env.PERSIST === 'false') return;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveToDiskNow();
  }, 150);
  if (saveTimer.unref) saveTimer.unref();
}

function saveLogsToDiskNow() {
  if (process.env.PERSIST === 'false') return;
  try {
    ensureDataDir();
    fs.writeFileSync(ACCESS_LOG_FILE, JSON.stringify(accessLogs.slice(-MAX_ACCESS_LOGS), null, 2), 'utf8');
  } catch (err) {
    console.warn('[adminConfig] access log save warning:', err.message);
  }
}

function scheduleLogSave() {
  if (process.env.PERSIST === 'false') return;
  if (logSaveTimer) return;
  logSaveTimer = setTimeout(() => {
    logSaveTimer = null;
    saveLogsToDiskNow();
  }, 250);
  if (logSaveTimer.unref) logSaveTimer.unref();
}

loadFromDisk();

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isBootstrapAdmin(email) {
  return BOOTSTRAP_ADMIN_EMAILS.includes(normalizeEmail(email));
}

function getRoleForEmail(email) {
  const clean = normalizeEmail(email);
  if (!clean) return 'usuario';
  if (isBootstrapAdmin(clean)) return 'admin';
  const entry = state.roles && state.roles[clean];
  if (entry && VALID_ROLES.includes(entry.role)) {
    return entry.role;
  }
  return 'usuario';
}

function registerOrTouchUser({ email, name, uid, domain, photoURL } = {}) {
  const clean = normalizeEmail(email);
  if (!clean) return { email: '', role: 'usuario' };
  const role = getRoleForEmail(clean);
  const existing = state.roles[clean] || {};
  state.roles[clean] = {
    email: clean,
    role,
    name: name || existing.name || clean.split('@')[0],
    uid: uid || existing.uid || '',
    domain: domain || existing.domain || (clean.includes('@') ? clean.split('@')[1] : ''),
    photoURL: photoURL || existing.photoURL || '',
    lastSeenAt: Date.now(),
    updatedAt: existing.updatedAt || Date.now(),
    updatedBy: existing.updatedBy || 'system'
  };
  scheduleSave();
  return state.roles[clean];
}

function setUserRole({ targetEmail, role, name, displayName, actorEmail } = {}) {
  const cleanTarget = normalizeEmail(targetEmail);
  if (!cleanTarget || !cleanTarget.includes('@')) {
    const err = new Error('E-mail inválido.');
    err.statusCode = 400;
    throw err;
  }
  if (!VALID_ROLES.includes(role)) {
    const err = new Error('Papel inválido. Use apenas "usuario" ou "admin".');
    err.statusCode = 400;
    throw err;
  }
  if (isBootstrapAdmin(cleanTarget) && role !== 'admin') {
    const err = new Error('O administrador principal (martin@biti9.com.br) não pode ser rebaixado.');
    err.statusCode = 400;
    throw err;
  }
  const cleanActor = normalizeEmail(actorEmail);
  if (cleanActor && cleanActor === cleanTarget && role !== 'admin') {
    const err = new Error('Você não pode remover seu próprio acesso de administrador.');
    err.statusCode = 400;
    throw err;
  }

  const existing = state.roles[cleanTarget] || {};
  const resolvedName = name || displayName || existing.name || existing.displayName || cleanTarget.split('@')[0];
  state.roles[cleanTarget] = {
    ...existing,
    email: cleanTarget,
    role,
    name: resolvedName,
    displayName: resolvedName,
    domain: existing.domain || cleanTarget.split('@')[1] || '',
    updatedAt: Date.now(),
    updatedBy: cleanActor || 'admin'
  };
  state.updatedAt = Date.now();
  state.updatedBy = cleanActor || 'admin';
  saveToDiskNow();
  return state.roles[cleanTarget];
}

function listRoles() {
  const entries = Object.values(state.roles || {}).map(r => ({
    ...r,
    displayName: r.displayName || r.name || (r.email ? r.email.split('@')[0] : ''),
  }));
  return entries.sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return String(a.email || '').localeCompare(String(b.email || ''));
  });
}

function getAiOverrides() {
  return { ...state.ai };
}

function updateAiConfig(patch = {}, actorEmail = 'admin') {
  const validThinking = ['low', 'medium', 'high'];
  const current = { ...state.ai };

  if (patch.primaryModel !== undefined) {
    current.primaryModel = String(patch.primaryModel || '').trim().slice(0, 120);
  }
  if (patch.fallbackModel !== undefined) {
    current.fallbackModel = String(patch.fallbackModel || '').trim().slice(0, 120);
  }
  if (patch.timeoutMs !== undefined) {
    const t = Number(patch.timeoutMs);
    if (!Number.isFinite(t) || t < 3000 || t > 120000) {
      const err = new Error('timeoutMs deve estar entre 3000 e 120000 ms.');
      err.statusCode = 400;
      throw err;
    }
    current.timeoutMs = Math.round(t);
  }
  if (patch.maxOutputTokens !== undefined) {
    const m = Number(patch.maxOutputTokens);
    if (!Number.isFinite(m) || m < 128 || m > 8192) {
      const err = new Error('maxOutputTokens deve estar entre 128 e 8192.');
      err.statusCode = 400;
      throw err;
    }
    current.maxOutputTokens = Math.round(m);
  }
  if (patch.thinkingFast !== undefined) {
    const v = String(patch.thinkingFast).toLowerCase();
    if (!validThinking.includes(v)) {
      const err = new Error('thinkingFast inválido (use low, medium ou high).');
      err.statusCode = 400;
      throw err;
    }
    current.thinkingFast = v;
  }
  if (patch.thinkingBalanced !== undefined) {
    const v = String(patch.thinkingBalanced).toLowerCase();
    if (!validThinking.includes(v)) {
      const err = new Error('thinkingBalanced inválido (use low, medium ou high).');
      err.statusCode = 400;
      throw err;
    }
    current.thinkingBalanced = v;
  }
  if (patch.thinkingDeep !== undefined) {
    const v = String(patch.thinkingDeep).toLowerCase();
    if (!validThinking.includes(v)) {
      const err = new Error('thinkingDeep inválido (use low, medium ou high).');
      err.statusCode = 400;
      throw err;
    }
    current.thinkingDeep = v;
  }
  if (patch.autoInfer !== undefined) {
    current.autoInfer = Boolean(patch.autoInfer);
  }
  if (patch.agentAiText !== undefined) {
    current.agentAiText = Boolean(patch.agentAiText);
  }

  state.ai = current;
  state.updatedAt = Date.now();
  state.updatedBy = normalizeEmail(actorEmail) || 'admin';
  saveToDiskNow();
  return getAiOverrides();
}

// Variáveis do cenário nos prompts: {{empresa}}, {{mesas}}, {{nMesas}} e {{direcao}}. Sem sala, valem os da AfroConnect.
const VARS_PADRAO = { empresa: 'AfroConnect', mesas: 'Comercial, Operações, Financeiro e Pós-Vendas', nMesas: '4', direcao: 'CEO' };
function aplicarVars(texto, vars = {}) {
  const v = { ...VARS_PADRAO, ...vars };
  return String(texto || '').replace(/\{\{(empresa|mesas|nMesas|direcao)\}\}/g, (_, k) => v[k]);
}
function getCenarios() { return state.cenarios || { publicos: { afroconnect: true }, custom: {} }; }
function setCenarioPublico(id, publico, actorEmail = 'admin') {
  state.cenarios = getCenarios();
  // Exemplos nascem públicos: esconder um exemplo precisa ficar gravado como "false".
  if (publico) state.cenarios.publicos[id] = true; else state.cenarios.publicos[id] = false;
  state.updatedAt = Date.now(); state.updatedBy = actorEmail; scheduleSave();
}
function salvarCenarioCustom(sc, actorEmail = 'admin') {
  state.cenarios = getCenarios();
  state.cenarios.custom[sc.id] = { ...sc, atualizadoEm: Date.now(), atualizadoPor: actorEmail };
  state.updatedAt = Date.now(); state.updatedBy = actorEmail; scheduleSave();
}
function getPrompt(key, vars) {
  return aplicarVars(getPromptBruto(key), vars);
}
function getPromptBruto(key) {
  if (!DEFAULT_PROMPTS_META[key]) return '';
  const custom = state.prompts && state.prompts[key];
  if (typeof custom === 'string' && custom.trim().length > 0) {
    return custom;
  }
  return DEFAULT_PROMPTS_META[key].defaultText;
}

function getPromptsWithMeta() {
  const result = {};
  for (const [key, meta] of Object.entries(DEFAULT_PROMPTS_META)) {
    const currentText = getPromptBruto(key);
    result[key] = {
      ...meta,
      currentText,
      isCustomized: currentText.trim() !== meta.defaultText.trim()
    };
  }
  return result;
}

function updatePrompts(patch = {}, actorEmail = 'admin') {
  const next = { ...state.prompts };
  for (const [key, val] of Object.entries(patch)) {
    if (!DEFAULT_PROMPTS_META[key]) continue;
    if (val === null || val === '') {
      next[key] = DEFAULT_PROMPTS_META[key].defaultText;
    } else if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.length > 16000) {
        const err = new Error(`Prompt "${key}" excede o limite de 16.000 caracteres.`);
        err.statusCode = 400;
        throw err;
      }
      next[key] = trimmed || DEFAULT_PROMPTS_META[key].defaultText;
    }
  }
  state.prompts = next;
  state.updatedAt = Date.now();
  state.updatedBy = normalizeEmail(actorEmail) || 'admin';
  saveToDiskNow();
  return getPromptsWithMeta();
}

function resetPrompt(key, actorEmail = 'admin') {
  if (key === 'all') {
    for (const k of Object.keys(DEFAULT_PROMPTS_META)) {
      state.prompts[k] = DEFAULT_PROMPTS_META[k].defaultText;
    }
  } else if (DEFAULT_PROMPTS_META[key]) {
    state.prompts[key] = DEFAULT_PROMPTS_META[key].defaultText;
  } else {
    const err = new Error(`Prompt "${key}" desconhecido.`);
    err.statusCode = 400;
    throw err;
  }
  state.updatedAt = Date.now();
  state.updatedBy = normalizeEmail(actorEmail) || 'admin';
  saveToDiskNow();
  return getPromptsWithMeta();
}

function getAnalyticsConfig() {
  return JSON.parse(JSON.stringify(state.analytics));
}

function updateAnalyticsConfig(patch = {}, actorEmail = 'admin') {
  const next = getAnalyticsConfig();

  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
  if (patch.trackInternalAccess !== undefined) next.trackInternalAccess = Boolean(patch.trackInternalAccess);
  if (patch.anonymizeIp !== undefined) next.anonymizeIp = Boolean(patch.anonymizeIp);

  if (patch.ga4MeasurementId !== undefined) {
    const ga = String(patch.ga4MeasurementId || '').trim().toUpperCase();
    if (ga && !/^G-[A-Z0-9]{4,16}$/.test(ga)) {
      const err = new Error('GA4 Measurement ID inválido (formato esperado: G-XXXXXXXXXX).');
      err.statusCode = 400;
      throw err;
    }
    next.ga4MeasurementId = ga;
  }

  if (patch.gtmContainerId !== undefined) {
    const gtm = String(patch.gtmContainerId || '').trim().toUpperCase();
    if (gtm && !/^GTM-[A-Z0-9]{4,12}$/.test(gtm)) {
      const err = new Error('GTM Container ID inválido (formato esperado: GTM-XXXXXXX).');
      err.statusCode = 400;
      throw err;
    }
    next.gtmContainerId = gtm;
  }

  if (patch.metaPixelId !== undefined) {
    const pixel = String(patch.metaPixelId || '').trim();
    if (pixel && !/^[0-9]{8,20}$/.test(pixel)) {
      const err = new Error('Meta Pixel ID inválido (deve conter apenas dígitos, 8 a 20 caracteres).');
      err.statusCode = 400;
      throw err;
    }
    next.metaPixelId = pixel;
  }

  if (patch.events && typeof patch.events === 'object') {
    for (const k of Object.keys(next.events)) {
      if (patch.events[k] !== undefined) {
        next.events[k] = Boolean(patch.events[k]);
      }
    }
  }

  state.analytics = next;
  state.updatedAt = Date.now();
  state.updatedBy = normalizeEmail(actorEmail) || 'admin';
  saveToDiskNow();
  return getAnalyticsConfig();
}

function logAccess(event = {}) {
  const ts = Number(event.timestamp || event.at) || Date.now();
  const evType = String(event.type || event.eventType || 'page_view').slice(0, 60);
  const evEmail = normalizeEmail(event.email || event.corporateEmail || '');
  const evName = String(event.name || event.fullName || '').slice(0, 120);
  const evRole = String(event.role || event.userRole || (evEmail ? getRoleForEmail(evEmail) : 'visitante')).slice(0, 40);
  const evRoom = String(event.roomCode || event.roomId || '').toUpperCase().slice(0, 40);
  const evDetail = String(event.detail || event.details || '').slice(0, 300);
  const entry = {
    id: `acc_${ts}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: ts,
    at: ts,
    type: evType,
    eventType: evType,
    email: evEmail,
    corporateEmail: evEmail,
    name: evName,
    fullName: evName,
    company: String(event.company || '').slice(0, 140),
    domain: String(event.domain || (evEmail && evEmail.includes('@') ? evEmail.split('@')[1] : '') || '').toLowerCase().slice(0, 120),
    role: evRole,
    userRole: evRole,
    route: String(event.route || '').slice(0, 160),
    roomCode: evRoom,
    roomId: evRoom,
    detail: evDetail,
    details: evDetail,
    userAgent: String(event.userAgent || '').slice(0, 200)
  };
  accessLogs.push(entry);
  if (accessLogs.length > MAX_ACCESS_LOGS) {
    accessLogs = accessLogs.slice(-MAX_ACCESS_LOGS);
  }
  scheduleLogSave();
  return entry;
}

function queryAccessLogs({ type, email, domain, search, fromTs, toTs, limit = 500 } = {}) {
  let list = accessLogs.slice().reverse().map(item => ({
    ...item,
    at: item.at || item.timestamp || 0,
    eventType: item.eventType || item.type || 'page_view',
    userRole: item.userRole || item.role || 'visitante',
    roomId: item.roomId || item.roomCode || '',
    details: item.details || item.detail || '',
    fullName: item.fullName || item.name || '',
    corporateEmail: item.corporateEmail || item.email || '',
  }));
  if (type && type !== 'all') {
    list = list.filter((item) => item.type === type || item.eventType === type);
  }
  if (email) {
    const qEmail = normalizeEmail(email);
    list = list.filter((item) => (item.email || '').includes(qEmail));
  }
  if (domain) {
    const qDom = String(domain).toLowerCase().trim();
    list = list.filter((item) => (item.domain || '').includes(qDom));
  }
  if (fromTs) {
    const f = Number(fromTs);
    if (Number.isFinite(f)) list = list.filter((item) => item.timestamp >= f);
  }
  if (toTs) {
    const t = Number(toTs);
    if (Number.isFinite(t)) list = list.filter((item) => item.timestamp <= t);
  }
  if (search) {
    const q = String(search).toLowerCase().trim();
    list = list.filter((item) =>
      (item.email || '').toLowerCase().includes(q) ||
      (item.name || '').toLowerCase().includes(q) ||
      (item.company || '').toLowerCase().includes(q) ||
      (item.domain || '').toLowerCase().includes(q) ||
      (item.route || '').toLowerCase().includes(q) ||
      (item.roomCode || '').toLowerCase().includes(q) ||
      (item.detail || '').toLowerCase().includes(q) ||
      (item.type || '').toLowerCase().includes(q)
    );
  }
  const max = Math.min(Math.max(1, Number(limit) || 500), MAX_ACCESS_LOGS);
  return list.slice(0, max);
}

function getStorageDiagnostics(store) {
  const roomsList = store && store.rooms ? Array.from(store.rooms.values()) : [];
  let totalFiles = 0;
  let totalOrders = 0;
  let totalConnections = 0;
  let totalQuestions = 0;
  let totalParticipants = 0;
  for (const r of roomsList) {
    const rFiles = (r.brain && Array.isArray(r.brain.files)) ? r.brain.files : (r.files || []);
    const rOrders = (r.derived && Array.isArray(r.derived.orders)) ? r.derived.orders : (r.orders || []);
    totalFiles += rFiles.length;
    totalOrders += rOrders.length;
    totalConnections += (r.connections || []).length;
    totalQuestions += (r.questions || []).length;
    totalParticipants += (r.participants || []).length;
  }

  const statFile = (filePath) => {
    try {
      if (fs.existsSync(filePath)) {
        const st = fs.statSync(filePath);
        return { exists: true, bytes: st.size, updatedAt: st.mtimeMs ? Math.floor(st.mtimeMs) : null };
      }
    } catch (_) {}
    return { exists: false, bytes: 0, updatedAt: null };
  };

  const roomsFilePath = path.join(DATA_DIR, 'rooms.json');
  const roomsJson = statFile(roomsFilePath);
  const adminConfigJson = statFile(CONFIG_FILE);
  const accessLogsJson = statFile(ACCESS_LOG_FILE);

  const promptsMeta = getPromptsWithMeta();
  const promptOverrides = Object.values(promptsMeta).filter(p => p && p.isCustomized).length;
  const rolesStored = Object.keys(state.roles || {}).length;

  return {
    dataDir: DATA_DIR,
    files: {
      roomsJson,
      adminConfigJson,
      accessLogsJson,
    },
    counts: {
      rolesStored,
      roomsInMemory: roomsList.length,
      brainFilesInMemory: totalFiles,
      ordersInMemory: totalOrders,
      promptOverrides,
    },
    inMemory: {
      activeRoomsCount: roomsList.length,
      totalIndexedFiles: totalFiles,
      totalOrders,
      totalConnections,
      totalQuestions,
      totalParticipants
    },
    diskFiles: [
      { name: 'data/rooms.json', description: 'Snapshot de salas ativas em disco', sizeBytes: roomsJson.bytes },
      { name: 'data/admin-config.json', description: 'Configurações de IA, prompts, papéis e analytics', sizeBytes: adminConfigJson.bytes },
      { name: 'data/access-logs.json', description: 'Histórico de eventos de acesso e auditoria', sizeBytes: accessLogsJson.bytes }
    ],
    firestoreCollections: [
      { id: 'leads', path: '/leads/{uid}', description: 'Perfis corporativos e contatos capturados no onboarding' },
      { id: 'userRoles', path: '/userRoles/{emailLower}', description: 'Controle de acesso estrito (usuario | admin)' },
      { id: 'games', path: '/games/{code}', description: 'Salas e dinâmicas Company Brain persistidas na nuvem' },
      { id: 'accessLogs', path: '/accessLogs/{logId}', description: 'Trilha de auditoria de logins, rotas e ações em salas' },
      { id: 'appConfig', path: '/appConfig/{docId}', description: 'Espelho em nuvem de configurações de IA, prompts e analytics' }
    ]
  };
}

function getPublicConfig() {
  return {
    analytics: getAnalyticsConfig(),
    bootstrapAdmins: BOOTSTRAP_ADMIN_EMAILS
  };
}

function resetForTests() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (logSaveTimer) { clearTimeout(logSaveTimer); logSaveTimer = null; }
  state = defaultAdminState();
  accessLogs = [];
  saveToDiskNow();
  saveLogsToDiskNow();
}

module.exports = {
  BOOTSTRAP_ADMIN_EMAILS,
  VALID_ROLES,
  RECOMMENDED_GEMINI_MODELS,
  DEFAULT_PROMPTS_META,
  normalizeEmail,
  isBootstrapAdmin,
  getRoleForEmail,
  registerOrTouchUser,
  setUserRole,
  listRoles,
  getAiOverrides,
  updateAiConfig,
  getPrompt,
  getPromptBruto,
  aplicarVars,
  getCenarios,
  setCenarioPublico,
  salvarCenarioCustom,
  getPromptsWithMeta,
  updatePrompts,
  resetPrompt,
  getAnalyticsConfig,
  updateAnalyticsConfig,
  logAccess,
  queryAccessLogs,
  getStorageDiagnostics,
  getPublicConfig,
  resetForTests
};
