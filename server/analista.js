// "Pergunte ao Company Brain": a IA responde como um conselheiro experiente que leu tudo o que a empresa registrou.
// Monta um dossiê completo da partida (indicadores, evolução, pedidos, decisões, entregas, aprendizados, linha do tempo
// e o texto integral dos documentos), junta os trechos mais relevantes da busca e a conversa anterior, e pede uma
// resposta natural, que ligue os números ao comportamento das áreas.
const C = require('./content');
const llm = require('./llm');

const INSTRUCAO_ANALISTA = [
  'Você é a voz do Company Brain da AfroConnect, a empresa fictícia do business game The AI First Company.',
  'Quem pergunta é o CEO ou um participante do jogo, durante ou depois da partida. Você leu tudo o que as quatro áreas (Comercial, Operações, Financeiro e Pós-Vendas) e o CEO registraram, e conversa como um conselheiro experiente e atento, não como um relatório automático.',
  '',
  'Como responder:',
  '1. Comece pela resposta direta, em uma ou duas frases, com o número ou o fato principal.',
  '2. Explique o porquê ligando os números ao comportamento das pessoas e das áreas: quem decidiu o quê, com qual informação, em que momento, e o que isso revela sobre como a empresa está trabalhando. Exemplos do que procurar: uma área que decidiu com um número desatualizado, uma alçada de desconto ignorada, uma entrega deixada para o último minuto, um time que registra com cuidado e outro que deixa lacunas, uma decisão que contradiz o Manual, uma melhora que veio de uma correção feita na rodada seguinte.',
  '3. Perceba padrões, contradições e mudanças entre as rodadas. Compare o antes e o depois e diga o que chama a sua atenção, como faria um gestor experiente olhando os mesmos dados.',
  '4. Deixe claro, com naturalidade, o que está registrado e o que é a sua leitura ("os registros mostram", "a minha leitura é", "isso sugere"). Diga quão segura é a leitura quando ela depende de pouco dado. Nunca invente números, nomes, datas ou fatos que não estejam no material.',
  '5. Cite as fontes no próprio texto: [n] para os trechos numerados e o nome do arquivo (por exemplo, "o registro de Operações da R2") quando usar outro documento do dossiê.',
  '6. Termine com o que você faria agora: de uma a três ações concretas, ou a pergunta que o CEO deveria levar para a próxima conversa com as áreas.',
  '',
  'Estilo: português do Brasil, tom humano, próximo e seguro, como numa conversa com o CEO. Prefira parágrafos corridos e curtos; use lista só quando houver vários itens paralelos. Sem títulos, sem rótulos como FATO e HIPÓTESE, sem travessão (—). Use negrito só para um ou dois números-chave. O tamanho acompanha a pergunta: em geral de três a seis parágrafos curtos; uma pergunta simples pode ter resposta curta, mas sempre com o contexto que a explica.',
  'Se faltar dado para responder, diga exatamente o que falta e qual área deveria registrar, e ainda assim ofereça a melhor leitura possível do que já existe.',
  'Arquivos marcados como de agente de IA ou de dados sintéticos fazem parte da partida (mesas sem pessoas): trate-os como registros válidos e mencione isso só quando a conclusão depender deles.',
  'Se houver conversa anterior, continue o raciocínio sem repetir o que já foi dito.',
].join('\n');

const TZ = 'America/Sao_Paulo';
// Nomes das mesas da sala (a visão traz os nomes do cenário; sem ela, valem os da AfroConnect).
let NOMES = null;
const AREA_NOME = k => (k === 'ceo' ? ((NOMES && NOMES.ceo) || 'CEO') : k === 'conhecimento' ? 'Conhecimento' : NOMES && NOMES[k] ? NOMES[k] : C.AREAS[k] ? C.AREAS[k].nome : 'Outros');
const vazio = v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));
const brl = v => (vazio(v) ? null : `R$ ${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`);
const pct = v => (vazio(v) ? null : `${(Number(v) * 100).toFixed(2).replace('.', ',')}%`);
const num = v => (vazio(v) ? null : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
const hora = at => (at ? new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '');
const linha = (rotulo, valor) => (vazio(valor) ? null : `${rotulo} ${valor}`);
const juntar = partes => partes.filter(Boolean).join('; ');

function blocoIndicadores(k) {
  if (!k) return ['Indicadores: ainda sem dados.'];
  return [
    'Indicadores agora:',
    `- Margem do pedido âncora PED-001: ${pct(k.margemAncora) || 'sem dado'}`,
    `- Carteira aprovada: ${brl(k.carteira) || 'sem dado'}${vazio(k.carteiraN) ? '' : ` em ${k.carteiraN} pedido(s)`}${vazio(k.margemCarteira) ? '' : `, margem da carteira ${pct(k.margemCarteira)}`}`,
    `- Propostas em aberto: ${brl(k.pipeline) || 'sem dado'}${vazio(k.pipelineN) ? '' : ` em ${k.pipelineN} pedido(s)`}${vazio(k.conversao) ? '' : `; conversão ${pct(k.conversao)}`}`,
    `- Receita realizada: ${brl(k.receitaRealizada) || 'sem dado'}${vazio(k.entreguesN) ? '' : ` (${k.entreguesN} entrega(s))`}; custo real ${brl(k.custoReal) || 'sem dado'}; resultado ${brl(k.resultado) || 'sem dado'}${vazio(k.margemRealizada) ? '' : ` (margem realizada ${pct(k.margemRealizada)})`}`,
    `- Caixa: entradas ${brl(k.entradas) || 'sem dado'}, saídas ${brl(k.saidas) || 'sem dado'}, caixa líquido ${brl(k.caixa) || 'sem dado'}`,
    `- Pontualidade: ${pct(k.pontualidade) || 'sem dado'}; satisfação média: ${vazio(k.satisfacao) ? 'sem dado' : `${num(k.satisfacao)} em ${k.satisfacaoN || 0} nota(s)`}; ocorrências: ${vazio(k.ocorrencias) ? 'sem dado' : k.ocorrencias}; alertas ativos: ${k.alertas || 0}`,
  ];
}

// Cenário: indicadores pelas fórmulas do Manual, regras, decisão da direção e conferência com o gabarito.
function blocoCenario(c) {
  if (!c) return [];
  const fmt = (v, un) => (vazio(v) ? 'sem dado' : un === '%' ? pct(v) : un === 'R$' ? brl(v) : `${num(v)}${un && !['sim/não', 'quantidade'].includes(un) ? ` ${un}` : ''}`);
  const out = [`Estado do jogo: ${c.estado ? c.estado.nome : 'sem virada'} (rodada ${c.rodadaAtual || 0}).`, 'Indicadores pelas contas do Manual e o que as mesas registraram:'];
  (c.indicadores || []).forEach(i => out.push(`- ${i.nome}: conta ${fmt(i.conta, i.unidade)}${vazio(i.registrado) ? '' : `; registrado por ${AREA_NOME(i.mesa)} ${fmt(i.registrado, i.unidade)} (${i.confere ? 'confere' : 'diverge'})`}`));
  const quebradas = (c.regras || []).filter(r => r.ok === false);
  out.push(quebradas.length ? `Regras do Manual violadas agora: ${quebradas.map(r => `${r.nome} (${r.tipo})`).join('; ')}` : 'Nenhuma regra do Manual violada agora.');
  if (c.decisaoRegras) out.push(`Decisão que as regras indicam: ${c.decisaoRegras.decisao} (${c.decisaoRegras.motivo}).`);
  out.push(c.direcao ? `Decisão registrada pela direção: ${c.direcao.decisao}${c.direcao.condicao ? `, condição: ${c.direcao.condicao}` : ''} (${c.direcao.conforme ? 'de acordo com as regras' : 'diferente do que as regras indicam'}).` : 'A direção ainda não registrou decisão.');
  if (c.total) out.push(`Conferência dos registros com o gabarito: ${c.acertos} de ${c.total} campos (${pct(c.aderencia)}).`);
  (c.conferencia || []).filter(x => x.status !== 'ok').forEach(x => out.push(`- R${x.n} ${AREA_NOME(x.mesa === '_direcao' ? 'ceo' : x.mesa)}: ${x.status === 'faltando' ? 'não registrou' : `faltou ${x.faltando.join(', ') || 'nada'}; divergiu ${x.divergencias.map(d => `${d.coluna} (registrou ${d.registrado}, esperado ${d.esperado})`).join(', ') || 'nada'}`}`));
  if ((c.objetos || []).length) {
    out.push('Objetos de trabalho (versão vigente, pela chave):');
    c.objetos.forEach(o => out.push(`- ${o.chave}: ${Object.entries(o.colunas).map(([col, v]) => `${col} ${v.valor} (${AREA_NOME(v.mesa === '_direcao' ? 'ceo' : v.mesa)})`).join('; ')}`));
  }
  return out;
}

function blocoFotos(snapshots) {
  const fs = (snapshots || []).slice(-14);
  if (!fs.length) return [];
  return ['Evolução (fotos do cockpit ao fim de cada etapa):', ...fs.map(s => {
    const k = s.kpis || {};
    return `- ${hora(s.at)} ${s.label}: ${juntar([linha('margem PED-001', pct(k.margemAncora)), linha('carteira', brl(k.carteira)), linha('propostas', brl(k.pipeline)), linha('resultado', brl(k.resultado)), linha('caixa', brl(k.caixa)), linha('pontualidade', pct(k.pontualidade)), linha('satisfação', num(k.satisfacao)), linha('alertas', k.alertas), linha('arquivos', s.arquivos)]) || 'sem números ainda'}`;
  })];
}

function blocoPedidos(orders) {
  if (!orders || !orders.length) return ['Pedidos: nenhum pedido registrado ainda.'];
  return ['Pedidos (versão vigente, consolidada dos registros das áreas):', ...orders.map(o => {
    const base = `- ${o.pedido}${o.cliente ? ` · ${o.cliente}` : ''}: `;
    return base + juntar([
      vazio(o.qtd) ? null : `${o.qtd} kits${vazio(o.preco) ? '' : ` a ${brl(o.preco)}`}${vazio(o.desconto) ? '' : ` com ${num(o.desconto)}% de desconto`}`,
      linha('prazo até o dia', o.prazo), linha('status', o.status), linha('decisão do CEO', o.decisao), linha('parecer do Financeiro', o.parecer),
      linha('receita', brl(o.receita)), linha('custo previsto', brl(o.custo)), linha('margem', pct(o.margem)),
      linha('estoque usado', o.estoque), linha('compra', o.compra), linha('custo de compra por kit', brl(o.custo_compra)), linha('logística', brl(o.logistica)),
      linha('previsão de entrega no dia', o.previsao), linha('viabilidade', o.viabilidade), linha('custo real', brl(o.custo_real)),
      linha('recebido', brl(o.recebido)), linha('pago', brl(o.pago)), linha('contato com o cliente', o.contato),
      linha('entregue no dia', o.dia_entrega), linha('kits entregues', o.entregues), linha('nota do cliente', o.nota), linha('ocorrência', o.ocorrencia),
      o.alertas && o.alertas.length ? `alertas: ${o.alertas.join(' / ')}` : null,
    ]);
  })];
}

function blocoDecisoes(view) {
  const out = [];
  const ceo = Object.entries(view.decisoesCeo || {});
  if (ceo.length) out.push('Decisões do CEO:', ...ceo.map(([p, d]) => `- ${p}: ${d.decisao || 'sem decisão'}${vazio(d.margem) ? '' : ` (margem vista ${String(d.margem).replace('.', ',')}%)`}`));
  const mesas = view.decisoesMesas || [];
  if (mesas.length) {
    out.push('Decisões das mesas (resposta de cada time à pergunta da etapa):');
    mesas.forEach(d => {
      const resp = [d.opcao, d.texto && d.texto !== d.opcao ? d.texto : ''].filter(Boolean).join(' · ');
      out.push(`- ${d.stageTitle || d.stage} · ${AREA_NOME(d.area)}${d.agente ? ' (agente de IA)' : ''} às ${hora(d.at)}: ${resp}${d.porque ? `. Por quê: ${d.porque}` : ''}${d.pergunta ? ` [pergunta: ${d.pergunta}]` : ''}`);
    });
  }
  return out;
}

function blocoEntregas(view) {
  const checks = view.checks || {};
  const out = [];
  (view.etapas || []).forEach(st => {
    const porArea = checks[st.id];
    if (!porArea) return;
    const partes = Object.entries(porArea).map(([k, lista]) => {
      if (!Array.isArray(lista) || !lista.length) return null;
      const ok = lista.filter(c => c.ok).length;
      const faltam = lista.filter(c => !c.ok).map(c => c.nome);
      return `${AREA_NOME(k)} ${ok}/${lista.length}${faltam.length ? ` (faltou: ${faltam.join(', ')})` : ''}`;
    }).filter(Boolean);
    if (partes.length) out.push(`- ${st.titulo}: ${partes.join('; ')}`);
  });
  return out.length ? ['Entregas por etapa (arquivos esperados x encontrados):', ...out] : [];
}

function blocoAprendizados(learnings) {
  const ls = (learnings || []).slice(-60);
  return ls.length ? ['Aprendizados escritos pelas mesas:', ...ls.map(l => `- ${AREA_NOME(l.area)}${l.name ? ` (${l.name})` : ''}: ${l.text}`)] : [];
}

function blocoLinhaDoTempo(timeline) {
  const ev = (timeline || []).filter(e => e && e.type !== 'erro').slice(-150);
  return ev.length ? ['Linha do tempo da partida (horário de Brasília):', ...ev.map(e => `- ${hora(e.at)} ${e.text}`)] : [];
}

const ORDEM_AREA = () => ['conhecimento', 'raiz', ...(NOMES ? Object.keys(NOMES).filter(k => k !== 'ceo') : C.AREA_KEYS), 'ceo'];
function blocoDocumentos(files, limiteTotal = 360000, limiteArquivo = 9000) {
  const docs = (files || []).filter(f => f && f.text && f.kind !== 'kit')
    .sort((a, b) => (ORDEM_AREA().indexOf(a.area) + 99) % 99 - (ORDEM_AREA().indexOf(b.area) + 99) % 99 || String(a.path).localeCompare(String(b.path)));
  const out = [`DOCUMENTOS DO COMPANY BRAIN (texto integral, ${docs.length} arquivo(s)):`];
  let total = 0; let cortados = 0;
  for (const f of docs) {
    const t = String(f.text).slice(0, limiteArquivo);
    if (total + t.length > limiteTotal) { cortados++; continue; }
    total += t.length;
    const marca = [AREA_NOME(f.area), f.kind, f.agente ? (f.sintetico ? 'dados sintéticos' : 'agente de IA') : null].filter(Boolean).join(' · ');
    out.push(`=== ${f.path} (${marca}) ===`, t, '');
  }
  if (cortados) out.push(`(${cortados} arquivo(s) não couberam no dossiê; os trechos relevantes vêm da busca abaixo.)`);
  return out;
}

// view: { empresa, momento, mesas, kpis, snapshots, orders, decisoesCeo, decisoesMesas, etapas, checks, learnings, timeline, files, inferencia }
function montarDossie(view) {
  NOMES = view.areasNomes || null;
  const partes = [
    `DOSSIÊ DO COMPANY BRAIN · ${view.empresa || 'AfroConnect'}`,
    view.momento ? `Momento da partida: ${view.momento}` : null,
    view.mesas && view.mesas.length ? `Quem opera cada mesa: ${view.mesas.join('; ')}` : null,
    '',
    ...(view.cenario ? blocoCenario(view.cenario) : [...blocoIndicadores(view.kpis), '', ...blocoFotos(view.snapshots), '', ...blocoPedidos(view.orders)]), '',
    ...blocoDecisoes(view), '',
    ...blocoEntregas(view), '',
    ...blocoAprendizados(view.learnings), '',
  ];
  const inf = view.inferencia;
  if (inf && (inf.resumo || (inf.kpi_overrides && inf.kpi_overrides.alertas_gerais && inf.kpi_overrides.alertas_gerais.length))) {
    partes.push('Leitura automática dos documentos (inferência de IA, sem sobrescrever registros):');
    if (inf.resumo) partes.push(`- ${inf.resumo}`);
    ((inf.kpi_overrides && inf.kpi_overrides.alertas_gerais) || []).forEach(a => partes.push(`- alerta: ${a}`));
    partes.push('');
  }
  partes.push(...blocoLinhaDoTempo(view.timeline), '', ...blocoDocumentos(view.files));
  return partes.filter(x => x !== null).join('\n').replace(/\n{3,}/g, '\n\n');
}

function limparHistorico(historico) {
  return (Array.isArray(historico) ? historico : []).slice(-4)
    .map(h => ({ pergunta: String((h && h.pergunta) || '').slice(0, 400).trim(), resposta: String((h && h.resposta) || '').slice(0, 2500).trim() }))
    .filter(h => h.pergunta && h.resposta);
}

// O dossiê vem primeiro (prefixo estável, aproveita o cache implícito do modelo); a pergunta vem por último.
function montarPedido({ pergunta, trechos, dossie, historico }) {
  const hist = limparHistorico(historico);
  return [
    dossie,
    '',
    hist.length ? ['CONVERSA ANTERIOR NESTA SESSÃO:', ...hist.map((h, i) => `(${i + 1}) Pergunta: ${h.pergunta}\nSua resposta: ${h.resposta}`), ''].join('\n') : '',
    'TRECHOS MAIS RELEVANTES PARA ESTA PERGUNTA (busca no Company Brain; cite como [n]):',
    (trechos || []).map(h => `[${h.n}] (${h.path})\n${h.text}`).join('\n\n') || '(a busca não encontrou trechos; use o dossiê)',
    '',
    `PERGUNTA: ${pergunta}`,
    '',
    'Responda seguindo as suas instruções: primeiro a resposta direta; depois a leitura dos dados e do comportamento das áreas, com as fontes; por fim, o que fazer agora.',
  ].join('\n');
}

async function responder({ pergunta, trechos, view, historico }) {
  const adminConfig = require('./adminConfig');
  const dossie = montarDossie(view);
  const pedido = montarPedido({ pergunta, trechos, dossie, historico });
  const sysPrompt = adminConfig.getPrompt('analista', view.vars) || INSTRUCAO_ANALISTA;
  const texto = await llm.ask(pedido, { perfil: 'analista', systemInstruction: sysPrompt });
  return { texto: String(texto || '').replace(/\s—\s/g, ', ').replace(/—/g, ','), tamanhoDossie: dossie.length };
}

module.exports = { INSTRUCAO_ANALISTA, montarDossie, montarPedido, limparHistorico, responder };

