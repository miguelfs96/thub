import fp from 'fastify-plugin';
import jwt from '@fastify/jwt';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRole } from '@omnihub/shared';

export interface AuthUser {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  role: UserRole;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthUser;
    user: AuthUser;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export const authPlugin = fp(async (app) => {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET de pelo menos 32 caracteres é obrigatório. Configure um segredo aleatório em todo ambiente.');
  }

  await app.register(jwt, {
    secret: jwtSecret,
    sign: { expiresIn: '12h' },
  });

  app.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
      if (!request.user.tenantId || request.user.tenantId !== request.tenant?.id) {
        return reply.code(401).send({ error: 'Token inválido para esta empresa.' });
      }
    } catch {
      return reply.code(401).send({ error: 'Token inválido ou expirado.' });
    }
  });

  app.decorate('requireAdmin', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
      if (!request.user.tenantId || request.user.tenantId !== request.tenant?.id) {
        return reply.code(401).send({ error: 'Token inválido para esta empresa.' });
      }
    } catch {
      return reply.code(401).send({ error: 'Token inválido ou expirado.' });
    }

    if (request.user.role !== 'ADMIN') {
      return reply.code(403).send({ error: 'Acesso restrito a administradores.' });
    }
  });
});
