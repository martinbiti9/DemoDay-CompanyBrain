// Testes do motor de Plano B (organização por IA, divisão multi-arquivo e gravação no Second Brain).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.PERSIST = 'false';
process.env.ALLOW_LOCAL_ABSOLUTE = 'true';

const planb = require('../server/planb');
const store = require('../server/store');
const game = require('../server/game');
const C = require('../server/content');

test('sanitizeFilename bloqueia path traversal e garante extensão .md', () => {
  assert.equal(planb.sanitizeFilename('../../etc/passwd'), 'passwd.md');
  assert.equal(planb.sanitizeFilename('01_Comercial/R1 - Propostas'), 'R1 - Propostas.md');
  assert.equal(planb.sanitizeFilename('R1 - Registro Comercial.md'), 'R1 - Registro Comercial.md');
  assert.equal(planb.sanitizeFilename('   ', 'Padrao'), 'Padrao.md');
});

test('splitMarkedFiles separa blocos ### ARQUIVO e alinha aos nomes esperados da etapa', () => {
  const r1 = C.STAGES.find(s => s.id === 'r1');
  const expected = C.stageMesa(r1, 'com').salvar;
  const raw = [
    '### ARQUIVO: R1 - Proposta comercial.md',
    '# Propostas R1',
    'PED-001 com 200 kits e desconto de 10%.',
    'aprendizado: Sempre validar estoque antes de prometer prazo.',
    'fonte: Manual_AfroConnect.md',
    '',
    '### ARQUIVO: R1 - Registro Comercial',
    '```registro',
    'pedido;cliente;qtd;preco;desconto;prazo;status',
    'PED-001;Coletivo Baobá;200;150;10;10;Proposta',
    '```',
  ].join('\n');

  const files = planb.splitMarkedFiles(raw, expected);
  assert.equal(files.length, 2);
  assert.equal(files[0].filename, expected[0].nome);
  assert.equal(files[1].filename, expected[1].nome);
  assert.match(files[1].content, /```registro/);
});

test('pickBestExpectedFilename diferencia bloco registro de documento analítico', () => {
  const r1 = C.STAGES.find(s => s.id === 'r1');
  const expected = C.stageMesa(r1, 'com').salvar;
  const regText = '```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Baobá;200;150;10;10;Proposta\n```';
  const docText = '# Análise comercial\nO pedido PED-001 exige aprovação do CEO.';

  assert.equal(planb.pickBestExpectedFilename(regText, expected), expected.find(x => x.registro).nome);
  assert.equal(planb.pickBestExpectedFilename(docText, expected), expected.find(x => !x.registro).nome);
});

test('organizeWithAi usa schema estruturado, alinha nomes esperados e sanitiza saída', async () => {
  const r2 = C.STAGES.find(s => s.id === 'r2');
  const expected = C.stageMesa(r2, 'ops').salvar;
  const regExp = expected.find(x => x.registro);
  const docExp = expected.find(x => !x.registro);
  let capturedPrompt = '';
  let capturedSchema = null;

  const mockAskJson = async (prompt, opts) => {
    capturedPrompt = prompt;
    capturedSchema = opts.responseSchema;
    return {
      resumo: 'Separado em documento operacional e registro oficial de R2.',
      files: [
        { filename: `../02_Operacoes/${docExp.nome.replace(/\.md$/, '')}`, content: '# Plano Operacional R2\nEstoque inicial 120 kits.\naprendizado: Comprar 80 kits.\nfonte: Carta R2' },
        { filename: 'R2 - Registro Operacoes.md', content: '```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;100;600;9;Viável;\n```' },
      ],
    };
  };

  const out = await planb.organizeWithAi({
    stage: r2,
    areaObj: C.AREAS.ops,
    expectedFiles: expected,
    decision: { opcao: 'Comprar 80 kits agora', porque: 'Atender PED-001 no prazo' },
    text: 'Texto livre gerado na conversa da IA sobre estoque de 120 kits e compra de 80 kits.',
    askJsonFn: mockAskJson,
  });

  assert.ok(capturedSchema && capturedSchema.properties && capturedSchema.properties.files);
  assert.match(capturedPrompt, /Comprar 80 kits agora/);
  assert.match(capturedPrompt, /pedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real/);
  assert.equal(out.files.length, 2);
  assert.equal(out.files[0].filename, docExp.nome);
  assert.equal(out.files[1].filename, regExp.nome);
});

test('createRoom aceita planB: true e game.planB salva múltiplos arquivos no repositório local', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-planb-'));
  try {
    const room = store.createRoom({ name: 'Teste Plano B', areas: C.AREA_KEYS, planB: true });
    assert.equal(room.game.planB, true);
    await game.connectStorage(room, { provider: 'local', config: { folder: dir } });
    await game.seed(room);
    await game.start(room);

    // Avança até R1
    while (game.stage(room) && game.stage(room).id !== 'r1') {
      await game.next(room);
    }
    assert.equal(game.stage(room).id, 'r1');

    const r1Com = C.stageMesa(game.stage(room), 'com').salvar;
    const combined = [
      `### ARQUIVO: ${r1Com[0].nome}`,
      '# Propostas R1',
      'PED-001 enviado para avaliação.',
      'aprendizado: Desconto acima de 5% vai ao CEO.',
      'fonte: Manual_AfroConnect.md',
      '',
      `### ARQUIVO: ${r1Com[1].nome}`,
      '```registro',
      'pedido;cliente;qtd;preco;desconto;prazo;status',
      'PED-001;Coletivo Baobá;200;150;10;10;Proposta',
      '```',
    ].join('\n');

    const res = await game.planB(room, 'com', { text: combined, useAi: false });
    assert.equal(res.mode, 'direct');
    assert.equal(res.saved.length, 2);
    assert.ok(fs.existsSync(path.join(dir, '01_Comercial', r1Com[0].nome)));
    assert.ok(fs.existsSync(path.join(dir, '01_Comercial', r1Com[1].nome)));
    const checksCom = room.derived.checks.r1.com;
    assert.ok(checksCom.every(c => c.ok), 'Ambas entregas de R1 marcadas como encontradas');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
