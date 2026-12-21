import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

interface AppointmentTypeItem {
  id: string;
  name: string;
  duration_minutes: number;
  color: string;
}

const DEFAULT_APPOINTMENT_TYPES: AppointmentTypeItem[] = [
  { id: 'default-meeting', name: 'Reunião', duration_minutes: 30, color: '#126B55' },
  { id: 'default-call', name: 'Ligação', duration_minutes: 15, color: '#0EA5E9' },
  { id: 'default-service', name: 'Atendimento', duration_minutes: 45, color: '#8B5CF6' },
  { id: 'default-followup', name: 'Retorno', duration_minutes: 20, color: '#F59E0B' },
];

const appointmentTypeSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(80),
  duration_minutes: z.coerce.number().int().min(5).max(480).default(30),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#126B55'),
});

async function loadAppointmentTypes(): Promise<AppointmentTypeItem[]> {
  const { rows } = await query<{ value_json: AppointmentTypeItem[] }>(
    "SELECT value_json FROM system_settings WHERE key = 'appointment_types' LIMIT 1"
  );
  if (rows[0]?.value_json && Array.isArray(rows[0].value_json)) {
    return rows[0].value_json;
  }
  return DEFAULT_APPOINTMENT_TYPES;
}

async function saveAppointmentTypes(items: AppointmentTypeItem[]): Promise<void> {
  await query(
    `INSERT INTO system_settings (key, value_json, updated_at)
     VALUES ('appointment_types', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value_json = EXCLUDED.value_json,
           updated_at = NOW()`,
    [JSON.stringify(items)]
  );
}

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
  // --- Tipos de Agendamento ---
  app.get('/appointments/types', { preHandler: [app.authenticate] }, async () => {
    const types = await loadAppointmentTypes();
    return { types };
  });

  app.post('/appointments/types', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = appointmentTypeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }
    const current = await loadAppointmentTypes();
    const created: AppointmentTypeItem = {
      id: crypto.randomUUID(),
      name: parsed.data.name.trim(),
      duration_minutes: parsed.data.duration_minutes,
      color: parsed.data.color,
    };
    const next = [...current, created];
    await saveAppointmentTypes(next);
    return reply.code(201).send({ type: created, types: next });
  });

  app.patch('/appointments/types/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = appointmentTypeSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }
    const current = await loadAppointmentTypes();
    const idx = current.findIndex((t) => t.id === id);
    if (idx === -1) return reply.code(404).send({ error: 'Tipo de agendamento não encontrado.' });
    const updated: AppointmentTypeItem = {
      ...current[idx],
      ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.duration_minutes !== undefined ? { duration_minutes: parsed.data.duration_minutes } : {}),
      ...(parsed.data.color !== undefined ? { color: parsed.data.color } : {}),
    };
    const next = [...current];
    next[idx] = updated;
    await saveAppointmentTypes(next);
    return { type: updated, types: next };
  });

  app.delete('/appointments/types/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const current = await loadAppointmentTypes();
    const next = current.filter((t) => t.id !== id);
    if (next.length === current.length) {
      return reply.code(404).send({ error: 'Tipo de agendamento não encontrado.' });
    }
    await saveAppointmentTypes(next);
    return { deleted: true, types: next };
  });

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
