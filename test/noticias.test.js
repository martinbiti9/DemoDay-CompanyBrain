const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-noticias-'));
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = BRAINS; delete process.env.GEMINI_API_KEY;
const News = require('../server/news');
const store = require('../server/store');
const game = require('../server/game');
const { server, io } = require('../server/index');
const { client, emit, wait } = require('./helpers');

test('biblioteca reserva: provocações fictícias, sem regra e sem travessão', () => {
  assert.ok(News.BIBLIOTECA.length >= 20);
  assert.ok(News.BIBLIOTECA.every(n => ['contexto', 'ruido'].includes(n.tipo)), 'a biblioteca nunca traz regra');
  assert.ok(News.BIBLIOTECA.filter(n => n.tipo === 'ruido').length >= 6 && News.BIBLIOTECA.filter(n => n.tipo === 'contexto').length >= 10);
  assert.ok(News.BIBLIOTECA.every(n => !/[—–]/.test(n.titulo + n.texto)), 'sem travessão');
  assert.ok(News.BIBLIOTECA.some(n => /concorr/i.test(n.titulo)) && News.BIBLIOTECA.some(n => /30 dias/.test(n.titulo)) && News.BIBLIOTECA.some(n => /aliciado/i.test(n.titulo)));
});

test('notícias: fila por rodada, até 2 por rodada, arquivo NOT no Company Brain, abertura, citação, regra só do mediador e sem repetir', async (t) => {
  await new Promise(res => server.listen(0, res));
  const url = `http://localhost:${server.address().port}`;
  const nova = async nome => (await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: nome }) })).json());
  const room = await nova('Notícias');
  const owner = client(url); let so; owner.on('state', s => { so = s; });
  t.after(() => { owner.close(); io.close(); server.close(); });
  await emit(owner, 'hello', { roomId: room.id, ownerKey: room.ownerKey });
  assert.ok((await emit(owner, 'admin:storage', { provider: 'local', config: { folder: 'n' } })).ok);
  assert.ok((await emit(owner, 'admin:seed')).ok);
  await wait(150);
  const tel = client(url); let stel; tel.on('state', s => { stel = s; }); t.after(() => tel.close());
  await emit(tel, 'hello', { code: so.telaoCode });
  const fin = client(url); let sfin; fin.on('state', s => { sfin = s; }); t.after(() => fin.close());
  await emit(fin, 'hello', { code: so.mesas.fin.code });
  assert.ok((await emit(fin, 'mesa:checkin-pessoa', { nome: 'Ana Souza', contato: 'ana@x.com', consent: true, papeis: ['lider'] })).ok);
  assert.ok((await emit(owner, 'admin:start')).ok);
  await wait(250);
  assert.equal(so.noticias.fila.length, 0, 'abertura não tem notícia');
  assert.ok((await emit(owner, 'admin:next')).ok); assert.ok((await emit(owner, 'admin:next')).ok);
  await wait(250);
  assert.equal(so.stage.id, 'r1');
  const fila = so.noticias.fila.filter(x => x.stageId === 'r1');
  assert.equal(fila.length, 2, 'duas candidatas na fila da rodada');
  assert.ok(fila.every(x => x.origem === 'biblioteca'), 'sem IA no servidor, entra a biblioteca');
  assert.ok(new Set(fila.map(x => x.tipo)).size === 2, 'uma de contexto e uma de ruído');
  assert.equal(stel.noticias.fila, undefined, 'telão não vê a fila');

  // Publicar: arquivo NOT-001 em 00_Conhecimento/Mercado
  assert.ok((await emit(owner, 'admin:noticia', { acao: 'publicar', id: fila[0].id })).ok);
  await wait(250);
  const n1 = so.noticias.itens[0];
  assert.equal(n1.id, 'NOT-001');
  const dir = path.join(BRAINS, 'n', '00_Conhecimento', 'Mercado');
  const arq = fs.readdirSync(dir).find(f => f.startsWith('NOT-001'));
  assert.ok(arq); assert.match(fs.readFileSync(path.join(dir, arq), 'utf8'), /Notícia simulada/);
  assert.equal(stel.noticias.itens[0].titulo, n1.titulo, 'telão mostra a notícia');
  assert.equal(stel.noticias.itens[0].abertaPor, undefined, 'telão não vê quem abriu');
  assert.equal(sfin.noticias.itens[0].id, 'NOT-001');
  // Abertura e citação
  assert.ok((await emit(fin, 'mesa:noticia-aberta', { id: 'NOT-001' })).ok);
  const opcao = sfin.mesa.instr.decisao.opcoes[0];
  assert.ok((await emit(fin, 'mesa:decisao', { opcao, porque: 'considerando a NOT-001' })).ok);
  await wait(250);
  assert.deepEqual(so.noticias.itens[0].abertaPor.fin, ['Ana']);
  assert.deepEqual(so.noticias.itens[0].citadaPor, ['fin']);
  assert.match(game.contextFor(store.rooms.get(room.id), 'ops'), /NOT-001/, 'a notícia entra no contexto das mesas');
  // Mediador escreve a segunda; a terceira comum é recusada; regra do mediador passa
  assert.ok((await emit(owner, 'admin:noticia', { acao: 'escrever', tipo: 'contexto', titulo: 'Cliente pede desconto extra', texto: 'O instituto quer 5% a mais de desconto.' })).ok);
  await wait(200);
  const resto = so.noticias.fila.find(x => x.stageId === 'r1');
  assert.match((await emit(owner, 'admin:noticia', { acao: 'publicar', id: resto.id })).erro, /já teve 2/);
  assert.ok((await emit(owner, 'admin:noticia', { acao: 'escrever', tipo: 'regra', titulo: 'Margem mínima passa a 32%', texto: 'A partir de agora a margem mínima é 32%.' })).ok);
  await wait(200);
  assert.equal(so.noticias.itens.length, 3);
  assert.equal(so.noticias.itens[2].tipo, 'regra');
  assert.equal(so.noticias.itens[2].origem, 'mediador');

  // Publicação automática na rodada seguinte
  assert.ok((await emit(owner, 'admin:next')).ok);
  await wait(250);
  assert.equal(so.stage.id, 'r2');
  const r = store.rooms.get(room.id);
  const primeira = Math.min(...r.news.fila.filter(x => x.stageId === 'r2').map(x => x.quandoMs));
  r.game.stageStartedAt = Date.now() - primeira - 50;
  await wait(1400);
  assert.equal(so.noticias.itens.filter(x => x.stageId === 'r2').length, 1, 'saiu sozinha no momento agendado');

  // Sem repetir entre salas: títulos publicados não voltam na fila de outra sala
  const usados = new Set(so.noticias.itens.map(x => News._chave(x.titulo)));
  const outra = store.rooms.get((await nova('Outra')).id);
  News.prepararEtapa(outra, game.stagesOf(outra).find(s => s.id === 'r1'));
  assert.ok(outra.news.fila.length === 2 && outra.news.fila.every(x => !usados.has(News._chave(x.titulo))));
  // Persistência: a lista vai para o snapshot e volta na restauração
  const snap = game.exportSnapshot(r);
  assert.ok(Array.isArray(snap.news) && snap.news.length >= 4 && snap.news.length <= 60);
});
