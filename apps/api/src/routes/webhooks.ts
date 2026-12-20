import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { InboxEventJob } from '@omnihub/shared';

export function verifyMetaSignature(rawBody: string, signatureHeader?: string): boolean {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) return process.env.NODE_ENV !== 'production'; // sem assinatura só em desenvolvimento local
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
export function normalizeMetaWebhookPayload(payload: unknown, tenantId: string): InboxEventJob[] {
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
            tenantId,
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
          tenantId,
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

    const verifyToken = process.env.META_VERIFY_TOKEN;
    if (!verifyToken) return reply.code(503).send({ error: 'Webhook Meta não configurado.' });
    if (query['hub.mode'] === 'subscribe' && query['hub.verify_token'] === verifyToken) {
      return reply.code(200).send(query['hub.challenge'] ?? '');
    }

    return reply.code(403).send({ error: 'Token de verificação Meta inválido.' });
  });

  // Desabilitado até existir mapeamento verificado da conta Meta para tenant no plano de controle.
  app.post('/webhooks/meta', async (_request, reply) => {
    return reply.code(503).send({ error: 'Webhook Meta indisponível até configurar a associação da conta a uma empresa.' });
  });

}
