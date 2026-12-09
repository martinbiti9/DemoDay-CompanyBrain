// Modos de jogo além da AfroConnect: Fábrica de software (Ubuntu Pay) e Área em foco (Griô, 8 mesas).
// O motor joga o cenário inteiro com mesas sintéticas, a direção decide e o cockpit confere com o gabarito.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BRAINS = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-modos-'));
process.env.PERSIST = 'false';
process.env.LOCAL_BRAINS_DIR = BRAINS;
process.env.AGENT_STEP_MS = '0';

const store = require('../server/store');
const game = require('../server/game');
const Mo = require('../server/modelo');
const Motor = require('../server/cenarioMotor');
const S = require('../server/scenarios');
const P = require('../server/participants');
require('../server/index');

const lerArq = (room, rel) => fs.readFileSync(path.join(BRAINS, room.storage.config.folder, rel), 'utf8');

test('leitura do registro de um cenário: colunas, chave, listas, percentuais e números com vírgula', () => {
  const sc = S.porId('ubuntu-pay');
  const mm = Mo.porCenario(sc);
  const txt = ['# Registro | Teste e qualidade | R1', '```registro', 'historia;cobertura;defeitos_abertos;aprovado_qa', 'his-1;84%;2;sim', 'HIS-002;0,9;;não', 'sem chave;1;1;Sim', '```', 'aprendizado: medir antes de liberar'].join('\n');
  const r = Motor.lerRegistro(txt, mm.AREAS.qa.colunas, sc);
  assert.deepEqual(r.rows, [{ historia: 'HIS-001', cobertura: 0.84, defeitos_abertos: 2, aprovado_qa: 'Sim' }, { historia: 'HIS-002', cobertura: 0.9, aprovado_qa: 'Não' }]);
  assert.equal(r.aprendizado, 'medir antes de liberar');
  const dir = Motor.lerRegistro('release;decisao;condicao\nREL-1;liberar com condição;corrigir antes', mm.CEO_AREA.colunas, sc);
  assert.equal(dir.rows[0].decisao, 'Liberar com condição', 'o valor mais longo da lista vence');
  const ruim = Motor.lerRegistro('historia;severidade\nHIS-001;gravíssima', mm.AREAS.seg.colunas, sc);
  assert.match(ruim.errors[0], /fora da lista em severidade/);
});

test('Fábrica de software: sala Ubuntu Pay jogada inteira por mesas sintéticas, direção decide e o cockpit confere', async () => {
  const room = store.createRoom({ name: 'Fábrica', areas: [], agentes: false, scenarioId: 'ubuntu-pay' });
  room.scenarioId = 'ubuntu-pay';
  const mm = Mo.de(room);
  assert.equal(mm.modo, 'fabrica');
  assert.deepEqual(Object.keys(room.mesas), ['po', 'arq', 'dev', 'inf', 'seg', 'qa', 'sus']);
  await game.connectStorage(room, { provider: 'local', config: { folder: 'modo-fabrica' } });
  await game.seed(room);
  assert.match(lerArq(room, '00_Conhecimento/Manual_UbuntuPay.md'), /UBUNTU-26/);
  assert.ok(fs.existsSync(path.join(BRAINS, 'modo-fabrica', '08_Direcao', '_Kit_Direcao.md')));
  await game.start(room);
  const ids = game.stagesOf(room).map(s => s.id);
  assert.deepEqual(ids, ['abertura', 'prova1', 'r1', 'r2', 'r3', 'r4', 'pitch', 'cockpit']);
  // Abertura: mapa da área de cada mesa sintética
  assert.ok(room.derived.checks.abertura.dev.every(c => c.ok));
  for (let i = 1; i < ids.length; i++) {
    await game.next(room);
    const st = game.stage(room);
    if (st.id === 'r2') {
      // a virada entra na R2: o cockpit passa para o estado "depois"
      assert.equal(room.derived.cenario.estado.id, 'depois');
    }
    if (st.id === 'r3') {
      await game.recordDecisions(room, [{ release: 'REL-001', decisao: 'Segurar', condicao: 'Corrigir a vulnerabilidade antes' }]);
      const dir = room.derived.cenario.direcao;
      assert.equal(dir.decisao, 'Segurar'); assert.equal(dir.conforme, true, 'Segurar é o que as regras pedem depois da virada');
      assert.match(lerArq(room, '08_Direcao/R3 - Registro Gestor de produto.md'), /REL-001;Segurar;Corrigir a vulnerabilidade antes/);
    }
    for (const k of mm.AREA_KEYS) {
      const ck = room.derived.checks[st.id][k];
      assert.ok(ck.every(c => c.ok), `${st.id}/${k}: ${JSON.stringify(ck)}`);
    }
  }
  const c = room.derived.cenario;
  assert.equal(c.rodadaAtual, 4);
  assert.equal(c.decisaoRegras.decisao, 'Segurar');
  const ind = Object.fromEntries(c.indicadores.map(i => [i.id, i]));
  assert.equal(ind.pontos_release.conta, 36); assert.equal(ind.pontos_release.registrado, 36); assert.equal(ind.pontos_release.confere, true);
  assert.equal(ind.custo_nuvem.registrado, 11300);
  assert.equal(c.erros.length, 0, JSON.stringify(c.erros));
  assert.equal(c.aderencia, 1, 'as mesas sintéticas gravam exatamente o gabarito');
  assert.ok(c.conferencia.length >= 15 && c.conferencia.every(x => x.status === 'ok'));
  const his = c.objetos.find(o => o.chave === 'HIS-001');
  assert.equal(his.colunas.status.valor, 'Pronto'); assert.equal(his.colunas.severidade.valor, 'Alta');
  // Estado público: o app recebe o modelo, as mesas do cenário e o cockpit
  const pub = game.publicState(room, 'owner');
  assert.equal(pub.modelo.modo, 'fabrica'); assert.equal(pub.modelo.direcao.nome, 'Gestor de produto');
  assert.deepEqual(pub.modelo.ordem, mm.AREA_KEYS); assert.deepEqual(pub.modelo.chavesDirecao, ['REL-001']);
  assert.equal(Object.keys(pub.areas).length, 7); assert.equal(pub.cenario.aderencia, 1);
  // O contexto da mesa traz os objetos consolidados, não os pedidos da AfroConnect
  assert.match(game.contextFor(room, 'dev'), /HIS-001: /);
  assert.doesNotMatch(game.contextFor(room, 'dev'), /AfroConnect/);
  // Visão do analista com o cockpit do cenário
  const dossie = require('../server/analista').montarDossie(game.visaoAnalista(room));
  assert.match(dossie, /Ubuntu Pay/); assert.match(dossie, /Decisão registrada pela direção: Segurar/); assert.match(dossie, /Pontos da release: conta 36 pontos/);
});

test('Área em foco: Griô com 8 mesas, conferência aponta o que a mesa errou e a direção fora das regras', async () => {
  const room = store.createRoom({ name: 'Área', areas: ['mkt'], agentes: false, scenarioId: 'grio' });
  room.scenarioId = 'grio';
  const mm = Mo.de(room);
  assert.equal(mm.modo, 'area'); assert.equal(mm.AREA_KEYS.length, 8);
  room._presence = { mkt: 1 };
  await game.connectStorage(room, { provider: 'local', config: { folder: 'modo-area' } });
  await game.seed(room);
  await game.start(room);
  while (game.stage(room).id !== 'r1') await game.next(room);
  // A mesa humana (Marketing) grava com um número errado
  const esperado = Motor.linhaGabarito(mm.cenario, mm, 'r1', 'mkt');
  const linha = mm.AREAS.mkt.colunas.map(c => (c === 'custo_campanha' ? '99999' : (esperado.linha[c] === undefined ? '' : String(esperado.linha[c])))).join(';');
  await game.writeBrain(room, `${mm.AREAS.mkt.pasta}/R1 - Registro Marketing.md`, ['# Registro | Marketing | R1', '```registro', mm.AREAS.mkt.colunas.join(';'), linha, '```'].join('\n'));
  await game.scan(room, true, { skipAi: true });
  const conf = room.derived.cenario.conferencia.find(x => x.mesa === 'mkt' && x.rodada === 'r1');
  assert.equal(conf.status, 'parcial');
  assert.deepEqual(conf.divergencias.map(d => d.coluna), ['custo_campanha']);
  assert.ok(room.derived.cenario.aderencia < 1);
  // Direção decide fora das regras: o cockpit marca
  while (!mm.cenario.rodadas.find(r => r.id === game.stage(room).id && r.grava._direcao)) await game.next(room);
  await game.recordDecisions(room, [{ oportunidade: 'OPO-001', decisao: 'Aprovar', condicao: 'fechar no mês' }]);
  assert.equal(room.derived.cenario.direcao.decisao, 'Aprovar');
  assert.equal(room.derived.cenario.direcao.conforme, false, 'depois da virada o payback passa do limite');
  // Chave fora do padrão ou decisão fora da lista não entram
  await game.recordDecisions(room, [{ oportunidade: 'XYZ', decisao: 'Aprovar' }, { oportunidade: 'OPO-002', decisao: 'Talvez' }]);
  assert.deepEqual(Object.keys(room.decisions), ['OPO-001']);
});

test('participação: limites da sala (um aparelho por mesa) valem no check-in', () => {
  const room = store.createRoom({ name: 'Um por mesa', scenarioId: 'ubuntu-pay' });
  room.scenarioId = 'ubuntu-pay';
  room.limites = P.limitesDe({ limites: { pessoasPorMesa: 1, iasPorMesa: 1 } });
  assert.deepEqual(room.limites, { pessoasPorMesa: 1, iasPorMesa: 1, pessoasPorSala: 40 });
  P.checkin(room, 'po', { nome: 'Ana Souza', contato: 'ana@empresa.com.br', consent: true, papeis: ['lider'] });
  assert.throws(() => P.checkin(room, 'po', { nome: 'Bia Lima', contato: 'bia@empresa.com.br', consent: true, papeis: ['piloto'] }), /um aparelho por mesa/);
  assert.deepEqual(P.limitesDe({ limites: { pessoasPorMesa: 99 } }).pessoasPorMesa, 8, 'nunca passa do limite do jogo');
});

test('agente de IA joga uma mesa do cenário pelo gabarito', async () => {
  const room = store.createRoom({ name: 'Agentes', areas: ['po'], scenarioId: 'ubuntu-pay' });
  room.scenarioId = 'ubuntu-pay';
  const mm = Mo.de(room);
  await game.connectStorage(room, { provider: 'local', config: { folder: 'modo-agente' } });
  await game.seed(room);
  const st = game.stagesOf(room).find(s => s.id === 'r1');
  const plano = require('../server/agents').planejar(room, st, 'seg', mm.stageMesa(st, 'seg', room.storage));
  assert.equal(plano.decisao.opcao, 'E) Nenhuma', 'a pergunta da mesa é a severidade, e o gabarito diz Nenhuma');
  assert.equal(plano.arquivos[0].nome, 'R1 - Registro Segurança.md');
  assert.match(plano.arquivos[0].texto, /HIS-001;Nenhuma;Nenhuma;Sem achados/);
});

test('partida de cenário salva na nuvem: mesas, nomes, limites e cockpit passam pelo saneamento e voltam na restauração', async () => {
  const room = store.createRoom({ name: 'Nuvem', areas: ['po'], agentes: false, scenarioId: 'ubuntu-pay' });
  room.limites = P.limitesDe({ limites: { pessoasPorMesa: 1, iasPorMesa: 2 } });
  await game.connectStorage(room, { provider: 'local', config: { folder: 'modo-nuvem' } });
  await game.seed(room); await game.start(room);
  while (game.stage(room).id !== 'r2') await game.next(room);
  const snap = game.exportSnapshot(room);
  // Roda o saneamento do app (public/auth.js) fora do navegador, com as funções que ele usa.
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'auth.js'), 'utf8');
  const pega = nome => { const i = src.indexOf(`function ${nome}(`); let d = 0; let j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } } return src.slice(i, j + 1); };
  const consts = ['VALID_AREAS', 'AREA_ID_RE', 'GAME_ID_RE', 'OWNER_KEY_RE', 'VALID_GAME_STATUS'].map(n => src.match(new RegExp(`const ${n} = [^\\n]+`))[0]).join('\n');
  const codigo = `${consts}\n${['areasDoSnap', 'resumoCenario', 'stripUndefined', 'sanitizeMapList', 'sanitizeBoundedMap', 'sanitizeGameData'].map(pega).join('\n')}\nreturn sanitizeGameData;`;
  const sanitize = new Function('auth', 'state', codigo)({ currentUser: { uid: 'u1', email: 'martin@biti9.com.br', displayName: 'Martin' } }, { lead: {} });
  const doc = sanitize(snap, room.ownerKey);
  assert.deepEqual(Object.keys(doc.mesas), ['po', 'arq', 'dev', 'inf', 'seg', 'qa', 'sus']);
  assert.equal(doc.mesas.seg.nome, 'Segurança');
  assert.deepEqual(doc.game.limites, { pessoasPorMesa: 1, iasPorMesa: 2, pessoasPorSala: 40 });
  assert.equal(doc.kpis.cenario.tipo, 'cenario'); assert.equal(doc.kpis.cenario.estado.id, 'depois');
  assert.ok(doc.kpis.cenario.objetos.some(o => o.chave === 'HIS-001'));
  const permitidas = ['id', 'ownerUid', 'ownerEmail', 'ownerName', 'ownerKey', 'name', 'createdAtMs', 'status', 'stageIndex', 'stageId', 'stageTitle', 'stageRodada', 'telaoCode', 'mesas', 'storage', 'game', 'decisions', 'teamDecisions', 'kpis', 'orders', 'snapshots', 'learnings', 'timeline', 'filesSummary', 'brainTotal', 'lastScan', 'scenarioId', 'companyName', 'companyType', 'participantCount', 'participants', 'news', 'createdAt', 'updatedAt'];
  assert.deepEqual(Object.keys(doc).filter(k => !permitidas.includes(k)), [], 'nenhum campo novo: as regras do Firestore publicadas continuam valendo');
  // Restaura como se viesse do banco (outra instância do servidor)
  store.rooms.delete(room.id);
  const { room: volta } = store.restoreRoom({ ...doc, ownerKey: room.ownerKey });
  assert.equal(volta.scenarioId, 'ubuntu-pay');
  assert.deepEqual(Object.keys(volta.mesas), Object.keys(doc.mesas));
  assert.equal(volta.mesas.po.code, room.mesas.po.code);
  assert.equal(P.limitesDe(volta).pessoasPorMesa, 1);
  assert.equal(volta.derived.cenario.estado.id, 'depois'); assert.equal(volta.derived.kpis, null);
  assert.equal(volta.game.direcao.nome, 'Gestor de produto');
  assert.equal(store.findByCode(room.mesas.po.code).area, 'po');
});

test('Empresa integrada além da AfroConnect: Sankofa (5 mesas) jogada inteira com o gabarito', async () => {
  const room = store.createRoom({ name: 'Sankofa', areas: [], agentes: false, scenarioId: 'sankofa' });
  const mm = Mo.de(room);
  assert.equal(mm.modo, 'empresa'); assert.equal(mm.AREA_KEYS.length, 5);
  await game.connectStorage(room, { provider: 'local', config: { folder: 'modo-sankofa' } });
  await game.seed(room); await game.start(room);
  const dirRodada = mm.cenario.rodadas.find(r => r.grava && r.grava._direcao);
  while (game.stage(room).id !== 'cockpit') {
    await game.next(room);
    if (game.stage(room).id === dirRodada.id) {
      const g = Motor.linhaGabarito(mm.cenario, mm, dirRodada.id, '_direcao');
      await game.recordDecisions(room, [g.linha]);
    }
  }
  const c = room.derived.cenario;
  assert.equal(c.erros.length, 0, JSON.stringify(c.erros));
  assert.equal(c.aderencia, 1);
  assert.equal(c.direcao.conforme, true);
});
