// Backend Firestore do Company Brain em banco (firebase-admin, banco nomeado do projeto).
// Coleções (fechadas para o navegador pelas regras; só o servidor acessa):
//   companyBrains/{brainId}                         brain: modo, manifesto, contadores, estado da auditoria
//   companyBrains/{brainId}/cbDocs/{docId}          versão vigente de cada arquivo
//   companyBrains/{brainId}/cbDocs/{docId}/cbVersoes/{v000001}  histórico completo
//   companyBrains/{brainId}/cbTrechos/{trechoId}    índice de busca (texto + vetor), derivado e reconstruível
//   companyBrains/{brainId}/cbAuditoria/{000000001} trilha encadeada por hash
let _db = null;
function db() {
  if (_db) return _db;
  const auth = require('../adminAuth');
  const app = auth.ensureFirebaseAdmin();
  const { getFirestore } = require('firebase-admin/firestore');
  const id = auth.firestoreDatabaseId();
  _db = id && id !== '(default)' ? getFirestore(app, id) : getFirestore(app);
  return _db;
}
const fv = () => require('firebase-admin/firestore').FieldValue;
const COL = 'companyBrains';
const brainRef = id => db().collection(COL).doc(id);
const docsCol = id => brainRef(id).collection('cbDocs');
const versoesCol = (id, docId) => docsCol(id).doc(docId).collection('cbVersoes');
const trechosCol = id => brainRef(id).collection('cbTrechos');
const auditCol = id => brainRef(id).collection('cbAuditoria');
const pad = (n, w) => String(n).padStart(w, '0');

// Firestore não aceita undefined; vetores entram como VectorValue e voltam como lista.
function limpo(v) {
  if (v === undefined) return null;
  if (Array.isArray(v)) return v.map(limpo);
  if (v && typeof v === 'object' && v.constructor === Object) { const o = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = limpo(x); return o; }
  return v;
}
function lerTrecho(snap) {
  const d = snap.data();
  if (d.embedding && typeof d.embedding.toArray === 'function') d.embedding = d.embedding.toArray();
  return { id: snap.id, ...d };
}
async function apagarColecao(ref, porLote = 400) {
  for (;;) {
    const snap = await ref.limit(porLote).get();
    if (snap.empty) return;
    const batch = db().batch(); snap.docs.forEach(d => batch.delete(d.ref)); await batch.commit();
  }
}

module.exports = {
  nome: 'firestore',
  persistente: true,
  get descricao() { return `Firestore do projeto (${require('../adminAuth').firestoreDatabaseId()})`; },
  async getBrain(id) { const s = await brainRef(id).get(); return s.exists ? s.data() : null; },
  async salvarBrain(id, patch) { await brainRef(id).set(limpo(patch), { merge: true }); },
  async listarBrains() { const s = await db().collection(COL).get(); return s.docs.map(d => d.data()); },
  async getDoc(id, docId) { const s = await docsCol(id).doc(docId).get(); return s.exists ? s.data() : null; },
  async listarDocs(id) { const s = await docsCol(id).get(); return s.docs.map(d => d.data()); },
  async commitVersao(id, docId, doc, versao, manifestEntry, contadores) {
    const batch = db().batch();
    batch.set(docsCol(id).doc(docId), limpo(doc));
    batch.set(versoesCol(id, docId).doc('v' + pad(versao.versao, 6)), limpo(versao));
    const patch = { [`manifest.${docId}`]: limpo(manifestEntry), atualizadoEm: doc.em };
    if (contadores) for (const [k, v] of Object.entries(contadores)) patch[`contadores.${k}`] = v;
    batch.update(brainRef(id), patch);
    await batch.commit();
  },
  async listarVersoes(id, docId) { const s = await versoesCol(id, docId).orderBy('versao', 'desc').get(); return s.docs.map(d => d.data()); },
  async getVersao(id, docId, n) { const s = await versoesCol(id, docId).doc('v' + pad(n, 6)).get(); return s.exists ? s.data() : null; },
  async substituirTrechos(id, docId, trechos) {
    const antigos = await trechosCol(id).where('docId', '==', docId).get();
    const ops = [...antigos.docs.map(d => ({ del: d.ref })), ...trechos.map(t => ({ set: trechosCol(id).doc(t.id), data: t }))];
    for (let i = 0; i < ops.length; i += 400) {
      const batch = db().batch();
      for (const op of ops.slice(i, i + 400)) {
        if (op.del) batch.delete(op.del);
        else { const { embedding, ...resto } = op.data; batch.set(op.set, limpo({ ...resto, embedding: Array.isArray(embedding) ? fv().vector(embedding) : null })); }
      }
      await batch.commit();
    }
  },
  async listarTrechos(id) { const s = await trechosCol(id).get(); return s.docs.map(lerTrecho); },
  async atualizarEmbeddings(id, itens) {
    for (let i = 0; i < itens.length; i += 400) {
      const batch = db().batch();
      for (const it of itens.slice(i, i + 400)) {
        const campos = { ...it.campos };
        if (Array.isArray(campos.embedding)) campos.embedding = fv().vector(campos.embedding);
        batch.set(trechosCol(id).doc(it.id), limpo(campos), { merge: true });
      }
      await batch.commit();
    }
  },
  // Busca vetorial nativa (KNN). Sem o índice vetorial, o Firestore responde FAILED_PRECONDITION.
  async buscaVetorial(id, vetor, k) {
    try {
      const q = trechosCol(id).findNearest({ vectorField: 'embedding', queryVector: vetor, limit: Math.min(k, 1000), distanceMeasure: 'COSINE', distanceResultField: 'distancia' });
      const s = await q.get();
      return s.docs.map(lerTrecho);
    } catch (e) {
      if (e && (e.code === 9 || /FAILED_PRECONDITION|index/i.test(e.message || ''))) { const err = new Error('Índice vetorial do Firestore ausente'); err.codigo = 'SEM_INDICE'; err.detalhe = e.message; throw err; }
      throw e;
    }
  },
  async registrarAuditoria(id, entrada, auditState) {
    const batch = db().batch();
    batch.create(auditCol(id).doc(pad(entrada.seq, 9)), limpo(entrada));
    batch.set(brainRef(id), { audit: limpo(auditState) }, { merge: true });
    await batch.commit();
  },
  async listarAuditoria(id, { limite = 100, antesDeSeq = null } = {}) {
    let q = auditCol(id).orderBy('seq', 'desc');
    if (antesDeSeq != null) q = q.where('seq', '<', antesDeSeq);
    const s = await q.limit(limite).get();
    return s.docs.map(d => d.data());
  },
  async todaAuditoria(id) {
    const out = []; let ultimo = 0;
    for (;;) {
      const s = await auditCol(id).orderBy('seq').where('seq', '>', ultimo).limit(500).get();
      if (s.empty) return out;
      s.docs.forEach(d => out.push(d.data())); ultimo = out[out.length - 1].seq;
    }
  },
  async apagarConteudo(id) {
    const docs = await docsCol(id).get();
    for (const d of docs.docs) await apagarColecao(d.ref.collection('cbVersoes'));
    await apagarColecao(docsCol(id));
    await apagarColecao(trechosCol(id));
  },
  async apagarAuditoria(id) { await apagarColecao(auditCol(id)); },
  // Verificação feita logo depois do deploy: acesso, escrita, transação e índice vetorial.
  async diagnostico(dim) {
    const passos = [];
    const tente = async (nome, fn) => { try { passos.push({ nome, ok: true, msg: (await fn()) || 'ok' }); } catch (e) { passos.push({ nome, ok: false, msg: e.message }); } };
    const auth = require('../adminAuth');
    passos.push({ nome: 'Projeto e banco', ok: true, msg: `${auth.getFirebaseProjectId()} / ${auth.firestoreDatabaseId()}` });
    const ref = db().collection(COL).doc('_diagnostico');
    await tente('Gravar', async () => { await ref.set({ em: new Date().toISOString(), teste: true }); return 'documento de teste gravado'; });
    await tente('Ler', async () => { const s = await ref.get(); if (!s.exists) throw new Error('documento não encontrado'); return 'documento lido'; });
    await tente('Transação', async () => { await db().runTransaction(async t => { const s = await t.get(ref); t.update(ref, { n: ((s.data() || {}).n || 0) + 1 }); }); return 'transação concluída'; });
    await tente('Índice vetorial (cbTrechos.embedding)', async () => {
      const col = ref.collection('cbTrechos');
      const v = Array.from({ length: dim }, (_, i) => (i === 0 ? 1 : 0));
      await col.doc('t1').set({ embedding: fv().vector(v), texto: 'teste' });
      try { await col.findNearest({ vectorField: 'embedding', queryVector: v, limit: 1, distanceMeasure: 'COSINE' }).get(); }
      catch (e) { throw new Error(`índice ausente ou com outra dimensão (${dim}). Rode o comando do passo 3 do setup. Detalhe: ${e.message}`); }
      finally { await col.doc('t1').delete().catch(() => {}); }
      return `busca vetorial com ${dim} dimensões respondeu`;
    });
    await tente('Limpar', async () => { await ref.delete(); return 'documento de teste apagado'; });
    return passos;
  },
};
