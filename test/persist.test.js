const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-persist-'));
process.env.PERSIST = 'false';
process.env.LOCAL_BRAINS_DIR = BRAINS;

const store = require('../server/store');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

test('exportação e restauração de partida preservam códigos, etapa, decisões, KPIs e histórico sem expor segredos', async (t) => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const owner = client(url);
  let st = null;
  owner.on('state', s => { st = s; });
  t.after(() => { owner.close(); io.close(); server.close(); });

  const created = await (await fetch(url + '/api/rooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Turma Diretoria 2026' }),
  })).json();
  assert.ok(created.id && created.ownerKey && created.persist, 'criação retorna snapshot persistível');
  assert.equal(created.persist.name, 'Turma Diretoria 2026');

  assert.equal((await emit(owner, 'hello', { roomId: created.id, ownerKey: created.ownerKey })).role, 'owner');
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'turma-dir' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  assert.ok((await emit(owner, 'admin:start')).ok);
  await emit(owner, 'admin:next'); // prova1
  await emit(owner, 'admin:next'); // conexao
  await emit(owner, 'admin:next'); // r1
  await wait(300);

  const root = path.join(BRAINS, 'turma-dir');
  fs.writeFileSync(
    path.join(root, '01_Comercial', 'R1 - Registro Comercial.md'),
    '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Horizonte;200;150;10;10;Proposta\n```\naprendizado: persistência permite retomar o jogo\n'
  );
  assert.ok((await emit(owner, 'admin:scan')).ok);
  await wait(300);

  const snap = st.persist;
  assert.ok(snap, 'estado do mediador inclui snapshot persistível');
  assert.equal(snap.stageId, 'r1');
  assert.equal(snap.kpis.pipeline, 27000);
  assert.equal(snap.storage.token, undefined, 'nunca inclui segredos no snapshot');
  assert.equal(snap.storage.githubToken, undefined, 'nunca inclui githubToken no snapshot');

  const comCode = st.mesas.com.code;
  const telaoCode = st.telaoCode;

  // Simula reinício do servidor limpando a memória
  store.rooms.delete(created.id);
  assert.equal(store.rooms.get(created.id), undefined);

  // Valida rejeição de payload inválido
  const badRes = await fetch(url + '/api/rooms/restore', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: '../bad', ownerKey: 'curta' }),
  });
  assert.equal(badRes.status, 400);

  // Restaura a partir do documento salvo
  const restoreRes = await (await fetch(url + '/api/rooms/restore', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...snap, ownerKey: created.ownerKey }),
  })).json();
  assert.equal(restoreRes.ok, true);
  assert.equal(restoreRes.id, created.id);
  assert.equal(restoreRes.reconnected, true, 'pasta local é reconectada automaticamente');

  // Reconecta mediador e mesa com os MESMOS códigos originais
  const owner2 = client(url);
  let st2 = null;
  owner2.on('state', s => { st2 = s; });
  t.after(() => owner2.close());
  assert.equal((await emit(owner2, 'hello', { roomId: created.id, ownerKey: created.ownerKey })).role, 'owner');
  await wait(250);

  assert.equal(st2.room.name, 'Turma Diretoria 2026');
  assert.equal(st2.stage.id, 'r1');
  assert.equal(st2.mesas.com.code, comCode, 'código da mesa preservado');
  assert.equal(st2.telaoCode, telaoCode, 'código do telão preservado');
  assert.equal(st2.kpis.pipeline, 27000, 'KPIs preservados');
  assert.ok(st2.learnings.some(l => l.text === 'persistência permite retomar o jogo'));

  const mesaCom = client(url);
  t.after(() => mesaCom.close());
  assert.equal((await emit(mesaCom, 'hello', { code: comCode })).area, 'com', 'mesa entra com o mesmo código após restauração');
});
