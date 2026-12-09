// Company Brain em banco de dados (Firestore da plataforma). Mesma interface dos outros conectores,
// então estrutura inicial, varredura, Plano B, agentes, notícias e cockpit funcionam sem mudança.
const DB = require('../brainDb');
const abertos = new Set();

class BancoProvider {
  constructor(room) {
    this.kind = 'banco';
    this.room = room;
    const cfg = (room.storage && room.storage.config) || {};
    this.brainId = String(cfg.brainId || `sala-${room.id}`).replace(/[^\w\-]+/g, '-').slice(0, 80);
    this.modo = cfg.modo === 'vetorizado' ? 'vetorizado' : 'texto';
  }
  async info() {
    if (!abertos.has(this.brainId)) {
      await DB.abrir(this.brainId, { roomId: this.room.id, salaNome: this.room.name, modo: this.modo, ator: { tipo: 'mediador', nome: 'mediador da sala' } });
      abertos.add(this.brainId);
    }
    const c = DB.config();
    return { account: c.descricao, root: `Banco de dados · ${this.brainId}`, brainId: this.brainId };
  }
  async ensureFolder() { /* pastas são só prefixos de caminho no banco */ }
  async writeText(rel, text, meta) { await this.info(); return DB.gravar(this.brainId, rel, text, meta || {}); }
  async list() { await this.info(); return DB.listar(this.brainId); }
  async readText(file) { return DB.ler(this.brainId, typeof file === 'string' ? file : file.path); }
  async readBuffer(file) { return Buffer.from(await this.readText(file), 'utf8'); }
  async download(file) { return { buffer: await this.readBuffer(file), mime: file.mime || 'text/markdown', filename: file.name }; }
  async trashFile(fileId, meta) {
    const files = await DB.listar(this.brainId);
    const f = files.find(x => x.id === fileId || x.path === fileId);
    if (!f) throw new Error('Arquivo não encontrado no Company Brain');
    return DB.excluir(this.brainId, f.path, meta || { ator: { tipo: 'mediador', nome: 'mediador da sala' }, via: 'app' });
  }
}
BancoProvider._esquecerAbertos = () => abertos.clear();
BancoProvider.brainIdDe = room => new BancoProvider(room).brainId;
module.exports = BancoProvider;
