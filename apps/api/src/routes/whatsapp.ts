import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { InboxEventJob } from '@omnihub/shared';
import { getInboxQueue } from '../lib/queues.js';

let activeWhatsappProvider: 'waha' | 'meta_cloud' =
  process.env.WHATSAPP_PROVIDER === 'meta_cloud' ? 'meta_cloud' : 'waha';

function getWahaConfig() {
  return {
    baseUrl: (process.env.WAHA_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
    apiKey: process.env.WAHA_API_KEY ?? '',
    session: process.env.WAHA_SESSION ?? 'default',
  };
}

function wahaHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(apiKey ? { 'X-Api-Key': apiKey } : {}),
  };
}

export function normalizeWahaWebhookPayload(payload: unknown): InboxEventJob | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as {
    event?: string;
    payload?: {
      id?: string;
      from?: string;
      fromMe?: boolean;
      body?: string;
      _data?: { notifyName?: string };
    };
  };

  if (data.event !== 'message' || !data.payload) return null;
  if (data.payload.fromMe) return null;
  if (!data.payload.from || data.payload.from.includes('status@broadcast')) return null;

  const phone = data.payload.from.replace(/@(c\.us|s\.whatsapp\.net|lid)$/i, '');
  const content = data.payload.body?.trim();
  if (!content) return null;

  return {
    channel: 'whatsapp',
    externalContactId: phone,
    contactName: data.payload._data?.notifyName,
    contactPhone: phone,
    externalMessageId: data.payload.id,
    content,
    receivedAt: new Date().toISOString(),
  };
}

const configSchema = z.object({
  provider: z.enum(['waha', 'meta_cloud']),
});

export async function whatsappRoutes(app: FastifyInstance) {
  app.get('/whatsapp/config', { preHandler: [app.authenticate] }, async () => {
    const waha = getWahaConfig();
    return {
      provider: activeWhatsappProvider,
      wahaSession: waha.session,
      metaConfigured: Boolean(process.env.META_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
    };
  });

  app.post('/whatsapp/config', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = configSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Provider inválido.' });
    }
    activeWhatsappProvider = parsed.data.provider;
    process.env.WHATSAPP_PROVIDER = parsed.data.provider;
    return { provider: activeWhatsappProvider };
  });

  app.get('/whatsapp/waha/status', { preHandler: [app.authenticate] }, async () => {
    const { baseUrl, apiKey, session } = getWahaConfig();
    try {
      const res = await fetch(`${baseUrl}/api/sessions/${session}`, {
        headers: wahaHeaders(apiKey),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        return { connected: false, status: 'STOPPED', wahaReachable: true };
      }
      const data = (await res.json()) as { status?: string; me?: { id?: string; pushName?: string } };
      return {
        connected: data.status === 'WORKING',
        status: data.status ?? 'STOPPED',
        me: data.me,
        wahaReachable: true,
      };
    } catch {
      return { connected: false, status: 'OFFLINE', wahaReachable: false };
    }
  });

  app.post('/whatsapp/waha/start', { preHandler: [app.requireAdmin] }, async () => {
    const { baseUrl, apiKey, session } = getWahaConfig();
    try {
      const res = await fetch(`${baseUrl}/api/sessions`, {
        method: 'POST',
        headers: wahaHeaders(apiKey),
        body: JSON.stringify({
          name: session,
          start: true,
          config: {
            webhooks: [
              {
                url: process.env.WAHA_WEBHOOK_URL ?? 'http://api:3001/webhooks/waha',
                events: ['message'],
              },
            ],
          },
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        // Tenta iniciar sessão caso já exista
        await fetch(`${baseUrl}/api/sessions/${session}/start`, {
          method: 'POST',
          headers: wahaHeaders(apiKey),
          signal: AbortSignal.timeout(8000),
        });
      }

      return { ok: true, session };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'WAHA indisponível.',
      };
    }
  });

  app.get('/whatsapp/waha/qr', { preHandler: [app.authenticate] }, async (_request, reply) => {
    const { baseUrl, apiKey, session } = getWahaConfig();
    try {
      const res = await fetch(`${baseUrl}/api/${session}/auth/qr?format=image`, {
        headers: wahaHeaders(apiKey),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        return reply.code(404).send({ error: 'QR Code não disponível no momento.' });
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get('content-type') ?? 'image/png';
      return {
        qrDataUrl: `data:${contentType};base64,${buffer.toString('base64')}`,
      };
    } catch {
      return reply.code(503).send({ error: 'Serviço WAHA indisponível.' });
    }
  });

  app.post('/whatsapp/waha/logout', { preHandler: [app.requireAdmin] }, async () => {
    const { baseUrl, apiKey, session } = getWahaConfig();
    try {
      await fetch(`${baseUrl}/api/sessions/${session}/logout`, {
        method: 'POST',
        headers: wahaHeaders(apiKey),
        signal: AbortSignal.timeout(8000),
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  // Webhook de mensagens recebidas do WAHA
  app.post('/webhooks/waha', async (request, reply) => {
    const job = normalizeWahaWebhookPayload(request.body);
    if (job) {
      await getInboxQueue().add('waha-inbound', job, {
        removeOnComplete: 500,
        removeOnFail: 1000,
      });
    }
    return reply.code(200).send({ received: job ? 1 : 0 });
  });
}
