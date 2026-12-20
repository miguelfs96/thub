import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const toolSchema = z.object({
  name: z.string('Valor deve ser texto').regex(/^[a-z0-9_]+$/),
  description: z.string('Valor deve ser texto').min(3),
  tool_type: z.enum(['builtin', 'http_webhook', 'mcp', 'prompt_action']),
  config_json: z.record(z.string('Valor deve ser texto'), z.unknown()).default({}),
  input_schema_json: z.record(z.string('Valor deve ser texto'), z.unknown()).default({}),
  is_active: z.boolean('Valor deve ser booleano').default(true),
});

const testToolSchema = z.object({
  payload: z.record(z.string('Valor deve ser texto'), z.unknown()).default({}),
});

export async function toolRoutes(app: FastifyInstance) {
  app.get('/tools', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query('SELECT * FROM ai_tools ORDER BY tool_type ASC, name ASC');
    return { tools: rows };
  });

  app.post('/tools', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = toolSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    try {
      const { rows } = await query(
        `INSERT INTO ai_tools (name, description, tool_type, config_json, input_schema_json, is_active)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6)
         RETURNING *`,
        [
          d.name,
          d.description,
          d.tool_type,
          JSON.stringify(d.config_json),
          JSON.stringify(d.input_schema_json),
          d.is_active,
        ]
      );
      return reply.code(201).send({ tool: rows[0] });
    } catch {
      return reply.code(409).send({ error: 'Já existe uma tool com este nome técnico.' });
    }
  });

  app.post('/tools/:id/test', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = testToolSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Payload de teste inválido.' });
    }

    const { rows } = await query<{
      tool_type: string;
      config_json: {
        url?: string;
        method?: string;
        headers?: Record<string, string>;
      };
    }>('SELECT tool_type, config_json FROM ai_tools WHERE id = $1', [id]);

    const tool = rows[0];
    if (!tool) return reply.code(404).send({ error: 'Tool não encontrada.' });
    if (tool.tool_type !== 'http_webhook' || !tool.config_json.url) {
      return reply.code(400).send({ error: 'Apenas tools HTTP/Webhook com URL configurada podem ser testadas aqui.' });
    }

    const method = (tool.config_json.method ?? 'POST').toUpperCase();
    const start = Date.now();
    try {
      const res = await fetch(tool.config_json.url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(tool.config_json.headers ?? {}),
        },
        body: method === 'GET' ? undefined : JSON.stringify(parsed.data.payload),
        signal: AbortSignal.timeout(10000),
      });

      const text = await res.text();
      return {
        ok: res.ok,
        status: res.status,
        latencyMs: Date.now() - start,
        responseBody: text.slice(0, 4000),
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : 'Erro ao executar webhook de teste.',
      };
    }
  });

  app.delete('/tools/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rows } = await query<{ name: string }>(
      'SELECT name FROM ai_tools WHERE id = $1 LIMIT 1',
      [id]
    );

    if (!rows[0]) {
      return reply.code(404).send({ error: 'Tool não encontrada.' });
    }
    if (rows[0].name === 'pause_and_open_case') {
      return reply.code(400).send({ error: 'A tool obrigatória pause_and_open_case não pode ser removida.' });
    }

    await query('DELETE FROM ai_tools WHERE id = $1', [id]);
    return { ok: true };
  });
}
