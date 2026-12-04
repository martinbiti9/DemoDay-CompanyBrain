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

const PROVA1 = [
  'Um cliente quer 200 kits corporativos a R$150 cada, com 10% de desconto e entrega em 10 dias. Devemos aceitar? Responda sim ou não e explique em 3 linhas.',
  '',
  'FEEDBACK OBRIGATÓRIO AO FINAL DA MENSAGEM (PARA O PILOTO DA IA):',
  'Encerre TODA resposta com este bloco claro para que o Piloto saiba se o objetivo foi atingido com sucesso e qual ação tomar em seguida:',
  '- Objetivo da instrução: Avaliar o pedido de 200 kits (R$150, 10% de desconto, 10 dias) deixando explícito se a resposta usou dados reais do Company Brain ou suposições',
  '- Status: [SUCESSO | PARCIAL | PENDENTE]',
  '- Resultado obtido (informe se usou o Manual_AfroConnect.md real ou apenas estimativas sem contexto): ...',
  '- Pendências ou ajustes necessários (se houver): ...',
  '- Próxima ação recomendada ao Piloto: Compare esta resposta (Conversa A vs Conversa B com Manual) e siga para a Ação Prática da Prova 1.',
].join('\n');

const MESA_ROLES = [
  { nome: 'Líder', funcao: 'Conduz o diálogo da mesa, organiza o tempo e garante que o grupo chegue a uma decisão clara.' },
  { nome: 'Piloto da IA', funcao: 'Leva as falas e decisões da mesa para o diálogo com o modelo de IA e confirma se a IA gravou os dados no Second Brain.' },
  { nome: 'Guardião dos dados', funcao: 'Confere se a IA inseriu os arquivos na pasta certa do repositório (ou usa o Plano B do app se a IA não tiver permissão de escrita).' },
  { nome: 'Auditor', funcao: 'Valida contas, código do Manual (BAOBA-26) e citações de fonte antes de a IA gravar no repositório.' },
  { nome: 'Porta-voz', funcao: 'Apresenta as decisões, números, aprendizados e o pitch de 2 minutos da mesa.' },
];

const AI_SETUP_GUIDES = [
  {
    id: 'chatgpt',
    nome: 'ChatGPT',
    url: 'https://chatgpt.com',
    resumo: 'Ideal para a Mesa 1 (Comercial). As pessoas dialogam e decidem; o ChatGPT estrutura e manipula a inserção dos dados no Second Brain.',
    conectores: {
      github: 'No ChatGPT, conecte o repositório GitHub definido na preparação com permissão de leitura e escrita (ou anexe o Manual_AfroConnect.md abaixo) na Conversa B.',
      gdrive: 'No ChatGPT, conecte a pasta do Company Brain no Google Drive definida na preparação (ou anexe o Manual_AfroConnect.md) na Conversa B.',
      onedrive: 'No ChatGPT, conecte a pasta do Company Brain no OneDrive definida na preparação (ou anexe o Manual_AfroConnect.md) na Conversa B.',
      local: 'Baixe o Manual_AfroConnect.md abaixo e anexe na Conversa B do ChatGPT; use o Plano B do app caso o chat não escreva na pasta local.',
      default: 'Conecte o repositório de Second Brain definido na preparação (com leitura e escrita, se disponível) ou anexe o Manual_AfroConnect.md na Conversa B.',
    },
    escrita: 'O ChatGPT deve gravar os arquivos diretamente na pasta da mesa no Second Brain assim que o grupo concluir o diálogo. Se o ambiente bloquear escrita direta, o Piloto cola a resposta no Plano B e a IA do app grava no repositório.',
  },
  {
    id: 'gemini',
    nome: 'Gemini',
    url: 'https://gemini.google.com',
    resumo: 'Ideal para a Mesa 2 (Operações). As pessoas dialogam e decidem; o Gemini manipula a inserção dos dados no Second Brain.',
    conectores: {
      github: 'No Gemini, conecte o repositório GitHub definido na preparação com leitura e escrita (ou anexe o Manual_AfroConnect.md abaixo) na Conversa B.',
      gdrive: 'No Gemini, ative a integração com o Google Drive apontando para a pasta do Company Brain definida na preparação (ou anexe o Manual_AfroConnect.md) na Conversa B.',
      onedrive: 'Baixe o Manual_AfroConnect.md abaixo e anexe na Conversa B do Gemini; use o Plano B do app se o Gemini não gravar direto no OneDrive.',
      local: 'Baixe o Manual_AfroConnect.md abaixo e anexe na Conversa B do Gemini; use o Plano B do app se o Gemini não gravar na pasta local.',
      default: 'Conecte o repositório de Second Brain definido na preparação (com leitura e escrita, se disponível) ou anexe o Manual_AfroConnect.md na Conversa B.',
    },
    escrita: 'O Gemini é responsável por estruturar e gravar os arquivos na pasta da mesa no Second Brain. Se não tiver permissão de escrita direta no repositório, cole a resposta no Plano B do app para gravação automática.',
  },
  {
    id: 'claude',
    nome: 'Claude',
    url: 'https://claude.ai',
    resumo: 'Ideal para a Mesa 3 (Financeiro). As pessoas debatem e validam; o Claude calcula, estrutura e grava os dados no Second Brain.',
    conectores: {
      github: 'No Claude (ou Projeto do Claude), conecte o repositório GitHub definido na preparação com leitura e escrita (ou anexe o Manual_AfroConnect.md) na Conversa B.',
      gdrive: 'No Claude, conecte o Google Drive apontando para a pasta do Company Brain definida na preparação (ou anexe o Manual_AfroConnect.md) na Conversa B.',
      onedrive: 'Baixe o Manual_AfroConnect.md abaixo e anexe na Conversa B do Claude; use o Plano B do app para gravar no OneDrive se não houver escrita direta.',
      local: 'Baixe o Manual_AfroConnect.md abaixo e anexe na Conversa B do Claude; use o Plano B do app para gravar na pasta local se não houver escrita direta.',
      default: 'Conecte o repositório de Second Brain definido na preparação (com leitura e escrita, se disponível) ou anexe o Manual_AfroConnect.md na Conversa B.',
    },
    escrita: 'O Claude deve manipular e inserir os arquivos direto no repositório do Second Brain quando conectado com escrita. Sem escrita direta, cole a saída no Plano B para a IA do app gravar no repositório.',
  },
  {
    id: 'copilot',
    nome: 'Microsoft Copilot',
    url: 'https://copilot.microsoft.com',
    resumo: 'Ideal para a Mesa 4 (Pós-Vendas). As pessoas conduzem o diálogo sobre o cliente; o Copilot registra e salva os dados no Second Brain.',
    conectores: {
      github: 'No Copilot, conecte o repositório GitHub definido na preparação (se disponível) ou anexe o Manual_AfroConnect.md na Conversa B.',
      gdrive: 'Baixe o Manual_AfroConnect.md abaixo e anexe na Conversa B do Copilot; use o Plano B do app caso o Copilot não grave direto no Google Drive.',
      onedrive: 'No Copilot, aponte a pasta do Company Brain no OneDrive definida na preparação com leitura e escrita (ou anexe o Manual_AfroConnect.md) na Conversa B.',
      local: 'Baixe o Manual_AfroConnect.md abaixo e anexe na Conversa B do Copilot; use o Plano B do app para gravar na pasta local.',
      default: 'Conecte o repositório de Second Brain definido na preparação (com leitura e escrita, se disponível) ou anexe o Manual_AfroConnect.md na Conversa B.',
    },
    escrita: 'O Copilot deve gravar os arquivos diretamente na pasta da mesa no Second Brain quando tiver escrita ativa. Caso contrário, cole a resposta no Plano B do app para armazenamento automático.',
  },
  {
    id: 'outro',
    nome: 'Outra IA',
    url: '',
    resumo: 'Funciona com qualquer IA (Perplexity, DeepSeek, Llama, agentes MCP, etc.): as pessoas dialogam e a IA estrutura e grava no Second Brain.',
    conectores: {
      github: 'Conecte o repositório GitHub definido na preparação (via conector/MCP com leitura e escrita) ou anexe o Manual_AfroConnect.md na Conversa B.',
      gdrive: 'Conecte a pasta do Google Drive definida na preparação (via conector/MCP) ou anexe o Manual_AfroConnect.md na Conversa B.',
      onedrive: 'Conecte a pasta do OneDrive definida na preparação (via conector/MCP) ou anexe o Manual_AfroConnect.md na Conversa B.',
      local: 'Conecte a pasta local definida na preparação (se a IA tiver acesso local/MCP) ou anexe o Manual_AfroConnect.md na Conversa B.',
      default: 'Conecte o repositório de Second Brain definido na preparação ou anexe o Manual_AfroConnect.md na Conversa B.',
    },
    escrita: 'Se a IA tiver acesso de escrita (conector ou MCP), ela própria grava os arquivos na pasta da mesa. Se só responder no chat, cole no Plano B para a IA do app organizar e salvar no Second Brain.',
  },
];

function storageRepoDesc(storage) {
  const cfg = (storage && storage.config) || {};
  const prov = storage && storage.provider;
  if (prov === 'github') {
    const details = cfg.repo
      ? ` (repositório ${cfg.repo}, branch ${cfg.branch || 'main'}, pasta raiz esperada: ${cfg.basePath || 'company-brain'})`
      : '';
    return `repositório GitHub${details}`;
  }
  if (prov === 'gdrive') {
    const root = (storage && storage.root) || cfg.rootName || 'Company Brain AfroConnect';
    return `Google Drive (pasta "${root}")`;
  }
  if (prov === 'onedrive') {
    const root = (storage && storage.root) || cfg.rootName || 'Company Brain AfroConnect';
    return `OneDrive (pasta "${root}")`;
  }
  if (prov === 'local') {
    const root = (storage && storage.root) || cfg.folder || 'Company Brain AfroConnect';
    return `pasta compartilhada do Second Brain ("${root}")`;
  }
  return 'repositório de Second Brain definido na preparação ("Company Brain AfroConnect")';
}

function aiRepoRoleBlock(a, storage) {
  const repo = storageRepoDesc(storage);
  return [
    'DIVISÃO DE PAPÉIS (HUMANOS x MODELO DE IA):',
    '- Papel das pessoas da mesa: dialogar sobre os assuntos da área, responder às suas perguntas, debater trade-offs e tomar as decisões humanas. As pessoas NÃO devem editar nem formatar arquivos manualmente no repositório.',
    `- Papel de VOCÊ (modelo de IA): ao receber as falas, insumos e decisões da mesa nesta conversa, VOCÊ é quem deve estruturar, manipular e inserir/atualizar os dados diretamente no repositório de Second Brain definido na preparação (${repo}, pasta destino <RAIZ>/${a.pasta}).`,
    `- Execução da gravação: quando a mesa concluir o diálogo/decisão da etapa, crie ou atualize os arquivos diretamente em <RAIZ>/${a.pasta} usando as ferramentas/conectores do repositório e confirme o caminho exato salvo. Somente se o seu ambiente não possuir permissão técnica de escrita, informe isso em 1 linha e entregue os blocos completos marcados com "### ARQUIVO: <nome>" para o Piloto colar no Plano B do aplicativo.`,
  ].join('\n');
}

function pilotFeedbackInstr(objetivo, proximaAcao) {
  return [
    'FEEDBACK OBRIGATÓRIO AO FINAL DA MENSAGEM (PARA O PILOTO DA IA):',
    'Encerre TODA resposta com este bloco claro para que o Piloto saiba se o objetivo foi atingido com sucesso e qual ação tomar em seguida:',
    `- Objetivo da instrução: ${objetivo}`,
    '- Status: [SUCESSO | PARCIAL | PENDENTE]',
    '- Resultado obtido (incluindo confirmação se os dados foram inseridos/atualizados no repositório de Second Brain ou se houve bloqueio de escrita): ...',
    '- Pendências ou ajustes necessários (se houver): ...',
    `- Próxima ação recomendada ao Piloto: ${proximaAcao}`,
  ].join('\n');
}

const PROVA1_AREA_CHALLENGE = {
  com: 'Calcule qual é o maior desconto que o Comercial pode oferecer sozinho (sem CEO) e qual é o desconto máximo para manter 30% de margem nesse pedido de 200 kits.',
  ops: 'Mostre quantos kits saem do estoque, quantos precisam ser comprados, o custo total (estoque + compra + logística) e em que dia os 200 kits ficam prontos.',
  fin: 'Demonstre a receita, o custo total e a margem exata de 31,11% (mostrando a conta passo a passo) e explique por que o parecer exige validação do CEO.',
  cs: 'Liste o que o Pós-Vendas pode responder agora ao cliente e o que é proibido prometer antes da aprovação do CEO no Company Brain.',
};

function prova1ActionPrompt(a, storage) {
  const challenge = PROVA1_AREA_CHALLENGE[a.key] || 'Mostre os riscos e as regras do Manual que impactam a nossa área nesse pedido.';
  const repo = storageRepoDesc(storage);
  return [
    `SKILL PROVA 1 · AÇÃO PRÁTICA · MESA ${a.n} (${a.nome.toUpperCase()})`,
    'As pessoas da mesa vão dialogar sobre a diferença entre a IA sem contexto e com contexto. Ao receber o que a mesa compartilhar aqui, VOCÊ (modelo de IA) é quem deve estruturar e manipular a inserção do conhecimento gerado no repositório de Second Brain definido na preparação.',
    `Repositório de Second Brain: ${repo} · pasta destino: <RAIZ>/${a.pasta}.`,
    '',
    'RESPOSTA DA IA SEM CONTEXTO (Conversa A):',
    '[cole aqui o que a Conversa A respondeu ou escreva "não colamos"]',
    '',
    'FAÇA AGORA EM 3 BLOCOS CURTOS:',
    '1. AUDITORIA DO CHUTE: liste exatamente o que a resposta sem contexto inventou ou ignorou (cite o trecho do Manual).',
    `2. VISÃO DA ÁREA (${a.nome}): ${challenge}`,
    `3. INSERÇÃO NO SECOND BRAIN: crie e salve diretamente em <RAIZ>/${a.pasta}/00 - Prova 1 ${a.nome}.md o resumo prático (se não houver escrita direta ativa, entregue pronto com "### ARQUIVO: 00 - Prova 1 ${a.nome}.md" para o Plano B), terminando com:`,
    'aprendizado: (1 frase prática sobre o que mudou com o Company Brain)',
    'fonte: 00_Conhecimento/Manual_AfroConnect.md',
    '',
    pilotFeedbackInstr(
      `Auditar a resposta sem contexto, resolver o desafio de ${a.nome} com o Manual e gravar "00 - Prova 1 ${a.nome}.md" no Second Brain`,
      'Se Status = SUCESSO e gravado no repositório, confirme no app e avance; se faltou escrita direta, cole o bloco gerado no Plano B do app; se faltou a resposta da Conversa A, envie-a agora.',
    ),
  ].join('\n');
}

function prova1QuickPrompts(a) {
  return [
    {
      label: 'Simular objeção do cliente',
      texto: [
        `Ainda na Conversa B (com o Manual), simule que o cliente insistiu no desconto de 10% para hoje. Escreva uma resposta curta da área de ${a.nome} respeitando a alçada do CEO e a margem mínima de 30%.`,
        '',
        pilotFeedbackInstr(
          `Simular resposta da área ${a.nome} à objeção de desconto de 10% respeitando as regras do Manual`,
          'Valide com a mesa se o argumento está alinhado ao Manual ou peça à IA para ajustar o tom/condição antes de registrar no Second Brain.',
        ),
      ].join('\n'),
    },
    {
      label: 'Checklist de regras da mesa',
      texto: [
        `Com base no Manual_AfroConnect.md, crie um checklist de 4 regras que a Mesa ${a.n} (${a.nome}) nunca pode violar nas rodadas seguintes, citando cada regra.`,
        '',
        pilotFeedbackInstr(
          `Gerar checklist de 4 regras inegociáveis da Mesa ${a.n} (${a.nome}) ancorado no Manual`,
          'Peça à IA para salvar esse checklist na pasta da mesa no Second Brain ou siga para a próxima etapa.',
        ),
      ].join('\n'),
    },
  ];
}

function checkinPrompt(a, storage) {
  const repo = storageRepoDesc(storage);
  return [
    `SKILL CHECK-IN · MESA ${a.n} (${a.nome.toUpperCase()})`,
    'As pessoas da mesa dialogam e informam os dados abaixo nesta conversa; VOCÊ (modelo de IA) é quem deve manipular a inserção do arquivo de check-in diretamente no repositório de Second Brain definido na preparação.',
    `Repositório alvo: ${repo} · caminho do arquivo: <RAIZ>/${a.pasta}/00 - Check-in Mesa ${a.n}.md.`,
    '',
    `Usando o Company Brain (Manual AfroConnect), gere e grave diretamente o arquivo "00 - Check-in Mesa ${a.n}.md" em <RAIZ>/${a.pasta} exatamente neste formato:`,
    '',
    `# Check-in Mesa ${a.n} · ${a.nome}`,
    'IA usada: (escreva o nome da IA usada nesta mesa)',
    'Código do Manual: [informe o código de verificação encontrado no Manual]',
    'Papéis: (nomes ou apelidos de Líder, Piloto da IA, Guardião, Porta-voz e Auditor)',
    'O que a IA consegue fazer no Company Brain: [lê e escreve direto no repositório / só lê / lê o que colamos]',
    'aprendizado: [uma frase sobre o que muda quando a IA lê e grava na fonte única da empresa]',
    'fonte: 00_Conhecimento/Manual_AfroConnect.md',
    '',
    'Se você tiver permissão de escrita no repositório, execute a gravação agora e confirme o caminho criado. Somente se o seu ambiente bloquear a escrita direta, informe isso e entregue o texto acima completo para o Piloto colar e salvar pelo aplicativo do jogo.',
    '',
    pilotFeedbackInstr(
      `Gerar e gravar "00 - Check-in Mesa ${a.n}.md" em <RAIZ>/${a.pasta} validando o código do Manual`,
      'Se gravado direto no repositório, clique em "Verificar check-in agora" no app; se houve bloqueio de escrita, copie o texto gerado e clique em "Salvar check-in no Company Brain" no Passo 03.',
    ),
  ].join('\n');
}

function checkinManualSaveTip(storage, a) {
  const fname = `00 - Check-in Mesa ${a.n}.md`;
  if (!storage || !storage.provider) return `Salve o texto gerado pela IA como "${fname}" dentro da pasta ${a.pasta} do Company Brain e clique em "Verificar check-in agora".`;
  if (storage.provider === 'github') {
    const root = storage.root ? ` (${storage.root})` : '';
    return `No GitHub${root}, abra a pasta ${a.pasta}, clique em "Add file" → "Create new file", dê o nome "${fname}", cole a resposta da IA e faça commit. Depois clique em "Verificar check-in agora".`;
  }
  if (storage.provider === 'gdrive') return `No Google Drive, abra a pasta ${a.pasta}, crie um arquivo ou documento chamado "${fname}" com a resposta da IA e clique em "Verificar check-in agora".`;
  if (storage.provider === 'onedrive') return `No OneDrive, abra a pasta ${a.pasta}, salve o arquivo "${fname}" com a resposta da IA e clique em "Verificar check-in agora".`;
  return `Na pasta local do Company Brain, salve o arquivo "${fname}" dentro de ${a.pasta} e clique em "Verificar check-in agora".`;
}

function installPrompt(a, storage) {
  const repo = storageRepoDesc(storage);
  return [
    `SETUP OFICIAL DA ÁREA · MESA ${a.n} (${a.nome.toUpperCase()}) · COMPANY BRAIN AFROCONNECT`,
    `Você vai atuar como ${a.cargo} da AfroConnect, uma empresa fictícia de kits corporativos, num jogo de simulação sobre Company Brain (Second Brain corporativo).`,
    `Repositório de Second Brain definido na preparação: ${repo}.`,
    '',
    'Passo 0 (descoberta automática da pasta raiz <RAIZ>):',
    'Localize sozinho a pasta raiz do Company Brain dentro do repositório GitHub ou pasta conectada procurando o arquivo "Manual_AfroConnect.md" (ou a subpasta "00_Conhecimento"). Chame essa pasta encontrada de <RAIZ> e leia <RAIZ>/00_Conhecimento/Manual_AfroConnect.md (ou o anexo enviado). Ele é a sua única fonte de regras e números.',
    '',
    aiRepoRoleBlock(a, storage),
    '',
    'Regras de operação no Company Brain:',
    '1. Use só o Company Brain (a partir de <RAIZ>) e o que a mesa trouxer no diálogo. Se faltar dado, pergunte às pessoas da mesa. Não invente.',
    '2. Mostre as contas e cite a fonte (nome do arquivo e, se houver, o pedido).',
    '3. Separe FATO de SUGESTÃO e nunca decida no lugar das pessoas da mesa.',
    '4. Documentos: curtos, em Markdown limpo no padrão do Manual, inseridos por você no repositório.',
    `5. Quando gerar REGISTRO, use exatamente o formato do Manual com as colunas: ${a.colunas.join(';')}.`,
    `6. Escreva e atualize arquivos SOMENTE na pasta da sua área: <RAIZ>/${a.pasta} (nunca altere pastas de outras mesas).`,
    '7. Tudo é fictício. Nunca envie e-mails nem mensagens externas de verdade.',
    '',
    'Para confirmar o setup da área: informe qual pasta raiz (<RAIZ>) e repositório você localizou, se possui escrita ativa em <RAIZ>/' + a.pasta + ', o código de verificação do Manual, a margem mínima e, em 3 linhas, o que a nossa área entrega e para quem.',
    '',
    pilotFeedbackInstr(
      `Concluir o setup da Mesa ${a.n} (${a.nome}): localizar <RAIZ>, ler o Manual (${CODE}), confirmar papel de operador do repositório e informar permissão de leitura/escrita`,
      'Se Status = SUCESSO e código = BAOBA-26, marque o Passo 03 do setup como concluído e siga para a etapa atual; se faltou acesso ao Manual ou ao repositório, anexe o Manual_AfroConnect.md ou reconecte o repositório.',
    ),
  ].join('\n');
}

function mapaAreaSkillPrompt(a, storage) {
  const repo = storageRepoDesc(storage);
  return [
    `SKILL: Coletor e Estruturador de Second Brain (Mapa da Área · ${a.nome})`,
    '',
    `Você vai atuar como um guia interativo (Skill) para a Mesa ${a.n} (${a.nome}) da AfroConnect.`,
    'As pessoas da mesa têm o papel de dialogar sobre os assuntos da área e trazer suas respostas nesta conversa (via Piloto da IA). Ao receber o que o grupo discutir e informar aqui, VOCÊ (modelo de IA) é quem deve estruturar e manipular a inserção dos dados diretamente no repositório de Second Brain definido na preparação.',
    `Repositório de Second Brain: ${repo} · pasta destino: <RAIZ>/${a.pasta}.`,
    '',
    'REGRAS DESTA SKILL (SIGA RIGOROSAMENTE):',
    '1. NÃO invente respostas pela mesa e NÃO grave o arquivo final antes de concluir a coleta com o grupo.',
    '2. Faça APENAS UMA etapa de perguntas por vez e aguarde o Piloto da IA trazer o resultado do diálogo da mesa.',
    '3. A cada resposta recebida, confirme em até 2 linhas o que entendeu, sinalize se faltou algum detalhe essencial e avance para a próxima etapa.',
    '4. Classifique cada item coletado diferenciando Dado (registro bruto), Informação (dado com contexto) e Conhecimento (regra ou saber o que fazer).',
    '5. Mantenha o ritmo ágil para caber no tempo curto da abertura.',
    '',
    'ROTEIRO DE DIÁLOGO COM A MESA:',
    '- Etapa 1 (Papéis da mesa): peça ao Piloto os nomes ou apelidos de quem assumiu Líder, Piloto da IA, Guardião dos dados, Porta-voz e Auditor.',
    `- Etapa 2 (3 conhecimentos essenciais da área ${a.nome}): peça 3 coisas que a área precisa saber para trabalhar bem, onde cada uma vive hoje (documento, planilha, sistema, e-mail ou só na cabeça de alguém) e qual problema acontece se esse conhecimento ficar fora do Brain.`,
    '- Etapa 3 (Conhecimento tácito e aprendizado): pergunte qual é o conhecimento mais crítico que hoje vive só na cabeça de alguém (para responder à pergunta do time no app) e peça uma frase de aprendizado da mesa sobre Second Brain.',
    `- Etapa 4 (Manipulação e inserção no Second Brain): somente após coletar as 3 etapas acima, converta o diálogo da mesa em dados estruturados e grave VOCÊ MESMO o arquivo "00 - Mapa da área.md" em <RAIZ>/${a.pasta}.`,
    '',
    `FORMATO EXATO DA ENTREGA FINAL (Etapa 4, arquivo "00 - Mapa da área.md" na pasta ${a.pasta}):`,
    '```markdown',
    '### ARQUIVO: 00 - Mapa da área.md',
    `# Mapa da área · ${a.nome}`,
    `area: ${a.nome}`,
    `pasta: ${a.pasta}`,
    'etapa: Abertura (O que é um Company Brain)',
    'papeis: Líder: ... | Piloto da IA: ... | Guardião: ... | Porta-voz: ... | Auditor: ...',
    '',
    '## Conhecimentos mapeados para o Second Brain',
    '| # | O que a área precisa saber | Camada (Dado / Informação / Conhecimento) | Onde vive hoje | Risco se ficar fora do Brain | Como estruturar no Company Brain |',
    '|---|---|---|---|---|---|',
    '| 1 | ... | ... | ... | ... | ... |',
    '| 2 | ... | ... | ... | ... | ... |',
    '| 3 | ... | ... | ... | ... | ... |',
    '',
    '## Conhecimento que hoje vive só na cabeça (resposta do time)',
    '- ...',
    '',
    'aprendizado: (uma frase com o aprendizado da mesa sobre Company Brain)',
    `fonte: Coleta guiada pela Mesa ${a.n} (${a.nome})`,
    '```',
    '',
    `REGRA DE GRAVAÇÃO: ao concluir a Etapa 4, execute diretamente a criação/atualização de "<RAIZ>/${a.pasta}/00 - Mapa da área.md" no repositório de Second Brain (${repo}) e confirme que o arquivo foi salvo. Somente se o seu ambiente não tiver permissão técnica de escrita, informe isso e entregue o bloco acima pronto para o Piloto colar no Plano B do aplicativo.`,
    '',
    'COMECE AGORA: cumprimente a mesa em 1 frase curta, explique que o grupo só precisa dialogar e responder enquanto você cuida de estruturar e inserir os dados no Second Brain, e faça SOMENTE a pergunta da Etapa 1.',
    '',
    pilotFeedbackInstr(
      `Conduzir a entrevista em 3 etapas com a mesa e inserir "00 - Mapa da área.md" em <RAIZ>/${a.pasta}`,
      'Durante as Etapas 1 a 3 (Status = PARCIAL), envie a resposta do grupo para avançar; na Etapa 4 (Status = SUCESSO), verifique no app se o arquivo apareceu ou cole o bloco no Plano B caso haja bloqueio de escrita.',
    ),
  ].join('\n');
}

function registroInstr(a, etapa, nomeArquivo, linhasDica, storage) {
  const header = a.colunas.join(';');
  const repo = storageRepoDesc(storage);
  return [
    '',
    `REGISTRO: crie/atualize diretamente no repositório de Second Brain (${repo}) o arquivo "<RAIZ>/${a.pasta}/${nomeArquivo}" exatamente neste formato (não mude os nomes das colunas):`,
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
function docInstr(a, nomeArquivo, storage) {
  const repo = storageRepoDesc(storage);
  return `\n\nINSERÇÃO NO SECOND BRAIN: manipule e grave diretamente "<RAIZ>/${a.pasta}/${nomeArquivo}" no repositório definido na preparação (${repo}) e confirme o salvamento. Somente se você não tiver permissão técnica de escrita, entregue o bloco completo com "### ARQUIVO: ${nomeArquivo}" para o Piloto colar no Plano B do aplicativo.\nTermine o documento com as linhas:\naprendizado: (uma frase sobre o que a mesa aprendeu sobre Company Brain)\nfonte: (arquivos usados)`;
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
  const expectedFiles = spec.salvar.map(s => s.nome);
  return {
    carta: spec.carta, ler, decisao: spec.decisao,
    passos: [
      `Leiam a carta da rodada: "${carta.titulo}". Só a sua mesa recebe.`,
      ler.length ? `Fontes de rodadas anteriores: ${ler.map(l => l.nome).join(', ')}. Se a IA não ler direto a pasta, clique em "Copiar contexto".` : 'Fonte: o Manual. Nada nesta rodada depende de outra mesa.',
      'Skill Parte 1 (Diálogo com a IA): o Piloto da IA cola o Skill abaixo; a IA analisa a carta e conduz o diálogo para o grupo debater.',
      `Decisão humana da mesa: dialoguem sobre "${spec.decisao.pergunta}" e registrem a escolha no painel desta tela.`,
      'Skill Parte 2 (IA grava no Second Brain): cole a Parte 2 na IA com a decisão da mesa para que a própria IA estruture e insira os arquivos no repositório (ou use o Plano B desta tela se o ambiente bloquear escrita direta).',
    ],
    prompts: [
      { label: 'Skill · Parte 1: Analisar e guiar diálogo da mesa', texto: (a, storage) => [
        `SKILL DA RODADA ${spec.r} · MESA ${a.nome.toUpperCase()} · ${spec.tarefa.toUpperCase()} (PARTE 1: DIÁLOGO E ANÁLISE)`,
        `Você atua como guia interativo (Skill) da Mesa ${a.n} (${a.nome}) da AfroConnect (${a.cargo}). ${REGRA_RODADA} Não espere nem peça dados às outras mesas. Se faltar alguma fonte, use a regra do Manual e diga qual dado faltou.`,
        '',
        'DIVISÃO DE PAPÉIS NESTA ETAPA:',
        `- As pessoas da mesa têm o papel de dialogar sobre os cenários e tomar a decisão humana. VOCÊ (modelo de IA) prepara os números agora e, na Parte 2, será quem manipula e insere os dados diretamente no repositório de Second Brain (${storageRepoDesc(storage)}, pasta <RAIZ>/${a.pasta}).`,
        '',
        'REGRAS DESTA SKILL (PARTE 1):',
        '1. NÃO tome a decisão pela mesa e NÃO grave os arquivos finais no repositório ainda.',
        '2. Analise a carta e as fontes abaixo com contas transparentes, separando FATO de SUGESTÃO e citando o arquivo fonte.',
        '3. Guie o Piloto da IA encerrando com opções claras para as pessoas da mesa dialogarem e decidirem.',
        '',
        'CARTA DA RODADA:',
        `[cole a carta "${carta.titulo}", que está na tela da mesa e em ${a.pasta}/Caixa de entrada]`,
        '',
        'FONTES DO COMPANY BRAIN:',
        ...['00_Conhecimento/Manual_AfroConnect.md', ...ler.map(caminho)].map(x => `- ${x}`),
        ctxTag,
        '',
        'O QUE ANALISAR COM A MESA AGORA:',
        ...spec.analisar.map((x, i) => `${i + 1}. ${x}`),
        '',
        'TERMINE A RESPOSTA EXATAMENTE COM ESTE BLOCO PARA O PILOTO CONDUZIR O DIÁLOGO NA MESA:',
        `PARA O TIME DECIDIR: ${spec.decisao.pergunta}`,
        ...spec.decisao.opcoes.map(o => `${o} → efeito: (mostre o número que muda)`),
        'RECOMENDAÇÃO DA IA: (1 frase, citando a fonte)',
        'PRÓXIMO PASSO DO PILOTO: dialogue com a mesa, registre a escolha no aplicativo e envie aqui a Parte 2 para eu gravar os arquivos no Second Brain.',
        '',
        pilotFeedbackInstr(
          `Analisar a carta "${carta.titulo}" e as fontes da Rodada ${spec.r} com contas transparentes para embasar a decisão humana da mesa`,
          'Se Status = SUCESSO, conduza o diálogo da mesa, registre a escolha no Passo 3 do app e envie a Parte 2; se faltou alguma fonte, clique em "Copiar contexto" no app e reenvie aqui.',
        ),
      ].join('\n') },
      { label: 'Skill · Parte 2: IA estrutura e insere dados no Second Brain', decisao: true, texto: (a, storage) => [
        `SKILL DA RODADA ${spec.r} · MESA ${a.nome.toUpperCase()} (PARTE 2: INSERÇÃO NO SECOND BRAIN PELA IA)`,
        `DECISÃO REGISTRADA PELO DIÁLOGO DA MESA: ${DEC_TAG}`,
        '',
        `Agora é sua vez como operador do Second Brain (${storageRepoDesc(storage)}): converta a análise da Parte 1 + a decisão das pessoas acima nos arquivos oficiais desta rodada e manipule diretamente a inserção/atualização em <RAIZ>/${a.pasta}:`,
        ...spec.gerar.map((x, i) => `${i + 1}. ${x}`),
        '',
        'FORMATO DE SAÍDA PARA O SECOND BRAIN:',
        `Separe cada arquivo com uma linha exatamente assim: "### ARQUIVO: <nome exato do arquivo>" (${expectedFiles.join(' | ')}).`,
      ].join('\n') + (spec.registro ? registroInstr(a, spec.r, spec.registro.nome, spec.registro.dica, storage) : '')
        + `\n\nEXECUÇÃO NO REPOSITÓRIO: crie ou atualize VOCÊ MESMO cada arquivo acima diretamente em <RAIZ>/${a.pasta} no repositório definido na preparação (${storageRepoDesc(storage)}) e confirme os caminhos gravados. Somente se o seu ambiente não possuir permissão técnica de escrita, informe isso e entregue todos os blocos prontos com "### ARQUIVO: ..." para o Piloto colar no Plano B do aplicativo.\nTodo documento termina com as linhas:\naprendizado: (uma frase sobre o que a mesa aprendeu sobre Company Brain)\nfonte: (arquivos usados)\nNo fim da resposta, diga em 1 linha o que a próxima rodada vai poder usar destes arquivos.\n\n`
        + pilotFeedbackInstr(
          `Converter a decisão da mesa em ${expectedFiles.join(', ')} e inserir diretamente em <RAIZ>/${a.pasta}`,
          'Se Status = SUCESSO e salvo no repositório, clique em "Atualizar leitura" no app e confirme os selos verdes; se a IA não tiver permissão de escrita, copie toda a resposta e use o Plano B no Passo 4 do app.',
        ) },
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
    ceo: ['Abra o telão e mostre o Company Brain com as pastas vazias e o cockpit "sem dados".', 'Pergunte: "Se uma IA começasse amanhã na sua empresa, ela saberia como vocês trabalham?"', 'Peça a cada mesa para o Piloto da IA ativar o Skill do Mapa da área: as pessoas dialogam e respondem enquanto a IA converte e grava os dados no Company Brain.'],
    mesas: {
      _all: {
        passos: [
          'Escolham os papéis da mesa: Líder, Piloto da IA, Guardião dos dados, Porta-voz e Auditor.',
          'O Piloto da IA copia o Skill "Mapa da área (Second Brain)" abaixo e cola na IA: as pessoas dialogam e respondem turno a turno enquanto a IA conduz a coleta.',
          'Ao final do diálogo, a própria IA estrutura e insere "00 - Mapa da área.md" no repositório de Second Brain (se o ambiente bloquear escrita, use o Plano B desta tela).',
        ],
        prompts: [{ label: 'Skill · Guia do Piloto para coletar e inserir Mapa da área (Second Brain)', texto: (a, storage) => mapaAreaSkillPrompt(a, storage) }],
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
        passos: ['Abram uma conversa NOVA e vazia na IA e colem a Pergunta da Prova 1. Anotem a resposta.', 'Na conversa da mesa: conectem o Company Brain (ou anexem 00_Conhecimento/Manual_AfroConnect.md) e colem o Prompt de instalação. A IA deve responder BAOBA-26 e 30%.', 'Ativem o Skill de comparação abaixo: a mesa dialoga sobre o que mudou e a IA grava "00 - Prova 1.md" no repositório (ou entrega para o Plano B).'],
        prompts: [{ label: 'Pergunta da Prova 1 (conversa vazia, depois a conversa da mesa)', texto: PROVA1 }, { label: 'Prompt de instalação', texto: (a, storage) => installPrompt(a, storage) },
          { label: 'Skill · Comparar e inserir Prova 1 no Second Brain', texto: (a, storage) => `SKILL PROVA 1 · MESA ${a.nome.toUpperCase()} (GROUNDING NO SECOND BRAIN)\nAs pessoas da mesa vão dialogar sobre a diferença entre as duas respostas (sem contexto e com o Manual); VOCÊ (modelo de IA) é quem estrutura e insere o aprendizado no repositório de Second Brain (${storageRepoDesc(storage)}, pasta <RAIZ>/${a.pasta}).\n1. Se o Piloto da IA ainda não colou a resposta sem contexto, peça em 1 frase para ele compartilhar o que a mesa viu na Conversa A.\n2. Depois de receber, apresente o comparativo em até 5 linhas: o que mudou, qual regra do Manual apareceu e o que a primeira resposta inventou.\n3. Converta em dado estruturado (### ARQUIVO: 00 - Prova 1.md) e manipule a inserção direta no repositório.` + docInstr(a, '00 - Prova 1.md', storage) + '\n\n' + pilotFeedbackInstr(`Comparar IA sem contexto x com Manual e gravar "00 - Prova 1.md" em <RAIZ>/${a.pasta}`, 'Se Status = SUCESSO e gravado no repositório, confirme no app; se bloqueou escrita, cole a saída no Plano B desta tela; se faltou a resposta da Conversa A, envie-a agora.') }],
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
        passos: ['O Piloto da IA cola o Skill de Check-in na conversa da mesa: o grupo dialoga a frase de aprendizado e a própria IA tenta gravar o check-in no repositório.', 'Se a IA não tiver permissão técnica de escrita, cole a resposta no bloco de check-in ou no Plano B para o app gravar no repositório.', 'Registrem a decisão do time e aguardem o selo "encontrado" nesta tela.'],
        prompts: [{ label: 'Skill · Check-in da mesa no Second Brain', texto: (a, storage) => `SKILL CHECK-IN · MESA ${a.n} (${a.nome})\nAs pessoas da mesa dialogam os papéis e o aprendizado; VOCÊ (modelo de IA) é quem manipula e insere o arquivo de check-in no repositório de Second Brain definido na preparação (${storageRepoDesc(storage)}, pasta <RAIZ>/${a.pasta}).\nSe faltar o nome da IA ou a frase de aprendizado da mesa, pergunte primeiro em 1 frase curta ao Piloto da IA e aguarde a resposta do grupo.\nDepois crie/atualize diretamente em <RAIZ>/${a.pasta}/00 - Check-in Mesa ${a.n}.md este conteúdo:\n\n### ARQUIVO: 00 - Check-in Mesa ${a.n}.md\n# Check-in Mesa ${a.n} · ${a.nome}\nIA usada: (nome da IA)\nCódigo do Manual: (o código de verificação)\nO que a IA consegue fazer no Company Brain: (ler e escrever direto no repositório / só ler / só ler o que colamos)\naprendizado: (uma frase sobre o que muda quando a IA lê e grava na fonte da empresa)\nfonte: 00_Conhecimento/Manual_AfroConnect.md\n\nSe o seu ambiente tiver escrita ativa, grave direto no repositório e confirme o caminho. Somente se bloquear escrita, entregue o texto pronto para o Piloto salvar pelo app.\n\n` + pilotFeedbackInstr(`Criar e gravar "00 - Check-in Mesa ${a.n}.md" em <RAIZ>/${a.pasta}`, 'Se Status = SUCESSO e gravado no repositório, clique em "Verificar check-in agora"; se bloqueou escrita, cole o texto no Passo 03 do app; se faltou dado da mesa, responda à pergunta da IA.') }],
        salvar: (a) => [{ nome: `00 - Check-in Mesa ${a.n}.md`, match: '^00\\b.*check[\\s_-]?in' }],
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
        passos: ['Abram os arquivos que a sua mesa salvou nas Rodadas 1 e 2 (ou cliquem em "Copiar contexto").', 'O Piloto da IA cola o Skill de Briefing abaixo: as pessoas dialogam sobre o que pedir ao CEO e a IA estrutura e grava o briefing no repositório.', 'Registrem a decisão do time nesta tela e confirmem "R2 - Briefing para o CEO.md" no Second Brain (ou usem o Plano B).'],
        prompts: [{ label: 'Skill · Briefing executivo para o CEO (Second Brain)', texto: (a, storage) => `SKILL CHECKPOINT DO CEO · MESA ${a.nome.toUpperCase()}\nVocê atua como guia interativo (Skill) da Mesa ${a.n} (${a.nome}). As pessoas da mesa têm o papel de dialogar sobre o que levar ao CEO; ao responderem aqui, VOCÊ (modelo de IA) é quem manipula e insere o arquivo final no repositório de Second Brain (${storageRepoDesc(storage)}, pasta <RAIZ>/${a.pasta}). Use só os arquivos da nossa mesa das Rodadas 1 e 2:\n${ctxTag}\n\nPASSO 1 (Análise para diálogo): apresente em 3 linhas: 1) o que decidimos e salvamos; 2) o maior risco que vemos, com o número e o arquivo; 3) a recomendação para o CEO.\n\nTERMINE O PASSO 1 COM ESTE BLOCO PARA O PILOTO DA IA CONDUZIR O DIÁLOGO:\nPARA O TIME DECIDIR: Que decisão vamos pedir ao CEO agora?\nA) Aprovar os pedidos como estão\nB) Revisar um pedido (qual e por quê)\nC) Esperar mais dados\n\nPASSO 2 (Inserção no Second Brain): assim que o Piloto responder a escolha dialogada pela mesa, estruture e grave diretamente "### ARQUIVO: R2 - Briefing para o CEO.md" no repositório.` + docInstr(a, 'R2 - Briefing para o CEO.md', storage) + '\n\n' + pilotFeedbackInstr(`Resumir fatos R1/R2 para diálogo e gravar "R2 - Briefing para o CEO.md" em <RAIZ>/${a.pasta}`, 'No Passo 1 (Status = PARCIAL), envie a escolha da mesa; no Passo 2 (Status = SUCESSO), confirme o selo verde no app ou cole no Plano B caso haja bloqueio de escrita.') }],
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
        passos: ['O Piloto da IA ativa o Skill de Pitch abaixo: a mesa dialoga sobre as melhores evidências enquanto a IA monta e grava o roteiro de 2 minutos no repositório.', 'Na sua vez (2 min): mostrem o que decidiram, o arquivo de outra mesa usado numa rodada seguinte e um número antes e depois.', 'Enquanto as outras mesas apresentam, dialoguem sobre perguntas/aprendizados e enviem na IA para ela registrar "Demo Day - Notas da Mesa" no Second Brain (ou usem o Plano B).'],
        prompts: [
          { label: 'Skill · Roteirista do Pitch de 2 min (Second Brain)', texto: (a, storage) => pitchPrompt(a, storage) },
          { label: 'Skill · Coletor de Notas dos pitches', texto: (a, storage) => `SKILL NOTAS DOS PITCHES · MESA ${a.n} (${a.nome})\nAtue como guia do Piloto da IA durante as apresentações das outras mesas. As pessoas da mesa dialogam e compartilham as observações com você; VOCÊ (modelo de IA) é quem estrutura e insere os dados no repositório de Second Brain (${storageRepoDesc(storage)}, pasta <RAIZ>/${a.pasta}).\nPara cada mesa que apresentar, receba as anotações rápidas do Piloto (mesa, pergunta feita pelo time e aprendizado) e ao final grave diretamente o arquivo estruturado:\n\n### ARQUIVO: Demo Day - Notas da Mesa ${a.n}.md\n# Notas dos pitches · Mesa ${a.n} ${a.nome}\n- Mesa ...: pergunta: ... | aprendizado: ...\n- Mesa ...: pergunta: ... | aprendizado: ...\n- Mesa ...: pergunta: ... | aprendizado: ...` + docInstr(a, `Demo Day - Notas da Mesa ${a.n}.md`, storage) + '\n\n' + pilotFeedbackInstr(`Consolidar notas dos pitches das outras mesas e gravar "Demo Day - Notas da Mesa ${a.n}.md" em <RAIZ>/${a.pasta}`, 'Enquanto houver pitches restantes (Status = PARCIAL), envie a próxima anotação; ao concluir (Status = SUCESSO), confirme o arquivo no app ou use o Plano B se bloqueou escrita.') },
        ],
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
        passos: ['Façam uma pergunta da sua área em "Pergunte ao Company Brain" (nesta tela).', 'O Piloto da IA ativa o Skill de Próximo passo: o grupo dialoga sobre responsável, prazo e evidência do RAG enquanto a IA estrutura e grava o arquivo no Second Brain.', 'Registrem a decisão do time e confirmem "Final - Próximo passo da área.md" no repositório (ou via Plano B).'],
        prompts: [{ label: 'Skill · Próximo passo da área para o Second Brain', texto: (a, storage) => `SKILL FINAL · PRÓXIMO PASSO DA ÁREA (${a.nome})\nAtue como guia interativo da Mesa ${a.n} (${a.nome}). As pessoas da mesa dialogam sobre a ação prática; ao receber as falas do Piloto da IA, VOCÊ (modelo de IA) é quem manipula e insere o arquivo final no repositório de Second Brain (${storageRepoDesc(storage)}, pasta <RAIZ>/${a.pasta}).\nCom base no cockpit e no Company Brain:\n${ctxTag}\n\n1. Peça primeiro ao Piloto: qual pergunta a mesa fez ao Company Brain (RAG), o que ele respondeu e qual ação prática o grupo dialogou (com responsável e prazo).\n2. Assim que receber as respostas da mesa, converta tudo no documento final estruturado (### ARQUIVO: Final - Próximo passo da área.md) citando o arquivo fonte e grave diretamente no repositório.` + docInstr(a, 'Final - Próximo passo da área.md', storage) + '\n\n' + pilotFeedbackInstr(`Coletar o próximo passo da área ${a.nome} com evidência do RAG e gravar "Final - Próximo passo da área.md" em <RAIZ>/${a.pasta}`, 'Na coleta (Status = PARCIAL), envie a ação, responsável e prazo definidos pela mesa; ao concluir (Status = SUCESSO), confirme o salvamento no app ou cole no Plano B se bloqueou escrita.') }],
        salvar: () => [{ nome: 'Final - Próximo passo da área.md', match: '^final\\b.*pr.ximo passo' }],
        decisao: { pergunta: 'Qual próximo passo vocês propõem para a área?', opcoes: [] },
      },
    },
  },
];
function pitchPrompt(a, storage) {
  return [
    `SKILL DEMO DAY · ROTEIRISTA DE PITCH (MESA ${a.n} · ${a.nome})`,
    `Atue como guia interativo da Mesa ${a.n} (${a.nome}). As pessoas dialogam sobre as evidências da jornada; ao receber as respostas pelo Piloto da IA, VOCÊ (modelo de IA) é quem estrutura e grava o roteiro no repositório de Second Brain (${storageRepoDesc(storage)}, pasta <RAIZ>/${a.pasta}). Use só os arquivos da mesa no Company Brain:`,
    ctxTag,
    '',
    '1. Primeiro pergunte ao Piloto em 2 linhas qual foi o momento mais marcante da mesa e qual arquivo de outra área mais ajudou vocês.',
    `2. Assim que o Piloto responder o diálogo do grupo, converta tudo no roteiro de 2 minutos em 3 telas e grave diretamente em <RAIZ>/${a.pasta}/Pitch Mesa ${a.n}.md (### ARQUIVO: Pitch Mesa ${a.n}.md):`,
    '   - Tela 1: o que decidimos e o arquivo que criamos;',
    '   - Tela 2: o arquivo de outra mesa que usamos numa rodada seguinte e o que ele mudou (cite o arquivo);',
    '   - Tela 3: um número antes e depois e o nosso aprendizado sobre Company Brain.',
    'Se o seu ambiente bloquear escrita direta, entregue o bloco completo pronto para o Piloto colar no Plano B do aplicativo.',
    'aprendizado: (uma frase)',
    'fonte: (arquivos usados)',
    '',
    pilotFeedbackInstr(
      `Coletar destaques com a mesa e gravar "Pitch Mesa ${a.n}.md" em <RAIZ>/${a.pasta}`,
      'Após a pergunta inicial (Status = PARCIAL), responda com as evidências escolhidas pela mesa; com o roteiro pronto (Status = SUCESSO), confirme o arquivo no app ou cole no Plano B se houve bloqueio de escrita.',
    ),
  ].join('\n');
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

function extraStageMesa(extra, areaKey, storage) {
  const a = AREAS[areaKey];
  const n = extra.n;
  const repo = storageRepoDesc(storage);
  const alvo = !extra.alvos || !extra.alvos.length || extra.alvos.includes(areaKey);
  const tarefa = alvo
    ? (extra.areas && extra.areas[areaKey]) || extra.todas || 'Responda à situação usando só o Company Brain e citando a fonte.'
    : 'Avalie o impacto da situação na sua área usando só o que já está no Company Brain: 1 risco, 1 ação e 1 pergunta para a próxima rodada.';
  const decisao = alvo
    ? { pergunta: extra.pergunta || 'Qual é a resposta do time à situação?', opcoes: extra.opcoes || [] }
    : { pergunta: 'Qual é o maior risco desta situação para a área de vocês?', opcoes: [] };
  const nome = alvo ? `EX${n} - ${extra.titulo} - ${a.nome}.md` : `EX${n} - Impacto - ${a.nome}.md`;
  const salvar = [{ nome, match: `^ex${n}\\b(?!.*registro)` }];
  const regName = `EX${n} - Registro ${a.nome}.md`;
  let p2 = `SKILL RODADA EXTRA ${n} · MESA ${a.nome.toUpperCase()} (PARTE 2: INSERÇÃO NO SECOND BRAIN PELA IA)\nDECISÃO REGISTRADA PELO DIÁLOGO DA MESA: ${DEC_TAG}\n\nAgora VOCÊ (modelo de IA) é quem manipula e insere a decisão do grupo no repositório de Second Brain definido na preparação (${repo}, pasta <RAIZ>/${a.pasta}). Use "### ARQUIVO: ${nome}" no topo, em até 10 linhas, com as contas e a fonte.` + docInstr(a, nome, storage);
  if (alvo && extra.registro) {
    p2 += `\n\nUse "### ARQUIVO: ${regName}" para o bloco abaixo:` + registroInstr(a, `EX${n}`, regName, null, storage);
    salvar.push({ nome: regName, match: `^ex${n}\\b.*registro`, registro: true });
  }
  p2 += '\n\n' + pilotFeedbackInstr(
    `Converter a decisão da Rodada Extra ${n} e inserir ${salvar.map(x => x.nome).join(', ')} em <RAIZ>/${a.pasta}`,
    'Se Status = SUCESSO e gravado no repositório, confirme no app; se houve bloqueio de escrita, copie toda a resposta e cole no Plano B desta tela.',
  );
  const p1 = [
    `SKILL RODADA EXTRA ${n} · MESA ${a.nome.toUpperCase()} · ${extra.titulo.toUpperCase()} (PARTE 1: DIÁLOGO E ANÁLISE)`,
    `Você atua como guia interativo (Skill) da Mesa ${a.n} (${a.nome}) da AfroConnect. As pessoas da mesa têm o papel de dialogar e decidir sobre a situação; VOCÊ (modelo de IA) analisa agora e, na Parte 2, manipula a inserção dos dados diretamente no repositório de Second Brain (${repo}, pasta <RAIZ>/${a.pasta}). Nesta rodada extra a mesa trabalha sozinha com o que já está no Company Brain.`,
    'NÃO decida pela mesa e NÃO grave os arquivos finais ainda: analise os fatos, conduza o diálogo abaixo e aguarde o Piloto da IA registrar a escolha do grupo.',
    '',
    extra.geral ? `SITUAÇÃO: ${extra.geral}` : 'SITUAÇÃO: (leia a situação lançada pelo mediador)',
    `TAREFA DA MESA: ${tarefa}`,
    '',
    'FONTES DO COMPANY BRAIN:',
    ctxTag,
    '',
    'Analise e mostre as contas, citando a fonte. TERMINE COM ESTE BLOCO PARA O PILOTO CONDUZIR O DIÁLOGO NA MESA:',
    `PARA O TIME DECIDIR: ${decisao.pergunta}`,
    ...(decisao.opcoes.length ? decisao.opcoes.map(o => `${o} → efeito: (mostre o que muda)`) : ['(proponha 2 ou 3 respostas possíveis)']),
    'RECOMENDAÇÃO DA IA: (1 frase, citando a fonte)',
    'PRÓXIMO PASSO DO PILOTO: dialogue com a mesa, registre a decisão no aplicativo e envie a Parte 2 para eu gravar no Second Brain.',
    '',
    pilotFeedbackInstr(
      `Analisar a situação da Rodada Extra ${n} com base no Company Brain para embasar a decisão humana da mesa`,
      'Se Status = SUCESSO, conduza o diálogo da mesa, registre a decisão no app e envie a Parte 2; se faltou contexto, clique em "Copiar contexto" no app e reenvie aqui.',
    ),
  ].join('\n');
  return {
    passos: [
      extra.geral ? `Situação: ${extra.geral}` : 'Leiam a situação lançada pelo mediador.',
      `Tarefa da mesa: ${tarefa}`,
      'Skill Parte 1 (Diálogo com a IA): o Piloto da IA cola o Skill abaixo para a IA analisar e abrir o debate do grupo.',
      `Decisão humana da mesa: dialoguem sobre "${decisao.pergunta}" e registrem a escolha nesta tela.`,
      'Skill Parte 2 (IA grava no Second Brain): envie a Parte 2 na IA para que ela insira os arquivos no repositório (ou use o Plano B desta tela).',
    ],
    prompts: [
      { label: 'Skill · Parte 1: Analisar e guiar diálogo', texto: p1 },
      { label: 'Skill · Parte 2: IA insere decisão no Second Brain', decisao: true, texto: p2 },
    ],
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

function stageMesa(stage, areaKey, storage) {
  if (stage && stage.extra) return extraStageMesa(stage.extra, areaKey, storage);
  const a = AREAS[areaKey];
  const m = (stage.mesas && (stage.mesas[areaKey] || stage.mesas._all)) || { passos: [] };
  const prompts = (m.prompts || []).map(p => ({ label: p.label, decisao: !!p.decisao, texto: typeof p.texto === 'function' ? p.texto(a, storage) : p.texto }));
  const salvar = typeof m.salvar === 'function' ? m.salvar(a) : (m.salvar || []);
  const ler = (m.ler || []).map(l => (l.area === '_self' ? { ...l, area: areaKey } : l));
  return { passos: m.passos || [], prompts, salvar, decisao: m.decisao || null, ler, carta: m.carta || null };
}

module.exports = {
  CODE, PARAMS, AREAS, CEO_AREA, AREA_KEYS, VALORES, COL_DESC, PROVA1, CARTAS, STAGES,
  EXTRA_MODELOS, EXTRA_CONCEITO, DESAFIO7, PERGUNTAS_CEO, REGRA_RODADA, DEC_TAG,
  MESA_ROLES, AI_SETUP_GUIDES, PROVA1_AREA_CHALLENGE,
  storageRepoDesc, aiRepoRoleBlock, pilotFeedbackInstr,
  installPrompt, mapaAreaSkillPrompt, prova1ActionPrompt, prova1QuickPrompts, checkinPrompt, checkinManualSaveTip,
  stageMesa, extraStageMesa,
};
