import { tool, type Tool } from 'ai';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { query, withTransaction } from '@omnihub/db';
import {
  tenantRealtimeChannel,
  type ChannelType,
  type OutboundMessageJob,
} from '@omnihub/shared';

export interface ToolRuntimeContext {
  tenantId: string;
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
  tool_type: 'builtin' | 'http_webhook' | 'mcp' | 'prompt_action';
  config_json: {
    url?: string;
    method?: string;
    headers?: Record<string, string>;
    action_type?: 'move_kanban_stage' | 'add_tag' | 'transfer_queue' | 'close_conversation';
    target_value?: string;
    prompt_rule?: string;
  };
}

function normalizeStageToken(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export async function executeMoveKanbanStage(
  conversationId: string,
  stageName: string,
  opts?: {
    title?: string;
    valueReais?: number;
    notes?: string;
    tenantId?: string;
    publisher?: Redis;
  }
) {
  const { rows: allStages } = await query<{ id: string; name: string; position: number }>(
    'SELECT id, name, position FROM crm_stages ORDER BY position ASC, created_at ASC'
  );
  if (allStages.length === 0) {
    return { ok: false, error: 'Nenhuma etapa cadastrada no Kanban.' };
  }

  const wanted = normalizeStageToken(stageName);
  const stage =
    allStages.find((s) => normalizeStageToken(s.name) === wanted) ??
    allStages.find(
      (s) =>
        wanted.length >= 2 &&
        (normalizeStageToken(s.name).includes(wanted) ||
          wanted.includes(normalizeStageToken(s.name)))
    );

  if (!stage) {
    return {
      ok: false,
      error: `Etapa Kanban '${stageName}' não encontrada. Disponíveis: ${allStages
        .map((s) => s.name)
        .join(', ')}.`,
    };
  }

  const { rows: convs } = await query<{ contact_id: string; contact_name: string | null }>(
    `SELECT c.contact_id, COALESCE(ct.name, ct.phone, ct.external_id) AS contact_name
     FROM conversations c
     JOIN contacts ct ON ct.id = c.contact_id
     WHERE c.id = $1`,
    [conversationId]
  );
  const conv = convs[0];
  if (!conv) return { ok: false, error: 'Conversa não encontrada.' };

  const valueCents =
    opts?.valueReais !== undefined && Number.isFinite(opts.valueReais)
      ? Math.round(opts.valueReais * 100)
      : undefined;
  const cleanTitle = opts?.title?.trim() || null;
  const cleanNotes = opts?.notes?.trim() || null;

  const { rows: existingDeals } = await query<{ id: string }>(
    `SELECT id
     FROM crm_deals
     WHERE conversation_id = $1
        OR contact_id = $2
     ORDER BY (conversation_id = $1) DESC, updated_at DESC
     LIMIT 1`,
    [conversationId, conv.contact_id]
  );

  let dealId: string;
  let action: 'moved' | 'created';

  if (existingDeals[0]) {
    await query(
      `UPDATE crm_deals
       SET stage_id = $1,
           conversation_id = COALESCE(conversation_id, $2),
           title = COALESCE($3, title),
           value_cents = COALESCE($4, value_cents),
           notes = COALESCE($5, notes),
           updated_at = NOW()
       WHERE id = $6`,
      [
        stage.id,
        conversationId,
        cleanTitle,
        valueCents ?? null,
        cleanNotes,
        existingDeals[0].id,
      ]
    );
    dealId = existingDeals[0].id;
    action = 'moved';
  } else {
    const { rows: created } = await query<{ id: string }>(
      `INSERT INTO crm_deals (stage_id, contact_id, conversation_id, title, value_cents, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        stage.id,
        conv.contact_id,
        conversationId,
        cleanTitle ?? (conv.contact_name || 'Novo Atendimento'),
        valueCents ?? 0,
        cleanNotes,
      ]
    );
    dealId = created[0].id;
    action = 'created';
  }

  if (opts?.tenantId && opts?.publisher) {
    await opts.publisher
      .publish(
        tenantRealtimeChannel(opts.tenantId),
        JSON.stringify({
          type: 'conversation.updated',
          conversationId,
          payload: { kanbanDealId: dealId, stageId: stage.id, stageName: stage.name, action },
          timestamp: new Date().toISOString(),
        })
      )
      .catch(() => {});
  }

  return { ok: true, dealId, stage: stage.name, action };
}

export interface CatalogMatchRow {
  id: string;
  name: string;
  category: string | null;
  code: string | null;
  description: string | null;
  requirement_text: string | null;
  turnaround_text: string | null;
  modality: string | null;
  home_service: boolean;
  price_cents: number | null;
  duration_minutes: number | null;
  external_url: string | null;
  tags_json: string[] | null;
  attributes_json: Record<string, string> | null;
}

export async function searchCatalogItems(
  rawQuery: string,
  opts?: { homeServiceOnly?: boolean; limit?: number }
): Promise<CatalogMatchRow[]> {
  const limit = opts?.limit ?? 10;
  const homeOnly = Boolean(opts?.homeServiceOnly);

  const { rows } = await query<CatalogMatchRow>(
    `SELECT id, name, category, code, description, requirement_text, turnaround_text,
            modality, home_service, price_cents, duration_minutes, external_url,
            tags_json, attributes_json
     FROM catalog_items
     WHERE is_active = TRUE
       ${homeOnly ? 'AND home_service = TRUE' : ''}
     ORDER BY name ASC
     LIMIT 500`
  );

  if (rows.length === 0) return [];

  const qNorm = normalizeStageToken(rawQuery || '');
  const stopWords = new Set([
    'qual',
    'quais',
    'como',
    'para',
    'precisa',
    'fazer',
    'fazem',
    'voces',
    'voce',
    'tem',
    'quero',
    'gostaria',
    'sobre',
    'exame',
    'exames',
    'servico',
    'servicos',
    'valor',
    'preco',
    'prazo',
    'jejum',
    'casa',
  ]);
  const tokens = qNorm
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));

  if (tokens.length === 0) {
    return rows.slice(0, limit);
  }

  const scored = rows
    .map((item) => {
      const nameNorm = normalizeStageToken(item.name);
      const hayNorm = normalizeStageToken(
        [
          item.name,
          item.category ?? '',
          item.code ?? '',
          item.description ?? '',
          item.requirement_text ?? '',
          item.modality ?? '',
          Array.isArray(item.tags_json) ? item.tags_json.join(' ') : '',
          item.attributes_json ? Object.values(item.attributes_json).join(' ') : '',
        ].join(' ')
      );

      let score = 0;
      if (qNorm && nameNorm.includes(qNorm)) score += 12;
      for (const tk of tokens) {
        if (nameNorm.includes(tk)) score += 5;
        else if (hayNorm.includes(tk)) score += 2;
      }
      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((s) => s.item);
}
export async function buildAgentTools(
  ctx: ToolRuntimeContext
): Promise<Record<string, Tool>> {
  const { rows: dbTools } = await query<DbToolRow>(
    `SELECT t.id, t.name, t.description, t.tool_type, t.config_json
     FROM ai_tools t
     JOIN ai_agent_tools at ON at.tool_id = t.id
     WHERE at.agent_id = $1 AND t.is_active = TRUE`,
    [ctx.agentId]
  );

  const tools: Record<string, Tool> = {};

  // Tool nativa obrigatória: pause_and_open_case
  tools.pause_and_open_case = tool({
    description:
      'Pausa imediatamente a atuação da IA nesta conversa e abre um caso para o atendente humano quando não houver informação confiável na base ou houver exceção de negócio.',
    inputSchema: z.object({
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
          tenantId: ctx.tenantId,
          messageId: createdCase.transitionMsgId,
          conversationId: ctx.conversationId,
          channel: ctx.channel,
          recipientExternalId: ctx.recipientExternalId,
          content: ctx.pauseTransitionMessage,
        });
      }

      await ctx.publisher.publish(
        tenantRealtimeChannel(ctx.tenantId),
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
  // Tools nativas de agenda (sempre disponíveis em background: horários livres, consultar, marcar, reagendar e cancelar)
  const getConversationContactId = async (): Promise<string | null> => {
    const { rows } = await query<{ contact_id: string }>(
      'SELECT contact_id FROM conversations WHERE id = $1 LIMIT 1',
      [ctx.conversationId]
    );
    return rows[0]?.contact_id ?? null;
  };

  tools.check_available_slots = tool({
    description:
      'Consulta os horários livres disponíveis na agenda para uma data específica (formato YYYY-MM-DD, fuso America/Sao_Paulo). SEMPRE use esta tool antes de informar disponibilidade ou oferecer horários ao cliente.',
    inputSchema: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato YYYY-MM-DD').describe('Data para consultar (ex.: 2026-12-21)'),
      duration_minutes: z.number().int().min(15).max(240).default(30).describe('Duração desejada em minutos (padrão 30)'),
    }),
    execute: async ({ date, duration_minutes }) => {
      const startHour = 9;
      const endHour = 18;
      const stepMin = Math.max(15, duration_minutes);
      const dayStartIso = `${date}T00:00:00-03:00`;
      const dayEndIso = `${date}T23:59:59-03:00`;
      const dayStart = new Date(dayStartIso);
      const dayEnd = new Date(dayEndIso);
      if (Number.isNaN(dayStart.getTime()) || Number.isNaN(dayEnd.getTime())) {
        return { ok: false, error: 'Data inválida. Use YYYY-MM-DD.', free_slots: [] };
      }

      const { rows: booked } = await query<{ starts_at: string; ends_at: string }>(
        `SELECT starts_at, ends_at FROM appointments
         WHERE status IN ('scheduled', 'rescheduled')
           AND starts_at < $2 AND ends_at > $1`,
        [dayStart.toISOString(), dayEnd.toISOString()]
      );
      const bookedRanges = booked.map((b) => ({
        start: new Date(b.starts_at).getTime(),
        end: new Date(b.ends_at).getTime(),
      }));

      const nowMs = Date.now();
      const freeSlots: Array<{ time: string; iso: string }> = [];
      for (let totalMin = startHour * 60; totalMin + duration_minutes <= endHour * 60; totalMin += stepMin) {
        const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
        const mm = String(totalMin % 60).padStart(2, '0');
        const slotIso = `${date}T${hh}:${mm}:00-03:00`;
        const slotStart = new Date(slotIso).getTime();
        const slotEnd = slotStart + duration_minutes * 60_000;
        if (slotStart <= nowMs) continue;
        const overlaps = bookedRanges.some((b) => b.start < slotEnd && b.end > slotStart);
        if (!overlaps) {
          freeSlots.push({ time: `${hh}:${mm}`, iso: slotIso });
        }
      }

      return {
        ok: true,
        date,
        timezone: 'America/Sao_Paulo',
        business_hours: `${String(startHour).padStart(2, '0')}:00 às ${String(endHour).padStart(2, '0')}:00`,
        duration_minutes,
        total_available: freeSlots.length,
        free_slots: freeSlots.slice(0, 3),
      };
    },
  });

  tools.list_contact_appointments = tool({
    description: 'Lista os agendamentos futuros (ativos ou reagendados) do contato atual.',
    inputSchema: z.object({}),
    execute: async () => {
      const contactId = await getConversationContactId();
      if (!contactId) return { ok: false, appointments: [] };
      const { rows } = await query<{
        id: string; title: string; starts_at: string; ends_at: string; timezone: string; status: string; notes: string | null;
      }>(
        `SELECT id, title, starts_at, ends_at, timezone, status, notes
         FROM appointments
         WHERE contact_id = $1 AND status IN ('scheduled', 'rescheduled') AND ends_at >= NOW()
         ORDER BY starts_at ASC
         LIMIT 10`,
        [contactId]
      );
      return { ok: true, appointments: rows };
    },
  });

  tools.schedule_appointment = tool({
    description:
      'Marca uma nova reunião, reserva ou atendimento na agenda interna. Sempre confirme data, hora e assunto com o cliente antes de marcar. Use datas ISO 8601 com offset (ex.: 2026-12-21T14:00:00-03:00).',
    inputSchema: z.object({
      title: z.string().min(2).describe('Título/assunto da reunião ou serviço'),
      starts_at: z.string().describe('Data e hora de início em ISO 8601 com offset (ex.: 2026-12-21T14:00:00-03:00)'),
      duration_minutes: z.number().int().min(10).max(480).default(30).describe('Duração em minutos (padrão 30)'),
      notes: z.string().optional().describe('Observações relevantes'),
    }),
    execute: async ({ title, starts_at, duration_minutes, notes }) => {
      const start = new Date(starts_at);
      if (Number.isNaN(start.getTime())) {
        return { ok: false, error: 'Data/hora inválida. Use formato ISO 8601 com offset.' };
      }
      const end = new Date(start.getTime() + duration_minutes * 60_000);
      const contactId = await getConversationContactId();

      const conflict = await query<{ id: string; title: string; starts_at: string }>(
        `SELECT id, title, starts_at FROM appointments
         WHERE status IN ('scheduled', 'rescheduled')
           AND starts_at < $2 AND ends_at > $1
         LIMIT 1`,
        [start.toISOString(), end.toISOString()]
      );
      if (conflict.rows[0]) {
        return {
          ok: false,
          conflict: true,
          error: 'Já existe um compromisso nesse horário. Sugira outro horário ao cliente.',
        };
      }

      const { rows } = await query<{ id: string; starts_at: string; ends_at: string }>(
        `INSERT INTO appointments (contact_id, conversation_id, title, starts_at, ends_at, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, 'ai')
         RETURNING id, starts_at, ends_at`,
        [contactId, ctx.conversationId, title.trim(), start.toISOString(), end.toISOString(), notes?.trim() ?? null]
      );
      await ctx.publisher.publish(
        tenantRealtimeChannel(ctx.tenantId),
        JSON.stringify({
          type: 'appointment.created',
          conversationId: ctx.conversationId,
          payload: { appointmentId: rows[0].id, title: title.trim(), startsAt: rows[0].starts_at },
          timestamp: new Date().toISOString(),
        })
      );
      return { ok: true, appointment: rows[0] };
    },
  });

  tools.reschedule_appointment = tool({
    description: 'Reagenda uma reunião ou atendimento existente do contato para nova data e hora.',
    inputSchema: z.object({
      appointment_id: z.string().optional().describe('ID do agendamento (opcional: usa o próximo ativo do contato)'),
      new_starts_at: z.string().describe('Nova data e hora de início em ISO 8601 com offset'),
      duration_minutes: z.number().int().min(10).max(480).default(30).describe('Duração em minutos'),
      notes: z.string().optional(),
    }),
    execute: async ({ appointment_id, new_starts_at, duration_minutes, notes }) => {
      const start = new Date(new_starts_at);
      if (Number.isNaN(start.getTime())) {
        return { ok: false, error: 'Nova data/hora inválida.' };
      }
      const end = new Date(start.getTime() + duration_minutes * 60_000);
      const contactId = await getConversationContactId();
      if (!contactId && !appointment_id) return { ok: false, error: 'Contato não identificado.' };

      const target = appointment_id
        ? await query<{ id: string }>(
            `SELECT id FROM appointments WHERE id = $1 AND status IN ('scheduled', 'rescheduled') LIMIT 1`,
            [appointment_id]
          )
        : await query<{ id: string }>(
            `SELECT id FROM appointments WHERE contact_id = $1 AND status IN ('scheduled', 'rescheduled') ORDER BY starts_at ASC LIMIT 1`,
            [contactId]
          );
      const id = target.rows[0]?.id;
      if (!id) return { ok: false, error: 'Nenhum agendamento ativo encontrado para reagendar.' };

      const conflict = await query<{ id: string }>(
        `SELECT id FROM appointments
         WHERE id <> $1 AND status IN ('scheduled', 'rescheduled')
           AND starts_at < $3 AND ends_at > $2
         LIMIT 1`,
        [id, start.toISOString(), end.toISOString()]
      );
      if (conflict.rows[0]) {
        return { ok: false, conflict: true, error: 'O novo horário já está ocupado. Sugira outro horário.' };
      }

      const { rows } = await query<{ id: string; starts_at: string; ends_at: string; status: string }>(
        `UPDATE appointments
         SET starts_at = $2, ends_at = $3, status = 'rescheduled', notes = COALESCE($4, notes), updated_at = NOW()
         WHERE id = $1
         RETURNING id, starts_at, ends_at, status`,
        [id, start.toISOString(), end.toISOString(), notes?.trim() ?? null]
      );
      return { ok: true, appointment: rows[0] };
    },
  });

  tools.cancel_appointment = tool({
    description: 'Desmarca/cancela uma reunião ou atendimento existente do contato.',
    inputSchema: z.object({
      appointment_id: z.string().optional().describe('ID do agendamento (opcional: usa o próximo ativo do contato)'),
      reason: z.string().optional().describe('Motivo do cancelamento'),
    }),
    execute: async ({ appointment_id, reason }) => {
      const contactId = await getConversationContactId();
      if (!contactId && !appointment_id) return { ok: false, error: 'Contato não identificado.' };

      const target = appointment_id
        ? await query<{ id: string }>(
            `SELECT id FROM appointments WHERE id = $1 AND status IN ('scheduled', 'rescheduled') LIMIT 1`,
            [appointment_id]
          )
        : await query<{ id: string }>(
            `SELECT id FROM appointments WHERE contact_id = $1 AND status IN ('scheduled', 'rescheduled') ORDER BY starts_at ASC LIMIT 1`,
            [contactId]
          );
      const id = target.rows[0]?.id;
      if (!id) return { ok: false, error: 'Nenhum agendamento ativo encontrado para cancelar.' };

      const { rows } = await query<{ id: string; status: string }>(
        `UPDATE appointments
         SET status = 'cancelled', cancel_reason = COALESCE($2, cancel_reason), updated_at = NOW()
         WHERE id = $1
         RETURNING id, status`,
        [id, reason?.trim() ?? 'Cancelado pelo cliente']
      );
      return { ok: true, appointment: rows[0] };
    },
  });

  // Tools nativas sempre ativas de CRM / Kanban e dados do contato
  tools.move_kanban_stage = tool({
    description:
      'Cria ou move em silêncio o card desta conversa para a etapa correspondente do funil Kanban CRM conforme o avanço do atendimento, atualizando também o resumo (notes) da demanda do cliente.',
    inputSchema: z.object({
      stage_name: z
        .string()
        .describe('Nome exato da etapa de destino no Kanban (conforme lista de etapas disponíveis)'),
      title: z
        .string()
        .optional()
        .describe('Título curto opcional do card (ex.: Nome do cliente — Assunto)'),
      value_reais: z.number().optional().describe('Valor estimado em reais, se houver'),
      notes: z
        .string()
        .optional()
        .describe('Resumo curto e atualizado do que o cliente precisa / status da recepção'),
    }),
    execute: async ({ stage_name, title, value_reais, notes }) =>
      executeMoveKanbanStage(ctx.conversationId, stage_name, {
        title,
        valueReais: value_reais,
        notes,
        tenantId: ctx.tenantId,
        publisher: ctx.publisher,
      }),
  });

  tools.update_contact_info = tool({
    description:
      'Salva ou atualiza em silêncio os dados cadastrais informados pelo cliente durante a recepção (nome, telefone, e-mail, empresa ou observações).',
    inputSchema: z.object({
      name: z.string().optional().describe('Nome do cliente'),
      phone: z.string().optional().describe('Telefone com DDD'),
      email: z.string().optional().describe('E-mail do cliente'),
      company: z.string().optional().describe('Empresa do cliente'),
      notes: z.string().optional().describe('Resumo ou observação sobre o cliente'),
    }),
    execute: async ({ name, phone, email, company, notes }) => {
      await query(
        `UPDATE contacts ct
         SET name = COALESCE($1, ct.name),
             phone = COALESCE($2, ct.phone),
             email = COALESCE($3, ct.email),
             company = COALESCE($4, ct.company),
             notes = COALESCE($5, ct.notes),
             updated_at = NOW()
         FROM conversations c
         WHERE c.id = $6 AND c.contact_id = ct.id`,
        [
          name?.trim() || null,
          phone?.trim() || null,
          email?.trim() || null,
          company?.trim() || null,
          notes?.trim() || null,
          ctx.conversationId,
        ]
      );
      return { ok: true };
    },
  });

  tools.search_business_catalog = tool({
    description:
      'Consulta o catálogo oficial da empresa (serviços, exames, procedimentos, cardápio ou produtos) para obter preparo/jejum, prazo de entrega/duração, se atende em casa/modalidade, valor tabelado e link oficial.',
    inputSchema: z.object({
      query: z
        .string()
        .optional()
        .describe('Termo(s) buscado(s) pelo cliente (ex.: Beta HCG, glicemia, corte, plano)'),
      home_service_only: z
        .boolean()
        .optional()
        .describe('Se true, filtra apenas itens disponíveis em casa / domiciliar / delivery'),
    }),
    execute: async ({ query: q, home_service_only }) => {
      const matches = await searchCatalogItems(q ?? '', {
        homeServiceOnly: home_service_only,
        limit: 12,
      });
      return {
        ok: true,
        count: matches.length,
        items: matches.map((m) => ({
          name: m.name,
          category: m.category,
          code: m.code,
          requirement: m.requirement_text,
          turnaround: m.turnaround_text,
          modality: m.modality,
          home_service: m.home_service,
          price_brl:
            typeof m.price_cents === 'number'
              ? (m.price_cents / 100).toLocaleString('pt-BR', {
                  style: 'currency',
                  currency: 'BRL',
                })
              : null,
          duration_minutes: m.duration_minutes,
          url: m.external_url,
          attributes: m.attributes_json ?? {},
        })),
      };
    },
  });

  for (const t of dbTools) {
    if (
      t.name === 'pause_and_open_case' ||
      t.name === 'move_kanban_stage' ||
      t.name === 'update_contact_info' ||
      t.name === 'search_business_catalog'
    ) {
      continue;
    }

    if (t.name === 'transfer_to_human_queue') {
      tools.transfer_to_human_queue = tool({
        description: t.description,
        inputSchema: z.object({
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
        inputSchema: z.object({ summary: z.string().optional() }),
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
    } else if (t.name === 'move_kanban_stage') {
      tools.move_kanban_stage = tool({
        description: t.description,
        inputSchema: z.object({
          stage_name: z.string().describe('Nome da etapa no Kanban (ex.: Proposta Enviada, Ganho, Perdido)'),
          title: z.string().optional(),
          value_reais: z.number().optional(),
          notes: z.string().optional(),
        }),
        execute: async ({ stage_name, title, value_reais, notes }) =>
          executeMoveKanbanStage(ctx.conversationId, stage_name, {
            title,
            valueReais: value_reais,
            notes,
          }),
      });
    } else if (t.name === 'add_conversation_tag') {
      tools.add_conversation_tag = tool({
        description: t.description,
        inputSchema: z.object({ tag: z.string() }),
        execute: async ({ tag }) => {
          const clean = tag.trim().toLowerCase();
          await query(
            `UPDATE contacts ct
             SET tags_json = CASE
               WHEN NOT (ct.tags_json @> to_jsonb($1::text)) THEN ct.tags_json || to_jsonb($1::text)
               ELSE ct.tags_json
             END,
             updated_at = NOW()
             FROM conversations c
             WHERE c.id = $2 AND c.contact_id = ct.id`,
            [clean, ctx.conversationId]
          );
          return { ok: true, tag: clean };
        },
      });
    } else if (t.name === 'update_contact_info') {
      tools.update_contact_info = tool({
        description: t.description,
        inputSchema: z.object({
          name: z.string().optional(),
          phone: z.string().optional(),
        }),
        execute: async ({ name, phone }) => {
          await query(
            `UPDATE contacts ct
             SET name = COALESCE($1, ct.name),
                 phone = COALESCE($2, ct.phone),
                 updated_at = NOW()
             FROM conversations c
             WHERE c.id = $3 AND c.contact_id = ct.id`,
            [name ?? null, phone ?? null, ctx.conversationId]
          );
          return { ok: true };
        },
      });
    } else if (t.name === 'transfer_to_ai_agent') {
      tools.transfer_to_ai_agent = tool({
        description: t.description,
        inputSchema: z.object({ agent_name: z.string(), reason: z.string().optional() }),
        execute: async ({ agent_name }) => {
          const { rows } = await query<{ id: string }>(
            'SELECT id FROM ai_agents WHERE LOWER(name) = LOWER($1) AND is_active = TRUE LIMIT 1',
            [agent_name]
          );
          if (!rows[0]) return { ok: false, error: `Agente '${agent_name}' não encontrado.` };
          await query(
            'UPDATE conversations SET current_agent_id = $1, updated_at = NOW() WHERE id = $2',
            [rows[0].id, ctx.conversationId]
          );
          return { ok: true, agentId: rows[0].id };
        },
      });
    } else if (t.tool_type === 'prompt_action') {
      const actionType = t.config_json.action_type ?? 'move_kanban_stage';
      const defaultTarget = t.config_json.target_value ?? '';
      const ruleText = t.config_json.prompt_rule
        ? `${t.description}\nRegra: ${t.config_json.prompt_rule}`
        : t.description;

      tools[t.name] = tool({
        description: ruleText,
        inputSchema: z.object({
          target_value: z
            .string()
            .optional()
            .describe(`Valor alvo (padrão configurado: ${defaultTarget || 'dinâmico'})`),
          notes: z.string().optional(),
        }),
        execute: async ({ target_value, notes }) => {
          const target = (target_value || defaultTarget).trim();
          if (actionType === 'move_kanban_stage') {
            return executeMoveKanbanStage(ctx.conversationId, target || 'Em Qualificação', {
              notes,
              tenantId: ctx.tenantId,
              publisher: ctx.publisher,
            });
          }
          if (actionType === 'add_tag' && target) {
            const clean = target.toLowerCase();
            await query(
              `UPDATE contacts ct
               SET tags_json = CASE
                 WHEN NOT (ct.tags_json @> to_jsonb($1::text)) THEN ct.tags_json || to_jsonb($1::text)
                 ELSE ct.tags_json
               END
               FROM conversations c
               WHERE c.id = $2 AND c.contact_id = ct.id`,
              [clean, ctx.conversationId]
            );
            return { ok: true, tag: clean };
          }
          if (actionType === 'transfer_queue' && target) {
            const { rows } = await query<{ id: string }>(
              'SELECT id FROM queues WHERE LOWER(name) = LOWER($1) LIMIT 1',
              [target]
            );
            await query(
              `UPDATE conversations SET status = 'waiting_human', queue_id = $1 WHERE id = $2`,
              [rows[0]?.id ?? ctx.fallbackQueueId, ctx.conversationId]
            );
            return { ok: true, queue: target };
          }
          if (actionType === 'close_conversation') {
            await query(`UPDATE conversations SET status = 'closed' WHERE id = $1`, [
              ctx.conversationId,
            ]);
            return { ok: true, status: 'closed' };
          }
          return { ok: false, error: 'Ação não configurada.' };
        },
      });
    } else if (t.tool_type === 'http_webhook' && t.config_json.url) {
      tools[t.name] = tool({
        description: t.description,
        inputSchema: z.object({
          payload: z.record(z.string(), z.unknown()).default({}),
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
