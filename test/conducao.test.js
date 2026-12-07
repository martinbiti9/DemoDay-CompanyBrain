const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-conducao-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS;
process.env.CONDUCAO_ESTOURO_MS = '150'; process.env.CONDUCAO_ALERTA_MS = '1500'; process.env.CONDUCAO_ESPERA_MS = '2500';
const Cond = require('../server/conducao');
const store = require('../server/store');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

const estourar = (roomId, ms) => { const r = store.rooms.get(roomId); const st = require('../server/game').stage(r); r.game.stageStartedAt = Date.now() - (st.min * 60000 + ms); };
const achar = (dir, re) => { const out = []; const walk = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else if (re.test(n)) out.push(p); } }; walk(dir); return out; };

test('direção: nome configurável, mesa substituta e agente de IA nunca dirige', () => {
  const room = { game: {}, mesas: { com: { active: true, agente: false }, ops: { active: true, agente: true }, fin: { active: false }, cs: { active: true, agente: false } }, participants: {}, _presence: { com: 1 } };
  const d = Cond.configurarDirecao(room, { nome: 'Gestor de produto', substituta: 'ops', segunda: 'ops' });
  assert.equal(d.nome, 'Gestor de produto');
  assert.equal(d.segunda, null, 'segunda opção não repete a substituta');
  assert.equal(Cond.mesaQuePodeDirigir(room, ['ops', 'fin', 'cs']), null, 'agente, inativa e mesa sem pessoas ficam de fora');
  assert.equal(Cond.mesaQuePodeDirigir(room, ['ops', 'com']), 'com');
  assert.throws(() => Cond.configurarDirecao(room, { exercidaPor: 'ops' }), /agente de IA não decide/);
  assert.equal(Cond.configurarDirecao(room, { nome: '<b>' }).nome, 'b');
});

test('condução: alerta após o estouro, aguardar, avanço automático com pendências, fora do prazo e direção por substituição', async (t) => {
  await new Promise(res => server.listen(0, res));
  const url = `http://localhost:${server.address().port}`;
  const room = await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Condução', direcao: { nome: 'Gestor de produto', substituta: 'cs', segunda: 'ops' } }) })).json();
  const owner = client(url); let so; owner.on('state', s => { so = s; });
  t.after(() => { owner.close(); io.close(); server.close(); });
  await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey });
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'c' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  await wait(150);
  const tel = client(url); let stel; tel.on('state', s => { stel = s; }); t.after(() => tel.close());
  await emit(tel, 'hello', { code: so.telaoCode });
  const cs = client(url); let scs; cs.on('state', s => { scs = s; }); t.after(() => cs.close());
  await emit(cs, 'hello', { code: so.mesas.cs.code });
  assert.ok((await emit(cs, 'mesa:checkin-pessoa', { nome: 'Lia Costa', contato: 'lia@x.com', consent: true, papeis: ['lider'] })).ok);
  const fin = client(url); let sfin; fin.on('state', s => { sfin = s; }); t.after(() => fin.close());
  await emit(fin, 'hello', { code: so.mesas.fin.code });
  assert.equal(so.ownerView.direcao.nome, 'Gestor de produto');
  assert.ok((await emit(owner, 'admin:start')).ok);

  // 1) Estouro de 3 min (150 ms no teste): alerta para o mediador; "Aguardar" dá mais tempo
  estourar(room.id, 200);
  await wait(1300);
  assert.ok(so.ownerView.conducao.alerta, 'mediador recebe o alerta');
  assert.equal(so.ownerView.conducao.alerta.stageIndex, 0);
  assert.ok((await emit(owner, 'admin:conducao', { acao: 'aguardar' })).ok);
  await wait(250);
  assert.equal(so.ownerView.conducao.alerta, null);
  assert.ok(so.ownerView.conducao.espera >= 2500, 'mais tempo a partir de agora');
  await wait(1200);
  assert.equal(so.ownerView.conducao.alerta, null, 'sem novo alerta antes do tempo extra');

  // 2) Novo alerta sem resposta: a sala avança sozinha
  estourar(room.id, 600 + so.ownerView.conducao.espera);
  await wait(4200);
  assert.equal(so.game.stageIndex, 1, 'avançou sem o mediador');
  assert.ok(so.timeline.some(e => /avançou sozinha/.test(e.text)));
  assert.ok(!stel.timeline.some(e => e.type === 'conducao'), 'o telão não mostra a condução');

  // 3) Rodada 1: Financeiro decide fora do prazo; o mediador continua e as outras mesas ficam pendentes
  assert.ok((await emit(owner, 'admin:next')).ok);
  await wait(250);
  assert.equal(so.stage.id, 'r1');
  estourar(room.id, 50);
  await wait(200);
  const opcao = sfin.mesa.instr.decisao.opcoes[0];
  const dec = await emit(fin, 'mesa:decisao', { opcao });
  assert.equal(dec.ok, true); assert.equal(dec.decisao.foraDoPrazo, true);
  estourar(room.id, 300);
  await wait(1300);
  assert.deepEqual(so.ownerView.conducao.alerta.pendentes.sort(), ['cs'], 'só mesas com pessoas ficam pendentes; Comercial e Operações estão vazias');
  assert.ok((await emit(owner, 'admin:conducao', { acao: 'continuar' })).ok);
  await wait(200);
  assert.equal(so.stage.id, 'r2');
  assert.equal(so.ownerView.conducao.pendencias.filter(p => p.stageId === 'r1').length, 1);
  assert.ok(!so.ownerView.conducao.pendencias.some(p => p.stageId === 'r1' && p.area === 'fin'), 'quem decidiu não fica pendente');
  assert.ok(so.ownerView.selos.some(s => s.tipo === 'fora-do-prazo' && s.mesa === 'fin'));
  const fFin = achar(path.join(BRAINS, 'c'), /^03 - Rodada 1/).map(p => fs.readFileSync(p, 'utf8')).join('\n');
  assert.match(fFin, /Selo: fora do prazo/);
  const telaoJson = JSON.stringify(stel);
  assert.ok(!/pendencias|"selos"|"pessoas"/.test(telaoJson), 'telão sem pendências, selos ou presença');

  // 4) Etapa da direção sem decisão do mediador: a mesa substituta decide por substituição
  assert.ok((await emit(owner, 'admin:next')).ok);
  await wait(200);
  assert.equal(so.stage.id, 'ceo');
  estourar(room.id, 20);
  await wait(1300);
  assert.equal(so.ownerView.direcao.exercidaPor, 'cs');
  assert.equal(scs.mesa.direcao.exercendo, true);
  assert.equal(scs.mesa.direcao.podeRegistrar, true);
  assert.equal(sfin.mesa.direcao.exercendo, false);
  assert.equal((await emit(fin, 'mesa:decisoes-direcao', { rows: [{ pedido: 'PED-001', decisao: 'Revisar', margem: '' }] })).ok, false);
  assert.ok((await emit(cs, 'mesa:decisoes-direcao', { rows: [{ pedido: 'PED-001', decisao: 'Revisar', margem: '' }] })).ok);
  await wait(200);
  const ata = achar(path.join(BRAINS, 'c'), /Registro CEO/).map(p => fs.readFileSync(p, 'utf8')).join('\n');
  assert.match(ata, /Decisão por substituição: liderança da Mesa 4/);
  assert.match(ata, /Gestor de produto/);
  assert.ok(so.ownerView.selos.some(s => s.tipo === 'decisao-substituicao'));
  // O mediador retoma a direção quando quiser
  assert.ok((await emit(owner, 'admin:direcao', { exercidaPor: 'mediador' })).ok);
  await wait(300);
  assert.equal(scs.mesa.direcao.exercendo, false);
});
