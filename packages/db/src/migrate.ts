import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getControlPool, withTransaction, query } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type MigrationTarget = 'control' | 'tenant';

function migrationFiles(target: MigrationTarget): string[] {
  const dir = path.join(__dirname, 'migrations');
  return fs.readdirSync(dir).filter((filename) => {
    if (!filename.endsWith('.sql')) return false;
    const isControl = filename.startsWith('control_') || /^007_tenant_control_plane\.sql$/.test(filename);
    return target === 'control' ? isControl : !isControl;
  }).sort();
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
  const { rows } = await pool.query<{ filename: string }>('SELECT filename FROM _control_migrations');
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

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const target = process.argv[2];
  const slug = process.env.MIGRATION_TENANT_SLUG;
  const tenantId = process.env.MIGRATION_TENANT_ID;
  const secretRef = process.env.MIGRATION_TENANT_SECRET_REF;
  const run = target === 'control'
    ? runControlMigrations()
    : target === 'tenant' && slug && tenantId && secretRef
      ? import('./control.js').then(({ resolveLocalTenantDatabase }) =>
          import('./tenant.js').then(({ runWithTenant }) =>
            runWithTenant(resolveLocalTenantDatabase(tenantId, secretRef), runMigrations)
          )
        )
      : Promise.reject(new Error('Uso: db:migrate control | db:migrate tenant com MIGRATION_TENANT_SLUG, MIGRATION_TENANT_ID e MIGRATION_TENANT_SECRET_REF configurados.'));

  run
    .then((migrations) => {
      console.log(`[db:migrate] ${migrations.length} migration(s) aplicada(s).`);
      return closePool();
    })
    .catch(async (err) => {
      console.error('[db:migrate] Erro ao rodar migrations direcionadas:', err);
      await closePool();
      process.exit(1);
    });
}
