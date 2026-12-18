import React from 'react';

const TOKEN_REGEX = /(https?:\/\/[^\s]+|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`)/g;

/**
 * Formata texto estilo WhatsApp (*negrito*, _itálico_, ~riscado~, `código`, URLs e quebras de linha).
 */
export function formatRichMessage(text: string, isDarkBubble = false): React.ReactNode {
  const lines = text.split('\n');

  return lines.map((line, lineIdx) => {
    const parts = line.split(TOKEN_REGEX);

    const rendered = parts.map((part, idx) => {
      if (!part) return null;

      if (/^https?:\/\/[^\s]+$/.test(part)) {
        return (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 break-all ${
              isDarkBubble
                ? 'text-white/95 hover:text-white'
                : 'text-[#4F6BFF] hover:text-[#2E44C4]'
            }`}
          >
            {part}
          </a>
        );
      }

      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return (
          <strong key={idx} className="font-bold">
            {part.slice(1, -1)}
          </strong>
        );
      }

      if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
        return (
          <em key={idx} className="italic">
            {part.slice(1, -1)}
          </em>
        );
      }

      if (part.startsWith('~') && part.endsWith('~') && part.length > 2) {
        return (
          <del key={idx} className="line-through opacity-80">
            {part.slice(1, -1)}
          </del>
        );
      }

      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={idx}
            className={`rounded px-1.5 py-0.5 font-mono text-[12px] ${
              isDarkBubble ? 'bg-white/20 text-white' : 'bg-[#F3F4F6] text-[#111827]'
            }`}
          >
            {part.slice(1, -1)}
          </code>
        );
      }

      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });

    return (
      <React.Fragment key={lineIdx}>
        {rendered}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export function formatShortTime(dateStr?: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function formatDayLabel(dateStr?: string): string {
  if (!dateStr) return 'Hoje';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'Hoje';

  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return 'Hoje';
  if (d.toDateString() === yesterday.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
