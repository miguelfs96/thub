import { query } from '@omnihub/db';

export interface RagChunk {
  source_title: string;
  content: string;
}

/**
 * Busca trechos relevantes nas coleções RAG vinculadas ao agente.
 * Usa busca textual como fallback imediato caso os chunks ainda não tenham vetor gerado.
 */
export async function searchAgentKnowledge(
  agentId: string,
  userMessage: string,
  embedding?: number[]
): Promise<RagChunk[]> {
  const { rows: collections } = await query<{ collection_id: string }>(
    'SELECT collection_id FROM ai_agent_knowledge_collections WHERE agent_id = $1',
    [agentId]
  );

  if (collections.length === 0) return [];
  const collectionIds = collections.map((c) => c.collection_id);

  if (embedding && embedding.length === 1536) {
    const vectorLiteral = `[${embedding.join(',')}]`;
    const { rows } = await query<RagChunk>(
      `SELECT source_title, content
       FROM knowledge_chunks
       WHERE collection_id = ANY($1::uuid[])
         AND embedding IS NOT NULL
       ORDER BY embedding <=> $2::vector
       LIMIT 5`,
      [collectionIds, vectorLiteral]
    );
    if (rows.length > 0) return rows;
  }

  // Fallback textual por palavras-chave relevantes
  const terms = userMessage
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-ZÀ-ÿ0-9]/g, ''))
    .filter((w) => w.length >= 4)
    .slice(0, 4);

  if (terms.length === 0) {
    const { rows } = await query<RagChunk>(
      `SELECT source_title, content
       FROM knowledge_chunks
       WHERE collection_id = ANY($1::uuid[])
       ORDER BY created_at DESC
       LIMIT 4`,
      [collectionIds]
    );
    return rows;
  }

  const pattern = `%${terms.join('%')}%`;
  const { rows } = await query<RagChunk>(
    `SELECT source_title, content
     FROM knowledge_chunks
     WHERE collection_id = ANY($1::uuid[])
       AND (content ILIKE $2 OR source_title ILIKE $2)
     LIMIT 5`,
    [collectionIds, pattern]
  );
  return rows;
}
