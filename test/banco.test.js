// Company Brain em banco (backend em memória com vetores falsos): conexão, MCP com confirmação do piloto,
// busca híbrida no escopo da mesa, reversão pelo Guardião, auditoria encadeada e painel do admin.
const test = require('node:test');
const assert = require('node:assert');
process.env.PERSIST = 'false'; process.env.COMPANY_BRAIN_DB = 'memoria';
const C = require('../server/content');
const Emb = require('../server/brainDb/embeddings');
Emb.setParaTestes(Emb.falso(64));
const BrainDB = require('../server/brainDb');
const memoria = require('../server/brainDb/memoria');
const adminAuth = require('../server/adminAuth');
const store = require('../server/store');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

const checkinIA = `# Check-in Mesa 3 · Financeiro\nIA: Claude · função: Redatora · piloto: Ana\nCódigo do Manual: ${C.CODE}\npedido;parecer;recebido;pago\nEXEMPLO;Recomendo;0;0`;

test('Company Brain em banco: MCP grava com confirmação do piloto, Guardião reverte e o admin audita', async (t) => {
  await new Promise(res => server.listen(0, res));
  const url = `http://localhost:${server.address().port}`;
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Banco' }) })).json();
  const owner = client(url); let so; owner.on('state', s => { so = s; });
  t.after(() => { owner.close(); io.close(); server.close(); adminAuth.setTokenVerifierForTests(null); });
  await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey });
  const cfg = await (await fetch(url + '/api/config')).json();
  assert.equal(cfg.companyBrainDb.backend, 'memoria'); assert.equal(cfg.companyBrainDb.vetorDisponivel, true);
  const con = await emit(owner, 'admin:storage', { provider: 'banco', config: { modo: 'vetorizado' } });
  assert.ok(con.ok, con.erro);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  await wait(250);
  assert.equal(so.storage.provider, 'banco'); assert.ok(so.storage.connected);
  const sala = store.rooms.get(room.id);
  assert.ok(sala.brain.files.some(f => /Manual/.test(f.path)), 'estrutura inicial gravada no banco');
  const brainId = `sala-${room.id}`;
  await BrainDB.aguardarVetorizacao(brainId);

  const code = so.mesas.fin.code;
  const entrar = async (dados) => { const c = client(url); const ref = { s: null }; c.on('state', s => { ref.s = s; }); t.after(() => c.close()); await emit(c, 'hello', { code }); const r = await emit(c, 'mesa:checkin-pessoa', { consent: true, ...dados }); assert.ok(r.ok, r.erro); return { c, ref }; };
  const ana = await entrar({ nome: 'Ana Souza', contato: 'ana@x.com', papeis: ['lider'], ia: 'Claude', funcao: 'redatora' });
  const bia = await entrar({ nome: 'Bia Reis', contato: 'bia@x.com', papeis: ['guardiao'] });
  await wait(250);
  const cx = ana.ref.s.mesa.conexao;
  const rpc = async (method, params) => (await (await fetch(url + cx.mcp, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args || {} }));
  await rpc('initialize', {});
  const nomes = (await rpc('tools/list')).tools.map(f => f.name);
  assert.ok(nomes.includes('status_gravacao'), 'no banco a IA ganha status_gravacao');
  assert.match((await rpc('tools/list')).tools.find(f => f.name === 'enviar_rascunho').description, /piloto humano confirma/);
  assert.match((await call('confirmar_checkin', { texto: checkinIA })).content[0].text, /Check-in confirmado/);

  // Busca híbrida pelo conector, só no escopo da mesa
  const busca = (await call('buscar', { pergunta: 'margem mínima do pedido' })).content[0].text;
  assert.match(busca, /Manual/);

  // A IA pede para gravar: fica aguardando o piloto, sem Auditor nem Guardião
  const env = (await call('enviar_rascunho', { nome_arquivo: 'R1 - Parecer.md', conteudo: 'pedido;parecer;recebido;pago\nPED-001;Recomendo;0;0\nContato do cliente: cliente@escola.org' })).content[0].text;
  assert.match(env, /aguardando a confirmação de Ana/); assert.match(env, /dado pessoal/);
  await wait(200);
  const pend = ana.ref.s.mesa.inbox.find(d => d.nome === 'R1 - Parecer.md');
  assert.equal(pend.status, 'aguarda_piloto'); assert.ok(pend.validacao.pii); assert.ok(pend.diff.novo); assert.ok(pend.banco);
  const outra = await emit(bia.c, 'mesa:gravacao-decidir', { id: pend.id, confirmar: true });
  assert.equal(outra.ok, false); assert.match(outra.erro, /Só Ana/);
  const ok = await emit(ana.c, 'mesa:gravacao-decidir', { id: pend.id, confirmar: true });
  assert.ok(ok.ok, ok.erro); assert.equal(ok.rascunho.status, 'publicado'); assert.equal(ok.rascunho.versao, 1);
  assert.match((await call('status_gravacao')).content[0].text, /R1 - Parecer.md: gravada \(versão 1\)/);
  await wait(200);
  assert.ok(sala.brain.files.some(f => /R1 - Parecer/.test(f.path)), 'arquivo gravado aparece no Company Brain');

  // Nova versão e reversão pela Guardiã (revisão posterior)
  const env2 = (await call('enviar_rascunho', { nome_arquivo: 'R1 - Parecer.md', conteudo: 'pedido;parecer;recebido;pago\nPED-001;Segurar;0;0' })).content[0].text;
  assert.match(env2, /aguardando/);
  await wait(150);
  const p2 = ana.ref.s.mesa.inbox.filter(d => d.nome === 'R1 - Parecer.md' && d.status === 'aguarda_piloto')[0];
  assert.equal(p2.diff.novo, false); assert.ok(p2.diff.mais >= 1);
  assert.ok((await emit(ana.c, 'mesa:gravacao-decidir', { id: p2.id, confirmar: true })).ok);
  const naoGuardia = await emit(ana.c, 'mesa:versao-reverter', { nome: 'R1 - Parecer.md' });
  assert.equal(naoGuardia.ok, false); assert.match(naoGuardia.erro, /Guardião/);
  const rev = await emit(bia.c, 'mesa:versao-reverter', { nome: 'R1 - Parecer.md' });
  assert.ok(rev.ok, rev.erro); assert.equal(rev.reversao.versao, 3);
  const pasta = C.AREAS.fin.pasta;
  assert.match(await BrainDB.ler(brainId, `${pasta}/R1 - Parecer.md`), /Recomendo/);

  // Recusa e expiração
  await call('enviar_rascunho', { nome_arquivo: 'R1 - Nota.md', conteudo: 'texto que o piloto vai recusar' });
  await wait(150);
  const p3 = ana.ref.s.mesa.inbox.find(d => d.nome === 'R1 - Nota.md');
  assert.equal((await emit(ana.c, 'mesa:gravacao-decidir', { id: p3.id, confirmar: false, motivo: 'fora do combinado' })).rascunho.status, 'recusado');

  // Auditoria encadeada: gravações, leituras do conector, confirmação e reversão
  const aud = await BrainDB.auditoria(brainId, { limite: 500 });
  const acoes = new Set(aud.map(e => e.acao));
  for (const a of ['criar_brain', 'gravar', 'leitura_mcp', 'pendencia_criada', 'pendencia_recusada', 'reverter']) assert.ok(acoes.has(a), `auditoria registra ${a}`);
  const gravacaoIA = aud.find(e => e.acao === 'gravar' && e.ator.tipo === 'ia');
  assert.equal(gravacaoIA.detalhes.confirmadoPor, 'Ana'); assert.equal(gravacaoIA.via, 'mcp');
  assert.equal((await BrainDB.verificarAuditoria(brainId)).ok, true);

  // Painel do admin: status, auditoria, busca de teste, exportação e expurgo com dupla trava
  adminAuth.setTokenVerifierForTests(async tk => { if (tk === 'adm') return { uid: 'a', email: 'martin@biti9.com.br', name: 'Martin', email_verified: true }; throw new Error('x'); });
  const H = { Authorization: 'Bearer adm', 'content-type': 'application/json' };
  const st = await (await fetch(url + '/api/admin/cb/status', { headers: H })).json();
  assert.ok(st.ok); const b = st.brains.find(x => x.brainId === brainId);
  assert.ok(b && b.salaAtiva && b.docs > 5 && b.vetor.prontos > 0, JSON.stringify(b));
  const det = await (await fetch(`${url}/api/admin/cb/brains/${brainId}`, { headers: H })).json();
  assert.ok(det.documentos.some(d => /R1 - Parecer/.test(d.path) && d.versao === 3));
  const ver = await (await fetch(`${url}/api/admin/cb/brains/${brainId}/versoes?caminho=${encodeURIComponent(pasta + '/R1 - Parecer.md')}`, { headers: H })).json();
  assert.deepEqual(ver.versoes.map(v => v.versao), [3, 2, 1]); assert.equal(ver.versoes[0].revertidaDe, 1);
  const tb = await (await fetch(`${url}/api/admin/cb/brains/${brainId}/teste-busca`, { method: 'POST', headers: H, body: JSON.stringify({ pergunta: 'parecer do pedido PED-001' }) })).json();
  assert.equal(tb.modo, 'híbrida'); assert.ok(tb.hits.length > 0);
  const csv = await (await fetch(`${url}/api/admin/cb/brains/${brainId}/auditoria.csv`, { headers: H })).text();
  assert.match(csv, /pendencia_criada/);
  assert.equal((await (await fetch(`${url}/api/admin/cb/brains/${brainId}/auditoria/verificar`, { headers: H })).json()).verificacao.ok, true);
  const semExport = await (await fetch(`${url}/api/admin/cb/brains/${brainId}/expurgar`, { method: 'POST', headers: H, body: JSON.stringify({ confirmacao: `EXPURGAR ${brainId}` }) })).json();
  assert.equal(semExport.ok, false); assert.match(semExport.erro, /Exporte/);
  const zip = await fetch(`${url}/api/admin/cb/brains/${brainId}/exportar`, { headers: H });
  assert.equal(zip.headers.get('content-type'), 'application/zip');
  const AdmZip = require('adm-zip'); const z = new AdmZip(Buffer.from(await zip.arrayBuffer()));
  assert.ok(z.getEntry('catalogo.json') && z.getEntry('auditoria.jsonl'));
  const textoErrado = await (await fetch(`${url}/api/admin/cb/brains/${brainId}/expurgar`, { method: 'POST', headers: H, body: JSON.stringify({ confirmacao: 'sim' }) })).json();
  assert.match(textoErrado.erro, /EXPURGAR/);

  // Adulteração na trilha é detectada
  memoria._adulterarParaTestes(brainId, 2, 'acao', 'outra');
  assert.equal((await BrainDB.verificarAuditoria(brainId)).ok, false);
});
