import type { ChannelType, ConversationStatus } from '@omnihub/shared';

export interface MessageReaction {
  emoji: string;
  from: 'client' | 'human';
  user_name?: string;
}

export interface QuotedMessageMeta {
  id?: string;
  content: string;
  sender_type?: string;
}

export interface InboxMessage {
  id: string;
  conversation_id: string;
  sender_type: 'contact' | 'ai' | 'human' | 'system';
  sender_name?: string;
  content: string;
  media_url?: string | null;
  metadata_json?: {
    internal_note?: boolean;
    source?: string;
    media_type?: string;
    media_filename?: string;
    quoted_message?: QuotedMessageMeta;
    reactions?: MessageReaction[];
  };
  created_at: string;
}

export interface InboxConversation {
  id: string;
  contact_name: string;
  contact_phone?: string;
  contact_avatar_url?: string | null;
  is_group?: boolean;
  contact_tags?: string[];
  channel: ChannelType;
  status: ConversationStatus;
  ai_enabled?: boolean | null;
  agent_name?: string;
  queue_name?: string;
  assigned_user_name?: string;
  ai_summary?: string;
  paused_question?: string;
  last_message_preview: string;
  last_message_at: string;
  unread_count: number;
  messages: InboxMessage[];
}

export interface AuthUserInfo {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'AGENT';
}

const API_BASE = '/api';

export function getAuthToken(): string | null {
  return localStorage.getItem('omnihub_token');
}

export function getAuthUser(): AuthUserInfo | null {
  const raw = localStorage.getItem('omnihub_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUserInfo;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: AuthUserInfo): void {
  localStorage.setItem('omnihub_token', token);
  localStorage.setItem('omnihub_user', JSON.stringify(user));
}

export function clearAuthSession(): void {
  localStorage.removeItem('omnihub_token');
  localStorage.removeItem('omnihub_user');
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body !== undefined && init?.body !== null
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    clearAuthSession();
    window.dispatchEvent(new Event('omnihub:unauthorized'));
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };
    const msg =
      errBody.error && errBody.error !== 'Internal Server Error'
        ? errBody.error
        : (errBody.message ?? errBody.error ?? `HTTP ${res.status}`);
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}
