import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const guardrailsSchema = z.object({
  reception_only: z.boolean().optional(),
  no_price_promises: z.boolean().optional(),
  no_unconfirmed_schedule: z.boolean().optional(),
  no_negotiation: z.boolean().optional(),
  no_clinical_claims: z.boolean().optional(),
  disclose_ai_identity: z.boolean().optional(),
  no_internal_leaks: z.boolean().optional(),
});

const aiControlSchema = z.object({
  reply_personal: z.boolean('Valor deve ser booleano').optional(),
  reply_groups: z.boolean('Valor deve ser booleano').optional(),
  response_delay_ms: z.coerce.number().int().min(0, 'Tempo para responder mínimo é 0 ms').max(30_000, 'Tempo para responder máximo é 30000 ms').optional(),
  split_messages: z.boolean().optional(),
  max_chunk_chars: z.coerce.number().int().min(100, 'Máximo de caracteres por bloco mínimo é 100').max(2000, 'Máximo de caracteres por bloco máximo é 2000').optional(),
  chunk_delay_ms: z.coerce.number().int().min(0, 'Intervalo entre blocos mínimo é 0 ms').max(10_000, 'Intervalo entre blocos máximo é 10000 ms').optional(),
  max_chunks: z.coerce.number().int().min(1, 'Máximo de blocos mínimo é 1').max(8, 'Máximo de blocos máximo é 8').optional(),
  typing_simulation: z.boolean().optional(),
  guardrails: guardrailsSchema.optional(),
});

interface AiGuardrails {
  reception_only?: boolean;
  no_price_promises?: boolean;
  no_unconfirmed_schedule?: boolean;
  no_negotiation?: boolean;
  no_clinical_claims?: boolean;
  disclose_ai_identity?: boolean;
  no_internal_leaks?: boolean;
}

interface AiControlSettings {
  reply_personal?: boolean;
  reply_groups?: boolean;
  response_delay_ms?: number;
  split_messages?: boolean;
  max_chunk_chars?: number;
  chunk_delay_ms?: number;
  max_chunks?: number;
  typing_simulation?: boolean;
  guardrails?: AiGuardrails;
}

function normalizeSettings(raw?: AiControlSettings) {
  return {
    reply_personal: raw?.reply_personal !== false,
    reply_groups: Boolean(raw?.reply_groups),
    response_delay_ms: typeof raw?.response_delay_ms === 'number' ? raw.response_delay_ms : 1500,
    split_messages: typeof raw?.split_messages === 'boolean' ? raw.split_messages : true,
    max_chunk_chars: typeof raw?.max_chunk_chars === 'number' ? raw.max_chunk_chars : 400,
    chunk_delay_ms: typeof raw?.chunk_delay_ms === 'number' ? raw.chunk_delay_ms : 1200,
    max_chunks: typeof raw?.max_chunks === 'number' ? raw.max_chunks : 4,
    typing_simulation: typeof raw?.typing_simulation === 'boolean' ? raw.typing_simulation : true,
    guardrails: {
      reception_only: raw?.guardrails?.reception_only !== false,
      no_price_promises: raw?.guardrails?.no_price_promises !== false,
      no_unconfirmed_schedule: raw?.guardrails?.no_unconfirmed_schedule !== false,
      no_negotiation: Boolean(raw?.guardrails?.no_negotiation),
      no_clinical_claims: Boolean(raw?.guardrails?.no_clinical_claims),
      disclose_ai_identity: raw?.guardrails?.disclose_ai_identity !== false,
      no_internal_leaks: raw?.guardrails?.no_internal_leaks !== false,
    },
  };
}

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/settings/ai-control', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query<{ value_json: AiControlSettings }>(
      "SELECT value_json FROM system_settings WHERE key = 'ai_control' LIMIT 1"
    );
    return normalizeSettings(rows[0]?.value_json);
  });

  app.patch('/settings/ai-control', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = aiControlSchema.safeParse(request.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      return reply.code(400).send({
        error: firstIssue ? `Configuração inválida: ${firstIssue}` : 'Configuração inválida.',
        details: parsed.error.flatten(),
      });
    }

    const { rows: currentRows } = await query<{ value_json: AiControlSettings }>(
      "SELECT value_json FROM system_settings WHERE key = 'ai_control' LIMIT 1"
    );

    const current = normalizeSettings(currentRows[0]?.value_json);
    const next = {
      reply_personal: parsed.data.reply_personal ?? current.reply_personal,
      reply_groups: parsed.data.reply_groups ?? current.reply_groups,
      response_delay_ms: parsed.data.response_delay_ms ?? current.response_delay_ms,
      split_messages: parsed.data.split_messages ?? current.split_messages,
      max_chunk_chars: parsed.data.max_chunk_chars ?? current.max_chunk_chars,
      chunk_delay_ms: parsed.data.chunk_delay_ms ?? current.chunk_delay_ms,
      max_chunks: parsed.data.max_chunks ?? current.max_chunks,
      typing_simulation: parsed.data.typing_simulation ?? current.typing_simulation,
      guardrails: {
        ...current.guardrails,
        ...(parsed.data.guardrails ?? {}),
      },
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
