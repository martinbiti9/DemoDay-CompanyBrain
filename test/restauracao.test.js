// Cockpit final que mostrava os dados e depois zerava: servidor reiniciado sem disco (plano gratuito do
// Render, outra instância) restaurava a sala da nuvem e a primeira leitura da pasta vazia zerava tudo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-rest-a-'));
const B = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-rest-b-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = A;
const store = require('../server/store');
const game = require('../server/game');

async function partidaNoCockpit() {
  const room = store.createRoom({ name: 'Restauração' });
  await game.connectStorage(room, { provider: 'local', config: { folder: 'p' } });
  await game.seed(room); await game.start(room);
  for (let i = 0; i < 8; i++) await game.next(room);
  await game.scan(room, true, { skipAi: true });
  return room;
}

test('sala restaurada num servidor sem disco mantém os indicadores do cockpit e avisa', async () => {
  const room = await partidaNoCockpit();
  assert.equal(game.stage(room).id, 'cockpit');
  const antes = { pedidos: room.derived.orders.length, kpis: { ...room.derived.kpis } };
  assert.ok(antes.pedidos > 0 && antes.kpis.pipeline > 0, 'a partida chegou ao cockpit com dados');
  const foto = JSON.parse(JSON.stringify(game.exportSnapshot(room)));
  foto.ownerKey = room.ownerKey;
  store.rooms.delete(room.id);
  // Instância nova: a pasta local volta vazia
  process.env.LOCAL_BRAINS_DIR = B;
  const { room: r2 } = store.restoreRoom(foto);
  assert.equal(r2.derived.orders.length, antes.pedidos);
  await game.connectStorage(r2, { provider: 'local', config: r2.storage.config });
  await game.scan(r2, true, { skipAi: true });
  assert.equal(r2.derived.orders.length, antes.pedidos, 'pedidos continuam');
  assert.equal(r2.derived.kpis.pipeline, antes.kpis.pipeline, 'propostas em aberto continuam');
  assert.equal(r2.derived.kpis.satisfacao, antes.kpis.satisfacao, 'satisfação continua');
  assert.equal(r2.brain.files.length, foto.filesSummary.length, 'lista de arquivos continua');
  assert.match(r2.brain.error, /voltou vazia/);
  const st = game.publicState(r2, 'owner');
  assert.equal(st.brain.vazia, true);
  assert.equal(st.persist.orders.length, antes.pedidos, 'a foto que o app salvaria na nuvem continua com os dados');
  // Outras ações que recalculam (decisão, rodada extra) também não zeram antes de haver texto lido
  game.derive && game.derive(r2);
  assert.equal(r2.derived.orders.length, antes.pedidos);
  process.env.LOCAL_BRAINS_DIR = A;
});

test('pasta que volta a ter arquivos recalcula normalmente', async () => {
  const room = await partidaNoCockpit();
  const foto = JSON.parse(JSON.stringify(game.exportSnapshot(room))); foto.ownerKey = room.ownerKey;
  store.rooms.delete(room.id);
  const { room: r2 } = store.restoreRoom(foto); // mesma pasta (Drive, OneDrive, GitHub ou disco que sobreviveu)
  await game.connectStorage(r2, { provider: 'local', config: r2.storage.config });
  await game.scan(r2, true, { skipAi: true });
  assert.equal(r2._restaurada, false, 'leu os textos e saiu do modo foto');
  assert.equal(r2.brain.error, null);
  assert.equal(r2.derived.orders.length, room.derived.orders.length);
  assert.equal(r2.derived.kpis.pipeline, room.derived.kpis.pipeline);
});
