import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '@omnihub/db';
import type { UserRole } from '@omnihub/shared';

const loginSchema = z.object({
  email: z.string('Valor deve ser texto').email(),
  password: z.string('Valor deve ser texto').min(1),
});

export async function authRoutes(app: FastifyInstance) {
  app.post('/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Credenciais inválidas.', details: parsed.error.flatten() });
    }

    const tenantId = request.tenant?.id;
    if (!tenantId) {
      return reply.code(404).send({ error: 'Empresa não encontrada ou não configurada.' });
    }

    const { email, password } = parsed.data;
    const { rows } = await query<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
      is_active: boolean;
    }>(
      'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = $1 LIMIT 1',
      [email.toLowerCase()]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      return reply.code(401).send({ error: 'E-mail ou senha inválidos.' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return reply.code(401).send({ error: 'E-mail ou senha inválidos.' });
    }

    const payload = {
      id: user.id,
      tenantId,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const token = app.jwt.sign(payload);
    return { token, user: payload };
  });

  app.get('/auth/me', { preHandler: [app.authenticate] }, async (request) => {
    return { user: request.user };
  });
}
