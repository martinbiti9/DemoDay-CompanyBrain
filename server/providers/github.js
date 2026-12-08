// GitHub: repositório privado, branch e pasta base. Autenticação por token (fine-grained, permissão Contents: read and write).
const { bufferToText, mimeFor } = require('../extract');
const API = 'https://api.github.com';

class GitHubProvider {
  constructor(cfg, secrets) {
    this.kind = 'github';
    const [owner, repo] = String(cfg.repo || '').replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').split('/');
    this.owner = owner; this.repo = repo;
    this.branch = cfg.branch || 'main';
    const rawBase = cfg.basePath === undefined || cfg.basePath === null ? 'company-brain' : String(cfg.basePath);
    this.base = rawBase.replace(/^\/+|\/+$/g, '');
    this.token = secrets && secrets.githubToken;
    if (!this.owner || !this.repo) throw new Error('Informe o repositório no formato dono/repositorio');
    if (!this.token) throw new Error('Informe um token do GitHub');
  }
  full(rel) { return [this.base, rel].filter(Boolean).join('/'); }
  async req(method, url, body) {
    const r = await fetch(API + url, { method, headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'demoday-companybrain' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.status === 204 ? {} : r.json();
  }
  async info() {
    const repo = await this.req('GET', `/repos/${this.owner}/${this.repo}`);
    if (!repo) throw new Error('Repositório não encontrado ou sem acesso');
    if (repo.permissions && !repo.permissions.push) throw new Error('O token não tem permissão de escrita neste repositório');
    const u = await this.req('GET', '/user').catch(() => null);
    return { account: u ? u.login : this.owner, root: `${this.owner}/${this.repo}@${this.branch}${this.base ? '/' + this.base : ''}` };
  }
  async ensureFolder() { /* Git não guarda pastas vazias: as pastas nascem com os arquivos _Kit e LEIA-ME */ }
  async writeText(rel, text) {
    const p = this.full(rel).split('/').map(encodeURIComponent).join('/');
    // Se uma IA da mesa grava o mesmo arquivo entre a leitura e a escrita, o GitHub recusa (409/422, sha
    // diferente). Relê e tenta de novo, em vez de perder a gravação.
    for (let tentativa = 0; ; tentativa++) {
      const cur = await this.req('GET', `/repos/${this.owner}/${this.repo}/contents/${p}?ref=${encodeURIComponent(this.branch)}`);
      try {
        await this.req('PUT', `/repos/${this.owner}/${this.repo}/contents/${p}`, { message: `Company Brain: ${rel}`, content: Buffer.from(text, 'utf8').toString('base64'), branch: this.branch, sha: cur && cur.sha });
        return;
      } catch (e) {
        if (tentativa < 2 && /GitHub (409|422)/.test(e.message) && /sha|does not match|conflict/i.test(e.message)) continue;
        throw e;
      }
    }
  }
  detectPrefix(blobs) {
    const configured = this.base ? this.base + '/' : '';
    const hasConfigured = configured
      ? blobs.some(t => t.path.startsWith(configured))
      : blobs.some(t => /^(00_Conhecimento|01_Comercial|02_Operac|03_Financeiro|04_(Clientes|PosVendas)|05_Diretoria)\//i.test(t.path));
    if (hasConfigured) return configured;
    const manual = blobs.find(t => /(^|\/)00_Conhecimento\/Manual_AfroConnect\.md$/i.test(t.path));
    if (manual) return manual.path.replace(/00_Conhecimento\/Manual_AfroConnect\.md$/i, '');
    const areaHit = blobs.find(t => /(^|\/)(01_Comercial|02_Operac[^/]*|03_Financeiro|04_(?:Clientes|PosVendas)|05_Diretoria)\//i.test(t.path));
    if (areaHit) {
      const m = areaHit.path.match(/^(.*?)(?:01_Comercial|02_Operac[^/]*|03_Financeiro|04_(?:Clientes|PosVendas)|05_Diretoria)\//i);
      if (m) return m[1] || '';
    }
    return configured;
  }
  async list() {
    let tree;
    try { tree = await this.req('GET', `/repos/${this.owner}/${this.repo}/git/trees/${encodeURIComponent(this.branch)}?recursive=1`); }
    catch (e) { if (/GitHub 409/.test(e.message)) return []; throw e; }
    if (!tree) return [];
    const blobs = (tree.tree || []).filter(t => t.type === 'blob');
    const prefix = this.detectPrefix(blobs);
    if (prefix !== (this.base ? this.base + '/' : '')) {
      this.base = prefix.replace(/\/+$/, '');
    }
    return blobs.filter(t => t.path.startsWith(prefix)).map(t => {
      const rel = t.path.slice(prefix.length);
      const name = rel.split('/').pop();
      return { id: t.sha, path: rel, name, mime: mimeFor(name), size: t.size, modified: null, version: t.sha };
    }).filter(f => !f.name.startsWith('.'));
  }
  async readBuffer(file) {
    const b = await this.req('GET', `/repos/${this.owner}/${this.repo}/git/blobs/${file.id}`);
    return Buffer.from(b.content, b.encoding === 'base64' ? 'base64' : 'utf8');
  }
  async readText(file) { return bufferToText(await this.readBuffer(file), file.name, file.mime); }
  async download(file) { return { buffer: await this.readBuffer(file), mime: mimeFor(file.name), filename: file.name }; }
}
module.exports = GitHubProvider;
