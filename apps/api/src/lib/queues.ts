import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import {
  QUEUE_NAMES,
  tenantRealtimeChannel,
  type AiExecutionJob,
  type InboxEventJob,
  type OutboundMessageJob,
  type RealtimeEvent,
} from '@omnihub/shared';

let redisClient: Redis | null = null;
let inboxQueue: Queue<InboxEventJob> | null = null;
let aiQueue: Queue<AiExecutionJob> | null = null;
let outboundQueue: Queue<OutboundMessageJob> | null = null;

export function getRedisConnection(): Redis {
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
  }
  return redisClient;
}

export function getInboxQueue(): Queue<InboxEventJob> {
  if (!inboxQueue) {
    inboxQueue = new Queue<InboxEventJob>(QUEUE_NAMES.INBOX_EVENTS, {
      connection: getRedisConnection(),
    });
  }
  return inboxQueue;
}

export function getAiQueue(): Queue<AiExecutionJob> {
  if (!aiQueue) {
    aiQueue = new Queue<AiExecutionJob>(QUEUE_NAMES.AI_EXECUTION, {
      connection: getRedisConnection(),
    });
  }
  return aiQueue;
}

export function getOutboundQueue(): Queue<OutboundMessageJob> {
  if (!outboundQueue) {
    outboundQueue = new Queue<OutboundMessageJob>(QUEUE_NAMES.OUTBOUND_MESSAGES, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
  }
  return outboundQueue;
}

export async function publishRealtimeEvent(event: RealtimeEvent): Promise<void> {
  try {
    await getRedisConnection().publish(tenantRealtimeChannel(event.tenantId), JSON.stringify(event));
  } catch {
    // Não derruba a API se o Redis estiver indisponível em ambiente de teste
  }
}
