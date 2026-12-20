import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const aiControlSchema = z.object({
  reply_personal: z.boolean('Valor deve ser booleano').optional(),
  reply_groups: z.boolean('Valor deve ser booleano').optional(),
});

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/settings/ai-control', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query<{
      value_json: { reply_personal?: boolean; reply_groups?: boolean };
    }>("SELECT value_json FROM system_settings WHERE key = 'ai_control' LIMIT 1");

    const val = rows[0]?.value_json ?? { reply_personal: true, reply_groups: false };
    return {
      reply_personal: val.reply_personal !== false,
      reply_groups: Boolean(val.reply_groups),
    };
  });

  app.patch('/settings/ai-control', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = aiControlSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Configuração inválida.' });
    }

    const { rows: currentRows } = await query<{
      value_json: { reply_personal?: boolean; reply_groups?: boolean };
    }>("SELECT value_json FROM system_settings WHERE key = 'ai_control' LIMIT 1");

    const current = currentRows[0]?.value_json ?? { reply_personal: true, reply_groups: false };
    const next = {
      reply_personal:
        parsed.data.reply_personal !== undefined
          ? parsed.data.reply_personal
          : current.reply_personal !== false,
      reply_groups:
        parsed.data.reply_groups !== undefined
          ? parsed.data.reply_groups
          : Boolean(current.reply_groups),
    };

    await query(
      `INSERT INTO system_settings (key, value_json, updated_at)
       VALUES ('ai_control', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE
         SET value_json = EXCLUDED.value_json,
             updated_at = NOW()`,
      [JSON.stringify(next)]
    );

    return next;
  });
}
