import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const followupRuleSchema = z.object({
  name: z.string().min(2),
  agent_id: z.string().uuid().optional().nullable(),
  queue_id: z.string().uuid().optional().nullable(),
  steps_json: z.array(
    z.object({
      delay_minutes: z.number().int().min(1),
      mode: z.enum(['ai_generated', 'fixed_text', 'whatsapp_template']),
      content: z.string().optional(),
      template_name: z.string().optional(),
    })
  ).min(1),
  respect_business_hours: z.boolean().default(true),
  is_active: z.boolean().default(true),
});

export async function followupRoutes(app: FastifyInstance) {
  app.get('/followup-rules', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query('SELECT * FROM followup_rules ORDER BY created_at DESC');
    return { rules: rows };
  });

  app.post('/followup-rules', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = followupRuleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO followup_rules
         (name, agent_id, queue_id, steps_json, respect_business_hours, is_active)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       RETURNING *`,
      [
        d.name,
        d.agent_id ?? null,
        d.queue_id ?? null,
        JSON.stringify(d.steps_json),
        d.respect_business_hours,
        d.is_active,
      ]
    );
    return reply.code(201).send({ rule: rows[0] });
  });

  app.delete('/followup-rules/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM followup_rules WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Regra de follow-up não encontrada.' });
    return { ok: true };
  });
}
