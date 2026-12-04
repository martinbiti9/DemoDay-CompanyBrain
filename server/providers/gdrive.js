// Google Drive (API v3). Pasta raiz criada em "Meu Drive". Lê também Documentos e Planilhas Google criados pelas IAs.
const { accessToken } = require('../oauth');
const { bufferToText, mimeFor } = require('../extract');
const API = 'https://www.googleapis.com/drive/v3';
const UP = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const EXPORT = {
  'application/vnd.google-apps.document': { text: 'text/plain', file: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: '.docx' },
  'application/vnd.google-apps.spreadsheet': { text: 'text/csv', file: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: '.xlsx' },
  'application/vnd.google-apps.presentation': { text: 'text/plain', file: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: '.pptx' },
};
const q = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

class GDriveProvider {
  constructor(cfg, secrets, state) {
    this.kind = 'gdrive'; this.tok = secrets && secrets.gdrive; this.state = state || {}; // state.rootId é guardado na sala
    this.rootName = (cfg && cfg.rootName) || 'Company Brain AfroConnect';
    if (cfg && cfg.rootId && !this.state.rootId) this.state.rootId = String(cfg.rootId).trim();
    if (!this.tok || !this.tok.access_token) throw new Error('Conecte sua conta Google Drive');
  }
  async h(extra) { return { Authorization: `Bearer ${await accessToken('gdrive', this.tok)}`, ...(extra || {}) }; }
  async api(method, url, body, headers) {
    const r = await fetch(url, { method, headers: await this.h(headers || (body && typeof body === 'string' ? {} : { 'Content-Type': 'application/json' })), body: body && typeof body !== 'string' && !(body instanceof Buffer) ? JSON.stringify(body) : body });
    if (r.status === 401) throw new Error('Sessão do Google Drive expirou. Clique em "Renovar acesso ao Drive" para reconectar.');
    if (!r.ok) throw new Error(`Google Drive ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r;
  }
  async findChild(parent, name, folder) {
    const query = `name='${q(name)}' and '${parent}' in parents and trashed=false` + (folder ? ` and mimeType='${FOLDER}'` : '');
    const r = await (await this.api('GET', `${API}/files?q=${encodeURIComponent(query)}&fields=files(id,name,mimeType)&pageSize=10&supportsAllDrives=true&includeItemsFromAllDrives=true`)).json();
    return r.files[0] || null;
  }
  async mkdir(parent, name) {
    const found = await this.findChild(parent, name, true);
    if (found) return found.id;
    const r = await (await this.api('POST', `${API}/files?fields=id&supportsAllDrives=true`, { name, mimeType: FOLDER, parents: [parent] })).json();
    return r.id;
  }
  async rootId() {
    if (!this.state.rootId) this.state.rootId = await this.mkdir('root', this.rootName);
    return this.state.rootId;
  }
  async folderId(rel) {
    let id = await this.rootId();
    for (const part of String(rel || '').split('/').filter(Boolean)) id = await this.mkdir(id, part);
    return id;
  }
  async info() {
    const about = await (await this.api('GET', `${API}/about?fields=user(emailAddress,displayName)`)).json();
    const id = await this.rootId();
    let folderLabel = this.rootName;
    try {
      const meta = await (await this.api('GET', `${API}/files/${encodeURIComponent(id)}?fields=id,name&supportsAllDrives=true`)).json();
      if (meta && meta.name) {
        folderLabel = meta.name;
        this.rootName = meta.name;
      }
    } catch { /* usa rootName informado */ }
    return { account: (about.user && (about.user.emailAddress || about.user.displayName)) || 'Google Drive', root: `Meu Drive/${folderLabel}`, rootId: id };
  }
  async ensureFolder(rel) { await this.folderId(rel); }
  async writeText(rel, text) {
    const parts = rel.split('/'); const name = parts.pop();
    const parent = await this.folderId(parts.join('/'));
    const existing = await this.findChild(parent, name, false);
    if (existing) { await this.api('PATCH', `${UP}/files/${existing.id}?uploadType=media&supportsAllDrives=true`, text, { 'Content-Type': 'text/markdown; charset=utf-8' }); return; }
    const boundary = 'cb' + Date.now();
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parent] })}\r\n--${boundary}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`;
    await this.api('POST', `${UP}/files?uploadType=multipart&supportsAllDrives=true`, Buffer.from(body, 'utf8'), { 'Content-Type': `multipart/related; boundary=${boundary}` });
  }
  async trashFile(fileId) {
    if (!fileId) throw new Error('Arquivo sem identificador no Google Drive');
    await this.api('PATCH', `${API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, { trashed: true });
  }
  async list() {
    const out = [];
    const walk = async (id, rel, depth) => {
      if (depth > 4) return;
      let pageToken = '';
      do {
        const query = `'${id}' in parents and trashed=false`;
        const r = await (await this.api('GET', `${API}/files?q=${encodeURIComponent(query)}&fields=nextPageToken,files(id,name,mimeType,modifiedTime,size,md5Checksum,version)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true${pageToken ? '&pageToken=' + pageToken : ''}`)).json();
        for (const f of (r.files || [])) {
          const p = rel ? `${rel}/${f.name}` : f.name;
          if (f.mimeType === FOLDER) await walk(f.id, p, depth + 1);
          else out.push({ id: f.id, path: p, name: f.name, mime: f.mimeType, size: Number(f.size || 0), modified: f.modifiedTime, version: f.version || f.modifiedTime });
        }
        pageToken = r.nextPageToken || '';
      } while (pageToken);
    };
    await walk(await this.rootId(), '', 0);
    return out;
  }
  async readText(file) {
    const ex = EXPORT[file.mime];
    if (ex) return (await (await this.api('GET', `${API}/files/${file.id}/export?mimeType=${encodeURIComponent(ex.text)}`)).text());
    const buf = Buffer.from(await (await this.api('GET', `${API}/files/${file.id}?alt=media&supportsAllDrives=true`)).arrayBuffer());
    return bufferToText(buf, file.name, file.mime);
  }
  async download(file) {
    const ex = EXPORT[file.mime];
    if (ex) {
      const buf = Buffer.from(await (await this.api('GET', `${API}/files/${file.id}/export?mimeType=${encodeURIComponent(ex.file)}`)).arrayBuffer());
      return { buffer: buf, mime: ex.file, filename: file.name + ex.ext };
    }
    const buf = Buffer.from(await (await this.api('GET', `${API}/files/${file.id}?alt=media&supportsAllDrives=true`)).arrayBuffer());
    return { buffer: buf, mime: mimeFor(file.name), filename: file.name };
  }
}
module.exports = GDriveProvider;
