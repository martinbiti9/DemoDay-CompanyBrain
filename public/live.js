(() => {
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  const metrics = [
    ['receitaRealizada', 'Receita realizada', '#ffc46b', v => money.format(v)],
    ['caixa', 'Caixa líquido', '#b997ff', v => money.format(v)],
    ['pontualidade', 'Entregas no prazo', '#56dfd2', v => percent.format(v)],
    ['satisfacao', 'Satisfação dos clientes', '#81abff', v => decimal.format(v) + ' / 10'],
  ];
  const zones = [['com', 'Comercial'], ['ops', 'Operações'], ['ceo', 'Diretoria'], ['cs', 'Pós-Vendas'], ['fin', 'Financeiro']];
  function mount(root, brand) {
    if (root.live) return;
    let rate = 1;
    let simulated = 0;
    let since = 0;
    let running = false;
    let maxDay = 360;
    let requested = -1;
    let state;
    let request;
    let lookup;
    let scene;
    let selectedArea = '';
    let stopped = false;

    root.className = 'live';
    root.innerHTML = `
      <header class="topo live-top">${brand}<div class="linha-acoes"><span class="live-tag">Dados sintéticos</span><a class="btn mini" href="/">Voltar ao jogo</a></div></header>
      <div class="live-shell">
        <div class="live-intro"><div><div class="live-eyebrow">AfroConnect <span> / </span> Operação simulada</div><h1>Live Mode</h1>
        <p>Acompanhe o fluxo dos pedidos e como cada registro atualiza o Company Brain.</p></div>
        <div class="live-controls"><label for="live-speed">Velocidade</label><select id="live-speed"><option value="1">1× · mês por minuto</option><option value="2">2× · semestre por minuto</option></select>
        <button type="button" class="btn primario" data-live-play>Iniciar</button><button type="button" class="btn live-quiet" data-live-reset disabled>Reiniciar</button></div></div>
        <div class="live-status"><span class="live-light"></span><strong data-live-status>Em espera</strong><span data-live-date>Dia 0</span><span class="live-status-right" data-live-count>0 registros no Brain</span></div>
        <div class="live-display">
          <section class="live-stage" aria-labelledby="live-stage-title"><div class="live-stage-heading"><h2 id="live-stage-title">Gêmeo digital</h2>
          <div class="live-orbit" hidden><button class="btn mini live-quiet" type="button" data-rotate="-0.36" aria-label="Girar câmera à esquerda">↶</button><button class="btn mini live-quiet" type="button" data-rotate="0.36" aria-label="Girar câmera à direita">↷</button></div></div>
          <div class="live-scene" aria-label="Campus 3D da AfroConnect">
            ${zones.map(([id, name]) => `<button type="button" class="scene-label" data-site="${id}" aria-pressed="false" style="--site:${CompanyBrainGraph.colors[id]}">${name}</button>`).join('')}
          </div><div class="live-stage-note small" data-scene-note>Selecione um departamento para acompanhar sua atividade.</div></section>
          <section class="live-feed" aria-labelledby="live-feed-title"><div class="live-feed-heading"><div><div class="live-eyebrow">Fluxo operacional</div><h2 id="live-feed-title">Eventos recentes</h2></div><button class="btn mini live-quiet" data-clear-area hidden>Ver todos</button></div>
            <ol data-live-feed><li class="live-empty">Inicie a simulação para registrar as primeiras propostas.</li></ol>
          </section>
        </div>
        <section class="live-kpis" aria-label="Indicadores de desempenho">${metrics.map(([key, name, color]) => `<article class="live-kpi" style="--metric:${color}"><h2>${name}</h2><strong data-value="${key}">—</strong><canvas data-chart="${key}" role="img" aria-label="Evolução de ${name.toLowerCase()}"></canvas></article>`).join('')}</section>
        <section class="live-brain"><div class="live-brain-heading"><div><div class="live-eyebrow">Rastreabilidade</div><h2>Grafo do Company Brain</h2></div><p>Explore os vínculos entre pedidos e suas fontes.</p></div>
          <div data-live-graph></div>
          <form class="live-search"><label for="live-query">Buscar evidências no Brain</label><div class="linha-acoes"><input type="search" id="live-query" required maxlength="160" placeholder="Ex.: entrega Rede Baobá"><button class="btn live-quiet">Buscar</button></div></form>
          <div data-live-hits role="status"></div>
        </section>
      </div>`;
    const $ = selector => root.querySelector(selector);
    const stage = $('.live-scene');
    const play = $('[data-live-play]');
    const reset = $('[data-live-reset]');
    const speed = $('#live-speed');
    const feed = $('[data-live-feed]');
    const clear = $('[data-clear-area]');
    const status = $('[data-live-status]');
    const motion = () => rate === 1 ? 30 / 60000 : 180 / 60000;
    const clock = () => Math.min(maxDay, simulated + (running ? (performance.now() - since) * motion() : 0));
    // The 2× label denotes presentation mode; its calendar ratio is six months per minute.
    function showControls() {
      root.classList.toggle('live-running', running);
      play.textContent = running ? 'Pausar' : simulated >= maxDay ? 'Iniciar novamente' : simulated ? 'Retomar' : 'Iniciar';
      status.textContent = running ? 'Em execução' : simulated >= maxDay ? 'Ciclo concluído' : simulated ? 'Pausado' : 'Em espera';
      reset.disabled = !simulated && !running;
    }

    function showFeed() {
      const items = (selectedArea ? state?.files.filter(e => e.area === selectedArea).reverse().slice(0, 8) : state?.recent) || [];
      clear.hidden = !selectedArea;
      $('#live-feed-title').textContent = selectedArea ? zones.find(([id]) => id === selectedArea)[1] : 'Eventos recentes';
      feed.replaceChildren();
      for (const item of items) {
        const li = document.createElement('li');
        li.style.setProperty('--event', CompanyBrainGraph.colors[item.area]);
        const title = document.createElement('strong');
        title.textContent = item.name;
        const meta = document.createElement('small');
        meta.textContent = `Dia ${item.day} · ${item.pedido} · ${item.process}`;
        li.append(title, meta);
        feed.append(li);
      }
      if (!items.length) {
        const li = document.createElement('li');
        li.className = 'live-empty';
        li.textContent = state?.day ? 'Nenhum evento recente neste departamento.' : 'Inicie a simulação para registrar as primeiras propostas.';
        feed.append(li);
      }
    }

    function drawCharts() {
      for (const [key, , color, format] of metrics) {
        const canvas = $(`[data-chart="${key}"]`);
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) continue;
        const ratio = Math.min(2, devicePixelRatio);
        canvas.width = w * ratio;
        canvas.height = h * ratio;
        const context = canvas.getContext('2d');
        context.scale(ratio, ratio);
        context.strokeStyle = '#ffffff20';
        for (const y of [10, h / 2, h - 8]) {
          context.beginPath();
          context.moveTo(0, y);
          context.lineTo(w, y);
          context.stroke();
        }
        const points = (state?.history || []).filter(p => p[key] != null);
        if (!points.length) {
          canvas.setAttribute('aria-label', 'Sem dados no período');
          continue;
        }
        const values = points.map(p => p[key]);
        const min = Math.min(0, ...values), max = Math.max(...values, key === 'pontualidade' ? 1 : key === 'satisfacao' ? 10 : 1);
        const start = state.history[0].day;
        const end = state.day;
        const xy = p => [4 + (p.day - start) * (w - 8) / Math.max(1, end - start), h - 8 - (p[key] - min) * (h - 17) / (max - min)];
        const line = new Path2D();
        points.forEach((p, i) => { const [x, y] = xy(p); if (i) line.lineTo(x, y); else line.moveTo(x, y); });
        const [lastX, lastY] = xy(points[points.length - 1]);
        const fill = new Path2D(line);
        fill.lineTo(lastX, h - 8);
        fill.lineTo(xy(points[0])[0], h - 8);
        fill.closePath();
        const gradient = context.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, color + '52');
        gradient.addColorStop(1, color + '00');
        context.fillStyle = gradient;
        context.fill(fill);
        context.lineWidth = 2;
        context.strokeStyle = color;
        context.stroke(line);
        context.fillStyle = color;
        context.beginPath();
        context.arc(lastX, lastY, 3, 0, Math.PI * 2);
        context.fill();
        canvas.setAttribute('aria-label', `Dia ${points[0].day}: ${format(values[0])}. Dia ${end}: ${format(values[values.length - 1])}.`);
      }
    }

    function showState(next) {
      state = next;
      maxDay = state.maxDay;
      $('[data-live-date]').textContent = state.day ? `Dia ${state.day} · mês ${Math.ceil(state.day / 30)}` : 'Dia 0';
      $('[data-live-count]').textContent = `${state.total} registros no Brain`;
      for (const [key, , , format] of metrics) {
        const value = state.kpis[key];
        $(`[data-value="${key}"]`).textContent = value == null ? '—' : format(value);
      }
      const active = new Set(state.recent.filter(e => e.day === state.day).map(e => e.area));
      stage.querySelectorAll('[data-site]').forEach(button => button.classList.toggle('scene-active', active.has(button.dataset.site)));
      scene?.update(active, running);
      showFeed();
      drawCharts();
      CompanyBrainGraph.mount($('[data-live-graph]'), state);
    }

    async function poll() {
      const day = Math.floor(clock());
      if (day >= maxDay && running) { simulated = maxDay; running = false; scene?.update([], false); showControls(); }
      if (requested === day || request || stopped) return;
      const target = new AbortController();
      request = target;
      requested = day;
      try {
        const response = await fetch('/api/live?day=' + day, { signal: target.signal });
        if (!response.ok) throw new Error('Falha ao carregar o dia simulado');
        const next = await response.json();
        if (request === target) { showState(next); showControls(); }
      } catch (error) {
        if (!target.signal.aborted) {
          simulated = clock();
          running = false;
          requested = -1;
          scene?.update([], false);
          showControls();
          status.textContent = 'Conexão indisponível · tentando reconectar';
        }
      } finally {
        if (request === target) request = null;
      }
    }

    function resetClock() {
      simulated = 0;
      running = false;
      requested = -1;
      request?.abort();
      request = null;
      lookup?.abort();
      $('[data-live-hits]').replaceChildren();
      showControls();
      poll();
    }
    play.addEventListener('click', () => {
      if (running) {
        simulated = clock();
        running = false;
      } else {
        if (simulated >= maxDay) resetClock();
        since = performance.now();
        running = true;
      }
      scene?.update(state?.recent.filter(e => e.day === state.day).map(e => e.area) || [], running);
      showControls();
      poll();
    });
    reset.addEventListener('click', resetClock);
    speed.addEventListener('change', () => {
      simulated = clock();
      since = performance.now();
      rate = Number(speed.value);
    });
    stage.addEventListener('click', e => {
      const id = e.target.closest('[data-site]')?.dataset.site;
      if (!id) return;
      selectedArea = selectedArea === id ? '' : id;
      stage.querySelectorAll('[data-site]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.site === selectedArea)));
      showFeed();
    });
    clear.addEventListener('click', () => stage.querySelector('[aria-pressed="true"]')?.click());
    import('/live-scene.js').then(module => {
      if (stopped) return;
      scene = module.createScene(stage);
      $('.live-orbit').hidden = false;
      $('.live-orbit').addEventListener('click', e => {
        const delta = e.target.closest('[data-rotate]')?.dataset.rotate;
        if (delta) scene.rotate(Number(delta));
      });
      if (state) showState(state);
    }).catch(() => {
      if (!stopped) $('[data-scene-note]').textContent = 'Visualização 3D indisponível neste navegador. Selecione um departamento para ver os eventos.';
    });
    $('.live-search').addEventListener('submit', async event => {
      event.preventDefault();
      const q = $('#live-query').value.trim();
      if (!q) return;
      const output = $('[data-live-hits]');
      lookup?.abort();
      const controller = new AbortController();
      lookup = controller;
      const day = state?.day || 0;
      output.textContent = 'Buscando…';
      try {
        const response = await fetch('/api/live?' + new URLSearchParams({ day, q }), { signal: controller.signal });
        if (!response.ok) throw new Error('Busca indisponível.');
        const result = await response.json();
        if (controller.signal.aborted) return;
        output.textContent = result.hits.length ? `Evidências até o dia ${day}` : 'Nenhum registro encontrado até o dia ' + day + '.';
        for (const hit of result.hits) {
          const item = document.createElement('details');
          const heading = document.createElement('summary');
          const body = document.createElement('p');
          heading.textContent = hit.path;
          body.textContent = hit.text;
          item.append(heading, body);
          output.append(item);
        }
      } catch {
        if (!controller.signal.aborted) output.textContent = 'Busca indisponível. Tente novamente.';
      }
    });
    const observer = new ResizeObserver(drawCharts);
    observer.observe($('.live-kpis'));
    const timer = setInterval(poll, 250);
    root.live = { dispose() {
      stopped = true;
      clearInterval(timer);
      observer.disconnect();
      request?.abort();
      lookup?.abort();
      scene?.dispose();
    } };
    showControls();
    showFeed();
    poll();
  }
  window.CompanyBrainLive = { mount };
})();
