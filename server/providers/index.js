const path = require('path');
const LocalProvider = require('./local');
const GitHubProvider = require('./github');
const GDriveProvider = require('./gdrive');
const OneDriveProvider = require('./onedrive');

const LOCAL_BASE = () => path.resolve(process.env.LOCAL_BRAINS_DIR || path.join(__dirname, '..', '..', 'brains'));
const allowAbsolute = () => process.env.ALLOW_LOCAL_ABSOLUTE === 'true';

function localRoot(folder, roomId) {
  const f = String(folder || '').trim();
  if (f && path.isAbsolute(f)) {
    if (!allowAbsolute()) throw new Error('Caminho absoluto desativado neste servidor (ALLOW_LOCAL_ABSOLUTE=false). Use só um nome de pasta.');
    return f;
  }
  const safe = (f || `sala-${roomId}`).replace(/[^\w\- ]+/g, '').trim() || `sala-${roomId}`;
  return path.join(LOCAL_BASE(), safe);
}

function makeProvider(room) {
  const st = room.storage; const sec = room._secrets || {};
  if (!st || !st.provider) throw new Error('Escolha onde fica o Company Brain');
  st.state = st.state || {};
  if (st.provider === 'local') return new LocalProvider({ root: localRoot(st.config.folder, room.id) });
  if (st.provider === 'github') return new GitHubProvider(st.config, sec);
  if (st.provider === 'gdrive') return new GDriveProvider(st.config, sec, st.state);
  if (st.provider === 'onedrive') return new OneDriveProvider(st.config, sec);
  throw new Error('Conector desconhecido');
}
module.exports = { makeProvider, allowAbsolute, LOCAL_BASE };
