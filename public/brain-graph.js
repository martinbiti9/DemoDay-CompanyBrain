/* Rede navegável de registros, proveniência e pedidos. */
(() => {
  const colors = { com: '#7199ff', ops: '#64d59b', ceo: '#bc92ff', cs: '#49d8d0', fin: '#ffc06c', conhecimento: '#dad2ef', raiz: '#dad2ef' };
  const fallback = [
    { id: 'com', name: 'Comercial', process: 'Proposta' },
    { id: 'ops', name: 'Operações', process: 'Suprimentos e produção' },
    { id: 'ceo', name: 'CEO', process: 'Aprovação' },
    { id: 'cs', name: 'Pós-Vendas', process: 'Entrega' },
    { id: 'fin', name: 'Financeiro', process: 'Liquidação' },
    { id: 'conhecimento', name: 'Conhecimento', process: 'Base de conhecimento' },
    { id: 'raiz', name: 'Raiz', process: 'Documentação geral' },
  ];

  function element(tag, text, cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }

  function mount(root, data) {
    if (root.graph) return root.graph.update(data);
    root.classList.add('brain-network');
    root.innerHTML = `<div class="network-tools"><label>Dimensão <select data-dimension><option value="dept">Departamentos</option><option value="process">Processos</option></select></label>
      <label>Exibir <select data-area></select></label><label>Autor <select data-autor><option value="">Pessoas e agentes</option><option value="ia">Só agentes de IA</option><option value="pessoas">Só pessoas</option></select></label><label>Buscar <input type="search" placeholder="Pedido, cliente ou arquivo" data-search></label></div>
      <p class="network-count small"></p><div class="network-content"><div class="network-scroll"><div class="network-map"></div></div><aside class="network-detail" aria-label="Detalhes do nó"></aside></div>`;
    const dim = root.querySelector('[data-dimension]');
    const area = root.querySelector('[data-area]');
    const autor = root.querySelector('[data-autor]');
    const search = root.querySelector('[data-search]');
    const map = root.querySelector('.network-map');
    const detail = root.querySelector('.network-detail');
    const count = root.querySelector('.network-count');
    let selected = 'brain';
    let signature;

    function draw() {
      const areas = Array.isArray(data.areas) ? data.areas : fallback.map(group => ({ ...group, name: data.areas?.[group.id]?.nome || group.name }));
      const term = search.value.trim().toLocaleLowerCase('pt-BR');
      const includes = value => (value || '').toLocaleLowerCase('pt-BR').includes(term);
      const label = group => dim.value === 'process' ? group.process : group.name;
      const options = [['', 'Todas as áreas'], ...areas.map(a => [a.id, label(a)])];
      const filter = area.value;
      if (area.options.length !== options.length || Array.from(area.options).some((o, i) => o.text !== options[i][1])) {
        area.replaceChildren(...options.map(([id, name]) => new Option(name, id)));
        area.value = options.some(([id]) => id === filter) ? filter : '';
      }
      const active = areas.filter(a => !area.value || a.id === area.value);
      const orders = data.orders || [];
      const matching = orders.filter(o => includes(o.pedido + ' ' + (o.cliente || '')));
      const orderIds = new Set(matching.map(o => o.pedido));
      const sourceByOrder = new Map(orders.map(o => [o.pedido, new Set(Object.values(o.fontes || {}))]));
      const matchedPaths = new Set(matching.flatMap(o => [...sourceByOrder.get(o.pedido)]));
      const candidates = (data.files || []).filter(f => f.kind !== 'kit' && f.kind !== 'carta' && f.kind !== 'decisao')
        .filter(f => !autor.value || (autor.value === 'ia' ? f.agente : !f.agente));
      const porGrupo = area.value ? 12 : 4;
      const agenteDe = id => !!(data.mesas && data.mesas[id] && data.mesas[id].agente);
      const pools = active.map(group => candidates.filter(f => f.area === group.id &&
        (!term || includes(f.path) || includes(f.name) || orderIds.has(f.pedido) || matchedPaths.has(f.path))));
      const groups = active.map((group, i) => ({ ...group, files: pools[i].slice(-porGrupo) }));
      const files = groups.flatMap(g => g.files);
      const filePaths = new Set(files.map(f => f.path));
      const explicitOrders = new Set(files.map(f => f.pedido));
      const shownOrders = orders.filter(o => explicitOrders.has(o.pedido) || [...sourceByOrder.get(o.pedido)].some(p => filePaths.has(p))).slice(-10);
      const nodes = new Map();
      const edges = [];
      const node = (id, x, y, name, type, color, description, ia) => nodes.set(id, { id, x, y, name, type, color, description, ia });
      const edge = (from, to) => edges.push([from, to]);
      const height = Math.max(380, groups.reduce((sum, g) => sum + Math.max(1, g.files.length), 0) * 37 + groups.length * 12 + 45);
      node('brain', 65, height / 2, 'Company Brain', 'Rede', '#f2a900', 'A rede conecta registros às áreas responsáveis e aos pedidos que eles documentam.');
      let top = 42;
      for (const group of groups) {
        const id = 'area:' + group.id;
        node(id, 220, top + (Math.max(1, group.files.length) - 1) * 19, label(group) + (agenteDe(group.id) ? ' · agente IA' : ''), dim.value === 'process' ? 'Processo' : 'Departamento', colors[group.id], `${group.name} · ${group.process}${agenteDe(group.id) ? ' · mesa operada por agente de IA, com dados sintéticos' : ''}`);
        edge('brain', id);
        group.files.forEach((file, i) => {
          const fileId = 'file:' + file.path;
          node(fileId, 412, top + i * 38, (file.agente ? 'IA · ' : '') + (file.pedido ? `${file.pedido} · ${file.name}` : file.name), file.agente ? 'Arquivo do agente de IA' : 'Registro', colors[group.id], file.agente ? `Criado pelo agente de IA da mesa ${group.name}, com dados sintéticos, a partir da carta e das fontes da rodada anterior. ${file.path}` : (file.text || file.path), !!file.agente);
          edge(id, fileId);
          shownOrders.filter(o => file.pedido === o.pedido || sourceByOrder.get(o.pedido).has(file.path)).forEach(o => edge(fileId, 'order:' + o.pedido));
        });
        top += Math.max(1, group.files.length) * 38 + 12;
      }
      shownOrders.forEach((o, i) => node('order:' + o.pedido, 610, 42 + (height - 84) * (i + 1) / (shownOrders.length + 1),
        o.pedido, 'Pedido', '#e8dcff', [o.cliente, o.status, o.decisao, ...(o.alertas || [])].filter(Boolean).join(' · ')));
      if (!nodes.has(selected)) selected = 'brain';
      const connected = new Set(edges.filter(e => e.includes(selected)).flat().filter(id => id !== selected));
      const scope = data.maxDay ? " Janela de atividade recente. A busca de evidências abaixo cobre o ciclo inteiro até o dia atual." : "";
      const totalIA = (data.files || []).filter(f => f.agente && f.kind !== 'decisao').length;
      count.textContent = `${files.length} de ${pools.flat().length} registros · ${shownOrders.length} pedidos conectados · ${totalIA} arquivo(s) de agentes de IA no Company Brain. Até ${porGrupo} registros por grupo. Use a busca ou o filtro de área para ver outros.${scope}`;
      // Quando o mapa de 680 px não cabe (celular, tablet em pé), a rede vira uma lista em níveis, sem rolagem lateral.
      const scroller = map.parentElement;
      const emLista = !!scroller && scroller.clientWidth > 0 && scroller.clientWidth < 680;
      map.classList.toggle('em-lista', emLista);
      map.style.height = emLista ? 'auto' : height + 'px';
      map.replaceChildren();
      if (emLista) {
        const nivel = id => id === 'brain' ? 0 : id.startsWith('area:') ? 1 : id.startsWith('file:') ? 2 : 1;
        let pedidosTitulo = false;
        for (const n of nodes.values()) {
          if (n.id.startsWith('order:') && !pedidosTitulo) { map.append(element('div', 'Pedidos conectados', 'network-grupo')); pedidosTitulo = true; }
          const button = element('button', n.name, 'network-node nivel-' + nivel(n.id));
          button.type = 'button'; button.title = n.name;
          button.setAttribute('aria-pressed', String(n.id === selected));
          button.style.setProperty('--node', n.color);
          if (connected.has(n.id)) button.classList.add('network-related');
          if (n.ia) button.classList.add('network-node-ia');
          button.addEventListener('click', () => { selected = n.id; draw(); detail.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
          map.append(button);
        }
      }
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', `0 0 680 ${height}`);
      svg.setAttribute('aria-hidden', 'true');
      for (const [from, to] of edges) {
        const a = nodes.get(from), b = nodes.get(to);
        const mid = (a.x + b.x) / 2;
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', `M${a.x} ${a.y} C${mid} ${a.y}, ${mid} ${b.y}, ${b.x} ${b.y}`);
        path.setAttribute('stroke', b.color);
        if (from === selected || to === selected) path.classList.add('network-edge-active');
        svg.append(path);
      }
      if (!emLista) map.append(svg);
      function select(id) {
        selected = id;
        draw();
        root.querySelector('[aria-pressed="true"]')?.focus();
      }
      for (const n of (emLista ? [] : nodes.values())) {
        const button = element('button', n.name, 'network-node');
        button.type = 'button';
        button.title = n.name;
        button.setAttribute('aria-pressed', String(n.id === selected));
        button.style.setProperty('--node', n.color);
        button.style.left = n.x + 'px';
        button.style.top = n.y + 'px';
        if (connected.has(n.id)) button.classList.add('network-related');
        if (n.ia) button.classList.add('network-node-ia');
        button.addEventListener('click', () => select(n.id));
        map.append(button);
      }
      const current = nodes.get(selected);
      detail.replaceChildren(element('div', current.type, 'network-type'), element('h3', current.name),
        element('p', current.description, 'small'), element('h4', `Conexões diretas (${connected.size})`));
      for (const id of connected) {
        const button = element('button', nodes.get(id).name, 'network-link');
        button.type = 'button';
        button.addEventListener('click', () => select(id));
        detail.append(button);
      }
    }

    dim.addEventListener('change', draw);
    area.addEventListener('change', draw);
    autor.addEventListener('change', draw);
    search.addEventListener('input', draw);
    root.graph = {
      update(next) {
        data = next;
        const key = JSON.stringify([data.areas, data.files, data.orders, data.mesas]);
        if (key === signature) return;
        signature = key;
        // Atualiza a rede no fundo sem perder a posição de navegação por teclado.
        const focused = map.contains(document.activeElement);
        draw();
        if (focused) map.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    };
    root.graph.update(data);
    // Redesenha só quando a largura disponível troca entre mapa e lista (girar o aparelho, redimensionar a janela).
    if (typeof ResizeObserver === 'function') {
      let modo = map.classList.contains('em-lista');
      new ResizeObserver(() => {
        const sc = map.parentElement; const novo = !!sc && sc.clientWidth > 0 && sc.clientWidth < 680;
        if (novo !== modo) { modo = novo; draw(); }
      }).observe(root);
    }
  }

  window.CompanyBrainGraph = { mount, colors };
})();
