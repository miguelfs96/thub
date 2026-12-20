export type ChannelType = 'whatsapp' | 'instagram' | 'messenger';

export type ConversationStatus =
  | 'ai_active'
  | 'ai_paused_case'
  | 'waiting_human'
  | 'human_assigned'
  | 'closed';

export type AiCaseReason =
  | 'no_knowledge'
  | 'cannot_complete_task'
  | 'tool_error'
  | 'user_requested_human';

export type AiCaseStatus =
  | 'open'
  | 'in_review'
  | 'resolved_resumed_ai'
  | 'resolved_human_takeover'
  | 'closed';

export type AiProviderType =
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'groq'
  | 'deepseek'
  | 'mistral'
  | 'openrouter'
  | 'ollama';

export type UserRole = 'ADMIN' | 'AGENT';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  version: string;
}

export const QUEUE_NAMES = {
  INBOX_EVENTS: 'inbox-events',
  AI_EXECUTION: 'ai-execution',
  FOLLOWUP_JOBS: 'followup-jobs',
  OUTBOUND_MESSAGES: 'outbound-messages',
} as const;

export const REALTIME_CHANNEL = 'omnihub:realtime';

export function tenantRealtimeChannel(tenantId: string): string {
  if (!tenantId || !/^[a-zA-Z0-9_-]{1,128}$/.test(tenantId)) throw new Error('tenantId inválido para realtime.');
  return `${REALTIME_CHANNEL}:${tenantId}`;
}

export interface InboxEventJob {
  tenantId: string;
  channel: ChannelType;
  externalContactId: string;
  contactName?: string;
  contactPhone?: string;
  avatarUrl?: string;
  isGroup?: boolean;
  externalMessageId?: string;
  content: string;
  mediaUrl?: string;
  mediaType?: string;
  mediaFilename?: string;
  replyToExternalId?: string;
  replyToContent?: string;
  receivedAt: string;
}

export interface AiExecutionJob {
  tenantId: string;
  conversationId: string;
  agentId: string;
  triggerMessageId?: string;
  humanInstruction?: string;
}

export interface FollowupJob {
  tenantId: string;
  executionId: string;
  conversationId: string;
  ruleId: string;
  stepIndex: number;
}

export interface OutboundMessageJob {
  tenantId: string;
  messageId: string;
  conversationId: string;
  channel: ChannelType;
  recipientExternalId: string;
  content: string;
  mediaUrl?: string;
  replyToExternalId?: string;
  templateName?: string;
  templateLanguage?: string;
}

export interface RealtimeEvent {
  tenantId: string;
  type:
    | 'message.created'
    | 'message.updated'
    | 'conversation.updated'
    | 'ai_case.created'
    | 'ai_case.resolved';
  conversationId: string;
  payload: Record<string, unknown>;
  timestamp: string;
}
