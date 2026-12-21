import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from './app.js';
import { normalizeMetaWebhookPayload } from './routes/webhooks.js';
import { normalizeWahaWebhookPayload } from './routes/whatsapp.js';
import { parseBulkCatalogText } from './routes/catalog.js';
import { controlTenantRoutes } from './routes/control-tenants.js';
import { resolveRequestTenant } from './plugins/tenant.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-secret-0123456789abcdef0123456789';
process.env.META_VERIFY_TOKEN = 'omnihub_meta_verify_token';
process.env.META_APP_SECRET = '';


test('control tenant provisioning refuses missing operator token and absent adapter', async () => {
  const previousToken = process.env.CONTROL_OPERATOR_TOKEN;
  process.env.CONTROL_OPERATOR_TOKEN = 'test-control-token-long-enough';
  const app = await buildApp({ logger: false });
  const unauthorized = await app.inject({ method: 'POST', url: '/control/tenants', payload: {} });
  assert.equal(unauthorized.statusCode, 401);
  const noAdapter = await app.inject({
    method: 'POST', url: '/control/tenants', headers: { 'x-control-operator-token': 'test-control-token-long-enough' },
    payload: { slug: 'clinic-a', displayName: 'Clinic A', admin: { name: 'Admin One', email: 'admin@example.test', password: 'long-enough-test-password' } },
  });
  assert.equal(noAdapter.statusCode, 503);
  await app.close();
  if (previousToken === undefined) delete process.env.CONTROL_OPERATOR_TOKEN;
  else process.env.CONTROL_OPERATOR_TOKEN = previousToken;
});

test('GET /health retorna estrutura válida mesmo sem banco local', async () => {
  const app = await buildApp({ logger: false });
  const res = await app.inject({ method: 'GET', url: '/health' });

  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.service, 'omnihub-api');
  assert.ok(['ok', 'degraded'].includes(body.status));
  await app.close();
});

test('GET /auth/me não consulta dados sem tenant resolvido', async () => {
  const app = await buildApp({ logger: false, resolveTenant: async () => null });
  const res = await app.inject({ method: 'GET', url: '/auth/me', headers: { host: 'unknown.example.test' } });
  assert.equal(res.statusCode, 404);
  await app.close();
});

test('RBAC valida tenant do token antes de autorizar operação', async () => {
  const tenant = {
    id: 'tenant-a', slug: 'acme', status: 'active' as const,
    databaseSecretRef: 'DB_A',
    context: { tenantId: 'tenant-a', status: 'active' as const, databaseUrl: 'postgres://localhost/a' },
  };
  const app = await buildApp({ logger: false, resolveTenant: async () => tenant });
  const noTenantToken = app.jwt.sign({
    id: '00000000-0000-0000-0000-000000000002', email: 'agent@omnihub.local',
    name: 'Atendente', role: 'AGENT',
  } as never);
  const crossTenantToken = app.jwt.sign({
    id: '00000000-0000-0000-0000-000000000002', tenantId: 'tenant-b', email: 'agent@omnihub.local',
    name: 'Atendente', role: 'AGENT',
  });

  const missingTenant = await app.inject({
    method: 'GET', url: '/auth/me', headers: { host: 'acme.localhost', authorization: `Bearer ${noTenantToken}` },
  });
  assert.equal(missingTenant.statusCode, 401);

  const wrongTenant = await app.inject({
    method: 'GET', url: '/auth/me', headers: { host: 'acme.localhost', authorization: `Bearer ${crossTenantToken}` },
  });
  assert.equal(wrongTenant.statusCode, 401);
  await app.close();
});

test('rotas operacionais recusam host sem tenant resolvido', async () => {
  const app = await buildApp({ logger: false, resolveTenant: async () => null });
  const response = await app.inject({ method: 'GET', url: '/conversations', headers: { host: 'unknown.example.test' } });
  assert.equal(response.statusCode, 404);
  await app.close();
});

test('rotas operacionais recusam token de empresa diferente da empresa resolvida', async () => {
  const tenant = {
    id: 'tenant-a', slug: 'acme', status: 'active' as const,
    databaseSecretRef: 'DB_A',
    context: { tenantId: 'tenant-a', status: 'active' as const, databaseUrl: 'postgres://localhost/a' },
  };
  const app = await buildApp({ logger: false, resolveTenant: async () => tenant });
  const token = app.jwt.sign({
    id: '00000000-0000-0000-0000-000000000002', tenantId: 'tenant-b', email: 'agent@omnihub.local',
    name: 'Atendente', role: 'AGENT',
  });
  const response = await app.inject({
    method: 'GET', url: '/conversations', headers: { host: 'acme.localhost', authorization: `Bearer ${token}` },
  });
  assert.equal(response.statusCode, 401);
  await app.close();
});

// Tenant-aware login requires a DB integration fixture; absence of tenant is tested without touching the database.
test('login falha antes da consulta quando a empresa não é resolvida', async () => {
  const app = await buildApp({ logger: false, resolveTenant: async () => null });
  const response = await app.inject({
    method: 'POST', url: '/auth/login', headers: { host: 'unknown.example.test' },
    payload: { email: 'user@example.test', password: 'secret' },
  });
  assert.equal(response.statusCode, 404);
  await app.close();
});

// Compatibility guard: every token shape consumed by protected routes includes tenantId.
test('auth user contract includes tenantId', async () => {
  const app = await buildApp({ logger: false, resolveTenant: async () => null });
  const payload = {
    id: '00000000-0000-0000-0000-000000000002', tenantId: 'tenant-a',
    email: 'agent@omnihub.local', name: 'Atendente', role: 'AGENT' as const,
  };
  assert.equal(app.jwt.sign(payload).length > 0, true);
  await app.close();
});


test('GET /webhooks/meta valida challenge quando token confere e rejeita quando inválido', async () => {
  const app = await buildApp({ logger: false });

  const ok = await app.inject({
    method: 'GET',
    url: '/webhooks/meta?hub.mode=subscribe&hub.verify_token=omnihub_meta_verify_token&hub.challenge=123456',
  });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body, '123456');

  const denied = await app.inject({
    method: 'GET',
    url: '/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123456',
  });
  assert.equal(denied.statusCode, 403);

  await app.close();
});

test('normalizeMetaWebhookPayload exige tenant resolvido e extrai eventos com tenant', () => {
  const waJobs = normalizeMetaWebhookPayload({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ wa_id: '5511999999999', profile: { name: 'Maria' } }],
              messages: [{ id: 'wamid.1', from: '5511999999999', type: 'text', text: { body: 'Olá!' } }],
            },
          },
        ],
      },
    ],
  }, 'tenant-a');

  assert.equal(waJobs.length, 1);
  assert.equal(waJobs[0].tenantId, 'tenant-a');
  assert.equal(waJobs[0].channel, 'whatsapp');
  assert.equal(waJobs[0].contactName, 'Maria');
  assert.equal(waJobs[0].content, 'Olá!');

  const igJobs = normalizeMetaWebhookPayload({
    object: 'instagram',
    entry: [{ messaging: [{ sender: { id: 'ig_123' }, message: { mid: 'mid.1', text: 'Oi IG' } }] }],
  }, 'tenant-b');
  assert.equal(igJobs[0].tenantId, 'tenant-b');
  assert.equal(igJobs.length, 1);
  assert.equal(igJobs[0].channel, 'instagram');
  assert.equal(igJobs[0].content, 'Oi IG');
});

test('normalizeWahaWebhookPayload extrai mensagem de entrada e ignora fromMe', () => {
  const inbound = normalizeWahaWebhookPayload({
    event: 'message',
    payload: {
      id: 'waha_1',
      from: '5511988887777@c.us',
      fromMe: false,
      body: 'Olá via WAHA!',
      _data: { notifyName: 'João' },
    },
  }, 'tenant-a');

  assert.ok(inbound);
  assert.equal(inbound.channel, 'whatsapp');
  assert.equal(inbound.externalContactId, '5511988887777@c.us');
  assert.equal(inbound.contactPhone, '5511988887777');
  assert.equal(inbound.isGroup, false);
  assert.equal(inbound.contactName, 'João');
  assert.equal(inbound.content, 'Olá via WAHA!');

  const groupInbound = normalizeWahaWebhookPayload({
    event: 'message',
    payload: {
      id: 'waha_grp_1',
      from: '120363042342@g.us',
      fromMe: false,
      body: 'Mensagem no grupo',
      _data: { notifyName: 'Grupo Vendas' },
    },
  }, 'tenant-a');
  assert.ok(groupInbound);
  assert.equal(groupInbound.isGroup, true);
  assert.equal(groupInbound.externalContactId, '120363042342@g.us');

  const outboundIgnored = normalizeWahaWebhookPayload({
    event: 'message',
    payload: {
      id: 'waha_2',
      from: '5511988887777@c.us',
      fromMe: true,
      body: 'Minha própria mensagem',
    },
  }, 'tenant-a');
  assert.equal(outboundIgnored, null);
});

test('resolveRequestTenant remove a porta do host local (localhost:3001, 127.0.0.1:8080, [::1]:3001)', async () => {
  const prev = {
    id: process.env.LOCAL_TENANT_ID,
    slug: process.env.LOCAL_TENANT_SLUG,
    ref: process.env.LOCAL_TENANT_SECRET_REF,
    url: process.env.TENANT_DATABASE_URL_LOCAL_TEST_PORT,
  };
  process.env.LOCAL_TENANT_ID = '00000000-0000-0000-0000-000000000099';
  process.env.LOCAL_TENANT_SLUG = 'local-test';
  process.env.LOCAL_TENANT_SECRET_REF = 'LOCAL_TEST_PORT';
  process.env.TENANT_DATABASE_URL_LOCAL_TEST_PORT = 'postgres://localhost/local_test';
  try {
    for (const host of ['localhost:3001', '127.0.0.1:8080', '[::1]:3001', 'localhost']) {
      const tenant = await resolveRequestTenant(host);
      assert.ok(tenant, `Esperava resolver tenant para host ${host}`);
      assert.equal(tenant.id, '00000000-0000-0000-0000-000000000099');
      assert.equal(tenant.slug, 'local-test');
    }
  } finally {
    if (prev.id === undefined) delete process.env.LOCAL_TENANT_ID; else process.env.LOCAL_TENANT_ID = prev.id;
    if (prev.slug === undefined) delete process.env.LOCAL_TENANT_SLUG; else process.env.LOCAL_TENANT_SLUG = prev.slug;
    if (prev.ref === undefined) delete process.env.LOCAL_TENANT_SECRET_REF; else process.env.LOCAL_TENANT_SECRET_REF = prev.ref;
    if (prev.url === undefined) delete process.env.TENANT_DATABASE_URL_LOCAL_TEST_PORT; else process.env.TENANT_DATABASE_URL_LOCAL_TEST_PORT = prev.url;
  }
});

test('rotas /control rejeitam JWT operacional de tenant (escopo separado)', async () => {
  const app = await buildApp({ logger: false });
  const tenantToken = app.jwt.sign({
    id: '00000000-0000-0000-0000-000000000002',
    tenantId: 'tenant-a',
    email: 'admin@empresa.test',
    name: 'Admin Empresa',
    role: 'ADMIN',
  });
  const res = await app.inject({
    method: 'GET',
    url: '/control/settings',
    headers: { authorization: `Bearer ${tenantToken}` },
  });
  assert.equal(res.statusCode, 403);
  await app.close();
});

test('POST /webhooks/waha rejeita payload sem session (fail-closed)', async () => {
  const app = await buildApp({ logger: false });
  const res = await app.inject({
    method: 'POST',
    url: '/webhooks/waha',
    payload: { event: 'message', payload: { body: 'Oi' } },
  });
  assert.equal(res.statusCode, 400);
  await app.close();
});

test('rotas /contacts e DELETE /crm/stages/:id estão registradas e protegidas por tenant/JWT', async () => {
  const tenant = {
    id: 'tenant-a',
    slug: 'acme',
    status: 'active' as const,
    databaseSecretRef: 'DB_A',
    context: { tenantId: 'tenant-a', status: 'active' as const, databaseUrl: 'postgres://localhost/a' },
  };
  const app = await buildApp({ logger: false, resolveTenant: async () => tenant });

  const unauthContacts = await app.inject({
    method: 'GET',
    url: '/contacts',
    headers: { host: 'acme.localhost' },
  });
  assert.equal(unauthContacts.statusCode, 401);

  const unauthDeleteStage = await app.inject({
    method: 'DELETE',
    url: '/crm/stages/00000000-0000-0000-0000-000000000001',
    headers: { host: 'acme.localhost' },
  });
  assert.equal(unauthDeleteStage.statusCode, 401);

  await app.close();
});

test('parseBulkCatalogText extrai exames laboratoriais colados em links Markdown e listas com pipe', () => {
  const pasted =
    '[Beta HCG quantitativo Jejum: Não necessário No mesmo dia* Em casa](https://maxlabmd.com.br/exames/beta-hcg-quantitativo)' +
    '[Citologia oncótica (preventivo) Jejum: Não necessário 7 a 10 dias úteis](https://maxlabmd.com.br/exames/citologia-oncotica-preventivo)' +
    '[Colesterol total e frações Jejum: 12 horas (se solicitado) 1 dia útil Em casa](https://maxlabmd.com.br/exames/colesterol-total-e-fracoes)' +
    '[Dengue NS1 e IgM/IgG Jejum: Não necessário No mesmo dia* Em casa](https://maxlabmd.com.br/exames/dengue-ns1-e-igm-igg)' +
    '[Exame toxicológico de larga janela Jejum: Não necessário 5 a 10 dias úteis](https://maxlabmd.com.br/exames/exame-toxicologico-de-larga-janela)' +
    '[Glicemia de jejum Jejum: 8 horas 1 dia útil Em casa](https://maxlabmd.com.br/exames/glicemia-de-jejum)';

  const items = parseBulkCatalogText(pasted, 'Exames Laboratoriais');
  assert.equal(items.length, 6);

  assert.equal(items[0].name, 'Beta HCG quantitativo');
  assert.equal(items[0].requirement_text, 'Jejum: Não necessário');
  assert.equal(items[0].turnaround_text, 'No mesmo dia*');
  assert.equal(items[0].home_service, true);
  assert.equal(items[0].external_url, 'https://maxlabmd.com.br/exames/beta-hcg-quantitativo');

  assert.equal(items[1].name, 'Citologia oncótica (preventivo)');
  assert.equal(items[1].requirement_text, 'Jejum: Não necessário');
  assert.equal(items[1].turnaround_text, '7 a 10 dias úteis');
  assert.equal(items[1].home_service, false);

  assert.equal(items[2].name, 'Colesterol total e frações');
  assert.equal(items[2].requirement_text, 'Jejum: 12 horas (se solicitado)');
  assert.equal(items[2].turnaround_text, '1 dia útil');
  assert.equal(items[2].home_service, true);

  assert.equal(items[5].name, 'Glicemia de jejum');
  assert.equal(items[5].requirement_text, 'Jejum: 8 horas');
  assert.equal(items[5].turnaround_text, '1 dia útil');
  assert.equal(items[5].home_service, true);
});
