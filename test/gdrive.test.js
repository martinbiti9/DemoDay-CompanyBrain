const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.PERSIST = 'false';

const store = require('../server/store');
const GDriveProvider = require('../server/providers/gdrive');
const { server } = require('../server/index');

const REQUIRED_DRIVE_SCOPES = [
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
];

function startEphemeralServer() {
  return new Promise(resolve => {
    const listener = server.listen(0, '127.0.0.1', () => {
      const addr = listener.address();
      resolve({ url: `http://127.0.0.1:${addr.port}`, close: () => new Promise(r => listener.close(r)) });
    });
  });
}

test('public/auth.js declares all 13 Drive scopes and keeps access tokens strictly in memory', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'auth.js'), 'utf8');
  for (const scope of REQUIRED_DRIVE_SCOPES) {
    assert.ok(src.includes(`'${scope}'`), `Missing Drive scope in public/auth.js: ${scope}`);
  }
  assert.ok(!/localStorage\.setItem\([^)]*accessToken/i.test(src), 'Must not persist Drive access token to localStorage');
  assert.ok(!/sessionStorage\.setItem\([^)]*accessToken/i.test(src), 'Must not persist Drive access token to sessionStorage');
  assert.ok(src.includes('clearDriveAccessToken()'), 'Must clear Drive token on sign out');
});

test('GDriveProvider accepts client-managed Bearer token and existing rootId', async () => {
  const state = {};
  const prov = new GDriveProvider(
    { rootName: 'Minha Pasta', rootId: '1AbCdEfGhIjKlMnOp' },
    { gdrive: { access_token: 'fake-token', expires_at: Date.now() + 60000, clientManaged: true } },
    state
  );
  assert.equal(state.rootId, '1AbCdEfGhIjKlMnOp');
  const headers = await prov.h();
  assert.equal(headers.Authorization, 'Bearer fake-token');
});

test('Firebase config preserves firestoreDatabaseId and Drive routes enforce ownerKey + Bearer token', async () => {
  const srv = await startEphemeralServer();
  try {
    const cfgRes = await fetch(`${srv.url}/api/firebase-config`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.ok(cfg.firestoreDatabaseId, 'firestoreDatabaseId must be preserved in /api/firebase-config');

    const appCfg = await (await fetch(`${srv.url}/api/config`)).json();
    assert.equal(appCfg.oauth.gdriveClient, true);

    const room = store.createRoom({ name: 'Teste Drive' });

    const forbidden = await fetch(`${srv.url}/api/rooms/${room.id}/gdrive/connect`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-owner-key': 'wrong-key' },
      body: JSON.stringify({ rootName: 'Pasta' }),
    });
    assert.equal(forbidden.status, 403);

    const unauth = await fetch(`${srv.url}/api/rooms/${room.id}/gdrive/connect`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-owner-key': room.ownerKey },
      body: JSON.stringify({ rootName: 'Pasta' }),
    });
    assert.equal(unauth.status, 401);

    const oldRedirect = await fetch(`${srv.url}/auth/gdrive/start?room=${room.id}&key=${room.ownerKey}`);
    assert.equal(oldRedirect.status, 400);
  } finally {
    await srv.close();
  }
});
