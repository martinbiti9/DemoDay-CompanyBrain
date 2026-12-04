/* Modo Demo Guiado em Tela Dividida: Mesa (com 4 bots de IA) + Cockpit Executivo ao vivo */
(() => {
  'use strict';

  const AREAS = ['com', 'ops', 'fin', 'cs'];
  const COR = { com: 'var(--com)', ops: 'var(--ops)', fin: 'var(--fin)', cs: 'var(--cs)', ceo: 'var(--ceo)', conhecimento: 'var(--tinta-2)', raiz: 'var(--tinta-2)' };
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = v => (v === null || v === undefined ? null : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }));
  const pct = v => (v === null || v === undefined ? null : (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%');
  const dec = v => (v === null || v === undefined ? null : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const areaNome = (data, k) => (k === 'ceo' ? 'Diretoria (CEO)' : k === 'conhecimento' ? 'Conhecimento' : k === 'raiz' ? 'Raiz' : (data && data.areas && data.areas[k] ? data.areas[k].nome : k));

  function formatRagAnswer(text) {
    const inline = s => esc(s)
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[(\d{1,2})\]/g, '<span class="rag-cite">[$1]</span>');
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inList = false;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) {
        if (inList) { out.push('</ul>'); inList = false; }
        continue;
      }
      const h = line.match(/^#{1,6}\s+(.*)$/);
      if (h) { if (inList) { out.push('</ul>'); inList = false; } out.push(`<p><strong>${inline(h[1])}</strong></p>`); continue; }
      const m = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
      if (m) {
        if (!inList) { out.push('<ul>'); inList = true; }
        out.push(`<li>${inline(m[1])}</li>`);
      } else {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(`<p>${inline(line)}</p>`);
      }
    }
    if (inList) out.push('</ul>');
    return out.join('');
  }

  function barChart(orders) {
    const data = (orders || []).filter(o => o.margem !== null && o.margem !== undefined);
    if (!data.length) return '<p class="small muted">O gráfico aparece a partir da Rodada 1, quando os bots publicam as propostas e custos.</p>';
    const W = 540, H = 200, pad = 32, max = Math.max(0.45, ...data.map(o => o.margem)) * 1.12;
    const bw = Math.min(48, (W - pad * 2) / data.length * 0.58);
    const step = (W - pad * 2) / data.length;
    const y = v => H - pad - (v / max) * (H - pad * 2);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Margem prevista por pedido">
      <line x1="${pad}" x2="${W - pad / 2}" y1="${y(0)}" y2="${y(0)}" stroke="#B9BDCC"/>
      <line x1="${pad}" x2="${W - pad / 2}" y1="${y(0.3)}" y2="${y(0.3)}" stroke="#C2410C" stroke-dasharray="5 4"/>
      <text x="${W - pad / 2}" y="${y(0.3) - 6}" text-anchor="end" font-size="11" fill="#C2410C">mínimo 30%</text>
      ${data.map((o, i) => {
        const x = pad + i * step + (step - bw) / 2;
        const yy = y(Math.max(0, o.margem));
        return `<rect x="${x}" y="${yy}" width="${bw}" height="${Math.max(2, y(0) - yy)}" rx="3" fill="${o.margem < 0.3 ? '#C2410C' : '#1D1A2B'}"/>
          <text x="${x + bw / 2}" y="${yy - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#1D1A2B">${(o.margem * 100).toFixed(1).replace('.', ',')}%</text>
          <text x="${x + bw / 2}" y="${H - pad + 15}" text-anchor="middle" font-size="10.5" fill="#565170">${esc(o.pedido)}</text>`;
      }).join('')}
    </svg>`;
  }

  function lineChart(snaps) {
    const pts = (snaps || []).map((s, i) => ({ i, v: s.kpis ? s.kpis.margemAncora : null, l: s.label })).filter(p => p.v !== null && p.v !== undefined);
    if (pts.length < 2) return '<p class="small muted">Avance até o Checkpoint CEO e a Rodada 2A para acompanhar a curva de margem do PED-001 (31,11% → 22,22% → 30,00%).</p>';
    const W = 540, H = 200, pad = 34;
    const n = Math.max(1, pts.length - 1);
    const x = idx => pad + (idx / n) * (W - pad * 2);
    const max = 0.42, min = 0.16;
    const y = v => H - pad - ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (H - pad * 2);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução da margem do PED-001">
      <line x1="${pad}" x2="${W - pad}" y1="${y(0.3)}" y2="${y(0.3)}" stroke="#C2410C" stroke-dasharray="5 4"/>
      <text x="${W - pad}" y="${y(0.3) - 6}" text-anchor="end" font-size="11" fill="#C2410C">mínimo 30%</text>
      <polyline fill="none" stroke="#F2A900" stroke-width="3.5" stroke-linejoin="round" points="${pts.map((p, idx) => `${x(idx)},${y(p.v)}`).join(' ')}"/>
      ${pts.map((p, idx) => `<circle cx="${x(idx)}" cy="${y(p.v)}" r="5.5" fill="${p.v < 0.3 ? '#C2410C' : '#1D1A2B'}"/>
        <text x="${x(idx)}" y="${y(p.v) - 10}" text-anchor="middle" font-size="11" font-weight="700" fill="#1D1A2B">${(p.v * 100).toFixed(2).replace('.', ',')}%</text>`).join('')}
    </svg>`;
  }

  function mount(root, brandHtml, userControlsHtml) {
    if (root.demo) return;

    let stepIndex = 0;
    let selectedArea = 'com';
    let rightTab = 'cockpit'; // cockpit | brain | graph | rag
    let mobilePane = 'mesa';
    let data = null;
    let prevKpis = null;
    let botRevealCount = 4;
    let autoPlay = false;
    let autoTimer = null;
    let revealTimer = null;
    let disposed = false;
    let ragState = { q: '', busy: false, res: null, err: null };
    let ragHist = []; // conversa da sessão: as próximas perguntas levam o contexto das anteriores

    const cache = new Map();

    function stopTimers() {
      clearInterval(revealTimer); revealTimer = null;
      clearTimeout(autoTimer); autoTimer = null;
    }

    function scheduleAutoPlay() {
      clearTimeout(autoTimer);
      if (!autoPlay || disposed || !data) return;
      if (stepIndex >= data.totalSteps - 1) {
        autoPlay = false;
        renderAll();
        return;
      }
      autoTimer = setTimeout(() => {
        if (autoPlay && !disposed) loadStep(stepIndex + 1, { autoFocus: true });
      }, 6500);
    }

    async function loadStep(idx, opts = {}) {
      stopTimers();
      const target = Math.max(0, idx);
      let next = cache.get(target);
      if (!next) {
        try {
          const r = await fetch(`/api/demo?step=${target}`);
          if (!r.ok) throw new Error('Falha ao carregar etapa');
          next = await r.json();
          cache.set(target, next);
        } catch (err) {
          root.innerHTML = `<div class="pagina"><div class="aviso">Não foi possível carregar o Modo Demo. <a href="#/">Voltar ao início</a></div></div>`;
          return;
        }
      }
      if (disposed) return;
      prevKpis = data ? data.kpis : null;
      stepIndex = next.stepIndex;
      data = next;
      if (opts.autoFocus !== false && next.focusArea) selectedArea = next.focusArea;
      if (next.stage.id === 'cockpit' && opts.autoFocus !== false && rightTab === 'cockpit') {
        // mantém no cockpit ou deixa usuário ir para RAG facilmente
      }
      ragState.res = null;
      ragState.err = null;

      // Revelação sequencial rápida dos 4 bots na etapa
      botRevealCount = 1;
      renderAll();
      const totalBots = (next.botActions || []).length;
      if (totalBots > 1) {
        revealTimer = setInterval(() => {
          if (disposed) { clearInterval(revealTimer); return; }
          botRevealCount++;
          renderMesa();
          if (botRevealCount >= totalBots) {
            clearInterval(revealTimer);
            revealTimer = null;
            scheduleAutoPlay();
          }
        }, 360);
      } else {
        scheduleAutoPlay();
      }
    }

    root.innerHTML = `<div class="demo-page">
      <header class="demo-topbar">
        ${brandHtml}
        <nav class="demo-topbar-nav" aria-label="Navegação principal">
          <a href="#/">Início</a>
          <a href="#/criar">Criar sala</a>
          <a href="/live">Live Mode</a>
        </nav>
        <div class="demo-topbar-actions">
          ${userControlsHtml || ''}
          <a class="btn mini" href="#/">Voltar ao jogo</a>
        </div>
      </header>
      <section class="demo-stagebar" id="demo-stagebar"></section>
      <div>
        <div class="demo-mobile-switch" id="demo-mobile-switch">
          <button type="button" data-mpane="mesa" class="ativa">Mesa e Bots de IA</button>
          <button type="button" data-mpane="cockpit">Cockpit Executivo</button>
        </div>
        <main class="demo-split" id="demo-split" data-mobile-pane="mesa">
          <section class="demo-pane demo-pane-mesa" id="demo-pane-mesa" aria-label="Visão da Mesa"></section>
          <section class="demo-pane demo-pane-cockpit" id="demo-pane-cockpit" aria-label="Visão do Cockpit Executivo"></section>
        </main>
      </div>
    </div>`;

    const stagebarEl = root.querySelector('#demo-stagebar');
    const splitEl = root.querySelector('#demo-split');
    const mesaEl = root.querySelector('#demo-pane-mesa');
    const cockpitEl = root.querySelector('#demo-pane-cockpit');
    const mobileSwitchEl = root.querySelector('#demo-mobile-switch');

    function renderStageBar() {
      if (!data) return;
      const st = data.stage;
      const isLast = stepIndex >= data.totalSteps - 1;
      stagebarEl.innerHTML = `
        <div class="demo-stagebar-top">
          <div class="demo-stage-heading">
            <div class="demo-stage-meta">Modo Demo Guiado · Etapa ${stepIndex + 1} de ${data.totalSteps} · ${esc(st.rodada)} · ${esc(st.fase)}</div>
            <h1>${esc(st.titulo)}</h1>
          </div>
          <div class="demo-controls">
            <button type="button" class="btn mini fantasma" data-demo-act="reset" ${stepIndex === 0 && !autoPlay ? 'disabled' : ''}>Reiniciar</button>
            <button type="button" class="btn mini" data-demo-act="prev" ${stepIndex === 0 ? 'disabled' : ''}>Etapa anterior</button>
            <button type="button" class="btn mini" data-demo-act="autoplay">${autoPlay ? 'Pausar automático' : 'Reproduzir automático'}</button>
            <button type="button" class="btn primario" data-demo-act="next" ${isLast ? 'disabled' : ''}>${isLast ? 'Demo concluída' : 'Próxima etapa'}</button>
          </div>
        </div>
        <div class="demo-steps-rail" role="tablist" aria-label="Etapas da partida">
          ${data.stages.map((s, i) => `
            <button type="button" role="tab" aria-selected="${i === stepIndex}" class="demo-step-btn ${i < stepIndex ? 'done' : i === stepIndex ? 'active' : ''}" data-demo-jump="${i}">
              <span class="num">${String(i + 1).padStart(2, '0')} · ${esc(s.rodada)}</span>
              <span class="lbl">${esc(s.titulo)}</span>
            </button>`).join('')}
        </div>
        <div class="demo-guide-bar">
          <p><strong>O que observar agora:</strong> ${esc(data.guide)}</p>
          <span class="demo-guide-concept">Conceito: ${esc(st.conceito.nome)}</span>
        </div>`;
    }

    function renderMesa() {
      if (!data) return;
      const area = data.areas[selectedArea];
      const cartasArea = (data.mesaCartas && data.mesaCartas[selectedArea]) || [];
      const outrasCartas = AREAS.filter(k => k !== selectedArea && data.mesaCartas && data.mesaCartas[k] && data.mesaCartas[k].length);
      const checks = (data.checks && data.checks[selectedArea]) || [];
      const bots = data.botActions || [];
      const areaNewFiles = (data.newFiles || []).filter(f => f.area === selectedArea && f.kind !== 'carta');
      const prova = data.prova1Comparison;

      mesaEl.innerHTML = `
        <div class="demo-pane-head">
          <div>
            <h2>Visão da Mesa · ${esc(area.nome)}</h2>
            <div class="demo-pane-meta">IA simulada: ${esc(area.ia)} · Pasta ${esc(area.pasta)}</div>
          </div>
          <span class="demo-pane-meta">${checks.length ? `${checks.filter(c => c.ok).length} de ${checks.length} entregas na etapa` : 'Etapa de alinhamento'}</span>
        </div>
        <div class="demo-pane-body">
          <div class="demo-area-tabs" role="tablist" aria-label="Escolher mesa">
            ${AREAS.map(k => {
              const a = data.areas[k];
              return `<button type="button" role="tab" aria-selected="${k === selectedArea}" class="demo-area-tab ${k === selectedArea ? 'ativa' : ''} ${k === data.focusArea ? 'destaque' : ''}" style="--c:${COR[k]}" data-demo-area="${k}">
                <strong>${esc(a.nome)}</strong>
                <span>${esc(a.ia)}</span>
              </button>`;
            }).join('')}
          </div>

          ${cartasArea.map(c => `
            <article class="demo-carta">
              <div class="demo-carta-top">
                <h3>Carta ${esc(c.id)}: ${esc(c.titulo)}</h3>
                <span class="small muted">Caixa de entrada · ${esc(area.nome)}</span>
              </div>
              <pre>${esc(c.texto)}</pre>
            </article>`).join('')}

          ${!cartasArea.length && outrasCartas.length ? `
            <div class="demo-box" style="background:#FAFBFD">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap">
                <span class="small">Nesta etapa, a carta chegou para <strong>${outrasCartas.map(k => esc(data.areas[k].nome)).join(', ')}</strong>.</span>
                <button type="button" class="btn mini" data-demo-area="${outrasCartas[0]}">Ir para ${esc(data.areas[outrasCartas[0]].nome)}</button>
              </div>
            </div>` : ''}

          ${prova ? `
            <div class="demo-box">
              <h3>Comparação ao vivo · Prova 1</h3>
              <p class="small muted" style="margin:0">Pergunta feita às duas conversas: "${esc(prova.pergunta)}"</p>
              <div class="demo-prova1">
                <div class="demo-prova-col ruim">
                  <h4>${esc(prova.semContexto.titulo)}</h4>
                  <p>${esc(prova.semContexto.resposta)}</p>
                  <div class="demo-prova-nota">Risco: ${esc(prova.semContexto.problema)}</div>
                </div>
                <div class="demo-prova-col bom">
                  <h4>${esc(prova.comContexto.titulo)}</h4>
                  <p>${esc(prova.comContexto.resposta)}</p>
                  <div class="demo-prova-nota">Grounding: ${esc(prova.comContexto.acerto)}</div>
                </div>
              </div>
            </div>` : ''}

          <div class="demo-box">
            <h3>Ações dos 4 Bots de IA nesta etapa</h3>
            <div class="demo-bots-list">
              ${bots.map((b, i) => {
                const visible = i < botRevealCount;
                return `<div class="demo-bot-item ${b.area === selectedArea ? 'selecionada' : ''} ${visible ? '' : 'pendente'}" style="--c:${COR[b.area]}">
                  <div class="demo-bot-head">
                    <span class="demo-bot-name">${esc(b.bot)}</span>
                    <span class="demo-bot-status">${visible ? esc(b.status) : 'Processando no Company Brain…'}</span>
                  </div>
                  <p class="demo-bot-msg">${esc(b.message)}</p>
                </div>`;
              }).join('')}
            </div>
          </div>

          ${areaNewFiles.length ? `
            <div class="demo-box">
              <h3>Arquivos publicados por ${esc(area.nome)} agora</h3>
              ${areaNewFiles.map((f, idx) => `
                <details class="demo-file-details" ${idx === areaNewFiles.length - 1 ? 'open' : ''}>
                  <summary><span>${esc(f.name)}</span><span class="small muted">${esc(f.kind)}</span></summary>
                  <pre>${esc(f.text)}</pre>
                </details>`).join('')}
            </div>` : ''}

          ${checks.length ? `
            <div class="demo-box">
              <h3>Entregas esperadas da Mesa ${esc(area.nome)}</h3>
              <ul class="checks">${checks.map(c => `<li class="${c.ok ? 'ok' : ''}"><span>${esc(c.nome)}</span><span class="small" style="font-weight:650;color:${c.ok ? 'var(--ok)' : 'var(--tinta-2)'}">${c.ok ? 'Publicado' : 'Aguardando'}</span></li>`).join('')}</ul>
            </div>` : ''}

          <div class="demo-conceito-strip">
            <strong>Aprendizado da etapa: ${esc(data.stage.conceito.nome)}</strong>
            <p>${esc(data.stage.conceito.texto)}</p>
          </div>
        </div>`;
    }

    function kpiChanged(key) {
      if (!prevKpis || !data || !data.kpis) return false;
      return prevKpis[key] !== data.kpis[key];
    }

    function renderCockpit() {
      if (!data) return;
      const k = data.kpis || {};
      const orders = data.orders || [];
      const alerts = orders.filter(o => o.alertas && o.alertas.length);
      const businessCount = data.files.filter(f => !['kit', 'carta'].includes(f.kind)).length;

      let tabBody = '';
      if (rightTab === 'cockpit') {
        const margemAncoraBaixa = k.margemAncora !== null && k.margemAncora !== undefined && k.margemAncora < 0.3;
        tabBody = `
          ${alerts.length ? `<div class="aviso" role="status"><strong>Alertas ativos no Cockpit (${alerts.length}):</strong><br>${alerts.map(o => `<strong>${esc(o.pedido)}</strong>: ${esc(o.alertas.join(' · '))}`).join('<br>')}</div>` : ''}

          <div class="demo-kpis">
            <div class="demo-kpi destaque ${kpiChanged('margemAncora') ? 'changed' : ''}">
              <div class="l">Margem PED-001</div>
              <div class="v">${pct(k.margemAncora) || 'sem dados'}</div>
              <div class="b">${margemAncoraBaixa ? 'Abaixo do mínimo (30%)' : k.margemAncora !== null && k.margemAncora !== undefined ? 'Dentro da meta (≥ 30%)' : 'Aguardando R1'}</div>
            </div>
            <div class="demo-kpi ${kpiChanged('carteira') ? 'changed' : ''}">
              <div class="l">Carteira aprovada</div>
              <div class="v">${brl(k.carteira) || 'sem dados'}</div>
              <div class="b">${k.carteiraN || 0} pedido(s) aceito(s)</div>
            </div>
            <div class="demo-kpi ${kpiChanged('resultado') ? 'changed' : ''}">
              <div class="l">Resultado realizado</div>
              <div class="v">${brl(k.resultado) || 'sem dados'}</div>
              <div class="b">${k.margemRealizada !== null && k.margemRealizada !== undefined ? `Margem real ${pct(k.margemRealizada)}` : 'Receita − custo real'}</div>
            </div>
            <div class="demo-kpi ${kpiChanged('caixa') ? 'changed' : ''}">
              <div class="l">Caixa líquido</div>
              <div class="v">${brl(k.caixa) || 'sem dados'}</div>
              <div class="b">Recebido menos pago</div>
            </div>
            <div class="demo-kpi ${kpiChanged('pipeline') ? 'changed' : ''}">
              <div class="l">Propostas em aberto</div>
              <div class="v">${brl(k.pipeline) || 'sem dados'}</div>
              <div class="b">${k.pipelineN || 0} pedido(s)</div>
            </div>
            <div class="demo-kpi ${kpiChanged('receitaRealizada') ? 'changed' : ''}">
              <div class="l">Receita realizada</div>
              <div class="v">${brl(k.receitaRealizada) || 'sem dados'}</div>
              <div class="b">${k.entreguesN || 0} entregue(s)</div>
            </div>
            <div class="demo-kpi ${kpiChanged('pontualidade') ? 'changed' : ''}">
              <div class="l">Pontualidade</div>
              <div class="v">${pct(k.pontualidade) || 'sem dados'}</div>
              <div class="b">${k.pontualidadeBase ? `${k.pontualidadeBase} no prazo` : 'Entregas R3'}</div>
            </div>
            <div class="demo-kpi ${alerts.length ? 'alerta' : ''} ${kpiChanged('alertas') ? 'changed' : ''}">
              <div class="l">Satisfação / Alertas</div>
              <div class="v">${k.satisfacao !== null && k.satisfacao !== undefined ? `${dec(k.satisfacao)} / 5` : `${k.alertas || 0} alerta(s)`}</div>
              <div class="b">${k.satisfacaoN ? `Amostra: ${k.satisfacaoN} nota(s)` : alerts.length ? 'Revisão exigida' : 'Operação sob controle'}</div>
            </div>
          </div>

          <div class="demo-charts-grid">
            <div class="demo-box"><h3>Margem prevista por pedido</h3>${barChart(orders)}</div>
            <div class="demo-box"><h3>Curva de margem do PED-001</h3>${lineChart(data.snapshots)}</div>
          </div>

          <div class="demo-box">
            <h3>Pedidos vigentes no Company Brain</h3>
            <div class="tabela-rolagem">
              <table class="tabela">
                <thead><tr><th>Pedido</th><th>Cliente</th><th>Status</th><th>CEO</th><th class="n">Receita</th><th class="n">Margem</th><th class="n">Nota</th></tr></thead>
                <tbody>
                  ${orders.map(o => `<tr>
                    <td><strong>${esc(o.pedido)}</strong></td>
                    <td>${esc(o.cliente || '')}</td>
                    <td>${esc(o.status || '')}</td>
                    <td>${esc(o.decisao || '—')}</td>
                    <td class="n">${brl(o.receita) || '—'}</td>
                    <td class="n" style="font-weight:700;color:${o.margem !== null && o.margem < 0.3 ? 'var(--alerta)' : 'inherit'}">${pct(o.margem) || '—'}</td>
                    <td class="n">${o.nota || '—'}</td>
                  </tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhum pedido registrado ainda. Avance para a Rodada 1 para ver os 4 bots publicando PED-001 a PED-006.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>

          ${data.learnings.length ? `
            <div class="demo-box">
              <h3>Aprendizados capturados das mesas (${data.learnings.length})</h3>
              <div>${data.learnings.slice(-4).map(l => `<p class="voz" style="--c:${COR[l.area]}"><strong>${esc(areaNome(data, l.area))}:</strong> ${esc(l.text)}</p>`).join('')}</div>
            </div>` : ''}
        `;
      } else if (rightTab === 'brain') {
        const groups = ['conhecimento', ...AREAS, 'ceo'];
        tabBody = `<div class="demo-box">
          <h3>Fonte única de conhecimento (${data.files.length} arquivos acumulados até esta etapa)</h3>
          <p class="small muted" style="margin:0">Clique em qualquer arquivo publicado pelos bots para ler o conteúdo exato e o bloco estruturado.</p>
          ${groups.map(g => {
            const fs = data.files.filter(f => f.area === g);
            if (!fs.length) return '';
            return `<div class="demo-files-group">
              <h4>${esc(areaNome(data, g))} (${fs.length})</h4>
              ${fs.map(f => `<details class="demo-file-details"><summary><span>${esc(f.name)}</span><span class="small muted">${esc(f.kind)}</span></summary><pre>${esc(f.text)}</pre></details>`).join('')}
            </div>`;
          }).join('')}
        </div>`;
      } else if (rightTab === 'graph') {
        tabBody = `<div class="demo-box">
          <h3>Grafo de rastreabilidade do Company Brain</h3>
          <p class="small muted" style="margin:0">Explore como cada arquivo publicado pelos bots se conecta às áreas e aos pedidos.</p>
          <div id="demo-graph-root"></div>
        </div>`;
      } else if (rightTab === 'rag') {
        const r = ragState.res;
        tabBody = `<div class="demo-box">
          <h3>Pergunte ao Company Brain (RAG + IA Gemini)</h3>
          <p class="small muted" style="margin:0">A IA Gemini responde em tempo real com base nos ${data.files.length} documento(s) publicados até a etapa "${esc(data.stage.titulo)}", citando as fontes exatas.</p>
          <form class="demo-rag-form" id="demo-rag-form">
            <input id="demo-rag-input" type="search" maxlength="300" placeholder="Ex.: Por que a margem do PED-001 caiu?" value="${esc(ragState.q)}" ${ragState.busy ? 'disabled' : ''}>
            <button type="submit" class="btn primario" ${ragState.busy ? 'disabled' : ''}>${ragState.busy ? 'Consultando Gemini…' : 'Perguntar ao Brain'}</button>
          </form>
          <div class="demo-rag-sugest">
            ${(data.perguntas || []).map(q => `<button type="button" class="btn mini fantasma" data-demo-ragq="${esc(q)}" ${ragState.busy ? 'disabled' : ''}>${esc(q)}</button>`).join('')}
          </div>
          ${ragState.busy ? `<div class="rag-loading" role="status"><span class="rag-spinner" aria-hidden="true"></span><span>Buscando evidências no Company Brain e gerando resposta com Gemini…</span></div>` : ''}
          ${ragState.err ? `<div class="aviso" role="alert">${esc(ragState.err)}</div>` : ''}
          ${r ? `
            ${r.answer ? `
              <article class="rag-answer" aria-label="Resposta da IA Gemini">
                <div class="rag-answer-head">
                  <div>
                    <strong>Resposta do Company Brain</strong>
                    <span class="rag-answer-model">${esc(r.model || 'Gemini')}</span>
                  </div>
                  <button type="button" class="btn mini fantasma" data-demo-copy-answer>Copiar resposta</button>
                </div>
                <div class="rag-answer-body">${formatRagAnswer(r.answer)}</div>
              </article>` : ''}
            ${r.error ? `<div class="aviso" role="alert">${esc(r.error)}</div>` : ''}
            <p class="small muted" style="margin:0">${r.docs} documento(s) indexados em ${r.chunks} trecho(s) · ${r.hits.length} evidência(s) recuperada(s).</p>
            ${r.hits.length ? r.hits.map(h => `
              <div class="rag-trecho">
                <div class="src">[${h.n}] ${esc(h.path)} · relevância ${String(h.score).replace('.', ',')}</div>
                <div class="small">${esc(h.text)}</div>
              </div>`).join('') : '<p class="small muted">Nenhum trecho relevante encontrado até esta etapa. Avance mais etapas para acumular evidências.</p>'}
            <details class="demo-file-details"><summary><span>Prompt aumentado (para usar em outra IA)</span><span class="small muted">ver</span></summary><pre>${esc(r.prompt)}</pre></details>
          ` : ''}
        </div>`;
      }

      cockpitEl.innerHTML = `
        <div class="demo-pane-head">
          <div>
            <h2>Cockpit Executivo</h2>
            <div class="demo-pane-meta">${businessCount} arquivo(s) na fonte única · ${data.snapshots.length} foto(s) de evolução</div>
          </div>
          <div class="demo-right-tabs" role="tablist" aria-label="Visões do Cockpit">
            <button type="button" role="tab" aria-selected="${rightTab === 'cockpit'}" class="${rightTab === 'cockpit' ? 'ativa' : ''}" data-demo-rtab="cockpit">Cockpit</button>
            <button type="button" role="tab" aria-selected="${rightTab === 'brain'}" class="${rightTab === 'brain' ? 'ativa' : ''}" data-demo-rtab="brain">Arquivos (${data.files.length})</button>
            <button type="button" role="tab" aria-selected="${rightTab === 'graph'}" class="${rightTab === 'graph' ? 'ativa' : ''}" data-demo-rtab="graph">Grafo</button>
            <button type="button" role="tab" aria-selected="${rightTab === 'rag'}" class="${rightTab === 'rag' ? 'ativa' : ''}" data-demo-rtab="rag">Pergunte ao Brain</button>
          </div>
        </div>
        <div class="demo-pane-body">${tabBody}</div>`;

      if (rightTab === 'graph' && window.CompanyBrainGraph) {
        const gEl = cockpitEl.querySelector('#demo-graph-root');
        if (gEl) window.CompanyBrainGraph.mount(gEl, data);
      }
      const ragForm = cockpitEl.querySelector('#demo-rag-form');
      if (ragForm) {
        const inp = cockpitEl.querySelector('#demo-rag-input');
        if (inp) inp.addEventListener('input', () => { ragState.q = inp.value; });
        ragForm.addEventListener('submit', e => {
          e.preventDefault();
          runRag(inp ? inp.value : ragState.q);
        });
      }
    }

    async function runRag(query) {
      const q = String(query || '').trim();
      if (!q || ragState.busy) return;
      ragState = { q, busy: true, res: null, err: null };
      rightTab = 'rag';
      renderCockpit();
      try {
        const r = await fetch('/api/demo/rag', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ step: stepIndex, q, historico: ragHist.slice(-3) }),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.erro || 'Falha na consulta ao Company Brain');
        ragState = { q, busy: false, res: j, err: null };
        if (j.answer) ragHist = [...ragHist, { pergunta: q, resposta: j.answer }].slice(-4);
      } catch (err) {
        ragState = { q, busy: false, res: null, err: err.message || 'Erro ao consultar o Company Brain' };
      }
      if (!disposed) renderCockpit();
    }

    function renderAll() {
      renderStageBar();
      renderMesa();
      renderCockpit();
    }

    const onClick = (e) => {
      const btn = e.target.closest('[data-demo-act],[data-demo-jump],[data-demo-area],[data-demo-rtab],[data-mpane],[data-demo-ragq],[data-demo-copy-answer]');
      if (!btn) return;
      if (btn.hasAttribute('data-demo-copy-answer')) {
        if (ragState.res && ragState.res.answer && navigator.clipboard) {
          navigator.clipboard.writeText(ragState.res.answer).then(() => {
            btn.textContent = 'Copiado!';
            setTimeout(() => { if (!disposed) btn.textContent = 'Copiar resposta'; }, 1600);
          }).catch(() => {});
        }
        return;
      }
      if (btn.dataset.demoJump !== undefined) {
        autoPlay = false;
        loadStep(Number(btn.dataset.demoJump), { autoFocus: true });
        return;
      }
      if (btn.dataset.demoArea) {
        selectedArea = btn.dataset.demoArea;
        renderMesa();
        return;
      }
      if (btn.dataset.demoRtab) {
        rightTab = btn.dataset.demoRtab;
        renderCockpit();
        return;
      }
      if (btn.dataset.mpane) {
        mobilePane = btn.dataset.mpane;
        splitEl.dataset.mobilePane = mobilePane;
        mobileSwitchEl.querySelectorAll('button').forEach(b => b.classList.toggle('ativa', b.dataset.mpane === mobilePane));
        return;
      }
      if (btn.dataset.demoRagq) {
        runRag(btn.dataset.demoRagq);
        return;
      }
      const act = btn.dataset.demoAct;
      if (act === 'prev' && stepIndex > 0) { autoPlay = false; loadStep(stepIndex - 1, { autoFocus: true }); }
      else if (act === 'next' && data && stepIndex < data.totalSteps - 1) { autoPlay = false; loadStep(stepIndex + 1, { autoFocus: true }); }
      else if (act === 'reset') { autoPlay = false; rightTab = 'cockpit'; loadStep(0, { autoFocus: true }); }
      else if (act === 'autoplay') {
        autoPlay = !autoPlay;
        if (autoPlay && data && stepIndex >= data.totalSteps - 1) loadStep(0, { autoFocus: true });
        else { renderStageBar(); scheduleAutoPlay(); }
      }
    };

    root.addEventListener('click', onClick);
    root.demo = {
      dispose() {
        disposed = true;
        stopTimers();
        root.removeEventListener('click', onClick);
        delete root.demo;
      },
    };

    loadStep(0, { autoFocus: true });
  }

  window.CompanyBrainDemo = { mount };
})();
