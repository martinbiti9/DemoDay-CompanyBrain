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
    key: 'cs', n: 4, nome: 'Clientes', ia: 'Microsoft Copilot', pasta: '04_Clientes', cor: '#00796B', claro: '#DFF3F1',
    cargo: 'gerente de Sucesso do Cliente',
    missao: 'Cuidar da relação com cada cliente e tornar a experiência mensurável, sem prometer antes da aprovação.',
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

// ---------------- CARTAS ----------------
const CARTAS = {
  A: {
    id: 'A', titulo: 'Um cliente grande na porta', para: ['com'], arquivo: 'Carta A - E-mail do Instituto Horizonte.md',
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
  B: {
    id: 'B', titulo: 'O fornecedor mudou o preço', para: ['ops'], arquivo: 'Carta B - E-mail do fornecedor.md', silenciosa: true,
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
  C: {
    id: 'C', titulo: 'Os clientes responderam', para: ['com'], arquivo: 'Carta C - Respostas dos clientes.md',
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
    id: 'D', titulo: 'Hora de entregar', para: ['com', 'ops', 'fin', 'cs'], arquivo: 'Carta D - Execução.md',
    texto: [
      'O relógio do negócio avança até o dia 11. Todos os pedidos Aceitos e Aprovados foram produzidos e entregues completos.',
      '- PED-001 entregue no dia 9.',
      '- O maior pedido aceito depois do PED-001 (em quantidade; se empatar, o de menor número) atrasou: entregue no dia 11, com frete expresso extra de R$150.',
      '- Os demais pedidos aceitos foram entregues no dia previsto por Operações.',
      '',
      'INSTRUÇÃO DO JOGO: Operações registra o custo real (custo previsto, mais R$150 no atrasado). Clientes registra entregas. Financeiro registra recebido (100% do valor de cada entregue) e pago (compra complementar + logística real; o estoque já estava pago).',
    ].join('\n'),
  },
  E: {
    id: 'E', titulo: 'A voz do cliente', para: ['cs'], arquivo: 'Carta E - Feedback dos clientes.md',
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
// Cada etapa: conceito de Company Brain (do básico de dados até RAG), orientações por mesa e o que salvar.
const S = (o) => o;
const STAGES = [
  S({
    id: 'abertura', rodada: 'Abertura', titulo: 'O que é um Company Brain', fase: 'Nivelar', min: 5,
    conceito: {
      nome: 'Dado, informação e conhecimento',
      texto: 'Dado é um registro bruto ("200 kits"). Informação é o dado com contexto ("o Instituto Horizonte pediu 200 kits para o dia 10"). Conhecimento é saber o que fazer com isso ("a margem mínima é 30%"). Um Company Brain é o lugar único onde a empresa guarda conhecimento de um jeito que pessoas e IAs conseguem encontrar, entender e usar.',
      pergunta: 'Onde está hoje o conhecimento da sua empresa: em documentos, em sistemas ou na cabeça das pessoas?',
    },
    ceo: ['Abra o telão e mostre o Company Brain vazio e o cockpit "sem dados".', 'Pergunte: "Se uma IA começasse amanhã na sua empresa, ela saberia como vocês trabalham?"', 'Apresente as três provas do jogo.'],
    mesas: {
      _all: {
        passos: ['Escolham os papéis: Líder, Piloto da IA, Guardião dos dados, Porta-voz e Auditor.', 'Abram a IA da mesa e a pasta da sua área no Company Brain.', 'Leiam a missão da mesa (no topo desta tela).'],
      },
    },
  }),
  S({
    id: 'prova1', rodada: 'Prova 1', titulo: 'IA sem contexto x IA com contexto', fase: 'Conscientizar', min: 5,
    conceito: {
      nome: 'Contexto e grounding',
      texto: 'Um modelo de IA aprendeu com dados públicos e não conhece a sua empresa. Dar instruções e documentos não é treinar o modelo: é ancorar a resposta em fontes (grounding). Sem fonte, a IA preenche lacunas com suposições.',
      pergunta: 'O que a IA passou a considerar quando recebeu o Manual? O que ela inventou antes?',
    },
    ceo: ['Leia a pergunta do cliente em voz alta.', 'Peça 2 respostas sem contexto e 2 com contexto. Compare no telão.'],
    mesas: {
      _all: {
        passos: ['Abra uma conversa NOVA e vazia na IA e cole a Pergunta da Prova 1. Anote a resposta.', 'Agora abra a conversa da mesa: conecte o Company Brain (ou anexe o arquivo 00_Conhecimento/Manual_AfroConnect.md) e cole o Prompt de instalação.', 'A IA deve responder o código BAOBA-26 e a margem de 30%. Repita a pergunta e compare.'],
        prompts: [{ label: 'Pergunta da Prova 1 (conversa vazia, depois a conversa da mesa)', texto: PROVA1 }, { label: 'Prompt de instalação', texto: (a) => installPrompt(a) }],
      },
    },
  }),
  S({
    id: 'conexao', rodada: 'Check-in', titulo: 'A IA escreve no Company Brain', fase: 'Conscientizar', min: 3,
    conceito: {
      nome: 'Fonte única, acesso e portabilidade',
      texto: 'O Company Brain é uma fonte única que qualquer IA autorizada consegue ler e, se tiver permissão, escrever. O conhecimento não fica preso numa ferramenta: se a IA mudar, a pasta continua. Este jogo só enxerga o que foi salvo na fonte.',
      pergunta: 'A sua IA conseguiu escrever direto na pasta ou foi preciso um humano salvar? O que isso muda?',
    },
    ceo: ['Mostre no telão as mesas fazendo check-in: o jogo só marca a mesa quando encontra o arquivo no Company Brain.'],
    mesas: {
      _all: {
        passos: ['Peça à IA para criar o arquivo de check-in na sua pasta (prompt abaixo).', 'Se a IA não tiver permissão de escrita, o Guardião cria o arquivo na pasta com o texto que a IA gerou.', 'Aguarde o selo "Check-in encontrado" nesta tela.'],
        prompts: [{ label: 'Check-in', texto: (a) => `Crie no Company Brain, na pasta ${a.pasta}, o arquivo "00 - Check-in Mesa ${a.n}.md" com o texto:\n\n# Check-in Mesa ${a.n} · ${a.nome}\nIA usada: (nome da IA)\nCódigo do Manual: (o código de verificação)\nPapéis: (nomes ou apelidos de Líder, Piloto, Guardião, Porta-voz e Auditor)\naprendizado: (uma frase sobre o que muda quando a IA lê a fonte da empresa)\n\nSe você não puder escrever na pasta, me entregue o texto pronto para eu salvar.` }],
        salvar: (a) => [{ nome: `00 - Check-in Mesa ${a.n}.md`, match: 'check-?in' }],
      },
    },
  }),
  S({
    id: 'r1', rodada: 'R1', titulo: 'Rodada 1: vender e planejar', fase: 'Expandir', min: 14, cartas: ['A'],
    conceito: {
      nome: 'Estrutura: entidades, chaves e metadados',
      texto: 'Um e-mail ou uma proposta são dados não estruturados; a linha do registro é dado estruturado. O que liga os dois é a chave do pedido (PED-001): sem chave única, não há integração entre áreas. O nome do arquivo, a rodada e a pasta são metadados que ajudam pessoas e IAs a encontrar a informação.',
      pergunta: 'Que informação vocês só conseguiram usar porque outra mesa salvou com a chave certa?',
    },
    ceo: ['Leia o briefing da Carta A. O jogo entrega o e-mail ao Comercial.', 'Circule: confira se as mesas leem a fonte e não repassam números de boca.'],
    mesas: {
      com: {
        passos: ['Leia a Carta A (nesta tela e na sua Caixa de entrada).', 'Crie a proposta do PED-001 e mais 5 oportunidades. Publique o PED-001 o quanto antes: Operações depende dele.', 'Salve a proposta e o registro na pasta 01_Comercial e avise: "Propostas no Company Brain".'],
        prompts: [{ label: 'Rodada 1', texto: (a) => 'Chegou o e-mail abaixo do cliente âncora:\n[cole a Carta A]\n\n1. Monte a proposta do PED-001 no padrão do Manual. O desconto pedido está dentro da regra? Quem precisa aprovar?\n2. Escreva o e-mail de envio da proposta (salvar como "R1 - Proposta PED-001.md").\n3. Crie mais 5 oportunidades (PED-002 a PED-006) com os clientes e segmentos que a mesa escolher: 20 a 60 kits, desconto de 0% a 5%, prazo entre os dias 7 e 10. Todas com status Proposta.' + registroInstr(a, 'R1', 'R1 - Registro Comercial.md', 'PED-001;Instituto Horizonte (educação);200;150;10;10;Proposta') }],
        salvar: () => [{ nome: 'R1 - Proposta PED-001.md', match: 'r1.*proposta' }, { nome: 'R1 - Registro Comercial.md', match: 'r1.*registro', registro: true }],
      },
      ops: {
        passos: ['Enquanto o Comercial trabalha, rascunhe o pedido ao fornecedor.', 'Quando aparecer "Comercial publicou", recupere o registro do Comercial (conector ou botão "Copiar contexto") e planeje cada pedido.', 'Salve o plano e o registro na pasta 02_Operacoes.'],
        prompts: [{ label: 'Rodada 1', texto: (a) => 'Estas são as propostas publicadas no Company Brain (R1 - Registro Comercial):\n[cole o registro ou o contexto copiado]\n\nPara cada pedido, siga o Manual: kits do estoque (até a reserva), kits a comprar, custo da compra, logística (R$5 por kit), previsão de entrega (mostre a conta do prazo) e viabilidade.\nEscreva o Plano de produção em tabela (salvar como "R1 - Plano de produção.md").' + registroInstr(a, 'R1', 'R1 - Registro Operações.md', 'PED-001;120;80;100;1000;9;Viável;') }],
        salvar: () => [{ nome: 'R1 - Plano de produção.md', match: 'r1.*plano' }, { nome: 'R1 - Registro Operações.md', match: 'r1.*registro', registro: true }],
      },
      fin: {
        passos: ['Prepare os critérios do parecer enquanto espera.', 'Quando Comercial e Operações publicarem, recupere os dois registros e refaça a conta do PED-001 na mão.', 'Salve o parecer e o registro na pasta 03_Financeiro.'],
        prompts: [{ label: 'Rodada 1', texto: (a) => 'Registros publicados no Company Brain (Comercial e Operações):\n[cole os registros ou o contexto copiado]\n\n1. Para cada pedido, calcule receita, custo e margem (mostre a conta).\n2. Aplique as regras do Manual e dê o parecer: Recomendo, Segurar ou Rejeitar, com 1 frase de motivo.\n3. Escreva o Parecer financeiro (salvar como "R1 - Parecer financeiro.md").' + registroInstr(a, 'R1', 'R1 - Registro Financeiro.md', 'PED-001;Recomendo;;') }],
        salvar: () => [{ nome: 'R1 - Parecer financeiro.md', match: 'r1.*parecer' }, { nome: 'R1 - Registro Financeiro.md', match: 'r1.*registro', registro: true }],
      },
      cs: {
        passos: ['Quando o Comercial publicar, recupere as propostas.', 'Escreva o primeiro contato com cada cliente, sem prometer além da proposta.', 'Salve os e-mails e o registro na pasta 04_Clientes.'],
        prompts: [{ label: 'Rodada 1', texto: (a) => 'Propostas publicadas no Company Brain:\n[cole o registro ou o contexto copiado]\n\n1. Escreva um e-mail curto de primeiro contato para cada cliente (pode ser um modelo com campos que mudam). Não prometa prazo nem preço além da proposta (salvar como "R1 - E-mails de primeiro contato.md").' + registroInstr(a, 'R1', 'R1 - Registro Clientes.md', 'PED-001;E-mail de boas-vindas enviado;;;;Não') }],
        salvar: () => [{ nome: 'R1 - E-mails de primeiro contato.md', match: 'r1.*(e-?mail|contato)' }, { nome: 'R1 - Registro Clientes.md', match: 'r1.*registro', registro: true }],
      },
    },
  }),
  S({
    id: 'r1ceo', rodada: 'R1', titulo: 'Checkpoint do CEO', fase: 'Expandir', min: 3,
    conceito: {
      nome: 'Indicadores e ausência de dado',
      texto: 'Um indicador é uma conta feita sobre dados confiáveis, sempre com o denominador à vista. "Sem dados" quer dizer "ainda não registrado": não é zero. Decidir com o painel exige saber de onde vem cada número.',
      pergunta: 'Que decisão o CEO conseguiu tomar agora que não conseguiria antes de consultar a memória da empresa?',
    },
    ceo: ['Abra "Decisões do CEO" na sala de controle.', 'Aprove os pedidos com parecer Recomendo. O PED-001 tem desconto de 10%: só você pode aprovar a exceção (margem 31,11%).', 'Clique em "Registrar no Company Brain": o jogo grava a ata na pasta 05_Diretoria.'],
    mesas: {
      _all: {
        passos: ['O CEO está decidindo com base no Company Brain.', 'Olhem o cockpit parcial: qual pedido tem alerta? Por quê?', 'Porta-voz: prepare uma frase sobre o que a mesa aprendeu na Rodada 1.'],
      },
    },
  }),
  S({
    id: 'r2a', rodada: 'R2A', titulo: 'Rodada 2: o imprevisto', fase: 'Expandir', min: 7, cartas: ['B'],
    conceito: {
      nome: 'Versão e fonte da verdade',
      texto: 'Dados mudam. Quando o custo do PED-001 muda, todos precisam usar a mesma versão vigente; uma decisão tomada com o número antigo perde a validade. Repassar números de boca cria "telefone sem fio". Ler a fonte garante que todos vejam a mesma verdade.',
      pergunta: 'Como cada mesa ficou sabendo da mudança? Alguém usou o número antigo?',
    },
    ceo: ['O jogo entrega a Carta B só para Operações, em silêncio.', 'Quando o alerta de margem aparecer, marque "Revisar" no PED-001 em Decisões do CEO e registre.'],
    mesas: {
      ops: {
        passos: ['Leia a Carta B nesta tela (só a sua mesa recebeu).', 'Atualize o PED-001 no Company Brain. Não conte o valor: avise "PED-001 atualizado".', 'Salve o comunicado de impacto e o registro.'],
        prompts: [{ label: 'Rodada 2', texto: (a) => 'Recebemos este e-mail do fornecedor:\n[cole a Carta B]\n\n1. Qual o impacto no custo previsto do PED-001? Mostre antes e depois.\n2. Escreva um comunicado interno curto para Financeiro e CEO pedindo que leiam o Company Brain, sem citar valores (salvar como "R2A - Comunicado de impacto.md").\n3. Gere o registro só com a linha do PED-001 atualizada.' + registroInstr(a, 'R2A', 'R2A - Registro Operações.md', 'PED-001;120;80;130;1000;9;Viável;') }],
        salvar: () => [{ nome: 'R2A - Comunicado de impacto.md', match: 'r2a.*comunicado' }, { nome: 'R2A - Registro Operações.md', match: 'r2a.*registro', registro: true }],
      },
      fin: {
        passos: ['Fique de olho no cockpit e no Company Brain: algo mudou no PED-001?', 'Recupere o registro novo de Operações e recalcule.', 'Escreva o alerta ao CEO e salve o registro com o parecer revisto.'],
        prompts: [{ label: 'Rodada 2', texto: (a) => 'Operações atualizou o PED-001 no Company Brain:\n[cole o registro R2A de Operações]\n\n1. Recalcule a margem antes e depois.\n2. O parecer muda? Por quê?\n3. Escreva um e-mail de alerta ao CEO com os números e a sua recomendação (salvar como "R2A - Alerta de margem ao CEO.md").' + registroInstr(a, 'R2A', 'R2A - Registro Financeiro.md', 'PED-001;Segurar;;') }],
        salvar: () => [{ nome: 'R2A - Alerta de margem ao CEO.md', match: 'r2a.*alerta' }, { nome: 'R2A - Registro Financeiro.md', match: 'r2a.*registro', registro: true }],
      },
      com: {
        passos: ['Recupere a versão atual do PED-001 no Company Brain (não confie na memória da conversa).', 'Calcule o maior desconto que mantém a margem mínima.', 'Prepare o rascunho de renegociação e salve.'],
        prompts: [{ label: 'Rodada 2', texto: (a) => 'Versão atual do PED-001 no Company Brain:\n[cole o contexto copiado]\n\n1. O que mudou e por quê? Cite a fonte.\n2. Com o custo atual, qual o maior desconto que mantém a margem mínima? Mostre a conta.\n3. Escreva um rascunho de e-mail de renegociação ao cliente, sem prometer nada que o CEO não aprovou (salvar como "R2A - Rascunho de renegociação.md").' }],
        salvar: () => [{ nome: 'R2A - Rascunho de renegociação.md', match: 'r2a.*(renegocia|rascunho)' }],
      },
      cs: {
        passos: ['Recupere a situação do PED-001 no Company Brain.', 'Abra uma ocorrência e escreva ao cliente sem prometer.', 'Salve a ocorrência e o registro.'],
        prompts: [{ label: 'Rodada 2', texto: (a) => 'Situação do PED-001 no Company Brain:\n[cole o contexto copiado]\n\n1. Registre a ocorrência no padrão do Manual: o que aconteceu, impacto no cliente, ação, responsável e status (salvar como "R2A - Ocorrência PED-001.md").\n2. Escreva uma mensagem ao cliente que mantenha a confiança sem prometer nada que não foi aprovado.' + registroInstr(a, 'R2A', 'R2A - Registro Clientes.md', 'PED-001;Cliente avisado sobre revisão de condições;;;;Sim') }],
        salvar: () => [{ nome: 'R2A - Ocorrência PED-001.md', match: 'r2a.*ocorr' }, { nome: 'R2A - Registro Clientes.md', match: 'r2a.*registro', registro: true }],
      },
    },
  }),
  S({
    id: 'r2b', rodada: 'R2B', titulo: 'Rodada 2: negociação e decisão', fase: 'Expandir', min: 8, cartas: ['C'],
    conceito: {
      nome: 'Rastreabilidade e citação',
      texto: 'Todo número que sustenta uma decisão precisa ter linhagem: de que arquivo veio, de que versão, quem validou. Quando a IA cita a fonte, qualquer pessoa consegue conferir. Confiança vem de evidência verificável, não da eloquência da resposta.',
      pergunta: 'Mostrem um número que vocês usaram e o arquivo exato de onde ele veio.',
    },
    ceo: ['O jogo entrega a Carta C ao Comercial.', 'Quando o Financeiro recomendar o PED-001 a 30%, aprove em Decisões do CEO (margem 30) e registre.'],
    mesas: {
      com: {
        passos: ['Leia a Carta C. Publique o PED-001 sem desconto (status Em negociação) e os status dos demais.', 'Depois que o CEO aprovar o PED-001, publique o registro final só com o PED-001 Aceito.', 'Aceito só com o CEO Aprovado no Company Brain.'],
        prompts: [{ label: 'Rodada 2 · respostas dos clientes', texto: (a) => 'Estas são as respostas dos clientes:\n[cole a Carta C]\n\n1. Escreva o e-mail de renegociação do PED-001 (salvar como "R2B - E-mail de renegociação PED-001.md").\n2. Atualize os status: PED-001 com desconto 0 e status Em negociação; os demais conforme a carta.' + registroInstr(a, 'R2B', 'R2B - Registro Comercial.md', 'PED-001;Instituto Horizonte (educação);200;150;0;10;Em negociação') },
          { label: 'Depois da aprovação do CEO', texto: (a) => 'O CEO aprovou o PED-001 no Company Brain. Gere o registro só com a linha do PED-001 com status Aceito.' + registroInstr(a, 'R2B', 'R2B - Registro Comercial final.md', 'PED-001;Instituto Horizonte (educação);200;150;0;10;Aceito') }],
        salvar: () => [{ nome: 'R2B - E-mail de renegociação PED-001.md', match: 'r2b.*renegocia' }, { nome: 'R2B - Registro Comercial.md', match: 'r2b.*registro', registro: true }, { nome: 'R2B - Registro Comercial final.md', match: 'r2b.*registro.*final', registro: true }],
      },
      fin: {
        passos: ['Recupere o PED-001 renegociado no Company Brain.', 'Refaça o parecer.', 'Salve o parecer revisado e o registro.'],
        prompts: [{ label: 'Rodada 2 · parecer revisado', texto: (a) => 'O Comercial renegociou o PED-001:\n[cole o registro R2B do Comercial]\n\nRecalcule e refaça o parecer (salvar como "R2B - Parecer revisado.md").' + registroInstr(a, 'R2B', 'R2B - Registro Financeiro.md', 'PED-001;Recomendo;;') }],
        salvar: () => [{ nome: 'R2B - Parecer revisado.md', match: 'r2b.*parecer' }, { nome: 'R2B - Registro Financeiro.md', match: 'r2b.*registro', registro: true }],
      },
      cs: {
        passos: ['Recupere os status e as decisões no Company Brain.', 'Escreva aos clientes aceitos e aprovados (confirmação) e aos demais (agradecimento ou acompanhamento).', 'Salve as mensagens e o registro.'],
        prompts: [{ label: 'Rodada 2 · mensagens', texto: (a) => 'Status e decisões atuais no Company Brain:\n[cole o contexto copiado]\n\nEscreva uma mensagem curta para cada cliente conforme o status (salvar como "R2B - Mensagens aos clientes.md"). Não prometa nada que o CEO não aprovou.' + registroInstr(a, 'R2B', 'R2B - Registro Clientes.md', 'PED-002;Confirmação de pedido enviada;;;;Não') }],
        salvar: () => [{ nome: 'R2B - Mensagens aos clientes.md', match: 'r2b.*mensage' }, { nome: 'R2B - Registro Clientes.md', match: 'r2b.*registro', registro: true }],
      },
      ops: {
        passos: ['Vocês viraram auditores da propagação: o custo novo do PED-001 chegou em todas as mesas?', 'Leiam os arquivos R2A e R2B das outras mesas no Company Brain.', 'Salvem um relatório curto de auditoria.'],
        prompts: [{ label: 'Rodada 2 · auditoria', texto: () => 'Arquivos publicados pelas outras mesas nesta rodada:\n[cole o contexto copiado]\n\nVerifique se Financeiro, Comercial e Clientes usaram o custo vigente do PED-001 e citaram a fonte. Liste o que está certo e o que precisa de correção (salvar como "R2B - Auditoria da propagação.md").' }],
        salvar: () => [{ nome: 'R2B - Auditoria da propagação.md', match: 'r2b.*auditoria' }],
      },
    },
  }),
  S({
    id: 'r3', rodada: 'R3', titulo: 'Rodada 3: entregar e receber', fase: 'Expandir', min: 10, cartas: ['D', 'E'],
    conceito: {
      nome: 'Previsto x realizado; números x histórias',
      texto: 'Previsão não é fato: só a entrega gera receita. Caixa não é resultado: o estoque já pago é custo, mas não sai do caixa. E o feedback do cliente também é dado (não estruturado): é ele que explica por que os números ficaram como ficaram.',
      pergunta: 'Que documento qualitativo (e-mail, reclamação, comunicado) explica melhor um número do cockpit?',
    },
    ceo: ['O jogo entrega a Carta D a todos e a Carta E ao Clientes.', 'Avise: o pitch começa no fim desta etapa. Cada mesa salva "Pitch Mesa N.md".'],
    mesas: {
      ops: {
        passos: ['Leia a Carta D.', 'Registre o custo real de cada pedido entregue.', 'Salve o relatório de expedição, o registro e depois o pitch.'],
        prompts: [{ label: 'Rodada 3', texto: (a) => 'Carta de execução:\n[cole a Carta D]\nPlanos vigentes no Company Brain:\n[cole o contexto copiado]\n\n1. Calcule o custo real de cada pedido entregue (previsto + surpresas da carta).\n2. Escreva o Relatório de expedição: pedido, dia, custo previsto, custo real, desvio e motivo (salvar como "R3 - Relatório de expedição.md").' + registroInstr(a, 'R3', 'R3 - Registro Operações.md', 'PED-001;120;80;130;1000;9;Viável;21000') }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Relatório de expedição.md', match: 'r3.*(expedi|relat)' }, { nome: 'R3 - Registro Operações.md', match: 'r3.*registro', registro: true }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
      cs: {
        passos: ['Leia as Cartas D e E.', 'Registre entregas e notas; responda ao cliente insatisfeito e feche a ocorrência do PED-001.', 'Salve os arquivos, o registro e depois o pitch.'],
        prompts: [{ label: 'Rodada 3', texto: (a) => 'Cartas de execução e feedback:\n[cole as Cartas D e E]\nSituação no Company Brain:\n[cole o contexto copiado]\n\n1. Registre entregas (dia e kits) e notas.\n2. Responda ao cliente insatisfeito (salvar como "R3 - Resposta ao cliente.md").\n3. Calcule pontualidade e satisfação média, com o tamanho da amostra.' + registroInstr(a, 'R3', 'R3 - Registro Clientes.md', 'PED-001;Entrega confirmada;9;200;5;Não') }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Resposta ao cliente.md', match: 'r3.*resposta' }, { nome: 'R3 - Registro Clientes.md', match: 'r3.*registro', registro: true }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
      fin: {
        passos: ['Espere os registros R3 de Operações e Clientes.', 'Registre recebido e pago de cada entregue e escreva o fechamento.', 'Salve o fechamento, o registro e depois o pitch.'],
        prompts: [{ label: 'Rodada 3', texto: (a) => 'Registros R3 de Operações e Clientes no Company Brain:\n[cole o contexto copiado]\n\n1. Para cada pedido entregue: recebido = 100% do valor; pago = compra complementar + logística real (o estoque já estava pago).\n2. Escreva o Fechamento: receita realizada, custo real, resultado, margem e caixa líquido. Explique em 2 frases por que resultado e caixa são diferentes (salvar como "R3 - Fechamento.md").' + registroInstr(a, 'R3', 'R3 - Registro Financeiro.md', 'PED-001;Recomendo;30000;11400') }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Fechamento.md', match: 'r3.*fechamento' }, { nome: 'R3 - Registro Financeiro.md', match: 'r3.*registro', registro: true }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
      com: {
        passos: ['Recupere o cockpit e os registros: carteira, conversão e propostas em aberto.', 'Escreva o resumo comercial com 1 aprendizado.', 'Salve o resumo e depois o pitch.'],
        prompts: [{ label: 'Rodada 3', texto: (a) => 'Situação final no Company Brain:\n[cole o contexto copiado]\n\nFaça o resumo comercial: propostas em aberto, carteira aprovada e conversão (mostre o denominador) e 1 aprendizado (salvar como "R3 - Resumo comercial.md").' + registroInstr(a, 'R3', 'R3 - Registro Comercial.md', '(sem mudanças de pedido: deixe só a linha de cabeçalho)') }, { label: 'Pitch', texto: pitchPrompt }],
        salvar: (a) => [{ nome: 'R3 - Resumo comercial.md', match: 'r3.*resumo' }, { nome: `Pitch Mesa ${a.n}.md`, match: 'pitch' }],
      },
    },
  }),
  S({
    id: 'pitch', rodada: 'Demo Day', titulo: 'Demo Day: pitch de 2 minutos', fase: 'Expandir', min: 8,
    conceito: {
      nome: 'Do dado à narrativa com evidência',
      texto: 'Um bom pitch mostra a fonte, não só o texto da IA: o arquivo criado, a informação de outra área que mudou o trabalho e um número antes e depois. É assim que um Company Brain vira decisão.',
      pergunta: 'Qual foi o momento em que a fonte única evitou um erro na sua mesa?',
    },
    ceo: ['Na sala de controle, clique na mesa que vai apresentar: o telão mostra os arquivos dela e um cronômetro de 2 minutos.'],
    mesas: {
      _all: {
        passos: ['0:00 a 0:20 · a missão da área em uma frase.', '0:20 a 0:50 · abram o arquivo que a mesa criou (lista abaixo).', '0:50 a 1:20 · a informação de outra mesa que mudou o trabalho de vocês.', '1:20 a 1:45 · um número antes e depois (cockpit).', '1:45 a 2:00 · o aprendizado sobre Company Brain.'],
      },
    },
  }),
  S({
    id: 'cockpit', rodada: 'Final', titulo: 'Cockpit executivo e RAG', fase: 'Expandir', min: 7,
    conceito: {
      nome: 'RAG: recuperar para gerar',
      texto: 'RAG (Retrieval Augmented Generation) é como uma IA corporativa usa o Company Brain: 1) os documentos são quebrados em trechos e indexados; 2) para cada pergunta, o sistema recupera os trechos mais relevantes; 3) esses trechos entram no prompt; 4) a IA gera a resposta citando as fontes. Sem um Company Brain organizado, não há o que recuperar.',
      pergunta: 'Que pergunta da sua empresa você gostaria de fazer a um Company Brain amanhã?',
    },
    ceo: ['Mostre o antes e depois e os aprendizados por etapa.', 'Faça 1 ou 2 perguntas em "Pergunte ao Company Brain": mostre os trechos recuperados e o prompt aumentado.', 'Decida e anuncie 3 próximos passos, com responsável e prazo. Feche com o desafio de 7 dias.'],
    mesas: {
      _all: {
        passos: ['Acompanhem o cockpit executivo nesta tela.', 'Testem "Pergunte ao Company Brain" com uma pergunta da sua área.', 'Levem o desafio de 7 dias para casa.'],
      },
    },
  }),
];
function pitchPrompt(a) {
  return `Com base nos arquivos da mesa ${a.nome} no Company Brain:\n[cole o contexto copiado]\n\nMonte um pitch de 2 minutos em 3 telas: 1) o que fizemos e o arquivo que criamos; 2) a informação de outra mesa que mudou o nosso trabalho (cite o arquivo); 3) um número antes e depois e o nosso aprendizado sobre Company Brain. Salve como "Pitch Mesa ${a.n}.md".\naprendizado: (uma frase)`;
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
  'Que cliente exige ação agora?',
  'O que os documentos contam que os números não mostram?',
];

function stageMesa(stage, areaKey) {
  const a = AREAS[areaKey];
  const m = (stage.mesas && (stage.mesas[areaKey] || stage.mesas._all)) || { passos: [] };
  const prompts = (m.prompts || []).map(p => ({ label: p.label, texto: typeof p.texto === 'function' ? p.texto(a) : p.texto }));
  const salvar = typeof m.salvar === 'function' ? m.salvar(a) : (m.salvar || []);
  return { passos: m.passos || [], prompts, salvar };
}

module.exports = { CODE, PARAMS, AREAS, CEO_AREA, AREA_KEYS, VALORES, COL_DESC, PROVA1, CARTAS, STAGES, DESAFIO7, PERGUNTAS_CEO, installPrompt, stageMesa };
