import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { withTransaction } from '@omnihub/db';
import {
  QUEUE_NAMES,
  REALTIME_CHANNEL,
  type AiExecutionJob,
  type InboxEventJob,
} from '@omnihub/shared';
import { resolveInitialRoute } from './routing.js';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
const publisher = new Redis(redisUrl, { maxRetriesPerRequest: null });

const aiQueue = new Queue<AiExecutionJob>(QUEUE_NAMES.AI_EXECUTION, { connection });

const worker = new Worker<InboxEventJob>(
  QUEUE_NAMES.INBOX_EVENTS,
  async (job) => {
    const data = job.data;

    const result = await withTransaction(async (client) => {
      // 1. Upsert do contato
      const { rows: contacts } = await client.query<{
        id: string;
        tags_json: string[];
      }>(
        `INSERT INTO contacts (channel, external_id, name, phone)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (channel, external_id) DO UPDATE
           SET name = COALESCE(EXCLUDED.name, contacts.name),
               phone = COALESCE(EXCLUDED.phone, contacts.phone),
               updated_at = NOW()
         RETURNING id, tags_json`,
        [data.channel, data.externalContactId, data.contactName ?? null, data.contactPhone ?? null]
      );
      const contact = contacts[0];

      // 2. Buscar conversa aberta existente
      const { rows: existingConvs } = await client.query<{
        id: string;
        status: string;
        current_agent_id: string | null;
      }>(
        `SELECT id, status, current_agent_id
         FROM conversations
         WHERE contact_id = $1 AND status <> 'closed'
         ORDER BY created_at DESC
         LIMIT 1`,
        [contact.id]
      );

      let conversation = existingConvs[0];
      if (!conversation) {
        const route = await resolveInitialRoute(client, {
          channel: data.channel,
          content: data.content,
          contactTags: Array.isArray(contact.tags_json) ? contact.tags_json : [],
        });

        const { rows: createdConvs } = await client.query<{
          id: string;
          status: string;
          current_agent_id: string | null;
        }>(
          `INSERT INTO conversations (
            contact_id, channel, current_agent_id, queue_id, status,
            last_customer_message_at, last_message_at
          )
          VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
          RETURNING id, status, current_agent_id`,
          [contact.id, data.channel, route.agentId, route.queueId, route.status]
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

      const { rows: savedMsgs } = await client.query<{ id: string }>(
        `INSERT INTO messages (conversation_id, sender_type, external_message_id, content, media_url)
         VALUES ($1, 'contact', $2, $3, $4)
         RETURNING id`,
        [conversation.id, data.externalMessageId ?? null, data.content, data.mediaUrl ?? null]
      );

      // 4. Cancelar follow-ups agendados quando o cliente responde
      await client.query(
        `UPDATE followup_executions
         SET status = 'cancelled', updated_at = NOW()
         WHERE conversation_id = $1 AND status = 'scheduled'`,
        [conversation.id]
      );

      return {
        conversationId: conversation.id,
        status: conversation.status,
        agentId: conversation.current_agent_id,
        messageId: savedMsgs[0].id,
        duplicated: false,
      };
    });

    if (result.duplicated) {
      return;
    }

    // 5. Notificar painel em tempo real
    await publisher.publish(
      REALTIME_CHANNEL,
      JSON.stringify({
        type: 'message.created',
        conversationId: result.conversationId,
        payload: { messageId: result.messageId, status: result.status },
        timestamp: new Date().toISOString(),
      })
    );

    // 6. Bloqueio automático: só aciona a IA se a conversa estiver em `ai_active`
    if (result.status === 'ai_active' && result.agentId) {
      await aiQueue.add('run-agent', {
        conversationId: result.conversationId,
        agentId: result.agentId,
        triggerMessageId: result.messageId,
      });
    } else {
      console.log(
        `[worker-inbox] IA bloqueada para conversa ${result.conversationId} (status=${result.status}).`
      );
    }
  },
  { connection, concurrency: 10 }
);

worker.on('failed', (job, err) => {
  console.error(`[worker-inbox] Job ${job?.id} falhou:`, err);
});

console.log(`[worker-inbox] Escutando fila ${QUEUE_NAMES.INBOX_EVENTS}...`);
