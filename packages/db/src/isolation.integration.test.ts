import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closePool,
  getControlPool,
  query,
  resolveTenantByHost,
  resolveTenantBySlug,
  resolveChannelAccount,
  runControlMigrations,
  runMigrations,
  runWithTenant,
  withTenantJob,
  type TenantContext,
} from './index.js';

const CONTROL_URL = process.env.CONTROL_DATABASE_URL;
const TENANT_A_URL = process.env.TEST_TENANT_A_DATABASE_URL;
const TENANT_B_URL = process.env.TEST_TENANT_B_DATABASE_URL;

const INTEGRATION_ENABLED = Boolean(CONTROL_URL && TENANT_A_URL && TENANT_B_URL);

const TENANT_A_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_B_ID = '22222222-2222-4222-8222-222222222222';
const TENANT_SUSPENDED_ID = '33333333-3333-4333-8333-333333333333';

test('Postgres isolation & migrations integration suite', { skip: !INTEGRATION_ENABLED }, async (t) => {
  process.env.TENANT_DATABASE_URL_CI_TENANT_A = TENANT_A_URL!;
  process.env.TENANT_DATABASE_URL_CI_TENANT_B = TENANT_B_URL!;

  const ctxA: TenantContext = { tenantId: TENANT_A_ID, status: 'active', databaseUrl: TENANT_A_URL! };
  const ctxB: TenantContext = { tenantId: TENANT_B_ID, status: 'active', databaseUrl: TENANT_B_URL! };
  const ctxSuspended: TenantContext = { tenantId: TENANT_SUSPENDED_ID, status: 'suspended', databaseUrl: TENANT_A_URL! };

  t.after(async () => {
    await closePool();
  });

  await t.test('control migrations apply and are idempotent', async () => {
    const first = await runControlMigrations();
    assert.ok(first.includes('007_tenant_control_plane.sql'));
    assert.ok(first.includes('control_010_platform_admin.sql'));
    assert.ok(first.includes('control_011_channel_accounts.sql'));
    const second = await runControlMigrations();
    assert.deepEqual(second, []);

    const { rows } = await getControlPool().query<{ key: string; value_json: unknown }>(
      `SELECT key, value_json FROM platform_settings ORDER BY key`
    );
    const map = new Map(rows.map((r) => [r.key, r.value_json]));
    assert.equal(map.get('base_domain'), 'tdeti.com.br');
    assert.equal(map.get('max_tenants_per_node'), 4);
  });

  await t.test('tenant migrations apply to both isolated DBs and are idempotent', async () => {
    const firstA = await runWithTenant(ctxA, () => runMigrations());
    assert.ok(firstA.includes('001_initial_schema.sql'));
    assert.ok(firstA.includes('008_followup_timezone.sql'));
    assert.ok(firstA.includes('009_followup_review_status.sql'));
    assert.ok(firstA.includes('010_appointments.sql'));
    assert.equal(firstA.includes('007_tenant_control_plane.sql'), false);

    const secondA = await runWithTenant(ctxA, () => runMigrations());
    assert.deepEqual(secondA, []);

    const firstB = await runWithTenant(ctxB, () => runMigrations());
    assert.ok(firstB.includes('001_initial_schema.sql'));
    const secondB = await runWithTenant(ctxB, () => runMigrations());
    assert.deepEqual(secondB, []);
  });

  await t.test('control plane registers tenants and enforces verified domains', async () => {
    const pool = getControlPool();
    await pool.query(
      `INSERT INTO tenants (id, slug, display_name, status, database_secret_ref, database_name)
       VALUES
         ($1, 'barbearia-a', 'Barbearia A', 'active', 'CI_TENANT_A', 'omnihub_tenant_a'),
         ($2, 'restaurante-b', 'Restaurante B', 'active', 'CI_TENANT_B', 'omnihub_tenant_b'),
         ($3, 'suspensa-c', 'Empresa Suspensa', 'suspended', 'CI_TENANT_A', 'omnihub_tenant_a')
       ON CONFLICT (id) DO NOTHING`,
      [TENANT_A_ID, TENANT_B_ID, TENANT_SUSPENDED_ID]
    );
    await pool.query(
      `INSERT INTO tenant_domains (tenant_id, hostname, verified_at)
       VALUES
         ($1, 'barbearia-a.tdeti.test', NOW()),
         ($2, 'unverified.tdeti.test', NULL)
       ON CONFLICT (hostname) DO NOTHING`,
      [TENANT_A_ID, TENANT_B_ID]
    );

    const resolvedVerified = await resolveTenantByHost('barbearia-a.tdeti.test:443');
    assert.equal(resolvedVerified?.id, TENANT_A_ID);

    const resolvedUnverified = await resolveTenantByHost('unverified.tdeti.test');
    assert.equal(resolvedUnverified, null);

    const resolvedUnknown = await resolveTenantByHost('nao-existe.tdeti.test');
    assert.equal(resolvedUnknown, null);

    const resolvedSlugB = await resolveTenantBySlug('restaurante-b');
    assert.equal(resolvedSlugB?.id, TENANT_B_ID);
  });

  await t.test('operational queries are strictly isolated between Tenant A and Tenant B', async () => {
    const email = 'dono@empresa.test';
    await runWithTenant(ctxA, () =>
      query(
        `INSERT INTO users (email, password_hash, name, role)
         VALUES ($1, 'hash-a', 'Dono Barbearia A', 'ADMIN')
         ON CONFLICT (email) DO NOTHING`,
        [email]
      )
    );
    await runWithTenant(ctxB, () =>
      query(
        `INSERT INTO users (email, password_hash, name, role)
         VALUES ($1, 'hash-b', 'Dono Restaurante B', 'ADMIN')
         ON CONFLICT (email) DO NOTHING`,
        [email]
      )
    );

    const usersA = await runWithTenant(ctxA, () => query<{ name: string }>('SELECT name FROM users WHERE email = $1', [email]));
    const usersB = await runWithTenant(ctxB, () => query<{ name: string }>('SELECT name FROM users WHERE email = $1', [email]));

    assert.deepEqual(usersA.rows.map((r) => r.name), ['Dono Barbearia A']);
    assert.deepEqual(usersB.rows.map((r) => r.name), ['Dono Restaurante B']);
  });

  await t.test('migrations 008 and 009 constraints work on tenant DB', async () => {
    await runWithTenant(ctxA, async () => {
      const col = await query<{ column_default: string }>(
        `SELECT column_default FROM information_schema.columns
         WHERE table_name = 'followup_rules' AND column_name = 'timezone'`
      );
      assert.equal(col.rows.length, 1);
      assert.match(col.rows[0].column_default, /America\/Sao_Paulo/);

      const check = await query<{ pg_get_constraintdef: string }>(
        `SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'followup_executions_status_check'`
      );
      assert.equal(check.rows.length, 1);
      assert.match(check.rows[0].pg_get_constraintdef, /needs_review/);
    });
  });

  await t.test('fail-closed: missing context, suspended tenant, and invalid jobs are rejected', async () => {
    await assert.rejects(() => query('SELECT 1'), /contexto|tenant/i);
    await assert.rejects(() => runWithTenant(ctxSuspended, () => query('SELECT 1')), /inativo|suspenso|tenant/i);
    await assert.rejects(() => withTenantJob('', async () => 'nope'), /tenantId/i);
    await assert.rejects(() => withTenantJob(TENANT_SUSPENDED_ID, async () => 'nope'), /inativo/i);
  });

  await t.test('withTenantJob routes active job strictly to its tenant database', async () => {
    const seenByA = await withTenantJob(TENANT_A_ID, async (ctx) => {
      assert.equal(ctx.tenantId, TENANT_A_ID);
      const { rows } = await query<{ name: string }>('SELECT name FROM users');
      return rows.map((r) => r.name);
    });
    assert.deepEqual(seenByA, ['Dono Barbearia A']);

    const seenByB = await withTenantJob(TENANT_B_ID, async (ctx) => {
      assert.equal(ctx.tenantId, TENANT_B_ID);
      const { rows } = await query<{ name: string }>('SELECT name FROM users');
      return rows.map((r) => r.name);
    });
    assert.deepEqual(seenByB, ['Dono Restaurante B']);
  });

  await t.test('channel_accounts enforces unique provider+account across tenants and resolves accurately', async () => {
    const pool = getControlPool();
    await pool.query(
      `INSERT INTO channel_accounts (tenant_id, channel, provider, external_account_id, display_name)
       VALUES ($1, 'whatsapp', 'waha', 'default', 'WAHA Barbearia A')
       ON CONFLICT (provider, external_account_id) DO NOTHING`,
      [TENANT_A_ID]
    );

    await assert.rejects(
      () =>
        pool.query(
          `INSERT INTO channel_accounts (tenant_id, channel, provider, external_account_id, display_name)
           VALUES ($1, 'whatsapp', 'waha', 'default', 'Conflito B')`,
          [TENANT_B_ID]
        ),
      /duplicate key|23505/i
    );

    const resolved = await resolveChannelAccount('waha', 'default');
    assert.equal(resolved?.tenant_id, TENANT_A_ID);
    assert.equal(resolved?.tenant_status, 'active');

    const missing = await resolveChannelAccount('waha', 'sessao-inexistente');
    assert.equal(missing, null);
  });
});
