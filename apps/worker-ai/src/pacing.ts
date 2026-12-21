export interface AiPacingConfig {
  responseDelayMs: number;
  splitMessages: boolean;
  maxChunkChars: number;
  chunkDelayMs: number;
  maxChunks: number;
  typingSimulation: boolean;
}

export const DEFAULT_AI_PACING: AiPacingConfig = {
  responseDelayMs: 1500,
  splitMessages: true,
  maxChunkChars: 400,
  chunkDelayMs: 1200,
  maxChunks: 4,
  typingSimulation: true,
};

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeAiPacing(raw: Record<string, unknown> | null | undefined): AiPacingConfig {
  if (!raw) return DEFAULT_AI_PACING;
  return {
    responseDelayMs: clampInt(raw.response_delay_ms, DEFAULT_AI_PACING.responseDelayMs, 0, 30_000),
    splitMessages: typeof raw.split_messages === 'boolean' ? raw.split_messages : DEFAULT_AI_PACING.splitMessages,
    maxChunkChars: clampInt(raw.max_chunk_chars, DEFAULT_AI_PACING.maxChunkChars, 100, 2000),
    chunkDelayMs: clampInt(raw.chunk_delay_ms, DEFAULT_AI_PACING.chunkDelayMs, 0, 10_000),
    maxChunks: clampInt(raw.max_chunks, DEFAULT_AI_PACING.maxChunks, 1, 8),
    typingSimulation: typeof raw.typing_simulation === 'boolean' ? raw.typing_simulation : DEFAULT_AI_PACING.typingSimulation,
  };
}

/**
 * Divide respostas longas da IA em blocos curtos e legíveis para mensageria
 * (parágrafos → frases → espaços), sem cortar palavras ou links e sem truncar conteúdo.
 */
export function splitMessageIntoChunks(text: string, maxChars = 400, maxChunks = 4): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars || maxChunks <= 1) return [trimmed];

  const paragraphs = trimmed.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const segments: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      segments.push(para);
      continue;
    }
    const sentences = para.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
    for (const sentence of sentences) {
      if (sentence.length <= maxChars) {
        segments.push(sentence);
        continue;
      }
      // Fallback por espaço sem quebrar palavras ou URLs
      const words = sentence.split(/\s+/);
      let current = '';
      for (const word of words) {
        if (!current) {
          current = word;
        } else if (current.length + 1 + word.length <= maxChars) {
          current += ` ${word}`;
        } else {
          segments.push(current);
          current = word;
        }
      }
      if (current) segments.push(current);
    }
  }

  // Reagrupar segmentos curtos consecutivos até maxChars
  const grouped: string[] = [];
  for (const seg of segments) {
    const last = grouped[grouped.length - 1];
    if (last && last.length + 2 + seg.length <= maxChars) {
      grouped[grouped.length - 1] = `${last}\n\n${seg}`;
    } else {
      grouped.push(seg);
    }
  }

  if (grouped.length <= maxChunks) return grouped;

  // Respeitar limite maxChunks sem perder conteúdo (junta excedente no último bloco)
  const head = grouped.slice(0, maxChunks - 1);
  const tail = grouped.slice(maxChunks - 1).join('\n\n');
  return [...head, tail];
}

const INTERNAL_LEAK_LINE_PATTERNS: RegExp[] = [
  /movi\s+(a\s+|esta\s+|sua\s+)?(conversa|atendimento|lead|card|contato|você)\s+para\s+(a\s+)?(etapa|stage|fase|coluna)/i,
  /atualizei\s+(o\s+|a\s+)?(kanban|funil|etapa|stage|card|crm)/i,
  /(alterei|mudei|transferi|avancei)\s+(a\s+|o\s+)?(etapa|stage|funil|kanban|card|crm)/i,
  /(agora\s+você\s+está|você\s+está)\s+n[ao]\s+(etapa|stage|fase|coluna)\s+/i,
  /\b(move_kanban_stage|pause_and_open_case|system_prompt|metadata_json|rag_chunks)\b/i,
  /^\[?(orienta[cç][aã]o\s+humana|nota\s+interna|sistema|kanban|crm|stage)\]?\s*:/i,
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Remove vazamentos de estado interno (etapa/stage do Kanban, nomes de tools,
 * notas do sistema ou orientações humanas) antes de enviar a resposta ao cliente.
 */
export function sanitizeCustomerReply(text: string, stageNames: string[] = []): string {
  if (!text) return '';
  const cleaned = text
    .replace(/\[(?:orienta[cç][aã]o\s+humana|nota\s+interna|sistema)[^\]]*\]/gi, '')
    .replace(/\((?:etapa|stage|kanban|funil)\s*:[^)]*\)/gi, '')
    .replace(/\(\s*(?:movid[oa]|atualizad[oa]|alterad[oa])\s+para\s+[^)]*\)/gi, '');

  const stageLeakPatterns = stageNames
    .map((s) => s.trim())
    .filter(Boolean)
    .map((stage) => new RegExp(`\\b(?:etapa|stage|funil|kanban|coluna)\\b.*${escapeRegex(stage)}`, 'i'));

  const keptLines: string[] = [];
  for (const rawLine of cleaned.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      keptLines.push('');
      continue;
    }
    const sentences = line.split(/(?<=[.!?])\s+/);
    const safeSentences = sentences.filter(
      (s) =>
        !INTERNAL_LEAK_LINE_PATTERNS.some((re) => re.test(s)) &&
        !stageLeakPatterns.some((re) => re.test(s))
    );
    if (safeSentences.length > 0) {
      keptLines.push(safeSentences.join(' ').trim());
    }
  }

  return keptLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
