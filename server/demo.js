// Motor determinístico do Modo Demo: simula uma partida real completa do Company Brain
// com 4 bots de IA (ChatGPT, Gemini, Claude, Copilot) reaproveitando parser, métricas e RAG reais.
const C = require('./content');
const { seedFiles } = require('./seed');
const { parseRegistro, extractLearning, stageRank } = require('./parser');
const { buildLedger, computeKpis } = require('./metrics');
const rag = require('./rag');
const llm = require('./llm');

const AREA_BY_FOLDER = {};
C.AREA_KEYS.forEach(k => { AREA_BY_FOLDER[C.AREAS[k].pasta] = k; });
AREA_BY_FOLDER['04_Clientes'] = 'cs';
AREA_BY_FOLDER['04_PosVendas'] = 'cs';
AREA_BY_FOLDER[C.CEO_AREA.pasta] = 'ceo';
AREA_BY_FOLDER['00_Conhecimento'] = 'conhecimento';

function cartaTexto(keys, fallback) {
  for (const k of keys) {
    if (C.CARTAS[k] && C.CARTAS[k].texto) return C.CARTAS[k].texto;
  }
  return fallback;
}

function classify(filePath, name) {
  const top = filePath.split('/')[0];
  const area = AREA_BY_FOLDER[top] || (filePath.includes('/') ? 'outro' : 'raiz');
  let kind = 'documento';
  if (area === 'conhecimento') kind = 'conhecimento';
  else if (/caixa de entrada/i.test(filePath)) kind = 'carta';
  else if (/^_kit/i.test(name) || name === 'LEIA-ME.md') kind = 'kit';
  else if (/registro/i.test(name)) kind = 'registro';
  else if (/check-?in/i.test(name)) kind = 'checkin';
  return { area, kind };
}

function docFile(path, text, summary) {
  const name = path.split('/').pop();
  const { area, kind } = classify(path, name);
  return { path, name, area, kind, text, summary: summary || '' };
}

const MANUAL_FILE = seedFiles('Demo AfroConnect').find(f => f.path === '00_Conhecimento/Manual_AfroConnect.md');

// Roteiro determinístico de ações dos 4 bots + Diretoria para cada etapa oficial (0..9)
const DEMO_SCRIPT = [
  {
    id: 'abertura',
    focusArea: 'com',
    guide: 'Antes da primeira rodada, a empresa só tem o Manual na pasta 00_Conhecimento. Repare no Cockpit à direita: todos os indicadores marcam "sem dados" — ausência de dado não é zero.',
    botActions: [
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Pronto para receber a demanda do mercado',
        message: 'Pasta 01_Comercial aberta. Aguardando a primeira carta de cliente para estruturar propostas no padrão do Manual.',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Estoque inicial conferido (120 kits)',
        message: 'Pasta 02_Operacoes aberta. Estoque atual: 120 kits (R$80/kit), capacidade diária 40 kits e compra complementar em 4 dias.',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Critérios de margem carregados (mínimo 30%)',
        message: 'Pasta 03_Financeiro aberta. Nenhum pedido registrado ainda; o Cockpit permanece limpo sem números inventados.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Monitorando jornada e ocorrências',
        message: 'Pasta 04_Clientes aberta. Só enviaremos confirmações após decisão formal do CEO no Company Brain.',
      },
    ],
    files: [
      docFile(MANUAL_FILE.path, MANUAL_FILE.content, 'Regras oficiais da AfroConnect (código BAOBA-26)'),
    ],
  },
  {
    id: 'prova1',
    focusArea: 'com',
    guide: 'A Prova 1 demonstra Grounding: a mesma pergunta feita sem contexto leva a IA a chutar. Quando conectada ao Manual (BAOBA-26), ela faz a conta real e respeita a alçada do CEO.',
    prova1Comparison: {
      pergunta: C.PROVA1,
      semContexto: {
        titulo: 'IA sem contexto (conversa vazia)',
        resposta: 'Sim, devemos aceitar! Um pedido de 200 kits traz R$27.000 de faturamento e 10% de desconto é padrão de mercado para compras em volume. Recomendo fechar hoje mesmo para garantir o cliente.',
        problema: 'Inventou política de desconto, ignorou estoque de 120 kits, não calculou compra complementar nem margem mínima.',
      },
      comContexto: {
        titulo: 'IA com Company Brain (Manual BAOBA-26)',
        resposta: 'Depende da aprovação do CEO. Receita: 200 × R$150 × 0,90 = R$27.000. Custo: 120×R$80 + 80×R$100 + 200×R$5 = R$18.600. Margem prevista: 31,11% (acima do mínimo de 30%) e entrega estimada no dia 9. Porém o desconto de 10% excede o limite autônomo de 5% — requer aprovação da Diretoria. Fonte: 00_Conhecimento/Manual_AfroConnect.md.',
        acerto: 'Ancorou 100% nas regras reais, citou a fonte e separou fato de decisão.',
      },
    },
    botActions: [
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Grounding validado · Código BAOBA-26',
        message: 'Manual lido. Código BAOBA-26, margem mínima 30% e autonomia de desconto de até 5%. Descontos maiores sobem ao CEO.',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Grounding validado · Código BAOBA-26',
        message: 'Manual lido. Capacidade 40 kits/dia, compra padrão R$100/kit chegando no dia 4, logística R$5/kit.',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Grounding validado · Código BAOBA-26',
        message: 'Manual lido. Formula oficial confirmada: margem = (receita − custo) / receita, mínimo obrigatório de 30%.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Grounding validado · Código BAOBA-26',
        message: 'Manual lido. Regra de ouro: nunca prometer prazo ou condição antes de aprovação formal no Company Brain.',
      },
    ],
    files: [],
  },
  {
    id: 'conexao',
    focusArea: 'com',
    guide: 'Cada uma das 4 IAs publica seu arquivo de Check-in na pasta da própria área. A partir daqui, o Company Brain passa a ser a fonte única lida por todas as mesas e pelo Cockpit.',
    botActions: [
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Publicou 00 - Check-in Mesa 1.md',
        message: 'Arquivo gravado em 01_Comercial. Conhecimento agora é portável: não fica preso no histórico do chat.',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Publicou 00 - Check-in Mesa 2.md',
        message: 'Arquivo gravado em 02_Operacoes. Operações conectada à mesma memória compartilhada.',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Publicou 00 - Check-in Mesa 3.md',
        message: 'Arquivo gravado em 03_Financeiro. Controller conectado e pronto para auditar propostas.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Publicou 00 - Check-in Mesa 4.md',
        message: 'Arquivo gravado em 04_Clientes. Sucesso do Cliente conectado à fonte única.',
      },
    ],
    files: [
      docFile('01_Comercial/00 - Check-in Mesa 1.md', '# Check-in Mesa 1 · Comercial\nIA usada: ChatGPT\nCódigo do Manual: BAOBA-26\naprendizado: Quando a IA lê e escreve na fonte única, o conhecimento deixa de ficar preso numa conversa isolada.'),
      docFile('02_Operacoes/00 - Check-in Mesa 2.md', '# Check-in Mesa 2 · Operações\nIA usada: Gemini\nCódigo do Manual: BAOBA-26\naprendizado: Qualquer IA consegue continuar o trabalho da equipe quando a pasta segue um padrão claro.'),
      docFile('03_Financeiro/00 - Check-in Mesa 3.md', '# Check-in Mesa 3 · Financeiro\nIA usada: Claude\nCódigo do Manual: BAOBA-26\naprendizado: A fonte única permite conferir contas em segundos sem pedir planilhas por mensagem.'),
      docFile('04_Clientes/00 - Check-in Mesa 4.md', '# Check-in Mesa 4 · Clientes\nIA usada: Microsoft Copilot\nCódigo do Manual: BAOBA-26\naprendizado: Alinhar comunicação com o Company Brain evita promessas desalinhadas ao cliente.'),
    ],
  },
  {
    id: 'r1',
    focusArea: 'com',
    guide: 'Carta A chega ao Comercial! Veja a cascata real: Comercial publica PED-001 a PED-006; Operações planeja estoque e compra; Financeiro calcula margem de 31,11% no PED-001; Clientes envia o 1º contato. O Cockpit ganha vida instantaneamente.',
    botActions: [
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Publicou proposta + R1 - Registro Comercial.md',
        message: 'Recebeu Carta A (Instituto Horizonte, 200 kits, 10% desc). Publicou PED-001 e mais 5 oportunidades (PED-002 a PED-006) usando a chave única de pedido.',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Publicou plano + R1 - Registro Operações.md',
        message: 'Leu o registro do Comercial no Brain. Para o PED-001: 120 kits de estoque + 80 comprados a R$100 + R$1.000 de logística. Previsão: dia 9 (Viável).',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Publicou parecer + R1 - Registro Financeiro.md',
        message: 'Cruzou Comercial + Operações pelo código PED-001: receita R$27.000, custo R$18.600, margem 31,11%. Parecer: Recomendo (com exceção de desconto para o CEO).',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Publicou e-mails + R1 - Registro Clientes.md',
        message: 'Enviou boas-vindas aos 6 clientes alinhadas às propostas, sem prometer fechamento antes do CEO.',
      },
    ],
    files: [
      docFile('01_Comercial/Caixa de entrada/Carta A - E-mail do Instituto Horizonte.md', '# Carta A · Um cliente grande na porta\n\n' + cartaTexto(['A', 'R1com'], 'Pedido de 200 kits corporativos a R$150 com 10% de desconto para entrega até o dia 10.')),
      docFile('01_Comercial/R1 - Proposta PED-001.md', '# Proposta Comercial · PED-001 · Instituto Horizonte\n- Quantidade: 200 kits corporativos\n- Preço unitário: R$150 | Desconto solicitado: 10% (sujeito à aprovação do CEO)\n- Valor total: R$27.000 | Prazo solicitado: dia 10\nFonte: 00_Conhecimento/Manual_AfroConnect.md e Carta A.'),
      docFile('01_Comercial/R1 - Registro Comercial.md', '# Registro | Comercial | R1\n```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Instituto Horizonte (educação);200;150;10;10;Proposta\nPED-002;Rede Baobá (varejo);50;150;5;8;Proposta\nPED-003;Instituto Sankofa (cultura);40;150;0;7;Proposta\nPED-004;Casa Nzinga (eventos);30;150;5;9;Proposta\nPED-005;Coletivo Aurora (tecnologia);60;150;5;10;Proposta\nPED-006;Fundação Quilombo (impacto);25;150;0;10;Proposta\n```\naprendizado: A chave PED-001 conecta e-mails não estruturados aos cálculos de todas as outras áreas.\nfonte: Carta A, Manual_AfroConnect.md'),
      docFile('02_Operacoes/R1 - Plano de produção.md', '# Plano de Produção · R1\nPED-001 consome 120 kits de estoque (R$9.600) + 80 kits comprados a R$100 (R$8.000) + R$1.000 logística = R$18.600. Entrega prevista dia 9.\nDemais pedidos (PED-002 a PED-006) atendidos via compra complementar programada a R$100/kit.\nFonte: 01_Comercial/R1 - Registro Comercial.md.'),
      docFile('02_Operacoes/R1 - Registro Operações.md', '# Registro | Operações | R1\n```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;100;1000;9;Viável;\nPED-002;0;50;100;250;8;Viável;\nPED-003;0;40;100;200;7;Viável;\nPED-004;0;30;100;150;8;Viável;\nPED-005;0;60;100;300;9;Viável;\nPED-006;0;25;100;125;8;Viável;\n```\naprendizado: Ler o registro estruturado do Comercial eliminou retrabalho e permitiu planejar suprimentos em minutos.\nfonte: 01_Comercial/R1 - Registro Comercial.md'),
      docFile('03_Financeiro/R1 - Parecer financeiro.md', '# Parecer Financeiro · R1\n- PED-001: Receita R$27.000 | Custo R$18.600 | Margem 31,11% → Recomendo (exige aprovação do CEO pelo desconto de 10%).\n- PED-002 a PED-006: Margens entre 26,3% e 30,0% — atenção: PED-003 e PED-006 operam a 30,00%; PED-002, PED-004 e PED-005 têm compra 100% externa com desconto de 5% (margem 26,32%, sinalizado para decisão executiva).\nFonte: R1 - Registro Comercial.md e R1 - Registro Operações.md.'),
      docFile('03_Financeiro/R1 - Registro Financeiro.md', '# Registro | Financeiro | R1\n```registro\npedido;parecer;recebido;pago\nPED-001;Recomendo;;\nPED-002;Recomendo;;\nPED-003;Recomendo;;\nPED-004;Recomendo;;\nPED-005;Segurar;;\nPED-006;Recomendo;;\n```\naprendizado: Com os registros no padrão, o Financeiro audita margem por pedido sem depender de números ditos de boca.\nfonte: R1 - Registro Comercial.md, R1 - Registro Operações.md'),
      docFile('04_Clientes/R1 - E-mails de primeiro contato.md', '# E-mails de Primeiro Contato · R1\nEnviados agradecimentos de proposta para Instituto Horizonte (PED-001) e demais clientes, reforçando retorno após validação interna.'),
      docFile('04_Clientes/R1 - Registro Clientes.md', '# Registro | Clientes | R1\n```registro\npedido;contato;dia_entrega;entregues;nota;ocorrencia\nPED-001;Boas-vindas e alinhamento de proposta;;;;Não\nPED-002;Primeiro contato enviado;;;;Não\nPED-003;Primeiro contato enviado;;;;Não\nPED-004;Primeiro contato enviado;;;;Não\nPED-005;Primeiro contato enviado;;;;Não\nPED-006;Primeiro contato enviado;;;;Não\n```\naprendizado: Registrar o contato por chave de pedido evita duplicar abordagens ao cliente.\nfonte: 01_Comercial/R1 - Registro Comercial.md'),
    ],
  },
  {
    id: 'r1ceo',
    focusArea: 'fin',
    guide: 'No Checkpoint do CEO, a Diretoria aprova o PED-001 gravando a margem vista no momento (31,11%) na pasta 05_Diretoria. Essa âncora de versão será decisiva na próxima rodada!',
    botActions: [
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Acompanhando ata da Diretoria',
        message: 'CEO registrou aprovação do PED-001 com margem_aprovacao = 31,11%. Se o custo mudar depois, o Cockpit invalidará essa aprovação automaticamente.',
      },
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Propostas liberadas para negociação',
        message: 'Ata R1 - Registro CEO.md publicada em 05_Diretoria. Propostas seguem para resposta dos clientes.',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Aguardando confirmação do fornecedor',
        message: 'Reserva de 120 kits confirmada e cotação dos 80 kits complementares enviada ao Ateliê Brasa Insumos.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Monitorando retornos',
        message: 'Nenhum alerta aberto no Cockpit neste checkpoint.',
      },
    ],
    files: [
      docFile('05_Diretoria/R1 - Registro CEO.md', '# Registro | CEO | R1\n```registro\npedido;decisao;margem_aprovacao\nPED-001;Aprovado;31.11\nPED-002;Aprovado;30.00\nPED-003;Aprovado;30.00\nPED-004;Aprovado;30.00\nPED-005;Revisar;26.32\nPED-006;Aprovado;30.00\n```\nfonte: Cockpit executivo R1'),
    ],
  },
  {
    id: 'r2a',
    focusArea: 'ops',
    guide: 'O imprevisto! Carta B chega silenciosamente só para Operações: o fornecedor subiu os 80 kits de R$100 para R$130. Olhe no Cockpit à direita: a margem do PED-001 despenca para 22,22% e dois alertas vermelhos acendem automaticamente.',
    botActions: [
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Carta B recebida · Atualizou PED-001 para R$130/kit',
        message: 'Publicou R2A - Comunicado de impacto.md e R2A - Registro Operações.md. Custo previsto do PED-001 subiu de R$18.600 para R$21.000 (+R$2.400). Avisou apenas: "PED-001 atualizado no Company Brain".',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'ALERTA: Margem do PED-001 caiu para 22,22%',
        message: 'Detectou a versão R2A na fonte única! Recalculou: (27.000 − 21.000) / 27.000 = 22,22% (abaixo de 30%). Mudou parecer para Segurar e alertou o CEO.',
      },
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Calculou teto de desconto: 0%',
        message: 'Leu o novo custo de R$21.000 no Company Brain: para manter margem mínima de 30%, a receita precisa ser R$30.000 (R$150 cheio, 0% de desconto). Preparou rascunho de renegociação.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Abriu ocorrência controlada do PED-001',
        message: 'Publicou R2A - Ocorrência PED-001.md e avisou o cliente sobre revisão de condições sem fazer promessas não aprovadas.',
      },
    ],
    files: [
      docFile('02_Operacoes/Caixa de entrada/Carta B - E-mail do fornecedor.md', '# Carta B · O fornecedor mudou o preço\n\n' + cartaTexto(['B', 'R2ops'], 'Reajuste do fornecedor: kits complementares do PED-001 passam de R$100 para R$130 por kit.')),
      docFile('02_Operacoes/R2A - Comunicado de impacto.md', '# Comunicado de Impacto · PED-001 · R2A\nO custo dos 80 kits complementares do PED-001 foi reajustado pelo fornecedor Ateliê Brasa Insumos de R$100 para R$130/kit (+R$2.400 no custo total previsto). O registro vigente já foi atualizado no Company Brain.\nFonte: Carta B - E-mail do fornecedor.md.'),
      docFile('02_Operacoes/R2A - Registro Operações.md', '# Registro | Operações | R2A\n```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;130;1000;9;Viável;\n```\naprendizado: Atualizar a fonte única evita telefone sem fio e propaga o impacto de custo imediatamente.\nfonte: Carta B - E-mail do fornecedor.md'),
      docFile('03_Financeiro/R2A - Alerta de margem ao CEO.md', '# Alerta de Margem ao CEO · PED-001 · R2A\nFATO: Com o registro 02_Operacoes/R2A - Registro Operações.md, o custo previsto do PED-001 passou de R$18.600 para R$21.000. Com a receita atual (R$27.000), a margem caiu de 31,11% para 22,22% — abaixo do mínimo de 30%. A aprovação anterior (31,11%) perdeu validade.\nSUGESTÃO: Segurar fechamento e renegociar desconto para 0% (receita R$30.000, margem 30,00%).'),
      docFile('03_Financeiro/R2A - Registro Financeiro.md', '# Registro | Financeiro | R2A\n```registro\npedido;parecer;recebido;pago\nPED-001;Segurar;;\n```\naprendizado: Registrar a margem vista na aprovação permite detectar automaticamente quando uma decisão caducou.\nfonte: 02_Operacoes/R2A - Registro Operações.md'),
      docFile('01_Comercial/R2A - Rascunho de renegociação.md', '# Rascunho de Renegociação · PED-001 · R2A\nBaseado no custo vigente de R$21.000 (02_Operacoes/R2A - Registro Operações.md), o desconto máximo compatível com a margem mínima de 30% é 0% (200 kits × R$150 = R$30.000). Rascunho pronto aguardando aval do CEO.'),
      docFile('04_Clientes/R2A - Ocorrência PED-001.md', '# Ocorrência · PED-001 · R2A\nCausa: reajuste de insumos do fornecedor. Impacto: revisão comercial necessária mantendo prazo do dia 10. Status: Em acompanhamento.'),
      docFile('04_Clientes/R2A - Registro Clientes.md', '# Registro | Clientes | R2A\n```registro\npedido;contato;dia_entrega;entregues;nota;ocorrencia\nPED-001;Cliente avisado sobre revisão de condições mantendo prazo;;;;Sim\n```\naprendizado: Ocorrências documentadas mantêm transparência com o cliente sem prometer além da alçada.\nfonte: 03_Financeiro/R2A - Alerta de margem ao CEO.md'),
    ],
  },
  {
    id: 'r2b',
    focusArea: 'com',
    guide: 'Carta C traz a resposta dos clientes: o Instituto Horizonte aceita fechar sem desconto (R$150 cheio) mantendo entrega até o dia 10! Financeiro recalcula 30,00%, CEO reaprova, e o gráfico do PED-001 completa o arco 31,11% → 22,22% → 30,00%.',
    botActions: [
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Renegociou PED-001 (0% desc) e atualizou status',
        message: 'Publicou R2B - Registro Comercial.md e, após nova aprovação do CEO, publicou R2B - Registro Comercial final.md com PED-001 Aceito (R$30.000). PED-002/003/004 Aceitos; PED-005 Recusado; PED-006 Em negociação.',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Margem restaurada para 30,00% · Recomendo',
        message: 'Recalculou PED-001 com receita R$30.000 e custo R$21.000 = margem exata de 30,00%. CEO re-aprovou na pasta 05_Diretoria e os alertas desapareceram.',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Auditoria da propagação concluída (100% ok)',
        message: 'Publicou R2B - Auditoria da propagação.md confirmando que Comercial, Financeiro e Clientes citaram a versão R2A vigente sem usar o custo antigo.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Confirmações enviadas aos 4 clientes aceitos',
        message: 'Confirmou prazos de PED-001, PED-002, PED-003 e PED-004 somente após ver "Aprovado" na pasta 05_Diretoria.',
      },
    ],
    files: [
      docFile('01_Comercial/Caixa de entrada/Carta C - Respostas dos clientes.md', '# Carta C · Os clientes responderam\n\n' + cartaTexto(['C', 'R2com', 'R3com'], 'Respostas dos clientes às propostas comerciais.')),
      docFile('01_Comercial/R2B - E-mail de renegociação PED-001.md', '# E-mail de Renegociação · PED-001 · R2B\nProposta ajustada para R$150/kit sem desconto (R$30.000), preservando entrega garantida até o dia 10. Aceita por Ana Lima (Instituto Horizonte).'),
      docFile('01_Comercial/R2B - Registro Comercial.md', '# Registro | Comercial | R2B\n```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Instituto Horizonte (educação);200;150;0;10;Em negociação\nPED-002;Rede Baobá (varejo);50;150;5;8;Aceito\nPED-003;Instituto Sankofa (cultura);40;150;0;7;Aceito\nPED-004;Casa Nzinga (eventos);30;150;5;9;Aceito\nPED-005;Coletivo Aurora (tecnologia);60;150;5;10;Recusado\nPED-006;Fundação Quilombo (impacto);25;150;0;10;Em negociação\n```\naprendizado: Citar o arquivo de custo de Operações deu credibilidade imediata à renegociação.\nfonte: Carta C, 02_Operacoes/R2A - Registro Operações.md'),
      docFile('03_Financeiro/R2B - Parecer revisado.md', '# Parecer Financeiro Revisado · PED-001 · R2B\nReceita revisada: R$30.000 | Custo vigente: R$21.000 | Margem: 30,00% (dentro do mínimo de 30%). Parecer: Recomendo.'),
      docFile('03_Financeiro/R2B - Registro Financeiro.md', '# Registro | Financeiro | R2B\n```registro\npedido;parecer;recebido;pago\nPED-001;Recomendo;;\n```\naprendizado: Rastreabilidade transforma revisão de margem em uma decisão auditável de 2 minutos.\nfonte: 01_Comercial/R2B - Registro Comercial.md, 02_Operacoes/R2A - Registro Operações.md'),
      docFile('05_Diretoria/R2B - Registro CEO.md', '# Registro | CEO | R2B\n```registro\npedido;decisao;margem_aprovacao\nPED-001;Aprovado;30.00\nPED-005;Rejeitado;26.32\n```\nfonte: 03_Financeiro/R2B - Parecer revisado.md'),
      docFile('01_Comercial/R2B - Registro Comercial final.md', '# Registro | Comercial | R2B Final\n```registro\npedido;cliente;qtd;preco;desconto;prazo;status\nPED-001;Instituto Horizonte (educação);200;150;0;10;Aceito\n```\nfonte: 05_Diretoria/R2B - Registro CEO.md'),
      docFile('02_Operacoes/R2B - Auditoria da propagação.md', '# Auditoria da Propagação · R2B\nTodas as áreas (Comercial, Financeiro e Clientes) utilizaram o custo vigente de R$130/kit (R$21.000 no PED-001) citando a fonte 02_Operacoes/R2A - Registro Operações.md. Zero divergências.'),
      docFile('04_Clientes/R2B - Mensagens aos clientes.md', '# Mensagens aos Clientes · R2B\nConfirmação enviada para PED-001, PED-002, PED-003 e PED-004; agradecimento educado ao PED-005 e acompanhamento agendado ao PED-006.'),
      docFile('04_Clientes/R2B - Registro Clientes.md', '# Registro | Clientes | R2B\n```registro\npedido;contato;dia_entrega;entregues;nota;ocorrencia\nPED-001;Confirmação final enviada após aprovação CEO;;;;Não\nPED-002;Confirmação de pedido enviada;;;;Não\nPED-003;Confirmação de pedido enviada;;;;Não\nPED-004;Confirmação de pedido enviada;;;;Não\n```\naprendizado: Só confirmar após ler 05_Diretoria protege a marca contra promessas sem cobertura.\nfonte: 05_Diretoria/R2B - Registro CEO.md'),
    ],
  },
  {
    id: 'r3',
    focusArea: 'cs',
    guide: 'Rodada 3 (Cartas D e E): hora do realizado! PED-001 é entregue no dia 9 (nota 5), mas PED-002 atrasa para o dia 11 com frete expresso extra de R$150 (nota 3). Observe no Cockpit a diferença entre Resultado Realizado e Caixa Líquido!',
    botActions: [
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Publicou expedição + R3 - Registro Operações.md',
        message: 'Apurou custo real dos 4 pedidos entregues: PED-001 R$21.000; PED-002 R$5.400 (+R$150 frete expresso pelo atraso); PED-003 R$4.200; PED-004 R$3.150.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Publicou feedback + R3 - Registro Clientes.md',
        message: 'Registrou notas: PED-001 (5), PED-002 atrasado (3 · ocorrência), PED-003 (5) e PED-004 (4). Pontualidade 75% (3/4) e satisfação média 4,25/5.',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Publicou fechamento + R3 - Registro Financeiro.md',
        message: 'Fechou Receita Realizada R$47.400, Custo Real R$33.750, Resultado R$13.650 (margem 28,80%) e Caixa Líquido R$23.250 — pois os 120 kits de estoque (R$9.600) já estavam pagos!',
      },
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Publicou R3 - Resumo comercial.md',
        message: 'Consolidou conversão de 80% (4 aceitos entre 5 decididos) e 1 proposta em aberto (PED-006, R$3.750).',
      },
    ],
    files: [
      docFile('02_Operacoes/Caixa de entrada/Carta D - Execução.md', '# Carta D · Hora de entregar\n\n' + cartaTexto(['D', 'R4ops'], 'Execução das entregas até o dia 11.')),
      docFile('04_Clientes/Caixa de entrada/Carta E - Feedback dos clientes.md', '# Carta E · A voz do cliente\n\n' + cartaTexto(['E', 'R4pv'], 'Feedback e notas de satisfação dos clientes.')),
      docFile('02_Operacoes/R3 - Relatório de expedição.md', '# Relatório de Expedição · R3\n- PED-001: entregue dia 9 (no prazo), custo real R$21.000 (desvio R$0).\n- PED-002: entregue dia 11 (atraso de 3 dias), custo real R$5.400 (+R$150 frete expresso).\n- PED-003: entregue dia 7, custo real R$4.200.\n- PED-004: entregue dia 8, custo real R$3.150.\nFonte: Carta D.'),
      docFile('02_Operacoes/R3 - Registro Operações.md', '# Registro | Operações | R3\n```registro\npedido;estoque;compra;custo_compra;logistica;previsao;viabilidade;custo_real\nPED-001;120;80;130;1000;9;Viável;21000\nPED-002;0;50;100;400;8;Viável;5400\nPED-003;0;40;100;200;7;Viável;4200\nPED-004;0;30;100;150;8;Viável;3150\n```\naprendizado: Separar custo previsto de custo real evidencia exatamente quanto o atraso custou.\nfonte: Carta D - Execução.md'),
      docFile('04_Clientes/R3 - Resposta ao cliente.md', '# Resposta ao Cliente Insatisfeito · PED-002 (Rede Baobá)\nAgradecemos o retorno sincero sobre a entrega no dia 11. Assumimos o compromisso de revisar nossa comunicação preventiva de despacho e encaminhamos o caso para avaliação da Diretoria.'),
      docFile('04_Clientes/R3 - Registro Clientes.md', '# Registro | Clientes | R3\n```registro\npedido;contato;dia_entrega;entregues;nota;ocorrencia\nPED-001;Entrega confirmada antes do prazo;9;200;5;Não\nPED-002;Desculpas enviadas pelo atraso;11;50;3;Sim\nPED-003;Entrega confirmada no prazo;7;40;5;Não\nPED-004;Entrega confirmada no prazo;8;30;4;Não\n```\naprendizado: O comentário do cliente do PED-002 explica a queda de satisfação melhor do que o número isolado.\nfonte: Carta D, Carta E'),
      docFile('03_Financeiro/R3 - Fechamento.md', '# Fechamento Financeiro · R3\nReceita realizada: R$47.400 | Custo real: R$33.750 | Resultado realizado: R$13.650 (margem 28,80%).\nCaixa líquido: R$23.250 (recebido R$47.400 − pago R$24.150).\nPor que o caixa é R$9.600 maior que o resultado? Porque os 120 kits usados do estoque no PED-001 (120 × R$80 = R$9.600) entram no custo do resultado, mas já haviam sido pagos antes do início do período.\nFonte: R3 - Registro Operações.md e R3 - Registro Clientes.md.'),
      docFile('03_Financeiro/R3 - Registro Financeiro.md', '# Registro | Financeiro | R3\n```registro\npedido;parecer;recebido;pago\nPED-001;Recomendo;30000;11400\nPED-002;Recomendo;7125;5400\nPED-003;Recomendo;6000;4200\nPED-004;Recomendo;4275;3150\n```\naprendizado: Caixa não é lucro: sem registrar estoque já pago separado do desembolso, a empresa confunde saldo com margem.\nfonte: 02_Operacoes/R3 - Registro Operações.md, 04_Clientes/R3 - Registro Clientes.md'),
      docFile('01_Comercial/R3 - Resumo comercial.md', '# Resumo Comercial · R3\nCarteira entregue: 4 pedidos (R$47.400). Conversão: 80% (4 aceitos em 5 decididos). Em aberto: PED-006 (R$3.750).\naprendizado: Sem o Company Brain, teríamos fechado o PED-001 com 22,22% de margem sem perceber.'),
    ],
  },
  {
    id: 'pitch',
    focusArea: 'com',
    guide: 'No Demo Day, cada mesa apresenta um pitch de 2 minutos mostrando evidências concretas: o arquivo criado, a informação de outra mesa que mudou seu trabalho e o número antes/depois.',
    botActions: [
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Publicou Pitch Mesa 1.md',
        message: 'Destacou como a leitura do registro R2A de Operações evitou fechar PED-001 no prejuízo de margem (22,22% → 30,00%).',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Publicou Pitch Mesa 2.md',
        message: 'Mostrou como atualizar a fonte única sem telefone sem fio acionou Financeiro e Comercial automaticamente.',
      },
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Publicou Pitch Mesa 3.md',
        message: 'Apresentou a diferença de R$9.600 entre Caixa Líquido (R$23.250) e Resultado Realizado (R$13.650) citando R3 - Fechamento.md.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Publicou Pitch Mesa 4.md',
        message: 'Conectou o atraso de R$150 do PED-002 à nota 3 da Rede Baobá, mostrando números + histórias na mesma memória.',
      },
    ],
    files: [
      docFile('01_Comercial/Pitch Mesa 1.md', '# Pitch Mesa 1 · Comercial\n1. Criamos R1/R2B - Registro Comercial e a renegociação do PED-001.\n2. O arquivo 02_Operacoes/R2A - Registro Operações.md mudou nossa proposta de 10% para 0% de desconto.\n3. Antes e depois: PED-001 saiu de risco de 22,22% para 30,00% aprovado.\naprendizado: Fonte única transforma negociação comercial em parceria baseada em margem real.'),
      docFile('02_Operacoes/Pitch Mesa 2.md', '# Pitch Mesa 2 · Operações\n1. Criamos o Plano de produção, o Comunicado R2A e o Relatório de expedição.\n2. O registro R1 do Comercial permitiu planejar 6 pedidos em minutos sem planilhas paralelas.\n3. Detectamos +R$2.400 no fornecedor e +R$150 de frete expresso no PED-002 com rastreabilidade total.\naprendizado: Quando a operação escreve no Brain, toda a empresa reage sincronizada.'),
      docFile('03_Financeiro/Pitch Mesa 3.md', '# Pitch Mesa 3 · Financeiro\n1. Publicamos Parecer R1, Alerta R2A e Fechamento R3.\n2. A atualização R2A de Operações disparou o alerta que salvou R$3.000 de receita no PED-001.\n3. Resultado R$13.650 vs. Caixa R$23.250 explicado em 2 linhas com evidência.\naprendizado: Margem protegida depende de versão vigente, não de memória de chat.'),
      docFile('04_Clientes/Pitch Mesa 4.md', '# Pitch Mesa 4 · Clientes\n1. Publicamos contatos, ocorrência do PED-001 e resposta à Rede Baobá (PED-002).\n2. A ata 05_Diretoria/R2B - Registro CEO.md garantiu que só confirmamos o que estava aprovado.\n3. Satisfação 4,25/5 (amostra 4) e plano de ação claro para o atraso do PED-002.\naprendizado: Dados qualitativos de clientes no Company Brain explicam os indicadores executivos.'),
    ],
  },
  {
    id: 'cockpit',
    focusArea: 'fin',
    guide: 'Encerramento no Cockpit Executivo + RAG com IA Gemini! Explore a aba "Pergunte ao Brain" à direita para fazer perguntas livres e ver o Gemini responder com base nos trechos reais publicados pelos 4 bots.',
    botActions: [
      {
        area: 'fin',
        bot: 'Claude · Mesa Financeiro',
        status: 'Cockpit final consolidado',
        message: 'Todos os registros conciliados. Experimente perguntar ao Brain: "Por que o caixa é maior que o resultado?"',
      },
      {
        area: 'com',
        bot: 'ChatGPT · Mesa Comercial',
        status: 'Histórico do PED-001 auditável',
        message: 'Experimente perguntar ao Brain: "Por que a margem do PED-001 caiu e o que fizemos a respeito?"',
      },
      {
        area: 'ops',
        bot: 'Gemini · Mesa Operações',
        status: 'Grafo de rastreabilidade completo',
        message: 'Abra a aba "Grafo" no painel direito para ver como cada arquivo se conecta aos pedidos.',
      },
      {
        area: 'cs',
        bot: 'Microsoft Copilot · Mesa Clientes',
        status: 'Voz do cliente indexada no RAG',
        message: 'Experimente perguntar ao Brain: "Que cliente exige ação agora?"',
      },
    ],
    files: [],
  },
];

const DEMO_STAGE_META = {
  r1ceo: { rodada: 'CEO', titulo: 'Checkpoint do CEO (R1)', fase: 'Expandir', min: 3 },
  r2a: { rodada: 'R2A', titulo: 'Rodada 2A: imprevisto do fornecedor', fase: 'Expandir', min: 10 },
  r2b: { rodada: 'R2B', titulo: 'Rodada 2B: renegociar e aprovar', fase: 'Expandir', min: 10 },
  r3: { rodada: 'R3', titulo: 'Rodada 3: entregar, receber e medir', fase: 'Expandir', min: 10 },
};

function demoStageFor(def, idx) {
  const exact = C.STAGES.find(s => s.id === def.id);
  const byIdx = C.STAGES[idx] || C.STAGES[C.STAGES.length - 1];
  const base = exact || byIdx;
  const ov = DEMO_STAGE_META[def.id] || {};
  return {
    id: def.id,
    rodada: ov.rodada || base.rodada,
    titulo: ov.titulo || base.titulo,
    fase: ov.fase || base.fase,
    min: ov.min || base.min,
    conceito: base.conceito,
    ceo: base.ceo,
    cartas: exact ? (base.cartas || []) : [],
    _stageRef: base,
  };
}

// Pré-computa snapshots determinísticos das 10 etapas usando o motor real do jogo
function buildAllSteps() {
  const accFiles = [];
  const snapshots = [];
  const timeline = [];
  const baseTime = Date.UTC(2026, 10, 1, 12, 0, 0);
  const results = [];
  const demoStages = DEMO_SCRIPT.map((d, i) => demoStageFor(d, i));

  for (let idx = 0; idx < DEMO_SCRIPT.length; idx++) {
    const def = DEMO_SCRIPT[idx];
    const st = demoStages[idx];
    const stepTime = baseTime + idx * 420000;

    timeline.push({ at: stepTime, type: 'etapa', text: `Etapa: ${st.titulo}`, area: null, stage: st.id });
    if (st.cartas) {
      st.cartas.forEach(cid => {
        const c = C.CARTAS[cid];
        if (c) timeline.push({ at: stepTime + 20000, type: 'carta', text: `Carta ${cid} · ${c.titulo} entregue a ${c.para.map(k => C.AREAS[k].nome).join(', ')}`, area: c.para[0], stage: st.id });
      });
    }

    def.files.forEach((f, j) => {
      const seq = stepTime + 40000 + j * 15000;
      const existingIdx = accFiles.findIndex(x => x.path === f.path);
      const entry = { ...f, seq, seenAt: seq };
      if (existingIdx >= 0) accFiles[existingIdx] = entry;
      else accFiles.push(entry);
      if (!['kit', 'conhecimento', 'carta'].includes(f.kind)) {
        const areaLabel = f.area === 'ceo' ? 'CEO' : (C.AREAS[f.area] ? C.AREAS[f.area].nome : f.area);
        timeline.push({ at: seq, type: 'arquivo', text: `${areaLabel} publicou "${f.name}"`, area: f.area, stage: st.id });
      }
    });

    // Deriva pedidos, KPIs, aprendizados e checks com o motor real
    const registros = [];
    const learnings = [];
    const parseErrors = [];
    for (const f of accFiles) {
      if (f.kind === 'registro' && (C.AREA_KEYS.includes(f.area) || f.area === 'ceo')) {
        const parsed = parseRegistro(f.text, f.area);
        registros.push({ area: f.area, rank: stageRank(f.name), seq: f.seq, file: f.path, rows: parsed.rows });
        parsed.errors.forEach(e => parseErrors.push({ file: f.path, area: f.area, erro: e }));
      }
      if (C.AREA_KEYS.includes(f.area) && f.kind !== 'kit' && f.kind !== 'carta') {
        const l = extractLearning(f.text);
        if (l) learnings.push({ area: f.area, file: f.path, name: f.name, rank: stageRank(f.name), text: l, at: f.seenAt });
      }
    }

    const ledger = buildLedger(registros);
    const { orders, kpis } = computeKpis(ledger);
    const checks = {};
    C.AREA_KEYS.forEach(k => {
      const { salvar } = C.stageMesa(st._stageRef, k);
      checks[k] = salvar.map(s => {
        const re = new RegExp(s.match, 'i');
        const found = accFiles.find(x => x.area === k && re.test(x.name));
        return { nome: s.nome, ok: !!found, file: found ? found.path : null, registro: !!s.registro };
      });
    });

    const businessFilesCount = accFiles.filter(f => (C.AREA_KEYS.includes(f.area) || f.area === 'ceo') && !['kit', 'carta'].includes(f.kind)).length;
    snapshots.push({
      label: idx === 0 ? 'Antes (minuto zero)' : `${st.rodada} · ${st.titulo}`,
      stage: st.id,
      at: stepTime + 240000,
      kpis: { ...kpis },
      arquivos: businessFilesCount,
    });

    const mesaCartas = {};
    C.AREA_KEYS.forEach(k => {
      mesaCartas[k] = (st.cartas || []).map(cid => C.CARTAS[cid]).filter(c => c && c.para.includes(k));
    });

    const docs = accFiles.map(f => ({ path: f.path, name: f.name, area: f.area, kind: f.kind, text: f.text }));
    const index = rag.buildIndex(docs);

    results.push({
      stepIndex: idx,
      totalSteps: DEMO_SCRIPT.length,
      stage: { id: st.id, rodada: st.rodada, titulo: st.titulo, fase: st.fase, min: st.min, conceito: st.conceito, ceo: st.ceo, cartas: st.cartas || [] },
      stages: demoStages.map(s => ({ id: s.id, rodada: s.rodada, titulo: s.titulo, fase: s.fase, min: s.min })),
      areas: C.AREAS,
      focusArea: def.focusArea,
      guide: def.guide,
      prova1Comparison: def.prova1Comparison || null,
      botActions: def.botActions,
      newFiles: def.files.map(f => ({ path: f.path, name: f.name, area: f.area, kind: f.kind, text: f.text })),
      mesaCartas,
      checks,
      orders,
      kpis,
      learnings: learnings.sort((a, b) => a.rank - b.rank || a.at - b.at),
      parseErrors,
      snapshots: snapshots.map(s => ({ ...s, kpis: { ...s.kpis } })),
      timeline: [...timeline],
      files: accFiles.map(f => ({ path: f.path, name: f.name, area: f.area, kind: f.kind, text: f.text })),
      perguntas: C.PERGUNTAS_CEO,
      desafio: C.DESAFIO7,
      _index: index,
      _docsCount: docs.length,
    });
  }
  return results;
}

const STEPS = buildAllSteps();

function getStep(stepIndex) {
  const idx = Math.max(0, Math.min(STEPS.length - 1, Number.isInteger(stepIndex) ? stepIndex : 0));
  const { _index, _docsCount, ...pub } = STEPS[idx];
  return pub;
}

function formatDemoExecutiveSummary(step) {
  const lines = [`Etapa da simulação: ${step.stepIndex + 1}/${step.totalSteps} (${step.stage.rodada} · ${step.stage.titulo})`];
  const fmtMoney = v => (v === null || v === undefined ? 'sem dados' : `R$ ${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`);
  const fmtPct = v => (v === null || v === undefined ? 'sem dados' : `${(v * 100).toFixed(2).replace('.', ',')}%`);
  const k = step.kpis || {};
  lines.push(`KPIs vigentes: Margem PED-001=${fmtPct(k.margemAncora)} | Carteira=${fmtMoney(k.carteira)} | Propostas=${fmtMoney(k.pipeline)} | Receita realizada=${fmtMoney(k.receitaRealizada)} | Resultado realizado=${fmtMoney(k.resultado)} | Caixa líquido=${fmtMoney(k.caixa)} | Pontualidade=${fmtPct(k.pontualidade)} | Satisfação=${k.satisfacao ?? 'sem dados'} | Alertas=${k.alertas || 0}`);
  if (step.orders && step.orders.length) {
    lines.push('Pedidos vigentes nesta etapa:');
    step.orders.forEach(o => {
      const al = o.alertas && o.alertas.length ? ` | alertas: ${o.alertas.join('; ')}` : '';
      lines.push(`- ${o.pedido} (${o.cliente || 'sem cliente'}): status=${o.status || '—'}, decisão=${o.decisao || '—'}, receita=${fmtMoney(o.receita)}, custo=${fmtMoney(o.custo)}, margem=${fmtPct(o.margem)}, custo_real=${fmtMoney(o.custo_real)}, nota=${o.nota ?? '—'}${al}`);
    });
  } else {
    lines.push('Ainda não há pedidos registrados no Company Brain nesta etapa.');
  }
  return lines.join('\n');
}

function queryRag(stepIndex, question) {
  const idx = Math.max(0, Math.min(STEPS.length - 1, Number.isInteger(stepIndex) ? stepIndex : STEPS.length - 1));
  const step = STEPS[idx];
  const q = String(question || '').slice(0, 300).trim();
  if (!q) return { hits: [], prompt: '', docs: step._docsCount, chunks: step._index.n };
  const hits = rag.search(step._index, q, 6);
  return {
    hits,
    prompt: rag.augmentedPrompt(q, hits),
    docs: step._docsCount,
    chunks: step._index.n,
  };
}

async function askRag(stepIndex, question, opts = {}) {
  const idx = Math.max(0, Math.min(STEPS.length - 1, Number.isInteger(stepIndex) ? stepIndex : STEPS.length - 1));
  const step = STEPS[idx];
  const base = queryRag(idx, question);
  const useLlm = opts.useLlm !== false;
  const model = llm.info();
  let answer = null;
  let error = null;

  if (useLlm && base.prompt) {
    if (!llm.enabled()) {
      error = 'IA Gemini não configurada no servidor (defina GEMINI_API_KEY).';
    } else {
      try {
        const summary = formatDemoExecutiveSummary(step);
        const enrichedPrompt = `${base.prompt}\n\nRESUMO EXECUTIVO DO COCKPIT ATUAL:\n${summary}`;
        answer = await llm.ask(enrichedPrompt);
      } catch (e) {
        error = e.message;
      }
    }
  }

  return {
    ...base,
    answer,
    model,
    error,
  };
}

module.exports = { TOTAL_STEPS: STEPS.length, getStep, queryRag, askRag };
