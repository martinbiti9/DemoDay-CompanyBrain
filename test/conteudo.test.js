// Regras de desenho do jogo: toda mesa age em toda etapa e, dentro de uma rodada, nenhuma mesa depende de outra.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../server/content');
const RODADAS = C.STAGES.filter(s => /^r\d$/.test(s.id));

test('toda etapa tem passos, prompt, arquivo e pergunta para o time nas quatro mesas', () => {
  for (const st of C.STAGES) for (const k of C.AREA_KEYS) {
    const ins = C.stageMesa(st, k);
    assert.ok(ins.passos.length >= 2 && ins.prompts.length >= 1 && ins.salvar.length >= 1, `${st.id}/${k}`);
    assert.ok(ins.decisao && ins.decisao.pergunta, `${st.id}/${k}: pergunta para o time`);
    for (const sv of ins.salvar) assert.ok(new RegExp(sv.match, 'i').test(sv.nome), `${st.id}/${k}: ${sv.nome} combina com a própria regra`);
  }
  assert.equal(C.STAGES.reduce((s, x) => s + x.min, 0), 68);
});

test('cada rodada: uma carta por mesa, fontes só de rodadas anteriores e nenhum arquivo de outra mesa da mesma rodada', () => {
  for (const st of RODADAS) {
    const n = Number(st.id.slice(1));
    const porMesa = Object.fromEntries(C.AREA_KEYS.map(k => [k, C.stageMesa(st, k)]));
    assert.deepEqual(C.AREA_KEYS.map(k => st.cartas.filter(id => C.CARTAS[id].para.includes(k)).length), [1, 1, 1, 1], `${st.id}: uma carta por mesa`);
    for (const k of C.AREA_KEYS) {
      const ins = porMesa[k];
      assert.equal(C.CARTAS[ins.carta].para[0], k, `${st.id}/${k}: a carta é da própria mesa`);
      assert.ok(ins.decisao.opcoes.length >= 2, `${st.id}/${k}: opções para o time`);
      assert.ok(ins.prompts.some(p => p.decisao && p.texto.includes(C.DEC_TAG)), `${st.id}/${k}: Prompt 2 recebe a decisão`);
      assert.match(ins.prompts[0].texto, /PARA O TIME DECIDIR:/, `${st.id}/${k}: Prompt 1 termina com a pergunta`);
      for (const l of ins.ler) {
        const m = l.nome.match(/^R(\d)/);
        if (m) assert.ok(Number(m[1]) < n, `${st.id}/${k}: ${l.nome} vem de rodada anterior`);
        else assert.ok(l.area === 'ceo', `${st.id}/${k}: ${l.nome}`);
      }
      const texto = [...ins.passos, ...ins.prompts.map(p => p.texto)].join('\n');
      for (const j of C.AREA_KEYS.filter(j => j !== k)) for (const sv of porMesa[j].salvar) {
        assert.ok(!texto.includes(sv.nome), `${st.id}/${k} não depende de "${sv.nome}" (${j}, mesma rodada)`);
      }
    }
  }
  assert.equal(Object.keys(C.CARTAS).length, 16);
});

test('a mesa 4 é Pós-Vendas em todo o conteúdo', () => {
  assert.equal(C.AREAS.cs.nome, 'Pós-Vendas');
  assert.equal(C.AREAS.cs.pasta, '04_PosVendas');
  assert.doesNotMatch(JSON.stringify({ a: C.AREAS, c: C.CARTAS, s: C.STAGES.map(st => C.AREA_KEYS.map(k => C.stageMesa(st, k))) }), /Mesa Clientes|\bClientes \(Customer/);
});

test('rodada extra: alvo responde, quem está fora avalia o impacto sozinho e todos salvam no Company Brain', () => {
  for (const m of C.EXTRA_MODELOS) {
    const st = { id: 'ex1', extra: { n: 1, titulo: m.titulo, geral: m.geral, areas: m.areas, todas: m.todas || '', alvos: ['fin'], min: m.min, registro: m.registro, pergunta: m.pergunta, opcoes: m.opcoes } };
    for (const k of C.AREA_KEYS) {
      const ins = C.stageMesa(st, k);
      assert.ok(ins.passos.length >= 2 && ins.prompts.length === 2 && ins.salvar.length >= 1 && ins.decisao, `${m.id}/${k}`);
      assert.ok(ins.salvar.every(sv => /^EX1 - /.test(sv.nome) && new RegExp(sv.match, 'i').test(sv.nome)));
      if (k !== 'fin') {
        assert.match(ins.salvar[0].nome, /Impacto/);
        assert.doesNotMatch(ins.passos.join(' '), /publicar|Financeiro/, `${m.id}/${k}: não espera o alvo`);
      }
    }
  }
});

test('textos sem travessão longo', () => {
  const all = JSON.stringify({ a: C.AREAS, c: C.CARTAS, s: C.STAGES, e: C.EXTRA_MODELOS, x: C.STAGES.map(st => C.AREA_KEYS.map(k => C.stageMesa(st, k))) });
  assert.ok(!all.includes('—'));
});

test('o nome de um arquivo só combina com a regra da própria etapa', () => {
  for (const k of C.AREA_KEYS) {
    const all = C.STAGES.map(st => ({ st: st.id, sv: C.stageMesa(st, k).salvar }));
    for (const a of all) for (const f of a.sv) for (const b of all) {
      if (b.st === a.st) continue;
      for (const g of b.sv) assert.ok(!new RegExp(g.match, 'i').test(f.nome), `${k}: "${f.nome}" (${a.st}) casa com a regra de ${b.st}`);
    }
  }
});

test('abertura (O que é um Company Brain) usa Skill interativa guiando o Piloto da IA para o Second Brain', () => {
  const abertura = C.STAGES.find(s => s.id === 'abertura');
  assert.ok(abertura);
  for (const k of C.AREA_KEYS) {
    const ins = C.stageMesa(abertura, k);
    const p = ins.prompts[0];
    assert.match(p.label, /Skill/i);
    assert.match(p.texto, /Piloto da IA/);
    assert.match(p.texto, /APENAS UMA etapa de perguntas por vez/);
    assert.match(p.texto, /Second Brain/);
    assert.match(p.texto, /00 - Mapa da área\.md/);
    assert.ok(p.texto.includes(C.AREAS[k].pasta), `Inclui a pasta ${C.AREAS[k].pasta}`);
  }
});

test('todas as etapas do jogo replicam a dinâmica de Skill orientando o Piloto da IA para o Second Brain', () => {
  for (const st of C.STAGES) {
    for (const k of C.AREA_KEYS) {
      const ins = C.stageMesa(st, k);
      assert.ok(ins.prompts.some(p => /Skill/i.test(p.label)), `${st.id}/${k}: label inclui Skill`);
      assert.ok(ins.prompts.some(p => /Piloto da IA|Second Brain/i.test(p.texto)), `${st.id}/${k}: texto orienta Piloto da IA / Second Brain`);
    }
  }
  for (const st of RODADAS) {
    for (const k of C.AREA_KEYS) {
      const ins = C.stageMesa(st, k);
      assert.match(ins.prompts[0].label, /Skill/i, `${st.id}/${k}: Prompt 1 é Skill`);
      assert.match(ins.prompts[1].label, /Skill/i, `${st.id}/${k}: Prompt 2 é Skill`);
      assert.match(ins.prompts[1].texto, /### ARQUIVO:/, `${st.id}/${k}: Prompt 2 orienta separação de arquivos para o Plano B`);
    }
  }
});

test('setups e skills definem diálogo humano e manipulação direta do repositório de Second Brain pela IA', () => {
  const rag = require('../server/rag');
  const mockStorage = { provider: 'github', config: { repo: 'org/company-brain', branch: 'main', basePath: 'turma-1' } };

  for (const g of C.AI_SETUP_GUIDES) {
    assert.ok(g.conectores && g.conectores.github && g.conectores.gdrive && g.conectores.default, `guia ${g.id} tem conectores por provedor`);
  }

  for (const k of C.AREA_KEYS) {
    const a = C.AREAS[k];
    const inst = C.installPrompt(a, mockStorage);
    assert.ok(inst.includes('org/company-brain'), `installPrompt/${k} inclui repositório configurado`);
    assert.match(inst, /dialogar|diálogo/i, `installPrompt/${k} define papel humano de diálogo`);
    assert.match(inst, /manipul|inserir|gravar diretamente/i, `installPrompt/${k} define papel da IA de manipular inserção`);

    const chk = C.checkinPrompt(a, mockStorage);
    assert.ok(chk.includes('org/company-brain'), `checkinPrompt/${k} inclui repositório`);
    assert.match(chk, /manipul.*inserção|grave diretamente/i, `checkinPrompt/${k} instrui IA a inserir no repositório`);

    const p1 = C.prova1ActionPrompt(a, mockStorage);
    assert.ok(p1.includes('org/company-brain'), `prova1ActionPrompt/${k} inclui repositório`);
    assert.match(p1, /dialogar|diálogo/i, `prova1ActionPrompt/${k} menciona diálogo humano`);
    assert.match(p1, /manipul.*inserção|crie e salve diretamente/i, `prova1ActionPrompt/${k} instrui IA a manipular inserção`);

    const mapa = C.mapaAreaSkillPrompt(a, mockStorage);
    assert.ok(mapa.includes('org/company-brain'), `mapaAreaSkillPrompt/${k} inclui repositório`);
    assert.match(mapa, /pessoas da mesa.*dialogar/i, `mapaAreaSkillPrompt/${k} define papel humano`);
    assert.match(mapa, /VOCÊ \(modelo de IA\)/i, `mapaAreaSkillPrompt/${k} define papel do modelo de IA`);

    for (const st of C.STAGES) {
      const ins = C.stageMesa(st, k, mockStorage);
      const joined = ins.prompts.map(p => p.texto).join('\n');
      assert.ok(joined.includes('org/company-brain'), `${st.id}/${k} referencia o repositório configurado`);
      assert.match(joined, /Second Brain/i, `${st.id}/${k} referencia Second Brain`);
    }
  }

  // Confirma que rag.augmentedPrompt também funciona e inclui feedback
  const aug = rag.augmentedPrompt('Qual a margem mínima?', [{ path: '00_Conhecimento/Manual_AfroConnect.md', text: 'Margem mínima 30%.' }]);
  assert.match(aug, /FEEDBACK OBRIGATÓRIO AO FINAL DA MENSAGEM \(PARA O PILOTO DA IA\)/);
});

test('todo e qualquer prompt de copiar e colar na IA inclui feedback obrigatório final para o Piloto', () => {
  const rag = require('../server/rag');
  const mockStorage = { provider: 'gdrive', config: { folderId: 'folder-abc', folderName: 'Brain Turma' } };
  const checkFeedback = (texto, origem) => {
    assert.match(
      texto,
      /FEEDBACK OBRIGATÓRIO AO FINAL DA MENSAGEM \(PARA O PILOTO DA IA\):/,
      `${origem}: falta bloco de feedback obrigatório para o Piloto`,
    );
    assert.match(texto, /Status:\s*\[SUCESSO \| PARCIAL \| PENDENTE\]/, `${origem}: falta indicador de Status`);
    assert.match(texto, /Próxima ação recomendada ao Piloto:/, `${origem}: falta orientação de próxima ação ao Piloto`);
  };

  checkFeedback(C.PROVA1, 'PROVA1');

  for (const k of C.AREA_KEYS) {
    const a = C.AREAS[k];
    checkFeedback(C.installPrompt(a, mockStorage), `installPrompt/${k}`);
    checkFeedback(C.prova1ActionPrompt(a, mockStorage), `prova1ActionPrompt/${k}`);
    for (const q of C.prova1QuickPrompts(a)) {
      checkFeedback(q.texto, `prova1QuickPrompts/${k}/${q.label}`);
    }
    checkFeedback(C.checkinPrompt(a, mockStorage), `checkinPrompt/${k}`);
    checkFeedback(C.mapaAreaSkillPrompt(a, mockStorage), `mapaAreaSkillPrompt/${k}`);

    for (const st of C.STAGES) {
      const ins = C.stageMesa(st, k, mockStorage);
      for (const p of ins.prompts) {
        checkFeedback(p.texto, `stage/${st.id}/${k}/${p.label}`);
      }
    }

    for (const m of C.EXTRA_MODELOS) {
      const st = { id: 'ex1', extra: { n: 1, titulo: m.titulo, geral: m.geral, areas: m.areas, todas: m.todas || '', alvos: ['fin'], min: m.min, registro: m.registro, pergunta: m.pergunta, opcoes: m.opcoes } };
      const ins = C.stageMesa(st, k, mockStorage);
      for (const p of ins.prompts) {
        checkFeedback(p.texto, `extra/${m.id}/${k}/${p.label}`);
      }
    }
  }

  checkFeedback(rag.augmentedPrompt('Teste', [{ path: '00_Conhecimento/Manual.md', text: 'Dado' }]), 'rag.augmentedPrompt');
});



