/* Modo apresentação: abertura de até 10 minutos sobre como a IA usa os dados, do modelo pré-treinado ao Company Brain.
   Visual do Live Mode, lâminas em tela cheia, avançar e voltar por botões e teclado, notas do apresentador e cronômetro. */
(function () {
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const AREA = { com: ['Comercial', 'var(--com)'], ops: ['Operações', 'var(--ops)'], fin: ['Financeiro', 'var(--fin)'], cs: ['Pós-Vendas', 'var(--cs)'], ceo: ['CEO', 'var(--ceo)'] };
  const IAS = ['ChatGPT', 'Gemini', 'Claude', 'Copilot'];
  const DURACAO_MS = 10 * 60 * 1000;

  // Ícones simples em traço (viewBox 24).
  const ic = {
    ok: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    nao: '<path d="M6 6l12 12M18 6L6 18"/>',
    doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M9.5 12h6M9.5 15.5h6"/>',
    memoria: '<path d="M7 3h10v18l-5-3.5L7 21z"/>',
    ferramenta: '<path d="M14.5 5.5a4 4 0 0 0 4.9 4.9l-8.6 8.6a2.1 2.1 0 0 1-3-3l8.6-8.6a4 4 0 0 1-1.9-1.9z"/>',
    plugue: '<path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4"/>',
    agentes: '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M3 19c.6-3.2 2.6-5 5-5s4.4 1.8 5 5M13.5 19c.4-2.3 1.6-3.6 3-3.6s2.7 1.3 3 3.6"/>',
    busca: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.6-4.6"/>',
    capturar: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
    organizar: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    destilar: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
    expressar: '<path d="M4 5h16v11H9l-5 4z"/>',
  };
  const icone = (nome, cls = '') => `<svg class="apr-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ic[nome]}</svg>`;
  const seta = '<svg class="apr-seta" viewBox="0 0 40 12" aria-hidden="true"><path d="M0 6h36M31 1l6 5-6 5"/></svg>';

  // Constelação: Company Brain no centro, áreas em volta e as IAs por fora.
  function constelacao(op = {}) {
    const W = 600, H = 520, cx = 300, cy = 260;
    const areas = ['com', 'ops', 'fin', 'cs', 'ceo'];
    const pos = areas.map((k, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / areas.length; return { k, x: cx + Math.cos(a) * 170, y: cy + Math.sin(a) * 170 }; });
    const ias = IAS.map((n, i) => { const a = -Math.PI / 4 + (i * Math.PI) / 2; return { n, x: cx + Math.cos(a) * 262, y: cy + Math.sin(a) * 232 }; });
    const linhas = pos.map(p => `<line class="apr-con-linha" x1="${cx}" y1="${cy}" x2="${p.x}" y2="${p.y}" style="stroke:${AREA[p.k][1]}"/>`).join('');
    const nos = pos.map((p, i) => `<g class="apr-anim" style="--o:${i + 2}"><circle cx="${p.x}" cy="${p.y}" r="34" class="apr-con-no" style="stroke:${AREA[p.k][1]}"/><text x="${p.x}" y="${p.y + 5}" text-anchor="middle" class="apr-con-tx">${AREA[p.k][0]}</text></g>`).join('');
    const iaTx = ias.map((p, i) => `<g class="apr-anim" style="--o:${i + 7}"><rect x="${p.x - 52}" y="${p.y - 17}" width="104" height="34" rx="17" class="apr-con-ia"/><text x="${p.x}" y="${p.y + 5}" text-anchor="middle" class="apr-con-iatx">${p.n}</text></g>`).join('');
    const rotulos = op.rotulos ? `<text x="${cx + 92}" y="${cy - 112}" class="apr-con-nota">escreve</text><text x="${cx - 150}" y="${cy + 120}" class="apr-con-nota">lê</text>` : '';
    return `<svg class="apr-constelacao" viewBox="0 0 ${W} ${H}" role="img" aria-label="Company Brain no centro, ligado às quatro áreas, ao CEO e às quatro IAs">
      ${linhas}<circle cx="${cx}" cy="${cy}" r="96" class="apr-con-halo"/><circle cx="${cx}" cy="${cy}" r="70" class="apr-con-centro"/>
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="apr-con-centro-tx">Company</text><text x="${cx}" y="${cy + 22}" text-anchor="middle" class="apr-con-centro-tx">Brain</text>
      ${nos}${iaTx}${rotulos}</svg>
      <div class="apr-alt apr-con-alt" aria-hidden="true">
        <div class="apr-con-alt-centro">Company Brain</div>
        <div class="apr-con-alt-grupo"><span>Áreas que escrevem</span><ul>${areas.map(k => `<li style="--c:${AREA[k][1]}">${AREA[k][0]}</li>`).join('')}</ul></div>
        <div class="apr-con-alt-grupo"><span>IAs que leem a mesma fonte</span><ul>${IAS.map(n => `<li>${n}</li>`).join('')}</ul></div>
      </div>`;
  }

  // Mapa de embeddings: trechos parecidos ficam perto; a pergunta cai perto da resposta.
  function mapaEmbeddings() {
    const pts = [
      { x: 120, y: 110, t: 'Carta do fornecedor: kit a R$ 130', g: 'custo' }, { x: 175, y: 160, t: 'R2 · Registro de Operações', g: 'custo' }, { x: 95, y: 185, t: 'Pedido de compra PC-001', g: 'custo' },
      { x: 345, y: 95, t: 'Ficha do cliente PED-001', g: 'cliente' }, { x: 375, y: 148, t: 'Onboarding do Instituto', g: 'cliente' },
      { x: 335, y: 305, t: 'Manual: margem mínima 30%', g: 'regra' }, { x: 370, y: 352, t: 'Manual: desconto até 5%', g: 'regra' },
    ];
    const cor = { custo: 'var(--fin)', cliente: 'var(--cs)', regra: 'var(--ceo)' };
    const q = { x: 210, y: 245 };
    const perto = [pts[1], pts[0]];
    return `<svg class="apr-embed" viewBox="0 0 600 420" role="img" aria-label="Mapa de significados com a pergunta perto dos trechos sobre custo">
      <rect x="1" y="1" width="598" height="418" rx="18" class="apr-embed-fundo"/>
      ${[0, 1, 2, 3, 4].map(i => `<line x1="${60 + i * 120}" y1="20" x2="${60 + i * 120}" y2="400" class="apr-embed-grade"/>`).join('')}${[0, 1, 2, 3].map(i => `<line x1="20" y1="${50 + i * 105}" x2="580" y2="${50 + i * 105}" class="apr-embed-grade"/>`).join('')}
      <ellipse cx="135" cy="150" rx="120" ry="85" class="apr-embed-grupo" style="stroke:var(--fin)"/><text x="40" y="58" class="apr-embed-grupo-tx" style="fill:var(--fin)">custos</text>
      <ellipse cx="455" cy="122" rx="135" ry="62" class="apr-embed-grupo" style="stroke:var(--cs)"/><text x="330" y="48" class="apr-embed-grupo-tx" style="fill:var(--cs)">clientes</text>
      <ellipse cx="452" cy="330" rx="140" ry="62" class="apr-embed-grupo" style="stroke:var(--ceo)"/><text x="318" y="258" class="apr-embed-grupo-tx" style="fill:var(--ceo)">regras</text>
      ${perto.map(p => `<line x1="${q.x}" y1="${q.y}" x2="${p.x}" y2="${p.y}" class="apr-embed-liga apr-anim" style="--o:6"/>`).join('')}
      ${pts.map((p, i) => `<g class="apr-anim" style="--o:${i + 1}"><circle cx="${p.x}" cy="${p.y}" r="7" style="fill:${cor[p.g]}"/><text x="${p.x + 12}" y="${p.y + 4}" class="apr-embed-tx">${esc(p.t)}</text></g>`).join('')}
      <g class="apr-anim" style="--o:7"><circle cx="${q.x}" cy="${q.y}" r="11" class="apr-embed-q"/><text x="${q.x + 18}" y="${q.y + 32}" class="apr-embed-qtx">Pergunta: "por que o custo subiu?"</text></g>
    </svg>
    <div class="apr-alt apr-embed-alt" aria-hidden="true">
      <p class="apr-embed-alt-q">Pergunta: "por que o custo subiu?"</p>
      ${[['custo', 'custos', 'mais perto da pergunta'], ['cliente', 'clientes', 'longe'], ['regra', 'regras', 'longe']].map(([g, nome, dist]) => `<div class="apr-embed-alt-grupo${g === 'custo' ? ' perto' : ''}" style="--c:${cor[g]}"><span>${nome} <em>${dist}</em></span><ul>${pts.filter(p => p.g === g).map(p => `<li${perto.includes(p) ? ' class="achado"' : ''}>${esc(p.t)}</li>`).join('')}</ul></div>`).join('')}
    </div>`;
  }

  // Ciclo que se retroalimenta.
  function ciclo() {
    const passos = [['Decidir', 'pessoas e IAs, em cada área'], ['Registrar', 'com chave e fonte'], ['Consolidar', 'no Company Brain'], ['Recuperar', 'RAG, MCP e ferramentas'], ['Responder', 'citando a fonte']];
    const cx = 360, cy = 262, r = 168;
    const pos = passos.map((p, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / passos.length; return { p, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a }; });
    const arcos = pos.map((p, i) => {
      const a1 = p.a + 0.36, a2 = pos[(i + 1) % pos.length].a - 0.36 + (i === pos.length - 1 ? Math.PI * 2 : 0);
      const x1 = cx + Math.cos(a1) * r, y1 = cy + Math.sin(a1) * r, x2 = cx + Math.cos(a2) * r, y2 = cy + Math.sin(a2) * r;
      return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}" class="apr-ciclo-arco apr-anim" style="--o:${i + 2}" marker-end="url(#apr-ponta)"/>`;
    }).join('');
    const nos = pos.map((p, i) => {
      const c = Math.cos(p.a), topo = Math.sin(p.a) < -0.9, lado = Math.abs(c) > 0.8;
      const lx = lado ? p.x + Math.sign(c) * 58 : p.x, ly = topo ? p.y - 60 : lado ? p.y + 5 : p.y + 70;
      const anc = lado ? (c > 0 ? 'start' : 'end') : 'middle';
      return `<g class="apr-anim" style="--o:${i + 1}"><circle cx="${p.x}" cy="${p.y}" r="46" class="apr-ciclo-no"/><text x="${p.x}" y="${p.y + 1}" text-anchor="middle" class="apr-ciclo-tx">${p.p[0]}</text><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anc}" class="apr-ciclo-sub">${esc(p.p[1])}</text></g>`;
    }).join('');
    return `<svg class="apr-ciclo" viewBox="0 0 720 540" role="img" aria-label="Ciclo: decidir, registrar, consolidar, recuperar e responder">
      <defs><marker id="apr-ponta" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="apr-ciclo-ponta"/></marker></defs>
      ${arcos}${nos}
      <text x="${cx}" y="${cy + 22}" text-anchor="middle" class="apr-ciclo-centro">base mais rica</text><text x="${cx}" y="${cy + 50}" text-anchor="middle" class="apr-ciclo-centro2">respostas mais ancoradas</text>
    </svg>
    <ol class="apr-alt apr-ciclo-alt" aria-hidden="true">${passos.map(p => `<li><strong>${p[0]}</strong><span>${esc(p[1])}</span></li>`).join('')}<li class="volta"><strong>E volta ao começo</strong><span>base mais rica, respostas mais ancoradas</span></li></ol>`;
  }

  const linhaTabela = (rot, vals) => `<tr><th scope="row">${rot}</th>${vals.map(v => `<td>${v === 1 ? icone('ok', 'sim') : v === 0 ? icone('nao', 'nao') : `<span class="apr-parcial">${v}</span>`}</td>`).join('')}</tr>`;

  // ---------- Lâminas ----------
  const LAMINAS = [
    {
      tempo: 25, olho: 'AfroConnect <span>/ abertura do jogo</span>', titulo: 'Como a IA usa os dados da empresa',
      topo: '<div class="apr-capa-marca"><img src="/brand/biti9-logo-completa-branco.svg" alt="BITi9"></div>',
      corpo: '<p class="apr-lead">Do modelo pré-treinado ao Company Brain, em 10 minutos.</p><div class="apr-proposito"><span>Propósito</span><p>Mostrar, na prática, que o valor de uma empresa orientada por IA está no conhecimento organizado e no julgamento humano, não numa ferramenta específica.</p></div>',
      visual: constelacao(), layout: 'capa',
      notas: 'Boas-vindas. Leia o propósito em voz alta: o participante é protagonista e a IA é instrumento. Hoje cada mesa vai operar uma área de uma empresa fictícia com uma IA diferente. Nestes 10 minutos, o objetivo é um só: entender por que a IA erra sobre a empresa e o que muda quando ela tem uma fonte de dados.',
    },
    {
      tempo: 35, olho: 'A pergunta do dia', titulo: 'Se uma IA começasse amanhã na sua empresa, ela saberia como vocês trabalham?',
      visual: `<div class="apr-duas">
        <div class="apr-card apr-anim" style="--o:1"><h3>O que ela já sabe</h3><ul class="apr-lista ok"><li>${icone('ok')}Escrever, resumir, traduzir e calcular</li><li>${icone('ok')}Boas práticas de vendas, compras e finanças</li><li>${icone('ok')}O que estava público até a data em que foi treinada</li></ul></div>
        <div class="apr-card alerta apr-anim" style="--o:2"><h3>O que ela não sabe</h3><ul class="apr-lista nao"><li>${icone('nao')}Quem são os seus clientes e o que eles pediram</li><li>${icone('nao')}O preço que o fornecedor mudou ontem</li><li>${icone('nao')}A regra que só existe na cabeça de alguém</li></ul></div>
      </div>`, layout: 'largo',
      notas: 'Peça para a sala responder levantando a mão. A maioria diz que não. O ponto: a IA é muito capaz, mas chega sem o contexto da empresa. Todo o resto da apresentação é sobre como entregar esse contexto.',
    },
    {
      tempo: 45, olho: '1 · Modelo pré-treinado', titulo: 'Leu muito, mas não leu você',
      corpo: '<ul class="apr-pontos"><li>Aprende padrões de linguagem lendo um volume enorme de textos públicos.</li><li>Responde prevendo, palavra por palavra, a continuação mais provável.</li><li>O conhecimento fica congelado na data do treino.</li></ul>',
      visual: `<div class="apr-fluxo">
        <div class="apr-caixa apr-anim" style="--o:1">${icone('doc')}<strong>Textos públicos</strong><span>livros, sites, código</span></div>${seta}
        <div class="apr-caixa apr-anim" style="--o:2">${icone('ferramenta')}<strong>Treinamento</strong><span>semanas de computação</span></div>${seta}
        <div class="apr-caixa destaque apr-anim" style="--o:3"><b class="apr-modelo">IA</b><strong>Modelo</strong><span>bilhões de pesos aprendidos</span></div>${seta}
        <div class="apr-caixa apr-anim" style="--o:4">${icone('expressar')}<strong>Resposta</strong><span>a próxima palavra provável</span></div>
      </div><p class="apr-analogia apr-anim" style="--o:5">É como um recém-formado brilhante no primeiro dia: sabe muito sobre o mundo e nada sobre a casa.</p>`,
      notas: 'Modelo pré-treinado é a base: ChatGPT, Gemini, Claude e Copilot começam assim. O que ele aprendeu fica guardado nos pesos, bilhões de números ajustados no treino. Ele não consulta nada quando responde; usa só esses pesos. Por isso pode responder com segurança algo desatualizado ou inventado.',
    },
    {
      tempo: 40, olho: '2 · Modelo treinado para uma tarefa', titulo: 'O ajuste fino muda o jeito, não a memória do dia a dia',
      corpo: '<ul class="apr-pontos"><li>Instruções e exemplos ensinam o modelo a conversar, seguir regras e usar um formato.</li><li>Dá para ajustar com dados da empresa: funciona para estilo e tarefas repetidas.</li><li>Para fatos que mudam toda semana, treinar de novo é lento, caro e a resposta não mostra de onde veio.</li></ul>',
      visual: `<div class="apr-fluxo curto">
        <div class="apr-caixa apr-anim" style="--o:1"><b class="apr-modelo">IA</b><strong>Pré-treinado</strong><span>sabe o mundo</span></div>
        <div class="apr-mais apr-anim" style="--o:2">+</div>
        <div class="apr-caixa apr-anim" style="--o:2">${icone('doc')}<strong>Exemplos</strong><span>perguntas e respostas certas</span></div>${seta}
        <div class="apr-caixa destaque apr-anim" style="--o:3"><b class="apr-modelo">IA</b><strong>Ajustado</strong><span>assistente que segue regras</span></div>
      </div><div class="apr-aviso apr-anim" style="--o:4"><strong>Limite:</strong> o preço que mudou ontem não entra no modelo até o próximo treino.</div>`,
      notas: 'Ajuste fino, ou fine-tuning, é útil para comportamento: tom de voz, formato de relatório, uma classificação que se repete. Mas não é o melhor lugar para guardar o que muda: cliente novo, preço novo, decisão nova. Para isso existe a terceira forma.',
    },
    {
      tempo: 40, olho: '3 · Modelo ancorado em dados', titulo: 'Em vez de treinar de novo, entregue o dado certo na hora da pergunta',
      corpo: '<p class="apr-sub"><b>Treinar muda os pesos:</b> o que o modelo aprendeu e carrega para sempre. <b>Ancorar muda o contexto:</b> o que ele lê agora, na mesa de trabalho dele, com a fonte, antes de responder.</p>',
      visual: `<table class="apr-tabela apr-anim" style="--o:1"><thead><tr><th></th><th>Pré-treinado</th><th>Ajustado</th><th class="foco">Ancorado em dados</th></tr></thead><tbody>
        ${linhaTabela('Conhece o mundo e a linguagem', [1, 1, 1])}
        ${linhaTabela('Fala do jeito da empresa', [0, 1, 1])}
        ${linhaTabela('Sabe o que aconteceu ontem', [0, 0, 1])}
        ${linhaTabela('Mostra de onde veio a resposta', [0, 0, 1])}
        ${linhaTabela('Atualiza sem treinar de novo', [0, 0, 1])}
      </tbody></table>`, layout: 'largo-texto',
      notas: 'Esta é a virada da apresentação. Não precisamos mudar o modelo para ele saber da empresa: basta buscar a informação certa e entregar junto com a pergunta. No jogo nenhuma IA é retreinada; cada uma é especializada por instruções e fontes. As próximas lâminas mostram as formas de fazer isso.',
    },
    {
      tempo: 40, olho: 'Como a IA acha o dado certo', titulo: 'Embeddings: o significado vira coordenada',
      corpo: '<ul class="apr-pontos"><li>Cada trecho de documento vira uma lista de números que representa o sentido.</li><li>Textos parecidos ficam perto, mesmo com palavras diferentes.</li><li>A pergunta "por que o custo subiu?" cai perto do registro do reajuste do fornecedor.</li></ul><p class="apr-vetor apr-anim" style="--o:8">"reajuste do fornecedor" → [0,12 · −0,83 · 0,41 · … ]</p>',
      visual: mapaEmbeddings(),
      notas: 'Embedding é a forma de a máquina comparar sentidos. É a base da busca semântica. No jogo, para ficar simples e transparente, a busca é por palavras (BM25); numa empresa, usamos embeddings para achar pelo significado.',
    },
    {
      tempo: 40, olho: 'RAG · Recuperar, aumentar, gerar', titulo: 'A IA consulta antes de responder',
      visual: `<ol class="apr-passos">
        <li class="apr-anim" style="--o:1"><b>1</b><strong>Indexar</strong><span>os documentos viram trechos com embeddings</span></li>
        <li class="apr-anim" style="--o:2"><b>2</b><strong>Recuperar</strong><span>buscamos os trechos mais próximos da pergunta</span></li>
        <li class="apr-anim" style="--o:3"><b>3</b><strong>Aumentar</strong><span>os trechos entram no prompt, com a fonte</span></li>
        <li class="apr-anim" style="--o:4"><b>4</b><strong>Gerar</strong><span>a IA responde citando de onde veio</span></li>
      </ol>
      <div class="apr-bolha resposta apr-anim" style="--o:5"><span class="apr-quem">Company Brain</span>A margem do PED-001 caiu de 31,11% para 22,22% porque o fornecedor reajustou o kit para R$ 130. <em class="apr-fonte">R2 · Registro de Operações</em></div>`, layout: 'largo',
      notas: 'RAG é o que o botão Pergunte ao Company Brain faz no cockpit do jogo. Benefícios: resposta com fonte, atualizada sem retreinar e com menos invenção, porque a IA trabalha em cima do que foi recuperado.',
    },
    {
      tempo: 45, olho: 'Outras formas de dar contexto', titulo: 'Memória, ferramentas e conectores',
      visual: `<div class="apr-quatro">
        <div class="apr-card apr-anim" style="--o:1">${icone('memoria')}<h3>Memória</h3><p>Guarda fatos e preferências entre conversas: quem você é e o que já foi decidido.</p></div>
        <div class="apr-card apr-anim" style="--o:2">${icone('ferramenta')}<h3>Ferramentas</h3><p>A IA chama funções: calcula, busca, lê e salva arquivos, consulta um sistema.</p></div>
        <div class="apr-card apr-anim" style="--o:3">${icone('plugue')}<h3>MCP</h3><p>Padrão aberto, criado pela Anthropic em 2024, que liga IAs a Drive, GitHub, CRM e outros com o mesmo plugue.</p></div>
        <div class="apr-card apr-anim" style="--o:4">${icone('agentes')}<h3>Agentes e outras fontes</h3><p>Uma IA pode pedir ajuda a outra, à busca na web ou a um banco de dados para completar a resposta.</p></div>
      </div>
      <p class="apr-faixa apr-anim" style="--o:5">No jogo: conectores de Google Drive, OneDrive, GitHub ou pasta local, o Plano B do app e agentes de IA nas mesas sem pessoas.</p>`, layout: 'largo',
      notas: 'RAG não é a única forma. Memória lembra o que importa sobre você. Ferramentas deixam a IA agir e consultar. MCP, Model Context Protocol, é como um USB-C para IAs: um jeito padrão de conectar fontes e ferramentas. Hoje vocês vão usar conectores para a IA ler e escrever no Company Brain.',
    },
    {
      tempo: 40, olho: 'A mesma pergunta, duas respostas', titulo: '200 kits a R$ 150, 10% de desconto, entrega em 10 dias. Aceitamos?',
      visual: `<div class="apr-duas">
        <div class="apr-bolha generica apr-anim" style="--o:1"><span class="apr-quem">IA sem contexto</span>Depende do seu mercado. Descontos de 10% para volume são comuns. Verifique seus custos e sua capacidade de produção antes de aceitar.</div>
        <div class="apr-bolha resposta apr-anim" style="--o:2"><span class="apr-quem">IA com Company Brain</span>Sim, com aprovação do CEO. A margem fica em 31,11%, acima do mínimo de 30%, e a entrega sai no dia 9. Mas 10% passa da alçada de 5% do Comercial. <em class="apr-fonte">Manual AfroConnect · regras 1 e 2</em></div>
      </div>
      <div class="apr-beneficios apr-anim" style="--o:3"><span>Precisa</span><span>Rastreável</span><span>Atualizada</span><span>Igual para todas as áreas</span></div>`, layout: 'largo',
      notas: 'Essa é a Prova 1 do jogo: cada mesa vai fazer essa pergunta numa conversa vazia e numa conversa com o Manual da empresa. A diferença não está no modelo, está no contexto.',
    },
    {
      tempo: 45, olho: 'Second Brain', titulo: 'Um segundo cérebro fora da cabeça',
      corpo: '<p class="apr-sub">Ideia popularizada por Tiago Forte: guardar o que importa num sistema confiável, para pensar com ele em vez de depender só da memória. O CODE diz como o conhecimento anda; o PARA diz onde ele fica.</p>',
      visual: `<p class="apr-rotulo apr-anim" style="--o:1"><b>CODE</b> como o conhecimento anda</p>
      <ol class="apr-code compacto">
        <li class="apr-anim" style="--o:1">${icone('capturar')}<strong>Capturar</strong><span>os dados que surgem na conversa da mesa</span></li>
        <li class="apr-anim" style="--o:2">${icone('organizar')}<strong>Organizar</strong><span>com nomes e chaves combinados, a ontologia</span></li>
        <li class="apr-anim" style="--o:3">${icone('destilar')}<strong>Destilar</strong><span>em métricas e insights</span></li>
        <li class="apr-anim" style="--o:4">${icone('expressar')}<strong>Expressar</strong><span>em decisões e entregas</span></li>
      </ol>
      <p class="apr-rotulo apr-anim" style="--o:5"><b>PARA</b> onde cada coisa fica no jogo</p>
      <div class="apr-para apr-anim" style="--o:5">
        <div class="inbox"><strong>Inbox</strong><span>rascunho da IA, fora da fonte oficial até a mesa validar</span></div>
        <div><strong>Projetos</strong><span>pedidos em andamento, com prazo: PED-001 a PED-006</span></div>
        <div><strong>Áreas</strong><span>a responsabilidade contínua de cada mesa</span></div>
        <div><strong>Recursos</strong><span>conhecimento de consulta: o Manual AfroConnect</span></div>
        <div><strong>Arquivo</strong><span>pedidos entregues e rodadas encerradas</span></div>
      </div>`, layout: 'largo-texto',
      notas: 'Second Brain é uma prática pessoal: o CODE é o caminho (capturar, organizar, destilar, expressar) e o PARA é o endereço (projetos, áreas, recursos, arquivo). A Inbox é a porta de entrada: tudo o que a IA responde começa como rascunho e só vira fato quando a mesa valida e publica. A pergunta seguinte é natural: e se a empresa inteira tivesse um?',
    },
    {
      tempo: 40, olho: 'Company Brain', titulo: 'O segundo cérebro da empresa inteira',
      corpo: '<ul class="apr-pontos"><li>Uma fonte única: cada área escreve a sua parte, no formato combinado, com chave e fonte.</li><li>Qualquer IA lê: ChatGPT, Gemini, Claude ou Copilot, pelo conector ou pelo contexto copiado.</li><li>O conhecimento fica quando as pessoas saem e vira resposta por inferência.</li></ul>',
      visual: `${constelacao()}<p class="apr-legenda-visual">As áreas <b>escrevem</b> no Company Brain. As quatro IAs <b>leem</b> a mesma fonte.</p>`,
      notas: 'Company Brain é o Second Brain no plural: conhecimento coletivo, consolidado e persistente. As áreas escrevem, as IAs leem. O CEO decide olhando a mesma fonte que todos usam.',
    },
    {
      tempo: 30, olho: 'O ciclo que se retroalimenta', titulo: 'Cada resposta melhor gera um registro melhor',
      corpo: '<p class="apr-sub">Quem decide registra. O registro consolidado alimenta a próxima resposta. A cada rodada a base fica mais rica e as respostas, mais ancoradas.</p>',
      visual: ciclo(),
      notas: 'Esse é o coração do jogo: cada rodada usa o que a rodada anterior deixou no Company Brain. Se uma área não registra, a outra decide no escuro. Se registra com chave e fonte, todo mundo, pessoas e IAs, decide melhor.',
    },
    {
      tempo: 45, olho: 'SIPOC · gestão dos dados', titulo: 'Dado confiável tem dono do começo ao fim',
      corpo: '<p class="apr-sub">O ciclo só melhora a base se cada etapa cuidar da qualidade. O SIPOC mostra quem responde por quê.</p>',
      visual: `<ol class="apr-sipoc">
        <li class="apr-anim" style="--o:1"><b>S</b><strong>Fornecedor</strong><span>Confie em quem fornece o dado e garanta a qualidade na origem.</span><em>No jogo: a mesa que publica o registro.</em></li>
        <li class="apr-anim" style="--o:2"><b>I</b><strong>Entrada</strong><span>Conheça a estrutura do que entra: campos, chave e formato.</span><em>No jogo: a carta da rodada e a linha PED-001.</em></li>
        <li class="apr-anim" style="--o:3"><b>P</b><strong>Processo</strong><span>Tenha claras as regras que transformam o dado.</span><em>No jogo: o Manual, com margem mínima de 30% e alçada de 5%.</em></li>
        <li class="apr-anim" style="--o:4"><b>O</b><strong>Saída</strong><span>Só publique informação confiável e íntegra.</span><em>No jogo: o registro validado na fonte, com identidade e origem.</em></li>
        <li class="apr-anim" style="--o:5"><b>C</b><strong>Cliente</strong><span>Saiba o que entregar e para quem.</span><em>No jogo: a mesa da rodada seguinte e o CEO no cockpit.</em></li>
      </ol>`, layout: 'largo-texto',
      notas: 'SIPOC é um framework clássico de processos usado aqui para gestão de dados. Cada mesa é cliente de quem publicou antes e fornecedora de quem vem depois. Se o fornecedor publica errado, todas as IAs repetem o erro com confiança. Por isso a qualidade se garante na origem, não na resposta.',
    },
    {
      tempo: 50, olho: 'Hoje, no jogo', titulo: 'Multi-IA, multi-áreas, multi-pessoas',
      visual: `<div class="apr-tres">
        <div class="apr-card apr-anim" style="--o:1"><h3>Multi-IA</h3><p>Quatro IAs diferentes lendo e escrevendo na mesma fonte.</p><div class="apr-chips">${IAS.map(n => `<span>${n}</span>`).join('')}</div></div>
        <div class="apr-card apr-anim" style="--o:2"><h3>Multi-áreas</h3><p>Quatro mesas, cada uma com a sua carta, os seus registros e as suas decisões.</p><div class="apr-chips">${['com', 'ops', 'fin', 'cs'].map(k => `<span style="--c:${AREA[k][1]}" class="cor">${AREA[k][0]}</span>`).join('')}</div></div>
        <div class="apr-card apr-anim" style="--o:3"><h3>Multi-pessoas</h3><p>Líder, Piloto da IA, Guardião dos dados, Auditor e Porta-voz em cada mesa, o CEO e agentes de IA nas mesas sem pessoas.</p></div>
      </div>
      <ol class="apr-jornada apr-anim" style="--o:4">
        <li><b>Nivelar</b><strong>Agora, nesta abertura</strong><span>IA genérica e IA com contexto; pesos e contexto.</span></li>
        <li><b>Conscientizar</b><strong>Prova 1</strong><span>Sem base, a IA não sabe o que a empresa deve fazer. Com o Manual, aplica as regras certas.</span></li>
        <li><b>Expandir</b><strong>Provas 2 e 3, nas rodadas</strong><span>Outra IA acha o dado pela chave e pela origem. O cockpit muda, a liderança pergunta e decide.</span></li>
      </ol>
    </div>`, layout: 'largo',
      notas: 'Mostre o caminho do dia e o que observar em cada prova. Dentro de uma rodada nenhuma mesa depende de outra: a integração acontece pela fonte, entre as rodadas. Combinados: tudo é fictício, ninguém é avaliado pela habilidade técnica, não comparamos marcas de IA entre si e toda pergunta é bem-vinda. A IA é instrumento; o protagonista é quem está na mesa.',
    },
    {
      tempo: 30, olho: 'Para jogar bem', titulo: 'Três regras para o Company Brain funcionar',
      visual: `<ol class="apr-regras">
        <li class="apr-anim" style="--o:1"><b>1</b><span>Se não está no Company Brain, não aconteceu.<small>Rascunho da IA não é fato: vale o que a mesa publicou.</small></span></li>
        <li class="apr-anim" style="--o:2"><b>2</b><span>Todo registro tem identidade e origem.<small>Identidade é a chave, como PED-001. Origem é quem publicou, em que arquivo e rodada.</small></span></li>
        <li class="apr-anim" style="--o:3"><b>3</b><span>Pergunte à fonte do dado, não à memória de alguém.<small>Vale a versão mais recente publicada, não o número que alguém lembra.</small></span></li>
      </ol>
      <div class="apr-fim apr-anim" style="--o:4"><button type="button" class="btn primario grande" data-apr="fechar">Começar o jogo</button><span>Company Brain · uma experiência <img src="/brand/biti9-logo-completa-branco.svg" alt="BITi9" width="54" height="26"></span></div>`, layout: 'largo',
      notas: 'Feche com as três regras e chame o play. Elas são o SIPOC na prática: a regra 1 cuida da saída, a regra 2 do fornecedor e da entrada, a regra 3 do cliente. Total previsto: cerca de 10 minutos.',
    },
  ];

  const fmtTempo = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const chave = 'cb-apresentacao';

  function mount(root, opts = {}) {
    if (root.apr) return root.apr;
    let salvo = {}; try { salvo = JSON.parse(sessionStorage.getItem(chave) || '{}'); } catch (e) { salvo = {}; }
    let idx = Math.min(LAMINAS.length - 1, Math.max(0, salvo.idx || 0));
    const inicio = salvo.inicio && Date.now() - salvo.inicio < 3 * 60 * 60 * 1000 ? salvo.inicio : Date.now();
    let notas = false;
    const guardar = () => { try { sessionStorage.setItem(chave, JSON.stringify({ idx, inicio })); } catch (e) { /* sem armazenamento */ } };

    root.innerHTML = `<div class="apr" role="region" aria-roledescription="apresentação" aria-label="Apresentação de abertura">
      <header class="apr-topo">${opts.marca || ''}<div class="apr-topo-acoes"><button type="button" class="apr-btn" data-apr="tela" title="Tela cheia (F)">Tela cheia</button><button type="button" class="apr-btn fechar" data-apr="fechar" title="Fechar e voltar" aria-label="Fechar e voltar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>Fechar</button></div></header>
      <main class="apr-palco"><section class="apr-lamina" aria-live="polite"></section></main>
      <aside class="apr-notas" hidden><div class="apr-notas-cab"><strong>Notas do apresentador</strong><span data-apr-tempo-lamina></span></div><p data-apr-notas></p></aside>
      <footer class="apr-rodape">
        <button type="button" class="apr-btn nav" data-apr="anterior" aria-label="Lâmina anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Anterior</button>
        <div class="apr-progresso" role="tablist" aria-label="Lâminas">${LAMINAS.map((l, i) => `<button type="button" role="tab" data-apr-ir="${i}" title="${esc(l.titulo.replace(/<[^>]+>/g, ''))}" aria-label="Lâmina ${i + 1}"></button>`).join('')}</div>
        <div class="apr-info"><span data-apr-contador></span><span data-apr-relogio></span><button type="button" class="apr-btn mini" data-apr="notas" aria-pressed="false">Notas (N)</button></div>
        <button type="button" class="apr-btn nav proximo" data-apr="proximo" aria-label="Próxima lâmina">Próxima<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
      </footer>
    </div>`;
    const el = root.querySelector('.apr');
    const lamina = root.querySelector('.apr-lamina');

    function telaCheia() {
      const d = document;
      if (!d.fullscreenElement && d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(() => {});
    }
    function atualizarTelaCheia() { el.classList.toggle('em-tela-cheia', !!document.fullscreenElement); }

    function desenhar() {
      const l = LAMINAS[idx];
      lamina.className = `apr-lamina layout-${l.layout || 'dupla'}`;
      lamina.innerHTML = `<div class="apr-texto">${l.topo || ''}<p class="apr-olho">${l.olho}</p><h1 class="apr-titulo">${l.titulo}</h1>${l.corpo || ''}</div>${l.visual ? `<div class="apr-visual">${l.visual}</div>` : ''}`;
      const palco = root.querySelector('.apr-palco'); if (palco) palco.scrollTop = 0;
      void lamina.offsetWidth; lamina.classList.add('entra');
      root.querySelectorAll('[data-apr-ir]').forEach((b, i) => { b.classList.toggle('feito', i < idx); b.classList.toggle('atual', i === idx); b.setAttribute('aria-selected', String(i === idx)); });
      root.querySelector('[data-apr-contador]').textContent = `${String(idx + 1).padStart(2, '0')} / ${LAMINAS.length}`;
      root.querySelector('[data-apr-notas]').textContent = l.notas;
      root.querySelector('[data-apr-tempo-lamina]').textContent = `cerca de ${l.tempo} s nesta lâmina`;
      root.querySelector('[data-apr="anterior"]').disabled = idx === 0;
      const prox = root.querySelector('[data-apr="proximo"]');
      prox.disabled = idx === LAMINAS.length - 1;
      guardar();
    }
    function relogio() {
      const t = Date.now() - inicio;
      const r = root.querySelector('[data-apr-relogio]');
      if (r) { r.textContent = `${fmtTempo(t)} de 10:00`; r.classList.toggle('passou', t > DURACAO_MS); }
    }
    function ir(n) { const novo = Math.max(0, Math.min(LAMINAS.length - 1, n)); if (novo !== idx) { idx = novo; desenhar(); } }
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
      const t = e.target.closest('[data-apr],[data-apr-ir]');
      if (!t || !root.contains(t)) return;
      const a = t.dataset.apr;
      if (a === 'fechar') return fechar();
      // Sempre em tela cheia: qualquer comando da apresentação volta para a tela cheia.
      telaCheia();
      if (a === 'proximo') ir(idx + 1);
      else if (a === 'anterior') ir(idx - 1);
      else if (a === 'notas') alternarNotas();
      else if (t.dataset.aprIr !== undefined) ir(Number(t.dataset.aprIr));
    }
    function onKey(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key;
      // Espaço e Enter num botão já disparam o clique dele: não avança duas vezes.
      if ((k === ' ' || k === 'Enter') && e.target && e.target.closest && e.target.closest('button')) return;
      if (['ArrowRight', 'PageDown', ' '].includes(k)) { e.preventDefault(); telaCheia(); ir(idx + 1); }
      else if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); telaCheia(); ir(idx - 1); }
      else if (k === 'Home') { e.preventDefault(); ir(0); }
      else if (k === 'End') { e.preventDefault(); ir(LAMINAS.length - 1); }
      else if (k === 'n' || k === 'N') alternarNotas();
      else if (k === 'f' || k === 'F') telaCheia();
    }
    // Toque: deslizar para o lado troca de lâmina (fora dos diagramas que rolam na horizontal).
    let toque = null;
    function onToqueIni(e) {
      const t = e.touches && e.touches[0];
      const rola = e.target.closest && e.target.closest('.apr-visual');
      toque = t && !(rola && rola.scrollWidth > rola.clientWidth + 4) ? { x: t.clientX, y: t.clientY, em: Date.now() } : null;
    }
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
      ir, total: LAMINAS.length, atual: () => idx,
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

  window.CompanyBrainApresentacao = { mount, abrir, LAMINAS };
})();
