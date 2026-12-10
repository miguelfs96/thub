import { tool, type CoreTool } from 'ai';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { query, withTransaction } from '@omnihub/db';
import {
  REALTIME_CHANNEL,
  type ChannelType,
  type OutboundMessageJob,
} from '@omnihub/shared';

export interface ToolRuntimeContext {
  conversationId: string;
  agentId: string;
  fallbackQueueId: string | null;
  pauseTransitionMessage: string | null;
  channel: ChannelType;
  recipientExternalId: string;
  outboundQueue: Queue<OutboundMessageJob>;
  publisher: Redis;
  onCaseOpened: () => void;
}

interface DbToolRow {
  id: string;
  name: string;
  description: string;
  tool_type: 'builtin' | 'http_webhook' | 'mcp';
  config_json: {
    url?: string;
    method?: string;
    headers?: Record<string, string>;
  };
}

export async function buildAgentTools(
  ctx: ToolRuntimeContext
): Promise<Record<string, CoreTool>> {
  const { rows: dbTools } = await query<DbToolRow>(
    `SELECT t.id, t.name, t.description, t.tool_type, t.config_json
     FROM ai_tools t
     JOIN ai_agent_tools at ON at.tool_id = t.id
     WHERE at.agent_id = $1 AND t.is_active = TRUE`,
    [ctx.agentId]
  );

  const tools: Record<string, CoreTool> = {};

  // Tool nativa obrigatória: pause_and_open_case
  tools.pause_and_open_case = tool({
    description:
      'Pausa imediatamente a atuação da IA nesta conversa e abre um caso para o atendente humano quando não houver informação confiável na base ou houver exceção de negócio.',
    parameters: z.object({
      reason: z.enum([
        'no_knowledge',
        'cannot_complete_task',
        'tool_error',
        'user_requested_human',
      ]),
      context_summary: z.string().describe('Resumo objetivo do contexto até aqui'),
      agent_question: z.string().describe('Dúvida específica da IA para o atendente'),
      suggested_reply: z.string().optional().describe('Sugestão opcional de resposta'),
    }),
    execute: async ({ reason, context_summary, agent_question, suggested_reply }) => {
      ctx.onCaseOpened();

      const createdCase = await withTransaction(async (client) => {
        await client.query(
          `UPDATE conversations
           SET status = 'ai_paused_case',
               ai_summary = $1,
               updated_at = NOW()
           WHERE id = $2`,
          [context_summary, ctx.conversationId]
        );

        const { rows } = await client.query<{ id: string }>(
          `INSERT INTO ai_cases (
            conversation_id, agent_id, queue_id, reason,
            context_summary, agent_question, suggested_reply, status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'open')
          RETURNING id`,
          [
            ctx.conversationId,
            ctx.agentId,
            ctx.fallbackQueueId,
            reason,
            context_summary,
            agent_question,
            suggested_reply ?? null,
          ]
        );

        let transitionMsgId: string | null = null;
        if (ctx.pauseTransitionMessage) {
          const msgRes = await client.query<{ id: string }>(
            `INSERT INTO messages (conversation_id, sender_type, sender_agent_id, content)
             VALUES ($1, 'ai', $2, $3)
             RETURNING id`,
            [ctx.conversationId, ctx.agentId, ctx.pauseTransitionMessage]
          );
          transitionMsgId = msgRes.rows[0].id;
        }

        return { caseId: rows[0].id, transitionMsgId };
      });

      if (createdCase.transitionMsgId && ctx.pauseTransitionMessage) {
        await ctx.outboundQueue.add('pause-transition', {
          messageId: createdCase.transitionMsgId,
          conversationId: ctx.conversationId,
          channel: ctx.channel,
          recipientExternalId: ctx.recipientExternalId,
          content: ctx.pauseTransitionMessage,
        });
      }

      await ctx.publisher.publish(
        REALTIME_CHANNEL,
        JSON.stringify({
          type: 'ai_case.created',
          conversationId: ctx.conversationId,
          payload: { caseId: createdCase.caseId, reason, agent_question },
          timestamp: new Date().toISOString(),
        })
      );

      return { ok: true, caseId: createdCase.caseId, status: 'ai_paused_case' };
    },
  });

  // Tools adicionais vinculadas ao agente
  for (const t of dbTools) {
    if (t.name === 'pause_and_open_case') continue;

    if (t.name === 'transfer_to_human_queue') {
      tools.transfer_to_human_queue = tool({
        description: t.description,
        parameters: z.object({
          queue_name: z.string(),
          note: z.string().optional(),
        }),
        execute: async ({ queue_name }) => {
          const { rows } = await query<{ id: string }>(
            'SELECT id FROM queues WHERE LOWER(name) = LOWER($1) LIMIT 1',
            [queue_name]
          );
          const queueId = rows[0]?.id ?? ctx.fallbackQueueId;
          await query(
            `UPDATE conversations
             SET status = 'waiting_human',
                 queue_id = $1,
                 updated_at = NOW()
             WHERE id = $2`,
            [queueId, ctx.conversationId]
          );
          return { ok: true, status: 'waiting_human', queueId };
        },
      });
    } else if (t.name === 'close_conversation') {
      tools.close_conversation = tool({
        description: t.description,
        parameters: z.object({ summary: z.string().optional() }),
        execute: async ({ summary }) => {
          await query(
            `UPDATE conversations
             SET status = 'closed',
                 ai_summary = COALESCE($1, ai_summary),
                 updated_at = NOW()
             WHERE id = $2`,
            [summary ?? null, ctx.conversationId]
          );
          return { ok: true, status: 'closed' };
        },
      });
    } else if (t.tool_type === 'http_webhook' && t.config_json.url) {
      tools[t.name] = tool({
        description: t.description,
        parameters: z.object({
          payload: z.record(z.unknown()).default({}),
        }),
        execute: async ({ payload }) => {
          const method = (t.config_json.method ?? 'POST').toUpperCase();
          const res = await fetch(t.config_json.url!, {
            method,
            headers: {
              'Content-Type': 'application/json',
              ...(t.config_json.headers ?? {}),
            },
            body: method === 'GET' ? undefined : JSON.stringify(payload),
            signal: AbortSignal.timeout(10_000),
          });
          const bodyText = await res.text();
          return { ok: res.ok, status: res.status, body: bodyText.slice(0, 2000) };
        },
      });
    }
  }

  return tools;
}
