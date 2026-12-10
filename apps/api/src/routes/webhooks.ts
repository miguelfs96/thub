import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { InboxEventJob } from '@omnihub/shared';
import { getInboxQueue } from '../lib/queues.js';

export function verifyMetaSignature(rawBody: string, signatureHeader?: string): boolean {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) return true; // Se não configurado, aceita em modo dev
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expected = `sha256=${crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex')}`;

  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Normaliza eventos recebidos da Meta Cloud API (WhatsApp, Instagram, Messenger)
 * para a fila unificada `inbox-events`.
 */
export function normalizeMetaWebhookPayload(payload: unknown): InboxEventJob[] {
  const jobs: InboxEventJob[] = [];
  if (!payload || typeof payload !== 'object') return jobs;

  const data = payload as {
    object?: string;
    entry?: Array<{
      changes?: Array<{
        field?: string;
        value?: {
          contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
          }>;
        };
      }>;
      messaging?: Array<{
        sender?: { id?: string };
        message?: { mid?: string; text?: string };
      }>;
    }>;
  };

  const now = new Date().toISOString();

  for (const entry of data.entry ?? []) {
    // 1. WhatsApp Cloud API
    if (data.object === 'whatsapp_business_account') {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value?.messages?.length) continue;

        const contactMap = new Map<string, string>();
        for (const ct of value.contacts ?? []) {
          if (ct.wa_id && ct.profile?.name) {
            contactMap.set(ct.wa_id, ct.profile.name);
          }
        }

        for (const msg of value.messages) {
          if (!msg.from) continue;
          const content = msg.text?.body ?? `[Mensagem ${msg.type ?? 'mídia'}]`;
          jobs.push({
            channel: 'whatsapp',
            externalContactId: msg.from,
            contactName: contactMap.get(msg.from),
            contactPhone: msg.from,
            externalMessageId: msg.id,
            content,
            receivedAt: now,
          });
        }
      }
    }

    // 2. Instagram Direct & Facebook Messenger
    if (data.object === 'instagram' || data.object === 'page') {
      const channel = data.object === 'instagram' ? 'instagram' : 'messenger';
      for (const event of entry.messaging ?? []) {
        const senderId = event.sender?.id;
        const text = event.message?.text;
        if (!senderId || !text) continue;

        jobs.push({
          channel,
          externalContactId: senderId,
          externalMessageId: event.message?.mid,
          content: text,
          receivedAt: now,
        });
      }
    }
  }

  return jobs;
}

export async function webhookRoutes(app: FastifyInstance) {
  // Verificação de Webhook da Meta
  app.get('/webhooks/meta', async (request, reply) => {
    const query = request.query as {
      'hub.mode'?: string;
      'hub.verify_token'?: string;
      'hub.challenge'?: string;
    };

    const verifyToken = process.env.META_VERIFY_TOKEN ?? 'omnihub_meta_verify_token';
    if (query['hub.mode'] === 'subscribe' && query['hub.verify_token'] === verifyToken) {
      return reply.code(200).send(query['hub.challenge'] ?? '');
    }

    return reply.code(403).send({ error: 'Token de verificação Meta inválido.' });
  });

  // Recebimento de eventos da Meta
  app.post('/webhooks/meta', async (request, reply) => {
    const signature = request.headers['x-hub-signature-256'] as string | undefined;
    const rawBody = JSON.stringify(request.body ?? {});

    if (!verifyMetaSignature(rawBody, signature)) {
      return reply.code(401).send({ error: 'Assinatura Meta inválida.' });
    }

    const jobs = normalizeMetaWebhookPayload(request.body);
    if (jobs.length > 0) {
      const queue = getInboxQueue();
      await Promise.all(
        jobs.map((job) =>
          queue.add('meta-inbound', job, {
            removeOnComplete: 500,
            removeOnFail: 1000,
          })
        )
      );
    }

    return reply.code(200).send({ received: jobs.length });
  });
}
