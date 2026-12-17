import type { FastifyInstance } from 'fastify';
import { query } from '@omnihub/db';

export async function dashboardRoutes(app: FastifyInstance) {
  app.get('/dashboard/summary', { preHandler: [app.authenticate] }, async () => {
    const [countsRes, recentRes, casesRes, msgsRes] = await Promise.all([
      query<{
        ai_active: number;
        human_assigned: number;
        waiting_human: number;
        ai_paused_case: number;
        closed: number;
        total_conversations: number;
      }>(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'ai_active')::int AS ai_active,
          COUNT(*) FILTER (WHERE status = 'human_assigned')::int AS human_assigned,
          COUNT(*) FILTER (WHERE status = 'waiting_human')::int AS waiting_human,
          COUNT(*) FILTER (WHERE status = 'ai_paused_case')::int AS ai_paused_case,
          COUNT(*) FILTER (WHERE status = 'closed')::int AS closed,
          COUNT(*)::int AS total_conversations
        FROM conversations
      `),
      query(`
        SELECT c.id,
               c.channel,
               c.status,
               c.last_message_at,
               ct.name AS contact_name,
               ct.phone AS contact_phone,
               a.name AS agent_name,
               q.name AS queue_name,
               u.name AS assigned_user_name
        FROM conversations c
        JOIN contacts ct ON ct.id = c.contact_id
        LEFT JOIN ai_agents a ON a.id = c.current_agent_id
        LEFT JOIN queues q ON q.id = c.queue_id
        LEFT JOIN users u ON u.id = c.assigned_user_id
        ORDER BY c.last_message_at DESC
        LIMIT 10
      `),
      query<{ open_cases: number }>(`
        SELECT COUNT(*)::int AS open_cases
        FROM ai_cases
        WHERE status IN ('open', 'in_review')
      `),
      query<{ total_messages: number }>(`
        SELECT COUNT(*)::int AS total_messages
        FROM messages
      `),
    ]);

    const counts = countsRes.rows[0] ?? {
      ai_active: 0,
      human_assigned: 0,
      waiting_human: 0,
      ai_paused_case: 0,
      closed: 0,
      total_conversations: 0,
    };

    return {
      counts: {
        ...counts,
        open_cases: casesRes.rows[0]?.open_cases ?? 0,
        total_messages: msgsRes.rows[0]?.total_messages ?? 0,
        active_inbox:
          counts.ai_active +
          counts.human_assigned +
          counts.waiting_human +
          counts.ai_paused_case,
      },
      recentConversations: recentRes.rows,
    };
  });
}
