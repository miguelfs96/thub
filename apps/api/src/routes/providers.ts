import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { decryptSecret, encryptSecret, maskSecret, query } from '@omnihub/db';

const providerSchema = z.object({
  provider_type: z.enum([
    'openai',
    'anthropic',
    'google',
    'groq',
    'deepseek',
    'mistral',
    'openrouter',
    'ollama',
  ]),
  display_name: z.string('Valor deve ser texto').min(2),
  api_key: z.string('Valor deve ser texto').min(1),
  base_url: z.string('Valor deve ser texto').url().optional().nullable(),
  default_model: z.string('Valor deve ser texto').min(1),
  is_fallback: z.boolean('Valor deve ser booleano').default(false),
  is_active: z.boolean('Valor deve ser booleano').default(true),
});

const updateProviderSchema = providerSchema.partial();

const PROVIDER_TEST_ENDPOINTS: Record<string, string> = {
  openai: 'https://api.openai.com/v1/models',
  groq: 'https://api.groq.com/openai/v1/models',
  deepseek: 'https://api.deepseek.com/v1/models',
  mistral: 'https://api.mistral.ai/v1/models',
  openrouter: 'https://openrouter.ai/api/v1/models',
};

export async function providerRoutes(app: FastifyInstance) {
  app.get('/providers', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query<{
      id: string;
      provider_type: string;
      display_name: string;
      encrypted_api_key: string;
      base_url: string | null;
      default_model: string;
      is_fallback: boolean;
      is_active: boolean;
      created_at: string;
    }>('SELECT * FROM ai_providers ORDER BY created_at DESC');

    const providers = rows.map(({ encrypted_api_key, ...rest }) => {
      let maskedKey = '••••••••';
      try {
        maskedKey = maskSecret(decryptSecret(encrypted_api_key));
      } catch {
        maskedKey = '••••••••';
      }
      return { ...rest, masked_api_key: maskedKey };
    });

    return { providers };
  });

  app.post('/providers', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = providerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const encrypted = encryptSecret(d.api_key);

    const { rows } = await query(
      `INSERT INTO ai_providers
         (provider_type, display_name, encrypted_api_key, base_url, default_model, is_fallback, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, provider_type, display_name, base_url, default_model, is_fallback, is_active, created_at`,
      [
        d.provider_type,
        d.display_name,
        encrypted,
        d.base_url ?? null,
        d.default_model,
        d.is_fallback,
        d.is_active,
      ]
    );

    return reply.code(201).send({
      provider: { ...rows[0], masked_api_key: maskSecret(d.api_key) },
    });
  });

  app.patch('/providers/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateProviderSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const encrypted = d.api_key ? encryptSecret(d.api_key) : null;

    const { rows, rowCount } = await query(
      `UPDATE ai_providers
       SET provider_type = COALESCE($1, provider_type),
           display_name = COALESCE($2, display_name),
           encrypted_api_key = COALESCE($3, encrypted_api_key),
           base_url = COALESCE($4, base_url),
           default_model = COALESCE($5, default_model),
           is_fallback = COALESCE($6, is_fallback),
           is_active = COALESCE($7, is_active),
           updated_at = NOW()
       WHERE id = $8
       RETURNING id, provider_type, display_name, base_url, default_model, is_fallback, is_active, created_at`,
      [
        d.provider_type ?? null,
        d.display_name ?? null,
        encrypted,
        d.base_url ?? null,
        d.default_model ?? null,
        d.is_fallback ?? null,
        d.is_active ?? null,
        id,
      ]
    );

    if (rowCount === 0) return reply.code(404).send({ error: 'Provider não encontrado.' });
    return { provider: rows[0] };
  });

  app.post('/providers/:id/test', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rows } = await query<{
      provider_type: string;
      encrypted_api_key: string;
      base_url: string | null;
    }>('SELECT provider_type, encrypted_api_key, base_url FROM ai_providers WHERE id = $1', [id]);

    const provider = rows[0];
    if (!provider) return reply.code(404).send({ error: 'Provider não encontrado.' });

    const apiKey = decryptSecret(provider.encrypted_api_key);
    const start = Date.now();

    try {
      let url = provider.base_url
        ? `${provider.base_url.replace(/\/$/, '')}/models`
        : PROVIDER_TEST_ENDPOINTS[provider.provider_type];

      const headers: Record<string, string> = {};

      if (provider.provider_type === 'anthropic') {
        url = 'https://api.anthropic.com/v1/models';
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else if (provider.provider_type === 'google') {
        url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
      } else if (provider.provider_type === 'ollama') {
        url = `${(provider.base_url ?? 'http://localhost:11434').replace(/\/$/, '')}/api/tags`;
      } else {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      if (!url) {
        return reply.code(400).send({ ok: false, error: 'Endpoint de teste não configurado.' });
      }

      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      const latencyMs = Date.now() - start;

      return {
        ok: res.ok,
        status: res.status,
        latencyMs,
        message: res.ok ? 'Conexão validada com sucesso.' : `Falha HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Erro ao conectar no provider.',
      };
    }
  });
}
