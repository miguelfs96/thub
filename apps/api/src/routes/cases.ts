import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '@omnihub/db';
import { getAiQueue, publishRealtimeEvent } from '../lib/queues.js';

const resolveCaseSchema = z.object({
  action: z.enum(['instruct_and_resume', 'takeover_human', 'resolve_and_close']),
  human_instruction: z.string('Valor deve ser texto').optional(),
  save_to_knowledge: z.boolean('Valor deve ser booleano').default(false),
  knowledge_collection_id: z.string('Valor deve ser texto').uuid().optional(),
  knowledge_title: z.string('Valor deve ser texto').optional(),
});

export async function caseRoutes(app: FastifyInstance) {
  app.get('/cases', { preHandler: [app.authenticate] }, async (request) => {
    const { status } = request.query as { status?: string };
    const params: unknown[] = [];
    let whereClause = '';
    if (status) {
      whereClause = 'WHERE c.status = $1';
      params.push(status);
    }

    const { rows } = await query(
      `SELECT c.*,
              conv.channel,
              conv.status AS conversation_status,
              ct.name AS contact_name,
              ct.phone AS contact_phone,
              a.name AS agent_name,
              q.name AS queue_name
       FROM ai_cases c
       JOIN conversations conv ON conv.id = c.conversation_id
       JOIN contacts ct ON ct.id = conv.contact_id
       LEFT JOIN ai_agents a ON a.id = c.agent_id
       LEFT JOIN queues q ON q.id = c.queue_id
       ${whereClause}
       ORDER BY c.created_at DESC`,
      params
    );

    return { cases: rows };
  });

  app.post('/cases/:id/resolve', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = resolveCaseSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    if (d.action === 'instruct_and_resume' && !d.human_instruction?.trim()) {
      return reply.code(400).send({
        error: 'Informe a instrução para que a IA possa retomar o atendimento.',
      });
    }

    const result = await withTransaction(async (client) => {
      const existing = await client.query<{
        id: string;
        conversation_id: string;
        agent_question: string;
      }>('SELECT id, conversation_id, agent_question FROM ai_cases WHERE id = $1 LIMIT 1', [id]);

      const aiCase = existing.rows[0];
      if (!aiCase) return null;

      let nextCaseStatus = 'closed';
      let nextConvStatus = 'closed';
      let assignedUserId: string | null = null;

      if (d.action === 'instruct_and_resume') {
        nextCaseStatus = 'resolved_resumed_ai';
        nextConvStatus = 'ai_active';
      } else if (d.action === 'takeover_human') {
        nextCaseStatus = 'resolved_human_takeover';
        nextConvStatus = 'human_assigned';
        assignedUserId = request.user.id;
      }

      const { rows: updatedCases } = await client.query(
        `UPDATE ai_cases
         SET status = $1,
             human_instruction = COALESCE($2, human_instruction),
             saved_to_knowledge = $3,
             resolved_by_user_id = $4,
             resolved_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [
          nextCaseStatus,
          d.human_instruction ?? null,
          d.save_to_knowledge,
          request.user.id,
          id,
        ]
      );

      await client.query(
        `UPDATE conversations
         SET status = $1,
             assigned_user_id = COALESCE($2, assigned_user_id),
             updated_at = NOW()
         WHERE id = $3`,
        [nextConvStatus, assignedUserId, aiCase.conversation_id]
      );

      if (d.action === 'instruct_and_resume' && d.human_instruction) {
        await client.query(
          `INSERT INTO messages (conversation_id, sender_type, sender_user_id, content, metadata_json)
           VALUES ($1, 'system', $2, $3, '{"source":"case_instruction"}'::jsonb)`,
          [aiCase.conversation_id, request.user.id, `[Orientação humana para IA]: ${d.human_instruction}`]
        );
      }

      if (d.save_to_knowledge && d.human_instruction && d.knowledge_collection_id) {
        await client.query(
          `INSERT INTO knowledge_chunks (collection_id, source_title, content, metadata_json)
           VALUES ($1, $2, $3, '{"source":"ai_case_resolution"}'::jsonb)`,
          [
            d.knowledge_collection_id,
            d.knowledge_title ?? `Caso resolvido: ${aiCase.agent_question.slice(0, 60)}`,
            `Pergunta/Cenário: ${aiCase.agent_question}\nOrientação oficial: ${d.human_instruction}`,
          ]
        );
      }

      return { updated: updatedCases[0], conversationId: aiCase.conversation_id };
    });

    if (!result) return reply.code(404).send({ error: 'Caso não encontrado.' });

    if (d.action === 'instruct_and_resume' && result.updated.agent_id) {
      await getAiQueue()
        .add('resume-after-case', {
          tenantId: request.user.tenantId,
          conversationId: result.conversationId,
          agentId: result.updated.agent_id,
          humanInstruction: d.human_instruction,
        })
        .catch(() => {});
    }

    await publishRealtimeEvent({
      tenantId: request.user.tenantId,
      type: 'ai_case.resolved',
      conversationId: result.conversationId,
      payload: { caseId: id, action: d.action },
      timestamp: new Date().toISOString(),
    });

    return { case: result.updated };
  });
}
