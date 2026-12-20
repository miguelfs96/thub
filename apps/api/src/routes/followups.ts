import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const followupRuleSchema = z.object({
  name: z.string('Valor deve ser texto').min(2),
  agent_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  queue_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  steps_json: z.array(
    z.object({
      delay_minutes: z.number('Valor deve ser numérico').int().min(1),
      mode: z.enum(['ai_generated', 'fixed_text', 'whatsapp_template']),
      content: z.string('Valor deve ser texto').optional(),
      template_name: z.string('Valor deve ser texto').optional(),
    }).superRefine((step, ctx) => {
      if (step.mode === 'fixed_text' && !step.content?.trim()) {
        ctx.addIssue({ code: 'custom', path: ['content'], message: 'Texto fixo é obrigatório.' });
      }
      if (step.mode === 'whatsapp_template' && !step.template_name?.trim()) {
        ctx.addIssue({ code: 'custom', path: ['template_name'], message: 'Nome do template aprovado é obrigatório.' });
      }
    })
  ).min(1),
  respect_business_hours: z.boolean('Valor deve ser booleano').default(true),
  timezone: z.string('Fuso horário deve ser texto').min(1).default('America/Sao_Paulo'),
  is_active: z.boolean('Valor deve ser booleano').default(true),
});

function isValidTimeZone(timezone: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date()); return true; }
  catch { return false; }
}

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
    if (!isValidTimeZone(d.timezone)) return reply.code(400).send({ error: 'Fuso horário IANA inválido.' });
    const { rows } = await query(
      `INSERT INTO followup_rules
         (name, agent_id, queue_id, steps_json, respect_business_hours, timezone, is_active)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
       RETURNING *`,
      [d.name, d.agent_id ?? null, d.queue_id ?? null, JSON.stringify(d.steps_json), d.respect_business_hours, d.timezone, d.is_active]
    );
    return reply.code(201).send({ rule: rows[0] });
  });

  app.patch('/followup-rules/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = followupRuleSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    const d = parsed.data;
    if (!isValidTimeZone(d.timezone)) return reply.code(400).send({ error: 'Fuso horário IANA inválido.' });
    const { rows } = await query(
      `UPDATE followup_rules SET name = $1, agent_id = $2, queue_id = $3,
       steps_json = $4::jsonb, respect_business_hours = $5, timezone = $6, is_active = $7, updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [d.name, d.agent_id ?? null, d.queue_id ?? null, JSON.stringify(d.steps_json), d.respect_business_hours, d.timezone, d.is_active, id]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Regra de follow-up não encontrada.' });
    return { rule: rows[0] };
  });

  app.delete('/followup-rules/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM followup_rules WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Regra de follow-up não encontrada.' });
    return { ok: true };
  });
}
