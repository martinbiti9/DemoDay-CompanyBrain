const fs = require('fs');
const path = require('path');
const adminConfig = require('./adminConfig');

let firebaseAdminApp = null;
let customTokenVerifier = null;

function getFirebaseProjectId() {
  try {
    const cfgPath = path.join(__dirname, '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (cfg && cfg.projectId) return cfg.projectId;
    }
  } catch (_) {}
  return process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || 'biti9-performevaluationsummary';
}

function ensureFirebaseAdmin() {
  if (firebaseAdminApp) return firebaseAdminApp;
  const admin = require('firebase-admin');
  if (admin.apps && admin.apps.length > 0) {
    firebaseAdminApp = admin.apps[0];
    return firebaseAdminApp;
  }
  firebaseAdminApp = admin.initializeApp({
    projectId: getFirebaseProjectId()
  });
  return firebaseAdminApp;
}

// Banco Firestore nomeado do projeto (o AI Studio cria um banco próprio por app).
function firestoreDatabaseId() {
  if (process.env.FIRESTORE_DATABASE_ID) return process.env.FIRESTORE_DATABASE_ID.trim();
  try {
    const cfgPath = path.join(__dirname, '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) { const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); if (cfg && cfg.firestoreDatabaseId) return cfg.firestoreDatabaseId; }
  } catch (_) {}
  return '(default)';
}

function setTokenVerifierForTests(fn) {
  customTokenVerifier = typeof fn === 'function' ? fn : null;
}

async function verifyBearerToken(req) {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  if (customTokenVerifier) {
    return await customTokenVerifier(token);
  }

  ensureFirebaseAdmin();
  const { getAuth } = require('firebase-admin/auth');
  const decoded = await getAuth().verifyIdToken(token);
  return decoded;
}

async function requireAuth(req, res, next) {
  try {
    const decoded = await verifyBearerToken(req);
    if (!decoded || !decoded.email) {
      return res.status(401).json({
        error: 'Autenticação necessária. Faça login com sua conta Google.'
      });
    }
    const email = adminConfig.normalizeEmail(decoded.email);
    const role = adminConfig.getRoleForEmail(email);
    req.authUser = {
      uid: decoded.uid || decoded.sub || '',
      email,
      name: decoded.name || email.split('@')[0],
      picture: decoded.picture || '',
      emailVerified: Boolean(decoded.email_verified),
      role
    };
    return next();
  } catch (err) {
    return res.status(401).json({
      error: 'Token de autenticação inválido ou expirado.',
      detail: err.message
    });
  }
}

async function requireAdmin(req, res, next) {
  await requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      return res.status(403).json({
        error: 'Acesso restrito a administradores do Company Brain.',
        role: req.authUser ? req.authUser.role : 'visitante'
      });
    }
    return next();
  });
}

module.exports = {
  verifyBearerToken,
  requireAuth,
  requireAdmin,
  setTokenVerifierForTests,
  ensureFirebaseAdmin,
  getFirebaseProjectId,
  firestoreDatabaseId,
};
