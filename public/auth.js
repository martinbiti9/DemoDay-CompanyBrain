/* Autenticação Google (Firebase Auth) + Cadastro de Leads Corporativos (Cloud Firestore) */
import { initializeApp } from '/vendor/firebase/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from '/vendor/firebase/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  query,
  where,
  limit,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from '/vendor/firebase/firebase-firestore.js';

const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

// Sincronizado com firestore.rules e firebase-blueprint.json
const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.com.br',
  'outlook.com',
  'outlook.com.br',
  'live.com',
  'live.com.br',
  'msn.com',
  'yahoo.com',
  'yahoo.com.br',
  'ymail.com',
  'rocketmail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'tutanota.com',
  'tuta.io',
  'zoho.com',
  'yandex.com',
  'gmx.com',
  'gmx.net',
  'mail.com',
  'fastmail.com',
  'uol.com.br',
  'bol.com.br',
  'terra.com.br',
  'ig.com.br',
  'globo.com',
  'globomail.com',
  'r7.com',
  'zipmail.com.br',
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
]);

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const DOMAIN_RE = /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/;

const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function extractDomain(email) {
  const clean = String(email || '').trim().toLowerCase();
  const parts = clean.split('@');
  return parts.length === 2 ? parts[1] : '';
}

function isPublicEmailDomain(domain) {
  return PUBLIC_EMAIL_DOMAINS.has(String(domain || '').trim().toLowerCase());
}

function validateCorporateEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return { ok: false, erro: 'Informe seu e-mail corporativo.' };
  if (email.length < 5 || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, erro: 'Digite um endereço de e-mail válido (ex.: nome@suaempresa.com.br).' };
  }
  const domain = extractDomain(email);
  if (!DOMAIN_RE.test(domain) || domain.length < 4 || domain.length > 120 || domain.includes('..')) {
    return { ok: false, erro: 'O domínio informado não parece válido.' };
  }
  if (isPublicEmailDomain(domain)) {
    return {
      ok: false,
      erro: `O domínio @${domain} é um provedor público. Informe um e-mail corporativo de domínio próprio (diferente de Gmail, Hotmail, Outlook, Yahoo, etc.).`,
    };
  }
  return { ok: true, email, domain };
}

const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-demodaycompanybr-1cd09971-7d2c-4084-8010-9933acdbaf45';

// Escopos OAuth do Google Drive sincronizados com a configuração do app
const DRIVE_SCOPES = Object.freeze([
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
]);

let firebaseApp = null;
let auth = null;
let db = null;
let initialized = false;

// Token OAuth do Google Drive mantido EXCLUSIVAMENTE em memória (nunca em localStorage/sessionStorage)
let cachedDriveAccessToken = null;
let cachedDriveTokenExpiry = 0;

function clearDriveAccessToken() {
  cachedDriveAccessToken = null;
  cachedDriveTokenExpiry = 0;
}

function getDriveAccessToken() {
  if (!cachedDriveAccessToken) return null;
  if (Date.now() >= cachedDriveTokenExpiry) {
    clearDriveAccessToken();
    return null;
  }
  return cachedDriveAccessToken;
}

const listeners = new Set();
const state = {
  status: 'loading', // loading | unauthenticated | needs_onboarding | ready | error
  user: null,
  lead: null,
  role: 'usuario', // 'usuario' | 'admin'
  isAdmin: false,
  error: null,
  busy: false,
  needsCorporateEmail: false,
};

function notify() {
  for (const fn of listeners) {
    try { fn(getState()); } catch (err) { console.error(err); }
  }
}

function getState() {
  return { ...state };
}

function handleFirestoreError(error, operationType, path) {
  const u = auth ? auth.currentUser : null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: u ? u.uid : null,
      email: u ? u.email : null,
      emailVerified: u ? u.emailVerified : null,
      isAnonymous: u ? u.isAnonymous : null,
      tenantId: u ? u.tenantId : null,
      providerInfo: u && Array.isArray(u.providerData)
        ? u.providerData.map(p => ({ providerId: p.providerId, email: p.email }))
        : [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

async function fetchLead(uid) {
  const path = `leads/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'leads', uid));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

async function getIdToken(forceRefresh = false) {
  if (!auth || !auth.currentUser) return '';
  try {
    return await auth.currentUser.getIdToken(forceRefresh);
  } catch (_) {
    return '';
  }
}

async function resolveUserRole(user) {
  const email = String((user && user.email) || '').trim().toLowerCase();
  if (!email) return 'usuario';
  let role = email === 'martin@biti9.com.br' ? 'admin' : 'usuario';

  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/auth/role', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      if (data && (data.role === 'admin' || data.role === 'usuario')) {
        role = data.role;
      }
    }
  } catch (_) { /* fallback para Firestore */ }

  if (db) {
    try {
      const roleRef = doc(db, 'userRoles', email);
      const snap = await getDoc(roleRef);
      if (snap.exists()) {
        const d = snap.data();
        if (d && (d.role === 'admin' || d.role === 'usuario')) {
          role = email === 'martin@biti9.com.br' ? 'admin' : d.role;
        }
      } else {
        await setDoc(roleRef, {
          email,
          role,
          name: (user.displayName || email.split('@')[0]).slice(0, 120),
          uid: (user.uid || '').slice(0, 128),
          domain: extractDomain(email).slice(0, 120),
          updatedAt: serverTimestamp(),
          updatedBy: email,
        });
      }
    } catch (_) { /* regras podem restringir se offline */ }
  }
  return role;
}

async function logAccessEvent(arg1 = {}, arg2 = {}) {
  const opts = typeof arg1 === 'string'
    ? { ...(arg2 || {}), type: arg1 }
    : (arg1 || {});
  const type = opts.type || opts.eventType || 'page_view';
  const route = opts.route || window.location.hash || '#/';
  const roomCode = opts.roomCode || opts.roomId || '';
  const detail = opts.detail || opts.details || '';

  const u = state.user;
  const l = state.lead;
  const email = (l && l.corporateEmail) || (u && u.email) || '';
  const name = (l && l.fullName) || (u && u.displayName) || '';
  const company = (l && (l.companyName || l.company)) || '';
  const domain = (l && (l.domain || l.corporateDomain)) || extractDomain(email) || '';
  const role = state.role || 'visitante';

  try {
    const headers = { 'Content-Type': 'application/json' };
    const token = await getIdToken(false);
    if (token) headers.Authorization = `Bearer ${token}`;
    fetch('/api/access-events', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        type,
        email,
        name,
        company,
        domain,
        role,
        route,
        roomCode,
        detail,
      }),
    }).catch(() => {});
  } catch (_) {}

  if (db && auth && auth.currentUser && email) {
    try {
      const logId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const payload = {
        type: String(type || 'page_view').slice(0, 60),
        uid: auth.currentUser.uid,
        email: email.slice(0, 160),
        name: String(name || '').slice(0, 120),
        company: String(company || '').slice(0, 140),
        domain: String(domain || '').slice(0, 120),
        role: String(role || 'usuario').slice(0, 40),
        route: String(route || window.location.hash || '#/').slice(0, 160),
        roomCode: String(roomCode || '').slice(0, 20),
        detail: String(detail || '').slice(0, 300),
        createdAt: serverTimestamp(),
      };
      setDoc(doc(db, 'accessLogs', logId), payload).catch(() => {});
    } catch (_) {}
  }
}

async function init() {
  if (initialized) return;
  initialized = true;
  try {
    const res = await fetch('/api/firebase-config');
    if (!res.ok) throw new Error('Configuração do Firebase indisponível');
    const cfg = await res.json();
    firebaseApp = initializeApp(cfg);
    db = getFirestore(firebaseApp, cfg.firestoreDatabaseId || DEFAULT_FIRESTORE_DATABASE_ID);
    auth = getAuth(firebaseApp);
    testConnection();

    onAuthStateChanged(auth, async (user) => {
      state.error = null;
      if (!user) {
        clearDriveAccessToken();
        state.status = 'unauthenticated';
        state.user = null;
        state.lead = null;
        state.role = 'usuario';
        state.isAdmin = false;
        state.needsCorporateEmail = false;
        state.busy = false;
        notify();
        return;
      }

      const authDomain = extractDomain(user.email || '');
      state.user = {
        uid: user.uid,
        email: (user.email || '').trim().toLowerCase(),
        displayName: (user.displayName || '').trim(),
        photoURL: user.photoURL || '',
        emailVerified: !!user.emailVerified,
        authDomain,
      };
      state.needsCorporateEmail = !authDomain || isPublicEmailDomain(authDomain);
      state.status = 'loading';
      notify();

      try {
        const [lead, resolvedRole] = await Promise.all([
          fetchLead(user.uid),
          resolveUserRole(user),
        ]);
        state.role = resolvedRole;
        state.isAdmin = resolvedRole === 'admin';
        const corpEmail = lead && (lead.corporateEmail || lead.email);
        const corpDom = lead && (lead.corporateDomain || lead.domain || extractDomain(corpEmail || ''));
        if (lead && lead.onboardingCompleted && corpEmail && (!isPublicEmailDomain(corpDom) || state.isAdmin)) {
          state.lead = lead;
          state.status = 'ready';
          logAccessEvent({
            type: 'login',
            route: window.location.hash || '#/',
            detail: `Sessão autenticada (${state.role})`,
          });
        } else {
          state.lead = lead;
          state.status = 'needs_onboarding';
        }
      } catch (err) {
        state.error = 'Não foi possível verificar seu cadastro no momento. Tente novamente.';
        state.status = 'needs_onboarding';
      }
      state.busy = false;
      notify();
    });
  } catch (err) {
    console.error('Auth init error:', err);
    state.status = 'error';
    state.error = 'Falha ao inicializar autenticação Google. Recarregue a página.';
    notify();
  }
}

async function loginWithGoogle() {
  if (!auth || state.busy) return;
  state.busy = true;
  state.error = null;
  notify();
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (err) {
    state.busy = false;
    const code = err && err.code ? err.code : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      state.error = 'Login cancelado. Clique no botão novamente quando quiser entrar.';
    } else if (code === 'auth/popup-blocked') {
      state.error = 'Seu navegador bloqueou a janela do Google. Permita popups para este site e tente de novo.';
    } else if (code === 'auth/unauthorized-domain') {
      state.error = 'Este domínio ainda não está autorizado no Firebase Auth.';
    } else {
      state.error = 'Não foi possível concluir o login com Google. Tente novamente.';
    }
    notify();
  }
}

async function logout() {
  clearDriveAccessToken();
  if (!auth) return;
  state.busy = true;
  notify();
  try {
    await signOut(auth);
  } finally {
    clearDriveAccessToken();
    state.busy = false;
    notify();
  }
}

async function connectGoogleDrive({ forceConsent = false } = {}) {
  if (!auth) throw new Error('Autenticação Google ainda está inicializando. Tente novamente em instantes.');
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  });
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential && credential.accessToken ? credential.accessToken : null;
    if (!accessToken) {
      throw new Error('O Google não retornou o token de acesso ao Drive. Tente autorizar novamente.');
    }
    cachedDriveAccessToken = accessToken;
    cachedDriveTokenExpiry = Date.now() + 55 * 60 * 1000;
    return {
      accessToken,
      email: (result.user && result.user.email) || '',
      displayName: (result.user && result.user.displayName) || '',
    };
  } catch (err) {
    const code = err && err.code ? err.code : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Autorização do Google Drive cancelada.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Seu navegador bloqueou a janela do Google. Permita popups para este site e tente de novo.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error('Este domínio ainda não está autorizado no Firebase Auth.');
    }
    throw err instanceof Error ? err : new Error('Não foi possível conectar ao Google Drive.');
  }
}

async function driveApiFetch(url, options = {}) {
  let token = getDriveAccessToken();
  if (!token) {
    const res = await connectGoogleDrive({ forceConsent: false });
    token = res.accessToken;
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401) {
    clearDriveAccessToken();
    throw new Error('Sua autorização do Google Drive expirou. Clique em "Conectar com Google Drive" para renovar.');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Erro na API do Google Drive (${res.status}): ${txt.slice(0, 180)}`);
  }
  return res.json();
}

function escapeDriveQuery(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function listDriveFolders(searchQuery = '') {
  const parts = ["mimeType = 'application/vnd.google-apps.folder'", 'trashed = false'];
  const qClean = String(searchQuery || '').trim();
  if (qClean) {
    parts.push(`name contains '${escapeDriveQuery(qClean)}'`);
  }
  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink,shared,owners(displayName,emailAddress))',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await driveApiFetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`);
  return Array.isArray(data.files) ? data.files : [];
}

async function listDriveFolderFiles(folderId, searchQuery = '') {
  if (!folderId) return [];
  const parts = [`'${escapeDriveQuery(folderId)}' in parents`, 'trashed = false'];
  const qClean = String(searchQuery || '').trim();
  if (qClean) {
    parts.push(`name contains '${escapeDriveQuery(qClean)}'`);
  }
  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'folder,name',
    pageSize: '50',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const data = await driveApiFetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`);
  return Array.isArray(data.files) ? data.files : [];
}

async function saveLead({ fullName, company, role, phone, corporateEmail }) {
  if (!db || !auth || !auth.currentUser) {
    throw new Error('Sessão expirada. Entre novamente com sua conta Google.');
  }
  const u = auth.currentUser;
  const cleanName = String(fullName || '').trim().slice(0, 120);
  const cleanCompany = String(company || '').trim().slice(0, 120);
  const cleanRole = String(role || '').trim().slice(0, 80);
  const cleanPhone = String(phone || '').trim().slice(0, 30);

  if (cleanName.length < 2) throw new Error('Informe seu nome completo.');
  if (cleanCompany.length < 2) throw new Error('Informe o nome da sua empresa.');
  if (cleanRole.length < 2) throw new Error('Informe seu cargo ou área.');

  const authEmail = String(u.email || '').trim().toLowerCase().slice(0, 254);
  const authProviderDomain = extractDomain(authEmail).slice(0, 120);
  const targetEmail = state.needsCorporateEmail
    ? corporateEmail
    : (String(corporateEmail || '').trim() || authEmail);

  const check = validateCorporateEmail(targetEmail);
  if (!check.ok) throw new Error(check.erro);

  const payload = {
    uid: u.uid,
    email: authEmail,
    emailVerified: !!u.emailVerified,
    displayName: String(u.displayName || cleanName).slice(0, 120),
    photoURL: String(u.photoURL || '').slice(0, 500),
    fullName: cleanName,
    companyName: cleanCompany,
    jobTitle: cleanRole,
    phone: (cleanPhone && cleanPhone.length >= 8 ? cleanPhone : '(11) 99999-0000').slice(0, 30),
    domain: check.domain.slice(0, 120),
    isCorporateDomain: !isPublicEmailDomain(check.domain),
    consentAccepted: true,
    onboardingCompleted: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
  };

  const path = `leads/${u.uid}`;
  try {
    await setDoc(doc(db, 'leads', u.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  state.lead = {
    ...payload,
    corporateEmail: check.email.slice(0, 254),
    corporateDomain: check.domain.slice(0, 120),
    company: cleanCompany,
    role: cleanRole,
  };
  state.status = 'ready';
  state.error = null;
  logAccessEvent({
    type: 'lead_submit',
    route: window.location.hash || '#/',
    detail: `Cadastro corporativo concluído (${cleanCompany})`,
  });
  notify();
  return state.lead;
}

const GOOGLE_ICON = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.96 10.71A5.4 5.4 0 0 1 3.68 9c0-.59.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"/></svg>`;

function renderGate(container, brandHtml) {
  const s = getState();
  if (s.status === 'loading') {
    container.innerHTML = `<div class="entrada auth-shell">
      <header class="topo">${brandHtml}</header>
      <main class="auth-center">
        <div class="auth-card auth-loading">
          <div class="auth-spinner" aria-hidden="true"></div>
          <p class="porta-nota">Verificando sua sessão…</p>
        </div>
      </main>
      <footer class="rodape">Company Brain · The AI First Company</footer>
    </div>`;
    return;
  }

  if (s.status === 'unauthenticated' || s.status === 'error') {
    container.innerHTML = `<div class="entrada auth-shell">
      <header class="topo">${brandHtml}<nav class="linha-acoes"><a class="btn mini" href="/live">Live Mode</a></nav></header>
      <main class="palco">
        <div class="palco-texto">
          <h1 class="titulo-gigante"><span>Company</span><span>Brain</span></h1>
          <p class="subtitulo-gigante">The AI First Company</p>
          <div class="fio-areas" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
          <p class="sub-entrada">Quatro mesas, quatro IAs e uma fonte única de conhecimento. Entre com sua conta Google para explorar o Modo Demo interativo ou conduzir uma partida completa.</p>
          <div class="auth-highlights">
            <span>Modo Demo guiado com 4 bots de IA</span>
            <span aria-hidden="true">·</span>
            <span>Cockpit executivo em tempo real</span>
            <span aria-hidden="true">·</span>
            <span>Busca RAG sobre os registros</span>
          </div>
        </div>
        <div class="porta auth-card">
          <div class="porta-rotulo">Acesse o Company Brain</div>
          <p class="porta-nota">Login rápido com Google. No primeiro acesso, pedimos apenas 3 dados básicos da sua empresa.</p>
          ${s.error ? `<div class="auth-erro" role="alert">${esc(s.error)}</div>` : ''}
          <button type="button" class="gsi-material-button" id="btn-google-login" ${s.busy ? 'disabled' : ''}>
            <div class="gsi-material-button-state"></div>
            <div class="gsi-material-button-content-wrapper">
              <div class="gsi-material-button-icon">${GOOGLE_ICON}</div>
              <span class="gsi-material-button-contents">${s.busy ? 'Conectando ao Google…' : 'Continuar com Google'}</span>
            </div>
          </button>
          <p class="auth-hint">Usa conta pessoal <strong>@gmail.com</strong>? Sem problema — no próximo passo você só informa seu e-mail corporativo.</p>
        </div>
      </main>
      <footer class="rodape">Jogo didático sobre Second Brain corporativo. Dados de acesso protegidos.</footer>
    </div>`;
    const btn = container.querySelector('#btn-google-login');
    if (btn) btn.addEventListener('click', () => loginWithGoogle());
    return;
  }

  if (s.status === 'needs_onboarding') {
    const u = s.user || {};
    const needCorp = s.needsCorporateEmail;
    const isGmail = u.authDomain === 'gmail.com' || u.authDomain === 'googlemail.com';
    const corpHint = isGmail
      ? 'Você entrou com @gmail.com. Informe um e-mail corporativo de domínio próprio (provedores públicos como Hotmail, Outlook ou Yahoo não são aceitos).'
      : needCorp
        ? `Você entrou com @${u.authDomain}. Informe um e-mail corporativo de domínio próprio (provedores públicos não são aceitos).`
        : `Detectamos seu domínio corporativo (@${u.authDomain}). Confira ou ajuste se preferir usar outro e-mail corporativo.`;

    container.innerHTML = `<div class="entrada auth-shell">
      <header class="topo">
        ${brandHtml}
        <div class="linha-acoes">
          <span class="auth-user-inline">${esc(u.email)}</span>
          <button type="button" class="btn mini" id="btn-auth-switch">Trocar conta</button>
        </div>
      </header>
      <main class="auth-center">
        <form class="porta auth-card auth-form" id="form-lead" novalidate>
          <div class="auth-form-head">
            <div class="auth-step-meta">Primeiro acesso · Cadastro rápido</div>
            <h2>Complete seus dados para entrar</h2>
            <p class="porta-nota">Leva menos de 30 segundos e só pedimos uma vez.</p>
          </div>

          <div id="lead-error-box" class="auth-erro${s.error ? '' : ' hidden'}" role="alert">${esc(s.error || '')}</div>

          <div class="auth-field">
            <label for="lead-name">Nome completo</label>
            <input id="lead-name" name="fullName" required minlength="2" maxlength="120" autocomplete="name" value="${esc(u.displayName || '')}" placeholder="Seu nome completo">
          </div>

          <div class="auth-grid-2">
            <div class="auth-field">
              <label for="lead-company">Empresa</label>
              <input id="lead-company" name="company" required minlength="2" maxlength="120" autocomplete="organization" placeholder="Nome da empresa">
            </div>
            <div class="auth-field">
              <label for="lead-role">Cargo ou área</label>
              <input id="lead-role" name="role" required minlength="2" maxlength="80" autocomplete="organization-title" placeholder="Ex.: Diretor, Inovação, RH">
            </div>
          </div>

          <div class="auth-field${needCorp ? ' auth-field-highlight' : ''}">
            <label for="lead-corp-email">E-mail corporativo${needCorp ? ' (obrigatório)' : ''}</label>
            <input id="lead-corp-email" name="corporateEmail" type="email" required maxlength="254" autocomplete="email"
              value="${esc(needCorp ? '' : u.email)}"
              placeholder="voce@suaempresa.com.br">
            <span class="auth-field-note" id="lead-corp-feedback">${esc(corpHint)}</span>
          </div>

          <div class="auth-field">
            <label for="lead-phone">WhatsApp ou telefone <span class="auth-opt">(opcional)</span></label>
            <input id="lead-phone" name="phone" type="tel" maxlength="30" autocomplete="tel" placeholder="(11) 99999-9999">
          </div>

          <div class="auth-form-actions">
            <button type="submit" class="btn primario grande" id="btn-lead-submit">Concluir e acessar o jogo</button>
          </div>
        </form>
      </main>
      <footer class="rodape">Seus dados ficam armazenados com segurança para sua experiência no Company Brain.</footer>
    </div>`;

    container.querySelector('#btn-auth-switch')?.addEventListener('click', () => logout());

    const form = container.querySelector('#form-lead');
    const corpInput = container.querySelector('#lead-corp-email');
    const corpFeedback = container.querySelector('#lead-corp-feedback');
    const errorBox = container.querySelector('#lead-error-box');
    const submitBtn = container.querySelector('#btn-lead-submit');

    const showCorpLiveCheck = () => {
      const val = corpInput.value.trim();
      if (!val) {
        corpFeedback.textContent = corpHint;
        corpFeedback.className = 'auth-field-note';
        return;
      }
      const res = validateCorporateEmail(val);
      if (res.ok) {
        corpFeedback.textContent = `Domínio corporativo validado: @${res.domain}`;
        corpFeedback.className = 'auth-field-note ok';
      } else {
        corpFeedback.textContent = res.erro;
        corpFeedback.className = 'auth-field-note err';
      }
    };
    corpInput?.addEventListener('input', showCorpLiveCheck);
    if (!needCorp && corpInput?.value) showCorpLiveCheck();

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorBox.classList.add('hidden');
      errorBox.textContent = '';

      const data = {
        fullName: container.querySelector('#lead-name').value,
        company: container.querySelector('#lead-company').value,
        role: container.querySelector('#lead-role').value,
        corporateEmail: corpInput.value,
        phone: container.querySelector('#lead-phone').value,
      };

      submitBtn.disabled = true;
      submitBtn.textContent = 'Salvando cadastro…';
      try {
        await saveLead(data);
      } catch (err) {
        let msg = err && err.message ? err.message : 'Não foi possível salvar seus dados.';
        if (msg.startsWith('{') && msg.includes('operationType')) {
          msg = 'Erro de permissão ao salvar no banco de dados. Verifique se seu e-mail corporativo é válido e tente novamente.';
        }
        errorBox.textContent = msg;
        errorBox.classList.remove('hidden');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Concluir e acessar o jogo';
      }
    });
  }
}

function userBadgeHtml() {
  const s = getState();
  if (s.status !== 'ready' || !s.lead) return '';
  const first = (s.lead.fullName || s.user?.displayName || 'Usuário').split(/\s+/)[0];
  const companyLabel = s.lead.companyName || s.lead.company || s.lead.domain || '';
  const emailLabel = s.lead.corporateEmail || s.lead.email || s.user?.email || '';
  const adminLink = s.isAdmin ? `<a class="btn mini" href="#/admin" title="Ambiente de Administração">Admin</a>` : '';
  return `<span class="user-bar-info" title="${esc(emailLabel)}">${esc(first)}${companyLabel ? ` · ${esc(companyLabel)}` : ''}</span>${adminLink}<button type="button" class="btn mini fantasma" data-auth-logout>Sair</button>`;
}

// ---------------- Persistência de Partidas (Cloud Firestore: /games/{gameId}) ----------------
const GAME_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;
const OWNER_KEY_RE = /^[a-zA-Z0-9_-]{12,128}$/;
const VALID_GAME_STATUS = new Set(['setup', 'running', 'paused', 'ended']);
const VALID_AREAS = ['com', 'ops', 'fin', 'cs'];
// Mesas da partida: as da AfroConnect ou as do cenário (2 a 8 mesas, ids curtos em minúsculas).
const AREA_ID_RE = /^[a-z][a-z0-9_]{0,15}$/;
function areasDoSnap(snap) {
  const ks = snap && snap.mesas && typeof snap.mesas === 'object' ? Object.keys(snap.mesas).filter(k => AREA_ID_RE.test(k)).slice(0, 8) : [];
  return ks.length ? ks : VALID_AREAS;
}
// Resumo do cockpit de um cenário para a partida salva (vai dentro de "kpis", campo que as regras já aceitam).
function resumoCenario(c) {
  if (!c || typeof c !== 'object') return null;
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const txt = (v, n) => (v === null || v === undefined ? null : String(v).slice(0, n));
  return stripUndefined({
    tipo: 'cenario',
    estado: c.estado ? { id: txt(c.estado.id, 30), nome: txt(c.estado.nome, 80) } : null,
    rodadaAtual: num(c.rodadaAtual), aderencia: num(c.aderencia), acertos: num(c.acertos), total: num(c.total),
    decisaoRegras: c.decisaoRegras ? { decisao: txt(c.decisaoRegras.decisao, 60), motivo: txt(c.decisaoRegras.motivo, 200) } : null,
    direcao: c.direcao ? { decisao: txt(c.direcao.decisao, 60), condicao: txt(c.direcao.condicao, 200), conforme: !!c.direcao.conforme } : null,
    indicadores: (Array.isArray(c.indicadores) ? c.indicadores : []).slice(0, 20).map(i => ({ nome: txt(i.nome, 80), unidade: txt(i.unidade, 20), conta: num(i.conta), registrado: num(i.registrado), confere: i.confere === null || i.confere === undefined ? null : !!i.confere })),
    regras: (Array.isArray(c.regras) ? c.regras : []).slice(0, 20).map(r => ({ nome: txt(r.nome, 80), tipo: txt(r.tipo, 30), ok: r.ok === null || r.ok === undefined ? null : !!r.ok })),
    conferencia: (Array.isArray(c.conferencia) ? c.conferencia : []).slice(0, 48).map(x => ({ n: num(x.n), mesa: txt(x.mesa, 20), status: txt(x.status, 12), acertos: num(x.acertos), total: num(x.total) })),
    objetos: (Array.isArray(c.objetos) ? c.objetos : []).slice(0, 40).map(o => ({ chave: txt(o.chave, 60), colunas: Object.fromEntries(Object.entries(o.colunas || {}).slice(0, 30).map(([col, v]) => [String(col).slice(0, 40), { valor: typeof (v && v.valor) === 'number' ? v.valor : txt(v && v.valor, 200), mesa: txt(v && v.mesa, 20), rodada: num(v && v.rodada) }])) })),
  });
}

const syncListeners = new Set();
const syncState = {
  status: 'idle', // idle | saving | saved | locked | error
  lastSavedAt: null,
  gameId: null,
  error: null,
};
const knownGames = new Map(); // gameId -> { exists: true, status }

function notifySync() {
  const snap = { ...syncState };
  for (const fn of syncListeners) {
    try { fn(snap); } catch (err) { console.error(err); }
  }
}

function stripUndefined(val, depth = 0) {
  if (depth > 8 || val === undefined || val === null) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) return val.map(item => stripUndefined(item, depth + 1));
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) out[k] = stripUndefined(v, depth + 1);
    }
    return out;
  }
  return null;
}

function sanitizeMapList(arr, maxLen) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter(item => item && typeof item === 'object' && !Array.isArray(item))
    .slice(0, maxLen)
    .map(item => stripUndefined(item));
}

function sanitizeBoundedMap(obj, maxKeys, forbiddenKeys = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const bad = new Set(forbiddenKeys);
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (count >= maxKeys) break;
    if (bad.has(k) || v === undefined) continue;
    out[k] = stripUndefined(v);
    count += 1;
  }
  return out;
}

function sanitizeGameData(snap, ownerKey) {
  const u = auth ? auth.currentUser : null;
  if (!u || !u.uid || !u.email) {
    throw new Error('Sessão expirada. Entre novamente com sua conta Google.');
  }
  const id = String((snap && snap.id) || '').trim().slice(0, 128);
  const key = String(ownerKey || (snap && snap.ownerKey) || '').trim().slice(0, 128);
  if (!GAME_ID_RE.test(id)) throw new Error('Identificador de sala inválido para persistência.');
  if (!OWNER_KEY_RE.test(key)) throw new Error('Chave de mediador inválida para persistência.');

  const rawStatus = String((snap && snap.status) || (snap && snap.game && snap.game.status) || 'setup');
  const status = VALID_GAME_STATUS.has(rawStatus) ? rawStatus : 'setup';
  const rawIdx = Number.isInteger(snap && snap.stageIndex) ? snap.stageIndex : -1;
  const stageIndex = Math.max(-1, Math.min(50, rawIdx));

  const AREAS_SNAP = areasDoSnap(snap);
  const mesas = {};
  for (const k of AREAS_SNAP) {
    const m = snap && snap.mesas && snap.mesas[k];
    mesas[k] = stripUndefined({
      code: String((m && m.code) || '').toUpperCase().slice(0, 16),
      active: m && typeof m.active === 'boolean' ? m.active : true,
      agente: !!(m && m.agente),
      nome: m && typeof m.nome === 'string' ? m.nome.slice(0, 40) : undefined,
    });
  }

  const rawStorage = (snap && snap.storage && typeof snap.storage === 'object') ? snap.storage : {};
  const safeStorageConfig = {};
  if (rawStorage.config && typeof rawStorage.config === 'object') {
    for (const ck of ['repo', 'branch', 'basePath', 'folder', 'rootName', 'rootId', 'modo', 'brainId']) {
      if (typeof rawStorage.config[ck] === 'string' && rawStorage.config[ck]) {
        safeStorageConfig[ck] = rawStorage.config[ck].slice(0, 160);
      }
    }
  }
  const storage = {
    provider: String(rawStorage.provider || '').slice(0, 24),
    connected: !!rawStorage.connected,
    account: String(rawStorage.account || '').slice(0, 120),
    root: String(rawStorage.root || '').slice(0, 200),
    seeded: !!rawStorage.seeded,
    config: safeStorageConfig,
  };

  const rawGame = (snap && snap.game && typeof snap.game === 'object') ? snap.game : {};
  const game = sanitizeBoundedMap({
    status,
    stageIndex,
    stageStartedAt: typeof rawGame.stageStartedAt === 'number' ? Math.floor(rawGame.stageStartedAt) : null,
    remainingMs: typeof rawGame.remainingMs === 'number' ? Math.floor(rawGame.remainingMs) : null,
    delivered: sanitizeBoundedMap(rawGame.delivered, 40),
    spotlight: AREAS_SNAP.includes(rawGame.spotlight) ? rawGame.spotlight : null,
    spotlightAt: typeof rawGame.spotlightAt === 'number' ? Math.floor(rawGame.spotlightAt) : null,
    planB: !!rawGame.planB,
    extrasCount: Number.isInteger(rawGame.extrasCount) ? Math.max(0, Math.min(20, rawGame.extrasCount)) : 0,
    extras: Array.isArray(rawGame.extras) ? rawGame.extras.slice(0, 20).map(e => stripUndefined(e)) : [],
    stageStart: rawGame.stageStart && typeof rawGame.stageStart === 'object' ? {
      orders: sanitizeMapList(rawGame.stageStart.orders, 80),
      files: Array.isArray(rawGame.stageStart.files) ? rawGame.stageStart.files.slice(0, 200).map(x => String(x).slice(0, 200)) : [],
    } : null,
    // Direção configurável (nome, mesa substituta e segunda opção) e pendências da condução automática.
    direcao: rawGame.direcao && typeof rawGame.direcao === 'object' ? {
      nome: String(rawGame.direcao.nome || 'CEO').slice(0, 40),
      substituta: AREAS_SNAP.includes(rawGame.direcao.substituta) ? rawGame.direcao.substituta : null,
      segunda: AREAS_SNAP.includes(rawGame.direcao.segunda) ? rawGame.direcao.segunda : null,
    } : null,
    // Participação escolhida na criação (pessoas e IAs por mesa).
    limites: snap && snap.limites && typeof snap.limites === 'object' ? stripUndefined({
      pessoasPorMesa: Number.isInteger(snap.limites.pessoasPorMesa) ? Math.max(1, Math.min(8, snap.limites.pessoasPorMesa)) : undefined,
      iasPorMesa: Number.isInteger(snap.limites.iasPorMesa) ? Math.max(1, Math.min(4, snap.limites.iasPorMesa)) : undefined,
      pessoasPorSala: Number.isInteger(snap.limites.pessoasPorSala) ? Math.max(1, Math.min(40, snap.limites.pessoasPorSala)) : undefined,
    }) : null,
    pendencias: sanitizeMapList(rawGame.pendencias, 40),
  }, 16);

  const kpisBase = snap && snap.kpis && typeof snap.kpis === 'object' && !Array.isArray(snap.kpis)
    ? sanitizeBoundedMap(snap.kpis, 40)
    : null;
  const cenarioResumo = resumoCenario(snap && snap.cenario);
  const kpis = cenarioResumo ? { ...(kpisBase || {}), cenario: cenarioResumo } : kpisBase;

  const lastScanVal = typeof (snap && snap.lastScan) === 'number' && snap.lastScan >= 0
    ? Math.floor(snap.lastScan)
    : null;

  const ownerName = String((state.lead && state.lead.fullName) || u.displayName || '').trim().slice(0, 120);
  const name = String((snap && snap.name) || 'Sessão Company Brain').trim().slice(0, 80) || 'Sessão Company Brain';

  return {
    id,
    ownerUid: u.uid,
    ownerEmail: String(u.email).trim().toLowerCase().slice(0, 254),
    ownerName,
    ownerKey: key,
    name,
    createdAtMs: Math.max(0, Math.floor(Number((snap && snap.createdAtMs) || Date.now()))),
    status,
    stageIndex,
    stageId: String((snap && snap.stageId) || '').slice(0, 40),
    stageTitle: String((snap && snap.stageTitle) || '').slice(0, 120),
    stageRodada: String((snap && snap.stageRodada) || '').slice(0, 40),
    telaoCode: String((snap && snap.telaoCode) || '').slice(0, 16),
    mesas,
    storage,
    game,
    decisions: sanitizeBoundedMap(snap && snap.decisions, 100),
    teamDecisions: sanitizeMapList(snap && snap.teamDecisions, 120),
    kpis,
    orders: sanitizeMapList(snap && snap.orders, 80),
    snapshots: sanitizeMapList(snap && snap.snapshots, 40),
    learnings: sanitizeMapList(snap && snap.learnings, 100),
    timeline: sanitizeMapList(snap && snap.timeline, 120),
    filesSummary: sanitizeMapList(snap && snap.filesSummary, 200),
    brainTotal: Math.max(0, Math.min(5000, Math.floor(Number((snap && snap.brainTotal) || 0)))),
    lastScan: lastScanVal,
    // Cenário, participantes (só primeiro nome, papéis e IA declarada; nunca contato) e notícias do mercado.
    scenarioId: String((snap && snap.scenarioId) || 'afroconnect').slice(0, 60),
    companyName: String((snap && snap.companyName) || 'AfroConnect').slice(0, 140),
    companyType: String((snap && snap.companyType) || 'produto').slice(0, 60),
    participantCount: Math.max(0, Math.min(500, Math.floor(Number((snap && snap.participantCount) || 0)))),
    participants: (Array.isArray(snap && snap.participants) ? snap.participants : []).slice(0, 200)
      .filter(x => x && typeof x === 'object')
      .map(x => stripUndefined({
        id: String(x.id || '').slice(0, 40),
        nome: String(x.nome || '').trim().split(/\s+/)[0].slice(0, 40),
        mesa: AREAS_SNAP.includes(x.mesa) ? x.mesa : null,
        papeis: Array.isArray(x.papeis) ? x.papeis.slice(0, 5).map(v => String(v).slice(0, 20)) : [],
        ia: x.ia && typeof x.ia === 'object' ? { nome: String(x.ia.nome || '').slice(0, 40), funcao: String(x.ia.funcao || '').slice(0, 20), confirmada: !!x.ia.confirmada } : null,
      })),
    news: sanitizeMapList(snap && snap.news, 40),
  };
}

function normalizeGameDoc(docSnap) {
  const data = docSnap.data();
  const toMs = ts => {
    if (!ts) return null;
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
    return typeof ts === 'number' ? ts : null;
  };
  return {
    ...data,
    id: data.id || docSnap.id,
    createdAtMs: data.createdAtMs || toMs(data.createdAt) || Date.now(),
    updatedAtMs: toMs(data.updatedAt) || data.createdAtMs || Date.now(),
  };
}

async function saveGame(snap, ownerKey) {
  if (!db || !auth || !auth.currentUser) {
    return { ok: false, erro: 'Usuário não autenticado' };
  }
  const clean = sanitizeGameData(snap, ownerKey);
  const ref = doc(db, 'games', clean.id);
  const path = `games/${clean.id}`;

  syncState.status = 'saving';
  syncState.gameId = clean.id;
  syncState.error = null;
  notifySync();

  try {
    let known = knownGames.get(clean.id);
    if (!known) {
      let existingSnap;
      try {
        existingSnap = await getDoc(ref);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, path);
      }
      if (existingSnap && existingSnap.exists()) {
        const d = existingSnap.data();
        known = { exists: true, status: d.status || 'setup' };
        knownGames.set(clean.id, known);
      } else {
        known = { exists: false, status: null };
      }
    }

    if (!known.exists) {
      try {
        await setDoc(ref, {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
      knownGames.set(clean.id, { exists: true, status: clean.status });
    } else {
      const isAdminEmail = (auth.currentUser.email || '').toLowerCase() === 'martin@biti9.com.br';
      if (known.status === 'ended' && !isAdminEmail) {
        syncState.status = 'locked';
        syncState.lastSavedAt = Date.now();
        notifySync();
        return { ok: true, locked: true, id: clean.id };
      }
      const patchData = {
        name: clean.name,
        ownerName: clean.ownerName,
        status: clean.status,
        stageIndex: clean.stageIndex,
        stageId: clean.stageId,
        stageTitle: clean.stageTitle,
        stageRodada: clean.stageRodada,
        telaoCode: clean.telaoCode,
        mesas: clean.mesas,
        storage: clean.storage,
        game: clean.game,
        decisions: clean.decisions,
        teamDecisions: clean.teamDecisions,
        kpis: clean.kpis,
        orders: clean.orders,
        snapshots: clean.snapshots,
        learnings: clean.learnings,
        timeline: clean.timeline,
        filesSummary: clean.filesSummary,
        brainTotal: clean.brainTotal,
        lastScan: clean.lastScan,
        scenarioId: clean.scenarioId,
        companyName: clean.companyName,
        companyType: clean.companyType,
        participantCount: clean.participantCount,
        participants: clean.participants,
        news: clean.news,
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(ref, patchData);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
      knownGames.set(clean.id, { exists: true, status: clean.status });
    }

    syncState.status = clean.status === 'ended' ? 'locked' : 'saved';
    syncState.lastSavedAt = Date.now();
    syncState.error = null;
    notifySync();
    return { ok: true, id: clean.id };
  } catch (err) {
    syncState.status = 'error';
    syncState.error = err && err.message ? err.message : 'Erro ao salvar no banco de dados';
    notifySync();
    throw err;
  }
}

async function listMyGames() {
  if (!db || !auth || !auth.currentUser) return [];
  const u = auth.currentUser;
  const path = 'games';
  try {
    const q = query(collection(db, 'games'), where('ownerUid', '==', u.uid), limit(50));
    const snap = await getDocs(q);
    const items = [];
    snap.forEach(docSnap => {
      const item = normalizeGameDoc(docSnap);
      knownGames.set(item.id, { exists: true, status: item.status });
      items.push(item);
    });
    items.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

async function getGame(gameId) {
  if (!db || !auth || !auth.currentUser) return null;
  const id = String(gameId || '').trim();
  if (!GAME_ID_RE.test(id)) return null;
  const path = `games/${id}`;
  try {
    const snap = await getDoc(doc(db, 'games', id));
    if (!snap.exists()) return null;
    const item = normalizeGameDoc(snap);
    knownGames.set(item.id, { exists: true, status: item.status });
    return item;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
    return null;
  }
}

async function deleteGame(gameId) {
  if (!db || !auth || !auth.currentUser) {
    throw new Error('Sessão expirada. Entre novamente.');
  }
  const id = String(gameId || '').trim();
  if (!GAME_ID_RE.test(id)) throw new Error('ID de partida inválido.');
  const path = `games/${id}`;
  try {
    await deleteDoc(doc(db, 'games', id));
    knownGames.delete(id);
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    return { ok: false };
  }
}

function normalizeLeadDoc(docSnap) {
  const base = normalizeGameDoc(docSnap);
  const corpEmail = String(base.corporateEmail || base.email || '').trim().toLowerCase();
  const authEmail = String(base.authEmail || base.email || corpEmail).trim().toLowerCase();
  const domain = String(base.corporateDomain || base.domain || extractDomain(corpEmail || authEmail)).trim().toLowerCase();
  const company = String(base.company || base.companyName || '').trim();
  const role = String(base.role || base.jobTitle || '').trim();
  return {
    ...base,
    uid: base.uid || docSnap.id,
    fullName: String(base.fullName || base.displayName || '').trim(),
    company,
    companyName: company,
    role,
    jobTitle: role,
    corporateEmail: corpEmail,
    corporateDomain: domain,
    domain,
    authEmail,
    authDomain: String(base.authDomain || extractDomain(authEmail)).trim().toLowerCase(),
    email: authEmail,
    phone: String(base.phone || '').trim(),
  };
}

async function listAllLeadsForAdmin() {
  if (!db || !auth || !auth.currentUser) return [];
  const snap = await getDocs(query(collection(db, 'leads'), limit(500)));
  const items = [];
  snap.forEach(d => items.push(normalizeLeadDoc(d)));
  return items.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

async function updateLeadAdmin(uid, patch = {}) {
  if (!db || !auth || !auth.currentUser) {
    throw new Error('Sessão expirada. Entre novamente.');
  }
  const targetUid = String(uid || '').trim();
  if (!targetUid) throw new Error('UID de contato inválido.');
  const cleanName = String(patch.fullName || '').trim().slice(0, 120);
  const cleanCompany = String(patch.company || patch.companyName || '').trim().slice(0, 120);
  const cleanRole = String(patch.role || patch.jobTitle || '').trim().slice(0, 80);
  const cleanPhone = String(patch.phone || '').trim().slice(0, 30);
  const cleanEmail = String(patch.corporateEmail || patch.email || '').trim().toLowerCase().slice(0, 254);
  const cleanDomain = extractDomain(cleanEmail).slice(0, 120);
  const ref = doc(db, 'leads', targetUid);
  await updateDoc(ref, {
    fullName: cleanName,
    companyName: cleanCompany,
    jobTitle: cleanRole,
    phone: cleanPhone || '(11) 99999-0000',
    ...(cleanEmail ? { email: cleanEmail, domain: cleanDomain } : {}),
    updatedAt: serverTimestamp(),
  });
  return { ok: true, uid: targetUid };
}

async function deleteLeadAdmin(uid) {
  if (!db || !auth || !auth.currentUser) {
    throw new Error('Sessão expirada. Entre novamente.');
  }
  const targetUid = String(uid || '').trim();
  if (!targetUid) throw new Error('UID de contato inválido.');
  await deleteDoc(doc(db, 'leads', targetUid));
  return { ok: true, uid: targetUid };
}

async function listAllGamesForAdmin() {
  if (!db || !auth || !auth.currentUser) return [];
  const snap = await getDocs(query(collection(db, 'games'), limit(300)));
  const items = [];
  snap.forEach(d => items.push(normalizeGameDoc(d)));
  return items.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

async function listAllRolesForAdmin() {
  if (!db || !auth || !auth.currentUser) return [];
  const snap = await getDocs(query(collection(db, 'userRoles'), limit(500)));
  const items = [];
  snap.forEach(d => {
    const item = normalizeGameDoc(d);
    items.push({
      ...item,
      email: String(item.email || d.id || '').trim().toLowerCase(),
      displayName: String(item.displayName || item.name || '').trim(),
      name: String(item.name || item.displayName || '').trim(),
      role: item.role === 'admin' ? 'admin' : 'usuario',
    });
  });
  return items;
}

async function saveRoleInFirestore({ uid, email, role, name, displayName } = {}) {
  if (!db || !auth || !auth.currentUser) return null;
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  const actorEmail = String(auth.currentUser.email || '').trim().toLowerCase();
  const cleanName = String(displayName || name || cleanEmail.split('@')[0]).slice(0, 120);
  const payload = {
    email: cleanEmail,
    role: role === 'admin' ? 'admin' : 'usuario',
    name: cleanName,
    uid: String(uid || '').slice(0, 128),
    domain: extractDomain(cleanEmail).slice(0, 120),
    updatedAt: serverTimestamp(),
    updatedBy: actorEmail,
  };
  await setDoc(doc(db, 'userRoles', cleanEmail), payload, { merge: true });
  return payload;
}

async function listAllAccessLogsForAdmin(maxItems = 500) {
  if (!db || !auth || !auth.currentUser) return [];
  const lim = Math.min(Math.max(1, Number(maxItems) || 500), 1000);
  const snap = await getDocs(query(collection(db, 'accessLogs'), limit(lim)));
  const items = [];
  snap.forEach(d => {
    const item = normalizeGameDoc(d);
    items.push({
      ...item,
      at: item.createdAtMs || item.updatedAtMs || Date.now(),
      eventType: item.eventType || item.type || 'page_view',
      type: item.type || item.eventType || 'page_view',
      email: item.email || '',
      corporateEmail: item.corporateEmail || item.email || '',
      fullName: item.fullName || item.name || '',
      name: item.name || item.fullName || '',
      company: item.company || '',
      corporateDomain: item.corporateDomain || item.domain || '',
      domain: item.domain || item.corporateDomain || '',
      roomId: item.roomId || item.roomCode || '',
      roomCode: item.roomCode || item.roomId || '',
      details: item.details || item.detail || '',
      detail: item.detail || item.details || '',
    });
  });
  return items.sort((a, b) => (b.at || 0) - (a.at || 0));
}

async function mirrorAppConfigInFirestore(section, dataObj) {
  if (!db || !auth || !auth.currentUser) return;
  try {
    await setDoc(doc(db, 'appConfig', section), {
      section,
      payloadJson: JSON.stringify(dataObj || {}).slice(0, 190000),
      updatedAt: serverTimestamp(),
      updatedBy: String(auth.currentUser.email || 'admin').slice(0, 160),
    });
  } catch (_) {}
}

window.CompanyBrainDrive = {
  scopes: DRIVE_SCOPES,
  connect: connectGoogleDrive,
  getToken: getDriveAccessToken,
  hasToken: () => !!getDriveAccessToken(),
  clearToken: clearDriveAccessToken,
  listFolders: listDriveFolders,
  listFolderFiles: listDriveFolderFiles,
  googleIconHtml: GOOGLE_ICON,
};

window.CompanyBrainDB = {
  saveGame,
  listMyGames,
  getGame,
  deleteGame,
  listAllLeadsForAdmin,
  listAllLeadsAdmin: listAllLeadsForAdmin,
  updateLeadAdmin,
  deleteLeadAdmin,
  listAllGamesForAdmin,
  listAllGamesAdmin: listAllGamesForAdmin,
  listAllRolesForAdmin,
  listAllRolesAdmin: listAllRolesForAdmin,
  saveRoleInFirestore,
  setUserRoleAdmin: saveRoleInFirestore,
  listAllAccessLogsForAdmin,
  listAllAccessLogsAdmin: listAllAccessLogsForAdmin,
  mirrorAppConfigInFirestore,
  saveAppConfigAdmin: mirrorAppConfigInFirestore,
  getSyncState() { return { ...syncState }; },
  subscribeSync(fn) {
    syncListeners.add(fn);
    return () => syncListeners.delete(fn);
  },
};

window.CompanyBrainAuth = {
  init,
  getState,
  getIdToken,
  logAccessEvent,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  loginWithGoogle,
  logout,
  saveLead,
  renderGate,
  userBadgeHtml,
  validateCorporateEmail,
  isPublicEmailDomain,
};

window.dispatchEvent(new CustomEvent('cb-auth-ready'));
init();

