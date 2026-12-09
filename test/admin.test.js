process.env.PERSIST = 'false';
process.env.AGENT_STEP_MS = '0';
const { test, describe, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const adminConfig = require('../server/adminConfig');
const adminAuth = require('../server/adminAuth');
const llm = require('../server/llm');
const rag = require('../server/rag');
const infer = require('../server/infer');
const { app, io } = require('../server/index');

describe('Admin Configuration, RBAC, Prompts & Analytics', () => {
  after(() => {
    adminConfig.resetForTests();
    if (io && typeof io.close === 'function') io.close();
  });
  beforeEach(() => {
    adminConfig.resetForTests();
  });

  test('Strict 2-role RBAC: bootstrap admin is martin@biti9.com.br and cannot be demoted', () => {
    assert.equal(adminConfig.getRoleForEmail('martin@biti9.com.br'), 'admin');
    assert.equal(adminConfig.getRoleForEmail('visitante@empresa.com.br'), 'usuario');

    const promoted = adminConfig.setUserRole({
      targetEmail: 'gestor@empresa.com.br',
      role: 'admin',
      name: 'Gestor',
      actorEmail: 'martin@biti9.com.br',
    });
    assert.equal(promoted.role, 'admin');
    assert.equal(adminConfig.getRoleForEmail('gestor@empresa.com.br'), 'admin');

    // Only 'usuario' and 'admin' roles are allowed
    assert.throws(
      () => adminConfig.setUserRole({ targetEmail: 'gestor@empresa.com.br', role: 'editor', actorEmail: 'martin@biti9.com.br' }),
      /Papel inválido/
    );

    // Bootstrap admin cannot be demoted
    assert.throws(
      () => adminConfig.setUserRole({ targetEmail: 'martin@biti9.com.br', role: 'usuario', actorEmail: 'gestor@empresa.com.br' }),
      /administrador principal.*não pode ser rebaixado/i
    );

    // Admin cannot demote themselves
    assert.throws(
      () => adminConfig.setUserRole({ targetEmail: 'gestor@empresa.com.br', role: 'usuario', actorEmail: 'gestor@empresa.com.br' }),
      /não pode remover seu próprio acesso/i
    );
  });

  test('AI config overrides apply to llm.cfg() and support gemini-4-argon and fallback', () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-key-not-exposed';
    try {
      const updated = adminConfig.updateAiConfig({
        primaryModel: 'gemini-4-argon',
        fallbackModel: 'gemini-2.5-flash',
        timeoutMs: 45000,
        maxOutputTokens: 2048,
        thinkingFast: 'low',
        thinkingBalanced: 'high',
        thinkingDeep: 'high',
        autoInfer: false,
        agentAiText: false,
      }, 'martin@biti9.com.br');

      assert.equal(updated.primaryModel, 'gemini-4-argon');
      assert.equal(updated.autoInfer, false);

      const c = llm.cfg();
      assert.equal(c.model, 'gemini-4-argon');
      assert.equal(c.fallbackModel, 'gemini-2.5-flash');

      // Secret status never exposes the API key
      const secret = llm.secretStatus();
      assert.equal(secret.configured, true);
      assert.equal(secret.effectivePrimaryModel, 'gemini-4-argon');
      assert.equal(Object.prototype.hasOwnProperty.call(secret, 'key'), false);

      // shouldAutoInfer respects autoInfer=false
      assert.equal(infer.shouldAutoInfer({}, null, []), false);
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  test('Hardcoded prompts can be customized at runtime and restored to factory defaults', () => {
    const before = adminConfig.getPromptsWithMeta();
    assert.equal(before.analista.isCustomized, false);

    adminConfig.updatePrompts({
      analista: 'Instrução customizada para o Analista.',
      ragTemplate: 'CONTEXTO:\n{{contexto}}\n\nPERGUNTA:\n{{pergunta}}',
    }, 'martin@biti9.com.br');

    const afterUpdate = adminConfig.getPromptsWithMeta();
    assert.equal(afterUpdate.analista.isCustomized, true);
    assert.equal(adminConfig.getPrompt('analista'), 'Instrução customizada para o Analista.');

    const aug = rag.augmentedPrompt('Qual a margem?', [{ n: 1, path: '01_Comercial/proposta.md', text: 'Margem de 31%' }]);
    assert.match(aug, /CONTEXTO:/);
    assert.match(aug, /Qual a margem\?/);

    adminConfig.resetPrompt('all', 'martin@biti9.com.br');
    const afterReset = adminConfig.getPromptsWithMeta();
    assert.equal(afterReset.analista.isCustomized, false);
    assert.equal(afterReset.ragTemplate.isCustomized, false);
  });

  test('Analytics config validates GA4, GTM, and Meta Pixel IDs', () => {
    const cfg = adminConfig.updateAnalyticsConfig({
      enabled: true,
      ga4MeasurementId: 'G-ABC1234567',
      gtmContainerId: 'GTM-XYZ9876',
      metaPixelId: '123456789012',
      events: { pageView: true, ragQuery: false },
    }, 'martin@biti9.com.br');

    assert.equal(cfg.enabled, true);
    assert.equal(cfg.ga4MeasurementId, 'G-ABC1234567');
    assert.equal(cfg.gtmContainerId, 'GTM-XYZ9876');
    assert.equal(cfg.metaPixelId, '123456789012');
    assert.equal(cfg.events.ragQuery, false);

    assert.throws(
      () => adminConfig.updateAnalyticsConfig({ ga4MeasurementId: 'INVALID' }),
      /GA4 Measurement ID inválido/
    );
    assert.throws(
      () => adminConfig.updateAnalyticsConfig({ gtmContainerId: 'BAD-GTM' }),
      /GTM Container ID inválido/
    );
    assert.throws(
      () => adminConfig.updateAnalyticsConfig({ metaPixelId: 'abc' }),
      /Meta Pixel ID inválido/
    );
  });

  test('Access logs record and filter events by type, email, and domain', () => {
    adminConfig.logAccess({
      type: 'login',
      email: 'martin@biti9.com.br',
      name: 'Martin',
      company: 'BITi9',
      route: '#/',
      detail: 'Login admin',
    });
    adminConfig.logAccess({
      type: 'room_create',
      email: 'ana@cliente.com.br',
      name: 'Ana',
      company: 'Cliente SA',
      roomCode: 'AB12CD',
      route: '#/criar',
      detail: 'Criou sala',
    });

    const all = adminConfig.queryAccessLogs({});
    assert.equal(all.length, 2);

    const onlyLogin = adminConfig.queryAccessLogs({ type: 'login' });
    assert.equal(onlyLogin.length, 1);
    assert.equal(onlyLogin[0].email, 'martin@biti9.com.br');

    const byDomain = adminConfig.queryAccessLogs({ domain: 'cliente.com.br' });
    assert.equal(byDomain.length, 1);
    assert.equal(byDomain[0].roomCode, 'AB12CD');
  });

  test('Admin HTTP endpoints enforce authentication and admin role (401 / 403 / 200)', async () => {
    adminAuth.setTokenVerifierForTests(async (token) => {
      if (token === 'token-admin') {
        return { uid: 'uid-admin', email: 'martin@biti9.com.br', name: 'Martin', email_verified: true };
      }
      if (token === 'token-user') {
        return { uid: 'uid-user', email: 'colaborador@empresa.com.br', name: 'Colaborador', email_verified: true };
      }
      throw new Error('Invalid token');
    });

    const srv = app.listen(0);
    const port = srv.address().port;
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. Unauthenticated -> 401
      const res401 = await fetch(`${base}/api/admin/overview`);
      assert.equal(res401.status, 401);

      // 2. Authenticated as 'usuario' -> 403 on /api/admin/overview, 200 on /api/auth/role
      const resRoleUser = await fetch(`${base}/api/auth/role`, {
        headers: { Authorization: 'Bearer token-user' },
      });
      assert.equal(resRoleUser.status, 200);
      const roleUserJson = await resRoleUser.json();
      assert.equal(roleUserJson.role, 'usuario');
      assert.equal(roleUserJson.isAdmin, false);

      const res403 = await fetch(`${base}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-user' },
      });
      assert.equal(res403.status, 403);

      // 3. Authenticated as 'admin' -> 200 on all endpoints used by public/admin.js
      const adminHeaders = { Authorization: 'Bearer token-admin', 'Content-Type': 'application/json' };
      const getEndpoints = [
        '/api/admin/overview',
        '/api/admin/ai',
        '/api/admin/prompts',
        '/api/admin/analytics',
        '/api/admin/roles',
        '/api/admin/accesses?limit=800',
        '/api/admin/access-logs?limit=800',
        '/api/admin/rooms',
        '/api/admin/storage',
      ];
      for (const ep of getEndpoints) {
        const res = await fetch(`${base}${ep}`, { headers: adminHeaders });
        assert.equal(res.status, 200, `Expected 200 on GET ${ep}, got ${res.status}`);
        const body = await res.json();
        assert.equal(body.ok, true, `Expected ok: true on GET ${ep}`);
      }

      const res200 = await fetch(`${base}/api/admin/overview`, { headers: adminHeaders });
      const overview = await res200.json();
      assert.equal(overview.me.role, 'admin');
      assert.ok(Array.isArray(overview.ai.recommendedModels));
      assert.ok(overview.ai.recommendedModels.some(m => m.id === 'gemini-4-argon'));

      // Verify PUT /api/admin/ai with profiles payload from public/admin.js
      const aiPut = await fetch(`${base}/api/admin/ai`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          model: 'gemini-4-argon',
          fallbackModel: 'gemini-3.1-flash-lite',
          autoInfer: true,
          agentAiText: true,
          profiles: {
            analista: { thinking: 'high', timeoutMs: 90000, maxOutputTokens: 0 },
          },
        }),
      });
      assert.equal(aiPut.status, 200);
      const aiPutJson = await aiPut.json();
      assert.equal(aiPutJson.ok, true);
      assert.equal(aiPutJson.config.model, 'gemini-4-argon');

      // Verify PUT /api/admin/prompts/:key from public/admin.js
      const prPut = await fetch(`${base}/api/admin/prompts/analista`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ text: 'Novo prompt do analista em teste.' }),
      });
      assert.equal(prPut.status, 200);
      const prPutJson = await prPut.json();
      assert.equal(prPutJson.ok, true);
      assert.equal(prPutJson.prompt.isCustomized, true);
      assert.ok(Array.isArray(prPutJson.prompts));
    } finally {
      adminAuth.setTokenVerifierForTests(null);
      adminConfig.resetForTests();
      if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
      await new Promise(resolve => srv.close(resolve));
    }
  });
});

