import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '@omnihub/db';

const collectionSchema = z.object({
  name: z.string('Valor deve ser texto').min(2),
  description: z.string('Valor deve ser texto').optional().nullable(),
});

const ingestChunkSchema = z.object({
  source_title: z.string('Valor deve ser texto').min(2),
  content: z.string('Valor deve ser texto').min(10),
  metadata_json: z.record(z.string('Valor deve ser texto'), z.unknown()).default({}),
  embedding: z.array(z.number('Valor deve ser numérico')).length(1536).optional(),
});

export async function knowledgeRoutes(app: FastifyInstance) {
  app.get('/knowledge/collections', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query(`
      SELECT kc.*, COUNT(kch.id)::int AS chunk_count
      FROM knowledge_collections kc
      LEFT JOIN knowledge_chunks kch ON kch.collection_id = kc.id
      GROUP BY kc.id
      ORDER BY kc.created_at DESC
    `);
    return { collections: rows };
  });

  app.post('/knowledge/collections', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const parsed = collectionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    try {
      const { rows } = await query(
        'INSERT INTO knowledge_collections (name, description) VALUES ($1, $2) RETURNING *',
        [parsed.data.name, parsed.data.description ?? null]
      );
      return reply.code(201).send({ collection: rows[0] });
    } catch {
      return reply.code(409).send({ error: 'Já existe uma coleção com este nome.' });
    }
  });

  app.get('/knowledge/collections/:id/chunks', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string };
    const { rows } = await query(
      `SELECT id, collection_id, source_title, content, metadata_json, created_at
       FROM knowledge_chunks
       WHERE collection_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [id]
    );
    return { chunks: rows };
  });

  app.post('/knowledge/collections/:id/chunks', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = ingestChunkSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    }

    const d = parsed.data;
    const vectorLiteral = d.embedding ? `[${d.embedding.join(',')}]` : null;

    const { rows } = await query(
      `INSERT INTO knowledge_chunks (collection_id, source_title, content, metadata_json, embedding)
       VALUES ($1, $2, $3, $4::jsonb, $5::vector)
       RETURNING id, collection_id, source_title, content, metadata_json, created_at`,
      [id, d.source_title, d.content, JSON.stringify(d.metadata_json), vectorLiteral]
    );

    return reply.code(201).send({ chunk: rows[0] });
  });

  app.delete('/knowledge/collections/:id', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM knowledge_collections WHERE id = $1', [id]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Coleção não encontrada.' });
    return { ok: true };
  });

  app.delete('/knowledge/chunks/:chunkId', { preHandler: [app.requireAdmin] }, async (request, reply) => {
    const { chunkId } = request.params as { chunkId: string };
    const { rowCount } = await query('DELETE FROM knowledge_chunks WHERE id = $1', [chunkId]);
    if (rowCount === 0) return reply.code(404).send({ error: 'Documento não encontrado.' });
    return { ok: true };
  });
}
