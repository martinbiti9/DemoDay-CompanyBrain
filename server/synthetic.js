// Geração de dados sintéticos contextualizados (AfroConnect) para mesas desmarcadas ou sem aparelho conectado.
// Respeita os pedidos reais já existentes no Company Brain, as decisões do CEO e as regras do Manual (BAOBA-26).

const C = require('./content');

const CANONICAL_PORTFOLIO = [
  { pedido: 'PED-001', cliente: 'Instituto Horizonte (educação)', qtd: 200, preco: 150, desconto: 10, prazo: 10 },
  { pedido: 'PED-002', cliente: 'Loja Aroeira (varejo)', qtd: 40, preco: 150, desconto: 2, prazo: 9 },
  { pedido: 'PED-003', cliente: 'Escola Ubuntu (educação)', qtd: 60, preco: 150, desconto: 5, prazo: 10 },
  { pedido: 'PED-004', cliente: 'Café Dendê (alimentos)', qtd: 25, preco: 150, desconto: 0, prazo: 8 },
  { pedido: 'PED-005', cliente: 'Studio Ori (serviços)', qtd: 50, preco: 150, desconto: 3, prazo: 10 },
  { pedido: 'PED-006', cliente: 'Clínica Axé (saúde)', qtd: 30, preco: 150, desconto: 0, prazo: 7 },
];

// Mesa operada por agente de IA também gera dados sintéticos, mas pelo agente (com passos visíveis no telão).
function isSyntheticMesa(room, areaKey) {
  const m = room && room.mesas && room.mesas[areaKey];
  if (!m) return false;
  if (m.active && m.agente) return true;
  const online = (room._presence && room._presence[areaKey]) || 0;
  return !m.active || online <= 0;
}

function syntheticReason(room, areaKey) {
  const m = room && room.mesas && room.mesas[areaKey];
  if (!m) return null;
  if (m.active && m.agente) return 'agente';
  if (!m.active) return 'desmarcada';
  const online = (room._presence && room._presence[areaKey]) || 0;
  if (online <= 0) return 'sem_aparelho';
  return null;
}

function currentOrders(room) {
  const existing = (room && room.derived && Array.isArray(room.derived.orders) && room.derived.orders.length)
    ? room.derived.orders
    : [];
  if (existing.length) return existing;
  return CANONICAL_PORTFOLIO.map(o => ({ ...o, status: 'Proposta' }));
}

function fmtMoney(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return 'N/D';
  return `R$ ${Math.round(Number(v)).toLocaleString('pt-BR')}`;
}

function calcOrderPlan(o, idx, unitBuyCost) {
  const qtd = Number(o.qtd) || 0;
  let estoque = 0;
  let compra = 0;
  if (o.pedido === 'PED-001' || (idx === 0 && qtd >= 120)) {
    estoque = Math.min(120, qtd);
    compra = Math.max(0, qtd - estoque);
  } else if (o.pedido === 'PED-002') {
    estoque = Math.min(30, qtd);
    compra = Math.max(0, qtd - estoque);
  } else if (o.pedido === 'PED-003') {
    estoque = Math.min(30, qtd);
    compra = Math.max(0, qtd - estoque);
  } else if (o.pedido === 'PED-004' || o.pedido === 'PED-006') {
    estoque = qtd;
    compra = 0;
  } else {
    estoque = Math.min(30, qtd);
    compra = Math.max(0, qtd - estoque);
  }
  const logistica = qtd * C.PARAMS.logisticaKit;
  const custoPrevisto = estoque * C.PARAMS.custoEstoque + compra * unitBuyCost + logistica;
  const previsao = compra > 0 ? Math.min(Number(o.prazo) || 9, o.pedido === 'PED-001' ? 9 : 6) : Math.min(Number(o.prazo) || 4, 2);
  return { estoque, compra, custo_compra: unitBuyCost, logistica, previsao, viabilidade: 'Viável', custoPrevisto };
}

function registroBlock(areaKey, rows, extraLines = []) {
  const header = C.AREAS[areaKey].colunas.join(';');
  return [
    '```registro',
    header,
    ...rows,
    '```',
    ...extraLines,
  ].join('\n');
}

function docHeader(room, areaKey, title, stage) {
  const a = C.AREAS[areaKey];
  const reason = syntheticReason(room, areaKey) === 'desmarcada'
    ? 'mesa desmarcada na preparação'
    : 'mesa sem aparelho conectado';
  return [
    `# ${title}`,
    `> Empresa: AfroConnect (${room.name || 'Sessão Company Brain'}) · Mesa ${a.n} (${a.nome}) · Etapa: ${stage.rodada} (${stage.titulo}) · Modo sintético (${reason})`,
    '',
  ].join('\n');
}

function buildAbertura(room, areaKey, stage) {
  const a = C.AREAS[areaKey];
  const mapItems = {
    com: [
      ['Tabela de preços e alçada de desconto (até 5% autônomo)', 'Conhecimento', 'Manual_AfroConnect.md', 'Prometer desconto fora da alçada sem aprovação do CEO', 'Consultar 00_Conhecimento/Manual_AfroConnect.md antes de toda proposta'],
      ['Propostas abertas com chave única de pedido (PED-001..)', 'Dado', 'E-mails e planilhas dispersas', 'Operações e Financeiro trabalharem com versões diferentes do pedido', 'Publicar R1..R4 - Registro Comercial.md em 01_Comercial'],
      ['Condições negociadas com o cliente âncora (Instituto Horizonte)', 'Informação', 'Conversas individuais do vendedor', 'Perder histórico de prazo, multa e aprovação executiva', 'Registrar proposta, minuta e aditivo vinculados ao PED-001'],
    ],
    ops: [
      ['Estoque inicial (120 kits a R$80) e capacidade de 40 kits/dia', 'Dado', 'Planilha local de suprimentos', 'Prometer prazos impossíveis ou estourar capacidade', 'Manter R1 - Plano de capacidade.md e registros de produção em 02_Operacoes'],
      ['Preço vigente do fornecedor (R$100 padrão; risco de reajuste)', 'Informação', 'Cotações em e-mail do fornecedor', 'Financeiro aprovar pedido usando custo defasado', 'Atualizar custo_compra imediatamente no registro de Operações'],
      ['Lead time de 4 dias para compra complementar + logística R$5/kit', 'Conhecimento', 'Experiência tácita da gerência', 'Falhas de expedição e atraso na entrega ao cliente', 'Documentar regras operacionais e ordens de expedição no Second Brain'],
    ],
    fin: [
      ['Regra de margem mínima de 30% sobre receita líquida', 'Conhecimento', 'Manual_AfroConnect.md', 'Aprovar pedidos deficitários ou fora da política da empresa', 'Auditar cada pedido com receita e custo consolidados no Company Brain'],
      ['Separação entre previsão, receita realizada e caixa líquido', 'Conhecimento', 'Critério interno da controladoria', 'Confundir dinheiro em caixa com lucro da operação', 'Publicar balanço, projeção de caixa e fechamento em 03_Financeiro'],
      ['Histórico de pareceres vinculados à versão vigente de custos', 'Informação', 'Mensagens soltas entre áreas', 'Manter parecer antigo após reajuste de fornecedor', 'Versionar pareceres citando o arquivo exato de Operações'],
    ],
    cs: [
      ['Regra de não prometer prazo ou condição sem aprovação do CEO', 'Conhecimento', 'Manual_AfroConnect.md', 'Criar compromisso comercial inválido com o cliente', 'Conferir 05_Diretoria antes de enviar confirmações ao cliente'],
      ['Marcos de onboarding, arte, entrega e pós-venda por PED-XXX', 'Informação', 'Mensagens e e-mails de atendimento', 'Perder prazos de arte/expedição e gerar reclamações', 'Atualizar fichas, avisos e R2..R4 - Registro Pós-Vendas.md em 04_PosVendas'],
      ['Indicadores de pontualidade, notas (1 a 5) e ocorrências', 'Dado', 'Pesquisas dispersas pós-entrega', 'Diretoria não enxergar impacto real de atrasos na satisfação', 'Consolidar entregas e notas no registro estruturado da área'],
    ],
  };
  const rows = (mapItems[areaKey] || mapItems.com)
    .map((it, idx) => `| ${idx + 1} | ${it[0]} | ${it[1]} | ${it[2]} | ${it[3]} | ${it[4]} |`)
    .join('\n');
  return [{
    name: '00 - Mapa da área.md',
    content: [
      docHeader(room, areaKey, `Mapa da área · ${a.nome}`, stage),
      `area: ${a.nome}`,
      `pasta: ${a.pasta}`,
      'etapa: Abertura (O que é um Company Brain)',
      `papeis: Modo sintético automatizado (${a.cargo})`,
      '',
      '## Conhecimentos mapeados para o Second Brain',
      '| # | O que a área precisa saber | Camada (Dado / Informação / Conhecimento) | Onde vive hoje | Risco se ficar fora do Brain | Como estruturar no Company Brain |',
      '|---|---|---|---|---|---|',
      rows,
      '',
      '## Conhecimento que hoje vive só na cabeça',
      `- Critérios práticos da área de ${a.nome} para validar dependências com as demais áreas antes de assumir compromissos.`,
      '',
      `aprendizado: Estruturar dados, informações e conhecimentos de ${a.nome} na fonte única elimina retrabalho entre áreas.`,
      `fonte: 00_Conhecimento/Manual_AfroConnect.md · contexto sintético Mesa ${a.n}`,
    ].join('\n') + '\n',
  }];
}

function buildProva1(room, areaKey, stage) {
  const a = C.AREAS[areaKey];
  const visao = {
    com: 'Desconto autônomo máximo do Comercial é 5%. Para 200 kits (R$150), o desconto de 10% gera receita de R$27.000 e margem de 31,11%, mas exige aprovação formal do CEO.',
    ops: 'Saem 120 kits do estoque (R$9.600) + 80 kits comprados a R$100 (R$8.000) + logística R$1.000 = custo total R$18.600. Produção de 200 kits com 40/dia + chegada no dia 4 conclui no dia 9.',
    fin: 'Receita líquida: 200 × R$150 × 0,90 = R$27.000. Custo total: R$18.600. Margem = (27.000 - 18.600) / 27.000 = 31,11% (acima de 30%), exigindo validação do CEO pela alçada de desconto.',
    cs: 'O Pós-Vendas pode agradecer o interesse e confirmar que a proposta está em validação interna, mas não pode confirmar entrega nem desconto de 10% antes da aprovação do CEO no Company Brain.',
  };
  return [{
    name: '00 - Prova 1.md',
    content: [
      docHeader(room, areaKey, `Prova 1 · IA sem contexto x IA com Company Brain (${a.nome})`, stage),
      '## 1. Auditoria da IA sem contexto',
      '- Sem o Manual_AfroConnect.md, a IA chuta política de desconto e ignora estoque inicial (120 kits), compra complementar (R$100/kit), logística (R$5/kit) e alçada do CEO (desconto > 5%).',
      '',
      `## 2. Visão de ${a.nome} com o Manual (${C.CODE})`,
      `- ${visao[areaKey]}`,
      '- Decisão recomendada: C) Aceitar só com aprovação do CEO.',
      '',
      `aprendizado: Ancorar a IA de ${a.nome} no Manual (${C.CODE}) substitui chutes por contas verificáveis e respeito à governança.`,
      'fonte: 00_Conhecimento/Manual_AfroConnect.md',
    ].join('\n') + '\n',
  }];
}

function buildCheckin(room, areaKey, stage) {
  const a = C.AREAS[areaKey];
  return [{
    name: `00 - Check-in Mesa ${a.n}.md`,
    content: [
      `# Check-in Mesa ${a.n} · ${a.nome}`,
      `IA usada: ${a.ia} (Modo sintético AfroConnect)`,
      `Código do Manual: ${C.CODE}`,
      `Papéis: Operação sintética automatizada da área ${a.nome}`,
      'O que a IA consegue fazer no Company Brain: lê e escreve direto no repositório',
      `aprendizado: Quando ${a.nome} grava na fonte única com padrão claro, todas as demais mesas passam a operar sobre os mesmos fatos.`,
      'fonte: 00_Conhecimento/Manual_AfroConnect.md',
    ].join('\n') + '\n',
  }];
}

function buildR1(room, areaKey, stage) {
  if (areaKey === 'com') {
    const rows = CANONICAL_PORTFOLIO.map(o => `${o.pedido};${o.cliente};${o.qtd};${o.preco};${o.desconto};${o.prazo};Proposta`);
    return [
      {
        name: 'R1 - Proposta PED-001.md',
        content: [
          docHeader(room, areaKey, 'R1 · Proposta Comercial PED-001 (Instituto Horizonte)', stage),
          '- Cliente: Instituto Horizonte (educação)',
          '- Volume: 200 kits corporativos a R$150/kit',
          '- Desconto solicitado: 10% (condicionado à aprovação formal do CEO pela alçada acima de 5%)',
          '- Receita líquida prevista: R$ 27.000 · Prazo solicitado: dia 10',
          '- Carteira complementar mapeada na rodada: PED-002 a PED-006 (total de 6 oportunidades em proposta).',
          '',
          'aprendizado: Padronizar propostas com chave única (PED-001 a PED-006) permite que todas as áreas trabalhem sincronizadas na rodada seguinte.',
          'fonte: 00_Conhecimento/Manual_AfroConnect.md, 01_Comercial/Caixa de entrada/Carta R1 - Um cliente grande na porta.md',
        ].join('\n') + '\n',
      },
      {
        name: 'R1 - Registro Comercial.md',
        content: [
          docHeader(room, areaKey, 'Registro | Comercial | R1', stage),
          registroBlock('com', rows, [
            '',
            'aprendizado: A chave única de pedido liga a demanda comercial ao planejamento de estoque, margem e pós-venda.',
            'fonte: 00_Conhecimento/Manual_AfroConnect.md, Carta R1',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'ops') {
    return [
      {
        name: 'R1 - Plano de capacidade.md',
        content: [
          docHeader(room, areaKey, 'R1 · Plano de Capacidade e Estoque', stage),
          '- Estoque inicial disponível: 120 kits a R$80/kit (R$ 9.600).',
          '- Capacidade diária de produção/montagem: 40 kits/dia (400 kits em 10 dias úteis).',
          '- Logística padrão: R$5/kit.',
          '- Estratégia definida: comprar antecipadamente 140 kits complementares para cobrir o cliente âncora e manter folga para pedidos médios sem atrasar o dia 4.',
          '',
          'aprendizado: Planejar capacidade e estoque antes da confirmação final reduz o risco de ruptura na semana.',
          'fonte: 00_Conhecimento/Manual_AfroConnect.md, Carta R1 Operações',
        ].join('\n') + '\n',
      },
      {
        name: 'R1 - Pedido de compra PC-001.md',
        content: [
          docHeader(room, areaKey, 'R1 · Pedido de Compra PC-001', stage),
          '- Fornecedor: Ateliê Brasa Insumos',
          '- Quantidade solicitada: 140 kits complementares',
          '- Custo unitário previsto no Manual: R$100/kit (total estimado R$ 14.000)',
          '- Chegada prevista: dia 4 · Aguardando aprovação financeira na Rodada 2.',
          '',
          'aprendizado: Formalizar o pedido de compra PC-001 no Company Brain dá visibilidade imediata ao Financeiro na rodada seguinte.',
          'fonte: 00_Conhecimento/Manual_AfroConnect.md, R1 - Plano de capacidade.md',
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'fin') {
    return [
      {
        name: 'R1 - Balanço de abertura.md',
        content: [
          docHeader(room, areaKey, 'R1 · Balanço de Abertura AfroConnect', stage),
          '- Caixa inicial em conta: R$ 25.000',
          '- Estoque inicial: 120 kits × R$80 = R$ 9.600',
          '- Margem mínima obrigatória: 30% sobre receita líquida',
          '- Reserva mínima de caixa definida para a semana: R$ 10.000 (equilíbrio entre compra de insumos e liquidez).',
          '',
          'aprendizado: Separar reserva mínima de caixa de margem operacional evita decisões que comprometam a liquidez da semana.',
          'fonte: 00_Conhecimento/Manual_AfroConnect.md, Carta R1 Financeiro',
        ].join('\n') + '\n',
      },
      {
        name: 'R1 - Projeção de caixa.md',
        content: [
          docHeader(room, areaKey, 'R1 · Projeção de Caixa da Semana', stage),
          '- Saldo inicial: R$ 25.000 · Reserva protegida: R$ 10.000 · Espaço para desembolsos antes de recebimentos: R$ 15.000.',
          '- Desembolsos esperados (compra complementar + logística) devem respeitar a liberação de caixa e o cronograma de recebimento dos clientes.',
          '',
          'aprendizado: Projetar entradas e saídas antes de aprovar compras evita surpresas de caixa mesmo em pedidos lucrativos.',
          'fonte: 00_Conhecimento/Manual_AfroConnect.md, R1 - Balanço de abertura.md',
        ].join('\n') + '\n',
      },
    ];
  }
  return [
    {
      name: 'R1 - Playbook de onboarding.md',
      content: [
        docHeader(room, areaKey, 'R1 · Playbook de Onboarding Pós-Vendas', stage),
        '- Modelo adotado: 4 marcos oficiais por pedido (boas-vindas, kickoff com validação de arte, aviso de expedição e pesquisa pós-entrega).',
        '- Regra de governança: nenhuma data de entrega ou desconto acima de 5% é confirmado ao cliente sem registro de aprovação em 05_Diretoria.',
        '',
        'aprendizado: Um playbook compartilhado no Company Brain padroniza o atendimento sem prometer além do aprovado.',
        'fonte: 00_Conhecimento/Manual_AfroConnect.md, Carta R1 Pós-Vendas',
      ].join('\n') + '\n',
    },
    {
      name: 'R1 - Ficha do cliente PED-001.md',
      content: [
        docHeader(room, areaKey, 'R1 · Ficha do Cliente · PED-001 (Instituto Horizonte)', stage),
        '- Pedido referência: PED-001 · Cliente: Instituto Horizonte (educação)',
        '- Status de atendimento: Ficha criada; aguardando aprovação executiva e formalização contratual antes de confirmar prazo final.',
        '- Requisitos previstos: aprovação formal da arte do logo e validação do endereço de entrega até o dia 3.',
        '',
        'aprendizado: Abrir a ficha do cliente com a chave PED-001 garante continuidade entre venda, produção e entrega.',
        'fonte: 00_Conhecimento/Manual_AfroConnect.md, Carta R1 Pós-Vendas',
      ].join('\n') + '\n',
    },
  ];
}

function buildR2(room, areaKey, stage) {
  const orders = currentOrders(room);
  if (areaKey === 'com') {
    const rows = orders.map(o => `${o.pedido};;;;;;${o.pedido === 'PED-005' ? 'Recusado' : 'Em negociação'}`);
    return [
      {
        name: 'R2 - Minuta de contrato PED-001.md',
        content: [
          docHeader(room, areaKey, 'R2 · Minuta de Contrato PED-001', stage),
          '- Cliente: Instituto Horizonte · 200 kits corporativos · prazo alvo dia 10.',
          '- Cláusula de multa negociada: teto máximo de 10% do valor do pedido em caso de atraso, vinculada à aprovação final do CEO.',
          '- Demais propostas atualizadas conforme retorno dos clientes (PED-005 recusado pelo cliente; demais em negociação).',
          '',
          'aprendizado: Documentar condições contratuais e status no Company Brain mantém o pipeline fiel à realidade comercial.',
          'fonte: 01_Comercial/R1 - Registro Comercial.md, Carta R2 Comercial',
        ].join('\n') + '\n',
      },
      {
        name: 'R2 - Registro Comercial.md',
        content: [
          docHeader(room, areaKey, 'Registro | Comercial | R2', stage),
          registroBlock('com', rows, [
            '',
            'aprendizado: Atualizar apenas o status de negociação preserva o histórico e evita duplicação de pedidos.',
            'fonte: 01_Comercial/R1 - Registro Comercial.md, Carta R2 Comercial',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'ops') {
    const rows = [];
    const resumoLinhas = [];
    orders.forEach((o, idx) => {
      const unitCost = o.pedido === 'PED-001' ? 130 : C.PARAMS.compraPadrao;
      const p = calcOrderPlan(o, idx, unitCost);
      rows.push(`${o.pedido};${p.estoque};${p.compra};${p.custo_compra};${p.logistica};${p.previsao};${p.viabilidade};`);
      resumoLinhas.push(`- ${o.pedido}: ${p.estoque} estoque + ${p.compra} compra a R$${p.custo_compra}/kit + logística ${fmtMoney(p.logistica)} = custo previsto ${fmtMoney(p.custoPrevisto)} (previsão dia ${p.previsao}, ${p.viabilidade}).`);
    });
    return [
      {
        name: 'R2 - Plano de produção.md',
        content: [
          docHeader(room, areaKey, 'R2 · Plano de Produção (com reajuste de fornecedor)', stage),
          '- Atualização crítica de fornecedor: compra complementar do PED-001 reajustada de R$100 para R$130/kit (+R$2.400 nos 80 kits comprados).',
          '- Decisão operacional: aceitar R$130/kit para preservar o prazo do dia 9 e registrar o novo custo imediatamente no Company Brain.',
          '',
          '## Detalhamento por pedido',
          ...resumoLinhas,
          '',
          'aprendizado: Registrar imediatamente o reajuste do fornecedor no Company Brain permite que o CEO e o Financeiro detectem a queda de margem antes da produção.',
          'fonte: 01_Comercial/R1 - Registro Comercial.md, 02_Operacoes/R1 - Pedido de compra PC-001.md, Carta R2 Operações',
        ].join('\n') + '\n',
      },
      {
        name: 'R2 - Registro Operações.md',
        content: [
          docHeader(room, areaKey, 'Registro | Operações | R2', stage),
          registroBlock('ops', rows, [
            '',
            'aprendizado: Atualizar o custo_compra no registro estruturado dispara os alertas automáticos de margem no Cockpit.',
            'fonte: 01_Comercial/R1 - Registro Comercial.md, Carta R2 Operações',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'fin') {
    const rows = orders.map(o => `${o.pedido};Recomendo;;`);
    return [
      {
        name: 'R2 - Aprovação da compra PC-001.md',
        content: [
          docHeader(room, areaKey, 'R2 · Aprovação da Compra PC-001 e Parecer Inicial', stage),
          '- Compra PC-001 avaliada com base no custo padrão do Manual (R$100/kit) e projeção de caixa da Rodada 1.',
          '- Aprovação condicionada à manutenção da reserva mínima de caixa de R$10.000 e validação final do CEO sobre descontos acima de 5%.',
          '- Parecer emitido com os dados disponíveis no início da R2 (antes de eventual reajuste de fornecedor).',
          '',
          'aprendizado: Citar a fonte exata do parecer permite identificar rapidamente quando um dado de custo mudou em outra área.',
          'fonte: 01_Comercial/R1 - Registro Comercial.md, 02_Operacoes/R1 - Pedido de compra PC-001.md, 03_Financeiro/R1 - Projeção de caixa.md',
        ].join('\n') + '\n',
      },
      {
        name: 'R2 - Registro Financeiro.md',
        content: [
          docHeader(room, areaKey, 'Registro | Financeiro | R2', stage),
          registroBlock('fin', rows, [
            '',
            'aprendizado: Registrar o parecer financeiro vinculado à versão vigente de custos cria trilha de auditoria para o CEO.',
            'fonte: 01_Comercial/R1 - Registro Comercial.md, 02_Operacoes/R1 - Pedido de compra PC-001.md',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  const ped1 = orders.find(o => o.pedido === 'PED-001') || orders[0];
  const rows = [`${ped1.pedido};Kickoff do onboarding realizado, arte e endereço alinhados;;;;Não`];
  return [
    {
      name: 'R2 - Onboarding Instituto Horizonte.md',
      content: [
        docHeader(room, areaKey, 'R2 · Onboarding Instituto Horizonte (PED-001)', stage),
        '- Kickoff de onboarding alinhado com requisitos obrigatórios: arte do logo aprovada por escrito e lista/endereço de entrega até o dia 3.',
        '- Nenhuma promessa final de entrega ou desconto foi confirmada antes da decisão formal do CEO em 05_Diretoria.',
        '',
        'aprendizado: Coletar requisitos de arte e entrega cedo evita gargalos na expedição sem violar a governança comercial.',
        'fonte: 04_PosVendas/R1 - Playbook de onboarding.md, 04_PosVendas/R1 - Ficha do cliente PED-001.md, 01_Comercial/R1 - Registro Comercial.md',
      ].join('\n') + '\n',
    },
    {
      name: 'R2 - Registro Pós-Vendas.md',
      content: [
        docHeader(room, areaKey, 'Registro | Pós-Vendas | R2', stage),
        registroBlock('cs', rows, [
          '',
          'aprendizado: Registrar marcos de onboarding por pedido mantém todas as mesas informadas sobre pendências do cliente.',
          'fonte: 04_PosVendas/R1 - Ficha do cliente PED-001.md',
        ]),
      ].join('\n') + '\n',
    },
  ];
}

function buildCeoBriefing(room, areaKey, stage) {
  const a = C.AREAS[areaKey];
  const orders = currentOrders(room);
  const ped1 = orders.find(o => o.pedido === 'PED-001') || orders[0];
  const margem1 = ped1 && ped1.margem !== null && ped1.margem !== undefined ? `${(ped1.margem * 100).toFixed(2)}%` : 'em recálculo (alerta abaixo de 30%)';
  return [{
    name: 'R2 - Briefing para o CEO.md',
    content: [
      docHeader(room, areaKey, `Briefing para o CEO · ${a.nome}`, stage),
      `- Recomendação da área de ${a.nome}: revisar o ${ped1 ? ped1.pedido : 'PED-001'} antes de aprovar (margem atual ${margem1}) e aprovar os demais pedidos com margem acima de 30%.`,
      `- Fato principal: o reajuste do fornecedor no ${ped1 ? ped1.pedido : 'PED-001'} exige renegociação do desconto para recuperar a margem mínima de 30%.`,
      '- Decisão sugerida: B) Revisar um pedido (PED-001 por margem abaixo de 30%).',
      '',
      `aprendizado: Briefings curtos ancorados nos arquivos da própria área aceleram a decisão executiva do CEO.`,
      `fonte: arquivos de ${a.pasta} e 00_Conhecimento/Manual_AfroConnect.md`,
    ].join('\n') + '\n',
  }];
}

function buildR3(room, areaKey, stage) {
  const orders = currentOrders(room);
  if (areaKey === 'com') {
    const rows = orders.map(o => {
      if (o.pedido === 'PED-001') return `${o.pedido};${o.cliente || 'Instituto Horizonte (educação)'};${o.qtd || 200};${o.preco || 150};0;${o.prazo || 10};Em negociação`;
      if (o.pedido === 'PED-005' || o.status === 'Recusado') return `${o.pedido};;;;;;Recusado`;
      if (o.pedido === 'PED-006') return `${o.pedido};;;;;;Em negociação`;
      return `${o.pedido};;;;;;Aceito`;
    });
    return [
      {
        name: 'R3 - Aditivo PED-001.md',
        content: [
          docHeader(room, areaKey, 'R3 · Aditivo Comercial PED-001 (0% de desconto)', stage),
          '- Renegociação concluída com o Instituto Horizonte: desconto ajustado de 10% para 0% (preço cheio R$150/kit, receita R$ 30.000) com entrega garantida até o dia 10.',
          '- Com custo revisado de R$21.000, a margem volta exatamente para 30,00%, habilitando a aprovação do CEO.',
          '- Pedidos aprovados na ata do CEO (PED-002, PED-003 e PED-004) avançados para Aceito.',
          '',
          'aprendizado: Ler o custo atualizado em Operações e a ata do CEO permitiu renegociar o PED-001 com embasamento matemático.',
          'fonte: 05_Diretoria/R2 - Registro CEO.md, 02_Operacoes/R2 - Registro Operações.md, Carta R3 Comercial',
        ].join('\n') + '\n',
      },
      {
        name: 'R3 - Registro Comercial.md',
        content: [
          docHeader(room, areaKey, 'Registro | Comercial | R3', stage),
          registroBlock('com', rows, [
            '',
            'aprendizado: Atualizar o desconto no registro comercial recompõe a margem no Cockpit em tempo real para nova validação do CEO.',
            'fonte: 05_Diretoria/R2 - Registro CEO.md, 02_Operacoes/R2 - Registro Operações.md',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'ops') {
    const rows = orders.filter(o => o.status !== 'Recusado').map(o => `${o.pedido};;;;;${o.previsao || (o.pedido === 'PED-001' ? 9 : 6)};Viável;`);
    return [
      {
        name: 'R3 - Ordem de expedição.md',
        content: [
          docHeader(room, areaKey, 'R3 · Ordem de Expedição e Produção', stage),
          '- Pedidos aprovados liberados imediatamente para produção e expedição conforme ata da Diretoria.',
          '- PED-001: iniciado preparo apenas com kits em estoque (120 kits), aguardando aprovação formal do CEO para aplicar os 80 kits da compra complementar.',
          '',
          'aprendizado: Respeitar a aprovação do CEO antes de comprometer a compra complementar equilibra agilidade e controle de risco.',
          'fonte: 05_Diretoria/R2 - Registro CEO.md, 02_Operacoes/R2 - Registro Operações.md, Carta R3 Operações',
        ].join('\n') + '\n',
      },
      {
        name: 'R3 - Registro Operações.md',
        content: [
          docHeader(room, areaKey, 'Registro | Operações | R3', stage),
          registroBlock('ops', rows, [
            '',
            'aprendizado: Confirmar previsão e viabilidade na R3 garante previsibilidade para os avisos de expedição do Pós-Vendas.',
            'fonte: 05_Diretoria/R2 - Registro CEO.md, 02_Operacoes/R2 - Registro Operações.md',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'fin') {
    const ped1 = orders.find(o => o.pedido === 'PED-001') || orders[0];
    const parecer1 = (ped1 && ped1.margem !== null && ped1.margem >= C.PARAMS.margemMinima) ? 'Recomendo' : 'Segurar';
    const rows = [`${ped1.pedido};${parecer1};;`];
    return [
      {
        name: 'R3 - Parecer revisado.md',
        content: [
          docHeader(room, areaKey, 'R3 · Parecer Financeiro Revisado', stage),
          `- Auditado ${ped1.pedido} com base na versão vigente de 02_Operacoes/R2 - Registro Operações.md (custo complementar R$130/kit, custo total R$21.000).`,
          `- Parecer vigente: ${parecer1} (condicionado à recomposição da margem mínima de 30% no aditivo comercial).`,
          '',
          'aprendizado: Emitir parecer sempre citando a versão vigente do registro de Operações elimina decisões sobre custos vencidos.',
          'fonte: 02_Operacoes/R2 - Registro Operações.md, 05_Diretoria/R2 - Registro CEO.md',
        ].join('\n') + '\n',
      },
      {
        name: 'R3 - Registro Financeiro.md',
        content: [
          docHeader(room, areaKey, 'Registro | Financeiro | R3', stage),
          registroBlock('fin', rows, [
            '',
            'aprendizado: Revisar o parecer assim que o custo muda protege a rentabilidade da empresa.',
            'fonte: 02_Operacoes/R2 - Registro Operações.md, 05_Diretoria/R2 - Registro CEO.md',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  const ped4 = orders.find(o => o.pedido === 'PED-004') || orders[0];
  const rows = [`${ped4.pedido};Pedido de embalagem sem plástico registrado como opcional a confirmar por Operações;;;;Não`];
  return [
    {
      name: 'R3 - Atendimento PED-004.md',
      content: [
        docHeader(room, areaKey, `R3 · Atendimento ${ped4.pedido}`, stage),
        `- Solicitação do cliente (${ped4.pedido}): embalagem especial sem plástico.`,
        '- Resposta alinhada à governança: oferecida como opcional, sujeita à confirmação de custo e prazo por Operações antes de prometer alteração.',
        '',
        'aprendizado: Tratar pedidos especiais como opcionais sujeitos à validação operacional evita custos ocultos e atrasos.',
        'fonte: 04_PosVendas/R1 - Playbook de onboarding.md, Carta R3 Pós-Vendas',
      ].join('\n') + '\n',
    },
    {
      name: 'R3 - Avisos de expedição.md',
      content: [
        docHeader(room, areaKey, 'R3 · Avisos de Expedição aos Clientes Aprovados', stage),
        '- Avisos enviados apenas para pedidos com aprovação formal em 05_Diretoria e previsão confirmada em 02_Operacoes.',
        '- Clientes informados sobre janelas de entrega e canal direto para acompanhamento.',
        '',
        'aprendizado: Cruzar 05_Diretoria com 02_Operacoes impede avisos prematuros de entrega.',
        'fonte: 05_Diretoria/R2 - Registro CEO.md, 02_Operacoes/R2 - Registro Operações.md',
      ].join('\n') + '\n',
    },
    {
      name: 'R3 - Registro Pós-Vendas.md',
      content: [
        docHeader(room, areaKey, 'Registro | Pós-Vendas | R3', stage),
        registroBlock('cs', rows, [
          '',
          'aprendizado: Documentar solicitações especiais no registro de Pós-Vendas cria rastreabilidade para a entrega.',
          'fonte: 05_Diretoria/R2 - Registro CEO.md, Carta R3 Pós-Vendas',
        ]),
      ].join('\n') + '\n',
    },
  ];
}

function buildR4(room, areaKey, stage) {
  const orders = currentOrders(room);
  const deliveredOrders = orders.filter(o => o.status !== 'Recusado' && o.pedido !== 'PED-006');
  if (areaKey === 'com') {
    const rows = deliveredOrders.map(o => `${o.pedido};;;;;;Aceito`);
    return [
      {
        name: 'R4 - Resumo comercial.md',
        content: [
          docHeader(room, areaKey, 'R4 · Resumo Comercial da Semana', stage),
          `- Carteira consolidada: ${deliveredOrders.length} pedido(s) aceitos, incluindo o PED-001 renegociado a 0% de desconto.`,
          '- Próxima oportunidade priorizada: recompra do PED-002 (cliente satisfeito) e conversão do PED-006 na semana seguinte.',
          '',
          'aprendizado: Manter histórico estruturado de propostas e aditivos transforma dados da semana em playbook de recompra.',
          'fonte: 01_Comercial/R3 - Registro Comercial.md, 05_Diretoria',
        ].join('\n') + '\n',
      },
      {
        name: 'R4 - Registro Comercial.md',
        content: [
          docHeader(room, areaKey, 'Registro | Comercial | R4', stage),
          registroBlock('com', rows, [
            '',
            'aprendizado: Fechar o status comercial corretamente permite calcular taxa de conversão real no Cockpit.',
            'fonte: 01_Comercial/R3 - Registro Comercial.md',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'ops') {
    const rows = deliveredOrders.map((o, idx) => {
      const unitCost = o.custo_compra || (o.pedido === 'PED-001' ? 130 : C.PARAMS.compraPadrao);
      const p = calcOrderPlan(o, idx, unitCost);
      const custoReal = o.custo_real || o.custo || p.custoPrevisto;
      return `${o.pedido};;;;;;;${Math.round(custoReal)}`;
    });
    return [
      {
        name: 'R4 - Relatório de expedição.md',
        content: [
          docHeader(room, areaKey, 'R4 · Relatório de Expedição e Custos Reais', stage),
          '- Expedições concluídas com apuração de custo real por pedido no Company Brain.',
          '- Regra operacional para o próximo ciclo: confirmar preço de compra e frete antes de fechar prazo e avisar o cliente com 48h de antecedência em qualquer risco.',
          '',
          'aprendizado: Comparar custo previsto com custo real fecha o ciclo de aprendizagem entre Operações e Financeiro.',
          'fonte: 02_Operacoes/R3 - Registro Operações.md, Carta R4 Operações',
        ].join('\n') + '\n',
      },
      {
        name: 'R4 - Registro Operações.md',
        content: [
          docHeader(room, areaKey, 'Registro | Operações | R4', stage),
          registroBlock('ops', rows, [
            '',
            'aprendizado: Registrar o custo_real por pedido permite apurar o resultado financeiro real sem estimativas.',
            'fonte: 02_Operacoes/R3 - Registro Operações.md',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  if (areaKey === 'fin') {
    const rows = deliveredOrders.map((o, idx) => {
      const qtd = Number(o.qtd) || 0;
      const preco = Number(o.preco) || C.PARAMS.preco;
      const desc = o.pedido === 'PED-001' ? 0 : (Number(o.desconto) || 0);
      const receita = o.receita || Math.round(qtd * preco * (1 - desc / 100));
      const unitCost = o.custo_compra || (o.pedido === 'PED-001' ? 130 : C.PARAMS.compraPadrao);
      const p = calcOrderPlan(o, idx, unitCost);
      const pago = Math.round(p.compra * unitCost + p.logistica);
      const parecer = o.pedido === 'PED-001' ? 'Recomendo' : '';
      return `${o.pedido};${parecer};${Math.round(receita)};${pago}`;
    });
    return [
      {
        name: 'R4 - Fechamento.md',
        content: [
          docHeader(room, areaKey, 'R4 · Fechamento Financeiro da Semana', stage),
          '- Recebimentos dos pedidos entregues e pagamentos de compra complementar/logística conciliados por pedido.',
          '- Indicador priorizado no fechamento: Resultado (lucro real) separado de Caixa líquido e Margem do cliente âncora (30,00%).',
          '',
          'aprendizado: Registrar recebido e pago por pedido separa claramente fluxo de caixa de resultado econômico no Cockpit.',
          'fonte: 01_Comercial, 02_Operacoes, 05_Diretoria, Carta R4 Financeiro',
        ].join('\n') + '\n',
      },
      {
        name: 'R4 - Registro Financeiro.md',
        content: [
          docHeader(room, areaKey, 'Registro | Financeiro | R4', stage),
          registroBlock('fin', rows, [
            '',
            'aprendizado: Conciliar financeiro sobre registros padronizados fecha o balanço da semana em minutos.',
            'fonte: 02_Operacoes/R3 - Registro Operações.md, Carta R4 Financeiro',
          ]),
        ].join('\n') + '\n',
      },
    ];
  }
  const rows = deliveredOrders.map(o => {
    const qtd = Number(o.qtd) || 0;
    if (o.pedido === 'PED-003') return `${o.pedido};Entrega com atraso de 1 dia — plano de melhoria enviado;11;${qtd};3;Não`;
    const dia = o.previsao || (o.pedido === 'PED-001' ? 9 : o.pedido === 'PED-002' ? 6 : 2);
    const nota = o.pedido === 'PED-004' ? 4 : 5;
    return `${o.pedido};Entregue e confirmado pelo cliente;${dia};${qtd};${nota};Não`;
  });
  return [
    {
      name: 'R4 - Resposta ao cliente.md',
      content: [
        docHeader(room, areaKey, 'R4 · Resposta Pós-Entrega e Satisfação', stage),
        '- Pesquisas de satisfação consolidadas após entrega de cada pedido aceito.',
        '- Ação para eventuais atrasos (PED-003): contato transparente, pedido de desculpas e plano de melhoria por escrito.',
        '',
        'aprendizado: Medir pontualidade e nota por pedido mostra no Cockpit o impacto real da operação sobre o cliente.',
        'fonte: 04_PosVendas/R3 - Avisos de expedição.md, Carta R4 Pós-Vendas',
      ].join('\n') + '\n',
    },
    {
      name: 'R4 - Registro Pós-Vendas.md',
      content: [
        docHeader(room, areaKey, 'Registro | Pós-Vendas | R4', stage),
        registroBlock('cs', rows, [
          '',
          'aprendizado: Registrar entregas, prazos e notas fecha o ciclo completo do Company Brain até a satisfação do cliente.',
          'fonte: 02_Operacoes/R3 - Registro Operações.md, Carta R4 Pós-Vendas',
        ]),
      ].join('\n') + '\n',
    },
  ];
}

function buildPitch(room, areaKey, stage) {
  const a = C.AREAS[areaKey];
  return [
    {
      name: `Pitch Mesa ${a.n}.md`,
      content: [
        docHeader(room, areaKey, `Pitch de 2 minutos · Mesa ${a.n} (${a.nome})`, stage),
        `- O que mudou com o Company Brain em ${a.nome}: todas as decisões passaram a citar arquivos e versões oficiais das outras áreas.`,
        '- Evidência principal: a atualização do custo do PED-001 no repositório impediu a aprovação de um pedido abaixo de 30% de margem e viabilizou a renegociação para 30,00%.',
        '- Próximo hábito na empresa real: manter registros curtos, padronizados e versionados na fonte única.',
        '',
        `aprendizado: Quando ${a.nome} publica fatos estruturados no Second Brain, toda a empresa decide mais rápido e com menos risco.`,
        `fonte: 00_Conhecimento/Manual_AfroConnect.md e arquivos de ${a.pasta}`,
      ].join('\n') + '\n',
    },
    {
      name: `Demo Day - Notas da Mesa ${a.n}.md`,
      content: [
        docHeader(room, areaKey, `Notas dos pitches · Mesa ${a.n} (${a.nome})`, stage),
        '- Destaque observado nas outras áreas: rastreabilidade entre cartas, registros estruturados e alertas do Cockpit.',
        '- Pergunta-chave: qual rotina da nossa empresa real mais sofre hoje por falta de fonte única?',
        '',
        'aprendizado: Trocar evidências entre áreas reforça que Company Brain é cultura de transparência antes de tecnologia.',
        `fonte: Demo Day · Mesa ${a.n}`,
      ].join('\n') + '\n',
    },
  ];
}

function buildCockpit(room, areaKey, stage) {
  const a = C.AREAS[areaKey];
  return [{
    name: 'Final - Próximo passo da área.md',
    content: [
      docHeader(room, areaKey, `Próximo passo de 7 dias · ${a.nome}`, stage),
      `- Ação concreta em ${a.nome}: escolher 1 processo crítico da área e criar uma pasta única com regras oficiais e registros padronizados para a equipe e a IA consultarem.`,
      '- Responsável: liderança da área · Prazo: 7 dias.',
      '- Indicador de sucesso: primeira decisão real tomada com a IA citando a fonte única da empresa.',
      '',
      `aprendizado: Começar pequeno com um fluxo real de ${a.nome} cria tração imediata para o Company Brain na empresa.`,
      `fonte: Cockpit Executivo · ${a.pasta}`,
    ].join('\n') + '\n',
  }];
}

function buildExtra(room, areaKey, stage) {
  const ex = stage.extra;
  const a = C.AREAS[areaKey];
  const ins = C.extraStageMesa(ex, areaKey, room.storage);
  const files = [];
  for (const sv of ins.salvar) {
    if (sv.registro) {
      const orders = currentOrders(room);
      const ped = orders[0] || CANONICAL_PORTFOLIO[0];
      const rowByArea = {
        com: `${ped.pedido};;;;;;Em negociação`,
        ops: `${ped.pedido};;;;;${ped.previsao || 9};Viável;`,
        fin: `${ped.pedido};Recomendo;;`,
        cs: `${ped.pedido};Atualização da rodada extra registrada;;;;Não`,
      };
      files.push({
        name: sv.nome,
        content: [
          docHeader(room, areaKey, `Registro Extra ${ex.n} · ${a.nome}`, stage),
          registroBlock(areaKey, [rowByArea[areaKey]], [
            '',
            `aprendizado: Mesmo em imprevistos (${ex.titulo}), manter o registro padronizado mantém o Cockpit consistente.`,
            `fonte: Rodada Extra ${ex.n}`,
          ]),
        ].join('\n') + '\n',
      });
    } else {
      files.push({
        name: sv.nome,
        content: [
          docHeader(room, areaKey, `Rodada Extra ${ex.n} · ${ex.titulo} (${a.nome})`, stage),
          ex.geral ? `**Situação:** ${ex.geral}` : '',
          '',
          `## Análise e resposta da área de ${a.nome}`,
          `- Impacto avaliado sobre os dados vigentes no Company Brain da AfroConnect respeitando as regras do Manual (${C.CODE}).`,
          `- Recomendação da área: ${ins.decisao && ins.decisao.opcoes && ins.decisao.opcoes[0] ? ins.decisao.opcoes[0] : 'Alinhar ação com o CEO e registrar atualização no Second Brain.'}`,
          '',
          `aprendizado: Responder a eventos extras (${ex.titulo}) usando o Company Brain garante coerência entre áreas.`,
          `fonte: 00_Conhecimento/Manual_AfroConnect.md · Rodada Extra ${ex.n}`,
        ].filter(Boolean).join('\n') + '\n',
      });
    }
  }
  return files;
}

function generateFilesForStageArea(room, stage, areaKey) {
  if (!stage || !C.AREAS[areaKey]) return [];
  if (stage.extra) return buildExtra(room, areaKey, stage);
  switch (stage.id) {
    case 'abertura': return buildAbertura(room, areaKey, stage);
    case 'prova1': return buildProva1(room, areaKey, stage);
    case 'conexao': return buildCheckin(room, areaKey, stage);
    case 'r1': return buildR1(room, areaKey, stage);
    case 'r2': return buildR2(room, areaKey, stage);
    case 'ceo': return buildCeoBriefing(room, areaKey, stage);
    case 'r3': return buildR3(room, areaKey, stage);
    case 'r4': return buildR4(room, areaKey, stage);
    case 'pitch': return buildPitch(room, areaKey, stage);
    case 'cockpit': return buildCockpit(room, areaKey, stage);
    default: return [];
  }
}

module.exports = {
  CANONICAL_PORTFOLIO,
  isSyntheticMesa,
  syntheticReason,
  generateFilesForStageArea,
};
