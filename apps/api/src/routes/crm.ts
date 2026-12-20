import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const stageSchema = z.object({
  name: z.string('Valor deve ser texto').min(2),
  color: z.string('Valor deve ser texto').default('#4F6BFF'),
  ai_criteria: z.string('Valor deve ser texto').optional().nullable(),
  is_won: z.boolean('Valor deve ser booleano').default(false),
  is_lost: z.boolean('Valor deve ser booleano').default(false),
});

const dealSchema = z.object({
  stage_id: z.string('Valor deve ser texto').uuid(),
  contact_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  conversation_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  title: z.string('Valor deve ser texto').min(2),
  value_cents: z.number('Valor deve ser numérico').int().min(0).default(0),
  notes: z.string('Valor deve ser texto').optional().nullable(),
});

const updateDealSchema = z.object({
  stage_id: z.string('Valor deve ser texto').uuid().optional(),
  title: z.string('Valor deve ser texto').min(2).optional(),
  value_cents: z.number('Valor deve ser numérico').int().min(0).optional(),
  lost_reason: z.string('Valor deve ser texto').optional().nullable(),
  notes: z.string('Valor deve ser texto').optional().nullable(),
  assigned_user_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
});

const quickReplySchema = z.object({
  shortcut: z.string('Valor deve ser texto').min(2).max(40),
  title: z.string('Valor deve ser texto').min(2).max(80),
  content: z.string('Valor deve ser texto').min(1),
});

const taskSchema = z.object({
  contact_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  deal_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  assigned_user_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
  title: z.string('Valor deve ser texto').min(2),
  task_type: z.enum(['follow_up', 'meeting', 'call', 'task']).default('task'),
  due_at: z.string('Valor deve ser texto').optional().nullable(),
});

const updateTaskSchema = z.object({
  status: z.enum(['pending', 'done']).optional(),
  title: z.string('Valor deve ser texto').min(2).optional(),
  due_at: z.string('Valor deve ser texto').optional().nullable(),
  assigned_user_id: z.string('Valor deve ser texto').uuid().optional().nullable(),
});

export async function crmRoutes(app: FastifyInstance) {
  // --- Etapas do Funil (Kanban) ---
  app.get('/crm/stages', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query('SELECT * FROM crm_stages ORDER BY position ASC, created_at ASC');
    return { stages: rows };
  });

  app.post('/crm/stages', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = stageSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const { rows: maxRows } = await query<{ max_pos: number }>(
      'SELECT COALESCE(MAX(position), 0)::int AS max_pos FROM crm_stages'
    );
    const nextPos = (maxRows[0]?.max_pos ?? 0) + 1;

    const { rows } = await query(
      `INSERT INTO crm_stages (name, position, color, ai_criteria, is_won, is_lost)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        parsed.data.name,
        nextPos,
        parsed.data.color,
        parsed.data.ai_criteria ?? null,
        parsed.data.is_won,
        parsed.data.is_lost,
      ]
    );
    return reply.code(201).send({ stage: rows[0] });
  });

  app.patch('/crm/stages/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = stageSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const { rows, rowCount } = await query(
      `UPDATE crm_stages
       SET name = COALESCE($1, name),
           color = COALESCE($2, color),
           ai_criteria = COALESCE($3, ai_criteria),
           is_won = COALESCE($4, is_won),
           is_lost = COALESCE($5, is_lost)
       WHERE id = $6
       RETURNING *`,
      [
        d.name ?? null,
        d.color ?? null,
        d.ai_criteria ?? null,
        d.is_won ?? null,
        d.is_lost ?? null,
        id,
      ]
    );
    if (rowCount === 0) return reply.code(404).send({ error: 'Etapa não encontrada.' });
    return { stage: rows[0] };
  });

  app.delete('/crm/stages/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM crm_stages WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Etapa não encontrada.' });
    return { ok: true };
  });

  // --- Negócios / Cards do Kanban ---
  app.get('/crm/deals', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query(`
      SELECT d.*,
             COALESCE(ct.name, ct.phone, ct.external_id) AS contact_name,
             ct.phone AS contact_phone,
             ct.avatar_url AS contact_avatar_url,
             ct.channel AS contact_channel,
             conv.last_customer_message_at,
             u.name AS assigned_user_name
      FROM crm_deals d
      LEFT JOIN contacts ct ON ct.id = d.contact_id
      LEFT JOIN conversations conv ON conv.id = d.conversation_id
      LEFT JOIN users u ON u.id = d.assigned_user_id
      ORDER BY d.position ASC, d.updated_at DESC
    `);
    return { deals: rows };
  });

  app.post('/crm/deals', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = dealSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO crm_deals (stage_id, contact_id, conversation_id, assigned_user_id, title, value_cents, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        d.stage_id,
        d.contact_id ?? null,
        d.conversation_id ?? null,
        request.user.id,
        d.title,
        d.value_cents,
        d.notes ?? null,
      ]
    );
    return reply.code(201).send({ deal: rows[0] });
  });

  app.patch('/crm/deals/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateDealSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const { rows, rowCount } = await query(
      `UPDATE crm_deals
       SET stage_id = COALESCE($1, stage_id),
           title = COALESCE($2, title),
           value_cents = COALESCE($3, value_cents),
           lost_reason = COALESCE($4, lost_reason),
           notes = COALESCE($5, notes),
           assigned_user_id = COALESCE($6, assigned_user_id),
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        d.stage_id ?? null,
        d.title ?? null,
        d.value_cents ?? null,
        d.lost_reason ?? null,
        d.notes ?? null,
        d.assigned_user_id ?? null,
        id,
      ]
    );
    if (rowCount === 0) return reply.code(404).send({ error: 'Card não encontrado.' });
    return { deal: rows[0] };
  });

  app.delete('/crm/deals/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM crm_deals WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Card não encontrado.' });
    return { ok: true };
  });

  // --- Respostas Rápidas ---
  app.get('/quick-replies', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query('SELECT * FROM quick_replies ORDER BY shortcut ASC');
    return { quickReplies: rows };
  });

  app.post('/quick-replies', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = quickReplySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const shortcut = parsed.data.shortcut.startsWith('/')
      ? parsed.data.shortcut.toLowerCase()
      : `/${parsed.data.shortcut.toLowerCase()}`;

    try {
      const { rows } = await query(
        'INSERT INTO quick_replies (shortcut, title, content) VALUES ($1, $2, $3) RETURNING *',
        [shortcut, parsed.data.title, parsed.data.content]
      );
      return reply.code(201).send({ quickReply: rows[0] });
    } catch {
      return reply.code(409).send({ error: 'Já existe uma resposta rápida com este atalho.' });
    }
  });

  app.delete('/quick-replies/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM quick_replies WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Resposta rápida não encontrada.' });
    return { ok: true };
  });

  // --- Agenda & Tarefas ---
  app.get('/crm/tasks', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query(`
      SELECT t.*,
             COALESCE(ct.name, ct.phone) AS contact_name,
             u.name AS assigned_user_name
      FROM crm_tasks t
      LEFT JOIN contacts ct ON ct.id = t.contact_id
      LEFT JOIN users u ON u.id = t.assigned_user_id
      ORDER BY t.status ASC, t.due_at ASC NULLS LAST, t.created_at DESC
    `);
    return { tasks: rows };
  });

  app.post('/crm/tasks', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = taskSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO crm_tasks (contact_id, deal_id, assigned_user_id, title, task_type, due_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        d.contact_id ?? null,
        d.deal_id ?? null,
        d.assigned_user_id ?? request.user.id,
        d.title,
        d.task_type,
        d.due_at ?? null,
      ]
    );
    return reply.code(201).send({ task: rows[0] });
  });

  app.patch('/crm/tasks/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateTaskSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.' });
    }
    const d = parsed.data;
    const { rows, rowCount } = await query(
      `UPDATE crm_tasks
       SET status = COALESCE($1, status),
           title = COALESCE($2, title),
           due_at = COALESCE($3, due_at),
           assigned_user_id = COALESCE($4, assigned_user_id)
       WHERE id = $5
       RETURNING *`,
      [d.status ?? null, d.title ?? null, d.due_at ?? null, d.assigned_user_id ?? null, id]
    );
    if (rowCount === 0) return reply.code(404).send({ error: 'Tarefa não encontrada.' });
    return { task: rows[0] };
  });

  app.delete('/crm/tasks/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM crm_tasks WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Tarefa não encontrada.' });
    return { ok: true };
  });
}
