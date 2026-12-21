import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '@omnihub/db';

const createContactSchema = z.object({
  name: z.string('Nome é obrigatório').trim().min(2, 'Informe pelo menos 2 caracteres no nome.'),
  phone: z.string('Telefone inválido').trim().optional().nullable(),
  email: z.string('E-mail inválido').trim().optional().nullable(),
  company: z.string('Empresa inválida').trim().optional().nullable(),
  notes: z.string('Observações inválidas').trim().optional().nullable(),
  channel: z.enum(['whatsapp', 'instagram', 'messenger']).default('whatsapp'),
  external_id: z.string('Identificador externo inválido').trim().optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).optional().default([]),
});

const updateContactSchema = z.object({
  name: z.string('Nome inválido').trim().min(2).optional(),
  phone: z.string('Telefone inválido').trim().optional().nullable(),
  email: z.string('E-mail inválido').trim().optional().nullable(),
  company: z.string('Empresa inválida').trim().optional().nullable(),
  notes: z.string('Observações inválidas').trim().optional().nullable(),
  channel: z.enum(['whatsapp', 'instagram', 'messenger']).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).optional(),
});

function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/\D/g, '');
}

const ENRICHED_CONTACT_SELECT = `
  SELECT ct.id,
         ct.channel,
         ct.external_id,
         ct.name,
         ct.phone,
         ct.email,
         ct.company,
         ct.notes,
         ct.avatar_url,
         ct.is_group,
         ct.tags_json,
         ct.metadata_json,
         ct.created_at,
         ct.updated_at,
         conv_lat.id AS conversation_id,
         conv_lat.status AS conversation_status,
         conv_lat.last_message_at,
         COALESCE(deals_lat.deals_count, 0)::int AS deals_count,
         COALESCE(deals_lat.deals_value_cents, 0)::float8 AS deals_value_cents
  FROM contacts ct
  LEFT JOIN LATERAL (
    SELECT c.id, c.status, c.last_message_at
    FROM conversations c
    WHERE c.contact_id = ct.id
    ORDER BY (c.status <> 'closed') DESC, c.last_message_at DESC
    LIMIT 1
  ) conv_lat ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS deals_count,
           COALESCE(SUM(d.value_cents), 0)::float8 AS deals_value_cents
    FROM crm_deals d
    WHERE d.contact_id = ct.id
  ) deals_lat ON TRUE
`;

export async function contactRoutes(app: FastifyInstance) {
  app.get('/contacts', { preHandler: [app.authenticate] }, async (request) => {
    const { search, type, channel } = request.query as {
      search?: string;
      type?: 'personal' | 'groups' | 'all';
      channel?: string;
    };

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (type === 'personal') {
      conditions.push('ct.is_group = FALSE');
    } else if (type === 'groups') {
      conditions.push('ct.is_group = TRUE');
    }

    if (channel && ['whatsapp', 'instagram', 'messenger'].includes(channel)) {
      params.push(channel);
      conditions.push(`ct.channel = $${params.length}`);
    }

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      const idx = params.length;
      conditions.push(
        `(COALESCE(ct.name, '') ILIKE $${idx}
          OR COALESCE(ct.phone, '') ILIKE $${idx}
          OR COALESCE(ct.email, '') ILIKE $${idx}
          OR COALESCE(ct.company, '') ILIKE $${idx}
          OR COALESCE(ct.external_id, '') ILIKE $${idx})`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `${ENRICHED_CONTACT_SELECT}
       ${where}
       ORDER BY COALESCE(ct.name, ct.phone, ct.external_id) ASC, ct.updated_at DESC
       LIMIT 500`,
      params
    );

    return { contacts: rows };
  });

  app.post('/contacts', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = createContactSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Dados inválidos para criar contato.',
        details: parsed.error.flatten(),
      });
    }

    const d = parsed.data;
    const digits = normalizePhoneDigits(d.phone);
    const cleanPhone = digits || (d.phone?.trim() || null);
    const cleanEmail = d.email?.trim() || null;
    const cleanCompany = d.company?.trim() || null;
    const cleanNotes = d.notes?.trim() || null;

    let externalId = d.external_id?.trim() || '';
    if (!externalId) {
      if (d.channel === 'whatsapp' && digits.length >= 8) {
        externalId = `${digits}@c.us`;
      } else if (digits.length >= 6) {
        externalId = digits;
      } else {
        externalId = `manual:${crypto.randomUUID()}`;
      }
    }

    if (digits.length >= 8) {
      const { rows: existing } = await query<{ id: string; name: string | null }>(
        `SELECT id, name
         FROM contacts
         WHERE channel = $1
           AND (
             external_id = $2
             OR external_id = $3
             OR (phone IS NOT NULL AND regexp_replace(phone, '\\D', '', 'g') = $4)
           )
         LIMIT 1`,
        [d.channel, externalId, digits, digits]
      );

      if (existing[0]) {
        return reply.code(409).send({
          error: `Já existe um contato cadastrado com este telefone (${existing[0].name ?? digits}).`,
        });
      }
    }

    const { rows: inserted } = await query<{ id: string }>(
      `INSERT INTO contacts (
         channel,
         external_id,
         name,
         phone,
         email,
         company,
         notes,
         is_group,
         tags_json
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8::jsonb)
       RETURNING id`,
      [
        d.channel,
        externalId,
        d.name,
        cleanPhone,
        cleanEmail,
        cleanCompany,
        cleanNotes,
        JSON.stringify(d.tags ?? []),
      ]
    );

    const { rows } = await query(`${ENRICHED_CONTACT_SELECT} WHERE ct.id = $1`, [inserted[0].id]);
    return reply.code(201).send({ contact: rows[0] });
  });

  app.patch('/contacts/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateContactSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Dados inválidos para atualizar contato.',
        details: parsed.error.flatten(),
      });
    }

    const d = parsed.data;
    const { rows: currentRows } = await query<{
      id: string;
      channel: string;
      external_id: string;
      phone: string | null;
      email: string | null;
      company: string | null;
      notes: string | null;
      tags_json: string[];
      name: string | null;
    }>('SELECT * FROM contacts WHERE id = $1', [id]);

    const current = currentRows[0];
    if (!current) {
      return reply.code(404).send({ error: 'Contato não encontrado.' });
    }

    const nextChannel = d.channel ?? current.channel;
    const nextName = d.name !== undefined ? d.name : current.name;
    const digits = d.phone !== undefined ? normalizePhoneDigits(d.phone) : normalizePhoneDigits(current.phone);
    const nextPhone =
      d.phone !== undefined ? (digits || d.phone?.trim() || null) : current.phone;
    const nextEmail = d.email !== undefined ? (d.email?.trim() || null) : current.email;
    const nextCompany = d.company !== undefined ? (d.company?.trim() || null) : current.company;
    const nextNotes = d.notes !== undefined ? (d.notes?.trim() || null) : current.notes;
    const nextTags = d.tags !== undefined ? d.tags : (current.tags_json ?? []);

    let nextExternalId = current.external_id;
    if (
      current.external_id.startsWith('manual:') &&
      nextChannel === 'whatsapp' &&
      digits.length >= 8
    ) {
      const candidateExt = `${digits}@c.us`;
      const { rowCount: conflictCount } = await query(
        'SELECT 1 FROM contacts WHERE channel = $1 AND external_id = $2 AND id <> $3',
        [nextChannel, candidateExt, id]
      );
      if ((conflictCount ?? 0) === 0) {
        nextExternalId = candidateExt;
      }
    }

    await query(
      `UPDATE contacts
       SET name = $1,
           phone = $2,
           email = $3,
           company = $4,
           notes = $5,
           channel = $6,
           external_id = $7,
           tags_json = $8::jsonb,
           updated_at = NOW()
       WHERE id = $9`,
      [
        nextName,
        nextPhone,
        nextEmail,
        nextCompany,
        nextNotes,
        nextChannel,
        nextExternalId,
        JSON.stringify(nextTags),
        id,
      ]
    );

    const { rows } = await query(`${ENRICHED_CONTACT_SELECT} WHERE ct.id = $1`, [id]);
    return { contact: rows[0] };
  });

  app.delete('/contacts/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM contacts WHERE id = $1', [id]);
    if (rowCount === 0) {
      return reply.code(404).send({ error: 'Contato não encontrado.' });
    }
    return { ok: true };
  });

  app.post(
    '/contacts/:id/conversation',
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const convId = await withTransaction(async (client) => {
        const { rows: ctRows } = await client.query<{
          id: string;
          channel: string;
        }>('SELECT id, channel FROM contacts WHERE id = $1', [id]);

        const contact = ctRows[0];
        if (!contact) return null;

        const { rows: existingConvs } = await client.query<{
          id: string;
          status: string;
        }>(
          `SELECT id, status
           FROM conversations
           WHERE contact_id = $1
           ORDER BY (status <> 'closed') DESC, last_message_at DESC
           LIMIT 1`,
          [id]
        );

        if (existingConvs[0]) {
          if (existingConvs[0].status === 'closed') {
            await client.query(
              `UPDATE conversations
               SET status = 'human_assigned',
                   assigned_user_id = $1,
                   updated_at = NOW()
               WHERE id = $2`,
              [request.user.id, existingConvs[0].id]
            );
          }
          return existingConvs[0].id;
        }

        const { rows: created } = await client.query<{ id: string }>(
          `INSERT INTO conversations (
             contact_id,
             channel,
             status,
             assigned_user_id,
             ai_enabled,
             last_message_at
           )
           VALUES ($1, $2, 'human_assigned', $3, FALSE, NOW())
           RETURNING id`,
          [id, contact.channel, request.user.id]
        );

        return created[0].id;
      });

      if (!convId) {
        return reply.code(404).send({ error: 'Contato não encontrado.' });
      }

      return { conversationId: convId };
    }
  );
}
