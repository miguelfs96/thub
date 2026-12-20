import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { query, withTenantJob } from '@omnihub/db';
import { QUEUE_NAMES, type OutboundMessageJob } from '@omnihub/shared';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION ?? 'v21.0';

async function dispatchViaWaha(job: OutboundMessageJob): Promise<{ externalMessageId?: string }> {
  const baseUrl = (process.env.WAHA_BASE_URL ?? 'http://waha:3000').replace(/\/$/, '');
  const apiKey = process.env.WAHA_API_KEY ?? '';
  const session = process.env.WAHA_SESSION ?? 'default';
  const chatId = job.recipientExternalId.includes('@')
    ? job.recipientExternalId
    : `${job.recipientExternalId}@c.us`;

  const res = await fetch(`${baseUrl}/api/sendText`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { 'X-Api-Key': apiKey } : {}),
    },
    body: JSON.stringify({
      session,
      chatId,
      text: job.content,
      ...(job.replyToExternalId ? { reply_to: job.replyToExternalId } : {}),
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WAHA API erro ${res.status}: ${errText}`);
  }

  const json = (await res.json()) as { id?: string };
  return { externalMessageId: json.id };
}

async function dispatchToMeta(job: OutboundMessageJob): Promise<{ externalMessageId?: string }> {
  if (job.channel === 'whatsapp' && process.env.WHATSAPP_PROVIDER === 'waha') {
    return dispatchViaWaha(job);
  }

  const accessToken = process.env.META_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error('META_ACCESS_TOKEN não configurado para envio outbound.');
  }

  if (job.channel === 'whatsapp') {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!phoneNumberId) {
      throw new Error('WHATSAPP_PHONE_NUMBER_ID não configurado.');
    }

    const body = job.templateName
      ? {
          messaging_product: 'whatsapp',
          to: job.recipientExternalId,
          type: 'template',
          template: {
            name: job.templateName,
            language: { code: job.templateLanguage ?? 'pt_BR' },
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: job.recipientExternalId,
          type: 'text',
          text: { body: job.content },
        };

    const res = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12_000),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`WhatsApp API erro ${res.status}: ${errText}`);
    }

    const json = (await res.json()) as { messages?: Array<{ id?: string }> };
    return { externalMessageId: json.messages?.[0]?.id };
  }

  // Instagram Direct & Facebook Messenger usam Send API
  const res = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/me/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      recipient: { id: job.recipientExternalId },
      message: { text: job.content },
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Meta Send API (${job.channel}) erro ${res.status}: ${errText}`);
  }

  const json = (await res.json()) as { message_id?: string };
  return { externalMessageId: json.message_id };
}

const worker = new Worker<OutboundMessageJob>(
  QUEUE_NAMES.OUTBOUND_MESSAGES,
  async (job) => withTenantJob(job.data.tenantId, async () => {
    const { externalMessageId } = await dispatchToMeta(job.data);

    if (externalMessageId) {
      await query(
        `UPDATE messages
         SET external_message_id = $1
         WHERE id = $2`,
        [externalMessageId, job.data.messageId]
      );
    }
  }),
  {
    connection,
    concurrency: 5,
    limiter: {
      max: 40,
      duration: 1000,
    },
  }
);

worker.on('failed', (job, err) => {
  console.error(`[worker-outbound] Falha no job ${job?.id} (tentativa ${job?.attemptsMade}):`, err.message);
});

console.log(`[worker-outbound] Escutando fila ${QUEUE_NAMES.OUTBOUND_MESSAGES}...`);
