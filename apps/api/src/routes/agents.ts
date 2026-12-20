import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '@omnihub/db';

const agentSchema = z.object({
  name: z.string('Valor deve ser texto').min(2),
  description: z.string('Valor deve ser texto').optional().nullable(),
  provider_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  model_name: z.string('Valor deve ser texto').min(1).default('gpt-4o-mini'),
  temperature: z.number('Valor deve ser numérico').min(0).max(2).default(0.3),
  system_prompt: z.string('Valor deve ser texto').min(1),
  pause_criteria: z.string('Valor deve ser texto').optional().nullable(),
  fallback_queue_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  pause_transition_message: z.string('Valor deve ser texto').optional().nullable(),
  max_steps: z.number('Valor deve ser numérico').int().min(1).max(25).default(6),
  is_default: z.boolean('Valor deve ser booleano').default(false),
  is_active: z.boolean('Valor deve ser booleano').default(true),
  tool_ids: z.array(z.string('Valor deve ser texto').uuid()).optional(),
  collection_ids: z.array(z.string('Valor deve ser texto').uuid()).optional(),
});

const updateAgentSchema = agentSchema.partial();

export async function agentRoutes(app: FastifyInstance) {
  app.get('/agents', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query(`
      SELECT a.*,
             COALESCE(
               (SELECT json_agg(tool_id) FROM ai_agent_tools WHERE agent_id = a.id),
               '[]'::json
             ) AS tool_ids,
             COALESCE(
               (SELECT json_agg(collection_id) FROM ai_agent_knowledge_collections WHERE agent_id = a.id),
               '[]'::json
             ) AS collection_ids
      FROM ai_agents a
      ORDER BY a.is_default DESC, a.created_at DESC
    `);
    return { agents: rows };
  });

  app.post('/agents', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = agentSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const agent = await withTransaction(async (client) => {
      if (d.is_default) {
        await client.query('UPDATE ai_agents SET is_default = FALSE');
      }

      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO ai_agents (
          name, description, provider_id, model_name, temperature,
          system_prompt, pause_criteria, fallback_queue_id,
          pause_transition_message, max_steps, is_default, is_active
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        RETURNING *`,
        [
          d.name,
          d.description ?? null,
          d.provider_id ?? null,
          d.model_name,
          d.temperature,
          d.system_prompt,
          d.pause_criteria ?? null,
          d.fallback_queue_id ?? null,
          d.pause_transition_message ?? null,
          d.max_steps,
          d.is_default,
          d.is_active,
        ]
      );

      const created = rows[0];
      if (d.tool_ids?.length) {
        for (const toolId of d.tool_ids) {
          await client.query(
            'INSERT INTO ai_agent_tools (agent_id, tool_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [created.id, toolId]
          );
        }
      }

      if (d.collection_ids?.length) {
        for (const colId of d.collection_ids) {
          await client.query(
            'INSERT INTO ai_agent_knowledge_collections (agent_id, collection_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [created.id, colId]
          );
        }
      }

      return created;
    });

    return reply.code(201).send({ agent });
  });

  app.patch('/agents/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateAgentSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const updated = await withTransaction(async (client) => {
      if (d.is_default) {
        await client.query('UPDATE ai_agents SET is_default = FALSE WHERE id <> $1', [id]);
      }

      const { rows, rowCount } = await client.query(
        `UPDATE ai_agents
         SET name = COALESCE($1, name),
             description = COALESCE($2, description),
             provider_id = COALESCE($3, provider_id),
             model_name = COALESCE($4, model_name),
             temperature = COALESCE($5, temperature),
             system_prompt = COALESCE($6, system_prompt),
             pause_criteria = COALESCE($7, pause_criteria),
             fallback_queue_id = COALESCE($8, fallback_queue_id),
             pause_transition_message = COALESCE($9, pause_transition_message),
             max_steps = COALESCE($10, max_steps),
             is_default = COALESCE($11, is_default),
             is_active = COALESCE($12, is_active),
             updated_at = NOW()
         WHERE id = $13
         RETURNING *`,
        [
          d.name ?? null,
          d.description ?? null,
          d.provider_id ?? null,
          d.model_name ?? null,
          d.temperature ?? null,
          d.system_prompt ?? null,
          d.pause_criteria ?? null,
          d.fallback_queue_id ?? null,
          d.pause_transition_message ?? null,
          d.max_steps ?? null,
          d.is_default ?? null,
          d.is_active ?? null,
          id,
        ]
      );

      if (rowCount === 0) return null;

      if (d.tool_ids) {
        await client.query('DELETE FROM ai_agent_tools WHERE agent_id = $1', [id]);
        for (const toolId of d.tool_ids) {
          await client.query(
            'INSERT INTO ai_agent_tools (agent_id, tool_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [id, toolId]
          );
        }
      }

      if (d.collection_ids) {
        await client.query('DELETE FROM ai_agent_knowledge_collections WHERE agent_id = $1', [id]);
        for (const colId of d.collection_ids) {
          await client.query(
            'INSERT INTO ai_agent_knowledge_collections (agent_id, collection_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [id, colId]
          );
        }
      }

      return rows[0];
    });

    if (!updated) return reply.code(404).send({ error: 'Agente não encontrado.' });
    return { agent: updated };
  });
}
