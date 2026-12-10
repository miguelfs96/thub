import type pg from 'pg';
import type { ChannelType } from '@omnihub/shared';

interface RoutingRuleRow {
  id: string;
  condition_type: 'channel' | 'business_hours' | 'keyword' | 'contact_tag' | 'ai_intent';
  condition_config_json: Record<string, unknown>;
  target_type: 'ai_agent' | 'human_queue';
  target_id: string;
}

export interface RoutingResult {
  agentId: string | null;
  queueId: string | null;
  status: 'ai_active' | 'waiting_human';
}

function isWithinBusinessHours(config: Record<string, unknown>, now: Date): boolean {
  const startHour = Number(config.startHour ?? 8);
  const endHour = Number(config.endHour ?? 18);
  const hour = now.getHours();
  const day = now.getDay(); // 0=Dom, 6=Sab
  const workDays = Array.isArray(config.days) ? config.days : [1, 2, 3, 4, 5];
  return workDays.includes(day) && hour >= startHour && hour < endHour;
}

export async function resolveInitialRoute(
  client: pg.PoolClient,
  input: { channel: ChannelType; content: string; contactTags: string[] }
): Promise<RoutingResult> {
  const { rows: rules } = await client.query<RoutingRuleRow>(
    `SELECT id, condition_type, condition_config_json, target_type, target_id
     FROM routing_rules
     WHERE is_active = TRUE
     ORDER BY priority ASC, created_at ASC`
  );

  const lowerContent = input.content.toLowerCase();
  const now = new Date();

  for (const rule of rules) {
    const cfg = rule.condition_config_json ?? {};
    let matched = false;

    if (rule.condition_type === 'channel') {
      matched = cfg.channel === input.channel;
    } else if (rule.condition_type === 'keyword') {
      const keywords = Array.isArray(cfg.keywords) ? cfg.keywords : [];
      matched = keywords.some((kw) => typeof kw === 'string' && lowerContent.includes(kw.toLowerCase()));
    } else if (rule.condition_type === 'contact_tag') {
      const tag = typeof cfg.tag === 'string' ? cfg.tag : '';
      matched = Boolean(tag && input.contactTags.includes(tag));
    } else if (rule.condition_type === 'business_hours') {
      const expected = cfg.inBusinessHours !== false;
      matched = isWithinBusinessHours(cfg, now) === expected;
    }

    if (matched) {
      if (rule.target_type === 'ai_agent') {
        return { agentId: rule.target_id, queueId: null, status: 'ai_active' };
      }
      return { agentId: null, queueId: rule.target_id, status: 'waiting_human' };
    }
  }

  // Fallback para o agente padrão
  const { rows: defaultAgents } = await client.query<{ id: string }>(
    'SELECT id FROM ai_agents WHERE is_default = TRUE AND is_active = TRUE LIMIT 1'
  );

  if (defaultAgents[0]) {
    return { agentId: defaultAgents[0].id, queueId: null, status: 'ai_active' };
  }

  return { agentId: null, queueId: null, status: 'waiting_human' };
}
