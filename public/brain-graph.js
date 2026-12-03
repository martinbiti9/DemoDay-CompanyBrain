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
      <label>Exibir <select data-area></select></label><label>Buscar <input type="search" placeholder="Pedido, cliente ou arquivo" data-search></label></div>
      <p class="network-count small"></p><div class="network-content"><div class="network-scroll"><div class="network-map"></div></div><aside class="network-detail" aria-label="Detalhes do nó"></aside></div>`;
    const dim = root.querySelector('[data-dimension]');
    const area = root.querySelector('[data-area]');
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
      const candidates = (data.files || []).filter(f => f.kind !== 'kit' && f.kind !== 'carta');
      const pools = active.map(group => candidates.filter(f => f.area === group.id &&
        (!term || includes(f.path) || includes(f.name) || orderIds.has(f.pedido) || matchedPaths.has(f.path))));
      const groups = active.map((group, i) => ({ ...group, files: pools[i].slice(-4) }));
      const files = groups.flatMap(g => g.files);
      const filePaths = new Set(files.map(f => f.path));
      const explicitOrders = new Set(files.map(f => f.pedido));
      const shownOrders = orders.filter(o => explicitOrders.has(o.pedido) || [...sourceByOrder.get(o.pedido)].some(p => filePaths.has(p))).slice(-10);
      const nodes = new Map();
      const edges = [];
      const node = (id, x, y, name, type, color, description) => nodes.set(id, { id, x, y, name, type, color, description });
      const edge = (from, to) => edges.push([from, to]);
      const height = Math.max(380, groups.reduce((sum, g) => sum + Math.max(1, g.files.length), 0) * 37 + groups.length * 12 + 45);
      node('brain', 65, height / 2, 'Company Brain', 'Rede', '#f2a900', 'A rede conecta registros às áreas responsáveis e aos pedidos que eles documentam.');
      let top = 42;
      for (const group of groups) {
        const id = 'area:' + group.id;
        node(id, 220, top + (Math.max(1, group.files.length) - 1) * 19, label(group), dim.value === 'process' ? 'Processo' : 'Departamento', colors[group.id], `${group.name} · ${group.process}`);
        edge('brain', id);
        group.files.forEach((file, i) => {
          const fileId = 'file:' + file.path;
          node(fileId, 412, top + i * 38, file.pedido ? `${file.pedido} · ${file.name}` : file.name, 'Registro', colors[group.id], file.text || file.path);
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
      count.textContent = `${files.length} de ${pools.flat().length} registros · ${shownOrders.length} pedidos conectados. Até 4 registros por grupo. Use a busca para localizar outros.${scope}`;
      map.style.height = height + 'px';
      map.replaceChildren();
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
      map.append(svg);
      function select(id) {
        selected = id;
        draw();
        root.querySelector('[aria-pressed="true"]')?.focus();
      }
      for (const n of nodes.values()) {
        const button = element('button', n.name, 'network-node');
        button.type = 'button';
        button.title = n.name;
        button.setAttribute('aria-pressed', String(n.id === selected));
        button.style.setProperty('--node', n.color);
        button.style.left = n.x + 'px';
        button.style.top = n.y + 'px';
        if (connected.has(n.id)) button.classList.add('network-related');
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
    search.addEventListener('input', draw);
    root.graph = {
      update(next) {
        data = next;
        const key = JSON.stringify([data.areas, data.files, data.orders]);
        if (key === signature) return;
        signature = key;
        // Atualiza a rede no fundo sem perder a posição de navegação por teclado.
        const focused = map.contains(document.activeElement);
        draw();
        if (focused) map.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    };
    root.graph.update(data);
  }

  window.CompanyBrainGraph = { mount, colors };
})();
