// Modelo de jogo da sala: o conteúdo que o motor usa (mesas, direção, etapas, cartas, Manual, prompts).
// A AfroConnect (Empresa integrada) usa o conteúdo escrito em content.js, sem mudança de comportamento.
// Os outros cenários (Fábrica de software, Área em foco ou cenários próprios) geram o mesmo formato a
// partir dos dados do cenário: de 2 a 8 mesas, rodadas, cartas, regras, registros esperados e direção.
const C = require('./content');
const S = require('./scenarios');

const MODOS = [
  { id: 'empresa', nome: 'Empresa integrada', resumo: 'Várias áreas de uma empresa trabalham com a mesma fonte, e a Diretoria decide com evidência.', exemplo: 'Comercial, Operações, Financeiro e Pós-Vendas' },
  { id: 'fabrica', nome: 'Fábrica de software', resumo: 'Um time de produto e engenharia (DevSecOps) leva uma entrega do pedido à produção.', exemplo: 'PO, Arquitetura, Desenvolvimento, Infraestrutura, Segurança, Qualidade e Sustentação' },
  { id: 'area', nome: 'Área em foco', resumo: 'Um departamento visto por dentro: cada mesa é uma função da mesma área.', exemplo: 'Marketing, SDR, Closer, Customer Success e RevOps' },
];
// Em qual modo de jogo cada cenário entra (pelo tipo da empresa).
function modoDoCenario(sc) {
  const t = String((sc && sc.empresa && sc.empresa.tipo) || '').toLowerCase();
  if (/software|devsecops|desenvolvimento|f[áa]brica/.test(t)) return 'fabrica';
  if (/área única|area unica|^área|departamento/.test(t)) return 'area';
  return 'empresa';
}

const AFRO = Object.assign(Object.create(C), {
  tipo: 'afroconnect', cenario: null, modo: 'empresa', manualArquivo: 'Manual_AfroConnect.md',
  empresa: { nome: 'AfroConnect' }, objeto: { nome: 'Pedido', prefixo: 'PED', chave: 'pedido' },
});

const cache = new Map();
// O motor consulta o modelo muitas vezes por segundo: a busca do cenário na biblioteca fica guardada por 5 s.
const recentes = new Map();
function de(room) {
  const id = room && room.scenarioId;
  if (!id || id === 'afroconnect') return AFRO;
  const r = recentes.get(id);
  if (r && Date.now() - r.at < 5000) return r.modelo;
  const sc = S.porId(id);
  if (!sc) return AFRO;
  const chave = `${sc.id}@${sc.versao || 1}@${sc.atualizadoEm || ''}`;
  if (!cache.has(chave)) cache.set(chave, construir(sc));
  const modelo = cache.get(chave);
  recentes.set(id, { at: Date.now(), modelo });
  return modelo;
}
const porCenario = sc => (sc.id === 'afroconnect' ? AFRO : construir(sc));

const LETRAS = 'ABCDEFGH';
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const fold = s => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
function clarear(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return '#EEF1F6';
  const n = parseInt(m[1], 16); const mix = c => Math.round(c + (255 - c) * 0.88);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map(mix).map(x => x.toString(16).padStart(2, '0')).join('')}`;
}
const fmtNum = (v, un) => {
  if (typeof v !== 'number') return String(v);
  if (un === '%') return `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  if (un === 'R$') return `R$ ${v.toLocaleString('pt-BR')}`;
  return `${v.toLocaleString('pt-BR')}${un ? ` ${un}` : ''}`;
};

function construir(sc) {
  const nome = sc.empresa.nome;
  const manualArq = `Manual_${semAcento(nome).replace(/[^A-Za-z0-9]+/g, '')}.md`;
  const code = sc.empresa.codigoManual;
  const obj = sc.objeto;
  const ex = `${obj.prefixo}-001`;
  const dirNome = sc.direcao.nome;
  const AREA_KEYS = sc.mesas.map(m => m.id);
  const AREAS = {};
  sc.mesas.forEach((m, i) => { AREAS[m.id] = { key: m.id, n: i + 1, nome: m.nome, pasta: m.pasta, cor: m.cor || '#455A64', claro: clarear(m.cor), cargo: m.cargo, missao: m.missao, colunas: m.colunas.slice(), ia: '' }; });
  const CEO_AREA = { key: 'ceo', nome: dirNome, pasta: sc.direcao.pasta || `${String(AREA_KEYS.length + 1).padStart(2, '0')}_Direcao`, cor: '#3F3D56', colunas: sc.direcao.colunas.slice() };
  const listas = sc.listas || {};
  const VALORES = { ...listas, decisao: listas.decisao || Object.values(sc.direcao.decisoes || {}).filter((v, i, a) => v && a.indexOf(v) === i) };
  const nomeMesa = k => (k === '_direcao' ? dirNome : (AREAS[k] ? AREAS[k].nome : k));
  const pergunta = (sc.apresentacao && sc.apresentacao.pergunta) || `Qual decisão ${dirNome} deve tomar sobre ${ex}?`;
  const descr = String(sc.empresa.descricao || '').replace(/\.$/, '');
  const descrMin = descr ? descr.charAt(0).toLowerCase() + descr.slice(1) : `empresa fictícia (${sc.empresa.setor})`;

  // Troca de identidade nos textos herdados da AfroConnect (Manual, código, nome, direção).
  const pares = [
    [C.PROVA1.split('\n')[0], `${pergunta} Responda sim ou não e explique em 3 linhas.`],
    ['Avaliar o pedido de 200 kits (R$150, 10% de desconto, 10 dias) deixando explícito', 'Responder à pergunta de abertura deixando explícito'],
    ['A IA deve responder BAOBA-26 e 30%.', `A IA deve responder o código ${code}.`],
    ['uma empresa fictícia de kits corporativos', descrMin],
    ['(nome do arquivo e, se houver, o pedido)', `(nome do arquivo e, se houver, a chave ${ex})`],
    ['Manual_AfroConnect.md', manualArq], ['Manual AfroConnect', `Manual ${nome}`], ['Manual da AfroConnect', `Manual ${nome}`],
    ['Company Brain AfroConnect', `Company Brain ${nome}`], ['COMPANY BRAIN AFROCONNECT', `COMPANY BRAIN ${semAcento(nome).toUpperCase()}`],
    ['AfroConnect', nome], ['BAOBA-26', code], ['PED-001', ex],
  ];
  if (dirNome !== 'CEO') pares.push(['CEO', dirNome]);
  const trocar = t => { let s = String(t); for (const [a, b] of pares) s = s.split(a).join(b); return s; };
  const fundo = v => {
    if (typeof v === 'string') return trocar(v);
    if (typeof v === 'function') return (...args) => fundo(v(...args));
    if (Array.isArray(v)) return v.map(fundo);
    if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = fundo(x); return o; }
    return v;
  };

  // ---------------- Cartas ----------------
  const CARTAS = {};
  const cartasPorRodada = {};
  (sc.cartas || []).forEach((c, i) => {
    const n = Number(c.rodada) || 1;
    const id = `R${n}-${i + 1}`;
    const para = (c.para || []).includes('todas') ? AREA_KEYS.slice() : (c.para || []).filter(k => AREAS[k]);
    const titulo = String(c.titulo || `Carta ${id}`);
    const arquivo = `Carta R${n} - ${semAcento(titulo).replace(/[^\w\- ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)}.md`;
    const texto = [`${titulo}.`, '', `Fato da Rodada ${n} para ${para.length === AREA_KEYS.length ? 'todas as mesas' : para.map(nomeMesa).join(', ')}. Use com o ${manualArq} e registre na pasta da sua mesa, sempre com a chave (${ex}).`, c.visivel === false ? '\nEsta carta chegou só para a sua mesa: as outras ainda não sabem.' : ''].join('\n');
    CARTAS[id] = { id, rodada: `R${n}`, titulo, para, texto, tipo: 'carta', arquivo, silenciosa: c.visivel === false, fala: null };
    (cartasPorRodada[n] = cartasPorRodada[n] || []).push(id);
  });

  // ---------------- Rodadas ----------------
  const CONCEITOS = [
    { nome: 'Estrutura: entidades, chaves e metadados', texto: `Cada mesa registra a sua parte com a chave (${ex}). Sem chave única, a próxima mesa não consegue juntar as informações.`, pergunta: 'O que vocês salvaram que outra mesa vai precisar achar? Está com a chave certa?' },
    { nome: 'Fonte única e integração', texto: 'Agora as mesas leem os registros umas das outras. Quando a fonte é a mesma, ninguém precisa perguntar de novo, e uma mudança aparece para todos.', pergunta: 'Que informação de outra mesa mudou a decisão de vocês?' },
    { nome: 'Decisão com evidência', texto: `${dirNome} decide olhando os registros e as regras do Manual. Uma decisão boa cita a fonte e mostra a conta.`, pergunta: 'Qual regra pesou mais na decisão e onde ela está escrita?' },
    { nome: 'Do plano ao fato', texto: 'O que aconteceu de verdade vira registro. Comparar o previsto com o realizado é o que ensina a empresa.', pergunta: 'O que o Company Brain sabe agora que não sabia no começo?' },
  ];
  const regrasTexto = (sc.regras || []).map(r => `- ${r.nome}: ${fmtNum(sc.parametros[r.param], r.unidade)}${r.tipo !== 'referencia' ? ` (${r.tipo})` : ''}`).join('\n');
  const repoDe = storage => trocar(C.storageRepoDesc(storage));

  function lerDe(r, k) {
    const refs = (r.le || {})[k] || [];
    const porMesa = {};
    refs.forEach(ref => { const [m, col] = String(ref).split('.'); const area = m === '_direcao' ? 'ceo' : m; (porMesa[area] = porMesa[area] || []).push(col); });
    return Object.entries(porMesa).map(([area, cols]) => ({ nome: `Registro ${area === 'ceo' ? dirNome : nomeMesa(area)} (${cols.join(', ')})`, area, match: '^r\\d+\\b.*registro', colunas: cols }));
  }
  function decisaoDe(n, k, grava) {
    if (!grava.length) return { pergunta: `Que evidência a mesa leva para ${dirNome} nesta rodada?`, opcoes: [] };
    const col = grava.find(c => Array.isArray(listas[c]) && listas[c].length);
    if (col) return { pergunta: `Que ${col.replace(/_/g, ' ')} a Mesa ${nomeMesa(k)} registra para ${ex} nesta rodada?`, opcoes: listas[col].map((v, i) => `${LETRAS[i]}) ${v}`) };
    return { pergunta: `O que a Mesa ${nomeMesa(k)} registra nesta rodada (${grava.join(', ')})?`, opcoes: [] };
  }
  function rodadaMesa(r, n, k) {
    const a = AREAS[k];
    const grava = (r.grava || {})[k] || [];
    const ler = lerDe(r, k);
    const cartas = (cartasPorRodada[n] || []).filter(id => CARTAS[id].para.includes(k));
    const decisao = decisaoDe(n, k, grava);
    const reg = `R${n} - Registro ${a.nome}.md`;
    const evid = `R${n} - Evidência para ${dirNome}.md`;
    const salvar = grava.length ? [{ nome: reg, match: `^r${n}\\b.*registro`, registro: true }] : [{ nome: evid, match: `^r${n}\\b.*evid` }];
    const esperado = (sc.gabarito.registros || []).find(x => x.rodada === r.id && x.mesa === k);
    const dica = esperado ? a.colunas.map(c => (c in esperado.linha ? '...' : '')).join(';').replace(/^\.\.\./, ex) : `${ex};...`;
    const passos = [
      cartas.length ? `Leiam a carta da rodada: "${CARTAS[cartas[0]].titulo}". Só a sua mesa recebe.` : 'Nesta rodada a mesa não recebe carta nova: trabalhem com o Manual e com os registros já salvos.',
      ler.length ? `Fontes de outras mesas: ${ler.map(l => l.nome).join('; ')}. Se a IA não ler direto, use "Copiar contexto".` : `Fonte: o ${manualArq}. Nesta rodada a mesa não depende de outra.`,
      'Skill Parte 1 (Diálogo com a IA): o Piloto da IA cola o Skill abaixo; a IA analisa e abre o debate do grupo.',
      `Decisão humana da mesa: dialoguem sobre "${decisao.pergunta}" e registrem a escolha nesta tela.`,
      grava.length ? `Skill Parte 2 (IA grava no Company Brain): a IA grava "${reg}" com as colunas ${grava.join(', ')} (ou use o Plano B desta tela).` : `Skill Parte 2: a IA grava "${evid}" com o que a mesa recomenda a ${dirNome}.`,
    ];
    const p1 = (aa, storage) => [
      `SKILL DA RODADA ${n} · MESA ${aa.nome.toUpperCase()} · ${r.nome.toUpperCase()} (PARTE 1: DIÁLOGO E ANÁLISE)`,
      `Você atua como guia interativo (Skill) da Mesa ${aa.n} (${aa.nome}) da ${nome} (${aa.cargo}). ${r.objetivo} ${n === 1 ? C.REGRA_RODADA : ''}`.trim(),
      '',
      'DIVISÃO DE PAPÉIS: as pessoas da mesa dialogam e decidem; VOCÊ (IA) prepara a análise agora e, na Parte 2, grava no Company Brain. Não decida pela mesa.',
      '',
      'CARTA DA RODADA:', cartas.length ? cartas.map(id => `- ${CARTAS[id].titulo} (${aa.pasta}/Caixa de entrada/${CARTAS[id].arquivo})`).join('\n') : '- (sem carta nova nesta rodada)',
      '',
      'FONTES DO COMPANY BRAIN:', `- 00_Conhecimento/${manualArq}`, ...ler.map(l => `- ${l.nome}: arquivos "R... - Registro" da pasta ${l.area === 'ceo' ? CEO_AREA.pasta : AREAS[l.area].pasta}`),
      '[cole aqui as fontes: botão "Copiar contexto" no jogo, os arquivos abertos ou a leitura pelo conector]',
      '',
      'REGRAS DO MANUAL QUE PESAM:', regrasTexto,
      '',
      'O QUE ANALISAR COM A MESA AGORA:',
      grava.length ? `1. Que valores a mesa registra para ${grava.join(', ')} em ${ex}, com a conta e a fonte.` : `1. Que evidência dos registros da mesa ${dirNome} precisa ver para decidir.`,
      '2. Qual regra do Manual pode ser violada e com qual número.',
      '',
      'TERMINE A RESPOSTA EXATAMENTE COM ESTE BLOCO PARA O PILOTO CONDUZIR O DIÁLOGO NA MESA:',
      `PARA O TIME DECIDIR: ${decisao.pergunta}`,
      ...(decisao.opcoes.length ? decisao.opcoes.map(o => `${o} → efeito: (mostre o número que muda)`) : ['(proponha 2 ou 3 respostas possíveis)']),
      'RECOMENDAÇÃO DA IA: (1 frase, citando a fonte)',
      'PRÓXIMO PASSO DO PILOTO: dialogue com a mesa, registre a escolha no app e envie a Parte 2 para eu gravar no Company Brain.',
      '',
      C.pilotFeedbackInstr(`Analisar a Rodada ${n} da Mesa ${aa.nome} com contas transparentes para a decisão humana`, 'Se Status = SUCESSO, conduza o diálogo, registre a escolha no app e envie a Parte 2; se faltou fonte, use "Copiar contexto" e reenvie.'),
    ].join('\n');
    const p2 = (aa, storage) => [
      `SKILL DA RODADA ${n} · MESA ${aa.nome.toUpperCase()} (PARTE 2: GRAVAR NO COMPANY BRAIN)`,
      `DECISÃO REGISTRADA PELO DIÁLOGO DA MESA: ${C.DEC_TAG}`,
      '',
      grava.length
        ? [`Grave diretamente no Company Brain (${repoDe(storage)}) o arquivo "<RAIZ>/${aa.pasta}/${reg}" exatamente neste formato (não mude os nomes das colunas; preencha ${grava.join(', ')} e deixe vazias as colunas que não são desta rodada):`, '', `# Registro | ${aa.nome} | R${n}`, '```registro', aa.colunas.join(';'), dica, '```', 'aprendizado: uma frase sobre o que a mesa aprendeu nesta rodada', 'fonte: arquivos que você usou'].join('\n')
        : `Grave diretamente no Company Brain (${repoDe(storage)}) o arquivo "<RAIZ>/${aa.pasta}/${evid}" com: o que a mesa decidiu, os números que ${dirNome} precisa ver (com a fonte) e a recomendação em 1 frase.`,
      '',
      'Se você não tiver permissão de escrita, entregue o conteúdo com uma linha "### ARQUIVO: <nome do arquivo>" para o Piloto colar no Plano B do app.',
      '',
      C.pilotFeedbackInstr(`Gravar ${salvar.map(s => s.nome).join(', ')} em <RAIZ>/${aa.pasta}`, 'Se Status = SUCESSO, clique em "Atualizar leitura" no app e confira o selo verde; se a IA não gravou, use o Plano B.'),
    ].join('\n');
    return { carta: cartas[0] || null, ler, decisao, passos, prompts: [{ label: 'Skill · Parte 1: Analisar e guiar o diálogo da mesa', texto: p1 }, { label: 'Skill · Parte 2: IA grava no Company Brain', decisao: true, texto: p2 }], salvar: () => salvar };
  }

  const STAGES_AFRO = id => C.STAGES.find(s => s.id === id);
  const abertura = fundo(STAGES_AFRO('abertura'));
  const ex1 = (sc.cartas && sc.cartas[0] && sc.cartas[0].titulo) || pergunta;
  const r0 = (sc.regras || []).find(r => r.tipo !== 'referencia');
  abertura.conceito = { nome: 'Dado, informação e conhecimento', texto: `Dado é um registro bruto ("${ex}"). Informação é o dado com contexto ("${ex1}"). Conhecimento é saber o que fazer com isso ("${r0 ? `${r0.nome}: ${fmtNum(sc.parametros[r0.param], r0.unidade)}` : 'a regra do Manual'}"). Um Company Brain é o lugar único onde a ${nome} guarda conhecimento de um jeito que pessoas e IAs encontram, entendem e usam.`, pergunta: 'Que conhecimento da sua área ainda vive só na cabeça das pessoas?' };
  const prova1 = fundo(STAGES_AFRO('prova1'));
  prova1.mesas = { ...prova1.mesas, _all: { ...prova1.mesas._all, decisao: { pergunta: 'Com o Manual, o que a IA respondeu à pergunta de abertura?', opcoes: ['A) Sim, dentro das regras do Manual', 'B) Não: uma regra do Manual impede', `C) Só com aprovação de ${dirNome}`] } } };
  const rodadas = sc.rodadas.map((r, i) => {
    const n = i + 1;
    const ehDirecao = !!(r.grava && r.grava._direcao);
    const mesas = {}; AREA_KEYS.forEach(k => { mesas[k] = rodadaMesa(r, n, k); });
    return {
      id: r.id, rodada: `R${n}`, titulo: `Rodada ${n}: ${r.nome}`, fase: 'Expandir', min: r.min || 10, cartas: cartasPorRodada[n] || [],
      direcao: ehDirecao, conceito: CONCEITOS[Math.min(i, CONCEITOS.length - 1)],
      ceo: ehDirecao
        ? [`Esta é a rodada de ${dirNome}: as mesas trazem a evidência e ${dirNome} registra a decisão no painel do mediador (ou a mesa substituta, se configurada).`, 'Peça a fonte de cada número antes de decidir.']
        : [r.objetivo, 'Circule perguntando: "O que vocês decidiram e onde isso ficou salvo?"'],
      mesas,
    };
  });
  const STAGES = [abertura, prova1, ...rodadas, fundo(STAGES_AFRO('pitch')), fundo(STAGES_AFRO('cockpit'))];

  // ---------------- Conteúdo da tela da mesa ----------------
  const PROVA1 = trocar(C.PROVA1);
  const PROVA1_AREA_CHALLENGE = Object.fromEntries(AREA_KEYS.map(k => [k, `Com base no ${manualArq}, mostre qual regra da Mesa ${AREAS[k].nome} mais pesa na pergunta de abertura e qual número decide.`]));
  const prova1ActionPrompt = (a) => [
    `AÇÃO PRÁTICA DA PROVA 1 · MESA ${a.nome.toUpperCase()}`,
    `Com o ${manualArq} conectado, responda à pergunta de abertura: "${pergunta}"`,
    `VISÃO DA ÁREA (${a.nome}): mostre as regras do Manual que a sua área precisa respeitar, com os números e a conta, e diga se a resposta exige aprovação de ${dirNome}.`,
    '',
    C.pilotFeedbackInstr('Responder à pergunta de abertura com as regras do Manual e a visão da área', 'Compare com a resposta sem contexto e siga para o check-in da mesa.'),
  ].join('\n');
  const prova1QuickPrompts = a => fundo(C.prova1QuickPrompts(a).filter(p => !/obje[cç][aã]o/i.test(p.label)));

  // ---------------- Manual e estrutura inicial ----------------
  const FOLDERS = ['00_Conhecimento', ...AREA_KEYS.map(k => AREAS[k].pasta), CEO_AREA.pasta, ...AREA_KEYS.map(k => `${AREAS[k].pasta}/Caixa de entrada`), ...AREA_KEYS.map(k => `${AREAS[k].pasta}/Decisões do time`)];
  function manual() {
    const params = Object.entries(sc.parametros || {}).map(([k, v]) => { const r = (sc.regras || []).find(x => x.param === k); return `| ${r ? r.nome : k.replace(/_/g, ' ')} | \`${k}\` | ${fmtNum(v, r && r.unidade)} |`; });
    return [
      `# ${(sc.manual && sc.manual.titulo) || `Manual ${nome}`}`,
      'Conhecimento oficial da empresa · empresa fictícia · uso exclusivo no jogo', '',
      `**Código de verificação: ${code}** (a IA deve repetir este código para provar que leu o Manual)`, '',
      '## 1. Quem somos', `${nome}: ${descr}. Setor: ${sc.empresa.setor}. Unidade de tempo do jogo: ${sc.empresa.unidadeTempo}. Moeda: ${sc.empresa.moeda}.`, (sc.manual && sc.manual.texto) || '', '',
      '## 2. Objeto de trabalho', `O que circula entre as mesas: ${obj.nome}, com chave única no formato ${ex}.${obj.agrupador ? ` Agrupador: ${obj.agrupador.nome} (chave ${obj.agrupador.prefixo}-001).` : ''} ${obj.conversao || ''}`.trim(), '',
      '## 3. Regras e alçadas', 'A decisão segue esta prioridade: bloqueio, depois limite, depois alçada.', '',
      '| Regra | Valor | Tipo | Condição |', '|---|---|---|---|',
      ...(sc.regras || []).map(r => `| ${r.nome} | ${fmtNum(sc.parametros[r.param], r.unidade)} | ${r.tipo} | ${r.condicao ? `\`${r.condicao}\`` : ''} |`), '',
      '## 4. Parâmetros', '| Parâmetro | Nome | Valor |', '|---|---|---|', ...params, '',
      '## 5. Mesas', ...AREA_KEYS.map(k => `- **Mesa ${AREAS[k].n} · ${AREAS[k].nome}** (${AREAS[k].cargo}): ${AREAS[k].missao}. Pasta ${AREAS[k].pasta}. Colunas do registro: ${AREAS[k].colunas.join(';')}`),
      `- **${dirNome} (direção)**: decide com evidência. Pasta ${CEO_AREA.pasta}. Colunas: ${CEO_AREA.colunas.join(';')}. Decisões possíveis: ${VALORES.decisao.join(', ')}.`, '',
      '## 6. Valores aceitos', ...Object.entries(listas).map(([k, v]) => `- ${k}: ${v.join(' | ')}`), '',
      '## 7. Formato do registro', 'Cada mesa grava um arquivo "R<n> - Registro <Mesa>.md" com um bloco assim (separado por ponto e vírgula, uma linha por chave):', '',
      '```registro', AREAS[AREA_KEYS[0]].colunas.join(';'), `${ex};...`, '```', '',
      'Sempre cite a fonte (nome do arquivo) e registre o aprendizado da rodada.',
    ].join('\n') + '\n';
  }
  function seedFiles(roomName, storage) {
    const kit = a => [`# Kit da Mesa ${a.n} · ${a.nome}`, '', `Missão: ${a.missao}.`, `Cargo que a IA assume: ${a.cargo}.`, `Pasta da mesa: ${a.pasta}`, '', '## O que a mesa grava em cada rodada', ...sc.rodadas.map((r, i) => { const g = (r.grava || {})[a.key] || []; return `- Rodada ${i + 1} (${r.nome}): ${g.length ? g.join(', ') : 'evidência para a direção'}`; }), '', '## Colunas do registro', '```registro', a.colunas.join(';'), '```', '', `Leia o 00_Conhecimento/${manualArq} antes de qualquer resposta. O código de verificação prova a leitura.`].join('\n') + '\n';
    return [
      { path: 'LEIA-ME.md', content: [`# Company Brain ${nome}`, '', `Sala: ${roomName}. Empresa fictícia criada para o business game The AI First Company.`, '', `- 00_Conhecimento: o Manual (${manualArq}) com regras, parâmetros e o formato dos registros.`, ...AREA_KEYS.map(k => `- ${AREAS[k].pasta}: Mesa ${AREAS[k].n} (${AREAS[k].nome}), com a Caixa de entrada das cartas.`), `- ${CEO_AREA.pasta}: decisões de ${dirNome}.`, '', 'Regra de ouro: uma fonte única, registros com chave e sempre a origem do número.'].join('\n') + '\n' },
      { path: `00_Conhecimento/${manualArq}`, content: manual() },
      { path: `${CEO_AREA.pasta}/_Kit_Direcao.md`, content: [`# Kit de ${dirNome}`, '', `${dirNome} decide com os registros das mesas e as regras do Manual.`, `Colunas da decisão: ${CEO_AREA.colunas.join(';')}`, `Decisões possíveis: ${VALORES.decisao.join(', ')}`].join('\n') + '\n' },
      ...AREA_KEYS.map(k => ({ path: `${AREAS[k].pasta}/_Kit_Mesa${AREAS[k].n}.md`, content: kit(AREAS[k]) })),
    ];
  }

  // Rodada extra lançada pelo mediador (mesmo comportamento da AfroConnect, com as mesas do cenário).
  function extraStageMesa(extra, k, storage) {
    const a = AREAS[k]; const n = extra.n;
    const alvo = !extra.alvos || !extra.alvos.length || extra.alvos.includes(k);
    const tarefa = alvo ? (extra.areas && extra.areas[k]) || extra.todas || 'Responda à situação usando só o Company Brain e citando a fonte.' : 'Avalie o impacto da situação na sua área usando só o que já está no Company Brain: 1 risco, 1 ação e 1 pergunta para a próxima rodada.';
    const decisao = alvo ? { pergunta: extra.pergunta || 'Qual é a resposta do time à situação?', opcoes: extra.opcoes || [] } : { pergunta: 'Qual é o maior risco desta situação para a área de vocês?', opcoes: [] };
    const arq = alvo ? `EX${n} - ${extra.titulo} - ${a.nome}.md` : `EX${n} - Impacto - ${a.nome}.md`;
    const salvar = [{ nome: arq, match: `^ex${n}\\b(?!.*registro)` }];
    const regName = `EX${n} - Registro ${a.nome}.md`;
    if (alvo && extra.registro) salvar.push({ nome: regName, match: `^ex${n}\\b.*registro`, registro: true });
    const p1 = [
      `SKILL RODADA EXTRA ${n} · MESA ${a.nome.toUpperCase()} · ${String(extra.titulo).toUpperCase()} (PARTE 1: DIÁLOGO E ANÁLISE)`,
      `Você atua como guia interativo (Skill) da Mesa ${a.n} (${a.nome}) da ${nome}. As pessoas dialogam e decidem; você analisa agora e grava na Parte 2. Não decida pela mesa.`,
      '', extra.geral ? `SITUAÇÃO: ${extra.geral}` : 'SITUAÇÃO: (leia a situação lançada pelo mediador)', `TAREFA DA MESA: ${tarefa}`, '',
      'FONTES DO COMPANY BRAIN:', '[cole aqui as fontes: botão "Copiar contexto" no jogo, os arquivos abertos ou a leitura pelo conector]', '',
      `PARA O TIME DECIDIR: ${decisao.pergunta}`, ...(decisao.opcoes.length ? decisao.opcoes.map(o => `${o} → efeito: (mostre o que muda)`) : ['(proponha 2 ou 3 respostas possíveis)']),
      'RECOMENDAÇÃO DA IA: (1 frase, citando a fonte)', '',
      C.pilotFeedbackInstr(`Analisar a situação da Rodada Extra ${n} com base no Company Brain`, 'Se Status = SUCESSO, conduza o diálogo, registre a decisão no app e envie a Parte 2.'),
    ].join('\n');
    const p2 = [
      `SKILL RODADA EXTRA ${n} · MESA ${a.nome.toUpperCase()} (PARTE 2: GRAVAR NO COMPANY BRAIN)`, `DECISÃO REGISTRADA PELO DIÁLOGO DA MESA: ${C.DEC_TAG}`, '',
      `Grave diretamente no Company Brain (${repoDe(storage)}) "<RAIZ>/${a.pasta}/${arq}" com a decisão da mesa, os números e a fonte.`,
      alvo && extra.registro ? ['', `Grave também "<RAIZ>/${a.pasta}/${regName}":`, `# Registro | ${a.nome} | EX${n}`, '```registro', a.colunas.join(';'), `${ex};...`, '```'].join('\n') : '',
      '', 'Sem permissão de escrita, entregue com "### ARQUIVO: <nome>" para o Plano B do app.',
    ].join('\n');
    return {
      passos: [extra.geral ? `Situação: ${extra.geral}` : 'Leiam a situação lançada pelo mediador.', `Tarefa da mesa: ${tarefa}`, 'Skill Parte 1: o Piloto da IA cola o Skill abaixo para a IA analisar e abrir o debate.', `Decisão humana da mesa: dialoguem sobre "${decisao.pergunta}" e registrem a escolha nesta tela.`, 'Skill Parte 2: a IA grava os arquivos (ou use o Plano B).'],
      prompts: [{ label: 'Skill · Parte 1: Analisar e guiar diálogo', texto: p1 }, { label: 'Skill · Parte 2: IA insere decisão no Company Brain', decisao: true, texto: p2 }],
      salvar, decisao, ler: [], carta: null, alvo,
    };
  }

  // Modelos de rodada extra que servem para qualquer empresa (os da AfroConnect citam pedidos e kits).
  const conceitoDe = id => (C.EXTRA_MODELOS.find(m => m.id === id) || {}).conceito;
  const EXTRA_MODELOS = [
    { id: 'auditoria', titulo: 'Auditoria cruzada do Company Brain', min: 5, registro: false, geral: `Cada mesa audita os arquivos que outra mesa salvou nas rodadas anteriores: nome, chave (${ex}), formato do registro, linha "fonte" e aprendizado.`, areas: Object.fromEntries(AREA_KEYS.map((k, i) => [k, `Audite os arquivos de ${AREAS[AREA_KEYS[(i + 1) % AREA_KEYS.length]].nome} das rodadas anteriores e aponte 2 correções.`])), pergunta: 'Qual é a correção mais importante que vocês encontraram?', opcoes: [], conceito: conceitoDe('auditoria') },
    { id: 'boato', titulo: 'Boato no corredor', min: 4, registro: false, geral: `Corre no corredor que ${ex} foi cancelado e que ${dirNome} já decidiu sem olhar os registros. Ninguém sabe de onde veio.`, areas: {}, todas: 'Verifique no Company Brain o que é fato e o que é boato sobre o trabalho da sua mesa. Registre a evidência (arquivo e linha) e o que a mesa teria feito se acreditasse no boato.', pergunta: 'O boato é fato?', opcoes: ['A) Fato, com evidência no Company Brain', 'B) Boato, sem evidência', 'C) Não dá para saber com o que está salvo'], conceito: conceitoDe('boato') },
    { id: 'pessoa-chave', titulo: 'Pessoa-chave de saída', min: 5, registro: false, geral: 'Uma pessoa-chave avisou que sai na semana que vem. Boa parte das regras que ela aplica todo dia nunca foi registrada.', areas: {}, todas: 'Liste o conhecimento da sua mesa que hoje só existe na cabeça de alguém e grave a regra mais importante no Company Brain, com um exemplo e a fonte.', pergunta: 'Que conhecimento a mesa perderia primeiro?', opcoes: [], conceito: { nome: 'Conhecimento tácito', texto: 'O que não está registrado sai pela porta com a pessoa. Registrar a regra com um exemplo transforma experiência em conhecimento da empresa.', pergunta: 'Que regra vocês registraram hoje que ninguém tinha escrito?' } },
    { id: 'pergunta', titulo: `Pergunta de ${dirNome}`, min: 4, registro: false, geral: `Qual é hoje o maior risco para ${ex} e o que fazemos esta semana para reduzi-lo?`, areas: {}, todas: `Responda à pergunta de ${dirNome} usando só o Company Brain e citando a fonte.`, pergunta: 'Qual é o maior risco, na visão da mesa?', opcoes: [], conceito: { ...conceitoDe('pergunta'), pergunta: 'As mesas responderam com a mesma fonte? Onde divergiram?' } },
  ];

  const M = Object.assign(Object.create(C), {
    EXTRA_MODELOS,
    tipo: 'cenario', cenario: sc, modo: modoDoCenario(sc), manualArquivo: manualArq, empresa: sc.empresa, objeto: obj,
    CODE: code, PARAMS: sc.parametros, AREAS, CEO_AREA, AREA_KEYS, VALORES, COL_DESC: {}, PROVA1, CARTAS, STAGES,
    EXTRA_CONCEITO: C.EXTRA_CONCEITO,
    DESAFIO7: fundo(C.DESAFIO7),
    PERGUNTAS_CEO: [`O que decidimos sobre ${ex} e com qual evidência?`, 'Qual regra do Manual mais pesou na decisão?', 'Que número mudou entre a primeira e a última rodada?', 'O que cada mesa registrou que outra mesa usou?', 'O que o Company Brain sabe agora que não sabia no começo?'],
    PROVA1_AREA_CHALLENGE,
    // Guias das IAs: a sugestão "Ideal para a Mesa n (área)" passa a citar as mesas do cenário.
    AI_SETUP_GUIDES: JSON.parse(JSON.stringify(fundo(C.AI_SETUP_GUIDES)).replace(/Mesa (\d) \((Comercial|Operações|Financeiro|Pós-Vendas)\)/g, (t, n) => { const k = AREA_KEYS[Number(n) - 1]; return k ? `Mesa ${n} (${AREAS[k].nome})` : `Mesa ${n}`; })),
    MESA_ROLES: fundo(C.MESA_ROLES),
    installPrompt: fundo(C.installPrompt), mapaAreaSkillPrompt: fundo(C.mapaAreaSkillPrompt), checkinPrompt: fundo(C.checkinPrompt), checkinManualSaveTip: fundo(C.checkinManualSaveTip),
    prova1ActionPrompt, prova1QuickPrompts, extraStageMesa, FOLDERS, seedFiles, manual,
    stageMesa(stage, k, storage) {
      if (stage && stage.extra) return extraStageMesa(stage.extra, k, storage);
      const a = AREAS[k];
      const m = (stage.mesas && (stage.mesas[k] || stage.mesas._all)) || { passos: [] };
      const prompts = (m.prompts || []).map(p => ({ label: p.label, decisao: !!p.decisao, texto: typeof p.texto === 'function' ? p.texto(a, storage) : p.texto }));
      const salvar = typeof m.salvar === 'function' ? m.salvar(a) : (m.salvar || []);
      const ler = (m.ler || []).map(l => (l.area === '_self' ? { ...l, area: k } : l));
      return { passos: m.passos || [], prompts, salvar, decisao: m.decisao || null, ler, carta: m.carta || null };
    },
    areaPorPasta(seg) {
      const f = fold(seg);
      for (const k of AREA_KEYS) if (fold(AREAS[k].pasta) === f) return k;
      if (fold(CEO_AREA.pasta) === f || /direcao|diretoria/.test(f)) return 'ceo';
      if (/^00conhecimento|conhecimento$/.test(f)) return 'conhecimento';
      return null;
    },
    trocar,
  });
  return M;
}

module.exports = { de, porCenario, MODOS, modoDoCenario, AFRO };
