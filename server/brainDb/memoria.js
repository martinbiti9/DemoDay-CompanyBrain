// Backend em memória do Company Brain em banco: mesma interface do Firestore.
// Usado nos testes e em desenvolvimento sem credenciais do Google. Some quando o servidor reinicia.
const brains = new Map();
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function b(id) {
  if (!brains.has(id)) brains.set(id, { data: null, docs: new Map(), versoes: new Map(), trechos: new Map(), auditoria: [] });
  return brains.get(id);
}
function cos(a, c) {
  let s = 0, na = 0, nc = 0;
  for (let i = 0; i < a.length; i++) { s += a[i] * c[i]; na += a[i] * a[i]; nc += c[i] * c[i]; }
  return na && nc ? s / Math.sqrt(na * nc) : 0;
}

module.exports = {
  nome: 'memoria',
  persistente: false,
  descricao: 'Memória do servidor (teste): o conteúdo some quando o servidor reinicia',
  async getBrain(id) { return clone(b(id).data); },
  async salvarBrain(id, patch) { const x = b(id); x.data = { ...(x.data || {}), ...clone(patch) }; },
  async listarBrains() { return [...brains.values()].filter(x => x.data).map(x => clone(x.data)); },
  async getDoc(id, docId) { return clone(b(id).docs.get(docId)) || null; },
  async listarDocs(id) { return [...b(id).docs.values()].map(clone); },
  async commitVersao(id, docId, doc, versao, manifestEntry, contadores) {
    const x = b(id);
    x.docs.set(docId, clone(doc));
    const vs = x.versoes.get(docId) || []; vs.push(clone(versao)); x.versoes.set(docId, vs);
    x.data = x.data || {};
    x.data.manifest = { ...(x.data.manifest || {}), [docId]: clone(manifestEntry) };
    if (contadores) x.data.contadores = { ...(x.data.contadores || {}), ...contadores };
    x.data.atualizadoEm = doc.em;
  },
  async listarVersoes(id, docId) { return (b(id).versoes.get(docId) || []).slice().sort((p, q) => q.versao - p.versao).map(clone); },
  async getVersao(id, docId, n) { return clone((b(id).versoes.get(docId) || []).find(v => v.versao === n)) || null; },
  async substituirTrechos(id, docId, trechos) {
    const x = b(id);
    for (const [k, t] of x.trechos) if (t.docId === docId) x.trechos.delete(k);
    for (const t of trechos) x.trechos.set(t.id, clone(t));
  },
  async listarTrechos(id) { return [...b(id).trechos.values()].map(clone); },
  async atualizarEmbeddings(id, itens) {
    const x = b(id);
    for (const it of itens) { const t = x.trechos.get(it.id); if (t) Object.assign(t, clone(it.campos)); }
  },
  async buscaVetorial(id, vetor, k) {
    const out = [];
    for (const t of b(id).trechos.values()) if (Array.isArray(t.embedding) && t.embedding.length === vetor.length) out.push({ ...clone(t), distancia: 1 - cos(vetor, t.embedding) });
    return out.sort((p, q) => p.distancia - q.distancia).slice(0, k);
  },
  async registrarAuditoria(id, entrada, auditState) {
    const x = b(id); x.auditoria.push(clone(entrada));
    x.data = { ...(x.data || {}), audit: clone(auditState) };
  },
  async listarAuditoria(id, { limite = 100, antesDeSeq = null } = {}) {
    return b(id).auditoria.filter(e => antesDeSeq == null || e.seq < antesDeSeq).sort((p, q) => q.seq - p.seq).slice(0, limite).map(clone);
  },
  async todaAuditoria(id) { return b(id).auditoria.slice().sort((p, q) => p.seq - q.seq).map(clone); },
  async apagarConteudo(id) { const x = b(id); x.docs.clear(); x.versoes.clear(); x.trechos.clear(); },
  async apagarAuditoria(id) { b(id).auditoria = []; },
  async diagnostico() { return [{ nome: 'Backend em memória', ok: true, msg: 'Sem persistência: use o Firestore em produção.' }]; },
  _resetParaTestes() { brains.clear(); },
  _adulterarParaTestes(id, seq, campo, valor) { const e = b(id).auditoria.find(x => x.seq === seq); if (e) e[campo] = valor; },
};
