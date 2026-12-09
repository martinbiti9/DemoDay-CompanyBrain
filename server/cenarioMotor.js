// Motor dos cenários além da AfroConnect (Empresa integrada, Fábrica de software e Área em foco).
// Lê os registros de cada mesa pelas colunas do cenário, junta tudo pela chave do objeto de trabalho,
// recalcula os indicadores do Manual no estado atual (antes ou depois da virada), aplica as regras e
// confere o que as mesas gravaram contra o gabarito. Também gera os arquivos das mesas sintéticas e o
// plano dos agentes de IA, sempre a partir do gabarito, para que nenhum processo fique sem dono.
const S = require('./scenarios');
const { parseNumber } = require('./parser');

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const round4 = v => Math.round(v * 10000) / 10000;

// ---------------- Tipos de coluna ----------------
const cacheTipos = new WeakMap();
function tiposDe(sc) {
  if (cacheTipos.has(sc)) return cacheTipos.get(sc);
  const t = {};
  const regs = (sc.gabarito && sc.gabarito.registros) || [];
  const todas = new Set([...sc.mesas.flatMap(m => m.colunas || []), ...((sc.direcao && sc.direcao.colunas) || [])]);
  for (const c of todas) {
    if (sc.listas && Array.isArray(sc.listas[c])) { t[c] = 'lista'; continue; }
    const vals = regs.map(r => r.linha && r.linha[c]).filter(v => v !== undefined && v !== null && v !== '');
    if (vals.length && vals.every(v => typeof v === 'number')) {
      t[c] = vals.every(v => Math.abs(v) <= 1) && vals.some(v => !Number.isInteger(v)) ? 'fracao' : 'numero';
    } else t[c] = 'texto';
  }
  Object.keys(sc.mapa || {}).forEach(c => { if (t[c] === 'texto') t[c] = 'numero'; });
  cacheTipos.set(sc, t);
  return t;
}
// Colunas-chave do cenário e o prefixo de cada uma (HIS-001, REL-001, LEAD-001...).
function chavesDe(sc) {
  const o = sc.objeto || {};
  const out = {};
  if (o.chave) out[o.chave] = o.prefixo || null;
  if (o.agrupador && o.agrupador.chave) out[o.agrupador.chave] = o.agrupador.prefixo || null;
  if (o.converteEm && o.converteEm.chave) out[o.converteEm.chave] = o.converteEm.prefixo || null;
  (o.chavesAuxiliares || []).forEach(c => { if (!(c in out)) out[c] = null; });
  return out;
}
function normChave(v, prefixo) {
  const s = String(v || '').trim();
  if (!s) return null;
  if (!prefixo) return s.slice(0, 60);
  const m = s.match(new RegExp(`${prefixo}\\s*-?\\s*(\\d{1,4})`, 'i'));
  return m ? `${prefixo}-${m[1].padStart(3, '0')}` : null;
}
function canonLista(lista, raw) {
  const s = norm(raw);
  if (!s) return null;
  const exata = lista.find(v => norm(v) === s);
  if (exata) return exata;
  // "Liberar com condição" antes de "Liberar": testa os valores mais longos primeiro.
  const porTamanho = [...lista].sort((a, b) => norm(b).length - norm(a).length);
  return porTamanho.find(v => s.startsWith(norm(v)) || s.includes(norm(v))) || porTamanho.find(v => norm(v).startsWith(s)) || null;
}
function valorDe(tipo, raw, sc, col) {
  const s = String(raw === undefined || raw === null ? '' : raw).trim();
  if (!s || /^(-|—|–|\.\.\.|n\/?a|null|vazio)$/i.test(s)) return { vazio: true };
  if (tipo === 'lista') {
    const v = canonLista(sc.listas[col], s);
    return v ? { valor: v } : { erro: `valor fora da lista em ${col} ("${s}")` };
  }
  if (tipo === 'numero' || tipo === 'fracao') {
    if (/^(sim|não|nao)$/i.test(s)) return { valor: /^sim$/i.test(s) ? 1 : 0 };
    let n = parseNumber(s, col);
    if (n === null) return { erro: `valor inválido em ${col} ("${s}")` };
    if (tipo === 'fracao' && (/%/.test(s) || Math.abs(n) > 1)) n /= 100;
    return { valor: round4(n) };
  }
  return { valor: s.slice(0, 240) };
}

// ---------------- Leitura de um registro ----------------
function splitLinha(line, delim) {
  let l = line.trim();
  if (delim === '|') l = l.replace(/^\|/, '').replace(/\|$/, '');
  return l.split(delim).map(x => x.trim());
}
function delimDe(line) {
  const c = [[';', (line.match(/;/g) || []).length], ['|', (line.match(/\|/g) || []).length], ['\t', (line.match(/\t/g) || []).length]];
  const max = Math.max(...c.map(x => x[1]));
  return max >= 1 ? c.find(x => x[1] === max)[0] : null;
}
function lerRegistro(text, colunas, sc) {
  const out = { rows: [], errors: [], aprendizado: null };
  if (!text) return out;
  const tipos = tiposDe(sc); const chaves = chavesDe(sc);
  const permitidas = new Set(colunas);
  const porNorm = Object.fromEntries(colunas.map(c => [norm(c), c]));
  const lines = String(text).split(/\r?\n/);
  let header = null; let delim = null;
  for (const line of lines) {
    if (!header) {
      const d = delimDe(line); if (!d) continue;
      const cols = splitLinha(line, d).map(c => porNorm[norm(c)] || null);
      if (cols.filter(Boolean).length >= 2 && cols.some(c => c && c in chaves)) { header = cols; delim = d; }
      continue;
    }
    if (/^\s*```/.test(line)) { header = null; continue; }
    if (!line.trim()) { if (out.rows.length) header = null; continue; }
    if (/^\s*\|?\s*:?-{2,}/.test(line)) continue;
    const cells = splitLinha(line, delim);
    const row = {}; const erros = [];
    header.forEach((col, j) => {
      if (!col || !permitidas.has(col)) return;
      if (col in chaves) { const k = normChave(cells[j], chaves[col]); if (k) row[col] = k; return; }
      const r = valorDe(tipos[col] || 'texto', cells[j], sc, col);
      if (r.erro) erros.push(r.erro); else if (!r.vazio) row[col] = r.valor;
    });
    const chave = Object.keys(chaves).find(c => row[c]);
    if (!chave) continue;
    erros.forEach(e => out.errors.push(`${row[chave]}: ${e}`));
    out.rows.push(row);
  }
  const ap = String(text).match(/^\s*[*_]*aprendizado[*_]*\s*[:\-]\s*[*_]*\s*(.+)$/im);
  if (ap) out.aprendizado = ap[1].replace(/[*_]+$/, '').trim();
  return out;
}

// ---------------- Estado do jogo ----------------
// Número da rodada pelo nome do arquivo ("R2 - Registro Segurança.md" -> 2).
function rodadaDoNome(nome) { const m = String(nome || '').match(/^r(\d+)\b/i); return m ? Number(m[1]) : null; }
// Rodada mais avançada já iniciada, pelo índice da etapa (as rodadas extras não contam).
function rodadaAtual(sc, stages, stageIndex) {
  let n = 0;
  (stages || []).forEach((st, i) => {
    if (i > stageIndex) return;
    const idx = sc.rodadas.findIndex(r => r.id === st.id);
    if (idx >= 0) n = Math.max(n, idx + 1);
    if (['pitch', 'cockpit'].includes(st.id)) n = Math.max(n, sc.rodadas.length);
  });
  return n;
}
function estadoAtual(sc, nRodada) {
  let est = ((sc.gabarito && sc.gabarito.estados) || [])[0];
  let id = est ? est.id : 'antes';
  (sc.viradas || []).filter(v => v.rodada <= nRodada).sort((a, b) => a.rodada - b.rodada).forEach(v => { id = v.estado; });
  est = ((sc.gabarito && sc.gabarito.estados) || []).find(e => e.id === id) || est;
  return { id, nome: est ? est.nome : id };
}
const mesmoValor = (esp, reg) => {
  if (typeof esp === 'number') return typeof reg === 'number' && Math.abs(esp - reg) <= Math.max(0.0051, Math.abs(esp) * 0.01);
  return norm(esp) === norm(reg);
};

// Junta os registros lidos e calcula tudo o que o cockpit do cenário mostra.
function derivar(sc, mm, entradas, ctx = {}) {
  const tipos = tiposDe(sc); const chaves = chavesDe(sc);
  const registros = []; const erros = []; const aprendizados = [];
  for (const e of entradas) {
    const mesa = e.area === 'ceo' ? '_direcao' : e.area;
    const cols = e.area === 'ceo' ? mm.CEO_AREA.colunas : (mm.AREAS[e.area] && mm.AREAS[e.area].colunas);
    if (!cols) continue;
    const r = lerRegistro(e.text, cols, sc);
    const n = rodadaDoNome(e.name);
    registros.push({ mesa, area: e.area, n, rodada: n && sc.rodadas[n - 1] ? sc.rodadas[n - 1].id : null, file: e.path, name: e.name, seq: e.seq || 0, rows: r.rows });
    r.errors.forEach(x => erros.push({ file: e.path, area: e.area, erro: x }));
    if (r.aprendizado) aprendizados.push({ area: e.area, file: e.path, text: r.aprendizado });
  }
  registros.sort((a, b) => (a.n || 0) - (b.n || 0) || a.seq - b.seq);

  // Objetos de trabalho: a última informação de cada coluna, pela chave.
  const objetos = {};
  for (const reg of registros) {
    for (const row of reg.rows) {
      const ordemCols = Object.keys(row);
      const chaveCol = ordemCols.find(c => c in chaves);
      const k = row[chaveCol];
      const o = objetos[k] = objetos[k] || { chave: k, tipo: chaveCol, colunas: {} };
      for (const [c, v] of Object.entries(row)) {
        if (c === chaveCol) continue;
        o.colunas[c] = { valor: v, mesa: reg.mesa, rodada: reg.n, file: reg.file };
      }
    }
  }

  // Indicadores do Manual no estado atual e o que as mesas registraram nas colunas mapeadas.
  const nAtual = ctx.rodadaAtual || 0;
  const estado = estadoAtual(sc, nAtual);
  let vars = {};
  try { vars = S.calcular(sc, estado.id); } catch (e) { erros.push({ file: 'Manual', area: 'conhecimento', erro: e.message }); }
  const registradoPor = {};
  for (const [col, alvo] of Object.entries(sc.mapa || {})) {
    let ultimo = null;
    for (const reg of registros) for (const row of reg.rows) if (typeof row[col] === 'number') ultimo = { valor: row[col], mesa: reg.mesa, coluna: col, file: reg.file };
    if (ultimo && !registradoPor[alvo]) registradoPor[alvo] = ultimo;
    else if (ultimo) registradoPor[alvo] = ultimo;
  }
  const unidadeDe = id => { const ind = (sc.indicadores || []).find(i => i.id === id); if (ind) return ind.unidade; const r = (sc.regras || []).find(x => x.param === id); return r ? r.unidade : ''; };
  const indicadores = (sc.indicadores || []).map(ind => {
    const conta = vars[ind.id];
    const reg = registradoPor[ind.id] || null;
    return {
      id: ind.id, nome: ind.nome, unidade: ind.unidade, formula: ind.formula,
      conta: Number.isFinite(conta) ? round4(conta) : null,
      registrado: reg ? reg.valor : null, mesa: reg ? reg.mesa : null, coluna: reg ? reg.coluna : null,
      confere: reg && Number.isFinite(conta) ? mesmoValor(round4(conta), reg.valor) : null,
    };
  });
  // Parâmetros mapeados que não são indicadores (ex.: cobertura) também aparecem para conferência.
  for (const [alvo, reg] of Object.entries(registradoPor)) {
    if (indicadores.some(i => i.id === alvo)) continue;
    const conta = vars[alvo];
    const nomeParam = alvo.replace(/_/g, ' ');
    indicadores.push({ id: alvo, nome: nomeParam.charAt(0).toUpperCase() + nomeParam.slice(1), unidade: unidadeDe(alvo) || (tipos[reg.coluna] === 'fracao' ? '%' : ''), conta: Number.isFinite(conta) ? round4(conta) : null, registrado: reg.valor, mesa: reg.mesa, coluna: reg.coluna, confere: Number.isFinite(conta) ? mesmoValor(round4(conta), reg.valor) : null, parametro: true });
  }
  const regras = (sc.regras || []).filter(r => r.condicao).map(r => {
    let ok = null; try { ok = !!S.avaliar(r.condicao, vars); } catch { ok = null; }
    return { id: r.id, nome: r.nome, tipo: r.tipo, condicao: r.condicao, ok, valor: sc.parametros[r.param], unidade: r.unidade };
  });
  let decisaoRegras = null;
  try { decisaoRegras = S.decidir(sc, vars); } catch { decisaoRegras = null; }
  const esperado = (sc.gabarito && sc.gabarito.esperado && sc.gabarito.esperado[estado.id]) || {};
  const aceitas = [decisaoRegras && decisaoRegras.decisao, ...(esperado.alternativas || [])].filter(Boolean);

  // Decisão da direção: a última linha gravada na pasta da direção.
  let direcao = null;
  for (const reg of registros.filter(r => r.mesa === '_direcao')) {
    for (const row of reg.rows) if (row.decisao) direcao = { ...row, file: reg.file, rodada: reg.n };
  }
  if (direcao) direcao.conforme = aceitas.includes(direcao.decisao);

  // Conferência com o gabarito: rodada a rodada, mesa a mesa, só nas colunas que a mesa grava na rodada.
  const conferencia = [];
  let acertos = 0; let total = 0;
  sc.rodadas.forEach((r, idx) => {
    const n = idx + 1;
    if (n > Math.max(nAtual, 0)) return;
    for (const [mesa, cols] of Object.entries(r.grava || {})) {
      const esp = ((sc.gabarito && sc.gabarito.registros) || []).find(x => x.rodada === r.id && x.mesa === mesa);
      const meus = registros.filter(x => x.mesa === mesa && x.n === n);
      const linhas = meus.flatMap(x => x.rows);
      const chaveEsp = esp ? Object.keys(esp.linha).find(c => c in chaves) : null;
      const linha = chaveEsp ? linhas.find(l => l[chaveEsp] === esp.linha[chaveEsp]) || linhas[linhas.length - 1] : linhas[linhas.length - 1];
      const item = { rodada: r.id, n, nomeRodada: r.nome, mesa, colunas: cols.slice(), registrado: !!linha, acertos: 0, total: 0, divergencias: [], faltando: [], file: meus.length ? meus[meus.length - 1].file : null };
      for (const c of cols) {
        if (c in chaves) continue;
        const e = esp && esp.linha[c];
        if (e === undefined) continue;
        item.total += 1;
        const v = linha ? linha[c] : undefined;
        if (v === undefined) { item.faltando.push(c); continue; }
        const livre = tipos[c] === 'texto';
        if (livre || mesmoValor(e, v)) item.acertos += 1;
        else item.divergencias.push({ coluna: c, esperado: e, registrado: v });
      }
      item.status = !item.registrado ? 'faltando' : item.acertos === item.total ? 'ok' : 'parcial';
      acertos += item.acertos; total += item.total;
      conferencia.push(item);
    }
  });

  return {
    cenarioId: sc.id, objeto: sc.objeto, rodadaAtual: nAtual, estado,
    indicadores, regras, decisaoRegras, aceitas, direcao,
    objetos: Object.values(objetos).sort((a, b) => String(a.chave).localeCompare(String(b.chave))),
    conferencia, aderencia: total ? round4(acertos / total) : null, acertos, total,
    registros: registros.map(r => ({ mesa: r.mesa, area: r.area, n: r.n, file: r.file, linhas: r.rows.length })),
    erros: erros.slice(0, 30), aprendizados,
  };
}

// ---------------- Arquivos sintéticos e agentes ----------------
function celula(v, tipo) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number' && tipo === 'fracao') return `${round4(v * 100).toLocaleString('pt-BR')}%`;
  if (typeof v === 'number') return String(round4(v)).replace('.', ',');
  return String(v).replace(/[;\n]+/g, ',');
}
// Linha do gabarito da mesa na rodada, já no formato do registro (colunas da mesa, separadas por ;).
function linhaGabarito(sc, mm, rodadaId, mesa) {
  const esp = ((sc.gabarito && sc.gabarito.registros) || []).find(x => x.rodada === rodadaId && x.mesa === mesa);
  if (!esp) return null;
  const cols = mesa === '_direcao' ? mm.CEO_AREA.colunas : mm.AREAS[mesa].colunas;
  const tipos = tiposDe(sc);
  return { cols, linha: esp.linha, texto: cols.map(c => celula(esp.linha[c], tipos[c])).join(';') };
}
const cabecalho = (mm, a, titulo, motivo) => [`# ${titulo}`, `> Empresa: ${mm.empresa.nome} · Mesa ${a.n} (${a.nome}) · ${motivo}`, ''].join('\n');

function arquivosDaEtapa(room, mm, st, k, motivo) {
  const sc = mm.cenario; const a = mm.AREAS[k]; if (!a || !st) return [];
  const ins = mm.stageMesa(st, k, room.storage);
  const manual = `00_Conhecimento/${mm.manualArquivo}`;
  const ex = `${sc.objeto.prefixo}-001`;
  const out = [];
  const doc = (nome, titulo, corpo, ap) => out.push({ nome, texto: [cabecalho(mm, a, titulo, motivo), ...corpo, '', `aprendizado: ${ap}`, `fonte: ${manual}`].join('\n') + '\n' });
  if (st.extra) {
    (ins.salvar || []).forEach(s => {
      if (s.registro) {
        const g = linhaGabarito(sc, mm, sc.rodadas[sc.rodadas.length - 1].id, k);
        out.push({ nome: s.nome, texto: [cabecalho(mm, a, s.nome.replace(/\.md$/, ''), motivo), '```registro', a.colunas.join(';'), g ? g.texto : `${ex};`, '```', '', 'aprendizado: a situação nova foi registrada com a mesma chave', `fonte: ${manual}`].join('\n') + '\n' });
      } else doc(s.nome, `${st.extra.titulo} · ${a.nome}`, [`Situação: ${st.extra.geral || st.extra.titulo}.`, `Impacto para ${a.nome}: revisar o que já está no Company Brain sobre ${ex} antes de mudar qualquer compromisso.`], `a mesa respondeu à situação sem sair das regras do Manual (${mm.CODE})`);
    });
    return out;
  }
  const idxR = sc.rodadas.findIndex(r => r.id === st.id);
  if (idxR >= 0) {
    const r = sc.rodadas[idxR]; const n = idxR + 1;
    const grava = (r.grava || {})[k] || [];
    const lidas = (ins.ler || []).map(l => `${l.nome}`).join('; ');
    if (grava.length) {
      const g = linhaGabarito(sc, mm, r.id, k);
      out.push({ nome: `R${n} - Registro ${a.nome}.md`, texto: [`# Registro | ${a.nome} | R${n}`, `> ${mm.empresa.nome} · ${motivo}`, '', '```registro', a.colunas.join(';'), g ? g.texto : `${ex};`, '```', '', `aprendizado: ${a.nome} gravou ${grava.join(', ')} com a chave para as outras mesas acharem`, `fonte: ${[manual, lidas].filter(Boolean).join('; ')}`].join('\n') + '\n' });
    } else {
      doc(`R${n} - Evidência para ${mm.CEO_AREA.nome}.md`, `Evidência para ${mm.CEO_AREA.nome} · R${n}`, [`O que ${mm.CEO_AREA.nome} precisa ver sobre ${ex}: os registros das mesas desta rodada e as regras do Manual.`, lidas ? `Fontes lidas: ${lidas}.` : 'Fonte: o Manual.'], 'a evidência aponta a fonte de cada número');
    }
    return out;
  }
  (ins.salvar || []).forEach(s => {
    if (/check[\s_-]?in/i.test(s.nome)) doc(`00 - Check-in Mesa ${a.n}.md`, `Check-in Mesa ${a.n} · ${a.nome}`, [`IA usada: agente do jogo`, `Código do Manual: ${mm.CODE}`, `Papéis: operação automática da mesa ${a.nome}`], 'a IA provou que leu o Manual repetindo o código');
    else if (/prova/i.test(s.nome)) doc(s.nome, `Prova 1 · ${a.nome}`, [`Sem o Manual, a IA chuta. Com o Manual (${mm.CODE}), ela responde com as regras de ${a.nome} e com números verificáveis.`], `ancorar a IA no Manual (${mm.CODE}) troca palpite por regra`);
    else if (/mapa/i.test(s.nome)) doc(s.nome, `Mapa da área · ${a.nome}`, ['| # | O que a área precisa saber | Camada | Onde vive hoje |', '|---|---|---|---|', `| 1 | ${a.missao} | Conhecimento | ${mm.manualArquivo} |`, `| 2 | Registros com a chave ${ex} | Dado | pasta ${a.pasta} |`], `${a.nome} precisa da chave ${ex} para conversar com as outras mesas`);
    else if (/pitch/i.test(s.nome)) doc(s.nome, `Pitch · Mesa ${a.n} ${a.nome}`, [`O que a mesa gravou e quem usou: os registros R1 a R${sc.rodadas.length} da pasta ${a.pasta}.`], 'o registro com chave foi o que outra mesa conseguiu usar');
    else if (/notas/i.test(s.nome)) doc(s.nome, `Notas dos pitches · Mesa ${a.n}`, mm.AREA_KEYS.filter(x => x !== k).map(x => `- Mesa ${mm.AREAS[x].n} ${mm.AREAS[x].nome}: o que vocês gravaram que mais mudou a decisão?`), 'ouvir as outras mesas mostra onde a informação travou');
    else doc(s.nome, `${s.nome.replace(/\.md$/, '')} · ${a.nome}`, [`Próximo passo para ${a.nome}: manter os registros com chave e fonte no Company Brain.`], 'a fonte única continua depois do jogo');
  });
  return out;
}

// Plano do agente de IA: decide pela opção que o gabarito indica e salva os arquivos da etapa.
function planoAgente(room, mm, st, k, ins) {
  const sc = mm.cenario; const a = mm.AREAS[k];
  const arquivos = arquivosDaEtapa(room, mm, st, k, 'agente de IA (dados sintéticos)');
  const opcoes = (ins.decisao && ins.decisao.opcoes) || [];
  let opcao = opcoes[0] || ''; let texto = '';
  const idxR = sc.rodadas.findIndex(r => r.id === st.id);
  if (idxR >= 0) {
    const r = sc.rodadas[idxR];
    const g = linhaGabarito(sc, mm, r.id, k);
    const grava = (r.grava || {})[k] || [];
    const col = grava.find(c => sc.listas && Array.isArray(sc.listas[c]));
    if (g && col && g.linha[col] !== undefined) opcao = opcoes.find(o => o.replace(/^[A-H]\)\s*/, '') === String(g.linha[col])) || opcao;
    texto = g ? grava.map(c => `${c.replace(/_/g, ' ')}: ${celula(g.linha[c], tiposDe(sc)[c]) || '(vazio)'}`).join('; ') : `Evidência para ${mm.CEO_AREA.nome} sobre ${sc.objeto.prefixo}-001`;
  } else if (opcoes.length) {
    opcao = opcoes.find(o => /manual|regra/i.test(o)) || opcoes[opcoes.length - 1];
  } else texto = `A mesa ${a.nome} seguiu o Manual (${mm.CODE}) e gravou com a chave.`;
  if (!opcoes.length) opcao = '';
  return {
    analise: idxR >= 0 ? `Leu as fontes da rodada e conferiu as regras do Manual (${mm.CODE}) para ${sc.objeto.prefixo}-001.` : 'Leu a etapa e respondeu com o que estava no Company Brain.',
    decisao: { opcao, texto: texto || opcao, porque: `segue o Manual ${mm.CODE} e os registros das outras mesas` },
    arquivos,
  };
}

module.exports = { lerRegistro, derivar, rodadaAtual, estadoAtual, arquivosDaEtapa, planoAgente, tiposDe, chavesDe, linhaGabarito, rodadaDoNome };
