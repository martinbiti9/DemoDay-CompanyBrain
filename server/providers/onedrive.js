// OneDrive (Microsoft Graph). Pasta raiz criada na raiz do OneDrive da conta conectada.
const { accessToken } = require('../oauth');
const { bufferToText, mimeFor } = require('../extract');
const G = 'https://graph.microsoft.com/v1.0/me/drive';
const enc = p => p.split('/').filter(Boolean).map(encodeURIComponent).join('/');

class OneDriveProvider {
  constructor(cfg, secrets) {
    this.kind = 'onedrive'; this.tok = secrets && secrets.onedrive;
    this.rootName = cfg.rootName || 'Company Brain AfroConnect';
    if (!this.tok) throw new Error('Conecte a conta Microsoft');
  }
  full(rel) { return [this.rootName, rel].filter(Boolean).join('/'); }
  async api(method, url, body, headers) {
    const r = await fetch(url, { method, headers: { Authorization: `Bearer ${await accessToken('onedrive', this.tok)}`, ...(headers || (body && typeof body !== 'string' ? { 'Content-Type': 'application/json' } : {})) }, body: body && typeof body !== 'string' ? JSON.stringify(body) : body });
    if (r.status === 404) return null;
    if (!r.ok && r.status !== 409) throw new Error(`OneDrive ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r;
  }
  async info() {
    const me = await (await this.api('GET', 'https://graph.microsoft.com/v1.0/me?$select=userPrincipalName,displayName')).json();
    await this.ensureFolder('');
    return { account: me.userPrincipalName || me.displayName, root: `OneDrive/${this.rootName}` };
  }
  async ensureFolder(rel) {
    const parts = this.full(rel).split('/').filter(Boolean);
    let cur = '';
    for (const part of parts) {
      const next = cur ? `${cur}/${part}` : part;
      const exists = await this.api('GET', `${G}/root:/${enc(next)}`);
      if (!exists) {
        const url = cur ? `${G}/root:/${enc(cur)}:/children` : `${G}/root/children`;
        await this.api('POST', url, { name: part, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' });
      }
      cur = next;
    }
  }
  async writeText(rel, text) {
    const parts = rel.split('/'); parts.pop(); if (parts.length) await this.ensureFolder(parts.join('/'));
    await this.api('PUT', `${G}/root:/${enc(this.full(rel))}:/content`, text, { 'Content-Type': 'text/plain; charset=utf-8' });
  }
  async list() {
    const out = [];
    const walk = async (rel, depth) => {
      if (depth > 4) return;
      let url = `${G}/root:/${enc(this.full(rel))}:/children?$select=id,name,size,lastModifiedDateTime,eTag,file,folder&$top=200`;
      while (url) {
        const r = await this.api('GET', url);
        if (!r) return;
        const j = await r.json();
        for (const it of j.value) {
          const p = rel ? `${rel}/${it.name}` : it.name;
          if (it.folder) await walk(p, depth + 1);
          else out.push({ id: it.id, path: p, name: it.name, mime: (it.file && it.file.mimeType) || mimeFor(it.name), size: it.size, modified: it.lastModifiedDateTime, version: it.eTag });
        }
        url = j['@odata.nextLink'] || '';
      }
    };
    await walk('', 0);
    return out;
  }
  async readBuffer(file) { const r = await this.api('GET', `${G}/items/${file.id}/content`); return Buffer.from(await r.arrayBuffer()); }
  async readText(file) { return bufferToText(await this.readBuffer(file), file.name, file.mime); }
  async download(file) { return { buffer: await this.readBuffer(file), mime: mimeFor(file.name), filename: file.name }; }
}
module.exports = OneDriveProvider;
