import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { withTenantJob, withTransaction } from '@omnihub/db';
import {
  QUEUE_NAMES,
  tenantRealtimeChannel,
  type AiExecutionJob,
  type InboxEventJob,
} from '@omnihub/shared';
import { resolveInitialRoute } from './routing.js';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
const publisher = new Redis(redisUrl, { maxRetriesPerRequest: null });

const aiQueue = new Queue<AiExecutionJob>(QUEUE_NAMES.AI_EXECUTION, { connection });

async function fetchWahaAvatar(externalContactId: string): Promise<string | null> {
  if (process.env.WHATSAPP_PROVIDER !== 'waha') return null;
  const baseUrl = (process.env.WAHA_BASE_URL ?? 'http://waha:3000').replace(/\/$/, '');
  const apiKey = process.env.WAHA_API_KEY ?? '';
  const session = process.env.WAHA_SESSION ?? 'default';
  const contactId = externalContactId.includes('@')
    ? externalContactId
    : `${externalContactId}@c.us`;

  try {
    const res = await fetch(
      `${baseUrl}/api/contacts/profile-picture?contactId=${encodeURIComponent(contactId)}&session=${encodeURIComponent(session)}`,
      {
        headers: apiKey ? { 'X-Api-Key': apiKey } : {},
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { profilePictureURL?: string };
    return json.profilePictureURL ?? null;
  } catch {
    return null;
  }
}

const worker = new Worker<InboxEventJob>(
  QUEUE_NAMES.INBOX_EVENTS,
  async (job) => withTenantJob(job.data.tenantId, async () => {
    const data = job.data;
    const resolvedAvatar =
      data.avatarUrl ??
      (data.channel === 'whatsapp' ? await fetchWahaAvatar(data.externalContactId) : null);

    const result = await withTransaction(async (client) => {
      // 1. Upsert do contato (com avatar_url e is_group)
      const { rows: contacts } = await client.query<{
        id: string;
        tags_json: string[];
      }>(
        `INSERT INTO contacts (channel, external_id, name, phone, avatar_url, is_group)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (channel, external_id) DO UPDATE
           SET name = COALESCE(EXCLUDED.name, contacts.name),
               phone = COALESCE(EXCLUDED.phone, contacts.phone),
               avatar_url = COALESCE(EXCLUDED.avatar_url, contacts.avatar_url),
               is_group = EXCLUDED.is_group,
               updated_at = NOW()
         RETURNING id, tags_json`,
        [
          data.channel,
          data.externalContactId,
          data.contactName ?? null,
          data.contactPhone ?? null,
          resolvedAvatar,
          Boolean(data.isGroup),
        ]
      );
      const contact = contacts[0];

      // 2. Buscar conversa aberta existente
      const { rows: existingConvs } = await client.query<{
        id: string;
        status: string;
        current_agent_id: string | null;
        ai_enabled: boolean | null;
      }>(
        `SELECT id, status, current_agent_id, ai_enabled
         FROM conversations
         WHERE contact_id = $1 AND status <> 'closed'
         ORDER BY created_at DESC
         LIMIT 1`,
        [contact.id]
      );

      // Carregar regra global de resposta da IA (ignorar grupos por padrão)
      const { rows: settingRows } = await client.query<{
        value_json: { reply_personal?: boolean; reply_groups?: boolean };
      }>("SELECT value_json FROM system_settings WHERE key = 'ai_control' LIMIT 1");
      const aiControl = settingRows[0]?.value_json ?? { reply_personal: true, reply_groups: false };

      let conversation = existingConvs[0];
      if (!conversation) {
        const route = await resolveInitialRoute(client, {
          channel: data.channel,
          content: data.content,
          contactTags: Array.isArray(contact.tags_json) ? contact.tags_json : [],
        });

        // Se for grupo e reply_groups estiver false, inicia aguardando humano (IA desligada)
        const allowAiByGlobal = data.isGroup
          ? Boolean(aiControl.reply_groups)
          : aiControl.reply_personal !== false;
        const initialStatus = allowAiByGlobal ? route.status : 'waiting_human';

        const { rows: createdConvs } = await client.query<{
          id: string;
          status: string;
          current_agent_id: string | null;
          ai_enabled: boolean | null;
        }>(
          `INSERT INTO conversations (
            contact_id, channel, current_agent_id, queue_id, status,
            last_customer_message_at, last_message_at
          )
          VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
          RETURNING id, status, current_agent_id, ai_enabled`,
          [contact.id, data.channel, route.agentId, route.queueId, initialStatus]
        );
        conversation = createdConvs[0];
      } else {
        await client.query(
          `UPDATE conversations
           SET last_customer_message_at = NOW(),
               last_message_at = NOW(),
               updated_at = NOW()
           WHERE id = $1`,
          [conversation.id]
        );
      }

      // 3. Salvar mensagem recebida (deduplicando por external_message_id)
      if (data.externalMessageId) {
        const existingMsg = await client.query<{ id: string }>(
          `SELECT id FROM messages
           WHERE conversation_id = $1 AND external_message_id = $2
           LIMIT 1`,
          [conversation.id, data.externalMessageId]
        );
        if (existingMsg.rows[0]) {
          return {
            conversationId: conversation.id,
            status: conversation.status,
            agentId: conversation.current_agent_id,
            messageId: existingMsg.rows[0].id,
            duplicated: true,
          };
        }
      }

      // Se respondeu a uma mensagem anterior, tenta resolver o preview no banco
      let quotedMessage: { id?: string; content: string } | undefined;
      if (data.replyToExternalId || data.replyToContent) {
        let quotedId: string | undefined;
        let quotedText = data.replyToContent ?? '';
        if (data.replyToExternalId) {
          const { rows: qRows } = await client.query<{ id: string; content: string }>(
            'SELECT id, content FROM messages WHERE external_message_id = $1 LIMIT 1',
            [data.replyToExternalId]
          );
          if (qRows[0]) {
            quotedId = qRows[0].id;
            quotedText = quotedText || qRows[0].content;
          }
        }
        if (quotedText) {
          quotedMessage = { id: quotedId, content: quotedText };
        }
      }

      const msgMetadata = {
        ...(data.mediaType ? { media_type: data.mediaType } : {}),
        ...(data.mediaFilename ? { media_filename: data.mediaFilename } : {}),
        ...(quotedMessage ? { quoted_message: quotedMessage } : {}),
      };

      const { rows: savedMsgs } = await client.query<{ id: string }>(
        `INSERT INTO messages (conversation_id, sender_type, external_message_id, content, media_url, metadata_json)
         VALUES ($1, 'contact', $2, $3, $4, $5::jsonb)
         RETURNING id`,
        [
          conversation.id,
          data.externalMessageId ?? null,
          data.content,
          data.mediaUrl ?? null,
          JSON.stringify(msgMetadata),
        ]
      );

      // 4. Cancelar follow-ups agendados quando o cliente responde
      await client.query(
        `UPDATE followup_executions
         SET status = 'cancelled', updated_at = NOW()
         WHERE conversation_id = $1 AND status = 'scheduled'`,
        [conversation.id]
      );

      // 5. Garantir card de acompanhamento no Funil Kanban para conversas individuais
      if (!data.isGroup) {
        const { rows: existingDealRows } = await client.query<{
          id: string;
          conversation_id: string | null;
        }>(
          `SELECT id, conversation_id
           FROM crm_deals
           WHERE conversation_id = $1
              OR (contact_id = $2 AND conversation_id IS NULL)
           ORDER BY (conversation_id = $1) DESC, updated_at DESC
           LIMIT 1`,
          [conversation.id, contact.id]
        );

        if (existingDealRows[0]) {
          if (!existingDealRows[0].conversation_id) {
            await client.query(
              'UPDATE crm_deals SET conversation_id = $1, updated_at = NOW() WHERE id = $2',
              [conversation.id, existingDealRows[0].id]
            );
          }
        } else {
          const { rows: entryStages } = await client.query<{ id: string }>(
            `SELECT id
             FROM crm_stages
             ORDER BY is_won ASC, is_lost ASC, position ASC, created_at ASC
             LIMIT 1`
          );
          if (entryStages[0]) {
            const dealTitle =
              data.contactName?.trim() ||
              data.contactPhone?.trim() ||
              'Novo Atendimento';
            const initialNote = data.content?.trim()
              ? data.content.trim().slice(0, 240)
              : null;

            await client.query(
              `INSERT INTO crm_deals (stage_id, contact_id, conversation_id, title, value_cents, notes)
               VALUES ($1, $2, $3, $4, 0, $5)`,
              [entryStages[0].id, contact.id, conversation.id, dealTitle, initialNote]
            );
          }
        }
      }

      const allowAiBySetting =
        conversation.ai_enabled !== null
          ? conversation.ai_enabled
          : data.isGroup
            ? Boolean(aiControl.reply_groups)
            : aiControl.reply_personal !== false;

      return {
        conversationId: conversation.id,
        status: conversation.status,
        agentId: conversation.current_agent_id,
        messageId: savedMsgs[0].id,
        duplicated: false,
        shouldRunAi: conversation.status === 'ai_active' && Boolean(conversation.current_agent_id) && allowAiBySetting,
      };
    });

    if (result.duplicated) {
      return;
    }

    // 5. Notificar painel em tempo real
    await publisher.publish(
      tenantRealtimeChannel(data.tenantId),
      JSON.stringify({
        type: 'message.created',
        conversationId: result.conversationId,
        payload: { messageId: result.messageId, status: result.status },
        timestamp: new Date().toISOString(),
      })
    );

    // 6. Bloqueio automático: só aciona a IA se status=ai_active e permitido pela regra (pessoal/grupo/conversa)
    if (result.shouldRunAi && result.agentId) {
      await aiQueue.add('run-agent', {
        tenantId: data.tenantId,
        conversationId: result.conversationId,
        agentId: result.agentId,
        triggerMessageId: result.messageId,
      });
    } else {
      console.log(
        `[worker-inbox] IA não acionada para conversa ${result.conversationId} (status=${result.status}, shouldRunAi=${result.shouldRunAi}).`
      );
    }
  }),
  { connection, concurrency: 10 }
);

worker.on('failed', (job, err) => {
  console.error(`[worker-inbox] Job ${job?.id} falhou:`, err);
});

console.log(`[worker-inbox] Escutando fila ${QUEUE_NAMES.INBOX_EVENTS}...`);
