import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const createSchema = z.object({
  contact_id: z.string().uuid().optional().nullable(),
  conversation_id: z.string().uuid().optional().nullable(),
  title: z.string().min(2).max(160),
  starts_at: z.string(),
  duration_minutes: z.coerce.number().int().min(10).max(480).default(30),
  timezone: z.string().min(1).default('America/Sao_Paulo'),
  notes: z.string().max(1000).optional().nullable(),
});

const updateSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  starts_at: z.string().optional(),
  duration_minutes: z.coerce.number().int().min(10).max(480).optional(),
  status: z.enum(['scheduled', 'rescheduled', 'cancelled', 'completed']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  cancel_reason: z.string().max(400).optional().nullable(),
});

export async function appointmentRoutes(app: FastifyInstance) {
  app.get('/appointments', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query(
      `SELECT a.id, a.contact_id, a.conversation_id, a.title, a.starts_at, a.ends_at,
              a.timezone, a.status, a.notes, a.cancel_reason, a.created_by, a.created_at,
              c.name AS contact_name, c.phone AS contact_phone
       FROM appointments a
       LEFT JOIN contacts c ON c.id = a.contact_id
       ORDER BY a.starts_at ASC
       LIMIT 200`
    );
    return { appointments: rows };
  });

  app.post('/appointments', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const start = new Date(parsed.data.starts_at);
    if (Number.isNaN(start.getTime())) {
      return reply.code(400).send({ error: 'Data/hora de início inválida.' });
    }
    const end = new Date(start.getTime() + parsed.data.duration_minutes * 60_000);

    const conflict = await query<{ id: string }>(
      `SELECT id FROM appointments
       WHERE status IN ('scheduled', 'rescheduled') AND starts_at < $2 AND ends_at > $1
       LIMIT 1`,
      [start.toISOString(), end.toISOString()]
    );
    if (conflict.rows[0]) {
      return reply.code(409).send({ error: 'Já existe um agendamento nesse horário.' });
    }

    const { rows } = await query(
      `INSERT INTO appointments (contact_id, conversation_id, title, starts_at, ends_at, timezone, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'human')
       RETURNING *`,
      [
        parsed.data.contact_id ?? null,
        parsed.data.conversation_id ?? null,
        parsed.data.title.trim(),
        start.toISOString(),
        end.toISOString(),
        parsed.data.timezone,
        parsed.data.notes ?? null,
      ]
    );
    return reply.code(201).send({ appointment: rows[0] });
  });

  app.patch('/appointments/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const existing = await query<{ starts_at: string; ends_at: string }>(
      'SELECT starts_at, ends_at FROM appointments WHERE id = $1 LIMIT 1',
      [id]
    );
    if (!existing.rows[0]) return reply.code(404).send({ error: 'Agendamento não encontrado.' });

    const currentStart = new Date(existing.rows[0].starts_at);
    const currentEnd = new Date(existing.rows[0].ends_at);
    const currentDurationMin = Math.max(10, Math.round((currentEnd.getTime() - currentStart.getTime()) / 60_000));

    const nextStart = parsed.data.starts_at ? new Date(parsed.data.starts_at) : currentStart;
    if (Number.isNaN(nextStart.getTime())) {
      return reply.code(400).send({ error: 'Nova data/hora inválida.' });
    }
    const nextEnd = new Date(nextStart.getTime() + (parsed.data.duration_minutes ?? currentDurationMin) * 60_000);

    const nextStatus = parsed.data.status ?? (parsed.data.starts_at ? 'rescheduled' : undefined);
    if (nextStatus !== 'cancelled') {
      const conflict = await query<{ id: string }>(
        `SELECT id FROM appointments
         WHERE id <> $1 AND status IN ('scheduled', 'rescheduled') AND starts_at < $3 AND ends_at > $2
         LIMIT 1`,
        [id, nextStart.toISOString(), nextEnd.toISOString()]
      );
      if (conflict.rows[0]) {
        return reply.code(409).send({ error: 'O novo horário já está ocupado.' });
      }
    }

    const { rows } = await query(
      `UPDATE appointments
       SET title = COALESCE($2, title),
           starts_at = $3,
           ends_at = $4,
           status = COALESCE($5, status),
           notes = COALESCE($6, notes),
           cancel_reason = COALESCE($7, cancel_reason),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        parsed.data.title?.trim() ?? null,
        nextStart.toISOString(),
        nextEnd.toISOString(),
        nextStatus ?? null,
        parsed.data.notes ?? null,
        parsed.data.cancel_reason ?? null,
      ]
    );
    return { appointment: rows[0] };
  });

  app.delete('/appointments/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rows } = await query(
      `UPDATE appointments SET status = 'cancelled', cancel_reason = COALESCE(cancel_reason, 'Cancelado pelo operador'), updated_at = NOW()
       WHERE id = $1 RETURNING id, status`,
      [id]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Agendamento não encontrado.' });
    return { appointment: rows[0] };
  });
}
