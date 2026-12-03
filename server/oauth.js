// OAuth do Google Drive e do OneDrive (Microsoft Graph). Credenciais ficam só no servidor (variáveis de ambiente).
const GOOGLE = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  scope: 'https://www.googleapis.com/auth/drive',
};
const MS_TENANT = () => process.env.MS_TENANT || 'common';
const MS = {
  auth: () => `https://login.microsoftonline.com/${MS_TENANT()}/oauth2/v2.0/authorize`,
  token: () => `https://login.microsoftonline.com/${MS_TENANT()}/oauth2/v2.0/token`,
  scope: 'offline_access Files.ReadWrite User.Read',
};
const baseUrl = () => {
  const pub = process.env.PUBLIC_URL;
  const effective = (pub && !/^https?:\/\/localhost(?::\d+)?\/?$/i.test(pub)) ? pub : (process.env.APP_URL || pub || `http://localhost:${process.env.PORT || 3000}`);
  return effective.replace(/\/$/, '');
};
const available = () => ({
  gdrive: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  onedrive: !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET),
});

function authUrl(kind, state) {
  if (kind === 'gdrive') {
    const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${baseUrl()}/auth/gdrive/callback`, response_type: 'code', scope: GOOGLE.scope, access_type: 'offline', prompt: 'consent', state });
    return `${GOOGLE.auth}?${q}`;
  }
  if (kind === 'onedrive') {
    const q = new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, redirect_uri: `${baseUrl()}/auth/onedrive/callback`, response_type: 'code', scope: MS.scope, response_mode: 'query', state });
    return `${MS.auth()}?${q}`;
  }
  throw new Error('Conector desconhecido');
}

async function tokenRequest(url, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Falha no login: ${j.error_description || j.error || r.status}`);
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000 - 60000 };
}

async function exchange(kind, code) {
  if (kind === 'gdrive') return tokenRequest(GOOGLE.token, { code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: `${baseUrl()}/auth/gdrive/callback`, grant_type: 'authorization_code' });
  return tokenRequest(MS.token(), { code, client_id: process.env.MS_CLIENT_ID, client_secret: process.env.MS_CLIENT_SECRET, redirect_uri: `${baseUrl()}/auth/onedrive/callback`, grant_type: 'authorization_code', scope: MS.scope });
}

// Devolve um access token válido, renovando quando necessário. "tok" é alterado no lugar.
async function accessToken(kind, tok) {
  if (!tok || !tok.access_token) throw new Error('Conecte a conta novamente');
  if (Date.now() < tok.expires_at) return tok.access_token;
  if (!tok.refresh_token) throw new Error('Sessão expirada: conecte a conta novamente');
  const fresh = kind === 'gdrive'
    ? await tokenRequest(GOOGLE.token, { refresh_token: tok.refresh_token, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, grant_type: 'refresh_token' })
    : await tokenRequest(MS.token(), { refresh_token: tok.refresh_token, client_id: process.env.MS_CLIENT_ID, client_secret: process.env.MS_CLIENT_SECRET, grant_type: 'refresh_token', scope: MS.scope });
  tok.access_token = fresh.access_token; tok.expires_at = fresh.expires_at;
  if (fresh.refresh_token) tok.refresh_token = fresh.refresh_token;
  return tok.access_token;
}
module.exports = { authUrl, exchange, accessToken, available, baseUrl };
