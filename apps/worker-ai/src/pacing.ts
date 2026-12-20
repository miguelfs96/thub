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
