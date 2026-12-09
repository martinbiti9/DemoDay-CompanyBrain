// Company Brain em banco de dados (Firestore em produção, memória em testes).
// Princípios da base de conhecimento aplicados aqui:
//  - O documento original, versionado, é a fonte da verdade. Trechos e vetores são índice derivado,
//    que pode ser apagado e reconstruído (alerta do "Memory Tax" e do MEMOIR: não comprimir a evidência).
//  - Só a versão vigente entra na busca; as anteriores ficam no histórico (knowledge rot).
//  - Busca híbrida: palavras (BM25) + significado (vetores), com filtro de escopo por mesa (GraphRAG:
//    similaridade sozinha erra atribuição).
//  - Toda gravação, leitura pelo conector e ação de gestão entra numa trilha encadeada por hash
//    (proveniência, ISO 15489 e ISO/IEC 42001: provar quem fez o quê).
//  - Descarte só por política, com exportação antes (relatório da Seagate sobre descarte precipitado).
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const rag = require('../rag');
const Emb = require('./embeddings');

function escolherBackend() {
  const v = String(process.env.COMPANY_BRAIN_DB || '').trim().toLowerCase();
  if (v === 'memoria') return require('./memoria');
  if (v === 'firestore') return require('./firestore');
  if (process.env.PERSIST === 'false') return require('./memoria');
  if (process.env.K_SERVICE || process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIRESTORE_EMULATOR_HOST) return require('./firestore');
  return require('./memoria');
}
let backend = escolherBackend();
const cache = new Map();
const agora = () => new Date().toISOString();
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const ZERO = '0'.repeat(64);
const POLITICA_PADRAO = { diasSemUsoParaExpurgo: 90, diasAuditoria: 365 };
let politica = { ...POLITICA_PADRAO };

function estavel(v) {
  if (Array.isArray(v)) return `[${v.map(estavel).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${estavel(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}
function normCaminho(p) {
  const s = String(p || '').replace(/\\/g, '/').split('/').map(x => x.trim()).filter(x => x && x !== '.').join('/');
  if (!s || s.split('/').includes('..')) throw new Error('Caminho inválido no Company Brain');
  return s.slice(0, 300);
}
const docIdDe = path => sha(path).slice(0, 24);
const mimeDe = nome => (/\.md$/i.test(nome) ? 'text/markdown' : /\.csv$/i.test(nome) ? 'text/csv' : /\.json$/i.test(nome) ? 'application/json' : 'text/plain');
const atorSeguro = a => {
  const x = a || {};
  return { tipo: String(x.tipo || 'sistema').slice(0, 20), nome: String(x.nome || 'jogo').slice(0, 80), pid: x.pid || null, ia: x.ia || null, funcao: x.funcao || null, email: x.email || null };
};

function estado(id) {
  if (!cache.has(id)) cache.set(id, { id, brain: null, carregadoEm: 0, trechos: null, bm25: null, fila: Promise.resolve(), vetorizando: false, pipeline: { falhas: 0, ultimoErro: null, ultimaGravacao: null, ultimaIndexacao: null, indiceVetorial: 'desconhecido', buscasMs: [], pausado: false } });
  return cache.get(id);
}
function naFila(st, tarefa) { const p = st.fila.then(tarefa); st.fila = p.catch(() => {}); return p; }

async function carregar(id, forcar = false) {
  const st = estado(id);
  if (!st.brain || forcar || Date.now() - st.carregadoEm > 5 * 60 * 1000) {
    const b = await backend.getBrain(id);
    if (b) { st.brain = b; st.carregadoEm = Date.now(); st.pipeline.pausado = !!b.pausado; }
  }
  if (!st.brain) throw new Error('Company Brain não encontrado no banco');
  return st;
}

// ---------------- Trilha de auditoria ----------------
async function auditarAgora(st, ev) {
  const prev = (st.brain && st.brain.audit) || { seq: 0, hash: ZERO };
  const entrada = {
    seq: prev.seq + 1, em: agora(), brainId: st.id, roomId: (st.brain && st.brain.roomId) || null,
    ator: atorSeguro(ev.ator), acao: String(ev.acao || 'evento').slice(0, 40), alvo: ev.alvo || null, via: ev.via || null,
    detalhes: ev.detalhes || null, hashConteudo: ev.hashConteudo || null, hashAnterior: prev.hash,
  };
  entrada.hash = sha(estavel(entrada));
  const estadoNovo = { seq: entrada.seq, hash: entrada.hash };
  await backend.registrarAuditoria(st.id, entrada, estadoNovo);
  st.brain.audit = estadoNovo;
  return entrada;
}
async function auditar(id, ev) { const st = await carregar(id); return naFila(st, () => auditarAgora(st, ev)); }
async function verificarAuditoria(id) {
  const lista = await backend.todaAuditoria(id);
  let anterior = ZERO;
  for (const e of lista) {
    const { hash, ...resto } = e;
    if (e.hashAnterior !== anterior) return { ok: false, total: lista.length, quebraEm: e.seq, motivo: 'elo com o registro anterior não confere' };
    if (sha(estavel(resto)) !== hash) return { ok: false, total: lista.length, quebraEm: e.seq, motivo: 'conteúdo do registro foi alterado' };
    anterior = hash;
  }
  return { ok: true, total: lista.length, ultimoHash: anterior };
}

// ---------------- Abertura e manifesto ----------------
async function abrir(id, { roomId = null, salaNome = '', modo = 'texto', ator = null } = {}) {
  const st = estado(id);
  let b = await backend.getBrain(id);
  const modoOk = modo === 'vetorizado' ? 'vetorizado' : 'texto';
  if (!b) {
    b = { brainId: id, roomId, salaNome: String(salaNome || '').slice(0, 80), modo: modoOk, criadoEm: agora(), atualizadoEm: agora(), status: 'ativo',
      manifest: {}, contadores: { docs: 0, versoes: 0, trechos: 0 }, audit: { seq: 0, hash: ZERO }, embed: Emb.info(), pausado: false };
    await backend.salvarBrain(id, b);
    st.brain = b; st.carregadoEm = Date.now();
    await naFila(st, () => auditarAgora(st, { ator, acao: 'criar_brain', detalhes: { modo: modoOk, backend: backend.nome } }));
  } else {
    st.brain = b; st.carregadoEm = Date.now(); st.pipeline.pausado = !!b.pausado;
    const patch = {};
    if (roomId && b.roomId !== roomId) patch.roomId = roomId;
    if (salaNome && b.salaNome !== salaNome) patch.salaNome = String(salaNome).slice(0, 80);
    if (b.modo !== modoOk) patch.modo = modoOk;
    if (Object.keys(patch).length) { await backend.salvarBrain(id, patch); Object.assign(st.brain, patch); }
    await naFila(st, () => auditarAgora(st, { ator, acao: 'conectar', detalhes: { modo: modoOk, backend: backend.nome } }));
  }
  if (modoOk === 'vetorizado') agendarVetorizacao(id);
  return resumo(st);
}
function entradas(st) { return Object.entries((st.brain && st.brain.manifest) || {}).map(([docId, e]) => ({ docId, ...e })); }
async function listar(id) {
  const st = await carregar(id);
  return entradas(st).filter(e => !e.excluido).map(e => ({ id: e.docId, path: e.path, name: e.nome, mime: mimeDe(e.nome), size: e.tamanho || 0, modified: e.em, version: `${e.versao}:${String(e.hash).slice(0, 10)}` }));
}
async function ler(id, caminho) {
  const path = normCaminho(caminho);
  const d = await backend.getDoc(id, docIdDe(path));
  if (!d || d.excluido) throw new Error(`Arquivo não encontrado no Company Brain: ${path}`);
  return d.texto || '';
}
async function lerDoc(id, caminho) { return backend.getDoc(id, docIdDe(normCaminho(caminho))); }

// ---------------- Gravação (nova versão) ----------------
async function gravar(id, caminho, texto, meta = {}) {
  const st = await carregar(id);
  const path = normCaminho(caminho);
  const docId = docIdDe(path);
  const conteudo = String(texto == null ? '' : texto).slice(0, 400000);
  return naFila(st, async () => {
    const atual = await backend.getDoc(id, docId);
    const hash = sha(conteudo);
    if (atual && !atual.excluido && atual.hash === hash && !meta.forcarVersao) return { ok: true, igual: true, versao: atual.versao, docId };
    const versao = ((atual && atual.versao) || 0) + 1;
    const em = agora(); const nome = path.split('/').pop(); const area = path.includes('/') ? path.split('/')[0] : 'raiz';
    const ator = atorSeguro(meta.ator);
    const vetor = st.brain.modo === 'vetorizado';
    const doc = { docId, path, nome, area, versao, hash, tamanho: Buffer.byteLength(conteudo), texto: conteudo, em, ator, via: meta.via || 'jogo',
      confirmadoPor: meta.confirmadoPor || null, origem: meta.origem || null, excluido: false, indice: { status: vetor ? 'pendente' : 'texto', em } };
    const versaoDados = { versao, texto: conteudo, hash, em, ator, via: doc.via, confirmadoPor: doc.confirmadoPor, motivo: meta.motivo || null, revertidaDe: meta.revertidaDe || null };
    const manifest = { path, nome, area, versao, hash, tamanho: doc.tamanho, em, excluido: false, via: doc.via, ator: ator.nome };
    const novos = entradas(st).filter(e => e.docId !== docId && !e.excluido).length + 1;
    const contadores = { docs: novos, versoes: ((st.brain.contadores || {}).versoes || 0) + 1 };
    await backend.commitVersao(id, docId, doc, versaoDados, manifest, contadores);
    st.brain.manifest = { ...(st.brain.manifest || {}), [docId]: manifest };
    st.brain.contadores = { ...(st.brain.contadores || {}), ...contadores };
    st.brain.atualizadoEm = em; st.pipeline.ultimaGravacao = em;
    await indexarDoc(st, doc);
    await auditarAgora(st, { ator, acao: meta.revertidaDe ? 'reverter' : 'gravar', via: doc.via, alvo: { path, docId, versao }, hashConteudo: hash,
      detalhes: { confirmadoPor: doc.confirmadoPor, origem: doc.origem, revertidaDe: meta.revertidaDe || null, tamanho: doc.tamanho } });
    if (vetor) agendarVetorizacao(id);
    return { ok: true, versao, docId };
  });
}
async function excluir(id, caminho, meta = {}) {
  const st = await carregar(id);
  const path = normCaminho(caminho); const docId = docIdDe(path);
  return naFila(st, async () => {
    const atual = await backend.getDoc(id, docId);
    if (!atual || atual.excluido) return { ok: true, ausente: true };
    const em = agora();
    const doc = { ...atual, versao: atual.versao + 1, excluido: true, em, indice: { status: 'removido', em } };
    const manifest = { ...(st.brain.manifest || {})[docId], versao: atual.versao + 1, excluido: true, em };
    const contadores = { docs: entradas(st).filter(e => e.docId !== docId && !e.excluido).length };
    // O histórico fica; o documento sai da busca (o índice é derivado).
    await backend.commitVersao(id, docId, doc, { versao: atual.versao + 1, texto: '', hash: sha(''), em, ator: atorSeguro(meta.ator), via: meta.via || 'jogo', motivo: 'exclusão', excluido: true }, manifest, contadores);
    await backend.substituirTrechos(id, docId, []);
    st.brain.manifest[docId] = manifest; st.brain.contadores = { ...(st.brain.contadores || {}), ...contadores };
    if (st.trechos) { for (const [k, t] of st.trechos) if (t.docId === docId) st.trechos.delete(k); st.bm25 = null; }
    await auditarAgora(st, { ator: meta.ator, acao: 'excluir', via: meta.via || 'jogo', alvo: { path, docId, versao: atual.versao } });
    return { ok: true };
  });
}
async function versoes(id, caminho) {
  const path = normCaminho(caminho);
  return (await backend.listarVersoes(id, docIdDe(path))).map(v => ({ versao: v.versao, em: v.em, hash: v.hash, ator: v.ator, via: v.via, confirmadoPor: v.confirmadoPor || null, motivo: v.motivo || null, revertidaDe: v.revertidaDe || null, excluido: !!v.excluido, tamanho: Buffer.byteLength(v.texto || '') }));
}
async function reverter(id, caminho, versaoAlvo, meta = {}) {
  const path = normCaminho(caminho);
  const lista = await backend.listarVersoes(id, docIdDe(path));
  if (lista.length < 2 && versaoAlvo == null) throw new Error('Este arquivo ainda não tem versão anterior');
  const alvo = versaoAlvo != null ? lista.find(v => v.versao === Number(versaoAlvo)) : lista.find(v => !v.excluido && v.versao < lista[0].versao);
  if (!alvo || alvo.excluido) throw new Error('Versão não encontrada');
  return gravar(id, path, alvo.texto, { ...meta, revertidaDe: alvo.versao, forcarVersao: true, motivo: meta.motivo || `revertido para a versão ${alvo.versao}` });
}

// ---------------- Índice (trechos e vetores) ----------------
function trechosDe(doc) {
  return rag.chunk(doc.texto, 110, 25).map((t, i) => ({ id: `${doc.docId}_${String(i).padStart(4, '0')}`, docId: doc.docId, path: doc.path, area: doc.area, versao: doc.versao, ordem: i, texto: t, hash: sha(t).slice(0, 16), embedding: null, embStatus: 'pendente', em: doc.em }));
}
async function carregarTrechos(st) {
  if (!st.trechos) { st.trechos = new Map((await backend.listarTrechos(st.id)).map(t => [t.id, t])); st.bm25 = null; }
  return st.trechos;
}
async function indexarDoc(st, doc) {
  const novos = trechosDe(doc);
  // Trecho com o mesmo texto de antes reaproveita o vetor: só o que mudou volta para a fila.
  const antes = st.trechos ? [...st.trechos.values()].filter(t => t.docId === doc.docId) : [];
  const porHash = new Map(antes.filter(t => Array.isArray(t.embedding)).map(t => [t.hash, t]));
  for (const t of novos) { const r = porHash.get(t.hash); if (r) { t.embedding = r.embedding; t.embStatus = 'ok'; t.modelo = r.modelo || null; } }
  await backend.substituirTrechos(st.id, doc.docId, novos);
  if (st.trechos) { for (const t of antes) st.trechos.delete(t.id); for (const t of novos) st.trechos.set(t.id, t); }
  st.bm25 = null;
  st.brain.contadores = { ...(st.brain.contadores || {}), trechos: st.trechos ? st.trechos.size : ((st.brain.contadores || {}).trechos || 0) };
  st.pipeline.ultimaIndexacao = agora();
}
function agendarVetorizacao(id) {
  const st = estado(id);
  if (st.vetorizando) { st.revetorizar = true; return st.vetorizacao; }
  st.vetorizando = true;
  st.vetorizacao = (async () => {
    try {
      do {
        st.revetorizar = false;
        const s2 = await carregar(id);
        if (s2.brain.modo !== 'vetorizado' || s2.pipeline.pausado || !Emb.disponivel()) break;
        await carregarTrechos(s2);
        const info = Emb.info();
        const fila = [...s2.trechos.values()].filter(t => t.embStatus !== 'ok' || !Array.isArray(t.embedding) || t.embedding.length !== info.dim);
        for (let i = 0; i < fila.length; i += 16) {
          const lote = fila.slice(i, i + 16);
          try {
            const vs = await Emb.gerar(lote.map(t => `Arquivo: ${t.path}\n\n${t.texto}`), 'documento');
            const em = agora();
            const itens = lote.map((t, j) => ({ id: t.id, campos: { embedding: vs[j], embStatus: 'ok', modelo: info.modelo, dim: info.dim, embEm: em, erro: null } }));
            await backend.atualizarEmbeddings(id, itens);
            itens.forEach(it => { const t = s2.trechos.get(it.id); if (t) Object.assign(t, it.campos); });
            s2.pipeline.ultimaIndexacao = em;
          } catch (e) {
            s2.pipeline.falhas++; s2.pipeline.ultimoErro = e.message;
            const itens = lote.map(t => ({ id: t.id, campos: { embStatus: 'falha', erro: String(e.message).slice(0, 200) } }));
            await backend.atualizarEmbeddings(id, itens).catch(() => {});
            itens.forEach(it => { const t = s2.trechos.get(it.id); if (t) Object.assign(t, it.campos); });
            break;
          }
        }
        if (!s2.brain.embed || s2.brain.embed.modelo !== info.modelo || s2.brain.embed.dim !== info.dim) { s2.brain.embed = { modelo: info.modelo, dim: info.dim }; await backend.salvarBrain(id, { embed: s2.brain.embed }).catch(() => {}); }
      } while (st.revetorizar);
    } finally { st.vetorizando = false; }
  })();
  return st.vetorizacao;
}
async function aguardarVetorizacao(id) { const st = estado(id); while (st.vetorizando) await st.vetorizacao; }

// ---------------- Busca híbrida ----------------
function indiceBm25(trechos) {
  const chunks = trechos.map(t => ({ t, toks: rag.tokens(t.texto + ' ' + t.path) }));
  const df = new Map(); chunks.forEach(c => new Set(c.toks).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const avg = chunks.reduce((s, c) => s + c.toks.length, 0) / (chunks.length || 1);
  return { chunks, df, avg, n: chunks.length };
}
function bm25(idx, q) {
  const qs = [...new Set(rag.tokens(q))]; if (!qs.length || !idx.n) return [];
  return idx.chunks.map(c => {
    const tf = new Map(); c.toks.forEach(w => tf.set(w, (tf.get(w) || 0) + 1));
    let s = 0;
    for (const w of qs) { const f = tf.get(w); if (!f) continue; const df = idx.df.get(w) || 0; const idf = Math.log(1 + (idx.n - df + 0.5) / (df + 0.5)); s += idf * (f * 2.5) / (f + 1.5 * (0.25 + 0.75 * c.toks.length / idx.avg)); }
    return { t: c.t, s };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
}
function cos(a, c) { let s = 0, na = 0, nc = 0; for (let i = 0; i < a.length; i++) { s += a[i] * c[i]; na += a[i] * a[i]; nc += c[i] * c[i]; } return na && nc ? s / Math.sqrt(na * nc) : 0; }

async function buscar(id, pergunta, { k = 8, permitidos = null } = {}) {
  const ini = Date.now();
  const st = await carregar(id); await carregarTrechos(st);
  const vivos = [...st.trechos.values()].filter(t => { const e = (st.brain.manifest || {})[t.docId]; return e && !e.excluido && e.versao === t.versao; });
  const ok = t => !permitidos || permitidos.has(t.path);
  if (!st.bm25) st.bm25 = indiceBm25(vivos);
  const lex = bm25(st.bm25, pergunta).map(x => x.t).filter(ok).slice(0, 30);
  let vet = []; let modoUsado = 'texto'; let aviso = null;
  if (st.brain.modo === 'vetorizado' && Emb.disponivel()) {
    try {
      const [qv] = await Emb.gerar([pergunta], 'consulta');
      try {
        const r = await backend.buscaVetorial(id, qv, permitidos ? 60 : 30);
        st.pipeline.indiceVetorial = 'ok';
        vet = r.filter(t => vivos.some(v => v.id === t.id)).map(t => st.trechos.get(t.id) || t).filter(ok);
      } catch (e) {
        if (e.codigo !== 'SEM_INDICE') throw e;
        st.pipeline.indiceVetorial = 'ausente'; aviso = 'Índice vetorial ausente no Firestore: busca por significado feita no servidor.';
        vet = vivos.filter(t => Array.isArray(t.embedding) && t.embedding.length === qv.length).map(t => ({ t, s: cos(qv, t.embedding) })).sort((a, b) => b.s - a.s).map(x => x.t).filter(ok);
      }
      vet = vet.slice(0, 30); modoUsado = 'híbrida';
    } catch (e) { aviso = `Busca por significado indisponível: ${e.message}`; st.pipeline.ultimoErro = e.message; }
  }
  // Fusão por posição (Reciprocal Rank Fusion): junta as duas listas sem depender da escala de cada nota.
  const placar = new Map();
  const soma = (lista, fonte) => lista.forEach((t, i) => { const x = placar.get(t.id) || { t, s: 0, fontes: new Set() }; x.s += 1 / (60 + i + 1); x.fontes.add(fonte); placar.set(t.id, x); });
  soma(lex, 'texto'); soma(vet, 'vetor');
  const hits = [...placar.values()].sort((a, b) => b.s - a.s).slice(0, k).map((x, i) => ({ n: i + 1, path: x.t.path, area: x.t.area, score: Math.round(x.s * 10000) / 100, text: x.t.texto, fonte: [...x.fontes].join('+'), versao: x.t.versao }));
  const ms = Date.now() - ini; st.pipeline.buscasMs.push(ms); if (st.pipeline.buscasMs.length > 50) st.pipeline.buscasMs.shift();
  return { hits, modo: modoUsado, aviso, ms, trechos: vivos.length };
}

// ---------------- Gestão (admin) ----------------
function pct(a, p) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
function resumo(st) {
  const b = st.brain || {}; const man = entradas(st);
  const tr = st.trechos ? [...st.trechos.values()] : null;
  const info = Emb.info();
  return {
    brainId: st.id, roomId: b.roomId || null, salaNome: b.salaNome || '', modo: b.modo, status: b.status || 'ativo', criadoEm: b.criadoEm, atualizadoEm: b.atualizadoEm,
    docs: man.filter(e => !e.excluido).length, excluidos: man.filter(e => e.excluido).length, versoes: (b.contadores || {}).versoes || 0,
    trechos: tr ? tr.length : ((b.contadores || {}).trechos || 0), tamanho: man.filter(e => !e.excluido).reduce((s, e) => s + (e.tamanho || 0), 0),
    vetor: b.modo === 'vetorizado' ? {
      disponivel: info.disponivel, modelo: (b.embed || {}).modelo || info.modelo, dim: (b.embed || {}).dim || info.dim,
      deriva: !!(b.embed && info.disponivel && (b.embed.modelo !== info.modelo || b.embed.dim !== info.dim)),
      prontos: tr ? tr.filter(t => t.embStatus === 'ok').length : null, pendentes: tr ? tr.filter(t => t.embStatus === 'pendente').length : null, falhas: tr ? tr.filter(t => t.embStatus === 'falha').length : null,
      indice: st.pipeline.indiceVetorial,
    } : null,
    pipeline: { pausado: st.pipeline.pausado, ultimaGravacao: st.pipeline.ultimaGravacao || b.atualizadoEm, ultimaIndexacao: st.pipeline.ultimaIndexacao, ultimoErro: st.pipeline.ultimoErro, falhas: st.pipeline.falhas, buscaP50: pct(st.pipeline.buscasMs, 0.5), buscaP95: pct(st.pipeline.buscasMs, 0.95), vetorizando: st.vetorizando },
    auditoria: { registros: (b.audit || {}).seq || 0, ultimoHash: (b.audit || {}).hash || ZERO },
    ultimaExportacao: b.ultimaExportacao || null,
  };
}
async function status(id) { const st = await carregar(id); await carregarTrechos(st); return resumo(st); }
async function listarBrains() {
  const lista = (await backend.listarBrains()).filter(b => b && b.brainId && !String(b.brainId).startsWith('_'));
  return lista.map(b => { const st = estado(b.brainId); if (!st.brain) { st.brain = b; st.carregadoEm = Date.now(); } return resumo(st); })
    .sort((a, b) => String(b.atualizadoEm || '').localeCompare(String(a.atualizadoEm || '')));
}
async function documentos(id) {
  const st = await carregar(id);
  return entradas(st).sort((a, b) => String(b.em).localeCompare(String(a.em)));
}
async function auditoria(id, opts) { return backend.listarAuditoria(id, opts); }
async function reindexar(id, ator) {
  const st = await carregar(id);
  return naFila(st, async () => {
    const docs = (await backend.listarDocs(id)).filter(d => !d.excluido);
    st.trechos = new Map();
    for (const d of docs) { const novos = trechosDe(d); await backend.substituirTrechos(id, d.docId, novos); novos.forEach(t => st.trechos.set(t.id, t)); }
    st.bm25 = null; st.pipeline.falhas = 0; st.pipeline.ultimoErro = null; st.pipeline.ultimaIndexacao = agora();
    await auditarAgora(st, { ator, acao: 'reindexar', via: 'admin', detalhes: { docs: docs.length, trechos: st.trechos.size, modelo: Emb.info().modelo, dim: Emb.info().dim } });
    if (st.brain.modo === 'vetorizado') agendarVetorizacao(id);
    return resumo(st);
  });
}
async function reprocessarFalhas(id, ator) {
  const st = await carregar(id); await carregarTrechos(st);
  const falhas = [...st.trechos.values()].filter(t => t.embStatus === 'falha');
  falhas.forEach(t => { t.embStatus = 'pendente'; });
  await backend.atualizarEmbeddings(id, falhas.map(t => ({ id: t.id, campos: { embStatus: 'pendente', erro: null } })));
  st.pipeline.falhas = 0; st.pipeline.ultimoErro = null;
  await auditar(id, { ator, acao: 'reprocessar', via: 'admin', detalhes: { trechos: falhas.length } });
  agendarVetorizacao(id);
  return resumo(st);
}
async function pausar(id, pausado, ator) {
  const st = await carregar(id);
  st.pipeline.pausado = !!pausado; st.brain.pausado = !!pausado;
  await backend.salvarBrain(id, { pausado: !!pausado });
  await auditar(id, { ator, acao: pausado ? 'pausar_vetorizacao' : 'retomar_vetorizacao', via: 'admin' });
  if (!pausado) agendarVetorizacao(id);
  return resumo(st);
}
async function definirModo(id, modo, ator) {
  const st = await carregar(id);
  const m = modo === 'vetorizado' ? 'vetorizado' : 'texto';
  if (st.brain.modo === m) return resumo(st);
  st.brain.modo = m; await backend.salvarBrain(id, { modo: m });
  await auditar(id, { ator, acao: 'mudar_modo', via: 'admin', detalhes: { modo: m } });
  if (m === 'vetorizado') agendarVetorizacao(id);
  return resumo(st);
}
async function exportar(id, ator) {
  const st = await carregar(id);
  const docs = await backend.listarDocs(id);
  const zip = new AdmZip();
  const catalogo = [];
  for (const d of docs) {
    if (!d.excluido) zip.addFile(`company-brain/${d.path}`, Buffer.from(d.texto || '', 'utf8'));
    const vs = await backend.listarVersoes(id, d.docId);
    catalogo.push({ id: d.docId, caminho: d.path, versaoVigente: d.versao, excluido: !!d.excluido, hash: d.hash, tamanho: d.tamanho, atualizadoEm: d.em, autor: d.ator, via: d.via, confirmadoPor: d.confirmadoPor || null,
      versoes: vs.map(v => ({ versao: v.versao, em: v.em, hash: v.hash, ator: v.ator, via: v.via, confirmadoPor: v.confirmadoPor || null, motivo: v.motivo || null })), licenca: 'Uso interno do business game The AI First Company' });
    for (const v of vs) if (v.texto && v.versao !== d.versao) zip.addFile(`historico/${d.path}.v${v.versao}`, Buffer.from(v.texto, 'utf8'));
  }
  const aud = await backend.todaAuditoria(id);
  const verif = await verificarAuditoria(id);
  const res = resumo(st);
  zip.addFile('catalogo.json', Buffer.from(JSON.stringify({ brain: res, exportadoEm: agora(), documentos: catalogo, verificacaoAuditoria: verif }, null, 2), 'utf8'));
  zip.addFile('auditoria.jsonl', Buffer.from(aud.map(e => JSON.stringify(e)).join('\n') + '\n', 'utf8'));
  const em = agora(); st.brain.ultimaExportacao = em; await backend.salvarBrain(id, { ultimaExportacao: em });
  await auditar(id, { ator, acao: 'exportar', via: 'admin', detalhes: { docs: docs.length, registrosAuditoria: aud.length } });
  return zip.toBuffer();
}
async function expurgar(id, { ator, confirmacao, incluirAuditoria = false } = {}) {
  const st = await carregar(id, true);
  if (confirmacao !== `EXPURGAR ${id}`) throw new Error(`Para confirmar, escreva exatamente: EXPURGAR ${id}`);
  const exp = st.brain.ultimaExportacao ? Date.parse(st.brain.ultimaExportacao) : 0;
  if (!exp || Date.now() - exp > 24 * 3600 * 1000) throw new Error('Exporte o Company Brain antes de expurgar (exportação das últimas 24 horas)');
  return naFila(st, async () => {
    await auditarAgora(st, { ator, acao: 'expurgar', via: 'admin', detalhes: { docs: entradas(st).length, incluirAuditoria: !!incluirAuditoria, exportadoEm: st.brain.ultimaExportacao } });
    await backend.apagarConteudo(id);
    const patch = { manifest: {}, contadores: { docs: 0, versoes: 0, trechos: 0 }, status: 'expurgado', expurgadoEm: agora() };
    await backend.salvarBrain(id, patch); Object.assign(st.brain, patch);
    st.trechos = new Map(); st.bm25 = null;
    if (incluirAuditoria) await backend.apagarAuditoria(id);
    return resumo(st);
  });
}
function getPolitica() { return { ...politica }; }
function setPolitica(p) {
  const n = (v, min, max, d) => { const x = Number(v); return Number.isFinite(x) ? Math.max(min, Math.min(max, Math.round(x))) : d; };
  politica = { diasSemUsoParaExpurgo: n(p.diasSemUsoParaExpurgo, 7, 3650, politica.diasSemUsoParaExpurgo), diasAuditoria: n(p.diasAuditoria, 30, 3650, politica.diasAuditoria) };
  backend.salvarBrain('_politica', { brainId: '_politica', ...politica }).catch(() => {});
  return getPolitica();
}
async function carregarPolitica() { try { const p = await backend.getBrain('_politica'); if (p) politica = { ...POLITICA_PADRAO, diasSemUsoParaExpurgo: p.diasSemUsoParaExpurgo || 90, diasAuditoria: p.diasAuditoria || 365 }; } catch (_) {} }
// Candidatos à retenção: sem gravação há mais dias do que a política. Nada é apagado sozinho.
async function candidatosRetencao() {
  const limite = Date.now() - politica.diasSemUsoParaExpurgo * 86400000;
  return (await listarBrains()).filter(b => b.status !== 'expurgado' && b.atualizadoEm && Date.parse(b.atualizadoEm) < limite);
}
async function diagnostico() {
  const passos = await backend.diagnostico(Emb.info().dim);
  const info = Emb.info();
  passos.push({ nome: 'Vetores (Gemini)', ok: info.disponivel, msg: info.disponivel ? `${info.modelo}, ${info.dim} dimensões` : 'Sem GEMINI_API_KEY: só o modo Texto funciona' });
  if (info.disponivel) {
    try { const [v] = await Emb.gerar(['teste de vetor do Company Brain'], 'consulta'); passos.push({ nome: 'Gerar um vetor', ok: v.length === info.dim, msg: `${v.length} dimensões` }); }
    catch (e) { passos.push({ nome: 'Gerar um vetor', ok: false, msg: e.message }); }
  }
  return { backend: backend.nome, persistente: backend.persistente, passos, ok: passos.every(p => p.ok || p.nome === 'Vetores (Gemini)') };
}
function config() { return { backend: backend.nome, persistente: backend.persistente, descricao: backend.descricao, vetor: Emb.info(), politica: getPolitica() }; }

module.exports = {
  config, abrir, listar, ler, lerDoc, gravar, excluir, versoes, reverter, buscar, auditar, auditoria, verificarAuditoria,
  status, listarBrains, documentos, reindexar, reprocessarFalhas, pausar, definirModo, exportar, expurgar,
  getPolitica, setPolitica, carregarPolitica, candidatosRetencao, diagnostico, aguardarVetorizacao, normCaminho, docIdDe,
  _setBackendParaTestes(b) { backend = b; cache.clear(); }, _limparCache() { cache.clear(); },
};
