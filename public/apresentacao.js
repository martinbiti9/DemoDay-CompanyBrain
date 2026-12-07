/* Modo apresentação: abertura do jogo sobre como a IA usa os dados, em dois roteiros.
   A · Montar o cérebro (10 lâminas, cerca de 9 minutos): um mapa geral de seis peças que acendem uma a uma.
   C · Jornada da pergunta (7 lâminas, cerca de 5 minutos): a mesma pergunta sobe seis camadas e a resposta melhora.
   Visual do Live Mode, tela cheia, avançar e voltar por botões, teclado e toque, notas do apresentador e cronômetro. */
(function () {
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const IAS = ['ChatGPT', 'Gemini', 'Claude', 'Copilot'];
  const LOGO = '<img src="/brand/biti9-logo-completa-branco.svg" alt="BITi9" width="54" height="26">';

  const ic = {
    memoria: '<path d="M7 3h10v18l-5-3.5L7 21z"/>',
    ferramenta: '<path d="M14.5 5.5a4 4 0 0 0 4.9 4.9l-8.6 8.6a2.1 2.1 0 0 1-3-3l8.6-8.6a4 4 0 0 1-1.9-1.9z"/>',
    plugue: '<path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4"/>',
    agentes: '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M3 19c.6-3.2 2.6-5 5-5s4.4 1.8 5 5M13.5 19c.4-2.3 1.6-3.6 3-3.6s2.7 1.3 3 3.6"/>',
  };
  const icone = nome => `<svg class="apr-ic" viewBox="0 0 24 24" aria-hidden="true">${ic[nome]}</svg>`;
  const anim = (o, html, tag = 'div', cls = '') => `<${tag} class="apr-anim ${cls}" style="--o:${o}">${html}</${tag}>`;
  const proposito = '<div class="apr-proposito"><span>Propósito</span><p>Mostrar, na prática, que o valor de uma empresa orientada por IA está no conhecimento organizado e no julgamento humano, não numa ferramenta específica.</p></div>';
  const pergunta = '200 kits a R$ 150, com 10% de desconto e entrega em 10 dias. Aceitamos?';
  const bolha = (quem, texto, tipo = 'resposta', fonte = '') => `<div class="apr-bolha ${tipo}"><span class="apr-quem">${quem}</span>${texto}${fonte ? ` <em class="apr-fonte">${fonte}</em>` : ''}</div>`;
  const regras = `<ol class="apr-regras compactas">
    <li><b>1</b><span>Se não está no Company Brain, não aconteceu.</span></li>
    <li><b>2</b><span>Todo registro tem identidade e origem.</span></li>
    <li><b>3</b><span>Pergunte à fonte do dado, não à memória de alguém.</span></li>
  </ol>`;
  const comecar = `<div class="apr-fim"><button type="button" class="btn primario grande" data-apr="fechar">Começar o jogo</button><span>Company Brain · uma experiência ${LOGO}</span></div>`;

  /* ---------- A · o cérebro em seis peças ---------- */
  const PECAS = [
    { n: 1, nome: 'Modelo', regiao: 'Tronco cerebral', ato: 1 },
    { n: 2, nome: 'Ajuste fino', regiao: 'Cerebelo', ato: 1 },
    { n: 3, nome: 'Contexto', regiao: 'Lobo temporal', ato: 2 },
    { n: 4, nome: 'Conexões', regiao: 'Lobo parietal', ato: 2 },
    { n: 5, nome: 'Memória coletiva', regiao: 'Lobo occipital', ato: 3 },
    { n: 6, nome: 'Governança', regiao: 'Lobo frontal', ato: 3 },
  ];
  const ATOS = { 1: 'O que a IA já sabe', 2: 'O que a IA consulta', 3: 'O que a empresa constrói' };
  let uidCerebro = 0;

  // Cérebro em vista lateral: tronco, cerebelo e quatro lobos. Cada região é uma peça que acende.
  function cerebroSVG(op = {}) {
    const atual = op.atual || 0, feitas = op.feitas || 0, numeros = op.numeros !== false, uid = 'cb' + (++uidCerebro);
    const estado = n => (n === atual ? 'atual' : (op.completo || n <= feitas) ? 'feito' : 'vazio');
    const contorno = 'M96 238C70 170 112 96 196 72C262 44 360 40 432 70C500 98 548 150 536 210C528 250 494 268 452 266C412 296 342 312 284 300C232 316 168 308 136 284C112 270 100 256 96 238Z';
    const lobos = {
      6: 'M0 0H300L290 60 262 196 228 230 170 262 120 320 0 330Z',
      4: 'M300 0H446L442 72 432 222 400 214 262 196 290 60Z',
      5: 'M446 0H600V320L452 270 432 222 442 72Z',
      3: 'M170 262L228 230 262 196 400 214 432 222 452 270 470 440H120V320Z',
    };
    const cerebelo = 'M418 266C462 252 528 262 530 300C532 338 474 352 432 338C404 328 398 284 418 266Z';
    const tronco = 'M352 296C366 292 390 296 398 312L394 392C392 406 366 406 364 392L348 316C346 304 346 298 352 296Z';
    const sulcos = ['M302 44C290 100 276 150 262 198', 'M170 262C200 244 236 230 262 204C300 212 360 214 404 214C420 216 430 220 436 224', 'M444 70C446 120 440 180 434 224'];
    const giros = ['M130 200C150 170 140 140 170 120', 'M180 232C200 200 190 172 222 150', 'M210 100C230 120 250 100 272 122', 'M118 262C138 250 150 256 166 248',
      'M322 80C340 100 330 140 360 152', 'M372 72C382 110 400 130 420 160', 'M300 182C330 170 360 190 402 180',
      'M470 110C490 130 480 170 510 190', 'M460 212C480 200 500 222 522 210',
      'M214 278C250 264 286 278 322 264', 'M258 294C296 282 334 294 380 280', 'M340 238C370 248 400 240 430 252'];
    const listras = ['M420 290C460 280 500 286 524 296', 'M418 310C460 300 500 306 526 316', 'M428 330C460 322 490 326 512 332'];
    const pos = { 6: [178, 168], 4: [362, 126], 5: [494, 170], 3: [318, 266], 2: [472, 306], 1: [381, 364] };
    const numero = n => (numeros ? `<g class="cb-num ${estado(n)}"><circle cx="${pos[n][0]}" cy="${pos[n][1]}" r="19"/><text x="${pos[n][0]}" y="${pos[n][1] + 1}">${n}</text></g>` : '');
    const titulo = op.completo ? 'Cérebro completo, com as seis peças acesas' : atual ? `Cérebro com a peça ${atual} acesa` : 'Cérebro dividido em seis peças';
    return `<svg class="cb-cerebro${op.completo ? ' completo' : ''}" viewBox="40 30 520 390" role="img" aria-label="${titulo}">
      <defs><clipPath id="${uid}"><path d="${contorno}"/></clipPath></defs>
      <path class="cb-reg ${estado(1)}" d="${tronco}"/>
      <g clip-path="url(#${uid})">${[6, 4, 5, 3].map(n => `<path class="cb-reg ${estado(n)}" d="${lobos[n]}"/>`).join('')}${giros.map(d => `<path class="cb-giro" d="${d}"/>`).join('')}${sulcos.map(d => `<path class="cb-sulco" d="${d}"/>`).join('')}</g>
      <path class="cb-borda" d="${contorno}"/>
      <path class="cb-reg ${estado(2)}" d="${cerebelo}"/>${listras.map(d => `<path class="cb-giro" d="${d}"/>`).join('')}<path class="cb-borda" d="${cerebelo}"/>
      ${[6, 4, 5, 3, 2, 1].map(numero).join('')}
    </svg>`;
  }
  // Legenda do mapa: três atos com duas peças cada; mostra onde estamos no todo.
  function legenda(atual, completo) {
    return `<div class="cb-legenda">${[1, 2, 3].map(a => `<div class="cb-ato${PECAS.some(p => p.ato === a && p.n === atual) ? ' ativo' : ''}"><span class="cb-ato-nome">Ato ${a} · ${ATOS[a]}</span>${PECAS.filter(p => p.ato === a).map(p => {
      const st = p.n === atual ? 'atual' : (completo || p.n < atual) ? 'feito' : 'vazio';
      return `<div class="cb-item ${st}"><b>${p.n}</b><span><strong>${p.nome}</strong><small>${p.regiao}</small></span></div>`;
    }).join('')}</div>`).join('')}</div>`;
  }
  const mapa = (atual, op = {}) => `<div class="cb-figura">${cerebroSVG({ atual, feitas: atual ? atual - 1 : 0, ...op })}</div>${op.semLegenda ? '' : legenda(atual, op.completo)}`;
  function peca(n, titulo, analogia, miolo, jogo, notas, tempo = 55) {
    const p = PECAS[n - 1];
    return {
      peca: n, tempo, olho: `Ato ${p.ato} · Peça ${n} de 6`, titulo,
      corpo: `${anim(1, `<b>${p.regiao}</b> ${analogia}`, 'p', 'cb-analogia')}${anim(2, miolo)}${anim(3, `No jogo: ${jogo}`, 'p', 'apr-faixa')}`,
      visual: mapa(n), notas, figTopo: true,
    };
  }

  const CEREBRO = [
    {
      tempo: 25, olho: 'AfroConnect <span>/ abertura do jogo</span>', titulo: 'Como montar um cérebro para a empresa',
      topo: `<div class="apr-capa-marca"><img src="/brand/biti9-logo-completa-branco.svg" alt="BITi9"></div>`,
      corpo: `<p class="apr-lead">Seis peças, do modelo pré-treinado ao Company Brain.</p>${proposito}`,
      visual: mapa(0, { completo: true, numeros: false, semLegenda: true }), layout: 'capa',
      notas: 'Boas-vindas. Leia o propósito em voz alta: o participante é protagonista e a IA é instrumento. Hoje vamos montar, peça por peça, o cérebro que faz uma IA responder como alguém da casa.',
    },
    {
      tempo: 40, olho: 'A pergunta do dia', titulo: pergunta,
      visual: `${anim(1, bolha('CEO da AfroConnect', 'Preciso responder ao Instituto Horizonte ainda hoje.', 'pergunta'))}${anim(2, bolha('IA sem contexto', 'Depende do seu mercado. Descontos de 10% para volume são comuns. Verifique seus custos e sua capacidade antes de aceitar.', 'generica'))}${anim(3, 'Ela leu o mundo inteiro. Ainda não leu a AfroConnect.', 'p', 'apr-faixa')}`,
      layout: 'largo',
      notas: 'Faça a pergunta à plateia antes de mostrar a resposta. A IA responde com fluência e não serve para decidir: não conhece margem, alçada nem prazo da empresa. Essa é a Prova 1 do jogo.',
    },
    {
      tempo: 40, olho: 'O mapa', titulo: 'Vamos montar este cérebro em seis peças',
      corpo: '<p class="apr-sub">Três atos: o que a IA já sabe, o que ela consulta e o que a empresa constrói. A cada lâmina, uma peça acende.</p>',
      visual: mapa(0),
      notas: 'Este é o mapa da conversa. Cada região do cérebro tem uma função parecida com a peça de IA que ela representa. Volte a este mapa sempre que alguém se perder: o rodapé mostra em que peça estamos.',
    },
    peca(1, 'O modelo pré-treinado leu o mundo, não a sua empresa', 'mantém o corpo funcionando sem pensar. O modelo traz a linguagem pronta.',
      '<ul class="apr-pontos"><li>Aprendeu com bilhões de textos públicos; o que sabe fica guardado nos pesos.</li><li>Não consulta nada ao responder e tem uma data de corte.</li><li>Não conhece clientes, preços nem decisões da empresa.</li></ul>',
      'cada mesa usa a IA que escolher no check-in, e todas partem daqui.',
      'Modelo pré-treinado é a base de qualquer IA generativa. Fluência não é conhecimento da empresa: o modelo não sabe nada do que aconteceu aqui dentro.'),
    peca(2, 'O ajuste fino muda o jeito, não a memória do dia a dia', 'faz o ajuste fino dos movimentos. O treino ajusta o jeito de responder.',
      '<ul class="apr-pontos"><li>Treinar de novo muda os pesos: tom, formato, vocabulário de um setor.</li><li>É caro, lento e envelhece: o preço de ontem não entra sozinho.</li><li>Para fatos que mudam toda semana, o caminho é contexto, não treino.</li></ul>',
      'nenhuma IA é retreinada; cada uma é especializada por instruções e fontes.',
      'Treinar muda os pesos, o que o modelo carrega para sempre. Ancorar muda o contexto, o que ele lê agora. No jogo, ninguém treina modelo: todo o ganho vem do contexto.'),
    peca(3, 'Embeddings e RAG trazem o trecho certo na hora da pergunta', 'guarda e busca memórias. O RAG busca o trecho que responde.',
      `<div class="cb-passos"><span>Pergunta</span><i></i><span>Busca por significado</span><i></i><span>Trecho com fonte</span><i></i><span>Resposta</span></div>
      <ul class="apr-pontos"><li>Embeddings transformam significado em coordenadas: textos parecidos ficam perto.</li><li>O RAG recupera os trechos mais próximos e entrega junto com a pergunta.</li></ul>`,
      'a busca acha "alçada de desconto" no Manual mesmo quando a pergunta diz "limite".',
      'RAG é o que o botão Pergunte ao Company Brain faz no cockpit. A resposta vem com fonte, fica atualizada sem retreinar e inventa menos, porque trabalha em cima do que foi recuperado.'),
    peca(4, 'Ferramentas, MCP e agentes dão olhos e mãos à IA', 'integra os sentidos. As conexões levam a IA aos sistemas da empresa.',
      `<div class="cb-itens">
        <div>${icone('memoria')}<strong>Memória</strong><span>lembra preferências e decisões</span></div>
        <div>${icone('ferramenta')}<strong>Ferramentas</strong><span>calcula, lê e grava arquivos</span></div>
        <div>${icone('plugue')}<strong>MCP</strong><span>padrão aberto de conexão (Anthropic, 2024)</span></div>
        <div>${icone('agentes')}<strong>Agentes</strong><span>planejam e executam etapas</span></div>
      </div>`,
      'conectores de Google Drive, OneDrive, GitHub ou pasta local; mesas sem pessoas são jogadas por agentes.',
      'MCP, Model Context Protocol, funciona como um USB-C para IAs: um jeito padrão de ligar fontes e ferramentas. Hoje vocês vão usar conectores para a IA ler e escrever no Company Brain.'),
    peca(5, 'O Second Brain de cada um vira o Company Brain', 'dá a visão. A memória coletiva dá à empresa a visão do todo.',
      `<div class="cb-passos code"><span>Capturar</span><i></i><span>Organizar</span><i></i><span>Destilar</span><i></i><span>Expressar</span></div>
      <ul class="apr-pontos"><li>Second Brain, de Tiago Forte: o que importa sai da cabeça e vai para um sistema confiável.</li><li>No plural: cada área escreve a sua parte na mesma fonte, com chave e origem.</li><li>Multi-IA, multi-áreas, multi-pessoas: o conhecimento fica quando as pessoas saem.</li></ul>`,
      'quatro mesas, quatro IAs, uma fonte única. Rascunho da IA fica na Inbox até a mesa validar.',
      'CODE é o caminho do conhecimento; PARA (projetos, áreas, recursos, arquivo) é o endereço. O Company Brain é o Second Brain no plural: as áreas escrevem, as IAs leem, o CEO decide olhando a mesma fonte.'),
    peca(6, 'Governança mantém o dado confiável e a decisão humana', 'planeja, julga e freia impulsos. A governança decide o que vale.',
      `<div class="cb-sipoc"><span><b>S</b>Fornecedor<small>qualidade na origem</small></span><span><b>I</b>Entrada<small>estrutura conhecida</small></span><span><b>P</b>Processo<small>regras claras</small></span><span><b>O</b>Saída<small>só o que é íntegro</small></span><span><b>C</b>Cliente<small>quem recebe</small></span></div>
      <p class="apr-sub">Decidir, registrar, consolidar, recuperar e responder: cada resposta melhor gera um registro melhor.</p>`,
      'o CEO decide no cockpit com evidência e fonte; vale a versão mais recente publicada.',
      'SIPOC é um framework clássico de processos usado para gestão de dados: cada mesa é cliente de quem publicou antes e fornecedora de quem vem depois. Se o fornecedor publica errado, todas as IAs repetem o erro com confiança.'),
    {
      tempo: 55, olho: 'Cérebro completo', titulo: 'Agora a IA responde como alguém da casa',
      corpo: `${anim(1, bolha('IA com Company Brain', 'Sim, com aprovação do CEO. A margem fica em 31,11%, acima do mínimo de 30%, e a entrega sai no dia 9. Mas 10% passa da alçada de 5% do Comercial.', 'resposta', 'Manual AfroConnect · registros de Comercial e Operações'))}${anim(2, regras)}${anim(3, comecar)}`,
      visual: mapa(0, { completo: true }), figTopo: true,
      notas: 'Compare com a resposta do início: o modelo é o mesmo, o que mudou foi o cérebro em volta dele. Feche com as três regras, que são o SIPOC na prática, e chame o play.',
    },
  ];

  /* ---------- C · a jornada da pergunta ---------- */
  const CAMADAS = [
    { n: 1, nome: 'Modelo pré-treinado', sub: 'linguagem pronta' },
    { n: 2, nome: 'Ajuste fino', sub: 'tom e formato' },
    { n: 3, nome: 'Embeddings e RAG', sub: 'busca a regra certa' },
    { n: 4, nome: 'Ferramentas, MCP e agentes', sub: 'calcula e consulta' },
    { n: 5, nome: 'Company Brain', sub: 'o que cada área sabe' },
    { n: 6, nome: 'Governança', sub: 'decisão humana' },
  ];
  function pilha(de, ate, pct, completo) {
    const st = n => (completo || n < de ? 'feito' : n >= de && n <= ate ? 'atual' : 'vazio');
    return `<div class="jr-visual"><ol class="jr-pilha">${CAMADAS.map(c => `<li class="jr-camada ${st(c.n)}"><b>${c.n}</b><span><strong>${c.nome}</strong><small>${c.sub}</small></span></li>`).join('')}</ol>
      <div class="jr-medidor" role="img" aria-label="Resposta útil para decidir: ${pct}%"><div class="jr-barra"><i style="--p:${pct}%"></i></div><strong>${pct}%</strong><small>resposta útil para decidir</small></div></div>`;
  }
  function camada(de, ate, pct, olho, titulo, pontos, resposta, notas, tempo = 45) {
    return { camada: ate, pct, tempo, olho, titulo, corpo: `${anim(1, `<ul class="apr-pontos">${pontos.map(p => `<li>${p}</li>`).join('')}</ul>`)}${anim(2, resposta)}`, visual: pilha(de, ate, pct), notas, figTopo: true };
  }
  const JORNADA = [
    {
      tempo: 20, olho: 'AfroConnect <span>/ abertura rápida</span>', titulo: 'Uma pergunta, seis camadas',
      topo: `<div class="apr-capa-marca"><img src="/brand/biti9-logo-completa-branco.svg" alt="BITi9"></div>`,
      corpo: `<p class="apr-lead">Veja a resposta da IA melhorar camada por camada.</p>${proposito}`,
      visual: pilha(0, 0, 0), layout: 'capa', camada: 0, pct: 0,
      notas: 'Abertura rápida, de cerca de 5 minutos. Leia o propósito e avise: a mesma pergunta vai atravessar seis camadas, e o medidor mostra quanto a resposta serve para decidir.',
    },
    {
      tempo: 35, olho: 'A pergunta do dia', titulo: pergunta, camada: 0, pct: 0,
      corpo: `<p class="apr-sub">Entre uma IA genérica e uma resposta em que o CEO pode confiar existem seis camadas. O medidor começa vazio.</p>`,
      visual: pilha(0, 0, 0),
      notas: 'Peça palpites à plateia: a IA consegue responder? Mostre a pilha como mapa do caminho. O rodapé acompanha a camada atual.',
    },
    camada(1, 2, 15, 'Camadas 1 e 2 · o que a IA já sabe', 'Modelo e ajuste fino: fala bem, mas não conhece a empresa',
      ['O modelo pré-treinado leu bilhões de textos; o que sabe está nos pesos e tem data de corte.', 'O ajuste fino muda os pesos: tom e formato, não os fatos do dia.'],
      bolha('IA sem contexto', 'Descontos de 10% para volume são comuns. Verifique custos e capacidade antes de aceitar.', 'generica'),
      'Fluência não é conhecimento. Treinar muda o jeito; para fatos que mudam toda semana, o caminho é contexto. No jogo, nenhuma IA é retreinada.'),
    camada(3, 3, 40, 'Camada 3 · contexto', 'Embeddings e RAG buscam a regra certa',
      ['Embeddings guardam o significado como coordenadas: a busca acha "alçada" mesmo se a pergunta disser "limite".', 'O RAG recupera o trecho e entrega junto com a pergunta, com a fonte.'],
      bolha('IA com o Manual', 'A margem mínima é 30%, e desconto acima de 5% precisa do CEO.', 'resposta', 'Manual AfroConnect'),
      'RAG é o que o botão Pergunte ao Company Brain faz no cockpit. A resposta já cita a regra, mas ainda não sabe os números deste pedido.'),
    camada(4, 4, 60, 'Camada 4 · conexões', 'Ferramentas, MCP e agentes fazem as contas e consultam sistemas',
      ['Ferramentas calculam, leem planilhas e gravam arquivos.', 'MCP é o padrão aberto que liga a IA a Drive, GitHub e outros sistemas; agentes executam etapas sozinhos.'],
      bolha('IA com ferramentas', 'Receita: 200 × R$ 150 × 0,90 = R$ 27.000. Faltam os custos para fechar a margem.', 'resposta'),
      'MCP funciona como um USB-C para IAs. Mesmo calculando, a IA ainda não sabe o custo: essa informação mora em outra área.', 40),
    camada(5, 5, 85, 'Camada 5 · memória coletiva', 'O Company Brain junta o que cada área sabe',
      ['Second Brain no plural: cada área captura, organiza e publica com chave e origem.', 'Multi-IA, multi-áreas, multi-pessoas: qualquer IA lê a mesma fonte.'],
      bolha('IA com Company Brain', 'Sim, com aprovação do CEO. Custo de R$ 18.600, margem de 31,11% e entrega no dia 9. O desconto passa da alçada de 5%.', 'resposta', 'Manual · registros de Comercial e Operações'),
      'Aqui a resposta fica útil: a IA cruzou o Manual com os registros de Operações pelo código PED-001. Ninguém conversou com ninguém; a integração veio da fonte única.', 50),
    {
      tempo: 55, olho: 'Camada 6 · governança', titulo: 'A decisão é humana, com evidência e fonte', camada: 6, pct: 100,
      corpo: `${anim(1, bolha('CEO', 'Aprovo registrando a margem que vi: 31,11%. Se o custo mudar, a aprovação perde a validade.', 'pergunta'))}${anim(2, regras)}${anim(3, comecar)}`,
      visual: pilha(6, 6, 100, true), figTopo: true,
      notas: 'A IA recomenda, a pessoa decide e registra. As três regras são o SIPOC na prática: a regra 1 cuida da saída, a regra 2 do fornecedor e da entrada, a regra 3 do cliente. Chame o play.',
    },
  ];

  const ROTEIROS = {
    cerebro: { nome: 'Montar o cérebro', duracao: 9 * 60 * 1000, laminas: CEREBRO },
    jornada: { nome: 'Jornada da pergunta', duracao: 5 * 60 * 1000, laminas: JORNADA },
  };

  const fmtTempo = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const chave = 'cb-apresentacao';

  function mount(root, opts = {}) {
    if (root.apr) return root.apr;
    let salvo = {}; try { salvo = JSON.parse(sessionStorage.getItem(chave) || '{}'); } catch (e) { salvo = {}; }
    let roteiro = ROTEIROS[salvo.roteiro] ? salvo.roteiro : null;
    let idx = roteiro ? Math.min(ROTEIROS[roteiro].laminas.length - 1, Math.max(0, salvo.idx || 0)) : 0;
    let inicio = salvo.inicio && Date.now() - salvo.inicio < 3 * 60 * 60 * 1000 ? salvo.inicio : Date.now();
    let notas = false;
    const L = () => (roteiro ? ROTEIROS[roteiro].laminas : []);
    const guardar = () => { try { sessionStorage.setItem(chave, JSON.stringify({ roteiro, idx, inicio })); } catch (e) { /* sem armazenamento */ } };

    root.innerHTML = `<div class="apr" role="region" aria-roledescription="apresentação" aria-label="Apresentação de abertura">
      <header class="apr-topo">${opts.marca || ''}<div class="apr-topo-acoes"><button type="button" class="apr-btn" data-apr="roteiro" title="Escolher outro roteiro">Roteiros</button><button type="button" class="apr-btn" data-apr="tela" title="Tela cheia (F)">Tela cheia</button><button type="button" class="apr-btn fechar" data-apr="fechar" title="Fechar e voltar" aria-label="Fechar e voltar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>Fechar</button></div></header>
      <main class="apr-palco"><section class="apr-lamina" aria-live="polite"></section></main>
      <aside class="apr-notas" hidden><div class="apr-notas-cab"><strong>Notas do apresentador</strong><span data-apr-tempo-lamina></span></div><p data-apr-notas></p></aside>
      <footer class="apr-rodape">
        <button type="button" class="apr-btn nav" data-apr="anterior" aria-label="Lâmina anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Anterior</button>
        <div class="apr-onde" data-apr-onde></div>
        <div class="apr-info"><span data-apr-contador></span><span data-apr-relogio></span><button type="button" class="apr-btn mini" data-apr="notas" aria-pressed="false">Notas (N)</button></div>
        <button type="button" class="apr-btn nav proximo" data-apr="proximo" aria-label="Próxima lâmina">Próxima<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
      </footer>
    </div>`;
    const el = root.querySelector('.apr');
    const lamina = root.querySelector('.apr-lamina');

    function telaCheia() { if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); }
    function atualizarTelaCheia() { el.classList.toggle('em-tela-cheia', !!document.fullscreenElement); }

    // Rodapé: onde estamos no todo (mini cérebro no roteiro A, mini medidor no C) e a barra de lâminas.
    function onde(l) {
      const segs = `<div class="apr-progresso" role="tablist" aria-label="Lâminas">${L().map((x, i) => `<button type="button" role="tab" data-apr-ir="${i}" class="${i < idx ? 'feito' : i === idx ? 'atual' : ''}" aria-selected="${i === idx}" aria-label="Lâmina ${i + 1}"></button>`).join('')}</div>`;
      if (roteiro === 'cerebro') {
        const p = l.peca ? PECAS[l.peca - 1] : null;
        const rot = p ? `Peça ${p.n} de 6 · <strong>${p.nome}</strong>` : idx === L().length - 1 ? '<strong>Cérebro completo</strong>' : '<strong>Visão geral</strong>';
        return `<div class="apr-mini">${cerebroSVG({ atual: l.peca || 0, feitas: l.peca ? l.peca - 1 : 0, completo: idx === L().length - 1, numeros: false })}<span>${rot}</span></div>${segs}`;
      }
      const c = l.camada || 0;
      return `<div class="apr-mini jr"><div class="jr-mini-barra"><i style="--p:${l.pct || 0}%"></i></div><span>${c ? `Camada ${c} de 6` : 'Visão geral'} · <strong>${l.pct || 0}%</strong></span></div>${segs}`;
    }

    function desenharEscolha() {
      el.classList.add('escolhendo');
      lamina.className = 'apr-lamina layout-largo';
      lamina.innerHTML = `<div class="apr-texto"><p class="apr-olho">AfroConnect <span>/ abertura do jogo</span></p><h1 class="apr-titulo">Escolha o roteiro da abertura</h1><p class="apr-sub">Os dois cobrem os mesmos conceitos, do modelo pré-treinado ao Company Brain. Mude a qualquer momento pelo botão Roteiros.</p></div>
        <div class="apr-visual"><div class="apr-escolha">
          <button type="button" class="apr-roteiro apr-anim" style="--o:1" data-apr-roteiro="cerebro"><span class="apr-roteiro-fig" aria-hidden="true">${cerebroSVG({ completo: true, numeros: false })}</span><span class="apr-roteiro-txt"><small>Tecla 1 · 10 lâminas · cerca de 9 minutos</small><strong>Montar o cérebro</strong><span>Um mapa de seis peças que acendem uma a uma. Para abrir o jogo com calma e profundidade.</span></span></button>
          <button type="button" class="apr-roteiro apr-anim" style="--o:2" data-apr-roteiro="jornada"><span class="apr-roteiro-fig" aria-hidden="true">${pilha(6, 6, 100, true)}</span><span class="apr-roteiro-txt"><small>Tecla 2 · 7 lâminas · cerca de 5 minutos</small><strong>Jornada da pergunta</strong><span>Uma pergunta atravessa seis camadas e a resposta melhora a cada uma. Para quando o tempo é curto.</span></span></button>
        </div></div>`;
      root.querySelector('[data-apr-onde]').innerHTML = '';
      root.querySelector('[data-apr-contador]').textContent = '';
      root.querySelector('[data-apr-notas]').textContent = 'Escolha o roteiro: Montar o cérebro (cerca de 9 minutos) ou Jornada da pergunta (cerca de 5 minutos).';
      root.querySelector('[data-apr-tempo-lamina]').textContent = '';
      root.querySelector('[data-apr="anterior"]').disabled = true;
      root.querySelector('[data-apr="proximo"]').disabled = true;
      void lamina.offsetWidth; lamina.classList.add('entra');
    }
    function desenhar() {
      if (!roteiro) return desenharEscolha();
      el.classList.remove('escolhendo');
      el.dataset.roteiro = roteiro;
      const l = L()[idx];
      lamina.className = `apr-lamina layout-${l.layout || 'dupla'}${l.figTopo ? ' fig-topo' : ''}`;
      lamina.innerHTML = `<div class="apr-texto">${l.topo || ''}<p class="apr-olho">${l.olho}</p><h1 class="apr-titulo">${l.titulo}</h1>${l.corpo || ''}</div>${l.visual ? `<div class="apr-visual">${l.visual}</div>` : ''}`;
      const palco = root.querySelector('.apr-palco'); if (palco) palco.scrollTop = 0;
      void lamina.offsetWidth; lamina.classList.add('entra');
      root.querySelector('[data-apr-onde]').innerHTML = onde(l);
      root.querySelector('[data-apr-contador]').textContent = `${String(idx + 1).padStart(2, '0')} / ${L().length}`;
      root.querySelector('[data-apr-notas]').textContent = l.notas;
      root.querySelector('[data-apr-tempo-lamina]').textContent = `cerca de ${l.tempo} s nesta lâmina`;
      root.querySelector('[data-apr="anterior"]').disabled = idx === 0;
      root.querySelector('[data-apr="proximo"]').disabled = idx === L().length - 1;
      guardar();
    }
    function relogio() {
      const r = root.querySelector('[data-apr-relogio]');
      if (!r) return;
      if (!roteiro) { r.textContent = ''; return; }
      const t = Date.now() - inicio, total = ROTEIROS[roteiro].duracao;
      r.textContent = `${fmtTempo(t)} de ${fmtTempo(total)}`; r.classList.toggle('passou', t > total);
    }
    function escolher(nome) {
      if (!ROTEIROS[nome]) return;
      if (nome !== roteiro) { roteiro = nome; idx = 0; inicio = Date.now(); }
      desenhar(); relogio();
    }
    function ir(n) { if (!roteiro) return; const novo = Math.max(0, Math.min(L().length - 1, n)); if (novo !== idx) { idx = novo; desenhar(); } }
    function fechar() {
      try { sessionStorage.removeItem(chave); } catch (e) { /* sem armazenamento */ }
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      if (opts.onFechar) opts.onFechar();
    }
    function alternarNotas() {
      notas = !notas;
      root.querySelector('.apr-notas').hidden = !notas;
      root.querySelector('[data-apr="notas"]').setAttribute('aria-pressed', String(notas));
    }

    function onClick(e) {
      const t = e.target.closest('[data-apr],[data-apr-ir],[data-apr-roteiro]');
      if (!t || !root.contains(t)) return;
      const a = t.dataset.apr;
      if (a === 'fechar') return fechar();
      // Sempre em tela cheia: qualquer comando da apresentação volta para a tela cheia.
      telaCheia();
      if (t.dataset.aprRoteiro) escolher(t.dataset.aprRoteiro);
      else if (a === 'roteiro') { roteiro = null; guardar(); desenhar(); relogio(); }
      else if (a === 'proximo') ir(idx + 1);
      else if (a === 'anterior') ir(idx - 1);
      else if (a === 'notas') alternarNotas();
      else if (t.dataset.aprIr !== undefined) ir(Number(t.dataset.aprIr));
    }
    function onKey(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key;
      if ((k === ' ' || k === 'Enter') && e.target && e.target.closest && e.target.closest('button')) return;
      if (!roteiro && (k === '1' || k === '2')) { telaCheia(); escolher(k === '1' ? 'cerebro' : 'jornada'); return; }
      if (['ArrowRight', 'PageDown', ' '].includes(k)) { e.preventDefault(); telaCheia(); ir(idx + 1); }
      else if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); telaCheia(); ir(idx - 1); }
      else if (k === 'Home') { e.preventDefault(); ir(0); }
      else if (k === 'End') { e.preventDefault(); ir(L().length - 1); }
      else if (k === 'n' || k === 'N') alternarNotas();
      else if (k === 'f' || k === 'F') telaCheia();
    }
    // Toque: deslizar para o lado troca de lâmina.
    let toque = null;
    function onToqueIni(e) { const t = e.touches && e.touches[0]; toque = t ? { x: t.clientX, y: t.clientY, em: Date.now() } : null; }
    function onToqueFim(e) {
      if (!toque) return;
      const t = e.changedTouches && e.changedTouches[0]; const ini = toque; toque = null;
      if (!t || Date.now() - ini.em > 800) return;
      const dx = t.clientX - ini.x, dy = t.clientY - ini.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) ir(idx + (dx < 0 ? 1 : -1));
    }
    root.addEventListener('click', onClick);
    root.addEventListener('touchstart', onToqueIni, { passive: true });
    root.addEventListener('touchend', onToqueFim, { passive: true });
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', atualizarTelaCheia);
    const timer = setInterval(relogio, 1000);
    desenhar(); relogio(); atualizarTelaCheia();

    const api = {
      ir, escolher, total: () => L().length, atual: () => idx, roteiro: () => roteiro,
      dispose() { clearInterval(timer); root.removeEventListener('click', onClick); root.removeEventListener('touchstart', onToqueIni); root.removeEventListener('touchend', onToqueFim); document.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', atualizarTelaCheia); delete root.apr; },
    };
    root.apr = api;
    return api;
  }

  // Abre a apresentação a partir de um clique (gesto do usuário), já pedindo a tela cheia.
  function abrir(destinoHash) {
    try { sessionStorage.setItem('cb-apresentacao-voltar', location.hash || '#/'); } catch (e) { /* sem armazenamento */ }
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    location.hash = destinoHash || '#/apresentacao';
  }

  window.CompanyBrainApresentacao = { mount, abrir, ROTEIROS, PECAS, CAMADAS, cerebroSVG };
})();
