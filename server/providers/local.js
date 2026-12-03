// Pasta local (ou pasta sincronizada do Google Drive / OneDrive no computador que roda o jogo).
const fs = require('fs');
const path = require('path');
const { bufferToText, mimeFor } = require('../extract');

class LocalProvider {
  constructor(cfg) {
    this.kind = 'local';
    this.root = path.resolve(cfg.root);
  }
  abs(rel) {
    const p = path.resolve(this.root, rel || '.');
    if (p !== this.root && !p.startsWith(this.root + path.sep)) throw new Error('Caminho fora do Company Brain');
    return p;
  }
  async info() { fs.mkdirSync(this.root, { recursive: true }); return { account: 'pasta local', root: this.root }; }
  async ensureFolder(rel) { fs.mkdirSync(this.abs(rel), { recursive: true }); }
  async writeText(rel, text) { const p = this.abs(rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text, 'utf8'); }
  async list() {
    const out = [];
    const walk = (dir, rel, depth) => {
      if (depth > 4) return;
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name.startsWith('.')) continue;
        const r = rel ? `${rel}/${ent.name}` : ent.name;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full, r, depth + 1);
        else if (ent.isFile()) {
          const st = fs.statSync(full);
          out.push({ id: r, path: r, name: ent.name, mime: mimeFor(ent.name), size: st.size, modified: st.mtime.toISOString(), version: `${st.size}:${st.mtimeMs}` });
        }
      }
    };
    if (fs.existsSync(this.root)) walk(this.root, '', 0);
    return out;
  }
  async readBuffer(file) { return fs.readFileSync(this.abs(file.path)); }
  async readText(file) { return bufferToText(await this.readBuffer(file), file.name, file.mime); }
  async download(file) { return { buffer: await this.readBuffer(file), mime: mimeFor(file.name), filename: file.name }; }
}
module.exports = LocalProvider;
