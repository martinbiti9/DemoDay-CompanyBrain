/* Console de Administração do Company Brain (#/admin)
   1. Visão Geral
   2. IA & Modelos (sem exposição de chaves/secrets)
   3. Prompts Hardcoded (edição e restauração ao padrão)
   4. Permissões (RBAC estrito: apenas 'usuario' e 'admin')
   5. Acessos & Relatórios (CSV/JSON com proteção contra formula injection)
   6. Gerenciar Games (Firestore + Salas ativas no servidor)
   7. Dados Armazenados (Inspeção completa de todas as coleções e estruturas em memória/disco)
   8. Parametrização de Analytics (GA4, GTM, Meta Pixel e eventos internos)
*/
(() => {
  'use strict';

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = v => (v === null || v === undefined ? 'sem dados' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }));
  const fmtDate = ts => {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '—';
    }
  };
  const fmtBytes = b => {
    const n = Number(b || 0);
    if (!n) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace('.', ',')} KB`;
    return `${(n / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
  };
  const statusLabel = s => ({ setup: 'Preparação', running: 'Em andamento', paused: 'Pausado', ended: 'Encerrado' })[s] || 'Preparação';

  // Neutraliza CSV Formula Injection (=, +, -, @, tab, CR) antes de exportar para planilhas
  function csvCell(val) {
    let s = val === null || val === undefined ? '' : String(val).replace(/\r?\n/g, ' ').trim();
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    if (/[;"\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const SECTIONS = [
    { id: 'overview', label: 'Visão Geral' },
    { id: 'ai', label: 'IA & Modelos' },
    { id: 'prompts', label: 'Prompts da Aplicação' },
    { id: 'cenarios', label: 'Cenários' },
    { id: 'cbanco', label: 'Company Brain em banco' },
    { id: 'roles', label: 'Permissões (RBAC)' },
    { id: 'accesses', label: 'Acessos & Relatórios' },
    { id: 'games', label: 'Gerenciar Games' },
    { id: 'data', label: 'Dados Armazenados' },
    { id: 'analytics', label: 'Analytics' },
  ];

  const DATA_TABS = [
    { id: 'leads', label: 'Contatos / Leads (Firestore)' },
    { id: 'roles', label: 'Permissões RBAC' },
    { id: 'games_cloud', label: 'Partidas na Nuvem (Firestore)' },
    { id: 'rooms_server', label: 'Salas Ativas (Servidor)' },
    { id: 'brain_files', label: 'Arquivos do Company Brain' },
    { id: 'access_logs', label: 'Logs de Acesso' },
    { id: 'configs', label: 'Configurações & Disco' },
  ];

  const st = {
    mountedEl: null,
    opts: {},
    section: 'overview',
    dataTab: 'leads',
    gamesTab: 'all', // all | cloud | server
    loading: false,
    loadedOnce: false,
    busyAction: '',
    error: null,
    overview: null,
    aiData: null,
    aiTestResult: null,
    aiDraft: null,
    prompts: [],
    promptDrafts: {},
    selectedPromptKey: 'analista',
    cenarios: [],
    cenarioSel: null,
    cenarioDet: null,
    cenarioImport: '',
    cenarioDescricao: '',
    cb: { status: null, sel: null, det: null, aud: null, verif: null, diag: null, busca: null, versoes: {}, filtroAcao: '', filtroAtor: '', pergunta: '', carregando: false, erro: null },
    analyticsData: null,
    analyticsDraft: null,
    serverRoles: [],
    cloudRoles: [],
    leads: [],
    cloudGames: [],
    serverRooms: [],
    serverLogs: [],
    cloudLogs: [],
    storageInfo: null,
    inspectedRoom: null,
    inspectedFileText: null,
    inspectedFilePath: null,
    inspectorTitle: '',
    inspectorJson: null,
    editingLeadUid: null,
    leadDraft: null,
    filters: {
      accessQ: '',
      accessType: '',
      accessFrom: '',
      accessTo: '',
      gamesQ: '',
      gamesStatus: '',
      rolesQ: '',
      dataQ: '',
    },
    newRoleForm: {
      email: '',
      displayName: '',
      role: 'usuario',
    },
  };

  function toast(msg) {
    if (st.opts && typeof st.opts.toast === 'function') {
      st.opts.toast(msg);
      return;
    }
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  async function confirmBox(cfg) {
    if (st.opts && typeof st.opts.confirmDialog === 'function') {
      return st.opts.confirmDialog(cfg);
    }
    return true;
  }

  async function apiFetch(url, options = {}) {
    const authApi = window.CompanyBrainAuth;
    const token = authApi && typeof authApi.getIdToken === 'function' ? await authApi.getIdToken() : null;
    if (!token) throw new Error('Sessão expirada. Faça login novamente com sua conta Google.');
    const res = await fetch(url, {
      ...options,
      headers: {
        'content-type': 'application/json',
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.erro || `Falha na requisição administrativa (${res.status}).`);
    }
    return data;
  }

  function buildAiDraft(aiData) {
    const cfg = (aiData && aiData.config) || {};
    const eff = (aiData && aiData.effective) || {};
    const profs = cfg.profiles || {};
    const defProfs = (aiData && aiData.defaultProfiles) || {};
    const readProf = k => ({
      thinking: (profs[k] && profs[k].thinking) || (defProfs[k] && defProfs[k].thinking) || 'low',
      timeoutMs: Number((profs[k] && profs[k].timeoutMs) || (defProfs[k] && defProfs[k].timeoutMs) || 90000),
      maxOutputTokens: Number((profs[k] && profs[k].maxOutputTokens) || 0),
    });
    return {
      model: cfg.model || eff.model || 'gemini-4-hydrogen',
      fallbackModel: cfg.fallbackModel || eff.fallbackModel || 'gemini-3.1-flash-lite',
      autoInfer: cfg.autoInfer !== false,
      agentAiText: cfg.agentAiText !== false,
      profiles: {
        analista: readProf('analista'),
        extracao: readProf('extracao'),
        arquivista: readProf('arquivista'),
        agente: readProf('agente'),
      },
    };
  }

  function buildAnalyticsDraft(a) {
    const src = a || {};
    const ev = src.events || {};
    return {
      ga4Enabled: !!src.ga4Enabled,
      ga4MeasurementId: src.ga4MeasurementId || '',
      gtmEnabled: !!src.gtmEnabled,
      gtmContainerId: src.gtmContainerId || '',
      metaPixelEnabled: !!src.metaPixelEnabled,
      metaPixelId: src.metaPixelId || '',
      trackInternalAccess: src.trackInternalAccess !== false,
      anonymizeIp: src.anonymizeIp !== false,
      events: {
        pageView: ev.pageView !== false,
        login: ev.login !== false,
        leadSubmit: ev.leadSubmit !== false,
        roomCreate: ev.roomCreate !== false,
        roomJoin: ev.roomJoin !== false,
        stageAdvance: ev.stageAdvance !== false,
        ragQuery: ev.ragQuery !== false,
        demoStep: ev.demoStep !== false,
        liveDay: ev.liveDay !== false,
      },
    };
  }

  async function refreshAll(force = false) {
    if (st.loading && !force) return;
    st.loading = true;
    st.error = null;
    render();
    try {
      const dbApi = window.CompanyBrainDB;
      const [
        ov,
        aiRes,
        promptsRes,
        analyticsRes,
        rolesRes,
        accessesRes,
        roomsRes,
        storageRes,
        cenariosRes,
        leadsList,
        cloudRolesList,
        cloudGamesList,
        cloudLogsList,
      ] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/ai'),
        apiFetch('/api/admin/prompts'),
        apiFetch('/api/admin/analytics'),
        apiFetch('/api/admin/roles'),
        apiFetch('/api/admin/accesses?limit=800'),
        apiFetch('/api/admin/rooms'),
        apiFetch('/api/admin/storage'),
        apiFetch('/api/admin/cenarios').catch(() => ({ cenarios: [] })),
        dbApi && dbApi.listAllLeadsAdmin ? dbApi.listAllLeadsAdmin().catch(() => []) : Promise.resolve([]),
        dbApi && dbApi.listAllRolesAdmin ? dbApi.listAllRolesAdmin().catch(() => []) : Promise.resolve([]),
        dbApi && dbApi.listAllGamesAdmin ? dbApi.listAllGamesAdmin().catch(() => []) : Promise.resolve([]),
        dbApi && dbApi.listAllAccessLogsAdmin ? dbApi.listAllAccessLogsAdmin().catch(() => []) : Promise.resolve([]),
      ]);

      st.overview = ov;
      st.aiData = aiRes;
      if (!st.aiDraft || force) st.aiDraft = buildAiDraft(aiRes);
      st.prompts = promptsRes.prompts || [];
      st.prompts.forEach(p => {
        if (st.promptDrafts[p.key] === undefined || force) {
          st.promptDrafts[p.key] = p.currentText;
        }
      });
      st.analyticsData = analyticsRes.analytics || {};
      if (!st.analyticsDraft || force) st.analyticsDraft = buildAnalyticsDraft(st.analyticsData);
      st.serverRoles = rolesRes.roles || [];
      st.serverLogs = accessesRes.logs || [];
      st.serverRooms = roomsRes.rooms || [];
      st.storageInfo = storageRes;
      st.cenarios = (cenariosRes && cenariosRes.cenarios) || [];
      st.leads = Array.isArray(leadsList) ? leadsList : [];
      st.cloudRoles = Array.isArray(cloudRolesList) ? cloudRolesList : [];
      st.cloudGames = Array.isArray(cloudGamesList) ? cloudGamesList : [];
      st.cloudLogs = Array.isArray(cloudLogsList) ? cloudLogsList : [];
      st.loadedOnce = true;
    } catch (err) {
      st.error = err && err.message ? err.message : 'Não foi possível carregar os dados administrativos.';
    } finally {
      st.loading = false;
      render();
    }
  }

  // ---------------- Dados Consolidados (Usuários/Papéis e Acessos) ----------------
  function getMergedUsers() {
    const byEmail = new Map();
    const put = (raw, src) => {
      const email = String(raw.email || raw.authEmail || '').trim().toLowerCase();
      if (!email) return;
      const cur = byEmail.get(email) || {
        uid: '',
        email,
        corporateEmail: '',
        corporateDomain: '',
        fullName: '',
        company: '',
        jobRole: '',
        phone: '',
        role: email === 'martin@biti9.com.br' ? 'admin' : 'usuario',
        bootstrap: email === 'martin@biti9.com.br',
        updatedAtMs: 0,
        sources: new Set(),
      };
      if (raw.uid && !cur.uid) cur.uid = raw.uid;
      if (raw.corporateEmail) cur.corporateEmail = raw.corporateEmail;
      if (raw.corporateDomain) cur.corporateDomain = raw.corporateDomain;
      if (raw.fullName || raw.displayName) cur.fullName = cur.fullName || raw.fullName || raw.displayName;
      if (raw.company) cur.company = raw.company;
      if (raw.jobRole) cur.jobRole = raw.jobRole;
      if (raw.phone) cur.phone = raw.phone;
      if (raw.role === 'admin' || raw.role === 'usuario') {
        cur.role = email === 'martin@biti9.com.br' ? 'admin' : raw.role;
      }
      const ts = Number(raw.updatedAtMs || raw.updatedAt || raw.createdAtMs || 0);
      if (ts > cur.updatedAtMs) cur.updatedAtMs = ts;
      cur.sources.add(src);
      byEmail.set(email, cur);
    };

    for (const l of st.leads) {
      put({
        uid: l.uid,
        email: l.authEmail,
        corporateEmail: l.corporateEmail,
        corporateDomain: l.corporateDomain,
        fullName: l.fullName,
        company: l.company,
        jobRole: l.role,
        phone: l.phone,
        updatedAtMs: l.updatedAtMs || l.createdAtMs,
      }, 'leads');
    }
    for (const r of st.cloudRoles) {
      put({
        uid: r.uid,
        email: r.email,
        displayName: r.displayName,
        role: r.role,
        updatedAtMs: r.updatedAtMs || r.createdAtMs,
      }, 'firestore_role');
    }
    for (const r of st.serverRoles) {
      put({
        uid: r.uid,
        email: r.email,
        displayName: r.displayName,
        role: r.role,
        updatedAtMs: r.updatedAt,
      }, 'server_role');
    }

    return [...byEmail.values()].sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return a.email.localeCompare(b.email);
    });
  }

  function getMergedAccessLogs() {
    const combined = [];
    const seen = new Set();
    for (const log of st.cloudLogs) {
      const key = `${log.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({
        id: log.id,
        at: Number(log.at || 0),
        source: 'firestore',
        eventType: log.eventType || 'access',
        uid: log.uid || '',
        email: log.email || '',
        corporateEmail: log.corporateEmail || '',
        fullName: log.fullName || '',
        company: log.company || '',
        userRole: log.userRole === 'admin' ? 'admin' : 'usuario',
        route: log.route || '',
        roomId: log.roomId || '',
        area: '',
        details: log.details || '',
      });
    }
    for (const log of st.serverLogs) {
      const key = `${log.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({
        id: log.id,
        at: Number(log.at || 0),
        source: log.source || 'server',
        eventType: log.eventType || 'access',
        uid: log.uid || '',
        email: log.email || '',
        corporateEmail: log.corporateEmail || '',
        fullName: log.fullName || '',
        company: log.company || '',
        userRole: log.userRole === 'admin' ? 'admin' : 'usuario',
        route: log.route || '',
        roomId: log.roomId || '',
        area: log.area || '',
        details: log.details || '',
      });
    }
    combined.sort((a, b) => (b.at || 0) - (a.at || 0));

    const q = st.filters.accessQ.trim().toLowerCase();
    const t = st.filters.accessType.trim().toLowerCase();
    const fromMs = st.filters.accessFrom ? new Date(st.filters.accessFrom + 'T00:00:00').getTime() : 0;
    const toMs = st.filters.accessTo ? new Date(st.filters.accessTo + 'T23:59:59.999').getTime() : 0;

    return combined.filter(item => {
      if (fromMs && item.at < fromMs) return false;
      if (toMs && item.at > toMs) return false;
      if (t && String(item.eventType).toLowerCase() !== t) return false;
      if (q) {
        const hay = `${item.email} ${item.corporateEmail} ${item.fullName} ${item.company} ${item.route} ${item.roomId} ${item.details} ${item.eventType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  // ---------------- Exportação de Relatórios ----------------
  function exportContactsCsv() {
    const users = getMergedUsers();
    const cols = [
      'uid',
      'nome_completo',
      'empresa',
      'cargo_area',
      'email_corporativo',
      'dominio_corporativo',
      'email_google_auth',
      'telefone',
      'permissao_rbac',
      'atualizado_em',
    ];
    const rows = users.map(u => [
      csvCell(u.uid),
      csvCell(u.fullName),
      csvCell(u.company),
      csvCell(u.jobRole),
      csvCell(u.corporateEmail || u.email),
      csvCell(u.corporateDomain),
      csvCell(u.email),
      csvCell(u.phone),
      csvCell(u.role),
      csvCell(u.updatedAtMs ? new Date(u.updatedAtMs).toISOString() : ''),
    ].join(';'));
    const csv = '\uFEFF' + [cols.join(';'), ...rows].join('\n');
    downloadFile(`company_brain_contatos_${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
    toast(`Relatório de contatos exportado (${users.length} registro(s)).`);
  }

  function exportContactsJson() {
    const users = getMergedUsers().map(u => ({
      uid: u.uid,
      fullName: u.fullName,
      company: u.company,
      jobRole: u.jobRole,
      corporateEmail: u.corporateEmail || u.email,
      corporateDomain: u.corporateDomain,
      authEmail: u.email,
      phone: u.phone,
      role: u.role,
      updatedAt: u.updatedAtMs ? new Date(u.updatedAtMs).toISOString() : null,
    }));
    downloadFile(
      `company_brain_contatos_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ generatedAt: new Date().toISOString(), total: users.length, contacts: users }, null, 2),
      'application/json;charset=utf-8'
    );
    toast(`JSON de contatos exportado (${users.length} registro(s)).`);
  }

  function exportCompaniesSummaryCsv() {
    const byDomain = new Map();
    for (const l of st.leads) {
      const dom = l.corporateDomain || 'sem-dominio';
      const cur = byDomain.get(dom) || { domain: dom, company: l.company || '', contacts: 0, lastAt: 0 };
      cur.contacts += 1;
      if (!cur.company && l.company) cur.company = l.company;
      const ts = Number(l.updatedAtMs || l.createdAtMs || 0);
      if (ts > cur.lastAt) cur.lastAt = ts;
      byDomain.set(dom, cur);
    }
    const list = [...byDomain.values()].sort((a, b) => b.contacts - a.contacts);
    const cols = ['dominio_corporativo', 'empresa_referencia', 'total_contatos', 'ultimo_cadastro'];
    const rows = list.map(item => [
      csvCell(item.domain),
      csvCell(item.company),
      csvCell(item.contacts),
      csvCell(item.lastAt ? new Date(item.lastAt).toISOString() : ''),
    ].join(';'));
    const csv = '\uFEFF' + [cols.join(';'), ...rows].join('\n');
    downloadFile(`company_brain_empresas_${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
    toast(`Resumo por empresa exportado (${list.length} domínio(s)).`);
  }

  function exportAccessesCsv() {
    const logs = getMergedAccessLogs();
    const cols = [
      'id',
      'data_hora',
      'origem',
      'tipo_evento',
      'email',
      'email_corporativo',
      'nome',
      'empresa',
      'permissao',
      'rota',
      'sala_id',
      'detalhes',
    ];
    const rows = logs.map(x => [
      csvCell(x.id),
      csvCell(x.at ? new Date(x.at).toISOString() : ''),
      csvCell(x.source),
      csvCell(x.eventType),
      csvCell(x.email),
      csvCell(x.corporateEmail),
      csvCell(x.fullName),
      csvCell(x.company),
      csvCell(x.userRole),
      csvCell(x.route),
      csvCell(x.roomId),
      csvCell(x.details),
    ].join(';'));
    const csv = '\uFEFF' + [cols.join(';'), ...rows].join('\n');
    downloadFile(`company_brain_acessos_${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
    toast(`Relatório de acessos exportado (${logs.length} evento(s)).`);
  }

  function exportAccessesJson() {
    const logs = getMergedAccessLogs();
    downloadFile(
      `company_brain_acessos_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ generatedAt: new Date().toISOString(), total: logs.length, accesses: logs }, null, 2),
      'application/json;charset=utf-8'
    );
    toast(`JSON de acessos exportado (${logs.length} evento(s)).`);
  }

  // ---------------- Views de cada Seção ----------------
  function renderOverviewSection() {
    const users = getMergedUsers();
    const adminsCount = users.filter(u => u.role === 'admin').length;
    const logs = getMergedAccessLogs();
    const effAi = (st.aiData && st.aiData.effective) || (st.overview && st.overview.ai) || {};
    const an = st.analyticsData || {};
    const customPrompts = st.prompts.filter(p => p.isCustomized).length;

    return `<div class="admin-section">
      <div class="admin-kpi-grid">
        <div class="kpi destaque">
          <div class="l">Modelo Gemini ativo</div>
          <div class="v">${esc(effAi.model || 'gemini-4-hydrogen')}</div>
          <div class="b">Reserva: ${esc(effAi.fallbackModel || 'gemini-3.1-flash-lite')} · Chave: ${effAi.apiKeyConfigured ? 'configurada no servidor' : 'ausente em Secrets'}</div>
        </div>
        <div class="kpi">
          <div class="l">Contatos corporativos</div>
          <div class="v num">${st.leads.length}</div>
          <div class="b">${users.length} conta(s) mapeadas · ${adminsCount} admin(s)</div>
        </div>
        <div class="kpi">
          <div class="l">Acessos registrados</div>
          <div class="v num">${logs.length}</div>
          <div class="b">${st.cloudLogs.length} no Firestore · ${st.serverLogs.length} no servidor</div>
        </div>
        <div class="kpi">
          <div class="l">Partidas e salas</div>
          <div class="v num">${st.cloudGames.length} / ${st.serverRooms.length}</div>
          <div class="b">${st.cloudGames.length} na nuvem · ${st.serverRooms.length} ativas em memória</div>
        </div>
      </div>

      <div class="grade-2" style="align-items:start">
        <div class="painel">
          <h2>Status operacional da plataforma</h2>
          <table class="tabela">
            <tbody>
              <tr>
                <td><strong>Motor de IA (Gemini SDK)</strong></td>
                <td><span class="selo ${effAi.apiKeyConfigured ? 'ok' : ''}">${effAi.apiKeyConfigured ? 'Operacional' : 'Sem GEMINI_API_KEY'}</span></td>
                <td class="n"><button type="button" class="btn mini" data-admin-nav="ai">Configurar IA</button></td>
              </tr>
              <tr>
                <td><strong>Prompts da aplicação</strong></td>
                <td>${customPrompts ? `${customPrompts} de ${st.prompts.length} customizado(s)` : `Todos os ${st.prompts.length} no padrão`}</td>
                <td class="n"><button type="button" class="btn mini" data-admin-nav="prompts">Editar prompts</button></td>
              </tr>
              <tr>
                <td><strong>Permissionamento (RBAC)</strong></td>
                <td>Apenas <code>usuario</code> e <code>admin</code> (${adminsCount} admin / ${Math.max(0, users.length - adminsCount)} usuário)</td>
                <td class="n"><button type="button" class="btn mini" data-admin-nav="roles">Gerenciar papéis</button></td>
              </tr>
              <tr>
                <td><strong>Analytics & Tags</strong></td>
                <td>GA4: ${an.ga4Enabled ? esc(an.ga4MeasurementId) : 'desligado'} · GTM: ${an.gtmEnabled ? esc(an.gtmContainerId) : 'desligado'} · Pixel: ${an.metaPixelEnabled ? esc(an.metaPixelId) : 'desligado'}</td>
                <td class="n"><button type="button" class="btn mini" data-admin-nav="analytics">Parametrizar</button></td>
              </tr>
            </tbody>
          </table>
          <div class="linha-acoes" style="margin-top:16px">
            <button type="button" class="btn primario mini" data-admin-act="export-contacts-csv">Baixar Contatos (CSV)</button>
            <button type="button" class="btn mini" data-admin-act="export-accesses-csv">Baixar Acessos (CSV)</button>
            <button type="button" class="btn mini" data-admin-act="export-companies-csv">Resumo por Empresa (CSV)</button>
          </div>
        </div>

        <div class="painel">
          <h2>Últimos acessos e eventos</h2>
          ${logs.length ? `<div class="tabela-rolagem"><table class="tabela">
            <thead><tr><th>Data/Hora</th><th>Evento</th><th>Usuário / Empresa</th><th>Rota / Sala</th></tr></thead>
            <tbody>
              ${logs.slice(0, 8).map(l => `<tr>
                <td class="small">${esc(fmtDate(l.at))}</td>
                <td><span class="selo ${l.eventType === 'admin_action' ? 'ao-vivo' : l.eventType === 'login' ? 'ok' : ''}">${esc(l.eventType)}</span></td>
                <td><strong>${esc(l.fullName || l.email || 'Visitante')}</strong><br><span class="small muted">${esc(l.company || l.corporateEmail || l.userRole)}</span></td>
                <td class="small">${esc(l.route || '—')}${l.roomId ? ` · <code>${esc(l.roomId)}</code>` : ''}</td>
              </tr>`).join('')}
            </tbody>
          </table></div>` : '<p class="muted">Nenhum evento registrado ainda.</p>'}
          <div class="linha-acoes" style="margin-top:12px">
            <button type="button" class="btn mini" data-admin-nav="accesses">Ver todos os acessos e filtros</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  function renderAiSection() {
    const d = st.aiDraft || buildAiDraft(st.aiData);
    const eff = (st.aiData && st.aiData.effective) || {};
    const rec = (st.aiData && st.aiData.recommendedModels) || [];
    const profileLabels = [
      ['analista', 'Analista do Company Brain (Chat RAG do CEO)'],
      ['extracao', 'Extração e Inferência de KPIs (Cockpit)'],
      ['arquivista', 'Arquivista do Plano B (Markdown & Blocos Registro)'],
      ['agente', 'Agentes Autônomos das Mesas sem Pessoas'],
    ];

    return `<div class="admin-section">
      <div class="painel">
        <div class="admin-panel-head">
          <div>
            <h2>Configuração de IA & Modelos Gemini</h2>
            <p class="muted">Parametrize o modelo principal, o modelo reserva, o nível de raciocínio por função e os limites de execução. A chave <code>GEMINI_API_KEY</code> permanece protegida exclusivamente nas variáveis de ambiente do servidor.</p>
          </div>
          <div class="linha-acoes">
            <span class="selo ${eff.apiKeyConfigured ? 'ok' : ''}">${eff.apiKeyConfigured ? 'GEMINI_API_KEY configurada no servidor' : 'GEMINI_API_KEY não detectada'}</span>
            <button type="button" class="btn mini" data-admin-act="test-ai" ${st.busyAction === 'test-ai' ? 'disabled' : ''}>${st.busyAction === 'test-ai' ? 'Testando conexão…' : 'Testar IA agora'}</button>
            <button type="button" class="btn mini primario" data-admin-act="save-ai" ${st.busyAction === 'save-ai' ? 'disabled' : ''}>${st.busyAction === 'save-ai' ? 'Salvando…' : 'Salvar configuração de IA'}</button>
          </div>
        </div>

        ${st.aiTestResult ? `<div class="${st.aiTestResult.ok ? 'ok-msg' : 'aviso'}" style="margin-bottom:16px">
          <strong>${st.aiTestResult.ok ? 'Conexão Gemini validada com sucesso' : 'Falha no teste de conexão'}:</strong>
          ${st.aiTestResult.ok
            ? `Modelo <code>${esc(st.aiTestResult.model)}</code> respondeu "${esc(st.aiTestResult.reply)}" em <strong>${st.aiTestResult.elapsedMs} ms</strong>.`
            : esc(st.aiTestResult.erro || 'Erro ao comunicar com o modelo.')}
        </div>` : ''}

        <div class="grade-2" style="align-items:start">
          <div class="campo">
            <label for="adm-ai-model">Modelo Gemini principal</label>
            <input id="adm-ai-model" list="adm-ai-models-list" value="${esc(d.model)}" placeholder="gemini-4-hydrogen">
            <datalist id="adm-ai-models-list">
              ${rec.map(m => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('')}
            </datalist>
            <span class="dica">Sugeridos: ${rec.map(m => `<button type="button" class="btn mini fantasma" data-pick-model="${esc(m.id)}">${esc(m.id)}</button>`).join(' ')}</span>
          </div>

          <div class="campo">
            <label for="adm-ai-fallback">Modelo Gemini reserva (fallback automático em 404/429/503)</label>
            <input id="adm-ai-fallback" list="adm-ai-models-list" value="${esc(d.fallbackModel)}" placeholder="gemini-3.1-flash-lite">
            <span class="dica">Acionado automaticamente se o modelo principal estiver sem acesso ou atingir limite de cota.</span>
          </div>
        </div>

        <div class="admin-toggles-row" style="margin:16px 0">
          <label class="admin-toggle">
            <input type="checkbox" id="adm-ai-autoinfer" ${d.autoInfer ? 'checked' : ''}>
            <span><strong>Inferência automática de indicadores (KPIs) ao ler o Company Brain:</strong> completa notas, prazos e alertas a partir dos textos publicados.</span>
          </label>
          <label class="admin-toggle">
            <input type="checkbox" id="adm-ai-agenttext" ${d.agentAiText ? 'checked' : ''}>
            <span><strong>Redação com IA nos agentes das mesas sem pessoas:</strong> quando desligado, usa apenas os textos determinísticos instantâneos.</span>
          </label>
        </div>

        <h3>Perfis de execução por função</h3>
        <div class="tabela-rolagem">
          <table class="tabela">
            <thead>
              <tr>
                <th>Perfil / Função no Jogo</th>
                <th>Nível de Raciocínio (Thinking)</th>
                <th class="n">Timeout (ms)</th>
                <th class="n">Limite de Tokens (0 = livre)</th>
              </tr>
            </thead>
            <tbody>
              ${profileLabels.map(([k, label]) => {
                const p = (d.profiles && d.profiles[k]) || { thinking: 'low', timeoutMs: 90000, maxOutputTokens: 0 };
                return `<tr>
                  <td><strong>${esc(label)}</strong><br><span class="small muted">Perfil <code>${esc(k)}</code></span></td>
                  <td>
                    <select data-ai-prof="${esc(k)}" data-ai-field="thinking">
                      ${['low', 'medium', 'high'].map(lv => `<option value="${lv}" ${p.thinking === lv ? 'selected' : ''}>${lv.toUpperCase()}</option>`).join('')}
                    </select>
                  </td>
                  <td class="n">
                    <input type="number" min="5000" max="300000" step="1000" data-ai-prof="${esc(k)}" data-ai-field="timeoutMs" value="${esc(p.timeoutMs)}" style="width:110px">
                  </td>
                  <td class="n">
                    <input type="number" min="0" max="65536" step="256" data-ai-prof="${esc(k)}" data-ai-field="maxOutputTokens" value="${esc(p.maxOutputTokens)}" style="width:110px">
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
  }

  function renderPromptsSection() {
    const list = st.prompts || [];
    const active = list.find(p => p.key === st.selectedPromptKey) || list[0];
    const draftText = active ? (st.promptDrafts[active.key] !== undefined ? st.promptDrafts[active.key] : active.currentText) : '';
    const isModifiedFromDefault = active && draftText.trim() !== active.defaultText.trim();

    return `<div class="admin-section">
      <div class="painel">
        <div class="admin-panel-head">
          <div>
            <h2>Prompts Hardcoded da Aplicação</h2>
            <p class="muted">Defina ou ajuste as instruções de sistema de todos os motores de IA do aplicativo. As alterações entram em vigor imediatamente nas próximas chamadas e podem ser restauradas ao padrão de fábrica a qualquer momento.</p>
          </div>
        </div>

        <div class="admin-prompts-grid">
          <aside class="admin-prompts-list">
            ${list.map(p => `<button type="button" class="admin-prompt-item ${active && active.key === p.key ? 'ativa' : ''}" data-select-prompt="${esc(p.key)}">
              <div class="admin-prompt-item-head">
                <strong>${esc(p.title)}</strong>
                <span class="selo ${p.isCustomized ? 'ao-vivo' : ''}">${p.isCustomized ? 'Customizado' : 'Padrão'}</span>
              </div>
              <span class="small muted"><code>${esc(p.key)}</code> · ${p.currentText.length} caracteres</span>
            </button>`).join('')}
          </aside>

          ${active ? `<div class="admin-prompt-editor">
            <div class="admin-panel-head">
              <div>
                <h3>${esc(active.title)}</h3>
                <p class="small muted">${esc(active.description)}</p>
                <div class="small muted">Variáveis / Contexto recebidos: ${(active.variables || []).map(v => `<code>${esc(v)}</code>`).join(' · ')}</div>
              </div>
              <div class="linha-acoes">
                <button type="button" class="btn mini fantasma" data-admin-act="reset-prompt" data-prompt-key="${esc(active.key)}" ${!active.isCustomized && !isModifiedFromDefault ? 'disabled' : ''}>Restaurar padrão</button>
                <button type="button" class="btn mini primario" data-admin-act="save-prompt" data-prompt-key="${esc(active.key)}" ${st.busyAction === `save-prompt:${active.key}` ? 'disabled' : ''}>${st.busyAction === `save-prompt:${active.key}` ? 'Salvando…' : 'Salvar prompt'}</button>
              </div>
            </div>
            <div class="campo" style="margin-top:12px">
              <label for="adm-prompt-textarea">Instrução ativa (<code>${esc(active.key)}</code>) · <span id="adm-prompt-chars" class="num">${draftText.length}</span> caracteres</label>
              <textarea id="adm-prompt-textarea" data-prompt-editor="${esc(active.key)}" rows="16">${esc(draftText)}</textarea>
            </div>
            ${active.updatedAt ? `<p class="dica">Última atualização em ${esc(fmtDate(active.updatedAt))} por ${esc(active.updatedBy || 'admin')}.</p>` : '<p class="dica">Usando o texto original de fábrica.</p>'}
          </div>` : '<p class="muted">Nenhum prompt encontrado.</p>'}
        </div>
      </div>
    </div>`;
  }

  // ---------------- Cenários ----------------
  const TIPO_REGRA = { referencia: 'Referência', limite: 'Limite', alcada: 'Alçada', bloqueio: 'Bloqueio' };
  function fmtValor(v, u) {
    if (typeof v !== 'number') return esc(String(v));
    if (u === '%') return `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
    if (u === 'R$') return `R$ ${v.toLocaleString('pt-BR')}`;
    return `${v.toLocaleString('pt-BR')} ${esc(u || '')}`;
  }
  function renderCenariosSection() {
    const lista = st.cenarios || [];
    const det = st.cenarioDet;
    const cartao = c => `<article class="adm-cen ${st.cenarioSel === c.id ? 'sel' : ''}">
        <div class="adm-cen-topo"><strong>${esc(c.empresa)}</strong><span class="selo ${c.publico ? 'ok' : ''}">${c.publico ? 'Público' : 'Privado'}</span></div>
        <div class="small muted">${esc(c.modoNome || c.tipo)} · ${c.mesas} mesas · direção ${esc(c.direcao)} · objeto ${esc(c.objeto)}</div>
        <div class="adm-cen-st"><span class="selo ${c.validacao.ok ? 'ok' : 'erro'}">${c.validacao.ok ? 'Validado' : `${c.validacao.erros} erro(s)`}</span>${c.validacao.avisos ? `<span class="selo">${c.validacao.avisos} aviso(s)</span>` : ''}<span class="selo ${c.ensaio ? 'ok' : 'erro'}">${c.ensaio ? 'Ensaio aprovado' : 'Ensaio com falha'}</span>${c.jogavel ? '<span class="selo ok">Jogável</span>' : '<span class="selo">Ainda não jogável</span>'}</div>
        <div class="linha-acoes"><button type="button" class="btn mini" data-cen-abrir="${esc(c.id)}">Ver cenário e ensaio</button>${c.id === 'afroconnect' ? '' : `<button type="button" class="btn mini ${c.publico ? '' : 'primario'}" data-cen-publico="${esc(c.id)}" data-v="${c.publico ? '0' : '1'}" ${!c.publico && !(c.validacao.ok && c.ensaio) ? 'disabled title="Passe na validação e no ensaio antes"' : ''}>${c.publico ? 'Tornar privado' : 'Tornar público'}</button>`}</div>
      </article>`;
    let detalhe = '';
    if (det && det.cenario) {
      const sc = det.cenario; const v = det.validacao; const en = det.ensaio;
      detalhe = `<div class="painel adm-cen-det"><div class="adm-cen-topo"><h3>${esc(sc.nome)}</h3><button type="button" class="btn mini" data-cen-exportar="${esc(sc.id)}">Exportar JSON</button></div>
        <p class="small muted">${esc(sc.empresa.descricao || '')} Código do Manual ${esc(sc.empresa.codigoManual)} · unidade de tempo: ${esc(sc.empresa.unidadeTempo)} · moeda ${esc(sc.empresa.moeda)}</p>
        <p class="small"><strong>Pergunta de abertura:</strong> ${esc((sc.apresentacao || {}).pergunta || '')}</p>
        <h4>Mesas e direção</h4><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Mesa</th><th>Missão</th><th>Colunas do registro</th></tr></thead><tbody>
          ${sc.mesas.map(m => `<tr><td><strong>${esc(m.nome)}</strong></td><td>${esc(m.missao)}</td><td class="small">${m.colunas.map(esc).join(', ')}</td></tr>`).join('')}
          <tr><td><strong>${esc(sc.direcao.nome)} (direção)</strong></td><td>Substituta: ${esc((sc.mesas.find(m => m.id === sc.direcao.substituta) || {}).nome || 'nenhuma')}; segunda opção: ${esc((sc.mesas.find(m => m.id === sc.direcao.segunda) || {}).nome || 'nenhuma')}</td><td class="small">${sc.direcao.colunas.map(esc).join(', ')}</td></tr></tbody></table></div>
        <p class="small"><strong>Objeto de trabalho:</strong> ${esc(sc.objeto.nome)} (${esc(sc.objeto.prefixo)}-001)${sc.objeto.agrupador ? `, agrupado em ${esc(sc.objeto.agrupador.nome)} (${esc(sc.objeto.agrupador.prefixo)}-001)` : ''}${sc.objeto.converteEm ? `, vira ${esc(sc.objeto.converteEm.nome)} (${esc(sc.objeto.converteEm.prefixo)}-001)` : ''}.</p>
        <h4>Regras de negócio</h4><p class="small muted">Prioridade na decisão: bloqueio, depois limite, depois alçada.</p><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Regra</th><th>Valor</th><th>Tipo</th><th>Condição</th></tr></thead><tbody>
          ${sc.regras.map(r => `<tr><td>${esc(r.nome)}</td><td>${fmtValor(sc.parametros[r.param], r.unidade)}</td><td>${esc(TIPO_REGRA[r.tipo] || r.tipo)}</td><td class="small"><code>${esc(r.condicao || '')}</code></td></tr>`).join('')}</tbody></table></div>
        <h4>Rodadas e virada</h4><ol class="small">${sc.rodadas.map(r => `<li><strong>${esc(r.nome)}</strong> (${r.min} min): ${esc(r.objetivo)}</li>`).join('')}</ol>
        ${(sc.viradas || []).map(x => `<p class="small"><strong>Virada na rodada ${x.rodada}:</strong> ${esc(x.titulo)}</p>`).join('')}
        <h4>Gabarito por estado</h4><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Indicador</th><th>Fórmula</th>${sc.gabarito.estados.map(e => `<th>${esc(e.nome)}</th>`).join('')}</tr></thead><tbody>
          ${sc.indicadores.map(i => `<tr><td>${esc(i.nome)}</td><td class="small"><code>${esc(i.formula)}</code></td>${sc.gabarito.estados.map(e => { const x = (sc.gabarito.esperado[e.id] || {})[i.id]; return `<td>${x === undefined ? '' : fmtValor(x, i.unidade)}</td>`; }).join('')}</tr>`).join('')}
          <tr><td><strong>Decisão esperada</strong></td><td></td>${sc.gabarito.estados.map(e => { const x = sc.gabarito.esperado[e.id] || {}; return `<td><strong>${esc(x.decisao || '')}</strong>${x.exigeDirecao ? ' com a direção' : ''}</td>`; }).join('')}</tr></tbody></table></div>
        <h4>Validação</h4>${v.erros.length ? `<ul class="small adm-erros">${v.erros.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '<p class="small">Sem erros.</p>'}${v.avisos.length ? `<details><summary class="small">${v.avisos.length} aviso(s)</summary><ul class="small">${v.avisos.map(e => `<li>${esc(e)}</li>`).join('')}</ul></details>` : ''}
        <h4>Ensaio automático</h4><p class="small muted">Os agentes jogam o cenário inteiro com os registros esperados. Se alguma etapa quebra, o cenário não pode ficar público.</p>
        <ol class="small adm-ensaio">${en.passos.map(p => `<li class="${p.ok ? 'ok' : 'falha'}"><strong>${esc(p.etapa)}${p.mesa ? ` · ${esc(p.mesa)}` : ''}:</strong> ${esc(p.msg)}</li>`).join('')}</ol>
      </div>`;
    }
    return `<div class="painel"><h2>Cenários</h2>
        <p class="muted small">Cada cenário descreve a empresa, as mesas, as rodadas, as regras e o gabarito. Cada um pertence a um modo de jogo: Empresa integrada, Fábrica de software ou Área em foco. Os exemplos já vêm públicos e jogáveis; um cenário importado nasce privado e só fica público depois de passar na validação e no ensaio. Esconda aqui o que não deve aparecer na criação da sala.</p>
        <div class="adm-cen-grade">${lista.map(cartao).join('') || '<p class="muted">Nenhum cenário carregado.</p>'}</div>
      </div>
      ${detalhe}
      <div class="painel"><h3>Importar cenário (JSON)</h3><p class="small muted">Use "Exportar JSON" de um modelo como template, troque o id e os campos e importe. O cenário entra privado e passa pela validação.</p>
        <textarea id="cen-import" rows="6" style="width:100%;font-family:ui-monospace,monospace;font-size:12px">${esc(st.cenarioImport)}</textarea>
        <div class="linha-acoes"><button type="button" class="btn mini primario" data-cen-importar="1">Importar e validar</button></div>
      </div>
      <div class="painel"><h3>Gerar com a IA do servidor</h3><p class="small muted">Descreva a empresa em poucas linhas. A IA propõe o cenário completo; nada vale antes da validação, do ensaio e da sua revisão.</p>
        <textarea id="cen-desc" rows="3" style="width:100%">${esc(st.cenarioDescricao)}</textarea>
        <div class="linha-acoes"><button type="button" class="btn mini" data-cen-gerar="1">Gerar proposta</button></div>
      </div>`;
  }

  // ---------------- Company Brain em banco: pipeline e auditoria ----------------
  const NOME_ACAO = { criar_brain: 'Criou o Company Brain', conectar: 'Conectou', gravar: 'Gravou', reverter: 'Reverteu versão', excluir: 'Excluiu', leitura_mcp: 'Leitura pelo conector', pendencia_criada: 'IA pediu gravação', pendencia_recusada: 'Piloto recusou', pendencia_expirada: 'Pedido expirou', reindexar: 'Reindexou', reprocessar: 'Reprocessou falhas', pausar_vetorizacao: 'Pausou vetorização', retomar_vetorizacao: 'Retomou vetorização', mudar_modo: 'Mudou o modo', exportar: 'Exportou', expurgar: 'Expurgou', teste_busca: 'Teste de busca' };
  const dh = iso => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const kb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
  async function cbCarregar() {
    st.cb.carregando = true; st.cb.erro = null; render();
    try { st.cb.status = await apiFetch('/api/admin/cb/status'); if (st.cb.sel) await cbAbrir(st.cb.sel, true); }
    catch (err) { st.cb.erro = err.message; }
    st.cb.carregando = false; render();
  }
  async function cbAbrir(id, silencioso) {
    st.cb.sel = id; st.cb.verif = null; st.cb.busca = null; st.cb.versoes = {};
    const [det, aud] = await Promise.all([apiFetch('/api/admin/cb/brains/' + encodeURIComponent(id)), cbAuditoria(id)]);
    st.cb.det = det; st.cb.aud = aud;
    if (!silencioso) { render(); const el = st.mountedEl && st.mountedEl.querySelector('.cb-det'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }
  async function cbAuditoria(id) {
    const q = new URLSearchParams({ limite: '200' }); if (st.cb.filtroAcao) q.set('acao', st.cb.filtroAcao); if (st.cb.filtroAtor) q.set('ator', st.cb.filtroAtor);
    return (await apiFetch(`/api/admin/cb/brains/${encodeURIComponent(id)}/auditoria?${q}`)).registros || [];
  }
  async function cbBaixar(url, nome) {
    const authApi = window.CompanyBrainAuth; const token = authApi && authApi.getIdToken ? await authApi.getIdToken() : null;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.erro || `Falha no download (${r.status})`); }
    const blob = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function cbAcao(acao, v, btn) {
    const id = st.cb.sel; const base = id ? `/api/admin/cb/brains/${encodeURIComponent(id)}` : '';
    const post = (url, body) => apiFetch(url, { method: 'POST', body: JSON.stringify(body || {}) });
    try {
      if (btn) btn.disabled = true;
      if (acao === 'atualizar') return cbCarregar();
      if (acao === 'diagnostico') { st.cb.diag = await post('/api/admin/cb/diagnostico'); toast(st.cb.diag.ok ? 'Banco pronto para uso' : 'Diagnóstico com falhas: veja os passos'); }
      else if (acao === 'abrir') await cbAbrir(v);
      else if (acao === 'politica') { const d = Number(document.getElementById('cb-dias').value); const a = Number(document.getElementById('cb-dias-aud').value); const r = await apiFetch('/api/admin/cb/politica', { method: 'PUT', body: JSON.stringify({ diasSemUsoParaExpurgo: d, diasAuditoria: a }) }); st.cb.status.config.politica = r.politica; toast('Política de retenção salva'); }
      else if (acao === 'reindexar') { if (!(await confirmBox({ title: 'Reindexar este Company Brain?', message: 'Os trechos e vetores são refeitos a partir dos documentos. O conteúdo não muda.', confirmLabel: 'Reindexar' }))) return; st.cb.det.status = (await post(base + '/reindexar')).status; toast('Reindexação iniciada'); }
      else if (acao === 'reprocessar') { st.cb.det.status = (await post(base + '/reprocessar')).status; toast('Falhas voltaram para a fila'); }
      else if (acao === 'pausar') { st.cb.det.status = (await post(base + '/pausar', { pausado: v === '1' })).status; toast(v === '1' ? 'Vetorização pausada' : 'Vetorização retomada'); }
      else if (acao === 'modo') { if (!(await confirmBox({ title: v === 'vetorizado' ? 'Ligar a busca por significado?' : 'Usar só a busca por palavras?', message: v === 'vetorizado' ? 'Os trechos sem vetor entram na fila de vetorização (Gemini).' : 'Os vetores já gerados ficam guardados, mas a busca passa a usar só palavras.', confirmLabel: 'Mudar o modo' }))) return; st.cb.det.status = (await post(base + '/modo', { modo: v })).status; toast('Modo alterado'); }
      else if (acao === 'verificar') { st.cb.verif = (await apiFetch(base + '/auditoria/verificar')).verificacao; toast(st.cb.verif.ok ? 'Trilha íntegra' : `Trilha quebrada no registro ${st.cb.verif.quebraEm}`); }
      else if (acao === 'filtrar') { st.cb.filtroAcao = document.getElementById('cb-f-acao').value; st.cb.filtroAtor = document.getElementById('cb-f-ator').value; st.cb.aud = await cbAuditoria(id); }
      else if (acao === 'csv' || acao === 'jsonl') { await cbBaixar(`${base}/auditoria.${acao}`, `auditoria-${id}.${acao}`); return; }
      else if (acao === 'exportar') { await cbBaixar(`${base}/exportar`, `company-brain-${id}.zip`); toast('Exportação concluída'); st.cb.det.status.ultimaExportacao = new Date().toISOString(); }
      else if (acao === 'versoes') { st.cb.versoes[v] = st.cb.versoes[v] ? null : (await apiFetch(`${base}/versoes?caminho=${encodeURIComponent(v)}`)).versoes; }
      else if (acao === 'buscar') { st.cb.pergunta = document.getElementById('cb-pergunta').value; st.cb.busca = await post(base + '/teste-busca', { pergunta: st.cb.pergunta }); }
      else if (acao === 'expurgar') {
        const txt = (document.getElementById('cb-expurgo') || {}).value || '';
        if (!(await confirmBox({ title: 'Expurgar o conteúdo deste Company Brain?', message: 'Documentos, versões e índice são apagados de vez. A trilha de auditoria continua. A exportação das últimas 24 horas é obrigatória.', confirmLabel: 'Expurgar', danger: true }))) return;
        st.cb.det.status = (await post(base + '/expurgar', { confirmacao: txt.trim() })).status; toast('Conteúdo expurgado'); await cbCarregar(); return;
      }
      render();
    } catch (err) { toast(err.message); }
    finally { if (btn) btn.disabled = false; }
  }
  function renderCbSection() {
    const cb = st.cb; const s = cb.status;
    if (!s) return `<div class="painel"><h2>Company Brain em banco</h2><p class="muted">${cb.erro ? esc(cb.erro) : 'Carregando…'}</p>${cb.erro ? '<button type="button" class="btn mini" data-cb="atualizar">Tentar de novo</button>' : ''}</div>`;
    const c = s.config; const pol = c.politica || {};
    const diag = cb.diag ? `<ul class="cx-teste">${cb.diag.passos.map(p => `<li class="${p.ok ? 'ok' : 'falhou'}"><strong>${esc(p.nome)}</strong><span>${esc(p.msg)}</span></li>`).join('')}</ul>` : '';
    const linha = b => `<tr class="${cb.sel === b.brainId ? 'sel' : ''}"><td><strong>${esc(b.salaNome || b.brainId)}</strong><div class="small muted">${esc(b.brainId)}${b.salaAtiva ? ` · sala ${esc(b.salaStatus)}` : ''}${(s.retencao || []).includes(b.brainId) ? ' · <span class="selo atencao">retenção vencida</span>' : ''}${b.status === 'expurgado' ? ' · expurgado' : ''}</div></td>
      <td>${b.modo === 'vetorizado' ? 'Vetorizado' : 'Texto'}</td><td>${b.docs}</td><td>${b.versoes}</td>
      <td>${b.vetor ? `${b.vetor.prontos == null ? '…' : `${b.vetor.prontos} prontos`}${b.vetor.pendentes ? `, ${b.vetor.pendentes} na fila` : ''}${b.vetor.falhas ? `, <span class="erro-txt">${b.vetor.falhas} falhas</span>` : ''}${b.vetor.deriva ? ' <span class="selo atencao">modelo mudou</span>' : ''}` : '—'}</td>
      <td class="small">${esc(dh(b.pipeline.ultimaGravacao))}</td><td>${b.auditoria.registros}</td>
      <td><button type="button" class="btn mini" data-cb="abrir" data-v="${esc(b.brainId)}">Abrir</button></td></tr>`;
    const det = cb.det && cb.det.status && cb.sel ? cbDetalhe() : '';
    return `<div class="painel"><div class="adm-cen-topo"><h2>Company Brain em banco</h2><button type="button" class="btn mini" data-cb="atualizar" ${cb.carregando ? 'disabled' : ''}>${cb.carregando ? 'Atualizando…' : 'Atualizar'}</button></div>
        <p class="small muted">Salas que guardam o Company Brain no banco da plataforma. Cada arquivo tem versões; trechos e vetores são índice derivado, que pode ser refeito; toda gravação, leitura pelo conector e ação de gestão entra numa trilha encadeada por hash.</p>
        <div class="grade-2" style="align-items:start">
          <div><p class="small"><strong>Banco:</strong> ${c.backend === 'firestore' ? `Firestore · projeto ${esc(s.firestore.projeto)} · banco ${esc(s.firestore.banco)}` : '<span class="erro-txt">memória do servidor (sem persistência)</span>'}</p>
            <p class="small"><strong>Vetores:</strong> ${c.vetor.disponivel ? `${esc(c.vetor.modelo)}, ${c.vetor.dim} dimensões` : 'sem chave do Gemini: só o modo Texto'}</p>
            <div class="linha-acoes"><button type="button" class="btn mini escuro" data-cb="diagnostico">Rodar diagnóstico</button></div>${diag}</div>
          <div><p class="small"><strong>Política de retenção.</strong> Nada é apagado sozinho: a lista marca os Company Brains sem gravação há mais dias que o limite, e o expurgo exige exportação antes.</p>
            <div class="grade-2"><div class="campo"><label for="cb-dias">Dias sem uso até a revisão</label><input id="cb-dias" type="number" min="7" value="${esc(pol.diasSemUsoParaExpurgo)}"></div><div class="campo"><label for="cb-dias-aud">Guarda da auditoria (dias)</label><input id="cb-dias-aud" type="number" min="30" value="${esc(pol.diasAuditoria)}"></div></div>
            <button type="button" class="btn mini" data-cb="politica">Salvar política</button></div>
        </div>
        ${s.erro ? `<div class="aviso">${esc(s.erro)}</div>` : ''}
        <div class="tabela-rolagem" style="margin-top:.8rem"><table class="tabela"><thead><tr><th>Sala</th><th>Modo</th><th>Docs</th><th>Versões</th><th>Vetores</th><th>Última gravação</th><th>Auditoria</th><th></th></tr></thead>
          <tbody>${(s.brains || []).map(linha).join('') || '<tr><td colspan="8" class="muted">Nenhuma sala usa o banco ainda.</td></tr>'}</tbody></table></div>
      </div>${det}`;
  }
  function cbDetalhe() {
    const cb = st.cb; const b = cb.det.status; const docs = cb.det.documentos || []; const p = b.pipeline; const v = b.vetor;
    const sinais = [
      ['Atualização', p.ultimaGravacao ? `última gravação ${dh(p.ultimaGravacao)}, último índice ${dh(p.ultimaIndexacao) || '—'}` : 'sem gravações'],
      ['Volume', `${b.docs} documentos, ${b.versoes} versões, ${b.trechos} trechos, ${kb(b.tamanho)}`],
      ['Vetorização', v ? `${v.prontos} prontos, ${v.pendentes} na fila, ${v.falhas} falhas · ${esc(v.modelo)} ${v.dim}d${v.deriva ? ' · o modelo configurado mudou: reindexe' : ''}${p.pausado ? ' · pausada' : ''}` : 'modo Texto (sem vetores)'],
      ['Índice vetorial', v ? ({ ok: 'busca vetorial do banco respondendo', ausente: 'ausente: rode o passo 3 do setup (busca feita no servidor)', desconhecido: 'ainda não consultado' })[v.indice] || v.indice : '—'],
      ['Busca', p.buscaP50 != null ? `p50 ${p.buscaP50} ms, p95 ${p.buscaP95} ms` : 'sem buscas ainda'],
      ['Último erro', p.ultimoErro ? esc(p.ultimoErro) : 'nenhum'],
    ];
    const filtroAcao = `<select id="cb-f-acao"><option value="">Todas as ações</option>${Object.entries(NOME_ACAO).map(([k, n]) => `<option value="${k}" ${cb.filtroAcao === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    const filtroAtor = `<select id="cb-f-ator"><option value="">Todos os autores</option>${['ia', 'pessoa', 'mediador', 'admin', 'sistema'].map(k => `<option value="${k}" ${cb.filtroAtor === k ? 'selected' : ''}>${({ ia: 'IAs', pessoa: 'Pessoas', mediador: 'Mediador', admin: 'Admin', sistema: 'Sistema' })[k]}</option>`).join('')}</select>`;
    const det = e => { const d = e.detalhes || {}; return [d.confirmadoPor && `confirmado por ${d.confirmadoPor}`, d.ferramenta, d.pergunta && `"${String(d.pergunta).slice(0, 60)}"`, d.motivo, d.modo, Array.isArray(d.resultados) && `${d.resultados.length} resultado(s)`, Array.isArray(d.avisos) && d.avisos.length && `${d.avisos.length} aviso(s)`].filter(Boolean).join(' · '); };
    return `<div class="painel cb-det"><div class="adm-cen-topo"><h3>${esc(b.salaNome || b.brainId)}</h3><span class="selo ${b.status === 'ativo' ? 'ok' : ''}">${esc(b.status)}</span></div>
      <h4>Saúde do pipeline</h4><ul class="cx-teste">${sinais.map(([n, m]) => `<li class="${/falha|erro|ausente|mudou/.test(m) && !/nenhum|0 falhas/.test(m) ? 'atencao' : 'ok'}"><strong>${n}</strong><span>${m}</span></li>`).join('')}</ul>
      <div class="linha-acoes"><button type="button" class="btn mini" data-cb="reindexar">Reindexar</button>${v && v.falhas ? '<button type="button" class="btn mini" data-cb="reprocessar">Reprocessar falhas</button>' : ''}${v ? `<button type="button" class="btn mini" data-cb="pausar" data-v="${p.pausado ? '0' : '1'}">${p.pausado ? 'Retomar vetorização' : 'Pausar vetorização'}</button>` : ''}<button type="button" class="btn mini" data-cb="modo" data-v="${b.modo === 'vetorizado' ? 'texto' : 'vetorizado'}">${b.modo === 'vetorizado' ? 'Usar só texto' : 'Ligar vetores'}</button><button type="button" class="btn mini escuro" data-cb="exportar">Exportar (Markdown, catálogo e auditoria)</button></div>
      <h4>Teste de recuperação</h4><div class="linha-acoes"><input id="cb-pergunta" style="flex:1;min-width:200px" placeholder="Ex.: qual a margem mínima para aprovar um pedido?" value="${esc(cb.pergunta)}"><button type="button" class="btn mini" data-cb="buscar">Buscar</button></div>
      ${cb.busca ? `<p class="small muted">Busca ${esc(cb.busca.modo)} em ${cb.busca.trechos} trechos, ${cb.busca.ms} ms.${cb.busca.aviso ? ` ${esc(cb.busca.aviso)}` : ''}</p><ol class="small">${cb.busca.hits.map(h => `<li><strong>${esc(h.path)}</strong> <span class="selo">${esc(h.fonte)}</span><div class="muted">${esc(String(h.text).slice(0, 220))}</div></li>`).join('') || '<li>Nada encontrado.</li>'}</ol>` : ''}
      <h4>Documentos (${docs.filter(d => !d.excluido).length})</h4><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Arquivo</th><th>Versão</th><th>Último autor</th><th>Via</th><th>Quando</th><th></th></tr></thead><tbody>
        ${docs.map(d => `<tr class="${d.excluido ? 'muted' : ''}"><td>${esc(d.path)}${d.excluido ? ' (excluído)' : ''}</td><td>${d.versao}</td><td>${esc(d.ator || '')}</td><td>${esc(d.via || '')}</td><td class="small">${esc(dh(d.em))}</td><td><button type="button" class="btn mini fantasma" data-cb="versoes" data-v="${esc(d.path)}">Versões</button></td></tr>${cb.versoes[d.path] ? `<tr><td colspan="6"><ol class="small">${cb.versoes[d.path].map(x => `<li>Versão ${x.versao} · ${esc(dh(x.em))} · ${esc((x.ator || {}).nome || '')} (${esc((x.ator || {}).tipo || '')})${x.confirmadoPor ? ` · confirmada por ${esc(x.confirmadoPor)}` : ''}${x.revertidaDe ? ` · volta da versão ${x.revertidaDe}` : ''}${x.excluido ? ' · exclusão' : ''}</li>`).join('')}</ol></td></tr>` : ''}`).join('')}
      </tbody></table></div>
      <h4>Auditoria (${b.auditoria.registros} registros)</h4>
      <div class="linha-acoes">${filtroAcao}${filtroAtor}<button type="button" class="btn mini" data-cb="filtrar">Filtrar</button><button type="button" class="btn mini" data-cb="verificar">Verificar a cadeia</button><button type="button" class="btn mini" data-cb="csv">CSV</button><button type="button" class="btn mini" data-cb="jsonl">JSONL</button></div>
      ${cb.verif ? `<div class="${cb.verif.ok ? 'ok-msg' : 'aviso'} small">${cb.verif.ok ? `Trilha íntegra: ${cb.verif.total} registros, último hash ${esc(String(cb.verif.ultimoHash).slice(0, 16))}…` : `Trilha quebrada no registro ${cb.verif.quebraEm}: ${esc(cb.verif.motivo)}`}</div>` : ''}
      <div class="tabela-rolagem"><table class="tabela"><thead><tr><th>#</th><th>Quando</th><th>Ação</th><th>Quem</th><th>Via</th><th>Arquivo</th><th>Detalhes</th><th>Hash</th></tr></thead><tbody>
        ${(cb.aud || []).map(e => `<tr><td>${e.seq}</td><td class="small">${esc(dh(e.em))}</td><td>${esc(NOME_ACAO[e.acao] || e.acao)}</td><td>${esc((e.ator || {}).nome || '')}<div class="small muted">${esc((e.ator || {}).tipo || '')}${e.ator && e.ator.ia && e.ator.ia !== e.ator.nome ? ` · ${esc(e.ator.ia)}` : ''}</div></td><td>${esc(e.via || '')}</td><td class="small">${esc((e.alvo && e.alvo.path) || '')}${e.alvo && e.alvo.versao ? ` v${e.alvo.versao}` : ''}</td><td class="small">${esc(det(e))}</td><td class="small"><code>${esc(String(e.hash).slice(0, 10))}</code></td></tr>`).join('') || '<tr><td colspan="8" class="muted">Sem registros.</td></tr>'}
      </tbody></table></div>
      <details class="cb-expurgo"><summary>Expurgar o conteúdo</summary>
        <p class="small">Apaga documentos, versões e índice. A trilha de auditoria continua guardada. Exige exportação nas últimas 24 horas${b.ultimaExportacao ? ` (última: ${esc(dh(b.ultimaExportacao))})` : ' (ainda não exportado)'}.</p>
        <div class="linha-acoes"><input id="cb-expurgo" placeholder="EXPURGAR ${esc(b.brainId)}" style="flex:1;min-width:220px"><button type="button" class="btn mini perigo" data-cb="expurgar">Expurgar</button></div>
      </details>
    </div>`;
  }

  function renderRolesSection() {
    const q = st.filters.rolesQ.trim().toLowerCase();
    const users = getMergedUsers().filter(u => {
      if (!q) return true;
      return `${u.email} ${u.corporateEmail} ${u.fullName} ${u.company} ${u.role}`.toLowerCase().includes(q);
    });
    const currentAuthEmail = (window.CompanyBrainAuth?.getState()?.user?.email || '').toLowerCase();

    return `<div class="admin-section">
      <div class="painel">
        <div class="admin-panel-head">
          <div>
            <h2>Permissionamento de Usuários (RBAC)</h2>
            <p class="muted">A plataforma utiliza exclusivamente dois níveis de permissão: <strong>Usuário</strong> (<code>usuario</code>) e <strong>Administrador</strong> (<code>admin</code>). Alterações são aplicadas simultaneamente no servidor e na coleção <code>userRoles</code> do Cloud Firestore.</p>
          </div>
        </div>

        <form id="adm-form-role" class="admin-role-bar">
          <div class="campo">
            <label for="adm-role-email">E-mail da conta Google</label>
            <input id="adm-role-email" type="email" required placeholder="usuario@empresa.com.br" value="${esc(st.newRoleForm.email)}">
          </div>
          <div class="campo">
            <label for="adm-role-name">Nome (opcional)</label>
            <input id="adm-role-name" type="text" placeholder="Nome completo" value="${esc(st.newRoleForm.displayName)}">
          </div>
          <div class="campo">
            <label for="adm-role-select">Permissão</label>
            <select id="adm-role-select">
              <option value="usuario" ${st.newRoleForm.role === 'usuario' ? 'selected' : ''}>usuario (padrão)</option>
              <option value="admin" ${st.newRoleForm.role === 'admin' ? 'selected' : ''}>admin (administrador)</option>
            </select>
          </div>
          <button type="submit" class="btn primario" ${st.busyAction === 'add-role' ? 'disabled' : ''}>Definir permissão</button>
        </form>

        <div class="admin-filter-bar" style="margin-top:16px">
          <input id="adm-roles-search" type="text" placeholder="Filtrar por nome, e-mail, empresa ou permissão…" value="${esc(st.filters.rolesQ)}">
          <span class="small muted num">${users.length} conta(s)</span>
        </div>

        <div class="tabela-rolagem" style="margin-top:12px">
          <table class="tabela">
            <thead>
              <tr>
                <th>Nome / Empresa</th>
                <th>E-mail Google Auth</th>
                <th>E-mail Corporativo</th>
                <th>Permissão Atual</th>
                <th class="n">Ação</th>
              </tr>
            </thead>
            <tbody>
              ${users.map(u => {
                const isBootstrap = u.email === 'martin@biti9.com.br';
                const isSelf = u.email === currentAuthEmail;
                const locked = isBootstrap || isSelf;
                const nextRole = u.role === 'admin' ? 'usuario' : 'admin';
                return `<tr>
                  <td>
                    <strong>${esc(u.fullName || 'Sem nome cadastrado')}</strong>
                    ${u.company ? `<br><span class="small muted">${esc(u.company)}${u.jobRole ? ` · ${esc(u.jobRole)}` : ''}</span>` : ''}
                  </td>
                  <td><code>${esc(u.email)}</code></td>
                  <td>${u.corporateEmail ? `<code>${esc(u.corporateEmail)}</code>` : '<span class="muted">—</span>'}</td>
                  <td>
                    <span class="selo ${u.role === 'admin' ? 'ao-vivo' : 'ok'}">${u.role === 'admin' ? 'admin' : 'usuario'}</span>
                    ${isBootstrap ? '<span class="small muted"> (principal)</span>' : ''}
                  </td>
                  <td class="n">
                    ${locked
                      ? `<span class="small muted">${isBootstrap ? 'Admin principal fixo' : 'Sua conta atual'}</span>`
                      : `<button type="button" class="btn mini ${nextRole === 'admin' ? 'primario' : ''}" data-admin-act="toggle-role" data-role-email="${esc(u.email)}" data-role-uid="${esc(u.uid || '')}" data-role-name="${esc(u.fullName || '')}" data-role-target="${nextRole}">Tornar ${nextRole}</button>`}
                  </td>
                </tr>`;
              }).join('') || '<tr><td colspan="5" class="muted">Nenhum usuário encontrado.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
  }

  function renderAccessesSection() {
    const logs = getMergedAccessLogs();
    const eventTypes = ['login', 'onboarding', 'route_view', 'room_create', 'room_join', 'room_resume', 'admin_action'];

    return `<div class="admin-section">
      <div class="painel">
        <div class="admin-panel-head">
          <div>
            <h2>Visualização de Acessos & Geração de Relatórios</h2>
            <p class="muted">Acompanhe todos os logins, cadastros corporativos, navegação entre rotas, criação de salas, conexões de mesas/telão e ações administrativas. Exporte relatórios higienizados em CSV (UTF-8 com BOM) ou JSON.</p>
          </div>
          <div class="linha-acoes">
            <button type="button" class="btn mini primario" data-admin-act="export-contacts-csv">Relatório de Contatos (CSV)</button>
            <button type="button" class="btn mini" data-admin-act="export-contacts-json">Contatos (JSON)</button>
            <button type="button" class="btn mini primario" data-admin-act="export-accesses-csv">Relatório de Acessos (CSV)</button>
            <button type="button" class="btn mini" data-admin-act="export-accesses-json">Acessos (JSON)</button>
          </div>
        </div>

        <div class="admin-filter-bar">
          <input id="adm-access-q" type="text" placeholder="Buscar por e-mail, nome, empresa, sala ou rota…" value="${esc(st.filters.accessQ)}">
          <select id="adm-access-type">
            <option value="">Todos os tipos de evento</option>
            ${eventTypes.map(t => `<option value="${t}" ${st.filters.accessType === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
          <input id="adm-access-from" type="date" value="${esc(st.filters.accessFrom)}" title="Data inicial">
          <input id="adm-access-to" type="date" value="${esc(st.filters.accessTo)}" title="Data final">
          <button type="button" class="btn mini fantasma" data-admin-act="clear-access-filters">Limpar filtros</button>
        </div>

        <p class="small muted num" style="margin:10px 0">${logs.length} registro(s) encontrado(s) para o filtro atual.</p>

        <div class="tabela-rolagem">
          <table class="tabela">
            <thead>
              <tr>
                <th>Data / Hora</th>
                <th>Evento</th>
                <th>Origem</th>
                <th>Usuário / E-mail</th>
                <th>Empresa</th>
                <th>Papel</th>
                <th>Rota / Sala</th>
                <th>Detalhes</th>
              </tr>
            </thead>
            <tbody>
              ${logs.slice(0, 250).map(x => `<tr>
                <td class="small num">${esc(fmtDate(x.at))}</td>
                <td><span class="selo ${x.eventType === 'admin_action' ? 'ao-vivo' : x.eventType === 'login' ? 'ok' : ''}">${esc(x.eventType)}</span></td>
                <td class="small">${esc(x.source)}</td>
                <td>
                  <strong>${esc(x.fullName || '—')}</strong><br>
                  <span class="small muted">${esc(x.corporateEmail || x.email || 'anônimo')}</span>
                </td>
                <td>${esc(x.company || '—')}</td>
                <td><code>${esc(x.userRole || 'usuario')}</code></td>
                <td class="small"><code>${esc(x.route || '—')}</code>${x.roomId ? `<br>Sala: <code>${esc(x.roomId)}</code>` : ''}</td>
                <td class="small">${esc(x.details || '')}</td>
              </tr>`).join('') || '<tr><td colspan="8" class="muted">Nenhum acesso corresponde aos filtros informados.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
  }

  function renderGamesSection() {
    const q = st.filters.gamesQ.trim().toLowerCase();
    const statusFilter = st.filters.gamesStatus;

    const filterFn = (name, ownerStr, id, status) => {
      if (statusFilter && status !== statusFilter) return false;
      if (q) {
        const hay = `${name} ${ownerStr} ${id} ${status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const cloudFiltered = st.cloudGames.filter(g => filterFn(g.name, `${g.ownerName} ${g.ownerEmail}`, g.id, g.status));
    const serverFiltered = st.serverRooms.filter(r => filterFn(r.name, r.root || '', r.id, r.status));

    return `<div class="admin-section">
      <div class="painel">
        <div class="admin-panel-head">
          <div>
            <h2>Gerenciamento Global de Games</h2>
            <p class="muted">Controle todas as salas ativas no servidor Node.js e todas as partidas persistidas no Cloud Firestore por qualquer mediador.</p>
          </div>
          <div class="linha-acoes">
            <a class="btn mini primario" href="#/criar">Criar nova sala</a>
            <button type="button" class="btn mini" data-admin-act="refresh">Atualizar tudo</button>
          </div>
        </div>

        <div class="admin-filter-bar">
          <input id="adm-games-q" type="text" placeholder="Buscar por nome da sala, ID, mediador ou e-mail…" value="${esc(st.filters.gamesQ)}">
          <select id="adm-games-status">
            <option value="">Todos os status</option>
            <option value="setup" ${statusFilter === 'setup' ? 'selected' : ''}>Preparação (setup)</option>
            <option value="running" ${statusFilter === 'running' ? 'selected' : ''}>Em andamento (running)</option>
            <option value="paused" ${statusFilter === 'paused' ? 'selected' : ''}>Pausado (paused)</option>
            <option value="ended" ${statusFilter === 'ended' ? 'selected' : ''}>Encerrado (ended)</option>
          </select>
        </div>

        <h3 style="margin-top:20px">Salas ativas em memória no servidor (${serverFiltered.length})</h3>
        <div class="tabela-rolagem">
          <table class="tabela">
            <thead>
              <tr>
                <th>Sala / ID</th>
                <th>Status & Etapa</th>
                <th>Repositório</th>
                <th class="n">Aparelhos</th>
                <th class="n">Arquivos / Pedidos</th>
                <th class="n">Carteira</th>
                <th class="n">Comandos</th>
              </tr>
            </thead>
            <tbody>
              ${serverFiltered.map(r => `<tr>
                <td>
                  <strong>${esc(r.name)}</strong><br>
                  <span class="small muted">ID: <code>${esc(r.id)}</code> · Telão: <code>${esc(r.telaoCode || '—')}</code></span>
                </td>
                <td>
                  <span class="selo ${r.status === 'running' ? 'ao-vivo' : r.status === 'ended' ? 'ok' : ''}">${esc(statusLabel(r.status))}</span><br>
                  <span class="small muted">${esc(r.stageRodada ? `${r.stageRodada}: ${r.stageTitle}` : r.stageTitle)}</span>
                </td>
                <td class="small">${r.connected ? `<strong>${esc(r.provider)}</strong><br><span class="muted">${esc(r.root || '')}</span>` : '<span class="muted">Desconectado</span>'}</td>
                <td class="n num">${r.onlineTotal || 0}</td>
                <td class="n num">${r.brainTotal || 0} arq · ${r.ordersCount || 0} ped</td>
                <td class="n num">${brl(r.kpis && r.kpis.carteira)}</td>
                <td class="n">
                  <div class="linha-acoes" style="justify-content:flex-end">
                    <button type="button" class="btn mini primario" data-admin-act="open-server-room" data-room-id="${esc(r.id)}" data-owner-key="${esc(r.ownerKey)}" data-room-name="${esc(r.name)}">Assumir sala</button>
                    ${r.status === 'running'
                      ? `<button type="button" class="btn mini" data-admin-act="room-cmd" data-room-id="${esc(r.id)}" data-cmd="pause">Pausar</button>`
                      : r.status === 'paused'
                        ? `<button type="button" class="btn mini" data-admin-act="room-cmd" data-room-id="${esc(r.id)}" data-cmd="resume">Retomar</button>`
                        : ''}
                    <button type="button" class="btn mini" data-admin-act="room-cmd" data-room-id="${esc(r.id)}" data-cmd="prev" title="Voltar etapa">◀</button>
                    <button type="button" class="btn mini" data-admin-act="room-cmd" data-room-id="${esc(r.id)}" data-cmd="next" title="Avançar etapa">▶</button>
                    <button type="button" class="btn mini" data-admin-act="room-cmd" data-room-id="${esc(r.id)}" data-cmd="scan" title="Reler Company Brain">Ler</button>
                    ${r.status !== 'ended' ? `<button type="button" class="btn mini" data-admin-act="room-cmd" data-room-id="${esc(r.id)}" data-cmd="end">Encerrar</button>` : ''}
                    <button type="button" class="btn mini fantasma" data-admin-act="room-cmd" data-room-id="${esc(r.id)}" data-cmd="delete">Remover</button>
                  </div>
                </td>
              </tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhuma sala em memória para o filtro selecionado.</td></tr>'}
            </tbody>
          </table>
        </div>

        <h3 style="margin-top:28px">Partidas salvas no Cloud Firestore (${cloudFiltered.length})</h3>
        <div class="tabela-rolagem">
          <table class="tabela">
            <thead>
              <tr>
                <th>Partida / ID</th>
                <th>Mediador</th>
                <th>Status & Etapa</th>
                <th class="n">Arquivos / Pedidos</th>
                <th class="n">Carteira / Receita</th>
                <th>Atualizado em</th>
                <th class="n">Ações</th>
              </tr>
            </thead>
            <tbody>
              ${cloudFiltered.map(g => {
                const k = g.kpis || {};
                return `<tr>
                  <td>
                    <strong>${esc(g.name || 'Sessão')}</strong><br>
                    <span class="small muted">ID: <code>${esc(g.id)}</code></span>
                  </td>
                  <td>
                    <strong>${esc(g.ownerName || 'Mediador')}</strong><br>
                    <span class="small muted">${esc(g.ownerEmail || '')}</span>
                  </td>
                  <td>
                    <span class="selo ${g.status === 'running' ? 'ao-vivo' : g.status === 'ended' ? 'ok' : ''}">${esc(statusLabel(g.status))}</span><br>
                    <span class="small muted">${esc(g.stageRodada ? `${g.stageRodada}: ${g.stageTitle || ''}` : (g.stageTitle || 'Preparação'))}</span>
                  </td>
                  <td class="n num">${g.brainTotal || (g.filesSummary || []).length} arq · ${(g.orders || []).length} ped</td>
                  <td class="n num">${brl(k.carteira)}<br><span class="small muted">Real.: ${brl(k.receitaRealizada)}</span></td>
                  <td class="small num">${esc(fmtDate(g.updatedAtMs || g.createdAtMs))}</td>
                  <td class="n">
                    <div class="linha-acoes" style="justify-content:flex-end">
                      <a class="btn mini" href="#/jogo?id=${encodeURIComponent(g.id)}">Ver Cockpit</a>
                      <button type="button" class="btn mini primario" data-admin-act="restore-cloud-game" data-game-id="${esc(g.id)}">Abrir na sala</button>
                      <button type="button" class="btn mini fantasma" data-admin-act="delete-cloud-game" data-game-id="${esc(g.id)}" data-game-name="${esc(g.name || g.id)}">Excluir</button>
                    </div>
                  </td>
                </tr>`;
              }).join('') || '<tr><td colspan="7" class="muted">Nenhuma partida salva no Firestore para o filtro selecionado.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
  }

  function renderDataSection() {
    const q = st.filters.dataQ.trim().toLowerCase();
    const matchQ = obj => !q || JSON.stringify(obj).toLowerCase().includes(q);
    let bodyHtml = '';

    if (st.dataTab === 'leads') {
      const rows = st.leads.filter(matchQ);
      bodyHtml = `<div class="tabela-rolagem">
        <table class="tabela">
          <thead>
            <tr>
              <th>Nome / Cargo</th>
              <th>Empresa</th>
              <th>E-mail Corporativo</th>
              <th>Conta Google</th>
              <th>Telefone</th>
              <th>Atualizado</th>
              <th class="n">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(l => `<tr>
              <td><strong>${esc(l.fullName)}</strong><br><span class="small muted">${esc(l.role || '')}</span></td>
              <td>${esc(l.company)}</td>
              <td><code>${esc(l.corporateEmail)}</code></td>
              <td class="small"><code>${esc(l.authEmail)}</code></td>
              <td class="small">${esc(l.phone || '—')}</td>
              <td class="small num">${esc(fmtDate(l.updatedAtMs || l.createdAtMs))}</td>
              <td class="n">
                <div class="linha-acoes" style="justify-content:flex-end">
                  <button type="button" class="btn mini" data-admin-act="edit-lead" data-lead-uid="${esc(l.uid)}">Editar</button>
                  <button type="button" class="btn mini" data-admin-act="inspect-json" data-json-kind="lead" data-json-id="${esc(l.uid)}">JSON</button>
                  <button type="button" class="btn mini fantasma" data-admin-act="delete-lead" data-lead-uid="${esc(l.uid)}" data-lead-name="${esc(l.fullName)}">Excluir</button>
                </div>
              </td>
            </tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhum lead encontrado.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${st.editingLeadUid && st.leadDraft ? `<div class="admin-drawer" style="margin-top:16px">
        <h3>Editar contato (${esc(st.leadDraft.uid)})</h3>
        <div class="grade-2">
          <div class="campo"><label>Nome completo</label><input id="adm-lead-name" value="${esc(st.leadDraft.fullName)}"></div>
          <div class="campo"><label>Empresa</label><input id="adm-lead-company" value="${esc(st.leadDraft.company)}"></div>
          <div class="campo"><label>Cargo ou área</label><input id="adm-lead-role" value="${esc(st.leadDraft.role)}"></div>
          <div class="campo"><label>E-mail corporativo</label><input id="adm-lead-email" value="${esc(st.leadDraft.corporateEmail)}"></div>
          <div class="campo"><label>Telefone</label><input id="adm-lead-phone" value="${esc(st.leadDraft.phone || '')}"></div>
        </div>
        <div class="linha-acoes" style="margin-top:12px">
          <button type="button" class="btn mini primario" data-admin-act="save-lead-edit">Salvar alterações</button>
          <button type="button" class="btn mini fantasma" data-admin-act="cancel-lead-edit">Cancelar</button>
        </div>
      </div>` : ''}`;
    } else if (st.dataTab === 'roles') {
      const rows = getMergedUsers().filter(matchQ);
      bodyHtml = `<div class="tabela-rolagem">
        <table class="tabela">
          <thead><tr><th>UID</th><th>E-mail</th><th>Nome</th><th>Papel</th><th>Origens</th><th class="n">Inspecionar</th></tr></thead>
          <tbody>
            ${rows.map(r => `<tr>
              <td class="small"><code>${esc(r.uid || '—')}</code></td>
              <td><code>${esc(r.email)}</code></td>
              <td>${esc(r.fullName || '—')}</td>
              <td><span class="selo ${r.role === 'admin' ? 'ao-vivo' : 'ok'}">${esc(r.role)}</span></td>
              <td class="small">${esc([...r.sources].join(', '))}</td>
              <td class="n"><button type="button" class="btn mini" data-admin-act="inspect-json" data-json-kind="role" data-json-id="${esc(r.email)}">JSON</button></td>
            </tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhum registro.</td></tr>'}
          </tbody>
        </table>
      </div>`;
    } else if (st.dataTab === 'games_cloud') {
      const rows = st.cloudGames.filter(matchQ);
      bodyHtml = `<div class="tabela-rolagem">
        <table class="tabela">
          <thead><tr><th>ID</th><th>Nome</th><th>Mediador</th><th>Status</th><th class="n">Pedidos / Snapshots</th><th class="n">Inspecionar</th></tr></thead>
          <tbody>
            ${rows.map(g => `<tr>
              <td><code>${esc(g.id)}</code></td>
              <td><strong>${esc(g.name)}</strong></td>
              <td class="small">${esc(g.ownerName)} (${esc(g.ownerEmail)})</td>
              <td>${esc(statusLabel(g.status))}</td>
              <td class="n num">${(g.orders || []).length} ped · ${(g.snapshots || []).length} fotos</td>
              <td class="n"><button type="button" class="btn mini" data-admin-act="inspect-json" data-json-kind="cloud_game" data-json-id="${esc(g.id)}">JSON completo</button></td>
            </tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhuma partida na nuvem.</td></tr>'}
          </tbody>
        </table>
      </div>`;
    } else if (st.dataTab === 'rooms_server') {
      const rows = st.serverRooms.filter(matchQ);
      bodyHtml = `<div class="tabela-rolagem">
        <table class="tabela">
          <thead><tr><th>ID</th><th>Nome</th><th>Status</th><th>Provedor</th><th class="n">Arquivos</th><th class="n">Inspecionar</th></tr></thead>
          <tbody>
            ${rows.map(r => `<tr>
              <td><code>${esc(r.id)}</code></td>
              <td><strong>${esc(r.name)}</strong></td>
              <td>${esc(statusLabel(r.status))}</td>
              <td>${esc(r.provider || '—')} (${esc(r.root || 'sem raiz')})</td>
              <td class="n num">${r.brainTotal || 0}</td>
              <td class="n"><button type="button" class="btn mini" data-admin-act="inspect-room" data-room-id="${esc(r.id)}">Inspecionar sala</button></td>
            </tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhuma sala em memória.</td></tr>'}
          </tbody>
        </table>
      </div>`;
    } else if (st.dataTab === 'brain_files') {
      const roomOptions = st.serverRooms;
      const curRoomId = (st.inspectedRoom && st.inspectedRoom.snapshot && st.inspectedRoom.snapshot.id) || (roomOptions[0] && roomOptions[0].id) || '';
      const files = (st.inspectedRoom && st.inspectedRoom.files) ? st.inspectedRoom.files.filter(matchQ) : [];
      bodyHtml = `<div>
        <div class="linha-acoes" style="margin-bottom:12px">
          <label class="small" for="adm-brain-room-sel"><strong>Sala ativa:</strong></label>
          <select id="adm-brain-room-sel">
            ${roomOptions.map(r => `<option value="${esc(r.id)}" ${r.id === curRoomId ? 'selected' : ''}>${esc(r.name)} (${esc(r.id)} · ${r.brainTotal} arq)</option>`).join('')}
          </select>
          ${curRoomId ? `<button type="button" class="btn mini" data-admin-act="inspect-room" data-room-id="${esc(curRoomId)}">Carregar arquivos da sala</button>` : ''}
        </div>
        ${files.length ? `<div class="tabela-rolagem">
          <table class="tabela">
            <thead><tr><th>Caminho</th><th>Área</th><th>Tipo</th><th class="n">Tamanho</th><th class="n">Conteúdo</th></tr></thead>
            <tbody>
              ${files.map(f => `<tr>
                <td><code>${esc(f.path)}</code></td>
                <td>${esc(f.area || '—')}</td>
                <td><code>${esc(f.kind || 'doc')}</code></td>
                <td class="n num">${esc(fmtBytes(f.size))}</td>
                <td class="n">
                  <button type="button" class="btn mini" data-admin-act="inspect-room-file" data-room-id="${esc(curRoomId)}" data-file-path="${esc(f.path)}">Ler Markdown</button>
                </td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>` : '<p class="muted">Clique em "Carregar arquivos da sala" para listar e visualizar o texto dos documentos indexados no Company Brain.</p>'}
        ${st.inspectedFilePath ? `<div class="admin-drawer" style="margin-top:16px">
          <div class="admin-panel-head">
            <h3>Arquivo: <code>${esc(st.inspectedFilePath)}</code></h3>
            <button type="button" class="btn mini fantasma" data-admin-act="close-file-preview">Fechar leitura</button>
          </div>
          <pre class="admin-json-pre">${esc(st.inspectedFileText || '(arquivo sem texto em cache)')}</pre>
        </div>` : ''}
      </div>`;
    } else if (st.dataTab === 'access_logs') {
      const rows = getMergedAccessLogs().filter(matchQ).slice(0, 200);
      bodyHtml = `<div class="tabela-rolagem">
        <table class="tabela">
          <thead><tr><th>ID</th><th>Data</th><th>Origem</th><th>Evento</th><th>E-mail</th><th>Rota</th><th class="n">JSON</th></tr></thead>
          <tbody>
            ${rows.map(x => `<tr>
              <td class="small"><code>${esc(x.id)}</code></td>
              <td class="small num">${esc(fmtDate(x.at))}</td>
              <td>${esc(x.source)}</td>
              <td><code>${esc(x.eventType)}</code></td>
              <td>${esc(x.corporateEmail || x.email || '—')}</td>
              <td><code>${esc(x.route)}</code></td>
              <td class="n"><button type="button" class="btn mini" data-admin-act="inspect-json" data-json-kind="access_log" data-json-id="${esc(x.id)}">JSON</button></td>
            </tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhum log de acesso.</td></tr>'}
          </tbody>
        </table>
      </div>`;
    } else {
      const info = st.storageInfo || { files: {}, counts: {} };
      const fl = info.files || {};
      const ct = info.counts || {};
      bodyHtml = `<div class="grade-2" style="align-items:start">
        <div>
          <h3>Arquivos persistidos em disco no servidor (<code>${esc(info.dataDir || 'data/')}</code>)</h3>
          <table class="tabela">
            <thead><tr><th>Arquivo</th><th>Status</th><th class="n">Tamanho</th><th>Atualizado em</th></tr></thead>
            <tbody>
              <tr>
                <td><code>rooms.json</code></td>
                <td>${fl.roomsJson && fl.roomsJson.exists ? 'Presente' : 'Em memória'}</td>
                <td class="n num">${fmtBytes(fl.roomsJson && fl.roomsJson.bytes)}</td>
                <td class="small">${fmtDate(fl.roomsJson && fl.roomsJson.updatedAt)}</td>
              </tr>
              <tr>
                <td><code>admin-config.json</code></td>
                <td>${fl.adminConfigJson && fl.adminConfigJson.exists ? 'Presente' : 'Padrão em memória'}</td>
                <td class="n num">${fmtBytes(fl.adminConfigJson && fl.adminConfigJson.bytes)}</td>
                <td class="small">${fmtDate(fl.adminConfigJson && fl.adminConfigJson.updatedAt)}</td>
              </tr>
              <tr>
                <td><code>access-logs.json</code></td>
                <td>${fl.accessLogsJson && fl.accessLogsJson.exists ? 'Presente' : 'Em memória'}</td>
                <td class="n num">${fmtBytes(fl.accessLogsJson && fl.accessLogsJson.bytes)}</td>
                <td class="small">${fmtDate(fl.accessLogsJson && fl.accessLogsJson.updatedAt)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <h3>Contadores de estruturas armazenadas</h3>
          <table class="tabela">
            <tbody>
              <tr><td>Contatos corporativos (Firestore <code>/leads</code>)</td><td class="n num"><strong>${st.leads.length}</strong></td></tr>
              <tr><td>Papéis no Firestore (<code>/userRoles</code>)</td><td class="n num"><strong>${st.cloudRoles.length}</strong></td></tr>
              <tr><td>Papéis no servidor (<code>adminConfig.roles</code>)</td><td class="n num"><strong>${ct.rolesStored || st.serverRoles.length}</strong></td></tr>
              <tr><td>Partidas na nuvem (Firestore <code>/games</code>)</td><td class="n num"><strong>${st.cloudGames.length}</strong></td></tr>
              <tr><td>Salas ativas em memória (<code>store.rooms</code>)</td><td class="n num"><strong>${ct.roomsInMemory || st.serverRooms.length}</strong></td></tr>
              <tr><td>Arquivos indexados no Company Brain (memória)</td><td class="n num"><strong>${ct.brainFilesInMemory || 0}</strong></td></tr>
              <tr><td>Pedidos extraídos em memória</td><td class="n num"><strong>${ct.ordersInMemory || 0}</strong></td></tr>
              <tr><td>Prompts customizados ativos</td><td class="n num"><strong>${ct.promptOverrides || 0}</strong></td></tr>
            </tbody>
          </table>
          <div class="linha-acoes" style="margin-top:12px">
            <button type="button" class="btn mini" data-admin-act="inspect-json" data-json-kind="full_config" data-json-id="all">Ver JSON completo de configuração ativa</button>
          </div>
        </div>
      </div>`;
    }

    return `<div class="admin-section">
      <div class="painel">
        <div class="admin-panel-head">
          <div>
            <h2>Explorador de Dados Armazenados</h2>
            <p class="muted">Visualize e inspecione todos os tipos de dados armazenados na aplicação: coleções do Cloud Firestore, salas em memória, arquivos do Company Brain e arquivos persistidos em disco.</p>
          </div>
          <input id="adm-data-q" type="text" placeholder="Filtrar registros desta aba…" value="${esc(st.filters.dataQ)}" style="min-width:240px">
        </div>

        <nav class="abas" style="margin-bottom:16px">
          ${DATA_TABS.map(t => `<button type="button" data-admin-datatab="${esc(t.id)}" class="${st.dataTab === t.id ? 'ativa' : ''}">${esc(t.label)}</button>`).join('')}
        </nav>

        ${bodyHtml}

        ${st.inspectorJson ? `<div class="admin-drawer" style="margin-top:20px">
          <div class="admin-panel-head">
            <h3>Inspetor JSON · ${esc(st.inspectorTitle)}</h3>
            <div class="linha-acoes">
              <button type="button" class="btn mini" data-admin-act="copy-inspector-json">Copiar JSON</button>
              <button type="button" class="btn mini fantasma" data-admin-act="close-inspector">Fechar</button>
            </div>
          </div>
          <pre class="admin-json-pre">${esc(st.inspectorJson)}</pre>
        </div>` : ''}
      </div>
    </div>`;
  }

  function renderAnalyticsSection() {
    const a = st.analyticsDraft || buildAnalyticsDraft(st.analyticsData);
    const evList = [
      ['pageView', 'Visualização de páginas e rotas (#/demo, #/sala, #/mesa, #/admin)'],
      ['login', 'Autenticação com conta Google'],
      ['leadSubmit', 'Conclusão do cadastro corporativo (Lead)'],
      ['roomCreate', 'Criação de nova sala de jogo'],
      ['roomJoin', 'Entrada de participante em mesa ou telão'],
      ['stageAdvance', 'Avanço de etapa / rodada pelo mediador'],
      ['ragQuery', 'Perguntas enviadas ao Company Brain (RAG)'],
      ['demoStep', 'Navegação entre etapas do Modo Demo'],
      ['liveDay', 'Simulação de dias no Live Mode'],
    ];

    return `<div class="admin-section">
      <div class="painel">
        <div class="admin-panel-head">
          <div>
            <h2>Parametrização de Analytics</h2>
            <p class="muted">Configure provedores externos (Google Analytics 4, Google Tag Manager e Meta Pixel) e controle a auditoria interna de acessos e eventos de negócio.</p>
          </div>
          <button type="button" class="btn primario mini" data-admin-act="save-analytics" ${st.busyAction === 'save-analytics' ? 'disabled' : ''}>${st.busyAction === 'save-analytics' ? 'Salvando…' : 'Salvar parâmetros de Analytics'}</button>
        </div>

        <div class="admin-analytics-grid">
          <div class="admin-provider-box">
            <label class="admin-toggle">
              <input type="checkbox" id="adm-an-ga4-on" ${a.ga4Enabled ? 'checked' : ''}>
              <span><strong>Google Analytics 4 (GA4)</strong></span>
            </label>
            <div class="campo" style="margin-top:8px">
              <label for="adm-an-ga4-id">Measurement ID (formato <code>G-XXXXXXXXXX</code>)</label>
              <input id="adm-an-ga4-id" type="text" placeholder="G-XXXXXXXXXX" value="${esc(a.ga4MeasurementId)}">
            </div>
          </div>

          <div class="admin-provider-box">
            <label class="admin-toggle">
              <input type="checkbox" id="adm-an-gtm-on" ${a.gtmEnabled ? 'checked' : ''}>
              <span><strong>Google Tag Manager (GTM)</strong></span>
            </label>
            <div class="campo" style="margin-top:8px">
              <label for="adm-an-gtm-id">Container ID (formato <code>GTM-XXXXXXX</code>)</label>
              <input id="adm-an-gtm-id" type="text" placeholder="GTM-XXXXXXX" value="${esc(a.gtmContainerId)}">
            </div>
          </div>

          <div class="admin-provider-box">
            <label class="admin-toggle">
              <input type="checkbox" id="adm-an-pixel-on" ${a.metaPixelEnabled ? 'checked' : ''}>
              <span><strong>Meta Pixel</strong></span>
            </label>
            <div class="campo" style="margin-top:8px">
              <label for="adm-an-pixel-id">Pixel ID (8 a 20 dígitos numéricos)</label>
              <input id="adm-an-pixel-id" type="text" placeholder="123456789012345" value="${esc(a.metaPixelId)}">
            </div>
          </div>
        </div>

        <div class="admin-toggles-row" style="margin:20px 0">
          <label class="admin-toggle">
            <input type="checkbox" id="adm-an-internal" ${a.trackInternalAccess ? 'checked' : ''}>
            <span><strong>Registrar trilha interna de acessos (Servidor + Firestore):</strong> alimenta a seção "Acessos & Relatórios" em tempo real.</span>
          </label>
          <label class="admin-toggle">
            <input type="checkbox" id="adm-an-anonip" ${a.anonymizeIp ? 'checked' : ''}>
            <span><strong>Anonimizar endereço IP (LGPD):</strong> não armazena IP bruto nos logs internos e ativa <code>anonymize_ip</code> no GA4.</span>
          </label>
        </div>

        <h3>Eventos rastreados</h3>
        <div class="admin-events-grid">
          ${evList.map(([k, desc]) => `<label class="admin-toggle">
            <input type="checkbox" data-an-event="${esc(k)}" ${a.events && a.events[k] !== false ? 'checked' : ''}>
            <span><strong><code>${esc(k)}</code>:</strong> ${esc(desc)}</span>
          </label>`).join('')}
        </div>
      </div>
    </div>`;
  }

  function render() {
    const container = st.mountedEl;
    if (!container) return;

    if (container.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      return;
    }

    const brandHtml = (st.opts && st.opts.brandHtml) || '<a class="marca" href="#/">Company Brain</a>';
    const badgeHtml = (st.opts && typeof st.opts.authBadge === 'function' ? st.opts.authBadge() : '');

    let sectionHtml = '';
    if (st.loading && !st.loadedOnce) {
      sectionHtml = `<div class="painel"><p class="muted">Carregando ambiente de administração…</p></div>`;
    } else if (st.section === 'ai') {
      sectionHtml = renderAiSection();
    } else if (st.section === 'prompts') {
      sectionHtml = renderPromptsSection();
    } else if (st.section === 'cenarios') {
      sectionHtml = renderCenariosSection();
    } else if (st.section === 'cbanco') {
      sectionHtml = renderCbSection();
    } else if (st.section === 'roles') {
      sectionHtml = renderRolesSection();
    } else if (st.section === 'accesses') {
      sectionHtml = renderAccessesSection();
    } else if (st.section === 'games') {
      sectionHtml = renderGamesSection();
    } else if (st.section === 'data') {
      sectionHtml = renderDataSection();
    } else if (st.section === 'analytics') {
      sectionHtml = renderAnalyticsSection();
    } else {
      sectionHtml = renderOverviewSection();
    }

    container.innerHTML = `<div class="admin-shell">
      <header class="topo">
        ${brandHtml}
        <div class="linha-acoes">
          <span class="selo ao-vivo">Admin Console</span>
          <button type="button" class="btn mini" data-admin-act="refresh" ${st.loading ? 'disabled' : ''}>${st.loading ? 'Atualizando…' : 'Atualizar dados'}</button>
          <a class="btn mini" href="#/jogos">Partidas salvas</a>
          <a class="btn mini" href="#/demo">Modo Demo</a>
          <a class="btn mini fantasma" href="#/">Início</a>
          ${badgeHtml}
        </div>
      </header>

      <div class="admin-workspace">
        <aside class="admin-sidebar" aria-label="Menu de administração">
          <div class="admin-sidebar-title">Administração</div>
          <nav class="admin-nav">
            ${SECTIONS.map(sec => `<button type="button" class="${st.section === sec.id ? 'ativa' : ''}" data-admin-nav="${esc(sec.id)}">${esc(sec.label)}</button>`).join('')}
          </nav>
        </aside>

        <main class="admin-main">
          ${st.error ? `<div class="aviso" style="margin-bottom:16px">${esc(st.error)}</div>` : ''}
          ${sectionHtml}
        </main>
      </div>
    </div>`;
  }

  // ---------------- Eventos Delegados ----------------
  function attachEventsOnce(root) {
    if (root.dataset.adminBound === '1') return;
    root.dataset.adminBound = '1';

    root.addEventListener('click', async e => {
      const navBtn = e.target.closest('[data-admin-nav]');
      if (navBtn) {
        st.section = navBtn.dataset.adminNav;
        render();
        if (st.section === 'cbanco') cbCarregar();
        return;
      }
      const cbBtn = e.target.closest('[data-cb]');
      if (cbBtn) { await cbAcao(cbBtn.dataset.cb, cbBtn.dataset.v || '', cbBtn); return; }

      const cenAbrir = e.target.closest('[data-cen-abrir]');
      if (cenAbrir) {
        try { st.cenarioSel = cenAbrir.dataset.cenAbrir; st.cenarioDet = await apiFetch('/api/admin/cenarios/' + encodeURIComponent(st.cenarioSel)); render(); const el = st.mountedEl && st.mountedEl.querySelector('.adm-cen-det'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
        catch (err) { toast(err.message); }
        return;
      }
      const cenPub = e.target.closest('[data-cen-publico]');
      if (cenPub) {
        const publico = cenPub.dataset.v === '1';
        if (!(await confirmBox({ title: publico ? 'Tornar o cenário público?' : 'Tornar o cenário privado?', message: publico ? 'Ele aparece como modelo para todos os usuários.' : 'Ele deixa de aparecer para os usuários.', confirmLabel: publico ? 'Tornar público' : 'Tornar privado' }))) return;
        try { await apiFetch(`/api/admin/cenarios/${encodeURIComponent(cenPub.dataset.cenPublico)}/publico`, { method: 'PUT', body: JSON.stringify({ publico }) }); const r = await apiFetch('/api/admin/cenarios'); st.cenarios = r.cenarios || []; toast(publico ? 'Cenário público' : 'Cenário privado'); render(); }
        catch (err) { toast(err.message); }
        return;
      }
      const cenExp = e.target.closest('[data-cen-exportar]');
      if (cenExp && st.cenarioDet && st.cenarioDet.cenario) {
        const sc = { ...st.cenarioDet.cenario }; delete sc.publico;
        downloadFile(`cenario-${sc.id}.json`, JSON.stringify(sc, null, 2), 'application/json');
        return;
      }
      if (e.target.closest('[data-cen-importar]')) {
        const txt = (st.mountedEl.querySelector('#cen-import') || {}).value || '';
        try { const r = await apiFetch('/api/admin/cenarios/importar', { method: 'POST', body: JSON.stringify({ json: txt }) }); st.cenarioImport = ''; const l = await apiFetch('/api/admin/cenarios'); st.cenarios = l.cenarios || []; st.cenarioSel = r.resumo.id; st.cenarioDet = await apiFetch('/api/admin/cenarios/' + encodeURIComponent(r.resumo.id)); toast(r.validacao.ok ? 'Importado e validado' : `Importado com ${r.validacao.erros.length} erro(s)`); render(); }
        catch (err) { st.cenarioImport = txt; toast(err.message); }
        return;
      }
      if (e.target.closest('[data-cen-gerar]')) {
        const txt = (st.mountedEl.querySelector('#cen-desc') || {}).value || '';
        st.cenarioDescricao = txt; toast('Gerando a proposta de cenário...');
        try { const r = await apiFetch('/api/admin/cenarios/gerar', { method: 'POST', body: JSON.stringify({ descricao: txt }) }); const l = await apiFetch('/api/admin/cenarios'); st.cenarios = l.cenarios || []; st.cenarioSel = r.resumo.id; st.cenarioDet = await apiFetch('/api/admin/cenarios/' + encodeURIComponent(r.resumo.id)); toast('Proposta gerada: revise a validação e o ensaio'); render(); }
        catch (err) { toast(err.message); }
        return;
      }

      const dataTabBtn = e.target.closest('[data-admin-datatab]');
      if (dataTabBtn) {
        st.dataTab = dataTabBtn.dataset.adminDatatab;
        st.inspectorJson = null;
        render();
        return;
      }

      const promptSelBtn = e.target.closest('[data-select-prompt]');
      if (promptSelBtn) {
        st.selectedPromptKey = promptSelBtn.dataset.selectPrompt;
        render();
        return;
      }

      const pickModelBtn = e.target.closest('[data-pick-model]');
      if (pickModelBtn) {
        if (!st.aiDraft) st.aiDraft = buildAiDraft(st.aiData);
        st.aiDraft.model = pickModelBtn.dataset.pickModel;
        const inp = root.querySelector('#adm-ai-model');
        if (inp) inp.value = st.aiDraft.model;
        return;
      }

      const actBtn = e.target.closest('[data-admin-act]');
      if (!actBtn) return;
      const act = actBtn.dataset.adminAct;

      if (act === 'refresh') {
        await refreshAll(true);
        toast('Dados administrativos atualizados.');
        return;
      }

      if (act === 'export-contacts-csv') return exportContactsCsv();
      if (act === 'export-contacts-json') return exportContactsJson();
      if (act === 'export-companies-csv') return exportCompaniesSummaryCsv();
      if (act === 'export-accesses-csv') return exportAccessesCsv();
      if (act === 'export-accesses-json') return exportAccessesJson();

      if (act === 'clear-access-filters') {
        st.filters.accessQ = '';
        st.filters.accessType = '';
        st.filters.accessFrom = '';
        st.filters.accessTo = '';
        render();
        return;
      }

      if (act === 'save-ai') {
        if (!st.aiDraft) return;
        st.busyAction = 'save-ai';
        render();
        try {
          const res = await apiFetch('/api/admin/ai', {
            method: 'PUT',
            body: JSON.stringify(st.aiDraft),
          });
          st.aiData = { ...st.aiData, config: res.config, effective: res.effective };
          st.aiDraft = buildAiDraft(st.aiData);
          if (window.CompanyBrainDB?.saveAppConfigAdmin) {
            await window.CompanyBrainDB.saveAppConfigAdmin('ai', res.config).catch(() => {});
          }
          window.CompanyBrainAuth?.logAccessEvent('admin_action', {
            route: '#/admin',
            details: `Configuração de IA salva (${res.effective.model})`,
          });
          toast(`Configuração de IA salva (${res.effective.model}).`);
        } catch (err) {
          toast(err.message || 'Erro ao salvar configuração de IA.');
        } finally {
          st.busyAction = '';
          render();
        }
        return;
      }

      if (act === 'test-ai') {
        st.busyAction = 'test-ai';
        st.aiTestResult = null;
        render();
        try {
          const res = await apiFetch('/api/admin/ai/test', { method: 'POST', body: '{}' });
          st.aiTestResult = res;
          toast(res.ok ? `IA respondeu em ${res.elapsedMs} ms` : (res.erro || 'Falha no teste'));
        } catch (err) {
          st.aiTestResult = { ok: false, erro: err.message };
          toast(err.message || 'Erro ao testar IA.');
        } finally {
          st.busyAction = '';
          render();
        }
        return;
      }

      if (act === 'save-prompt') {
        const key = actBtn.dataset.promptKey;
        const text = st.promptDrafts[key];
        st.busyAction = `save-prompt:${key}`;
        render();
        try {
          const res = await apiFetch(`/api/admin/prompts/${encodeURIComponent(key)}`, {
            method: 'PUT',
            body: JSON.stringify({ text }),
          });
          st.prompts = res.prompts || st.prompts;
          if (res.prompt) st.promptDrafts[key] = res.prompt.currentText;
          if (window.CompanyBrainDB?.saveAppConfigAdmin) {
            const summaryMap = {};
            st.prompts.forEach(p => { if (p.isCustomized) summaryMap[p.key] = p.currentText.slice(0, 1200); });
            await window.CompanyBrainDB.saveAppConfigAdmin('prompts', summaryMap).catch(() => {});
          }
          toast(`Prompt "${key}" salvo e aplicado em tempo real.`);
        } catch (err) {
          toast(err.message || 'Erro ao salvar prompt.');
        } finally {
          st.busyAction = '';
          render();
        }
        return;
      }

      if (act === 'reset-prompt') {
        const key = actBtn.dataset.promptKey;
        const ok = await confirmBox({
          title: 'Restaurar prompt padrão de fábrica?',
          message: `O prompt "${key}" voltará ao texto original configurado na aplicação.`,
          confirmLabel: 'Restaurar padrão',
          cancelLabel: 'Cancelar',
        });
        if (!ok) return;
        st.busyAction = `reset-prompt:${key}`;
        render();
        try {
          const res = await apiFetch(`/api/admin/prompts/${encodeURIComponent(key)}`, {
            method: 'PUT',
            body: JSON.stringify({ reset: true }),
          });
          st.prompts = res.prompts || st.prompts;
          if (res.prompt) st.promptDrafts[key] = res.prompt.currentText;
          toast(`Prompt "${key}" restaurado ao padrão.`);
        } catch (err) {
          toast(err.message || 'Erro ao restaurar prompt.');
        } finally {
          st.busyAction = '';
          render();
        }
        return;
      }

      if (act === 'toggle-role') {
        const email = actBtn.dataset.roleEmail;
        const uid = actBtn.dataset.roleUid || '';
        const displayName = actBtn.dataset.roleName || '';
        const targetRole = actBtn.dataset.roleTarget;
        const ok = await confirmBox({
          title: `Alterar permissão para "${targetRole}"?`,
          message: `A conta ${email} passará a ter permissão de ${targetRole === 'admin' ? 'Administrador (acesso total ao painel #/admin)' : 'Usuário padrão'}.`,
          confirmLabel: `Confirmar (${targetRole})`,
          cancelLabel: 'Cancelar',
          danger: targetRole !== 'admin',
        });
        if (!ok) return;
        try {
          const res = await apiFetch('/api/admin/roles', {
            method: 'PUT',
            body: JSON.stringify({ uid, email, displayName, role: targetRole }),
          });
          st.serverRoles = res.roles || st.serverRoles;
          if (uid && window.CompanyBrainDB?.setUserRoleAdmin) {
            await window.CompanyBrainDB.setUserRoleAdmin({ uid, email, displayName, role: targetRole }).catch(() => {});
            st.cloudRoles = await window.CompanyBrainDB.listAllRolesAdmin().catch(() => st.cloudRoles);
          }
          toast(`Permissão de ${email} atualizada para ${targetRole}.`);
          render();
        } catch (err) {
          toast(err.message || 'Não foi possível alterar a permissão.');
        }
        return;
      }

      if (act === 'room-cmd') {
        const roomId = actBtn.dataset.roomId;
        const cmd = actBtn.dataset.cmd;
        if (cmd === 'delete' || cmd === 'end') {
          const ok = await confirmBox({
            title: cmd === 'delete' ? 'Remover sala da memória do servidor?' : 'Encerrar partida agora?',
            message: cmd === 'delete'
              ? 'A sala será descarregada da memória ativa do servidor Node.js. Se ela estiver salva no Firestore, continuará disponível no histórico da nuvem.'
              : 'O status da sala mudará para encerrado para todos os participantes conectados.',
            confirmLabel: cmd === 'delete' ? 'Remover da memória' : 'Encerrar partida',
            cancelLabel: 'Cancelar',
            danger: true,
          });
          if (!ok) return;
        }
        try {
          await apiFetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/action`, {
            method: 'POST',
            body: JSON.stringify({ action: cmd }),
          });
          const roomsRes = await apiFetch('/api/admin/rooms');
          st.serverRooms = roomsRes.rooms || [];
          toast(`Comando "${cmd}" executado na sala.`);
          render();
        } catch (err) {
          toast(err.message || 'Falha ao executar comando na sala.');
        }
        return;
      }

      if (act === 'open-server-room') {
        const id = actBtn.dataset.roomId;
        const key = actBtn.dataset.ownerKey;
        const name = actBtn.dataset.roomName || 'Sala';
        if (st.opts && typeof st.opts.onOpenRoomAsMediator === 'function') {
          st.opts.onOpenRoomAsMediator({ id, key, name });
        }
        return;
      }

      if (act === 'restore-cloud-game') {
        const gid = actBtn.dataset.gameId;
        const g = st.cloudGames.find(x => x.id === gid);
        if (g && st.opts && typeof st.opts.onResumeCloudGame === 'function') {
          await st.opts.onResumeCloudGame(g);
        }
        return;
      }

      if (act === 'delete-cloud-game') {
        const gid = actBtn.dataset.gameId;
        const gname = actBtn.dataset.gameName || gid;
        const ok = await confirmBox({
          title: 'Excluir partida do Cloud Firestore?',
          message: `A partida "${gname}" será removida permanentemente do banco de dados.`,
          confirmLabel: 'Confirmar exclusão',
          cancelLabel: 'Cancelar',
          danger: true,
        });
        if (!ok) return;
        try {
          await window.CompanyBrainDB.deleteGame(gid);
          st.cloudGames = st.cloudGames.filter(x => x.id !== gid);
          toast('Partida excluída do Cloud Firestore.');
          render();
        } catch (err) {
          toast(err.message || 'Erro ao excluir partida.');
        }
        return;
      }

      if (act === 'edit-lead') {
        const uid = actBtn.dataset.leadUid;
        const lead = st.leads.find(l => l.uid === uid);
        if (lead) {
          st.editingLeadUid = uid;
          st.leadDraft = { ...lead };
          render();
        }
        return;
      }

      if (act === 'cancel-lead-edit') {
        st.editingLeadUid = null;
        st.leadDraft = null;
        render();
        return;
      }

      if (act === 'save-lead-edit') {
        if (!st.editingLeadUid || !st.leadDraft) return;
        try {
          await window.CompanyBrainDB.updateLeadAdmin(st.editingLeadUid, st.leadDraft);
          st.leads = await window.CompanyBrainDB.listAllLeadsAdmin();
          st.editingLeadUid = null;
          st.leadDraft = null;
          toast('Dados do contato atualizados no Firestore.');
          render();
        } catch (err) {
          toast(err.message || 'Erro ao atualizar contato.');
        }
        return;
      }

      if (act === 'delete-lead') {
        const uid = actBtn.dataset.leadUid;
        const name = actBtn.dataset.leadName || uid;
        const ok = await confirmBox({
          title: 'Excluir cadastro de contato?',
          message: `O registro de "${name}" será removido da coleção leads do Cloud Firestore.`,
          confirmLabel: 'Excluir contato',
          cancelLabel: 'Cancelar',
          danger: true,
        });
        if (!ok) return;
        try {
          await window.CompanyBrainDB.deleteLeadAdmin(uid);
          st.leads = st.leads.filter(l => l.uid !== uid);
          toast('Contato removido.');
          render();
        } catch (err) {
          toast(err.message || 'Não foi possível excluir o contato.');
        }
        return;
      }

      if (act === 'inspect-room') {
        const roomId = actBtn.dataset.roomId || root.querySelector('#adm-brain-room-sel')?.value;
        if (!roomId) return;
        try {
          const data = await apiFetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/inspect`);
          st.inspectedRoom = data;
          st.inspectedFilePath = null;
          st.inspectedFileText = null;
          st.inspectorTitle = `Sala ${roomId}`;
          st.inspectorJson = JSON.stringify(data.snapshot, null, 2);
          render();
        } catch (err) {
          toast(err.message || 'Erro ao inspecionar sala.');
        }
        return;
      }

      if (act === 'inspect-room-file') {
        const roomId = actBtn.dataset.roomId;
        const filePath = actBtn.dataset.filePath;
        try {
          const data = await apiFetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/inspect?file=${encodeURIComponent(filePath)}`);
          st.inspectedRoom = data;
          st.inspectedFilePath = filePath;
          st.inspectedFileText = data.fileText || '(Conteúdo ainda não lido para o cache de memória; clique em "Ler" na sala)';
          render();
        } catch (err) {
          toast(err.message || 'Erro ao ler arquivo da sala.');
        }
        return;
      }

      if (act === 'close-file-preview') {
        st.inspectedFilePath = null;
        st.inspectedFileText = null;
        render();
        return;
      }

      if (act === 'inspect-json') {
        const kind = actBtn.dataset.jsonKind;
        const id = actBtn.dataset.jsonId;
        let target = null;
        if (kind === 'lead') target = st.leads.find(x => x.uid === id);
        else if (kind === 'role') target = getMergedUsers().find(x => x.email === id);
        else if (kind === 'cloud_game') target = st.cloudGames.find(x => x.id === id);
        else if (kind === 'access_log') target = getMergedAccessLogs().find(x => String(x.id) === String(id));
        else if (kind === 'full_config') {
          target = {
            ai: st.aiData,
            analytics: st.analyticsData,
            storage: st.storageInfo,
            promptsCustomized: st.prompts.filter(p => p.isCustomized),
          };
        }
        if (target) {
          st.inspectorTitle = `${kind}: ${id}`;
          st.inspectorJson = JSON.stringify(target, (k, v) => (v instanceof Set ? [...v] : v), 2);
          render();
        }
        return;
      }

      if (act === 'close-inspector') {
        st.inspectorJson = null;
        render();
        return;
      }

      if (act === 'copy-inspector-json') {
        if (st.inspectorJson) {
          try { await navigator.clipboard.writeText(st.inspectorJson); } catch { /* noop */ }
          toast('JSON copiado para a área de transferência.');
        }
        return;
      }

      if (act === 'save-analytics') {
        if (!st.analyticsDraft) return;
        st.busyAction = 'save-analytics';
        render();
        try {
          const res = await apiFetch('/api/admin/analytics', {
            method: 'PUT',
            body: JSON.stringify(st.analyticsDraft),
          });
          st.analyticsData = res.analytics;
          st.analyticsDraft = buildAnalyticsDraft(res.analytics);
          if (window.CompanyBrainAnalytics && res.publicAnalytics) {
            window.CompanyBrainAnalytics.configure(res.publicAnalytics);
          }
          if (window.CompanyBrainDB?.saveAppConfigAdmin) {
            await window.CompanyBrainDB.saveAppConfigAdmin('analytics', res.analytics).catch(() => {});
          }
          toast('Parametrização de Analytics salva e ativada.');
        } catch (err) {
          toast(err.message || 'Erro ao salvar parâmetros de Analytics.');
        } finally {
          st.busyAction = '';
          render();
        }
      }
    });

    root.addEventListener('input', e => {
      const t = e.target;
      if (t.id === 'adm-ai-model' && st.aiDraft) st.aiDraft.model = t.value;
      if (t.id === 'adm-ai-fallback' && st.aiDraft) st.aiDraft.fallbackModel = t.value;
      if (t.dataset.aiProf && st.aiDraft && st.aiDraft.profiles[t.dataset.aiProf]) {
        const f = t.dataset.aiField;
        st.aiDraft.profiles[t.dataset.aiProf][f] = f === 'thinking' ? t.value : Number(t.value);
      }
      if (t.dataset.promptEditor) {
        const k = t.dataset.promptEditor;
        st.promptDrafts[k] = t.value;
        const counter = root.querySelector('#adm-prompt-chars');
        if (counter) counter.textContent = String(t.value.length);
      }
      if (t.id === 'adm-role-email') st.newRoleForm.email = t.value;
      if (t.id === 'adm-role-name') st.newRoleForm.displayName = t.value;
      if (t.id === 'adm-roles-search') { st.filters.rolesQ = t.value; renderWithCaret(t.id); }
      if (t.id === 'adm-access-q') { st.filters.accessQ = t.value; renderWithCaret(t.id); }
      if (t.id === 'adm-games-q') { st.filters.gamesQ = t.value; renderWithCaret(t.id); }
      if (t.id === 'adm-data-q') { st.filters.dataQ = t.value; renderWithCaret(t.id); }
      if (t.id === 'adm-lead-name' && st.leadDraft) st.leadDraft.fullName = t.value;
      if (t.id === 'adm-lead-company' && st.leadDraft) st.leadDraft.company = t.value;
      if (t.id === 'adm-lead-role' && st.leadDraft) st.leadDraft.role = t.value;
      if (t.id === 'adm-lead-email' && st.leadDraft) st.leadDraft.corporateEmail = t.value;
      if (t.id === 'adm-lead-phone' && st.leadDraft) st.leadDraft.phone = t.value;
      if (t.id === 'adm-an-ga4-id' && st.analyticsDraft) st.analyticsDraft.ga4MeasurementId = t.value;
      if (t.id === 'adm-an-gtm-id' && st.analyticsDraft) st.analyticsDraft.gtmContainerId = t.value;
      if (t.id === 'adm-an-pixel-id' && st.analyticsDraft) st.analyticsDraft.metaPixelId = t.value;
    });

    root.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'adm-ai-autoinfer' && st.aiDraft) st.aiDraft.autoInfer = t.checked;
      if (t.id === 'adm-ai-agenttext' && st.aiDraft) st.aiDraft.agentAiText = t.checked;
      if (t.dataset.aiProf && st.aiDraft && st.aiDraft.profiles[t.dataset.aiProf]) {
        const f = t.dataset.aiField;
        st.aiDraft.profiles[t.dataset.aiProf][f] = f === 'thinking' ? t.value : Number(t.value);
      }
      if (t.id === 'adm-role-select') st.newRoleForm.role = t.value;
      if (t.id === 'adm-access-type') { st.filters.accessType = t.value; render(); }
      if (t.id === 'adm-access-from') { st.filters.accessFrom = t.value; render(); }
      if (t.id === 'adm-access-to') { st.filters.accessTo = t.value; render(); }
      if (t.id === 'adm-games-status') { st.filters.gamesStatus = t.value; render(); }
      if (t.id === 'adm-an-ga4-on' && st.analyticsDraft) st.analyticsDraft.ga4Enabled = t.checked;
      if (t.id === 'adm-an-gtm-on' && st.analyticsDraft) st.analyticsDraft.gtmEnabled = t.checked;
      if (t.id === 'adm-an-pixel-on' && st.analyticsDraft) st.analyticsDraft.metaPixelEnabled = t.checked;
      if (t.id === 'adm-an-internal' && st.analyticsDraft) st.analyticsDraft.trackInternalAccess = t.checked;
      if (t.id === 'adm-an-anonip' && st.analyticsDraft) st.analyticsDraft.anonymizeIp = t.checked;
      if (t.dataset.anEvent && st.analyticsDraft && st.analyticsDraft.events) {
        st.analyticsDraft.events[t.dataset.anEvent] = t.checked;
      }
    });

    root.addEventListener('submit', async e => {
      if (e.target.id === 'adm-form-role') {
        e.preventDefault();
        const email = st.newRoleForm.email.trim().toLowerCase();
        const displayName = st.newRoleForm.displayName.trim();
        const role = st.newRoleForm.role;
        if (!email) return toast('Informe o e-mail do usuário.');
        st.busyAction = 'add-role';
        render();
        try {
          const existing = getMergedUsers().find(u => u.email === email);
          const uid = existing ? existing.uid : '';
          const res = await apiFetch('/api/admin/roles', {
            method: 'PUT',
            body: JSON.stringify({ uid, email, displayName, role }),
          });
          st.serverRoles = res.roles || st.serverRoles;
          if (uid && window.CompanyBrainDB?.setUserRoleAdmin) {
            await window.CompanyBrainDB.setUserRoleAdmin({ uid, email, displayName, role }).catch(() => {});
            st.cloudRoles = await window.CompanyBrainDB.listAllRolesAdmin().catch(() => st.cloudRoles);
          }
          st.newRoleForm = { email: '', displayName: '', role: 'usuario' };
          toast(`Permissão "${role}" definida para ${email}.`);
        } catch (err) {
          toast(err.message || 'Erro ao definir permissão.');
        } finally {
          st.busyAction = '';
          render();
        }
      }
    });
  }

  function renderWithCaret(inputId) {
    const active = document.getElementById(inputId);
    const pos = active ? active.selectionStart : null;
    if (active) active.blur();
    render();
    const next = document.getElementById(inputId);
    if (next) {
      next.focus();
      if (typeof pos === 'number') {
        try { next.setSelectionRange(pos, pos); } catch { /* noop */ }
      }
    }
  }

  function mount(container, opts = {}) {
    st.mountedEl = container;
    st.opts = opts;
    attachEventsOnce(container);
    render();
    if (!st.loadedOnce && !st.loading) {
      refreshAll(false);
    }
  }

  window.CompanyBrainAdmin = {
    mount,
    refresh: () => refreshAll(true),
  };
})();
