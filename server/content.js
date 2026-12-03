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
  previsao: 'dia previsto de entrega', viabilidade: VALORES.viabilidade.join(' | '), custo_real: 'R$ total (só na Rodada 3)',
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

// ---------------- CARTAS E BRIEFINGS ----------------
// Cartas (A a E) movem a história. Briefings dão a cada mesa um ponto de partida próprio, sem esperar as outras.
const CARTAS = {
  A: {
    id: 'A', tipo: 'carta', titulo: 'Um cliente grande na porta', para: ['com'], arquivo: 'Carta A - E-mail do Instituto Horizonte.md',
    fala: 'Bom dia, AfroConnect! Hoje é o dia 1 do nosso calendário. Temos estoque, capacidade e um cliente grande na porta. Lembrem: só vale o que está no Company Brain.',
    texto: [
      'De: Ana Lima <compras@horizonte.exemplo>',
      'Para: comercial@afroconnect.exemplo',
      'Assunto: Pedido de 200 kits para o nosso encontro anual',
      '',
      'Olá, equipe AfroConnect!',
      'Precisamos de 200 kits corporativos personalizados para o nosso encontro anual. Conseguem fazer a R$150 por kit, com 10% de desconto, e entregar até o dia 10? Podemos pagar 50% na confirmação e 50% na entrega.',
      'Fico no aguardo da proposta.',
      'Ana Lima · Compras · Instituto Horizonte (fictício)',
      '',
      'INSTRUÇÃO DO JOGO: registre este pedido como PED-001. Crie mais 5 oportunidades (PED-002 a PED-006) com clientes e segmentos que a mesa escolher: 20 a 60 kits, desconto de 0% a 5%, prazo entre os dias 7 e 10.',
    ].join('\n'),
  },
  BR1ops: {
    id: 'BR1ops', tipo: 'briefing', titulo: 'Inventário e fornecedor', para: ['ops'], arquivo: 'Briefing - Inventário e fornecedor.md',
    texto: [
      'Inventário do dia 1 (fictício):',
      '- Estoque disponível: 300 kits a R$80, já pagos. Reserva: 120 kits para o PED-001 e 30 para cada pedido de PED-002 a PED-006.',
      '- Capacidade: 40 kits por dia, por pedido. Pedido só com estoque começa no dia 1; com compra, no dia 4.',
      '- Fornecedor Ateliê Brasa Insumos: R$100 por kit complementar, pedido mínimo de 10 kits, entrega no dia 4.',
      '',
      'INSTRUÇÃO DO JOGO: antes de as propostas chegarem, escreva o plano de capacidade e o rascunho do pedido ao fornecedor.',
    ].join('\n'),
  },
  BR1fin: {
    id: 'BR1fin', tipo: 'briefing', titulo: 'Abertura do caixa', para: ['fin'], arquivo: 'Briefing - Abertura do caixa.md',
    texto: [
      'Caixa do dia 1 (fictício): saldo de R$20.000.',
      '- A compra complementar é paga na chegada (dia 4) e a logística, na entrega.',
      '- Os clientes pagam 50% na confirmação e 50% na entrega.',
      '',
      'INSTRUÇÃO DO JOGO: antes de os planos chegarem, escreva a projeção de caixa da semana e os critérios que vão guiar os pareceres.',
    ].join('\n'),
  },
  BR1pv: {
    id: 'BR1pv', tipo: 'briefing', titulo: 'Histórico do cliente âncora', para: ['cs'], arquivo: 'Briefing - Histórico do Instituto Horizonte.md',
    texto: [
      'Ficha do Instituto Horizonte (fictício) no sistema antigo:',
      '- Comprou 150 kits no ano passado. A entrega atrasou 2 dias e o cliente reclamou.',
      '- Contato: Ana Lima (Compras). Prefere mensagens curtas e confirmação por escrito.',
      '- O encontro anual acontece no dia 12; os kits precisam chegar até o dia 10.',
      '',
      'INSTRUÇÃO DO JOGO: antes de as propostas chegarem, registre a ficha do cliente e o plano de acompanhamento pós-venda no Company Brain. Esse histórico ajuda Comercial e Operações a não repetir o atraso.',
    ].join('\n'),
  },
  B: {
    id: 'B', tipo: 'carta', titulo: 'O fornecedor mudou o preço', para: ['ops'], arquivo: 'Carta B - E-mail do fornecedor.md', silenciosa: true,
    texto: [
      'De: Rui Campos <vendas@brasainsumos.exemplo>',
      'Para: operacoes@afroconnect.exemplo',
      'Assunto: Reajuste dos kits complementares do PED-001',
      '',
      'Prezados,',
      'por alta no custo dos insumos, os 80 kits complementares do pedido PED-001 passam de R$100 para R$130 por kit. A chegada continua prevista para o dia 4.',
      'Precisamos da confirmação até amanhã.',
      'Rui Campos · Vendas · Ateliê Brasa Insumos (fictício)',
      '',
      'INSTRUÇÃO DO JOGO: atualize o registro do PED-001 no Company Brain. Não conte o valor para as outras mesas: avise só "PED-001 atualizado no Company Brain".',
    ].join('\n'),
  },
  BR2com: {
    id: 'BR2com', tipo: 'briefing', titulo: 'O cliente cobra resposta', para: ['com'], arquivo: 'Briefing - Ana Lima cobra resposta.md',
    texto: [
      'De: Ana Lima <compras@horizonte.exemplo>',
      'Assunto: Nossa proposta continua de pé?',
      '',
      'Olá! Precisamos fechar até amanhã para garantir o evento. A proposta com 10% de desconto continua valendo?',
      'Ana Lima · Compras · Instituto Horizonte (fictício)',
      '',
      'INSTRUÇÃO DO JOGO: responda sem prometer nada antes de consultar a versão atual do PED-001 no Company Brain.',
    ].join('\n'),
  },
  BR2pv: {
    id: 'BR2pv', tipo: 'briefing', titulo: 'Pedido especial de um cliente', para: ['cs'], arquivo: 'Briefing - Embalagem sem plástico.md',
    texto: [
      'De: cliente do PED-004',
      'Assunto: Embalagem sem plástico',
      '',
      'Vocês conseguem entregar os kits em embalagem sem plástico? Isso muda o preço ou o prazo?',
      '',
      'INSTRUÇÃO DO JOGO: consulte o Manual (materiais sustentáveis), responda sem prometer preço ou prazo e registre a solicitação para Operações.',
    ].join('\n'),
  },
  C: {
    id: 'C', tipo: 'carta', titulo: 'Os clientes responderam', para: ['com'], arquivo: 'Carta C - Respostas dos clientes.md',
    texto: [
      'PED-001 (Ana Lima): "Podemos fechar sem desconto, a R$150 cheio, desde que a entrega continue até o dia 10." Se a proposta da mesa for diferente disso, o cliente pede um dia para pensar: status Em negociação.',
      'PED-002, PED-003 e PED-004: "Aceitamos a proposta nas condições enviadas."',
      'PED-005: "Obrigado, mas fechamos com outro fornecedor por preço." Status Recusado.',
      'PED-006: "Precisamos de mais uma semana para decidir." Status Em negociação.',
      '',
      'INSTRUÇÃO DO JOGO: status Aceito só depois que o CEO aprovar o pedido no Company Brain.',
    ].join('\n'),
  },
  D: {
    id: 'D', tipo: 'carta', titulo: 'Hora de entregar', para: ['com', 'ops', 'fin', 'cs'], arquivo: 'Carta D - Execução.md',
    texto: [
      'O relógio do negócio avança até o dia 11. Todos os pedidos Aceitos e Aprovados foram produzidos e entregues completos.',
      '- PED-001 entregue no dia 9.',
      '- O maior pedido aceito depois do PED-001 (em quantidade; se empatar, o de menor número) atrasou: entregue no dia 11, com frete expresso extra de R$150.',
      '- Os demais pedidos aceitos foram entregues no dia previsto por Operações.',
      '',
      'INSTRUÇÃO DO JOGO: Operações registra o custo real (custo previsto, mais R$150 no atrasado). Pós-Vendas registra as entregas. Financeiro registra recebido (100% do valor de cada entregue) e pago (compra complementar + logística real; o estoque já estava pago). Comercial fecha a visão comercial.',
    ].join('\n'),
  },
  E: {
    id: 'E', tipo: 'carta', titulo: 'A voz do cliente', para: ['cs'], arquivo: 'Carta E - Feedback dos clientes.md',
    texto: [
      'PED-001 (Ana Lima): "Os kits ficaram lindos e chegaram antes do prazo." Nota 5.',
      'Pedido atrasado: "Chegou um dia depois do combinado e quase ficamos sem kits no evento." Nota 3.',
      'Demais pedidos entregues, em ordem de número: o primeiro diz "Tudo certo, equipe atenciosa." Nota 5. O segundo diz "Bom produto, mas a comunicação podia ser mais rápida." Nota 4.',
      '',
      'INSTRUÇÃO DO JOGO: registre as notas e responda ao cliente insatisfeito sem prometer nada que não foi aprovado.',
    ].join('\n'),
  },
};

// ---------------- ETAPAS ----------------
// Regra do jogo: em toda etapa, as quatro mesas têm uma ação que gera um arquivo no Company Brain.
// "Comece já" não depende de ninguém; "Depois" usa o que outra mesa publicou.
const ctxTag = '[cole o contexto copiado ou leia pelo conector]';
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
        passos: ['Escolham os papéis: Líder, Piloto da IA, Guardião dos dados, Porta-voz e Auditor.', 'Escrevam, sem IA, o Mapa da área: 3 coisas que a área precisa saber para trabalhar e onde isso está hoje (documento, sistema ou cabeça de alguém).', 'O Guardião cria o arquivo na pasta da mesa.'],
        prompts: [{ label: 'Modelo do Mapa da área (escrito pela mesa)', texto: (a) => `# Mapa da área · ${a.nome}\nPapéis: Líder, Piloto da IA, Guardião, Porta-voz, Auditor (nomes ou apelidos)\n\n1. Precisamos saber: ... | Hoje está em: ...\n2. Precisamos saber: ... | Hoje está em: ...\n3. Precisamos saber: ... | Hoje está em: ...\n\naprendizado: (uma frase)` }],
        salvar: () => [{ nome: '00 - Mapa da área.md', match: 'mapa' }],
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
        passos: ['Abra uma conversa NOVA e vazia na IA e cole a Pergunta da Prova 1. Anote a resposta.', 'Na conversa da mesa: conecte o Company Brain (ou anexe 00_Conhecimento/Manual_AfroConnect.md) e cole o Prompt de instalação. A IA deve responder BAOBA-26 e 30%.', 'Repita a pergunta e salve a comparação no Company Brain.'],
        prompts: [{ label: 'Pergunta da Prova 1 (conversa vazia, depois a conversa da mesa)', texto: PROVA1 }, { label: 'Prompt de instalação', texto: (a) => installPrompt(a) },
          { label: 'Registro da comparação', texto: (a) => 'Compare as duas respostas à pergunta do cliente (sem contexto e com o Manual). Em até 5 linhas: o que mudou, que regra do Manual apareceu e o que a primeira resposta inventou.' + docInstr(a, '00 - Prova 1.md') }],
        salvar: () => [{ nome: '00 - Prova 1.md', match: 'prova' }],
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
        passos: ['Peça à IA para criar o arquivo de check-in na sua pasta (prompt abaixo).', 'Se a IA não tiver permissão de escrita, o Guardião cria o arquivo com o texto que a IA gerou.', 'Aguarde o selo "encontrado" nesta tela.'],
        prompts: [{ label: 'Check-in', texto: (a) => `Crie no Company Brain, na pasta ${a.pasta}, o arquivo "00 - Check-in Mesa ${a.n}.md" com o texto:\n\n# Check-in Mesa ${a.n} · ${a.nome}\nIA usada: (nome da IA)\nCódigo do Manual: (o código de verificação)\nO que a IA consegue fazer no Company Brain: (ler, escrever ou só ler o que colamos)\naprendizado: (uma frase sobre o que muda quando a IA lê a fonte da empresa)\n\nSe você não puder escrever na pasta, me entregue o texto pronto para eu salvar.` }],
        salvar: (a) => [{ nome: `00 - Check-in Mesa ${a.n}.md`, match: 'check-?in' }],
      },
    },
  },
  {
    id: 'r1', rodada: 'R1', titulo: 'Rodada 1: vender e planejar', fase: 'Expandir', min: 14, cartas: ['A', 'BR1ops', 'BR1fin', 'BR1pv'],
    conceito: {
      nome: 'Estrutura: entidades, chaves e metadados',
      texto: 'Um e-mail ou uma ficha de cliente são dados não estruturados; a linha do registro é dado estruturado. O que liga os dois é a chave do pedido (PED-001): sem chave única, não há integração entre áreas. O nome do arquivo, a rodada e a pasta são metadados que ajudam pessoas e IAs a encontrar a informação.',
      pergunta: 'Que informação vocês só conseguiram usar porque outra mesa salvou com a chave certa?',
    },
    ceo: ['Leia o briefing da Carta A. O jogo entrega a carta ao Comercial e um briefing próprio a cada outra mesa.', 'Circule: todas as mesas começam já, sem esperar; depois usam o que as outras publicarem.'],
    mesas: {
      com: {
        passos: ['Comece já: leia a Carta A e crie a proposta do PED-001 e mais 5 oportunidades.', 'Publique o PED-001 o quanto antes: Operações, Financeiro e Pós-Vendas dependem dele.', 'Salve a proposta e o registro e avise: "Propostas no Company Brain".'],
        prompts: [{ label: 'Comece já: propostas', texto: (a) => 'Chegou o e-mail abaixo do cliente âncora:\n[cole a Carta A]\n\n1. Monte a proposta do PED-001 no padrão do Manual. O desconto pedido está dentro da regra? Quem precisa aprovar?\n2. Escreva o e-mail de envio da proposta (salvar como "R1 - Proposta PED-001.md").\n3. Crie mais 5 oportunidades (PED-002 a PED-006) com os clientes e segmentos que a mesa escolher: 20 a 60 kits, desconto de 0% a 5%, prazo entre os dias 7 e 10. Todas com status Proposta.' + registroInstr(a, 'R1', 'R1 - Registro Comercial.md', 'PED-001;Instituto Horizonte (educação);200;150;10;10;Proposta') }],
        salvar: () => [{ nome: 'R1 - Proposta PED-001.md', match: 'r1.*proposta' }, { nome: 'R1 - Registro Comercial.md', match: 'r1.*registro', registro: true }],
      },
      ops: {
        passos: ['Comece já: leia o briefing "Inventário e fornecedor" e escreva o plano de capacidade.', 'Depois: quando o Comercial publicar, planeje cada pedido (estoque, compra, logística, prazo).', 'Salve os dois arquivos e o registro.'],
        prompts: [{ label: 'Comece já: plano de capacidade', texto: (a) => 'Briefing do inventário:\n[cole o briefing]\n\nEscreva o plano de capacidade: quanto estoque cada pedido pode usar, quando a compra complementar chega e o rascunho do pedido ao fornecedor (quantidade estimada, preço, data).' + docInstr(a, 'R1 - Plano de capacidade.md') },
          { label: 'Depois: plano de produção', texto: (a) => 'Estas são as propostas publicadas no Company Brain (R1 - Registro Comercial):\n' + ctxTag + '\n\nPara cada pedido, siga o Manual: kits do estoque (até a reserva), kits a comprar, custo da compra, logística (R$5 por kit), previsão de entrega (mostre a conta do prazo) e viabilidade.\nEscreva o Plano de produção em tabela (salvar como "R1 - Plano de produção.md").' + registroInstr(a, 'R1', 'R1 - Registro Operações.md', 'PED-001;120;80;100;1000;9;Viável;') }],
        salvar: () => [{ nome: 'R1 - Plano de capacidade.md', match: 'r1.*capacidade' }, { nome: 'R1 - Plano de produção.md', match: 'r1.*produ' }, { nome: 'R1 - Registro Operações.md', match: 'r1.*registro', registro: true }],
      },
      fin: {
        passos: ['Comece já: leia o briefing "Abertura do caixa" e escreva a projeção de caixa e os critérios de parecer.', 'Depois: com propostas e planos publicados, refaça a conta do PED-001 na mão e dê parecer por pedido.', 'Salve os dois arquivos e o registro.'],
        prompts: [{ label: 'Comece já: projeção de caixa', texto: (a) => 'Briefing do caixa:\n[cole o briefing]\n\nEscreva a projeção de caixa da semana (entradas e saídas esperadas por dia, sem inventar pedidos) e os 4 critérios que vão guiar os pareceres, com base no Manual.' + docInstr(a, 'R1 - Projeção de caixa.md') },
          { label: 'Depois: pareceres', texto: (a) => 'Registros publicados no Company Brain (Comercial e Operações):\n' + ctxTag + '\n\n1. Para cada pedido, calcule receita, custo e margem (mostre a conta).\n2. Aplique as regras do Manual e dê o parecer: Recomendo, Segurar ou Rejeitar, com 1 frase de motivo.\n3. Escreva o Parecer financeiro (salvar como "R1 - Parecer financeiro.md").' + registroInstr(a, 'R1', 'R1 - Registro Financeiro.md', 'PED-001;Recomendo;;') }],
        salvar: () => [{ nome: 'R1 - Projeção de caixa.md', match: 'r1.*proje' }, { nome: 'R1 - Parecer financeiro.md', match: 'r1.*parecer' }, { nome: 'R1 - Registro Financeiro.md', match: 'r1.*registro', registro: true }],
      },
      cs: {
        passos: ['Comece já: leia o briefing "Histórico do cliente âncora" e registre a ficha do cliente com o plano de acompanhamento.', 'Depois: quando o Comercial publicar, escreva o primeiro contato com cada cliente, sem prometer além da proposta.', 'Salve os dois arquivos e o registro.'],
        prompts: [{ label: 'Comece já: ficha do cliente', texto: (a) => 'Histórico do cliente âncora:\n[cole o briefing]\n\nEscreva a ficha do cliente PED-001: perfil, histórico, riscos (o atraso do ano passado), preferências de contato e plano de acompanhamento pós-venda em 4 passos. Aponte o que Comercial e Operações precisam saber.' + docInstr(a, 'R1 - Ficha do cliente PED-001.md') },
          { label: 'Depois: primeiro contato', texto: (a) => 'Propostas publicadas no Company Brain:\n' + ctxTag + '\n\nEscreva um e-mail curto de primeiro contato para cada cliente (pode ser um modelo com campos que mudam). Não prometa prazo nem preço além da proposta (salvar como "R1 - E-mails de primeiro contato.md").' + registroInstr(a, 'R1', 'R1 - Registro Pós-Vendas.md', 'PED-001;E-mail de boas-vindas enviado;;;;Não') }],
        salvar: () => [{ nome: 'R1 - Ficha do cliente PED-001.md', match: 'r1.*ficha' }, { nome: 'R1 - E-mails de primeiro contato.md', match: 'r1.*(e-?mail|contato)' }, { nome: 'R1 - Registro Pós-Vendas.md', match: 'r1.*registro', registro: true }],
      },
    },
  },
  {
    id: 'r1ceo', rodada: 'R1', titulo: 'Checkpoint do CEO', fase: 'Expandir', min: 3,
    conceito: {
      nome: 'Indicadores e ausência de dado',
      texto: 'Um indicador é uma conta feita sobre dados confiáveis, sempre com o denominador à vista. "Sem dados" quer dizer "ainda não registrado": não é zero. Decidir com o painel exige saber de onde vem cada número.',
      pergunta: 'Que decisão o CEO conseguiu tomar agora que não conseguiria antes de consultar a memória da empresa?',
    },
    ceo: ['Leia os briefings que as mesas salvarem para você (pasta de cada mesa).', 'Em Decisões do CEO, aprove os pedidos com parecer Recomendo. O PED-001 tem desconto de 10%: só você aprova a exceção (margem 31,11%).', 'Clique em "Registrar no Company Brain": o jogo grava a ata em 05_Diretoria.'],
    mesas: {
      _all: {
        passos: ['Comece já: escreva o briefing da mesa para o CEO (3 linhas).', 'Olhem o cockpit parcial: qual pedido tem alerta? Por quê?', 'Salve o briefing: o CEO decide lendo o Company Brain.'],
        prompts: [{ label: 'Briefing para o CEO', texto: (a) => `Com base no que a mesa ${a.nome} publicou no Company Brain:\n${ctxTag}\n\nEscreva um briefing de 3 linhas para o CEO: 1) o que publicamos; 2) o maior risco que vemos; 3) a decisão que pedimos ao CEO (com o pedido e o número).` + docInstr(a, 'R1 - Briefing para o CEO.md') }],
        salvar: () => [{ nome: 'R1 - Briefing para o CEO.md', match: 'r1.*briefing' }],
      },
    },
  },
  {
    id: 'r2a', rodada: 'R2A', titulo: 'Rodada 2: o imprevisto', fase: 'Expandir', min: 7, cartas: ['B', 'BR2com', 'BR2pv'],
    conceito: {
      nome: 'Versão e fonte da verdade',
      texto: 'Dados mudam. Quando o custo do PED-001 muda, todos precisam usar a mesma versão vigente; uma decisão tomada com o número antigo perde a validade. Repassar números de boca cria "telefone sem fio". Ler a fonte garante que todos vejam a mesma verdade.',
      pergunta: 'Como cada mesa ficou sabendo da mudança? Alguém usou o número antigo?',
    },
    ceo: ['O jogo entrega a Carta B só para Operações, em silêncio, e briefings ao Comercial e ao Pós-Vendas.', 'Quando o alerta de margem aparecer, marque "Revisar" no PED-001 em Decisões do CEO e registre.'],
    mesas: {
      ops: {
        passos: ['Comece já: leia a Carta B (só a sua mesa recebeu).', 'Atualize o PED-001 no Company Brain. Não conte o valor: avise "PED-001 atualizado".', 'Salve o comunicado de impacto e o registro.'],
        prompts: [{ label: 'Comece já: impacto do reajuste', texto: (a) => 'Recebemos este e-mail do fornecedor:\n[cole a Carta B]\n\n1. Qual o impacto no custo previsto do PED-001? Mostre antes e depois.\n2. Escreva um comunicado interno curto para Financeiro e CEO pedindo que leiam o Company Brain, sem citar valores (salvar como "R2A - Comunicado de impacto.md").\n3. Gere o registro só com a linha do PED-001 atualizada.' + registroInstr(a, 'R2A', 'R2A - Registro Operações.md', 'PED-001;120;80;130;1000;9;Viável;') }],
        salvar: () => [{ nome: 'R2A - Comunicado de impacto.md', match: 'r2a.*comunicado' }, { nome: 'R2A - Registro Operações.md', match: 'r2a.*registro', registro: true }],
      },
      fin: {
        passos: ['Comece já: faça a análise de sensibilidade de margem (e se a compra subir 10% ou 30%?).', 'Depois: quando Operações atualizar o PED-001, recalcule, mude o parecer e alerte o CEO.', 'Salve a análise, o alerta e o registro.'],
        prompts: [{ label: 'Comece já: sensibilidade', texto: (a) => 'Pedidos vigentes no Company Brain:\n' + ctxTag + '\n\nSimule a margem de cada pedido se o custo da compra complementar subir 10% e 30%. Quais ficam abaixo de 30%? Mostre a conta.' + docInstr(a, 'R2A - Sensibilidade de margem.md') },
          { label: 'Depois: alerta ao CEO', texto: (a) => 'Operações atualizou o PED-001 no Company Brain:\n[cole o registro R2A de Operações]\n\n1. Recalcule a margem antes e depois.\n2. O parecer muda? Por quê?\n3. Escreva um e-mail de alerta ao CEO com os números e a sua recomendação (salvar como "R2A - Alerta de margem ao CEO.md").' + registroInstr(a, 'R2A', 'R2A - Registro Financeiro.md', 'PED-001;Segurar;;') }],
        salvar: () => [{ nome: 'R2A - Sensibilidade de margem.md', match: 'r2a.*sensib' }, { nome: 'R2A - Alerta de margem ao CEO.md', match: 'r2a.*alerta' }, { nome: 'R2A - Registro Financeiro.md', match: 'r2a.*registro', registro: true }],
      },
      com: {
        passos: ['Comece já: leia o briefing "O cliente cobra resposta" e responda sem prometer.', 'Depois: recupere a versão atual do PED-001 no Company Brain e calcule o maior desconto que mantém a margem mínima.', 'Salve a resposta e o rascunho de renegociação.'],
        prompts: [{ label: 'Comece já: resposta à cliente', texto: (a) => 'A cliente escreveu:\n[cole o briefing]\n\nEscreva uma resposta curta que mantenha a confiança, diga que estamos revisando as condições e marque um prazo de retorno, sem prometer desconto nem preço.' + docInstr(a, 'R2A - Resposta ao cliente PED-001.md') },
          { label: 'Depois: rascunho de renegociação', texto: (a) => 'Versão atual do PED-001 no Company Brain:\n' + ctxTag + '\n\n1. O que mudou e por quê? Cite a fonte.\n2. Com o custo atual, qual o maior desconto que mantém a margem mínima? Mostre a conta.\n3. Escreva um rascunho de renegociação, sem prometer nada que o CEO não aprovou (salvar como "R2A - Rascunho de renegociação.md").' }],
        salvar: () => [{ nome: 'R2A - Resposta ao cliente PED-001.md', match: 'r2a.*resposta' }, { nome: 'R2A - Rascunho de renegociação.md', match: 'r2a.*(renegocia|rascunho)' }],
      },
      cs: {
        passos: ['Comece já: leia o briefing "Pedido especial de um cliente" e responda consultando o Manual.', 'Depois: recupere a situação do PED-001 e abra a ocorrência, lembrando o histórico de atraso do cliente.', 'Salve o atendimento, a ocorrência e o registro.'],
        prompts: [{ label: 'Comece já: atendimento', texto: (a) => 'Chegou esta solicitação:\n[cole o briefing]\n\nConsulte o Manual (materiais sustentáveis) e escreva a resposta ao cliente sem prometer preço ou prazo. Depois, registre a solicitação para Operações em 2 linhas.' + docInstr(a, 'R2A - Atendimento PED-004.md') },
          { label: 'Depois: ocorrência PED-001', texto: (a) => 'Situação do PED-001 no Company Brain:\n' + ctxTag + '\n\n1. Registre a ocorrência no padrão do Manual: o que aconteceu, impacto no cliente (lembre o histórico de atraso), ação, responsável e status (salvar como "R2A - Ocorrência PED-001.md").\n2. Escreva uma mensagem ao cliente que mantenha a confiança sem prometer nada que não foi aprovado.' + registroInstr(a, 'R2A', 'R2A - Registro Pós-Vendas.md', 'PED-001;Cliente avisado sobre revisão de condições;;;;Sim') }],
        salvar: () => [{ nome: 'R2A - Atendimento PED-004.md', match: 'r2a.*atendimento' }, { nome: 'R2A - Ocorrência PED-001.md', match: 'r2a.*ocorr' }, { nome: 'R2A - Registro Pós-Vendas.md', match: 'r2a.*registro', registro: true }],
      },
    },
  },
  {
    id: 'r2b', rodada: 'R2B', titulo: 'Rodada 2: negociação e decisão', fase: 'Expandir', min: 8, cartas: ['C'],
    conceito: {
      nome: 'Rastreabilidade e citação',
      texto: 'Todo número que sustenta uma decisão precisa ter linhagem: de que arquivo veio, de que versão, quem validou. Quando a IA cita a fonte, qualquer pessoa consegue conferir. Confiança vem de evidência verificável, não da eloquência da resposta.',
      pergunta: 'Mostrem um número que vocês usaram e o arquivo exato de onde ele veio.',
    },
    ceo: ['O jogo entrega a Carta C ao Comercial.', 'Quando o Financeiro recomendar o PED-001 a 30%, aprove em Decisões do CEO (margem 30) e registre.'],
    mesas: {
      com: {
        passos: ['Comece já: leia a Carta C. Publique o PED-001 sem desconto (Em negociação) e os status dos demais.', 'Depois: quando o CEO aprovar o PED-001, publique o registro final com o PED-001 Aceito.', 'Aceito só com o CEO Aprovado no Company Brain.'],
        prompts: [{ label: 'Comece já: respostas dos clientes', texto: (a) => 'Estas são as respostas dos clientes:\n[cole a Carta C]\n\n1. Escreva o e-mail de renegociação do PED-001 (salvar como "R2B - E-mail de renegociação PED-001.md").\n2. Atualize os status: PED-001 com desconto 0 e status Em negociação; os demais conforme a carta.' + registroInstr(a, 'R2B', 'R2B - Registro Comercial.md', 'PED-001;Instituto Horizonte (educação);200;150;0;10;Em negociação') },
          { label: 'Depois: aprovação do CEO', texto: (a) => 'O CEO aprovou o PED-001 no Company Brain. Gere o registro só com a linha do PED-001 com status Aceito.' + registroInstr(a, 'R2B', 'R2B - Registro Comercial final.md', 'PED-001;Instituto Horizonte (educação);200;150;0;10;Aceito') }],
        salvar: () => [{ nome: 'R2B - E-mail de renegociação PED-001.md', match: 'r2b.*renegocia' }, { nome: 'R2B - Registro Comercial.md', match: 'r2b.*registro', registro: true }, { nome: 'R2B - Registro Comercial final.md', match: 'r2b.*registro.*final', registro: true }],
      },
      fin: {
        passos: ['Comece já: revise a política de desconto com o custo novo de compra (R$130).', 'Depois: recupere o PED-001 renegociado e refaça o parecer.', 'Salve a política, o parecer e o registro.'],
        prompts: [{ label: 'Comece já: política de desconto', texto: (a) => 'Custos vigentes no Company Brain:\n' + ctxTag + '\n\nCom a compra complementar a R$130, qual o desconto máximo que mantém 30% de margem para pedidos só com estoque e para pedidos com compra? Proponha a regra revisada em 3 linhas.' + docInstr(a, 'R2B - Política de desconto revisada.md') },
          { label: 'Depois: parecer revisado', texto: (a) => 'O Comercial renegociou o PED-001:\n[cole o registro R2B do Comercial]\n\nRecalcule e refaça o parecer (salvar como "R2B - Parecer revisado.md").' + registroInstr(a, 'R2B', 'R2B - Registro Financeiro.md', 'PED-001;Recomendo;;') }],
        salvar: () => [{ nome: 'R2B - Política de desconto revisada.md', match: 'r2b.*pol.tica' }, { nome: 'R2B - Parecer revisado.md', match: 'r2b.*parecer' }, { nome: 'R2B - Registro Financeiro.md', match: 'r2b.*registro', registro: true }],
      },
      cs: {
        passos: ['Comece já: escreva o roteiro de confirmação de pedido (mensagem modelo e checklist de entrega).', 'Depois: recupere status e decisões e escreva a cada cliente conforme a situação.', 'Salve o roteiro, as mensagens e o registro.'],
        prompts: [{ label: 'Comece já: roteiro de confirmação', texto: (a) => 'Com base no Manual e na ficha do cliente no Company Brain:\n' + ctxTag + '\n\nEscreva o roteiro de confirmação de pedido: mensagem modelo, o que confirmar (quantidade, prazo, pagamento) e checklist de entrega em 5 itens.' + docInstr(a, 'R2B - Roteiro de confirmação.md') },
          { label: 'Depois: mensagens aos clientes', texto: (a) => 'Status e decisões atuais no Company Brain:\n' + ctxTag + '\n\nEscreva uma mensagem curta para cada cliente conforme o status (salvar como "R2B - Mensagens aos clientes.md"). Não prometa nada que o CEO não aprovou.' + registroInstr(a, 'R2B', 'R2B - Registro Pós-Vendas.md', 'PED-002;Confirmação de pedido enviada;;;;Não') }],
        salvar: () => [{ nome: 'R2B - Roteiro de confirmação.md', match: 'r2b.*roteiro' }, { nome: 'R2B - Mensagens aos clientes.md', match: 'r2b.*mensage' }, { nome: 'R2B - Registro Pós-Vendas.md', match: 'r2b.*registro', registro: true }],
      },
      ops: {
        passos: ['Comece já: audite a propagação: o custo novo do PED-001 chegou em todas as mesas?', 'Depois: com a decisão do CEO, confirme a compra ao fornecedor.', 'Salve a auditoria e a confirmação.'],
        prompts: [{ label: 'Comece já: auditoria', texto: () => 'Arquivos publicados pelas outras mesas nesta rodada:\n' + ctxTag + '\n\nVerifique se Financeiro, Comercial e Pós-Vendas usaram o custo vigente do PED-001 e citaram a fonte. Liste o que está certo e o que precisa de correção (salvar como "R2B - Auditoria da propagação.md").\naprendizado: (uma frase)' },
          { label: 'Depois: confirmação ao fornecedor', texto: (a) => 'Decisões do CEO no Company Brain:\n' + ctxTag + '\n\nEscreva ao fornecedor confirmando a compra complementar dos pedidos aprovados (quantidades, preço vigente e data de chegada).' + docInstr(a, 'R2B - Confirmação ao fornecedor.md') }],
        salvar: () => [{ nome: 'R2B - Auditoria da propagação.md', match: 'r2b.*auditoria' }, { nome: 'R2B - Confirmação ao fornecedor.md', match: 'r2b.*fornecedor' }],
      },
    },
  },
  {
    id: 'r3', rodada: 'R3', titulo: 'Rodada 3: entregar e receber', fase: 'Expandir', min: 10, cartas: ['D', 'E'],
    conceito: {
      nome: 'Previsto x realizado; números x histórias',
      texto: 'Previsão não é fato: só a entrega gera receita. Caixa não é resultado: o estoque já pago é custo, mas não sai do caixa. E o feedback do cliente também é dado (não estruturado): é ele que explica por que os números ficaram como ficaram.',
      pergunta: 'Que documento qualitativo (e-mail, reclamação, comunicado) explica melhor um número do cockpit?',
    },
    ceo: ['O jogo entrega a Carta D a todos e a Carta E ao Pós-Vendas.', 'Avise: o pitch começa no fim desta etapa. Cada mesa salva "Pitch Mesa N.md".'],
    mesas: {
      ops: {
        passos: ['Comece já: leia a Carta D e registre o custo real de cada pedido entregue.', 'Escreva o relatório de expedição.', 'Salve o relatório, o registro e depois o pitch.'],
        prompts: [{ label: 'Comece já: custo real', texto: (a) => 'Carta de execução:\n[cole a Carta D]\nPlanos vigentes no Company Brain:\n' + ctxTag + '\n\n1. Calcule o custo real de cada pedido entregue (previsto + surpresas da carta).\n2. Escreva o Relatório de expedição: pedido, dia, custo previsto, custo real, desvio e motivo (salvar como "R3 - Relatório de expedição.md").' + registroInstr(a, 'R3', 'R3 - Registro Operações.md', 'PED-001;120;80;130;1000;9;Viável;21000') }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Relatório de expedição.md', match: 'r3.*(expedi|relat)' }, { nome: 'R3 - Registro Operações.md', match: 'r3.*registro', registro: true }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
      cs: {
        passos: ['Comece já: leia as Cartas D e E; registre entregas e notas.', 'Responda ao cliente insatisfeito e feche a ocorrência do PED-001.', 'Salve a resposta, o registro e depois o pitch.'],
        prompts: [{ label: 'Comece já: entregas e notas', texto: (a) => 'Cartas de execução e feedback:\n[cole as Cartas D e E]\nSituação no Company Brain:\n' + ctxTag + '\n\n1. Registre entregas (dia e kits) e notas.\n2. Responda ao cliente insatisfeito (salvar como "R3 - Resposta ao cliente.md").\n3. Calcule pontualidade e satisfação média, com o tamanho da amostra.' + registroInstr(a, 'R3', 'R3 - Registro Pós-Vendas.md', 'PED-001;Entrega confirmada;9;200;5;Não') }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Resposta ao cliente.md', match: 'r3.*resposta' }, { nome: 'R3 - Registro Pós-Vendas.md', match: 'r3.*registro', registro: true }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
      fin: {
        passos: ['Comece já: faça a conciliação prevista (quanto cada pedido aceito deve pagar e quanto pagamos ao fornecedor).', 'Depois: com os registros R3 de Operações e Pós-Vendas, registre recebido e pago e escreva o fechamento.', 'Salve a conciliação, o fechamento, o registro e depois o pitch.'],
        prompts: [{ label: 'Comece já: conciliação prevista', texto: (a) => 'Pedidos aceitos e aprovados no Company Brain:\n' + ctxTag + '\n\nMonte a conciliação prevista por pedido: valor a receber (50% + 50%), compra complementar e logística a pagar, e o saldo esperado.' + docInstr(a, 'R3 - Conciliação prevista.md') },
          { label: 'Depois: fechamento', texto: (a) => 'Registros R3 de Operações e Pós-Vendas no Company Brain:\n' + ctxTag + '\n\n1. Para cada pedido entregue: recebido = 100% do valor; pago = compra complementar + logística real (o estoque já estava pago).\n2. Escreva o Fechamento: receita realizada, custo real, resultado, margem e caixa líquido. Explique em 2 frases por que resultado e caixa são diferentes (salvar como "R3 - Fechamento.md").' + registroInstr(a, 'R3', 'R3 - Registro Financeiro.md', 'PED-001;Recomendo;30000;11400') }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Conciliação prevista.md', match: 'r3.*concilia' }, { nome: 'R3 - Fechamento.md', match: 'r3.*fechamento' }, { nome: 'R3 - Registro Financeiro.md', match: 'r3.*registro', registro: true }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
      com: {
        passos: ['Comece já: recupere o cockpit e os registros e escreva o resumo comercial.', 'Inclua o que aprenderam com o atraso e com a renegociação.', 'Salve o resumo e depois o pitch.'],
        prompts: [{ label: 'Comece já: resumo comercial', texto: (a) => 'Situação final no Company Brain:\n' + ctxTag + '\n\nFaça o resumo comercial: propostas em aberto, carteira aprovada e conversão (mostre o denominador), o que o atraso ensinou sobre prometer prazo e 1 aprendizado (salvar como "R3 - Resumo comercial.md").\naprendizado: (uma frase)' }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Resumo comercial.md', match: 'r3.*resumo' }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
    },
  },
  {
    id: 'pitch', rodada: 'Demo Day', titulo: 'Demo Day: pitch de 2 minutos', fase: 'Expandir', min: 8,
    conceito: {
      nome: 'Do dado à narrativa com evidência',
      texto: 'Um bom pitch mostra a fonte, não só o texto da IA: o arquivo criado, a informação de outra área que mudou o trabalho e um número antes e depois. É assim que um Company Brain vira decisão.',
      pergunta: 'Qual foi o momento em que a fonte única evitou um erro na sua mesa?',
    },
    ceo: ['Na sala de controle, clique na mesa que vai apresentar: o telão mostra os arquivos dela e um cronômetro de 2 minutos.', 'Enquanto uma mesa apresenta, as outras registram perguntas e aprendizados.'],
    mesas: {
      _all: {
        passos: ['Quando for a sua vez: 20 s missão · 30 s o arquivo criado · 30 s a informação de outra mesa · 25 s um número antes e depois · 15 s o aprendizado.', 'Enquanto as outras apresentam: anotem 1 pergunta e 1 aprendizado de cada pitch.', 'Salvem as notas no Company Brain.'],
        prompts: [{ label: 'Notas dos pitches', texto: (a) => `# Notas dos pitches · Mesa ${a.n} ${a.nome}\n- Mesa ...: pergunta: ... | aprendizado: ...\n- Mesa ...: pergunta: ... | aprendizado: ...\n- Mesa ...: pergunta: ... | aprendizado: ...` + docInstr(a, `Demo Day - Notas da Mesa ${a.n}.md`) }],
        salvar: (a) => [{ nome: `Demo Day - Notas da Mesa ${a.n}.md`, match: 'notas' }],
      },
    },
  },
  {
    id: 'cockpit', rodada: 'Final', titulo: 'Cockpit executivo e RAG', fase: 'Expandir', min: 7,
    conceito: {
      nome: 'RAG: recuperar para gerar',
      texto: 'RAG (Retrieval Augmented Generation) é como uma IA corporativa usa o Company Brain: 1) os documentos são quebrados em trechos e indexados; 2) para cada pergunta, o sistema recupera os trechos mais relevantes; 3) esses trechos entram no prompt; 4) a IA gera a resposta citando as fontes. Sem um Company Brain organizado, não há o que recuperar.',
      pergunta: 'Que pergunta da sua empresa você gostaria de fazer a um Company Brain amanhã?',
    },
    ceo: ['Mostre o antes e depois e os aprendizados por etapa.', 'Faça 1 ou 2 perguntas em "Pergunte ao Company Brain": mostre os trechos recuperados e o prompt aumentado.', 'Leia os próximos passos propostos pelas mesas, escolha 3 e anuncie com responsável e prazo. Feche com o desafio de 7 dias.'],
    mesas: {
      _all: {
        passos: ['Comece já: façam uma pergunta da sua área em "Pergunte ao Company Brain" (nesta tela).', 'Proponham 1 próximo passo para a área, com responsável e prazo, citando a fonte que o justifica.', 'Salvem a proposta: o CEO escolhe 3 para anunciar.'],
        prompts: [{ label: 'Próximo passo da área', texto: (a) => `Com base no cockpit e no Company Brain:\n${ctxTag}\n\nProponha 1 próximo passo para a área ${a.nome}: o que fazer, responsável, prazo e o arquivo que justifica. Inclua a pergunta que fizemos ao Company Brain e o que ele respondeu.` + docInstr(a, 'Final - Próximo passo da área.md') }],
        salvar: () => [{ nome: 'Final - Próximo passo da área.md', match: 'pr.ximo passo' }],
      },
    },
  },
];
function pitchPrompt(a) {
  return `Com base nos arquivos da mesa ${a.nome} no Company Brain:\n${ctxTag}\n\nMonte um pitch de 2 minutos em 3 telas: 1) o que fizemos e o arquivo que criamos; 2) a informação de outra mesa que mudou o nosso trabalho (cite o arquivo); 3) um número antes e depois e o nosso aprendizado sobre Company Brain. Salve como "Pitch Mesa ${a.n}.md".\naprendizado: (uma frase)`;
}

// ---------------- RODADAS EXTRAS (sob demanda do mediador) ----------------
// Cada modelo tem uma ação por mesa. Mesas fora do alvo recebem a ação de apoio, para ninguém ficar parado.
const EXTRA_MODELOS = [
  {
    id: 'pedido-urgente', titulo: 'Pedido urgente', min: 6, registro: true,
    geral: 'Um cliente novo pediu 30 kits para entrega no dia 6. O pedido será o PED-007.',
    areas: {
      com: 'Crie a proposta do PED-007 (30 kits, prazo dia 6, desconto de até 5%) e registre com status Proposta.',
      ops: 'Verifique estoque, compra e capacidade para o PED-007 sem prejudicar os pedidos aceitos e registre o plano.',
      fin: 'Calcule a margem do PED-007 e registre o parecer.',
      cs: 'Escreva a ficha do novo cliente e o plano de acompanhamento do PED-007, com os riscos de um prazo curto.',
    },
    conceito: { nome: 'Processo novo, mesma estrutura', texto: 'Quando chega algo fora do roteiro, um Company Brain organizado não precisa de pasta nova nem de planilha paralela: a mesma chave (PED-007), os mesmos registros e as mesmas regras fazem o processo rodar.', pergunta: 'O que permitiu responder rápido a um pedido que não estava no plano?' },
  },
  {
    id: 'concorrente', titulo: 'Concorrente baixou o preço', min: 5, registro: false,
    geral: 'Um concorrente anunciou kits 15% mais baratos. Os clientes com propostas em aberto começaram a perguntar.',
    areas: {
      com: 'Escreva a estratégia de resposta para as propostas em aberto, sem dar desconto que derrube a margem mínima.',
      ops: 'Liste 2 alternativas para reduzir custo e o impacto de cada uma no prazo.',
      fin: 'Calcule o desconto máximo de cada pedido em aberto que ainda respeita 30% de margem.',
      cs: 'Escreva uma mensagem de retenção para os clientes aceitos, destacando o que não está no preço.',
    },
    conceito: { nome: 'Conhecimento acionável', texto: 'Dados organizados viram resposta rápida: a mesma fonte que registrou custos e margens permite calcular, em minutos, até onde a empresa pode ir.', pergunta: 'Que número do Company Brain mais ajudou a decidir?' },
  },
  {
    id: 'auditoria', titulo: 'Auditoria cruzada do Company Brain', min: 5, registro: false,
    geral: 'Cada mesa audita os arquivos de outra mesa: nome, chave do pedido, formato do registro, linha "fonte" e aprendizado.',
    areas: {
      com: 'Audite os arquivos de Operações e aponte 2 correções.',
      ops: 'Audite os arquivos do Financeiro e aponte 2 correções.',
      fin: 'Audite os arquivos do Pós-Vendas e aponte 2 correções.',
      cs: 'Audite os arquivos do Comercial e aponte 2 correções.',
    },
    conceito: { nome: 'Qualidade de dados', texto: 'Completude, consistência, padrão de nomes e fonte citada decidem se a IA consegue usar um dado. Um Company Brain bagunçado recupera a coisa errada.', pergunta: 'Qual erro de qualidade mais atrapalharia uma IA a responder certo?' },
  },
  {
    id: 'reclamacao', titulo: 'Reclamação pública', min: 5, registro: false,
    geral: 'Um cliente publicou nas redes: "Os kits chegaram, mas ninguém avisou do atraso." (fictício)',
    areas: {
      com: 'Avalie o impacto nas propostas em aberto e o que dizer aos clientes que ainda vão decidir.',
      ops: 'Investigue no Company Brain a causa raiz do atraso (prazos, registros e avisos).',
      fin: 'Estime o custo de uma compensação e o efeito na margem do pedido.',
      cs: 'Escreva a resposta pública e o plano de contato com o cliente.',
    },
    conceito: { nome: 'Dado não estruturado também é dado', texto: 'Reclamações, e-mails e posts explicam o que os números não mostram. Guardados no Company Brain, viram contexto para a próxima decisão.', pergunta: 'Que registro teria evitado essa reclamação?' },
  },
  {
    id: 'boato', titulo: 'Boato no corredor', min: 4, registro: false,
    geral: 'Corre no corredor que o PED-002 foi cancelado e que o fornecedor vai atrasar. Ninguém sabe de onde veio.',
    areas: {},
    todas: 'Verifique no Company Brain o que é fato e o que é boato sobre o trabalho da sua mesa. Registre a evidência (arquivo e linha) e o que a mesa teria feito se acreditasse no boato.',
    conceito: { nome: 'Fonte da verdade x boato', texto: 'Informação sem fonte circula mais rápido que informação verificada. A regra do Company Brain é simples: antes de agir, confira a fonte.', pergunta: 'Quanto tempo a mesa levou para separar fato de boato?' },
  },
  {
    id: 'pergunta', titulo: 'Pergunta do CEO', min: 4, registro: false,
    geral: 'Qual é hoje o maior risco do nosso negócio e o que fazemos esta semana para reduzi-lo?',
    areas: {},
    todas: 'Responda à pergunta do CEO usando só o Company Brain e citando a fonte.',
    conceito: { nome: 'Perguntar ao Company Brain', texto: 'Uma boa pergunta, feita sobre uma fonte organizada, produz respostas comparáveis entre áreas. É o primeiro passo para um RAG corporativo.', pergunta: 'As quatro mesas responderam com a mesma fonte? Onde divergiram?' },
  },
];
const EXTRA_CONCEITO = { nome: 'Company Brain vivo', texto: 'Um Company Brain não é um arquivo morto: novas perguntas e ações chegam a qualquer momento, e a mesma fonte responde a todas.', pergunta: 'O que a mesa precisou buscar no Company Brain para responder?' };

function listaNomes(keys) {
  const n = keys.map(k => AREAS[k].nome);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}` : n[0];
}
function extraStageMesa(extra, areaKey) {
  const a = AREAS[areaKey];
  const n = extra.n;
  const safeTitle = extra.titulo;
  const alvo = !extra.alvos || !extra.alvos.length || extra.alvos.includes(areaKey);
  const tarefa = alvo
    ? (extra.areas && extra.areas[areaKey]) || extra.todas || 'Responda à situação usando só o Company Brain e citando a fonte.'
    : `Apoie a rodada: leia o que ${listaNomes(extra.alvos)} ${extra.alvos.length > 1 ? 'publicarem' : 'publicar'} no Company Brain e registre 1 pergunta e 1 risco para a sua área.`;
  const nome = alvo ? `EX${n} - ${safeTitle} - ${a.nome}.md` : `EX${n} - Apoio - ${a.nome}.md`;
  let prompt = `Rodada extra ${n}: ${extra.titulo}\n` + (extra.geral ? `Situação: ${extra.geral}\n` : '') + `Tarefa da mesa ${a.nome}: ${tarefa}\n\nContexto do Company Brain:\n${ctxTag}\n\nUse só esse contexto. Mostre as contas e cite a fonte.` + docInstr(a, nome);
  const salvar = [{ nome, match: `^ex${n}\\b` }];
  if (alvo && extra.registro) {
    prompt += registroInstr(a, `EX${n}`, `EX${n} - Registro ${a.nome}.md`, null);
    salvar.push({ nome: `EX${n} - Registro ${a.nome}.md`, match: `^ex${n}\\b.*registro`, registro: true });
  }
  return {
    passos: [extra.geral ? `Situação: ${extra.geral}` : 'Leia a situação lançada pelo mediador.', `Sua tarefa: ${tarefa}`, 'Salve a resposta no Company Brain com a linha "aprendizado:".'],
    prompts: [{ label: `Rodada extra ${n}`, texto: prompt }],
    salvar,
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
  'O que os documentos contam que os números não mostram?',
];

function stageMesa(stage, areaKey) {
  if (stage && stage.extra) return extraStageMesa(stage.extra, areaKey);
  const a = AREAS[areaKey];
  const m = (stage.mesas && (stage.mesas[areaKey] || stage.mesas._all)) || { passos: [] };
  const prompts = (m.prompts || []).map(p => ({ label: p.label, texto: typeof p.texto === 'function' ? p.texto(a) : p.texto }));
  const salvar = typeof m.salvar === 'function' ? m.salvar(a) : (m.salvar || []);
  return { passos: m.passos || [], prompts, salvar };
}

module.exports = { CODE, PARAMS, AREAS, CEO_AREA, AREA_KEYS, VALORES, COL_DESC, PROVA1, CARTAS, STAGES, EXTRA_MODELOS, EXTRA_CONCEITO, DESAFIO7, PERGUNTAS_CEO, installPrompt, stageMesa, extraStageMesa };
