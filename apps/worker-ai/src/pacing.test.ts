import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AI_PACING, normalizeAiPacing, splitMessageIntoChunks } from './pacing.js';

test('mensagem curta permanece em um único bloco', () => {
  assert.deepEqual(splitMessageIntoChunks('Olá! Como posso ajudar?', 400, 4), [
    'Olá! Como posso ajudar?',
  ]);
});

test('divide parágrafos longos respeitando maxChars e maxChunks sem perder conteúdo', () => {
  const p1 = 'Primeiro parágrafo com informação importante sobre o agendamento.';
  const p2 = 'Segundo parágrafo com detalhes adicionais do serviço contratado.';
  const p3 = 'Terceiro parágrafo com instruções finais e link https://tdeti.com.br/ajuda.';
  const text = `${p1}\n\n${p2}\n\n${p3}`;

  const chunks = splitMessageIntoChunks(text, 80, 4);
  assert.equal(chunks.length, 3);
  assert.equal(chunks.join('\n\n'), text);
  assert.ok(chunks[2].includes('https://tdeti.com.br/ajuda'));
});

test('normalizeAiPacing aplica defaults e limites seguros', () => {
  assert.deepEqual(normalizeAiPacing(null), DEFAULT_AI_PACING);
  const clamped = normalizeAiPacing({
    response_delay_ms: 999999,
    split_messages: false,
    max_chunk_chars: 10,
    chunk_delay_ms: -5,
    max_chunks: 99,
  });
  assert.equal(clamped.responseDelayMs, 30_000);
  assert.equal(clamped.splitMessages, false);
  assert.equal(clamped.maxChunkChars, 100);
  assert.equal(clamped.chunkDelayMs, 0);
  assert.equal(clamped.maxChunks, 8);
});
