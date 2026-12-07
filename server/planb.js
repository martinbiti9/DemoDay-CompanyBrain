// Motor de organização e armazenamento do Plano B com IA (Gemini) para o Second Brain.
// Recebe o texto colado pelo piloto da mesa, interpreta o objetivo da rodada e os arquivos esperados,
// estrutura sem inventar dados e devolve os arquivos prontos para gravar no repositório escolhido.
const { Type } = require('@google/genai');
const llm = require('./llm');

const MAX_INPUT_CHARS = 120000;
const MAX_TOTAL_OUT_CHARS = 200000;
const MAX_FILES = 6;

const PLANB_SYSTEM_INSTRUCTION = [
  'Você é o arquivista oficial do Company Brain (Second Brain) da AfroConnect no business game The AI First Company.',
  'Sua tarefa é transformar o texto colado pelo Piloto da IA de uma mesa nos arquivos Markdown exatos esperados para a etapa atual, preservando rigorosamente os fatos e decisões trazidos pela mesa.',
  'REGRAS INEGOCIÁVEIS:',
  '1. NUNCA invente números, pedidos, clientes, preços, custos, prazos, notas, datas ou decisões que não estejam no texto colado ou na decisão oficial registrada pela mesa.',
  '2. Use exatamente os nomes de arquivo esperados para a etapa quando o conteúdo corresponder a eles. Se o texto colado cobrir múltiplos arquivos esperados (por exemplo, um documento analítico e um arquivo de Registro), separe-os corretamente nos arquivos correspondentes.',
  '3. Se o texto colado só trouxer conteúdo para um dos arquivos esperados, gere apenas o(s) arquivo(s) que tenham conteúdo real, sem criar arquivos vazios ou inventados.',
  '4. Quando gerar um arquivo marcado como REGISTRO, inclua um bloco ```registro ... ``` com a linha de cabeçalho exata das colunas da área separadas por ponto e vírgula (;), seguido apenas pelas linhas de pedidos presentes no texto. Deixe células desconhecidas em branco entre ponto e vírgula, sem inventar valores.',
  '5. Preserve e destaque as linhas "aprendizado: ..." e "fonte: ..." no final do documento quando presentes ou claramente expressas no texto.',
  '6. Escreva em português do Brasil, em Markdown limpo, estruturado e pronto para ser lido por humanos e recuperado por RAG.',
].join('\n');

const PLANB_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    resumo: {
      type: Type.STRING,
      description: 'Resumo curto (1-2 frases em português) explicando como o conteúdo foi organizado nos arquivos do Second Brain.',
    },
    files: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          filename: {
            type: Type.STRING,
            description: 'Nome do arquivo com extensão .md, sem barras nem subpastas.',
          },
          content: {
            type: Type.STRING,
            description: 'Conteúdo completo em Markdown pronto para salvar no repositório do Second Brain.',
          },
        },
        required: ['filename', 'content'],
      },
    },
  },
  required: ['resumo', 'files'],
};

function foldName(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sanitizeFilename(raw, fallback = 'Arquivo.md') {
  const base = String(raw || '')
    .replace(/^.*\//, '')
    .replace(/^.*\\/, '')
    .replace(/\.\./g, '')
    .replace(/[\\/:*?"<>|`#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  const chosen = base || String(fallback || 'Arquivo.md').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Arquivo.md';
  return /\.[a-z0-9]{2,4}$/i.test(chosen) ? chosen : `${chosen}.md`;
}

function alignToExpected(rawName, expectedFiles = []) {
  const clean = sanitizeFilename(rawName, '');
  if (!expectedFiles.length) return clean;
  const fClean = foldName(clean);
  for (const exp of expectedFiles) {
    if (!exp || !exp.nome) continue;
    if (foldName(exp.nome) === fClean) return sanitizeFilename(exp.nome);
    if (exp.match) {
      try {
        if (new RegExp(exp.match, 'i').test(clean)) return sanitizeFilename(exp.nome);
      } catch { /* ignora regex inválida */ }
    }
  }
  return clean;
}

function splitMarkedFiles(text, expectedFiles = []) {
  const src = String(text || '').replace(/\r\n/g, '\n');
  const re = /^#{2,3}\s*ARQUIVO\s*:\s*(.+?)\s*$/gim;
  const matches = [];
  let m;
  while ((m = re.exec(src)) !== null) {
    matches.push({ name: m[1].trim(), start: m.index, contentStart: re.lastIndex });
  }
  if (!matches.length) return [];
  const out = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const end = i + 1 < matches.length ? matches[i + 1].start : src.length;
    const body = src.slice(cur.contentStart, end).trim();
    if (!body) continue;
    const filename = alignToExpected(cur.name, expectedFiles);
    out.push({ filename, content: body });
  }
  return dedupeFiles(out);
}

function pickBestExpectedFilename(text, expectedFiles = [], fallbackName = 'Arquivo.md') {
  if (!expectedFiles || !expectedFiles.length) return sanitizeFilename(fallbackName);
  if (expectedFiles.length === 1) return sanitizeFilename(expectedFiles[0].nome, fallbackName);
  const src = String(text || '');
  const looksLikeRegistro = /```\s*registro\b/i.test(src)
    || /(^|\n)\s*pedido\s*;/i.test(src);
  if (looksLikeRegistro) {
    const reg = expectedFiles.find(f => f.registro);
    if (reg) return sanitizeFilename(reg.nome, fallbackName);
  }
  const nonReg = expectedFiles.find(f => !f.registro);
  return sanitizeFilename((nonReg || expectedFiles[0]).nome, fallbackName);
}

function dedupeFiles(files) {
  const byKey = new Map();
  let totalChars = 0;
  for (const item of files || []) {
    if (!item || typeof item.content !== 'string') continue;
    const content = item.content.trim();
    if (!content) continue;
    const filename = sanitizeFilename(item.filename);
    const key = filename.toLowerCase();
    const roomLeft = MAX_TOTAL_OUT_CHARS - totalChars;
    if (roomLeft <= 0) break;
    const sliced = content.slice(0, roomLeft);
    totalChars += sliced.length;
    if (byKey.has(key)) {
      byKey.get(key).content = `${byKey.get(key).content}\n\n${sliced}`;
    } else if (byKey.size < MAX_FILES) {
      byKey.set(key, { filename, content: sliced });
    }
  }
  return [...byKey.values()];
}

function normalizeAiFiles(rawFiles, expectedFiles = [], fallbackName = 'Arquivo.md') {
  if (!Array.isArray(rawFiles)) return [];
  const mapped = [];
  for (const item of rawFiles) {
    if (!item || typeof item.content !== 'string' || !item.content.trim()) continue;
    const rawName = String(item.filename || '').trim();
    const aligned = rawName
      ? alignToExpected(rawName, expectedFiles)
      : pickBestExpectedFilename(item.content, expectedFiles, fallbackName);
    mapped.push({ filename: aligned, content: item.content.trim() });
  }
  return dedupeFiles(mapped);
}

function buildPlanBPrompt({ stage, areaObj, expectedFiles = [], decision = null, text }) {
  const lines = [
    `MESA: ${areaObj.nome} (Mesa ${areaObj.n} · pasta destino: ${areaObj.pasta})`,
    `ETAPA ATUAL: ${stage ? `${stage.rodada} · ${stage.titulo}` : 'Livre'}`,
  ];
  if (stage && stage.conceito && stage.conceito.nome) {
    lines.push(`OBJETIVO / CONCEITO DA ETAPA: ${stage.conceito.nome} - ${stage.conceito.resumo || ''}`);
  }
  if (Array.isArray(areaObj.colunas) && areaObj.colunas.length) {
    lines.push(`COLUNAS OFICIAIS DO BLOCO \`\`\`registro DESTA ÁREA: ${areaObj.colunas.join(';')}`);
  }
  if (expectedFiles.length) {
    lines.push('ARQUIVOS ESPERADOS PARA ESTA ETAPA:');
    expectedFiles.forEach((f, idx) => {
      lines.push(`${idx + 1}. ${f.nome}${f.registro ? ' [ARQUIVO DE REGISTRO: deve conter bloco ```registro com as colunas acima]' : ' [documento analítico/conhecimento em Markdown]'}`);
    });
  } else {
    lines.push('ARQUIVOS ESPERADOS: defina 1 nome de arquivo descritivo em .md compatível com a etapa.');
  }
  if (decision && (decision.opcao || decision.texto)) {
    lines.push(`DECISÃO OFICIAL REGISTRADA PELO TIME NESTA ETAPA: ${decision.opcao || decision.texto}${decision.porque ? ` | Motivo: ${decision.porque}` : ''}`);
  }
  lines.push(
    '',
    'TEXTO GERADO PELA IA DA MESA (colado pelo piloto no Plano B):',
    '"""',
    String(text || '').trim().slice(0, MAX_INPUT_CHARS),
    '"""',
    '',
    'Organize o texto acima nos arquivos Markdown apropriados para esta etapa e devolva o JSON no formato especificado.',
  );
  return lines.join('\n');
}

async function organizeWithAi({ stage, areaObj, expectedFiles = [], decision = null, text, askJsonFn = llm.askJson }) {
  const adminConfig = require('./adminConfig');
  const clean = String(text || '').trim();
  if (!clean) throw new Error('Cole o texto gerado pela IA antes de salvar.');
  const prompt = buildPlanBPrompt({ stage, areaObj, expectedFiles, decision, text: clean });
  const sysPrompt = adminConfig.getPrompt('planb') || PLANB_SYSTEM_INSTRUCTION;
  const result = await askJsonFn(prompt, {
    systemInstruction: sysPrompt,
    responseSchema: PLANB_RESPONSE_SCHEMA,
    perfil: 'arquivista',
  });
  const fallbackName = pickBestExpectedFilename(clean, expectedFiles, stage ? `${stage.rodada} - ${areaObj.nome}.md` : `${areaObj.nome}.md`);
  const files = normalizeAiFiles(result && result.files, expectedFiles, fallbackName);
  if (!files.length) {
    throw new Error('A IA não conseguiu extrair nenhum arquivo válido do texto colado. Tente colar a resposta completa da IA ou use "Salvar texto direto".');
  }
  const resumo = String((result && result.resumo) || '').trim()
    || `Conteúdo organizado pela IA em ${files.length} arquivo(s) para o Second Brain.`;
  return { resumo, files };
}

module.exports = {
  PLANB_RESPONSE_SCHEMA,
  sanitizeFilename,
  alignToExpected,
  splitMarkedFiles,
  pickBestExpectedFilename,
  normalizeAiFiles,
  buildPlanBPrompt,
  organizeWithAi,
};
