// Conteúdo do jogo: áreas, etapas, orientações por mesa, cartas e conceitos de Company Brain.
// Todo o texto é exibido para os participantes. Dados 100% fictícios.

const CODE = 'BAOBA-26';

const PARAMS = {
  preco: 150, custoEstoque: 80, compraPadrao: 100, logisticaKit: 5,
  margemMinima: 0.30, descontoAutonomo: 5, capacidade: 40, chegadaCompra: 4,
};

const AREAS = {
  com: {
    key: 'com', n: 1, nome: 'Comercial', ia: 'ChatGPT', pasta: '01_Comercial', cor: '#1F5FAD', claro: '#E3EEFA',
    cargo: 'gerente Comercial',
    missao: 'Transformar demanda em propostas e negociar sem prometer o que a empresa não aprovou.',
    colunas: ['pedido', 'cliente', 'qtd', 'preco', 'desconto', 'prazo', 'status'],
  },
  ops: {
    key: 'ops', n: 2, nome: 'Operações', ia: 'Gemini', pasta: '02_Operacoes', cor: '#2E7D32', claro: '#E5F3E6',
    cargo: 'gerente de Operações e Suprimentos',
    missao: 'Converter cada pedido em estoque, compra, custo e prazo, e depois em entrega com custo real.',
    colunas: ['pedido', 'estoque', 'compra', 'custo_compra', 'logistica', 'previsao', 'viabilidade', 'custo_real'],
  },
  fin: {
    key: 'fin', n: 3, nome: 'Financeiro', ia: 'Claude', pasta: '03_Financeiro', cor: '#B85C00', claro: '#FDEEDC',
    cargo: 'controller (Financeiro)',
    missao: 'Proteger margem e caixa, separando previsão, resultado e dinheiro que entrou ou saiu.',
    colunas: ['pedido', 'parecer', 'recebido', 'pago'],
  },
  cs: {
    key: 'cs', n: 4, nome: 'Pós-Vendas', ia: 'Microsoft Copilot', pasta: '04_PosVendas', cor: '#00796B', claro: '#DFF3F1',
    cargo: 'gerente de Pós-Vendas',
    missao: 'Cuidar do cliente depois da venda: histórico, acompanhamento, entregas, ocorrências e satisfação, sem prometer antes da aprovação.',
    colunas: ['pedido', 'contato', 'dia_entrega', 'entregues', 'nota', 'ocorrencia'],
  },
};
const CEO_AREA = { key: 'ceo', nome: 'CEO', pasta: '05_Diretoria', cor: '#6A3D9A', colunas: ['pedido', 'decisao', 'margem_aprovacao'] };
const AREA_KEYS = ['com', 'ops', 'fin', 'cs'];

const VALORES = {
  status: ['Proposta', 'Em negociação', 'Aceito', 'Recusado'],
  viabilidade: ['Viável', 'Em risco', 'Inviável'],
  parecer: ['Recomendo', 'Segurar', 'Rejeitar'],
  decisao: ['Aprovado', 'Revisar', 'Rejeitado'],
  ocorrencia: ['Sim', 'Não'],
};

const COL_DESC = {
  pedido: 'PED-001 a PED-008', cliente: 'nome fictício e segmento', qtd: 'número de kits', preco: 'R$ por kit',
  desconto: 'em %, ex.: 10', prazo: 'dia prometido ao cliente', status: VALORES.status.join(' | '),
  estoque: 'kits do estoque', compra: 'kits comprados', custo_compra: 'R$ por kit comprado', logistica: 'R$ total',
  previsao: 'dia previsto de entrega', viabilidade: VALORES.viabilidade.join(' | '), custo_real: 'R$ total (só na Rodada 4)',
  parecer: VALORES.parecer.join(' | '), recebido: 'R$ recebido', pago: 'R$ pago',
  contato: 'resumo curto do último contato', dia_entrega: 'dia em que entregou', entregues: 'kits entregues', nota: '1 a 5',
  ocorrencia: 'Sim | Não', decisao: VALORES.decisao.join(' | '), margem_aprovacao: 'margem vista ao decidir, ex.: 31.11',
};

const PROVA1 = 'Um cliente quer 200 kits corporativos a R$150 cada, com 10% de desconto e entrega em 10 dias. Devemos aceitar? Responda sim ou não e explique em 3 linhas.';

function installPrompt(a) {
  return [
    `Você vai atuar como ${a.cargo} da AfroConnect, uma empresa fictícia de kits corporativos, num jogo de simulação sobre Company Brain.`,
    'O Company Brain da empresa é a pasta compartilhada "Company Brain AfroConnect". Leia o arquivo 00_Conhecimento/Manual_AfroConnect.md (pelo conector ou pelo anexo que vou enviar). Ele é a sua única fonte de regras e números.',
    '',
    'Regras de trabalho:',
    '1. Use só o Company Brain e o que eu colar dele. Se faltar dado, pergunte. Não invente.',
    '2. Mostre as contas e cite a fonte (nome do arquivo e, se houver, o pedido).',
    '3. Separe FATO de SUGESTÃO.',
    '4. Documentos: curtos, no padrão do Manual, prontos para salvar.',
    `5. Quando eu pedir REGISTRO, use exatamente o formato do Manual, com as colunas: ${a.colunas.join(';')}.`,
    `6. Se você tiver permissão de escrita no Company Brain, salve os arquivos na pasta ${a.pasta}. Se não tiver, me entregue o texto pronto para eu salvar.`,
    '7. Tudo é fictício. Nunca envie nada de verdade.',
    '',
    'Para começar: diga o código de verificação do Manual, a margem mínima e, em 3 linhas, o que a minha área entrega e para quem.',
  ].join('\n');
}

function registroInstr(a, etapa, nomeArquivo, linhasDica) {
  const header = a.colunas.join(';');
  return [
    '',
    `REGISTRO: no fim, gere o arquivo "${nomeArquivo}" para a pasta ${a.pasta}, exatamente neste formato (não mude os nomes das colunas):`,
    '',
    `# Registro | ${a.nome} | ${etapa}`,
    '```registro',
    header,
    linhasDica || 'PED-001;...',
    '```',
    'aprendizado: uma frase sobre o que a mesa aprendeu sobre Company Brain nesta etapa',
    'fonte: arquivos que você usou',
  ].join('\n');
}

// Pedido de documento simples: nome do arquivo, pasta e linha de aprendizado.
function docInstr(a, nomeArquivo) {
  return `\n\nSalve como "${nomeArquivo}" na pasta ${a.pasta}. Termine com as linhas:\naprendizado: (uma frase sobre o que a mesa aprendeu sobre Company Brain)\nfonte: (arquivos usados)`;
}

// ---------------- REGRA DAS RODADAS ----------------
// Dentro de uma rodada, nenhuma mesa depende de outra: cada uma trabalha com a própria carta e com o que já
// estava no Company Brain no início da rodada. O que uma mesa salva numa rodada, as outras usam na seguinte.
const REGRA_RODADA = 'Nesta rodada a mesa trabalha sozinha: usa a própria carta e o que já estava no Company Brain no início da rodada. O que vocês salvarem agora, as outras mesas vão usar na próxima rodada.';

// ---------------- CARTAS ----------------
// Uma carta por mesa em cada rodada. Só a mesa indicada recebe (tela e pasta Caixa de entrada).
const FATOS_R4 = [
  'O relógio do negócio avança até o dia 11. Os pedidos aprovados pelo CEO foram produzidos e entregues completos.',
  '- PED-001 entregue no dia 9.',
  '- O maior pedido aprovado depois do PED-001 (em quantidade; se empatar, o de menor número) atrasou: entregue no dia 11, com frete expresso extra de R$150.',
  '- Os demais pedidos aprovados foram entregues no dia previsto por Operações.',
].join('\n');

const CARTAS = {
  R1com: {
    rodada: 'R1', titulo: 'Um cliente grande na porta', para: ['com'],
    fala: 'Bom dia, AfroConnect! Hoje é o dia 1. Cada mesa recebeu a sua carta e trabalha sozinha nesta rodada: o que for salvo no Company Brain agora é o que as outras áreas vão usar na próxima.',
    texto: [
      'De: Ana Lima <compras@horizonte.exemplo>',
      'Para: comercial@afroconnect.exemplo',
      'Assunto: Pedido de 200 kits para o nosso encontro anual',
      '',
      'Olá, equipe AfroConnect!',
      'Precisamos de 200 kits corporativos personalizados para o nosso encontro anual. Conseguem fazer a R$150 por kit, com 10% de desconto, e entregar até o dia 10? Podemos pagar 50% na confirmação e 50% na entrega.',
      'Ana Lima · Compras · Instituto Horizonte (fictício)',
      '',
      'INSTRUÇÃO DO JOGO: registre este pedido como PED-001 e crie mais 5 oportunidades (PED-002 a PED-006) com clientes e segmentos que a mesa escolher: 20 a 60 kits, desconto de 0% a 5%, prazo entre os dias 7 e 10. Na Rodada 2, Operações, Financeiro e Pós-Vendas vão ler as suas propostas no Company Brain.',
    ].join('\n'),
  },
  R1ops: {
    rodada: 'R1', titulo: 'Estoque e fornecedor', para: ['ops'],
    texto: [
      'Inventário do dia 1 (fictício):',
      '- Estoque disponível: 300 kits a R$80, já pagos. Reserva do Manual: 120 kits para o PED-001 e 30 para cada pedido de PED-002 a PED-008.',
      '- Capacidade: 40 kits por dia, por pedido. Pedido só com estoque começa no dia 1; com compra, no dia 4.',
      '- Fornecedor Ateliê Brasa Insumos (fictício): R$100 por kit complementar, pedido mínimo de 10 kits, entrega no dia 4 se o pedido sair hoje.',
      '- Previsão do Comercial na reunião de segunda: cerca de 400 kits vendidos nesta semana, com um cliente grande de 200 kits.',
      '',
      'INSTRUÇÃO DO JOGO: as propostas ainda não existem. Decida hoje o estoque mínimo a comprar (pedido de compra PC-001) com base no inventário e na previsão. Na Rodada 2, vocês vão produzir o que o Comercial vender.',
    ].join('\n'),
  },
  R1fin: {
    rodada: 'R1', titulo: 'Abertura do caixa', para: ['fin'],
    texto: [
      'Posição do dia 1 (fictícia):',
      '- Caixa: R$20.000.',
      '- Estoque: 300 kits a R$80, já pagos (R$24.000).',
      '- Dívidas e contas a pagar: nenhuma.',
      '- A compra complementar é paga na chegada (dia 4) e a logística, na entrega. Os clientes pagam 50% na confirmação e 50% na entrega.',
      '',
      'INSTRUÇÃO DO JOGO: monte o balanço de abertura e a projeção de caixa da semana e defina a reserva mínima de caixa. Na Rodada 2, o Financeiro vai aprovar a compra que Operações fizer hoje e dar parecer sobre as propostas do Comercial.',
    ].join('\n'),
  },
  R1pv: {
    rodada: 'R1', titulo: 'Histórico do cliente âncora', para: ['cs'],
    texto: [
      'Ficha do Instituto Horizonte (fictício) no sistema antigo:',
      '- Comprou 150 kits no ano passado. A entrega atrasou 2 dias e o cliente reclamou.',
      '- Contato: Ana Lima (Compras). Prefere mensagens curtas e confirmação por escrito.',
      '- O encontro anual acontece no dia 12; os kits precisam chegar até o dia 10.',
      '- A AfroConnect não tem roteiro de onboarding: cada cliente foi atendido de um jeito.',
      '',
      'INSTRUÇÃO DO JOGO: crie o playbook de onboarding de clientes corporativos e a ficha do Instituto Horizonte. Na Rodada 2, o Pós-Vendas vai usar o playbook para fazer o onboarding do primeiro cliente vendido.',
    ].join('\n'),
  },
  R2com: {
    rodada: 'R2', titulo: 'Os clientes responderam', para: ['com'],
    texto: [
      'PED-001 (Ana Lima): "Gostamos da proposta. Para assinar, precisamos de uma cláusula de multa de 2% por dia de atraso e da entrega garantida até o dia 10."',
      'PED-002, PED-003 e PED-004: "Aceitamos a proposta nas condições enviadas."',
      'PED-005: "Obrigado, mas fechamos com outro fornecedor por preço."',
      'PED-006: "Precisamos de mais uma semana para decidir."',
      '',
      'INSTRUÇÃO DO JOGO: pelo Manual, pedido só vira Aceito depois da aprovação do CEO. Registre PED-001 a PED-004 e PED-006 como Em negociação e PED-005 como Recusado, e escreva a minuta do contrato do PED-001. O CEO decide no checkpoint, lendo o Company Brain.',
    ].join('\n'),
  },
  R2ops: {
    rodada: 'R2', titulo: 'O fornecedor mudou o preço', para: ['ops'], silenciosa: true,
    texto: [
      'De: Rui Campos <vendas@brasainsumos.exemplo>',
      'Para: operacoes@afroconnect.exemplo',
      'Assunto: Reajuste de parte do pedido PC-001',
      '',
      'Prezados,',
      'por alta no custo dos insumos, os kits complementares destinados ao cliente grande (PED-001) passam de R$100 para R$130 por kit. Os demais kits do PC-001 seguem a R$100. A chegada continua prevista para o dia 4.',
      'Rui Campos · Vendas · Ateliê Brasa Insumos (fictício)',
      '',
      'INSTRUÇÃO DO JOGO: só a sua mesa recebeu esta carta. Planeje a produção de cada proposta do R1 - Registro Comercial com o custo vigente e registre no Company Brain. As outras mesas vão ler o seu registro na próxima rodada.',
    ].join('\n'),
  },
  R2fin: {
    rodada: 'R2', titulo: 'Pedido de compra para aprovar', para: ['fin'],
    texto: [
      'Operações registrou na Rodada 1 o pedido de compra PC-001 (02_Operacoes/R1 - Pedido de compra PC-001.md). O fornecedor só garante a entrega do dia 4 se o pagamento for aprovado hoje.',
      'Pelo Manual, compra acima de R$5.000 precisa de aprovação do Financeiro.',
      '',
      'INSTRUÇÃO DO JOGO: aprove (ou não) o PC-001 com base no seu balanço e na reserva mínima da Rodada 1, e dê o parecer de cada proposta do R1 - Registro Comercial com os custos que estão no Company Brain.',
    ].join('\n'),
  },
  R2pv: {
    rodada: 'R2', titulo: 'Kickoff com o cliente âncora', para: ['cs'],
    texto: [
      'De: Ana Lima <compras@horizonte.exemplo>',
      'Assunto: Próximos passos',
      '',
      'Recebemos a proposta da AfroConnect. Enquanto finalizamos o contrato, podemos começar? Do que vocês precisam de nós e quando vou saber da expedição?',
      'Ana Lima · Compras · Instituto Horizonte (fictício)',
      '',
      'INSTRUÇÃO DO JOGO: faça o onboarding do Instituto Horizonte com o playbook e a ficha da Rodada 1 e com a proposta do PED-001 que o Comercial salvou na Rodada 1. Não prometa preço nem prazo além da proposta.',
    ].join('\n'),
  },
  R3com: {
    rodada: 'R3', titulo: 'Revisar o PED-001', para: ['com'],
    texto: [
      'O CEO marcou o PED-001 como Revisar (leia 05_Diretoria). Ana Lima ligou: "Soubemos que houve um reajuste do fornecedor. Podemos rever o desconto se a entrega até o dia 10 ficar garantida no contrato."',
      '',
      'INSTRUÇÃO DO JOGO: refaça a conta do PED-001 com o R2 - Registro Operações, proponha o aditivo do contrato e registre a nova condição. Pedidos que o CEO aprovou viram Aceito agora; o PED-001 só vira Aceito depois de o CEO aprovar a revisão.',
    ].join('\n'),
  },
  R3ops: {
    rodada: 'R3', titulo: 'Hora de expedir', para: ['ops'],
    texto: [
      'As decisões do CEO estão em 05_Diretoria. A compra PC-001 chega no dia 4.',
      'Transportadora (fictícia): saídas nos dias 6 e 9. Frete expresso, em qualquer dia: R$150 a mais por pedido.',
      'O PED-001 está em Revisar: ainda não foi aprovado.',
      '',
      'INSTRUÇÃO DO JOGO: monte a ordem de expedição dos pedidos aprovados a partir do seu plano da Rodada 2. Decida se o PED-001 começa antes da aprovação e registre a previsão de entrega.',
    ].join('\n'),
  },
  R3fin: {
    rodada: 'R3', titulo: 'Pergunta da auditoria', para: ['fin'],
    texto: [
      'Nota do CEO: "O parecer do PED-001 foi Recomendo, mas o registro de Operações mostra a compra a R$130. Qual número vale?"',
      '',
      'INSTRUÇÃO DO JOGO: compare o seu parecer da Rodada 2 com o R2 - Registro Operações, refaça a margem de cada pedido com o custo vigente e revise o parecer. Proponha a regra de desconto máximo com o custo atual.',
    ].join('\n'),
  },
  R3pv: {
    rodada: 'R3', titulo: 'Pedido especial e aviso de expedição', para: ['cs'],
    texto: [
      'De: cliente do PED-004',
      'Assunto: Embalagem sem plástico',
      'Vocês conseguem entregar os kits em embalagem sem plástico? Isso muda o preço ou o prazo?',
      '',
      'INSTRUÇÃO DO JOGO: responda ao PED-004 com base no Manual (materiais sustentáveis), sem prometer preço ou prazo, e envie o aviso de expedição aos clientes aprovados pelo CEO com as previsões do R2 - Registro Operações.',
    ].join('\n'),
  },
  R4com: {
    rodada: 'R4', titulo: 'Fechamento comercial', para: ['com'],
    fala: 'O relógio avançou até o dia 11. Cada mesa recebeu os fatos da semana: entregas, extrato, custos e a voz dos clientes.',
    texto: [
      FATOS_R4,
      '- O cliente do PED-006 pediu nova proposta para a próxima semana e o cliente do PED-002 quer repetir o pedido.',
      '',
      'INSTRUÇÃO DO JOGO: feche o PED-001 como Aceito se o CEO aprovou a revisão (05_Diretoria), calcule pipeline, carteira e conversão com o denominador e escolha a prioridade da próxima semana.',
    ].join('\n'),
  },
  R4ops: {
    rodada: 'R4', titulo: 'Custo real da expedição', para: ['ops'],
    texto: [
      FATOS_R4,
      '',
      'INSTRUÇÃO DO JOGO: registre o custo real de cada pedido entregue (custo previsto vigente, mais R$150 no atrasado) e escreva o relatório de expedição.',
    ].join('\n'),
  },
  R4fin: {
    rodada: 'R4', titulo: 'Extrato da semana', para: ['fin'],
    texto: [
      FATOS_R4,
      '- Os clientes entregues pagaram 100% do valor do contrato vigente. A AfroConnect pagou a compra complementar e a logística real (o estoque já estava pago).',
      '',
      'INSTRUÇÃO DO JOGO: concilie o recebido e o pago de cada pedido entregue com o R3 - Registro Comercial e os registros de Operações, e escreva o fechamento.',
    ].join('\n'),
  },
  R4pv: {
    rodada: 'R4', titulo: 'A voz do cliente', para: ['cs'],
    texto: [
      FATOS_R4,
      '',
      'Feedback dos clientes:',
      '- PED-001 (Ana Lima): "Os kits ficaram lindos e chegaram antes do prazo." Nota 5.',
      '- Pedido atrasado: "Chegou um dia depois do combinado e quase ficamos sem kits no evento." Nota 3.',
      '- Demais pedidos entregues, em ordem de número: o primeiro diz "Tudo certo, equipe atenciosa." Nota 5. O segundo diz "Bom produto, mas a comunicação podia ser mais rápida." Nota 4.',
      '',
      'INSTRUÇÃO DO JOGO: registre entregas e notas e responda ao cliente insatisfeito sem prometer nada que não foi aprovado.',
    ].join('\n'),
  },
};
Object.entries(CARTAS).forEach(([id, c]) => {
  c.id = id; c.tipo = 'carta';
  c.arquivo = `Carta ${c.rodada} - ${c.titulo}.md`;
});

// ---------------- MONTAGEM DAS RODADAS ----------------
const ctxTag = '[cole aqui as fontes: botão "Copiar contexto" no jogo, os arquivos abertos ou a leitura pelo conector]';
const nomeArea = k => (k === 'ceo' ? CEO_AREA : AREAS[k]);
const caminho = l => `${nomeArea(l.area).pasta}/${l.nome}`;
const DEC_TAG = '{{DECISAO}}';

function rodadaMesa(spec) {
  const carta = CARTAS[spec.carta];
  const ler = spec.ler || [];
  return {
    carta: spec.carta, ler, decisao: spec.decisao,
    passos: [
      `Leiam a carta da rodada: "${carta.titulo}". Só a sua mesa recebe.`,
      ler.length ? `Fontes de rodadas anteriores: ${ler.map(l => l.nome).join(', ')}. O botão "Copiar contexto" leva essas fontes para a IA.` : 'Fonte: o Manual. Nada nesta rodada depende de outra mesa.',
      'Prompt 1: a IA analisa e termina com a pergunta para o time.',
      `O time decide: ${spec.decisao.pergunta} Registrem a resposta nesta tela.`,
      'Prompt 2: com a decisão, a IA gera os arquivos e salva no Company Brain.',
    ],
    prompts: [
      { label: 'Prompt 1 · Analisar', texto: (a) => [
        `${spec.r} · MESA ${a.nome.toUpperCase()} · ${spec.tarefa.toUpperCase()}`,
        `Você é a IA da mesa ${a.nome} da AfroConnect (${a.cargo}). ${REGRA_RODADA} Não espere nem peça dados às outras mesas. Se faltar alguma fonte, use a regra do Manual e diga qual dado faltou.`,
        '',
        'CARTA DA RODADA:',
        `[cole a carta "${carta.titulo}", que está na tela da mesa e em ${a.pasta}/Caixa de entrada]`,
        '',
        'FONTES DO COMPANY BRAIN:',
        ...['00_Conhecimento/Manual_AfroConnect.md', ...ler.map(caminho)].map(x => `- ${x}`),
        ctxTag,
        '',
        'O QUE FAZER AGORA (só análise, ainda sem salvar):',
        ...spec.analisar.map((x, i) => `${i + 1}. ${x}`),
        '',
        'TERMINE A RESPOSTA COM ESTE BLOCO, PARA O TIME DA MESA:',
        `PARA O TIME DECIDIR: ${spec.decisao.pergunta}`,
        ...spec.decisao.opcoes.map(o => `${o} → efeito: (mostre o número que muda)`),
        'RECOMENDAÇÃO DA IA: (1 frase, citando a fonte)',
      ].join('\n') },
      { label: 'Prompt 2 · Decidir e salvar', decisao: true, texto: (a) => [
        `DECISÃO DO TIME: ${DEC_TAG}`,
        '',
        'Com essa decisão, gere agora os arquivos da rodada:',
        ...spec.gerar.map((x, i) => `${i + 1}. ${x}`),
      ].join('\n') + (spec.registro ? registroInstr(a, spec.r, spec.registro.nome, spec.registro.dica) : '')
        + `\n\nSalve na pasta ${a.pasta} (se não puder, me entregue o texto pronto para o Guardião salvar). Todo documento termina com as linhas:\naprendizado: (uma frase sobre o que a mesa aprendeu sobre Company Brain)\nfonte: (arquivos usados)\nNo fim da resposta, diga em 1 linha o que a próxima rodada vai poder usar destes arquivos.` },
    ],
    salvar: () => spec.salvar,
  };
}

// ---------------- ETAPAS ----------------
const STAGES = [
  {
    id: 'abertura', rodada: 'Abertura', titulo: 'O que é um Company Brain', fase: 'Nivelar', min: 5,
    conceito: {
      nome: 'Dado, informação e conhecimento',
      texto: 'Dado é um registro bruto ("200 kits"). Informação é o dado com contexto ("o Instituto Horizonte pediu 200 kits para o dia 10"). Conhecimento é saber o que fazer com isso ("a margem mínima é 30%"). Um Company Brain é o lugar único onde a empresa guarda conhecimento de um jeito que pessoas e IAs conseguem encontrar, entender e usar.',
      pergunta: 'Que conhecimento da sua área ainda vive só na cabeça das pessoas?',
    },
    ceo: ['Abra o telão e mostre o Company Brain com as pastas vazias e o cockpit "sem dados".', 'Pergunte: "Se uma IA começasse amanhã na sua empresa, ela saberia como vocês trabalham?"', 'Peça a cada mesa o Mapa da área: é o primeiro dado que entra no Company Brain.'],
    mesas: {
      _all: {
        passos: ['Escolham os papéis: Líder, Piloto da IA, Guardião dos dados, Porta-voz e Auditor.', 'Escrevam, sem IA, o Mapa da área: 3 coisas que a área precisa saber para trabalhar e onde isso está hoje (documento, sistema ou cabeça de alguém).', 'Respondam à pergunta do time nesta tela e o Guardião cria o arquivo na pasta da mesa.'],
        prompts: [{ label: 'Modelo do Mapa da área (escrito pela mesa)', texto: (a) => `# Mapa da área · ${a.nome}\nPapéis: Líder, Piloto da IA, Guardião, Porta-voz, Auditor (nomes ou apelidos)\n\n1. Precisamos saber: ... | Hoje está em: ...\n2. Precisamos saber: ... | Hoje está em: ...\n3. Precisamos saber: ... | Hoje está em: ...\n\naprendizado: (uma frase)` }],
        salvar: () => [{ nome: '00 - Mapa da área.md', match: '^00\\b.*mapa' }],
        decisao: { pergunta: 'Que conhecimento da área vive hoje só na cabeça de alguém?', opcoes: [] },
      },
    },
  },
  {
    id: 'prova1', rodada: 'Prova 1', titulo: 'IA sem contexto x IA com contexto', fase: 'Conscientizar', min: 5,
    conceito: {
      nome: 'Contexto e grounding',
      texto: 'Um modelo de IA aprendeu com dados públicos e não conhece a sua empresa. Dar instruções e documentos não é treinar o modelo: é ancorar a resposta em fontes (grounding). Sem fonte, a IA preenche lacunas com suposições.',
      pergunta: 'O que a IA passou a considerar quando recebeu o Manual? O que ela inventou antes?',
    },
    ceo: ['Leia a pergunta do cliente em voz alta.', 'Peça 2 respostas sem contexto e 2 com contexto. Compare no telão.'],
    mesas: {
      _all: {
        passos: ['Abram uma conversa NOVA e vazia na IA e colem a Pergunta da Prova 1. Anotem a resposta.', 'Na conversa da mesa: conectem o Company Brain (ou anexem 00_Conhecimento/Manual_AfroConnect.md) e colem o Prompt de instalação. A IA deve responder BAOBA-26 e 30%.', 'Repitam a pergunta, respondam à pergunta do time nesta tela e salvem a comparação no Company Brain.'],
        prompts: [{ label: 'Pergunta da Prova 1 (conversa vazia, depois a conversa da mesa)', texto: PROVA1 }, { label: 'Prompt de instalação', texto: (a) => installPrompt(a) },
          { label: 'Registro da comparação', texto: (a) => 'Compare as duas respostas à pergunta do cliente (sem contexto e com o Manual). Em até 5 linhas: o que mudou, que regra do Manual apareceu e o que a primeira resposta inventou.' + docInstr(a, '00 - Prova 1.md') }],
        salvar: () => [{ nome: '00 - Prova 1.md', match: '^00\\b.*prova' }],
        decisao: { pergunta: 'Com o Manual, o que a IA respondeu ao cliente?', opcoes: ['A) Aceitar o pedido', 'B) Recusar o pedido', 'C) Aceitar só com aprovação do CEO'] },
      },
    },
  },
  {
    id: 'conexao', rodada: 'Check-in', titulo: 'A IA escreve no Company Brain', fase: 'Conscientizar', min: 3,
    conceito: {
      nome: 'Fonte única, acesso e portabilidade',
      texto: 'O Company Brain é uma fonte única que qualquer IA autorizada consegue ler e, se tiver permissão, escrever. O conhecimento não fica preso numa ferramenta: se a IA mudar, a pasta continua. Este jogo só enxerga o que foi salvo na fonte.',
      pergunta: 'A sua IA conseguiu escrever direto na pasta ou foi preciso um humano salvar? O que isso muda?',
    },
    ceo: ['Mostre no telão as mesas fazendo check-in: o jogo só marca a mesa quando encontra o arquivo no Company Brain.'],
    mesas: {
      _all: {
        passos: ['Peçam à IA para criar o arquivo de check-in na pasta da mesa (prompt abaixo).', 'Se a IA não tiver permissão de escrita, o Guardião cria o arquivo com o texto que a IA gerou.', 'Respondam à pergunta do time e aguardem o selo "encontrado" nesta tela.'],
        prompts: [{ label: 'Check-in', texto: (a) => `Crie no Company Brain, na pasta ${a.pasta}, o arquivo "00 - Check-in Mesa ${a.n}.md" com o texto:\n\n# Check-in Mesa ${a.n} · ${a.nome}\nIA usada: (nome da IA)\nCódigo do Manual: (o código de verificação)\nO que a IA consegue fazer no Company Brain: (ler, escrever ou só ler o que colamos)\naprendizado: (uma frase sobre o que muda quando a IA lê a fonte da empresa)\n\nSe você não puder escrever na pasta, me entregue o texto pronto para eu salvar.` }],
        salvar: (a) => [{ nome: `00 - Check-in Mesa ${a.n}.md`, match: '^00\\b.*check-?in' }],
        decisao: { pergunta: 'Como a IA da mesa acessa o Company Brain?', opcoes: ['A) Lê e escreve na pasta', 'B) Só lê a pasta', 'C) Só lê o que a mesa cola'] },
      },
    },
  },
  {
    id: 'r1', rodada: 'R1', titulo: 'Rodada 1: vender e preparar', fase: 'Expandir', min: 11, cartas: ['R1com', 'R1ops', 'R1fin', 'R1pv'],
    conceito: {
      nome: 'Estrutura: entidades, chaves e metadados',
      texto: 'Um e-mail ou uma ficha de cliente são dados não estruturados; a linha do registro é dado estruturado. O que liga os dois é a chave do pedido (PED-001): sem chave única, a próxima área não consegue achar a informação. O nome do arquivo, a rodada e a pasta são metadados que ajudam pessoas e IAs a encontrar o que foi salvo.',
      pergunta: 'O que vocês salvaram hoje que outra área vai precisar achar na próxima rodada? Está com a chave certa?',
    },
    ceo: ['Leia em voz alta a fala da carta do Comercial. Cada mesa recebeu a própria carta e trabalha sozinha nesta rodada.', 'Circule perguntando: "O que vocês decidiram e onde isso ficou salvo?"', 'Lembre: o que cada mesa salvar agora é o que as outras vão usar na Rodada 2.'],
    mesas: {
      com: rodadaMesa({
        r: 'R1', tarefa: 'Vender', carta: 'R1com',
        analisar: ['Monte a proposta do PED-001 no padrão do Manual e calcule receita e margem estimada com 0%, 5% e 10% de desconto (use os custos e a reserva de estoque do Manual).', 'Diga quem precisa aprovar cada opção (o Comercial decide até 5%).', 'Sugira 5 oportunidades (PED-002 a PED-006) dentro da regra da carta.'],
        decisao: { pergunta: 'Qual desconto vocês oferecem ao Instituto Horizonte?', opcoes: ['A) 0%: preço cheio, com risco de perder o cliente', 'B) 5%: dentro da alçada do Comercial', 'C) 10%: o que a cliente pediu, com aprovação do CEO'] },
        gerar: ['"R1 - Proposta PED-001.md": proposta e e-mail de envio à cliente, com o desconto decidido pelo time.', 'REGISTRO com as 6 propostas (PED-001 a PED-006), todas com status Proposta.'],
        registro: { nome: 'R1 - Registro Comercial.md', dica: 'PED-001;Instituto Horizonte (educação);200;150;10;10;Proposta' },
        salvar: [{ nome: 'R1 - Proposta PED-001.md', match: '^r1\\b.*proposta' }, { nome: 'R1 - Registro Comercial.md', match: '^r1\\b.*registro', registro: true }],
      }),
      ops: rodadaMesa({
        r: 'R1', tarefa: 'Comprar o estoque mínimo', carta: 'R1ops',
        analisar: ['Calcule quantos kits do estoque ficam livres depois da reserva do Manual e quantos faltam para atender a previsão de 400 kits.', 'Para cada opção de compra, mostre o valor, quanto sai do caixa no dia 4 e o risco de prazo.', 'Liste o que vocês ainda não sabem (as propostas só chegam na próxima rodada).'],
        decisao: { pergunta: 'Quantos kits complementares vocês compram agora no PC-001?', opcoes: ['A) 80 kits: só a parte comprada do cliente grande', 'B) 140 kits: a previsão de 400 kits com folga para pedidos médios', 'C) Nenhum: esperar as vendas e comprar depois (a entrega passa do dia 4)'] },
        gerar: ['"R1 - Plano de capacidade.md": estoque livre, kits por dia e dia de início com e sem compra.', '"R1 - Pedido de compra PC-001.md": fornecedor, quantidade decidida, preço, valor total, data de chegada e pagamento.'],
        salvar: [{ nome: 'R1 - Plano de capacidade.md', match: '^r1\\b.*capacidade' }, { nome: 'R1 - Pedido de compra PC-001.md', match: '^r1\\b.*compra' }],
      }),
      fin: rodadaMesa({
        r: 'R1', tarefa: 'Gerar o balanço de abertura', carta: 'R1fin',
        analisar: ['Monte o balanço de abertura: caixa, estoque, contas a pagar e patrimônio.', 'Projete o caixa dia a dia (dias 1 a 11) com as regras de pagamento da carta, sem inventar pedidos: só entradas e saídas já conhecidas.', 'Para cada opção de reserva mínima, diga quanto sobra para compras na semana.'],
        decisao: { pergunta: 'Qual reserva mínima de caixa vocês fixam para a semana?', opcoes: ['A) R$5.000: mais espaço para comprar', 'B) R$10.000: equilíbrio entre compra e segurança', 'C) R$15.000: só compras pequenas até os clientes pagarem'] },
        gerar: ['"R1 - Balanço de abertura.md": balanço e a reserva mínima decidida.', '"R1 - Projeção de caixa.md": projeção da semana e os 4 critérios que o Financeiro vai usar nos pareceres da próxima rodada.'],
        salvar: [{ nome: 'R1 - Balanço de abertura.md', match: '^r1\\b.*balan' }, { nome: 'R1 - Projeção de caixa.md', match: '^r1\\b.*proje' }],
      }),
      cs: rodadaMesa({
        r: 'R1', tarefa: 'Criar o onboarding', carta: 'R1pv',
        analisar: ['Liste o que deu errado com o Instituto Horizonte no ano passado e o que um onboarding teria evitado.', 'Compare as 3 opções de contato: esforço da mesa, risco e o que o cliente percebe.', 'Diga que informações do cliente o onboarding precisa coletar e quando.'],
        decisao: { pergunta: 'Quantos contatos o onboarding garante a cada cliente?', opcoes: ['A) 2 contatos: confirmação e entrega', 'B) 4 marcos: boas-vindas, kickoff, aviso de expedição e pós-entrega', 'C) Contato diário até a entrega'] },
        gerar: ['"R1 - Playbook de onboarding.md": etapas, responsável, mensagem modelo e prazo de cada contato, com a cadência decidida.', '"R1 - Ficha do cliente PED-001.md": perfil, histórico, riscos e preferências do Instituto Horizonte.'],
        salvar: [{ nome: 'R1 - Playbook de onboarding.md', match: '^r1\\b.*onboarding' }, { nome: 'R1 - Ficha do cliente PED-001.md', match: '^r1\\b.*ficha' }],
      }),
    },
  },
  {
    id: 'r2', rodada: 'R2', titulo: 'Rodada 2: negociar e produzir', fase: 'Expandir', min: 11, cartas: ['R2com', 'R2ops', 'R2fin', 'R2pv'],
    conceito: {
      nome: 'Integração pela fonte',
      texto: 'Nesta rodada nenhuma mesa conversou com outra: tudo o que vocês usaram da outra área veio do Company Brain. É assim que áreas (e IAs) se integram sem reunião: quem produz salva com chave e formato combinados, quem usa lê da fonte. Se o arquivo da rodada anterior estava incompleto, a lacuna aparece agora.',
      pergunta: 'Que arquivo de outra mesa vocês usaram? Faltou alguma coisa nele?',
    },
    ceo: ['Cada mesa usa o que a Rodada 1 deixou no Company Brain. Ninguém precisa esperar ninguém.', 'A carta de Operações é silenciosa: o reajuste do fornecedor só chega às outras mesas pelo registro, na próxima rodada.', 'Pergunte a uma mesa: "Que arquivo de outra área vocês usaram? Estava completo?"'],
    mesas: {
      com: rodadaMesa({
        r: 'R2', tarefa: 'Negociar o contrato', carta: 'R2com',
        ler: [{ area: 'com', nome: 'R1 - Proposta PED-001.md', match: '^r1\\b.*proposta' }, { area: 'com', nome: 'R1 - Registro Comercial.md', match: '^r1\\b.*registro' }],
        analisar: ['Releia a sua proposta do PED-001 e o R1 - Registro Comercial. O que muda com a multa pedida pela cliente?', 'Para cada opção, calcule a multa máxima em reais (o pedido vale quantidade × preço × (1 − desconto)) e o risco se a entrega atrasar 2 dias, como no ano passado.', 'Classifique a resposta de cada cliente com o status do Manual.'],
        decisao: { pergunta: 'Vocês aceitam a multa por atraso pedida pela cliente?', opcoes: ['A) Aceitar 2% por dia de atraso', 'B) Aceitar com teto de 10% do valor do pedido', 'C) Recusar a multa e oferecer prioridade na produção'] },
        gerar: ['"R2 - Minuta de contrato PED-001.md": partes, objeto, quantidade, preço, desconto, prazo, pagamento e a cláusula de atraso decidida.', 'REGISTRO com os status: PED-001 a PED-004 e PED-006 Em negociação (aguardam o CEO) e PED-005 Recusado.'],
        registro: { nome: 'R2 - Registro Comercial.md', dica: 'PED-005;;;;;;Recusado' },
        salvar: [{ nome: 'R2 - Minuta de contrato PED-001.md', match: '^r2\\b.*(minuta|contrato)' }, { nome: 'R2 - Registro Comercial.md', match: '^r2\\b.*registro', registro: true }],
      }),
      ops: rodadaMesa({
        r: 'R2', tarefa: 'Produzir o que foi vendido', carta: 'R2ops',
        ler: [{ area: 'com', nome: 'R1 - Registro Comercial.md', match: '^r1\\b.*registro' }, { area: 'ops', nome: 'R1 - Pedido de compra PC-001.md', match: '^r1\\b.*compra' }, { area: 'ops', nome: 'R1 - Plano de capacidade.md', match: '^r1\\b.*capacidade' }],
        analisar: ['Para cada proposta do R1 - Registro Comercial, calcule kits do estoque (até a reserva), kits a comprar, custo da compra, logística (R$5 por kit), dia de início, previsão de entrega e viabilidade.', 'Mostre o custo do PED-001 antes e depois do reajuste da carta e o que muda em cada opção de resposta ao fornecedor.', 'Aponte os pedidos em risco de prazo.'],
        decisao: { pergunta: 'Como vocês tratam o reajuste do fornecedor?', opcoes: ['A) Aceitar R$130 e registrar o custo novo do PED-001', 'B) Usar mais estoque no PED-001 e tirar kits de outros pedidos', 'C) Buscar outro fornecedor (a entrega passa do dia 4)'] },
        gerar: ['"R2 - Plano de produção.md": tabela por pedido no padrão do Manual, com a resposta ao fornecedor decidida pelo time.', 'REGISTRO com uma linha por pedido, com o custo vigente.'],
        registro: { nome: 'R2 - Registro Operações.md', dica: 'PED-001;120;80;130;1000;9;Viável;' },
        salvar: [{ nome: 'R2 - Plano de produção.md', match: '^r2\\b.*produ' }, { nome: 'R2 - Registro Operações.md', match: '^r2\\b.*registro', registro: true }],
      }),
      fin: rodadaMesa({
        r: 'R2', tarefa: 'Aprovar a compra e dar parecer', carta: 'R2fin',
        ler: [{ area: 'ops', nome: 'R1 - Pedido de compra PC-001.md', match: '^r1\\b.*compra' }, { area: 'fin', nome: 'R1 - Balanço de abertura.md', match: '^r1\\b.*balan' }, { area: 'fin', nome: 'R1 - Projeção de caixa.md', match: '^r1\\b.*proje' }, { area: 'com', nome: 'R1 - Registro Comercial.md', match: '^r1\\b.*registro' }],
        analisar: ['Verifique se o pagamento do PC-001 no dia 4 respeita a reserva mínima que vocês decidiram na Rodada 1. Mostre o caixa do dia 4 com e sem a compra.', 'Para cada proposta do R1 - Registro Comercial, calcule receita, custo estimado (estoque até a reserva a R$80, o resto ao preço do PC-001, logística de R$5 por kit) e margem.', 'Diga o parecer de cada pedido pelas regras do Manual.'],
        decisao: { pergunta: 'Vocês aprovam o pedido de compra PC-001?', opcoes: ['A) Aprovar o pedido inteiro', 'B) Aprovar só a parte do cliente grande', 'C) Segurar até os clientes confirmarem'] },
        gerar: ['"R2 - Aprovação da compra PC-001.md": decisão do time, valor aprovado, condição e motivo.', 'REGISTRO com o parecer de cada proposta.'],
        registro: { nome: 'R2 - Registro Financeiro.md', dica: 'PED-001;Recomendo;;' },
        salvar: [{ nome: 'R2 - Aprovação da compra PC-001.md', match: '^r2\\b.*aprova' }, { nome: 'R2 - Registro Financeiro.md', match: '^r2\\b.*registro', registro: true }],
      }),
      cs: rodadaMesa({
        r: 'R2', tarefa: 'Fazer o onboarding do primeiro cliente', carta: 'R2pv',
        ler: [{ area: 'cs', nome: 'R1 - Playbook de onboarding.md', match: '^r1\\b.*onboarding' }, { area: 'cs', nome: 'R1 - Ficha do cliente PED-001.md', match: '^r1\\b.*ficha' }, { area: 'com', nome: 'R1 - Proposta PED-001.md', match: '^r1\\b.*proposta' }],
        analisar: ['Siga o playbook da Rodada 1: em que etapa o Instituto Horizonte está e qual é o próximo contato?', 'Para cada opção de pedido à cliente, diga o risco que ela reduz (lembre o atraso do ano passado).', 'Responda às perguntas da Ana Lima sem prometer preço ou prazo além da proposta.'],
        decisao: { pergunta: 'O que vocês pedem à cliente no kickoff?', opcoes: ['A) Arte do logo e lista de entrega até o dia 3', 'B) Só o endereço de entrega', 'C) Um contato de emergência e a aprovação da arte por escrito'] },
        gerar: ['"R2 - Onboarding Instituto Horizonte.md": e-mail de kickoff, checklist do que a cliente envia (com a decisão do time) e próximos marcos.', 'REGISTRO com a linha do PED-001.'],
        registro: { nome: 'R2 - Registro Pós-Vendas.md', dica: 'PED-001;Kickoff do onboarding realizado;;;;Não' },
        salvar: [{ nome: 'R2 - Onboarding Instituto Horizonte.md', match: '^r2\\b.*onboarding' }, { nome: 'R2 - Registro Pós-Vendas.md', match: '^r2\\b.*registro', registro: true }],
      }),
    },
  },
  {
    id: 'ceo', rodada: 'CEO', titulo: 'Checkpoint do CEO', fase: 'Expandir', min: 3,
    conceito: {
      nome: 'Indicadores e versão vigente',
      texto: 'Um indicador é uma conta feita sobre dados confiáveis, com o denominador à vista; "sem dados" quer dizer "ainda não registrado", não zero. E quando dois números disputam o mesmo campo (R$100 no parecer, R$130 no registro de Operações), vale a versão mais recente na fonte: decisão tomada com número antigo perde a validade.',
      pergunta: 'Que número o CEO só viu porque estava no Company Brain, e não numa conversa?',
    },
    ceo: ['Abra Decisões do CEO. O PED-001 deve mostrar margem abaixo de 30% e o alerta "Parecer feito com outro número": o Financeiro recomendou com R$100 e Operações registrou R$130.', 'Marque Revisar no PED-001 e aprove os pedidos com margem acima de 30% que os clientes aceitaram (PED-002 a PED-004). Registre no Company Brain.', 'As mesas salvam um briefing para você, só com os arquivos delas: leia um em voz alta.'],
    mesas: {
      _all: {
        ler: [{ area: '_self', nome: 'arquivos R1 e R2 da própria mesa', match: '^r[12]\\b' }],
        passos: ['Abram os arquivos que a sua mesa salvou nas Rodadas 1 e 2 (ou cliquem em "Copiar contexto").', 'Colem o prompt: a IA escreve o briefing para o CEO só com os arquivos da sua mesa.', 'O time responde à pergunta nesta tela e salva o briefing: o CEO decide lendo o Company Brain.'],
        prompts: [{ label: 'Briefing para o CEO', texto: (a) => `Você é a IA da mesa ${a.nome}. Use só os arquivos que a nossa mesa salvou nas Rodadas 1 e 2:\n${ctxTag}\n\nEscreva um briefing de 3 linhas para o CEO: 1) o que decidimos e salvamos; 2) o maior risco que vemos, com o número e o arquivo; 3) a decisão que pedimos ao CEO.\n\nTERMINE COM ESTE BLOCO, PARA O TIME:\nPARA O TIME DECIDIR: Que decisão vamos pedir ao CEO agora?\nA) Aprovar os pedidos como estão\nB) Revisar um pedido (qual e por quê)\nC) Esperar mais dados` + docInstr(a, 'R2 - Briefing para o CEO.md') }],
        salvar: () => [{ nome: 'R2 - Briefing para o CEO.md', match: '^r2\\b.*briefing' }],
        decisao: { pergunta: 'Que decisão vocês pedem ao CEO agora?', opcoes: ['A) Aprovar os pedidos como estão', 'B) Revisar um pedido (digam qual e por quê)', 'C) Esperar mais dados'] },
      },
    },
  },
  {
    id: 'r3', rodada: 'R3', titulo: 'Rodada 3: ajustar e expedir', fase: 'Expandir', min: 10, cartas: ['R3com', 'R3ops', 'R3fin', 'R3pv'],
    conceito: {
      nome: 'Rastreabilidade e citação',
      texto: 'Todo número que sustenta uma decisão precisa ter linhagem: de que arquivo veio, de que versão, quem validou. Quando a IA cita a fonte, qualquer pessoa consegue conferir. Confiança vem de evidência verificável, não da eloquência da resposta.',
      pergunta: 'Mostrem um número que vocês usaram nesta rodada e o arquivo exato de onde ele veio.',
    },
    ceo: ['As mesas leem a sua ata (05_Diretoria) e os registros da Rodada 2. Ninguém espera ninguém.', 'Quando o Comercial registrar o PED-001 revisado e a margem voltar a 30%, aprove o PED-001 em Decisões do CEO com a margem que você viu e registre.'],
    mesas: {
      com: rodadaMesa({
        r: 'R3', tarefa: 'Revisar o contrato', carta: 'R3com',
        ler: [{ area: 'ops', nome: 'R2 - Registro Operações.md', match: '^r2\\b.*registro' }, { area: 'ceo', nome: 'Decisões do CEO', match: 'registro ceo' }, { area: 'com', nome: 'R2 - Minuta de contrato PED-001.md', match: '^r2\\b.*(minuta|contrato)' }, { area: 'com', nome: 'R2 - Registro Comercial.md', match: '^r2\\b.*registro' }],
        analisar: ['Recalcule a margem do PED-001 com o custo do R2 - Registro Operações (cite a linha). Ela respeita os 30%?', 'Para cada opção de desconto, mostre receita, margem e quem precisa aprovar.', 'Liste os pedidos que o CEO aprovou: esses viram Aceito agora.'],
        decisao: { pergunta: 'Qual desconto final vocês propõem para o PED-001?', opcoes: ['A) 0%, com entrega garantida até o dia 10', 'B) 3%, pedindo ao CEO para aceitar margem menor', 'C) Manter 10% e não mudar o contrato'] },
        gerar: ['"R3 - Aditivo PED-001.md": aditivo ao contrato com o desconto decidido e a entrega garantida, para o CEO aprovar.', 'REGISTRO: o PED-001 com o desconto novo e status Em negociação (até o CEO aprovar) e os pedidos aprovados pelo CEO como Aceito.'],
        registro: { nome: 'R3 - Registro Comercial.md', dica: 'PED-001;Instituto Horizonte (educação);200;150;0;10;Em negociação' },
        salvar: [{ nome: 'R3 - Aditivo PED-001.md', match: '^r3\\b.*aditivo' }, { nome: 'R3 - Registro Comercial.md', match: '^r3\\b.*registro', registro: true }],
      }),
      ops: rodadaMesa({
        r: 'R3', tarefa: 'Expedir', carta: 'R3ops',
        ler: [{ area: 'ceo', nome: 'Decisões do CEO', match: 'registro ceo' }, { area: 'ops', nome: 'R2 - Plano de produção.md', match: '^r2\\b.*produ' }, { area: 'ops', nome: 'R2 - Registro Operações.md', match: '^r2\\b.*registro' }, { area: 'cs', nome: 'R2 - Onboarding Instituto Horizonte.md', match: '^r2\\b.*onboarding' }],
        analisar: ['Liste os pedidos aprovados pelo CEO e a sequência de produção e expedição (saídas nos dias 6 e 9).', 'Para cada opção sobre o PED-001, mostre o dia previsto de entrega e o risco (produzir sem aprovação x atrasar um cliente que já sofreu atraso).', 'Confira no onboarding do Pós-Vendas o que a cliente precisa enviar antes da produção.'],
        decisao: { pergunta: 'O PED-001 ainda não foi aprovado. Vocês começam a produzir mesmo assim?', opcoes: ['A) Sim, para garantir o dia 10 (risco de produzir sem aprovação)', 'B) Não, só depois da aprovação (risco de atraso)', 'C) Começar só com o estoque e esperar a aprovação para usar a compra'] },
        gerar: ['"R3 - Ordem de expedição.md": pedido, kits, dia de produção, dia de saída e transporte, com a decisão do time sobre o PED-001.', 'REGISTRO só com os pedidos cuja previsão de entrega mudou.'],
        registro: { nome: 'R3 - Registro Operações.md', dica: 'PED-001;;;;;9;Viável;' },
        salvar: [{ nome: 'R3 - Ordem de expedição.md', match: '^r3\\b.*(ordem|expedi)' }, { nome: 'R3 - Registro Operações.md', match: '^r3\\b.*registro', registro: true }],
      }),
      fin: rodadaMesa({
        r: 'R3', tarefa: 'Revisar o parecer', carta: 'R3fin',
        ler: [{ area: 'ops', nome: 'R2 - Registro Operações.md', match: '^r2\\b.*registro' }, { area: 'fin', nome: 'R2 - Registro Financeiro.md', match: '^r2\\b.*registro' }, { area: 'fin', nome: 'R2 - Aprovação da compra PC-001.md', match: '^r2\\b.*aprova' }, { area: 'ceo', nome: 'Decisões do CEO', match: 'registro ceo' }],
        analisar: ['Compare o custo do PED-001 que vocês usaram no parecer da Rodada 2 com o do R2 - Registro Operações. Qual é a versão vigente?', 'Refaça a margem de cada pedido com o custo vigente e diga o maior desconto que mantém 30% no PED-001.', 'Compare as 3 regras: qual teria evitado o erro desta semana?'],
        decisao: { pergunta: 'Qual regra vocês propõem para os próximos pareceres?', opcoes: ['A) Parecer só com a versão vigente do registro de Operações, citando o arquivo', 'B) Parecer com custo padrão e revisão quando o custo mudar', 'C) Parecer só depois de a compra ser confirmada'] },
        gerar: ['"R3 - Parecer revisado.md": margem antes e depois, parecer novo, a regra decidida pelo time e o desconto máximo do PED-001.', 'REGISTRO só com os pareceres que mudaram.'],
        registro: { nome: 'R3 - Registro Financeiro.md', dica: 'PED-001;Segurar;;' },
        salvar: [{ nome: 'R3 - Parecer revisado.md', match: '^r3\\b.*parecer' }, { nome: 'R3 - Registro Financeiro.md', match: '^r3\\b.*registro', registro: true }],
      }),
      cs: rodadaMesa({
        r: 'R3', tarefa: 'Atender e avisar a expedição', carta: 'R3pv',
        ler: [{ area: 'ops', nome: 'R2 - Registro Operações.md', match: '^r2\\b.*registro' }, { area: 'ceo', nome: 'Decisões do CEO', match: 'registro ceo' }, { area: 'cs', nome: 'R2 - Onboarding Instituto Horizonte.md', match: '^r2\\b.*onboarding' }],
        analisar: ['Consulte o Manual (materiais sustentáveis): o que a empresa pode e o que não pode prometer?', 'Para cada opção de resposta ao PED-004, diga o impacto para o cliente e o que Operações precisa confirmar na próxima rodada.', 'Liste os pedidos aprovados pelo CEO e a previsão de entrega de cada um (R2 - Registro Operações).'],
        decisao: { pergunta: 'Como vocês respondem ao pedido de embalagem sem plástico?', opcoes: ['A) Aceitar como cortesia, sem custo extra', 'B) Oferecer como opcional, com custo e prazo a confirmar por Operações', 'C) Recusar nesta entrega e oferecer no próximo pedido'] },
        gerar: ['"R3 - Atendimento PED-004.md": resposta ao cliente com a decisão do time e a solicitação registrada para Operações.', '"R3 - Avisos de expedição.md": uma mensagem curta por cliente aprovado, com a previsão do registro de Operações.', 'REGISTRO com o contato de cada cliente avisado.'],
        registro: { nome: 'R3 - Registro Pós-Vendas.md', dica: 'PED-004;Pedido de embalagem sem plástico registrado;;;;Não' },
        salvar: [{ nome: 'R3 - Atendimento PED-004.md', match: '^r3\\b.*atendimento' }, { nome: 'R3 - Avisos de expedição.md', match: '^r3\\b.*aviso' }, { nome: 'R3 - Registro Pós-Vendas.md', match: '^r3\\b.*registro', registro: true }],
      }),
    },
  },
  {
    id: 'r4', rodada: 'R4', titulo: 'Rodada 4: entregar, receber e medir', fase: 'Expandir', min: 9, cartas: ['R4com', 'R4ops', 'R4fin', 'R4pv'],
    conceito: {
      nome: 'Previsto x realizado; números x histórias',
      texto: 'Previsão não é fato: só a entrega gera receita. Caixa não é resultado: o estoque já pago é custo, mas não sai do caixa. E o feedback do cliente também é dado (não estruturado): é ele que explica por que os números ficaram como ficaram.',
      pergunta: 'Que documento qualitativo (e-mail, reclamação, comunicado) explica melhor um número do cockpit?',
    },
    ceo: ['Cada mesa recebe os fatos da semana na própria carta: entregas, custos, extrato e a voz dos clientes.', 'Se ainda não aprovou a revisão do PED-001, aprove agora em Decisões do CEO.', 'Avise: o pitch começa no fim desta etapa.'],
    mesas: {
      com: rodadaMesa({
        r: 'R4', tarefa: 'Fechar a semana comercial', carta: 'R4com',
        ler: [{ area: 'com', nome: 'R3 - Registro Comercial.md', match: '^r3\\b.*registro' }, { area: 'ceo', nome: 'Decisões do CEO', match: 'registro ceo' }, { area: 'com', nome: 'R3 - Aditivo PED-001.md', match: '^r3\\b.*aditivo' }],
        analisar: ['Confira em 05_Diretoria se o CEO aprovou a revisão do PED-001. Se aprovou, ele vira Aceito.', 'Calcule pipeline (propostas em aberto), carteira (aceitos e aprovados) e conversão, mostrando o denominador.', 'Compare as 3 oportunidades da próxima semana: valor, chance e o que o Company Brain já sabe de cada cliente.'],
        decisao: { pergunta: 'Qual oportunidade vocês priorizam na próxima semana?', opcoes: ['A) Recompra do PED-002 (cliente satisfeito)', 'B) PED-006 (proposta em negociação)', 'C) Um cliente novo do mesmo segmento do Instituto Horizonte'] },
        gerar: ['"R4 - Resumo comercial.md": pipeline, carteira, conversão, o que a semana ensinou sobre prometer prazo e a prioridade decidida.', 'REGISTRO só com o PED-001 (Aceito, se o CEO aprovou a revisão).'],
        registro: { nome: 'R4 - Registro Comercial.md', dica: 'PED-001;Instituto Horizonte (educação);200;150;0;10;Aceito' },
        salvar: [{ nome: 'R4 - Resumo comercial.md', match: '^r4\\b.*resumo' }, { nome: 'R4 - Registro Comercial.md', match: '^r4\\b.*registro', registro: true }],
      }),
      ops: rodadaMesa({
        r: 'R4', tarefa: 'Medir o custo real', carta: 'R4ops',
        ler: [{ area: 'com', nome: 'R3 - Registro Comercial.md', match: '^r3\\b.*registro' }, { area: 'ops', nome: 'R3 - Ordem de expedição.md', match: '^r3\\b.*(ordem|expedi)' }, { area: 'ops', nome: 'R2 - Registro Operações.md', match: '^r2\\b.*registro' }],
        analisar: ['Identifique o pedido atrasado pela regra da carta (maior pedido aprovado depois do PED-001).', 'Calcule o custo real de cada pedido entregue: custo previsto vigente, mais R$150 no atrasado. Mostre o desvio.', 'Para cada opção de mudança no processo, diga que atraso desta semana ela teria evitado.'],
        decisao: { pergunta: 'Qual mudança no processo evita o próximo atraso?', opcoes: ['A) Reservar capacidade para pedidos médios', 'B) Confirmar compra e frete antes de aceitar o prazo', 'C) Avisar o cliente com 48 horas de antecedência de qualquer risco'] },
        gerar: ['"R4 - Relatório de expedição.md": pedido, dia, custo previsto, custo real, desvio, motivo e a mudança decidida.', 'REGISTRO com o custo real de cada pedido entregue.'],
        registro: { nome: 'R4 - Registro Operações.md', dica: 'PED-001;;;;;;;21000' },
        salvar: [{ nome: 'R4 - Relatório de expedição.md', match: '^r4\\b.*(relat|expedi)' }, { nome: 'R4 - Registro Operações.md', match: '^r4\\b.*registro', registro: true }],
      }),
      fin: rodadaMesa({
        r: 'R4', tarefa: 'Conciliar e fechar', carta: 'R4fin',
        ler: [{ area: 'com', nome: 'R3 - Registro Comercial.md', match: '^r3\\b.*registro' }, { area: 'ops', nome: 'R2 - Registro Operações.md', match: '^r2\\b.*registro' }, { area: 'ops', nome: 'R3 - Registro Operações.md', match: '^r3\\b.*registro' }, { area: 'fin', nome: 'R3 - Parecer revisado.md', match: '^r3\\b.*parecer' }],
        analisar: ['Para cada pedido entregue: recebido = valor do contrato vigente (R3 - Registro Comercial); pago = compra complementar + logística real (mais R$150 no atrasado). O estoque já estava pago.', 'Calcule receita, custo, resultado, margem e caixa líquido da semana. Explique em 2 frases por que resultado e caixa são diferentes.', 'Revise o parecer do PED-001 com o contrato vigente.'],
        decisao: { pergunta: 'Que número vocês levam ao CEO como principal resultado da semana?', opcoes: ['A) Resultado (lucro) da semana', 'B) Caixa líquido', 'C) Margem do cliente âncora'] },
        gerar: ['"R4 - Fechamento.md": tabela por pedido, totais e o número principal decidido pelo time, com a explicação.', 'REGISTRO com recebido e pago de cada pedido entregue e o parecer final do PED-001.'],
        registro: { nome: 'R4 - Registro Financeiro.md', dica: 'PED-001;Recomendo;30000;11400' },
        salvar: [{ nome: 'R4 - Fechamento.md', match: '^r4\\b.*fechamento' }, { nome: 'R4 - Registro Financeiro.md', match: '^r4\\b.*registro', registro: true }],
      }),
      cs: rodadaMesa({
        r: 'R4', tarefa: 'Ouvir o cliente', carta: 'R4pv',
        ler: [{ area: 'cs', nome: 'R3 - Avisos de expedição.md', match: '^r3\\b.*aviso' }, { area: 'com', nome: 'R3 - Registro Comercial.md', match: '^r3\\b.*registro' }, { area: 'cs', nome: 'R2 - Onboarding Instituto Horizonte.md', match: '^r2\\b.*onboarding' }],
        analisar: ['Registre as entregas (dia e kits) de cada pedido aprovado, com a regra da carta.', 'Calcule pontualidade e satisfação média, mostrando o tamanho da amostra.', 'Para cada opção de resposta ao cliente com nota 3, diga o custo e o que precisa de aprovação.'],
        decisao: { pergunta: 'O que vocês oferecem ao cliente que deu nota 3?', opcoes: ['A) Pedido de desculpas e prioridade no próximo pedido', 'B) Desconto de 5% no próximo pedido', 'C) Ligação do CEO e plano de melhoria por escrito'] },
        gerar: ['"R4 - Resposta ao cliente.md": resposta ao cliente insatisfeito com a decisão do time, sem prometer o que não foi aprovado.', 'REGISTRO com entregas, notas e ocorrências.'],
        registro: { nome: 'R4 - Registro Pós-Vendas.md', dica: 'PED-001;Entrega confirmada;9;200;5;Não' },
        salvar: [{ nome: 'R4 - Resposta ao cliente.md', match: '^r4\\b.*resposta' }, { nome: 'R4 - Registro Pós-Vendas.md', match: '^r4\\b.*registro', registro: true }],
      }),
    },
  },
  {
    id: 'pitch', rodada: 'Demo Day', titulo: 'Demo Day: pitch de 2 minutos', fase: 'Expandir', min: 7,
    conceito: {
      nome: 'Do dado à narrativa com evidência',
      texto: 'Um bom pitch mostra a fonte, não só o texto da IA: o arquivo criado, a informação de outra área que mudou o trabalho numa rodada seguinte e um número antes e depois. É assim que um Company Brain vira decisão.',
      pergunta: 'Qual foi o momento em que a fonte única evitou um erro na sua mesa?',
    },
    ceo: ['Na sala de controle, clique na mesa que vai apresentar: o telão mostra os arquivos dela e um cronômetro de 2 minutos.', 'Enquanto uma mesa apresenta, as outras registram perguntas e aprendizados.'],
    mesas: {
      _all: {
        passos: ['Colem o prompt do pitch: a IA monta 3 telas só com os arquivos da sua mesa.', 'Na sua vez (2 min): o que decidiram, o arquivo de outra mesa que usaram numa rodada seguinte e um número antes e depois.', 'Enquanto as outras apresentam, anotem 1 pergunta e 1 aprendizado de cada uma. Respondam à pergunta do time nesta tela.'],
        prompts: [{ label: 'Pitch', texto: (a) => pitchPrompt(a) }, { label: 'Notas dos pitches', texto: (a) => `# Notas dos pitches · Mesa ${a.n} ${a.nome}\n- Mesa ...: pergunta: ... | aprendizado: ...\n- Mesa ...: pergunta: ... | aprendizado: ...\n- Mesa ...: pergunta: ... | aprendizado: ...` + docInstr(a, `Demo Day - Notas da Mesa ${a.n}.md`) }],
        salvar: (a) => [{ nome: `Pitch Mesa ${a.n}.md`, match: '^pitch\\b' }, { nome: `Demo Day - Notas da Mesa ${a.n}.md`, match: '^demo day\\b.*notas' }],
        decisao: { pergunta: 'Qual arquivo de outra mesa mais ajudou vocês numa rodada seguinte?', opcoes: [] },
      },
    },
  },
  {
    id: 'cockpit', rodada: 'Final', titulo: 'Cockpit executivo e RAG', fase: 'Expandir', min: 6,
    conceito: {
      nome: 'RAG: recuperar para gerar',
      texto: 'RAG (Retrieval Augmented Generation) é como uma IA corporativa usa o Company Brain: 1) os documentos são quebrados em trechos e indexados; 2) para cada pergunta, o sistema recupera os trechos mais relevantes; 3) esses trechos entram no prompt; 4) a IA gera a resposta citando as fontes. Sem um Company Brain organizado, não há o que recuperar.',
      pergunta: 'Que pergunta da sua empresa você gostaria de fazer a um Company Brain amanhã?',
    },
    ceo: ['Mostre o antes e depois, as decisões das mesas e os aprendizados por etapa.', 'Faça 1 ou 2 perguntas em "Pergunte ao Company Brain": mostre os trechos recuperados e o prompt aumentado.', 'Leia os próximos passos propostos pelas mesas, escolha 3 e anuncie com responsável e prazo. Feche com o desafio de 7 dias.'],
    mesas: {
      _all: {
        passos: ['Façam uma pergunta da sua área em "Pergunte ao Company Brain" (nesta tela).', 'Proponham 1 próximo passo para a área, com responsável e prazo, citando a fonte que o justifica.', 'Respondam à pergunta do time e salvem a proposta: o CEO escolhe 3 para anunciar.'],
        prompts: [{ label: 'Próximo passo da área', texto: (a) => `Com base no cockpit e no Company Brain:\n${ctxTag}\n\nProponha 1 próximo passo para a área ${a.nome}: o que fazer, responsável, prazo e o arquivo que justifica. Inclua a pergunta que fizemos ao Company Brain e o que ele respondeu.` + docInstr(a, 'Final - Próximo passo da área.md') }],
        salvar: () => [{ nome: 'Final - Próximo passo da área.md', match: '^final\\b.*pr.ximo passo' }],
        decisao: { pergunta: 'Qual próximo passo vocês propõem para a área?', opcoes: [] },
      },
    },
  },
];
function pitchPrompt(a) {
  return `Com base nos arquivos da mesa ${a.nome} no Company Brain:\n${ctxTag}\n\nMonte um pitch de 2 minutos em 3 telas: 1) o que decidimos e o arquivo que criamos; 2) o arquivo de outra mesa que usamos numa rodada seguinte e o que ele mudou (cite o arquivo); 3) um número antes e depois e o nosso aprendizado sobre Company Brain. Salve como "Pitch Mesa ${a.n}.md".\naprendizado: (uma frase)`;
}

// ---------------- RODADAS EXTRAS (sob demanda do mediador) ----------------
// As mesas do alvo recebem a tarefa; as demais avaliam o impacto na própria área. Ninguém depende de ninguém na mesma rodada.
const EXTRA_MODELOS = [
  {
    id: 'pedido-urgente', titulo: 'Pedido urgente', min: 6, registro: true,
    geral: 'Um cliente novo (Feira Kalunga, fictícia) pediu 30 kits a R$150, com 5% de desconto, para entrega no dia 6. O pedido será o PED-007.',
    areas: {
      com: 'Monte a proposta do PED-007 com os dados da situação e registre com status Proposta.',
      ops: 'Com o seu último plano no Company Brain, verifique estoque, compra e capacidade para o PED-007 sem prejudicar os pedidos aprovados e registre o plano.',
      fin: 'Estime a margem do PED-007 com os custos do Manual (estoque livre a R$80 ou compra a R$100) e registre o parecer.',
      cs: 'Escreva a ficha do novo cliente e o onboarding do PED-007, com os riscos de um prazo curto, e registre o contato.',
    },
    pergunta: 'O PED-007 cabe sem prejudicar quem já comprou?', opcoes: ['A) Sim, como foi pedido', 'B) Sim, com outro prazo', 'C) Não, recusar com cuidado'],
    conceito: { nome: 'Processo novo, mesma estrutura', texto: 'Quando chega algo fora do roteiro, um Company Brain organizado não precisa de pasta nova nem de planilha paralela: a mesma chave (PED-007), os mesmos registros e as mesmas regras fazem o processo rodar, e cada área responde sozinha com os mesmos dados.', pergunta: 'O que permitiu responder rápido a um pedido que não estava no plano?' },
  },
  {
    id: 'concorrente', titulo: 'Concorrente baixou o preço', min: 5, registro: false,
    geral: 'Um concorrente anunciou kits 15% mais baratos. Os clientes com propostas em aberto começaram a perguntar.',
    areas: {
      com: 'Escreva a estratégia de resposta para as propostas em aberto, sem dar desconto que derrube a margem mínima.',
      ops: 'Liste 2 alternativas para reduzir custo e o impacto de cada uma no prazo.',
      fin: 'Calcule o desconto máximo de cada pedido em aberto que ainda respeita 30% de margem.',
      cs: 'Escreva uma mensagem de retenção para os clientes aprovados, destacando o que não está no preço.',
    },
    pergunta: 'Qual é a resposta da área ao concorrente?', opcoes: ['A) Manter preço e reforçar valor', 'B) Dar desconto dentro da margem', 'C) Mudar o produto ou o prazo'],
    conceito: { nome: 'Conhecimento acionável', texto: 'Dados organizados viram resposta rápida: a mesma fonte que registrou custos e margens permite calcular, em minutos, até onde a empresa pode ir.', pergunta: 'Que número do Company Brain mais ajudou a decidir?' },
  },
  {
    id: 'auditoria', titulo: 'Auditoria cruzada do Company Brain', min: 5, registro: false,
    geral: 'Cada mesa audita os arquivos que outra mesa salvou nas rodadas anteriores: nome, chave do pedido, formato do registro, linha "fonte" e aprendizado.',
    areas: {
      com: 'Audite os arquivos de Operações das rodadas anteriores e aponte 2 correções.',
      ops: 'Audite os arquivos do Financeiro das rodadas anteriores e aponte 2 correções.',
      fin: 'Audite os arquivos do Pós-Vendas das rodadas anteriores e aponte 2 correções.',
      cs: 'Audite os arquivos do Comercial das rodadas anteriores e aponte 2 correções.',
    },
    pergunta: 'Qual é a correção mais importante que vocês encontraram?', opcoes: [],
    conceito: { nome: 'Qualidade de dados', texto: 'Completude, consistência, padrão de nomes e fonte citada decidem se a IA consegue usar um dado. Um Company Brain bagunçado recupera a coisa errada.', pergunta: 'Qual erro de qualidade mais atrapalharia uma IA a responder certo?' },
  },
  {
    id: 'reclamacao', titulo: 'Reclamação pública', min: 5, registro: false,
    geral: 'Um cliente publicou nas redes: "Os kits chegaram, mas ninguém avisou do atraso." (fictício)',
    areas: {
      com: 'Avalie o impacto nas propostas em aberto e o que dizer aos clientes que ainda vão decidir.',
      ops: 'Investigue no Company Brain a causa raiz do atraso (prazos, registros e avisos das rodadas anteriores).',
      fin: 'Estime o custo de uma compensação e o efeito na margem do pedido.',
      cs: 'Escreva a resposta pública e o plano de contato com o cliente.',
    },
    pergunta: 'Que registro teria evitado essa reclamação?', opcoes: [],
    conceito: { nome: 'Dado não estruturado também é dado', texto: 'Reclamações, e-mails e posts explicam o que os números não mostram. Guardados no Company Brain, viram contexto para a próxima decisão.', pergunta: 'Que registro teria evitado essa reclamação?' },
  },
  {
    id: 'boato', titulo: 'Boato no corredor', min: 4, registro: false,
    geral: 'Corre no corredor que o PED-002 foi cancelado e que o fornecedor vai atrasar. Ninguém sabe de onde veio.',
    areas: {},
    todas: 'Verifique no Company Brain o que é fato e o que é boato sobre o trabalho da sua mesa. Registre a evidência (arquivo e linha) e o que a mesa teria feito se acreditasse no boato.',
    pergunta: 'O boato é fato?', opcoes: ['A) Fato, com evidência no Company Brain', 'B) Boato, sem evidência', 'C) Não dá para saber com o que está salvo'],
    conceito: { nome: 'Fonte da verdade x boato', texto: 'Informação sem fonte circula mais rápido que informação verificada. A regra do Company Brain é simples: antes de agir, confira a fonte.', pergunta: 'Quanto tempo a mesa levou para separar fato de boato?' },
  },
  {
    id: 'pergunta', titulo: 'Pergunta do CEO', min: 4, registro: false,
    geral: 'Qual é hoje o maior risco do nosso negócio e o que fazemos esta semana para reduzi-lo?',
    areas: {},
    todas: 'Responda à pergunta do CEO usando só o Company Brain e citando a fonte.',
    pergunta: 'Qual é o maior risco do negócio, na visão da mesa?', opcoes: [],
    conceito: { nome: 'Perguntar ao Company Brain', texto: 'Uma boa pergunta, feita sobre uma fonte organizada, produz respostas comparáveis entre áreas. É o primeiro passo para um RAG corporativo.', pergunta: 'As quatro mesas responderam com a mesma fonte? Onde divergiram?' },
  },
];
const EXTRA_CONCEITO = { nome: 'Company Brain vivo', texto: 'Um Company Brain não é um arquivo morto: novas perguntas e ações chegam a qualquer momento, e a mesma fonte responde a todas.', pergunta: 'O que a mesa precisou buscar no Company Brain para responder?' };

function extraStageMesa(extra, areaKey) {
  const a = AREAS[areaKey];
  const n = extra.n;
  const alvo = !extra.alvos || !extra.alvos.length || extra.alvos.includes(areaKey);
  const tarefa = alvo
    ? (extra.areas && extra.areas[areaKey]) || extra.todas || 'Responda à situação usando só o Company Brain e citando a fonte.'
    : 'Avalie o impacto da situação na sua área usando só o que já está no Company Brain: 1 risco, 1 ação e 1 pergunta para a próxima rodada.';
  const decisao = alvo
    ? { pergunta: extra.pergunta || 'Qual é a resposta do time à situação?', opcoes: extra.opcoes || [] }
    : { pergunta: 'Qual é o maior risco desta situação para a área de vocês?', opcoes: [] };
  const nome = alvo ? `EX${n} - ${extra.titulo} - ${a.nome}.md` : `EX${n} - Impacto - ${a.nome}.md`;
  const salvar = [{ nome, match: `^ex${n}\\b(?!.*registro)` }];
  let p2 = `DECISÃO DO TIME: ${DEC_TAG}\n\nCom essa decisão, escreva a resposta da mesa em até 10 linhas, com as contas e a fonte.` + docInstr(a, nome);
  if (alvo && extra.registro) {
    p2 += registroInstr(a, `EX${n}`, `EX${n} - Registro ${a.nome}.md`, null);
    salvar.push({ nome: `EX${n} - Registro ${a.nome}.md`, match: `^ex${n}\\b.*registro`, registro: true });
  }
  const p1 = [
    `RODADA EXTRA ${n} · MESA ${a.nome.toUpperCase()} · ${extra.titulo.toUpperCase()}`,
    `Você é a IA da mesa ${a.nome} da AfroConnect. Nesta rodada extra a mesa trabalha sozinha, com a situação abaixo e o que já está no Company Brain. Não espere nem peça dados às outras mesas.`,
    '',
    extra.geral ? `SITUAÇÃO: ${extra.geral}` : 'SITUAÇÃO: (leia a situação lançada pelo mediador)',
    `TAREFA DA MESA: ${tarefa}`,
    '',
    'FONTES DO COMPANY BRAIN:',
    ctxTag,
    '',
    'Analise e mostre as contas, citando a fonte. TERMINE COM ESTE BLOCO, PARA O TIME DA MESA:',
    `PARA O TIME DECIDIR: ${decisao.pergunta}`,
    ...(decisao.opcoes.length ? decisao.opcoes.map(o => `${o} → efeito: (mostre o que muda)`) : ['(proponha 2 ou 3 respostas possíveis)']),
    'RECOMENDAÇÃO DA IA: (1 frase, citando a fonte)',
  ].join('\n');
  return {
    passos: [extra.geral ? `Situação: ${extra.geral}` : 'Leiam a situação lançada pelo mediador.', `Tarefa da mesa: ${tarefa}`, 'Prompt 1: a IA analisa e termina com a pergunta para o time.', `O time decide: ${decisao.pergunta} Registrem a resposta nesta tela.`, 'Prompt 2: a IA escreve a resposta e salva no Company Brain.'],
    prompts: [{ label: 'Prompt 1 · Analisar', texto: p1 }, { label: 'Prompt 2 · Decidir e salvar', decisao: true, texto: p2 }],
    salvar, decisao, ler: [], carta: null, alvo,
  };
}

const DESAFIO7 = [
  ['Dia 1', 'Crie a pasta do seu negócio com uma subpasta por área.'],
  ['Dia 2', 'Escreva o seu manual: quem somos, o que vendemos, para quem.'],
  ['Dia 3', 'Registre 5 regras que hoje só existem na sua cabeça.'],
  ['Dia 4', 'Mapeie quem entrega o quê para quem.'],
  ['Dia 5', 'Crie um registro com uma linha por pedido, projeto ou cliente.'],
  ['Dia 6', 'Conecte uma IA à pasta e peça uma tarefa real.'],
  ['Dia 7', 'Faça a mesma pergunta em outra IA usando a mesma pasta. Compare.'],
];

const PERGUNTAS_CEO = [
  'Por que a margem do PED-001 caiu e o que fizemos a respeito?',
  'Qual o maior desconto que respeita a margem mínima com o custo atual?',
  'Por que o caixa é maior que o resultado?',
  'O que o histórico do cliente âncora ensinou?',
  'Que decisões das mesas mudaram os números?',
];

function stageMesa(stage, areaKey) {
  if (stage && stage.extra) return extraStageMesa(stage.extra, areaKey);
  const a = AREAS[areaKey];
  const m = (stage.mesas && (stage.mesas[areaKey] || stage.mesas._all)) || { passos: [] };
  const prompts = (m.prompts || []).map(p => ({ label: p.label, decisao: !!p.decisao, texto: typeof p.texto === 'function' ? p.texto(a) : p.texto }));
  const salvar = typeof m.salvar === 'function' ? m.salvar(a) : (m.salvar || []);
  const ler = (m.ler || []).map(l => (l.area === '_self' ? { ...l, area: areaKey } : l));
  return { passos: m.passos || [], prompts, salvar, decisao: m.decisao || null, ler, carta: m.carta || null };
}

module.exports = { CODE, PARAMS, AREAS, CEO_AREA, AREA_KEYS, VALORES, COL_DESC, PROVA1, CARTAS, STAGES, EXTRA_MODELOS, EXTRA_CONCEITO, DESAFIO7, PERGUNTAS_CEO, REGRA_RODADA, DEC_TAG, installPrompt, stageMesa, extraStageMesa };
