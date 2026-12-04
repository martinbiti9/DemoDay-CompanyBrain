/* Gráficos no padrão do BITi9 Design System Core v1.0.
   Barras com trilho (destaque em primary, resto em neutros), linha com área, barra empilhada com legenda,
   progresso em tracinhos e tooltip escuro. As cores vêm dos tokens (classes em ds/tema.css). */
(function () {
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let seq = 0;

  // Tooltip escuro (Tooltip X-Small, Dark Mode On) com seta para baixo, centrado em x.
  function dica(x, yBase, texto, limites) {
    const w = Math.max(44, String(texto).length * 7 + 16), h = 24;
    const y = yBase - h - 8;
    const cx = limites ? Math.max(limites[0] + w / 2, Math.min(limites[1] - w / 2, x)) : x;
    const seta = x;
    x = cx;
    return `<g class="bch-dica"><rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="4"/><path d="M${seta - 4} ${y + h} L${seta} ${y + h + 4} L${seta + 4} ${y + h} Z"/><text x="${x}" y="${y + 16}" text-anchor="middle">${esc(texto)}</text></g>`;
  }
  // No celular o SVG é desenhado perto da largura real da tela; assim o texto do gráfico não encolhe.
  function largura(w) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
    return vw && vw < 640 ? Math.min(w, Math.max(300, vw - 64)) : w;
  }
  function ticksPara(min, max, n) {
    const passo = (max - min) / n; const out = [];
    for (let i = 0; i <= n; i++) out.push(min + passo * i);
    return out;
  }

  // Barras com trilho. itens: [{ rotulo, valor, destaque, alerta, dica }]
  function barras(o) {
    const itens = (o.itens || []).filter(x => x.valor !== null && x.valor !== undefined && Number.isFinite(x.valor));
    if (!itens.length) return o.vazio || '';
    const W = largura(o.largura || 560), H = o.altura || 270, padL = 44, padR = 16, padT = 44, padB = 30;
    const max = o.max || Math.max(...itens.map(x => x.valor), o.ref ? o.ref.valor : 0) * 1.15 || 1;
    const min = 0;
    const y = v => H - padB - ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * (H - padT - padB);
    const step = (W - padL - padR) / itens.length;
    const bw = Math.min(44, step * 0.56);
    const fmt = o.formato || (v => String(v));
    const fmtEixo = o.formatoEixo || fmt;
    const ticksBase = o.ticks || ticksPara(min, max, 3);
    const ticks = o.ref ? ticksBase.filter(t => Math.abs(y(t) - y(o.ref.valor)) > 24) : ticksBase;
    const eixo = ticks.map(t => `<text class="bch-eixo" x="${padL - 10}" y="${y(t) + 4}" text-anchor="end">${esc(fmtEixo(t))}</text>`).join('');
    const ref = o.ref ? `<line class="bch-ref" x1="${padL}" x2="${W - padR}" y1="${y(o.ref.valor)}" y2="${y(o.ref.valor)}"/>` : '';
    // O mínimo fica no eixo, em vermelho, para não disputar espaço com os valores das barras.
    const refTx = o.ref ? `<text class="bch-ref-tx" x="${padL - 10}" y="${y(o.ref.valor) + 4}" text-anchor="end">${esc(o.ref.rotuloEixo || fmtEixo(o.ref.valor))}</text>` : '';
    // Rótulos do eixo x: quando não cabem (celular), tira o prefixo comum, como "PED-", e mantém o número.
    const maiorRotulo = Math.max(...itens.map(it => String(it.rotulo).length));
    const prefixo = (() => { const r = itens.map(it => String(it.rotulo)); const m = r[0].match(/^[^\d]*-/); return m && r.every(x => x.startsWith(m[0])) ? m[0] : ''; })();
    const curto = prefixo && maiorRotulo * 6.6 > step - 6;
    const rotX = t => (curto ? String(t).slice(prefixo.length) : String(t));
    const dicas = [];
    const cols = itens.map((it, i) => {
      const cx = padL + step * i + step / 2; const x = cx - bw / 2;
      const yb = y(it.valor); const base = y(min); const topo = padT;
      const cls = it.alerta ? 'alerta' : it.destaque ? 'destaque' : '';
      if (it.destaque) dicas.push(dica(cx, yb, it.dica || fmt(it.valor), [4, W - 4]));
      const valor = it.destaque ? '' : `<text class="bch-valor" x="${cx}" y="${yb - 8}" text-anchor="middle">${esc(fmt(it.valor))}</text>`;
      return `<g class="bch-col ${cls}"><rect class="bch-trilho" x="${x}" y="${topo}" width="${bw}" height="${base - topo}" rx="12"/><rect class="bch-barra" x="${x}" y="${yb}" width="${bw}" height="${Math.max(0, base - yb)}" rx="12"/>${valor}<text class="bch-x${it.destaque || it.alerta ? ' forte' : ''}" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(rotX(it.rotulo))}</text></g>`;
    }).join('');
    return `<svg class="bch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || '')}">${eixo}${ref}${cols}${refTx}${dicas.join('')}</svg>`;
  }

  // Linha com área. pontos: [{ rotulo, valor }]
  function linha(o) {
    const pts = (o.pontos || []).filter(p => p.valor !== null && p.valor !== undefined && Number.isFinite(p.valor));
    if (pts.length < 2) return o.vazio || '';
    const W = largura(o.largura || 560), H = o.altura || 250, padL = 48, padR = 20, padT = 44, padB = 30;
    const min = o.min !== undefined ? o.min : Math.min(...pts.map(p => p.valor));
    const max = o.max !== undefined ? o.max : Math.max(...pts.map(p => p.valor));
    const x = i => padL + (pts.length === 1 ? 0 : (i / (pts.length - 1)) * (W - padL - padR));
    const y = v => H - padB - ((Math.max(min, Math.min(max, v)) - min) / (max - min || 1)) * (H - padT - padB);
    const fmt = o.formato || (v => String(v));
    const fmtEixo = o.formatoEixo || fmt;
    const ticks = o.ticks || ticksPara(min, max, 3);
    const id = `bchg${++seq}`;
    const grade = ticks.map(t => `<line class="bch-grade" x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}"/><text class="bch-eixo" x="${padL - 10}" y="${y(t) + 4}" text-anchor="end">${esc(fmtEixo(t))}</text>`).join('');
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.valor).toFixed(1)}`).join(' ');
    const area = `${d} L${x(pts.length - 1).toFixed(1)} ${y(min)} L${x(0).toFixed(1)} ${y(min)} Z`;
    const ref = o.ref ? `<line class="bch-ref" x1="${padL}" x2="${W - padR}" y1="${y(o.ref.valor)}" y2="${y(o.ref.valor)}"/><text class="bch-ref-tx halo" x="${padL + 6}" y="${y(o.ref.valor) + 16}" text-anchor="start">${esc(o.ref.rotulo || '')}</text>` : '';
    const ult = pts.length - 1;
    const marcas = pts.map((p, i) => i === ult
      ? `<circle class="bch-ponto-ult" cx="${x(i)}" cy="${y(p.valor)}" r="6"/>${dica(x(i), y(p.valor) - 4, fmt(p.valor), [4, W - 4])}`
      : `<circle class="bch-ponto" cx="${x(i)}" cy="${y(p.valor)}" r="4"/><text class="bch-valor" x="${x(i)}" y="${y(p.valor) - 10}" text-anchor="middle">${esc(fmt(p.valor))}</text>`).join('');
    const rotulos = pts.map((p, i) => `<text class="bch-x${i === ult ? ' forte' : ''}" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.rotulo)}</text>`).join('');
    return `<svg class="bch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || '')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="bch-area-0"/><stop offset="1" class="bch-area-1"/></linearGradient></defs>${grade}${ref}<path d="${area}" fill="url(#${id})"/><path class="bch-linha" d="${d}"/>${marcas}${rotulos}</svg>`;
  }

  // Barra empilhada com legenda (padrão "Gastos por categoria"). itens: [{ rotulo, valor, cor }]
  function empilhada(o) {
    const itens = (o.itens || []).filter(x => x.valor > 0);
    const total = itens.reduce((s, x) => s + x.valor, 0);
    if (!total) return o.vazio || '';
    const fmt = o.formato || (v => String(v));
    const pct = v => `${Math.round((v / total) * 100)}%`;
    return `<div class="bch-emp">
      <div class="bch-emp-barra" role="img" aria-label="${esc(o.aria || '')}">${itens.map(x => `<span style="flex:${x.valor};background:${x.cor}" title="${esc(x.rotulo)}: ${esc(fmt(x.valor))}"></span>`).join('')}</div>
      <ul class="bch-emp-lista">${itens.map(x => `<li><span class="bch-dot" style="background:${x.cor}"></span><span class="r">${esc(x.rotulo)}</span><span class="v">${esc(fmt(x.valor))}</span><span class="p">${pct(x.valor)}</span></li>`).join('')}</ul>
    </div>`;
  }

  // Progresso em tracinhos verticais (cards de KPI). fracao de 0 a 1.
  function tracinhos(fracao, o = {}) {
    if (fracao === null || fracao === undefined || !Number.isFinite(fracao)) return '';
    const n = o.n || 32; const on = Math.round(Math.max(0, Math.min(1, fracao)) * n);
    return `<div class="bch-tracos${o.classe ? ` ${o.classe}` : ''}" role="img" aria-label="${esc(o.aria || `${Math.round(fracao * 100)}%`)}">${Array.from({ length: n }, (_, i) => `<i${i < on ? ' class="on"' : ''}></i>`).join('')}</div>`;
  }

  // Legenda de gráfico (Chart Legends).
  function legenda(itens) {
    return `<div class="bch-legenda">${itens.map(x => `<span><span class="bch-dot" style="background:${x.cor}"></span>${esc(x.rotulo)}</span>`).join('')}</div>`;
  }

  window.Biti9Charts = { barras, linha, empilhada, tracinhos, legenda };
})();
