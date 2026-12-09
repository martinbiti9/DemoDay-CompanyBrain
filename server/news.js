// Notícias do mercado: mensagens simuladas que provocam as mesas durante as rodadas.
//
// - Tipos: ruído (tenta desviar o foco), contexto (pode mudar a leitura dos dados) e regra (muda a regra
//   do jogo; só o mediador escreve, nunca a IA nem a biblioteca).
// - Até 2 por rodada. Na abertura de cada rodada entram 2 candidatas na fila do mediador; sem ação dele,
//   saem sozinhas em cerca de 30% e 65% do tempo.
// - A IA do servidor gera notícias novas sem repetir o histórico (entre partidas e salas) e, com busca
//   online ligada, se inspira nos temas da semana. Sempre ficção, com selo "Notícia simulada", sem
//   nomes reais e sem antecipar as cartas da rodada. Se a IA falhar, entra a biblioteca reserva.
// - Cada notícia publicada vira um arquivo NOT-001 em 00_Conhecimento/Mercado, que as mesas e as IAs
//   leem e que alimenta os insights e o pitch.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const C = require('./content');
const Mo = { de: room => require('./modelo').de(room) }; // carregado sob demanda: evita ciclo com scenarios.js
const llm = require('./llm');
const store = require('./store');
const { makeProvider } = require('./providers');

const MAX_POR_RODADA = 2;
const MOMENTOS = [0.3, 0.65];
const POPUP_MS = 30000;
const PASTA = '00_Conhecimento/Mercado';
const HIST_FILE = () => path.join(store.DATA_DIR || path.join(__dirname, '..', 'data'), 'noticias-historico.json');

// Biblioteca reserva: provocações fictícias, sem empresas ou pessoas reais.
const BIBLIOTECA = [
  { tipo: 'contexto', titulo: 'Concorrente Vértice Kits bate a meta do trimestre com desconto agressivo', texto: 'A Vértice Kits anunciou que bateu a meta de vendas do trimestre oferecendo até 15% de desconto para escolas e institutos. Analistas do setor perguntam quanto da margem ficou pelo caminho.', areas: ['com', 'fin'] },
  { tipo: 'contexto', titulo: 'Cliente da AfroConnect fecha com o concorrente por prazo, não por preço', texto: 'Uma rede de cafés que comprava da AfroConnect assinou com um concorrente que promete entrega em 7 dias. A compradora disse que o preço era parecido; o que pesou foi a data garantida no contrato.', areas: ['com', 'ops', 'cs'] },
  { tipo: 'contexto', titulo: 'Colaborador mais antigo de Operações é aliciado pela concorrência', texto: 'O responsável pelo estoque há 12 anos recebeu proposta de uma distribuidora concorrente. Boa parte das regras de reposição estava só na cabeça dele, e não em um registro.', areas: ['ops'] },
  { tipo: 'contexto', titulo: 'Entrega de material atrasa 30 dias por demora na liberação do pedido de compra', texto: 'Um fornecedor de embalagens avisou que o lote vai chegar 30 dias depois do previsto: o pedido de compra ficou parado aguardando aprovação interna por duas semanas.', areas: ['ops', 'fin'] },
  { tipo: 'ruido', titulo: 'CEO de startup do setor volta do Vale do Silício e promete "IA em tudo"', texto: 'Em entrevista, um executivo do setor disse que a empresa dele vai "colocar IA em todos os processos até o fim do ano". Ele não citou indicadores nem prazos.', areas: [] },
  { tipo: 'contexto', titulo: 'Nova regra tributária muda o cálculo de impostos sobre kits a partir do próximo mês', texto: 'A Receita publicou orientação que altera a forma de calcular o imposto sobre kits com itens de categorias diferentes. Contadores recomendam rever a margem dos pedidos já negociados.', areas: ['fin', 'com'] },
  { tipo: 'ruido', titulo: 'Bolsa cai 20% em uma semana e investidores falam em crise', texto: 'O índice da bolsa teve a pior semana em três anos. Nenhum dos clientes da AfroConnect tem ações negociadas em bolsa.', areas: [] },
  { tipo: 'contexto', titulo: 'Área de financiamento entra em auditoria e novas linhas de crédito ficam suspensas', texto: 'O banco que financia parte das compras de clientes educacionais suspendeu novas linhas por 45 dias durante uma auditoria interna. Pedidos que dependiam de crédito podem atrasar o pagamento.', areas: ['fin', 'cs'] },
  { tipo: 'contexto', titulo: 'População ativa envelhece: idade média do trabalhador sobe de 25 para 32 anos na região', texto: 'Levantamento regional mostra que a força de trabalho está mais velha. Empresas relatam mais dificuldade para repor vagas operacionais e mais valor na experiência de quem já está na casa.', areas: ['ops', 'cs'] },
  { tipo: 'ruido', titulo: 'TI contrata assessoria de ISO 27001 e promete certificação em 90 dias', texto: 'A equipe de tecnologia contratou uma consultoria para buscar a certificação de segurança da informação. O projeto ainda não tem escopo nem dono nas áreas de negócio.', areas: [] },
  { tipo: 'contexto', titulo: 'IA muda a dinâmica de compras no setor de higiene: pedidos ficam menores e mais frequentes', texto: 'Distribuidores de produtos de higiene contam que clientes passaram a usar assistentes de IA para comprar: pedidos menores, toda semana, com comparação automática de prazo de entrega.', areas: ['com', 'ops'] },
  { tipo: 'ruido', titulo: 'CEO de grande varejista é acusado de vazar dados de clientes', texto: 'Uma investigação apura se o presidente de uma rede varejista compartilhou dados de clientes com parceiros. A empresa não tem relação comercial com a AfroConnect.', areas: [] },
  { tipo: 'contexto', titulo: 'Frete rodoviário sobe 12% depois de reajuste do diesel', texto: 'Transportadoras anunciaram reajuste de 12% no frete a partir da próxima semana. Contratos com preço fechado de entrega podem perder margem.', areas: ['ops', 'fin'] },
  { tipo: 'contexto', titulo: 'Escola cliente pede para antecipar a entrega em uma semana para o início das aulas', texto: 'A coordenação de uma escola cliente quer receber os kits uma semana antes do combinado. Ela pergunta se a mudança tem custo e quem aprova.', areas: ['cs', 'ops', 'com'] },
  { tipo: 'ruido', titulo: 'Influenciador diz que "planilha morreu" e viraliza nas redes', texto: 'Um vídeo afirmando que planilhas são coisa do passado passou de 2 milhões de visualizações. O autor vende um curso sobre o tema.', areas: [] },
  { tipo: 'contexto', titulo: 'Inadimplência no varejo pequeno sobe pelo terceiro mês seguido', texto: 'Pesquisa com lojistas mostra atraso maior nos pagamentos de pequenos varejistas. Fornecedores estão pedindo entrada maior ou prazo menor.', areas: ['fin', 'cs'] },
  { tipo: 'contexto', titulo: 'Fornecedor principal anuncia falta de matéria-prima por duas semanas', texto: 'A fábrica que produz o item mais vendido dos kits informou que vai reduzir a produção por duas semanas. Pedidos novos podem precisar de substituto.', areas: ['ops', 'com'] },
  { tipo: 'ruido', titulo: 'Pandemia em outro continente reacende memes sobre home office', texto: 'Um surto localizado em outro continente voltou a gerar debate nas redes sobre trabalho remoto. Autoridades de saúde dizem que não há risco no Brasil.', areas: [] },
  { tipo: 'contexto', titulo: 'Concorrente lança garantia de devolução em 30 dias e pressiona o pós-venda', texto: 'Uma distribuidora concorrente passou a aceitar devolução de kits em até 30 dias sem perguntas. Clientes começam a pedir a mesma condição.', areas: ['cs', 'com', 'fin'] },
  { tipo: 'contexto', titulo: 'Instituto cliente troca o comprador e pede para rever o contrato', texto: 'O novo comprador de um instituto cliente quer revisar preços e prazos de todos os pedidos em aberto. Ele pediu um resumo com os números de cada pedido.', areas: ['com', 'cs'] },
  { tipo: 'ruido', titulo: 'Pesquisa diz que 9 em cada 10 executivos "planejam usar IA"', texto: 'Uma consultoria divulgou que quase todos os executivos ouvidos planejam usar IA. A pesquisa não mostra resultados de quem já usa.', areas: [] },
  { tipo: 'contexto', titulo: 'Juros sobem e o custo do capital de giro fica mais caro', texto: 'A taxa básica de juros subiu de novo. Empresas que compram estoque antes de receber dos clientes vão pagar mais caro para financiar a diferença.', areas: ['fin', 'ops'] },
  { tipo: 'contexto', titulo: 'Avaliação pública de cliente reclama de kit incompleto', texto: 'Uma loja cliente publicou avaliação dizendo que recebeu kits sem um dos itens. O post tem 40 comentários e outros lojistas perguntam se aconteceu com eles.', areas: ['cs', 'ops'] },
  { tipo: 'ruido', titulo: 'Concorrente troca a logomarca e ganha destaque na imprensa', texto: 'A nova identidade visual de uma concorrente rendeu matérias e elogios de designers. Não houve mudança em preço, prazo ou produto.', areas: [] },
];

// Reserva para os cenários (Fábrica de software, Área em foco e outras empresas): serve para qualquer negócio.
const BIBLIOTECA_GERAL = [
  { tipo: 'contexto', titulo: 'Pessoa-chave recebe proposta da concorrência e boa parte do conhecimento estava só com ela', texto: 'Uma profissional com dez anos de casa recebeu proposta de um concorrente. As regras que ela aplicava todo dia nunca foram registradas em lugar nenhum.', areas: [] },
  { tipo: 'contexto', titulo: 'Auditoria interna pede a fonte de cada número das decisões do trimestre', texto: 'A auditoria quer saber de onde veio cada número usado nas decisões recentes. Decisões sem registro de origem vão ser refeitas.', areas: [] },
  { tipo: 'contexto', titulo: 'Aprovação interna parada atrasa uma entrega em duas semanas', texto: 'Um pedido ficou esperando aprovação por quinze dias porque ninguém sabia quem tinha a alçada. O cliente perguntou se o prazo ainda vale.', areas: [] },
  { tipo: 'contexto', titulo: 'Concorrente lança oferta parecida com prazo menor', texto: 'Um concorrente anunciou a mesma solução com entrega mais rápida. Clientes começam a pedir a mesma condição nas negociações abertas.', areas: [] },
  { tipo: 'contexto', titulo: 'Cliente grande troca o comprador e pede para rever o que está em aberto', texto: 'O novo comprador quer um resumo com os números de cada item em aberto antes de seguir. Ele pediu tudo por escrito e com a fonte.', areas: [] },
  { tipo: 'contexto', titulo: 'Juros sobem e o custo de financiar o trabalho em andamento aumenta', texto: 'A taxa básica de juros subiu de novo. Projetos que pagam antes de receber vão custar mais caro.', areas: [] },
];

// ---------------- Histórico (sem repetir entre partidas e salas) ----------------
let historico = null;
const chave = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w.length > 3).slice(0, 8).join(' ');
function carregarHistorico() {
  if (historico) return historico;
  historico = { usadas: {} };
  if (process.env.PERSIST !== 'false') { try { historico = JSON.parse(fs.readFileSync(HIST_FILE(), 'utf8')); } catch { /* primeiro uso */ } }
  if (!historico.usadas) historico.usadas = {};
  return historico;
}
function marcarUsada(titulo) {
  const h = carregarHistorico(); h.usadas[chave(titulo)] = Date.now();
  const ks = Object.keys(h.usadas); if (ks.length > 600) ks.sort((a, b) => h.usadas[a] - h.usadas[b]).slice(0, ks.length - 600).forEach(k => delete h.usadas[k]);
  if (process.env.PERSIST !== 'false') { try { fs.mkdirSync(path.dirname(HIST_FILE()), { recursive: true }); fs.writeFileSync(HIST_FILE(), JSON.stringify(h)); } catch { /* sem disco */ } }
}
function jaUsada(room, titulo) {
  const k = chave(titulo);
  return !!carregarHistorico().usadas[k] || (room.news.itens || []).some(n => chave(n.titulo) === k) || (room.news.fila || []).some(n => chave(n.titulo) === k);
}

function ensure(room) {
  if (!room.news || typeof room.news !== 'object' || Array.isArray(room.news)) room.news = { itens: Array.isArray(room.news) ? room.news : [], fila: [], auto: true, seq: 0 };
  const n = room.news;
  if (!Array.isArray(n.itens)) n.itens = [];
  if (!Array.isArray(n.fila)) n.fila = [];
  if (n.auto === undefined) n.auto = true;
  if (!Number.isInteger(n.seq)) n.seq = n.itens.length;
  n.itens.forEach(x => { if (!x.abertaPor || typeof x.abertaPor !== 'object') x.abertaPor = {}; if (!Array.isArray(x.citadaPor)) x.citadaPor = []; });
  return n;
}

const ehRodada = st => !!st && (/^r\d+$/.test(st.id) || /^ex\d+$/.test(st.id));
// Nos cenários, a reserva usa as notícias que servem para qualquer empresa (sem kits nem mesas da AfroConnect).
const ehCenario = room => Mo.de(room).tipo === 'cenario';
function reservaDe(room) {
  if (!ehCenario(room)) return BIBLIOTECA;
  const nome = Mo.de(room).empresa.nome;
  return [...BIBLIOTECA_GERAL, ...BIBLIOTECA.filter(x => x.tipo === 'ruido')].map(x => ({ ...x, texto: x.texto.split('AfroConnect').join(nome), areas: [] }));
}
const limpa = (v, max) => String(v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

function daBiblioteca(room, st, n) {
  const ordem = reservaDe(room).map((x, i) => ({ x, i, peso: (carregarHistorico().usadas[chave(x.titulo)] || 0) + Math.random() * 1000 }))
    .filter(o => !(room.news.itens || []).some(it => chave(it.titulo) === chave(o.x.titulo)) && !(room.news.fila || []).some(it => chave(it.titulo) === chave(o.x.titulo)))
    .sort((a, b) => a.peso - b.peso);
  // Uma de contexto e uma de ruído por rodada, quando der.
  const ctx = ordem.find(o => o.x.tipo === 'contexto'); const rui = ordem.find(o => o.x.tipo === 'ruido');
  const escolha = [ctx, rui].filter(Boolean).concat(ordem).filter((o, i, arr) => arr.indexOf(o) === i).slice(0, n);
  return escolha.map(o => ({ ...o.x, origem: 'biblioteca' }));
}

// Pede à IA do servidor; com NEWS_BUSCA_ONLINE ligado, busca antes os temas da semana.
async function daIA(room, st, n) {
  if (!llm.enabled()) return [];
  const proibidos = (st.cartas || []).map(id => Mo.de(room).CARTAS[id] && Mo.de(room).CARTAS[id].titulo).filter(Boolean);
  const ja = (room.news.itens || []).concat(room.news.fila || []).map(x => x.titulo);
  let temas = '';
  if (process.env.NEWS_BUSCA_ONLINE === '1' || process.env.NEWS_BUSCA_ONLINE === 'true') {
    try {
      temas = await llm.ask('Liste em 5 linhas curtas os temas de economia, varejo, logística, crédito e tecnologia mais comentados nesta semana no Brasil. Só os temas, sem nomes de pessoas.', { tools: [{ googleSearch: {} }], perfil: 'extracao', maxOutputTokens: 400 });
    } catch { temas = ''; }
  }
  const mm = Mo.de(room);
  const empresa = mm.tipo === 'cenario'
    ? `a ${mm.empresa.nome} (${String(mm.empresa.descricao || mm.empresa.setor || '').replace(/\.$/, '')}), com as mesas ${mm.AREA_KEYS.map(k => `${mm.AREAS[k].nome} (${k})`).join(', ')}`
    : 'a AfroConnect, distribuidora de kits para escolas, institutos, lojas e cafés, com as áreas Comercial, Operações, Financeiro e Pós-Vendas';
  const prompt = `Você escreve notícias SIMULADAS para um jogo de negócios. A empresa do jogo é ${empresa}.
Etapa: ${st.titulo}. Escreva ${n} notícias curtas e provocadoras, do tipo que tira o time da zona de conforto (concorrente bateu meta, cliente escolheu o concorrente, colaborador aliciado, entrega atrasada por burocracia interna, juros, frete, regra tributária, avaliação pública ruim...).
Regras: tudo é ficção; não use nomes de pessoas, empresas ou marcas reais; não anuncie regra nova do jogo; não antecipe estes assuntos da rodada: ${proibidos.join('; ') || 'nenhum'}; não repita estes títulos: ${ja.concat(Object.keys(carregarHistorico().usadas).slice(-40)).join('; ') || 'nenhum'}.
Misture tipos: "contexto" (pode mudar a leitura dos números) e "ruido" (chama atenção mas não muda nada para a ${mm.empresa.nome}).${temas ? `\nInspire-se nos temas da semana, sem copiar fatos ou nomes:\n${temas}` : ''}
Responda só JSON: {"noticias":[{"tipo":"contexto|ruido","titulo":"até 110 caracteres","texto":"2 frases, até 320 caracteres","areas":["${mm.AREA_KEYS.join('|')}"]}]}`;
  const r = await llm.askJson(prompt, { perfil: 'extracao', maxOutputTokens: 1200 });
  const lista = (r && Array.isArray(r.noticias) ? r.noticias : []).map(x => ({
    tipo: x.tipo === 'ruido' ? 'ruido' : 'contexto', titulo: limpa(x.titulo, 120), texto: limpa(x.texto, 360),
    areas: (Array.isArray(x.areas) ? x.areas : []).filter(a => Mo.de(room).AREA_KEYS.includes(a)), origem: temas ? 'ia-busca' : 'ia',
  })).filter(x => x.titulo.length > 12 && x.texto.length > 30 && !jaUsada(room, x.titulo));
  return lista.slice(0, n);
}

function agendar(room, st, candidatas) {
  const n = ensure(room);
  const duracao = (st.min || 10) * 60000;
  candidatas.slice(0, MAX_POR_RODADA).forEach((c, i) => {
    n.fila.push({ id: crypto.randomBytes(4).toString('hex'), stageId: st.id, stageTitulo: st.titulo, quandoMs: Math.round(duracao * MOMENTOS[i] + Math.random() * 20000), ...c });
  });
}

// Chamado quando uma etapa começa. Monta a fila com a biblioteca e tenta trocar pela IA em segundo plano.
function prepararEtapa(room, st, onChange) {
  const n = ensure(room);
  n.fila = n.fila.filter(x => x.stageId === (st && st.id) && x.manual);
  if (!ehRodada(st)) return;
  agendar(room, st, daBiblioteca(room, st, MAX_POR_RODADA));
  const etapa = st.id;
  daIA(room, st, MAX_POR_RODADA).then(novas => {
    if (!novas.length || !room.game || !room.news) return;
    const fila = room.news.fila.filter(x => x.stageId === etapa && x.origem === 'biblioteca' && !x.manual);
    novas.forEach((nv, i) => { if (fila[i]) Object.assign(fila[i], { tipo: nv.tipo, titulo: nv.titulo, texto: nv.texto, areas: nv.areas, origem: nv.origem }); });
    if (onChange) onChange(room);
  }).catch(() => { /* biblioteca reserva continua na fila */ });
}

function publicadasNaEtapa(room, stageId) { return ensure(room).itens.filter(x => x.stageId === stageId).length; }

async function publicar(room, item, game, stageAtual) {
  const n = ensure(room);
  if (item.tipo !== 'regra' && publicadasNaEtapa(room, stageAtual.id) >= MAX_POR_RODADA) throw new Error(`Esta rodada já teve ${MAX_POR_RODADA} notícias`);
  n.seq += 1;
  const id = `NOT-${String(n.seq).padStart(3, '0')}`;
  const pub = { id, tipo: item.tipo, titulo: item.titulo, texto: item.texto, areas: item.areas || [], origem: item.origem || 'biblioteca', stageId: stageAtual.id, stageTitulo: stageAtual.titulo, at: Date.now(), abertaPor: {}, citadaPor: [] };
  n.itens.push(pub);
  n.fila = n.fila.filter(x => x.id !== item.id);
  if (pub.tipo !== 'regra') marcarUsada(pub.titulo);
  if (room.storage && room.storage.connected) {
    const tipoNome = { contexto: 'contexto', ruido: 'ruído', regra: 'regra do jogo' }[pub.tipo];
    const nomeArq = `${id} - ${pub.titulo.replace(/[\\/:*?"<>|]+/g, '').slice(0, 70)}.md`;
    const corpo = `# ${id} · ${pub.titulo}\nNotícia simulada: ficção criada para o jogo, sem relação com fatos ou empresas reais.\n\n${pub.texto}\n\n| Campo | Valor |\n| --- | --- |\n| Tipo | ${tipoNome} |\n| Etapa | ${pub.stageTitulo} |\n| Áreas citadas | ${pub.areas.map(a => Mo.de(room).AREAS[a] ? Mo.de(room).AREAS[a].nome : a).join(', ') || 'todas'} |\n| Publicada em | ${new Date(pub.at).toISOString()} |\n${pub.tipo === 'regra' ? '\nEsta notícia muda uma regra da partida a partir de agora. Citem o código NOT ao usar a regra nas decisões.\n' : '\nAo usar esta notícia numa decisão, citem o código NOT para o time e o mediador saberem de onde veio.\n'}`;
    try { await makeProvider(room).writeText(`${PASTA}/${nomeArq}`, corpo); pub.arquivo = `${PASTA}/${nomeArq}`; } catch (e) { game.log(room, 'erro', `Não foi possível gravar a notícia ${id}: ${e.message}`); }
  }
  game.log(room, 'noticia', `Notícia do mercado (${id}): ${pub.titulo}`);
  store.save();
  return pub;
}

// Tick do servidor: publica a próxima da fila quando chega a hora (se a publicação automática estiver ligada).
async function tick(room, game) {
  const n = ensure(room);
  if (!n.auto || room.game.status !== 'running') return false;
  const st = game.stage(room); if (!ehRodada(st)) return false;
  if (publicadasNaEtapa(room, st.id) >= MAX_POR_RODADA) return false;
  const passou = Date.now() - (room.game.stageStartedAt || Date.now());
  const prox = n.fila.filter(x => x.stageId === st.id && !x.segurada).sort((a, b) => a.quandoMs - b.quandoMs)[0];
  if (!prox || passou < prox.quandoMs) return false;
  await publicar(room, prox, game, st);
  return true;
}

async function acaoMediador(room, game, p = {}) {
  const n = ensure(room); const st = game.stage(room);
  if (!st) throw new Error('O jogo ainda não começou');
  switch (p.acao) {
    case 'publicar': {
      const it = n.fila.find(x => x.id === p.id); if (!it) throw new Error('Notícia não está na fila');
      return { noticia: await publicar(room, it, game, st) };
    }
    case 'pular': n.fila = n.fila.filter(x => x.id !== p.id); return {};
    case 'segurar': { const it = n.fila.find(x => x.id === p.id); if (it) it.segurada = !it.segurada; return {}; }
    case 'auto': n.auto = !!p.valor; return {};
    case 'gerar': {
      if (!ehRodada(st)) throw new Error('Notícias entram nas rodadas');
      let novas = [];
      try { novas = await daIA(room, st, 1); } catch { novas = []; }
      if (!novas.length) novas = daBiblioteca(room, st, 1);
      if (!novas.length) throw new Error('Sem notícias novas na biblioteca');
      n.fila.push({ id: crypto.randomBytes(4).toString('hex'), stageId: st.id, stageTitulo: st.titulo, quandoMs: Date.now() - room.game.stageStartedAt + 60000, ...novas[0] });
      return {};
    }
    case 'escrever': {
      const tipo = ['ruido', 'contexto', 'regra'].includes(p.tipo) ? p.tipo : 'contexto';
      const titulo = limpa(p.titulo, 120); const texto = limpa(p.texto, 600);
      if (titulo.length < 6 || texto.length < 10) throw new Error('Escreva título e texto da notícia');
      const it = { id: crypto.randomBytes(4).toString('hex'), tipo, titulo, texto, areas: [], origem: 'mediador', manual: true };
      return { noticia: await publicar(room, it, game, st) };
    }
    default: throw new Error('Ação de notícia desconhecida');
  }
}

function marcarAberta(room, id, area, quem) {
  const it = ensure(room).itens.find(x => x.id === id); if (!it || !Mo.de(room).AREA_KEYS.includes(area)) return;
  it.abertaPor[area] = Array.from(new Set([...(it.abertaPor[area] || []), quem || 'mesa'])).slice(0, 10);
}
// Uma decisão ou rascunho que cita NOT-00X marca a notícia como citada pela mesa.
function marcarCitacoes(room, area, texto) {
  const ids = String(texto || '').match(/NOT-\d{3}/gi) || [];
  for (const raw of ids) {
    const it = ensure(room).itens.find(x => x.id === raw.toUpperCase());
    if (it && !it.citadaPor.includes(area)) it.citadaPor.push(area);
  }
}

function publico(room, role) {
  const n = ensure(room);
  const itens = n.itens.slice(-12).map(x => ({ id: x.id, tipo: x.tipo, titulo: x.titulo, texto: x.texto, stageId: x.stageId, stageTitulo: x.stageTitulo, at: x.at, areas: x.areas, arquivo: x.arquivo || null,
    ...(role === 'owner' ? { origem: x.origem, abertaPor: x.abertaPor, citadaPor: x.citadaPor } : {}) }));
  const out = { itens, popupMs: POPUP_MS, max: MAX_POR_RODADA };
  if (role === 'owner') out.fila = n.fila.map(x => ({ id: x.id, tipo: x.tipo, titulo: x.titulo, texto: x.texto, origem: x.origem, stageId: x.stageId, quandoMs: x.quandoMs, segurada: !!x.segurada })), out.auto = n.auto, out.buscaOnline = process.env.NEWS_BUSCA_ONLINE === '1' || process.env.NEWS_BUSCA_ONLINE === 'true', out.iaAtiva = llm.enabled();
  return out;
}

function paraContexto(room) {
  const it = ensure(room).itens;
  if (!it.length) return '';
  return ['Notícias do mercado desta partida (simuladas; citem o código ao usar):', ...it.map(x => `${x.id} (${x.tipo}): ${x.titulo}. ${x.texto}`), ''].join('\n');
}

function paraPersistir(room) {
  return ensure(room).itens.slice(-40).map(x => ({ id: x.id, tipo: x.tipo, titulo: x.titulo, texto: x.texto, stageId: x.stageId, at: x.at, origem: x.origem, citadaPor: x.citadaPor }));
}
function restaurar(room, lista) {
  const n = ensure(room);
  if (Array.isArray(lista)) { n.itens = lista.map(x => ({ abertaPor: {}, citadaPor: [], ...x })); n.seq = n.itens.length; }
}

module.exports = { BIBLIOTECA, ensure, prepararEtapa, tick, acaoMediador, publicar, marcarAberta, marcarCitacoes, publico, paraContexto, paraPersistir, restaurar, ehRodada, MAX_POR_RODADA, _chave: chave };
