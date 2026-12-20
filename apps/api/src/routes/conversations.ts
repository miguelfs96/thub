import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '@omnihub/db';
import type { ChannelType } from '@omnihub/shared';
import { getOutboundQueue, publishRealtimeEvent } from '../lib/queues.js';

const sendMessageSchema = z.object({
  content: z.string('Valor deve ser texto').min(1),
  is_internal_note: z.boolean('Valor deve ser booleano').optional(),
  reply_to_message_id: z.string('Valor deve ser texto').uuid().optional(),
});

const reactSchema = z.object({
  emoji: z.string('Valor deve ser texto').max(16),
});

const toggleAiSchema = z.object({
  enabled: z.boolean('Valor deve ser booleano'),
});

const tagsSchema = z.object({
  tags: z.array(z.string('Valor deve ser texto').min(1).max(40)),
});

export async function conversationRoutes(app: FastifyInstance) {
  app.get('/conversations', { preHandler: [app.authenticate] }, async (request) => {
    const { status, channel } = request.query as { status?: string; channel?: string };
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (status) {
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }
    if (channel) {
      params.push(channel);
      conditions.push(`c.channel = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT c.*,
              COALESCE(ct.name, ct.phone, ct.external_id) AS contact_name,
              ct.phone AS contact_phone,
              ct.avatar_url AS contact_avatar_url,
              ct.is_group AS is_group,
              ct.tags_json AS contact_tags,
              a.name AS agent_name,
              q.name AS queue_name,
              u.name AS assigned_user_name,
              (
                SELECT m.content
                FROM messages m
                WHERE m.conversation_id = c.id
                ORDER BY m.created_at DESC
                LIMIT 1
              ) AS last_message_preview
       FROM conversations c
       JOIN contacts ct ON ct.id = c.contact_id
       LEFT JOIN ai_agents a ON a.id = c.current_agent_id
       LEFT JOIN queues q ON q.id = c.queue_id
       LEFT JOIN users u ON u.id = c.assigned_user_id
       ${where}
       ORDER BY c.last_message_at DESC
       LIMIT 100`,
      params
    );

    return { conversations: rows };
  });

  app.get('/conversations/:id/messages', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const { rows } = await query(
      'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
      [id]
    );
    return { messages: rows };
  });

  app.post('/conversations/:id/messages', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = sendMessageSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Conteúdo da mensagem é obrigatório.' });
    }

    const isInternalNote = Boolean(parsed.data.is_internal_note);
    const replyToMessageId = parsed.data.reply_to_message_id;

    const message = await withTransaction(async (client) => {
      const { rows: convs } = await client.query<{
        id: string;
        channel: ChannelType;
        external_id: string;
      }>(
        `SELECT c.id, c.channel, ct.external_id
         FROM conversations c
         JOIN contacts ct ON ct.id = c.contact_id
         WHERE c.id = $1`,
        [id]
      );
      const conv = convs[0];
      if (!conv) return null;

      let replyToExternalId: string | undefined;
      let quotedMessage: { id: string; content: string; sender_type: string } | undefined;

      if (replyToMessageId) {
        const { rows: qRows } = await client.query<{
          id: string;
          content: string;
          sender_type: string;
          external_message_id: string | null;
        }>(
          'SELECT id, content, sender_type, external_message_id FROM messages WHERE id = $1 AND conversation_id = $2',
          [replyToMessageId, id]
        );
        if (qRows[0]) {
          replyToExternalId = qRows[0].external_message_id ?? undefined;
          quotedMessage = {
            id: qRows[0].id,
            content: qRows[0].content,
            sender_type: qRows[0].sender_type,
          };
        }
      }

      const meta = {
        ...(isInternalNote ? { internal_note: true } : {}),
        ...(quotedMessage ? { quoted_message: quotedMessage } : {}),
      };

      const { rows } = await client.query<{ id: string; content: string }>(
        `INSERT INTO messages (conversation_id, sender_type, sender_user_id, content, metadata_json)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING *`,
        [
          id,
          isInternalNote ? 'system' : 'human',
          request.user.id,
          parsed.data.content,
          JSON.stringify(meta),
        ]
      );

      if (!isInternalNote) {
        await client.query(
          `UPDATE conversations
           SET status = 'human_assigned',
               assigned_user_id = COALESCE(assigned_user_id, $1),
               last_message_at = NOW(),
               updated_at = NOW()
           WHERE id = $2`,
          [request.user.id, id]
        );
      }

      return { message: rows[0], conv, replyToExternalId };
    });

    if (!message) return reply.code(404).send({ error: 'Conversa não encontrada.' });

    if (!isInternalNote) {
      await getOutboundQueue()
        .add('human-reply', {
          tenantId: request.user.tenantId,
          messageId: message.message.id,
          conversationId: id,
          channel: message.conv.channel,
          recipientExternalId: message.conv.external_id,
          content: parsed.data.content,
          replyToExternalId: message.replyToExternalId,
        })
        .catch(() => {});
    }

    await publishRealtimeEvent({
      tenantId: request.user.tenantId,
      type: 'message.created',
      conversationId: id,
      payload: { message: message.message },
      timestamp: new Date().toISOString(),
    });

    return reply.code(201).send({ message: message.message });
  });

  app.post(
    '/conversations/:id/messages/:msgId/react',
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id, msgId } = request.params as { id: string; msgId: string };
      const parsed = reactSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Emoji inválido.' });
      }

      const { rows } = await query<{
        id: string;
        external_message_id: string | null;
        metadata_json: { reactions?: Array<{ emoji: string; from: string; user_name?: string }> };
      }>(
        'SELECT id, external_message_id, metadata_json FROM messages WHERE id = $1 AND conversation_id = $2',
        [msgId, id]
      );

      const msg = rows[0];
      if (!msg) return reply.code(404).send({ error: 'Mensagem não encontrada.' });

      const current = Array.isArray(msg.metadata_json?.reactions) ? msg.metadata_json.reactions : [];
      const filtered = current.filter((r) => r.from !== 'human');
      const nextReactions = parsed.data.emoji
        ? [...filtered, { emoji: parsed.data.emoji, from: 'human', user_name: request.user.name }]
        : filtered;

      const nextMeta = { ...(msg.metadata_json ?? {}), reactions: nextReactions };
      await query('UPDATE messages SET metadata_json = $1::jsonb WHERE id = $2', [
        JSON.stringify(nextMeta),
        msgId,
      ]);

      // Dispara reação no WAHA se houver external_message_id
      if (msg.external_message_id && process.env.WHATSAPP_PROVIDER !== 'meta_cloud') {
        const baseUrl = (process.env.WAHA_BASE_URL ?? 'http://waha:3000').replace(/\/$/, '');
        const apiKey = process.env.WAHA_API_KEY ?? '';
        const session = process.env.WAHA_SESSION ?? 'default';

        await fetch(`${baseUrl}/api/reaction`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { 'X-Api-Key': apiKey } : {}),
          },
          body: JSON.stringify({
            session,
            messageId: msg.external_message_id,
            reaction: parsed.data.emoji,
          }),
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
      }

      await publishRealtimeEvent({
        tenantId: request.user.tenantId,
        type: 'message.updated',
        conversationId: id,
        payload: { messageId: msgId, reactions: nextReactions },
        timestamp: new Date().toISOString(),
      });

      return { ok: true, reactions: nextReactions };
    }
  );

  app.post('/conversations/:id/tags', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = tagsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Tags inválidas.' });
    }

    const { rows } = await query(
      `UPDATE contacts ct
       SET tags_json = $1::jsonb, updated_at = NOW()
       FROM conversations c
       WHERE c.id = $2 AND c.contact_id = ct.id
       RETURNING ct.tags_json`,
      [JSON.stringify(parsed.data.tags), id]
    );

    if (!rows[0]) return reply.code(404).send({ error: 'Conversa não encontrada.' });
    return { tags: rows[0].tags_json };
  });

  app.post('/conversations/:id/close', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rows } = await query(
      `UPDATE conversations SET status = 'closed', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Conversa não encontrada.' });

    await publishRealtimeEvent({
      tenantId: request.user.tenantId,
      type: 'conversation.updated',
      conversationId: id,
      payload: { status: 'closed' },
      timestamp: new Date().toISOString(),
    });

    return { conversation: rows[0] };
  });

  app.post('/conversations/:id/return-to-ai', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as { agent_id?: string };

    const updated = await withTransaction(async (client) => {
      let targetAgentId = body.agent_id ?? null;
      if (!targetAgentId) {
        const { rows: convRows } = await client.query<{ current_agent_id: string | null }>(
          'SELECT current_agent_id FROM conversations WHERE id = $1',
          [id]
        );
        if (!convRows[0]) return null;
        targetAgentId = convRows[0].current_agent_id;
      }

      if (!targetAgentId) {
        const { rows: defaultAgent } = await client.query<{ id: string }>(
          'SELECT id FROM ai_agents WHERE is_default = TRUE AND is_active = TRUE LIMIT 1'
        );
        targetAgentId = defaultAgent[0]?.id ?? null;
      }

      const { rows } = await client.query(
        `UPDATE conversations
         SET status = 'ai_active',
             assigned_user_id = NULL,
             current_agent_id = COALESCE($1, current_agent_id),
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [targetAgentId, id]
      );

      if (!rows[0]) return null;

      await client.query(
        `INSERT INTO messages (conversation_id, sender_type, sender_user_id, content, metadata_json)
         VALUES ($1, 'system', $2, $3, '{"source":"return_to_ai"}'::jsonb)`,
        [id, request.user.id, `Atendimento devolvido para a IA por ${request.user.name}.`]
      );

      return rows[0];
    });

    if (!updated) return reply.code(404).send({ error: 'Conversa não encontrada.' });

    await publishRealtimeEvent({
      tenantId: request.user.tenantId,
      type: 'conversation.updated',
      conversationId: id,
      payload: { status: 'ai_active' },
      timestamp: new Date().toISOString(),
    });

    return { conversation: updated };
  });

  app.post('/conversations/:id/toggle-ai', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = toggleAiSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Valor enabled inválido.' });
    }

    const enabled = parsed.data.enabled;

    const updated = await withTransaction(async (client) => {
      let agentId: string | null = null;
      if (enabled) {
        const { rows: defaultAgent } = await client.query<{ id: string }>(
          'SELECT id FROM ai_agents WHERE is_default = TRUE AND is_active = TRUE LIMIT 1'
        );
        agentId = defaultAgent[0]?.id ?? null;
      }

      const { rows } = await client.query(
        `UPDATE conversations
         SET ai_enabled = $1,
             status = CASE
               WHEN $1 = TRUE THEN 'ai_active'
               WHEN status = 'ai_active' THEN 'waiting_human'
               ELSE status
             END,
             current_agent_id = COALESCE(current_agent_id, $2),
             assigned_user_id = CASE WHEN $1 = TRUE THEN NULL ELSE assigned_user_id END,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [enabled, agentId, id]
      );

      if (!rows[0]) return null;

      await client.query(
        `INSERT INTO messages (conversation_id, sender_type, sender_user_id, content, metadata_json)
         VALUES ($1, 'system', $2, $3, '{"source":"toggle_ai"}'::jsonb)`,
        [
          id,
          request.user.id,
          enabled
            ? `IA habilitada nesta conversa por ${request.user.name}.`
            : `IA silenciada nesta conversa por ${request.user.name}.`,
        ]
      );

      return rows[0];
    });

    if (!updated) return reply.code(404).send({ error: 'Conversa não encontrada.' });

    await publishRealtimeEvent({
      tenantId: request.user.tenantId,
      type: 'conversation.updated',
      conversationId: id,
      payload: { ai_enabled: enabled, status: updated.status },
      timestamp: new Date().toISOString(),
    });

    return { conversation: updated };
  });
}
