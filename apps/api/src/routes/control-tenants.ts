import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  getControlPool,
  normalizeTenantSlug,
  resolveLocalTenantDatabase,
  runMigrations,
  runSeed,
  runWithTenant,
} from '@omnihub/db';

export interface TenantProvisioningAdapter {
  provision(input: {
    tenantId: string;
    slug: string;
    databaseName: string;
    databaseSecretRef: string;
    admin: { name: string; email: string; bootstrapToken: string; bootstrapExpiresAt: Date };
  }): Promise<void>;
}

type PlatformRole = 'OWNER' | 'ADMIN' | 'SUPPORT';

interface PlatformActor {
  id: string | null;
  email: string;
  name: string;
  role: PlatformRole;
  viaOperatorToken: boolean;
}

const segmentProfileEnum = z.enum([
  'generic',
  'laboratory',
  'clinic',
  'barbershop',
  'restaurant',
  'tech_services',
  'retail',
]);
const platformRoleEnum = z.enum(['OWNER', 'ADMIN', 'SUPPORT']);
const quotasSchema = z.object({
  maxUsers: z.number().int().min(1).max(1000).default(10),
  maxChannels: z.number().int().min(1).max(100).default(2),
  maxMessagesPerDay: z.number().int().min(50).max(1_000_000).default(1000),
});

const createTenantSchema = z.object({
  slug: z.string('Slug deve ser texto').min(2).max(63),
  displayName: z.string('Nome deve ser texto').min(2).max(120),
  hostname: z.string('Hostname deve ser texto').min(3).max(253).optional(),
  domainType: z.enum(['subdomain', 'custom']).default('subdomain'),
  segmentProfile: segmentProfileEnum.default('generic'),
  planLabel: z.string().min(1).max(60).default('standard'),
  quotas: quotasSchema.optional(),
  databaseSecretRef: z.string().regex(/^[A-Z0-9_]{1,64}$/).optional(),
  admin: z.object({
    name: z.string('Nome deve ser texto').min(2).max(120),
    email: z.email('E-mail inválido'),
  }),
});

const updateTenantSchema = z.object({
  displayName: z.string().min(2).max(120).optional(),
  segmentProfile: segmentProfileEnum.optional(),
  planLabel: z.string().min(1).max(60).optional(),
  quotas: quotasSchema.partial().optional(),
  status: z.enum(['active', 'suspended', 'provisioning']).optional(),
  requireImpersonationApproval: z.boolean().optional(),
});

const addDomainSchema = z.object({
  hostname: z.string().min(3).max(253),
  domainType: z.enum(['subdomain', 'custom']).default('custom'),
  isPrimary: z.boolean().default(false),
});

const updateSettingsSchema = z.object({
  baseDomain: z.string().min(3).max(253).optional(),
  maxTenantsPerNode: z.number().int().min(1).max(500).optional(),
});

const createAdminSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.email('E-mail inválido'),
  role: platformRoleEnum.default('ADMIN'),
  password: z.string().min(12, 'Senha deve ter pelo menos 12 caracteres').optional(),
});

const updateAdminSchema = z.object({
  role: platformRoleEnum.optional(),
  status: z.enum(['active', 'disabled']).optional(),
  name: z.string().min(2).max(120).optional(),
});

const loginSchema = z.object({
  email: z.email('E-mail inválido'),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(12, 'A nova senha deve ter pelo menos 12 caracteres'),
});

const bootstrapOwnerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.email('E-mail inválido'),
  password: z.string().min(12, 'Senha deve ter pelo menos 12 caracteres'),
});

const impersonateSchema = z.object({
  reason: z.string().min(5, 'Informe um motivo com pelo menos 5 caracteres').max(300),
});

function isValidHostname(host: string): boolean {
  return /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/.test(host) && !host.includes('..');
}

function safeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

async function writeAuditEvent(
  actor: PlatformActor,
  action: string,
  opts: { tenantId?: string | null; reason?: string | null; metadata?: Record<string, unknown> } = {}
): Promise<void> {
  try {
    await getControlPool().query(
      `INSERT INTO control_audit_events (actor_id, actor_email, tenant_id, action, reason, metadata_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [actor.id, actor.email, opts.tenantId ?? null, action, opts.reason ?? null, JSON.stringify(opts.metadata ?? {})]
    );
  } catch {
    // Do not leak control DB errors inside audit helper; primary operation should still log.
  }
}

async function readPlatformSettings(): Promise<{ baseDomain: string; maxTenantsPerNode: number }> {
  const envDomain = (process.env.PLATFORM_BASE_DOMAIN ?? process.env.TENANT_BASE_DOMAIN ?? 'tdeti.com.br').trim().toLowerCase();
  let baseDomain = envDomain || 'tdeti.com.br';
  let maxTenantsPerNode = 4;
  try {
    const { rows } = await getControlPool().query<{ key: string; value_json: unknown }>(
      `SELECT key, value_json FROM platform_settings WHERE key IN ('base_domain', 'max_tenants_per_node')`
    );
    for (const row of rows) {
      if (row.key === 'base_domain' && typeof row.value_json === 'string' && row.value_json.trim()) {
        baseDomain = row.value_json.trim().toLowerCase();
      }
      if (row.key === 'max_tenants_per_node' && typeof row.value_json === 'number' && Number.isInteger(row.value_json) && row.value_json > 0) {
        maxTenantsPerNode = row.value_json;
      }
    }
  } catch {
    // Fallback to env/default if control_010 migration hasn't run yet.
  }
  return { baseDomain, maxTenantsPerNode };
}

async function ensureTempOwnerSeeded(log: { info: (msg: string) => void; warn: (obj: unknown, msg: string) => void }): Promise<void> {
  if (!process.env.CONTROL_DATABASE_URL) return;
  const email = process.env.CONTROL_TEMP_OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.CONTROL_TEMP_OWNER_PASSWORD;
  if (!email || !password) return;
  if (password.length < 8) {
    log.warn({ email }, 'CONTROL_TEMP_OWNER_PASSWORD deve ter pelo menos 8 caracteres; seed ignorado.');
    return;
  }
  try {
    const pool = getControlPool();
    const existing = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM platform_users WHERE role = 'OWNER'`
    );
    if (Number(existing.rows[0]?.count ?? 0) > 0) return;

    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query<{ id: string; email: string }>(
      `INSERT INTO platform_users (email, name, password_hash, role, status, must_change_password)
       VALUES ($1, 'Administrador Temporário', $2, 'OWNER', 'active', TRUE)
       ON CONFLICT (email) DO NOTHING
       RETURNING id, email`,
      [email, hash]
    );
    if (rows[0]) {
      await writeAuditEvent(
        { id: rows[0].id, email: rows[0].email, name: 'Administrador Temporário', role: 'OWNER', viaOperatorToken: false },
        'platform.owner.temp_seeded'
      );
      log.info(`[control] OWNER temporário criado (${rows[0].email}) com troca obrigatória de senha no 1º login.`);
    }
  } catch (err) {
    log.warn({ err }, '[control] Não foi possível verificar/criar OWNER temporário no startup (migration aplicada?).');
  }
}

export async function controlTenantRoutes(
  app: FastifyInstance,
  options: { provisioningAdapter?: TenantProvisioningAdapter } = {}
) {
  app.addHook('onReady', async () => {
    await ensureTempOwnerSeeded(app.log);
  });

  const authenticatePlatform = async (
    request: FastifyRequest,
    reply: FastifyReply,
    allowedRoles: PlatformRole[] = ['OWNER', 'ADMIN', 'SUPPORT'],
    allowPasswordChangePending = false
  ): Promise<PlatformActor | null> => {
    const operatorToken = process.env.CONTROL_OPERATOR_TOKEN;
    const supplied = request.headers['x-control-operator-token'];
    if (operatorToken && typeof supplied === 'string' && safeEqualString(supplied, operatorToken)) {
      return { id: null, email: 'operator-token@platform', name: 'Operator Token', role: 'OWNER', viaOperatorToken: true };
    }

    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.slice(7).trim();
        const payload = app.jwt.verify<{ sub: string; email: string; name: string; role: PlatformRole; scope?: string }>(token);
        if (payload.scope !== 'platform') {
          reply.code(403).send({ error: 'Token operacional não é válido para o painel da plataforma.' });
          return null;
        }
        const { rows } = await getControlPool().query<{
          id: string; email: string; name: string; role: PlatformRole; status: string; must_change_password: boolean;
        }>(
          `SELECT id, email, name, role, status, COALESCE(must_change_password, FALSE) AS must_change_password
           FROM platform_users WHERE id = $1 LIMIT 1`,
          [payload.sub]
        );
        const user = rows[0];
        if (!user || user.status !== 'active') {
          reply.code(401).send({ error: 'Sessão de administrador inválida ou desativada.' });
          return null;
        }
        if (user.must_change_password && !allowPasswordChangePending) {
          reply.code(403).send({
            error: 'Altere a senha temporária antes de acessar o painel.',
            code: 'PASSWORD_CHANGE_REQUIRED',
          });
          return null;
        }
        if (!allowedRoles.includes(user.role)) {
          reply.code(403).send({ error: 'Permissão insuficiente para esta operação.' });
          return null;
        }
        return { id: user.id, email: user.email, name: user.name, role: user.role, viaOperatorToken: false };
      } catch {
        reply.code(401).send({ error: 'Token de plataforma inválido ou expirado.' });
        return null;
      }
    }

    reply.code(401).send({ error: 'Autorização do operador SaaS inválida.' });
    return null;
  };

  // --- Platform Auth ---
  app.post('/control/bootstrap-owner', async (request, reply) => {
    const bootstrapSecret = process.env.CONTROL_BOOTSTRAP_OWNER_TOKEN;
    const supplied = request.headers['x-control-bootstrap-token'];
    if (!bootstrapSecret || typeof supplied !== 'string' || !safeEqualString(supplied, bootstrapSecret)) {
      return reply.code(403).send({ error: 'Bootstrap de OWNER não habilitado ou token inválido.' });
    }
    const parsed = bootstrapOwnerSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });

    const pool = getControlPool();
    const existing = await pool.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM platform_users WHERE role = 'OWNER'`);
    if (Number(existing.rows[0]?.count ?? 0) > 0) {
      return reply.code(409).send({ error: 'Já existe um administrador OWNER cadastrado.' });
    }
    const hash = await bcrypt.hash(parsed.data.password, 12);
    const { rows } = await pool.query(
      `INSERT INTO platform_users (email, name, password_hash, role, status)
       VALUES ($1, $2, $3, 'OWNER', 'active')
       RETURNING id, email, name, role, status, created_at`,
      [parsed.data.email.toLowerCase(), parsed.data.name.trim(), hash]
    );
    await writeAuditEvent(
      { id: rows[0].id, email: rows[0].email, name: rows[0].name, role: 'OWNER', viaOperatorToken: false },
      'platform.owner.bootstrapped'
    );
    return reply.code(201).send({ admin: rows[0] });
  });

  app.post('/control/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Credenciais inválidas.' });
    const email = parsed.data.email.toLowerCase();
    const { rows } = await getControlPool().query<{
      id: string; email: string; name: string; password_hash: string | null; role: PlatformRole; status: string; must_change_password: boolean;
    }>(
      `SELECT id, email, name, password_hash, role, status, COALESCE(must_change_password, FALSE) AS must_change_password
       FROM platform_users WHERE email = $1 LIMIT 1`,
      [email]
    );
    const user = rows[0];
    if (!user || user.status !== 'active' || !user.password_hash) {
      return reply.code(401).send({ error: 'E-mail ou senha inválidos.' });
    }
    const valid = await bcrypt.compare(parsed.data.password, user.password_hash);
    if (!valid) return reply.code(401).send({ error: 'E-mail ou senha inválidos.' });

    await getControlPool().query(`UPDATE platform_users SET last_login_at = NOW() WHERE id = $1`, [user.id]);
    const token = app.jwt.sign(
      { sub: user.id, email: user.email, name: user.name, role: user.role, scope: 'platform' } as never,
      { expiresIn: '4h' }
    );
    return {
      token,
      mustChangePassword: user.must_change_password,
      admin: { id: user.id, email: user.email, name: user.name, role: user.role },
    };
  });

  app.post('/control/auth/change-password', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN', 'SUPPORT'], true);
    if (!actor) return;
    if (!actor.id) {
      return reply.code(400).send({ error: 'Troca de senha exige login nominal.' });
    }
    const parsed = changePasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
    }
    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return reply.code(400).send({ error: 'A nova senha deve ser diferente da senha temporária.' });
    }
    const pool = getControlPool();
    const { rows } = await pool.query<{ password_hash: string | null }>(
      `SELECT password_hash FROM platform_users WHERE id = $1 LIMIT 1`,
      [actor.id]
    );
    const storedHash = rows[0]?.password_hash;
    if (!storedHash || !(await bcrypt.compare(parsed.data.currentPassword, storedHash))) {
      return reply.code(401).send({ error: 'Senha atual incorreta.' });
    }
    const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await pool.query(
      `UPDATE platform_users SET password_hash = $1, must_change_password = FALSE, updated_at = NOW() WHERE id = $2`,
      [newHash, actor.id]
    );
    await writeAuditEvent(actor, 'platform.admin.password_changed');
    return { ok: true, mustChangePassword: false };
  });

  app.get('/control/auth/me', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply);
    if (!actor) return;
    return { admin: { id: actor.id, email: actor.email, name: actor.name, role: actor.role } };
  });

  // --- Settings & Capacity ---
  app.get('/control/settings', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply);
    if (!actor) return;
    const settings = await readPlatformSettings();
    const countRes = await getControlPool().query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM tenants WHERE status IN ('provisioning', 'active', 'suspended')`
    );
    const activeCount = Number(countRes.rows[0]?.count ?? 0);
    const occupancyPct = Math.round((activeCount / settings.maxTenantsPerNode) * 100);
    return {
      baseDomain: settings.baseDomain,
      maxTenantsPerNode: settings.maxTenantsPerNode,
      tenantCount: activeCount,
      occupancyPct,
      capacityWarning: occupancyPct >= 80,
    };
  });

  app.patch('/control/settings', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const parsed = updateSettingsSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    const pool = getControlPool();
    if (parsed.data.baseDomain !== undefined) {
      const domain = parsed.data.baseDomain.trim().toLowerCase();
      if (!isValidHostname(domain)) return reply.code(400).send({ error: 'Domínio base inválido.' });
      await pool.query(
        `INSERT INTO platform_settings (key, value_json, updated_by, updated_at)
         VALUES ('base_domain', to_jsonb($1::text), $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
        [domain, actor.id]
      );
    }
    if (parsed.data.maxTenantsPerNode !== undefined) {
      await pool.query(
        `INSERT INTO platform_settings (key, value_json, updated_by, updated_at)
         VALUES ('max_tenants_per_node', to_jsonb($1::int), $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
        [parsed.data.maxTenantsPerNode, actor.id]
      );
    }
    await writeAuditEvent(actor, 'platform.settings.updated', { metadata: parsed.data });
    return readPlatformSettings();
  });

  // --- Tenants ---
  app.get('/control/tenants', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply);
    if (!actor) return;
    const pool = getControlPool();
    const { rows: tenants } = await pool.query(
      `SELECT id, slug, display_name, status, segment_profile, plan_label, quotas_json,
              require_impersonation_approval, schema_version, admin_email, admin_name,
              created_at, updated_at
       FROM tenants ORDER BY created_at DESC LIMIT 200`
    );
    const { rows: domains } = await pool.query(
      `SELECT id, tenant_id, hostname, domain_type, is_primary, verified_at, verification_token, created_at
       FROM tenant_domains ORDER BY is_primary DESC, created_at ASC`
    );
    const byTenant = new Map<string, typeof domains>();
    for (const d of domains) {
      const list = byTenant.get(d.tenant_id) ?? [];
      list.push(d);
      byTenant.set(d.tenant_id, list);
    }
    return {
      tenants: tenants.map((t) => ({ ...t, domains: byTenant.get(t.id) ?? [] })),
    };
  });

  app.post('/control/tenants', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    if (!options.provisioningAdapter) {
      return reply.code(503).send({ error: 'Provisionamento de tenants não está configurado para esta instalação.' });
    }

    const parsed = createTenantSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    const data = parsed.data;
    const slug = normalizeTenantSlug(data.slug);
    if (!slug || slug !== data.slug.toLowerCase()) return reply.code(400).send({ error: 'Slug inválido.' });

    const settings = await readPlatformSettings();
    const pool = getControlPool();
    const countRes = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM tenants WHERE status IN ('provisioning', 'active', 'suspended')`
    );
    if (Number(countRes.rows[0]?.count ?? 0) >= settings.maxTenantsPerNode) {
      return reply.code(409).send({
        error: `Limite de empresas neste servidor atingido (${settings.maxTenantsPerNode}). Ajuste o limite nas configurações da plataforma.`,
      });
    }

    const hostname = data.hostname?.trim().toLowerCase() ?? `${slug}.${settings.baseDomain}`;
    if (hostname && !isValidHostname(hostname)) {
      return reply.code(400).send({ error: 'Hostname inválido.' });
    }

    const tenantId = randomUUID();
    const databaseName = `tenant_${tenantId.replaceAll('-', '')}`;
    const databaseSecretRef = data.databaseSecretRef ?? `TENANT_${tenantId.replaceAll('-', '').toUpperCase()}`;
    const bootstrapToken = randomBytes(32).toString('base64url');
    const bootstrapTokenHash = createHash('sha256').update(bootstrapToken).digest('hex');
    const bootstrapExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const verificationToken = `omnihub-verify=${randomBytes(12).toString('hex')}`;
    const quotas = data.quotas ?? { maxUsers: 10, maxChannels: 2, maxMessagesPerDay: 1000 };

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO tenants (
           id, slug, display_name, status, database_secret_ref, database_name,
           bootstrap_token_hash, bootstrap_expires_at, admin_email, admin_name,
           segment_profile, plan_label, quotas_json
         )
         VALUES ($1, $2, $3, 'provisioning', $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
        [
          tenantId, slug, data.displayName.trim(), databaseSecretRef, databaseName,
          bootstrapTokenHash, bootstrapExpiresAt, data.admin.email.toLowerCase(), data.admin.name.trim(),
          data.segmentProfile, data.planLabel, JSON.stringify(quotas),
        ]
      );
      if (hostname) {
        const isSubdomain = hostname.endsWith(`.${settings.baseDomain}`);
        await client.query(
          `INSERT INTO tenant_domains (tenant_id, hostname, domain_type, is_primary, verification_token, verified_at)
           VALUES ($1, $2, $3, TRUE, $4, $5)`,
          [tenantId, hostname, isSubdomain ? 'subdomain' : data.domainType, verificationToken, isSubdomain ? new Date() : null]
        );
      }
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
      await writeAuditEvent(actor, 'tenant.created', {
        tenantId,
        metadata: { slug, hostname, segmentProfile: data.segmentProfile, planLabel: data.planLabel },
      });
      return reply.code(202).send({
        tenant: { id: tenantId, slug, displayName: data.displayName.trim(), hostname, status: 'provisioning', segmentProfile: data.segmentProfile },
        bootstrap: { token: bootstrapToken, expiresAt: bootstrapExpiresAt.toISOString(), delivery: 'one_time_response' },
        domainVerification: hostname.endsWith(`.${settings.baseDomain}`) ? 'verified' : 'pending',
        nextStep: 'Bootstrap de administrador pendente; tenant permanece bloqueado até ativação.',
      });
    } catch (error) {
      request.log.error({ err: error, tenantId }, 'tenant provisioning failed');
      return reply.code(503).send({ error: 'Provisionamento falhou; tenant permanece em estado provisioning para reconciliação.', tenantId });
    }
  });

  app.patch('/control/tenants/:id', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { id } = request.params as { id: string };
    const parsed = updateTenantSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });

    const pool = getControlPool();
    const current = await pool.query<{ quotas_json: Record<string, unknown> }>(
      `SELECT quotas_json FROM tenants WHERE id = $1 LIMIT 1`, [id]
    );
    if (!current.rows[0]) return reply.code(404).send({ error: 'Empresa não encontrada.' });

    const updates: string[] = [];
    const values: unknown[] = [];
    const push = (sql: string, val: unknown) => {
      values.push(val);
      updates.push(`${sql} = $${values.length}`);
    };
    if (parsed.data.displayName !== undefined) push('display_name', parsed.data.displayName.trim());
    if (parsed.data.segmentProfile !== undefined) push('segment_profile', parsed.data.segmentProfile);
    if (parsed.data.planLabel !== undefined) push('plan_label', parsed.data.planLabel);
    if (parsed.data.status !== undefined) push('status', parsed.data.status);
    if (parsed.data.requireImpersonationApproval !== undefined) push('require_impersonation_approval', parsed.data.requireImpersonationApproval);
    if (parsed.data.quotas !== undefined) {
      const merged = { ...(current.rows[0].quotas_json ?? {}), ...parsed.data.quotas };
      push('quotas_json', JSON.stringify(merged));
    }
    if (updates.length === 0) return reply.code(400).send({ error: 'Nenhum campo para atualizar.' });
    values.push(id);
    const { rows } = await pool.query(
      `UPDATE tenants SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${values.length}
       RETURNING id, slug, display_name, status, segment_profile, plan_label, quotas_json, require_impersonation_approval, updated_at`,
      values
    );
    await writeAuditEvent(actor, 'tenant.updated', { tenantId: id, metadata: parsed.data });
    return { tenant: rows[0] };
  });

  app.post('/control/tenants/:id/activate', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { id } = request.params as { id: string };
    const { rows } = await getControlPool().query<{
      id: string;
      slug: string;
      status: 'active';
      database_secret_ref: string;
    }>(
      `UPDATE tenants SET status = 'active', updated_at = NOW() WHERE id = $1 AND status IN ('provisioning', 'suspended')
       RETURNING id, slug, status, database_secret_ref`,
      [id]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Empresa não encontrada ou já está ativa/excluída.' });

    try {
      const ctx = resolveLocalTenantDatabase(rows[0].id, rows[0].database_secret_ref, 'active');
      await runWithTenant(ctx, async () => {
        await runMigrations();
        await runSeed();
      });
      await getControlPool().query(
        `UPDATE tenants SET schema_version = 'current', updated_at = NOW() WHERE id = $1`,
        [id]
      );
    } catch (err) {
      request.log.warn({ err, tenantId: id }, 'Não foi possível rodar migrations na ativação do tenant');
    }

    await writeAuditEvent(actor, 'tenant.activated', { tenantId: id });
    return { tenant: { id: rows[0].id, slug: rows[0].slug, status: rows[0].status } };
  });

  // --- Domains ---
  app.post('/control/tenants/:id/domains', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { id } = request.params as { id: string };
    const parsed = addDomainSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    const hostname = parsed.data.hostname.trim().toLowerCase();
    if (!isValidHostname(hostname)) return reply.code(400).send({ error: 'Hostname inválido.' });

    const settings = await readPlatformSettings();
    const isPlatformSubdomain = hostname.endsWith(`.${settings.baseDomain}`);
    const verificationToken = `omnihub-verify=${randomBytes(12).toString('hex')}`;
    const pool = getControlPool();
    try {
      if (parsed.data.isPrimary) {
        await pool.query(`UPDATE tenant_domains SET is_primary = FALSE WHERE tenant_id = $1`, [id]);
      }
      const { rows } = await pool.query(
        `INSERT INTO tenant_domains (tenant_id, hostname, domain_type, is_primary, verification_token, verified_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, tenant_id, hostname, domain_type, is_primary, verified_at, verification_token`,
        [id, hostname, isPlatformSubdomain ? 'subdomain' : parsed.data.domainType, parsed.data.isPrimary, verificationToken, isPlatformSubdomain ? new Date() : null]
      );
      await writeAuditEvent(actor, 'tenant.domain.added', { tenantId: id, metadata: { hostname, isPlatformSubdomain } });
      return reply.code(201).send({ domain: rows[0] });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'Este domínio já está vinculado a outra empresa.' });
      throw error;
    }
  });

  app.post('/control/tenants/:id/domains/:domainId/verify', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { id, domainId } = request.params as { id: string; domainId: string };
    const { rows } = await getControlPool().query(
      `UPDATE tenant_domains SET verified_at = NOW() WHERE id = $1 AND tenant_id = $2
       RETURNING id, hostname, verified_at`,
      [domainId, id]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Domínio não encontrado.' });
    await writeAuditEvent(actor, 'tenant.domain.verified', { tenantId: id, metadata: { hostname: rows[0].hostname } });
    return { domain: rows[0] };
  });

  app.delete('/control/tenants/:id/domains/:domainId', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { id, domainId } = request.params as { id: string; domainId: string };
    const { rows } = await getControlPool().query(
      `DELETE FROM tenant_domains WHERE id = $1 AND tenant_id = $2 RETURNING hostname`,
      [domainId, id]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Domínio não encontrado.' });
    await writeAuditEvent(actor, 'tenant.domain.removed', { tenantId: id, metadata: { hostname: rows[0].hostname } });
    return { deleted: true };
  });

  // --- Channel Account Bindings (WAHA / Meta / Instagram / Messenger) ---
  const addChannelSchema = z.object({
    channel: z.enum(['whatsapp', 'instagram', 'messenger']),
    provider: z.enum(['waha', 'meta_cloud', 'instagram_graph', 'messenger_graph']),
    externalAccountId: z.string().min(1).max(120),
    displayName: z.string().max(120).optional(),
  });

  app.get('/control/tenants/:id/channels', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply);
    if (!actor) return;
    const { id } = request.params as { id: string };
    const { rows } = await getControlPool().query(
      `SELECT id, tenant_id, channel, provider, external_account_id, display_name, is_active, created_at, updated_at
       FROM channel_accounts WHERE tenant_id = $1 ORDER BY created_at ASC`,
      [id]
    );
    return { channels: rows };
  });

  app.post('/control/tenants/:id/channels', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { id } = request.params as { id: string };
    const parsed = addChannelSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });
    try {
      const { rows } = await getControlPool().query(
        `INSERT INTO channel_accounts (tenant_id, channel, provider, external_account_id, display_name, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id, tenant_id, channel, provider, external_account_id, display_name, is_active, created_at`,
        [id, parsed.data.channel, parsed.data.provider, parsed.data.externalAccountId.trim(), parsed.data.displayName?.trim() ?? null]
      );
      await writeAuditEvent(actor, 'tenant.channel.added', {
        tenantId: id,
        metadata: { channel: parsed.data.channel, provider: parsed.data.provider, externalAccountId: parsed.data.externalAccountId.trim() },
      });
      return reply.code(201).send({ channel: rows[0] });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        return reply.code(409).send({ error: 'Esta sessão/conta de canal já está vinculada a outra empresa.' });
      }
      throw error;
    }
  });

  app.delete('/control/tenants/:id/channels/:channelId', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { id, channelId } = request.params as { id: string; channelId: string };
    const { rows } = await getControlPool().query(
      `DELETE FROM channel_accounts WHERE id = $1 AND tenant_id = $2 RETURNING provider, external_account_id`,
      [channelId, id]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Conta de canal não encontrada.' });
    await writeAuditEvent(actor, 'tenant.channel.removed', {
      tenantId: id,
      metadata: { provider: rows[0].provider, externalAccountId: rows[0].external_account_id },
    });
    return { deleted: true };
  });

  // --- Platform Admins ---
  app.get('/control/admins', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN']);
    if (!actor) return;
    const { rows } = await getControlPool().query(
      `SELECT id, email, name, role, status, totp_enabled, last_login_at, created_at
       FROM platform_users ORDER BY created_at ASC`
    );
    return { admins: rows };
  });

  app.post('/control/admins', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER']);
    if (!actor) return;
    const parsed = createAdminSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });

    const passwordHash = parsed.data.password ? await bcrypt.hash(parsed.data.password, 12) : null;
    const inviteToken = passwordHash ? null : randomBytes(32).toString('base64url');
    const inviteHash = inviteToken ? createHash('sha256').update(inviteToken).digest('hex') : null;
    const inviteExpiresAt = inviteToken ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null;
    try {
      const { rows } = await getControlPool().query(
        `INSERT INTO platform_users (email, name, password_hash, role, status, invite_token_hash, invite_expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, email, name, role, status, created_at`,
        [parsed.data.email.toLowerCase(), parsed.data.name.trim(), passwordHash, parsed.data.role, passwordHash ? 'active' : 'invited', inviteHash, inviteExpiresAt]
      );
      await writeAuditEvent(actor, 'platform.admin.created', { metadata: { targetEmail: rows[0].email, role: rows[0].role } });
      return reply.code(201).send({
        admin: rows[0],
        ...(inviteToken ? { invite: { token: inviteToken, expiresAt: inviteExpiresAt!.toISOString() } } : {}),
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'E-mail de administrador já cadastrado.' });
      throw error;
    }
  });

  app.patch('/control/admins/:id', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER']);
    if (!actor) return;
    const { id } = request.params as { id: string };
    const parsed = updateAdminSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos.', details: parsed.error.flatten() });

    const updates: string[] = [];
    const values: unknown[] = [];
    const push = (col: string, val: unknown) => {
      values.push(val);
      updates.push(`${col} = $${values.length}`);
    };
    if (parsed.data.role !== undefined) push('role', parsed.data.role);
    if (parsed.data.status !== undefined) push('status', parsed.data.status);
    if (parsed.data.name !== undefined) push('name', parsed.data.name.trim());
    if (updates.length === 0) return reply.code(400).send({ error: 'Nenhum campo para atualizar.' });
    values.push(id);
    const { rows } = await getControlPool().query(
      `UPDATE platform_users SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${values.length}
       RETURNING id, email, name, role, status, updated_at`,
      values
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Administrador não encontrado.' });
    await writeAuditEvent(actor, 'platform.admin.updated', { metadata: { targetId: id, ...parsed.data } });
    return { admin: rows[0] };
  });

  // --- Audit & Impersonation ---
  app.get('/control/audit', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply);
    if (!actor) return;
    const { rows } = await getControlPool().query(
      `SELECT id, actor_email, tenant_id, action, reason, metadata_json, created_at
       FROM control_audit_events ORDER BY created_at DESC LIMIT 200`
    );
    return { events: rows };
  });

  app.post('/control/tenants/:id/impersonate', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply, ['OWNER', 'ADMIN', 'SUPPORT']);
    if (!actor) return;
    if (!actor.id) return reply.code(400).send({ error: 'Impersonation exige login de administrador nominal (não token genérico).' });
    const { id } = request.params as { id: string };
    const parsed = impersonateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Motivo inválido.' });

    const { rows: tenantRows } = await getControlPool().query<{ id: string; slug: string; status: string; require_impersonation_approval: boolean }>(
      `SELECT id, slug, status, require_impersonation_approval FROM tenants WHERE id = $1 LIMIT 1`,
      [id]
    );
    const tenant = tenantRows[0];
    if (!tenant) return reply.code(404).send({ error: 'Empresa não encontrada.' });

    const status = tenant.require_impersonation_approval ? 'pending' : 'active';
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const { rows } = await getControlPool().query(
      `INSERT INTO impersonation_sessions (platform_user_id, tenant_id, reason, status, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, tenant_id, reason, status, expires_at, created_at`,
      [actor.id, id, parsed.data.reason.trim(), status, expiresAt]
    );
    await writeAuditEvent(actor, 'tenant.impersonation.requested', {
      tenantId: id,
      reason: parsed.data.reason.trim(),
      metadata: { sessionId: rows[0].id, status, expiresAt: expiresAt.toISOString() },
    });
    return reply.code(201).send({
      session: rows[0],
      readOnly: true,
      banner: `Acesso de suporte auditado (${actor.email}) — motivo: ${parsed.data.reason.trim()}`,
    });
  });

  app.post('/control/impersonations/:sessionId/end', async (request, reply) => {
    const actor = await authenticatePlatform(request, reply);
    if (!actor) return;
    const { sessionId } = request.params as { sessionId: string };
    const { rows } = await getControlPool().query(
      `UPDATE impersonation_sessions SET status = 'ended', ended_at = NOW() WHERE id = $1 AND status = 'active'
       RETURNING id, tenant_id, status, ended_at`,
      [sessionId]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Sessão de suporte não encontrada.' });
    await writeAuditEvent(actor, 'tenant.impersonation.ended', { tenantId: rows[0].tenant_id, metadata: { sessionId } });
    return { session: rows[0] };
  });
}
