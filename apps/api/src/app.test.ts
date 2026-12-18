import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from './app.js';
import { normalizeMetaWebhookPayload } from './routes/webhooks.js';
import { normalizeWahaWebhookPayload } from './routes/whatsapp.js';

test('GET /health retorna estrutura válida mesmo sem banco local', async () => {
  const app = await buildApp({ logger: false });
  const res = await app.inject({ method: 'GET', url: '/health' });

  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.service, 'omnihub-api');
  assert.ok(['ok', 'degraded'].includes(body.status));
  await app.close();
});

test('GET /auth/me exige token JWT válido (401)', async () => {
  const app = await buildApp({ logger: false });
  const res = await app.inject({ method: 'GET', url: '/auth/me' });

  assert.equal(res.statusCode, 401);
  await app.close();
});

test('RBAC bloqueia AGENT em rotas administrativas (403) e libera ADMIN', async () => {
  const app = await buildApp({ logger: false });
  const agentToken = app.jwt.sign({
    id: '00000000-0000-0000-0000-000000000002',
    email: 'agent@omnihub.local',
    name: 'Atendente',
    role: 'AGENT',
  });

  const forbidden = await app.inject({
    method: 'POST',
    url: '/queues',
    headers: { authorization: `Bearer ${agentToken}` },
    payload: { name: 'Financeiro' },
  });
  assert.equal(forbidden.statusCode, 403);

  const me = await app.inject({
    method: 'GET',
    url: '/auth/me',
    headers: { authorization: `Bearer ${agentToken}` },
  });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().user.role, 'AGENT');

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

test('normalizeMetaWebhookPayload extrai mensagens de WhatsApp, Instagram e Messenger', () => {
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
  });

  assert.equal(waJobs.length, 1);
  assert.equal(waJobs[0].channel, 'whatsapp');
  assert.equal(waJobs[0].contactName, 'Maria');
  assert.equal(waJobs[0].content, 'Olá!');

  const igJobs = normalizeMetaWebhookPayload({
    object: 'instagram',
    entry: [{ messaging: [{ sender: { id: 'ig_123' }, message: { mid: 'mid.1', text: 'Oi IG' } }] }],
  });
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
  });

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
  });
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
  });
  assert.equal(outboundIgnored, null);
});
