import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { tenantRealtimeChannel } from '@omnihub/shared';

export async function eventRoutes(app: FastifyInstance) {
  app.get('/events', async (request, reply) => {
    const queryToken = (request.query as { token?: string }).token;
    try {
      if (queryToken) {
        app.jwt.verify(queryToken);
      } else {
        await request.jwtVerify();
      }
    } catch {
      return reply.code(401).send({ error: 'Token inválido ou expirado.' });
    }

    const claims = queryToken ? app.jwt.verify<{ tenantId?: string }>(queryToken) : request.user;
    if (!claims?.tenantId || claims.tenantId !== request.tenant?.id) {
      return reply.code(401).send({ error: 'Token inválido para esta empresa.' });
    }

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const subscriber = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });

    const onMessage = (_channel: string, message: string) => {
      reply.raw.write(`event: realtime\ndata: ${message}\n\n`);
    };

    try {
      await subscriber.connect();
      await subscriber.subscribe(tenantRealtimeChannel(claims.tenantId));
      subscriber.on('message', onMessage);
    } catch {
      reply.raw.write(`event: status\ndata: {"connected":false}\n\n`);
    }

    const keepAlive = setInterval(() => {
      reply.raw.write(': ping\n\n');
    }, 20_000);

    request.raw.on('close', async () => {
      clearInterval(keepAlive);
      subscriber.off('message', onMessage);
      await subscriber.quit().catch(() => {});
    });

    return reply;
  });
}
