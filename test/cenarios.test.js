process.env.PERSIST = 'false';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../server/scenarios');
const adminConfig = require('../server/adminConfig');
const adminAuth = require('../server/adminAuth');
const { app, io } = require('../server/index');

const copia = id => JSON.parse(JSON.stringify(S.EXEMPLOS.find(s => s.id === id)));

test('fórmulas: avaliador seguro, sem acesso a código', () => {
  assert.equal(S.avaliar('min(400, 320) * 90 + (400 - 320) * 140 + 4000', {}), 44000);
  assert.equal(S.avaliar('margem >= 0.35 && desconto <= 0.05', { margem: 0.3889, desconto: 0.10 }), 0);
  assert.throws(() => S.avaliar('process.exit(1)', {}), /Símbolo inesperado|Nome desconhecido|Função desconhecida/);
  assert.throws(() => S.avaliar('constructor', {}), /Nome desconhecido/);
  assert.throws(() => S.avaliar('1 +', {}), /Símbolo inesperado/);
});

test('os quatro cenários passam na validação e no ensaio, e o gabarito fecha com as regras', () => {
  assert.deepEqual(S.EXEMPLOS.map(s => s.id), ['afroconnect', 'sankofa', 'ubuntu-pay', 'grio']);
  for (const sc of S.EXEMPLOS) {
    const v = S.validar(sc);
    assert.equal(v.ok, true, `${sc.id}: ${v.erros.join('; ')}`);
    const e = S.ensaiar(sc);
    assert.equal(e.ok, true, `${sc.id}: ${e.passos.filter(p => !p.ok).map(p => p.msg).join('; ')}`);
    assert.ok(sc.mesas.length >= 2 && sc.mesas.length <= 8);
    assert.ok(sc.empresa.unidadeTempo && sc.empresa.moeda);
  }
  // Valores do teste de mesa
  const sk = copia('sankofa');
  assert.equal(Math.round(S.calcular(sk, 'antes').margem * 10000), 3889);
  assert.equal(S.calcular(sk, 'depois').custo, 48000);
  assert.equal(S.decidir(sk, S.calcular(sk, 'antes')).exigeDirecao, true, 'desconto de 10% pede o CEO');
  assert.equal(S.decidir(sk, S.calcular(sk, 'depois')).decisao, 'Revisar');
  const gr = copia('grio');
  assert.equal(S.calcular(gr, 'antes').payback, 6.25);
  assert.equal(S.calcular(gr, 'depois').payback, 10);
  // Prioridade: bloqueio antes de limite antes de alçada
  const ub = copia('ubuntu-pay');
  const d = S.decidir(ub, S.calcular(ub, 'depois'));
  assert.equal(d.decisao, 'Segurar'); assert.deepEqual(d.violadas.slice(0, 2), ['vulns', 'capacidade']);
  const af = copia('afroconnect');
  assert.equal(Math.round(S.calcular(af, 'antes').margem * 10000), 3111, 'margem de 31,11% do PED-001');
  assert.ok(!JSON.stringify(S.EXEMPLOS).includes('Kalunga'), 'sem nomes de empresas reais');
});

test('validação aponta os erros do teste de mesa', () => {
  const sc = copia('sankofa');
  sc.rodadas[1].le.fin.push('suc.renovacao');               // lida antes de ser gravada
  sc.cartas.push({ rodada: 7, titulo: 'Carta perdida', para: ['xyz'], visivel: true });
  sc.indicadores.push({ id: 'lucro', nome: 'Lucro', formula: 'receita - custo_inexistente' });
  sc.gabarito.registros = sc.gabarito.registros.filter(r => !(r.rodada === 'r4' && r.mesa === 'suc'));
  sc.direcao.substituta = 'nao-existe';
  const v = S.validar(sc);
  assert.equal(v.ok, false);
  const txt = v.erros.join('\n');
  assert.match(txt, /lê renovacao de Sucesso do cliente, mas ninguém gravou/);
  assert.match(txt, /rodada inexistente \(7\)/);
  assert.match(txt, /mesa inexistente \(xyz\)/);
  assert.match(txt, /custo_inexistente/);
  assert.match(txt, /Falta o registro esperado de Sucesso do cliente/);
  assert.match(txt, /mesa substituta da direção não existe/);
  assert.equal(S.ensaiar(sc).ok, false, 'cenário com erro não passa no ensaio');
  // Gabarito que não fecha com as fórmulas
  const sc1 = copia('sankofa'); sc1.gabarito.esperado.antes.margem = 0.40;
  assert.match(S.validar(sc1).erros.join(), /margem esperado 0.4, o app calcula 0.3889/);
  // Decisão errada no registro da direção quebra o ensaio
  const sc2 = copia('grio');
  sc2.gabarito.registros.find(r => r.mesa === '_direcao').linha.decisao = 'Aprovar';
  const e2 = S.ensaiar(sc2);
  assert.equal(e2.ok, false); assert.match(e2.passos.find(p => !p.ok).msg, /as regras pedem Revisar/);
  // Mais de 8 mesas
  const sc3 = copia('grio'); sc3.mesas.push({ id: 'x9', nome: 'Nona', colunas: ['lead'] });
  assert.match(S.validar(sc3).erros.join(), /2 a 8 mesas/);
});

test('biblioteca: exemplos nascem públicos e jogáveis, só o admin esconde ou publica, só cenário ensaiado fica público', async (t) => {
  adminConfig.resetForTests();
  adminAuth.setTokenVerifierForTests(async token => {
    if (token === 'adm') return { uid: 'a', email: 'martin@biti9.com.br', name: 'Martin', email_verified: true };
    if (token === 'usr') return { uid: 'u', email: 'pessoa@empresa.com.br', name: 'Pessoa', email_verified: true };
    throw new Error('Token inválido');
  });
  const srv = app.listen(0); t.after(() => { srv.close(); io.close(); adminConfig.resetForTests(); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const req = (path, opts = {}, tk = 'adm') => fetch(base + path, { ...opts, headers: { 'content-type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) } });
  const iniciais = (await (await fetch(base + '/api/cenarios')).json()).cenarios;
  assert.deepEqual(iniciais.map(c => [c.id, c.jogavel, c.modo]), [['afroconnect', true, 'empresa'], ['sankofa', true, 'empresa'], ['ubuntu-pay', true, 'fabrica'], ['grio', true, 'area']], 'um exemplo por modo de jogo, todos jogáveis');
  assert.equal(iniciais.find(c => c.id === 'grio').mesasDet.length, 8);
  assert.equal((await req('/api/admin/cenarios', {}, 'usr')).status, 403);
  assert.equal((await req('/api/admin/cenarios/sankofa/publico', { method: 'PUT', body: JSON.stringify({ publico: false }) }, 'usr')).status, 403, 'usuário comum não esconde');
  assert.equal((await req('/api/admin/cenarios/sankofa/publico', { method: 'PUT', body: JSON.stringify({ publico: false }) })).status, 200, 'o admin esconde um exemplo');
  const lista = (await (await req('/api/admin/cenarios')).json()).cenarios;
  assert.equal(lista.length, 4); assert.ok(lista.every(c => c.validacao.ok && c.ensaio));
  const det = await (await req('/api/admin/cenarios/ubuntu-pay')).json();
  assert.equal(det.cenario.direcao.nome, 'Gestor de produto'); assert.ok(det.ensaio.passos.length > 10);
  const pub = (await (await fetch(base + '/api/cenarios')).json()).cenarios;
  assert.deepEqual(pub.map(c => c.id), ['afroconnect', 'ubuntu-pay', 'grio']);
  // Criar sala: escondido é recusado; os outros cenários criam a sala com as mesas deles
  assert.equal((await fetch(base + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scenarioId: 'sankofa' }) })).status, 400);
  const salaGrio = await (await fetch(base + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scenarioId: 'grio', areas: ['mkt', 'sdr'], limites: { pessoasPorMesa: 1 } }) })).json();
  assert.equal(salaGrio.persist.scenarioId, 'grio'); assert.equal(Object.keys(salaGrio.persist.mesas).length, 8);
  assert.equal(salaGrio.persist.limites.pessoasPorMesa, 1);
  assert.equal((await req('/api/admin/cenarios/sankofa/publico', { method: 'PUT', body: JSON.stringify({ publico: true }) })).status, 200, 'o admin publica de novo');
  const sala = await (await fetch(base + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Com cenário' }) })).json();
  assert.equal(sala.persist.scenarioId, 'afroconnect'); assert.equal(sala.persist.companyName, 'AfroConnect');
  assert.equal(sala.persist.game.direcao.substituta, 'fin');
  // Importação: cenário com erro entra privado e não pode ser publicado
  const quebrado = copia('sankofa'); quebrado.id = 'Minha Empresa'; quebrado.mesas = quebrado.mesas.slice(0, 1);
  const imp = await (await req('/api/admin/cenarios/importar', { method: 'POST', body: JSON.stringify({ cenario: quebrado }) })).json();
  assert.equal(imp.resumo.id, 'minha-empresa'); assert.equal(imp.validacao.ok, false); assert.equal(imp.resumo.publico, false);
  assert.match((await (await req('/api/admin/cenarios/minha-empresa/publico', { method: 'PUT', body: JSON.stringify({ publico: true }) })).json()).erro, /validação e no ensaio/);
  assert.equal((await req('/api/admin/cenarios/importar', { method: 'POST', body: JSON.stringify({ cenario: { ...copia('grio') } }) })).status, 400, 'exemplo não é sobrescrito');
  assert.match((await (await req('/api/admin/cenarios/afroconnect/publico', { method: 'PUT', body: JSON.stringify({ publico: false }) })).json()).erro, /fica pública/);
});

test('prompts do painel usam variáveis do cenário e da direção', () => {
  adminConfig.resetForTests();
  assert.match(adminConfig.getPrompt('analista'), /Company Brain da AfroConnect/);
  assert.match(adminConfig.getPrompt('ragTemplate', { direcao: 'Gestor de produto', empresa: 'Ubuntu Pay' }), /direção \(Gestor de produto\) da Ubuntu Pay/);
  assert.match(adminConfig.getPromptsWithMeta().analista.currentText || JSON.stringify(adminConfig.getPromptsWithMeta().analista), /\{\{empresa\}\}/, 'o painel mostra o texto com as variáveis');
  const room = { scenarioId: 'afroconnect', game: { direcao: { nome: 'Diretoria' } } };
  assert.deepEqual(S.varsDe(room), { empresa: 'AfroConnect', mesas: 'Comercial, Operações, Financeiro e Pós-Vendas', nMesas: '4', direcao: 'Diretoria' });
});
