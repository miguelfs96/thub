import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '@omnihub/db';

const createUserSchema = z.object({
  name: z.string('Valor deve ser texto').min(2),
  email: z.string('Valor deve ser texto').email(),
  password: z.string('Valor deve ser texto').min(6),
  role: z.enum(['ADMIN', 'AGENT']).default('AGENT'),
});

const updateUserSchema = z.object({
  name: z.string('Valor deve ser texto').min(2).optional(),
  role: z.enum(['ADMIN', 'AGENT']).optional(),
  is_active: z.boolean('Valor deve ser booleano').optional(),
  password: z.string('Valor deve ser texto').min(6).optional(),
});

const createQueueSchema = z.object({
  name: z.string('Valor deve ser texto').min(2),
  description: z.string('Valor deve ser texto').optional(),
});

const queueMemberSchema = z.object({
  userId: z.string('Valor deve ser texto').uuid(),
});

export async function teamRoutes(app: FastifyInstance) {
  // --- Usuários ---
  app.get('/users', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query(
      'SELECT id, name, email, role, is_active, created_at FROM users ORDER BY created_at DESC'
    );
    return { users: rows };
  });

  app.post('/users', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = createUserSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const { name, email, password, role } = parsed.data;
    const hash = await bcrypt.hash(password, 10);

    try {
      const { rows } = await query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, email, role, is_active, created_at`,
        [name, email.toLowerCase(), hash, role]
      );
      return reply.code(201).send({ user: rows[0] });
    } catch {
      return reply.code(409).send({ error: 'Já existe um usuário com este e-mail.' });
    }
  });

  app.patch('/users/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateUserSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const data = parsed.data;
    const passwordHash = data.password ? await bcrypt.hash(data.password, 10) : null;

    const { rows, rowCount } = await query(
      `UPDATE users
       SET name = COALESCE($1, name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active),
           password_hash = COALESCE($4, password_hash),
           updated_at = NOW()
       WHERE id = $5
       RETURNING id, name, email, role, is_active, created_at`,
      [data.name ?? null, data.role ?? null, data.is_active ?? null, passwordHash, id]
    );

    if (rowCount === 0) return reply.code(404).send({ error: 'Usuário não encontrado.' });
    return { user: rows[0] };
  });

  // --- Filas / Setores ---
  app.get('/queues', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query(
      `SELECT q.*,
              COALESCE(
                json_agg(json_build_object('id', u.id, 'name', u.name, 'role', u.role))
                FILTER (WHERE u.id IS NOT NULL),
                '[]'
              ) AS members
       FROM queues q
       LEFT JOIN queue_members qm ON qm.queue_id = q.id
       LEFT JOIN users u ON u.id = qm.user_id
       GROUP BY q.id
       ORDER BY q.name ASC`
    );
    return { queues: rows };
  });

  app.post('/queues', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = createQueueSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    try {
      const { rows } = await query(
        'INSERT INTO queues (name, description) VALUES ($1, $2) RETURNING *',
        [parsed.data.name, parsed.data.description ?? null]
      );
      return reply.code(201).send({ queue: rows[0] });
    } catch {
      return reply.code(409).send({ error: 'Já existe uma fila com este nome.' });
    }
  });

  app.post('/queues/:id/members', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = queueMemberSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'userId inválido.' });
    }

    await query(
      'INSERT INTO queue_members (queue_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [id, parsed.data.userId]
    );
    return { ok: true };
  });

  app.delete('/queues/:id/members/:userId', { preHandler: [app.requireAdmin] }, async (request) => {
    const { id, userId } = request.params as { id: string; userId: string };
    await query('DELETE FROM queue_members WHERE queue_id = $1 AND user_id = $2', [id, userId]);
    return { ok: true };
  });

  app.delete('/queues/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM queues WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Time/Fila não encontrado.' });
    return { ok: true };
  });

  app.delete('/users/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (id === request.user.id) {
      return reply.code(400).send({ error: 'Você não pode excluir seu próprio usuário.' });
    }
    const { rowCount } = await query('DELETE FROM users WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Atendente não encontrado.' });
    return { ok: true };
  });
}
