/* Company Brain: The AI First Company. Aplicativo do jogo (sem build, JavaScript puro) */
(() => {
  'use strict';
  const AREAS = ['com', 'ops', 'fin', 'cs'];
  const COR = { com: 'var(--com)', ops: 'var(--ops)', fin: 'var(--fin)', cs: 'var(--cs)', ceo: 'var(--ceo)', conhecimento: 'var(--tinta-2)', raiz: 'var(--tinta-2)' };
  const app = document.getElementById('app');
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = v => (v === null || v === undefined ? null : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }));
  const pct = v => (v === null || v === undefined ? null : (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%');
  const dec = v => (v === null || v === undefined ? null : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const areaNome = (S, k) => (k === 'ceo' ? 'CEO' : k === 'conhecimento' ? 'Conhecimento' : k === 'raiz' ? 'Raiz' : (S && S.areas && S.areas[k] ? S.areas[k].nome : k));

  // ---------- Sessão ----------
  const owner = { get: () => { try { return JSON.parse(localStorage.getItem('cb_owner') || 'null'); } catch { return null; } }, set: v => localStorage.setItem('cb_owner', JSON.stringify(v)), clear: () => localStorage.removeItem('cb_owner') };
  const codeStore = { get: () => sessionStorage.getItem('cb_code') || localStorage.getItem('cb_code'), set: c => { sessionStorage.setItem('cb_code', c); localStorage.setItem('cb_code', c); }, clear: () => { sessionStorage.removeItem('cb_code'); localStorage.removeItem('cb_code'); } };

  let S = null; let receivedAt = 0; let hello = null; let config = null;
  let ownerTab = null; let rag = { q: '', res: null, busy: false }; const decisions = {}; let lastCardsSeen = {};
  const COPY = new Map(); const COPY_IDS = new Map(); let copyN = 0;
  const copyId = text => { let id = COPY_IDS.get(text); if (!id) { id = 'c' + (++copyN); COPY_IDS.set(text, id); COPY.set(id, text); } return id; };

  // ---------- Rotas ----------
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    return { path: path || '', q: new URLSearchParams(qs || '') };
  }
  const go = (p) => { location.hash = '#/' + p; };

  // ---------- Socket ----------
  const socket = io({ transports: ['websocket', 'polling'] });
  socket.on('connect', () => { if (hello) socket.emit('hello', hello, onHello); });
  socket.on('state', st => { S = st; receivedAt = Date.now(); render(); });
  function onHello(r) {
    if (!r || !r.ok) { toast((r && r.erro) || 'Não foi possível entrar'); if (hello && hello.code) codeStore.clear(); hello = null; render(); }
  }
  function connectAs(h) { hello = h; S = null; if (socket.connected) socket.emit('hello', h, onHello); }
  const emit = (ev, payload) => new Promise(res => socket.emit(ev, payload || {}, r => res(r || { ok: false, erro: 'Sem resposta' })));

  fetch('/api/config').then(r => r.json()).then(c => { config = c; render(); }).catch(() => {});

  // ---------- Utilidades de UI ----------
  function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast('Copiado. Cole na sua IA.');
  }
  const regions = new Map();
  function patch(id, html) {
    const el = document.getElementById(id);
    if (!el) return;
    if (regions.get(id) === html && el.dataset.filled) return;
    if (el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    el.innerHTML = html; el.dataset.filled = '1'; regions.set(id, html);
  }
  let shell = '';
  function setShell(name, html) { if (shell !== name) { app.querySelector('#live-root')?.live?.dispose(); app.innerHTML = html; shell = name; regions.clear(); } }

  function remaining() {
    if (!S || S.game.remainingMs === null || S.game.remainingMs === undefined) return null;
    return S.game.status === 'running' ? S.game.remainingMs - (Date.now() - receivedAt) : S.game.remainingMs;
  }
  function fmtTime(ms) {
    if (ms === null) return '--:--';
    const neg = ms < 0; const s = Math.floor(Math.abs(ms) / 1000);
    return (neg ? '+' : '') + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  setInterval(() => {
    const ms = remaining();
    document.querySelectorAll('[data-relogio]').forEach(el => { el.textContent = fmtTime(ms); el.classList.toggle('esgotado', ms !== null && ms < 0); });
    document.querySelectorAll('[data-holofote]').forEach(el => {
      if (!S || !S.game.spotlightAt) return;
      const left = 120000 - (Date.now() + (S.now - receivedAt) - S.game.spotlightAt);
      el.textContent = fmtTime(left); el.classList.toggle('esgotado', left < 0);
    });
  }, 500);

  const marca = (dark, href = "#/") => `<a class="marca" href="${href}"><span class="no" aria-hidden="true"></span>Company Brain</a>`;
  const semDados = '<span class="sem">sem dados</span>';
  const nomeCarta = c => (c.tipo === 'briefing' ? 'Briefing' : `Carta ${esc(c.rodada || '')}`.trim());
  const val = (v, f) => (v === null || v === undefined ? semDados : esc(f(v)));

  // ---------- Trilha ----------
  function trilha(horizontal) {
    if (!S) return '';
    const i = S.game.stageIndex; const ended = S.game.status === 'ended';
    return `<ol class="trilha${horizontal ? ' horizontal' : ''}">` + S.stages.map((st, k) => {
      const cls = (ended || k < i ? 'feito' : k === i ? 'agora' : 'futuro') + (st.extra ? ' extra' : '');
      return `<li class="${cls}"><span class="ponto" aria-hidden="true"></span><span class="t">${esc(st.titulo)}</span><span class="s">${esc(st.rodada)}, ${st.min} min${k === i && !ended ? ' (agora)' : ''}</span></li>`;
    }).join('') + '</ol>';
  }

  // ======================= ENTRADA =======================
  function viewEntrada() {
    const q = route().q; const pre = (q.get('c') || '').toUpperCase().slice(0, 6);
    const o = owner.get();
    setShell('entrada', `<div class="entrada">
      <header class="topo">${marca(true)}<nav class="linha-acoes"><a class="btn primario mini" href="/live">Live Mode</a><a class="btn mini" href="#/casa">Jogue em casa</a></nav></header>
      <main class="palco">
        <div class="palco-texto">
          <h1 class="titulo-gigante"><span>Company</span><span>Brain</span></h1>
          <p class="subtitulo-gigante">The AI First Company</p>
          <div class="fio-areas" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
          <p class="sub-entrada">Quatro mesas, quatro IAs e uma fonte única. Vocês operam uma empresa fictícia, guardam o que sabem no Company Brain e o CEO decide com base nele.</p>
        </div>
        <div class="porta">
          <form id="form-codigo" autocomplete="off">
            <label class="porta-rotulo" for="cx0">Código da sua mesa</label>
            <div class="codigo-caixas" role="group" aria-label="Código da sua mesa">${[0, 1, 2, 3, 4, 5].map(i => `<input id="cx${i}" inputmode="text" maxlength="1" aria-label="Caractere ${i + 1}" data-i="${i}" value="${esc(pre[i] || '')}">`).join('')}</div>
            <button class="btn primario grande" type="submit">Entrar na mesa</button>
          </form>
          <p class="porta-nota">O mediador mostra os códigos no telão. Não precisa criar conta.</p>
          <div class="porta-rodape">
            <a class="btn" href="#/criar">Criar uma sala</a>
            ${o ? `<a class="btn" href="#/sala">Voltar para "${esc(o.name || 'minha sala')}"</a>` : ''}
          </div>
        </div>
      </main>
      <footer class="rodape">Jogo didático sobre Second Brain corporativo. Todos os dados, empresas e pessoas são fictícios.</footer>
    </div>`);
    const boxes = [...app.querySelectorAll('.codigo-caixas input')];
    boxes.forEach((b, i) => {
      b.addEventListener('input', () => { b.value = b.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-1); if (b.value && boxes[i + 1]) boxes[i + 1].focus(); });
      b.addEventListener('keydown', e => { if (e.key === 'Backspace' && !b.value && boxes[i - 1]) boxes[i - 1].focus(); });
      b.addEventListener('paste', e => { const t = (e.clipboardData.getData('text') || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (t.length > 1) { e.preventDefault(); boxes.forEach((x, j) => { x.value = t[j] || ''; }); boxes[Math.min(t.length, 5)].focus(); } });
    });
    if (!pre) boxes[0].focus({ preventScroll: true });
    app.querySelector('#form-codigo').addEventListener('submit', e => {
      e.preventDefault();
      const code = boxes.map(b => b.value).join('');
      if (code.length !== 6) return toast('O código tem 6 caracteres');
      socket.emit('hello', { code }, r => {
        if (!r || !r.ok) return toast((r && r.erro) || 'Código não encontrado');
        codeStore.set(code); hello = { code };
        go(r.role === 'telao' ? 'telao' : 'mesa');
      });
    });
  }

  // ======================= CRIAR SALA =======================
  function viewCriar() {
    setShell('criar', `<header class="topo">${marca()}<a class="btn mini fantasma" href="#/">Início</a></header>
    <main class="pagina" style="max-width:760px">
      <h1>Criar uma sala</h1>
      <p class="muted">Você é o mediador e faz o papel de CEO. A sala gera um código para cada mesa; ninguém precisa criar conta.</p>
      <form class="painel" id="form-criar">
        <div class="campo"><label for="nome">Nome da sessão</label><input id="nome" required maxlength="80" value="Sessão Company Brain"></div>
        <fieldset class="campo" style="border:0;padding:0"><legend style="font-weight:650;font-size:.9rem;margin-bottom:.4rem">Mesas que vão jogar (até 4)</legend>
          ${AREAS.map((k, i) => `<label style="display:flex;gap:.6rem;align-items:center;margin:.25rem 0"><input type="checkbox" name="area" value="${k}" checked> Mesa ${i + 1}: ${['Comercial', 'Operações', 'Financeiro', 'Pós-Vendas'][i]}</label>`).join('')}
          <span class="dica">Marque as mesas que terão pessoas. As desmarcadas podem ser jogadas por agentes de IA.</span>
        </fieldset>
        <label class="campo" style="display:flex;gap:.6rem;align-items:flex-start;font-weight:600"><input type="checkbox" id="agentes" checked style="margin-top:.25rem"> <span>Completar as mesas sem pessoas com agentes de IA<br><span class="dica" style="font-weight:500">O agente lê a carta e as fontes, decide e salva os artefatos com dados sintéticos em cada etapa, para nenhum processo quebrar. Sem nenhuma mesa marcada, os quatro agentes jogam e você assiste como CEO.</span></span></label>
        <button class="btn primario" type="submit">Criar sala e gerar códigos</button>
      </form>
    </main>`);
    app.querySelector('#form-criar').addEventListener('submit', async e => {
      e.preventDefault();
      const name = app.querySelector('#nome').value; const areas = [...app.querySelectorAll('input[name=area]:checked')].map(x => x.value);
      const agentes = app.querySelector('#agentes').checked;
      if (!areas.length && !agentes) return toast('Escolha ao menos uma mesa ou ligue os agentes de IA');
      const r = await (await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, areas, agentes }) })).json();
      owner.set({ id: r.id, key: r.ownerKey, name }); ownerTab = 'setup'; go('sala');
    });
  }

  // ======================= SALA DO MEDIADOR =======================
  let provSel = null;
  function viewSala() {
    const o = owner.get();
    if (!o) { setShell('sala-sem', `<header class="topo">${marca()}</header><main class="pagina"><div class="painel"><h2>Nenhuma sala neste navegador</h2><p>Crie uma sala para receber a chave de mediador.</p><a class="btn primario" href="#/criar">Criar uma sala</a></div></main>`); return; }
    if (!hello || hello.roomId !== o.id) connectAs({ roomId: o.id, ownerKey: o.key });
    const err = route().q.get('erro');
    setShell('sala', `<header class="topo">${marca()}<div class="linha-acoes"><span class="selo" id="s-online">sala</span><a class="btn mini" href="/live">Live Mode</a><a class="btn mini" href="#/telao" target="_blank" rel="noopener">Abrir telão</a></div></header>
      <main class="pagina">
        ${err ? `<div class="aviso">Login não concluído: ${esc(err)}</div>` : ''}
        <div class="controle-topo"><div id="s-cabeca"></div><div class="linha-acoes" id="s-botoes"></div></div>
        <nav class="abas" id="s-abas"></nav>
        <section id="s-corpo"></section>
      </main>`);
    if (!S || S.role !== 'owner') { patch('s-corpo', '<p class="muted">Conectando à sala...</p>'); return; }
    if (!ownerTab) ownerTab = S.game.status === 'setup' ? 'setup' : 'controle';
    const st = S.stage;
    patch('s-cabeca', `<h1 style="font-size:clamp(1.6rem,3.4vw,2.4rem)">${esc(S.room.name)}</h1><div class="muted">${st ? `${esc(st.rodada)}: ${esc(st.titulo)}` : S.game.status === 'ended' ? 'Jogo encerrado' : 'Antes de começar'}</div>`);
    const running = S.game.status === 'running', paused = S.game.status === 'paused';
    patch('s-botoes', S.game.status === 'setup' || S.game.stageIndex < 0
      ? `<button class="btn primario" data-act="start" ${S.storage.connected ? '' : 'disabled title="Conecte o Company Brain primeiro"'}>Dar play no jogo</button>`
      : `<span class="relogio" data-relogio>--:--</span>
         <button class="btn mini" data-act="prev">Etapa anterior</button>
         ${running ? '<button class="btn mini" data-act="pause">Pausar</button>' : paused ? '<button class="btn mini" data-act="resume">Retomar</button>' : ''}
         <button class="btn primario" data-act="next">${S.game.stageIndex >= S.stages.length - 1 ? 'Encerrar jogo' : 'Próxima etapa'}</button>`);
    patch('s-abas', [['setup', 'Preparação'], ['controle', 'Sala de controle'], ['cockpit', 'Cockpit'], ['brain', 'Company Brain'], ['graph', 'Grafo']].map(([k, l]) => `<button data-tab="${k}" class="${ownerTab === k ? 'ativa' : ''}">${l}</button>`).join(''));
    patch('s-online', `${AREAS.filter(k => S.mesas[k].active).reduce((s, k) => s + S.mesas[k].online, 0)} aparelho(s) nas mesas`);
    const nIA = (S.files || []).filter(f => f.agente && f.kind !== 'decisao').length;
    const corpo = ownerTab === 'setup' ? salaSetup() : ownerTab === 'controle' ? salaControle() : ownerTab === 'cockpit' ? cockpit({ owner: true }) : ownerTab === 'graph' ? `<div class="linha-acoes" style="margin-bottom:.8rem"><button class="btn ${S.game.telaoGrafo ? 'primario' : ''}" data-act="telao-grafo">${S.game.telaoGrafo ? 'Grafo no telão agora (clique para tirar)' : 'Mostrar o Grafo no telão'}</button><span class="dica">${nIA ? `${nIA} arquivo(s) criados por agentes de IA aparecem com borda tracejada e o prefixo IA.` : 'Arquivos criados por agentes de IA aparecem com borda tracejada e o prefixo IA.'}</span></div><div id="s-network"></div>` : salaBrain();
    patch('s-corpo', corpo);
    if (ownerTab === 'graph') CompanyBrainGraph.mount(document.getElementById('s-network'), S);
  }

  // ---------- Agentes de IA ----------
  function agenteSelo() { return '<span class="selo-ia" title="Mesa operada por agente de IA">Agente IA</span>'; }
  const PASSO_IA = { Lendo: 'lendo', Analisando: 'analisando', Decidindo: 'decidindo', Salvando: 'salvando' };
  function agenteFeed(k, n, escuro) {
    const ag = (S.agentes || {})[k]; if (!ag) return '';
    const st = S.stage; const daEtapa = st && ag.stage === st.id;
    const estado = !daEtapa ? 'Aguardando a próxima etapa' : ag.estado === 'trabalhando' ? `${ag.passo === 'Começando' ? 'Começando' : ag.passo}...` : ag.estado === 'concluido' ? 'Concluiu a etapa' : ag.estado === 'parado' ? 'Parado: a mesa voltou para as pessoas' : ag.estado === 'erro' ? 'Com problema' : ag.passo;
    const itens = daEtapa ? ag.atividade.slice(-n) : [];
    return `<div class="agente-feed ${escuro ? 'escuro' : ''}"><div class="agente-estado ${daEtapa && ag.estado === 'trabalhando' ? 'ativo' : ''}"><span class="pulso" aria-hidden="true"></span>${esc(estado)}</div>${itens.length ? `<ol>${itens.map(x => `<li><span class="passo ${PASSO_IA[x.passo] || ''}">${esc(x.passo)}</span> ${esc(x.text)}</li>`).join('')}</ol>` : ''}</div>`;
  }

  function joinUrl(code) { return `${(config && config.publicUrl) || location.origin}/#/entrar?c=${code}`; }

  function salaSetup() {
    const s = S.storage; const cfg = config || { oauth: {} };
    const prov = provSel || s.provider || 'local';
    const forms = {
      github: `<div class="campo"><label for="gh-repo">Repositório (dono/nome)</label><input id="gh-repo" placeholder="minha-org/company-brain" value="${esc((s.config && s.config.repo) || '')}"></div>
        <div class="grade-2"><div class="campo"><label for="gh-branch">Branch</label><input id="gh-branch" value="${esc((s.config && s.config.branch) || 'main')}"></div><div class="campo"><label for="gh-base">Pasta dentro do repositório</label><input id="gh-base" value="${esc((s.config && s.config.basePath) || 'company-brain')}"></div></div>
        <div class="campo"><label for="gh-token">Token do GitHub (fine-grained, Contents: read and write)</label><input id="gh-token" type="password" placeholder="${s.hasGithubToken ? 'token já salvo no servidor' : 'github_pat_...'}"></div>
        <button class="btn escuro" data-act="conn-github">Conectar GitHub</button>
        <p class="dica">As IAs das mesas leem este mesmo repositório (conector do GitHub). Quando a IA não puder escrever, a mesa cria o arquivo pelo site do GitHub.</p>`,
      gdrive: `<div class="campo"><label for="root-gdrive">Nome da pasta no Meu Drive</label><input id="root-gdrive" value="${esc('Company Brain AfroConnect - ' + S.room.name)}"></div>
        ${cfg.oauth.gdrive ? `<a class="btn escuro" data-oauth="gdrive" href="#">Entrar com Google e conectar</a>` : `<div class="aviso">O servidor ainda não tem as credenciais do Google (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET). Veja o README.</div>`}
        <p class="dica">Compartilhe a pasta criada com as contas das mesas. As IAs (ChatGPT, Gemini, Claude, Copilot) usam o conector do Google Drive para ler e, quando permitido, salvar.</p>`,
      onedrive: `<div class="campo"><label for="root-onedrive">Nome da pasta no OneDrive</label><input id="root-onedrive" value="${esc('Company Brain AfroConnect - ' + S.room.name)}"></div>
        ${cfg.oauth.onedrive ? `<a class="btn escuro" data-oauth="onedrive" href="#">Entrar com Microsoft e conectar</a>` : `<div class="aviso">O servidor ainda não tem as credenciais da Microsoft (MS_CLIENT_ID e MS_CLIENT_SECRET). Veja o README.</div>`}
        <p class="dica">Compartilhe a pasta com as contas das mesas. O Copilot lê arquivos do OneDrive; as outras IAs leem por conector ou anexo.</p>`,
      local: `<div class="campo"><label for="local-folder">${cfg.allowAbsolute ? 'Nome da pasta ou caminho completo (ex.: a pasta sincronizada do Google Drive no seu computador)' : 'Nome da pasta'}</label><input id="local-folder" value="${esc((s.config && s.config.folder) || 'afroconnect')}"></div>
        <button class="btn escuro" data-act="conn-local">Conectar pasta</button>
        <p class="dica">Ideal para jogar em casa ou testar. Se apontar para uma pasta sincronizada do Drive ou do OneDrive, as IAs escrevem na nuvem e o jogo lê no seu computador.${cfg.localBase ? ` Pasta base: ${esc(cfg.localBase)}` : ''}</p>`,
    };
    const brainFiles = S.files.filter(f => ['conhecimento', 'raiz'].includes(f.area) || f.kind === 'kit');
    return `<div class="grade-2" style="align-items:start">
      <div>
        <div class="painel"><h2>1. Onde fica o Company Brain</h2>
          <p class="muted">Escolha o mesmo lugar que as IAs das mesas vão usar. O jogo não recebe arquivos: ele lê o que as IAs (ou as mesas) salvarem lá.</p>
          <div class="provedores">${[['github', 'GitHub', 'repositório privado'], ['gdrive', 'Google Drive', 'pasta no Meu Drive'], ['onedrive', 'OneDrive', 'pasta da conta Microsoft'], ['local', 'Pasta local', 'neste computador']].map(([k, n, d]) => `<button class="provedor ${prov === k ? 'sel' : ''}" data-prov="${k}"><strong>${n}</strong><span class="small muted">${d}</span></button>`).join('')}</div>
          ${forms[prov]}
          ${s.connected ? `<div class="ok-msg">Conectado: <strong>${esc(s.root)}</strong> (${esc(s.account || '')})</div>` : s.error ? `<div class="aviso">${esc(s.error)}</div>` : ''}
        </div>
        <div class="painel"><h2>2. Criar a estrutura</h2>
          <p class="muted">O jogo grava no Company Brain o Manual da empresa, as pastas das mesas, as caixas de entrada e os kits com os prompts.</p>
          <button class="btn ${s.seeded ? '' : 'primario'}" data-act="seed" ${s.connected ? '' : 'disabled'}>${s.seeded ? 'Recriar arquivos iniciais' : 'Criar estrutura do Company Brain'}</button>
          ${brainFiles.length ? `<ul class="arquivos" style="margin-top:.8rem">${brainFiles.map(f => `<li><span class="nome">${esc(f.path)}</span><span class="tipo">${esc(f.kind)}</span></li>`).join('')}</ul>` : ''}
        </div>
      </div>
      <div>
        <div class="painel"><h2>3. Mesas e códigos</h2>
          <p class="muted">Cada mesa entra com o seu código, em quantos aparelhos quiser. Quem abrir o link já entra direto.</p>
          <div class="codigos">${AREAS.map((k, i) => { const m = S.mesas[k]; const a = S.areas[k]; return `<div class="cod" style="--c:${COR[k]}">
            <label style="display:flex;gap:.5rem;align-items:center;font-weight:650"><input type="checkbox" data-area-toggle="${k}" ${m.active ? 'checked' : ''}> Mesa ${i + 1}: ${esc(a.nome)}</label>
            ${m.active ? `<div class="operador" role="group" aria-label="Quem opera a Mesa ${i + 1}"><button class="btn mini ${m.agente ? 'fantasma' : 'escuro'}" data-operador="${k}" data-agente="0" aria-pressed="${!m.agente}">Pessoas</button><button class="btn mini ${m.agente ? 'escuro' : 'fantasma'}" data-operador="${k}" data-agente="1" aria-pressed="${!!m.agente}">Agente IA</button></div>` : ''}
            ${m.active && m.agente ? `<p class="small" style="margin:.4rem 0">${agenteSelo()} joga esta mesa: lê a carta e as fontes, decide e salva os artefatos com dados sintéticos. O código continua valendo para quem quiser acompanhar.</p>` : ''}
            ${m.active ? `<div class="valor">${esc(m.code)}</div><img alt="QR code da Mesa ${i + 1}" src="/api/qr?t=${encodeURIComponent(joinUrl(m.code))}"><span class="small muted">${esc(a.ia)} sugerida · ${m.online} online</span>
            <div class="linha-acoes" style="margin-top:.4rem"><button class="btn mini" data-copy="${copyId(joinUrl(m.code))}">Copiar link</button><a class="btn mini fantasma" href="#/mesa?c=${m.code}" target="_blank" rel="noopener">Abrir mesa</a></div>` : '<p class="small muted">Mesa desligada</p>'}
          </div>`; }).join('')}</div>
          <p style="margin-top:1rem">Código do telão (só leitura): <strong class="wide">${esc(S.telaoCode)}</strong></p>
        </div>
        <div class="painel"><h2>4. Começar</h2>
          <p class="muted">Ao dar play, todas as telas mudam juntas a cada etapa. Você avança quando quiser; o cronômetro é só uma referência.</p>
          <button class="btn primario" data-act="start" ${s.connected && S.game.stageIndex < 0 ? '' : 'disabled'}>Dar play no jogo</button>
          <p class="dica" style="margin-top:.6rem">Jogando sozinho em casa? Abra cada mesa numa aba (botão "Abrir mesa") e faça o papel de todas.</p>
        </div>
      </div>
    </div>`;
  }

  function checksHtml(list) {
    if (!list || !list.length) return '<p class="small muted">Nada para salvar nesta etapa.</p>';
    return `<ul class="checks">${list.map(c => `<li class="${c.ok ? 'ok' : ''}"><span>${esc(c.nome)}</span><span class="selo ${c.ok ? 'ok' : ''}">${c.ok ? 'encontrado' : 'aguardando'}</span></li>`).join('')}</ul>`;
  }

  function rodadaCeo() { for (let i = Math.min(S.game.stageIndex, S.stages.length - 1); i >= 0; i--) { const x = S.stages[i]; if (x && !x.extra && /^R\d/.test(x.rodada)) return x.rodada; } return 'R1'; }
  function salaControle() {
    const st = S.stage; const ov = S.ownerView || {};
    const agora = st ? `<div class="painel"><div class="etapa-cabeca" style="--area:var(--ouro)"><div class="rotulo">${esc(st.rodada)}, ${esc(st.fase)}</div><h2>${esc(st.titulo)}</h2></div>
        <h3>Você, como CEO</h3><ol class="passos" style="--area:var(--ceo)">${(st.ceo || []).map(p => `<li>${esc(p)}</li>`).join('')}</ol>
        ${(ov.cartas || []).filter(c => (st.cartas || []).includes(c.id)).map(c => `<details class="prompt"><summary>${nomeCarta(c)}: ${esc(c.titulo)} <span class="selo ok">entregue a ${c.para.map(k => areaNome(S, k)).join(', ')}</span></summary><pre>${c.fala ? esc('Fala do CEO: ' + c.fala) + '\n\n' : ''}${esc(c.texto)}</pre></details>`).join('')}
      </div>
      <div class="conceito" style="margin-top:1rem"><h3>${esc(st.conceito.nome)}</h3><p>${esc(st.conceito.texto)}</p><p class="pergunta">${esc(st.conceito.pergunta)}</p></div>`
      : `<div class="painel"><h2>O jogo ainda não começou</h2><p>Confira a preparação e dê play. A primeira foto do cockpit ("Antes") é tirada nesse momento.</p></div>`;
    const mesas = `<div class="mesas-status">${AREAS.filter(k => S.mesas[k].active).map(k => {
      const ck = (S.checks && S.checks[k]) || []; const ok = ck.filter(c => c.ok).length;
      return `<div class="ms" style="--c:${COR[k]}"><h3>${esc(S.areas[k].nome)} ${S.mesas[k].agente ? agenteSelo() : ''}</h3><div class="small muted">${S.mesas[k].agente ? 'operada por agente de IA' : `${S.mesas[k].online} aparelho(s)`} · ${S.brain.porArea[k] || 0} arquivo(s)</div>
        ${S.mesas[k].agente ? agenteFeed(k, 3, false) : ''}
        ${ck.length ? `<div style="margin:.4rem 0"><span class="selo ${ok === ck.length ? 'ok' : ''}">${ok} de ${ck.length} entregas</span></div>${checksHtml(ck)}` : '<p class="small muted" style="margin-top:.4rem">Sem entregas nesta etapa.</p>'}
        ${st ? `<p class="small" style="margin-top:.5rem"><strong>Decisão ${S.mesas[k].agente ? 'do agente' : 'do time'}:</strong> ${((S.ownerView || {}).decisoesAgora || {})[k] ? esc(S.ownerView.decisoesAgora[k]) : '<span class="muted">ainda não registrada</span>'}</p>` : ''}
        ${st && st.id === 'pitch' ? `<button class="btn mini ${S.game.spotlight === k ? 'primario' : ''}" style="margin-top:.5rem" data-spot="${k}">${S.game.spotlight === k ? 'No telão agora' : 'Chamar para o pitch'}</button>` : ''}
      </div>`; }).join('')}</div>`;
    const orders = S.orders || [];
    const dec = orders.length ? `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th class="n">Receita</th><th class="n">Margem</th><th>Parecer</th><th>Status</th><th>Alertas</th><th>Decisão</th><th>Margem vista (%)</th></tr></thead><tbody>
      ${orders.map(o => { const d = decisions[o.pedido] || {}; const cur = S.decisions[o.pedido] || {}; const dv = d.decisao !== undefined ? d.decisao : (cur.decisao || o.decisao || ''); const mv = d.margem !== undefined ? d.margem : (o.margem !== null ? (o.margem * 100).toFixed(2) : '');
        return `<tr><td><strong>${esc(o.pedido)}</strong></td><td>${esc(o.cliente || '')}</td><td class="n">${brl(o.receita) || ''}</td><td class="n" style="color:${o.margem !== null && o.margem < 0.3 ? 'var(--alerta)' : 'inherit'}">${pct(o.margem) || ''}</td><td>${esc(o.parecer || '')}</td><td>${esc(o.status || '')}</td><td class="small" style="color:var(--alerta)">${esc(o.alertas.join('; '))}</td>
        <td><select data-dec="${o.pedido}"><option value="">(sem decisão)</option>${['Aprovado', 'Revisar', 'Rejeitado'].map(x => `<option ${dv === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
        <td><input data-decm="${o.pedido}" value="${esc(mv)}" style="width:6.5rem;border:1.5px solid var(--linha);border-radius:6px;padding:.3rem .4rem"></td></tr>`; }).join('')}
      </tbody></table></div><div class="linha-acoes" style="margin-top:.7rem"><button class="btn primario" data-act="decisions">Registrar no Company Brain</button><span class="dica">Grava "${esc(rodadaCeo())} - Registro CEO.md" na pasta 05_Diretoria. A margem vista fica registrada: se o número mudar depois, a aprovação perde a validade.</span></div>`
      : '<p class="muted">Os pedidos aparecem aqui quando as mesas publicarem os registros.</p>';
    const b = S.brain;
    return `${S.game.stageIndex >= 0 ? `<div class="painel" style="margin-bottom:1rem">${trilha(true)}</div>` : ''}
      <div class="grade-2" style="align-items:start;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)">
        <div>${agora}</div>
        <div><div class="painel"><h2>Mesas nesta etapa</h2>${mesas}</div>
          <div class="painel"><h2>Company Brain</h2><p class="small muted">${b.lastScan ? `Última leitura às ${hora(b.lastScan)}` : 'Ainda não lido'} · ${b.total} arquivo(s)${b.error ? ` · <span style="color:var(--alerta)">${esc(b.error)}</span>` : ''}</p>
            <div class="linha-acoes"><button class="btn mini" data-act="scan">Ler agora</button><label class="small" style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" data-act-check="planB" ${S.game.planB ? 'checked' : ''}> Plano B: mesas podem colar texto no app</label></div>
            ${(S.parseErrors || []).length ? `<div class="aviso small"><strong>Registros com problema:</strong><br>${S.parseErrors.slice(0, 6).map(e => `${esc(e.file)}: ${esc(e.erro)}`).join('<br>')}</div>` : ''}
          </div></div>
      </div>
      <div class="painel" style="margin-top:1rem"><h2>Decisões do CEO</h2>${dec}</div>
      ${extrasPanel()}
      <div class="painel"><h2>Linha do tempo</h2>${timelineHtml()}</div>`;
  }

  // ---------- Rodadas extras ----------
  const extraForm = { modelo: null, titulo: '', geral: '', min: 5, registro: false, alvos: {}, areas: {}, todas: '', pergunta: '', opcoes: [] };
  function loadModelo(id) {
    const m = ((S.ownerView || {}).modelos || []).find(x => x.id === id);
    extraForm.modelo = m ? m.id : null;
    extraForm.titulo = m ? m.titulo : ''; extraForm.geral = m ? m.geral : ''; extraForm.min = m ? m.min : 5; extraForm.registro = m ? !!m.registro : false;
    extraForm.todas = m ? (m.todas || '') : '';
    extraForm.pergunta = m ? (m.pergunta || '') : ''; extraForm.opcoes = m ? (m.opcoes || []) : [];
    AREAS.forEach(k => { extraForm.areas[k] = m ? ((m.areas || {})[k] || m.todas || '') : ''; extraForm.alvos[k] = true; });
  }
  function extrasPanel() {
    const ov = S.ownerView || {}; const started = S.game.stageIndex >= 0;
    const ativas = AREAS.filter(k => S.mesas[k].active);
    if (!Object.keys(extraForm.alvos).length) AREAS.forEach(k => { extraForm.alvos[k] = true; });
    const lista = (ov.extras || []).map(e => `<li><strong>Extra ${e.n}:</strong> ${esc(e.titulo)} <span class="selo ${e.iniciada ? 'ok' : 'ao-vivo'}">${e.iniciada ? 'lançada' : 'na fila'}</span> <span class="small muted">${e.min} min · ${e.alvos && e.alvos.length ? e.alvos.map(k => areaNome(S, k)).join(', ') : 'todas as mesas'}</span></li>`).join('');
    return `<div class="painel" id="extras"><h2>Rodadas extras sob demanda</h2>
      <p class="muted">Lance uma pergunta ou ação nova a qualquer momento. Todas as mesas recebem uma tarefa e salvam a resposta no Company Brain. As mesas do alvo respondem; as demais avaliam o impacto na própria área. Ninguém depende de outra mesa dentro da rodada.</p>
      <div class="linha-acoes" style="margin-bottom:.9rem">${(ov.modelos || []).map(m => `<button class="btn mini ${extraForm.modelo === m.id ? 'escuro' : 'fantasma'}" data-modelo="${m.id}">${esc(m.titulo)}</button>`).join('')}<button class="btn mini ${extraForm.modelo === null && extraForm.titulo === '' ? 'escuro' : 'fantasma'}" data-modelo="">Em branco</button></div>
      <div class="grade-2" style="align-items:start">
        <div>
          <div class="campo"><label for="ex-titulo">Título</label><input id="ex-titulo" data-ex="titulo" maxlength="60" value="${esc(extraForm.titulo)}" placeholder="Ex.: Pergunta do CEO"></div>
          <div class="campo"><label for="ex-geral">Situação ou pergunta para todas as mesas</label><textarea id="ex-geral" data-ex="geral" rows="3" maxlength="600">${esc(extraForm.geral)}</textarea></div>
          <div class="campo"><label for="ex-perg">Pergunta que cada time responde no jogo</label><input id="ex-perg" data-ex="pergunta" maxlength="200" value="${esc(extraForm.pergunta)}" placeholder="Ex.: O PED-007 cabe sem prejudicar quem já comprou?">${extraForm.opcoes.length ? `<p class="dica">Opções do modelo: ${extraForm.opcoes.map(esc).join(' · ')}</p>` : ''}</div>
          <div class="campo"><label for="ex-todas">Tarefa padrão (vale para a mesa sem tarefa própria)</label><textarea id="ex-todas" data-ex="todas" rows="2" maxlength="600" placeholder="Ex.: Responda usando só o Company Brain e citando a fonte.">${esc(extraForm.todas)}</textarea></div>
          <div class="linha-acoes" style="margin-bottom:.8rem"><label class="small" for="ex-min">Duração</label><input id="ex-min" data-ex="min" type="number" min="1" max="20" value="${esc(extraForm.min)}" style="width:4.5rem;border:1.5px solid var(--linha);border-radius:6px;padding:.3rem .4rem"> <span class="small">min</span>
            <label class="small" style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" data-ex="registro" ${extraForm.registro ? 'checked' : ''}> Pedir registro de pedidos (entra no cockpit)</label></div>
          <fieldset style="border:0;padding:0;margin:0"><legend class="small" style="font-weight:650">Mesas do alvo</legend><div class="linha-acoes">${ativas.map(k => `<label class="small" style="display:flex;gap:.35rem;align-items:center"><input type="checkbox" data-ex-alvo="${k}" ${extraForm.alvos[k] !== false ? 'checked' : ''}> ${esc(S.areas[k].nome)}</label>`).join('')}</div></fieldset>
        </div>
        <div>${ativas.map(k => `<div class="campo"><label for="ex-area-${k}" style="color:${COR[k]}">Tarefa de ${esc(S.areas[k].nome)}</label><textarea id="ex-area-${k}" data-ex-area="${k}" rows="2" maxlength="600" placeholder="Vazio usa a tarefa padrão">${esc(extraForm.areas[k] || '')}</textarea></div>`).join('')}</div>
      </div>
      <div class="linha-acoes"><button class="btn primario" data-act="extra-agora" ${started ? '' : 'disabled title="Dê play primeiro"'}>Lançar agora</button><button class="btn" data-act="extra-fila" ${started ? '' : 'disabled'}>Colocar depois desta etapa</button><span class="dica">${started ? 'Lançar agora tira a foto da etapa atual e muda todas as telas.' : 'Disponível depois do play.'}</span></div>
      ${lista ? `<ul style="margin-top:.9rem">${lista}</ul>` : ''}
    </div>`;
  }

  function timelineHtml() {
    const tl = [...(S.timeline || [])].reverse();
    if (!tl.length) return '<p class="muted">Nada ainda.</p>';
    return `<ul class="linha-tempo">${tl.map(ev => `<li ${ev.area ? `data-a style="--c:${COR[ev.area] || 'var(--linha)'}"` : ''}><time>${hora(ev.at)}</time><span>${esc(ev.text)}</span></li>`).join('')}</ul>`;
  }

  function filesList(files, k) {
    if (!files.length) return '<p class="small muted">Nenhum arquivo ainda.</p>';
    return `<ul class="arquivos">${files.map(f => `<li><span><span class="nome">${esc(f.name)}</span><br><span class="tipo">${esc(f.path.split('/').slice(0, -1).join('/') || 'raiz')} · ${esc(f.kind)}</span></span><a class="btn mini fantasma" href="/api/rooms/${S.room.id}/download?k=${encodeURIComponent(k)}&path=${encodeURIComponent(f.path)}">Baixar</a></li>`).join('')}</ul>`;
  }

  function salaBrain() {
    const o = owner.get();
    const groups = ['raiz', 'conhecimento', ...AREAS, 'ceo'];
    return `<div class="grade-2" style="align-items:start">${groups.map(g => { const fs = S.files.filter(f => f.area === g); if (!fs.length) return ''; return `<div class="painel" style="border-top:5px solid ${COR[g] || 'var(--linha)'}"><h3>${esc(areaNome(S, g))}</h3>${filesList(fs, o.key)}</div>`; }).join('')}</div>`;
  }

  // ======================= MESA =======================
  function viewMesa() {
    const q = route().q; const qc = (q.get('c') || '').toUpperCase();
    if (qc) { codeStore.set(qc); history.replaceState(null, '', '#/mesa'); }
    const code = codeStore.get();
    if (!code) { go(''); return; }
    if (!hello || hello.code !== code) connectAs({ code });
    if (!S || S.role !== 'mesa') { setShell('mesa-wait', `<header class="topo">${marca()}</header><main class="pagina"><p class="muted">Entrando na mesa...</p></main>`); return; }
    const a = S.mesa;
    setShell('mesa-' + a.key, `<div style="--area:${COR[a.key]}">
      <header class="mesa-topo"><div><div class="nome">Mesa ${a.n} ${esc(a.nome)}</div><div class="ia" id="m-ia"></div></div><div style="text-align:right"><div class="relogio" data-relogio>--:--</div><div class="small" id="m-etapa"></div></div></header>
      <div class="layout-mesa"><aside class="col-trilha" id="m-trilha"></aside><main id="m-main"></main><aside id="m-lado"></aside></div></div>`);
    patch('m-ia', `IA sugerida: ${esc(a.ia)} · pasta ${esc(a.pasta)} · ${S.mesas[a.key].online} aparelho(s) conectado(s)`);
    patch('m-etapa', S.stage ? esc(S.stage.titulo) : S.game.status === 'ended' ? 'Jogo encerrado' : 'Aguardando o play');
    patch('m-trilha', S.game.stageIndex >= 0 ? trilha(false) : '');
    patch('m-main', mesaMain(a));
    patch('m-lado', mesaLado(a));
  }

  function mesaMain(a) {
    const st = S.stage;
    const ia = S.mesas[a.key] && S.mesas[a.key].agente ? `<div class="painel agente-banner">${agenteSelo()} <strong>Esta mesa está sendo jogada por um agente de IA.</strong> Ele segue as mesmas orientações abaixo, decide e salva os artefatos com dados sintéticos. Se o time chegar, peça ao mediador para devolver a mesa às pessoas.${agenteFeed(a.key, 4, false)}</div>` : '';
    return ia + mesaMainCorpo(a, st);
  }
  function mesaMainCorpo(a, st) {
    if (!st && S.game.status !== 'ended') {
      return `<div class="etapa-cabeca"><div class="rotulo">Antes de começar</div><h2>Aguardando o mediador dar play</h2></div>
        <div class="painel"><h3>Missão da mesa</h3><p>${esc(a.missao)}</p><h3>Enquanto isso</h3><ol class="passos"><li>Escolham os papéis: Líder, Piloto da IA, Guardião dos dados, Porta-voz e Auditor.</li><li>Abram a IA da mesa (${esc(a.ia)}) e confiram o acesso à pasta ${esc(a.pasta)} no Company Brain.</li><li>Deixem uma conversa nova e vazia aberta para a Prova 1.</li></ol></div>`;
    }
    if (S.game.status === 'ended' || (st && st.id === 'cockpit')) return cockpit({ mesa: a.key });
    const ins = a.instr || { passos: [], prompts: [] };
    const cartasEtapa = (a.cartas || []).filter(c => (st.cartas || []).includes(c.id));
    const cartasAntigas = (a.cartas || []).filter(c => !(st.cartas || []).includes(c.id));
    const dTxt = a.decisao ? [a.decisao.opcao, a.decisao.texto].filter(Boolean).join(' · ') + (a.decisao.porque ? `. Por quê: ${a.decisao.porque}` : '') : '[registrem a decisão do time nesta tela antes de copiar, ou escrevam a decisão aqui]';
    const promptHtml = (p, i) => { const txt = p.texto.split('{{DECISAO}}').join(dTxt); return `<details class="prompt" ${i === 0 || (p.decisao && a.decisao) ? 'open' : ''}><summary>${esc(p.label)}<button class="btn mini" data-copy="${copyId(txt)}">Copiar prompt</button></summary><pre>${esc(txt)}</pre></details>`; };
    let corpo = ''; let caixa = false;
    ins.prompts.forEach((p, i) => { if (p.decisao && !caixa) { corpo += decisaoBox(a, st, ins); caixa = true; } corpo += promptHtml(p, i); });
    if (!caixa) corpo += decisaoBox(a, st, ins);
    const rodada = /^R\d/.test(st.rodada) || st.extra;
    const fontes = (a.fontes || []).length ? `<div class="painel fontes"><h3>Fontes desta rodada</h3><p class="small muted">Arquivos de rodadas anteriores que a mesa usa agora. Nada desta rodada depende de outra mesa.</p><ul class="checks">${a.fontes.map(f => `<li class="${f.ok ? 'ok' : ''}"><span>${esc(f.nome)} <span class="small muted">· ${esc(f.areaNome)}</span></span><span class="selo ${f.ok ? 'ok' : ''}">${f.ok ? 'no Company Brain' : 'não encontrado'}</span></li>`).join('')}</ul><p class="dica" style="margin-top:.5rem">${a.fontes.some(f => !f.ok) ? 'Fonte ausente não trava a mesa: a IA usa a regra do Manual e registra a lacuna.' : 'O botão "Copiar contexto" leva essas fontes para a IA.'}</p></div>` : '';
    return `<div class="etapa-cabeca"><div class="rotulo">${esc(st.rodada)}, ${esc(st.fase)}</div><h2>${esc(st.titulo)}</h2>${rodada ? '<p class="regra">A mesa trabalha sozinha nesta rodada: a própria carta e o que já estava no Company Brain. O que vocês salvarem agora, as outras mesas usam na próxima.</p>' : ''}</div>
      ${st.extra ? `<article class="carta nova extra-aviso"><div class="cab"><h3>Rodada extra lançada pelo mediador</h3><span class="letra" aria-hidden="true">+</span></div>${st.extra.geral ? `<p>${esc(st.extra.geral)}</p>` : ''}<p class="dica">${st.extra.alvos && st.extra.alvos.length ? `Alvo: ${st.extra.alvos.map(k => areaNome(S, k)).join(', ')}. As demais mesas avaliam o impacto na própria área, sem esperar o alvo.` : 'Todas as mesas respondem, cada uma sozinha.'} A instrução também está na pasta ${esc(a.pasta)}/Caixa de entrada.</p></article>` : ''}
      ${cartasEtapa.map(c => `<article class="carta nova"><div class="cab"><h3>Carta da rodada: ${esc(c.titulo)}</h3><span class="letra" aria-hidden="true">${esc(c.rodada || '')}</span></div>${c.fala ? `<p class="muted">${esc(c.fala)}</p>` : ''}<pre>${esc(c.texto)}</pre><div class="linha-acoes" style="margin-top:.6rem"><button class="btn mini" data-copy="${copyId(c.texto)}">Copiar carta</button><span class="dica">Só a sua mesa recebeu. Também está na pasta ${esc(a.pasta)}/Caixa de entrada.</span></div></article>`).join('')}
      ${fontes}
      <div class="painel"><h3>O que fazer agora</h3><ol class="passos">${ins.passos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
        ${corpo}
        ${st.id === 'pitch' ? '<p class="dica" style="margin-top:.8rem">Os arquivos da mesa estão ao lado, prontos para abrir durante o pitch.</p>' : ''}
      </div>
      ${cartasAntigas.length ? `<details class="prompt"><summary>Cartas anteriores (${cartasAntigas.length})</summary><pre>${cartasAntigas.map(c => `${nomeCarta(c)}: ${c.titulo}\n${c.texto}`).map(esc).join('\n\n')}</pre></details>` : ''}
      <div class="conceito" style="margin-top:1rem"><h3>Aprendizado da etapa: ${esc(st.conceito.nome)}</h3><p>${esc(st.conceito.texto)}</p><p class="pergunta">Para apresentar: ${esc(st.conceito.pergunta)}</p></div>`;
  }

  // ---------- Decisão do time ----------
  const decForm = { stage: null, opcao: '', texto: '', porque: '', editando: false };
  function decisaoBox(a, st, ins) {
    const d = ins.decisao; if (!d) return '';
    if (decForm.stage !== st.id) Object.assign(decForm, { stage: st.id, opcao: '', texto: '', porque: '', editando: false });
    const reg = a.decisao;
    if (reg && !decForm.editando) return `<div class="decisao-time feita"><div class="rot">O time decidiu</div><p class="perg">${esc(d.pergunta)}</p><p class="resp">${esc([reg.opcao, reg.texto].filter(Boolean).join(' · '))}</p>${reg.porque ? `<p class="small">Por quê: ${esc(reg.porque)}</p>` : ''}
      <div class="linha-acoes"><span class="selo ok">registrada no jogo e no Company Brain</span><button class="btn mini fantasma" data-act="dec-mudar">Mudar a decisão</button></div><p class="dica" style="margin-top:.4rem">A decisão já está dentro do Prompt 2.</p></div>`;
    return `<div class="decisao-time"><div class="rot">O time decide</div><p class="perg">${esc(d.pergunta)}</p>
      ${d.opcoes.length ? `<div class="opcoes" role="radiogroup" aria-label="${esc(d.pergunta)}">${d.opcoes.map(o => `<label class="opcao"><input type="radio" name="dec-op" data-dec-op value="${esc(o)}" ${decForm.opcao === o ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>` : ''}
      <div class="campo"><label for="dec-texto">${d.opcoes.length ? 'Outra resposta (opcional)' : 'Resposta do time'}</label><input id="dec-texto" data-tdec="texto" maxlength="400" value="${esc(decForm.texto)}"></div>
      <div class="campo"><label for="dec-porque">Por quê (1 frase)</label><input id="dec-porque" data-tdec="porque" maxlength="400" value="${esc(decForm.porque)}"></div>
      <div class="linha-acoes"><button class="btn primario" data-act="dec-registrar">Registrar decisão no jogo</button><span class="dica">A decisão entra no Prompt 2 e fica salva na pasta da mesa.</span></div></div>`;
  }

  function mesaLado(a) {
    const st = S.stage;
    const ck = S.checks && S.checks[a.key];
    const meus = S.files.filter(f => f.area === a.key && f.kind !== 'kit');
    const outras = AREAS.filter(k => k !== a.key && S.mesas[k].active).map(k => { const c = (S.checks && S.checks[k]) || []; const ok = c.filter(x => x.ok).length; return `<div class="m" style="--c:${COR[k]}"><strong>${esc(S.areas[k].nome)}</strong>${S.mesas[k].agente ? ' <span class="small muted">· agente IA</span>' : ''}<br><span class="small">${c.length ? `${ok} de ${c.length} entregas` : 'sem entregas'}${(S.decididas || {})[k] ? ' · decidiu' : ''}</span></div>`; }).join('');
    const code = codeStore.get();
    return `<div class="painel"><h3>Salvar no Company Brain</h3>
        <p class="small">Pasta da mesa: <strong>${esc(a.pasta)}</strong>. Peça à IA para salvar lá; se ela não puder, o Guardião cria o arquivo com o texto da IA.</p>
        ${st && st.id !== 'cockpit' ? checksHtml(ck) : '<p class="small muted">Nada pendente.</p>'}
        ${(S.parseErrors || []).length ? `<div class="aviso small">${S.parseErrors.slice(0, 4).map(e => `${esc(e.file.split('/').pop())}: ${esc(e.erro)}`).join('<br>')}</div>` : ''}
      </div>
      <div class="painel"><h3>Recuperar do Company Brain</h3>
        <p class="small muted">Se a IA não lê a pasta pelo conector, copie o contexto e cole na conversa. É o que um RAG faria sozinho.</p>
        <div class="linha-acoes"><button class="btn mini escuro" data-act="ctx">Copiar contexto</button><button class="btn mini" data-act="mscan">Atualizar leitura</button></div>
        <p class="dica" style="margin-top:.4rem">${S.brain.lastScan ? `Lido às ${hora(S.brain.lastScan)}` : ''}</p>
      </div>
      ${outras ? `<div class="painel"><h3>Outras mesas nesta etapa</h3><p class="small muted">Só para acompanhar: nesta rodada vocês não dependem delas.</p><div class="outras">${outras}</div></div>` : ''}
      <div class="painel"><h3>Arquivos da mesa</h3>${filesList(meus, code)}
        <details class="prompt"><summary>Conhecimento e kit da mesa</summary><div style="padding:0 1rem 1rem">${filesList(S.files.filter(f => f.area === 'conhecimento' || (f.area === a.key && f.kind === 'kit')), code)}</div></details>
      </div>
      ${S.game.planB ? `<div class="painel"><h3>Plano B: colar no Company Brain</h3><p class="small muted">Só se a IA e a mesa não conseguirem salvar na pasta. O jogo grava o texto na pasta ${esc(a.pasta)}.</p>
        <div class="campo"><label for="pb-nome">Nome do arquivo</label><input id="pb-nome" placeholder="${esc((ck && ck[0] && ck[0].nome) || 'R1 - Registro.md')}"></div><div class="campo"><label for="pb-texto">Texto gerado pela IA</label><textarea id="pb-texto" rows="6"></textarea></div><button class="btn mini escuro" data-act="planB">Salvar no Company Brain</button></div>` : ''}
      <details class="prompt"><summary>Prompt de instalação da mesa<button class="btn mini" data-copy="${copyId(a.install)}">Copiar</button></summary><pre>${esc(a.install)}</pre></details>`;
  }

  // ======================= TELÃO =======================
  function viewTelao() {
    const q = route().q; const qc = (q.get('c') || '').toUpperCase();
    const o = owner.get();
    if (qc) { codeStore.set(qc); }
    const h = !qc && o ? { roomId: o.id, ownerKey: o.key } : { code: qc || codeStore.get() };
    if (!h.code && !h.ownerKey) { go(''); return; }
    if (!hello || JSON.stringify(hello) !== JSON.stringify(h)) connectAs(h);
    setShell('telao', `<div class="telao"><div class="cabeca"><div><div id="t-sala" class="muted" style="color:#BDB5DE"></div><div class="etapa-grande" id="t-etapa">Company Brain</div></div><div class="relogio" data-relogio>--:--</div></div><div id="t-meio"></div><div id="t-pe"></div></div>`);
    if (!S) return;
    const st = S.stage;
    patch('t-sala', `${esc(S.room.name)}${st ? ` · ${esc(st.rodada)}, ${esc(st.fase)}` : ''}`);
    patch('t-etapa', st ? esc(st.titulo) : S.game.status === 'ended' ? 'Cockpit executivo' : 'Company Brain');
    let meio = '';
    if (!st && S.game.status !== 'ended') {
      meio = `<div class="meio"><div class="conceito"><h3>Como entrar</h3><p>Abra <strong>${esc(((config && config.publicUrl) || location.origin).replace(/^https?:\/\//, ''))}</strong> e digite o código da sua mesa.</p><p class="pergunta">Se uma IA começasse amanhã na sua empresa, ela saberia como vocês trabalham?</p></div>
        <div class="colunas-mesa">${AREAS.filter(k => S.mesas[k].active).map(k => S.mesas[k].agente ? `<div class="cm ia" style="--c:${COR[k]}"><h3>${esc(S.areas[k].nome)}</h3>${agenteSelo()}<p class="estado" style="margin-top:.5rem">Um agente de IA joga esta mesa e salva os artefatos com dados sintéticos.</p></div>` : `<div class="cm" style="--c:${COR[k]}"><h3>${esc(S.areas[k].nome)}</h3>${S.mesas[k].code ? `<div class="wide" style="font-size:2rem;font-weight:860;letter-spacing:.05em">${esc(S.mesas[k].code)}</div><img alt="" style="width:100%;max-width:140px;border-radius:6px;margin-top:.4rem" src="/api/qr?t=${encodeURIComponent(joinUrl(S.mesas[k].code))}">` : ''}<div class="estado">${S.mesas[k].online} aparelho(s)</div></div>`).join('')}</div></div>`;
    } else if (S.game.telaoGrafo) {
      const nIA = (S.files || []).filter(f => f.agente && f.kind !== 'decisao').length;
      meio = `<div><div class="conceito" style="margin-bottom:1rem"><h3>Grafo do Company Brain</h3><p>Cada nó é um arquivo salvo por uma mesa. Os de borda tracejada, com o prefixo IA, foram criados pelos agentes de IA nas mesas sem pessoas (${nIA} até agora).</p></div><div id="t-grafo"></div></div>`;
    } else if (S.game.status === 'ended' || st.id === 'cockpit') {
      meio = cockpit({ telao: true });
    } else if (st.id === 'pitch' && S.game.spotlight) {
      const k = S.game.spotlight; const fs = (S.spotlightFiles || []).map(name => ({ name }));
      meio = `<div class="holofote" style="--c:${COR[k]}"><div><div class="muted" style="color:#CFC8EA">Pitch agora</div><div class="etapa-grande">Mesa ${S.areas[k].n} ${esc(S.areas[k].nome)}</div><div class="relogio" data-holofote>02:00</div></div>
        <div><h3 style="color:var(--ouro);margin-bottom:.5rem">O que a mesa publicou</h3><ul class="arquivos" style="color:#fff">${fs.map(f => `<li><span>${esc(f.name)}</span></li>`).join('') || '<li>Nenhum arquivo ainda</li>'}</ul>
        ${(S.learnings || []).filter(l => l.area === k).slice(-2).map(l => `<p class="voz" style="--c:${COR[k]}">"${esc(l.text)}"</p>`).join('')}</div></div>`;
    } else {
      const cartas = (S.telaoCartas || []).filter(c => c.fala);
      meio = `<div class="meio"><div class="conceito"><h3>${esc(st.conceito.nome)}</h3>${st.extra && st.extra.geral ? `<p class="pergunta" style="border:0;padding-top:0;margin-top:0;color:#fff">${esc(st.extra.geral)}</p>` : ''}<p>${esc(st.conceito.texto)}</p><p class="pergunta">${esc(st.conceito.pergunta)}</p>${cartas.map(c => `<p class="pergunta">${esc(c.fala)}</p>`).join('')}${st.rodada && /^R\d/.test(st.rodada) ? '<p class="small" style="color:#CFC8EA;margin-top:.6rem">Cada mesa recebeu a própria carta e trabalha sozinha. O que for salvo agora vira fonte da próxima rodada.</p>' : ''}</div>
        <div class="colunas-mesa">${AREAS.filter(k => S.mesas[k].active).map(k => { const c = (S.checks && S.checks[k]) || []; return `<div class="cm ${S.mesas[k].agente ? 'ia' : ''}" style="--c:${COR[k]}"><h3>${esc(S.areas[k].nome)}</h3>${S.mesas[k].agente ? `${agenteSelo()}${agenteFeed(k, 3, true)}` : `<div class="estado">${S.mesas[k].online} aparelho(s)</div>`}<div style="display:grid;gap:.3rem;margin-top:.5rem">${(S.decididas || {})[k] !== undefined ? `<span class="selo ${(S.decididas || {})[k] ? 'ok' : ''}">${(S.decididas || {})[k] ? 'Decisão registrada' : 'Decidindo'}</span>` : ''}${c.map(x => `<span class="selo ${x.ok ? 'ok' : ''}">${esc(x.nome.replace(/\.md$/, ''))}</span>`).join('') || '<span class="estado">sem entregas</span>'}</div></div>`; }).join('')}</div></div>`;
    }
    patch('t-meio', meio);
    if (S.game.telaoGrafo && document.getElementById('t-grafo')) CompanyBrainGraph.mount(document.getElementById('t-grafo'), S);
    patch('t-pe', S.game.stageIndex >= 0 ? `<div style="background:var(--branco);border-radius:var(--r-l);padding:1rem 1.2rem;color:var(--tinta)">${trilha(true)}</div>` : '');
  }

  // ======================= COCKPIT =======================
  function kpi(l, v, b, cls) { return `<div class="kpi ${cls || ''}"><div class="l">${l}</div><div class="v">${v}</div>${b ? `<div class="b">${b}</div>` : ''}</div>`; }
  function barChart(orders) {
    const data = orders.filter(o => o.margem !== null);
    if (!data.length) return '<p class="muted">O gráfico aparece quando houver receita e custo previstos.</p>';
    const W = 640, H = 230, pad = 34, max = Math.max(0.5, ...data.map(o => o.margem)) * 1.1;
    const bw = Math.min(60, (W - pad * 2) / data.length * 0.6); const step = (W - pad * 2) / data.length;
    const y = v => H - pad - (v / max) * (H - pad * 2);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Margem prevista por pedido">
      <line x1="${pad}" x2="${W - pad / 2}" y1="${y(0)}" y2="${y(0)}" stroke="#B9BDCC"/>
      <line x1="${pad}" x2="${W - pad / 2}" y1="${y(0.3)}" y2="${y(0.3)}" stroke="#C2410C" stroke-dasharray="5 4"/><text x="${W - pad / 2}" y="${y(0.3) - 6}" text-anchor="end" font-size="12" fill="#C2410C">mínimo 30%</text>
      ${data.map((o, i) => { const x = pad + i * step + (step - bw) / 2; const yy = y(Math.max(0, o.margem)); return `<rect x="${x}" y="${yy}" width="${bw}" height="${y(0) - yy}" rx="3" fill="${o.margem < 0.3 ? '#C2410C' : '#1D1A2B'}"/><text x="${x + bw / 2}" y="${yy - 6}" text-anchor="middle" font-size="12" font-weight="700" fill="#1D1A2B">${(o.margem * 100).toFixed(1).replace('.', ',')}%</text><text x="${x + bw / 2}" y="${H - pad + 16}" text-anchor="middle" font-size="11" fill="#565170">${o.pedido}</text>`; }).join('')}
    </svg>`;
  }
  function lineChart(snaps) {
    const pts = snaps.map((s, i) => ({ i, v: s.kpis ? s.kpis.margemAncora : null, l: s.label })).filter(p => p.v !== null && p.v !== undefined);
    if (pts.length < 2) return '<p class="muted">A evolução da margem do PED-001 aparece depois de duas fotos com o pedido calculado.</p>';
    const W = 640, H = 200, pad = 36; const n = snaps.length - 1 || 1;
    const x = i => pad + (i / n) * (W - pad * 2); const max = 0.45, min = 0.15; const y = v => H - pad - ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (H - pad * 2);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Margem do PED-001 em cada foto">
      <line x1="${pad}" x2="${W - pad}" y1="${y(0.3)}" y2="${y(0.3)}" stroke="#C2410C" stroke-dasharray="5 4"/><text x="${W - pad}" y="${y(0.3) - 6}" text-anchor="end" font-size="12" fill="#C2410C">30%</text>
      <polyline fill="none" stroke="#F2A900" stroke-width="4" stroke-linejoin="round" points="${pts.map(p => `${x(p.i)},${y(p.v)}`).join(' ')}"/>
      ${pts.map(p => `<circle cx="${x(p.i)}" cy="${y(p.v)}" r="6" fill="#1D1A2B"/><text x="${x(p.i)}" y="${y(p.v) - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="#1D1A2B">${(p.v * 100).toFixed(2).replace('.', ',')}%</text>`).join('')}
    </svg>`;
  }
  function stageOfLearning(l) {
    if (l.stage) return l.stage;
    const n = l.name || ''; if (/check-?in/i.test(n)) return 'conexao'; if (/pitch/i.test(n)) return 'pitch';
    return ({ 1: 'r1', 2: 'r2', 3: 'r3', 4: 'r4' })[Math.floor(l.rank)] || 'r1';
  }

  function cockpit(opts) {
    const k = S.kpis || {}; const allSnaps = S.snapshots || []; const orders = S.orders || [];
    const sig = x => { const q = x.kpis || {}; return [q.pipeline, q.carteira, q.receitaRealizada, q.resultado, q.caixa, q.margemAncora, x.arquivos].join('|'); };
    const snaps = allSnaps.filter((x, i) => i === 0 || sig(x) !== sig(allSnaps[i - 1]));
    const first = snaps[0] && snaps[0].kpis; const o = owner.get();
    const destaque = k.resultado !== null && k.resultado !== undefined ? kpi('Resultado realizado', val(k.resultado, brl), `margem ${pct(k.margemRealizada) || 'sem dados'} · receita menos custo real`, 'destaque')
      : kpi('Carteira aprovada', val(k.carteira, brl), `${k.carteiraN || 0} pedido(s) aceitos e aprovados`, 'destaque');
    const areasPerf = AREAS.filter(a => S.mesas[a].active).map(a => {
      const all = Object.values(S.allChecks || {}).flatMap(x => x[a] || []); const ok = all.filter(x => x.ok).length;
      const fs = S.files.filter(f => f.area === a && !['kit', 'carta'].includes(f.kind)).length; const ls = (S.learnings || []).filter(l => l.area === a).length;
      return `<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COR[a]};margin-right:.4rem"></span>${esc(S.areas[a].nome)}${S.mesas[a].agente ? ' <span class="small muted">· agente IA</span>' : ''}</td><td class="n">${fs}</td><td class="n">${ok} de ${all.length}</td><td class="n">${ls}</td></tr>`; }).join('');
    const alerts = orders.filter(x => x.alertas.length);
    const learnBlocks = S.stages.map(st => {
      const vozes = (S.learnings || []).filter(l => stageOfLearning(l) === st.id);
      return `<div class="aprendizado"><div class="etq">${esc(st.conceito.nome)}<div class="small muted" style="font-stretch:100%;font-weight:500">${esc(st.titulo)}</div></div><div><p class="small">${esc(st.conceito.texto)}</p>${vozes.map(v => `<p class="voz" style="--c:${COR[v.area]}"><strong>${esc(areaNome(S, v.area))}:</strong> ${esc(v.text)}</p>`).join('')}</div></div>`;
    }).join('');
    const decBlocks = S.stages.map(st => {
      const ds = (S.decisoesMesas || []).filter(d => d.stage === st.id);
      if (!ds.length) return '';
      return `<div class="aprendizado"><div class="etq">${esc(st.titulo)}<div class="small muted" style="font-stretch:100%;font-weight:500">${esc(ds[0].pergunta && ds.every(x => x.pergunta === ds[0].pergunta) ? ds[0].pergunta : 'Pergunta de cada mesa')}</div></div><div>${ds.map(d => `<p class="voz" style="--c:${COR[d.area]}"><strong>${esc(areaNome(S, d.area))}${d.agente ? ' (agente IA)' : ''}:</strong> ${esc(d.resposta)}${ds.every(x => x.pergunta === ds[0].pergunta) ? '' : ` <span class="small muted">(${esc(d.pergunta)})</span>`}</p>`).join('')}</div></div>`;
    }).join('');
    const sugest = (S.perguntas || []).map(p => `<button class="btn mini fantasma" data-ragq="${esc(p)}">${esc(p)}</button>`).join('');
    const r = rag.res;
    return `<div class="cockpit">
      <div class="cockpit-cabeca"><div><h2 style="font-size:clamp(1.6rem,3vw,2.3rem)">Cockpit executivo</h2><p class="muted" style="${opts.telao ? 'color:#CFC8EA' : ''}">${allSnaps.length} foto(s) do painel · ${S.brain.total} arquivo(s) no Company Brain · sem dados significa ainda não registrado</p></div>
        ${opts.owner && o ? `<div class="linha-acoes"><a class="btn mini" href="/api/rooms/${S.room.id}/relatorio.csv?k=${o.key}">Baixar pedidos (CSV)</a><a class="btn mini" href="/api/rooms/${S.room.id}/relatorio.json?k=${o.key}">Baixar relatório (JSON)</a></div>` : ''}</div>
      <div class="kpis">${destaque}
        ${kpi('Receita realizada', val(k.receitaRealizada, brl), `${k.entreguesN || 0} pedido(s) entregues completos`)}
        ${kpi('Caixa líquido', val(k.caixa, brl), 'recebido menos pago; caixa não é resultado')}
        ${kpi('Carteira aprovada', val(k.carteira, brl), `${k.carteiraN || 0} pedido(s)`)}
        ${kpi('Propostas em aberto', val(k.pipeline, brl), `${k.pipelineN || 0} pedido(s)`)}
        ${kpi('Conversão', val(k.conversao, pct), k.conversaoBase ? `${k.conversaoBase} decididos` : '')}
        ${kpi('Pontualidade', val(k.pontualidade, pct), k.pontualidadeBase ? `${k.pontualidadeBase} entregues no prazo` : '')}
        ${kpi('Satisfação', val(k.satisfacao, dec), `amostra: ${k.satisfacaoN || 0} nota(s)`)}
        ${kpi('Alertas ativos', val(k.alertas, x => String(x)), alerts.length ? alerts.map(x => x.pedido).join(', ') : 'nenhum pedido com alerta')}
      </div>
      <div class="grade-2" style="align-items:start">
        <div class="painel grafico"><h3>Margem prevista por pedido</h3>${barChart(orders)}</div>
        <div class="painel grafico"><h3>Margem do PED-001 a cada foto</h3>${lineChart(snaps)}</div>
      </div>
      <div class="painel"><h3>Antes e depois</h3><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Foto</th><th>Hora</th><th class="n">Propostas</th><th class="n">Carteira</th><th class="n">Receita real.</th><th class="n">Resultado</th><th class="n">Caixa</th><th class="n">Margem PED-001</th><th class="n">Arquivos</th></tr></thead><tbody>
        ${snaps.map(s => { const q = s.kpis || {}; return `<tr><td>${esc(s.label)}</td><td>${hora(s.at)}</td><td class="n">${brl(q.pipeline) || 'sem dados'}</td><td class="n">${brl(q.carteira) || 'sem dados'}</td><td class="n">${brl(q.receitaRealizada) || 'sem dados'}</td><td class="n">${brl(q.resultado) || 'sem dados'}</td><td class="n">${brl(q.caixa) || 'sem dados'}</td><td class="n">${pct(q.margemAncora) || 'sem dados'}</td><td class="n">${s.arquivos}</td></tr>`; }).join('') || '<tr><td colspan="9" class="muted">As fotos são tiradas automaticamente no play e no fim de cada etapa.</td></tr>'}
        <tr><td><strong>Agora</strong></td><td>${hora(Date.now())}</td><td class="n"><strong>${brl(k.pipeline) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.carteira) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.receitaRealizada) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.resultado) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.caixa) || 'sem dados'}</strong></td><td class="n"><strong>${pct(k.margemAncora) || 'sem dados'}</strong></td><td class="n"><strong>${S.files.filter(f => (AREAS.includes(f.area) || f.area === 'ceo') && !['kit', 'carta'].includes(f.kind)).length}</strong></td></tr>
      </tbody></table></div>${first ? '' : ''}</div>
      <div class="grade-2" style="align-items:start">
        <div class="painel"><h3>Desempenho das áreas</h3><table class="tabela"><thead><tr><th>Área</th><th class="n">Arquivos</th><th class="n">Entregas</th><th class="n">Aprendizados</th></tr></thead><tbody>${areasPerf}</tbody></table></div>
        <div class="painel"><h3>Riscos e alertas</h3>${alerts.length ? `<ul class="alertas-lista">${alerts.map(x => `<li><strong>${esc(x.pedido)}</strong>: ${esc(x.alertas.join('; '))}</li>`).join('')}</ul>` : '<p class="muted">Nenhum alerta nos pedidos registrados.</p>'}</div>
      </div>
      <div class="painel"><h3>Pedidos (versão vigente no Company Brain)</h3><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th>Status</th><th>Decisão</th><th class="n">Receita</th><th class="n">Custo prev.</th><th class="n">Margem</th><th class="n">Custo real</th><th class="n">Recebido</th><th class="n">Pago</th><th class="n">Entrega</th><th class="n">Nota</th></tr></thead><tbody>
        ${orders.map(x => `<tr><td><strong>${esc(x.pedido)}</strong></td><td>${esc(x.cliente || '')}</td><td>${esc(x.status || '')}</td><td>${esc(x.decisao || '')}</td><td class="n">${brl(x.receita) || ''}</td><td class="n">${brl(x.custo) || ''}</td><td class="n">${pct(x.margem) || ''}</td><td class="n">${brl(x.custo_real) || ''}</td><td class="n">${brl(x.recebido) || ''}</td><td class="n">${brl(x.pago) || ''}</td><td class="n">${x.dia_entrega ? 'dia ' + x.dia_entrega : ''}</td><td class="n">${x.nota || ''}</td></tr>`).join('') || '<tr><td colspan="12" class="muted">Nenhum registro de pedido ainda.</td></tr>'}
      </tbody></table></div></div>
      <div class="painel"><h3>Pergunte ao Company Brain</h3>
        <p class="small muted">Demonstração de RAG com os arquivos que as mesas publicaram.</p>
        <div class="passos-rag"><div><strong>1. Indexar</strong>os documentos viram trechos</div><div><strong>2. Recuperar</strong>buscamos os trechos mais parecidos com a pergunta</div><div><strong>3. Aumentar</strong>os trechos entram no prompt</div><div><strong>4. Gerar</strong>a IA responde citando as fontes</div></div>
        <form id="rag-form" class="linha-acoes" style="margin-bottom:.6rem"><input id="rag-q" style="flex:1;min-width:240px;border:1.5px solid var(--linha);border-radius:999px;padding:.6rem 1rem" placeholder="Ex.: Por que a margem do PED-001 caiu?" value="${esc(rag.q)}"><button class="btn primario" type="submit" ${rag.busy ? 'disabled' : ''}>${rag.busy ? 'Buscando...' : 'Perguntar'}</button></form>
        <div class="linha-acoes" style="margin-bottom:.8rem">${sugest}</div>
        ${r ? `<p class="small muted">${r.docs} documento(s) indexados em ${r.chunks} trecho(s). Recuperados ${r.hits.length}.</p>
          ${r.answer ? `<div class="painel" style="border-color:var(--ouro);margin-bottom:.8rem"><h3>Resposta da IA (${esc(S.llm || '')})</h3><pre style="white-space:pre-wrap;font-family:inherit;margin:0">${esc(r.answer)}</pre></div>` : ''}
          ${r.error ? `<div class="aviso">${esc(r.error)}</div>` : ''}
          ${r.hits.map(h => `<div class="rag-trecho"><div class="src">[${h.n}] ${esc(h.path)} · relevância ${String(h.score).replace('.', ',')}</div><div class="small">${esc(h.text)}</div></div>`).join('') || '<p class="muted">Nenhum trecho relevante. Tente outras palavras.</p>'}
          <details class="prompt"><summary>Prompt aumentado (cole em qualquer IA)<button class="btn mini" data-copy="${copyId(r.prompt)}">Copiar</button></summary><pre>${esc(r.prompt)}</pre></details>` : ''}
      </div>
      ${decBlocks ? `<div class="painel"><h3>Decisões das mesas</h3><p class="small muted">O que cada time decidiu em cada etapa, registrado no jogo e no Company Brain.</p><div class="aprendizados">${decBlocks}</div></div>` : ''}
      <div class="painel"><h3>O que aprendemos sobre Company Brain</h3><div class="aprendizados">${learnBlocks}</div></div>
      <div class="grade-2" style="align-items:start">
        <div class="painel"><h3>Linha do tempo</h3>${timelineHtml()}</div>
        <div class="painel"><h3>Desafio de 7 dias</h3><table class="tabela"><tbody>${(S.desafio || []).map(([d, t]) => `<tr><td><strong>${esc(d)}</strong></td><td>${esc(t)}</td></tr>`).join('')}</tbody></table></div>
      </div>
    </div>`;
  }

  // ======================= JOGUE EM CASA =======================
  function viewCasa() {
    const dls = [
      ['Guia_Simule_em_Casa.docx', 'Guia Simule em casa', 'Passo a passo de 60 a 90 minutos com a sua IA, prompts, cartas e gabarito.', true],
      ['Kit_Company_Brain.zip', 'Kit completo', 'Pasta da empresa pronta, planilha, kits das mesas, cartões, cartas e o guia.', true],
      ['Manual_AfroConnect.docx', 'Manual da AfroConnect', 'O conhecimento da empresa que a IA precisa ler (código BAOBA-26).'],
      ['Planilha_AfroConnect.xlsx', 'Planilha oficial', 'Pedidos, painel automático, diário e fotos das rodadas.'],
      ['Playbook_Company_Brain.docx', 'Playbook do Company Brain', 'Para organizar o jogo com um grupo: preparação, roteiro e recursos.'],
      ['Cartoes_das_Mesas.docx', 'Cartões das mesas', 'Frente: o que fazer em cada rodada. Verso: prompts para copiar.'],
      ['Cartas_do_Jogo.docx', 'Cartas do jogo', 'Uma carta por mesa em cada rodada, mais os modelos de rodada extra.'],
    ];
    setShell('casa', `<header class="topo">${marca()}<a class="btn mini fantasma" href="#/">Início</a></header>
      <main class="pagina">
        <h1>Jogue em casa</h1>
        <p class="muted" style="font-size:1.1rem">Dois caminhos para viver o Company Brain sozinho, em dupla ou com a família.</p>
        <div class="caminhos" style="margin:1.4rem 0 2rem">
          <div class="painel"><h2>Só com a sua IA</h2><p>Baixe o guia e o kit. Você cria a pasta da empresa, abre uma conversa por área na sua IA e segue as cartas. Não precisa deste aplicativo.</p><a class="btn primario" href="downloads/Guia_Simule_em_Casa.docx">Baixar o guia</a></div>
          <div class="painel"><h2>Com este aplicativo</h2><p>Crie uma sala, conecte uma pasta (local, Google Drive, OneDrive ou GitHub) e abra as quatro mesas em abas. O app conduz as etapas e monta o cockpit.</p><button class="btn escuro" data-act="solo">Criar sala para jogar em casa</button></div>
        </div>
        <h2 style="margin-bottom:.8rem">Downloads</h2>
        <div class="downloads">${dls.map(([f, t, d, p]) => `<div class="dl ${p ? 'principal' : ''}"><span class="ext">${f.split('.').pop().toUpperCase()}</span><h3>${esc(t)}</h3><p class="small">${esc(d)}</p><a class="btn mini" href="downloads/${f}" download>Baixar</a></div>`).join('')}</div>
        <div class="painel" style="margin-top:2rem"><h2>Como funciona em casa</h2><ol class="passos" style="--area:var(--tinta)">
          <li>Crie a pasta da empresa (o kit traz pronta) e coloque o Manual na subpasta 00_Conhecimento.</li>
          <li>Abra uma conversa vazia na IA e faça a pergunta da Prova 1. Depois abra uma conversa por área, anexe o Manual e cole o prompt de instalação.</li>
          <li>Siga as rodadas: cada área publica um documento e um registro na pasta antes de passar a vez.</li>
          <li>No fim, faça o papel do CEO: cole os registros numa conversa nova e peça o diagnóstico, citando as fontes.</li>
          <li>Leve para o seu negócio com o desafio de 7 dias.</li>
        </ol></div>
      </main>`);
  }

  // ======================= RENDER =======================
  function render() {
    const r = route();
    if (r.path === 'live' || (!r.path && location.pathname === '/live')) {
      setShell('live', '<main id="live-root"></main>');
      window.CompanyBrainLive.mount(document.getElementById('live-root'), marca(true, '/'));
      return;
    }
    if (r.path === 'entrar') { const c = (r.q.get('c') || '').toUpperCase(); if (c) { socket.emit('hello', { code: c }, res => { if (res && res.ok) { codeStore.set(c); hello = { code: c }; go(res.role === 'telao' ? 'telao' : 'mesa'); } else { toast('Código não encontrado'); go(''); } }); return; } }
    try {
      if (r.path === 'criar') return viewCriar();
      if (r.path === 'sala') return viewSala();
      if (r.path === 'mesa') return viewMesa();
      if (r.path === 'telao') return viewTelao();
      if (r.path === 'casa') return viewCasa();
      return viewEntrada();
    } catch (e) { console.error(e); }
  }
  window.addEventListener('hashchange', () => { shell = ''; render(); });

  // ---------- Ações ----------
  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-act],[data-copy],[data-tab],[data-prov],[data-oauth],[data-spot],[data-ragq],[data-modelo],[data-operador]');
    if (!t) return;
    if (t.dataset.copy) { e.preventDefault(); e.stopPropagation(); return copy(COPY.get(t.dataset.copy) || ''); }
    if (t.dataset.tab) { ownerTab = t.dataset.tab; regions.clear(); return render(); }
    if (t.dataset.prov) { provSel = t.dataset.prov; return render(); }
    if (t.dataset.oauth) {
      e.preventDefault(); const o = owner.get(); const input = document.getElementById('root-' + t.dataset.oauth);
      location.href = `/auth/${t.dataset.oauth}/start?room=${o.id}&key=${o.key}&rootName=${encodeURIComponent(input ? input.value : '')}`; return;
    }
    if (t.dataset.spot) { const r = await emit('admin:spotlight', { area: S.game.spotlight === t.dataset.spot ? null : t.dataset.spot }); if (!r.ok) toast(r.erro); return; }
    if (t.dataset.ragq) { rag.q = t.dataset.ragq; return doRag(); }
    if (t.dataset.operador) { const r = await emit('admin:operador', { area: t.dataset.operador, agente: t.dataset.agente === '1' }); if (!r.ok) toast(r.erro); else toast(t.dataset.agente === '1' ? 'O agente de IA assumiu a mesa' : 'A mesa voltou para as pessoas'); return; }
    if (t.dataset.modelo !== undefined) { loadModelo(t.dataset.modelo); regions.delete('s-corpo'); return render(); }
    const act = t.dataset.act; let r;
    switch (act) {
      case 'start': r = await emit('admin:start'); if (r.ok) { ownerTab = 'controle'; } break;
      case 'next': if (S.game.stageIndex >= S.stages.length - 1 && !confirm('Encerrar o jogo?')) return; r = await emit('admin:next'); break;
      case 'prev': r = await emit('admin:prev'); break;
      case 'pause': r = await emit('admin:pause'); break;
      case 'resume': r = await emit('admin:resume'); break;
      case 'scan': r = await emit('admin:scan'); if (r.ok) toast('Company Brain lido'); break;
      case 'seed': t.disabled = true; t.textContent = 'Gravando...'; r = await emit('admin:seed'); if (r.ok) toast('Estrutura criada no Company Brain'); break;
      case 'conn-local': r = await emit('admin:storage', { provider: 'local', config: { folder: document.getElementById('local-folder').value } }); if (r.ok) toast('Pasta conectada'); break;
      case 'conn-github': t.disabled = true; r = await emit('admin:storage', { provider: 'github', config: { repo: document.getElementById('gh-repo').value.trim(), branch: document.getElementById('gh-branch').value.trim(), basePath: document.getElementById('gh-base').value.trim() }, token: document.getElementById('gh-token').value.trim() || undefined }); t.disabled = false; if (r.ok) toast('GitHub conectado'); break;
      case 'decisions': {
        const rows = (S.orders || []).map(o => { const d = decisions[o.pedido] || {}; const cur = S.decisions[o.pedido] || {}; const sel = document.querySelector(`[data-dec="${o.pedido}"]`); const inp = document.querySelector(`[data-decm="${o.pedido}"]`); return { pedido: o.pedido, decisao: sel ? sel.value : (d.decisao || cur.decisao), margem: inp ? inp.value : d.margem }; }).filter(x => x.decisao);
        if (!rows.length) return toast('Escolha ao menos uma decisão');
        t.disabled = true; r = await emit('admin:decisions', { rows }); t.disabled = false;
        if (r.ok) { Object.keys(decisions).forEach(k => delete decisions[k]); toast('Decisões gravadas no Company Brain'); }
        break;
      }
      case 'extra-agora': case 'extra-fila': {
        const alvos = AREAS.filter(k => S.mesas[k].active && extraForm.alvos[k] !== false);
        if (!extraForm.titulo.trim()) return toast('Dê um título à rodada extra');
        if (act === 'extra-agora' && !confirm(`Lançar agora "${extraForm.titulo}"? Todas as telas mudam para a rodada extra.`)) return;
        t.disabled = true;
        r = await emit('admin:extra', { modelo: extraForm.modelo, titulo: extraForm.titulo, geral: extraForm.geral, todas: extraForm.todas, pergunta: extraForm.pergunta, min: extraForm.min, registro: extraForm.registro, alvos, areas: extraForm.areas, quando: act === 'extra-agora' ? 'agora' : 'fila' });
        t.disabled = false;
        if (r.ok) { toast(act === 'extra-agora' ? `Rodada extra ${r.n} lançada` : `Rodada extra ${r.n} na fila`); loadModelo(''); regions.delete('s-corpo'); }
        break;
      }
      case 'dec-registrar': {
        if (!decForm.opcao && !decForm.texto.trim()) return toast('Escolham uma opção ou escrevam a resposta do time');
        t.disabled = true;
        r = await emit('mesa:decisao', { opcao: decForm.opcao, texto: decForm.texto, porque: decForm.porque });
        t.disabled = false;
        if (r.ok) { decForm.editando = false; toast('Decisão registrada. Ela já está no Prompt 2.'); regions.delete('m-main'); }
        break;
      }
      case 'dec-mudar': {
        const d = S.mesa && S.mesa.decisao;
        Object.assign(decForm, { editando: true, opcao: d ? d.opcao : '', texto: d ? d.texto : '', porque: d ? d.porque : '' });
        regions.delete('m-main'); return render();
      }
      case 'telao-grafo': r = await emit('admin:telaoGrafo', { on: !S.game.telaoGrafo }); break;
      case 'ctx': r = await emit('ctx'); if (r.ok) await copy(r.text); return;
      case 'mscan': r = await emit('mesa:scan'); toast('Leitura pedida ao Company Brain'); return;
      case 'planB': r = await emit('mesa:planB', { name: document.getElementById('pb-nome').value || document.getElementById('pb-nome').placeholder, text: document.getElementById('pb-texto').value }); if (r.ok) { document.getElementById('pb-texto').value = ''; toast('Salvo no Company Brain'); } break;
      case 'solo': {
        const res = await (await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Jogo em casa', areas: AREAS }) })).json();
        owner.set({ id: res.id, key: res.ownerKey, name: 'Jogo em casa' }); ownerTab = 'setup'; provSel = 'local'; go('sala'); return;
      }
      default: return;
    }
    if (r && !r.ok) toast(r.erro || 'Não foi possível concluir');
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.dec) { decisions[t.dataset.dec] = { ...(decisions[t.dataset.dec] || {}), decisao: t.value }; }
    if (t.dataset.areaToggle) { const r = await emit('admin:areas', { [t.dataset.areaToggle]: t.checked }); if (!r.ok) toast(r.erro); }
    if (t.dataset.actCheck === 'planB') { const r = await emit('admin:planB', { on: t.checked }); if (!r.ok) toast(r.erro); }
    if (t.dataset.decOp !== undefined && t.checked) decForm.opcao = t.value;
    if (t.dataset.ex === 'registro') extraForm.registro = t.checked;
    if (t.dataset.exAlvo) extraForm.alvos[t.dataset.exAlvo] = t.checked;
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.decm) decisions[t.dataset.decm] = { ...(decisions[t.dataset.decm] || {}), margem: t.value };
    if (t.id === 'rag-q') rag.q = t.value;
    if (t.dataset.ex && t.type !== 'checkbox') extraForm[t.dataset.ex] = t.dataset.ex === 'min' ? Number(t.value) : t.value;
    if (t.dataset.exArea) extraForm.areas[t.dataset.exArea] = t.value;
    if (t.dataset.tdec) decForm[t.dataset.tdec] = t.value;
  });
  document.addEventListener('submit', e => { if (e.target.id === 'rag-form') { e.preventDefault(); doRag(); } });
  async function doRag() {
    if (!rag.q.trim()) return toast('Escreva uma pergunta');
    rag.busy = true; render();
    const r = await emit('rag', { q: rag.q, llm: true });
    rag.busy = false; rag.res = r.ok ? r : null; if (!r.ok) toast(r.erro); regions.clear(); render();
  }

  render();
})();
