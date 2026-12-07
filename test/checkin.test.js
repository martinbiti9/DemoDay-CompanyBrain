const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-checkin-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS; process.env.LIDER_TOLERANCIA_MS = '150';
const P = require('../server/participants');
const C = require('../server/content');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

const sala = () => ({ id: 'sala-teste', participants: {} });
const pessoa = (over = {}) => ({ nome: 'Ana Souza', contato: 'ana@email.com', consent: true, papeis: ['lider'], ...over });

test('check-in: valida nome, contato e consentimento e nunca guarda o contato em claro', () => {
  const r = sala();
  assert.throws(() => P.checkin(r, 'fin', pessoa({ nome: 'A' })), /nome/);
  assert.throws(() => P.checkin(r, 'fin', pessoa({ contato: 'abc' })), /e-mail ou celular/);
  assert.throws(() => P.checkin(r, 'fin', pessoa({ consent: false })), /autorizar/);
  assert.throws(() => P.checkin(r, 'fin', pessoa({ papeis: [] })), /papel/);
  const { participante } = P.checkin(r, 'fin', pessoa());
  assert.equal(participante.contatoTipo, 'email');
  assert.ok(!JSON.stringify(r.participants).includes('ana@email.com'), 'contato não fica em claro');
  const cel = P.checkin(r, 'fin', pessoa({ nome: 'Bia', contato: '(11) 98888-7777', papeis: ['auditor'] }));
  assert.equal(cel.participante.contatoTipo, 'celular');
  const persist = JSON.stringify(P.paraPersistir(r));
  assert.ok(!/token|contatoHash/.test(persist), 'a versão salva na nuvem não leva token nem hash');
});

test('check-in: Líder único, uma IA por função, quem declara IA vira Piloto, limites e retomada', () => {
  const r = sala();
  const ana = P.checkin(r, 'fin', pessoa({ ia: 'Claude', funcao: 'redatora' })).participante;
  assert.deepEqual(ana.papeis, ['lider', 'piloto']);
  assert.throws(() => P.checkin(r, 'fin', pessoa({ nome: 'Caio', contato: 'caio@x.com' })), /já tem Líder: Ana/);
  assert.throws(() => P.checkin(r, 'fin', pessoa({ nome: 'Caio', contato: 'caio@x.com', papeis: ['guardiao'], ia: 'ChatGPT', funcao: 'redatora' })), /Redatora já é exercida por Claude/);
  const joao = P.checkin(r, 'fin', pessoa({ nome: 'João Lima', contato: 'joao@x.com', papeis: ['guardiao'], ia: 'ChatGPT', funcao: 'analista' })).participante;
  assert.equal(joao.ia.confirmada, false);
  // Outra mesa pode usar a mesma marca e a mesma função
  assert.ok(P.checkin(r, 'com', pessoa({ nome: 'Ivo', contato: 'ivo@x.com', ia: 'Claude', funcao: 'redatora' })).participante);
  // Retomada: mesmo nome e contato devolvem a mesma pessoa
  const volta = P.checkin(r, 'fin', { nome: 'ana souza', contato: 'ANA@email.com', consent: true });
  assert.equal(volta.retomado, true);
  assert.equal(volta.participante.id, ana.id);
  // Limite de pessoas por mesa
  for (let i = 0; i < 5; i++) P.checkin(r, 'ops', pessoa({ nome: `Pessoa ${i}`, contato: `p${i}@x.com`, papeis: ['portavoz'] }));
  for (let i = 5; i < 8; i++) P.checkin(r, 'ops', pessoa({ nome: `Pessoa ${i}`, contato: `p${i}@x.com`, papeis: ['auditor'] }));
  assert.throws(() => P.checkin(r, 'ops', pessoa({ nome: 'Nona', contato: 'n@x.com', papeis: ['auditor'] })), /já tem 8 pessoas/);
});

test('decisão e liderança: só a liderança decide; ausência ou estouro liberam a substituição', async () => {
  const r = sala();
  const ana = P.checkin(r, 'fin', pessoa()).participante;
  const joao = P.checkin(r, 'fin', pessoa({ nome: 'João', contato: 'joao@x.com', papeis: ['guardiao'] })).participante;
  assert.equal(P.podeDecidir(r, 'fin', ana.id), true);
  assert.equal(P.podeDecidir(r, 'fin', joao.id), false);
  assert.equal(P.podeDecidir(r, 'com', null), true, 'mesa sem check-in segue aberta');
  assert.throws(() => P.assumirLideranca(r, 'fin', joao.id, {}), /Líder está online/);
  // Estouro do tempo sem decisão
  assert.equal(P.assumirLideranca(r, 'fin', joao.id, { tempoEstourado: true, decidida: false }).motivo, 'estouro');
  assert.equal(P.podeDecidir(r, 'fin', joao.id), true);
  assert.equal(P.podeDecidir(r, 'fin', ana.id), false, 'nunca há duas lideranças');
  // A Líder original retoma ao voltar
  assert.equal(P.assumirLideranca(r, 'fin', ana.id, {}).motivo, 'retorno');
  // Ausência prolongada
  P.marcarPresenca(r, ana.id, false);
  assert.throws(() => P.assumirLideranca(r, 'fin', joao.id, {}), /Líder está online/);
  await wait(200);
  assert.equal(P.assumirLideranca(r, 'fin', joao.id, {}).motivo, 'ausencia');
  assert.ok(r.selos.some(s => /ausência prolongada/.test(s.texto)));
});

test('confirmação da IA: código do Manual, formato do registro e chave da mesa', () => {
  const r = sala();
  const ana = P.checkin(r, 'fin', pessoa({ ia: 'Claude', funcao: 'redatora' })).participante;
  const pedido = P.textoCheckinIA(r, 'fin', ana);
  assert.match(pedido, /Mesa 3/);
  assert.equal(P.confirmarIA(r, 'fin', ana.id, pedido).ok, false, 'colar o pedido não confirma');
  const semCodigo = P.confirmarIA(r, 'fin', ana.id, '# Check-in Mesa 3 · Financeiro\npedido;parecer;recebido;pago');
  assert.equal(semCodigo.ok, false);
  assert.match(semCodigo.motivo, /BAOBA-26/);
  const ok = P.confirmarIA(r, 'fin', ana.id, `# Check-in Mesa 3 · Financeiro\nIA: Claude · função: Redatora · piloto: Ana\nCódigo do Manual: ${C.CODE}\npedido;parecer;recebido;pago\nEXEMPLO;Recomendo;0;0`);
  assert.equal(ok.ok, true);
  assert.equal(r.participants[ana.id].ia.confirmada, true);
  assert.ok(P.nomeArquivoCheckinIA('fin', r.participants[ana.id]).startsWith('00 - Check-in Mesa 3'));
});

test('integração: check-in pelo socket, retomada, proposta da não Líder e confirmação da IA gravada no Company Brain', async (t) => {
  await new Promise(res => server.listen(0, res));
  const url = `http://localhost:${server.address().port}`;
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Check-in' }) })).json();
  const owner = client(url); let so; owner.on('state', s => { so = s; });
  t.after(() => { owner.close(); io.close(); server.close(); });
  assert.equal((await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey })).role, 'owner');
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'b' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  await wait(200);
  const code = so.mesas.fin.code;
  const a = client(url); let sa; a.on('state', s => { sa = s; }); t.after(() => a.close());
  await emit(a, 'hello', { code });
  const ck = await emit(a, 'mesa:checkin-pessoa', pessoa({ ia: 'Claude', funcao: 'redatora' }));
  assert.equal(ck.ok, true);
  const b = client(url); let sb; b.on('state', s => { sb = s; }); t.after(() => b.close());
  await emit(b, 'hello', { code });
  assert.ok((await emit(b, 'mesa:checkin-pessoa', pessoa({ nome: 'João', contato: 'joao@x.com', papeis: ['guardiao'] }))).ok);
  await wait(250);
  assert.equal(sa.mesa.eu.nome, 'Ana Souza');
  assert.ok(sa.mesa.eu.checkinIA.includes('CHECK-IN DA IA'));
  assert.equal(sa.mesa.pessoas.online, 2);
  assert.equal(so.ownerView.pessoas.fin.pessoas.length, 2, 'o cockpit vê as pessoas');
  assert.ok(!JSON.stringify(sa).includes('joao@x.com') && !JSON.stringify(so).includes('ana@email.com'), 'contato não circula');
  // Confirmação da IA grava o check-in no Company Brain
  const conf = await emit(a, 'mesa:ia-confirmar', { text: `# Check-in Mesa 3 · Financeiro\nCódigo do Manual: ${C.CODE}\npedido;parecer;recebido;pago\nEXEMPLO;;;` });
  assert.equal(conf.ok, true); assert.equal(conf.checks.every(c => c.ok), true);
  const dir = path.join(BRAINS, 'b', '03_Financeiro');
  assert.ok(fs.readdirSync(dir).some(n => /^00 - Check-in Mesa 3 · Claude Redatora/.test(n)));
  // Jogo começa; João propõe, Ana confirma
  assert.ok((await emit(owner, 'admin:start')).ok);
  await wait(200);
  const prop = await emit(b, 'mesa:decisao', { texto: 'Mapear as regras de margem' });
  assert.equal(prop.ok, true); assert.equal(prop.proposta, true);
  await wait(250);
  assert.equal(sa.mesa.proposta.autor, 'João');
  assert.equal(sa.mesa.decisao, null);
  assert.ok((await emit(a, 'mesa:confirmar-proposta')).ok);
  await wait(250);
  assert.equal(sa.mesa.decisao.texto, 'Mapear as regras de margem');
  // Retomada pelo token após cair
  a.close();
  await wait(200);
  assert.equal(so.ownerView.pessoas.fin.lider.online, false);
  const a2 = client(url); let sa2; a2.on('state', s => { sa2 = s; }); t.after(() => a2.close());
  const h = await emit(a2, 'hello', { code, pid: ck.pid, token: ck.token });
  assert.equal(h.pid, ck.pid);
  await wait(250);
  assert.equal(sa2.mesa.eu.id, ck.pid);
  assert.equal(sa2.mesa.eu.ia.confirmada, true);
  // Token errado não recupera a pessoa
  const x = client(url); t.after(() => x.close());
  assert.equal((await emit(x, 'hello', { code, pid: ck.pid, token: 'errado' })).pid, null);
});

test('retenção: depois de 30 dias saem contato e token; a nuvem leva só o primeiro nome', () => {
  const r = { id: 'sala-ret', participants: {}, createdAt: Date.now() - 40 * 86400000, game: { status: 'ended', endedAt: Date.now() - 31 * 86400000 } };
  const { participante } = P.checkin(r, 'fin', pessoa({ nome: 'Ana Souza Lima' }));
  assert.equal(P.paraPersistir(r)[0].nome, 'Ana', 'nuvem só com o primeiro nome');
  assert.equal(P.aplicarRetencao(r, Date.now()), true);
  const p = r.participants[participante.id];
  assert.equal(p.token, undefined); assert.equal(p.contatoHash, undefined); assert.equal(p.nome, 'Ana');
  assert.equal(P.porToken(r, participante.id, participante.token), null, 'retomada pelo token deixa de funcionar');
  assert.equal(P.aplicarRetencao(r, Date.now()), false, 'aplica uma vez só');
  const recente = { id: 'sala-nova', participants: {}, createdAt: Date.now(), game: { status: 'running' } };
  P.checkin(recente, 'fin', pessoa());
  assert.equal(P.aplicarRetencao(recente, Date.now()), false, 'partida recente não é tocada');
});
