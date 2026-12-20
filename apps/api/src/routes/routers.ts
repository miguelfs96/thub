import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const routingRuleSchema = z.object({
  name: z.string('Valor deve ser texto').min(2),
  priority: z.number('Valor deve ser numérico').int().min(1).max(10000).default(100),
  condition_type: z.enum(['channel', 'business_hours', 'keyword', 'contact_tag', 'ai_intent']),
  condition_config_json: z.record(z.string('Valor deve ser texto'), z.unknown()).default({}),
  target_type: z.enum(['ai_agent', 'human_queue']),
  target_id: z.string('Valor deve ser texto').uuid(),
  welcome_message: z.string('Valor deve ser texto').optional().nullable(),
  is_active: z.boolean('Valor deve ser booleano').default(true),
});

export async function routerRoutes(app: FastifyInstance) {
  app.get('/routing-rules', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query('SELECT * FROM routing_rules ORDER BY priority ASC, created_at ASC');
    return { rules: rows };
  });

  app.post('/routing-rules', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = routingRuleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO routing_rules
         (name, priority, condition_type, condition_config_json, target_type, target_id, welcome_message, is_active)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
       RETURNING *`,
      [
        d.name,
        d.priority,
        d.condition_type,
        JSON.stringify(d.condition_config_json),
        d.target_type,
        d.target_id,
        d.welcome_message ?? null,
        d.is_active,
      ]
    );
    return reply.code(201).send({ rule: rows[0] });
  });

  app.delete('/routing-rules/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM routing_rules WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Regra não encontrada.' });
    return { ok: true };
  });
}
