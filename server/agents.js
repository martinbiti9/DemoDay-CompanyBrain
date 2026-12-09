// Agentes de IA: operam as mesas que não têm pessoas, para que nenhum processo quebre.
// Seguem a mesma regra das mesas humanas: dentro da etapa, usam só a própria carta e o que estava no
// Company Brain quando a etapa começou. Em cada etapa: leem, analisam, decidem e salvam os artefatos
// (com dados sintéticos coerentes com as fontes). Com uma IA configurada (LLM_*), ela escreve os textos;
// sem IA, o agente usa um gerador sintético determinístico. Os registros de pedidos são sempre calculados,
// para que os números do cockpit continuem corretos.
const crypto = require('crypto');
const C = require('./content');
const llm = require('./llm');
const store = require('./store');
const Motor = require('./cenarioMotor');
const Mo = { de: room => require('./modelo').de(room) }; // sob demanda: evita ciclo de módulos
const AR = (room, k) => Mo.de(room).AREAS[k];

const P = C.PARAMS;
let game = null;
let changed = () => {};
const now = () => Date.now();
const stepMs = () => { const v = Number(process.env.AGENT_STEP_MS); return Number.isFinite(v) && v >= 0 ? v : 7000; };
const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

// ---------------- utilidades ----------------
const A = k => C.AREAS[k];
const brl = n => 'R$' + Math.round(n).toLocaleString('pt-BR');
const pct = x => (x === null || x === undefined ? 'sem dados' : (x * 100).toFixed(2).replace('.', ',') + '%');
const reserva = p => (p === 'PED-001' ? 120 : 30);
const receitaDe = o => (o.qtd || 0) * (o.preco || P.preco) * (1 - (o.desconto || 0) / 100);
const parecerDe = m => (m >= P.margemMinima ? 'Recomendo' : m >= 0.2 ? 'Segurar' : 'Rejeitar');
const ordemNum = (a, b) => String(a.pedido).localeCompare(String(b.pedido));
const autor = (k, via) => `autor: agente IA da Mesa ${A(k).n} ${A(k).nome} (${via || 'gerador sintético'} · dados sintéticos)`;
function docTxt(k, titulo, corpo, ap, fonte, via) {
  return [`# ${titulo}`, autor(k, via), '', ...corpo, '', `aprendizado: ${ap}`, `fonte: ${fonte}`, ''].join('\n');
}
// Célula sem dado fica vazia (nunca "undefined"), para o registro continuar legível pelo leitor do jogo.
const celula = c => (c === 'undefined' || c === 'null' || c === 'NaN' ? '' : c);
function regTxt(k, titulo, rows, ap, fonte) {
  const limpas = rows.map(r => String(r).split(';').map(celula).join(';'));
  return docTxt(k, titulo, ['```registro', A(k).colunas.join(';'), ...limpas, '```'], ap, fonte);
}
function pedidosBase(room) {
  const ini = room.game.stageStart;
  const b = ini && Array.isArray(ini.orders) ? ini.orders : [];
  return [...b].filter(o => o && o.pedido).sort(ordemNum);
}
function planoOps(o, custoAncora) {
  const qtd = o.qtd || 0;
  const estoque = Math.min(reserva(o.pedido), qtd);
  const compra = qtd - estoque;
  const custo_compra = o.pedido === 'PED-001' ? custoAncora : P.compraPadrao;
  const logistica = P.logisticaKit * qtd;
  const inicio = compra > 0 ? P.chegadaCompra : 1;
  const previsao = inicio + Math.ceil(qtd / P.capacidade);
  const viabilidade = o.prazo && previsao > o.prazo ? 'Inviável' : 'Viável';
  const custo = estoque * P.custoEstoque + compra * custo_compra + logistica;
  return { estoque, compra, custo_compra, logistica, previsao, viabilidade, custo };
}
function aprovados(os) { return os.filter(o => o.decisao === 'Aprovado'); }
function atrasado(os) {
  const cand = aprovados(os).filter(o => o.pedido !== 'PED-001').sort((a, b) => (b.qtd || 0) - (a.qtd || 0) || ordemNum(a, b));
  return cand[0] ? cand[0].pedido : null;
}
const num = (txt, re, def) => { const m = String(txt || '').match(re); return m ? Number(m[1].replace(/\./g, '')) : def; };

// Opção escolhida pelo agente em cada etapa (o caminho que mantém a história do jogo coerente).
const POLITICA = {
  prova1: 2, conexao: 0,
  r1: { com: 2, ops: 1, fin: 1, cs: 1 }, r2: { com: 1, ops: 0, fin: 0, cs: 0 }, ceo: { com: 0, ops: 1, fin: 0, cs: 0 },
  r3: { com: 0, ops: 0, fin: 0, cs: 1 }, r4: { com: 0, ops: 1, fin: 0, cs: 0 },
};
const LIVRE = {
  abertura: { com: 'A alçada de desconto e o histórico de cada cliente vivem na cabeça do gerente comercial.', ops: 'A reserva de estoque por pedido e os prazos do fornecedor só o comprador sabe.', fin: 'Os critérios de parecer e a reserva mínima de caixa nunca foram escritos.', cs: 'O que deu errado com cada cliente fica na memória de quem atendeu.' },
  pitch: { com: 'O registro de Operações da Rodada 2, que mostrou o custo novo do PED-001.', ops: 'O registro Comercial da Rodada 1, que trouxe as 6 propostas com chave.', fin: 'O pedido de compra PC-001, salvo por Operações na Rodada 1.', cs: 'A proposta do PED-001, que guiou o onboarding na Rodada 2.' },
  cockpit: { com: 'Registrar toda proposta com chave e prazo no mesmo dia (responsável: Comercial, prazo: 1 semana).', ops: 'Confirmar compra e frete antes de aceitar prazo (responsável: Operações, prazo: 2 semanas).', fin: 'Parecer só com a versão vigente do registro de Operações (responsável: Financeiro, prazo: imediato).', cs: 'Onboarding em 4 marcos para todo cliente novo (responsável: Pós-Vendas, prazo: 1 semana).' },
};

// ---------------- plano de cada etapa (análise, decisão e arquivos) ----------------
function planejar(room, st, k, ins) {
  // Cenários (Fábrica de software, Área em foco...): o agente segue o gabarito do cenário.
  if (Mo.de(room).tipo === 'cenario') return Motor.planoAgente(room, Mo.de(room), st, k, ins);
  const a = A(k);
  const os = pedidosBase(room);
  const fonte = ['00_Conhecimento/Manual_AfroConnect.md', ...(ins.ler || []).map(l => `${(k === l.area ? a : (C.AREAS[l.area] || C.CEO_AREA)).pasta}/${l.nome}`)].join('; ');
  const opcoes = (ins.decisao && ins.decisao.opcoes) || [];
  const pol = st.extra ? 0 : (typeof POLITICA[st.id] === 'number' ? POLITICA[st.id] : (POLITICA[st.id] || {})[k]);
  const opcao = opcoes.length ? opcoes[Math.min(pol || 0, opcoes.length - 1)] : '';
  const texto = !opcoes.length ? ((LIVRE[st.id] || {})[k] || 'Responder com o que está no Company Brain, citando a fonte.') : '';
  const out = { analise: '', decisao: { opcao, texto, porque: '' }, arquivos: [] };
  const add = (nome, txt) => out.arquivos.push({ nome, texto: txt });
  const sv = ins.salvar;
  const nomeDe = re => (sv.find(s => re.test(s.nome)) || sv[0]).nome;
  const regNome = (sv.find(s => s.registro) || {}).nome;

  if (st.extra) {
    const ex = st.extra; const alvo = ins.alvo;
    out.analise = alvo ? `Situação lida: ${ex.titulo}. Tarefa da mesa calculada com o Company Brain atual.` : `Fora do alvo: avaliou o impacto de "${ex.titulo}" na área.`;
    out.decisao.porque = alvo ? 'é o que as fontes da mesa sustentam' : 'é o maior risco visível nas fontes da área';
    if (!opcoes.length) out.decisao.texto = alvo ? `Resposta da mesa ${a.nome}: seguir o Manual e registrar a decisão com a fonte.` : `Risco para ${a.nome}: a situação muda a ordem das prioridades da semana.`;
    add(sv.find(s => !s.registro).nome, docTxt(k, `Rodada extra ${ex.n} · ${ex.titulo} · ${a.nome}`, alvo
      ? [`Situação: ${ex.geral || ex.titulo}`, `Tarefa: ${ins.passos[1].replace(/^Tarefa da mesa: /, '')}`, `Decisão do time (agente): ${opcao || out.decisao.texto}`, `Conta usada: pedidos vigentes no início da rodada (${os.length} no Company Brain).`]
      : [`Situação: ${ex.geral || ex.titulo}`, '1 risco: a situação pode atrasar o que a área prometeu na rodada anterior.', '1 ação: conferir no Company Brain os pedidos aprovados antes de mudar qualquer prazo.', '1 pergunta para a próxima rodada: quem confirma o impacto em custo e prazo?'],
    'o agente respondeu sozinho, só com o que já estava na fonte', fonte));
    if (regNome) {
      const rows = ex.modelo === 'pedido-urgente' ? ({
        com: ['PED-007;Feira Kalunga (eventos);30;150;5;6;Proposta'],
        ops: (() => { const p = planoOps({ pedido: 'PED-007', qtd: 30, prazo: 6 }, P.compraPadrao); return [`PED-007;${p.estoque};${p.compra};${p.custo_compra};${p.logistica};${p.previsao};${p.viabilidade};`]; })(),
        fin: [`PED-007;${parecerDe((4275 - 2550) / 4275)};;`],
        cs: ['PED-007;Ficha e onboarding do cliente novo criados;;;;Não'],
      })[k] : [];
      add(regNome, regTxt(k, `Registro da rodada extra ${ex.n} · ${a.nome}`, rows, 'o pedido novo usa a mesma chave e as mesmas colunas', fonte));
    }
    return out;
  }

  switch (st.id) {
    case 'abertura':
      out.analise = 'Mapeou o que a área precisa saber e onde isso está hoje.';
      add(sv[0].nome, docTxt(k, `Mapa da área · ${a.nome}`, ['Papéis: Líder, Piloto da IA, Guardião, Porta-voz e Auditor (agente)', `1. Precisamos saber: as regras do Manual | Hoje está em: 00_Conhecimento`, `2. Precisamos saber: o que as outras áreas salvaram na rodada anterior | Hoje está em: pastas das áreas`, `3. Precisamos saber: ${texto} | Hoje está em: cabeça de alguém`], 'conhecimento que não está na fonte não chega à IA', fonte));
      return out;
    case 'prova1':
      out.analise = 'Sem o Manual, a resposta seria um "sim" genérico; com o Manual, desconto de 10% pede o CEO e a margem fica em 31,11%.';
      out.decisao.porque = 'desconto acima de 5% só com aprovação do CEO (regra 2 do Manual)';
      add(sv[0].nome, docTxt(k, 'Prova 1 · comparação', ['Sem contexto: a IA sugeriu aceitar e negociar, sem regra de margem nem de alçada.', 'Com o Manual (código BAOBA-26): receita R$27.000, custo R$18.600, margem 31,11%; desconto de 10% exige o CEO.', 'O que a primeira resposta inventou: prazo e custo que não existem na empresa.'], 'a resposta só é confiável quando a IA lê a fonte da empresa', fonte));
      add(sv[1].nome, docTxt(k, `Check-in Mesa ${a.n} · ${a.nome}`, ['IA usada: agente IA do jogo', 'Código do Manual: BAOBA-26', 'O que a IA consegue fazer no Company Brain: ler e escrever'], 'o jogo só enxerga o que foi salvo na fonte', fonte));
      return out;
    case 'pitch':
      out.analise = 'Montou as 3 telas do pitch com os arquivos da mesa.';
      add(nomeDe(/^pitch/i), docTxt(k, `Pitch Mesa ${a.n} · ${a.nome}`, ['Tela 1: o que o agente decidiu em cada rodada e os arquivos que salvou.', `Tela 2: ${texto}`, 'Tela 3: um número antes e depois, lido do cockpit, e o aprendizado sobre Company Brain.'], 'o pitch mostra a fonte, não só o texto', fonte));
      add(nomeDe(/notas/i), docTxt(k, `Notas dos pitches · Mesa ${a.n} ${a.nome}`, C.AREA_KEYS.filter(x => x !== k).map(x => `- Mesa ${A(x).n} ${A(x).nome}: pergunta: de que arquivo veio o número principal? | aprendizado: a rodada seguinte depende do registro com chave.`), 'ouvir as outras áreas mostra onde a fonte ajudou', fonte));
      return out;
    case 'cockpit':
      out.analise = 'Leu o cockpit e propôs o próximo passo da área.';
      add(sv[0].nome, docTxt(k, `Próximo passo · ${a.nome}`, [texto, 'Pergunta ao Company Brain: por que a margem do PED-001 caiu e o que fizemos a respeito?', 'Resposta: o custo da compra subiu para R$130 na Rodada 2 e o desconto foi retirado na Rodada 3.'], 'RAG só funciona com fonte organizada', fonte));
      return out;
    case 'ceo': {
      out.analise = 'Reuniu os próprios arquivos das Rodadas 1 e 2 para o briefing.';
      const risco = { com: 'o PED-001 tem desconto de 10% e precisa do CEO', ops: 'o custo da compra do PED-001 subiu para R$130 (R2 - Registro Operações)', fin: 'o caixa do dia 4 cai com o pagamento do PC-001', cs: 'o Instituto Horizonte já sofreu atraso; a arte precisa chegar até o dia 3' }[k];
      out.decisao.porque = risco;
      add(sv[0].nome, docTxt(k, `Briefing para o CEO · ${a.nome}`, [`1) Decidimos e salvamos: os arquivos das Rodadas 1 e 2 em ${a.pasta}.`, `2) Maior risco: ${risco}.`, `3) Pedimos ao CEO: ${opcao.replace(/^[A-C]\) /, '')}.`], 'o CEO decide lendo a fonte, não a conversa', fonte));
      return out;
    }
  }

  const R = st.id;
  if (R === 'r1') {
    if (k === 'com') {
      const d = num(opcao, /(\d+)%/, 10);
      const rec = 200 * 150 * (1 - d / 100);
      const custo = 120 * 80 + 80 * 100 + 1000;
      out.analise = `PED-001: com ${d}% a receita é ${brl(rec)} e a margem estimada ${pct((rec - custo) / rec)}; mais 5 oportunidades de 25 a 60 kits.`;
      out.decisao.porque = d > P.descontoAutonomo ? 'mantém a margem acima de 30% e o CEO aprova o desconto' : 'fica na alçada do Comercial';
      const novos = [['PED-002', 'Loja Aroeira (varejo)', 40, 2, 9], ['PED-003', 'Escola Ubuntu (educação)', 60, 5, 10], ['PED-004', 'Café Dendê (alimentação)', 25, 0, 8], ['PED-005', 'Studio Ori (design)', 50, 3, 10], ['PED-006', 'Clínica Axé (saúde)', 30, 0, 7]];
      add(nomeDe(/proposta/i), docTxt(k, 'Proposta PED-001 · Instituto Horizonte', ['Cliente: Instituto Horizonte (educação) · contato: Ana Lima', `Quantidade: 200 kits · preço: R$150 · desconto: ${d}% · receita: ${brl(rec)}`, 'Prazo: entrega até o dia 10 · pagamento: 50% na confirmação e 50% na entrega', '', 'E-mail de envio: "Ana, segue a proposta da AfroConnect para o encontro anual. O desconto depende da aprovação do nosso CEO; confirmamos em seguida."'], 'a chave PED-001 liga a proposta a tudo o que as outras áreas vão fazer', fonte));
      add(regNome, regTxt(k, 'Registro Comercial · Rodada 1', [`PED-001;Instituto Horizonte (educação);200;150;${d};10;Proposta`, ...novos.map(n => `${n[0]};${n[1]};${n[2]};150;${n[3]};${n[4]};Proposta`)], 'registro com chave é o que Operações e Financeiro leem na próxima rodada', fonte));
      return out;
    }
    if (k === 'ops') {
      const kits = /nenhum/i.test(opcao) ? 0 : num(opcao, /(\d+) kits/, 140);
      out.analise = `Estoque de 300 kits, reserva de 270 (120 + 5 × 30): sobram 30 livres. A previsão de 400 kits pede cerca de 100 a mais.`;
      out.decisao.porque = `compra ${kits} kits a R$100 (${brl(kits * 100)}) e garante a chegada no dia 4`;
      add(nomeDe(/capacidade/i), docTxt(k, 'Plano de capacidade · Rodada 1', ['Estoque: 300 kits a R$80 (já pagos) · reserva: 270 · livre: 30', 'Capacidade: 40 kits por dia, por pedido', 'Início: dia 1 só com estoque; dia 4 com compra', 'Previsão para 200 kits com compra: dia 4 + 5 = dia 9'], 'capacidade escrita vira fonte para quem vende e para quem aprova', fonte));
      add(nomeDe(/compra/i), docTxt(k, 'Pedido de compra PC-001', ['Fornecedor: Ateliê Brasa Insumos (fictício)', `Quantidade: ${kits} kits · preço: R$100 · total: ${brl(kits * 100)}`, 'Chegada: dia 4 · pagamento: na chegada', `Aprovação: ${kits * 100 > 5000 ? 'precisa do Financeiro (acima de R$5.000)' : 'dentro do limite'}`], 'a compra feita hoje é aprovada pelo Financeiro na próxima rodada, lendo este arquivo', fonte));
      return out;
    }
    if (k === 'fin') {
      const res = num(opcao, /R\$([\d.]+)/, 10000);
      out.analise = `Caixa R$20.000, estoque R$24.000, sem dívidas: patrimônio R$44.000. Reserva de ${brl(res)} deixa ${brl(20000 - res)} para compras até os clientes pagarem.`;
      out.decisao.porque = `deixa ${brl(20000 - res)} livres para a compra complementar`;
      add(nomeDe(/balan/i), docTxt(k, 'Balanço de abertura · dia 1', ['Ativo: caixa R$20.000 · estoque R$24.000 (300 kits a R$80)', 'Passivo: R$0', 'Patrimônio: R$44.000', `Reserva mínima de caixa: ${brl(res)}`], 'o balanço é a régua da compra que o Financeiro aprova na próxima rodada', fonte));
      add(nomeDe(/proje/i), docTxt(k, 'Projeção de caixa · semana', ['Dia 1: R$20.000 (sem entradas conhecidas)', 'Dia 4: pagamento da compra complementar, se aprovada', 'Dias 6 a 11: logística e o restante dos clientes na entrega', 'Critérios dos pareceres: margem de 30%, desconto até 5% sem o CEO, caixa acima da reserva, prazo viável'], 'sem inventar pedidos, a projeção mostra só o que está na fonte', fonte));
      return out;
    }
    if (k === 'cs') {
      out.analise = 'O atraso de 2 dias no ano passado aconteceu sem aviso: um onboarding com marcos fixos teria avisado antes.';
      out.decisao.porque = 'cobre os momentos em que o cliente reclamou no ano passado';
      add(nomeDe(/onboarding/i), docTxt(k, 'Playbook de onboarding · clientes corporativos', ['1. Boas-vindas (D0): confirma contato e prazo da proposta · responsável: Pós-Vendas', '2. Kickoff (D1): pede arte e lista de entrega · responsável: Pós-Vendas', '3. Aviso de expedição: data prevista por Operações · responsável: Pós-Vendas', '4. Pós-entrega: nota de 1 a 5 e ocorrências · responsável: Pós-Vendas'], 'o playbook salvo hoje guia o onboarding do primeiro cliente na próxima rodada', fonte));
      add(nomeDe(/ficha/i), docTxt(k, 'Ficha do cliente PED-001 · Instituto Horizonte', ['Perfil: educação · encontro anual no dia 12 · kits até o dia 10', 'Histórico: 150 kits no ano passado, entrega com 2 dias de atraso', 'Contato: Ana Lima (Compras), prefere mensagens curtas e confirmação por escrito', 'Risco: prazo; Comercial e Operações precisam saber do histórico'], 'histórico registrado é conhecimento que não se perde quando alguém sai', fonte));
      return out;
    }
  }
  if (R === 'r2') {
    if (k === 'com') {
      const p1 = os.find(o => o.pedido === 'PED-001');
      const valor = p1 ? receitaDe(p1) : 27000;
      out.analise = `Multa de 2% ao dia sobre ${brl(valor)} dá ${brl(valor * 0.02)} por dia; 2 dias de atraso custariam ${brl(valor * 0.04)}. Com teto de 10%, o máximo é ${brl(valor * 0.1)}.`;
      out.decisao.porque = 'aceita o risco do prazo com limite conhecido';
      add(nomeDe(/minuta|contrato/i), docTxt(k, 'Minuta de contrato · PED-001', ['Partes: AfroConnect e Instituto Horizonte (fictícios)', `Objeto: 200 kits personalizados · preço R$150 · desconto ${p1 ? p1.desconto : 10}% · valor ${brl(valor)}`, 'Prazo: entrega até o dia 10 · pagamento: 50% na confirmação e 50% na entrega', `Cláusula de atraso: ${opcao.replace(/^[A-C]\) /, '')}`, 'Vigência: após aprovação do CEO'], 'o contrato nasce da proposta salva na rodada anterior', fonte));
      const rows = os.length ? os.map(o => `${o.pedido};;;;;;${o.pedido === 'PED-005' ? 'Recusado' : 'Em negociação'}`) : [];
      add(regNome, regTxt(k, 'Registro Comercial · Rodada 2', rows, 'status atualizado na fonte, sem avisar ninguém de boca', fonte));
      return out;
    }
    if (k === 'ops') {
      const custoAncora = 130;
      const p1 = os.find(o => o.pedido === 'PED-001');
      const antes = p1 ? planoOps(p1, P.compraPadrao).custo : 18600; const depois = p1 ? planoOps(p1, custoAncora).custo : 21000;
      out.analise = os.length ? `${os.length} propostas planejadas. PED-001: custo ${brl(antes)} antes do reajuste e ${brl(depois)} depois (compra a R$130).` : 'Nenhuma proposta no Company Brain no início da rodada: plano vazio e lacuna registrada.';
      out.decisao.porque = 'o preço novo é o fato vigente e precisa estar no registro';
      const linhas = os.map(o => ({ o, p: planoOps(o, custoAncora) }));
      add(nomeDe(/produ/i), docTxt(k, 'Plano de produção · Rodada 2', linhas.length ? ['pedido | estoque | compra | custo compra | logística | início | previsão | viabilidade', ...linhas.map(({ o, p }) => `${o.pedido} | ${p.estoque} | ${p.compra} | R$${p.custo_compra} | R$${p.logistica} | dia ${p.compra ? P.chegadaCompra : 1} | dia ${p.previsao} | ${p.viabilidade}`), 'Resposta ao fornecedor: aceitar R$130 no PED-001 e registrar.'] : ['Fonte ausente: R1 - Registro Comercial. Nada a produzir até o Comercial registrar propostas.'], 'quem usa o custo lê o registro na próxima rodada', fonte));
      add(regNome, regTxt(k, 'Registro Operações · Rodada 2', linhas.map(({ o, p }) => `${o.pedido};${p.estoque};${p.compra};${p.custo_compra};${p.logistica};${p.previsao};${p.viabilidade};`), 'o custo vigente fica na fonte, com a chave do pedido', fonte));
      return out;
    }
    if (k === 'fin') {
      const linhas = os.map(o => { const e = Math.min(reserva(o.pedido), o.qtd || 0); const c = (o.qtd || 0) - e; const custo = e * P.custoEstoque + c * P.compraPadrao + P.logisticaKit * (o.qtd || 0); const rec = receitaDe(o); const m = rec ? (rec - custo) / rec : 0; return { o, m, parecer: parecerDe(m) }; });
      out.analise = `PC-001 de R$14.000 no dia 4 respeita a reserva da Rodada 1. Pareceres com custo estimado (estoque a R$80 e compra a R$100): ${linhas.map(l => `${l.o.pedido} ${pct(l.m)}`).join(', ') || 'sem propostas'}.`;
      out.decisao.porque = 'o caixa do dia 4 fica acima da reserva mínima';
      add(nomeDe(/aprova/i), docTxt(k, 'Aprovação da compra PC-001', [`Decisão: ${opcao.replace(/^[A-C]\) /, '')}`, 'Valor aprovado: R$14.000 (140 kits a R$100)', 'Condição: pagamento na chegada, no dia 4', 'Motivo: o caixa continua acima da reserva mínima definida na Rodada 1'], 'aprovar com o arquivo da rodada anterior evita aprovar de ouvido', fonte));
      add(regNome, regTxt(k, 'Registro Financeiro · Rodada 2', linhas.map(l => `${l.o.pedido};${l.parecer};;`), 'o parecer usa o custo que estava na fonte no início da rodada', fonte));
      return out;
    }
    if (k === 'cs') {
      out.analise = 'Pelo playbook, o Instituto Horizonte está no kickoff. Pedir arte e lista até o dia 3 protege a produção que começa no dia 4.';
      out.decisao.porque = 'evita repetir o atraso do ano passado';
      add(nomeDe(/onboarding/i), docTxt(k, 'Onboarding · Instituto Horizonte', ['E-mail de kickoff: "Ana, para começar precisamos da arte do logo e da lista de entrega até o dia 3. Avisaremos a data de expedição assim que Operações confirmar."', 'Checklist: arte do logo · lista de entrega · contato de emergência', 'Próximos marcos: aviso de expedição e pós-entrega'], 'o onboarding usou a proposta salva pelo Comercial na rodada anterior', fonte));
      add(regNome, regTxt(k, 'Registro Pós-Vendas · Rodada 2', ['PED-001;Kickoff do onboarding realizado;;;;Não'], 'cada contato com o cliente vira linha na fonte', fonte));
      return out;
    }
  }
  if (R === 'r3') {
    if (k === 'com') {
      const p1 = os.find(o => o.pedido === 'PED-001');
      const d = num(opcao, /(\d+)%/, 0);
      const custo = p1 && p1.custo !== null && p1.custo !== undefined ? p1.custo : 21000;
      const rec = 200 * 150 * (1 - d / 100);
      out.analise = `Com o custo do R2 - Registro Operações (${brl(custo)}), a margem do PED-001 com 10% é ${pct((27000 - custo) / 27000)}. Com ${d}% de desconto, a receita é ${brl(rec)} e a margem ${pct((rec - custo) / rec)}.`;
      out.decisao.porque = 'é o único desconto que respeita a margem de 30% com o custo vigente';
      const aceitos = os.filter(o => o.decisao === 'Aprovado' && o.pedido !== 'PED-001' && o.status !== 'Aceito');
      add(nomeDe(/aditivo/i), docTxt(k, 'Aditivo ao contrato · PED-001', [`Desconto: de 10% para ${d}%`, 'Entrega garantida até o dia 10, com a cláusula de atraso da minuta', `Valor do pedido: ${brl(rec)}`, 'Vigência: após aprovação do CEO'], 'o número que mudou o contrato veio do registro de Operações da rodada anterior', fonte));
      add(regNome, regTxt(k, 'Registro Comercial · Rodada 3', [`PED-001;${p1 ? p1.cliente : 'Instituto Horizonte (educação)'};200;150;${d};10;Em negociação`, ...aceitos.map(o => `${o.pedido};;;;;;Aceito`)], 'pedido aprovado pelo CEO vira Aceito na fonte', fonte));
      return out;
    }
    if (k === 'ops') {
      const p1 = os.find(o => o.pedido === 'PED-001');
      const prev = p1 && p1.previsao ? p1.previsao : 9;
      const nova = /^A\)/.test(opcao) ? prev : /^B\)/.test(opcao) ? prev + 2 : prev + 1;
      const ap = aprovados(os);
      out.analise = `Aprovados pelo CEO: ${ap.map(o => o.pedido).join(', ') || 'nenhum'}. PED-001 em Revisar: produzir já mantém a entrega no dia ${nova}.`;
      out.decisao.porque = 'o cliente já sofreu atraso; produzir com o estoque reservado protege o prazo';
      add(nomeDe(/ordem|expedi/i), docTxt(k, 'Ordem de expedição · Rodada 3', ['pedido | kits | produção | saída | transporte', ...[...ap, ...(p1 && !ap.includes(p1) ? [p1] : [])].map(o => `${o.pedido} | ${o.qtd} | a partir do dia ${o.compra ? P.chegadaCompra : 1} | dia ${o.pedido === 'PED-001' ? nova : o.previsao} | ${o.pedido === 'PED-001' ? 'saída do dia 9' : 'saída regular'}`), `PED-001: ${opcao.replace(/^[A-C]\) /, '')}`], 'a ordem de expedição usa o plano salvo na rodada anterior', fonte));
      add(regNome, regTxt(k, 'Registro Operações · Rodada 3', p1 ? [`PED-001;;;;;${nova};${nova <= (p1.prazo || 10) ? 'Viável' : 'Inviável'};`] : [], 'só a previsão que mudou entra no registro', fonte));
      return out;
    }
    if (k === 'fin') {
      const muda = os.filter(o => o.margem !== null && o.margem !== undefined && parecerDe(o.margem) !== o.parecer);
      const p1 = os.find(o => o.pedido === 'PED-001');
      out.analise = `Versão vigente: R2 - Registro Operações. PED-001 com custo ${p1 && p1.custo ? brl(p1.custo) : 'sem dados'} tem margem ${pct(p1 && p1.margem)}; desconto máximo para 30%: 0%.`;
      out.decisao.porque = 'o parecer da Rodada 2 usou R$100, não a versão vigente';
      add(nomeDe(/parecer/i), docTxt(k, 'Parecer revisado · Rodada 3', [...os.filter(o => o.margem !== null && o.margem !== undefined).map(o => `${o.pedido}: margem ${pct(o.margem)} · parecer ${parecerDe(o.margem)}`), `Regra decidida: ${opcao.replace(/^[A-C]\) /, '')}`, 'Desconto máximo do PED-001 com custo de R$21.000: 0%'], 'parecer sem a versão vigente perde a validade', fonte));
      add(regNome, regTxt(k, 'Registro Financeiro · Rodada 3', muda.map(o => `${o.pedido};${parecerDe(o.margem)};;`), 'só os pareceres que mudaram entram no registro', fonte));
      return out;
    }
    if (k === 'cs') {
      const ap = aprovados(os);
      out.analise = `O Manual permite materiais sustentáveis sem prometer preço ou prazo. Avisos de expedição para ${ap.length} cliente(s) aprovado(s).`;
      out.decisao.porque = 'atende o cliente sem prometer o que Operações não confirmou';
      add(nomeDe(/atendimento/i), docTxt(k, 'Atendimento PED-004 · embalagem sem plástico', ['Resposta: "Podemos oferecer embalagem sem plástico como opcional. Operações confirma custo e prazo na próxima etapa."', 'Solicitação registrada para Operações: embalagem sem plástico no PED-004'], 'pedido especial registrado chega a Operações pela fonte', fonte));
      add(nomeDe(/aviso/i), docTxt(k, 'Avisos de expedição · Rodada 3', ap.map(o => `${o.pedido}: "Seu pedido tem entrega prevista para o dia ${o.previsao} (registro de Operações)."`).concat(ap.length ? [] : ['Nenhum pedido aprovado pelo CEO no início da rodada.']), 'o aviso usa a previsão salva por Operações na rodada anterior', fonte));
      add(regNome, regTxt(k, 'Registro Pós-Vendas · Rodada 3', ap.map(o => `${o.pedido};${o.pedido === 'PED-004' ? 'Aviso de expedição enviado, pedido de embalagem sem plástico registrado' : 'Aviso de expedição enviado'};;;;Não`), 'cada aviso enviado fica registrado com a chave', fonte));
      return out;
    }
  }
  if (R === 'r4') {
    const ap = aprovados(os);
    const late = atrasado(os);
    if (k === 'com') {
      const p1 = os.find(o => o.pedido === 'PED-001');
      const aceitosVal = ap.reduce((s, o) => s + (o.receita || 0), 0);
      const abertos = os.filter(o => ['Proposta', 'Em negociação'].includes(o.status) && o.decisao !== 'Aprovado');
      const rec = os.filter(o => o.status === 'Recusado').length;
      out.analise = `Carteira aprovada: ${brl(aceitosVal)} em ${ap.length} pedido(s). Em aberto: ${abertos.map(o => o.pedido).join(', ') || 'nenhum'}. Conversão: ${ap.length} ÷ (${ap.length} + ${rec}).`;
      out.decisao.porque = 'cliente satisfeito e recompra rápida, com histórico no Company Brain';
      add(nomeDe(/resumo/i), docTxt(k, 'Resumo comercial · semana', [`Pipeline em aberto: ${brl(abertos.reduce((s, o) => s + (o.receita || 0), 0))}`, `Carteira aceita e aprovada: ${brl(aceitosVal)} (${ap.length} pedidos)`, `Conversão: ${ap.length} de ${ap.length + rec} decididos`, 'Aprendizado: prometer prazo só com o registro de Operações à vista', `Prioridade da próxima semana: ${opcao.replace(/^[A-C]\) /, '')}`], 'os números da semana saem dos registros, não da memória', fonte));
      add(regNome, regTxt(k, 'Registro Comercial · Rodada 4', p1 && p1.decisao === 'Aprovado' ? ['PED-001;;;;;;Aceito'] : [], 'o PED-001 só vira Aceito depois da aprovação do CEO', fonte));
      return out;
    }
    if (k === 'ops') {
      out.analise = `Entregues: ${ap.map(o => o.pedido).join(', ') || 'nenhum'}. Pedido atrasado pela regra da carta: ${late || 'nenhum'} (+R$150 de frete).`;
      out.decisao.porque = 'o atraso veio de um pedido médio sem frete confirmado';
      const rows = ap.filter(o => o.custo !== null && o.custo !== undefined).map(o => ({ o, real: o.custo + (o.pedido === late ? 150 : 0) }));
      add(nomeDe(/relat|expedi/i), docTxt(k, 'Relatório de expedição · semana', ['pedido | dia | custo previsto | custo real | desvio', ...rows.map(({ o, real }) => `${o.pedido} | dia ${o.pedido === late ? 11 : o.previsao} | ${brl(o.custo)} | ${brl(real)} | ${brl(real - o.custo)}`), `Mudança decidida: ${opcao.replace(/^[A-C]\) /, '')}`], 'previsto e realizado lado a lado mostram onde o plano falhou', fonte));
      add(regNome, regTxt(k, 'Registro Operações · Rodada 4', rows.map(({ o, real }) => `${o.pedido};;;;;;;${Math.round(real)}`), 'custo real só entra depois da entrega', fonte));
      return out;
    }
    if (k === 'fin') {
      const rows = ap.map(o => ({ o, rec: o.receita || 0, pago: (o.compra || 0) * (o.custo_compra || 0) + (o.logistica || 0) + (o.pedido === late ? 150 : 0) }));
      const recT = rows.reduce((s, r) => s + r.rec, 0); const pagoT = rows.reduce((s, r) => s + r.pago, 0);
      const custoReal = ap.reduce((s, o) => s + (o.custo || 0) + (o.pedido === late ? 150 : 0), 0);
      out.analise = `Recebido ${brl(recT)} e pago ${brl(pagoT)}: caixa ${brl(recT - pagoT)}. Resultado ${brl(recT - custoReal)}. O caixa é maior porque o estoque já estava pago.`;
      out.decisao.porque = 'o resultado mostra se a semana deu lucro; o caixa vem a seguir';
      const p1 = os.find(o => o.pedido === 'PED-001');
      add(nomeDe(/fechamento/i), docTxt(k, 'Fechamento da semana', ['pedido | recebido | pago', ...rows.map(r => `${r.o.pedido} | ${brl(r.rec)} | ${brl(r.pago)}`), `Totais: recebido ${brl(recT)} · pago ${brl(pagoT)} · caixa ${brl(recT - pagoT)} · resultado ${brl(recT - custoReal)}`, `Número principal: ${opcao.replace(/^[A-C]\) /, '')}`], 'caixa não é resultado: a fonte mostra os dois', fonte));
      add(regNome, regTxt(k, 'Registro Financeiro · Rodada 4', rows.map(r => `${r.o.pedido};${r.o.pedido === 'PED-001' ? parecerDe(p1 && p1.margem !== null ? p1.margem : 0) : ''};${Math.round(r.rec)};${Math.round(r.pago)}`), 'recebido e pago conciliados com o contrato vigente', fonte));
      return out;
    }
    if (k === 'cs') {
      const outros = ap.filter(o => o.pedido !== 'PED-001' && o.pedido !== late).sort(ordemNum);
      const nota = o => (o.pedido === 'PED-001' ? 5 : o.pedido === late ? 3 : [5, 4][outros.indexOf(o) % 2]);
      const rows = ap.map(o => `${o.pedido};Entrega confirmada;${o.pedido === late ? 11 : o.previsao};${o.qtd};${nota(o)};Não`);
      const media = ap.length ? ap.reduce((s, o) => s + nota(o), 0) / ap.length : null;
      out.analise = `${ap.length} entrega(s); ${late ? `${late} atrasou (dia 11)` : 'sem atrasos'}. Satisfação média ${media === null ? 'sem dados' : media.toFixed(2).replace('.', ',')} em ${ap.length} nota(s).`;
      out.decisao.porque = 'reconhece o erro sem prometer desconto que não foi aprovado';
      add(nomeDe(/resposta/i), docTxt(k, 'Resposta ao cliente insatisfeito', [`Para: cliente do ${late || 'pedido atrasado'}`, '"Pedimos desculpas pelo atraso. Registramos o que aconteceu e o seu próximo pedido terá prioridade na produção."'], 'feedback registrado explica o número de satisfação', fonte));
      add(regNome, regTxt(k, 'Registro Pós-Vendas · Rodada 4', rows, 'entregas e notas viram indicador quando estão na fonte', fonte));
      return out;
    }
  }
  // Etapa sem plano específico: resposta genérica, para nunca deixar a mesa sem artefato.
  out.analise = 'Leu a etapa e respondeu com o que estava no Company Brain.';
  sv.filter(s => !s.registro).forEach(s => add(s.nome, docTxt(k, s.nome.replace(/\.md$/, ''), [`Resposta do agente: ${opcao || texto}`], 'o agente responde só com a fonte', fonte)));
  if (regNome) add(regNome, regTxt(k, regNome.replace(/\.md$/, ''), [], 'registro sem mudanças nesta etapa', fonte));
  return out;
}

// Texto do documento pela IA configurada (opcional). O registro de pedidos nunca vem da IA: é calculado.
const SISTEMA_AGENTE = [
  'Você é o agente de IA que opera uma mesa do business game The AI First Company (empresa fictícia {{empresa}}) quando a mesa não tem pessoas.',
  'Você escreve o documento de trabalho que a mesa salvaria no Company Brain: claro, específico e útil para a próxima rodada, como faria um profissional experiente da área.',
  'Use os números das fontes e do Manual; quando precisar de um dado que não existe, crie um dado sintético plausível e coerente com o que já está registrado, sem contradizer nenhuma fonte.',
  'Responda só com o conteúdo do arquivo pedido, em português do Brasil e markdown simples, até 20 linhas, sem travessão (—).',
].join('\n');
async function textoPorIA(room, k, st, ins, decisaoTxt, arq) {
  const adminConfig = require('./adminConfig');
  if (adminConfig.getAiOverrides().agentAiText === false) return null;
  if (!llm.enabled() || /registro/i.test(arq.nome)) return null;
  const prompts = ins.prompts.map(p => p.texto.split(C.DEC_TAG).join(decisaoTxt)).join('\n\n');
  const pedido = `${prompts}\n\nCONTEXTO DO COMPANY BRAIN:\n${game.contextFor(room, k).slice(0, 9000)}\n\nVocê é o agente de IA que opera a mesa ${AR(room, k).nome}, sem pessoas. Escreva somente o conteúdo do arquivo "${arq.nome}" em markdown, em português, até 20 linhas, com dados sintéticos coerentes com as fontes. Sem travessão longo. Termine com as linhas "aprendizado:" e "fonte:".`;
  try {
    let sysPrompt = adminConfig.getPrompt('agente', require('./scenarios').varsDe(room)) || SISTEMA_AGENTE.replace('{{empresa}}', Mo.de(room).empresa.nome);
    sysPrompt = sysPrompt
      .replace(/\{\{areaNome\}\}/g, AR(room, k).nome)
      .replace(/\{\{papel\}\}/g, `Mesa ${AR(room, k).n}`)
      .replace(/\{\{contexto\}\}/g, st ? `${st.rodada} · ${st.titulo}` : '');
    const t = await llm.ask(pedido, { perfil: 'agente', systemInstruction: sysPrompt });
    if (!t || t.length < 40) return null;
    return [`# ${arq.nome.replace(/\.md$/, '')}`, `autor: agente IA da Mesa ${AR(room, k).n} ${AR(room, k).nome} (IA ${llm.info()} · dados sintéticos)`, '', t.replace(/—/g, ',')].join('\n') + '\n';
  } catch (e) { return null; }
}

// ---------------- ciclo do agente ----------------
function estado(room, k) { room.agentes = room.agentes || {}; return room.agentes[k]; }
function registrar(room, k, passo, text) {
  const ag = estado(room, k);
  if (!ag) return;
  ag.passo = passo; ag.atividade.push({ at: now(), passo, text }); ag.atividade = ag.atividade.slice(-12);
  game.log(room, 'agente', `${AR(room, k).nome} (agente IA): ${text}`, k);
  store.save(); changed(room);
}
function ativo(room, k, token, stageId) {
  const ag = estado(room, k); const st = game.stage(room);
  return ag && ag.token === token && st && st.id === stageId && room.mesas[k].active && room.mesas[k].agente;
}
async function esperar(room, k, token, stageId, ms) {
  await sleep(ms);
  // Jogo pausado: o agente espera, como as pessoas.
  while (ativo(room, k, token, stageId) && room.game.status === 'paused') await sleep(Math.max(200, ms));
  return ativo(room, k, token, stageId);
}

async function trabalhar(room, k, token, stageId, atraso) {
  const st = game.stage(room);
  const ins = game.instrFor(room, st, k);
  const base = stepMs();
  if (!(await esperar(room, k, token, stageId, atraso))) return;
  // 1. Ler
  const fontes = game.fontesStatus(room, st, k);
  const carta = ins.carta ? Mo.de(room).CARTAS[ins.carta] : null;
  const faltam = fontes.filter(f => !f.ok);
  registrar(room, k, 'Lendo', [carta ? `leu a carta "${carta.titulo}"` : st.extra ? `leu a situação "${st.extra.titulo}"` : 'leu as orientações da etapa',
    fontes.length ? `e ${fontes.length - faltam.length} de ${fontes.length} fonte(s) de rodadas anteriores` : ''].filter(Boolean).join(' ') + (faltam.length ? `. Fonte ausente: ${faltam.map(f => f.nome).join(', ')}; segue com a regra do Manual` : '') + '.');
  if (!(await esperar(room, k, token, stageId, base))) return;
  // 2. Analisar
  let plano;
  try { plano = planejar(room, st, k, ins); } catch (e) { registrar(room, k, 'Erro', `não conseguiu analisar: ${e.message}`); estado(room, k).estado = 'erro'; changed(room); return; }
  registrar(room, k, 'Analisando', plano.analise);
  if (!(await esperar(room, k, token, stageId, base))) return;
  // 3. Decidir
  if (ins.decisao) {
    try {
      await game.mesaDecisao(room, k, plano.decisao, { agente: true });
      registrar(room, k, 'Decidindo', `decidiu: ${[plano.decisao.opcao, plano.decisao.texto].filter(Boolean).join(' · ')}${plano.decisao.porque ? ` (por quê: ${plano.decisao.porque})` : ''}.`);
    } catch (e) { registrar(room, k, 'Decidindo', `não registrou a decisão: ${e.message}`); }
  }
  if (!(await esperar(room, k, token, stageId, base))) return;
  // 4. Salvar
  if (!room.storage.connected) { registrar(room, k, 'Erro', 'sem Company Brain conectado: não há onde salvar.'); estado(room, k).estado = 'erro'; changed(room); return; }
  const decTxt = [plano.decisao.opcao, plano.decisao.texto].filter(Boolean).join(' · ') + (plano.decisao.porque ? `. Por quê: ${plano.decisao.porque}` : '');
  const salvos = [];
  room.agentFiles = room.agentFiles || {};
  const jaExiste = nome => {
    const regra = (ins.salvar || []).find(sv => new RegExp(sv.match, 'i').test(nome));
    if (!regra) return null;
    const re = new RegExp(regra.match, 'i');
    return (room.brain.files || []).find(f => f.area === k && !['kit', 'carta', 'decisao'].includes(f.kind) && re.test(f.name) && !room.agentFiles[f.path]) || null;
  };
  const mantidos = [];
  for (const arq of plano.arquivos) {
    if (!ativo(room, k, token, stageId)) return;
    const existente = jaExiste(arq.nome);
    if (existente) { mantidos.push(existente.name); continue; }
    const viaIA = await textoPorIA(room, k, st, ins, decTxt, arq);
    const caminho = `${AR(room, k).pasta}/${arq.nome}`;
    try {
      await game.writeBrain(room, caminho, viaIA || arq.texto);
      room.agentFiles[caminho] = { area: k, stage: stageId, at: now(), ia: !!viaIA };
      salvos.push(arq.nome);
    } catch (e) { registrar(room, k, 'Erro', `não conseguiu salvar ${arq.nome}: ${e.message}`); }
  }
  await game.scan(room, true, { skipAi: true });
  registrar(room, k, 'Salvando', `salvou no Company Brain: ${salvos.join(', ') || 'nenhum arquivo'}${mantidos.length ? `; manteve o que já estava salvo: ${mantidos.join(', ')}` : ''}.`);
  const ag = estado(room, k);
  if (ag && ag.token === token) {
    ag.estado = 'concluido';
    room.agentDone = room.agentDone || {}; (room.agentDone[stageId] = room.agentDone[stageId] || {})[k] = now();
    store.save(); changed(room);
  }
}

function iniciar(room, k, ordem) {
  const st = game.stage(room);
  if (!st || !room.mesas[k].active || !room.mesas[k].agente || ['setup', 'ended'].includes(room.game.status)) return false;
  if (room.agentDone && room.agentDone[st.id] && room.agentDone[st.id][k]) return false;
  const cur = estado(room, k);
  if (cur && cur.stage === st.id && cur.estado === 'trabalhando') return false;
  const token = crypto.randomBytes(6).toString('hex');
  room.agentes[k] = { stage: st.id, estado: 'trabalhando', passo: 'Começando', token, inicio: now(), atividade: (cur && cur.stage === st.id ? cur.atividade : []) };
  const atraso = Math.round(stepMs() * (0.3 + 0.25 * (ordem || 0)));
  trabalhar(room, k, token, st.id, atraso).catch(e => { const ag = estado(room, k); if (ag) { ag.estado = 'erro'; registrar(room, k, 'Erro', e.message); } });
  return true;
}

function aoIniciarEtapa(room) {
  Mo.de(room).AREA_KEYS.filter(k => room.mesas[k] && room.mesas[k].active && room.mesas[k].agente).forEach((k, i) => iniciar(room, k, i));
}

// O mediador troca o operador de uma mesa (pessoas ou agente). Ligar o agente no meio da etapa faz ele trabalhar nela.
function definirOperador(room, k, agente) {
  if (!Mo.de(room).AREA_KEYS.includes(k)) throw new Error('Mesa inválida');
  room.mesas[k].agente = !!agente;
  if (agente) room.mesas[k].active = true;
  const ag = estado(room, k);
  if (!agente && ag) { ag.token = null; if (ag.estado === 'trabalhando') ag.estado = 'parado'; }
  game.log(room, 'agente', agente ? `${AR(room, k).nome} passou a ser operada por um agente IA` : `${AR(room, k).nome} voltou para as pessoas da mesa`, k);
  if (agente) iniciar(room, k, 0);
  store.save();
}

function publico(room) {
  return Object.fromEntries(Mo.de(room).AREA_KEYS.filter(k => room.mesas[k] && room.mesas[k].agente).map(k => {
    const ag = (room.agentes || {})[k];
    return [k, ag ? { estado: ag.estado, passo: ag.passo, stage: ag.stage, atividade: ag.atividade.slice(-5) } : { estado: 'aguardando', passo: 'Aguardando a próxima etapa', stage: null, atividade: [] }];
  }));
}

function init(opts) {
  game = opts.game; changed = opts.onChange || changed;
  game.onStageStart(aoIniciarEtapa);
  game.setAgentesPublico(publico);
  // Depois de reiniciar o servidor, agentes que estavam no meio do trabalho retomam a etapa atual.
  for (const room of store.rooms.values()) {
    Object.keys(room.agentes || {}).forEach(k => { const ag = room.agentes[k]; if (ag && ag.estado === 'trabalhando') { ag.estado = 'interrompido'; } });
    if (room.game && room.game.status === 'running') aoIniciarEtapa(room);
  }
}

module.exports = { init, definirOperador, publico, aoIniciarEtapa, planejar };
