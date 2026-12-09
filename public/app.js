/* Company Brain: The AI First Company. Aplicativo do jogo (sem build, JavaScript puro) */
(() => {
  'use strict';
  // Mesas da sala: começam com as da AfroConnect e passam a seguir o modelo que o servidor manda (2 a 8 mesas).
  let AREAS = ['com', 'ops', 'fin', 'cs'];
  const COR_BASE = { com: 'var(--com)', ops: 'var(--ops)', fin: 'var(--fin)', cs: 'var(--cs)', ceo: 'var(--ceo)', conhecimento: 'var(--tinta-2)', raiz: 'var(--tinta-2)' };
  const COR = { ...COR_BASE };
  const ehCenarioS = st => !!(st && st.modelo && st.modelo.tipo === 'cenario');
  function aplicarModelo(st) {
    if (!st || !st.areas) return;
    const ordem = (st.modelo && Array.isArray(st.modelo.ordem) ? st.modelo.ordem : Object.keys(st.areas)).filter(k => st.areas[k]);
    if (!ordem.length) return;
    AREAS = ordem;
    AREAS.forEach(k => { COR[k] = ehCenarioS(st) ? (st.areas[k].cor || 'var(--tinta-2)') : (COR_BASE[k] || st.areas[k].cor || 'var(--tinta-2)'); });
    document.documentElement.dataset.mesas = String(AREAS.length);
  }
  const app = document.getElementById('app');
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = v => (v === null || v === undefined ? null : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }));
  const pct = v => (v === null || v === undefined ? null : (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%');
  const dec = v => (v === null || v === undefined ? null : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const areaNome = (S, k) => (k === 'ceo' ? ((S && S.direcao && S.direcao.nome) || 'CEO') : k === 'conhecimento' ? 'Conhecimento' : k === 'raiz' ? 'Raiz' : (S && S.areas && S.areas[k] ? S.areas[k].nome : k));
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

  // ---------- Sessão ----------
  const owner = { get: () => { try { return JSON.parse(localStorage.getItem('cb_owner') || 'null'); } catch { return null; } }, set: v => localStorage.setItem('cb_owner', JSON.stringify(v)), clear: () => localStorage.removeItem('cb_owner') };
  const codeStore = { get: () => sessionStorage.getItem('cb_code') || localStorage.getItem('cb_code'), set: c => { sessionStorage.setItem('cb_code', c); localStorage.setItem('cb_code', c); }, clear: () => { sessionStorage.removeItem('cb_code'); localStorage.removeItem('cb_code'); } };

  let S = null; let receivedAt = 0; let hello = null; let config = null;
  let ownerTab = null; let rag = { q: '', res: null, busy: false }; const decisions = {}; let lastCardsSeen = {};
  let setupAiSel = {}; let setupOpenByStage = {};
  const COPY = new Map(); const COPY_IDS = new Map(); let copyN = 0;
  const copyId = text => { let id = COPY_IDS.get(text); if (!id) { id = 'c' + (++copyN); COPY_IDS.set(text, id); COPY.set(id, text); } return id; };

  const SETUP_STEPS = ['manual', 'install'];
  function setupStorageKey(a) { return `cb_setup_${S && S.room ? S.room.id : 'x'}_${a.key}`; }
  function getSetupDone(a) {
    try { const j = JSON.parse(localStorage.getItem(setupStorageKey(a)) || '{}'); return j && typeof j === 'object' ? j : {}; } catch { return {}; }
  }
  function toggleSetupDone(a, stepId) {
    const cur = getSetupDone(a);
    cur[stepId] = !cur[stepId];
    try { localStorage.setItem(setupStorageKey(a), JSON.stringify(cur)); } catch { /* sem storage */ }
  }
  function defaultAiIdForMesa(a) {
    const decl = S && S.mesa && S.mesa.eu && S.mesa.eu.ia ? S.mesa.eu.ia.nome : '';
    const n = String(decl || (a && a.ia) || '').toLowerCase();
    if (n.includes('gemini')) return 'gemini';
    if (n.includes('claude')) return 'claude';
    if (n.includes('copilot')) return 'copilot';
    if (n.includes('chatgpt')) return 'chatgpt';
    return 'outra';
  }
  function providerLabel(p) {
    return ({ gdrive: 'Google Drive', onedrive: 'OneDrive', github: 'GitHub', local: 'Pasta local', banco: 'Banco de dados' })[p] || 'Company Brain';
  }
  function prova1NoteKey(a) { return `cb_p1note_${S && S.room ? S.room.id : 'x'}_${a.key}`; }
  function getProva1Note(a) {
    try { return localStorage.getItem(prova1NoteKey(a)) || ''; } catch { return ''; }
  }
  function setProva1Note(a, val) {
    try { localStorage.setItem(prova1NoteKey(a), String(val || '').slice(0, 1200)); } catch { /* sem storage */ }
  }
  function buildProva1ActionText(a) {
    const base = a.prova1Action || '';
    const note = getProva1Note(a).trim();
    if (!note) return base;
    return base.replace(/\[cole aqui[^\]]*Conversa A[^\]]*\]/i, note);
  }
  const planBDraft = {};
  const planBState = { busy: false, last: {} };
  const decisaoDraft = {};
  function stageAreaKey(a) { return `${S && S.stage ? S.stage.id : 'pre'}:${a ? a.key : ''}`; }
  function resolvePromptText(p, decObj) {
    let text = String((p && p.texto) || '');
    if (p && p.decisao && decObj) {
      const val = decObj.opcao || decObj.texto || '';
      const full = decObj.porque ? `${val} (Motivo: ${decObj.porque})` : val;
      if (full) text = text.replace(/\{\{DECISAO\}\}/g, full);
    }
    return text;
  }
  function checkinDraftKey(a) { return `cb_checkin_${S && S.room ? S.room.id : 'x'}_${a.key}`; }
  function getCheckinDraft(a) {
    try { const j = JSON.parse(localStorage.getItem(checkinDraftKey(a)) || '{}'); return j && typeof j === 'object' ? j : {}; } catch { return {}; }
  }
  function setCheckinDraft(a, patchObj) {
    const cur = { ...getCheckinDraft(a), ...patchObj };
    try { localStorage.setItem(checkinDraftKey(a), JSON.stringify(cur)); } catch { /* sem storage */ }
    return cur;
  }
  function selectedAiName(a) {
    const guides = (a && a.aiGuides) || [];
    const chosenId = setupAiSel[a.key] || defaultAiIdForMesa(a);
    const g = guides.find(x => x.id === chosenId);
    return (g && g.nome) || (a && a.ia) || 'sua IA';
  }
  function buildCheckinPromptText(a) {
    let text = a.checkinPrompt || '';
    const draft = getCheckinDraft(a);
    const iaName = (draft.ia !== undefined ? draft.ia : selectedAiName(a)).trim();
    const papeis = (draft.papeis || '').trim();
    if (iaName) text = text.replace('(escreva o nome da IA usada nesta mesa)', iaName);
    if (papeis) text = text.replace('(nomes ou apelidos de Líder, Piloto da IA, Guardião, Porta-voz e Auditor)', papeis);
    return text;
  }

  // ---------- Rotas ----------
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    return { path: path || '', q: new URLSearchParams(qs || '') };
  }
  const go = (p) => { location.hash = '#/' + p; };

  // ---------- Persistência na nuvem (Firestore) ----------
  const dbGames = { list: [], loaded: false, loading: false, error: null, confirmDeleteId: null, viewer: null, viewerId: null, viewerLoading: false, viewerError: null, viewerTab: 'cockpit' };
  let lastSavedSig = '';
  let saveTimer = null;
  let restoringRoom = false;

  // ---------- Google Drive (OAuth client-side + explorador de pastas) ----------
  const gdriveUi = {
    busy: false,
    loadingFolders: false,
    foldersOpen: false,
    search: '',
    folders: [],
    selectedFolder: null, // { id, name }
    rootNameDraft: '',
    error: null,
    uploadOpen: false,
    uploadArea: '00_Conhecimento',
    uploadName: '',
    uploadContent: '',
  };

  function gdriveIcon() {
    if (window.CompanyBrainDrive && window.CompanyBrainDrive.googleIconHtml) {
      return window.CompanyBrainDrive.googleIconHtml;
    }
    return '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.96 10.71A5.4 5.4 0 0 1 3.68 9c0-.59.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"/></svg>';
  }

  function gsiButtonHtml(label, act, opts = {}) {
    const disabled = opts.disabled ? 'disabled' : '';
    const extraClass = opts.full ? ' gsi-full' : '';
    return `<button type="button" class="gsi-material-button${extraClass}" data-act="${esc(act)}" ${disabled}>
      <div class="gsi-material-button-state"></div>
      <div class="gsi-material-button-content-wrapper">
        <div class="gsi-material-button-icon">${gdriveIcon()}</div>
        <span class="gsi-material-button-contents">${esc(label)}</span>
      </div>
    </button>`;
  }

  // Modal de confirmação explícita (sem window.confirm / window.alert)
  function confirmDialog({ title, message, details = [], confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false }) {
    return new Promise(resolve => {
      const existing = document.getElementById('cb-confirm-backdrop');
      if (existing) existing.remove();
      const backdrop = document.createElement('div');
      backdrop.id = 'cb-confirm-backdrop';
      backdrop.className = 'cb-modal-backdrop';
      backdrop.innerHTML = `<div class="cb-modal" role="dialog" aria-modal="true" aria-labelledby="cb-modal-title">
        <div class="cb-modal-head">
          <h3 id="cb-modal-title">${esc(title)}</h3>
        </div>
        <div class="cb-modal-body">
          <p>${esc(message)}</p>
          ${details && details.length ? `<ul class="cb-modal-list">${details.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
        </div>
        <div class="cb-modal-actions">
          <button type="button" class="btn mini fantasma" data-modal-cancel>${esc(cancelLabel)}</button>
          <button type="button" class="btn mini ${danger ? 'perigo' : 'primario'}" data-modal-ok>${esc(confirmLabel)}</button>
        </div>
      </div>`;
      const finish = (val) => {
        document.removeEventListener('keydown', onKey);
        backdrop.remove();
        resolve(val);
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') finish(false);
      };
      backdrop.addEventListener('click', ev => {
        if (ev.target === backdrop || ev.target.closest('[data-modal-cancel]')) finish(false);
        else if (ev.target.closest('[data-modal-ok]')) finish(true);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(backdrop);
      const okBtn = backdrop.querySelector('[data-modal-ok]');
      if (okBtn) okBtn.focus();
    });
  }

  async function ensureDriveToken({ forceConsent = false } = {}) {
    if (!window.CompanyBrainDrive) {
      throw new Error('Integração Google Drive ainda está carregando. Tente novamente em instantes.');
    }
    const existing = !forceConsent && window.CompanyBrainDrive.getToken();
    if (existing) return existing;
    const res = await window.CompanyBrainDrive.connect({ forceConsent });
    return res.accessToken;
  }

  async function gdriveConnectRoom({ forceConsent = false } = {}) {
    const o = owner.get();
    if (!o) return toast('Sala não encontrada');
    const rootInput = document.getElementById('root-gdrive');
    const rootName = (gdriveUi.selectedFolder && gdriveUi.selectedFolder.name)
      || (rootInput ? rootInput.value.trim() : '')
      || gdriveUi.rootNameDraft
      || `Company Brain ${(S && S.room && S.room.companyName) || 'AfroConnect'} - ${S ? S.room.name : 'Sala'}`;
    const rootId = gdriveUi.selectedFolder ? gdriveUi.selectedFolder.id : '';

    gdriveUi.busy = true;
    gdriveUi.error = null;
    render();
    try {
      const token = await ensureDriveToken({ forceConsent });
      const resp = await fetch(`/api/rooms/${encodeURIComponent(o.id)}/gdrive/connect`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'authorization': `Bearer ${token}`,
          'x-owner-key': o.key,
        },
        body: JSON.stringify({ rootName, rootId }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        if (resp.status === 401 && window.CompanyBrainDrive) window.CompanyBrainDrive.clearToken();
        throw new Error(data.erro || 'Não foi possível conectar o Google Drive.');
      }
      gdriveUi.error = null;
      toast(`Google Drive conectado: ${data.storage && data.storage.root ? data.storage.root : rootName}`);
    } catch (err) {
      gdriveUi.error = err && err.message ? err.message : 'Erro ao conectar Google Drive.';
      toast(gdriveUi.error);
    } finally {
      gdriveUi.busy = false;
      render();
    }
  }

  async function gdriveRefreshRoomToken() {
    const o = owner.get();
    if (!o) return;
    gdriveUi.busy = true;
    gdriveUi.error = null;
    render();
    try {
      // Sempre pede um acesso novo (o guardado no navegador vence junto com o do servidor), sem repetir o consentimento.
      if (window.CompanyBrainDrive && window.CompanyBrainDrive.clearToken) window.CompanyBrainDrive.clearToken();
      const token = await ensureDriveToken({ forceConsent: false });
      const resp = await fetch(`/api/rooms/${encodeURIComponent(o.id)}/gdrive/refresh-token`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'authorization': `Bearer ${token}`,
          'x-owner-key': o.key,
        },
        body: JSON.stringify({}),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) throw new Error(data.erro || 'Falha ao renovar acesso ao Google Drive.');
      toast('Acesso ao Google Drive renovado e sincronizado!');
    } catch (err) {
      gdriveUi.error = err && err.message ? err.message : 'Erro ao renovar acesso ao Google Drive.';
      toast(gdriveUi.error);
    } finally {
      gdriveUi.busy = false;
      render();
    }
  }

  async function gdriveBrowseFolders() {
    if (!window.CompanyBrainDrive) return toast('Google Drive ainda carregando…');
    gdriveUi.loadingFolders = true;
    gdriveUi.foldersOpen = true;
    gdriveUi.error = null;
    render();
    try {
      const folders = await window.CompanyBrainDrive.listFolders(gdriveUi.search);
      gdriveUi.folders = folders;
    } catch (err) {
      gdriveUi.error = err && err.message ? err.message : 'Não foi possível listar pastas do Google Drive.';
      toast(gdriveUi.error);
    } finally {
      gdriveUi.loadingFolders = false;
      render();
    }
  }

  const dataHora = t => {
    if (!t) return '—';
    try { return new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch { return '—'; }
  };
  const statusLabel = s => ({ setup: 'Preparação', running: 'Em andamento', paused: 'Pausado', ended: 'Encerrado' })[s] || 'Preparação';

  function persistSig(p) {
    if (!p) return '';
    const k = p.kpis || {};
    return JSON.stringify([
      p.id, p.name, p.status, p.stageIndex, p.stageId,
      p.storage && p.storage.provider, p.storage && p.storage.connected, p.storage && p.storage.seeded,
      p.brainTotal, (p.orders || []).length, (p.snapshots || []).length,
      (p.learnings || []).length, (p.teamDecisions || []).length,
      Object.keys(p.decisions || {}).length, (p.timeline || []).length,
      k.carteira, k.receitaRealizada, k.resultado, k.caixa, k.alertas, k.pontualidade, k.satisfacao,
    ]);
  }

  async function persistRoomNow(snap, ownerKey, { silent = true } = {}) {
    if (!window.CompanyBrainDB || !window.CompanyBrainAuth || window.CompanyBrainAuth.getState().status !== 'ready') return false;
    if (!snap || !snap.id || !ownerKey) return false;
    try {
      const res = await window.CompanyBrainDB.saveGame(snap, ownerKey);
      if (res && res.ok) {
        lastSavedSig = persistSig(snap);
        if (!silent) toast(res.locked ? 'Partida encerrada já arquivada no banco de dados' : 'Partida salva no banco de dados');
        return true;
      }
    } catch (e) {
      if (!silent) toast('Não foi possível salvar no banco de dados: ' + (e.message || 'erro'));
    }
    return false;
  }

  let lastPersistComDados = false;
  function scheduleAutoPersist(stateObj) {
    if (!stateObj || stateObj.role !== 'owner' || !stateObj.persist) return;
    const o = owner.get();
    if (!o || o.id !== stateObj.room.id || !o.key) return;
    const sig = persistSig(stateObj.persist);
    if (sig === lastSavedSig) return;
    // Defesa: se o servidor perdeu os dados (reinício sem disco), não sobrescreve a foto boa da nuvem.
    const pd = stateObj.persist; const temDados = !!((pd.orders || []).length || (pd.kpis && Object.values(pd.kpis).some(v => typeof v === 'number' && v)));
    if (temDados) lastPersistComDados = true;
    else if (lastPersistComDados) return;
    clearTimeout(saveTimer);
    const immediate = stateObj.game && stateObj.game.status === 'ended';
    saveTimer = setTimeout(() => {
      persistRoomNow(stateObj.persist, o.key, { silent: true });
    }, immediate ? 200 : 1400);
  }

  async function refreshSavedGames(force = false) {
    if (!window.CompanyBrainDB || !window.CompanyBrainAuth || window.CompanyBrainAuth.getState().status !== 'ready') return;
    if (dbGames.loading || (dbGames.loaded && !force)) return;
    dbGames.loading = true; dbGames.error = null;
    if (shell === 'jogos') render();
    try {
      dbGames.list = await window.CompanyBrainDB.listMyGames();
      dbGames.loaded = true;
    } catch (e) {
      dbGames.error = 'Não foi possível carregar as partidas salvas.';
      console.error(e);
    } finally {
      dbGames.loading = false;
      render();
    }
  }

  async function loadSavedGameViewer(id) {
    if (!window.CompanyBrainDB || !id) return;
    if (dbGames.viewerLoading && dbGames.viewerId === id) return;
    dbGames.viewerId = id;
    dbGames.viewerLoading = true;
    dbGames.viewerError = null;
    dbGames.viewer = null;
    render();
    try {
      const g = await window.CompanyBrainDB.getGame(id);
      if (!g) dbGames.viewerError = 'Partida não encontrada ou sem permissão de acesso.';
      else dbGames.viewer = g;
    } catch (e) {
      dbGames.viewerError = 'Não foi possível ler os dados desta partida.';
      console.error(e);
    } finally {
      dbGames.viewerLoading = false;
      render();
    }
  }

  async function resumeSavedGame(gameDoc) {
    if (!gameDoc || !gameDoc.id || !gameDoc.ownerKey) {
      toast('Dados insuficientes para retomar esta partida');
      return;
    }
    try {
      const res = await fetch('/api/rooms/restore', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(gameDoc),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast((data && data.erro) || 'Não foi possível restaurar a partida');
        return;
      }
      owner.set({ id: data.id, key: data.ownerKey, name: data.name || gameDoc.name });
      ownerTab = gameDoc.status === 'setup' ? 'setup' : (gameDoc.status === 'ended' ? 'cockpit' : 'controle');
      hello = null; S = null;
      lastSavedSig = persistSig(gameDoc);
      toast(data.reconnected ? 'Partida retomada com Company Brain reconectado' : 'Partida retomada do ponto salvo');
      go('sala');
    } catch (e) {
      toast('Erro ao restaurar partida no servidor');
    }
  }

  function downloadTextFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportSavedCsv(g) {
    const cols = ['pedido', 'cliente', 'qtd', 'preco', 'desconto', 'prazo', 'status', 'estoque', 'compra', 'custo_compra', 'logistica', 'previsao', 'viabilidade', 'custo_real', 'receita', 'custo', 'margem', 'parecer', 'recebido', 'pago', 'decisao', 'margem_aprovacao', 'contato', 'dia_entrega', 'entregues', 'nota', 'ocorrencia'];
    const csvEsc = v => { const s = v === null || v === undefined ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = (g.orders || []).map(o => cols.map(c => csvEsc(c === 'margem' && o.margem !== null && o.margem !== undefined ? (o.margem * 100).toFixed(2) : o[c])).join(';'));
    const csv = '\uFEFF' + [cols.join(';'), ...rows].join('\n');
    downloadTextFile(`company_brain_${g.id}_pedidos.csv`, csv, 'text/csv;charset=utf-8');
  }

  function exportSavedJson(g) {
    const safe = { ...g };
    delete safe.ownerKey;
    downloadTextFile(`company_brain_${g.id}_relatorio.json`, JSON.stringify(safe, null, 2), 'application/json;charset=utf-8');
  }

  // ---------- Socket ----------
  const socket = io({ transports: ['websocket', 'polling'] });
  socket.on('connect', () => { if (hello) socket.emit('hello', hello, onHello); });
  socket.on('state', st => {
    S = st; receivedAt = Date.now();
    aplicarModelo(st);
    scheduleAutoPersist(st);
    render();
    ligarBrainPendente(st);
  });
  async function onHello(r) {
    if (!r || !r.ok) {
      if (hello && hello.roomId && hello.ownerKey && !restoringRoom && window.CompanyBrainDB && window.CompanyBrainAuth?.getState().status === 'ready') {
        restoringRoom = true;
        try {
          const saved = await window.CompanyBrainDB.getGame(hello.roomId);
          if (saved && saved.ownerKey === hello.ownerKey) {
            const resp = await fetch('/api/rooms/restore', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(saved),
            });
            const data = await resp.json();
            if (resp.ok && data.ok) {
              restoringRoom = false;
              toast('Partida recuperada automaticamente do banco de dados');
              socket.emit('hello', hello, onHello);
              return;
            }
          }
        } catch (e) { console.error('Falha na recuperação automática:', e); }
        restoringRoom = false;
      }
      toast((r && r.erro) || 'Não foi possível entrar');
      if (hello && hello.code) codeStore.clear();
      hello = null;
      render();
      return;
    }
    // O aparelho mandou um check-in salvo que a sala não reconhece (sala nova ou dados apagados): recomeça o check-in.
    if (hello && hello.code && hello.pid && !r.pid) { partStore.clear(hello.code); hello = { code: hello.code }; }
  }
  function connectAs(h) { hello = h; S = null; if (socket.connected) socket.emit('hello', h, onHello); }
  const emit = (ev, payload) => new Promise(res => socket.emit(ev, payload || {}, r => res(r || { ok: false, erro: 'Sem resposta' })));

  fetch('/api/config').then(r => r.json()).then(c => {
    config = c;
    if (c && c.analytics && window.CompanyBrainAnalytics) {
      window.CompanyBrainAnalytics.configure(c.analytics);
    }
    render();
  }).catch(() => {});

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
  let authGateSig = '';
  function setShell(name, html) {
    if (shell !== name) {
      app.querySelector('#live-root')?.live?.dispose();
      app.querySelector('#demo-root')?.demo?.dispose();
      app.querySelector('#apr-root')?.apr?.dispose();
      app.innerHTML = html;
      shell = name;
      regions.clear();
      prepararMenusTopo(app);
    }
  }
  // Em tela estreita as ações do cabeçalho ficam atrás de um botão Menu (lista vertical, sem rolagem lateral).
  function prepararMenusTopo(raiz) {
    raiz.querySelectorAll('.topo').forEach((topo, i) => {
      const acoes = topo.querySelector(':scope > .linha-acoes');
      if (!acoes || topo.querySelector(':scope > .menu-topo-btn')) return;
      if (!acoes.id) acoes.id = 'acoes-topo-' + i;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn mini menu-topo-btn'; b.dataset.act = 'menu-topo';
      b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', acoes.id); b.setAttribute('aria-label', 'Menu');
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Menu</span>';
      topo.insertBefore(b, acoes);
    });
  }
  function fecharMenusTopo() {
    document.querySelectorAll('.topo.menu-aberto').forEach(t => { t.classList.remove('menu-aberto'); t.querySelector('.menu-topo-btn')?.setAttribute('aria-expanded', 'false'); });
  }
  // Tabelas: cada célula recebe o rótulo da coluna; se a tabela não cabe no espaço, vira cartões (sem rolagem lateral).
  let ajusteTabelas = 0;
  function ajustarTabelas() {
    ajusteTabelas = 0;
    document.querySelectorAll('table.tabela').forEach(tb => {
      const cab = [...tb.querySelectorAll('thead th')].map(th => th.textContent.trim());
      if (cab.length) tb.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, k) => { if (td.dataset.label === undefined && cab[k] !== undefined) td.dataset.label = cab[k]; }));
      tb.classList.remove('cartoes');
      const caixa = tb.parentElement;
      if (!caixa || !tb.offsetWidth) return;
      const limite = caixa.clientWidth - (parseFloat(getComputedStyle(caixa).paddingLeft) || 0) - (parseFloat(getComputedStyle(caixa).paddingRight) || 0);
      if (tb.scrollWidth > limite + 1 || (innerWidth < 600 && cab.length > 3)) tb.classList.add('cartoes');
    });
  }
  function agendarAjusteTabelas() { if (!ajusteTabelas) ajusteTabelas = requestAnimationFrame(ajustarTabelas); }
  new MutationObserver(agendarAjusteTabelas).observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
  window.addEventListener('resize', agendarAjusteTabelas);
  const authBadge = () => (window.CompanyBrainAuth ? window.CompanyBrainAuth.userBadgeHtml() : '');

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
    document.querySelectorAll('[data-drive-resta]').forEach(el => {
      const resta = Number(el.dataset.driveResta) - agoraServidor();
      el.textContent = resta > 0 ? `${Math.ceil(resta / 60000)} min` : 'instantes';
      if (resta <= 0 && S && S.role === 'owner') { regions.delete('s-sync'); patch('s-sync', avisoSync()); }
    });
    document.querySelectorAll('[data-alerta-seg]').forEach(el => {
      const al = S && S.ownerView && S.ownerView.conducao && S.ownerView.conducao.alerta; if (!al) return;
      el.textContent = String(Math.max(0, Math.ceil((al.ate - (Date.now() + (S.now - receivedAt))) / 1000)));
    });
    document.querySelectorAll('[data-holofote]').forEach(el => {
      if (!S || !S.game.spotlightAt) return;
      const left = 120000 - (Date.now() + (S.now - receivedAt) - S.game.spotlightAt);
      el.textContent = fmtTime(left); el.classList.toggle('esgotado', left < 0);
    });
  }, 500);

  // Marca do produto com a assinatura da BITi9 (logo oficial do Design System: escuro no claro, branco no escuro).
  const logoBiti9 = (branco, tipo = 'completa') => `/brand/biti9-logo-${tipo}${branco ? '-branco' : ''}.svg`;
  const marca = (dark, href = "#/") => `<span class="marca-grupo"><a class="marca" href="${href}"><span class="no" aria-hidden="true"></span>Company Brain</a><a class="assinatura-biti9" href="https://biti9.com.br" target="_blank" rel="noopener" title="BITi9"><span>uma experiência</span><img src="${logoBiti9(dark)}" alt="BITi9" width="42" height="20"></a></span>`;
  const semDados = '<span class="sem">sem dados</span>';
  const val = (v, f) => (v === null || v === undefined ? semDados : esc(f(v)));

  // ---------- Trilha ----------
  function trilha(horizontal) {
    if (!S) return '';
    const i = S.game.stageIndex; const ended = S.game.status === 'ended';
    return `<ol class="trilha${horizontal ? ' horizontal' : ''}">` + S.stages.map((st, k) => {
      const cls = ended || k < i ? 'feito' : k === i ? 'agora' : 'futuro';
      return `<li class="${cls}"><span class="ponto" aria-hidden="true"></span><span class="t">${esc(st.titulo)}</span><span class="s">${esc(st.rodada)}, ${st.min} min${k === i && !ended ? ' (agora)' : ''}</span></li>`;
    }).join('') + '</ol>';
  }

  function savedGameCardHtml(g, compact = false) {
    const k = g.kpis || {};
    const confirming = dbGames.confirmDeleteId === g.id;
    const prov = g.storage && g.storage.provider ? providerLabel(g.storage.provider) : 'Sem repositório';
    const stageLine = g.stageRodada ? `${g.stageRodada}: ${g.stageTitle || ''}` : (g.stageTitle || 'Antes de começar');
    return `<article class="saved-card${compact ? ' compact' : ''}">
      <div class="saved-card-head">
        <div>
          <div class="saved-card-title"><strong>${esc(g.name || 'Sessão Company Brain')}</strong><span class="saved-status st-${esc(g.status || 'setup')}">${esc(statusLabel(g.status))}</span></div>
          <div class="saved-card-meta">${esc(stageLine)} · ${esc(prov)} · Salvo em ${esc(dataHora(g.updatedAtMs || g.createdAtMs))}</div>
        </div>
      </div>
      <div class="saved-kpis">
        <span><strong>Carteira:</strong> ${brl(k.carteira) || 'sem dados'}</span>
        <span><strong>Receita:</strong> ${brl(k.receitaRealizada) || 'sem dados'}</span>
        <span><strong>Pedidos:</strong> ${(g.orders || []).length}</span>
        <span><strong>Arquivos:</strong> ${g.brainTotal || (g.filesSummary || []).length}</span>
        ${k.alertas ? `<span class="saved-alert"><strong>Alertas:</strong> ${k.alertas}</span>` : ''}
      </div>
      <div class="linha-acoes saved-actions">
        <button type="button" class="btn mini primario" data-resume-game="${esc(g.id)}">${g.status === 'ended' ? 'Reabrir sala' : 'Retomar partida'}</button>
        <a class="btn mini" href="#/jogo?id=${encodeURIComponent(g.id)}">Visualizar dados</a>
        ${!compact ? (confirming
          ? `<button type="button" class="btn mini perigo" data-delete-confirm="${esc(g.id)}">Confirmar exclusão</button><button type="button" class="btn mini fantasma" data-delete-cancel>Cancelar</button>`
          : `<button type="button" class="btn mini fantasma" data-delete-ask="${esc(g.id)}">Excluir</button>`) : ''}
      </div>
    </article>`;
  }

  // ======================= ENTRADA =======================
  function viewEntrada() {
    const q = route().q; const pre = (q.get('c') || '').toUpperCase().slice(0, 6);
    const o = owner.get();
    if (!dbGames.loaded && !dbGames.loading) refreshSavedGames(false);
    setShell('entrada', `<div class="entrada">
      <header class="topo">${marca(true)}<nav class="linha-acoes"><a class="btn primario mini" href="#/demo">Modo Demo</a><a class="btn mini" href="#/jogos">Partidas salvas</a><a class="btn mini" href="/live">Live Mode</a><a class="btn mini" href="#/casa">Jogue em casa</a>${authBadge()}</nav></header>
      <main class="palco">
        <div class="palco-texto">
          <h1 class="titulo-gigante"><span>Company</span><span>Brain</span></h1>
          <p class="subtitulo-gigante">The AI First Company</p>
          <div class="fio-areas" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
          <p class="sub-entrada">Quatro mesas, quatro IAs e uma fonte única. Vocês operam uma empresa fictícia, guardam o que sabem no Company Brain e o CEO decide com base nele.</p>
          <div class="linha-acoes">
            <a class="btn primario" href="#/demo">Ver Modo Demo (4 bots + Cockpit)</a>
            <a class="btn" href="#/jogos">Minhas partidas salvas</a>
          </div>
        </div>
        <div class="porta">
          <form id="form-codigo" autocomplete="off">
            <label class="porta-rotulo" for="cx0">Código da sua mesa</label>
            <div class="codigo-caixas" role="group" aria-label="Código da sua mesa">${[0, 1, 2, 3, 4, 5].map(i => `<input id="cx${i}" inputmode="text" maxlength="1" aria-label="Caractere ${i + 1}" data-i="${i}" value="${esc(pre[i] || '')}">`).join('')}</div>
            <button class="btn primario grande" type="submit">Entrar na mesa</button>
          </form>
          <p class="porta-nota">O mediador mostra os códigos no telão.</p>
          <div class="porta-rodape">
            <a class="btn" href="#/criar">Criar uma sala</a>
            ${o ? `<a class="btn" href="#/sala">Voltar para "${esc(o.name || 'minha sala')}"</a>` : ''}
          </div>
        </div>
      </main>
      <section class="entrada-salvas" id="entrada-salvas"></section>
      <footer class="rodape"><span>Jogo didático sobre Second Brain corporativo. Todos os dados, empresas e pessoas são fictícios.</span><a class="assinatura-rodape" href="https://biti9.com.br" target="_blank" rel="noopener">Company Brain é uma experiência <img src="${logoBiti9(true)}" alt="BITi9" width="46" height="22"></a></footer>
    </div>`);
    const salvasHtml = dbGames.list.length
      ? `<div class="entrada-salvas-box"><div class="entrada-salvas-head"><h2>Suas partidas salvas</h2><a class="btn mini" href="#/jogos">Ver todas (${dbGames.list.length})</a></div><div class="saved-grid">${dbGames.list.slice(0, 3).map(g => savedGameCardHtml(g, true)).join('')}</div></div>`
      : '';
    patch('entrada-salvas', salvasHtml);
    const boxes = [...app.querySelectorAll('.codigo-caixas input')];
    if (!boxes[0].dataset.bound) {
      boxes[0].dataset.bound = '1';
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
  }

  // ======================= CRIAR SALA =======================
  // Criação em passos: modelo de jogo, cenário, mesas (multiáreas), participação (multiplayer), Company Brain
  // e revisão. Só depois da sala criada entram as pessoas, pelo check-in de cada mesa.
  const MODOS_JOGO = [
    { id: 'empresa', nome: 'Empresa integrada', resumo: 'Várias áreas de uma empresa trabalham com a mesma fonte, e a direção decide com evidência.', exemplo: 'Comercial, Operações, Financeiro e Pós-Vendas' },
    { id: 'fabrica', nome: 'Fábrica de software', resumo: 'Um time de produto e engenharia leva uma entrega do pedido do cliente à produção, com segurança e qualidade.', exemplo: 'PO, Arquitetura, Desenvolvimento, Infraestrutura, Segurança, Qualidade e Sustentação' },
    { id: 'area', nome: 'Área em foco', resumo: 'Um departamento visto por dentro: cada mesa é uma função da mesma área, do primeiro contato à renovação.', exemplo: 'Marketing, SDR, Closer, Customer Success e RevOps' },
  ];
  const PASSOS_CRIAR = [
    { id: 'modelo', nome: 'Modelo de jogo' }, { id: 'cenario', nome: 'Cenário' }, { id: 'mesas', nome: 'Mesas' },
    { id: 'participacao', nome: 'Participação' }, { id: 'brain', nome: 'Company Brain' }, { id: 'revisar', nome: 'Revisar' },
  ];
  const criarUi = { passo: 0, modo: 'empresa', cenarioId: 'afroconnect', cenarios: null, erro: null, mesas: {}, agentes: true, participacao: 'aparelhos', pessoasPorMesa: 8, iasPorMesa: 4, brain: 'depois', bancoModo: null, nome: 'Sessão Company Brain', direcaoNome: '', substituta: undefined, enviando: false };
  const cenarioSel = () => (criarUi.cenarios || []).find(c => c.id === criarUi.cenarioId) || null;
  const cenariosDoModo = m => (criarUi.cenarios || []).filter(c => c.modo === m && c.jogavel);
  function criarAjustarCenario() {
    const lista = cenariosDoModo(criarUi.modo);
    if (!lista.some(c => c.id === criarUi.cenarioId)) criarUi.cenarioId = lista[0] ? lista[0].id : null;
    const sc = cenarioSel(); if (!sc) return;
    const ids = sc.mesasDet.map(m => m.id);
    if (Object.keys(criarUi.mesas).join() !== ids.join()) { criarUi.mesas = Object.fromEntries(ids.map(id => [id, 'pessoas'])); criarUi.direcaoNome = sc.direcao; criarUi.substituta = sc.substituta || ''; }
    const lim = sc.limites || {};
    criarUi.limiteMesa = lim.pessoasPorMesa || 8; criarUi.limiteIas = lim.iasPorMesa || 4; criarUi.limiteSala = lim.pessoasPorSala || 40;
    criarUi.pessoasPorMesa = Math.min(Math.max(2, criarUi.pessoasPorMesa), criarUi.limiteMesa);
    criarUi.iasPorMesa = Math.min(Math.max(1, criarUi.iasPorMesa), criarUi.limiteIas);
  }
  function criarResumoMesas(sc) {
    const n = Object.values(criarUi.mesas).filter(v => v === 'pessoas').length; const total = sc.mesasDet.length; const resto = total - n;
    const outro = criarUi.agentes ? (resto === 1 ? 'agente de IA' : 'agentes de IA') : 'dados sintéticos automáticos';
    if (n === total) return `As ${total} mesas terão pessoas.`;
    if (n === 0) return criarUi.agentes ? `Os ${total} agentes de IA jogam e você assiste no papel de ${criarUi.direcaoNome || sc.direcao}.` : `Nenhuma mesa com pessoas: as ${total} recebem dados sintéticos.`;
    return `${n} ${n === 1 ? 'mesa' : 'mesas'} com pessoas e ${resto} com ${outro}.`;
  }
  function criarCorpo() {
    const sc = cenarioSel();
    const passo = PASSOS_CRIAR[criarUi.passo].id;
    if (!criarUi.cenarios) return '<p class="muted">Carregando os modelos de jogo…</p>';
    if (passo === 'modelo') {
      return `<fieldset class="cr-bloco"><legend>Que tipo de partida você quer conduzir?</legend><div class="cr-opcoes cr-3">${MODOS_JOGO.map(m => {
        const n = cenariosDoModo(m.id).length;
        return `<button type="button" class="cr-op ${criarUi.modo === m.id ? 'sel' : ''}" data-cr="modo" data-v="${m.id}" aria-pressed="${criarUi.modo === m.id}" ${n ? '' : 'disabled'}><strong>${esc(m.nome)}</strong><span>${esc(m.resumo)}</span><small>Mesas como ${esc(m.exemplo)}.</small><small class="cr-qtd">${n ? `${n} ${n === 1 ? 'cenário disponível' : 'cenários disponíveis'}` : 'Nenhum cenário publicado pelo admin'}</small></button>`;
      }).join('')}</div></fieldset>`;
    }
    if (passo === 'cenario') {
      const lista = cenariosDoModo(criarUi.modo);
      return `<fieldset class="cr-bloco"><legend>Escolha a empresa da partida (${esc((MODOS_JOGO.find(m => m.id === criarUi.modo) || {}).nome || '')})</legend><div class="cr-opcoes">${lista.map(c => `<button type="button" class="cr-op cr-cen ${criarUi.cenarioId === c.id ? 'sel' : ''}" data-cr="cenario" data-v="${esc(c.id)}" aria-pressed="${criarUi.cenarioId === c.id}">
        <strong>${esc(c.empresa)}</strong><span>${esc(c.descricao || c.setor || '')}</span>
        ${c.pergunta ? `<span class="cr-pergunta">"${esc(c.pergunta)}"</span>` : ''}
        <small>${c.mesasDet.length} mesas · ${c.rodadas} rodadas (cerca de ${c.minutos} min) · direção: ${esc(c.direcao)} · objeto de trabalho: ${esc(c.objeto)}</small>
      </button>`).join('') || '<p class="muted">Nenhum cenário jogável neste modelo.</p>'}</div></fieldset>`;
    }
    if (!sc) return '<p class="muted">Escolha um cenário primeiro.</p>';
    if (passo === 'mesas') {
      return `<fieldset class="cr-bloco"><legend>Quem joga cada mesa da ${esc(sc.empresa)}?</legend>
        <div class="cr-mesas">${sc.mesasDet.map((m, i) => `<div class="cr-mesa" style="--c:${esc(m.cor || 'var(--game-ouro)')}"><span class="cr-mesa-info"><strong>Mesa ${i + 1} · ${esc(m.nome)}</strong><span>${esc(m.missao || m.cargo || '')}</span></span>
          <span class="cr-seg" role="group" aria-label="Quem joga a Mesa ${i + 1}">${[['pessoas', 'Pessoas'], ['ia', criarUi.agentes ? 'Agente de IA' : 'Sintético']].map(([v, r]) => `<button type="button" data-cr="mesa" data-m="${esc(m.id)}" data-v="${v}" class="${criarUi.mesas[m.id] === v ? 'sel' : ''}" aria-pressed="${criarUi.mesas[m.id] === v}">${r}</button>`).join('')}</span></div>`).join('')}</div>
        <div class="cr-linha"><button type="button" class="btn mini" data-cr="todas" data-v="pessoas">Todas com pessoas</button><button type="button" class="btn mini" data-cr="todas" data-v="ia">Nenhuma com pessoas</button></div>
        <label class="criar-agentes"><input type="checkbox" data-cr="agentes" ${criarUi.agentes ? 'checked' : ''}><span>Agentes de IA jogam as mesas sem pessoas</span></label>
        <p class="dica">${criarUi.agentes ? 'O agente lê a carta e as fontes, decide e salva os registros em cada rodada, para nenhum processo ficar sem dono.' : 'Sem agentes, as mesas sem pessoas recebem os registros sintéticos do cenário no início de cada etapa.'} Mesa com pessoas e sem aparelho conectado também recebe dados sintéticos.</p>
        <p class="criar-resumo" aria-live="polite">${esc(criarResumoMesas(sc))}</p></fieldset>`;
    }
    if (passo === 'participacao') {
      const nPessoas = Object.values(criarUi.mesas).filter(v => v === 'pessoas').length;
      const porMesa = criarUi.participacao === 'unico' ? 1 : criarUi.pessoasPorMesa;
      const cap = Math.min(criarUi.limiteSala, nPessoas * porMesa);
      return `<fieldset class="cr-bloco"><legend>Como as pessoas entram em cada mesa?</legend><div class="cr-opcoes cr-2">
          <button type="button" class="cr-op ${criarUi.participacao === 'unico' ? 'sel' : ''}" data-cr="part" data-v="unico" aria-pressed="${criarUi.participacao === 'unico'}"><strong>Um aparelho por mesa</strong><span>O grupo joga junto numa tela. Uma pessoa faz o check-in e acumula os papéis (Líder e Piloto da IA).</span><small>Bom para turmas grandes, poucos aparelhos ou rede fraca.</small></button>
          <button type="button" class="cr-op ${criarUi.participacao === 'aparelhos' ? 'sel' : ''}" data-cr="part" data-v="aparelhos" aria-pressed="${criarUi.participacao === 'aparelhos'}"><strong>Cada pessoa no seu aparelho</strong><span>Todos fazem check-in, escolhem papéis e acompanham a mesa no próprio celular.</span><small>Multiplayer completo: liderança, propostas e IAs por pessoa.</small></button>
        </div>
        <div class="cr-numeros">
          ${criarUi.participacao === 'aparelhos' ? `<div class="campo"><label for="cr-ppm">Pessoas por mesa (até ${criarUi.limiteMesa})</label><input id="cr-ppm" type="number" min="2" max="${criarUi.limiteMesa}" value="${criarUi.pessoasPorMesa}" data-cr="ppm"></div>` : ''}
          <div class="campo"><label for="cr-ipm">IAs por mesa (até ${criarUi.limiteIas})</label><input id="cr-ipm" type="number" min="1" max="${criarUi.limiteIas}" value="${criarUi.iasPorMesa}" data-cr="ipm"></div>
        </div>
        <p class="criar-resumo">${nPessoas ? `Capacidade: até ${cap} ${cap === 1 ? 'pessoa' : 'pessoas'} em ${nPessoas} ${nPessoas === 1 ? 'mesa' : 'mesas'} (limite da sala: ${criarUi.limiteSala}).` : 'Nenhuma mesa com pessoas: a participação vale se você trocar uma mesa para pessoas depois.'}</p></fieldset>`;
    }
    if (passo === 'brain') {
      const cb = (config && config.companyBrainDb) || {};
      const modo = criarUi.bancoModo || (cb.vetorDisponivel ? 'vetorizado' : 'texto');
      return `<fieldset class="cr-bloco"><legend>Onde fica o Company Brain da partida?</legend><div class="cr-opcoes cr-2">
          <button type="button" class="cr-op ${criarUi.brain === 'banco' ? 'sel' : ''}" data-cr="brain" data-v="banco" aria-pressed="${criarUi.brain === 'banco'}"><strong>Banco de dados da plataforma</strong><span>Pronto ao criar a sala: as IAs conectam pelo MCP, cada gravação pede a confirmação do piloto e o admin audita.</span><small>${cb.persistente === false ? 'Atenção: neste servidor o banco está em memória e some quando ele reinicia.' : 'Versões, auditoria e exportação no painel do admin.'}</small></button>
          <button type="button" class="cr-op ${criarUi.brain === 'depois' ? 'sel' : ''}" data-cr="brain" data-v="depois" aria-pressed="${criarUi.brain === 'depois'}"><strong>Google Drive, GitHub, OneDrive ou pasta</strong><span>Você conecta com a sua conta na preparação da sala, logo depois de criar.</span><small>O Guardião de cada mesa aprova o que as IAs gravam.</small></button>
        </div>
        ${criarUi.brain === 'banco' ? `<div class="cr-opcoes cr-2 cr-sub">
          <button type="button" class="cr-op ${modo === 'vetorizado' ? 'sel' : ''}" data-cr="banco-modo" data-v="vetorizado" aria-pressed="${modo === 'vetorizado'}" ${cb.vetorDisponivel ? '' : 'disabled'}><strong>Vetorizado</strong><span>${cb.vetorDisponivel ? 'Busca por palavras e por significado.' : 'Indisponível: o servidor está sem chave do Gemini.'}</span></button>
          <button type="button" class="cr-op ${modo === 'texto' ? 'sel' : ''}" data-cr="banco-modo" data-v="texto" aria-pressed="${modo === 'texto'}"><strong>Texto</strong><span>Busca por palavras em português, sem custo de IA.</span></button>
        </div>` : ''}</fieldset>`;
    }
    // Revisar
    const modoNome = (MODOS_JOGO.find(m => m.id === criarUi.modo) || {}).nome || '';
    const nPessoas = Object.values(criarUi.mesas).filter(v => v === 'pessoas').length;
    const cb = (config && config.companyBrainDb) || {};
    const bancoModo = criarUi.bancoModo || (cb.vetorDisponivel ? 'vetorizado' : 'texto');
    return `<div class="cr-bloco cr-revisar">
      <div class="campo"><label for="cr-nome">Nome da sessão</label><input id="cr-nome" data-cr="nome" maxlength="80" required value="${esc(criarUi.nome)}"></div>
      <div class="criar-direcao">
        <div class="campo"><label for="cr-dir">Papel de direção</label><input id="cr-dir" data-cr="dir" list="cr-dir-nomes" maxlength="40" value="${esc(criarUi.direcaoNome || sc.direcao)}"><datalist id="cr-dir-nomes">${[sc.direcao, 'CEO', 'Diretoria', 'Gestor de produto', 'CRO', 'COO', 'Gerente de operações', 'Head comercial'].filter((n, i, a) => a.indexOf(n) === i).map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
        <div class="campo"><label for="cr-sub">Mesa que substitui a direção</label><select id="cr-sub" data-cr="sub"><option value="">Nenhuma</option>${sc.mesasDet.map(m => `<option value="${esc(m.id)}" ${criarUi.substituta === m.id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>
      </div>
      <dl class="cr-resumo">
        <div><dt>Modelo de jogo</dt><dd>${esc(modoNome)}</dd></div>
        <div><dt>Cenário</dt><dd>${esc(sc.empresa)} · ${sc.rodadas} rodadas</dd></div>
        <div><dt>Mesas</dt><dd>${esc(criarResumoMesas(sc))}</dd></div>
        <div><dt>Participação</dt><dd>${criarUi.participacao === 'unico' ? 'Um aparelho por mesa' : `Até ${criarUi.pessoasPorMesa} pessoas por mesa`}, ${criarUi.iasPorMesa} ${criarUi.iasPorMesa === 1 ? 'IA' : 'IAs'} por mesa${nPessoas ? '' : ' (sem mesas com pessoas)'}</dd></div>
        <div><dt>Company Brain</dt><dd>${criarUi.brain === 'banco' ? `Banco de dados, modo ${bancoModo === 'vetorizado' ? 'vetorizado' : 'texto'}` : 'Conectar na preparação da sala'}</dd></div>
      </dl>
      <p class="dica">Depois de criar, cada mesa recebe um código. As pessoas entram pelo código e fazem o check-in com nome e papel.</p>
    </div>`;
  }
  function criarRender() {
    patch('cr-passos', `<ol class="cr-passos">${PASSOS_CRIAR.map((p, i) => `<li class="${i === criarUi.passo ? 'atual' : i < criarUi.passo ? 'feito' : ''}"><button type="button" data-cr="ir" data-v="${i}" ${i > criarUi.passo ? 'disabled' : ''} ${i === criarUi.passo ? 'aria-current="step"' : ''}><span>${i + 1}</span>${esc(p.nome)}</button></li>`).join('')}</ol>`);
    patch('cr-corpo', `${criarUi.erro ? `<div class="aviso">${esc(criarUi.erro)}</div>` : ''}${criarCorpo()}`);
    const ultimo = criarUi.passo === PASSOS_CRIAR.length - 1;
    const podeSeguir = !!criarUi.cenarios && (PASSOS_CRIAR[criarUi.passo].id !== 'cenario' || !!cenarioSel()) && (PASSOS_CRIAR[criarUi.passo].id !== 'modelo' || cenariosDoModo(criarUi.modo).length > 0);
    patch('cr-nav', `${criarUi.passo > 0 ? '<button type="button" class="btn" data-cr="voltar">Voltar</button>' : '<span></span>'}${ultimo
      ? `<button type="submit" class="btn primario criar-enviar" ${criarUi.enviando ? 'disabled' : ''}>${criarUi.enviando ? 'Criando a sala…' : 'Criar sala e gerar códigos'}</button>`
      : `<button type="button" class="btn primario" data-cr="seguir" ${podeSeguir ? '' : 'disabled'}>Continuar</button>`}`);
  }
  function viewCriar() {
    const nova = shell !== 'criar';
    setShell('criar', `<header class="topo">${marca()}<div class="linha-acoes"><button type="button" class="btn mini" data-act="apresentacao" title="Abrir a apresentação de abertura em tela cheia">Apresentação</button><a class="btn mini" href="#/jogos">Partidas salvas</a><a class="btn mini fantasma" href="#/">Início</a></div></header>
    <main class="pagina criar-pagina">
      <form class="criar" id="form-criar" novalidate>
        <div class="criar-cabeca">
          <h1>Criar uma sala</h1>
          <p class="muted">Escolha o modelo de jogo, a empresa e quem joga cada mesa. Você faz o papel de direção, e a partida fica salva na sua conta.</p>
        </div>
        <nav id="cr-passos" aria-label="Passos da criação"></nav>
        <div class="painel cr-painel"><div id="cr-corpo" tabindex="-1"></div><div class="cr-nav" id="cr-nav"></div></div>
      </form>
    </main>`);
    if (nova) {
      const form = app.querySelector('#form-criar');
      if (!criarUi.cenarios) {
        fetch('/api/cenarios').then(r => r.json()).then(j => {
          criarUi.cenarios = (j && Array.isArray(j.cenarios)) ? j.cenarios : [];
          if (!cenariosDoModo(criarUi.modo).length) { const m = MODOS_JOGO.find(x => cenariosDoModo(x.id).length); if (m) criarUi.modo = m.id; }
          criarAjustarCenario(); criarRender();
        }).catch(() => { criarUi.cenarios = []; criarUi.erro = 'Não foi possível carregar os cenários. Recarregue a página.'; criarRender(); });
      }
      form.addEventListener('click', e => {
        const b = e.target.closest('[data-cr]'); if (!b || b.disabled) return;
        const a = b.dataset.cr; const v = b.dataset.v;
        if (['nome', 'dir', 'sub', 'ppm', 'ipm', 'agentes'].includes(a)) return;
        criarUi.erro = null;
        if (a === 'modo') { criarUi.modo = v; criarAjustarCenario(); }
        else if (a === 'cenario') { criarUi.cenarioId = v; criarAjustarCenario(); }
        else if (a === 'mesa') criarUi.mesas[b.dataset.m] = v;
        else if (a === 'todas') Object.keys(criarUi.mesas).forEach(k => { criarUi.mesas[k] = v; });
        else if (a === 'part') criarUi.participacao = v;
        else if (a === 'brain') criarUi.brain = v;
        else if (a === 'banco-modo') criarUi.bancoModo = v;
        else if (a === 'voltar') criarUi.passo = Math.max(0, criarUi.passo - 1);
        else if (a === 'seguir') criarUi.passo = Math.min(PASSOS_CRIAR.length - 1, criarUi.passo + 1);
        else if (a === 'ir') criarUi.passo = Math.min(Number(v) || 0, criarUi.passo);
        criarRender();
        if (['voltar', 'seguir', 'ir'].includes(a)) { const c = app.querySelector('#cr-corpo'); if (c) c.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      });
      form.addEventListener('input', e => {
        const a = e.target.dataset.cr;
        if (a === 'nome') criarUi.nome = e.target.value;
        else if (a === 'dir') criarUi.direcaoNome = e.target.value;
        else if (a === 'ppm') criarUi.pessoasPorMesa = Math.min(criarUi.limiteMesa, Math.max(2, Number(e.target.value) || 2));
        else if (a === 'ipm') criarUi.iasPorMesa = Math.min(criarUi.limiteIas, Math.max(1, Number(e.target.value) || 1));
      });
      form.addEventListener('change', e => {
        const a = e.target.dataset.cr;
        if (a === 'sub') criarUi.substituta = e.target.value;
        else if (a === 'agentes') { criarUi.agentes = e.target.checked; criarRender(); }
        else if (a === 'ppm' || a === 'ipm') { e.target.blur(); criarRender(); }
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (criarUi.passo < PASSOS_CRIAR.length - 1) { criarUi.passo += 1; criarRender(); return; }
        const sc = cenarioSel(); if (!sc || criarUi.enviando) return;
        const name = (criarUi.nome || '').trim() || 'Sessão Company Brain';
        const areas = Object.entries(criarUi.mesas).filter(([, v]) => v === 'pessoas').map(([k]) => k);
        const limites = { pessoasPorMesa: criarUi.participacao === 'unico' ? 1 : criarUi.pessoasPorMesa, iasPorMesa: criarUi.iasPorMesa };
        criarUi.enviando = true; criarRender();
        let r = null;
        try {
          r = await (await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, areas, agentes: criarUi.agentes, planB: true, scenarioId: sc.id, limites, direcao: { nome: criarUi.direcaoNome || sc.direcao, substituta: criarUi.substituta || null } }) })).json();
        } catch { r = null; }
        criarUi.enviando = false;
        if (!r || !r.id) { criarUi.erro = (r && r.erro) || 'Não foi possível criar a sala'; criarRender(); return; }
        owner.set({ id: r.id, key: r.ownerKey, name });
        // Banco de dados escolhido na criação: o app liga o Company Brain assim que a sala abrir.
        if (criarUi.brain === 'banco') {
          const cb = (config && config.companyBrainDb) || {};
          try { sessionStorage.setItem(`cb_brain_pendente_${r.id}`, JSON.stringify({ provider: 'banco', modo: criarUi.bancoModo || (cb.vetorDisponivel ? 'vetorizado' : 'texto') })); } catch { /* sem armazenamento */ }
        }
        if (r.persist) {
          await persistRoomNow(r.persist, r.ownerKey, { silent: true });
          dbGames.loaded = false;
        }
        criarUi.passo = 0;
        ownerTab = 'setup'; go('sala');
      });
    }
    criarRender();
  }
  // Liga o Company Brain escolhido na criação (banco de dados) na primeira vez que a sala abre para o mediador.
  let brainPendenteEnviando = false;
  function ligarBrainPendente(st) {
    if (!st || st.role !== 'owner' || !st.room || brainPendenteEnviando) return;
    const chave = `cb_brain_pendente_${st.room.id}`;
    let p = null; try { p = JSON.parse(sessionStorage.getItem(chave) || 'null'); } catch { p = null; }
    if (!p) return;
    if (st.storage && st.storage.connected) { try { sessionStorage.removeItem(chave); } catch { /* ok */ } return; }
    brainPendenteEnviando = true;
    emit('admin:storage', { provider: 'banco', config: { modo: p.modo } }).then(r => {
      brainPendenteEnviando = false;
      try { sessionStorage.removeItem(chave); } catch { /* ok */ }
      if (r && r.ok) toast(`Company Brain no banco de dados, modo ${p.modo === 'vetorizado' ? 'vetorizado' : 'texto'}`);
    }).catch(() => { brainPendenteEnviando = false; });
  }

  // ======================= SALA DO MEDIADOR =======================
  let provSel = null;
  let stageActionBusy = null;
  let stageActionCooldownUntil = 0;
  function viewSala() {
    const o = owner.get();
    if (!o) { setShell('sala-sem', `<header class="topo">${marca()}<a class="btn mini" href="#/jogos">Partidas salvas</a></header><main class="pagina"><div class="painel"><h2>Nenhuma sala neste navegador</h2><p>Crie uma nova sala ou retome uma partida salva no banco de dados.</p><div class="linha-acoes"><a class="btn primario" href="#/criar">Criar uma sala</a><a class="btn" href="#/jogos">Abrir partidas salvas</a></div></div></main>`); return; }
    if (!hello || hello.roomId !== o.id) connectAs({ roomId: o.id, ownerKey: o.key });
    const err = route().q.get('erro');
    setShell('sala', `<div class="sala-shell">
      <header class="topo">${marca()}<div class="linha-acoes"><span class="selo" id="s-online">sala</span><button type="button" class="btn mini" data-act="apresentacao" title="Abrir a apresentação de abertura em tela cheia">Apresentação</button><button type="button" class="btn mini" data-act="cloud-save">Salvar na nuvem</button><a class="btn mini" href="#/jogos">Partidas salvas</a><a class="btn mini" href="#/demo">Modo Demo</a><a class="btn mini" href="#/telao" target="_blank" rel="noopener">Abrir telão</a>${authBadge()}</div></header>
      <div class="sala-fixo">
        <div class="sala-fixo-inner">
          ${err ? `<div class="aviso">Login não concluído: ${esc(err)}</div>` : ''}
          <div class="controle-topo"><div id="s-cabeca"></div><div class="linha-acoes" id="s-botoes"></div></div>
          <div id="s-sync" aria-live="polite"></div>
          <nav class="abas" id="s-abas"></nav>
          <div id="s-trilha"></div>
        </div>
      </div>
      <div class="sala-scroll">
        <main class="pagina">
          <section id="s-corpo"></section>
        </main>
      </div>
    </div>`);
    if (!S || S.role !== 'owner') { patch('s-trilha', ''); patch('s-corpo', '<p class="muted">Conectando à sala...</p>'); return; }
    if (!ownerTab) ownerTab = S.game.status === 'setup' ? 'setup' : 'controle';
    const st = S.stage;
    patch('s-cabeca', `<h1 style="font-size:clamp(1.6rem,3.4vw,2.4rem)">${esc(S.room.name)}</h1><div class="muted">${st ? `${esc(st.rodada)}: ${esc(st.titulo)}` : S.game.status === 'ended' ? 'Jogo encerrado' : 'Antes de começar'}</div>`);
    const running = S.game.status === 'running', paused = S.game.status === 'paused';
    const stageBusy = !!stageActionBusy || !!S.game.stageBusy;
    const isLastStage = S.game.stageIndex >= S.stages.length - 1;
    const nextLabel = stageActionBusy === 'next' || S.game.stageBusy
      ? (isLastStage ? 'Encerrando…' : 'Avançando…')
      : (isLastStage ? '<span class="rot-longo">Encerrar jogo</span><span class="rot-curto">Encerrar</span>' : '<span class="rot-longo">Próxima etapa</span><span class="rot-curto">Próxima</span>');
    patch('s-botoes', S.game.status === 'setup' || S.game.stageIndex < 0
      ? `<button class="btn primario" data-act="start" ${!S.storage.connected || stageBusy ? 'disabled' : ''} ${S.storage.connected ? '' : 'title="Conecte o Company Brain primeiro"'}>${stageActionBusy === 'start' ? 'Iniciando…' : 'Dar play no jogo'}</button>`
      : `<span class="relogio" data-relogio>--:--</span>
         <button class="btn mini" data-act="prev" ${stageBusy ? 'disabled' : ''}>${stageActionBusy === 'prev' ? 'Voltando…' : '<span class="rot-longo">Etapa anterior</span><span class="rot-curto">Voltar</span>'}</button>
         ${running ? `<button class="btn mini" data-act="pause" ${stageBusy ? 'disabled' : ''}>Pausar</button>` : paused ? `<button class="btn mini" data-act="resume" ${stageBusy ? 'disabled' : ''}>Retomar</button>` : ''}
         <button class="btn primario" data-act="next" ${stageBusy ? 'disabled' : ''} aria-busy="${stageBusy}">${nextLabel}</button>`);
    patch('s-abas', [['setup', 'Preparação'], ['controle', 'Sala de controle'], ['cockpit', 'Cockpit'], ['brain', 'Company Brain'], ['graph', 'Grafo']].map(([k, l]) => `<button data-tab="${k}" class="${ownerTab === k ? 'ativa' : ''}">${l}</button>`).join(''));
    patch('s-trilha', ownerTab === 'controle' && S.game.stageIndex >= 0 ? `<div class="painel sala-trilha-painel">${trilha(true)}</div>` : '');
    patch('s-sync', avisoSync());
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

  // Preparação: o que o conector MCP oferece, teste real do endpoint e como cada mesa está conectada.
  const mcpTeste = { rodando: false, r: null, erro: '' };
  const bancoUi = { modo: null };
  const CAMINHO_IA = [
    ['ChatGPT', 'Conector MCP', 'Modo desenvolvedor, na web; depende do plano'],
    ['Claude', 'Conector MCP', 'Conectores, Adicionar conector personalizado'],
    ['Gemini', 'Conector MCP', 'Apps conectados, Apps personalizados (recente)'],
    ['Grok', 'Conector MCP', 'grok.com/connectors, Custom; planos pagos'],
    ['Manus', 'Conector MCP', 'Conectores, Adicionar MCP por URL'],
    ['Muse', 'Conector MCP', 'Pedido na conversa: o Muse monta a ligação'],
    ['Copilot', 'Brain Link', 'MCP só no Copilot Studio, com administrador'],
    ['DeepSeek', 'Pacote de contexto', 'Não aceita conector remoto'],
    ['Outra', 'Brain Link ou MCP', 'Conector, se a IA aceitar; senão, link ou pacote'],
  ];
  function painelConexaoIAs() {
    const local = enderecoLocal();
    const pes = (S.ownerView || {}).pessoas || {};
    const ativas = AREAS.filter(k => S.mesas[k] && S.mesas[k].active);
    const nIas = ativas.reduce((n, k) => n + (((pes[k] || {}).ias) || []).length, 0);
    const nMcp = ativas.reduce((n, k) => n + (((pes[k] || {}).ias) || []).filter(x => x.conexao === 'conector').length, 0);
    const r = mcpTeste.r;
    const teste = r ? `<ul class="cx-teste">${r.passos.map(p => `<li class="${p.ok ? 'ok' : p.aviso ? 'atencao' : 'falhou'}"><strong>${esc(p.nome)}</strong><span>${esc(p.msg)}</span></li>`).join('')}</ul>
        <div class="cx-op"><div><strong>Endereço de teste (só leitura, Mesa ${esc(String((S.areas[r.mesa] || {}).n || ''))})</strong><small>Cole numa IA sua para ver o conector funcionando antes do evento. Ele lê, mas não grava.</small></div><button type="button" class="btn mini" data-act="ck-copiar-link" data-v="${esc(r.enderecoTeste)}">Copiar</button></div>` : '';
    return `<div class="painel cx-prep"><h2>4. Conexão direta das IAs</h2>
      <p class="muted">Quem declara uma IA no check-in recebe três endereços só seus: <b>conector MCP</b> (a IA lê o Company Brain da mesa, envia rascunhos à Inbox e propõe decisões), <b>Brain Link</b> (página para colar na conversa) e <b>pacote de contexto</b> (arquivo para anexar). A tela do participante mostra o caminho recomendado para a IA escolhida, com o passo a passo.</p>
      ${S.storage && S.storage.provider === 'banco' && S.storage.connected ? `<div class="ok-msg small" style="margin-bottom:.5rem"><b>Conector MCP ligado pelo banco.</b> Toda IA declarada recebe o endereço; ela lê o Company Brain da mesa, busca ${S.storage.config && S.storage.config.modo === 'vetorizado' ? 'por palavras e por significado' : 'por palavras'} e grava com a confirmação do piloto, sem passar pelo Guardião. Cada leitura e gravação entra na auditoria do administrador.</div>` : ''}
      ${local ? `<div class="ck-aviso">Este jogo está em <b>${esc(location.origin)}</b>, um endereço local. ChatGPT, Claude, Gemini e Grok conectam a partir dos servidores deles e não alcançam este computador: aqui só o pacote de contexto funciona. Para o conector MCP e o Brain Link, use o jogo publicado em HTTPS.</div>` : `<p class="small">Endereço público do jogo: <b>${esc(location.origin)}</b></p>`}
      <div class="linha-acoes" style="margin:.5rem 0"><button type="button" class="btn ${r && r.ok ? '' : 'escuro'}" data-act="mcp-testar" ${mcpTeste.rodando ? 'disabled' : ''}>${mcpTeste.rodando ? 'Testando o conector…' : r ? 'Testar de novo' : 'Testar o conector MCP'}</button>${r ? `<span class="selo ${r.ok ? 'ok' : 'atencao'}">${r.ok ? (r.publicoOk ? 'Conector funcionando' : 'Funciona no servidor; veja o acesso pela internet') : 'Conector com falha'}</span>` : ''}</div>
      ${mcpTeste.erro ? `<div class="aviso">${esc(mcpTeste.erro)}</div>` : ''}
      ${teste}
      <details class="cx-outros"><summary>Qual caminho cada IA usa</summary>
        <div class="tabela-rolagem"><table class="tabela cx-tabela"><thead><tr><th>IA</th><th>Caminho</th><th>Onde fica</th></tr></thead><tbody>${CAMINHO_IA.map(([n, c, o]) => `<tr><td><b>${n}</b></td><td>${c}</td><td class="small muted">${o}</td></tr>`).join('')}</tbody></table></div>
        <p class="dica">As telas das IAs mudam com frequência. Se um menu não aparecer para alguém, o Brain Link ou o pacote resolvem na hora.</p>
      </details>
      <details class="cx-outros"><summary>Como orientar os jogadores</summary>
        <ol class="cx-passos">
          <li>No check-in, quem vai usar IA escolhe a IA e a função dela na mesa.</li>
          <li>A tela seguinte mostra o caminho recomendado para aquela IA, com o endereço e os passos.</li>
          <li>Pelo conector, a IA faz o próprio check-in (confirmar_checkin). Pelo link ou pelo pacote, o participante cola a resposta da IA.</li>
          <li>Quem entrou sem IA declara depois, no card "Conectar uma IA à mesa"; o guia fica sempre no card "Sua IA".</li>
        </ol>
      </details>
      <p class="small" style="margin-top:.6rem"><b>${nIas}</b> IA(s) declaradas${nIas ? `, <b>${nMcp}</b> pelo conector MCP` : ''}.</p>
      ${nIas ? `<ul class="cx-mesas">${ativas.map(k => { const ias = ((pes[k] || {}).ias) || []; return `<li style="--c:${COR[k]}"><b>Mesa ${esc(String(S.areas[k].n || ''))} ${esc(S.areas[k].nome)}</b> <span class="muted">${ias.length ? ias.map(x => `${esc(x.nome)} (${esc(x.piloto)})${x.conexao ? ` · ${esc(NOME_ACESSO[x.conexao] || x.conexao)}` : ' · sem acesso ainda'}${x.confirmada ? ' ✓' : ''}`).join('; ') : 'nenhuma IA'}</span></li>`; }).join('')}</ul>` : ''}
    </div>`;
  }
  function salaSetup() {
    const s = S.storage; const cfg = config || { oauth: {} };
    const prov = provSel || s.provider || 'local';
    const canDriveClient = !!(cfg.oauth && cfg.oauth.gdriveClient) || !!window.CompanyBrainDrive;
    const defaultDriveRoot = (s.config && s.config.rootName) || gdriveUi.rootNameDraft || `Company Brain ${S.room.companyName || 'AfroConnect'} - ${S.room.name}`;
    const driveFoldersHtml = gdriveUi.foldersOpen
      ? `<div class="gdrive-picker">
          <div class="gdrive-picker-head">
            <input id="gdrive-folder-search" placeholder="Filtrar pastas do meu Drive…" value="${esc(gdriveUi.search)}">
            <button type="button" class="btn mini" data-act="gdrive-browse" ${gdriveUi.loadingFolders ? 'disabled' : ''}>${gdriveUi.loadingFolders ? 'Buscando…' : 'Buscar'}</button>
          </div>
          ${gdriveUi.loadingFolders
            ? '<p class="small muted" style="margin:.4rem 0">Carregando pastas do Google Drive…</p>'
            : gdriveUi.folders.length
              ? `<ul class="gdrive-folder-list">${gdriveUi.folders.map(f => {
                  const sel = gdriveUi.selectedFolder && gdriveUi.selectedFolder.id === f.id;
                  return `<li class="${sel ? 'sel' : ''}">
                    <span><strong>${esc(f.name)}</strong><br><span class="small muted">${f.shared ? 'Compartilhada · ' : ''}Modificada em ${esc(dataHora(f.modifiedTime))}</span></span>
                    <button type="button" class="btn mini ${sel ? 'primario' : ''}" data-gdrive-pick-id="${esc(f.id)}" data-gdrive-pick-name="${esc(f.name)}">${sel ? 'Selecionada' : 'Escolher'}</button>
                  </li>`;
                }).join('')}</ul>`
              : '<p class="small muted" style="margin:.4rem 0">Nenhuma pasta encontrada para este filtro. Você pode criar uma nova informando o nome acima.</p>'}
        </div>`
      : '';
    const forms = {
      github: `<div class="campo"><label for="gh-repo">Repositório (dono/nome)</label><input id="gh-repo" placeholder="minha-org/company-brain" value="${esc((s.config && s.config.repo) || '')}"></div>
        <div class="grade-2"><div class="campo"><label for="gh-branch">Branch</label><input id="gh-branch" value="${esc((s.config && s.config.branch) || 'main')}"></div><div class="campo"><label for="gh-base">Pasta dentro do repositório</label><input id="gh-base" value="${esc((s.config && s.config.basePath) || 'company-brain')}"></div></div>
        <div class="campo"><label for="gh-token">Token do GitHub (fine-grained, Contents: read and write)</label><input id="gh-token" type="password" placeholder="${s.hasGithubToken ? 'token já salvo no servidor' : 'github_pat_...'}"></div>
        <button class="btn escuro" data-act="conn-github">Conectar GitHub</button>
        <p class="dica">As IAs das mesas leem este mesmo repositório (conector do GitHub). Quando a IA não puder escrever, a mesa cria o arquivo pelo site do GitHub.</p>`,
      gdrive: `<div class="campo"><label for="root-gdrive">Pasta raiz no Meu Drive (nova ou existente)</label><input id="root-gdrive" value="${esc(gdriveUi.selectedFolder ? gdriveUi.selectedFolder.name : defaultDriveRoot)}" ${gdriveUi.selectedFolder ? 'readonly' : ''}></div>
        ${gdriveUi.selectedFolder ? `<div class="gdrive-selected-pill"><span>Usando pasta existente do Drive: <strong>${esc(gdriveUi.selectedFolder.name)}</strong></span><button type="button" class="btn mini fantasma" data-act="gdrive-clear-folder">Usar nova pasta</button></div>` : ''}
        ${canDriveClient
          ? `<div class="linha-acoes" style="margin:.4rem 0 .6rem">
              ${gsiButtonHtml(gdriveUi.busy ? 'Conectando Google Drive…' : (s.provider === 'gdrive' && s.connected ? 'Reconectar Google Drive' : 'Conectar com Google Drive'), 'conn-gdrive', { disabled: gdriveUi.busy })}
              <button type="button" class="btn mini" data-act="gdrive-browse" ${gdriveUi.loadingFolders || gdriveUi.busy ? 'disabled' : ''}>${gdriveUi.loadingFolders ? 'Carregando pastas…' : 'Explorar pastas do Drive'}</button>
            </div>
            ${cfg.oauth.gdrive ? `<div class="linha-acoes" style="margin:-.2rem 0 .6rem"><a class="btn mini" data-oauth="gdrive" href="#">Conectar com renovação automática</a></div><p class="dica">Recomendado para eventos: o acesso se renova sozinho e não vence no meio da partida. O botão acima vale cerca de 1 hora.</p>` : ''}`
          : `<div class="aviso">Autenticação Google Drive indisponível nesta instância.</div>`}
        ${gdriveUi.error ? `<div class="aviso">${esc(gdriveUi.error)}</div>` : ''}
        ${driveFoldersHtml}
        <p class="dica">O login acontece diretamente com sua conta Google (OAuth no navegador, token mantido apenas em memória). Compartilhe a pasta escolhida com as mesas para que as IAs leiam e salvem arquivos nela.</p>`,
      onedrive: `<div class="campo"><label for="root-onedrive">Nome da pasta no OneDrive</label><input id="root-onedrive" value="${esc(`Company Brain ${S.room.companyName || 'AfroConnect'} - ${S.room.name}`)}"></div>
        ${cfg.oauth.onedrive ? `<a class="btn escuro" data-oauth="onedrive" href="#">Entrar com Microsoft e conectar</a>` : `<div class="aviso">O servidor ainda não tem as credenciais da Microsoft (MS_CLIENT_ID e MS_CLIENT_SECRET). Veja o README.</div>`}
        <p class="dica">Compartilhe a pasta com as contas das mesas. O Copilot lê arquivos do OneDrive; as outras IAs leem por conector ou anexo.</p>`,
      banco: (() => {
        const cb = (cfg && cfg.companyBrainDb) || { backend: 'memoria', persistente: false, vetorDisponivel: false };
        const modoAtual = (s.provider === 'banco' && s.config && s.config.modo) || bancoUi.modo || (cb.vetorDisponivel ? 'vetorizado' : 'texto');
        return `<p class="small">O Company Brain fica no banco da plataforma (${cb.backend === 'firestore' ? 'Firestore' : 'memória do servidor'}), com versão de cada arquivo, trilha de auditoria e conector MCP ligado para as IAs das mesas. A IA grava depois que o piloto confirma no app; o Guardião revisa depois e pode voltar à versão anterior.</p>
          ${cb.persistente ? '' : '<div class="aviso">Este servidor está sem o Firestore configurado: o banco funciona em memória e some quando o servidor reinicia. Use para teste; em produção siga o SETUP do banco.</div>'}
          <div class="cb-modos" role="radiogroup" aria-label="Modo do banco">
            <button type="button" class="ck-op ${modoAtual === 'vetorizado' ? 'sel' : ''}" data-act="banco-modo" data-v="vetorizado" aria-pressed="${modoAtual === 'vetorizado'}" ${cb.vetorDisponivel ? '' : 'disabled'}><span><strong>Vetorizado</strong><small>${cb.vetorDisponivel ? 'Busca por palavras e por significado (Gemini Embedding).' : 'Indisponível: o servidor está sem chave do Gemini.'}</small></span></button>
            <button type="button" class="ck-op ${modoAtual === 'texto' ? 'sel' : ''}" data-act="banco-modo" data-v="texto" aria-pressed="${modoAtual === 'texto'}"><span><strong>Texto</strong><small>Busca por palavras em português, sem custo de IA.</small></span></button>
          </div>
          <button class="btn escuro" data-act="conn-banco" style="margin-top:.6rem">${s.provider === 'banco' && s.connected ? 'Atualizar o banco' : 'Usar o banco de dados'}</button>`;
      })(),
      local: `<div class="campo"><label for="local-folder">${cfg.allowAbsolute ? 'Nome da pasta ou caminho completo (ex.: a pasta sincronizada do Google Drive no seu computador)' : 'Nome da pasta'}</label><input id="local-folder" value="${esc((s.config && s.config.folder) || 'afroconnect')}"></div>
        <button class="btn escuro" data-act="conn-local">Conectar pasta</button>
        <p class="dica">Ideal para jogar em casa ou testar. Se apontar para uma pasta sincronizada do Drive ou do OneDrive, as IAs escrevem na nuvem e o jogo lê no seu computador.${cfg.localBase ? ` Pasta base: ${esc(cfg.localBase)}` : ''}</p>`,
    };
    const brainFiles = S.files.filter(f => ['conhecimento', 'raiz'].includes(f.area) || f.kind === 'kit');
    const driveNeedsRefresh = s.provider === 'gdrive' && (!s.connected || !s.hasGdriveToken);
    return `<div class="grade-2" style="align-items:start">
      <div>
        <div class="painel"><h2>1. Onde fica o Company Brain</h2>
          <p class="muted">Escolha o mesmo lugar que as IAs das mesas vão usar. O jogo não recebe arquivos: ele lê o que as IAs (ou as mesas) salvarem lá.</p>
          <div class="provedores">${[['banco', 'Banco de dados', 'versões, auditoria e MCP automático'], ['gdrive', 'Google Drive', 'pasta no Meu Drive'], ['github', 'GitHub', 'repositório privado'], ['onedrive', 'OneDrive', 'pasta da conta Microsoft'], ['local', 'Pasta local', 'neste computador']].map(([k, n, d]) => `<button class="provedor ${prov === k ? 'sel' : ''}" data-prov="${k}"><strong>${n}</strong><span class="small muted">${d}</span></button>`).join('')}</div>
          ${forms[prov]}
          ${s.connected
            ? `<div class="ok-msg">
                <div>Conectado: <strong>${esc(s.root)}</strong> (${esc(s.account || '')})</div>
                ${s.provider === 'gdrive' && s.gdriveRootId ? `<div class="linha-acoes" style="margin-top:.45rem"><a class="btn mini" href="https://drive.google.com/drive/folders/${encodeURIComponent(s.gdriveRootId)}" target="_blank" rel="noopener">Abrir pasta no Google Drive</a><button type="button" class="btn mini fantasma" data-act="gdrive-refresh" ${gdriveUi.busy ? 'disabled' : ''}>Renovar acesso ao Drive</button></div>` : ''}
              </div>`
            : s.error ? `<div class="aviso">${esc(s.error)}</div>` : ''}
          ${driveNeedsRefresh && s.root ? `<div class="aviso" style="margin-top:.6rem"><strong>Acesso ao Google Drive precisa ser renovado</strong> para sincronizar a pasta <em>${esc(s.root)}</em>.<div style="margin-top:.5rem">${gsiButtonHtml('Renovar acesso ao Google Drive', 'gdrive-refresh', { disabled: gdriveUi.busy })}</div></div>` : ''}
        </div>
        <div class="painel"><h2>2. Criar a estrutura</h2>
          <p class="muted">O jogo grava no Company Brain o Manual da empresa, as pastas das mesas, as caixas de entrada e os kits com os prompts.</p>
          <button class="btn ${s.seeded ? '' : 'primario'}" data-act="seed" ${s.connected ? '' : 'disabled'}>${s.seeded ? 'Recriar arquivos iniciais' : 'Criar estrutura do Company Brain'}</button>
          ${brainFiles.length ? `<ul class="arquivos" style="margin-top:.8rem">${brainFiles.map(f => `<li><span class="nome">${esc(f.path)}</span><span class="tipo">${esc(f.kind)}</span></li>`).join('')}</ul>` : ''}
        </div>
      </div>
      <div>
        <div class="painel"><h2>3. Mesas e códigos</h2>
          <p class="muted">Cada mesa entra com o seu código, em quantos aparelhos quiser. Escolha quem opera cada mesa: pessoas ou um agente de IA, que joga com passos visíveis no telão. Mesa desmarcada ou sem aparelho conectado recebe os dados sintéticos automáticos do cenário a cada rodada.</p>
          <div class="codigos">${AREAS.map((k, i) => { const m = S.mesas[k]; const a = S.areas[k]; return `<div class="cod" style="--c:${COR[k]}">
            <label style="display:flex;gap:.5rem;align-items:center;font-weight:650;cursor:pointer"><input type="checkbox" data-area-toggle="${k}" ${m.active ? 'checked' : ''}> Mesa ${i + 1}: ${esc(a.nome)}</label>
            ${m.active ? `<div class="operador" role="group" aria-label="Quem opera a Mesa ${i + 1}"><button class="btn mini ${m.agente ? 'fantasma' : 'escuro'}" data-operador="${k}" data-agente="0" aria-pressed="${!m.agente}">Pessoas</button><button class="btn mini ${m.agente ? 'escuro' : 'fantasma'}" data-operador="${k}" data-agente="1" aria-pressed="${!!m.agente}">Agente IA</button></div>` : ''}
            ${m.active && m.agente ? `<p class="small" style="margin:.4rem 0">${agenteSelo()} joga esta mesa: lê a carta e as fontes, decide e salva os artefatos com dados sintéticos. O código continua valendo para quem quiser acompanhar.</p>` : ''}
            ${m.active ? `<div class="valor">${esc(m.code)}</div><img alt="QR code da Mesa ${i + 1}" src="/api/qr?t=${encodeURIComponent(joinUrl(m.code))}"><span class="small muted">IA definida no check-in · ${m.online} online</span>
            ${m.agente ? '' : m.online <= 0 ? '<div style="margin-top:.35rem"><span class="selo synth-selo">Sem aparelho · dados sintéticos ativos</span></div>' : '<div style="margin-top:.35rem"><span class="selo ok">Aparelho conectado</span></div>'}
            <div class="linha-acoes" style="margin-top:.45rem"><button class="btn mini" data-copy="${copyId(joinUrl(m.code))}">Copiar link</button><a class="btn mini fantasma" href="#/mesa?c=${m.code}" target="_blank" rel="noopener">Abrir mesa</a></div>` : `<div style="margin-top:.55rem"><span class="selo synth-selo">Modo sintético · desmarcada</span><p class="small muted" style="margin:.45rem 0 0">Os dados desta área serão gerados automaticamente no contexto da empresa a cada rodada.</p><button class="btn mini" style="margin-top:.45rem" data-operador="${k}" data-agente="1">Entregar a um agente IA</button></div>`}
          </div>`; }).join('')}</div>
          <p style="margin-top:1rem">Código do telão (só leitura): <strong class="wide">${esc(S.telaoCode)}</strong></p>
        </div>
        ${painelConexaoIAs()}
        <div class="painel"><h2>5. Começar</h2>
          <p class="muted">Ao dar play, todas as telas mudam juntas a cada etapa. Você avança quando quiser; o cronômetro é só uma referência.</p>
          <label class="small" style="display:flex;gap:.45rem;align-items:flex-start;margin:.6rem 0 .8rem;cursor:pointer">
            <input type="checkbox" data-act-check="planB" ${S.game.planB ? 'checked' : ''} style="margin-top:.15rem">
            <span><strong>Plano B com IA do app ativo:</strong> se a IA da mesa não gravar direto no repositório, o piloto cola a resposta na página e a IA do jogo organiza e salva no Second Brain.</span>
          </label>
          <button class="btn primario" data-act="start" ${s.connected && S.game.stageIndex < 0 && !stageActionBusy && !S.game.stageBusy ? '' : 'disabled'}>${stageActionBusy === 'start' ? 'Iniciando…' : 'Dar play no jogo'}</button>
          <p class="dica" style="margin-top:.6rem">Jogando sozinho em casa? Deixe apenas a sua mesa com pessoas: as outras podem ficar com agentes de IA, e qualquer mesa sem aparelho conectado é simulada com dados sintéticos.</p>
        </div>
      </div>
    </div>`;
  }

  function checksHtml(list) {
    if (!list || !list.length) return '<p class="small muted">Nada para salvar nesta etapa.</p>';
    return `<ul class="checks">${list.map(c => `<li class="${c.ok ? 'ok' : ''}"><span>${esc(c.nome)}</span><span class="selo ${c.ok ? 'ok' : ''}">${c.ok ? 'encontrado' : 'aguardando'}</span></li>`).join('')}</ul>`;
  }

  // ---------- Sincronização das pastas do Company Brain ----------
  // O acesso ao Google Drive pelo login do navegador vale cerca de 1 hora. O aviso aparece em todas as abas
  // 10 minutos antes de vencer e quando venceu; o que for gravado enquanto isso fica na fila e é enviado na renovação.
  const horaCurta = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  function agoraServidor() { return Date.now() + ((S && S.now) ? S.now - receivedAt : 0); }
  function avisoSync() {
    const st = S && S.storage; if (!st || !st.connected) return '';
    const fila = st.pendentes || 0;
    const filaTxt = fila ? ` ${fila} arquivo(s) aguardando na fila; nada se perde.` : '';
    const botaoDrive = rotulo => `<button type="button" class="btn mini ${rotulo === 'Renovar agora' ? '' : 'primario'}" data-act="gdrive-refresh" ${gdriveUi.busy ? 'disabled' : ''}>${gdriveUi.busy ? 'Renovando...' : rotulo}</button>`;
    if (st.provider === 'gdrive' && st.gdriveExpiraEm && !st.gdriveRenovaSozinho) {
      const resta = st.gdriveExpiraEm - agoraServidor();
      if (resta <= 0) return `<div class="sync-aviso parada" role="alert"><div><strong>A sincronização com o Google Drive parou às ${horaCurta(st.gdriveExpiraEm)}.</strong> O acesso de 1 hora venceu, então o jogo não lê nem grava nas pastas.${filaTxt}</div>${botaoDrive('Renovar acesso ao Drive')}</div>`;
      if (resta <= 10 * 60000) return `<div class="sync-aviso atencao"><div><strong>O acesso ao Google Drive vence em <span data-drive-resta="${st.gdriveExpiraEm}">${Math.ceil(resta / 60000)} min</span>.</strong> Renove agora para as pastas não pararem de sincronizar no meio da partida.</div>${botaoDrive('Renovar agora')}</div>`;
    }
    if (st.syncParadaDesde || fila) {
      return `<div class="sync-aviso parada" role="alert"><div><strong>Sincronização com o Company Brain parada${st.syncParadaDesde ? ` desde ${horaCurta(st.syncParadaDesde)}` : ''}.</strong>${filaTxt} O jogo tenta de novo a cada leitura.</div><button type="button" class="btn mini" data-act="scan">Tentar agora</button></div>`;
    }
    return '';
  }

  // ---------- Condução automática e direção ----------
  function alertaConducao(r) {
    const al = r.path === 'sala' && S && S.role === 'owner' && S.ownerView && S.ownerView.conducao && S.ownerView.conducao.alerta;
    let el = document.getElementById('cond-modal');
    if (!al) { if (el) el.remove(); return; }
    const pend = al.pendentes || [];
    const key = `${al.stageIndex}-${al.desde}-${pend.join(',')}`;
    if (!el) {
      el = document.createElement('div'); el.id = 'cond-modal'; el.className = 'cond-modal';
      el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'cond-tit');
      document.body.appendChild(el);
    }
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const min = Math.max(1, Math.round((S.ownerView.conducao.estouroMs || 180000) / 60000));
    el.innerHTML = `<div class="cond-caixa">
      <p class="cond-etapa">${esc(al.stageTitulo)}</p>
      <h2 id="cond-tit">A etapa passou ${min} min do tempo</h2>
      <p>${pend.length ? `Sem decisão: <b>${pend.map(k => esc(areaNome(S, k))).join(', ')}</b>.` : 'Todas as mesas com pessoas já decidiram.'}</p>
      <p class="cond-conta">A sala avança sozinha em <b data-alerta-seg>${Math.max(0, Math.ceil((al.ate - (Date.now() + (S.now - receivedAt))) / 1000))}</b> s${pend.length ? '; as mesas sem decisão ficam como pendência no seu cockpit' : ''}.</p>
      <div class="cond-acoes"><button type="button" class="btn grande" data-act="cond-aguardar">Aguardar mais ${min} min</button><button type="button" class="btn primario grande" data-act="cond-continuar">Continuar agora</button></div>
    </div>`;
    const b = el.querySelector('[data-act=cond-continuar]'); if (b) b.focus();
  }
  const ORIGEM_NOME = { colado: 'colado da IA', link: 'link da IA', conector: 'conector da IA', agente: 'agente de IA', app: 'no app' };
  function origemDecisao(d) {
    if (!d) return '';
    const partes = [];
    if (d.via && d.via !== 'app' && d.via !== 'agente') partes.push(`via ${esc(d.ia || 'IA')} (${esc(ORIGEM_NOME[d.via] || d.via)})`);
    if (d.foraDoPrazo) partes.push('<span class="selo atencao">fora do prazo</span>');
    return partes.length ? ` <span class="small muted">${partes.join(' · ')}</span>` : '';
  }
  function cockpitPessoas(k) {
    const ov = S.ownerView || {}; const pes = (ov.pessoas || {})[k]; const prop = (ov.propostas || {})[k];
    if (!pes || !pes.pessoas.length) return '<p class="small muted cp-vazio">Ninguém fez check-in nesta mesa.</p>';
    const nomeP = x => ({ lider: 'Líder', piloto: 'Piloto', guardiao: 'Guardião', auditor: 'Auditor', portavoz: 'Porta-voz' }[x] || x);
    return `<ul class="cp-lista">${pes.pessoas.map(p => `<li class="${p.online ? '' : 'off'}"><span class="cp-ponto" aria-hidden="true"></span><b>${esc(p.primeiroNome)}</b> <span class="muted">${esc(p.papeis.map(nomeP).join(', '))}${pes.lider && pes.lider.id === p.id && pes.lider.substituta ? ' (liderança substituta)' : ''}</span>${p.ia ? ` <span class="cp-ia ${p.ia.confirmada ? 'ok' : ''}">${esc(p.ia.nome)} ${p.ia.confirmada ? 'confirmada' : 'aguardando'}${p.ia.conexao ? ` · ${esc(({ conector: 'conector MCP', 'brain-link': 'Brain Link', pacote: 'pacote', colado: 'colado' })[p.ia.conexao] || p.ia.conexao)}` : ''}</span>` : ''}${p.online ? '' : ' <span class="small muted">offline</span>'}</li>`).join('')}</ul>
      ${(() => { const ib = (ov.inbox || {})[k]; return ib && (ib.rascunho || ib.aprovado || ib.publicado) ? `<p class="small muted">Inbox: ${ib.rascunho} para o Auditor, ${ib.aprovado} para o Guardião, ${ib.publicado} publicado(s)</p>` : ''; })()}
      ${prop ? `<p class="small cp-prop">Proposta de ${esc(prop.autor || 'participante')}${prop.ia ? ` via ${esc(prop.ia)}` : ''} aguardando a liderança: ${esc(prop.opcao || prop.texto)}</p>` : ''}`;
  }
  function painelConducao() {
    const ov = S.ownerView || {}; const c = ov.conducao || {}; const d = ov.direcao || { nome: 'CEO', nomes: [] };
    const opcMesa = (sel, vazio) => `<option value="">${vazio}</option>${AREAS.map(k => `<option value="${k}" ${sel === k ? 'selected' : ''}>${esc(areaNome(S, k))}</option>`).join('')}`;
    const pend = (c.pendencias || []).filter(p => !p.resolvidaEm);
    const selos = (ov.selos || []).slice(-10).reverse();
    const exercida = d.exercidaPor ? `Mesa ${esc(areaNome(S, d.exercidaPor))}, por substituição` : 'você (mediador)';
    return `<div class="painel painel-conducao"><h2>Condução da sala</h2>
      <p class="small">Direção: <b>${esc(d.nome)}</b>, exercida por ${exercida}.</p>
      <div class="cond-form">
        <div class="campo"><label for="dir-nome">Nome do papel de direção</label><input id="dir-nome" list="dir-nomes" maxlength="40" value="${esc(d.nome)}"><datalist id="dir-nomes">${(d.nomes || []).map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
        <div class="campo"><label for="dir-sub">Mesa substituta</label><select id="dir-sub">${opcMesa(d.substituta, 'Nenhuma')}</select></div>
        <div class="campo"><label for="dir-seg">Segunda opção</label><select id="dir-seg">${opcMesa(d.segunda, 'Nenhuma')}</select></div>
      </div>
      <div class="linha-acoes"><button type="button" class="btn mini" data-act="dir-salvar">Salvar direção</button>
        ${d.exercidaPor ? '<button type="button" class="btn mini" data-act="dir-retomar">Retomar a direção</button>' : (d.substituta ? `<button type="button" class="btn mini" data-act="dir-passar" ${(ov.podeDirigir || {})[d.substituta] ? '' : 'disabled title="A mesa substituta precisa estar ativa e com pessoas"'}>Passar a direção para ${esc(areaNome(S, d.substituta))}</button>` : '')}
        <label class="cond-auto"><input type="checkbox" data-act="cond-auto" ${c.autoConducao ? 'checked' : ''}> Condução automática</label></div>
      <p class="dica">Com a condução automática, 3 min depois do tempo você recebe um alerta de 30 s; sem resposta, a sala avança e as mesas sem decisão ficam pendentes aqui. Se a direção não decidir no Checkpoint, a liderança da mesa substituta decide com o selo "decisão por substituição". Agente de IA nunca decide.</p>
      ${pend.length ? `<h3>Pendências</h3><ul class="cp-pend">${pend.map(p => `<li><b>${esc(areaNome(S, p.area))}</b> sem decisão em ${esc(p.stageTitulo)} <span class="small muted">${p.origem === 'automatico' ? 'avanço automático' : 'mediador avançou'} às ${hora(p.desde)}</span></li>`).join('')}</ul>` : ''}
      ${selos.length ? `<details class="cp-selos"><summary>Selos e mudanças de liderança (${(ov.selos || []).length})</summary><ul>${selos.map(x => `<li><span class="small muted">${hora(x.at)}</span> ${x.mesa ? `<b>${esc(areaNome(S, x.mesa))}:</b> ` : ''}${esc(x.texto)}</li>`).join('')}</ul></details>` : ''}
    </div>`;
  }

  function painelNoticias() {
    const N = S.noticias || { itens: [], fila: [] }; const st = S.stage;
    const rodada = st && (/^r[1-4]$/.test(st.id) || /^ex\d+$/.test(st.id));
    const passou = st ? (S.game.stageMin || 0) * 60000 - (S.game.remainingMs || 0) + (S.game.status === 'running' ? Date.now() - receivedAt : 0) : 0;
    const fila = (N.fila || []).filter(x => st && x.stageId === st.id);
    const daEtapa = (N.itens || []).filter(x => st && x.stageId === st.id && x.tipo !== 'regra').length;
    const nomeArea = k => esc(areaNome(S, k));
    return `<div class="painel painel-noticias"><h2>Notícias do mercado</h2>
      <p class="small muted">${rodada ? `${daEtapa} de ${N.max || 2} nesta rodada.` : 'Notícias entram nas rodadas.'} ${N.iaAtiva ? (N.buscaOnline ? 'A IA do servidor escreve com os temas da semana.' : 'A IA do servidor escreve notícias novas.') : 'Sem IA no servidor: usando a biblioteca reserva.'} Sempre ficção, com selo de notícia simulada.</p>
      <label class="cond-auto"><input type="checkbox" data-act="not-auto" ${N.auto ? 'checked' : ''}> Publicar sozinha no momento agendado</label>
      ${fila.length ? `<h3>Na fila</h3><ul class="not-fila">${fila.map(x => { const falta = Math.max(0, Math.round((x.quandoMs - passou) / 1000)); return `<li><div><span class="ib-st">${esc(TIPO_NOTICIA[x.tipo] || x.tipo)}</span> <strong>${esc(x.titulo)}</strong></div><div class="small muted">${esc(x.texto)}</div><div class="small muted">${x.origem === 'biblioteca' ? 'biblioteca reserva' : x.origem === 'ia-busca' ? 'IA com temas da semana' : x.origem === 'ia' ? 'IA do servidor' : esc(x.origem || '')}${x.segurada ? ' · segurada' : N.auto ? ` · sai em ${Math.floor(falta / 60)}:${String(falta % 60).padStart(2, '0')}` : ''}</div>
        <div class="linha-acoes"><button type="button" class="btn mini primario" data-act="not-pub" data-v="${x.id}">Publicar agora</button><button type="button" class="btn mini" data-act="not-segurar" data-v="${x.id}">${x.segurada ? 'Soltar' : 'Segurar'}</button><button type="button" class="btn mini" data-act="not-pular" data-v="${x.id}">Pular</button></div></li>`; }).join('')}</ul>` : ''}
      ${rodada ? '<div class="linha-acoes"><button type="button" class="btn mini" data-act="not-gerar">Gerar outra</button></div>' : ''}
      ${(N.itens || []).length ? `<h3>Publicadas</h3><ul class="not-pub">${N.itens.slice().reverse().map(x => `<li><strong>${esc(x.id)}</strong> <span class="ib-st">${esc(TIPO_NOTICIA[x.tipo] || x.tipo)}</span> ${esc(x.titulo)}<div class="small muted">${esc(x.stageTitulo || '')}${Object.keys(x.abertaPor || {}).length ? ` · aberta por ${Object.entries(x.abertaPor).map(([k, v]) => `${nomeArea(k)} (${v.map(esc).join(', ')})`).join('; ')}` : ''}${(x.citadaPor || []).length ? ` · citada por ${x.citadaPor.map(nomeArea).join(', ')}` : ''}</div></li>`).join('')}</ul>` : ''}
      ${st ? `<details class="not-escrever"><summary>Escrever uma notícia</summary>
        <div class="campo"><label for="not-tipo">Tipo</label><select id="not-tipo"><option value="contexto">Contexto (pode mudar a leitura dos números)</option><option value="ruido">Ruído (só chama atenção)</option><option value="regra">Regra do jogo (muda a regra a partir de agora)</option></select></div>
        <div class="campo"><label for="not-tit">Título</label><input id="not-tit" maxlength="120"></div>
        <div class="campo"><label for="not-txt">Texto</label><textarea id="not-txt" rows="3" maxlength="600"></textarea></div>
        <p class="dica">Uma regra do jogo vale a partir da publicação e não altera sozinha a conferência automática das entregas: confira as decisões com a regra nova no debrief.</p>
        <button type="button" class="btn mini primario" data-act="not-escrever">Publicar notícia</button></details>` : ''}
    </div>`;
  }

  function salaControle() {
    const st = S.stage; const ov = S.ownerView || {};
    const agora = st ? `<div class="painel"><div class="etapa-cabeca" style="--area:var(--ouro)"><div class="rotulo">${esc(st.rodada)}, ${esc(st.fase)}</div><h2>${esc(st.titulo)}</h2></div>
        <h3>Você, como ${esc((S.direcao && S.direcao.nome) || 'CEO')}</h3><ol class="passos" style="--area:var(--ceo)">${(st.ceo || []).map(p => `<li>${esc(p)}</li>`).join('')}</ol>
        ${(ov.cartas || []).filter(c => (st.cartas || []).includes(c.id)).map(c => `<details class="prompt"><summary>Carta ${c.id}: ${esc(c.titulo)} <span class="selo ok">entregue a ${c.para.map(k => areaNome(S, k)).join(', ')}</span></summary><pre>${c.fala ? esc('Fala do CEO: ' + c.fala) + '\n\n' : ''}${esc(c.texto)}</pre></details>`).join('')}
      </div>
      <div class="conceito" style="margin-top:1rem"><h3>${esc(st.conceito.nome)}</h3><p>${esc(st.conceito.texto)}</p><p class="pergunta">${esc(st.conceito.pergunta)}</p></div>`
      : `<div class="painel"><h2>O jogo ainda não começou</h2><p>Confira a preparação e dê play. A primeira foto do cockpit ("Antes") é tirada nesse momento.</p></div>`;
    const mesas = `<div class="mesas-status">${AREAS.map(k => {
      const m = S.mesas[k];
      const ck = (S.checks && S.checks[k]) || []; const ok = ck.filter(c => c.ok).length;
      const isSynth = m && (m.synthetic || !m.active || m.online <= 0);
      const synthTag = !m.active ? 'Sintética · desmarcada' : 'Sintética · sem aparelho';
      const ia = m.active && m.agente;
      const dAgora = st ? (S.decisoesMesas || []).find(d => d.stage === st.id && d.area === k) : null;
      const dTxt = dAgora ? [dAgora.opcao, dAgora.texto && dAgora.texto !== dAgora.opcao ? dAgora.texto : ''].filter(Boolean).join(' · ') + (dAgora.porque ? ` (por quê: ${dAgora.porque})` : '') : '';
      return `<div class="ms" style="--c:${COR[k]}"><div class="ms-head"><h3>${esc(S.areas[k].nome)}</h3>${ia ? agenteSelo() : isSynth ? `<span class="selo synth-selo">${synthTag}</span>` : ''}</div><div class="small muted">${ia ? 'operada por agente de IA' : `${m.online} aparelho(s)`} · ${S.brain.porArea[k] || 0} arquivo(s)</div>
        ${ia ? agenteFeed(k, 3, false) : ''}
        ${ck.length ? `<div style="margin:.4rem 0"><span class="selo ${ok === ck.length ? 'ok' : ''}">${ok} de ${ck.length} entregas</span></div>${checksHtml(ck)}` : '<p class="small muted" style="margin-top:.4rem">Sem entregas nesta etapa.</p>'}
        ${st ? `<p class="small" style="margin-top:.5rem"><strong>Decisão ${ia ? 'do agente' : 'do time'}:</strong> ${dTxt ? esc(dTxt) + origemDecisao(dAgora) : '<span class="muted">ainda não registrada</span>'}</p>` : ''}
        ${ia ? '' : cockpitPessoas(k)}
        ${st && st.id === 'pitch' ? `<button class="btn mini ${S.game.spotlight === k ? 'primario' : ''}" style="margin-top:.5rem" data-spot="${k}">${S.game.spotlight === k ? 'No telão agora' : 'Chamar para o pitch'}</button>` : ''}
      </div>`; }).join('')}</div>`;
    const orders = S.orders || [];
    const dec = ehCenarioS(S) ? formDecisaoCenario(!(S.ownerView && S.ownerView.direcao && S.ownerView.direcao.exercidaPor), S.decisions, 'decisions', 'Registrar no Company Brain') : orders.length ? `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th class="n">Receita</th><th class="n">Margem</th><th>Parecer</th><th>Status</th><th>Alertas</th><th>Decisão</th><th>Margem vista (%)</th></tr></thead><tbody>
      ${orders.map(o => { const d = decisions[o.pedido] || {}; const cur = S.decisions[o.pedido] || {}; const dv = d.decisao !== undefined ? d.decisao : (cur.decisao || o.decisao || ''); const mv = d.margem !== undefined ? d.margem : (o.margem !== null ? (o.margem * 100).toFixed(2) : '');
        return `<tr><td><strong>${esc(o.pedido)}</strong></td><td>${esc(o.cliente || '')}</td><td class="n">${brl(o.receita) || ''}</td><td class="n" style="color:${o.margem !== null && o.margem < 0.3 ? 'var(--alerta)' : 'inherit'}">${pct(o.margem) || ''}</td><td>${esc(o.parecer || '')}</td><td>${esc(o.status || '')}</td><td class="small" style="color:var(--alerta)">${esc(o.alertas.join('; '))}</td>
        <td><select data-dec="${o.pedido}"><option value="">(sem decisão)</option>${['Aprovado', 'Revisar', 'Rejeitado'].map(x => `<option ${dv === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
        <td><input data-decm="${o.pedido}" value="${esc(mv)}" style="width:6.5rem;border:1.5px solid var(--linha);border-radius:6px;padding:.3rem .4rem"></td></tr>`; }).join('')}
      </tbody></table></div><div class="linha-acoes" style="margin-top:.7rem"><button class="btn primario" data-act="decisions">Registrar no Company Brain</button><span class="dica">Grava "${esc(st && /^R\d/.test(st.rodada) ? st.rodada : 'R1')} - Registro CEO.md" na pasta 05_Diretoria. A margem vista fica registrada: se o número mudar depois, a aprovação perde a validade.</span></div>`
      : '<p class="muted">Os pedidos aparecem aqui quando as mesas publicarem os registros.</p>';
    const b = S.brain;
    const hasSynth = AREAS.some(k => S.mesas[k] && (S.mesas[k].synthetic || !S.mesas[k].active || S.mesas[k].online <= 0));
    return `<div class="grade-2 grade-controle">
        <div>${agora}</div>
        <div>${painelConducao()}${painelNoticias()}<div class="painel"><h2>Mesas nesta etapa</h2>${mesas}</div>
          <div class="painel"><h2>Company Brain</h2><p class="small muted">${b.lastScan ? `Última leitura às ${hora(b.lastScan)}` : 'Ainda não lido'} · ${b.total} arquivo(s)${b.error ? ` · <span style="color:var(--alerta)">${esc(b.error)}</span>` : ''}</p>
            <div class="linha-acoes"><button class="btn mini" data-act="scan">Ler agora</button>${hasSynth && st ? '<button class="btn mini" data-act="synthetic">Gerar sintéticos da etapa</button>' : ''}<label class="small" style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" data-act-check="planB" ${S.game.planB ? 'checked' : ''}> Plano B com IA do app (colar e salvar no Second Brain)</label></div>
            ${(S.parseErrors || []).length ? `<div class="aviso small"><strong>Registros com problema:</strong><br>${S.parseErrors.slice(0, 6).map(e => `${esc(e.file)}: ${esc(e.erro)}`).join('<br>')}</div>` : ''}
          </div></div>
      </div>
      <div class="painel" style="margin-top:1rem"><h2>Decisões de ${esc((S.direcao && S.direcao.nome) || 'CEO')}</h2>${(S.ownerView && S.ownerView.direcao && S.ownerView.direcao.exercidaPor) ? `<div class="aviso small">A direção está com a Mesa ${esc(areaNome(S, S.ownerView.direcao.exercidaPor))} por substituição. Retome a direção em Condução da sala para registrar daqui.</div>` : ''}${dec}</div>
      ${extrasPanel()}
      <div class="painel"><h2>Linha do tempo</h2>${timelineHtml()}</div>`;
  }

  // ---------- Rodadas extras ----------
  const extraForm = { modelo: null, titulo: '', geral: '', min: 5, registro: false, alvos: {}, areas: {}, todas: '', pergunta: '', opcoes: [] };
  function loadModelo(id) {
    const m = ((S.ownerView || {}).extraModelos || []).find(x => x.id === id);
    extraForm.modelo = m ? m.id : null;
    extraForm.titulo = m ? m.titulo : ''; extraForm.geral = m ? m.geral : ''; extraForm.min = m ? m.min : 5; extraForm.registro = m ? !!m.registro : false;
    extraForm.todas = m ? (m.todas || '') : '';
    extraForm.pergunta = m ? (m.pergunta || '') : ''; extraForm.opcoes = m ? (m.opcoes || []) : [];
    AREAS.forEach(k => { extraForm.areas[k] = m ? ((m.areas || {})[k] || m.todas || '') : ''; extraForm.alvos[k] = true; });
  }
  function extrasPanel() {
    const ov = S.ownerView || {}; const started = S.game.stageIndex >= 0 && ['running', 'paused'].includes(S.game.status);
    const ativas = AREAS.filter(k => S.mesas[k].active);
    if (!Object.keys(extraForm.alvos).length) AREAS.forEach(k => { extraForm.alvos[k] = true; });
    const lancadas = (S.stages || []).map((s, i) => ({ s, i })).filter(x => x.s.extra);
    const lista = lancadas.map(({ s, i }) => { const iniciada = i <= S.game.stageIndex; const alvos = s.extra.alvos || [];
      return `<li><strong>Extra ${s.extra.n}:</strong> ${esc(s.extra.titulo || s.titulo)} <span class="selo ${iniciada ? 'ok' : 'ao-vivo'}">${iniciada ? 'lançada' : 'na fila'}</span> <span class="small muted">${s.min} min · ${alvos.length && alvos.length < ativas.length ? alvos.map(k => areaNome(S, k)).join(', ') : 'todas as mesas'}</span></li>`; }).join('');
    return `<div class="painel" id="extras"><h2>Rodadas extras sob demanda</h2>
      <p class="muted">Lance uma pergunta ou ação nova a qualquer momento. Todas as mesas recebem uma tarefa e salvam a resposta no Company Brain. As mesas do alvo respondem; as demais avaliam o impacto na própria área. Ninguém depende de outra mesa dentro da rodada, e as mesas com agente de IA também jogam a rodada extra.</p>
      <div class="linha-acoes" style="margin-bottom:.9rem">${(ov.extraModelos || []).map(m => `<button class="btn mini ${extraForm.modelo === m.id ? 'escuro' : 'fantasma'}" data-modelo="${m.id}">${esc(m.titulo)}</button>`).join('')}<button class="btn mini ${extraForm.modelo === null && extraForm.titulo === '' ? 'escuro' : 'fantasma'}" data-modelo="">Em branco</button></div>
      <div class="grade-2" style="align-items:start">
        <div>
          <div class="campo"><label for="ex-titulo">Título</label><input id="ex-titulo" data-ex="titulo" maxlength="60" value="${esc(extraForm.titulo)}" placeholder="Ex.: Pergunta de ${esc((S.direcao && S.direcao.nome) || 'CEO')}"></div>
          <div class="campo"><label for="ex-geral">Situação ou pergunta para todas as mesas</label><textarea id="ex-geral" data-ex="geral" rows="3" maxlength="600">${esc(extraForm.geral)}</textarea></div>
          <div class="campo"><label for="ex-perg">Pergunta que cada time responde no jogo</label><input id="ex-perg" data-ex="pergunta" maxlength="200" value="${esc(extraForm.pergunta)}" placeholder="${esc(ehCenarioS(S) ? `Ex.: ${((S.modelo && S.modelo.objeto) || {}).prefixo || 'OBJ'}-002 cabe sem atrasar ${((S.modelo && S.modelo.objeto) || {}).prefixo || 'OBJ'}-001?` : 'Ex.: O PED-007 cabe sem prejudicar quem já comprou?')}">${extraForm.opcoes.length ? `<p class="dica">Opções do modelo: ${extraForm.opcoes.map(esc).join(' · ')}</p>` : ''}</div>
          <div class="campo"><label for="ex-todas">Tarefa padrão (vale para a mesa sem tarefa própria)</label><textarea id="ex-todas" data-ex="todas" rows="2" maxlength="600" placeholder="Ex.: Responda usando só o Company Brain e citando a fonte.">${esc(extraForm.todas)}</textarea></div>
          <div class="linha-acoes" style="margin-bottom:.8rem"><label class="small" for="ex-min">Duração</label><input id="ex-min" data-ex="min" type="number" min="1" max="20" value="${esc(extraForm.min)}" style="width:4.5rem;border:1.5px solid var(--linha);border-radius:6px;padding:.3rem .4rem"> <span class="small">min</span>
            <label class="small" style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" data-ex="registro" ${extraForm.registro ? 'checked' : ''}> ${ehCenarioS(S) ? `Pedir registro com a chave ${esc(((S.modelo && S.modelo.objeto) || {}).prefixo || 'OBJ')}-001 (entra no cockpit)` : 'Pedir registro de pedidos (entra no cockpit)'}</label></div>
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

  function filesList(files, k, opts = {}) {
    if (!files.length) return '<p class="small muted">Nenhum arquivo ainda.</p>';
    const isDriveOwner = !!opts.gdriveOwner;
    return `<ul class="arquivos">${files.map(f => `<li>
      <span><span class="nome">${esc(f.name)}</span><br><span class="tipo">${esc(f.path.split('/').slice(0, -1).join('/') || 'raiz')} · ${esc(f.kind)}</span></span>
      <span class="linha-acoes">
        ${isDriveOwner && f.id ? `<a class="btn mini fantasma" href="https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view" target="_blank" rel="noopener">Drive</a>` : ''}
        <a class="btn mini fantasma" href="/api/rooms/${S.room.id}/download?k=${encodeURIComponent(k)}&path=${encodeURIComponent(f.path)}">Baixar</a>
        ${isDriveOwner && f.id ? `<button type="button" class="btn mini fantasma" data-gdrive-trash="${esc(f.path)}" title="Mover para a lixeira do Google Drive">Lixeira</button>` : ''}
      </span>
    </li>`).join('')}</ul>`;
  }

  function salaBrain() {
    const o = owner.get();
    const s = S.storage || {};
    const isDrive = s.provider === 'gdrive';
    const groups = ['raiz', 'conhecimento', ...AREAS, 'ceo'];
    const driveFolders = ['00_Conhecimento', ...AREAS.map(k => S.areas[k].pasta), (S.modelo && S.modelo.direcao && S.modelo.direcao.pasta) || '05_Diretoria'];
    const driveBar = isDrive
      ? `<div class="painel gdrive-bar" style="margin-bottom:1rem">
          <div class="gdrive-bar-head">
            <div>
              <h3 style="margin:0">Google Drive conectado</h3>
              <div class="small muted">${esc(s.root || 'Meu Drive')} ${s.account ? `· ${esc(s.account)}` : ''} · ${S.files.length} arquivo(s) lido(s)</div>
            </div>
            <div class="linha-acoes">
              ${s.gdriveRootId ? `<a class="btn mini" href="https://drive.google.com/drive/folders/${encodeURIComponent(s.gdriveRootId)}" target="_blank" rel="noopener">Abrir pasta no Drive</a>` : ''}
              <button type="button" class="btn mini" data-act="scan">Sincronizar agora</button>
              <button type="button" class="btn mini ${gdriveUi.uploadOpen ? 'primario' : ''}" data-act="gdrive-toggle-upload">${gdriveUi.uploadOpen ? 'Fechar envio' : 'Novo arquivo no Drive'}</button>
              <button type="button" class="btn mini fantasma" data-act="gdrive-refresh" ${gdriveUi.busy ? 'disabled' : ''}>Renovar acesso</button>
            </div>
          </div>
          ${gdriveUi.uploadOpen ? `<div class="gdrive-upload-box">
            <div class="grade-2">
              <div class="campo"><label for="gdrive-up-folder">Pasta de destino no Drive</label>
                <select id="gdrive-up-folder">${driveFolders.map(p => `<option value="${esc(p)}" ${gdriveUi.uploadArea === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
              </div>
              <div class="campo"><label for="gdrive-up-name">Nome do arquivo (.md)</label>
                <input id="gdrive-up-name" placeholder="Ex.: Nota do CEO.md" value="${esc(gdriveUi.uploadName)}">
              </div>
            </div>
            <div class="campo"><label for="gdrive-up-content">Conteúdo em Markdown</label>
              <textarea id="gdrive-up-content" rows="5" placeholder="Escreva ou cole o conteúdo para gravar no Google Drive…">${esc(gdriveUi.uploadContent)}</textarea>
            </div>
            <div class="linha-acoes">
              <button type="button" class="btn mini primario" data-act="gdrive-upload" ${gdriveUi.busy ? 'disabled' : ''}>Salvar no Google Drive</button>
              <span class="dica">Pediremos confirmação antes de gravar ou substituir qualquer arquivo no Google Drive.</span>
            </div>
          </div>` : ''}
        </div>`
      : '';
    return `${driveBar}<div class="brain-cards-grid">${groups.map(g => { const fs = S.files.filter(f => f.area === g); if (!fs.length) return ''; return `<div class="painel brain-card" style="border-top:5px solid ${COR[g] || 'var(--linha)'}"><div class="brain-card-head"><h3>${esc(areaNome(S, g))}</h3><span class="small muted">${fs.length} arquivo(s)</span></div>${filesList(fs, o.key, { gdriveOwner: isDrive && s.connected })}</div>`; }).join('')}</div>`;
  }

  // ======================= MESA =======================
  // ---------- Check-in na mesa ----------
  const partStore = {
    get: c => { try { return JSON.parse(localStorage.getItem('cb_part_' + c) || 'null'); } catch { return null; } },
    set: (c, v) => { try { localStorage.setItem('cb_part_' + c, JSON.stringify(v)); } catch { /* sem storage */ } },
    clear: c => { try { localStorage.removeItem('cb_part_' + c); } catch { /* sem storage */ } },
  };
  const ck = { passo: 1, nome: '', contato: '', consent: false, papeis: [], querIA: null, ia: null, funcao: null, erro: '', enviando: false, colado: '', resultado: null, pular: {}, mostrarOk: false };
  const ckEsc = v => esc(v || '');
  function ckOcupante(a, papel) {
    const ps = (S.mesa.pessoas && S.mesa.pessoas.pessoas) || [];
    return ps.filter(p => p.papeis.includes(papel)).map(p => p.primeiroNome);
  }
  function ckFuncaoOcupada(funcao) {
    const ias = (S.mesa.pessoas && S.mesa.pessoas.ias) || [];
    return ias.find(i => i.funcao === funcao) || null;
  }
  function ckTopo(a, n) {
    return `<div class="ck-mesa"><span class="ck-chip">Mesa ${a.n} · ${esc(a.nome)}</span></div>
      <div class="ck-prog" aria-label="Passo ${n} de 4">${[1, 2, 3, 4].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
  }
  function checkinCorpo(a) {
    const cfg = S.mesa.checkinConfig || { papeis: [], funcoes: [], ias: [] };
    const erro = ck.erro ? `<div class="ck-erro" role="alert">${esc(ck.erro)}</div>` : '';
    if (ck.passo === 1) {
      return `${ckTopo(a, 1)}<h1>Check-in na mesa</h1>
        <p class="ck-lead">Você entrou pelo código da mesa e não precisa de login. Informe como quer ser chamado e um contato para voltar se o aparelho cair.</p>
        <div class="campo"><label for="ck-nome">Seu nome</label><input id="ck-nome" autocomplete="name" maxlength="60" value="${ckEsc(ck.nome)}"></div>
        <div class="campo"><label for="ck-contato">E-mail ou celular</label><input id="ck-contato" autocomplete="email" maxlength="120" value="${ckEsc(ck.contato)}"></div>
        <button type="button" class="ck-consent ${ck.consent ? 'on' : ''}" data-act="ck-consent" aria-pressed="${ck.consent}"><span class="ck-sw"></span><span><strong>Autorizo o uso do meu nome e contato nesta partida</strong><span>Os dados são excluídos depois do evento. O contato não vai para as IAs nem para o telão; o selo dos registros usa só o primeiro nome.</span></span></button>
        ${erro}<div class="ck-acoes"><button type="button" class="btn primario grande" data-act="ck-avancar">Continuar</button></div>`;
    }
    if (ck.passo === 2) {
      return `${ckTopo(a, 2)}<h1>Qual é o seu papel?</h1>
        <p class="ck-lead">Escolha um ou mais. O Líder é único; os outros papéis podem ter mais de uma pessoa.</p>
        <div class="ck-ops">${cfg.papeis.map(r => {
          const quem = ckOcupante(a, r.id); const bloq = r.id === 'lider' && quem.length > 0;
          const sel = ck.papeis.includes(r.id);
          return `<button type="button" class="ck-op ${sel ? 'sel' : ''}" data-act="ck-papel" data-v="${r.id}" ${bloq ? 'disabled' : ''} aria-pressed="${sel}"><span><strong>${esc(r.nome)}</strong><small>${esc(r.resumo)}</small></span><span class="ck-chip ${quem.length ? '' : 'livre'}">${quem.length ? esc(quem.join(', ')) : 'livre'}</span></button>`;
        }).join('')}</div>
        <p class="dica">Quem declarar uma IA no próximo passo vira Piloto daquela IA automaticamente.</p>
        ${erro}<div class="ck-acoes"><button type="button" class="btn fantasma grande" data-act="ck-voltar">Voltar</button><button type="button" class="btn primario grande" data-act="ck-avancar">Continuar</button></div>`;
    }
    const funcoes = ck.querIA ? `<p class="ck-rot">Qual IA</p><div class="ck-ias">${cfg.ias.map(n => `<button type="button" class="${ck.ia === n ? 'sel' : ''}" data-act="ck-ia" data-v="${esc(n)}" aria-pressed="${ck.ia === n}">${esc(n)}</button>`).join('')}</div>
      ${ck.ia ? `<p class="dica">${dicaCheckinIA(ck.ia)}</p>` : ''}
      <p class="ck-rot">Função da IA na mesa</p><div class="ck-ops">${cfg.funcoes.map(f => {
        const oc = ckFuncaoOcupada(f.id); const sel = ck.funcao === f.id;
        return `<button type="button" class="ck-op ${sel ? 'sel' : ''}" data-act="ck-funcao" data-v="${f.id}" ${oc ? 'disabled' : ''} aria-pressed="${sel}"><span><strong>${esc(f.nome)}</strong><small>${oc ? `${esc(oc.nome)} · pilotada por ${esc(oc.piloto)}` : esc(f.resumo)}</small></span><span class="ck-chip ${oc ? '' : 'livre'}">${oc ? 'ocupada' : 'livre'}</span></button>`;
      }).join('')}</div>
      ${ck.funcao === 'redatora' ? '<div class="ck-aviso">Quem escreve não confere: os rascunhos da sua Redatora serão validados por outra pessoa da mesa.</div>' : ''}` : '';
    return `${ckTopo(a, 3)}<h1>Vai pilotar uma IA?</h1>
      <p class="ck-lead">Declare a IA que você vai usar. Cada IA ocupa uma função na mesa.</p>
      <div class="ck-sim-nao"><button type="button" class="${ck.querIA === true ? 'sel' : ''}" data-act="ck-quer" data-v="1">Sim</button><button type="button" class="${ck.querIA === false ? 'sel' : ''}" data-act="ck-quer" data-v="0">Não, só papel</button></div>
      ${funcoes}${erro}
      <div class="ck-acoes"><button type="button" class="btn fantasma grande" data-act="ck-voltar">Voltar</button><button type="button" class="btn primario grande" data-act="ck-concluir" ${ck.enviando ? 'disabled' : ''}>${ck.querIA ? 'Continuar para a confirmação da IA' : 'Concluir check-in'}</button></div>`;
  }
  function confirmarIACorpo(a) {
    const eu = S.mesa.eu; const ia = eu.ia;
    const conexoes = conexoesHtml(S.mesa.conexao, ia.nome, true);
    if (ia.confirmada) {
      const r = ck.resultado;
      return `${ckTopo(a, 4)}<h1>${esc(ia.nome)} confirmada</h1><p class="ck-lead">O check-in da IA chegou ao Company Brain e passou nas três conferências.</p>
        ${r && r.checks ? `<ul class="ck-checks">${r.checks.map(c => `<li class="ok"><strong>${esc(c.nome)}:</strong> ${esc(c.msg)}</li>`).join('')}</ul>` : ''}
        <div class="ck-aviso verde">A partir de agora a ${esc(ia.nome)} pode enviar rascunhos à Inbox da mesa.</div>
        <div class="ck-acoes"><button type="button" class="btn primario grande" data-act="ck-ir-mesa">Ir para a mesa</button></div>`;
    }
    const r = ck.resultado;
    return `${ckTopo(a, 4)}<div class="ck-aviso verde">Você está na mesa: <b>${esc(eu.primeiroNome)} · ${esc(eu.papeis.map(x => (S.mesa.checkinConfig.papeis.find(p => p.id === x) || {}).nome || x).join(' e '))}</b>.</div>
      <h1>Confirmar a ${esc(ia.nome)}</h1>
      <p class="ck-lead">A primeira tarefa da IA é o próprio check-in: ler o Manual e devolver um registro no formato da mesa. Assim sabemos que ela lê a fonte e que o que ela escreve chega ao Company Brain.</p>
      ${conexoes ? conexoes : ''}
      <div class="painel ck-pedido"><h3>Pedido de check-in para a IA</h3><p class="dica">Copie e cole numa conversa da ${esc(ia.nome)}${conexoes ? ', ou use o link acima' : ''}.</p>
        <pre>${esc(eu.checkinIA || '')}</pre><button type="button" class="btn" data-act="ck-copiar-pedido">Copiar pedido</button></div>
      <div class="campo"><label for="ck-colado">Cole aqui a resposta da IA</label><textarea id="ck-colado" rows="6" placeholder="# Check-in Mesa ${a.n} · ${esc(a.nome)}">${esc(ck.colado)}</textarea></div>
      ${r && !r.ok ? `<ul class="ck-checks">${r.checks.map(c => `<li class="${c.ok ? 'ok' : 'falhou'}"><strong>${esc(c.nome)}:</strong> ${esc(c.msg)}</li>`).join('')}</ul><div class="ck-erro">${esc(r.motivo || 'Não confirmou')}. Tente de novo ou use outra forma de conexão; o pacote de contexto funciona em todas as IAs.</div>` : ''}
      ${ia.motivo && !r ? `<div class="ck-erro">${esc(ia.motivo)}</div>` : ''}
      <div class="ck-aviso"><b>Aguardando a IA.</b> Enquanto isso, você pode jogar com o seu papel humano. A IA só envia rascunhos depois de confirmada.</div>
      <div class="ck-acoes"><button type="button" class="btn fantasma grande" data-act="ck-pular">Jogar sem a IA por enquanto</button><button type="button" class="btn primario grande" data-act="ck-confirmar">Confirmar a IA</button></div>`;
  }
  const basePublica = () => (config && config.publicUrl) || location.origin;
  const absUrl = p => (p ? basePublica() + p : '');
  const mcpExec = { rodando: '', msg: '', erro: '' };
  // Guia por IA: o caminho recomendado e os passos. As telas das IAs mudam; os passos citam o nome do menu.
  const PEDIDO_MCP = '"Use o Company Brain: ler_contexto e depois confirmar_checkin"';
  const GUIA_IA = {
    ChatGPT: { via: 'mcp', passos: [
      'No computador, abra chatgpt.com e vá em Configurações, Apps e conectores, Avançado. Ligue o Modo desenvolvedor.',
      'Ainda em Apps e conectores, clique em Criar. Dê o nome "{conector}", cole o endereço copiado e escolha Sem autenticação.',
      `Abra uma conversa nova, ative o conector no botão + e peça: ${PEDIDO_MCP}.`],
      obs: 'O modo desenvolvedor só existe na versão web e depende do plano. Se a escrita estiver bloqueada no seu plano, a IA ainda lê pelo conector e você cola o check-in na tela de confirmação. Se o modo não aparecer, use o Brain Link.' },
    Claude: { via: 'mcp', passos: [
      'No claude.ai, abra Configurações, Conectores e clique em Adicionar conector personalizado.',
      'Dê o nome "{conector}", cole o endereço copiado e clique em Adicionar.',
      `Numa conversa nova, ligue o conector no menu de ferramentas e peça: ${PEDIDO_MCP}.`],
      obs: 'O plano gratuito permite um conector personalizado. Em contas Team ou Enterprise, quem adiciona é a pessoa dona da conta.' },
    Gemini: { via: 'mcp', passos: [
      'No computador, abra gemini.google.com e vá em Configurações, Apps conectados, Apps personalizados.',
      'Clique em Adicionar app personalizado, cole o endereço copiado, clique em Avançar e conclua.',
      `Numa conversa nova, peça: ${PEDIDO_MCP}.`],
      obs: 'Recurso recente: pode aparecer em inglês (Connected Apps, Custom apps) e pede a Atividade no Gemini ligada. Se não aparecer, use o Brain Link.' },
    Grok: { via: 'mcp', passos: [
      'Abra grok.com/connectors (no app: Configurações, Conectores) e clique em New Connector, Custom.',
      'Dê o nome "{conector}", cole o endereço copiado em Server URL e clique em Add Connector.',
      `Numa conversa nova, peça: ${PEDIDO_MCP}.`],
      obs: 'Conectores personalizados ficam nos planos pagos do Grok. Sem eles, use o Brain Link.' },
    Manus: { via: 'mcp', passos: [
      'No Manus, abra Conectores, Criar e escolha Adicionar MCP por URL (ou Custom MCP, Direct configuration, transporte HTTP).',
      'Dê o nome "{conector}" e cole o endereço copiado.',
      `Numa tarefa nova, peça: ${PEDIDO_MCP}.`] },
    Muse: { via: 'mcp', passos: [
      'O Muse não tem menu de conector MCP: ele monta a ligação quando você pede na conversa.',
      'Escreva: "Crie uma integração com o servidor MCP remoto em (cole o endereço). É streamable HTTP, sem autenticação."',
      `Quando ele confirmar, peça: ${PEDIDO_MCP}.`],
      obs: 'O Muse pode pedir para você aprovar o endereço. Se não conseguir, use o Brain Link.' },
    Copilot: { via: 'link', passos: [
      'Copie o Brain Link e cole numa conversa do Copilot pedindo: "Leia esta página e siga as instruções".',
      'A página traz o contexto da mesa e o pedido de check-in; a IA responde com o registro.',
      'Copie a resposta e cole na tela Confirmar a IA.'],
      obs: 'No Copilot, conector MCP só existe no Copilot Studio ou no Microsoft 365 com administrador. Na mesa, o Brain Link é o caminho mais rápido.' },
    DeepSeek: { via: 'pacote', passos: [
      'Baixe o pacote de contexto.',
      'Anexe o arquivo numa conversa do DeepSeek e peça: "Leia o pacote e faça o check-in pedido".',
      'Copie a resposta e cole na tela Confirmar a IA.'],
      obs: 'O DeepSeek não aceita conector remoto. O pacote funciona em qualquer IA, até sem internet.' },
    Outra: { via: 'link', passos: [
      'Se a sua IA aceita conector MCP remoto, use o endereço do conector em Outros jeitos de conectar.',
      'Se não aceita, cole o Brain Link na conversa e peça para ler a página.',
      'Copie a resposta de check-in e cole na tela Confirmar a IA. Sem internet, baixe o pacote e anexe.'] },
  };
  const GUIA_LOCAL = ['Baixe o pacote de contexto.', 'Anexe o arquivo numa conversa da IA e peça: "Leia o pacote e faça o check-in pedido".', 'Copie a resposta e cole na tela Confirmar a IA.'];
  const guiaDe = nome => GUIA_IA[nome] || GUIA_IA.Outra;
  const NOME_VIA = { mcp: 'Conector MCP', link: 'Brain Link', pacote: 'Pacote de contexto' };
  // Endereço que as IAs na nuvem não alcançam (este computador, rede interna ou sem HTTPS).
  const enderecoLocal = () => {
    try {
      const u = new URL(basePublica());
      return u.protocol !== 'https:' || /^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname);
    } catch {
      return location.protocol !== 'https:';
    }
  };
  function dicaCheckinIA(nome) {
    const g = guiaDe(nome);
    if (enderecoLocal()) return 'Na próxima tela você recebe o pacote de contexto e a conexão MCP integrada ao servidor.';
    if (g.via === 'mcp') return `${esc(nome)} aceita conector MCP: na próxima tela você recebe o endereço do conector, o passo a passo e a confirmação direta pelo servidor.`;
    if (g.via === 'pacote') return `${esc(nome)} não aceita conector remoto: na próxima tela você recebe o pacote de contexto para anexar.`;
    return 'Na próxima tela você recebe o Brain Link para colar na conversa, com o passo a passo.';
  }
  function conexoesHtml(cx, iaNome, completo, opts = {}) {
    if (!cx) return '';
    const g = guiaDe(iaNome); const local = enderecoLocal();
    const via = local ? 'pacote' : g.via;
    const conector = `Company Brain Mesa ${(S.mesa && S.mesa.n) || ''}`.trim();
    const passos = (local ? GUIA_LOCAL : g.passos).map(t => t.replace('{conector}', conector));
    const botao = {
      mcp: `<button type="button" class="btn mini primario" data-act="ck-copiar-link" data-v="${esc(absUrl(cx.mcp))}">Copiar endereço do conector</button>`,
      link: `<button type="button" class="btn mini primario" data-act="ck-copiar-link" data-v="${esc(absUrl(cx.brainLink))}">Copiar Brain Link</button>`,
      pacote: `<a class="btn mini primario" href="${esc(cx.pacote)}" download>Baixar pacote</a>`,
    }[via];
    const botaoPonte = completo
      ? `<button type="button" class="btn mini escuro" data-act="mcp-exec-checkin" ${mcpExec.rodando ? 'disabled' : ''}>${mcpExec.rodando === 'checkin' ? 'Conectando via MCP…' : 'Conectar e confirmar pelo MCP do servidor'}</button>`
      : '';
    const outros = [
      via !== 'mcp' ? `<div class="cx-op"><div><strong>Conector MCP</strong><small>Para IA que aceita conector remoto (ChatGPT, Claude, Gemini, Grok, Manus). A IA lê, envia rascunhos e propõe decisões; pessoas aprovam.</small></div><button type="button" class="btn mini" data-act="ck-copiar-link" data-v="${esc(absUrl(cx.mcp))}">Copiar endereço</button></div>` : '',
      via !== 'link' ? `<div class="cx-op"><div><strong>Brain Link</strong><small>Cole na conversa de uma IA que lê páginas da internet.</small></div><button type="button" class="btn mini" data-act="ck-copiar-link" data-v="${esc(absUrl(cx.brainLink))}">Copiar link</button></div>` : '',
      via !== 'pacote' ? `<div class="cx-op"><div><strong>Pacote de contexto</strong><small>Para IA sem acesso à internet: baixe o arquivo e anexe na conversa.</small></div><a class="btn mini" href="${esc(cx.pacote)}" download>Baixar pacote</a></div>` : '',
    ].join('');
    const H = opts.embutido ? 'h4' : 'h3';
    return `<div class="${opts.embutido ? '' : 'painel '}ck-conexoes${opts.embutido ? ' embutido' : ''}">
      ${opts.embutido ? '' : `<${H}>Conectar a ${esc(iaNome)} direto ao Company Brain</${H}>`}
      ${local ? '<div class="ck-aviso">O jogo está aberto num endereço local (este computador ou a rede do evento). As IAs na nuvem não alcançam esse endereço por fora, mas você pode usar o pacote de contexto ou a ponte MCP integrada ao servidor abaixo.</div>' : ''}
      <div class="cx-rec">
        <div class="cx-rec-topo"><span class="cx-tag">Recomendado para ${esc(iaNome)}</span><strong>${NOME_VIA[via]}</strong></div>
        <div class="linha-acoes">${botao}${botaoPonte}</div>
        <ol class="cx-passos">${passos.map(t => `<li>${esc(t)}</li>`).join('')}</ol>
        ${g.obs && !local ? `<p class="dica">${esc(g.obs)}</p>` : ''}
      </div>
      <details class="cx-outros"><summary>Outros jeitos de conectar</summary>${outros}</details>
      <p class="dica">Os endereços são só seus: identificam a sua IA, leem apenas o que a mesa pode ler e expiram no fim do jogo.${completo ? ' Pelo conector (externo ou integrado ao servidor), a IA faz o próprio check-in (confirmar_checkin) e esta tela atualiza sozinha.' : ''}</p>
    </div>`;
  }

  // "Sua IA" na mesa: status, guia de conexão e, para quem entrou sem IA, a opção de declarar uma.
  const iaDecl = { aberto: false, ia: null, funcao: null, enviando: false, erro: '' };
  let iaNoMain = false;
  const NOME_ACESSO = { conector: 'pelo conector MCP', 'brain-link': 'pelo Brain Link', pacote: 'pelo pacote de contexto' };
  function mesaIAPainel(a) {
    const m = S.mesa; const eu = m && m.eu;
    if (!eu || (S.mesas[a.key] && S.mesas[a.key].agente) || S.game.status === 'ended') return '';
    const cfg = m.checkinConfig || { ias: [], funcoes: [], limites: {} };
    const ias = (m.pessoas && m.pessoas.ias) || [];
    const nomeFun = id => ((cfg.funcoes || []).find(f => f.id === id) || { nome: id }).nome;
    if (iaDecl.aberto || !eu.ia) {
      const outras = ias.filter(x => x.pid !== eu.id);
      const lotada = !eu.ia && outras.length >= (cfg.limites.iasPorMesa || 4);
      if (!iaDecl.aberto) {
        return `<div class="painel cx-mesa"><h3>Conectar uma IA à mesa</h3>
          <p class="small">Você entrou sem IA. Se for usar uma, declare aqui: ela ganha um endereço só seu para ler o Company Brain da mesa. ChatGPT, Claude, Gemini, Grok, Manus e Muse usam o conector MCP; as outras, o Brain Link ou o pacote.</p>
          ${lotada ? `<p class="small muted">A mesa já tem ${cfg.limites.iasPorMesa || 4} IAs declaradas.</p>` : '<button type="button" class="btn mini primario" data-act="decl-abrir">Declarar uma IA</button>'}
        </div>`;
      }
      return `<div class="painel cx-mesa"><h3>${eu.ia ? 'Trocar a IA' : 'Declarar uma IA'}</h3>
        <p class="ck-rot">Qual IA</p><div class="ck-ias">${(cfg.ias || []).map(n => `<button type="button" class="${iaDecl.ia === n ? 'sel' : ''}" data-act="decl-ia" data-v="${esc(n)}" aria-pressed="${iaDecl.ia === n}">${esc(n)}</button>`).join('')}</div>
        ${iaDecl.ia ? `<p class="dica">${dicaCheckinIA(iaDecl.ia)}</p>` : ''}
        <p class="ck-rot">Função da IA na mesa</p><div class="ck-ops">${(cfg.funcoes || []).map(f => {
          const oc = outras.find(x => x.funcao === f.id); const sel = iaDecl.funcao === f.id;
          return `<button type="button" class="ck-op ${sel ? 'sel' : ''}" data-act="decl-funcao" data-v="${f.id}" ${oc ? 'disabled' : ''} aria-pressed="${sel}"><span><strong>${esc(f.nome)}</strong><small>${oc ? `${esc(oc.nome)} · pilotada por ${esc(oc.piloto)}` : esc(f.resumo)}</small></span><span class="ck-chip ${oc ? '' : 'livre'}">${oc ? 'ocupada' : 'livre'}</span></button>`;
        }).join('')}</div>
        ${iaDecl.erro ? `<div class="ck-erro">${esc(iaDecl.erro)}</div>` : ''}
        <div class="linha-acoes" style="margin-top:.6rem"><button type="button" class="btn mini fantasma" data-act="decl-cancelar">Cancelar</button><button type="button" class="btn mini primario" data-act="decl-enviar" ${iaDecl.enviando ? 'disabled' : ''}>${iaDecl.enviando ? 'Salvando…' : 'Salvar e ver como conectar'}</button></div>
      </div>`;
    }
    const ia = eu.ia;
    const acesso = ia.conexao ? `já acessou ${NOME_ACESSO[ia.conexao] || ia.conexao}` : 'ainda não acessou o Company Brain';
    const temPerguntaEtapa = !!(m.instr && m.instr.decisao && m.instr.decisao.pergunta);
    const acoesMcp = ia.confirmada
      ? `<div class="linha-acoes" style="margin-top:.45rem">
          <button type="button" class="btn mini escuro" data-act="mcp-exec-rascunho" ${mcpExec.rodando ? 'disabled' : ''}>${mcpExec.rodando === 'rascunho' ? 'Enviando via MCP…' : 'Gerar rascunho na Inbox via MCP'}</button>
          ${temPerguntaEtapa ? `<button type="button" class="btn mini" data-act="mcp-exec-decisao" ${mcpExec.rodando ? 'disabled' : ''}>${mcpExec.rodando === 'decisao' ? 'Propondo via MCP…' : 'Propor decisão via MCP'}</button>` : ''}
        </div>`
      : `<div class="linha-acoes" style="margin-top:.45rem"><button type="button" class="btn mini escuro" data-act="mcp-exec-checkin" ${mcpExec.rodando ? 'disabled' : ''}>${mcpExec.rodando === 'checkin' ? 'Confirmando via MCP…' : 'Conectar e confirmar pelo MCP do servidor'}</button></div>`;
    return `<div class="painel cx-mesa"><h3>Sua IA: ${esc(ia.nome)} ${esc(nomeFun(ia.funcao))}</h3>
      <p class="small"><span class="selo ${ia.confirmada ? 'ok' : 'atencao'}">${ia.confirmada ? 'confirmada' : 'aguardando check-in'}</span> ${esc(acesso)}</p>
      <details class="cx-como" ${ia.confirmada ? '' : 'open'}><summary>Como conectar a ${esc(ia.nome)}</summary>${conexoesHtml(m.conexao, ia.nome, false, { embutido: true })}</details>
      ${acoesMcp}
      ${mcpExec.erro ? `<div class="ck-erro" style="margin-top:.4rem">${esc(mcpExec.erro)}</div>` : ''}
      <div class="linha-acoes" style="margin-top:.5rem">${ia.confirmada ? '' : '<button type="button" class="btn mini primario" data-act="ck-reabrir">Confirmar a IA agora</button>'}<button type="button" class="btn mini fantasma" data-act="decl-abrir">Trocar a IA</button></div>
    </div>`;
  }
  const inboxDraft = { nome: '', conteudo: '' };
  const STATUS_INBOX = { rascunho: 'Aguardando o Auditor', aprovado: 'Aprovado, aguardando o Guardião', devolvido: 'Devolvido', publicado: 'Publicado no Company Brain', aguarda_piloto: 'Aguardando a confirmação do piloto', recusado: 'Recusado pelo piloto', expirado: 'Expirado sem confirmação' };
  const minutosAte = ts => Math.max(0, Math.ceil((ts - Date.now()) / 60000));
  function mesaInboxPainel(a) {
    const m = S.mesa; const eu = m.eu; if (!eu) return '';
    const lista = (m.inbox || []).slice().reverse();
    const pes = (m.pessoas && m.pessoas.pessoas) || [];
    const temAud = pes.some(p => p.papeis.includes('auditor')); const temGua = pes.some(p => p.papeis.includes('guardiao'));
    const souAud = eu.papeis.includes('auditor') || !temAud;
    const souGua = eu.papeis.includes('guardiao') || (!temGua && m.pessoas && m.pessoas.lider && m.pessoas.lider.id === eu.id);
    const banco = S.storage && S.storage.provider === 'banco';
    const pend = lista.filter(d => d.status === 'rascunho' || d.status === 'aprovado' || (d.status === 'aguarda_piloto' && d.pid === eu.id)).length;
    const envio = eu.ia && eu.ia.confirmada ? `<details class="inbox-envio"><summary>Enviar rascunho colado da ${esc(eu.ia.nome)}</summary>
        <div class="campo"><label for="ib-nome">Nome do arquivo</label><input id="ib-nome" maxlength="100" placeholder="R1 - Registro ${esc(a.nome)}.md" value="${esc(inboxDraft.nome)}"></div>
        <div class="campo"><label for="ib-conteudo">Conteúdo</label><textarea id="ib-conteudo" rows="5">${esc(inboxDraft.conteudo)}</textarea></div>
        <button type="button" class="btn mini primario" data-act="ib-enviar">Enviar para a Inbox</button></details>` : '';
    const sua = '';
    if (!lista.length && !envio && !sua) return '';
    return `<div class="painel mesa-inbox"><h2>${banco ? 'Gravações das IAs' : 'Inbox da mesa'}${pend ? ` <span class="selo atencao">${pend} ${banco ? 'para confirmar' : 'para revisar'}</span>` : ''}</h2>
      <p class="small muted">${banco ? 'O Company Brain desta sala está no banco de dados: a IA grava depois que o piloto dela confirma aqui. O Guardião revisa depois e pode voltar à versão anterior.' : 'Rascunhos das IAs. Quem escreve não confere: o Auditor aprova e o Guardião publica no Company Brain.'}</p>
      ${lista.length ? `<ul class="ib-lista">${lista.map(d => {
        const sozinha = pes.length === 1;
        const podeRev = d.status === 'rascunho' && (sozinha || (souAud && d.pid !== eu.id));
        const podePub = d.status === 'aprovado' && souGua;
        return `<li class="ib-item st-${d.status}"><div class="ib-topo"><strong>${esc(d.nome)}</strong><span class="ib-st">${esc(STATUS_INBOX[d.status] || d.status)}</span></div>
          <div class="small muted">${esc(d.ia)} · ${esc(({ analista: 'Analista', redatora: 'Redatora', auditora: 'Auditora', apresentadora: 'Apresentadora' })[d.funcao] || d.funcao)} · piloto ${esc(d.autor)} · ${d.via === 'conector' ? 'pelo conector' : 'colado no app'}${d.revisadoPor ? ` · revisado por ${esc(d.revisadoPor)}${d.autovalidado ? ' (autovalidado)' : ''}` : ''}${d.publicadoPor ? ` · publicado por ${esc(d.publicadoPor)}` : ''}</div>
          ${d.motivo ? `<div class="small">Motivo da devolução: ${esc(d.motivo)}</div>` : ''}
          <details><summary class="small">Ver conteúdo</summary><pre class="ib-pre">${esc(d.texto)}</pre></details>
          ${podeRev ? `<div class="linha-acoes"><button type="button" class="btn mini primario" data-act="ib-aprovar" data-v="${d.id}">${sozinha && d.pid === eu.id ? 'Autovalidar (mesa com uma pessoa só)' : 'Aprovar'}</button><button type="button" class="btn mini" data-act="ib-devolver" data-v="${d.id}">Devolver</button></div>` : ''}
          ${d.status === 'rascunho' && d.pid === eu.id && !sozinha ? '<p class="small muted">Você pilotou esta IA: outra pessoa revisa.</p>' : ''}
          ${podePub ? `<div class="linha-acoes"><button type="button" class="btn mini primario" data-act="ib-publicar" data-v="${d.id}">Publicar no Company Brain</button></div>` : ''}
          ${d.status === 'aguarda_piloto' ? gravacaoPendenteHtml(d, eu) : ''}
          ${banco && d.status === 'publicado' ? `<div class="small">${d.versao ? `Versão ${d.versao}` : 'Gravado'}${d.confirmadoPor ? `, confirmada por ${esc(d.confirmadoPor)}` : ''}${d.revertido ? `. Revertido por ${esc(d.revertidoPor)}` : ''}</div>${souGua && !d.revertido ? `<div class="linha-acoes"><button type="button" class="btn mini fantasma" data-act="gr-reverter" data-v="${esc(d.nome)}">Voltar à versão anterior</button></div>` : ''}` : ''}
        </li>`;
      }).join('')}</ul>` : '<p class="small muted">Nenhum rascunho ainda.</p>'}
      ${envio}${sua}
    </div>`;
  }

  // Gravação pedida pela IA no Company Brain em banco: só o piloto confirma, vendo avisos e diferenças.
  function gravacaoPendenteHtml(d, eu) {
    const v = d.validacao || { avisos: [] }; const df = d.diff;
    const mudanca = !df ? '' : df.novo ? 'Arquivo novo no Company Brain.' : `Muda a versão atual: ${df.mais} linha(s) nova(s), ${df.menos} removida(s).`;
    return `<div class="gr-pend">
      <div class="small">${esc(mudanca)} ${d.expiraEm ? `Vale por mais ${minutosAte(d.expiraEm)} min.` : ''}</div>
      ${(v.avisos || []).length ? `<ul class="gr-avisos">${v.avisos.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${d.pid === eu.id ? `<div class="linha-acoes"><button type="button" class="btn mini primario" data-act="gr-confirmar" data-v="${d.id}">Confirmar e gravar</button><button type="button" class="btn mini" data-act="gr-recusar" data-v="${d.id}">Recusar</button></div>`
        : `<p class="small muted">Só ${esc(d.autor)}, piloto da ${esc(d.ia)}, confirma esta gravação.</p>`}
    </div>`;
  }

  // Página aberta pelo link de decisão que a IA devolve: a liderança confirma com um toque.
  const decLink = { token: null, info: null, erro: null, o: null, enviando: false, feito: null };
  function viewDecisaoLink(token) {
    const q = route().q;
    if (decLink.token !== token) { Object.assign(decLink, { token, info: null, erro: null, o: q.get('o') !== null ? Number(q.get('o')) : null, enviando: false, feito: null });
      fetch('/api/decisao-link/' + encodeURIComponent(token)).then(r => r.json()).then(j => { if (j.ok) decLink.info = j; else decLink.erro = j.erro || 'Link inválido'; render(); }).catch(() => { decLink.erro = 'Sem conexão com o servidor'; render(); });
    }
    setShell('decisao-link', `<header class="topo">${marca()}</header><main class="ck" id="dl-corpo"></main>`);
    const i = decLink.info;
    let html;
    if (decLink.erro) html = `<h1>Link de decisão</h1><div class="ck-erro">${esc(decLink.erro)}</div>`;
    else if (!i) html = '<p class="muted">Abrindo a decisão...</p>';
    else if (decLink.feito) html = `<h1>${decLink.feito.proposta ? 'Proposta enviada' : 'Decisão registrada'}</h1>
      <div class="ck-aviso verde">${esc(decLink.feito.opcao)}</div>
      <p class="ck-lead">${decLink.feito.proposta ? 'Este aparelho não é da liderança da mesa. A liderança confirma com um toque na tela da mesa.' : 'A decisão foi gravada no Company Brain com a origem do link da IA.'}</p>
      <div class="ck-acoes"><a class="btn primario grande" href="#/mesa?c=${esc(i.code)}">Ir para a mesa</a></div>`;
    else {
      const part = partStore.get(i.code);
      html = `<div class="ck-mesa"><span class="ck-chip">${esc(i.mesa)}</span></div>
        <h1>Confirmar a decisão</h1>
        <p class="ck-lead">${i.ia ? `Proposta pela ${esc(i.ia)}${i.piloto ? `, pilotada por ${esc(i.piloto)}` : ''}. ` : ''}${i.etapa ? `Etapa: ${esc(i.etapa)}.` : ''} O link sozinho não registra nada.</p>
        ${i.pergunta ? `<p><strong>${esc(i.pergunta)}</strong></p>` : ''}
        <div class="ck-ops">${(i.opcoes || []).map((op, k) => `<button type="button" class="ck-op ${decLink.o === k ? 'sel' : ''}" data-act="dl-op" data-v="${k}" aria-pressed="${decLink.o === k}"><span><strong>${esc(op)}</strong></span></button>`).join('')}</div>
        ${part ? '' : '<div class="ck-aviso">Este aparelho não fez check-in nesta mesa: a confirmação vira proposta para a liderança.</div>'}
        <div class="ck-acoes"><a class="btn fantasma grande" href="#/mesa?c=${esc(i.code)}">Cancelar</a><button type="button" class="btn primario grande" data-act="dl-confirmar" ${decLink.o === null || decLink.enviando ? 'disabled' : ''}>${part ? 'Confirmar decisão' : 'Enviar proposta'}</button></div>`;
    }
    patch('dl-corpo', html);
  }

  function mesaPessoasBarra(a) {
    const m = S.mesa; const pes = m.pessoas || { pessoas: [] };
    if (!pes.pessoas.length) return '';
    const lider = pes.lider;
    const ausente = lider && !lider.online && lider.offlineDesde ? Math.max(1, Math.round((Date.now() - lider.offlineDesde) / 60000)) : 0;
    const prop = m.proposta && !m.decisao ? m.proposta : null;
    return `<div class="mesa-pessoas">
      <div class="mesa-pessoas-lista">${pes.pessoas.map(p => `<span class="mp ${p.online ? '' : 'off'}" title="${esc(p.nome)}"><b>${esc(p.primeiroNome)}</b> ${esc(p.papeis.map(x => ((m.checkinConfig || {}).papeis || []).find(r => r.id === x)?.nome || x).join(', '))}${p.ia ? ` · ${esc(p.ia.nome)} ${p.ia.confirmada ? '✓' : '(aguardando)'}` : ''}</span>`).join('')}</div>
      ${m.podeAssumir ? `<div class="mesa-aviso"><span>${lider && !lider.online ? `A Líder está offline há ${ausente} min.` : 'O tempo da etapa acabou sem decisão.'} Qualquer pessoa online pode assumir a liderança.</span><button type="button" class="btn escuro mini" data-act="assumir-lideranca">Assumir liderança</button></div>` : ''}
      ${prop && m.podeDecidir ? `<div class="mesa-aviso"><span>Proposta de decisão de <b>${esc(prop.autor || 'participante')}</b>${prop.ia ? ` via ${esc(prop.ia)}` : ''}: ${esc(prop.opcao || prop.texto)}</span><button type="button" class="btn primario mini" data-act="confirmar-proposta">Confirmar decisão</button></div>` : ''}
      ${prop && !m.podeDecidir ? `<div class="mesa-aviso info">Proposta enviada à liderança: ${esc(prop.opcao || prop.texto)}</div>` : ''}
    </div>`;
  }

  const dirDraft = {};
  // ---------- Decisão da direção num cenário (Fábrica de software, Área em foco...) ----------
  // Uma linha por chave (release, oportunidade, proposta), com as colunas da direção do cenário.
  const dcenDraft = {}; let dcenNovas = [];
  // Nome legível de uma coluna do cenário ("status_correcao" vira "status correção").
  const ACENTOS_COL = { decisao: 'decisão', condicao: 'condição', criterio: 'critério', correcao: 'correção', ocorrencia: 'ocorrência', reuniao: 'reunião', renovacao: 'renovação', previsao: 'previsão', aprovacao: 'aprovação', implantacao: 'implantação', historia: 'história', tecnico: 'técnico', situacao: 'situação', proposta: 'proposta', negociacao: 'negociação', qualificacao: 'qualificação', comissao: 'comissão', estimativa: 'estimativa', analise: 'análise', area: 'área', numero: 'número', periodo: 'período', saude: 'saúde', margem: 'margem' };
  const rotuloCol = col => String(col || '').split('_').map(w => ACENTOS_COL[w] || w).join(' ');
  const fmtCen = (v, un) => (v === null || v === undefined ? '' : un === '%' ? pct(v) : un === 'R$' ? brl(v) : un === 'sim/não' ? (v ? 'sim' : 'não') : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${un && un !== 'quantidade' ? ` ${un}` : ''}`);
  function formDecisaoCenario(pode, atuais, act, rotulo) {
    const md = S.modelo || {}; const dir = md.direcao || {}; const cols = dir.colunas || ['chave', 'decisao']; const kc = cols[0];
    const c = S.cenario || {};
    const chaves = [...new Set([...(md.chavesDirecao || []), ...Object.keys(atuais || {}), ...dcenNovas])];
    if (!chaves.length) chaves.push(`${((md.objeto && (md.objeto.agrupador || md.objeto)) || {}).prefixo || 'OBJ'}-001`);
    const val = (i, col, padrao) => (dcenDraft[`${i}:${col}`] !== undefined ? dcenDraft[`${i}:${col}`] : padrao);
    const linhas = chaves.map((k, i) => {
      const cur = (atuais || {})[k] || {};
      return `<tr data-dcen-row="${i}"><td><input data-dcen="${i}:${esc(kc)}" value="${esc(val(i, kc, k))}" style="width:8rem" aria-label="${esc(kc)}" ${pode ? '' : 'disabled'}></td>
        <td><select data-dcen="${i}:decisao" ${pode ? '' : 'disabled'} aria-label="Decisão para ${esc(k)}"><option value="">(sem decisão)</option>${(dir.decisoes || []).map(x => `<option ${val(i, 'decisao', cur.decisao || '') === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></td>
        ${cols.slice(1).filter(col => col !== 'decisao').map(col => `<td><input data-dcen="${i}:${esc(col)}" value="${esc(val(i, col, cur[col] === undefined ? '' : cur[col]))}" aria-label="${esc(col.replace(/_/g, ' '))} de ${esc(k)}" ${pode ? '' : 'disabled'}></td>`).join('')}</tr>`;
    }).join('');
    const quebradas = (c.regras || []).filter(r => r.ok === false);
    const regras = c.decisaoRegras ? `<div class="dcen-regras"><p class="small"><strong>Pelas regras do Manual</strong> (${esc(c.estado ? c.estado.nome : '')}): ${esc(c.decisaoRegras.decisao)}, por ${esc(c.decisaoRegras.motivo)}.</p>${quebradas.length ? `<ul class="small">${quebradas.map(r => `<li>${esc(r.nome)} <span class="muted">(${esc(r.tipo)})</span></li>`).join('')}</ul>` : ''}</div>` : '';
    return `${regras}<div class="tabela-rolagem"><table class="tabela dcen-tabela"><thead><tr>${cols.map(col => { const r = rotuloCol(col); return `<th>${esc(r.charAt(0).toUpperCase() + r.slice(1))}</th>`; }).join('')}</tr></thead><tbody>${linhas}</tbody></table></div>
      ${pode ? `<div class="linha-acoes" style="margin-top:.7rem"><button type="button" class="btn primario" data-act="${act}">${esc(rotulo)}</button><button type="button" class="btn mini" data-act="dcen-nova">Outra chave</button><span class="dica">Grava "R... - Registro ${esc(dir.nome || 'direção')}.md" na pasta ${esc(dir.pasta || '')}. Cite a fonte de cada número antes de decidir.</span></div>` : ''}`;
  }
  function linhasDecisaoCenario() {
    const md = S.modelo || {}; const cols = (md.direcao && md.direcao.colunas) || []; const kc = cols[0];
    return [...document.querySelectorAll('[data-dcen-row]')].map(tr => {
      const row = {};
      tr.querySelectorAll('[data-dcen]').forEach(el => { row[el.dataset.dcen.split(':').slice(1).join(':')] = el.value.trim(); });
      if (row[kc]) row[kc] = row[kc].toUpperCase();
      return row;
    }).filter(r => r.decisao && r[kc]);
  }
  function mesaDirecaoPainel(a) {
    const d = S.mesa.direcao; if (!d || !d.exercendo) return '';
    if (ehCenarioS(S)) {
      return `<div class="painel mesa-direcao"><h2>Vocês exercem a direção (${esc(d.nome)})</h2>
        <p class="small">A direção não decidiu no tempo. ${d.podeRegistrar ? 'A liderança da mesa registra as decisões; o registro leva o selo "decisão por substituição".' : 'Só a liderança da mesa registra; proponha pelo time.'}</p>
        ${formDecisaoCenario(d.podeRegistrar, d.decisoes, 'dir-registrar', 'Registrar decisões da direção')}</div>`;
    }
    const orders = S.orders || [];
    const linhas = orders.length ? orders.map(o => {
      const cur = (d.decisoes || {})[o.pedido] || {}; const dv = dirDraft[o.pedido] !== undefined ? dirDraft[o.pedido] : (cur.decisao || '');
      return `<tr><td><b>${esc(o.pedido)}</b></td><td>${esc(o.cliente || '')}</td><td class="n" style="color:${o.margem !== null && o.margem < 0.3 ? 'var(--alerta)' : 'inherit'}">${o.margem === null || o.margem === undefined ? '' : Math.round(o.margem * 100) + '%'}</td>
        <td><select data-dirdec="${esc(o.pedido)}" ${d.podeRegistrar ? '' : 'disabled'}><option value="">(sem decisão)</option>${['Aprovado', 'Revisar', 'Rejeitado'].map(x => `<option ${dv === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td></tr>`;
    }).join('') : '';
    return `<div class="painel mesa-direcao"><h2>Vocês exercem a direção (${esc(d.nome)})</h2>
      <p class="small">A direção não decidiu no tempo. ${d.podeRegistrar ? 'A liderança da mesa registra as decisões dos pedidos; o registro leva o selo "decisão por substituição".' : 'Só a liderança da mesa registra; proponha pelo time.'}</p>
      ${orders.length ? `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th class="n">Margem</th><th>Decisão</th></tr></thead><tbody>${linhas}</tbody></table></div>
      ${d.podeRegistrar ? '<div class="linha-acoes" style="margin-top:.6rem"><button type="button" class="btn primario" data-act="dir-registrar">Registrar decisões da direção</button></div>' : ''}` : '<p class="muted small">Os pedidos aparecem aqui quando as mesas publicarem os registros.</p>'}
    </div>`;
  }

  function viewMesa() {
    const q = route().q; const qc = (q.get('c') || '').toUpperCase();
    if (qc) { codeStore.set(qc); history.replaceState(null, '', '#/mesa'); }
    const code = codeStore.get();
    if (!code) { go(''); return; }
    if (!hello || hello.code !== code) connectAs({ code, ...(partStore.get(code) || {}) });
    if (!S || S.role !== 'mesa') { setShell('mesa-wait', `<header class="topo">${marca()}</header><main class="pagina"><p class="muted">Entrando na mesa...</p></main>`); return; }
    const a = S.mesa;
    if (!a.eu) {
      setShell('mesa-checkin', `<header class="topo">${marca()}</header><main class="ck" id="ck-corpo"></main>`);
      patch('ck-corpo', checkinCorpo(a));
      return;
    }
    if (a.eu.ia && (!a.eu.ia.confirmada || ck.mostrarOk) && !ck.pular[code]) {
      setShell('mesa-confirmar-ia', `<header class="topo">${marca()}</header><main class="ck" id="ck-corpo"></main>`);
      patch('ck-corpo', confirmarIACorpo(a));
      return;
    }
    setShell('mesa-' + a.key, `<div style="--area:${COR[a.key]}">
      <header class="mesa-topo"><div><div class="nome">Mesa ${a.n} ${esc(a.nome)}</div><div class="ia" id="m-ia"></div></div><div style="text-align:right"><div class="relogio" data-relogio>--:--</div><div class="small" id="m-etapa"></div></div></header>
      <div class="layout-mesa"><aside class="col-trilha" id="m-trilha"></aside><main id="m-main"></main><aside id="m-lado"></aside></div></div>`);
    { const ias = ((a.pessoas && a.pessoas.ias) || []).map(x => x.nome); patch('m-ia', `${ias.length ? `IA: ${esc([...new Set(ias)].join(', '))}` : 'IA definida no check-in'} · pasta ${esc(a.pasta)} · ${S.mesas[a.key].online} aparelho(s) conectado(s)`); }
    patch('m-etapa', S.stage ? esc(S.stage.titulo) : S.game.status === 'ended' ? 'Jogo encerrado' : 'Aguardando o play');
    patch('m-trilha', S.game.stageIndex >= 0 ? trilha(false) : '');
    { const st = S.stage; iaNoMain = (!st && S.game.status !== 'ended') || (!!st && st.id === 'prova1') || (!!st && st.id === 'abertura' && !(wizPasso[stageAreaKey(a)] > 0)); }
    // No banco, um pedido de gravação da IA aparece no topo para o piloto, em qualquer passo do assistente.
    const minhaPendencia = S.mesa && S.mesa.eu && (S.mesa.inbox || []).some(d => d.status === 'aguarda_piloto' && d.pid === S.mesa.eu.id);
    patch('m-main', mesaPessoasBarra(a) + (usaAssistente() && minhaPendencia ? mesaInboxPainel(a) : '') + mesaDirecaoPainel(a) + mesaMain(a) + (usaAssistente() ? '' : mesaInboxPainel(a)));
    popupNoticia();
    patch('m-lado', mesaLado(a));
  }

  function mesaSetupGuide(a, opts = {}) {
    const guides = a.aiGuides || [];
    const roles = a.roles || [];
    const defaultId = defaultAiIdForMesa(a);
    const chosenId = setupAiSel[a.key] || defaultId;
    const guide = guides.find(g => g.id === chosenId) || guides[0] || { id: 'outra', nome: a.ia, url: '', resumo: '', conectores: {}, escrita: '' };
    const prov = S.storage && S.storage.provider ? S.storage.provider : 'default';
    const provName = providerLabel(prov);
    const connText = (guide.conectores && (guide.conectores[prov] || guide.conectores.default)) || '';
    const manualFile = (S.files || []).find(f => /(^|\/)00_Conhecimento\/Manual_[^/]+\.md$/i.test(f.path)) || (S.files || []).find(f => /Manual_/i.test(f.path));
    const code = codeStore.get() || '';
    const done = getSetupDone(a);
    const doneCount = SETUP_STEPS.filter(k => !!done[k]).length;
    const allDone = doneCount === SETUP_STEPS.length;
    const stageKey = S.stage ? S.stage.id : 'pre';
    const isExpanded = opts.alwaysOpen || setupOpenByStage[stageKey] === true || (opts.defaultOpen && setupOpenByStage[stageKey] !== false);

    if (!isExpanded) {
      return `<div class="painel setup-compact">
        <div class="setup-compact-row">
          <div>
            <h3>Guia de setup da IA · ${esc(guide.nome)}</h3>
            <div class="setup-meta-line">${doneCount} de ${SETUP_STEPS.length} etapas concluídas · Pasta ${esc(a.pasta)} · Código ${esc(S.code || 'BAOBA-26')}</div>
          </div>
          <div class="linha-acoes">
            <button type="button" class="btn mini" data-copy="${copyId(a.install)}">Copiar prompt de instalação</button>
            <button type="button" class="btn mini fantasma" data-setup-toggle="${esc(stageKey)}">Abrir guia de setup</button>
          </div>
        </div>
      </div>`;
    }

    const checkBtn = (id, label) => `<label class="setup-check ${done[id] ? 'ok' : ''}"><input type="checkbox" data-setup-step="${id}" ${done[id] ? 'checked' : ''}><span>${done[id] ? 'Concluído' : label}</span></label>`;

    return `<section class="painel setup-ia" aria-label="Guia de setup da IA da mesa">
      <div class="setup-head">
        <div>
          <h3>Como fazer o setup da IA da Mesa ${a.n} (${esc(a.nome)})</h3>
          <div class="setup-meta-line">IA: ${esc((S.mesa && S.mesa.eu && S.mesa.eu.ia && S.mesa.eu.ia.nome) || 'definida no check-in')} · Pasta da mesa: ${esc(a.pasta)} · Fonte única: ${esc(S.storage && S.storage.connected ? `${provName} (${S.storage.root})` : 'aguardando conexão do mediador')}</div>
        </div>
        <div class="setup-head-right">
          <span class="setup-progress-text num ${allDone ? 'ok' : ''}">${allDone ? `Setup pronto · ${SETUP_STEPS.length} de ${SETUP_STEPS.length}` : `${doneCount} de ${SETUP_STEPS.length} prontos`}</span>
          ${opts.alwaysOpen ? '' : `<button type="button" class="btn mini fantasma" data-setup-toggle="${esc(stageKey)}">Recolher guia</button>`}
        </div>
      </div>
      <div class="setup-bar" role="progressbar" aria-valuenow="${doneCount}" aria-valuemin="0" aria-valuemax="${SETUP_STEPS.length}"><span style="width:${(doneCount / SETUP_STEPS.length) * 100}%"></span></div>

      ${guides.length ? `<div class="setup-tool-row">
        <div class="setup-tool-label">Qual IA esta mesa vai usar?</div>
        <div class="setup-tool-tabs" role="tablist" aria-label="Selecionar IA da mesa">
          ${guides.map(g => `<button type="button" role="tab" aria-selected="${g.id === guide.id}" class="${g.id === guide.id ? 'ativa' : ''}" data-setup-ai="${esc(g.id)}">${esc(g.nome)}${g.id === defaultId ? ' (sugerida)' : ''}</button>`).join('')}
        </div>
        <div class="setup-tool-note">
          <span>${esc(guide.resumo)}</span>
          ${guide.url ? `<a class="btn mini" href="${esc(guide.url)}" target="_blank" rel="noopener noreferrer">Abrir ${esc(guide.nome)}</a>` : ''}
        </div>
      </div>` : ''}

      <ol class="setup-steps">
        <li class="setup-step ${done.manual ? 'done' : ''}">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">01</span><h4>Conectar o repositório de Second Brain (ou anexar o Manual) na conversa oficial</h4></div>
            ${checkBtn('manual', 'Marcar etapa')}
          </div>
          <p class="setup-step-desc">${esc(connText)}</p>
          <div class="linha-acoes">
            ${manualFile ? `<a class="btn mini escuro" href="/api/rooms/${S.room.id}/download?k=${encodeURIComponent(code)}&path=${encodeURIComponent(manualFile.path)}">Baixar ${esc(manualFile.name || 'Manual')}</a>` : `<button type="button" class="btn mini" data-act="mscan">Atualizar leitura do Brain</button><span class="dica">Assim que o mediador criar a estrutura, o botão para baixar o Manual aparece aqui.</span>`}
          </div>
          <p class="dica" style="margin-top:.55rem;margin-bottom:0"><strong>Inserção no Second Brain:</strong> ${esc(guide.escrita)} Se a IA não ler atualizações de outras mesas automaticamente, use o botão <strong>Copiar contexto</strong> na coluna à direita.</p>
        </li>

        <li class="setup-step ${done.install ? 'done' : ''}">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">02</span><h4>Colar o Setup da área e conferir o feedback para o Piloto</h4></div>
            ${checkBtn('install', 'Marcar etapa')}
          </div>
          <p class="setup-step-desc">Envie o prompt abaixo na <strong>conversa oficial da mesa (Conversa B)</strong>. Ele configura o modelo de IA para entender que a mesa dialoga e decide enquanto a própria IA manipula e grava os dados no repositório (<code>&lt;RAIZ&gt;/${esc(a.pasta)}</code>), sempre encerrando com um bloco de <strong>Feedback para o Piloto</strong>. A IA está pronta quando responder:</p>
          <div class="setup-verify-row">
            <span>Pasta raiz <strong>&lt;RAIZ&gt;</strong> + escrita ativa/status</span>
            <span aria-hidden="true">·</span>
            <span>Código <strong>${esc(S.code || 'BAOBA-26')}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Margem mínima <strong>30%</strong></span>
            <span aria-hidden="true">·</span>
            <span>Bloco final <strong>Status: SUCESSO</strong> para o Piloto</span>
          </div>
          <div class="linha-acoes" style="margin-top:.65rem">
            <button type="button" class="btn primario" data-copy="${copyId(a.install)}">Copiar setup da área</button>
            <span class="dica">Colunas do registro da mesa: <code class="setup-code">${esc((a.colunas || []).join(';'))}</code></span>
          </div>
          <details class="prompt" style="margin-top:.75rem">
            <summary>Ver texto completo do Setup da área (Prompt de instalação)</summary>
            <pre>${esc(a.install)}</pre>
          </details>
        </li>
      </ol>
    </section>`;
  }

  function mesaProva1Lab(a) {
    const note = getProva1Note(a);
    const actionText = buildProva1ActionText(a);
    const quick = a.prova1Quick || [];
    return `<section class="painel prova1-lab" aria-label="Prática guiada da Prova 1">
      <div class="setup-head">
        <div>
          <h3>Prática guiada · IA sem contexto vs. IA com Company Brain</h3>
          <div class="setup-meta-line">Siga os 3 passos na sua IA (${esc(a.ia)}) para ver a diferença na prática e gerar o primeiro conhecimento da Mesa ${a.n} (${esc(a.nome)}).</div>
        </div>
      </div>

      <ol class="setup-steps">
        <li class="setup-step">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">01</span><h4>Testar SEM contexto (Conversa A, aba vazia)</h4></div>
            <button type="button" class="btn mini" data-copy="${copyId(a.prova1 || '')}">Copiar pergunta da Prova 1</button>
          </div>
          <p class="setup-step-desc">Abra uma conversa limpa na IA (sem anexar o Manual e sem o Prompt de instalação) e envie esta pergunta:</p>
          <blockquote class="prova1-quote">${esc(a.prova1 || '')}</blockquote>
          <div class="campo" style="margin:0">
            <label for="prova1-sem-ctx">Anote ou cole o que a IA sem contexto respondeu <span class="muted" style="font-weight:400">(opcional: entra automaticamente no Passo 03)</span></label>
            <textarea id="prova1-sem-ctx" rows="2" placeholder="Ex.: Recomendou aceitar o pedido direto, sem verificar o estoque de 120 kits nem a alçada do CEO...">${esc(note)}</textarea>
          </div>
        </li>

        <li class="setup-step">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">02</span><h4>Testar COM contexto (Conversa B, com o Company Brain)</h4></div>
          </div>
          <p class="setup-step-desc">Vá para a <strong>Conversa B</strong> (conectada ao Company Brain / Manual). Se ainda não instalou, cole o Prompt de instalação e valide a pasta raiz + código <strong>${esc(S.code || 'BAOBA-26')}</strong>. Depois envie a mesma pergunta do Passo 01.</p>
          <div class="linha-acoes">
            <button type="button" class="btn mini escuro" data-copy="${copyId(a.install)}">Copiar prompt de instalação</button>
            <button type="button" class="btn mini" data-copy="${copyId(a.prova1 || '')}">Copiar pergunta da Prova 1</button>
          </div>
          <div class="setup-verify-row">
            <span>Compare se a Conversa B citou:</span>
            <span><strong>120 kits em estoque</strong></span>
            <span aria-hidden="true">·</span>
            <span><strong>Margem de 31,11%</strong> (≥ 30%)</span>
            <span aria-hidden="true">·</span>
            <span><strong>Aprovação do CEO</strong> (desconto &gt; 5%)</span>
          </div>
        </li>

        <li class="setup-step">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">03</span><h4>Ação prática: gerar novo conhecimento de ${esc(a.nome)} (Conversa B)</h4></div>
          </div>
          <p class="setup-step-desc">Aplique o prompt pronto abaixo na <strong>Conversa B</strong>. A IA vai apontar exatamente o que a Conversa A inventou, resolver o desafio da sua área com base no Manual e gerar um resumo prático (<code>00 - Prova 1 ${esc(a.nome)}.md</code>) para vocês interagirem e, se quiserem, salvarem em <strong>${esc(a.pasta)}</strong>.</p>
          ${a.prova1Challenge ? `<div class="setup-verify-row"><strong>Desafio prático da Mesa ${a.n} (${esc(a.nome)}):</strong> ${esc(a.prova1Challenge)}</div>` : ''}
          <div class="linha-acoes">
            <button type="button" class="btn primario" data-prova1-copy-action>Copiar prompt da ação prática</button>
            <span class="dica">${note.trim() ? 'Inclui a resposta da Conversa A anotada acima.' : 'Você pode colar a resposta da Conversa A no campo do Passo 01 ou direto no prompt.'}</span>
          </div>
          <details class="prompt" style="margin-top:.35rem">
            <summary>Ver prompt pronto da ação prática</summary>
            <pre id="prova1-action-preview">${esc(actionText)}</pre>
          </details>

          ${quick.length ? `<div class="prova1-followup">
            <div class="setup-tool-label">Quer continuar interagindo com a IA na Conversa B?</div>
            <p class="setup-step-desc">Use estes prompts prontos depois da resposta acima para gerar ainda mais repertório para a Rodada 1:</p>
            <div class="prova1-quick-grid">
              ${quick.map(q => `<div class="prova1-quick-item">
                <div class="prova1-quick-head">
                  <strong>${esc(q.label)}</strong>
                  <button type="button" class="btn mini fantasma" data-copy="${copyId(q.texto)}">Copiar prompt</button>
                </div>
                <p class="small muted" style="margin:0">${esc(q.texto)}</p>
              </div>`).join('')}
            </div>
          </div>` : ''}
        </li>
      </ol>
    </section>`;
  }

  function mesaCheckinLab(a) {
    const ck = (S.checks && S.checks[a.key]) || [];
    const foundItem = ck.find(c => c.ok);
    const isOk = !!foundItem;
    const draft = getCheckinDraft(a);
    const iaVal = draft.ia !== undefined ? draft.ia : selectedAiName(a);
    const papeisVal = draft.papeis || '';
    const textoVal = draft.texto || '';
    const promptText = buildCheckinPromptText(a);
    const prov = S.storage && S.storage.provider ? providerLabel(S.storage.provider) : 'Company Brain';
    const fileName = a.checkinFile || `00 - Check-in Mesa ${a.n}.md`;
    const activeAreas = AREAS.filter(k => S.mesas[k] && S.mesas[k].active);
    const doneAreas = activeAreas.filter(k => ((S.checks && S.checks[k]) || []).some(c => c.ok)).length;

    return `<section class="painel checkin-lab" aria-label="Passo a passo do Check-in no Company Brain">
      <div class="setup-head">
        <div>
          <h3>Passo a passo do Check-in · Mesa ${a.n} (${esc(a.nome)})</h3>
          <div class="setup-meta-line">Arquivo esperado: ${esc(a.pasta)}/${esc(fileName)} · Fonte: ${esc(prov)} · ${doneAreas} de ${activeAreas.length} mesas confirmadas</div>
        </div>
        <div class="setup-head-right">
          <span class="setup-progress-text ${isOk ? 'ok' : ''}">${isOk ? 'Check-in encontrado' : 'Aguardando check-in'}</span>
        </div>
      </div>

      <div class="checkin-status ${isOk ? 'ok' : ''}" role="status">
        <div>
          <strong>${isOk ? 'Check-in confirmado no Company Brain' : 'Como esta etapa funciona'}</strong>
          <p class="small" style="margin:.2rem 0 0">${isOk
            ? `O jogo já encontrou o arquivo "${esc(foundItem.file || fileName)}" na pasta ${esc(a.pasta)}. Sua mesa está pronta para a Rodada 1.`
            : 'Primeiro vocês geram o texto na IA (Conversa B), conferem o código do Manual e depois salvam a resposta da IA no Company Brain no Passo 03.'}</p>
        </div>
        <button type="button" class="btn mini ${isOk ? 'fantasma' : 'escuro'}" data-act="mscan">Verificar check-in agora</button>
      </div>

      <ol class="setup-steps">
        <li class="setup-step">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">01</span><h4>Usar a IA agora: cole o prompt na Conversa B (oficial)</h4></div>
          </div>
          <p class="setup-step-desc"><strong>Quando usar a IA:</strong> agora, antes de clicar em Salvar. <strong>Onde colar o prompt:</strong> abra a <strong>Conversa B</strong> da mesa (a aba que já tem o Manual/Company Brain; <em>não</em> cole na Conversa A vazia e <em>não</em> cole este prompt no campo do Passo 03).</p>
          <div class="checkin-meta-grid">
            <div class="campo" style="margin:0">
              <label for="checkin-ia">IA usada pela mesa <span class="muted" style="font-weight:400">(opcional: preenche o prompt)</span></label>
              <input id="checkin-ia" value="${esc(iaVal)}" placeholder="Ex.: ChatGPT, Gemini, Claude, Copilot">
            </div>
            <div class="campo" style="margin:0">
              <label for="checkin-papeis">Nomes dos papéis <span class="muted" style="font-weight:400">(opcional: preenche o prompt)</span></label>
              <input id="checkin-papeis" value="${esc(papeisVal)}" placeholder="Ex.: Líder Ana, Piloto João, Guardião Bia, Auditor Leo">
            </div>
          </div>
          <div class="linha-acoes">
            <button type="button" class="btn primario" data-checkin-copy-prompt>Copiar prompt de check-in</button>
            <button type="button" class="btn mini fantasma" data-copy="${copyId(a.install)}">Copiar prompt de instalação (se ainda não instalou)</button>
          </div>
          <details class="prompt" style="margin-top:.3rem">
            <summary>Ver prompt completo que será colado na Conversa B da IA</summary>
            <pre id="checkin-prompt-preview">${esc(promptText)}</pre>
          </details>
        </li>

        <li class="setup-step">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">02</span><h4>Conferir a resposta gerada pela IA</h4></div>
          </div>
          <p class="setup-step-desc">Antes de salvar, o Auditor confere rapidamente se a resposta da Conversa B trouxe os 3 itens abaixo:</p>
          <div class="setup-verify-row">
            <span>Código do Manual: <strong>${esc(S.code || 'BAOBA-26')}</strong></span>
            <span aria-hidden="true">·</span>
            <span>IA usada e papéis da <strong>Mesa ${a.n}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Linha <strong>aprendizado:</strong> preenchida</span>
          </div>
          <p class="dica" style="margin:0"><strong>Sua IA já gravou o arquivo direto no repositório/pasta?</strong> Pule para o Passo 04 e clique em <em>Verificar check-in agora</em>. <strong>Ela só respondeu com o texto no chat (mais comum)?</strong> Copie a resposta dela e siga para o Passo 03.</p>
        </li>

        <li class="setup-step">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">03</span><h4>Colar a resposta da IA e clicar em Salvar</h4></div>
            <span class="setup-meta-line">Destino: <code class="setup-code">${esc(a.pasta)}/${esc(fileName)}</code></span>
          </div>
          <p class="setup-step-desc"><strong>Quando clicar em Salvar:</strong> somente depois de colar abaixo o texto Markdown que a IA respondeu no Passo 02. Ao clicar, o aplicativo grava o arquivo real diretamente no Company Brain (${esc(prov)}) e atualiza o telão na hora.</p>
          <div class="campo" style="margin:0">
            <label for="checkin-texto">Cole aqui a resposta gerada pela IA na Conversa B</label>
            <textarea id="checkin-texto" rows="7" placeholder="# Check-in Mesa ${a.n} · ${esc(a.nome)}&#10;IA usada: ${esc(iaVal || a.ia)}&#10;Código do Manual: ${esc(S.code || 'BAOBA-26')}&#10;Papéis: Líder ..., Piloto ..., Guardião ..., Porta-voz ..., Auditor ...&#10;aprendizado: ...&#10;fonte: Manual_AfroConnect.md">${esc(textoVal)}</textarea>
          </div>
          <div class="linha-acoes">
            <button type="button" class="btn primario" data-act="save-checkin" ${S.storage && S.storage.connected ? '' : 'disabled'}>${isOk ? 'Atualizar check-in no Company Brain' : 'Salvar check-in no Company Brain'}</button>
            <span class="dica">${S.storage && S.storage.connected ? `Grava ${esc(fileName)} em ${esc(a.pasta)} e valida automaticamente.` : 'Aguardando o mediador conectar o Company Brain.'}</span>
          </div>
          <details class="prompt" style="margin-top:.3rem">
            <summary>Prefere salvar o arquivo manualmente fora do app (${esc(prov)})?</summary>
            <div class="checkin-manual-tip">${esc(a.checkinManualTip || '')}</div>
          </details>
        </li>

        <li class="setup-step ${isOk ? 'done' : ''}">
          <div class="setup-step-top">
            <div class="setup-step-title"><span class="setup-num num">04</span><h4>Confirmar o selo "Check-in encontrado"</h4></div>
            <button type="button" class="btn mini" data-act="mscan">Verificar check-in agora</button>
          </div>
          <p class="setup-step-desc">${isOk
            ? `Tudo certo! O arquivo "${esc(foundItem.file || fileName)}" já está visível no Company Brain e no telão do mediador.`
            : `Assim que você clicar em "Salvar check-in no Company Brain" no Passo 03 (ou salvar o arquivo manualmente em ${esc(a.pasta)}), clique em "Verificar check-in agora" para confirmar a leitura.`}</p>
        </li>
      </ol>
    </section>`;
  }

  function mesaFontesBox(a) {
    const fontes = a.fontes || [];
    if (!fontes.length) return '';
    return `<div class="fontes">
      <div class="fontes-head">
        <div>
          <strong>Fontes do Company Brain para esta rodada</strong>
          <div class="small muted">Arquivos de rodadas anteriores que alimentam o Skill da sua mesa.</div>
        </div>
        <button type="button" class="btn mini escuro" data-act="ctx">Copiar contexto para a IA</button>
      </div>
      <ul class="checks">${fontes.map(f => `<li class="${f.ok ? 'ok' : ''}"><span>${esc(f.nome)}</span><span class="selo ${f.ok ? 'ok' : ''}">${f.ok ? 'disponível' : 'aguardando'}</span></li>`).join('')}</ul>
    </div>`;
  }

  function mesaDecisionCard(a, ins) {
    const dec = ins && ins.decisao;
    if (!dec || !dec.pergunta) return '';
    const key = stageAreaKey(a);
    const saved = a.decisao || null;
    const draft = decisaoDraft[key] || {};
    const editing = !!draft.editing || !saved;

    if (saved && !editing) {
      return `<div class="decisao-time feita">
        <div class="decisao-top">
          <div>
            <div class="rot">Decisão do time registrada</div>
            <div class="perg">${esc(dec.pergunta)}</div>
          </div>
          <button type="button" class="btn mini fantasma" data-act="edit-decisao">Alterar decisão</button>
        </div>
        <div class="resp">${esc(saved.opcao || saved.texto)}</div>
        ${saved.porque ? `<p class="small muted" style="margin:.2rem 0 0"><strong>Por quê:</strong> ${esc(saved.porque)}</p>` : ''}
        <p class="dica" style="margin:.45rem 0 0">Esta decisão já foi gravada no Company Brain e preenchida automaticamente no Skill da Parte 2 abaixo.</p>
      </div>`;
    }

    const opcoes = Array.isArray(dec.opcoes) ? dec.opcoes : [];
    const curOpt = draft.opcao !== undefined ? draft.opcao : (saved ? saved.opcao : '');
    const curTxt = draft.texto !== undefined ? draft.texto : (saved ? saved.texto : '');
    const curPq = draft.porque !== undefined ? draft.porque : (saved ? saved.porque : '');

    return `<div class="decisao-time">
      <div class="rot">Decisão humana da mesa</div>
      <div class="perg">${esc(dec.pergunta)}</div>
      ${opcoes.length
        ? `<div class="opcoes">${opcoes.map(op => `<label class="opcao"><input type="radio" name="dec-opt" value="${esc(op)}" ${curOpt === op ? 'checked' : ''}><span>${esc(op)}</span></label>`).join('')}</div>`
        : `<div class="campo" style="margin-bottom:.7rem"><label for="dec-texto">Resposta decidida pelo time</label><textarea id="dec-texto" rows="3" placeholder="Escreva em 1 ou 2 frases o que a mesa decidiu após a coleta do Skill...">${esc(curTxt)}</textarea></div>`}
      <div class="campo" style="margin-bottom:.75rem">
        <label for="dec-porque">Motivo ou critério da decisão <span class="muted" style="font-weight:400">(opcional · 1 frase)</span></label>
        <input id="dec-porque" value="${esc(curPq)}" placeholder="Ex.: Priorizamos margem >= 30% e prazo real sem queimar caixa...">
      </div>
      <div class="linha-acoes">
        <button type="button" class="btn primario" data-act="save-decisao">${saved ? 'Atualizar decisão do time' : 'Registrar decisão do time'}</button>
        ${saved ? '<button type="button" class="btn mini fantasma" data-act="cancel-decisao">Cancelar</button>' : '<span class="dica">Ao registrar, a decisão entra automaticamente no Prompt da Parte 2.</span>'}
      </div>
    </div>`;
  }

  function mesaPlanBBox(a, ins, ck) {
    const prov = providerLabel(S.storage && S.storage.provider);
    const key = stageAreaKey(a);
    const last = planBState.last[key] || null;
    const targets = (ins && Array.isArray(ins.salvar) && ins.salvar.length) ? ins.salvar : (ck || []);
    const draft = planBDraft[a.key] || {};
    const hasAi = !!S.llm;

    if (!S.game.planB) {
      return `<section class="planb-card disabled" id="planb-panel" aria-label="Plano B de armazenamento">
        <div class="planb-head">
          <div>
            <h4>Plano B · Armazenamento pelo aplicativo</h4>
            <p class="small muted" style="margin:.2rem 0 0">O mediador desligou o Plano B neste momento. Salve os arquivos direto em <strong>${esc(a.pasta)}</strong> (${esc(prov)}) ou peça ao mediador para ativar o Plano B.</p>
          </div>
        </div>
      </section>`;
    }

    return `<section class="planb-card" id="planb-panel" aria-label="Plano B com IA do aplicativo">
      <div class="planb-head">
        <div>
          <div class="planb-kicker">Plano B · Second Brain (${esc(prov)})</div>
          <h4>A IA da mesa não salvou direto no repositório? Cole aqui que a IA do app organiza e salva</h4>
          <p class="small muted" style="margin:.25rem 0 0">Cole o texto gerado pela conversa da sua IA. A IA deste aplicativo analisa o objetivo da etapa, separa os arquivos esperados no formato correto (incluindo blocos <code>registro</code>) e grava direto em <strong>${esc(a.pasta)}</strong>.</p>
        </div>
      </div>

      ${targets.length ? `<div class="planb-targets" aria-label="Arquivos esperados nesta etapa">
        <span class="small muted" style="font-weight:650">Destino esperado nesta etapa:</span>
        ${targets.map(t => {
          const found = (ck || []).some(c => c.nome === t.nome && c.ok);
          return `<span class="planb-target ${found ? 'ok' : ''}">${esc(t.nome)}${t.registro ? ' · registro' : ''}${found ? ' ✓' : ''}</span>`;
        }).join('')}
      </div>` : ''}

      <div class="campo" style="margin:.75rem 0 .65rem">
        <label for="pb-texto">Resposta gerada pela IA da mesa</label>
        <textarea id="pb-texto" rows="7" placeholder="Cole aqui a resposta completa gerada pelo Skill na IA da mesa (mesmo que tenha mais de um arquivo ou venha em texto corrido)...">${esc(draft.texto || '')}</textarea>
      </div>

      <div class="linha-acoes">
        <button type="button" class="btn primario" data-act="planB-ai" ${planBState.busy || !(S.storage && S.storage.connected) ? 'disabled' : ''}>${planBState.busy ? 'Organizando com IA e salvando…' : 'Organizar com IA e salvar no Second Brain'}</button>
        <button type="button" class="btn mini" data-act="planB" ${planBState.busy || !(S.storage && S.storage.connected) ? 'disabled' : ''}>Salvar texto direto (sem IA)</button>
        ${hasAi ? `<span class="dica">IA do app ativa (${esc(S.llm)}).</span>` : '<span class="dica">Use "Salvar texto direto" se a IA do servidor estiver indisponível.</span>'}
      </div>

      <details class="prompt" style="margin-top:.65rem">
        <summary>Opções manuais (definir nome do arquivo para salvamento direto)</summary>
        <div style="padding:.75rem 1rem">
          <div class="campo" style="margin:0">
            <label for="pb-nome">Nome do arquivo (opcional: só usado em "Salvar texto direto")</label>
            <input id="pb-nome" value="${esc(draft.nome || '')}" placeholder="${esc((targets[0] && targets[0].nome) || 'Arquivo.md')}">
          </div>
          <p class="dica" style="margin:.4rem 0 0">Se deixar em branco no salvamento direto, o app divide automaticamente blocos com <code>### ARQUIVO: Nome.md</code> ou escolhe o arquivo principal da etapa.</p>
        </div>
      </details>

      ${last ? `<div class="planb-result ${last.ok ? 'ok' : 'err'}" role="status">
        ${last.ok
          ? `<strong>${last.mode === 'ai' ? 'Organizado pela IA e salvo no Second Brain' : 'Salvo no Second Brain'}</strong>
             <p class="small" style="margin:.2rem 0 .35rem">${esc(last.resumo || '')}</p>
             <ul class="planb-saved-list">${(last.saved || []).map(f => `<li><code>${esc(f.path)}</code></li>`).join('')}</ul>`
          : `<strong>Não foi possível salvar:</strong> <span class="small">${esc(last.error || 'Erro desconhecido')}</span>`}
      </div>` : ''}
    </section>`;
  }

  function promptCardHtml(p, decObj, { open = false, index = 0 } = {}) {
    const resolved = resolvePromptText(p, decObj);
    const hasPlaceholder = /\{\{DECISAO\}\}/.test(String(p.texto || ''));
    const filled = hasPlaceholder && !!decObj;
    const badge = hasPlaceholder
      ? (filled ? '<span class="selo ok">decisão preenchida</span>' : '<span class="selo">registre a decisão acima</span>')
      : '';
    return `<details class="prompt" ${open ? 'open' : ''}><summary><span>${esc(p.label)} ${badge}</span><button type="button" class="btn mini" data-copy="${copyId(resolved)}">Copiar prompt</button></summary><pre>${esc(resolved)}</pre></details>`;
  }

  function mesaMain(a) {
    const st = S.stage;
    const ia = S.mesas[a.key] && S.mesas[a.key].agente ? `<div class="painel agente-banner">${agenteSelo()} <strong>Esta mesa está sendo jogada por um agente de IA.</strong> Ele segue as mesmas orientações abaixo, decide e salva os artefatos com dados sintéticos. Se o time chegar, peça ao mediador para devolver a mesa às pessoas.${agenteFeed(a.key, 4, false)}</div>` : '';
    return ia + mesaMainCorpo(a, st);
  }
  function mesaMainCorpo(a, st) {
    if (!st && S.game.status !== 'ended') {
      return `<div class="etapa-cabeca"><div class="rotulo">Preparação da mesa · Aguardando o mediador dar play</div><h2>Configure a IA antes da primeira rodada</h2></div>
        <div class="painel setup-missao">
          <div class="setup-meta-line">Mesa ${a.n} · ${esc(a.nome)} · Pasta ${esc(a.pasta)}</div>
          <p style="margin:.35rem 0 0;font-size:1.03rem"><strong>Missão:</strong> ${esc(a.missao)}</p>
        </div>
        ${mesaIAPainel(a)}
        ${mesaSetupGuide(a, { alwaysOpen: true })}`;
    }
    const ins = a.instr || { passos: [], prompts: [], salvar: [] };
    const ck = (S.checks && S.checks[a.key]) || [];
    if (S.game.status === 'ended') return cockpit({ mesa: a.key });
    if (st && st.id === 'cockpit') {
      return `${cockpit({ mesa: a.key })}
        ${ins.prompts && ins.prompts.length ? `<div class="painel" style="margin-top:1.2rem">
          <h3>Skill de Fechamento · Registrar aprendizados no Second Brain</h3>
          <ol class="passos">${(ins.passos || []).map(p => `<li>${esc(p)}</li>`).join('')}</ol>
          ${ins.prompts.map((p, i) => promptCardHtml(p, a.decisao, { open: i === 0, index: i })).join('')}
          ${mesaPlanBBox(a, ins, ck)}
        </div>` : ''}`;
    }

    const cartasEtapa = (a.cartas || []).filter(c => (st.cartas || []).includes(c.id));
    const cartasAntigas = (a.cartas || []).filter(c => !(st.cartas || []).includes(c.id));
    const isProva1 = st.id === 'prova1';
    if (isProva1) {
      return `<div class="etapa-cabeca"><div class="rotulo">${esc(st.rodada)}, ${esc(st.fase)}</div><h2>${esc(st.titulo)}</h2></div>
        ${mesaProva1Lab(a)}
        ${mesaCheckinLab(a)}
        <div class="painel">${mesaPlanBBox(a, ins, ck)}</div>
        ${mesaIAPainel(a)}
        ${mesaSetupGuide(a, { defaultOpen: false })}
        <div class="conceito" style="margin-top:1rem"><h3>Aprendizado da etapa: ${esc(st.conceito.nome)}</h3><p>${esc(st.conceito.texto)}</p><p class="pergunta">Para apresentar: ${esc(st.conceito.pergunta)}</p></div>`;
    }

    const skillColeta = (ins.prompts || []).filter(p => !p.decisao);
    const skillEntrega = (ins.prompts || []).filter(p => !!p.decisao);
    const hasDecision = !!(ins.decisao && ins.decisao.pergunta);

    const isAbertura = st.id === 'abertura';
    const noticiasEtapa = ((S.noticias && S.noticias.itens) || []).filter(n => n.stageId === st.id);
    const entender = `
      ${isAbertura ? `<div class="painel setup-missao"><div class="setup-meta-line">Missão da Mesa ${a.n} · ${esc(a.nome)}</div><p style="margin:.25rem 0 0">${esc(a.missao)}</p></div>${mesaIAPainel(a)}${mesaSetupGuide(a, { defaultOpen: true })}` : ''}
      ${cartasEtapa.length || (a.fontes && a.fontes.length) ? `<div class="painel"><h3>Carta e fontes da etapa</h3>
        ${cartasEtapa.map(c => `<article class="carta nova"><div class="cab"><h3>Carta ${c.id}: ${esc(c.titulo)}</h3><span class="letra" aria-hidden="true">${c.id}</span></div>${c.fala ? `<p class="muted">${esc(c.fala)}</p>` : ''}<p>${esc(c.texto)}</p></article>`).join('')}
        ${mesaFontesBox(a)}</div>` : ''}
      ${noticiasEtapa.length ? `<div class="painel wiz-noticias"><h3>Notícias do mercado</h3><p class="small muted">Notícias simuladas. Algumas mudam a leitura dos números, outras só fazem barulho. Citem o código (NOT) quando usarem uma delas.</p>${noticiasEtapa.map(n => noticiaCard(n)).join('')}</div>` : ''}
      ${cartasAntigas.length ? `<details class="prompt"><summary>Cartas anteriores (${cartasAntigas.length})</summary><pre>${cartasAntigas.map(c => `Carta ${c.id}: ${c.titulo}\n${c.texto}`).map(esc).join('\n\n')}</pre></details>` : ''}
      <div class="conceito"><h3>Aprendizado da etapa: ${esc(st.conceito.nome)}</h3><p>${esc(st.conceito.texto)}</p></div>`;
    const decidir = `<div class="painel">
        <h3>${skillEntrega.length ? 'Rodar o Skill na IA (Parte 1: coleta e análise)' : 'Rodar o Skill na IA da mesa'}</h3>
        ${ins.passos && ins.passos.length ? `<ol class="passos">${ins.passos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
        ${skillColeta.map((p, i) => promptCardHtml(p, a.decisao, { open: false, index: i })).join('')}
        ${st.id === 'pitch' ? '<p class="dica" style="margin-top:.6rem">Os arquivos da mesa estão na coluna ao lado, prontos para abrir durante o pitch.</p>' : ''}
      </div>
      ${hasDecision ? `<div class="painel"><h3>Decisão do time</h3><p class="small muted">A IA organiza e recomenda; a mesa escolhe e a liderança registra.</p>${mesaDecisionCard(a, ins)}</div>` : ''}`;
    const registrar = `<div class="painel">
        <h3>${skillEntrega.length ? 'Gerar os arquivos (Parte 2) e salvar no Company Brain' : 'Salvar as entregas no Company Brain'}</h3>
        ${skillEntrega.map((p, i) => promptCardHtml(p, a.decisao, { open: false, index: i })).join('')}
        <div style="margin:.75rem 0 .9rem"><div class="small muted" style="font-weight:650;margin-bottom:.35rem">Entregas desta etapa em ${esc(a.pasta)}:</div>${checksHtml(ck)}</div>
        ${S.brain && S.brain.syncParada ? '<div class="aviso small" role="status">A leitura do Company Brain está pausada. O que vocês salvaram continua lá e aparece aqui quando o mediador renovar o acesso.</div>' : ''}
        ${mesaPlanBBox(a, ins, ck)}
      </div>
      ${S.mesa && S.mesa.eu && (S.mesa.inbox || []).some(d => d.status === 'aguarda_piloto' && d.pid === S.mesa.eu.id) ? '' : mesaInboxPainel(a)}`;
    const okEntregas = ck.filter(c => c.ok).length;
    const inboxPend = ((S.mesa.inbox) || []).filter(d => d.status === 'rascunho' || d.status === 'aprovado').length;
    const wkey = stageAreaKey(a);
    const concluir = `<div class="painel wiz-concluir">
        <h3>Antes de concluir</h3>
        <ul class="wiz-check">
          ${hasDecision ? `<li class="${a.decisao ? 'ok' : 'pend'}">${a.decisao ? `Decisão registrada: ${esc(a.decisao.opcao || a.decisao.texto)}${a.decisao.foraDoPrazo ? ' (fora do prazo)' : ''}` : 'Decisão ainda não registrada'}${a.decisao ? '' : ' <button type="button" class="btn mini" data-act="wiz-ir" data-v="1">Ir para Decidir</button>'}</li>` : ''}
          ${ck.length ? `<li class="${okEntregas === ck.length ? 'ok' : 'pend'}">${okEntregas} de ${ck.length} entregas no Company Brain${okEntregas === ck.length ? '' : ' <button type="button" class="btn mini" data-act="wiz-ir" data-v="2">Ir para Registrar</button>'}</li>` : ''}
          ${inboxPend ? `<li class="pend">${inboxPend} rascunho(s) na Inbox esperando revisão</li>` : ''}
        </ul>
        <p class="pergunta">Para apresentar: ${esc(st.conceito.pergunta)}</p>
        ${wizConcluido[wkey] ? '<div class="ck-aviso verde">Etapa concluída pela mesa. Aguardem o mediador avançar; enquanto isso, preparem a fala do Porta-voz.</div>' : ''}
      </div>`;
    const passosWiz = [
      { nome: 'Entender', html: entender, feito: true },
      { nome: 'Decidir', html: decidir, feito: !hasDecision || !!a.decisao },
      { nome: 'Registrar', html: registrar, feito: ck.length > 0 && okEntregas === ck.length },
      { nome: 'Concluir', html: concluir, feito: !!wizConcluido[wkey] },
    ];
    const atual = Math.min(3, Math.max(0, wizPasso[wkey] || 0));
    return `<div class="etapa-cabeca"><div class="rotulo">${esc(st.rodada)}, ${esc(st.fase)}</div><h2>${esc(st.titulo)}</h2></div>
      <nav class="wiz-passos" aria-label="Passos da etapa">${passosWiz.map((p, k) => `<button type="button" data-act="wiz-ir" data-v="${k}" class="${k === atual ? 'atual' : ''} ${p.feito && k !== atual && k < 3 ? 'feito' : ''}" ${k === atual ? 'aria-current="step"' : ''}><span class="wiz-n">${p.feito && k !== atual && k < 3 ? '✓' : k + 1}</span><span class="wiz-nome">${p.nome}</span></button>`).join('')}</nav>
      <div class="wiz-corpo" id="wiz-corpo">${passosWiz[atual].html}</div>
      <div class="wiz-nav">${atual > 0 ? '<button type="button" class="btn fantasma grande" data-act="wiz-voltar">Voltar</button>' : '<span></span>'}${atual < 3 ? `<button type="button" class="btn primario grande" data-act="wiz-proximo">Próximo: ${passosWiz[atual + 1].nome}</button>` : `<button type="button" class="btn primario grande" data-act="wiz-concluir" ${wizConcluido[wkey] ? 'disabled' : ''}>${wizConcluido[wkey] ? 'Etapa concluída' : 'Concluir etapa'}</button>`}</div>`;
  }

  // Passo atual do assistente da mesa por etapa (Entender, Decidir, Registrar, Concluir).
  const wizPasso = {}; const wizConcluido = {};
  function usaAssistente() { const st = S && S.stage; return !!(st && S.game.status !== 'ended' && st.id !== 'prova1' && st.id !== 'cockpit'); }
  const TIPO_NOTICIA = { contexto: 'Contexto', ruido: 'Ruído', regra: 'Regra do jogo' };
  function noticiaCard(n, extra = '') {
    return `<article class="noticia tipo-${esc(n.tipo)}"><div class="noticia-topo"><span class="noticia-selo">Notícia simulada</span><span class="noticia-cod">${esc(n.id)}</span></div><h4>${esc(n.titulo)}</h4><p>${esc(n.texto)}</p>${extra}</article>`;
  }
  // Popup na mesa: aparece quando sai uma notícia nova e fecha sozinho em 30 s.
  const noticiasVistas = new Set(); let popupTimer = null;
  function popupNoticia() {
    if (!S || S.role !== 'mesa' || !S.mesa || !S.mesa.eu) return;
    const itens = (S.noticias && S.noticias.itens) || [];
    const code = codeStore.get();
    const chaveVista = id => `cb_not_${code}_${id}`;
    let jaVista = id => { if (noticiasVistas.has(id)) return true; try { return !!sessionStorage.getItem(chaveVista(id)); } catch { return false; } };
    const nova = itens.filter(n => S.stage && n.stageId === S.stage.id && !jaVista(n.id) && Date.now() + (S.now - receivedAt) - n.at < 5 * 60000).pop();
    if (!nova || document.getElementById('not-popup')) return;
    noticiasVistas.add(nova.id); try { sessionStorage.setItem(chaveVista(nova.id), '1'); } catch { /* sem armazenamento */ }
    const ms = (S.noticias && S.noticias.popupMs) || 30000;
    const el = document.createElement('div'); el.id = 'not-popup'; el.className = 'not-popup'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-live', 'assertive'); el.setAttribute('aria-label', 'Notícia do mercado');
    el.innerHTML = `${noticiaCard(nova, `<div class="not-acoes"><button type="button" class="btn mini" data-act="not-fechar">Fechar</button><button type="button" class="btn mini primario" data-act="not-ler" data-v="${esc(nova.id)}">Ler no Entender</button></div><div class="not-barra" style="animation-duration:${ms}ms"></div>`)}`;
    document.body.appendChild(el);
    clearTimeout(popupTimer); popupTimer = setTimeout(() => { const x = document.getElementById('not-popup'); if (x) x.remove(); }, ms);
  }

  function mesaLado(a) {

    const st = S.stage;
    const ck = S.checks && S.checks[a.key];
    const meus = S.files.filter(f => f.area === a.key && f.kind !== 'kit');
    const outras = AREAS.filter(k => k !== a.key && S.mesas[k].active).map(k => { const c = (S.checks && S.checks[k]) || []; const ok = c.filter(x => x.ok).length; return `<div class="m" style="--c:${COR[k]}"><strong>${esc(S.areas[k].nome)}</strong>${S.mesas[k].agente ? ' <span class="small muted">· agente IA</span>' : ''}<br><span class="small">${c.length ? `${ok} de ${c.length} entregas` : 'sem entregas'}${(S.decididas || {})[k] ? ' · decidiu' : ''}</span></div>`; }).join('');
    const code = codeStore.get();
    return `${iaNoMain ? '' : mesaIAPainel(a)}<div class="painel"><h3>Entregas no Second Brain</h3>
        <p class="small">Pasta da mesa: <strong>${esc(a.pasta)}</strong>. Peça à IA para salvar lá ou cole a resposta no <strong>Plano B</strong> no final da etapa.</p>
        ${st && st.id !== 'cockpit' ? checksHtml(ck) : '<p class="small muted">Nada pendente.</p>'}
        ${S.game.planB && st ? `<div style="margin-top:.65rem"><button type="button" class="btn mini primario" data-act="scroll-planb">Abrir Plano B (IA do app)</button></div>` : ''}
        ${(S.parseErrors || []).length ? `<div class="aviso small">${S.parseErrors.slice(0, 4).map(e => `${esc(e.file.split('/').pop())}: ${esc(e.erro)}`).join('<br>')}</div>` : ''}
      </div>
      <div class="painel"><h3>Recuperar do Company Brain</h3>
        <p class="small muted">Se a IA não lê a pasta pelo conector, copie o contexto e cole na conversa. É o que um RAG faria sozinho.</p>
        <div class="linha-acoes"><button class="btn mini escuro" data-act="ctx">Copiar contexto</button><button class="btn mini" data-act="mscan">Atualizar leitura</button></div>
        <p class="dica" style="margin-top:.4rem">${S.brain.lastScan ? `Lido às ${hora(S.brain.lastScan)}` : ''}</p>
      </div>
      ${outras ? `<div class="painel"><h3>Outras mesas nesta etapa</h3><div class="outras">${outras}</div></div>` : ''}
      <div class="painel"><h3>Arquivos da mesa</h3>${filesList(meus, code)}
        <details class="prompt"><summary>Conhecimento e kit da mesa</summary><div style="padding:0 1rem 1rem">${filesList(S.files.filter(f => f.area === 'conhecimento' || (f.area === a.key && f.kind === 'kit')), code)}</div></details>
      </div>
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
    setShell('telao', `<div class="telao"><div class="cabeca"><div><div id="t-sala" class="muted" style="color:#BDB5DE"></div><div class="etapa-grande" id="t-etapa">Company Brain</div></div><div class="telao-direita"><div class="relogio" data-relogio>--:--</div><div class="telao-assinatura"><span>Company Brain · uma experiência</span><img src="${logoBiti9(true)}" alt="BITi9" width="54" height="26"></div></div></div><div id="t-meio"></div><div id="t-pe"></div><div id="t-noticia" aria-live="polite"></div></div>`);
    if (!S) return;
    const st = S.stage;
    patch('t-sala', `${esc(S.room.name)}${st ? ` · ${esc(st.rodada)}, ${esc(st.fase)}` : ''}`);
    patch('t-etapa', st ? esc(st.titulo) : S.game.status === 'ended' ? 'Cockpit executivo' : 'Company Brain');
    { const ult = ((S.noticias && S.noticias.itens) || []).slice(-1)[0]; const recente = ult && st && ult.stageId === st.id && (S.now - ult.at) < 180000;
      patch('t-noticia', recente ? `<div class="telao-noticia tipo-${esc(ult.tipo)}"><span class="noticia-selo">Notícia simulada · ${esc(ult.id)}</span><strong>${esc(ult.titulo)}</strong><span>${esc(ult.texto)}</span></div>` : ''); }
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
      meio = `<div class="meio"><div class="conceito"><h3>${esc(st.conceito.nome)}</h3>${st.extra && st.extra.geral ? `<p class="pergunta" style="border:0;padding-top:0;margin-top:0;color:#fff">${esc(st.extra.geral)}</p>` : ''}<p>${esc(st.conceito.texto)}</p><p class="pergunta">${esc(st.conceito.pergunta)}</p>${cartas.map(c => `<p class="pergunta">Carta ${c.id}: ${esc(c.fala)}</p>`).join('')}${st.rodada && /^R\d/.test(st.rodada) ? '<p class="small" style="color:#CFC8EA;margin-top:.6rem">Cada mesa recebeu a própria carta e trabalha sozinha. O que for salvo agora vira fonte da próxima rodada.</p>' : ''}</div>
        <div class="colunas-mesa">${AREAS.filter(k => S.mesas[k].active).map(k => { const c = (S.checks && S.checks[k]) || []; return `<div class="cm ${S.mesas[k].agente ? 'ia' : ''}" style="--c:${COR[k]}"><h3>${esc(S.areas[k].nome)}</h3>${S.mesas[k].agente ? `${agenteSelo()}${agenteFeed(k, 3, true)}` : `<div class="estado">${S.mesas[k].online} aparelho(s)</div>${S.mesas[k].synthetic ? '<span class="selo synth-selo" style="margin-top:.3rem">Dados sintéticos</span>' : ''}`}<div style="display:grid;gap:.3rem;margin-top:.5rem">${(S.decididas || {})[k] !== undefined ? `<span class="selo ${(S.decididas || {})[k] ? 'ok' : ''}">${(S.decididas || {})[k] ? 'Decisão registrada' : 'Decidindo'}</span>` : ''}${c.map(x => `<span class="selo ${x.ok ? 'ok' : ''}">${esc(x.nome.replace(/\.md$/, ''))}</span>`).join('') || '<span class="estado">sem entregas</span>'}</div></div>`; }).join('')}</div></div>`;
    }
    patch('t-meio', meio);
    if (S.game.telaoGrafo && document.getElementById('t-grafo')) CompanyBrainGraph.mount(document.getElementById('t-grafo'), S);
    patch('t-pe', S.game.stageIndex >= 0 ? `<div style="background:var(--branco);border-radius:var(--r-l);padding:1rem 1.2rem;color:var(--tinta)">${trilha(true)}</div>` : '');
  }

  // ======================= COCKPIT =======================
  function kpi(l, v, b, cls, prog) {
    const tracos = prog && window.Biti9Charts ? Biti9Charts.tracinhos(prog.fracao, { classe: prog.classe, aria: prog.aria }) : '';
    return `<div class="kpi ${cls || ''}"><div class="l">${l}</div><div class="v">${v}</div>${tracos}${b ? `<div class="b">${b}</div>` : ''}</div>`;
  }
  const pct1 = v => `${(v * 100).toFixed(1).replace('.', ',')}%`;
  // Margem prevista por pedido: barras com trilho; PED-001 (pedido âncora) em destaque e abaixo do mínimo em vermelho.
  function barChart(orders) {
    const data = orders.filter(o => o.margem !== null && o.margem !== undefined);
    if (!data.length) return '<p class="muted">O gráfico aparece quando houver receita e custo previstos.</p>';
    const top = Math.max(0.5, Math.ceil(Math.max(...data.map(o => o.margem)) * 10) / 10);
    return Biti9Charts.barras({
      itens: data.map(o => ({ rotulo: o.pedido, valor: Math.max(0, o.margem), destaque: o.pedido === 'PED-001', alerta: o.margem < 0.3, dica: `${o.pedido} · ${pct1(o.margem)}` })),
      max: top, ticks: [0, Math.round(top * 50) / 100, top],
      ref: { valor: 0.3, rotulo: 'mínimo 30%' }, formato: pct1, formatoEixo: v => `${Math.round(v * 100)}%`, aria: 'Margem prevista por pedido',
    });
  }
  // Margem do PED-001 a cada foto: linha com área, uma marca por etapa e o valor de agora em destaque.
  function lineChart(snaps, atual) {
    const nomeEtapa = id => { const st = (S.stages || []).find(x => x.id === id); return st ? st.rodada : 'Início'; };
    const pontos = snaps.map(sn => ({ rotulo: nomeEtapa(sn.stage), valor: sn.kpis ? sn.kpis.margemAncora : null })).filter(p => p.valor !== null && p.valor !== undefined);
    if (atual !== null && atual !== undefined) pontos.push({ rotulo: 'Agora', valor: atual });
    const unicos = pontos.filter((p, i) => i === pontos.length - 1 || !(pontos[i + 1].rotulo === p.rotulo));
    return Biti9Charts.linha({
      pontos: unicos, min: 0.15, max: 0.45, ticks: [0.15, 0.3, 0.45], ref: { valor: 0.3, rotulo: 'mínimo 30%' },
      formato: v => `${(v * 100).toFixed(2).replace('.', ',')}%`, formatoEixo: v => `${Math.round(v * 100)}%`, aria: 'Margem do PED-001 a cada foto',
      vazio: '<p class="muted">A evolução da margem do PED-001 aparece depois de duas fotos com o pedido calculado.</p>',
    });
  }
  function stageOfLearning(l) {
    const n = l.name || ''; if (/check[\s_-]?in/i.test(n)) return 'prova1'; if (/pitch/i.test(n)) return 'pitch';
    return ({ 1: 'r1', 2: 'r2a', 3: 'r2b', 4: 'r3' })[Math.floor(l.rank)] || 'r1';
  }

  function cockpit(opts) {
    const k = S.kpis || {}; const allSnaps = S.snapshots || []; const orders = S.orders || [];
    const ai = S.ai || {};
    const infSet = new Set(k.inferredFields || ai.inferredFields || []);
    const sub = (base, field) => {
      const parts = [];
      if (base) parts.push(base);
      if (field && infSet.has(field)) parts.push('inferido por IA');
      return parts.join(' · ');
    };
    const sig = x => { const q = x.kpis || {}; return [q.pipeline, q.carteira, q.receitaRealizada, q.resultado, q.caixa, q.margemAncora, x.arquivos].join('|'); };
    const snaps = allSnaps.filter((x, i) => i === 0 || sig(x) !== sig(allSnaps[i - 1]));
    const first = snaps[0] && snaps[0].kpis; const o = owner.get();
    const destaque = k.resultado !== null && k.resultado !== undefined ? kpi('Resultado realizado', val(k.resultado, brl), sub(`margem ${pct(k.margemRealizada) || 'sem dados'} · receita menos custo real`, 'resultado'), 'destaque')
      : kpi('Carteira aprovada', val(k.carteira, brl), sub(`${k.carteiraN || 0} pedido(s) aceitos e aprovados`, 'carteira'), 'destaque');
    const areasPerf = AREAS.filter(a => S.mesas[a].active).map(a => {
      const all = Object.values(S.allChecks || {}).flatMap(x => x[a] || []); const ok = all.filter(x => x.ok).length;
      const fs = S.files.filter(f => f.area === a && !['kit', 'carta'].includes(f.kind)).length; const ls = (S.learnings || []).filter(l => l.area === a).length;
      return `<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COR[a]};margin-right:.4rem"></span>${esc(S.areas[a].nome)}${S.mesas[a].agente ? ' <span class="small muted">· agente IA</span>' : ''}</td><td class="n">${fs}</td><td class="n">${ok} de ${all.length}</td><td class="n">${ls}</td></tr>`; }).join('');
    const alerts = orders.filter(x => x.alertas.length);
    const generalAlerts = Array.isArray(ai.alerts) ? ai.alerts : [];
    const alertsSub = alerts.length
      ? `${alerts.map(x => x.pedido).join(', ')}${generalAlerts.length ? ` + ${generalAlerts.length} geral(is)` : ''}`
      : (generalAlerts.length ? `${generalAlerts.length} alerta(s) inferido(s) do repositório` : 'nenhum pedido com alerta');
    const learnBlocks = S.stages.filter(st => st.id !== 'abertura').map(st => {
      const vozes = (S.learnings || []).filter(l => stageOfLearning(l) === st.id);
      return `<div class="aprendizado"><div class="etq">${esc(st.conceito.nome)}<div class="small muted" style="font-stretch:100%;font-weight:500">${esc(st.titulo)}</div></div><div><p class="small">${esc(st.conceito.texto)}</p>${vozes.map(v => `<p class="voz" style="--c:${COR[v.area]}"><strong>${esc(areaNome(S, v.area))}:</strong> ${esc(v.text)}</p>`).join('')}</div></div>`;
    }).join('');
    const respostaDe = d => [d.opcao, d.texto && d.texto !== d.opcao ? d.texto : ''].filter(Boolean).join(' · ') + (d.porque ? ` (por quê: ${d.porque})` : '');
    const decBlocks = S.stages.map(st => {
      const ds = (S.decisoesMesas || []).filter(d => d.stage === st.id);
      if (!ds.length) return '';
      const mesma = ds.every(x => x.pergunta === ds[0].pergunta);
      return `<div class="aprendizado"><div class="etq">${esc(st.titulo)}<div class="small muted" style="font-stretch:100%;font-weight:500">${esc(mesma && ds[0].pergunta ? ds[0].pergunta : 'Pergunta de cada mesa')}</div></div><div>${ds.map(d => `<p class="voz" style="--c:${COR[d.area]}"><strong>${esc(areaNome(S, d.area))}${d.agente ? ' (agente IA)' : ''}:</strong> ${esc(respostaDe(d))}${mesma ? '' : ` <span class="small muted">(${esc(d.pergunta)})</span>`}</p>`).join('')}</div></div>`;
    }).join('');
    const sugest = (S.perguntas || []).map(p => `<button class="btn mini fantasma" data-ragq="${esc(p)}">${esc(p)}</button>`).join('');
    const r = rag.res;
    const aiRunning = ai.status === 'running';
    // Aviso operacional: só no cockpit do mediador (telão e mesas mostram apenas os números).
    const avisoBrain = opts.owner && S.brain && (S.brain.vazia || S.brain.restaurada) ? `<div class="aviso" role="status" style="margin-bottom:1rem">${S.brain.vazia ? 'A pasta do Company Brain voltou vazia neste servidor (reinício ou outra instância). Os números abaixo são os últimos lidos e continuam valendo.' : 'Partida restaurada: os números abaixo vêm da última foto salva.'}${true ? ((S.storage && S.storage.provider) === 'local' ? ' A pasta local não sobrevive ao reinício deste servidor; para eventos, use Google Drive, OneDrive ou GitHub, que guardam os arquivos fora do servidor.' : ' Para voltar a ler os arquivos, reconecte a pasta na aba Preparação.') : ''}</div>` : '';
    const blocoFinal = `      <div class="painel"><h3>Pergunte ao Company Brain</h3>
        <p class="small muted">RAG com IA Gemini respondendo em tempo real com base nos arquivos que as mesas publicaram.</p>
        <div class="passos-rag"><div><strong>1. Indexar</strong>os documentos viram trechos</div><div><strong>2. Recuperar</strong>buscamos os trechos mais parecidos com a pergunta</div><div><strong>3. Aumentar</strong>os trechos entram no prompt</div><div><strong>4. Gerar</strong>a IA Gemini responde citando as fontes</div></div>
        <form id="rag-form" class="linha-acoes" style="margin-bottom:.6rem"><input id="rag-q" style="flex:1;min-width:240px;border:1.5px solid var(--linha);border-radius:999px;padding:.6rem 1rem" placeholder="${esc(ehCenarioS(S) ? `Ex.: ${(S.perguntas || [])[0] || 'O que decidimos e por quê?'}` : 'Ex.: Por que a margem do PED-001 caiu?')}" value="${esc(rag.q)}" ${rag.busy ? 'disabled' : ''}><button class="btn primario" type="submit" ${rag.busy ? 'disabled' : ''}>${rag.busy ? 'Consultando Gemini…' : 'Perguntar'}</button></form>
        <div class="linha-acoes" style="margin-bottom:.8rem">${sugest}</div>
        ${(rag.hist || []).length && !rag.busy ? `<p class="small muted" style="margin:-.3rem 0 .7rem">A próxima pergunta continua a conversa (${rag.hist.length} pergunta(s) anteriores). <button type="button" class="btn mini fantasma" data-act="rag-nova">Começar nova conversa</button></p>` : ''}
        ${rag.busy ? '<div class="rag-loading" role="status" style="margin-bottom:.8rem"><span class="rag-spinner" aria-hidden="true"></span><span>Buscando evidências no Company Brain e gerando resposta com Gemini…</span></div>' : ''}
        ${r ? `<p class="small muted">${r.docs} documento(s) indexados em ${r.chunks} trecho(s). Recuperados ${r.hits.length}.${r.dossie ? ` A IA também leu o dossiê completo da partida (${Math.round(r.dossie / 1000)} mil caracteres: indicadores, ${ehCenarioS(S) ? 'registros' : 'pedidos'}, decisões, linha do tempo e documentos).` : ''}</p>
          ${r.answer ? `<article class="rag-answer" style="margin-bottom:.85rem" aria-label="Resposta da IA Gemini"><div class="rag-answer-head"><div><strong>Resposta do Company Brain</strong><span class="rag-answer-model">${esc(r.model || S.llm || 'Gemini')}</span></div><button type="button" class="btn mini fantasma" data-copy="${copyId(r.answer)}">Copiar resposta</button></div><div class="rag-answer-body">${formatRagAnswer(r.answer)}</div></article>` : ''}
          ${r.error ? `<div class="aviso">${esc(r.error)}</div>` : ''}
          ${r.hits.map(h => `<div class="rag-trecho"><div class="src">[${h.n}] ${esc(h.path)} · relevância ${String(h.score).replace('.', ',')}</div><div class="small">${esc(h.text)}</div></div>`).join('') || '<p class="muted">Nenhum trecho relevante. Tente outras palavras.</p>'}
          <details class="prompt"><summary>Prompt aumentado (para usar em outra IA)<button class="btn mini" data-copy="${copyId(r.prompt)}">Copiar</button></summary><pre>${esc(r.prompt)}</pre></details>` : ''}
      </div>
      ${decBlocks ? `<div class="painel"><h3>Decisões das mesas</h3><p class="small muted">O que cada time decidiu em cada etapa, registrado no jogo e no Company Brain.</p><div class="aprendizados">${decBlocks}</div></div>` : ''}
      <div class="painel"><h3>O que aprendemos sobre Company Brain</h3><div class="aprendizados">${learnBlocks}</div></div>
      <div class="grade-2" style="align-items:start">
        <div class="painel"><h3>Linha do tempo</h3>${timelineHtml()}</div>
        <div class="painel"><h3>Desafio de 7 dias</h3><table class="tabela"><tbody>${(S.desafio || []).map(([d, t]) => `<tr><td><strong>${esc(d)}</strong></td><td>${esc(t)}</td></tr>`).join('')}</tbody></table></div>
      </div>`;
    if (ehCenarioS(S)) {
      // No cenário, todas as mesas entram no desempenho (as sem pessoas jogam com agente ou dados sintéticos).
      const perfTodas = AREAS.map(a => {
        const all = Object.values(S.allChecks || {}).flatMap(x => x[a] || []); const ok = all.filter(x => x.ok).length;
        const fs = S.files.filter(f => f.area === a && !['kit', 'carta'].includes(f.kind)).length; const ls = (S.learnings || []).filter(l => l.area === a).length;
        const quem = S.mesas[a].active && S.mesas[a].agente ? ' <span class="small muted">· agente IA</span>' : (!S.mesas[a].active || S.mesas[a].synthetic) ? ' <span class="small muted">· dados sintéticos</span>' : '';
        return `<tr><td><span class="ponto" style="background:${COR[a]}"></span>${esc(S.areas[a].nome)}${quem}</td><td class="n">${fs}</td><td class="n">${ok} de ${all.length}</td><td class="n">${ls}</td></tr>`;
      }).join('');
      return cockpitCenario(opts, { avisoBrain, areasPerf: perfTodas, blocoFinal, aiRunning });
    }
    return `<div class="cockpit">${avisoBrain}
      <div class="cockpit-cabeca"><div><h2 style="font-size:clamp(1.6rem,3vw,2.3rem)">Cockpit executivo</h2><p class="muted" style="${opts.telao ? 'color:#CFC8EA' : ''}">${allSnaps.length} foto(s) do painel · ${S.brain.total} arquivo(s) no Company Brain${aiRunning ? ' · inferindo indicadores com Gemini…' : ai.updatedAt ? ` · IA atualizada às ${hora(ai.updatedAt)}` : ''}</p></div>
        ${opts.owner && o ? `<div class="linha-acoes"><button type="button" class="btn mini primario" data-act="infer" ${aiRunning ? 'disabled' : ''}>${aiRunning ? 'Inferindo com IA…' : 'Inferir com IA'}</button><a class="btn mini" href="/api/rooms/${S.room.id}/relatorio.csv?k=${o.key}">Baixar pedidos (CSV)</a><a class="btn mini" href="/api/rooms/${S.room.id}/relatorio.json?k=${o.key}">Baixar relatório (JSON)</a></div>` : ''}</div>
      <div class="kpis">${destaque}
        ${kpi('Receita realizada', val(k.receitaRealizada, brl), sub(`${k.entreguesN || 0} pedido(s) entregues completos`, 'receitaRealizada'), '', k.receitaRealizada && k.carteira ? { fracao: k.receitaRealizada / k.carteira, aria: `${Math.round((k.receitaRealizada / k.carteira) * 100)}% da carteira entregue` } : null)}
        ${kpi('Caixa líquido', val(k.caixa, brl), sub('recebido menos pago; caixa não é resultado', 'caixa'))}
        ${kpi('Carteira aprovada', val(k.carteira, brl), sub(`${k.carteiraN || 0} pedido(s)`, 'carteira'))}
        ${kpi('Propostas em aberto', val(k.pipeline, brl), sub(`${k.pipelineN || 0} pedido(s)`, 'pipeline'))}
        ${kpi('Conversão', val(k.conversao, pct), sub(k.conversaoBase ? `${k.conversaoBase} decididos` : '', 'conversao'), '', k.conversao !== null && k.conversao !== undefined ? { fracao: k.conversao } : null)}
        ${kpi('Pontualidade', val(k.pontualidade, pct), sub(k.pontualidadeBase ? `${k.pontualidadeBase} entregues no prazo` : '', 'pontualidade'), '', k.pontualidade !== null && k.pontualidade !== undefined ? { fracao: k.pontualidade, classe: k.pontualidade < 0.9 ? 'alerta' : 'ok' } : null)}
        ${kpi('Satisfação', val(k.satisfacao, dec), sub(`amostra: ${k.satisfacaoN || 0} nota(s)`, 'satisfacao'), '', k.satisfacao !== null && k.satisfacao !== undefined ? { fracao: k.satisfacao / 5, aria: `${dec(k.satisfacao)} de 5` } : null)}
        ${kpi('Alertas ativos', val(k.alertas, x => String(x)), sub(alertsSub, 'alertas'))}
      </div>
      <div class="grade-2" style="align-items:start">
        <div class="painel grafico"><h3>Margem prevista por pedido</h3>
          <div class="resumo-grafico"><strong>${k.margemCarteira !== null && k.margemCarteira !== undefined ? pct1(k.margemCarteira) : (k.margemAncora !== null && k.margemAncora !== undefined ? pct1(k.margemAncora) : 'sem dados')}</strong><span>${k.margemCarteira !== null && k.margemCarteira !== undefined ? 'margem da carteira aprovada' : 'margem do pedido âncora PED-001'}</span></div>
          ${barChart(orders)}${orders.some(o => o.margem !== null && o.margem !== undefined) ? Biti9Charts.legenda([{ rotulo: 'PED-001, pedido âncora', cor: 'var(--primary-base)' }, { rotulo: 'abaixo do mínimo', cor: 'var(--red-base)' }, { rotulo: 'demais pedidos', cor: 'var(--neutral-300)' }]) : ''}</div>
        <div class="painel grafico"><h3>Margem do PED-001 a cada foto</h3>
          <div class="resumo-grafico"><strong>${k.margemAncora !== null && k.margemAncora !== undefined ? `${(k.margemAncora * 100).toFixed(2).replace('.', ',')}%` : 'sem dados'}</strong><span>margem do pedido âncora agora; o mínimo do Manual é 30%</span></div>
          ${lineChart(snaps, k.margemAncora)}</div>
      </div>
      <div class="painel"><h3>Antes e depois</h3><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Foto</th><th>Hora</th><th class="n">Propostas</th><th class="n">Carteira</th><th class="n">Receita real.</th><th class="n">Resultado</th><th class="n">Caixa</th><th class="n">Margem PED-001</th><th class="n">Arquivos</th></tr></thead><tbody>
        ${snaps.map(s => { const q = s.kpis || {}; return `<tr><td>${esc(s.label)}</td><td>${hora(s.at)}</td><td class="n">${brl(q.pipeline) || 'sem dados'}</td><td class="n">${brl(q.carteira) || 'sem dados'}</td><td class="n">${brl(q.receitaRealizada) || 'sem dados'}</td><td class="n">${brl(q.resultado) || 'sem dados'}</td><td class="n">${brl(q.caixa) || 'sem dados'}</td><td class="n">${pct(q.margemAncora) || 'sem dados'}</td><td class="n">${s.arquivos}</td></tr>`; }).join('') || '<tr><td colspan="9" class="muted">As fotos são tiradas automaticamente no play e no fim de cada etapa.</td></tr>'}
        <tr><td><strong>Agora</strong></td><td>${hora(Date.now())}</td><td class="n"><strong>${brl(k.pipeline) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.carteira) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.receitaRealizada) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.resultado) || 'sem dados'}</strong></td><td class="n"><strong>${brl(k.caixa) || 'sem dados'}</strong></td><td class="n"><strong>${pct(k.margemAncora) || 'sem dados'}</strong></td><td class="n"><strong>${S.files.filter(f => (AREAS.includes(f.area) || f.area === 'ceo') && !['kit', 'carta'].includes(f.kind)).length}</strong></td></tr>
      </tbody></table></div>${first ? '' : ''}</div>
      <div class="grade-2" style="align-items:start">
        <div class="painel"><h3>Desempenho das áreas</h3>${Biti9Charts.empilhada({ itens: AREAS.filter(a => S.mesas[a].active).map(a => ({ rotulo: S.areas[a].nome, valor: S.files.filter(f => f.area === a && !['kit', 'carta'].includes(f.kind)).length, cor: COR[a] })), formato: v => `${v} arquivo(s)`, aria: 'Arquivos publicados por área' })}<div style="height:20px"></div><table class="tabela"><thead><tr><th>Área</th><th class="n">Arquivos</th><th class="n">Entregas</th><th class="n">Aprendizados</th></tr></thead><tbody>${areasPerf}</tbody></table></div>
        <div class="painel"><h3>Riscos e alertas</h3>${(alerts.length || generalAlerts.length) ? `<ul class="alertas-lista">${alerts.map(x => `<li><strong>${esc(x.pedido)}</strong>: ${esc(x.alertas.join('; '))}</li>`).join('')}${generalAlerts.map(a => `<li><strong>Repositório (IA)</strong>: ${esc(a)}</li>`).join('')}</ul>` : '<p class="muted">Nenhum alerta nos pedidos registrados.</p>'}${ai.summary ? `<p class="ai-summary-note"><strong>Leitura por IA (${esc(ai.model || 'Gemini')}):</strong> ${esc(ai.summary)}</p>` : ''}${ai.error && opts.owner ? `<div class="aviso small">${esc(ai.error)}</div>` : ''}</div>
      </div>
      <div class="painel"><h3>Pedidos (versão vigente no Company Brain)</h3><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th>Status</th><th>Decisão</th><th class="n">Receita</th><th class="n">Custo prev.</th><th class="n">Margem</th><th class="n">Custo real</th><th class="n">Recebido</th><th class="n">Pago</th><th class="n">Entrega</th><th class="n">Nota</th></tr></thead><tbody>
        ${orders.map(x => `<tr><td><strong>${esc(x.pedido)}</strong></td><td>${esc(x.cliente || '')}</td><td>${esc(x.status || '')}</td><td>${esc(x.decisao || '')}</td><td class="n">${brl(x.receita) || ''}</td><td class="n">${brl(x.custo) || ''}</td><td class="n">${pct(x.margem) || ''}</td><td class="n">${brl(x.custo_real) || ''}</td><td class="n">${brl(x.recebido) || ''}</td><td class="n">${brl(x.pago) || ''}</td><td class="n">${x.dia_entrega ? 'dia ' + x.dia_entrega : ''}</td><td class="n">${x.nota || ''}</td></tr>`).join('') || '<tr><td colspan="12" class="muted">Nenhum registro de pedido ainda.</td></tr>'}
      </tbody></table></div></div>
      ${blocoFinal}
    </div>`;
  }

  // Cockpit de um cenário: indicadores pelas contas do Manual, regras, decisão da direção e conferência com o gabarito.
  function cockpitCenario(opts, { avisoBrain, areasPerf, blocoFinal }) {
    const c = S.cenario || {}; const md = S.modelo || {}; const o = owner.get();
    const nomeMesa = m => (m === '_direcao' ? ((S.direcao && S.direcao.nome) || 'Direção') : areaNome(S, m));
    const corMesa = m => (m === '_direcao' ? COR.ceo : COR[m] || 'var(--linha)');
    const dirReg = c.direcao;
    const destaque = kpi(`Decisão de ${esc((S.direcao && S.direcao.nome) || 'direção')}`, dirReg ? esc(dirReg.decisao) : 'pendente',
      dirReg ? `${dirReg.conforme ? 'de acordo com as regras do Manual' : `as regras indicam ${esc(c.decisaoRegras ? c.decisaoRegras.decisao : '')}`}${dirReg.condicao ? ` · ${esc(dirReg.condicao)}` : ''}` : (c.decisaoRegras ? `as regras indicam ${esc(c.decisaoRegras.decisao)}` : 'aguardando a rodada de decisão'),
      `destaque ${dirReg && !dirReg.conforme ? 'kpi-alerta' : ''}`);
    const inds = (c.indicadores || []).map(i => kpi(esc(i.nome), i.conta === null ? 'sem dados' : esc(fmtCen(i.conta, i.unidade)),
      i.registrado === null || i.registrado === undefined ? 'pela conta do Manual' : `${esc(nomeMesa(i.mesa))} registrou ${esc(fmtCen(i.registrado, i.unidade))}${i.confere ? ', confere' : ', diverge da conta'}`,
      i.confere === false ? 'kpi-alerta' : '')).join('');
    const aderencia = kpi('Registros conferidos', c.total ? pct1(c.aderencia) : 'sem dados', c.total ? `${c.acertos} de ${c.total} campos iguais ao esperado` : 'aparece depois da primeira rodada', '', c.total ? { fracao: c.aderencia, classe: c.aderencia < 0.8 ? 'alerta' : 'ok' } : null);
    const violadas = (c.regras || []).filter(r => r.ok === false);
    const regras = (c.regras || []).length ? `<ul class="cen-regras">${c.regras.map(r => `<li class="${r.ok === false ? 'quebra' : 'ok'}"><span class="selo ${r.ok === false ? 'alerta' : 'ok'}">${r.ok === false ? 'violada' : 'atendida'}</span><span><strong>${esc(r.nome)}</strong> <span class="small muted">(${esc(r.tipo)}${r.valor !== undefined ? `, ${esc(fmtCen(r.valor, r.unidade))}` : ''})</span></span></li>`).join('')}</ul>` : '<p class="muted">O cenário não tem regras com condição.</p>';
    const rodadas = [...new Set((c.conferencia || []).map(x => x.n))].sort((a, b) => a - b);
    const mesasConf = [...AREAS, '_direcao'].filter(m => (c.conferencia || []).some(x => x.mesa === m));
    const celula = x => {
      if (!x) return '<td class="n muted">·</td>';
      const det = [x.faltando.length ? `faltou ${x.faltando.map(rotuloCol).join(', ')}` : '', ...x.divergencias.map(d => `${rotuloCol(d.coluna)}: registrou ${d.registrado}, esperado ${d.esperado}`)].filter(Boolean).join('; ');
      return `<td class="n"><span class="selo ${x.status === 'ok' ? 'ok' : x.status === 'parcial' ? 'parcial' : 'alerta'}" title="${esc(det || 'confere')}">${x.status === 'faltando' ? 'sem registro' : `${x.acertos}/${x.total}`}</span></td>`;
    };
    const conferencia = rodadas.length ? `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Mesa</th>${rodadas.map(n => `<th class="n">R${n}</th>`).join('')}</tr></thead><tbody>${mesasConf.map(m => `<tr><td><span class="ponto" style="background:${corMesa(m)}"></span>${esc(nomeMesa(m))}</td>${rodadas.map(n => celula((c.conferencia || []).find(x => x.mesa === m && x.n === n))).join('')}</tr>`).join('')}</tbody></table></div>
      ${(c.conferencia || []).some(x => x.divergencias.length) ? `<ul class="small cen-div">${c.conferencia.filter(x => x.divergencias.length).map(x => `<li><strong>R${x.n} ${esc(nomeMesa(x.mesa))}</strong>: ${x.divergencias.map(d => `${esc(rotuloCol(d.coluna))} registrou ${esc(d.registrado)}, o esperado era ${esc(d.esperado)}`).join('; ')}</li>`).join('')}</ul>` : ''}`
      : '<p class="muted">A conferência começa na primeira rodada.</p>';
    const objetos = (c.objetos || []).length ? `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Chave</th><th>O que está registrado (mesa)</th></tr></thead><tbody>${c.objetos.map(ob => `<tr><td class="cen-chave"><strong>${esc(ob.chave)}</strong></td><td class="cen-campos">${Object.entries(ob.colunas).map(([col, v]) => `<span style="--c:${corMesa(v.mesa)}"><b>${esc(rotuloCol(col))}</b> ${esc(typeof v.valor === 'number' && v.valor <= 1 && !Number.isInteger(v.valor) ? pct(v.valor) : v.valor)} <i>${esc(nomeMesa(v.mesa))}${v.rodada ? `, R${v.rodada}` : ''}</i></span>`).join('')}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="muted">As informações aparecem quando as mesas gravarem os registros com a chave ${esc(((md.objeto || {}).prefixo || 'OBJ') + '-001')}.</p>`;
    return `<div class="cockpit">${avisoBrain}
      <div class="cockpit-cabeca"><div><h2 style="font-size:clamp(1.6rem,3vw,2.3rem)">Cockpit executivo</h2><p class="muted" style="${opts.telao ? 'color:#CFC8EA' : ''}">${esc(md.modoNome || '')} · ${esc(md.empresa || '')} · ${c.estado ? esc(c.estado.nome) : 'antes do play'} · rodada ${c.rodadaAtual || 0} · ${S.brain.total} arquivo(s) no Company Brain</p></div>
        ${opts.owner && o ? `<div class="linha-acoes"><a class="btn mini" href="/api/rooms/${S.room.id}/relatorio.csv?k=${o.key}">Baixar registros (CSV)</a><a class="btn mini" href="/api/rooms/${S.room.id}/relatorio.json?k=${o.key}">Baixar relatório (JSON)</a></div>` : ''}</div>
      ${md.pergunta ? `<p class="cen-pergunta">${esc(md.pergunta)}</p>` : ''}
      <div class="kpis">${destaque}${inds}${aderencia}${kpi('Regras violadas agora', String(violadas.length), violadas.length ? esc(violadas.map(r => r.nome).join('; ')) : 'todas atendidas', violadas.length ? 'kpi-alerta' : '')}</div>
      <div class="grade-2" style="align-items:start">
        <div class="painel"><h3>Regras do Manual agora</h3><p class="small muted">${c.decisaoRegras ? `Com os fatos de agora, as regras levam a <strong>${esc(c.decisaoRegras.decisao)}</strong> (${esc(c.decisaoRegras.motivo)}).` : ''}</p>${regras}</div>
        <div class="painel"><h3>Conferência dos registros</h3><p class="small muted">Cada mesa, rodada a rodada, comparada com o que o Manual e as cartas permitem concluir.</p>${conferencia}</div>
      </div>
      <div class="painel"><h3>${esc((md.objeto || {}).nome || 'Objetos')} e demais chaves (versão vigente)</h3>${objetos}</div>
      <div class="painel"><h3>Desempenho das mesas</h3>${Biti9Charts.empilhada({ itens: AREAS.map(a => ({ rotulo: S.areas[a].nome, valor: S.files.filter(f => f.area === a && !['kit', 'carta'].includes(f.kind)).length, cor: COR[a] })), formato: v => `${v} arquivo(s)`, aria: 'Arquivos publicados por mesa' })}<div style="height:20px"></div><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Mesa</th><th class="n">Arquivos</th><th class="n">Entregas</th><th class="n">Aprendizados</th></tr></thead><tbody>${areasPerf}</tbody></table></div></div>
      ${blocoFinal}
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
      ['Cartas_do_Jogo.docx', 'Cartas do jogo', 'Os acontecimentos de cada rodada, para abrir na hora certa.'],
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

  // ======================= PARTIDAS SALVAS (FIRESTORE) =======================
  function viewJogos() {
    if (!dbGames.loaded && !dbGames.loading) refreshSavedGames(false);
    setShell('jogos', `<header class="topo">${marca()}<div class="linha-acoes"><button type="button" class="btn mini" data-act="apresentacao" title="Abrir a apresentação de abertura em tela cheia">Apresentação</button><a class="btn mini primario" href="#/criar">Nova sala</a><a class="btn mini fantasma" href="#/">Início</a>${authBadge()}</div></header>
      <main class="pagina">
        <div class="controle-topo">
          <div>
            <h1>Partidas salvas</h1>
            <p class="muted">Suas sessões ficam persistidas no banco de dados (Cloud Firestore) para retomar do ponto exato ou consultar os resultados a qualquer momento.</p>
          </div>
          <div class="linha-acoes">
            <button type="button" class="btn mini" data-act="reload-games" ${dbGames.loading ? 'disabled' : ''}>${dbGames.loading ? 'Atualizando…' : 'Atualizar lista'}</button>
            <a class="btn primario" href="#/criar">Criar nova sala</a>
          </div>
        </div>
        <section id="jogos-corpo"></section>
      </main>`);
    if (dbGames.loading && !dbGames.list.length) {
      patch('jogos-corpo', '<div class="painel"><p class="muted">Carregando partidas salvas no banco de dados…</p></div>');
      return;
    }
    if (dbGames.error) {
      patch('jogos-corpo', `<div class="aviso">${esc(dbGames.error)}</div>`);
      return;
    }
    if (!dbGames.list.length) {
      patch('jogos-corpo', `<div class="painel"><h2>Nenhuma partida salva ainda</h2><p class="muted">Assim que você criar uma sala, o progresso, os KPIs, os pedidos, as decisões e os aprendizados serão salvos automaticamente no banco de dados da sua conta.</p><a class="btn primario" href="#/criar">Criar primeira sala</a></div>`);
      return;
    }
    patch('jogos-corpo', `<div class="saved-grid">${dbGames.list.map(g => savedGameCardHtml(g, false)).join('')}</div>`);
  }

  // ======================= VISUALIZADOR DE PARTIDA SALVA =======================
  function viewJogoSalvo() {
    const id = route().q.get('id') || '';
    if (!id) { go('jogos'); return; }
    if (dbGames.viewerId !== id && !dbGames.viewerLoading) loadSavedGameViewer(id);
    setShell('jogo-viewer', `<header class="topo">${marca()}<div class="linha-acoes"><a class="btn mini" href="#/jogos">Todas as partidas</a><a class="btn mini fantasma" href="#/">Início</a>${authBadge()}</div></header>
      <main class="pagina"><div id="jv-corpo"></div></main>`);
    if (dbGames.viewerLoading) {
      patch('jv-corpo', '<div class="painel"><p class="muted">Carregando dados da partida no banco de dados…</p></div>');
      return;
    }
    if (dbGames.viewerError || !dbGames.viewer) {
      patch('jv-corpo', `<div class="painel"><h2>Partida indisponível</h2><p class="muted">${esc(dbGames.viewerError || 'Registro não encontrado.')}</p><a class="btn primario" href="#/jogos">Voltar para partidas salvas</a></div>`);
      return;
    }
    const g = dbGames.viewer;
    const k = g.kpis || {};
    const orders = g.orders || [];
    const snaps = g.snapshots || [];
    const learnings = g.learnings || [];
    const teamDecs = g.teamDecisions || [];
    const ceoDecs = Object.entries(g.decisions || {}).sort();
    const files = g.filesSummary || [];
    const tl = [...(g.timeline || [])].reverse();
    // Partida salva de um cenário traz o nome de cada mesa e da direção; a AfroConnect usa os nomes fixos.
    const areaTitle = a => (a === 'ceo' && g.direcaoNome) || (g.mesas && g.mesas[a] && g.mesas[a].nome) || ({ com: 'Comercial', ops: 'Operações', fin: 'Financeiro', cs: 'Pós-Vendas', ceo: 'CEO', conhecimento: 'Conhecimento', raiz: 'Raiz' })[a] || a;
    const destaque = k.resultado !== null && k.resultado !== undefined
      ? kpi('Resultado realizado', val(k.resultado, brl), `margem ${pct(k.margemRealizada) || 'sem dados'} · receita menos custo real`, 'destaque')
      : kpi('Carteira aprovada', val(k.carteira, brl), `${k.carteiraN || 0} pedido(s) aceitos e aprovados`, 'destaque');

    let tabHtml = '';
    const cs = k.cenario && k.cenario.tipo === 'cenario' ? k.cenario : null;
    const dirNome = (g.game && g.game.direcao && g.game.direcao.nome) || 'CEO';
    if (dbGames.viewerTab === 'cockpit' && cs) {
      // Partida de cenário: resumo do cockpit gravado no fechamento.
      const nomeM = m => (m === '_direcao' ? dirNome : areaTitle(m));
      const rodadasCs = [...new Set((cs.conferencia || []).map(x => x.n))].sort((a, b) => a - b);
      const mesasCs = [...new Set((cs.conferencia || []).map(x => x.mesa))];
      tabHtml = `<div class="kpis">
          ${kpi(`Decisão de ${esc(dirNome)}`, cs.direcao ? esc(cs.direcao.decisao) : 'sem decisão', cs.direcao ? (cs.direcao.conforme ? 'de acordo com as regras do Manual' : `as regras indicavam ${esc(cs.decisaoRegras ? cs.decisaoRegras.decisao : '')}`) : '', 'destaque')}
          ${(cs.indicadores || []).map(i => kpi(esc(i.nome), i.conta === null ? 'sem dados' : esc(fmtCen(i.conta, i.unidade)), i.registrado === null ? 'pela conta do Manual' : `registrado ${esc(fmtCen(i.registrado, i.unidade))}${i.confere ? ', confere' : ', diverge'}`)).join('')}
          ${kpi('Registros conferidos', cs.total ? pct1(cs.aderencia) : 'sem dados', cs.total ? `${cs.acertos} de ${cs.total} campos` : '')}
          ${kpi('Regras violadas no fim', String((cs.regras || []).filter(r => r.ok === false).length), esc((cs.regras || []).filter(r => r.ok === false).map(r => r.nome).join('; ')) || 'todas atendidas')}
        </div>
        ${rodadasCs.length ? `<div class="painel" style="margin-top:1rem"><h3>Conferência dos registros</h3><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Mesa</th>${rodadasCs.map(n => `<th class="n">R${n}</th>`).join('')}</tr></thead><tbody>${mesasCs.map(m => `<tr><td>${esc(nomeM(m))}</td>${rodadasCs.map(n => { const x = cs.conferencia.find(y => y.mesa === m && y.n === n); return x ? `<td class="n"><span class="selo ${x.status === 'ok' ? 'ok' : x.status === 'parcial' ? 'parcial' : 'alerta'}">${x.status === 'faltando' ? 'sem registro' : `${x.acertos}/${x.total}`}</span></td>` : '<td class="n muted">·</td>'; }).join('')}</tr>`).join('')}</tbody></table></div></div>` : ''}
        <div class="painel" style="margin-top:1rem"><h3>Objetos de trabalho (${(cs.objetos || []).length})</h3>${(cs.objetos || []).length ? `<div class="tabela-rolagem"><table class="tabela"><tbody>${cs.objetos.map(ob => `<tr><td class="cen-chave"><strong>${esc(ob.chave)}</strong></td><td class="cen-campos">${Object.entries(ob.colunas || {}).map(([col, v]) => `<span><b>${esc(rotuloCol(col))}</b> ${esc(v.valor)} <i>${esc(nomeM(v.mesa))}${v.rodada ? `, R${v.rodada}` : ''}</i></span>`).join('')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhum registro com chave nesta partida.</p>'}</div>`;
    } else if (dbGames.viewerTab === 'cockpit') {
      tabHtml = `<div class="kpis">${destaque}
          ${kpi('Receita realizada', val(k.receitaRealizada, brl), `${k.entreguesN || 0} pedido(s) entregues completos`)}
          ${kpi('Caixa líquido', val(k.caixa, brl), 'recebido menos pago; caixa não é resultado')}
          ${kpi('Carteira aprovada', val(k.carteira, brl), `${k.carteiraN || 0} pedido(s)`)}
          ${kpi('Propostas em aberto', val(k.pipeline, brl), `${k.pipelineN || 0} pedido(s)`)}
          ${kpi('Conversão', val(k.conversao, pct), k.conversaoBase ? `${k.conversaoBase} decididos` : '')}
          ${kpi('Pontualidade', val(k.pontualidade, pct), k.pontualidadeBase ? `${k.pontualidadeBase} entregues no prazo` : '')}
          ${kpi('Satisfação', val(k.satisfacao, dec), `amostra: ${k.satisfacaoN || 0} nota(s)`)}
          ${kpi('Alertas ativos', val(k.alertas, x => String(x)), 'registrados no fechamento')}
        </div>
        <div class="grade-2" style="align-items:start;margin-top:1rem">
          <div class="painel grafico"><h3>Margem prevista por pedido</h3>${barChart(orders)}</div>
          <div class="painel grafico"><h3>Margem do PED-001 a cada foto</h3>${lineChart(snaps)}</div>
        </div>
        <div class="painel" style="margin-top:1rem"><h3>Pedidos consolidados (${orders.length})</h3><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th>Status</th><th>Decisão</th><th class="n">Receita</th><th class="n">Custo prev.</th><th class="n">Margem</th><th class="n">Custo real</th><th class="n">Recebido</th><th class="n">Pago</th><th class="n">Entrega</th><th class="n">Nota</th></tr></thead><tbody>
          ${orders.map(x => `<tr><td><strong>${esc(x.pedido)}</strong></td><td>${esc(x.cliente || '')}</td><td>${esc(x.status || '')}</td><td>${esc(x.decisao || '')}</td><td class="n">${brl(x.receita) || ''}</td><td class="n">${brl(x.custo) || ''}</td><td class="n">${pct(x.margem) || ''}</td><td class="n">${brl(x.custo_real) || ''}</td><td class="n">${brl(x.recebido) || ''}</td><td class="n">${brl(x.pago) || ''}</td><td class="n">${x.dia_entrega ? 'dia ' + x.dia_entrega : ''}</td><td class="n">${x.nota || ''}</td></tr>`).join('') || '<tr><td colspan="12" class="muted">Nenhum pedido registrado nesta partida.</td></tr>'}
        </tbody></table></div></div>
        <div class="painel" style="margin-top:1rem"><h3>Evolução por etapa (${snaps.length} foto(s))</h3><div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Foto</th><th>Hora</th><th class="n">Propostas</th><th class="n">Carteira</th><th class="n">Receita real.</th><th class="n">Resultado</th><th class="n">Caixa</th><th class="n">Margem PED-001</th><th class="n">Arquivos</th></tr></thead><tbody>
          ${snaps.map(s => { const q = s.kpis || {}; return `<tr><td>${esc(s.label)}</td><td>${hora(s.at)}</td><td class="n">${brl(q.pipeline) || 'sem dados'}</td><td class="n">${brl(q.carteira) || 'sem dados'}</td><td class="n">${brl(q.receitaRealizada) || 'sem dados'}</td><td class="n">${brl(q.resultado) || 'sem dados'}</td><td class="n">${brl(q.caixa) || 'sem dados'}</td><td class="n">${pct(q.margemAncora) || 'sem dados'}</td><td class="n">${s.arquivos || 0}</td></tr>`; }).join('') || '<tr><td colspan="9" class="muted">Nenhuma foto registrada ainda.</td></tr>'}
        </tbody></table></div></div>`;
    } else if (dbGames.viewerTab === 'decisoes') {
      tabHtml = `<div class="grade-2" style="align-items:start">
          <div class="painel"><h3>Decisões de ${esc(dirNome)} (${ceoDecs.length})</h3>
            ${!ceoDecs.length ? `<p class="muted">Nenhuma decisão de ${esc(dirNome)} registrada.</p>` : cs ? `<table class="tabela"><thead><tr><th>Chave</th><th>Decisão</th><th>Detalhe</th></tr></thead><tbody>${ceoDecs.map(([p, d]) => `<tr><td><strong>${esc(p)}</strong></td><td>${esc(d.decisao || '')}</td><td>${esc(Object.entries(d).filter(([c, v]) => c !== 'decisao' && v !== '' && v !== null && v !== undefined).map(([c, v]) => `${rotuloCol(c)}: ${v}`).join('; '))}</td></tr>`).join('')}</tbody></table>` : `<table class="tabela"><thead><tr><th>Pedido</th><th>Decisão</th><th class="n">Margem vista (%)</th></tr></thead><tbody>${ceoDecs.map(([p, d]) => `<tr><td><strong>${esc(p)}</strong></td><td>${esc(d.decisao || '')}</td><td class="n">${d.margem !== '' && d.margem !== null && d.margem !== undefined ? esc(String(d.margem)) + '%' : '—'}</td></tr>`).join('')}</tbody></table>`}
          </div>
          <div class="painel"><h3>Decisões das mesas (${teamDecs.length})</h3>
            ${teamDecs.length ? `<ul class="linha-tempo">${teamDecs.map(d => `<li data-a style="--c:${COR[d.area] || 'var(--linha)'}"><time>${esc(d.rodada || d.stage || '')}</time><span><strong>${esc(areaTitle(d.area))}</strong> · ${esc(d.opcao || d.texto || '')}${d.porque ? `<br><span class="small muted">Por quê: ${esc(d.porque)}</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="muted">Nenhuma decisão das mesas registrada.</p>'}
          </div>
        </div>
        <div class="painel" style="margin-top:1rem"><h3>Aprendizados extraídos (${learnings.length})</h3>
          ${learnings.length ? learnings.map(l => `<p class="voz" style="--c:${COR[l.area] || 'var(--tinta)'}"><strong>${esc(areaTitle(l.area))}</strong> <span class="small muted">(${esc(l.name || l.file || '')})</span>: ${esc(l.text)}</p>`).join('') : '<p class="muted">Nenhum aprendizado extraído.</p>'}
        </div>`;
    } else {
      tabHtml = `<div class="grade-2" style="align-items:start">
          <div class="painel"><h3>Códigos da sala</h3>
            <table class="tabela"><tbody>
              ${(g.mesas ? Object.keys(g.mesas) : AREAS).map((a, i) => `<tr><td>Mesa ${i + 1}: <strong>${esc(areaTitle(a))}</strong></td><td><strong class="wide">${esc((g.mesas && g.mesas[a] && g.mesas[a].code) || '—')}</strong></td><td>${g.mesas && g.mesas[a] && g.mesas[a].active ? 'ativa' : 'desligada'}</td></tr>`).join('')}
              <tr><td>Telão (leitura)</td><td><strong class="wide">${esc(g.telaoCode || '—')}</strong></td><td>leitura</td></tr>
            </tbody></table>
            <h3 style="margin-top:1.1rem">Arquivos indexados (${files.length})</h3>
            ${files.length ? `<ul class="arquivos">${files.map(f => `<li><span><span class="nome">${esc(f.name)}</span><br><span class="tipo">${esc(f.path)} · ${esc(f.kind)}</span></span></li>`).join('')}</ul>` : '<p class="muted">Nenhum arquivo indexado.</p>'}
          </div>
          <div class="painel"><h3>Linha do tempo (${tl.length})</h3>
            ${tl.length ? `<ul class="linha-tempo">${tl.map(ev => `<li ${ev.area ? `data-a style="--c:${COR[ev.area] || 'var(--linha)'}"` : ''}><time>${hora(ev.at)}</time><span>${esc(ev.text)}</span></li>`).join('')}</ul>` : '<p class="muted">Nenhum evento registrado.</p>'}
          </div>
        </div>`;
    }

    patch('jv-corpo', `
      <div class="controle-topo">
        <div>
          <div class="saved-card-title"><h1>${esc(g.name || 'Sessão Company Brain')}</h1><span class="saved-status st-${esc(g.status || 'setup')}">${esc(statusLabel(g.status))}</span></div>
          <div class="muted">${esc(g.stageRodada ? `${g.stageRodada}: ${g.stageTitle || ''}` : (g.stageTitle || 'Antes de começar'))} · ${esc(g.storage && g.storage.provider ? `${providerLabel(g.storage.provider)}${g.storage.root ? ` (${g.storage.root})` : ''}` : 'Sem repositório conectado')} · Atualizado em ${esc(dataHora(g.updatedAtMs || g.createdAtMs))}</div>
        </div>
        <div class="linha-acoes">
          <button type="button" class="btn primario" data-resume-game="${esc(g.id)}">${g.status === 'ended' ? 'Reabrir na sala' : 'Retomar esta partida'}</button>
          <button type="button" class="btn mini" data-export-csv="${esc(g.id)}">Baixar CSV</button>
          <button type="button" class="btn mini" data-export-json="${esc(g.id)}">Baixar JSON</button>
        </div>
      </div>
      <nav class="abas">
        ${[['cockpit', 'Cockpit & KPIs'], ['decisoes', 'Decisões & Aprendizados'], ['arquivos', 'Arquivos & Histórico']].map(([kTab, lbl]) => `<button type="button" data-jv-tab="${kTab}" class="${dbGames.viewerTab === kTab ? 'ativa' : ''}">${lbl}</button>`).join('')}
      </nav>
      ${tabHtml}
    `);
  }

  // ======================= METADADOS DA PÁGINA =======================
  const DEFAULT_META = {
    title: 'Company Brain · The AI First Company',
    description: 'Business game de Company Brain: quatro mesas, quatro IAs e uma fonte única de conhecimento.',
  };
  let lastMetaSig = '';
  function setMetaTag(attr, key, value) {
    let el = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    if (el.getAttribute('content') !== value) el.setAttribute('content', value);
  }
  function applyPageMeta(meta) {
    const title = (meta && meta.title) || DEFAULT_META.title;
    const description = (meta && meta.description) || DEFAULT_META.description;
    const sig = `${title}\n${description}`;
    if (sig === lastMetaSig) return;
    lastMetaSig = sig;
    if (document.title !== title) document.title = title;
    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:title', title);
    setMetaTag('property', 'og:description', description);
  }
  function resolvePageMeta(r, authState) {
    if (r.path === 'live' || (!r.path && location.pathname === '/live')) {
      return {
        title: 'Live Mode · Company Brain',
        description: 'Simulação em tempo real da operação AfroConnect no Company Brain.',
      };
    }
    if (authState && authState.status !== 'ready' && ['criar', 'jogos', 'jogo'].includes(r.path)) {
      return {
        title: authState.needsCorporateEmail ? 'Cadastro · Company Brain' : 'Entrar · Company Brain',
        description: 'Acesse o Company Brain com sua conta Google corporativa.',
      };
    }
    if (r.path === 'demo' || (!r.path && location.pathname === '/demo')) {
      return {
        title: 'Modo Demo · Company Brain',
        description: 'Demonstração guiada do Company Brain com as quatro áreas e a curva real de pedidos.',
      };
    }
    if (r.path === 'telao') {
      const sala = S && S.room && S.room.name ? ` (${S.room.name})` : '';
      return {
        title: 'Telão Company Brain',
        description: `Telão de projeção do Company Brain${sala}: etapas, cronômetro, status das mesas e cockpit executivo.`,
      };
    }
    if (r.path === 'mesa') {
      if (S && S.role === 'mesa' && S.mesa) {
        return {
          title: `Mesa ${S.mesa.n} ${S.mesa.nome} · Company Brain`,
          description: `Painel da Mesa ${S.mesa.n} (${S.mesa.nome}) no Company Brain: cartas, Skills de IA e registros no Second Brain.`,
        };
      }
      return {
        title: 'Mesa Company Brain',
        description: 'Painel da mesa participante no business game Company Brain.',
      };
    }
    if (r.path === 'sala') {
      const tabNames = {
        setup: 'Preparação',
        controle: 'Sala de Controle',
        cockpit: 'Cockpit',
        brain: 'Repositório',
        graph: 'Grafo',
      };
      const tabLabel = ownerTab && tabNames[ownerTab] ? ` (${tabNames[ownerTab]})` : '';
      return {
        title: tabLabel ? `Mediador${tabLabel} · Company Brain` : 'Mediador Company Brain',
        description: 'Painel do mediador no Company Brain: controle de etapas, decisões do CEO, indicadores e repositório.',
      };
    }
    if (r.path === 'criar') {
      return {
        title: 'Criar Sala · Company Brain',
        description: 'Crie e configure uma nova sessão do business game Company Brain.',
      };
    }
    if (r.path === 'casa') {
      return {
        title: 'Simule em Casa · Company Brain',
        description: 'Kit completo com cartas, manual, planilhas e guias para simular o Company Brain em casa.',
      };
    }
    if (r.path === 'jogos') {
      return {
        title: 'Partidas Salvas · Company Brain',
        description: 'Consulte e retome partidas salvas do Company Brain no banco de dados.',
      };
    }
    if (r.path === 'jogo') {
      const g = dbGames && dbGames.viewer;
      return {
        title: g && g.name ? `Partida ${g.name} · Company Brain` : 'Visualizar Partida · Company Brain',
        description: 'Visualização de cockpit, decisões, aprendizados e arquivos de uma partida salva do Company Brain.',
      };
    }
    if (r.path === 'entrar') {
      return {
        title: 'Entrando · Company Brain',
        description: 'Validando código de acesso para entrar na sessão do Company Brain.',
      };
    }
    if (r.path === 'admin') {
      return {
        title: 'Administração · Company Brain',
        description: 'Painel administrativo do Company Brain: configuração de IA, prompts, permissões, acessos, games e analytics.',
      };
    }
    return DEFAULT_META;
  }

  function viewAdmin() {
    const authState = window.CompanyBrainAuth ? window.CompanyBrainAuth.getState() : { isAdmin: false };
    if (!authState.isAdmin) {
      setShell('admin-denied', `<div class="sala-shell admin-shell">
        <header class="topo">${marca(false, '#/')}<nav class="linha-acoes"><a class="btn mini" href="#/">Início</a>${authBadge()}</nav></header>
        <div class="sala-scroll">
          <main class="pagina">
            <div class="painel" style="max-width:640px;margin:2rem auto">
              <h2>Acesso restrito a administradores</h2>
              <p class="muted">Sua conta está autenticada com o perfil <strong>${esc(authState.role || 'usuario')}</strong>. O ambiente de administração é exclusivo para usuários com permissão <strong>admin</strong>.</p>
              <div class="linha-acoes" style="margin-top:16px">
                <a class="btn primario" href="#/">Voltar ao início</a>
                <a class="btn" href="#/jogos">Minhas partidas salvas</a>
              </div>
            </div>
          </main>
        </div>
      </div>`);
      return;
    }
    if (shell !== 'admin') {
      setShell('admin', '<div id="admin-root"></div>');
      if (window.CompanyBrainAdmin) {
        window.CompanyBrainAdmin.mount(document.getElementById('admin-root'), {
          brandHtml: marca(false, '#/'),
          marcaHtml: marca(false, '#/'),
          authBadge,
          authBadgeHtml: authBadge(),
          toast: msg => toast(msg),
          onAfterRender: rootEl => {
            prepararMenusTopo(rootEl || app);
            agendarAjusteTabelas();
          },
          onOpenRoomAsMediator: ({ id, key, name }) => {
            if (id && key) {
              owner.set({ id, key, name: name || 'Sala' });
              hello = null; S = null;
              go('sala');
            }
          },
          onResumeCloudGame: async gameDoc => {
            if (gameDoc) {
              await resumeSavedGame(gameDoc);
            }
          },
        });
      }
    }
  }

  // ======================= RENDER =======================
  function render() {
    const r = route();
    alertaConducao(r);
    // Modo apresentação: lâminas em tela cheia, abertas pelo botão "Apresentação" nas telas do mediador.
    if (r.path === 'apresentacao') {
      applyPageMeta({ title: 'Apresentação · Company Brain', description: 'Como a IA usa os dados da empresa: do modelo pré-treinado ao Company Brain.' });
      setShell('apresentacao', '<div id="apr-root"></div>');
      window.CompanyBrainApresentacao.mount(document.getElementById('apr-root'), {
        marca: marca(true, '#/'),
        onFechar: () => {
          let v = '#/'; try { v = sessionStorage.getItem('cb-apresentacao-voltar') || '#/'; } catch (e) { /* sem armazenamento */ }
          location.hash = /apresentacao/.test(v) ? '#/' : v;
        },
      });
      return;
    }
    if (r.path === 'live' || (!r.path && location.pathname === '/live')) {
      applyPageMeta(resolvePageMeta(r, { status: 'ready' }));
      authGateSig = '';
      setShell('live', '<main id="live-root"></main>');
      window.CompanyBrainLive.mount(document.getElementById('live-root'), marca(true, '/'));
      return;
    }

    // Login Google (com cadastro corporativo) só para criar um jogo, ver as partidas salvas da conta e acessar o admin.
    // Mesas, telão, sala do mediador, Modo Demo, Live Mode e Jogue em casa abrem sem login.
    const authApi = window.CompanyBrainAuth;
    const authState = authApi ? authApi.getState() : { status: 'loading' };
    const precisaLogin = ['criar', 'jogos', 'jogo', 'admin'].includes(r.path);
    if (precisaLogin && authState.status !== 'ready') {
      applyPageMeta(resolvePageMeta(r, authState));
      const sig = JSON.stringify([authState.status, authState.user?.uid || '', authState.busy, authState.error || '', authState.needsCorporateEmail]);
      if (shell !== 'auth-gate' || authGateSig !== sig) {
        app.querySelector('#live-root')?.live?.dispose();
        app.querySelector('#demo-root')?.demo?.dispose();
        shell = 'auth-gate';
        authGateSig = sig;
        regions.clear();
        if (authApi) authApi.renderGate(app, marca(true, '#/'));
        else app.innerHTML = `<div class="entrada auth-shell"><header class="topo">${marca(true, '#/')}</header><main class="auth-center"><div class="auth-card auth-loading"><div class="auth-spinner" aria-hidden="true"></div><p class="porta-nota">Carregando…</p></div></main></div>`;
      }
      return;
    }
    authGateSig = '';

    if (r.path === 'demo' || (!r.path && location.pathname === '/demo')) {
      applyPageMeta(resolvePageMeta(r, authState));
      setShell('demo', '<div id="demo-root"></div>');
      window.CompanyBrainDemo.mount(document.getElementById('demo-root'), marca(true, '#/'), authBadge());
      return;
    }

    if (r.path === 'entrar') {
      applyPageMeta(resolvePageMeta(r, authState));
      const c = (r.q.get('c') || '').toUpperCase();
      if (c) { socket.emit('hello', { code: c }, res => { if (res && res.ok) { codeStore.set(c); hello = { code: c }; go(res.role === 'telao' ? 'telao' : 'mesa'); } else { toast('Código não encontrado'); go(''); } }); return; }
    }
    try {
      if (r.path === 'criar') viewCriar();
      else if (r.path === 'sala') viewSala();
      else if (r.path === 'mesa') viewMesa();
      else if (r.path === 'telao') viewTelao();
      else if (r.path === 'casa') viewCasa();
      else if (r.path === 'jogos') viewJogos();
      else if (r.path === 'jogo') viewJogoSalvo();
      else if (r.path === 'admin') viewAdmin();
      else if (r.path.startsWith('d/')) viewDecisaoLink(r.path.slice(2));
      else viewEntrada();
    } catch (e) { console.error(e); }
    const metaNow = resolvePageMeta(route(), authState);
    applyPageMeta(metaNow);
  }
  window.addEventListener('hashchange', () => {
    shell = '';
    render();
    // Participantes das mesas entram sem login e sem consentimento de rastreamento: telas de mesa e o link de decisão não vão para o analytics.
    if (window.CompanyBrainAnalytics && !/^#\/(mesa|d\/)/.test(location.hash || '')) {
      window.CompanyBrainAnalytics.trackPageView(location.hash || '#/', document.title);
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharMenusTopo(); });
  let faixaTela = innerWidth < 640; let tResize = 0;
  window.addEventListener('resize', () => {
    clearTimeout(tResize);
    tResize = setTimeout(() => { const f = innerWidth < 640; if (f !== faixaTela) { faixaTela = f; render(); } }, 180);
  });

  let authSubscribed = false;
  function attachAuthListener() {
    if (authSubscribed || !window.CompanyBrainAuth) return;
    authSubscribed = true;
    window.CompanyBrainAuth.subscribe(() => {
      if (shell === 'auth-gate' || window.CompanyBrainAuth.getState().status !== 'ready') shell = '';
      render();
    });
    render();
  }
  window.addEventListener('cb-auth-ready', attachAuthListener);
  attachAuthListener();

  // ---------- Ações ----------
  document.addEventListener('click', async e => {
    const menuBtn = e.target.closest('[data-act="menu-topo"]');
    if (menuBtn) {
      const topo = menuBtn.closest('.topo'); const abrir = !topo.classList.contains('menu-aberto');
      fecharMenusTopo(); if (abrir) { topo.classList.add('menu-aberto'); menuBtn.setAttribute('aria-expanded', 'true'); }
      return;
    }
    if (e.target.closest('.topo.menu-aberto > .linha-acoes a, .topo.menu-aberto > .linha-acoes button') || !e.target.closest('.topo')) fecharMenusTopo();
    const logoutBtn = e.target.closest('[data-auth-logout]');
    if (logoutBtn) { e.preventDefault(); window.CompanyBrainAuth?.logout(); return; }
    const t = e.target.closest('[data-act],[data-copy],[data-tab],[data-prov],[data-oauth],[data-spot],[data-ragq],[data-setup-ai],[data-setup-toggle],[data-prova1-copy-action],[data-checkin-copy-prompt],[data-resume-game],[data-delete-ask],[data-delete-confirm],[data-delete-cancel],[data-jv-tab],[data-export-csv],[data-export-json],[data-gdrive-pick-id],[data-gdrive-trash],[data-operador],[data-modelo]');
    if (!t) return;
    if (t.dataset.gdrivePickId) {
      gdriveUi.selectedFolder = { id: t.dataset.gdrivePickId, name: t.dataset.gdrivePickName || 'Pasta selecionada' };
      gdriveUi.rootNameDraft = gdriveUi.selectedFolder.name;
      return render();
    }
    if (t.dataset.gdriveTrash) {
      const targetPath = t.dataset.gdriveTrash;
      const o = owner.get();
      if (!o) return;
      const ok = await confirmDialog({
        title: 'Mover arquivo para a lixeira do Google Drive?',
        message: 'Esta ação move o arquivo abaixo para a lixeira da sua conta Google Drive. Você poderá restaurá-lo pela lixeira do Drive se precisar.',
        details: [targetPath],
        confirmLabel: 'Mover para a lixeira',
        cancelLabel: 'Cancelar',
        danger: true,
      });
      if (!ok) return;
      try {
        const headers = { 'content-type': 'application/json', 'x-owner-key': o.key };
        const tok = window.CompanyBrainDrive && window.CompanyBrainDrive.getToken();
        if (tok) headers.authorization = `Bearer ${tok}`;
        const resp = await fetch(`/api/rooms/${encodeURIComponent(o.id)}/gdrive/trash`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ path: targetPath }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok) throw new Error(data.erro || 'Não foi possível mover para a lixeira.');
        toast(`Arquivo movido para a lixeira do Google Drive: ${targetPath}`);
      } catch (err) {
        toast(err && err.message ? err.message : 'Erro ao mover arquivo para a lixeira.');
      }
      return;
    }
    if (t.dataset.jvTab) { dbGames.viewerTab = t.dataset.jvTab; regions.clear(); return render(); }
    if (t.dataset.deleteAsk) { dbGames.confirmDeleteId = t.dataset.deleteAsk; return render(); }
    if (t.hasAttribute('data-delete-cancel')) { dbGames.confirmDeleteId = null; return render(); }
    if (t.dataset.deleteConfirm) {
      const gid = t.dataset.deleteConfirm;
      t.disabled = true; t.textContent = 'Excluindo…';
      try {
        await window.CompanyBrainDB.deleteGame(gid);
        dbGames.list = dbGames.list.filter(x => x.id !== gid);
        dbGames.confirmDeleteId = null;
        if (owner.get()?.id === gid) owner.clear();
        toast('Partida removida do banco de dados');
      } catch (err) {
        toast('Não foi possível excluir a partida');
      }
      return render();
    }
    if (t.dataset.resumeGame) {
      const gid = t.dataset.resumeGame;
      const orig = t.textContent;
      t.disabled = true; t.textContent = 'Restaurando…';
      let g = dbGames.viewer && dbGames.viewer.id === gid ? dbGames.viewer : dbGames.list.find(x => x.id === gid);
      if (!g && window.CompanyBrainDB) g = await window.CompanyBrainDB.getGame(gid);
      await resumeSavedGame(g);
      t.disabled = false; t.textContent = orig;
      return;
    }
    if (t.dataset.exportCsv && dbGames.viewer) { return exportSavedCsv(dbGames.viewer); }
    if (t.dataset.exportJson && dbGames.viewer) { return exportSavedJson(dbGames.viewer); }
    if (t.hasAttribute('data-prova1-copy-action') && S && S.mesa) {
      e.preventDefault();
      return copy(buildProva1ActionText(S.mesa));
    }
    if (t.hasAttribute('data-checkin-copy-prompt') && S && S.mesa) {
      e.preventDefault();
      await copy(buildCheckinPromptText(S.mesa));
      return;
    }
    if (t.dataset.setupAi && S && S.mesa) { setupAiSel[S.mesa.key] = t.dataset.setupAi; return render(); }
    if (t.dataset.setupToggle) {
      const k = t.dataset.setupToggle;
      const cur = setupOpenByStage[k] === true || (k === 'abertura' && setupOpenByStage[k] !== false);
      setupOpenByStage[k] = !cur;
      return render();
    }
    if (t.dataset.copy) { e.preventDefault(); e.stopPropagation(); return copy(COPY.get(t.dataset.copy) || ''); }
    if (t.dataset.tab) { ownerTab = t.dataset.tab; regions.clear(); const sc = app.querySelector('.sala-scroll'); if (sc) sc.scrollTop = 0; return render(); }
    if (t.dataset.prov) { provSel = t.dataset.prov; return render(); }
    if (t.dataset.oauth) {
      e.preventDefault(); const o = owner.get(); const input = document.getElementById('root-' + t.dataset.oauth);
      const rootId = t.dataset.oauth === 'gdrive' && gdriveUi.selectedFolder ? gdriveUi.selectedFolder.id : '';
      location.href = `/auth/${t.dataset.oauth}/start?room=${o.id}&key=${o.key}&rootName=${encodeURIComponent(input ? input.value : '')}${rootId ? `&rootId=${encodeURIComponent(rootId)}` : ''}`; return;
    }
    if (t.dataset.spot) { const r = await emit('admin:spotlight', { area: S.game.spotlight === t.dataset.spot ? null : t.dataset.spot }); if (!r.ok) toast(r.erro); return; }
    if (t.dataset.ragq) { rag.q = t.dataset.ragq; return doRag(); }
    if (t.dataset.modelo !== undefined) { loadModelo(t.dataset.modelo); regions.delete('s-corpo'); return render(); }
    if (t.dataset.operador) { const r = await emit('admin:operador', { area: t.dataset.operador, agente: t.dataset.agente === '1' }); if (!r.ok) toast(r.erro); else toast(t.dataset.agente === '1' ? 'O agente de IA assumiu a mesa' : 'A mesa voltou para as pessoas'); return; }
    const act = t.dataset.act; let r;
    if (act && act.startsWith('decl-')) {
      const code = codeStore.get(); iaDecl.erro = '';
      const eu = S && S.mesa && S.mesa.eu;
      switch (act) {
        case 'decl-abrir': iaDecl.aberto = true; iaDecl.ia = eu && eu.ia ? eu.ia.nome : null; iaDecl.funcao = eu && eu.ia ? eu.ia.funcao : null; return render();
        case 'decl-cancelar': iaDecl.aberto = false; return render();
        case 'decl-ia': iaDecl.ia = t.dataset.v; return render();
        case 'decl-funcao': iaDecl.funcao = t.dataset.v; return render();
        case 'decl-enviar': {
          if (!iaDecl.ia || !iaDecl.funcao) { iaDecl.erro = 'Escolha a IA e a função dela na mesa'; return render(); }
          iaDecl.enviando = true; render();
          r = await emit('mesa:declarar-ia', { ia: iaDecl.ia, funcao: iaDecl.funcao });
          iaDecl.enviando = false;
          if (!r.ok) { iaDecl.erro = r.erro || 'Não foi possível salvar a IA'; return render(); }
          iaDecl.aberto = false; delete ck.pular[code]; ck.resultado = null;
          toast(`${iaDecl.ia} declarada. Siga o passo a passo para conectar.`);
          regions.clear(); shell = ''; return render();
        }
        default: return;
      }
    }
    if (act && act.startsWith('ck-')) {
      const code = codeStore.get();
      const reRender = () => { regions.delete('ck-corpo'); render(); };
      ck.erro = '';
      switch (act) {
        case 'ck-consent': ck.consent = !ck.consent; return reRender();
        case 'ck-voltar': ck.passo = Math.max(1, ck.passo - 1); return reRender();
        case 'ck-avancar': {
          if (ck.passo === 1) {
            if ((ck.nome || '').trim().length < 2) ck.erro = 'Informe o seu nome';
            else if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test((ck.contato || '').trim()) && (ck.contato || '').replace(/\D/g, '').length < 10) ck.erro = 'Informe um e-mail ou celular válido';
            else if (!ck.consent) ck.erro = 'É preciso autorizar o uso do nome e do contato nesta partida';
            else ck.passo = 2;
          } else if (ck.passo === 2) {
            if (!ck.papeis.length) ck.erro = 'Escolha pelo menos um papel'; else ck.passo = 3;
          }
          return reRender();
        }
        case 'ck-papel': { const v = t.dataset.v; ck.papeis = ck.papeis.includes(v) ? ck.papeis.filter(x => x !== v) : [...ck.papeis, v]; return reRender(); }
        case 'ck-quer': ck.querIA = t.dataset.v === '1'; if (!ck.querIA) { ck.ia = null; ck.funcao = null; } return reRender();
        case 'ck-ia': ck.ia = t.dataset.v; return reRender();
        case 'ck-funcao': ck.funcao = t.dataset.v; return reRender();
        case 'ck-concluir': {
          if (ck.querIA === null) { ck.erro = 'Responda se vai pilotar uma IA'; return reRender(); }
          if (ck.querIA && (!ck.ia || !ck.funcao)) { ck.erro = 'Escolha a IA e a função dela na mesa'; return reRender(); }
          ck.enviando = true; reRender();
          r = await emit('mesa:checkin-pessoa', { nome: ck.nome, contato: ck.contato, consent: ck.consent, papeis: ck.papeis, ia: ck.querIA ? ck.ia : null, funcao: ck.querIA ? ck.funcao : null });
          ck.enviando = false;
          if (!r.ok) { ck.erro = r.erro || 'Não foi possível fazer o check-in'; return reRender(); }
          partStore.set(code, { pid: r.pid, token: r.token });
          hello = { code, pid: r.pid, token: r.token };
          toast(r.retomado ? 'Bem-vindo de volta à mesa' : 'Check-in salvo');
          return reRender();
        }
        case 'ck-copiar-pedido': return copy((S && S.mesa && S.mesa.eu && S.mesa.eu.checkinIA) || '');
        case 'ck-copiar-link': return copy(t.dataset.v || '');
        case 'ck-confirmar': {
          if ((ck.colado || '').trim().length < 20) { ck.erro = 'Cole a resposta da IA'; toast('Cole a resposta da IA'); return reRender(); }
          r = await emit('mesa:ia-confirmar', { text: ck.colado, via: 'colado' });
          if (!r.ok) { toast(r.erro || 'Não foi possível confirmar'); return; }
          ck.resultado = r;
          if (r.ok && r.checks && r.checks.every(c => c.ok)) { ck.mostrarOk = true; ck.colado = ''; }
          return reRender();
        }
        case 'ck-reabrir': delete ck.pular[code]; regions.clear(); shell = ''; return render();
        case 'ck-pular': ck.pular[code] = true; regions.clear(); shell = ''; return render();
        case 'ck-ir-mesa': ck.mostrarOk = false; ck.resultado = null; regions.clear(); shell = ''; return render();
        default: return;
      }
    }
    switch (act) {
      case 'mcp-exec-checkin':
      case 'mcp-exec-rascunho':
      case 'mcp-exec-decisao': {
        const acaoMcp = act.replace('mcp-exec-', '');
        mcpExec.rodando = acaoMcp; mcpExec.erro = ''; regions.clear(); render();
        r = await emit('mesa:mcp-executar', { acao: acaoMcp });
        mcpExec.rodando = '';
        if (!r || !r.ok) {
          mcpExec.erro = (r && r.erro) || 'Não foi possível executar via conector MCP';
          toast(mcpExec.erro);
        } else {
          if (acaoMcp === 'checkin') {
            ck.resultado = r;
            ck.mostrarOk = true;
            toast('Check-in da IA confirmado pelo conector MCP');
          } else if (acaoMcp === 'rascunho') {
            toast(`Rascunho "${r.nome}" enviado à Inbox pelo conector MCP`);
          } else if (acaoMcp === 'decisao') {
            toast(`Proposta enviada via conector MCP: "${r.opcao}"`);
          }
        }
        regions.clear(); return render();
      }
      case 'mcp-testar': {
        const o = owner.get(); if (!o) return toast('Sala não encontrada');
        mcpTeste.rodando = true; mcpTeste.erro = ''; render();
        try {
          const resp = await fetch(`/api/rooms/${encodeURIComponent(o.id)}/mcp-teste`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-owner-key': o.key }, body: '{}' });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.passos) throw new Error(data.erro || `Teste indisponível (HTTP ${resp.status})`);
          mcpTeste.r = data;
        } catch (e) { mcpTeste.erro = e.message; mcpTeste.r = null; }
        mcpTeste.rodando = false; return render();
      }
      case 'not-auto': { r = await emit('admin:noticia', { acao: 'auto', valor: !!t.checked }); if (!r.ok) toast(r.erro || 'Não foi possível'); return; }
      case 'not-pub': case 'not-pular': case 'not-segurar': {
        r = await emit('admin:noticia', { acao: { 'not-pub': 'publicar', 'not-pular': 'pular', 'not-segurar': 'segurar' }[act], id: t.dataset.v });
        toast(r.ok ? ({ 'not-pub': 'Notícia publicada no telão e nas mesas', 'not-pular': 'Notícia retirada da fila', 'not-segurar': 'Fila atualizada' })[act] : (r.erro || 'Não foi possível'));
        return;
      }
      case 'not-gerar': { t.disabled = true; r = await emit('admin:noticia', { acao: 'gerar' }); t.disabled = false; toast(r.ok ? 'Nova notícia na fila' : (r.erro || 'Não foi possível gerar')); return; }
      case 'not-escrever': {
        const tipo = (document.getElementById('not-tipo') || {}).value; const titulo = (document.getElementById('not-tit') || {}).value || ''; const texto = (document.getElementById('not-txt') || {}).value || '';
        r = await emit('admin:noticia', { acao: 'escrever', tipo, titulo, texto });
        if (r.ok) { toast('Notícia publicada'); const a1 = document.getElementById('not-tit'); const a2 = document.getElementById('not-txt'); if (a1) a1.value = ''; if (a2) a2.value = ''; }
        else toast(r.erro || 'Não foi possível publicar');
        return;
      }
      case 'wiz-ir':
      case 'wiz-voltar':
      case 'wiz-proximo':
      case 'wiz-concluir': {
        if (!S || !S.mesa) return;
        const k = stageAreaKey(S.mesa); const at = wizPasso[k] || 0;
        if (act === 'wiz-ir') wizPasso[k] = Number(t.dataset.v) || 0;
        else if (act === 'wiz-voltar') wizPasso[k] = Math.max(0, at - 1);
        else if (act === 'wiz-proximo') wizPasso[k] = Math.min(3, at + 1);
        else { wizConcluido[k] = true; toast('Etapa concluída pela mesa'); }
        regions.delete('m-main'); render();
        const alvo = document.querySelector('#m-main .etapa-cabeca') || document.getElementById('wiz-corpo'); if (alvo) alvo.scrollIntoView({ block: 'start' });
        return;
      }
      case 'not-fechar': { const x = document.getElementById('not-popup'); if (x) x.remove(); return; }
      case 'not-ler': {
        const x = document.getElementById('not-popup'); if (x) x.remove();
        emit('mesa:noticia-aberta', { id: t.dataset.v });
        if (S && S.mesa) { wizPasso[stageAreaKey(S.mesa)] = 0; regions.delete('m-main'); render(); }
        const card = document.querySelector('.wiz-noticias'); if (card) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      case 'cond-aguardar':
      case 'cond-continuar': {
        const m = document.getElementById('cond-modal'); if (m) m.querySelectorAll('button').forEach(b => { b.disabled = true; });
        r = await emit('admin:conducao', { acao: act === 'cond-aguardar' ? 'aguardar' : 'continuar' });
        if (!r.ok) { toast(r.erro || 'Não foi possível'); if (m) m.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
        else toast(act === 'cond-aguardar' ? 'Mais tempo para a etapa' : 'Etapa avançada');
        return;
      }
      case 'cond-auto': {
        r = await emit('admin:direcao', { autoConducao: !!t.checked });
        toast(r.ok ? (t.checked ? 'Condução automática ligada' : 'Condução automática desligada') : (r.erro || 'Não foi possível'));
        return;
      }
      case 'dir-salvar': {
        const nome = (document.getElementById('dir-nome') || {}).value || 'CEO';
        const substituta = (document.getElementById('dir-sub') || {}).value || null;
        const segunda = (document.getElementById('dir-seg') || {}).value || null;
        r = await emit('admin:direcao', { nome, substituta, segunda });
        toast(r.ok ? 'Direção salva' : (r.erro || 'Não foi possível salvar'));
        return;
      }
      case 'dir-passar':
      case 'dir-retomar': {
        const d = (S.ownerView && S.ownerView.direcao) || {};
        r = await emit('admin:direcao', { exercidaPor: act === 'dir-retomar' ? 'mediador' : d.substituta });
        toast(r.ok ? (act === 'dir-retomar' ? 'Você retomou a direção' : 'Direção passada para a mesa substituta') : (r.erro || 'Não foi possível'));
        return;
      }
      case 'dcen-nova': {
        const md = S.modelo || {}; const pre = ((md.objeto && (md.objeto.agrupador || md.objeto)) || {}).prefixo || 'OBJ';
        const usados = new Set([...(md.chavesDirecao || []), ...Object.keys(S.decisions || {}), ...dcenNovas]);
        let n = 1; while (usados.has(`${pre}-${String(n).padStart(3, '0')}`)) n += 1;
        dcenNovas.push(`${pre}-${String(n).padStart(3, '0')}`); regions.clear(); return render();
      }
      case 'dir-registrar': {
        if (ehCenarioS(S)) {
          const rows = linhasDecisaoCenario();
          if (!rows.length) { toast('Escolha a decisão de pelo menos uma linha'); return; }
          t.disabled = true; r = await emit('mesa:decisoes-direcao', { rows }); t.disabled = false;
          if (r.ok) { Object.keys(dcenDraft).forEach(k => delete dcenDraft[k]); dcenNovas = []; toast('Decisões da direção registradas com o selo de substituição'); }
          else toast(r.erro || 'Não foi possível registrar');
          return;
        }
        const rows = Object.entries(dirDraft).filter(([, v]) => v).map(([pedido, decisao]) => ({ pedido, decisao, margem: '' }));
        if (!rows.length) { toast('Escolha a decisão de pelo menos um pedido'); return; }
        t.disabled = true; r = await emit('mesa:decisoes-direcao', { rows }); t.disabled = false;
        if (r.ok) { Object.keys(dirDraft).forEach(k => delete dirDraft[k]); toast('Decisões da direção registradas com o selo de substituição'); }
        else toast(r.erro || 'Não foi possível registrar');
        return;
      }
      case 'ib-enviar': {
        if ((inboxDraft.conteudo || '').trim().length < 10) { toast('Cole o conteúdo do rascunho'); return; }
        r = await emit('mesa:rascunho', { nome: inboxDraft.nome, conteudo: inboxDraft.conteudo });
        if (r.ok) { inboxDraft.nome = ''; inboxDraft.conteudo = ''; regions.delete('m-main'); toast('Rascunho na Inbox. O Auditor revisa.'); }
        else toast(r.erro || 'Não foi possível enviar');
        return;
      }
      case 'ib-aprovar':
      case 'ib-devolver': {
        const motivoEl = document.getElementById('ib-motivo-' + t.dataset.v);
        const motivo = act === 'ib-devolver' && motivoEl ? (motivoEl.value || '').slice(0, 300) : '';
        r = await emit('mesa:inbox-revisar', { id: t.dataset.v, aprovar: act === 'ib-aprovar', motivo });
        toast(r.ok ? (act === 'ib-aprovar' ? 'Rascunho aprovado. O Guardião publica.' : 'Rascunho devolvido') : (r.erro || 'Não foi possível'));
        return;
      }
      case 'gr-confirmar':
      case 'gr-recusar': {
        t.disabled = true;
        r = await emit('mesa:gravacao-decidir', { id: t.dataset.v, confirmar: act === 'gr-confirmar' });
        t.disabled = false;
        toast(r.ok ? (act === 'gr-confirmar' ? `Gravado no Company Brain${r.rascunho && r.rascunho.versao ? ` (versão ${r.rascunho.versao})` : ''}` : 'Gravação recusada') : (r.erro || 'Não foi possível'));
        return;
      }
      case 'gr-reverter': {
        const ok = await confirmDialog({ title: `Voltar "${t.dataset.v}" à versão anterior?`, message: 'O conteúdo atual continua no histórico e a volta fica registrada na auditoria.', confirmLabel: 'Voltar à versão anterior', cancelLabel: 'Cancelar' });
        if (!ok) return;
        r = await emit('mesa:versao-reverter', { nome: t.dataset.v });
        toast(r.ok ? `Arquivo voltou à versão anterior (agora versão ${r.reversao.versao})` : (r.erro || 'Não foi possível'));
        return;
      }
      case 'ib-publicar': {
        t.disabled = true; r = await emit('mesa:inbox-publicar', { id: t.dataset.v }); t.disabled = false;
        toast(r.ok ? 'Publicado no Company Brain' : (r.erro || 'Não foi possível publicar'));
        return;
      }
      case 'dl-op': decLink.o = Number(t.dataset.v); regions.delete('dl-corpo'); render(); return;
      case 'dl-confirmar': {
        const i = decLink.info; if (!i || decLink.o === null) return;
        const part = partStore.get(i.code) || {};
        decLink.enviando = true; regions.delete('dl-corpo'); render();
        try {
          const j = await (await fetch('/api/decisao-link/' + encodeURIComponent(decLink.token), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: decLink.o, pid: part.pid, ptoken: part.token }) })).json();
          if (j.ok) decLink.feito = j; else toast(j.erro || 'Não foi possível confirmar');
        } catch { toast('Sem conexão com o servidor'); }
        decLink.enviando = false; regions.delete('dl-corpo'); render();
        return;
      }
      case 'assumir-lideranca': {
        r = await emit('mesa:assumir-lideranca');
        toast(r.ok ? 'Você assumiu a liderança da mesa' : (r.erro || 'Não foi possível assumir'));
        return;
      }
      case 'confirmar-proposta': {
        r = await emit('mesa:confirmar-proposta');
        toast(r.ok ? 'Decisão confirmada' : (r.erro || 'Não foi possível confirmar'));
        return;
      }
      case 'cloud-save': {
        const o = owner.get();
        if (!S || !S.persist || !o) return toast('Sala ainda não pronta para salvar');
        const orig = t.textContent;
        t.disabled = true; t.textContent = 'Salvando…';
        await persistRoomNow(S.persist, o.key, { silent: false });
        dbGames.loaded = false;
        t.disabled = false; t.textContent = orig;
        return;
      }
      case 'reload-games': await refreshSavedGames(true); return;
      case 'start':
      case 'next':
      case 'prev': {
        if (stageActionBusy || (S && S.game && S.game.stageBusy) || Date.now() < stageActionCooldownUntil) return;
        stageActionBusy = act;
        render();
        try {
          r = await emit(`admin:${act}`);
          if (act === 'start' && r && r.ok) ownerTab = 'controle';
        } finally {
          stageActionBusy = null;
          stageActionCooldownUntil = Date.now() + 500;
          render();
        }
        break;
      }
      case 'pause': if (stageActionBusy) return; r = await emit('admin:pause'); break;
      case 'resume': if (stageActionBusy) return; r = await emit('admin:resume'); break;
      case 'scan': r = await emit('admin:scan'); if (r.ok) toast('Company Brain lido'); break;
      case 'synthetic': {
        const orig = t.textContent;
        t.disabled = true; t.textContent = 'Gerando dados sintéticos…';
        r = await emit('admin:synthetic');
        t.disabled = false; t.textContent = orig;
        if (r.ok) toast(r.generated && r.generated.length ? `${r.generated.length} arquivo(s) sintético(s) gerado(s) para a etapa` : 'Todas as mesas sintéticas já possuem entregas nesta etapa');
        break;
      }
      case 'infer': {
        const orig = t.textContent;
        t.disabled = true; t.textContent = 'Inferindo com Gemini…';
        r = await emit('admin:infer');
        t.disabled = false; t.textContent = orig;
        if (r.ok) toast('Indicadores atualizados com IA Gemini');
        break;
      }
      case 'seed': {
        if (S && S.storage && S.storage.provider === 'gdrive') {
          const ok = await confirmDialog({
            title: S.storage.seeded ? 'Recriar arquivos iniciais no Google Drive?' : 'Criar estrutura do Company Brain no Google Drive?',
            message: `Esta ação criará (ou atualizará) as pastas e arquivos iniciais dentro de "${S.storage.root || 'Meu Drive'}".`,
            details: [
              `Pastas: 00_Conhecimento, ${AREAS.map(k => S.areas[k].pasta).join(', ')}, ${(S.modelo && S.modelo.direcao && S.modelo.direcao.pasta) || '05_Diretoria'}`,
              `Arquivos: o Manual da ${S.room.companyName || 'AfroConnect'}, LEIA-ME.md e kits das mesas (_kit_*.md)`,
            ],
            confirmLabel: S.storage.seeded ? 'Confirmar e recriar no Drive' : 'Confirmar e criar no Drive',
            cancelLabel: 'Cancelar',
          });
          if (!ok) return;
        }
        const orig = t.textContent;
        t.disabled = true; t.textContent = 'Gravando...';
        r = await emit('admin:seed');
        t.disabled = false; t.textContent = orig;
        if (r.ok) toast('Estrutura criada no Company Brain');
        break;
      }
      case 'conn-gdrive': await gdriveConnectRoom({ forceConsent: false }); return;
      case 'gdrive-refresh': await gdriveRefreshRoomToken(); return;
      case 'gdrive-browse': await gdriveBrowseFolders(); return;
      case 'gdrive-clear-folder': gdriveUi.selectedFolder = null; render(); return;
      case 'gdrive-toggle-upload': gdriveUi.uploadOpen = !gdriveUi.uploadOpen; render(); return;
      case 'gdrive-upload': {
        const o = owner.get();
        if (!o) return;
        const folder = (document.getElementById('gdrive-up-folder')?.value || gdriveUi.uploadArea || '00_Conhecimento').trim();
        const rawName = (document.getElementById('gdrive-up-name')?.value || gdriveUi.uploadName || '').trim();
        const content = (document.getElementById('gdrive-up-content')?.value || gdriveUi.uploadContent || '').trim();
        if (!rawName) return toast('Informe o nome do arquivo antes de salvar no Google Drive.');
        if (!content) return toast('Escreva ou cole o conteúdo do arquivo antes de salvar.');
        const safeName = rawName.replace(/[\\/:*?"<>|]+/g, ' ').trim();
        const fname = /\.[a-z0-9]{2,4}$/i.test(safeName) ? safeName : `${safeName}.md`;
        const relPath = `${folder}/${fname}`;
        const exists = (S.files || []).some(f => f.path === relPath);
        const ok = await confirmDialog({
          title: exists ? 'Substituir arquivo existente no Google Drive?' : 'Salvar novo arquivo no Google Drive?',
          message: exists
            ? 'Já existe um arquivo com este nome na pasta selecionada. Deseja sobrescrever o conteúdo no Google Drive?'
            : `Este arquivo será criado dentro da pasta "${S.storage.root || 'Meu Drive'}".`,
          details: [relPath],
          confirmLabel: exists ? 'Confirmar e sobrescrever' : 'Confirmar e salvar no Drive',
          cancelLabel: 'Cancelar',
        });
        if (!ok) return;
        gdriveUi.busy = true;
        render();
        try {
          const headers = { 'content-type': 'application/json', 'x-owner-key': o.key };
          const tok = window.CompanyBrainDrive && window.CompanyBrainDrive.getToken();
          if (tok) headers.authorization = `Bearer ${tok}`;
          const resp = await fetch(`/api/rooms/${encodeURIComponent(o.id)}/gdrive/upload`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ relPath, content }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.ok) throw new Error(data.erro || 'Não foi possível salvar no Google Drive.');
          gdriveUi.uploadName = '';
          gdriveUi.uploadContent = '';
          gdriveUi.uploadOpen = false;
          toast(`Arquivo salvo no Google Drive: ${relPath}`);
        } catch (err) {
          toast(err && err.message ? err.message : 'Erro ao salvar no Google Drive.');
        } finally {
          gdriveUi.busy = false;
          render();
        }
        return;
      }
      case 'conn-local': r = await emit('admin:storage', { provider: 'local', config: { folder: document.getElementById('local-folder').value } }); if (r.ok) toast('Pasta conectada'); break;
      case 'banco-modo': bancoUi.modo = t.dataset.v; return render();
      case 'conn-banco': { const cb = (config && config.companyBrainDb) || {}; const modo = bancoUi.modo || (S.storage.provider === 'banco' && S.storage.config && S.storage.config.modo) || (cb.vetorDisponivel ? 'vetorizado' : 'texto'); r = await emit('admin:storage', { provider: 'banco', config: { modo } }); if (r.ok) toast(`Company Brain no banco, modo ${modo === 'vetorizado' ? 'vetorizado' : 'texto'}`); break; }
      case 'conn-github': t.disabled = true; r = await emit('admin:storage', { provider: 'github', config: { repo: document.getElementById('gh-repo').value.trim(), branch: document.getElementById('gh-branch').value.trim(), basePath: document.getElementById('gh-base').value.trim() }, token: document.getElementById('gh-token').value.trim() || undefined }); t.disabled = false; if (r.ok) toast('GitHub conectado'); break;
      case 'decisions': {
        if (ehCenarioS(S)) {
          const rows = linhasDecisaoCenario();
          if (!rows.length) return toast('Escolha a decisão de pelo menos uma linha');
          t.disabled = true; r = await emit('admin:decisions', { rows }); t.disabled = false;
          if (r.ok) { Object.keys(dcenDraft).forEach(k => delete dcenDraft[k]); dcenNovas = []; toast('Decisões gravadas no Company Brain'); }
          break;
        }
        const rows = (S.orders || []).map(o => { const d = decisions[o.pedido] || {}; const cur = S.decisions[o.pedido] || {}; const sel = document.querySelector(`[data-dec="${o.pedido}"]`); const inp = document.querySelector(`[data-decm="${o.pedido}"]`); return { pedido: o.pedido, decisao: sel ? sel.value : (d.decisao || cur.decisao), margem: inp ? inp.value : d.margem }; }).filter(x => x.decisao);
        if (!rows.length) return toast('Escolha ao menos uma decisão');
        if (S && S.storage && S.storage.provider === 'gdrive') {
          const ok = await confirmDialog({
            title: 'Gravar decisões do CEO no Google Drive?',
            message: `Esta ação criará ou atualizará a ata de decisões de ${(S.direcao && S.direcao.nome) || 'CEO'} na pasta ${(S.modelo && S.modelo.direcao && S.modelo.direcao.pasta) || '05_Diretoria'} do Google Drive.`,
            details: rows.map(x => `${x.pedido}: ${x.decisao}${x.margem !== '' && x.margem !== undefined ? ` (margem ${x.margem}%)` : ''}`),
            confirmLabel: 'Confirmar e gravar no Drive',
            cancelLabel: 'Cancelar',
          });
          if (!ok) return;
        }
        t.disabled = true; r = await emit('admin:decisions', { rows }); t.disabled = false;
        if (r.ok) { Object.keys(decisions).forEach(k => delete decisions[k]); toast('Decisões gravadas no Company Brain'); }
        break;
      }
      case 'telao-grafo': r = await emit('admin:telaoGrafo', { on: !S.game.telaoGrafo }); break;
      case 'apresentacao': window.CompanyBrainApresentacao.abrir(); return;
      case 'rag-nova': rag.hist = []; rag.res = null; rag.q = ''; regions.clear(); return render();
      case 'extra-agora': case 'extra-fila': {
        const ativas = AREAS.filter(k => S.mesas[k].active);
        const alvos = ativas.filter(k => extraForm.alvos[k] !== false);
        if (!extraForm.titulo.trim()) return toast('Dê um título à rodada extra');
        if (!alvos.length) return toast('Escolha ao menos uma mesa do alvo');
        if (act === 'extra-agora') {
          const ok = await confirmDialog({
            title: `Lançar agora "${extraForm.titulo}"?`,
            message: 'Todas as telas conectadas mudarão imediatamente para esta rodada extra.',
            confirmLabel: 'Lançar agora',
            cancelLabel: 'Cancelar',
          });
          if (!ok) return;
        }
        t.disabled = true;
        r = await emit('admin:extra', { modelo: extraForm.modelo, titulo: extraForm.titulo, geral: extraForm.geral, todas: extraForm.todas, pergunta: extraForm.pergunta, min: extraForm.min, registro: extraForm.registro, alvos: alvos.length === ativas.length ? [] : alvos, areas: extraForm.areas, quando: act === 'extra-agora' ? 'agora' : 'fila' });
        t.disabled = false;
        if (r.ok) { const n = r.stage && r.stage.extra ? r.stage.extra.n : ''; toast(act === 'extra-agora' ? `Rodada extra ${n} lançada` : `Rodada extra ${n} na fila`); loadModelo(''); regions.delete('s-corpo'); }
        break;
      }
      case 'ctx': r = await emit('ctx'); if (r.ok) await copy(r.text); return;
      case 'mscan': {
        const orig = t.textContent;
        t.disabled = true; t.textContent = 'Verificando…';
        r = await emit('mesa:scan');
        t.disabled = false; t.textContent = orig;
        if (r.ok) {
          if (r.error) toast('Erro ao ler Company Brain: ' + r.error);
          else if (S && S.stage && S.stage.id === 'prova1') toast(r.checkinOk ? 'Check-in encontrado no Company Brain!' : 'Leitura concluída · arquivo de check-in ainda não encontrado.');
          else toast('Leitura do Company Brain atualizada');
        } else toast(r.erro || 'Não foi possível ler o Company Brain');
        return;
      }
      case 'save-checkin': {
        const ta = document.getElementById('checkin-texto');
        const text = (ta ? ta.value : (S && S.mesa ? (getCheckinDraft(S.mesa).texto || '') : '')).trim();
        if (text.length < 15) { toast('Cole primeiro a resposta gerada pela IA no Passo 03.'); ta?.focus(); return; }
        if (S && S.storage && S.storage.provider === 'gdrive' && S.mesa) {
          const ok = await confirmDialog({
            title: 'Salvar check-in no Google Drive?',
            message: 'O arquivo de check-in da mesa será gravado (ou atualizado) na pasta da sua área no Google Drive.',
            details: [`${S.mesa.pasta}/${S.mesa.checkinFile || `00 - Check-in Mesa ${S.mesa.n}.md`}`],
            confirmLabel: 'Confirmar e salvar no Drive',
            cancelLabel: 'Cancelar',
          });
          if (!ok) return;
        }
        const orig = t.textContent;
        t.disabled = true; t.textContent = 'Salvando no Company Brain…';
        r = await emit('mesa:checkin', { text });
        t.disabled = false; t.textContent = orig;
        if (r.ok) {
          if (S && S.mesa) setCheckinDraft(S.mesa, { texto: '' });
          if (ta) ta.value = '';
          render();
          toast(`Check-in salvo em ${r.path || 'Company Brain'}!`);
        }
        break;
      }
      case 'scroll-planb': {
        const el = document.getElementById('planb-panel');
        if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); document.getElementById('pb-texto')?.focus(); }
        return;
      }
      case 'edit-decisao': {
        if (S && S.mesa) {
          const key = stageAreaKey(S.mesa);
          decisaoDraft[key] = { ...(decisaoDraft[key] || {}), editing: true };
          render();
        }
        return;
      }
      case 'cancel-decisao': {
        if (S && S.mesa) {
          const key = stageAreaKey(S.mesa);
          if (decisaoDraft[key]) decisaoDraft[key].editing = false;
          render();
        }
        return;
      }
      case 'save-decisao': {
        if (!S || !S.mesa) return;
        const ins = S.mesa.instr || {};
        const dec = ins.decisao || {};
        const opcoes = Array.isArray(dec.opcoes) ? dec.opcoes : [];
        const checked = document.querySelector('input[name="dec-opt"]:checked');
        const txtEl = document.getElementById('dec-texto');
        const pqEl = document.getElementById('dec-porque');
        const opcao = checked ? checked.value : '';
        const texto = txtEl ? txtEl.value.trim() : opcao;
        const porque = pqEl ? pqEl.value.trim() : '';
        if (opcoes.length && !opcao) return toast('Escolha uma das opções da decisão do time antes de registrar.');
        if (!opcoes.length && !texto) { toast('Escreva a decisão do time antes de registrar.'); txtEl?.focus(); return; }
        if (S.storage && S.storage.provider === 'gdrive') {
          const ok = await confirmDialog({
            title: 'Registrar decisão do time no Google Drive?',
            message: 'A decisão da mesa será salva em "Decisões do time" na pasta da sua área no Google Drive.',
            details: [`Decisão: ${opcao || texto}`, ...(porque ? [`Motivo: ${porque}`] : [])],
            confirmLabel: 'Confirmar e registrar',
            cancelLabel: 'Cancelar',
          });
          if (!ok) return;
        }
        const orig = t.textContent;
        t.disabled = true; t.textContent = 'Registrando…';
        r = await emit('mesa:decisao', { opcao: opcao || texto, texto, porque });
        t.disabled = false; t.textContent = orig;
        if (r.ok) {
          const key = stageAreaKey(S.mesa);
          delete decisaoDraft[key];
          toast(r.proposta ? 'Proposta enviada. A liderança confirma a decisão.' : 'Decisão registrada! O Prompt da Parte 2 já foi preenchido.');
        } else toast(r.erro || 'Não foi possível registrar a decisão');
        break;
      }
      case 'planB-ai':
      case 'planB': {
        const useAi = act === 'planB-ai';
        const nomeEl = document.getElementById('pb-nome');
        const textEl = document.getElementById('pb-texto');
        const text = (textEl ? textEl.value : '').trim();
        if (!text) { toast('Cole o texto gerado pela IA antes de salvar.'); textEl?.focus(); return; }
        const manualName = !useAi && nomeEl ? nomeEl.value.trim() : '';
        if (S && S.storage && S.storage.provider === 'gdrive' && S.mesa) {
          const expected = (S.mesa.instr && S.mesa.instr.salvar) || [];
          const details = useAi
            ? (expected.length ? expected.map(x => `${S.mesa.pasta}/${x.nome}`) : [`Pasta destino: ${S.mesa.pasta}`])
            : [`${S.mesa.pasta}/${manualName || (expected[0] && expected[0].nome) || 'Arquivo.md'}`];
          const ok = await confirmDialog({
            title: useAi ? 'Organizar com IA e salvar no Google Drive?' : 'Salvar arquivo no Google Drive?',
            message: useAi
              ? 'A IA do aplicativo vai estruturar o texto colado nos arquivos esperados desta rodada e salvá-los na pasta da sua mesa no Google Drive.'
              : 'O conteúdo colado será salvo (ou sobrescrito) na pasta da sua mesa no Google Drive.',
            details,
            confirmLabel: useAi ? 'Confirmar, organizar e salvar' : 'Confirmar e salvar no Drive',
            cancelLabel: 'Cancelar',
          });
          if (!ok) return;
        }
        const key = stageAreaKey(S.mesa);
        planBState.busy = true;
        render();
        r = await emit('mesa:planB', { name: manualName, text, useAi });
        planBState.busy = false;
        if (r.ok) {
          if (S && S.mesa) delete planBDraft[S.mesa.key];
          planBState.last[key] = { ok: true, mode: r.mode, model: r.model, resumo: r.resumo, saved: r.saved || [], at: Date.now() };
          render();
          const n = (r.saved || []).length || 1;
          toast(useAi ? `IA organizou e salvou ${n} arquivo(s) no Second Brain!` : `Salvo ${n} arquivo(s) no Second Brain!`);
        } else {
          planBState.last[key] = { ok: false, error: r.erro || 'Não foi possível salvar no Second Brain.', at: Date.now() };
          render();
        }
        break;
      }
      case 'solo': {
        const res = await (await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Jogo em casa', areas: AREAS, planB: true }) })).json();
        owner.set({ id: res.id, key: res.ownerKey, name: 'Jogo em casa' });
        if (res.persist) {
          await persistRoomNow(res.persist, res.ownerKey, { silent: true });
          dbGames.loaded = false;
        }
        ownerTab = 'setup'; provSel = 'local'; go('sala'); return;
      }
      default: return;
    }
    if (r && !r.ok) toast(r.erro || 'Não foi possível concluir');
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'gdrive-up-folder') { gdriveUi.uploadArea = t.value; return; }
    if (t.name === 'dec-opt' && S && S.mesa) {
      const key = stageAreaKey(S.mesa);
      decisaoDraft[key] = { ...(decisaoDraft[key] || {}), opcao: t.value, texto: t.value };
      return;
    }
    if (t.dataset.setupStep && S && S.mesa) { toggleSetupDone(S.mesa, t.dataset.setupStep); render(); return; }
    if (t.dataset.dec) { decisions[t.dataset.dec] = { ...(decisions[t.dataset.dec] || {}), decisao: t.value }; }
    if (t.dataset.dirdec) dirDraft[t.dataset.dirdec] = t.value;
    if (t.dataset.dcen) dcenDraft[t.dataset.dcen] = t.value;
    if (t.dataset.areaToggle) { const r = await emit('admin:areas', { [t.dataset.areaToggle]: t.checked }); if (!r.ok) toast(r.erro); }
    if (t.dataset.actCheck === 'planB') { const r = await emit('admin:planB', { on: t.checked }); if (!r.ok) toast(r.erro); }
    if (t.dataset.ex === 'registro') extraForm.registro = t.checked;
    if (t.dataset.exAlvo) extraForm.alvos[t.dataset.exAlvo] = t.checked;
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'ck-nome') ck.nome = t.value;
    if (t.id === 'ck-contato') ck.contato = t.value;
    if (t.id === 'ck-colado') ck.colado = t.value;
    if (t.id === 'ib-nome') inboxDraft.nome = t.value;
    if (t.id === 'ib-conteudo') inboxDraft.conteudo = t.value;
    if (t.id === 'root-gdrive') gdriveUi.rootNameDraft = t.value;
    if (t.id === 'gdrive-folder-search') gdriveUi.search = t.value;
    if (t.id === 'gdrive-up-name') gdriveUi.uploadName = t.value;
    if (t.id === 'gdrive-up-content') gdriveUi.uploadContent = t.value;
    if (t.dataset.ex && t.type !== 'checkbox') extraForm[t.dataset.ex] = t.dataset.ex === 'min' ? Number(t.value) : t.value;
    if (t.dataset.exArea) extraForm.areas[t.dataset.exArea] = t.value;
    if ((t.id === 'dec-texto' || t.id === 'dec-porque') && S && S.mesa) {
      const key = stageAreaKey(S.mesa);
      decisaoDraft[key] = { ...(decisaoDraft[key] || {}), [t.id === 'dec-texto' ? 'texto' : 'porque']: t.value };
    }
    if (t.dataset.decm) decisions[t.dataset.decm] = { ...(decisions[t.dataset.decm] || {}), margem: t.value };
    if (t.dataset.dcen) dcenDraft[t.dataset.dcen] = t.value;
    if (t.id === 'rag-q') rag.q = t.value;
    if (t.id === 'prova1-sem-ctx' && S && S.mesa) {
      setProva1Note(S.mesa, t.value);
      const prev = document.getElementById('prova1-action-preview');
      if (prev) prev.textContent = buildProva1ActionText(S.mesa);
    }
    if ((t.id === 'checkin-ia' || t.id === 'checkin-papeis' || t.id === 'checkin-texto') && S && S.mesa) {
      const key = t.id === 'checkin-ia' ? 'ia' : t.id === 'checkin-papeis' ? 'papeis' : 'texto';
      setCheckinDraft(S.mesa, { [key]: t.value });
      if (key !== 'texto') {
        const prev = document.getElementById('checkin-prompt-preview');
        if (prev) prev.textContent = buildCheckinPromptText(S.mesa);
      }
    }
    if ((t.id === 'pb-nome' || t.id === 'pb-texto') && S && S.mesa) {
      planBDraft[S.mesa.key] = { ...(planBDraft[S.mesa.key] || {}), [t.id === 'pb-nome' ? 'nome' : 'texto']: t.value };
    }
  });
  document.addEventListener('submit', e => { if (e.target.id === 'rag-form') { e.preventDefault(); doRag(); } });
  async function doRag() {
    if (!rag.q.trim()) return toast('Escreva uma pergunta');
    rag.busy = true; render();
    rag.hist = rag.hist || [];
    const r = await emit('rag', { q: rag.q, llm: true, historico: rag.hist.slice(-3) });
    rag.busy = false; rag.res = r.ok ? r : null; if (!r.ok) toast(r.erro);
    if (r.ok && r.answer) rag.hist = [...rag.hist, { pergunta: rag.q, resposta: r.answer }].slice(-4);
    regions.clear(); render();
  }

  render();
})();
