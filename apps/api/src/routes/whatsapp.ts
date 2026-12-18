import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';
import type { InboxEventJob } from '@omnihub/shared';
import { getInboxQueue, publishRealtimeEvent } from '../lib/queues.js';

let activeWhatsappProvider: 'waha' | 'meta_cloud' =
  process.env.WHATSAPP_PROVIDER === 'meta_cloud' ? 'meta_cloud' : 'waha';

function getWahaConfig() {
  return {
    baseUrl: (process.env.WAHA_BASE_URL ?? 'http://waha:3000').replace(/\/$/, ''),
    apiKey: process.env.WAHA_API_KEY ?? 'omnihub_waha_secret',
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
      hasMedia?: boolean;
      mediaUrl?: string;
      media?: {
        url?: string;
        mimetype?: string;
        filename?: string;
      };
      replyTo?: {
        id?: string;
        body?: string;
      };
      _data?: {
        notifyName?: string;
        quotedMsg?: { body?: string };
        quotedStanzaID?: string;
      };
    };
  };

  if (data.event !== 'message' || !data.payload) return null;
  if (data.payload.fromMe) return null;
  if (!data.payload.from || data.payload.from.includes('status@broadcast')) return null;

  const isGroup = data.payload.from.endsWith('@g.us');
  const phone = data.payload.from.replace(/@(c\.us|s\.whatsapp\.net|lid|g\.us)$/i, '');

  const rawMediaUrl = data.payload.media?.url ?? data.payload.mediaUrl;
  const mediaType = data.payload.media?.mimetype;
  const mediaFilename = data.payload.media?.filename;

  let mediaUrl: string | undefined;
  if (rawMediaUrl) {
    try {
      const parsed = new URL(rawMediaUrl);
      mediaUrl = `/api/whatsapp/waha/media?path=${encodeURIComponent(parsed.pathname + parsed.search)}`;
    } catch {
      mediaUrl = rawMediaUrl;
    }
  }

  const textBody = data.payload.body?.trim() ?? '';
  const content =
    textBody ||
    (mediaUrl
      ? mediaFilename
        ? `📎 ${mediaFilename}`
        : '[Arquivo recebido]'
      : '');

  if (!content && !mediaUrl) return null;

  return {
    channel: 'whatsapp',
    externalContactId: data.payload.from,
    contactName: data.payload._data?.notifyName,
    contactPhone: isGroup ? undefined : phone,
    isGroup,
    externalMessageId: data.payload.id,
    content,
    mediaUrl,
    mediaType,
    mediaFilename,
    replyToExternalId: data.payload.replyTo?.id ?? data.payload._data?.quotedStanzaID,
    replyToContent: data.payload.replyTo?.body ?? data.payload._data?.quotedMsg?.body,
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

  app.post('/whatsapp/waha/start', { preHandler: [app.requireAdmin] }, async (_request, reply) => {
    const { baseUrl, apiKey, session } = getWahaConfig();
    try {
      const checkRes = await fetch(`${baseUrl}/api/sessions/${session}`, {
        headers: wahaHeaders(apiKey),
        signal: AbortSignal.timeout(5000),
      });

      if (checkRes.status === 401) {
        return reply.code(502).send({ ok: false, error: 'WAHA_API_KEY inválida.' });
      }

      if (checkRes.status === 404) {
        const createRes = await fetch(`${baseUrl}/api/sessions`, {
          method: 'POST',
          headers: wahaHeaders(apiKey),
          body: JSON.stringify({
            name: session,
            start: true,
            config: {
              webhooks: [
                {
                  url: process.env.WAHA_WEBHOOK_URL ?? 'http://api:3001/webhooks/waha',
                  events: ['message', 'message.reaction'],
                },
              ],
            },
          }),
          signal: AbortSignal.timeout(10_000),
        });

        if (!createRes.ok) {
          // Caso a sessão já exista ou WAHA Core exija /start direto
          const startFallback = await fetch(`${baseUrl}/api/sessions/${session}/start`, {
            method: 'POST',
            headers: wahaHeaders(apiKey),
            signal: AbortSignal.timeout(10_000),
          });
          if (!startFallback.ok) {
            const errText = await createRes.text();
            return reply.code(502).send({ ok: false, error: `Falha ao iniciar sessão WAHA: ${errText}` });
          }
        }
        return { ok: true, session };
      }

      const existing = (await checkRes.json()) as { status?: string };
      if (existing.status === 'FAILED') {
        await fetch(`${baseUrl}/api/sessions/${session}/stop`, {
          method: 'POST',
          headers: wahaHeaders(apiKey),
          signal: AbortSignal.timeout(8_000),
        }).catch(() => {});
      }

      if (existing.status === 'STOPPED' || existing.status === 'FAILED') {
        const startRes = await fetch(`${baseUrl}/api/sessions/${session}/start`, {
          method: 'POST',
          headers: wahaHeaders(apiKey),
          signal: AbortSignal.timeout(10_000),
        });
        if (!startRes.ok) {
          const errText = await startRes.text();
          return reply.code(502).send({ ok: false, error: `Falha ao reiniciar sessão WAHA: ${errText}` });
        }
      }

      return { ok: true, session, status: existing.status };
    } catch (err) {
      return reply.code(503).send({
        ok: false,
        error: err instanceof Error ? err.message : 'WAHA indisponível.',
      });
    }
  });

  app.get('/whatsapp/waha/qr', { preHandler: [app.authenticate] }, async (_request, reply) => {
    const { baseUrl, apiKey, session } = getWahaConfig();
    try {
      const res = await fetch(`${baseUrl}/api/${session}/auth/qr?format=image`, {
        headers: {
          ...wahaHeaders(apiKey),
          Accept: 'image/png, application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        return reply.code(404).send({ error: 'QR Code ainda não disponível. Aguarde a inicialização.' });
      }
      const contentType = res.headers.get('content-type') ?? 'image/png';
      if (contentType.includes('application/json')) {
        const json = (await res.json()) as { mimetype?: string; data?: string };
        if (json.data) {
          return {
            qrDataUrl: `data:${json.mimetype ?? 'image/png'};base64,${json.data}`,
          };
        }
        return reply.code(404).send({ error: 'QR Code indisponível na resposta WAHA.' });
      }
      const buffer = Buffer.from(await res.arrayBuffer());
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

  // Proxy autenticado para arquivos de mídia do WAHA (imagens, PDFs, áudios, vídeos)
  app.get('/whatsapp/waha/media', async (request, reply) => {
    const { path: mediaPath, token } = request.query as { path?: string; token?: string };
    try {
      if (token) {
        app.jwt.verify(token);
      } else {
        await request.jwtVerify();
      }
    } catch {
      return reply.code(401).send({ error: 'Token inválido.' });
    }

    if (!mediaPath || !mediaPath.startsWith('/')) {
      return reply.code(400).send({ error: 'Caminho de mídia inválido.' });
    }

    const { baseUrl, apiKey } = getWahaConfig();
    try {
      const res = await fetch(`${baseUrl}${mediaPath}`, {
        headers: apiKey ? { 'X-Api-Key': apiKey } : {},
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        return reply.code(res.status).send({ error: 'Arquivo não encontrado no WAHA.' });
      }
      const contentType = res.headers.get('content-type') ?? 'application/octet-stream';
      const buffer = Buffer.from(await res.arrayBuffer());
      reply.header('Content-Type', contentType);
      reply.header('Cache-Control', 'private, max-age=86400');
      return reply.send(buffer);
    } catch {
      return reply.code(503).send({ error: 'Falha ao buscar arquivo no WAHA.' });
    }
  });

  // Webhook de mensagens e reações recebidas do WAHA
  app.post('/webhooks/waha', async (request, reply) => {
    const body = request.body as {
      event?: string;
      payload?: {
        fromMe?: boolean;
        reaction?: { text?: string; messageId?: string };
      };
    };

    if (body?.event === 'message.reaction' && body.payload?.reaction?.messageId) {
      const emoji = body.payload.reaction.text ?? '';
      const targetExternalId = body.payload.reaction.messageId;
      const reactorType = body.payload.fromMe ? 'human' : 'client';

      const { rows } = await query<{
        id: string;
        conversation_id: string;
        metadata_json: { reactions?: Array<{ emoji: string; from: string }> };
      }>(
        `SELECT id, conversation_id, metadata_json
         FROM messages
         WHERE external_message_id = $1
         LIMIT 1`,
        [targetExternalId]
      );

      if (rows[0]) {
        const current = Array.isArray(rows[0].metadata_json?.reactions)
          ? rows[0].metadata_json.reactions
          : [];
        const filtered = current.filter((r) => r.from !== reactorType);
        const nextReactions = emoji ? [...filtered, { emoji, from: reactorType }] : filtered;
        const nextMeta = { ...(rows[0].metadata_json ?? {}), reactions: nextReactions };

        await query('UPDATE messages SET metadata_json = $1::jsonb WHERE id = $2', [
          JSON.stringify(nextMeta),
          rows[0].id,
        ]);

        await publishRealtimeEvent({
          type: 'message.updated',
          conversationId: rows[0].conversation_id,
          payload: { messageId: rows[0].id },
          timestamp: new Date().toISOString(),
        });
      }

      return reply.code(200).send({ received: 1 });
    }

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
