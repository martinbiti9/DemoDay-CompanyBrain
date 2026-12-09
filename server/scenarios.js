// Cenários parametrizáveis: a empresa, as mesas, as rodadas e o gabarito como dados.
//
// Blocos do cenário: empresa (com unidade de tempo e moeda), regras de negócio (referência, limite,
// alçada e bloqueio), manual, mesas (2 a 8), direção, objeto de trabalho (com agrupador ou conversão),
// listas de valores, rodadas (o que cada mesa lê e grava), cartas, viradas, parâmetros e indicadores,
// gabarito por estado (antes e depois da virada) com o registro esperado por mesa e rodada, papéis,
// apresentação, notícias do mercado e limites de aparelhos.
//
// A AfroConnect é o cenário jogável: o motor de rodadas do app roda sobre ela. Os outros três cenários
// (serviço, DevSecOps e comercial) estão completos, passam na validação e no ensaio automático e ficam
// na biblioteca do admin como modelo; o motor ainda não roda as rodadas deles.
const C = require('./content');
const P = require('./participants');

// ---------------- Avaliador seguro de fórmulas ----------------
// Aceita números, nomes, + - * / ( ), comparações, && || e as funções min, max, abs e round.
function avaliar(expr, vars) {
  const s = String(expr || ''); let i = 0;
  const tok = () => { while (i < s.length && /\s/.test(s[i])) i++; return s[i]; };
  const erro = msg => { throw new Error(`${msg} em "${s}"`); };
  function primario() {
    const c = tok();
    if (c === '(') { i++; const v = ou(); if (tok() !== ')') erro('Parêntese sem par'); i++; return v; }
    if (c === '-') { i++; return -primario(); }
    if (c === '!') { i++; return primario() ? 0 : 1; }
    const num = /^\d+(?:\.\d+)?/.exec(s.slice(i)); if (num) { i += num[0].length; return Number(num[0]); }
    const id = /^[a-z_][a-z0-9_]*/i.exec(s.slice(i));
    if (!id) erro('Símbolo inesperado');
    i += id[0].length; const nome = id[0];
    if (tok() === '(') {
      i++; const args = [];
      if (tok() !== ')') { args.push(ou()); while (tok() === ',') { i++; args.push(ou()); } }
      if (tok() !== ')') erro('Função sem fechar'); i++;
      const f = { min: Math.min, max: Math.max, abs: Math.abs, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d }[nome];
      if (!f) erro(`Função desconhecida ${nome}`);
      return f(...args);
    }
    if (!Object.prototype.hasOwnProperty.call(vars, nome)) erro(`Nome desconhecido ${nome}`);
    return Number(vars[nome]);
  }
  function mult() { let v = primario(); for (;;) { const c = tok(); if (c === '*') { i++; v *= primario(); } else if (c === '/') { i++; const d = primario(); v = d === 0 ? NaN : v / d; } else return v; } }
  function soma() { let v = mult(); for (;;) { const c = tok(); if (c === '+') { i++; v += mult(); } else if (c === '-') { i++; v -= mult(); } else return v; } }
  function comp() {
    let v = soma();
    for (;;) {
      tok(); const op = /^(<=|>=|==|!=|<|>)/.exec(s.slice(i)); if (!op) return v;
      i += op[0].length; const w = soma();
      v = { '<=': v <= w + 1e-9, '>=': v >= w - 1e-9, '==': Math.abs(v - w) < 1e-9, '!=': Math.abs(v - w) >= 1e-9, '<': v < w, '>': v > w }[op[0]] ? 1 : 0;
    }
  }
  function e() { let v = comp(); while (s.slice(i).trimStart().startsWith('&&')) { tok(); i += 2; const w = comp(); v = v && w ? 1 : 0; } return v; }
  function ou() { let v = e(); while (s.slice(i).trimStart().startsWith('||')) { tok(); i += 2; const w = e(); v = v || w ? 1 : 0; } return v; }
  const v = ou(); if (tok() !== undefined) erro('Sobrou texto na fórmula');
  return v;
}
function nomesDaFormula(expr) { return (String(expr || '').match(/[a-z_][a-z0-9_]*/gi) || []).filter(n => !['min', 'max', 'abs', 'round'].includes(n)); }

// ---------------- Cenários ----------------
const reg = (rodada, mesa, linha, estado) => ({ rodada, mesa, linha, ...(estado ? { estado } : {}) });

const AFROCONNECT = {
  id: 'afroconnect', versao: 1, jogavel: true, origem: 'exemplo',
  nome: 'AfroConnect · empresa de produto',
  empresa: { nome: 'AfroConnect', setor: 'Distribuição de kits', tipo: 'produto', descricao: 'Distribuidora fictícia de kits para escolas, institutos, lojas e cafés.', codigoManual: C.CODE, unidadeTempo: 'dia', moeda: 'BRL' },
  parametros: { qtd: 200, preco: C.PARAMS.preco, desconto: 0.10, estoque: 120, custo_estoque: C.PARAMS.custoEstoque, compra: C.PARAMS.compraPadrao, logistica: C.PARAMS.logisticaKit, margem_minima: C.PARAMS.margemMinima, desconto_autonomo: C.PARAMS.descontoAutonomo / 100, capacidade: C.PARAMS.capacidade },
  regras: [
    { id: 'preco', nome: 'Preço do kit', param: 'preco', unidade: 'R$', tipo: 'referencia' },
    { id: 'custo_estoque', nome: 'Custo do kit em estoque', param: 'custo_estoque', unidade: 'R$', tipo: 'referencia' },
    { id: 'compra', nome: 'Custo do kit comprado', param: 'compra', unidade: 'R$', tipo: 'referencia' },
    { id: 'capacidade', nome: 'Capacidade de produção por dia', param: 'capacidade', unidade: 'kits', tipo: 'limite' },
    { id: 'margem_minima', nome: 'Margem mínima', param: 'margem_minima', unidade: '%', tipo: 'limite', condicao: 'margem >= margem_minima' },
    { id: 'desconto_autonomo', nome: 'Desconto sem aprovação do CEO', param: 'desconto_autonomo', unidade: '%', tipo: 'alcada', condicao: 'desconto <= desconto_autonomo' },
  ],
  manual: { titulo: 'Manual AfroConnect', texto: 'Documento-base que todas as mesas leem: preços, custos, regras de margem e de alçada, prazos e o código do Manual.' },
  mesas: C.AREA_KEYS.map(k => ({ id: k, nome: C.AREAS[k].nome, cargo: C.AREAS[k].cargo, missao: C.AREAS[k].missao, cor: C.AREAS[k].cor, pasta: C.AREAS[k].pasta, colunas: [...C.AREAS[k].colunas] })),
  direcao: { nome: 'CEO', colunas: [...C.CEO_AREA.colunas], substituta: 'fin', segunda: 'ops', decisoes: { ok: 'Aprovado', alcada: 'Aprovado', limite: 'Revisar', bloqueio: 'Rejeitado' } },
  objeto: { nome: 'Pedido', prefixo: 'PED', chave: 'pedido' },
  listas: { ...C.VALORES },
  rodadas: [
    { id: 'r1', nome: 'Vender e preparar', min: 11, objetivo: 'Cada mesa registra a sua parte a partir da própria carta.', le: {},
      grava: { com: ['pedido', 'cliente', 'qtd', 'preco', 'desconto', 'prazo', 'status'], ops: ['pedido', 'estoque', 'compra', 'custo_compra', 'previsao', 'viabilidade'], fin: ['pedido', 'recebido', 'pago'], cs: ['pedido', 'contato'] } },
    { id: 'r2', nome: 'Negociar e produzir', min: 11, objetivo: 'As mesas leem os registros das outras; o fornecedor muda o preço.',
      le: { fin: ['com.qtd', 'com.preco', 'com.desconto', 'ops.estoque', 'ops.custo_compra'], ops: ['com.qtd', 'com.prazo'], com: ['ops.previsao', 'ops.viabilidade'], cs: ['com.status'] },
      grava: { fin: ['parecer'], ops: ['custo_compra', 'logistica'], com: ['status'], cs: ['dia_entrega'] } },
    { id: 'r3', nome: 'Checkpoint do CEO, ajustar e expedir', min: 13, objetivo: 'O CEO decide com a versão vigente; as mesas ajustam.',
      le: { _direcao: ['fin.parecer', 'ops.custo_compra', 'com.desconto', 'ops.logistica'], com: ['fin.parecer'] }, grava: { _direcao: ['pedido', 'decisao', 'margem_aprovacao'], com: ['desconto'] } },
    { id: 'r4', nome: 'Entregar, receber e medir', min: 9, objetivo: 'As mesas registram o que aconteceu de fato.',
      le: { ops: ['_direcao.decisao'], fin: ['_direcao.decisao', 'cs.dia_entrega'], cs: ['_direcao.decisao'], com: ['_direcao.decisao'] },
      grava: { ops: ['custo_real'], fin: ['recebido', 'pago'], cs: ['entregues', 'nota', 'ocorrencia'], com: ['status'] } },
  ],
  cartas: Object.entries(C.CARTAS).map(([id, c]) => ({ id, rodada: Number(String(c.rodada).replace(/\D/g, '')) || 1, titulo: c.titulo, para: [...c.para], visivel: !c.silenciosa })),
  viradas: [{ rodada: 2, titulo: 'O fornecedor muda o preço do kit comprado de R$100 para R$130', mesa: 'ops', estado: 'depois' }],
  indicadores: [
    { id: 'receita', nome: 'Receita', formula: 'qtd * preco * (1 - desconto)', unidade: 'R$' },
    { id: 'custo', nome: 'Custo total', formula: 'min(qtd, estoque) * custo_estoque + max(0, qtd - estoque) * compra + qtd * logistica', unidade: 'R$' },
    { id: 'margem', nome: 'Margem', formula: '(receita - custo) / receita', unidade: '%' },
  ],
  mapa: { custo_compra: 'compra', margem_aprovacao: 'margem' },
  gabarito: {
    estados: [{ id: 'antes', nome: 'Antes da virada', parametros: {} }, { id: 'depois', nome: 'Depois da virada', parametros: { compra: 130 } }],
    esperado: { antes: { receita: 27000, custo: 18600, margem: 0.3111, decisao: 'Aprovado', exigeDirecao: true }, depois: { receita: 27000, custo: 21000, margem: 0.2222, decisao: 'Revisar' } },
    registros: [
      reg('r1', 'com', { pedido: 'PED-001', cliente: 'Instituto Horizonte', qtd: 200, preco: 150, desconto: 0.10, prazo: 10, status: 'Em negociação' }),
      reg('r1', 'ops', { pedido: 'PED-001', estoque: 120, compra: 80, custo_compra: 100, previsao: 9, viabilidade: 'Viável' }, 'antes'),
      reg('r1', 'fin', { pedido: 'PED-001', recebido: 0, pago: 0 }),
      reg('r1', 'cs', { pedido: 'PED-001', contato: 'Coordenação do instituto' }),
      reg('r2', 'fin', { pedido: 'PED-001', parecer: 'Segurar' }, 'depois'),
      reg('r2', 'ops', { pedido: 'PED-001', custo_compra: 130, logistica: 5 }, 'depois'),
      reg('r2', 'com', { pedido: 'PED-001', status: 'Em negociação' }),
      reg('r2', 'cs', { pedido: 'PED-001', dia_entrega: 9 }),
      reg('r3', '_direcao', { pedido: 'PED-001', decisao: 'Revisar', margem_aprovacao: 0.2222 }, 'depois'),
      reg('r3', 'com', { pedido: 'PED-001', desconto: 0 }),
      reg('r4', 'ops', { pedido: 'PED-001', custo_real: 21000 }),
      reg('r4', 'fin', { pedido: 'PED-001', recebido: 30000, pago: 10400 }),
      reg('r4', 'cs', { pedido: 'PED-001', entregues: 200, nota: 5, ocorrencia: 'Não' }),
      reg('r4', 'com', { pedido: 'PED-001', status: 'Aceito' }),
    ],
  },
  apresentacao: { pergunta: '200 kits a R$150 com 10% de desconto e entrega no dia 10. Aceitamos?', exemplos: ['Receita R$27.000, custo R$18.600, margem 31,11%', 'Desconto de 10% pede o CEO'] },
};

const SANKOFA = {
  id: 'sankofa', versao: 1, jogavel: true, origem: 'exemplo',
  nome: 'Sankofa Projetos · empresa de serviço',
  empresa: { nome: 'Sankofa Projetos', setor: 'Consultoria de projetos', tipo: 'serviço', descricao: 'Consultoria fictícia que vende projetos por hora.', codigoManual: 'SANKOFA-26', unidadeTempo: 'semana', moeda: 'BRL' },
  parametros: { horas: 400, preco_hora: 200, desconto: 0.10, custo_interno: 90, custo_terceiro: 140, custo_fixo: 4000, horas_livres: 320, margem_minima: 0.35, desconto_autonomo: 0.05, prazo_semanas: 6, semana_entrega: 5 },
  regras: [
    { id: 'preco_hora', nome: 'Preço da hora', param: 'preco_hora', unidade: 'R$', tipo: 'referencia' },
    { id: 'custo_interno', nome: 'Custo da hora da equipe interna', param: 'custo_interno', unidade: 'R$', tipo: 'referencia' },
    { id: 'custo_terceiro', nome: 'Custo da hora de terceiro', param: 'custo_terceiro', unidade: 'R$', tipo: 'referencia' },
    { id: 'custo_fixo', nome: 'Custo fixo por projeto', param: 'custo_fixo', unidade: 'R$', tipo: 'referencia' },
    { id: 'horas_livres', nome: 'Horas internas livres no período', param: 'horas_livres', unidade: 'horas', tipo: 'limite' },
    { id: 'prazo', nome: 'Entrega dentro do prazo', param: 'prazo_semanas', unidade: 'semanas', tipo: 'limite', condicao: 'semana_entrega <= prazo_semanas' },
    { id: 'margem_minima', nome: 'Margem mínima', param: 'margem_minima', unidade: '%', tipo: 'limite', condicao: 'margem >= margem_minima' },
    { id: 'desconto_autonomo', nome: 'Desconto sem aprovação', param: 'desconto_autonomo', unidade: '%', tipo: 'alcada', condicao: 'desconto <= desconto_autonomo' },
  ],
  manual: { titulo: 'Manual Sankofa Projetos', texto: 'Preço e custo da hora, custo fixo por projeto, horas livres da equipe, margem mínima de 35% e desconto autônomo de até 5%.' },
  mesas: [
    { id: 'com', nome: 'Comercial', cargo: 'gerente Comercial', missao: 'Transformar demanda em proposta sem prometer o que não foi aprovado', cor: '#1F5FAD', pasta: '01_Comercial', colunas: ['proposta', 'cliente', 'horas', 'preco_hora', 'desconto', 'prazo_semanas', 'status'] },
    { id: 'ent', nome: 'Entrega de projetos', cargo: 'gerente de projetos', missao: 'Converter a proposta em plano, esforço e prazo', cor: '#2E7D32', pasta: '02_Entrega', colunas: ['proposta', 'horas_estimadas', 'semana_entrega', 'viabilidade', 'horas_reais'] },
    { id: 'pes', nome: 'Pessoas e alocação', cargo: 'gerente de pessoas', missao: 'Dizer quem faz, com quantas horas internas e de terceiros', cor: '#6A3D9A', pasta: '03_Pessoas', colunas: ['proposta', 'horas_internas', 'horas_terceiros', 'custo_equipe'] },
    { id: 'fin', nome: 'Financeiro', cargo: 'controller', missao: 'Proteger margem e caixa', cor: '#B85C00', pasta: '04_Financeiro', colunas: ['proposta', 'custo_total', 'margem', 'parecer', 'recebido', 'pago'] },
    { id: 'suc', nome: 'Sucesso do cliente', cargo: 'gerente de sucesso do cliente', missao: 'Cuidar do cliente depois da venda', cor: '#00796B', pasta: '05_Sucesso', colunas: ['proposta', 'contato', 'satisfacao', 'ocorrencia', 'renovacao'] },
  ],
  direcao: { nome: 'CEO', colunas: ['proposta', 'decisao', 'margem_aprovacao'], substituta: 'fin', segunda: 'ent', decisoes: { ok: 'Aprovada', alcada: 'Aprovada', limite: 'Revisar', bloqueio: 'Rejeitada' } },
  objeto: { nome: 'Proposta', prefixo: 'PRO', chave: 'proposta' },
  listas: { status: ['Proposta', 'Em negociação', 'Aceita', 'Recusada'], viabilidade: ['Viável', 'Em risco', 'Inviável'], parecer: ['Recomendo', 'Segurar', 'Rejeitar'], decisao: ['Aprovada', 'Revisar', 'Rejeitada'], ocorrencia: ['Sim', 'Não'], renovacao: ['Sim', 'Não', 'Em conversa'] },
  rodadas: [
    { id: 'r1', nome: 'Cada mesa na sua fonte', min: 10, objetivo: 'Cada mesa recebe sua carta e registra sua parte, sem ler as outras.', le: {},
      grava: { com: ['proposta', 'cliente', 'horas', 'preco_hora', 'desconto', 'prazo_semanas', 'status'], ent: ['proposta', 'horas_estimadas', 'semana_entrega', 'viabilidade'], pes: ['proposta', 'horas_internas', 'horas_terceiros', 'custo_equipe'], fin: ['proposta', 'recebido', 'pago'], suc: ['proposta', 'contato', 'satisfacao'] } },
    { id: 'r2', nome: 'Integração e virada', min: 11, objetivo: 'As mesas leem os registros das outras. Uma pessoa-chave sai e as horas internas caem.',
      le: { fin: ['com.horas', 'com.preco_hora', 'com.desconto', 'pes.horas_internas', 'pes.horas_terceiros', 'pes.custo_equipe'], ent: ['com.prazo_semanas', 'com.horas'], com: ['ent.semana_entrega', 'ent.viabilidade'], suc: ['com.status', 'com.cliente'] },
      grava: { fin: ['custo_total', 'margem', 'parecer'], pes: ['horas_internas', 'horas_terceiros', 'custo_equipe'], ent: ['viabilidade'], com: ['status'] } },
    { id: 'r3', nome: 'Decisão', min: 6, objetivo: 'A direção decide com evidência e fonte.',
      le: { _direcao: ['fin.margem', 'fin.parecer', 'fin.custo_total', 'com.desconto', 'ent.viabilidade', 'ent.horas_estimadas'] }, grava: { _direcao: ['proposta', 'decisao', 'margem_aprovacao'] } },
    { id: 'r4', nome: 'Execução e resultado', min: 9, objetivo: 'As mesas registram o que aconteceu de fato.',
      le: { ent: ['_direcao.decisao'], fin: ['_direcao.decisao', 'fin.recebido'], suc: ['_direcao.decisao', 'suc.contato', 'suc.satisfacao'], com: ['_direcao.decisao'] },
      grava: { ent: ['horas_reais'], fin: ['recebido', 'pago'], suc: ['satisfacao', 'ocorrencia', 'renovacao'], com: ['status'] } },
  ],
  cartas: [
    { rodada: 1, titulo: 'Pedido do cliente: 400 horas, 10% de desconto, 6 semanas', para: ['com'], visivel: true },
    { rodada: 1, titulo: 'Escopo detalhado: 400 horas estimadas, entrega possível na semana 5', para: ['ent'], visivel: true },
    { rodada: 1, titulo: 'Quadro da equipe: 320 horas internas livres', para: ['pes'], visivel: true },
    { rodada: 1, titulo: 'Tabela de custos e condições de pagamento', para: ['fin'], visivel: true },
    { rodada: 1, titulo: 'Histórico do cliente: dois projetos anteriores, satisfação 8', para: ['suc'], visivel: true },
    { rodada: 2, titulo: 'Virada: uma pessoa-chave sai. Horas internas livres caem para 240', para: ['pes'], visivel: false },
    { rodada: 4, titulo: 'Fatos reais: horas gastas, recebimento e nota do cliente', para: ['todas'], visivel: true },
  ],
  viradas: [{ rodada: 2, titulo: 'Uma pessoa-chave sai: horas internas livres caem de 320 para 240', mesa: 'pes', estado: 'depois' }],
  indicadores: [
    { id: 'receita', nome: 'Receita', formula: 'horas * preco_hora * (1 - desconto)', unidade: 'R$' },
    { id: 'horas_int', nome: 'Horas internas', formula: 'min(horas, horas_livres)', unidade: 'horas' },
    { id: 'horas_ter', nome: 'Horas de terceiros', formula: 'horas - horas_int', unidade: 'horas' },
    { id: 'custo', nome: 'Custo total', formula: 'horas_int * custo_interno + horas_ter * custo_terceiro + custo_fixo', unidade: 'R$' },
    { id: 'margem', nome: 'Margem', formula: '(receita - custo) / receita', unidade: '%' },
    { id: 'no_prazo', nome: 'Entrega no prazo', formula: 'semana_entrega <= prazo_semanas', unidade: 'sim/não' },
  ],
  mapa: { custo_total: 'custo', margem: 'margem', horas_internas: 'horas_int', horas_terceiros: 'horas_ter', margem_aprovacao: 'margem' },
  gabarito: {
    estados: [{ id: 'antes', nome: 'Antes da virada', parametros: {} }, { id: 'depois', nome: 'Depois da virada', parametros: { horas_livres: 240 } }],
    esperado: { antes: { receita: 72000, custo: 44000, margem: 0.3889, decisao: 'Aprovada', exigeDirecao: true }, depois: { receita: 72000, custo: 48000, margem: 0.3333, decisao: 'Revisar' } },
    registros: [
      reg('r1', 'com', { proposta: 'PRO-001', cliente: 'Instituto Jatobá', horas: 400, preco_hora: 200, desconto: 0.10, prazo_semanas: 6, status: 'Em negociação' }),
      reg('r1', 'ent', { proposta: 'PRO-001', horas_estimadas: 400, semana_entrega: 5, viabilidade: 'Viável' }),
      reg('r1', 'pes', { proposta: 'PRO-001', horas_internas: 320, horas_terceiros: 80, custo_equipe: 40000 }, 'antes'),
      reg('r1', 'fin', { proposta: 'PRO-001', recebido: 0, pago: 0 }),
      reg('r1', 'suc', { proposta: 'PRO-001', contato: 'Coordenação de projetos', satisfacao: 8 }),
      reg('r2', 'fin', { proposta: 'PRO-001', custo_total: 48000, margem: 0.3333, parecer: 'Segurar' }, 'depois'),
      reg('r2', 'pes', { proposta: 'PRO-001', horas_internas: 240, horas_terceiros: 160, custo_equipe: 44000 }, 'depois'),
      reg('r2', 'ent', { proposta: 'PRO-001', viabilidade: 'Viável' }),
      reg('r2', 'com', { proposta: 'PRO-001', status: 'Em negociação' }),
      reg('r3', '_direcao', { proposta: 'PRO-001', decisao: 'Revisar', margem_aprovacao: 0.3333 }, 'depois'),
      reg('r4', 'ent', { proposta: 'PRO-001', horas_reais: 410 }),
      reg('r4', 'fin', { proposta: 'PRO-001', recebido: 36000, pago: 24000 }),
      reg('r4', 'suc', { proposta: 'PRO-001', satisfacao: 8, ocorrencia: 'Não', renovacao: 'Em conversa' }),
      reg('r4', 'com', { proposta: 'PRO-001', status: 'Aceita' }),
    ],
  },
  apresentacao: { pergunta: 'Projeto de 400 horas a R$200 a hora, com 10% de desconto e entrega em 6 semanas. Aceitamos?', exemplos: ['Receita R$72.000, custo R$44.000, margem 38,89%', 'Depois da virada, margem 33,33%: revisar'] },
};

const UBUNTU = {
  id: 'ubuntu-pay', versao: 1, jogavel: true, origem: 'exemplo',
  nome: 'Ubuntu Pay · software ágil DevSecOps',
  empresa: { nome: 'Ubuntu Pay', setor: 'Carteira digital', tipo: 'área única: software', descricao: 'Time de produto fictício de uma carteira digital.', codigoManual: 'UBUNTU-26', unidadeTempo: 'sprint de 2 semanas', moeda: 'BRL' },
  parametros: { pontos_dev: 26, pontos_teste: 6, pontos_correcao: 0, capacidade: 40, comprometidos: 8, vulns_abertas: 0, cobertura: 0.84, cobertura_minima: 0.80, disponibilidade: 0.997, slo: 0.995, nuvem_atual: 9500, nuvem_acrescimo: 1800, orcamento_nuvem: 12000, alcada_escopo: 5 },
  regras: [
    { id: 'vulns', nome: 'Vulnerabilidade crítica ou alta aberta', param: 'vulns_abertas', unidade: 'quantidade', tipo: 'bloqueio', condicao: 'vulns_abertas == 0' },
    { id: 'capacidade', nome: 'Capacidade do time por sprint', param: 'capacidade', unidade: 'pontos', tipo: 'limite', condicao: 'pontos_release <= capacidade_livre' },
    { id: 'comprometidos', nome: 'Pontos já comprometidos na sprint', param: 'comprometidos', unidade: 'pontos', tipo: 'referencia' },
    { id: 'cobertura', nome: 'Cobertura mínima de testes', param: 'cobertura_minima', unidade: '%', tipo: 'limite', condicao: 'cobertura >= cobertura_minima' },
    { id: 'slo', nome: 'Disponibilidade mínima (SLO)', param: 'slo', unidade: '%', tipo: 'limite', condicao: 'disponibilidade >= slo' },
    { id: 'orcamento', nome: 'Orçamento de nuvem por mês', param: 'orcamento_nuvem', unidade: 'R$', tipo: 'limite', condicao: 'custo_nuvem <= orcamento_nuvem' },
    { id: 'alcada_escopo', nome: 'Mudança de escopo sem aprovação', param: 'alcada_escopo', unidade: 'pontos', tipo: 'alcada', condicao: 'acrescimo <= alcada_escopo' },
  ],
  manual: { titulo: 'Manual Ubuntu Pay', texto: 'Capacidade do time, definição de pronto, política de vulnerabilidades, cobertura mínima, SLO e orçamento de nuvem.' },
  mesas: [
    { id: 'po', nome: 'PO', cargo: 'product owner', missao: 'Priorizar o backlog e definir critérios de aceite', cor: '#1F5FAD', pasta: '01_PO', colunas: ['historia', 'release', 'pontos', 'prioridade', 'criterio_aceite', 'status'] },
    { id: 'arq', nome: 'Arquitetura', cargo: 'arquiteta de soluções', missao: 'Definir a solução e o impacto técnico', cor: '#6A3D9A', pasta: '02_Arquitetura', colunas: ['historia', 'componente', 'decisao_arquitetura', 'risco_tecnico'] },
    { id: 'dev', nome: 'Desenvolvimento', cargo: 'líder de desenvolvimento', missao: 'Estimar e construir', cor: '#2E7D32', pasta: '03_Desenvolvimento', colunas: ['historia', 'estimativa', 'pontos_feitos', 'pull_request', 'status_dev'] },
    { id: 'inf', nome: 'Infraestrutura', cargo: 'engenheira de plataforma', missao: 'Garantir ambiente, custo de nuvem e implantação', cor: '#455A64', pasta: '04_Infraestrutura', colunas: ['release', 'ambiente', 'custo_nuvem_mes', 'janela_deploy', 'status_infra'] },
    { id: 'seg', nome: 'Segurança', cargo: 'analista de segurança', missao: 'Encontrar e tratar vulnerabilidades', cor: '#C62828', pasta: '05_Seguranca', colunas: ['historia', 'vulnerabilidade', 'severidade', 'status_correcao'] },
    { id: 'qa', nome: 'Teste e qualidade', cargo: 'líder de qualidade', missao: 'Medir cobertura e defeitos', cor: '#B85C00', pasta: '06_Qualidade', colunas: ['historia', 'cobertura', 'defeitos_abertos', 'aprovado_qa'] },
    { id: 'sus', nome: 'Sustentação e ALM', cargo: 'gerente de operações', missao: 'Cuidar da operação depois da entrega', cor: '#00796B', pasta: '07_Sustentacao', colunas: ['release', 'incidentes', 'disponibilidade', 'mttr_horas'] },
  ],
  direcao: { nome: 'Gestor de produto', colunas: ['release', 'decisao', 'condicao'], substituta: 'po', segunda: 'arq', decisoes: { ok: 'Liberar', alcada: 'Liberar com condição', limite: 'Liberar com condição', bloqueio: 'Segurar' } },
  objeto: { nome: 'História', prefixo: 'HIS', chave: 'historia', agrupador: { nome: 'Release', prefixo: 'REL', chave: 'release' }, conversao: 'Histórias se agrupam na release; a direção decide por release.' },
  listas: { status: ['Backlog', 'Em andamento', 'Pronto', 'Bloqueado'], severidade: ['Crítica', 'Alta', 'Média', 'Baixa', 'Nenhuma'], decisao: ['Liberar', 'Segurar', 'Liberar com condição'], status_correcao: ['Aberta', 'Corrigida', 'Sem achados'], aprovado_qa: ['Sim', 'Não'] },
  rodadas: [
    { id: 'r1', nome: 'Cada mesa na sua fonte', min: 10, objetivo: 'Cada mesa recebe sua carta e registra sua parte, sem ler as outras.', le: {},
      grava: { po: ['historia', 'release', 'prioridade', 'criterio_aceite', 'status'], arq: ['historia', 'componente', 'risco_tecnico'], dev: ['historia', 'estimativa'], inf: ['release', 'ambiente', 'custo_nuvem_mes'], seg: ['historia', 'vulnerabilidade', 'severidade', 'status_correcao'], qa: ['historia', 'cobertura'], sus: ['release', 'disponibilidade'] } },
    { id: 'r2', nome: 'Integração e virada', min: 11, objetivo: 'As mesas leem os registros das outras. A varredura encontra uma vulnerabilidade alta.',
      le: { po: ['dev.estimativa', 'arq.risco_tecnico'], dev: ['po.criterio_aceite', 'arq.componente'], arq: ['po.prioridade'], inf: ['arq.componente'], qa: ['dev.estimativa'] },
      grava: { po: ['pontos', 'status'], arq: ['decisao_arquitetura'], inf: ['janela_deploy', 'status_infra'], seg: ['vulnerabilidade', 'severidade', 'status_correcao'], qa: ['defeitos_abertos'] } },
    { id: 'r3', nome: 'Decisão', min: 6, objetivo: 'A direção decide com evidência e fonte.',
      le: { _direcao: ['po.pontos', 'seg.severidade', 'seg.status_correcao', 'qa.cobertura', 'qa.defeitos_abertos', 'inf.custo_nuvem_mes', 'inf.janela_deploy', 'sus.disponibilidade', 'arq.decisao_arquitetura'] }, grava: { _direcao: ['release', 'decisao', 'condicao'] } },
    { id: 'r4', nome: 'Execução e resultado', min: 9, objetivo: 'As mesas registram o que aconteceu de fato.',
      le: { dev: ['_direcao.decisao'], qa: ['_direcao.decisao'], sus: ['_direcao.decisao'], seg: ['_direcao.condicao'], inf: ['_direcao.decisao', 'inf.status_infra'], po: ['_direcao.decisao'] },
      grava: { dev: ['pontos_feitos', 'pull_request', 'status_dev'], qa: ['aprovado_qa', 'defeitos_abertos'], sus: ['incidentes', 'mttr_horas', 'disponibilidade'], seg: ['status_correcao'], inf: ['status_infra'], po: ['status'] } },
  ],
  cartas: [
    { rodada: 1, titulo: 'Pedido do cliente: Pix por aproximação na próxima release', para: ['po'], visivel: true },
    { rodada: 1, titulo: 'Componentes afetados: aplicativo, API de pagamentos e antifraude', para: ['arq'], visivel: true },
    { rodada: 1, titulo: 'Estimativa: 26 pontos de desenvolvimento e 6 de testes', para: ['dev'], visivel: true },
    { rodada: 1, titulo: 'Ambiente atual custa R$9.500 por mês; a release acrescenta R$1.800', para: ['inf'], visivel: true },
    { rodada: 1, titulo: 'Análise inicial sem vulnerabilidade crítica', para: ['seg'], visivel: true },
    { rodada: 1, titulo: 'Meta de cobertura e base atual de 84%', para: ['qa'], visivel: true },
    { rodada: 1, titulo: 'Disponibilidade dos últimos 30 dias: 99,7%', para: ['sus'], visivel: true },
    { rodada: 2, titulo: 'Virada: varredura encontra vulnerabilidade alta na biblioteca de pagamento. A correção custa 4 pontos', para: ['seg'], visivel: false },
    { rodada: 4, titulo: 'Fatos reais: pontos entregues, incidentes e disponibilidade', para: ['todas'], visivel: true },
  ],
  viradas: [{ rodada: 2, titulo: 'Vulnerabilidade alta na biblioteca de pagamento; correção de 4 pontos', mesa: 'seg', estado: 'depois' }],
  indicadores: [
    { id: 'pontos_release', nome: 'Pontos da release', formula: 'pontos_dev + pontos_teste + pontos_correcao', unidade: 'pontos' },
    { id: 'capacidade_livre', nome: 'Capacidade livre', formula: 'capacidade - comprometidos', unidade: 'pontos' },
    { id: 'cabe', nome: 'Cabe na sprint', formula: 'pontos_release <= capacidade_livre', unidade: 'sim/não' },
    { id: 'acrescimo', nome: 'Pontos acrescentados', formula: 'pontos_correcao', unidade: 'pontos' },
    { id: 'custo_nuvem', nome: 'Custo de nuvem', formula: 'nuvem_atual + nuvem_acrescimo', unidade: 'R$' },
  ],
  mapa: { pontos: 'pontos_release', custo_nuvem_mes: 'custo_nuvem', cobertura: 'cobertura' },
  gabarito: {
    estados: [{ id: 'antes', nome: 'Antes da virada', parametros: {} }, { id: 'depois', nome: 'Depois da virada', parametros: { pontos_correcao: 4, vulns_abertas: 1 } }],
    esperado: { antes: { pontos_release: 32, capacidade_livre: 32, custo_nuvem: 11300, decisao: 'Liberar' }, depois: { pontos_release: 36, capacidade_livre: 32, custo_nuvem: 11300, decisao: 'Segurar', alternativas: ['Liberar com condição'] } },
    registros: [
      reg('r1', 'po', { historia: 'HIS-001', release: 'REL-001', prioridade: 1, criterio_aceite: 'Pagamento por aproximação aprovado em até 3 s', status: 'Backlog' }),
      reg('r1', 'arq', { historia: 'HIS-001', componente: 'Aplicativo, API de pagamentos e antifraude', risco_tecnico: 'Médio' }),
      reg('r1', 'dev', { historia: 'HIS-001', estimativa: 26 }),
      reg('r1', 'inf', { release: 'REL-001', ambiente: 'Produção', custo_nuvem_mes: 11300 }),
      reg('r1', 'seg', { historia: 'HIS-001', vulnerabilidade: 'Nenhuma', severidade: 'Nenhuma', status_correcao: 'Sem achados' }),
      reg('r1', 'qa', { historia: 'HIS-001', cobertura: 0.84 }),
      reg('r1', 'sus', { release: 'REL-001', disponibilidade: 0.997 }),
      reg('r2', 'po', { historia: 'HIS-001', pontos: 36, status: 'Em andamento' }, 'depois'),
      reg('r2', 'arq', { historia: 'HIS-001', decisao_arquitetura: 'Tokenização no aparelho' }),
      reg('r2', 'inf', { release: 'REL-001', janela_deploy: 'Quinta, 22h', status_infra: 'Pronto' }),
      reg('r2', 'seg', { historia: 'HIS-001', vulnerabilidade: 'Biblioteca de pagamento', severidade: 'Alta', status_correcao: 'Aberta' }, 'depois'),
      reg('r2', 'qa', { historia: 'HIS-001', defeitos_abertos: 2 }),
      reg('r3', '_direcao', { release: 'REL-001', decisao: 'Segurar', condicao: 'Corrigir a vulnerabilidade antes e adiar 4 pontos de outra história' }, 'depois'),
      reg('r4', 'dev', { historia: 'HIS-001', pontos_feitos: 32, pull_request: 'PR-118', status_dev: 'Pronto' }),
      reg('r4', 'qa', { historia: 'HIS-001', aprovado_qa: 'Sim', defeitos_abertos: 0 }),
      reg('r4', 'sus', { release: 'REL-001', incidentes: 0, mttr_horas: 0, disponibilidade: 0.998 }),
      reg('r4', 'seg', { historia: 'HIS-001', status_correcao: 'Corrigida' }),
      reg('r4', 'inf', { release: 'REL-001', status_infra: 'Implantado' }),
      reg('r4', 'po', { historia: 'HIS-001', status: 'Pronto' }),
    ],
  },
  apresentacao: { pergunta: 'O cliente pede o Pix por aproximação na próxima release, em 1 sprint. Entregamos?', exemplos: ['32 pontos em 32 livres: cabe exatamente', 'Vulnerabilidade alta bloqueia a liberação'] },
};

const GRIO = {
  id: 'grio', versao: 1, jogavel: true, origem: 'exemplo',
  nome: 'Griô Software · área comercial',
  empresa: { nome: 'Griô Software', setor: 'Software por assinatura para escolas', tipo: 'área única: comercial', descricao: 'Empresa fictícia de software por assinatura para escolas.', codigoManual: 'GRIO-26', unidadeTempo: 'mês', moeda: 'BRL' },
  parametros: { licencas: 300, preco_licenca: 40, desconto: 0.20, margem_bruta: 0.75, payback_maximo: 9, desconto_autonomo: 0.10, ciclo_maximo: 60, custo_marketing: 12000, custo_prospeccao: 9000, custo_fechamento: 9000, custo_implantacao: 15000, implantacao_extra: 0 },
  regras: [
    { id: 'preco_licenca', nome: 'Preço da licença por mês', param: 'preco_licenca', unidade: 'R$', tipo: 'referencia' },
    { id: 'margem_bruta', nome: 'Margem bruta do produto', param: 'margem_bruta', unidade: '%', tipo: 'referencia' },
    { id: 'payback', nome: 'Payback máximo do custo de aquisição', param: 'payback_maximo', unidade: 'meses', tipo: 'limite', condicao: 'payback <= payback_maximo' },
    { id: 'desconto_autonomo', nome: 'Desconto sem aprovação do CRO', param: 'desconto_autonomo', unidade: '%', tipo: 'alcada', condicao: 'desconto <= desconto_autonomo' },
    { id: 'ciclo', nome: 'Ciclo de venda máximo', param: 'ciclo_maximo', unidade: 'dias', tipo: 'limite' },
    { id: 'custos', nome: 'Custos de marketing, prospecção, fechamento e implantação', param: 'custo_implantacao', unidade: 'R$', tipo: 'referencia' },
  ],
  manual: { titulo: 'Manual Griô Software', texto: 'Preço da licença, margem bruta, regra de payback, alçada de desconto, ciclo de venda e custos de cada etapa do funil.' },
  mesas: [
    { id: 'mkt', nome: 'Marketing', cargo: 'gerente de marketing', missao: 'Gerar demanda qualificada pelo menor custo', cor: '#AD1457', pasta: '01_Marketing', colunas: ['campanha', 'leads_gerados', 'custo_campanha', 'origem'] },
    { id: 'hun', nome: 'Hunter', cargo: 'executivo de novos negócios', missao: 'Abrir contas novas fora da base', cor: '#1F5FAD', pasta: '02_Hunter', colunas: ['lead', 'conta', 'decisor', 'primeiro_contato'] },
    { id: 'sdr', nome: 'SDR', cargo: 'pré-vendas', missao: 'Qualificar e agendar', cor: '#3949AB', pasta: '03_SDR', colunas: ['lead', 'qualificado', 'criterio', 'reuniao_agendada'] },
    { id: 'clo', nome: 'Closer', cargo: 'executivo de fechamento', missao: 'Negociar e fechar', cor: '#2E7D32', pasta: '04_Closer', colunas: ['oportunidade', 'licencas', 'preco', 'desconto', 'etapa', 'data_fechamento'] },
    { id: 'am', nome: 'AM', cargo: 'gerente de contas', missao: 'Expandir contas existentes', cor: '#6A3D9A', pasta: '05_AM', colunas: ['conta', 'potencial_expansao', 'licencas_adicionais'] },
    { id: 'csm', nome: 'CSM', cargo: 'gerente de sucesso do cliente', missao: 'Implantar e garantir adoção', cor: '#00796B', pasta: '06_CSM', colunas: ['oportunidade', 'custo_implantacao', 'prazo_implantacao', 'adocao'] },
    { id: 'cs', nome: 'CS', cargo: 'líder de atendimento', missao: 'Atender e resolver chamados', cor: '#455A64', pasta: '07_CS', colunas: ['conta', 'chamados', 'satisfacao', 'risco_cancelamento'] },
    { id: 'rev', nome: 'RevOps', cargo: 'analista de receita', missao: 'Medir o funil e o retorno', cor: '#B85C00', pasta: '08_RevOps', colunas: ['oportunidade', 'mrr', 'custo_aquisicao', 'payback_meses', 'conversao'] },
  ],
  direcao: { nome: 'CRO', colunas: ['oportunidade', 'decisao', 'condicao'], substituta: 'rev', segunda: 'clo', decisoes: { ok: 'Aprovar', alcada: 'Aprovar', limite: 'Revisar', bloqueio: 'Recusar' } },
  objeto: { nome: 'Lead', prefixo: 'LEAD', chave: 'lead', converteEm: { nome: 'Oportunidade', prefixo: 'OPO', chave: 'oportunidade' }, chavesAuxiliares: ['campanha', 'conta'], conversao: 'O lead qualificado vira oportunidade; campanha e conta ligam marketing e contas.' },
  listas: { etapa: ['Prospecção', 'Qualificação', 'Proposta', 'Negociação', 'Ganha', 'Perdida'], qualificado: ['Sim', 'Não'], decisao: ['Aprovar', 'Revisar', 'Recusar'], risco_cancelamento: ['Baixo', 'Médio', 'Alto'] },
  rodadas: [
    { id: 'r1', nome: 'Cada mesa na sua fonte', min: 10, objetivo: 'Cada mesa recebe sua carta e registra sua parte, sem ler as outras.', le: {},
      grava: { mkt: ['campanha', 'leads_gerados', 'custo_campanha', 'origem'], hun: ['lead', 'conta', 'decisor', 'primeiro_contato'], sdr: ['lead', 'criterio'], clo: ['oportunidade', 'licencas', 'preco', 'desconto', 'etapa'], am: ['conta', 'potencial_expansao'], csm: ['oportunidade', 'custo_implantacao', 'prazo_implantacao'], cs: ['conta', 'chamados', 'satisfacao'], rev: ['oportunidade', 'conversao'] } },
    { id: 'r2', nome: 'Integração e virada', min: 11, objetivo: 'As mesas leem os registros das outras. O cliente exige integração e a implantação sobe.',
      le: { sdr: ['hun.decisor', 'hun.primeiro_contato'], rev: ['clo.licencas', 'clo.preco', 'clo.desconto', 'csm.custo_implantacao', 'mkt.custo_campanha', 'mkt.leads_gerados'], clo: ['sdr.criterio'], am: ['hun.conta', 'cs.satisfacao'], mkt: ['sdr.criterio'], cs: ['am.potencial_expansao'] },
      grava: { sdr: ['qualificado', 'reuniao_agendada'], rev: ['mrr', 'custo_aquisicao', 'payback_meses'], csm: ['custo_implantacao', 'prazo_implantacao'], clo: ['etapa'], am: ['licencas_adicionais'], mkt: ['origem'] } },
    { id: 'r3', nome: 'Decisão', min: 6, objetivo: 'A direção decide com evidência e fonte.',
      le: { _direcao: ['rev.payback_meses', 'rev.mrr', 'rev.custo_aquisicao', 'clo.desconto', 'csm.custo_implantacao', 'csm.prazo_implantacao', 'sdr.qualificado', 'sdr.reuniao_agendada', 'am.licencas_adicionais', 'cs.chamados', 'mkt.origem', 'rev.conversao', 'clo.etapa'] }, grava: { _direcao: ['oportunidade', 'decisao', 'condicao'] } },
    { id: 'r4', nome: 'Execução e resultado', min: 9, objetivo: 'As mesas registram o que aconteceu de fato.',
      le: { clo: ['_direcao.decisao', '_direcao.condicao'], csm: ['_direcao.decisao'], cs: ['_direcao.decisao'], rev: ['_direcao.decisao'], am: ['_direcao.decisao'] },
      grava: { clo: ['etapa', 'data_fechamento'], csm: ['adocao'], cs: ['risco_cancelamento'], rev: ['conversao'], am: ['potencial_expansao'] } },
  ],
  cartas: [
    { rodada: 1, titulo: 'Campanha para redes de ensino gerou 120 leads', para: ['mkt'], visivel: true },
    { rodada: 1, titulo: 'Rede Jequitibá Educação, 300 professores, diretora de TI como decisora', para: ['hun'], visivel: true },
    { rodada: 1, titulo: 'Critérios de qualificação e agenda da diretora', para: ['sdr'], visivel: true },
    { rodada: 1, titulo: 'Pedido: 300 licenças, 20% de desconto, assinatura de 12 meses', para: ['clo'], visivel: true },
    { rodada: 1, titulo: 'A rede já tem 40 licenças em outra unidade', para: ['am'], visivel: true },
    { rodada: 1, titulo: 'Plano de implantação padrão: R$15.000 em 30 dias', para: ['csm'], visivel: true },
    { rodada: 1, titulo: 'Histórico de chamados da unidade atual: satisfação 9', para: ['cs'], visivel: true },
    { rodada: 1, titulo: 'Painel do funil e fórmulas de retorno', para: ['rev'], visivel: true },
    { rodada: 2, titulo: 'Virada: o cliente exige integração com o sistema acadêmico. A implantação sobe R$27.000', para: ['csm'], visivel: false },
    { rodada: 4, titulo: 'Fatos reais: assinatura, adoção no primeiro mês e chamados', para: ['todas'], visivel: true },
  ],
  viradas: [{ rodada: 2, titulo: 'Integração com o sistema acadêmico: implantação sobe R$27.000', mesa: 'csm', estado: 'depois' }],
  indicadores: [
    { id: 'mrr', nome: 'Receita mensal (MRR)', formula: 'licencas * preco_licenca * (1 - desconto)', unidade: 'R$' },
    { id: 'receita_anual', nome: 'Receita anual', formula: 'mrr * 12', unidade: 'R$' },
    { id: 'implantacao', nome: 'Custo de implantação', formula: 'custo_implantacao + implantacao_extra', unidade: 'R$' },
    { id: 'cac', nome: 'Custo de aquisição', formula: 'custo_marketing + custo_prospeccao + custo_fechamento + implantacao', unidade: 'R$' },
    { id: 'contribuicao', nome: 'Contribuição mensal', formula: 'mrr * margem_bruta', unidade: 'R$' },
    { id: 'payback', nome: 'Payback', formula: 'cac / contribuicao', unidade: 'meses' },
  ],
  mapa: { mrr: 'mrr', custo_aquisicao: 'cac', payback_meses: 'payback', licencas: 'licencas', desconto: 'desconto' },
  gabarito: {
    estados: [{ id: 'antes', nome: 'Antes da virada', parametros: {} }, { id: 'depois', nome: 'Depois da virada', parametros: { implantacao_extra: 27000 } }],
    esperado: { antes: { mrr: 9600, receita_anual: 115200, cac: 45000, contribuicao: 7200, payback: 6.25, decisao: 'Aprovar', exigeDirecao: true }, depois: { mrr: 9600, receita_anual: 115200, cac: 72000, contribuicao: 7200, payback: 10, decisao: 'Revisar' } },
    registros: [
      reg('r1', 'mkt', { campanha: 'CAMP-001', leads_gerados: 120, custo_campanha: 12000, origem: 'Redes de ensino' }),
      reg('r1', 'hun', { lead: 'LEAD-001', conta: 'Rede Jequitibá Educação', decisor: 'Diretora de TI', primeiro_contato: 'Semana 1' }),
      reg('r1', 'sdr', { lead: 'LEAD-001', criterio: 'Mais de 200 professores e orçamento aprovado' }),
      reg('r1', 'clo', { oportunidade: 'OPO-001', licencas: 300, preco: 40, desconto: 0.20, etapa: 'Proposta' }),
      reg('r1', 'am', { conta: 'Rede Jequitibá Educação', potencial_expansao: 40 }),
      reg('r1', 'csm', { oportunidade: 'OPO-001', custo_implantacao: 15000, prazo_implantacao: 30 }, 'antes'),
      reg('r1', 'cs', { conta: 'Rede Jequitibá Educação', chamados: 3, satisfacao: 9 }),
      reg('r1', 'rev', { oportunidade: 'OPO-001', conversao: 0.08 }),
      reg('r2', 'sdr', { lead: 'LEAD-001', qualificado: 'Sim', reuniao_agendada: 'Semana 2' }),
      reg('r2', 'rev', { oportunidade: 'OPO-001', mrr: 9600, custo_aquisicao: 72000, payback_meses: 10 }, 'depois'),
      reg('r2', 'csm', { oportunidade: 'OPO-001', custo_implantacao: 42000, prazo_implantacao: 60 }, 'depois'),
      reg('r2', 'clo', { oportunidade: 'OPO-001', etapa: 'Negociação' }),
      reg('r2', 'am', { conta: 'Rede Jequitibá Educação', licencas_adicionais: 40 }),
      reg('r2', 'mkt', { campanha: 'CAMP-001', origem: 'Redes de ensino' }),
      reg('r3', '_direcao', { oportunidade: 'OPO-001', decisao: 'Revisar', condicao: 'Cobrar a integração à parte ou reduzir o desconto' }, 'depois'),
      reg('r4', 'clo', { oportunidade: 'OPO-001', etapa: 'Ganha', data_fechamento: 'Semana 4' }),
      reg('r4', 'csm', { oportunidade: 'OPO-001', adocao: 0.7 }),
      reg('r4', 'cs', { conta: 'Rede Jequitibá Educação', risco_cancelamento: 'Baixo' }),
      reg('r4', 'rev', { oportunidade: 'OPO-001', conversao: 0.1 }),
      reg('r4', 'am', { conta: 'Rede Jequitibá Educação', potencial_expansao: 80 }),
    ],
  },
  apresentacao: { pergunta: 'Rede de escolas quer 300 licenças com 20% de desconto. Fechamos?', exemplos: ['MRR R$9.600 e payback de 6,25 meses', 'Com a integração, payback de 10 meses: revisar'] },
};

const comuns = sc => ({
  papeis: { pessoas: P.PAPEIS.map(p => p.nome), ias: P.FUNCOES_IA.map(f => f.nome) },
  noticias: { porRodada: 2, tipos: ['ruido', 'contexto'], temas: ['concorrência', 'clientes', 'pessoas', 'prazos internos', 'juros e crédito', 'regras e impostos'] },
  limites: { ...P.LIMITES },
  ...sc,
});
const EXEMPLOS = [AFROCONNECT, SANKOFA, UBUNTU, GRIO].map(comuns);

// ---------------- Cálculo e decisão ----------------
function calcular(sc, estadoId) {
  const est = (sc.gabarito.estados || []).find(e => e.id === estadoId) || { parametros: {} };
  const vars = { ...sc.parametros, ...(est.parametros || {}) };
  for (const ind of sc.indicadores || []) vars[ind.id] = avaliar(ind.formula, vars);
  return vars;
}
const PRIORIDADE = ['bloqueio', 'limite', 'alcada'];
function decidir(sc, vars) {
  const violadas = (sc.regras || []).filter(r => r.condicao && !avaliar(r.condicao, vars)).sort((a, b) => PRIORIDADE.indexOf(a.tipo) - PRIORIDADE.indexOf(b.tipo));
  const pior = violadas[0];
  const d = sc.direcao.decisoes || {};
  if (!pior) return { decisao: d.ok, motivo: 'todas as regras atendidas', exigeDirecao: false, violadas: [] };
  const soAlcada = violadas.every(r => r.tipo === 'alcada');
  return { decisao: d[pior.tipo], motivo: `${pior.nome} (${pior.tipo})`, exigeDirecao: soAlcada, violadas: violadas.map(r => r.id) };
}

// ---------------- Validação ----------------
function validar(sc) {
  const erros = []; const avisos = [];
  const E = m => erros.push(m); const A = m => avisos.push(m);
  if (!sc || typeof sc !== 'object') return { ok: false, erros: ['Cenário vazio'], avisos };
  const emp = sc.empresa || {};
  if (!emp.nome) E('Empresa sem nome');
  if (!emp.codigoManual) E('Empresa sem código do Manual');
  if (!emp.unidadeTempo) E('Empresa sem unidade de tempo');
  if (!emp.moeda) E('Empresa sem moeda');
  const mesas = Array.isArray(sc.mesas) ? sc.mesas : [];
  if (mesas.length < 2 || mesas.length > 8) E(`O cenário precisa de 2 a 8 mesas (tem ${mesas.length})`);
  const ids = new Set(mesas.map(m => m.id));
  if (ids.size !== mesas.length) E('Há mesas com o mesmo id');
  const dir = sc.direcao || {};
  if (!dir.nome) E('Direção sem nome');
  for (const k of ['substituta', 'segunda']) if (dir[k] && !ids.has(dir[k])) E(`A ${k === 'substituta' ? 'mesa substituta' : 'segunda opção'} da direção não existe: ${dir[k]}`);
  if (dir.substituta && dir.substituta === dir.segunda) A('A segunda opção da direção repete a mesa substituta');
  const colunasDe = { _direcao: new Set(dir.colunas || []) };
  mesas.forEach(m => { colunasDe[m.id] = new Set(m.colunas || []); if (!m.colunas || !m.colunas.length) E(`Mesa ${m.nome} sem colunas de registro`); });
  const obj = sc.objeto || {};
  if (!obj.chave || !/^[A-Z]{2,5}$/.test(obj.prefixo || '')) E('Objeto de trabalho precisa de chave e prefixo (2 a 5 letras maiúsculas)');
  const chaves = new Set([obj.chave, obj.agrupador && obj.agrupador.chave, obj.converteEm && obj.converteEm.chave, ...(obj.chavesAuxiliares || [])].filter(Boolean));
  // Regras
  const params = sc.parametros || {};
  const tiposOk = ['referencia', 'limite', 'alcada', 'bloqueio'];
  (sc.regras || []).forEach(r => {
    if (!tiposOk.includes(r.tipo)) E(`Regra ${r.nome || r.id} com tipo inválido`);
    if (r.param && !(r.param in params)) E(`Regra ${r.nome || r.id} aponta para parâmetro inexistente: ${r.param}`);
    if (r.tipo === 'referencia' && r.condicao) A(`Regra de referência ${r.nome} tem condição; ela não entra na decisão`);
  });
  // Indicadores e fórmulas
  const conhecidos = new Set(Object.keys(params));
  (sc.indicadores || []).forEach(ind => {
    nomesDaFormula(ind.formula).forEach(n => { if (!conhecidos.has(n)) E(`Indicador ${ind.nome} usa ${n}, que não é parâmetro nem indicador anterior`); });
    conhecidos.add(ind.id);
  });
  (sc.regras || []).filter(r => r.condicao).forEach(r => nomesDaFormula(r.condicao).forEach(n => { if (!conhecidos.has(n)) E(`Regra ${r.nome} usa ${n}, que não existe`); }));
  Object.entries(sc.mapa || {}).forEach(([col, alvo]) => { if (!conhecidos.has(alvo)) E(`Mapa de coluna ${col} aponta para ${alvo}, que não existe`); });
  // Rodadas: quem lê precisa de quem gravou antes; gravadas e nunca lidas viram aviso
  const rodadas = Array.isArray(sc.rodadas) ? sc.rodadas : [];
  if (rodadas.length < 2) E('O cenário precisa de pelo menos 2 rodadas');
  const gravadoAntes = {}; // "mesa.coluna" -> rodada
  const lidas = new Set();
  rodadas.forEach((r, idx) => {
    Object.entries(r.le || {}).forEach(([leitora, lista]) => {
      if (leitora !== '_direcao' && !ids.has(leitora)) E(`Rodada ${r.nome}: mesa leitora inexistente ${leitora}`);
      (lista || []).forEach(ref => {
        const [fonte, col] = String(ref).split('.');
        if (fonte !== '_direcao' && !ids.has(fonte)) { E(`Rodada ${r.nome}: ${leitora} lê de mesa inexistente ${fonte}`); return; }
        if (!(ref in gravadoAntes)) E(`Rodada ${r.nome}: ${nomeMesa(sc, leitora)} lê ${col} de ${nomeMesa(sc, fonte)}, mas ninguém gravou essa coluna em rodada anterior`);
        lidas.add(ref);
      });
    });
    Object.entries(r.grava || {}).forEach(([mesa, cols]) => {
      if (mesa !== '_direcao' && !ids.has(mesa)) { E(`Rodada ${r.nome}: mesa inexistente ${mesa}`); return; }
      (cols || []).forEach(c => { if (!colunasDe[mesa].has(c)) E(`Rodada ${r.nome}: ${nomeMesa(sc, mesa)} grava ${c}, que não está nas colunas dela`); if (!(`${mesa}.${c}` in gravadoAntes)) gravadoAntes[`${mesa}.${c}`] = idx; });
    });
  });
  const ultima = rodadas.length - 1;
  Object.entries(gravadoAntes).forEach(([ref, idx]) => {
    const col = ref.split('.')[1];
    if (idx < ultima && !lidas.has(ref) && !chaves.has(col)) A(`Coluna ${col} de ${nomeMesa(sc, ref.split('.')[0])} é gravada e nunca lida por outra mesa`);
  });
  if (!rodadas.some(r => r.grava && r.grava._direcao)) E('Nenhuma rodada tem decisão da direção');
  // Cartas e viradas
  const nRodadas = rodadas.length;
  (sc.cartas || []).forEach(c => {
    if (!(c.rodada >= 1 && c.rodada <= nRodadas)) E(`Carta "${c.titulo}" aponta para rodada inexistente (${c.rodada})`);
    (c.para || []).forEach(m => { if (m !== 'todas' && !ids.has(m)) E(`Carta "${c.titulo}" aponta para mesa inexistente (${m})`); });
  });
  (sc.viradas || []).forEach(v => {
    if (!(v.rodada >= 1 && v.rodada <= nRodadas)) E(`Virada "${v.titulo}" em rodada inexistente`);
    if (v.mesa && !ids.has(v.mesa)) E(`Virada "${v.titulo}" para mesa inexistente`);
    if (!(sc.gabarito && (sc.gabarito.estados || []).some(e => e.id === v.estado))) E(`Virada "${v.titulo}" sem estado no gabarito`);
    if ((sc.cartas || []).some(c => c.rodada === v.rodada && c.visivel && (c.para || []).includes(v.mesa) && /virada/i.test(c.titulo))) A(`A carta da virada "${v.titulo}" está visível desde o início`);
  });
  // Gabarito por estado: o app recalcula e aponta diferenças
  const gab = sc.gabarito || {};
  const listas = sc.listas || {};
  const dec = (listas.decisao || []);
  Object.values(dir.decisoes || {}).forEach(d => { if (dec.length && !dec.includes(d)) E(`Decisão "${d}" da direção não está na lista de decisões`); });
  (gab.estados || []).forEach(est => {
    let vars;
    try { vars = calcular(sc, est.id); } catch (e) { E(`Gabarito (${est.nome}): ${e.message}`); return; }
    const esp = (gab.esperado || {})[est.id] || {};
    Object.entries(esp).forEach(([k, v]) => {
      if (['decisao', 'exigeDirecao', 'alternativas'].includes(k)) return;
      if (!(k in vars)) { E(`Gabarito (${est.nome}): ${k} não é indicador`); return; }
      if (Math.abs(vars[k] - v) > Math.max(0.0051, Math.abs(v) * 0.001)) E(`Gabarito (${est.nome}): ${k} esperado ${v}, o app calcula ${round4(vars[k])}`);
    });
    try {
      const d = decidir(sc, vars);
      if (esp.decisao && d.decisao !== esp.decisao) E(`Gabarito (${est.nome}): decisão esperada ${esp.decisao}, as regras levam a ${d.decisao} por ${d.motivo}`);
      if (esp.exigeDirecao !== undefined && !!esp.exigeDirecao !== d.exigeDirecao) E(`Gabarito (${est.nome}): a alçada diz ${d.exigeDirecao ? 'que exige' : 'que não exige'} a direção`);
    } catch (e) { E(`Gabarito (${est.nome}): ${e.message}`); }
  });
  // Registro esperado por mesa e rodada (para os agentes)
  rodadas.forEach(r => Object.keys(r.grava || {}).forEach(m => {
    if (!(gab.registros || []).some(x => x.rodada === r.id && x.mesa === m)) E(`Falta o registro esperado de ${nomeMesa(sc, m)} na rodada ${r.nome}`);
  }));
  (gab.registros || []).forEach(x => {
    const cols = colunasDe[x.mesa];
    if (!cols) { E(`Registro esperado para mesa inexistente ${x.mesa}`); return; }
    Object.entries(x.linha || {}).forEach(([c, v]) => {
      if (!cols.has(c)) E(`Registro esperado de ${nomeMesa(sc, x.mesa)} usa a coluna ${c}, que não é dela`);
      if (listas[c] && !listas[c].includes(v)) E(`Registro esperado de ${nomeMesa(sc, x.mesa)}: "${v}" não está na lista de ${c}`);
      if (chaves.has(c) && c === obj.chave && !new RegExp(`^${obj.prefixo}-\\d{3}$`).test(String(v))) E(`Chave ${v} fora do padrão ${obj.prefixo}-001`);
    });
    if (!Object.keys(x.linha || {}).some(c => chaves.has(c))) E(`Registro esperado de ${nomeMesa(sc, x.mesa)} na ${x.rodada} sem chave`);
  });
  // Limites de aparelhos
  const lim = sc.limites || {};
  if (lim.pessoasPorMesa > P.LIMITES.pessoasPorMesa || lim.pessoasPorSala > P.LIMITES.pessoasPorSala || lim.iasPorMesa > P.LIMITES.iasPorMesa) E(`Limites acima do permitido pelo admin (${P.LIMITES.pessoasPorMesa} por mesa, ${P.LIMITES.iasPorMesa} IAs por mesa, ${P.LIMITES.pessoasPorSala} por sala)`);
  if (lim.pessoasPorSala && mesas.length * (lim.pessoasPorMesa || 0) > lim.pessoasPorSala) A(`Com ${mesas.length} mesas cheias a sala passaria de ${lim.pessoasPorSala} aparelhos: o limite por sala vale primeiro`);
  return { ok: erros.length === 0, erros, avisos };
}
const round4 = v => Math.round(v * 10000) / 10000;
function nomeMesa(sc, id) { if (id === '_direcao') return (sc.direcao && sc.direcao.nome) || 'Direção'; const m = (sc.mesas || []).find(x => x.id === id); return m ? m.nome : id; }

// ---------------- Ensaio automático ----------------
// Os agentes jogam o cenário inteiro com os registros esperados: cada mesa lê o que precisa, grava a sua
// linha, a virada muda o estado e a direção decide pelas regras. Se alguma etapa quebra, não libera.
function ensaiar(sc) {
  const v = validar(sc);
  const passos = [];
  if (!v.ok) return { ok: false, passos: [{ etapa: 'Validação', ok: false, msg: `${v.erros.length} erro(s) no cenário` }], validacao: v };
  const disponivel = new Set(); let estado = 'antes';
  const indPorCol = sc.mapa || {};
  sc.rodadas.forEach((r, idx) => {
    const n = idx + 1;
    const virada = (sc.viradas || []).find(x => x.rodada === n);
    if (virada) { estado = virada.estado; passos.push({ etapa: r.nome, mesa: nomeMesa(sc, virada.mesa), ok: true, msg: `Virada: ${virada.titulo}` }); }
    const vars = calcular(sc, estado);
    const gravadas = [];
    Object.entries(r.grava || {}).forEach(([m, cols]) => {
      const faltam = ((r.le || {})[m] || []).filter(ref => !disponivel.has(ref));
      const linha = (sc.gabarito.registros || []).find(x => x.rodada === r.id && x.mesa === m);
      const problemas = [];
      if (faltam.length) problemas.push(`não achou ${faltam.join(', ')}`);
      if (!linha) problemas.push('sem registro esperado');
      else {
        cols.forEach(c => { if (!(c in linha.linha)) problemas.push(`não gravou ${c}`); });
        Object.entries(linha.linha).forEach(([c, val]) => {
          const alvo = indPorCol[c];
          if (alvo && typeof val === 'number' && (linha.estado || estado) === estado && Math.abs(vars[alvo] - val) > Math.max(0.0051, Math.abs(vars[alvo]) * 0.001)) problemas.push(`${c} = ${val}, mas a conta dá ${round4(vars[alvo])}`);
        });
        if (m === '_direcao') {
          const d = decidir(sc, vars);
          const esp = sc.gabarito.esperado[estado] || {};
          const aceitas = [d.decisao, ...(esp.alternativas || [])];
          if (!aceitas.includes(linha.linha.decisao)) problemas.push(`decidiu ${linha.linha.decisao}, as regras pedem ${d.decisao} (${d.motivo})`);
        }
      }
      passos.push({ etapa: r.nome, mesa: nomeMesa(sc, m), ok: problemas.length === 0, msg: problemas.length ? problemas.join('; ') : `gravou ${cols.join(', ')}` });
      cols.forEach(c => gravadas.push(`${m}.${c}`));
    });
    // Mesas que só leem nesta rodada também precisam achar o que procuram.
    Object.entries(r.le || {}).filter(([m]) => !(r.grava || {})[m]).forEach(([m, refs]) => {
      const faltam = refs.filter(ref => !disponivel.has(ref));
      passos.push({ etapa: r.nome, mesa: nomeMesa(sc, m), ok: !faltam.length, msg: faltam.length ? `não achou ${faltam.join(', ')}` : `leu ${refs.length} coluna(s)` });
    });
    gravadas.forEach(g => disponivel.add(g));
  });
  const final = calcular(sc, estado); const d = decidir(sc, final);
  passos.push({ etapa: 'Resultado', ok: true, msg: `Estado final: ${estado}. Decisão pelas regras: ${d.decisao} (${d.motivo})` });
  return { ok: passos.every(p => p.ok), passos, validacao: v };
}

// ---------------- Biblioteca ----------------
let adminConfig = null;
function setAdminConfig(ac) { adminConfig = ac; }
function ac() { if (!adminConfig) adminConfig = require('./adminConfig'); return adminConfig; }
function biblioteca() { ac(); return (adminConfig && adminConfig.getCenarios && adminConfig.getCenarios()) || { publicos: { afroconnect: true }, custom: {} }; }
function todos() {
  const lib = biblioteca();
  // Os exemplos nascem públicos (um por modo de jogo); o admin pode esconder qualquer um, menos a AfroConnect.
  const pub = lib.publicos || {};
  return [...EXEMPLOS, ...Object.values(lib.custom || {})].map(sc => ({ ...sc, publico: sc.id === 'afroconnect' ? true : (sc.origem === 'exemplo' ? pub[sc.id] !== false : !!pub[sc.id]) }));
}
function porId(id) { return todos().find(s => s.id === id) || null; }
function resumo(sc) {
  const v = validar(sc); const en = ensaiar(sc);
  const Mo = require('./modelo');
  const modo = sc.id === 'afroconnect' ? Mo.MODOS[0] : (Mo.MODOS.find(m => m.id === Mo.modoDoCenario(sc)) || Mo.MODOS[0]);
  return { id: sc.id, nome: sc.nome, empresa: sc.empresa.nome, tipo: sc.empresa.tipo, modo: modo.id, modoNome: modo.nome, mesas: sc.mesas.length, direcao: sc.direcao.nome, objeto: sc.objeto.nome, jogavel: !!sc.jogavel, publico: !!sc.publico, origem: sc.origem, dono: sc.dono || null, validacao: { ok: v.ok, erros: v.erros.length, avisos: v.avisos.length }, ensaio: en.ok };
}
// O que a tela de criar sala mostra: só os públicos, com o modo de jogo de cada um.
function paraCriarSala() {
  const Mo = require('./modelo');
  return todos().filter(s => s.publico).map(s => {
    const modo = s.id === 'afroconnect' ? 'empresa' : Mo.modoDoCenario(s);
    return {
      id: s.id, nome: s.nome, empresa: s.empresa.nome, setor: s.empresa.setor, descricao: s.empresa.descricao || '', jogavel: !!s.jogavel,
      modo, direcao: s.direcao.nome, substituta: s.direcao.substituta, segunda: s.direcao.segunda || null,
      objeto: s.objeto.nome, pergunta: (s.apresentacao && s.apresentacao.pergunta) || '',
      rodadas: (s.rodadas || []).length, minutos: (s.rodadas || []).reduce((t, r) => t + (Number(r.min) || 0), 0),
      mesas: s.mesas.map(m => m.nome),
      mesasDet: s.mesas.map(m => ({ id: m.id, nome: m.nome, cargo: m.cargo, missao: m.missao, cor: m.cor || null })),
      limites: { ...P.LIMITES, ...(s.limites || {}) },
    };
  });
}
function definirPublico(id, publico, actor) {
  const sc = porId(id); if (!sc) throw new Error('Cenário não encontrado');
  if (id === 'afroconnect' && !publico) throw new Error('A AfroConnect é o cenário jogável padrão e fica pública');
  if (publico) { const en = ensaiar(sc); if (!en.ok) throw new Error('O cenário só fica público depois de passar na validação e no ensaio'); }
  ac().setCenarioPublico(id, !!publico, actor);
  return resumo(porId(id));
}
function importar(json, actor) {
  const sc = typeof json === 'string' ? JSON.parse(json) : json;
  if (!sc || typeof sc !== 'object') throw new Error('JSON inválido');
  const id = String(sc.id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!id || EXEMPLOS.some(e => e.id === id)) throw new Error('Use um id novo (os exemplos não são sobrescritos)');
  const limpo = comuns({ ...sc, id, jogavel: false, origem: 'custom', dono: actor || null });
  delete limpo.publico;
  // O motor roda qualquer cenário que passa na validação e no ensaio dos agentes.
  limpo.jogavel = ensaiar(limpo).ok;
  limpo.atualizadoEm = Date.now();
  ac().salvarCenarioCustom(limpo, actor);
  return { resumo: resumo({ ...limpo, publico: false }), validacao: validar(limpo) };
}
// Variáveis do cenário para os prompts do painel do admin.
function varsDe(room) {
  const sc = (room && room.scenarioId && porId(room.scenarioId)) || AFROCONNECT;
  const nomes = sc.mesas.map(m => m.nome);
  return { empresa: sc.empresa.nome, mesas: nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.slice(-1)}` : nomes[0], nMesas: String(nomes.length), direcao: (room && room.game && room.game.direcao && room.game.direcao.nome) || sc.direcao.nome };
}

module.exports = { EXEMPLOS, AFROCONNECT, avaliar, calcular, decidir, validar, ensaiar, todos, porId, resumo, paraCriarSala, definirPublico, importar, varsDe, setAdminConfig };
