import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { query, withTenantJob } from '@omnihub/db';
import {
  QUEUE_NAMES,
  type ChannelType,
  type FollowupJob,
  type OutboundMessageJob,
} from '@omnihub/shared';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

const followupQueue = new Queue<FollowupJob>(QUEUE_NAMES.FOLLOWUP_JOBS, { connection });
const outboundQueue = new Queue<OutboundMessageJob>(QUEUE_NAMES.OUTBOUND_MESSAGES, { connection });

interface FollowupStep {
  delay_minutes: number;
  mode: 'ai_generated' | 'fixed_text' | 'whatsapp_template';
  content?: string;
  template_name?: string;
}

function isBusinessHours(now: Date, timezone: string): boolean {
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, weekday: 'short', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map((part) => [part.type, part.value]));
  } catch { return false; }
  const day = parts.weekday;
  const hour = Number(parts.hour);
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(day) && hour >= 8 && hour < 18;
}

const worker = new Worker<FollowupJob>(
  QUEUE_NAMES.FOLLOWUP_JOBS,
  async (job) => withTenantJob(job.data.tenantId, async () => {
    const { tenantId, executionId, conversationId, ruleId, stepIndex } = job.data;

    // 1. Validar execução e conversa
    const { rows: execRows } = await query<{
      status: string;
    }>('SELECT status FROM followup_executions WHERE id = $1', [executionId]);
    if (execRows[0]?.status !== 'scheduled') return;

    const { rows: convRows } = await query<{
      status: string;
      channel: ChannelType;
      external_id: string;
      last_customer_message_at: string | null;
      current_agent_id: string | null;
    }>(
      `SELECT c.status, c.channel, ct.external_id, c.last_customer_message_at, c.current_agent_id
       FROM conversations c
       JOIN contacts ct ON ct.id = c.contact_id
       WHERE c.id = $1`,
      [conversationId]
    );
    const conv = convRows[0];
    if (!conv || conv.status !== 'ai_active') {
      await query(
        "UPDATE followup_executions SET status = 'cancelled', updated_at = NOW() WHERE id = $1",
        [executionId]
      );
      return;
    }

    // 2. Carregar regra e passo atual
    const { rows: ruleRows } = await query<{
      steps_json: FollowupStep[];
      respect_business_hours: boolean;
      is_active: boolean;
      timezone: string;
    }>('SELECT steps_json, respect_business_hours, is_active, timezone FROM followup_rules WHERE id = $1', [ruleId]);
    const rule = ruleRows[0];
    if (!rule || !rule.is_active) {
      await query("UPDATE followup_executions SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND status = 'scheduled'", [executionId]);
      return;
    }

    const step = rule.steps_json[stepIndex];
    if (!step) {
      await query(
        "UPDATE followup_executions SET status = 'completed', updated_at = NOW() WHERE id = $1",
        [executionId]
      );
      return;
    }

    // 3. Se fora do horário comercial permitido, reagenda para 30 min depois
    if (rule.respect_business_hours && !isBusinessHours(new Date(), rule.timezone)) {
      await followupQueue.add(
        'followup-reschedule',
        { tenantId, executionId, conversationId, ruleId, stepIndex },
        { delay: 30 * 60 * 1000 }
      );
      return;
    }

    // 4. Validar janela de 24h da Meta
    const lastCustomerAt = conv.last_customer_message_at
      ? new Date(conv.last_customer_message_at).getTime()
      : 0;
    const within24h = Date.now() - lastCustomerAt < 24 * 60 * 60 * 1000;

    if (step.mode === 'ai_generated') {
      await query("UPDATE followup_executions SET status = 'needs_review', updated_at = NOW() WHERE id = $1", [executionId]);
      return;
    }
    if (!within24h && step.mode !== 'whatsapp_template') {
      await query("UPDATE followup_executions SET status = 'needs_review', updated_at = NOW() WHERE id = $1", [executionId]);
      return;
    }
    if (step.mode === 'whatsapp_template') {
      await query("UPDATE followup_executions SET status = 'needs_review', updated_at = NOW() WHERE id = $1", [executionId]);
      return;
    }
    const content = step.content?.trim() ?? '';
    if (step.mode === 'fixed_text' && !content) {
      await query("UPDATE followup_executions SET status = 'needs_review', updated_at = NOW() WHERE id = $1", [executionId]);
      return;
    }

    const { rows: saved } = await query<{ id: string }>(
      `INSERT INTO messages (conversation_id, sender_type, sender_agent_id, content, metadata_json)
       VALUES ($1, 'ai', $2, $3, '{"source":"followup"}'::jsonb)
       RETURNING id`,
      [conversationId, conv.current_agent_id, content]
    );

    await outboundQueue.add('followup-outbound', {
      tenantId,
      messageId: saved[0].id,
      conversationId,
      channel: conv.channel,
      recipientExternalId: conv.external_id,
      content,
    });

    // 5. Agendar próximo passo ou concluir
    const nextStep = rule.steps_json[stepIndex + 1];
    if (nextStep) {
      const delayMs = nextStep.delay_minutes * 60 * 1000;
      const nextJob = await followupQueue.add(
        'followup-next',
        { tenantId, executionId, conversationId, ruleId, stepIndex: stepIndex + 1 },
        { delay: delayMs }
      );

      await query(
        `UPDATE followup_executions
         SET current_step = $1,
             next_run_at = NOW() + ($2 || ' minutes')::interval,
             job_id = $3,
             updated_at = NOW()
         WHERE id = $4`,
        [stepIndex + 2, String(nextStep.delay_minutes), nextJob.id ?? null, executionId]
      );
    } else {
      await query(
        "UPDATE followup_executions SET status = 'completed', updated_at = NOW() WHERE id = $1",
        [executionId]
      );
    }
  }),
  { connection, concurrency: 5 }
);

worker.on('failed', (job, err) => {
  console.error(`[worker-followup] Job ${job?.id} falhou:`, err);
});

console.log(`[worker-followup] Escutando fila ${QUEUE_NAMES.FOLLOWUP_JOBS}...`);
