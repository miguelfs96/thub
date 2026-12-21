import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getControlPool, withTransaction, query } from './client.js';
import { resolveLocalTenantDatabase } from './control.js';
import { runSeed } from './seed.js';
import { runWithTenant } from './tenant.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type MigrationTarget = 'control' | 'tenant';

function migrationFiles(target: MigrationTarget): string[] {
  const dir = path.join(__dirname, 'migrations');
  return fs
    .readdirSync(dir)
    .filter((filename) => {
      if (!filename.endsWith('.sql')) return false;
      const isControl =
        filename.startsWith('control_') || /^007_tenant_control_plane\.sql$/.test(filename);
      return target === 'control' ? isControl : !isControl;
    })
    .sort();
}

export async function runControlMigrations(): Promise<string[]> {
  const pool = getControlPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _control_migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const files = migrationFiles('control');
  const { rows } = await pool.query<{ filename: string }>(
    'SELECT filename FROM _control_migrations'
  );
  const applied = new Set(rows.map((row) => row.filename));
  const completed: string[] = [];
  for (const filename of files) {
    if (applied.has(filename)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(fs.readFileSync(path.join(__dirname, 'migrations', filename), 'utf8'));
      await client.query('INSERT INTO _control_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
      completed.push(filename);
      console.log(`[db:migrate] Aplicada migration control: ${filename}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  return completed;
}

/** Legacy/tenant migration runner; requires a resolved active tenant context and never uses a default URL. */
export async function runMigrations(): Promise<string[]> {
  await query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const files = migrationFiles('tenant');
  const { rows } = await query<{ filename: string }>('SELECT filename FROM _migrations');
  const applied = new Set(rows.map((row) => row.filename));
  const completed: string[] = [];
  for (const filename of files) {
    if (applied.has(filename)) continue;
    const sql = fs.readFileSync(path.join(__dirname, 'migrations', filename), 'utf8');
    await withTransaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [filename]);
    });
    completed.push(filename);
    console.log(`[db:migrate] Aplicada migration tenant: ${filename}`);
  }
  return completed;
}

const migratedTenantsCache = new Map<string, Promise<void>>();

/**
 * Garante uma única vez por processo que o banco do tenant recebeu todas as migrations e seed.
 * Em caso de falha transitória, remove do cache para tentar novamente na próxima requisição.
 */
export function ensureTenantMigrated(context: {
  tenantId: string;
  status: 'provisioning' | 'active' | 'suspended' | 'deleting' | 'deleted';
  databaseUrl: string;
}): Promise<void> {
  const existing = migratedTenantsCache.get(context.tenantId);
  if (existing) return existing;

  const promise = runWithTenant(context, async () => {
    await runMigrations();
    await runSeed();
  }).catch((err) => {
    migratedTenantsCache.delete(context.tenantId);
    throw err;
  });

  migratedTenantsCache.set(context.tenantId, promise);
  return promise;
}

/**
 * Executa automaticamente no boot da API:
 * 1) Todas as migrations pendentes do plano de controle (CONTROL_DATABASE_URL).
 * 2) Todas as migrations pendentes + seed idempotente em cada tenant ativo (e LOCAL_TENANT_* se configurado).
 */
export async function runStartupMigrations(): Promise<void> {
  const migratedTenantIds = new Set<string>();

  if (process.env.CONTROL_DATABASE_URL) {
    const appliedControl = await runControlMigrations();
    if (appliedControl.length > 0) {
      console.log(
        `[db:startup] ${appliedControl.length} migration(s) aplicadas no plano de controle.`
      );
    }

    const pool = getControlPool();
    const { rows: activeTenants } = await pool.query<{
      id: string;
      slug: string;
      database_secret_ref: string;
    }>(`SELECT id, slug, database_secret_ref FROM tenants WHERE status = 'active'`);

    for (const tenant of activeTenants) {
      try {
        const ctx = resolveLocalTenantDatabase(tenant.id, tenant.database_secret_ref, 'active');
        await ensureTenantMigrated(ctx);
        migratedTenantIds.add(tenant.id);
        await pool
          .query(
            `UPDATE tenants SET schema_version = 'current', updated_at = NOW() WHERE id = $1`,
            [tenant.id]
          )
          .catch(() => {});
      } catch (err) {
        console.error(
          `[db:startup] Falha ao migrar tenant '${tenant.slug}' (ref=${tenant.database_secret_ref}):`,
          err
        );
      }
    }
  }

  const localTenantId = process.env.LOCAL_TENANT_ID?.trim();
  const localSecretRef = process.env.LOCAL_TENANT_SECRET_REF?.trim();
  if (localTenantId && localSecretRef && !migratedTenantIds.has(localTenantId)) {
    try {
      const ctx = resolveLocalTenantDatabase(localTenantId, localSecretRef, 'active');
      await ensureTenantMigrated(ctx);
      console.log(`[db:startup] Tenant local (${localTenantId}) migrado com sucesso.`);
    } catch (err) {
      console.error(`[db:startup] Falha ao migrar tenant local (${localTenantId}):`, err);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const target = process.argv[2];
  const slug = process.env.MIGRATION_TENANT_SLUG;
  const tenantId = process.env.MIGRATION_TENANT_ID;
  const secretRef = process.env.MIGRATION_TENANT_SECRET_REF;
  const run =
    target === 'control'
      ? runControlMigrations()
      : target === 'all'
        ? runStartupMigrations().then(() => [])
        : target === 'tenant' && slug && tenantId && secretRef
          ? Promise.resolve().then(() =>
              runWithTenant(resolveLocalTenantDatabase(tenantId, secretRef), runMigrations)
            )
          : Promise.reject(
              new Error(
                'Uso: db:migrate control | db:migrate all | db:migrate tenant com MIGRATION_TENANT_SLUG, MIGRATION_TENANT_ID e MIGRATION_TENANT_SECRET_REF configurados.'
              )
            );

  run
    .then((migrations) => {
      console.log(`[db:migrate] Concluído (${migrations.length} migration(s) direta(s)).`);
      return closePool();
    })
    .catch(async (err) => {
      console.error('[db:migrate] Erro ao rodar migrations direcionadas:', err);
      await closePool();
      process.exit(1);
    });
}
