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
  assert.equal(C.STAGES.reduce((s, x) => s + x.min, 0), 70);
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
