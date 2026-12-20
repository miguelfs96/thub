import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { getControlPool, normalizeTenantSlug } from '@omnihub/db';

export interface TenantProvisioningAdapter {
  provision(input: { tenantId: string; slug: string; databaseName: string; databaseSecretRef: string; admin: { name: string; email: string; bootstrapToken: string; bootstrapExpiresAt: Date } }): Promise<void>;
}

const createTenantSchema = z.object({
  slug: z.string('Slug deve ser texto').min(2).max(63),
  displayName: z.string('Nome deve ser texto').min(2).max(120),
  hostname: z.string('Hostname deve ser texto').min(3).max(253).optional(),
  admin: z.object({
    name: z.string('Nome deve ser texto').min(2).max(120),
    email: z.email('E-mail inválido'),
  }),
});

export async function controlTenantRoutes(app: FastifyInstance, options: { provisioningAdapter?: TenantProvisioningAdapter } = {}) {
  const requireControlOperator = (request: FastifyRequest, reply: FastifyReply): boolean => {
    const operatorToken = process.env.CONTROL_OPERATOR_TOKEN;
    const supplied = request.headers['x-control-operator-token'];
    if (!operatorToken || typeof supplied !== 'string' || supplied.length !== operatorToken.length || !timingSafeEqual(Buffer.from(supplied), Buffer.from(operatorToken))) {
      reply.code(401).send({ error: 'Autorização do operador SaaS inválida.' });
      return false;
    }
    return true;
  };

  app.get('/control/tenants', async (request, reply) => {
    if (!requireControlOperator(request, reply)) return;
    const { rows } = await getControlPool().query(
      `SELECT id, slug, display_name, status, schema_version, created_at, updated_at
       FROM tenants ORDER BY created_at DESC LIMIT 200`
    );
    return { tenants: rows };
  });

  app.post('/control/tenants', async (request, reply) => {
    if (!requireControlOperator(request, reply)) return;
    if (!options.provisioningAdapter) {
      return reply.code(503).send({ error: 'Provisionamento de tenants não está configurado para esta instalação.' });
    }

    const parsed = createTenantSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    const data = parsed.data;
    const slug = normalizeTenantSlug(data.slug);
    if (!slug || slug !== data.slug.toLowerCase()) return reply.code(400).send({ error: 'Slug inválido.' });
    const baseDomain = process.env.TENANT_BASE_DOMAIN?.toLowerCase();
    const hostname = data.hostname?.trim().toLowerCase() ?? (baseDomain ? `${slug}.${baseDomain}` : undefined);
    if (hostname && (!/^[a-z0-9.-]+$/.test(hostname) || hostname.includes('..'))) {
      return reply.code(400).send({ error: 'Hostname inválido.' });
    }

    const tenantId = randomUUID();
    const databaseName = `tenant_${tenantId.replaceAll('-', '')}`;
    const databaseSecretRef = `TENANT_${tenantId.replaceAll('-', '').toUpperCase()}`;
    const bootstrapToken = randomBytes(32).toString('base64url');
    const bootstrapTokenHash = createHash('sha256').update(bootstrapToken).digest('hex');
    const bootstrapExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pool = getControlPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO tenants (id, slug, display_name, status, database_secret_ref, database_name, bootstrap_token_hash, bootstrap_expires_at, admin_email, admin_name)
         VALUES ($1, $2, $3, 'provisioning', $4, $5, $6, $7, $8, $9)`,
        [tenantId, slug, data.displayName.trim(), databaseSecretRef, databaseName, bootstrapTokenHash, bootstrapExpiresAt, data.admin.email.toLowerCase(), data.admin.name.trim()]
      );
      if (hostname) await client.query(
        `INSERT INTO tenant_domains (tenant_id, hostname) VALUES ($1, $2)`, [tenantId, hostname]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'Slug ou hostname já está cadastrado.' });
      throw error;
    } finally {
      client.release();
    }

    try {
      await options.provisioningAdapter.provision({
        tenantId, slug, databaseName, databaseSecretRef,
        admin: { name: data.admin.name.trim(), email: data.admin.email.toLowerCase(), bootstrapToken, bootstrapExpiresAt },
      });
      await pool.query(
        `UPDATE tenants SET schema_version = 'current', updated_at = NOW() WHERE id = $1 AND status = 'provisioning'`,
        [tenantId]
      );
      return reply.code(202).send({
        tenant: { id: tenantId, slug, displayName: data.displayName.trim(), hostname, status: 'provisioning' },
        bootstrap: { token: bootstrapToken, expiresAt: bootstrapExpiresAt.toISOString(), delivery: 'one_time_response' },
        domainVerification: hostname ? 'pending' : 'not_configured',
        nextStep: 'Bootstrap de administrador e verificação de domínio estão pendentes; tenant permanece bloqueado até ambos serem concluídos.',
      });
    } catch (error) {
      request.log.error({ err: error, tenantId }, 'tenant provisioning failed');
      return reply.code(503).send({ error: 'Provisionamento falhou; tenant permanece em estado provisioning para reconciliação.', tenantId });
    }
  });
}
