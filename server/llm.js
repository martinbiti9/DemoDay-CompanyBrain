// IA opcional para responder no cockpit. Sem configuração, o jogo mostra o prompt aumentado para copiar em qualquer IA.
const cfg = () => ({ provider: (process.env.LLM_PROVIDER || '').toLowerCase(), key: process.env.LLM_API_KEY, model: process.env.LLM_MODEL });
const enabled = () => { const c = cfg(); return !!(c.provider && c.key && c.model); };

async function ask(prompt) {
  const c = cfg();
  if (!enabled()) throw new Error('IA do cockpit não configurada');
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 45000);
  try {
    if (c.provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctrl.signal,
        headers: { 'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: c.model, max_tokens: 900, messages: [{ role: 'user', content: prompt }] }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error ? j.error.message : `HTTP ${r.status}`);
      return (j.content || []).map(x => x.text || '').join('\n').trim();
    }
    if (c.provider === 'openai') {
      const r = await fetch(`${process.env.LLM_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`, { method: 'POST', signal: ctrl.signal,
        headers: { Authorization: `Bearer ${c.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: c.model, messages: [{ role: 'user', content: prompt }] }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error ? j.error.message : `HTTP ${r.status}`);
      return j.choices[0].message.content.trim();
    }
    throw new Error('LLM_PROVIDER deve ser anthropic ou openai');
  } finally { clearTimeout(t); }
}
module.exports = { enabled, ask, info: () => (enabled() ? `${cfg().provider} · ${cfg().model}` : null) };
