// Sincronização das pastas do Company Brain: Google Drive simulado em memória.
// Cobre a corrida que criava pastas duplicadas, o acesso de 1 hora que vencia no meio da partida e a fila
// que guarda as gravações até o acesso voltar.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.PERSIST = 'false'; process.env.LOCAL_BRAINS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-sync-'));
const store = require('../server/store');
const game = require('../server/game');
const { makeProvider, criarProvider } = require('../server/providers');

// ---------- Google Drive falso ----------
const FOLDER = 'application/vnd.google-apps.folder';
const drive = { itens: new Map(), seq: 0, tokenValido: 'tok1', chamadas: 0 };
const espera = ms => new Promise(r => setTimeout(r, ms));
const resp = (status, corpo) => ({ ok: status < 400, status, json: async () => corpo, text: async () => (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)), arrayBuffer: async () => Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) });
function consulta(q) {
  const nome = /name='((?:[^'\\]|\\.)*)'/.exec(q); const pai = /'([^']+)' in parents/.exec(q);
  return [...drive.itens.values()].filter(f => !f.trashed && f.parents.includes(pai[1]) && (!nome || f.name === nome[1].replace(/\\'/g, "'")) && (!/mimeType=/.test(q) || f.mimeType === FOLDER));
}
const fetchReal = global.fetch;
global.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  if (!u.hostname.endsWith('googleapis.com')) return fetchReal(url, opts);
  drive.chamadas++;
  const auth = (opts.headers && (opts.headers.Authorization || opts.headers.authorization)) || '';
  if (auth !== `Bearer ${drive.tokenValido}`) return resp(401, { error: 'invalid_token' });
  const m = opts.method || 'GET';
  const idDe = () => decodeURIComponent(u.pathname.split('/files/')[1] || '');
  if (u.pathname.endsWith('/about')) return resp(200, { user: { emailAddress: 'mediador@x.com' } });
  if (m === 'GET' && u.pathname.endsWith('/drive/v3/files') && !u.pathname.includes('/upload/')) return resp(200, { files: consulta(u.searchParams.get('q')).map(f => ({ id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.mod, version: String(f.v), size: String((f.conteudo || '').length) })) });
  if (m === 'GET' && u.pathname.includes('/drive/v3/files/')) { const f = drive.itens.get(idDe()); if (!f) return resp(404, {}); return u.searchParams.get('alt') === 'media' ? resp(200, f.conteudo) : resp(200, { id: f.id, name: f.name }); }
  if (m === 'POST' && u.pathname.endsWith('/drive/v3/files') && !u.pathname.includes('/upload/')) {
    const b = JSON.parse(opts.body); await espera(15); // a criação demora: é aí que a corrida aparecia
    const id = `p${++drive.seq}`; drive.itens.set(id, { id, name: b.name, mimeType: b.mimeType, parents: b.parents, mod: new Date().toISOString(), v: 1 });
    return resp(200, { id });
  }
  if (m === 'POST' && u.pathname.includes('/upload/')) {
    const txt = Buffer.from(opts.body).toString('utf8'); const partes = txt.split(/--cb\d+/);
    const meta = JSON.parse(partes[1].split('\r\n\r\n')[1]); const conteudo = partes[2].split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
    const id = `f${++drive.seq}`; drive.itens.set(id, { id, name: meta.name, mimeType: 'text/markdown', parents: meta.parents, conteudo, mod: new Date().toISOString(), v: 1 });
    return resp(200, { id });
  }
  if (m === 'PATCH' && u.pathname.includes('/upload/')) { const f = drive.itens.get(idDe()); f.conteudo = String(opts.body); f.v++; f.mod = new Date().toISOString(); return resp(200, { id: f.id }); }
  return resp(400, { error: `rota falsa sem suporte: ${m} ${u.pathname}` });
};
const pastas = nome => [...drive.itens.values()].filter(f => f.mimeType === FOLDER && f.name === nome).length;
const arquivo = nome => [...drive.itens.values()].find(f => f.mimeType !== FOLDER && f.name === nome);

async function salaNoDrive() {
  const room = store.createRoom({ name: 'Sync' });
  const st = await game.connectStorage(room, { provider: 'gdrive', config: { rootName: 'Company Brain Sync' }, gdriveToken: drive.tokenValido });
  assert.equal(st.connected, true, st.error);
  return room;
}

test('gravações simultâneas numa pasta nova não duplicam pastas no Drive', async () => {
  const room = await salaNoDrive();
  // Sem a fila (como era antes): a corrida cria pastas repetidas
  await Promise.all([1, 2, 3, 4].map(i => criarProvider(room).writeText(`Antes/velho${i}.md`, 'x')));
  assert.ok(pastas('Antes') > 1, 'o teste reproduz a corrida antiga');
  // Com a fila: duas mesas, um agente e uma notícia gravando ao mesmo tempo
  await Promise.all([1, 2, 3, 4, 5, 6].map(i => makeProvider(room).writeText(`03_Financeiro/Nova pasta/arq${i}.md`, `conteúdo ${i}`)));
  assert.equal(pastas('Nova pasta'), 1);
  assert.equal(pastas('03_Financeiro'), 1);
  for (let i = 1; i <= 6; i++) assert.equal(arquivo(`arq${i}.md`).conteudo, `conteúdo ${i}`);
});

test('acesso de 1 hora vence no meio da partida: o jogo avisa, guarda na fila e envia ao renovar', async () => {
  const room = await salaNoDrive();
  await game.seed(room);
  const lidos = room.brain.files.length;
  assert.ok(lidos > 5, 'estrutura criada e lida');
  // Passa 1 hora: o Google recusa o acesso antigo
  room._secrets.gdrive.expires_at = Date.now() - 1000; drive.tokenValido = 'tok2';
  const antes = drive.chamadas;
  await game.scan(room, true, { skipAi: true });
  assert.equal(drive.chamadas, antes, 'com o acesso vencido o jogo não fica batendo na API');
  assert.match(room.brain.error, /venceu/);
  assert.ok(room.storage.syncParadaDesde);
  assert.ok(room.timeline.some(e => e.type === 'erro' && /venceu/.test(e.text)), 'o mediador vê o registro');
  const dono = game.publicState(room, 'owner');
  assert.ok(dono.storage.gdriveExpiraEm < Date.now()); assert.equal(dono.storage.gdriveRenovaSozinho, false);
  const mesa = game.publicState(room, 'mesa', 'fin');
  assert.equal(mesa.brain.syncParada, true); assert.equal(mesa.brain.error, undefined, 'mesa não vê o erro técnico');
  // Uma decisão gravada nesse intervalo vai para a fila, não se perde
  const r = await makeProvider(room).writeText('03_Financeiro/03 - Rodada 1 - Decisão.md', '# Decisão\nRevisar');
  assert.equal(r.pendente, true);
  assert.equal(game.publicState(room, 'owner').storage.pendentes, 1);
  assert.equal(arquivo('03 - Rodada 1 - Decisão.md'), undefined);
  // Reconectar o mesmo tipo de pasta não descarta a fila
  await game.connectStorage(room, { provider: 'gdrive', config: room.storage.config, gdriveToken: 'tok-velho' });
  assert.equal(room.storage.pendentes.length, 1);
  // Renovação (o que a rota de renovar faz): acesso novo e leitura
  room._secrets.gdrive = { access_token: 'tok2', expires_at: Date.now() + 55 * 60000, clientManaged: true };
  room.storage.connected = true;
  await game.scan(room, true, { skipAi: true });
  assert.equal(arquivo('03 - Rodada 1 - Decisão.md').conteudo, '# Decisão\nRevisar', 'a fila foi enviada');
  assert.equal(room.storage.pendentes.length, 0);
  assert.equal(room.storage.syncParadaDesde, null);
  assert.equal(room.brain.error, null);
  assert.ok(room.brain.files.some(f => f.name === '03 - Rodada 1 - Decisão.md'), 'e o jogo já leu o arquivo');
  assert.ok(room.timeline.some(e => /retomada/.test(e.text)));
});

test('rota de renovar do mediador envia a fila e retoma a sincronização', async (t) => {
  const { server, io } = require('../server/index');
  await new Promise(res => server.listen(0, res));
  t.after(() => { io.close(); server.close(); });
  drive.tokenValido = 'tok3';
  const room = await salaNoDrive();
  room._secrets.gdrive.expires_at = Date.now() - 1; drive.tokenValido = 'tok4';
  await game.scan(room, true, { skipAi: true });
  await makeProvider(room).writeText('00_Conhecimento/Mercado/NOT-001 - Teste.md', 'notícia');
  assert.equal(room.storage.pendentes.length, 1);
  const base = `http://localhost:${server.address().port}`;
  const negado = await fetch(`${base}/api/rooms/${room.id}/gdrive/refresh-token`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer tok4', 'x-owner-key': 'errada' }, body: '{}' });
  assert.equal(negado.status, 403, 'só o mediador renova');
  const r = await fetch(`${base}/api/rooms/${room.id}/gdrive/refresh-token`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer tok4', 'x-owner-key': room.ownerKey }, body: '{}' });
  const j = await r.json();
  assert.equal(j.ok, true, j.erro);
  assert.equal(j.storage.pendentes, 0); assert.equal(j.storage.syncParadaDesde, null);
  assert.equal(arquivo('NOT-001 - Teste.md').conteudo, 'notícia');
});

test('erro que não é de acesso nem de rede continua aparecendo (não vai para a fila)', async () => {
  const room = store.createRoom({ name: 'Local' });
  await game.connectStorage(room, { provider: 'local', config: { folder: 'pasta-erro' } });
  await assert.rejects(makeProvider(room).writeText('../fora.md', 'x'), /fora do Company Brain/);
  assert.equal((room.storage.pendentes || []).length, 0);
});

test('GitHub: se outra gravação mudou o arquivo no meio, relê e grava de novo', async () => {
  const GitHub = require('../server/providers/github');
  const put = []; let conflitos = 1; let sha = 'a1';
  const anterior = global.fetch;
  global.fetch = async (url, opts = {}) => {
    const m = opts.method || 'GET';
    if (m === 'GET') return resp(200, { sha });
    if (m === 'PUT') {
      const b = JSON.parse(opts.body); put.push(b.sha);
      if (conflitos-- > 0) { sha = 'b2'; return resp(409, '{"message":"is at b2 but expected a1","documentation_url":"sha does not match"}'); }
      return resp(201, { content: { sha: 'c3' } });
    }
    return resp(400, {});
  };
  try {
    await new GitHub({ repo: 'dono/repo' }, { githubToken: 't' }).writeText('03_Financeiro/x.md', 'texto');
    assert.deepEqual(put, ['a1', 'b2'], 'tentou com o sha velho e regravou com o novo');
  } finally { global.fetch = anterior; }
});
