import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, withTransaction, query } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations(): Promise<string[]> {
  await query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const { rows: appliedRows } = await query<{ filename: string }>(
    'SELECT filename FROM _migrations'
  );
  const appliedSet = new Set(appliedRows.map((r) => r.filename));

  const newlyApplied: string[] = [];

  for (const filename of files) {
    if (appliedSet.has(filename)) continue;

    const sql = fs.readFileSync(path.join(migrationsDir, filename), 'utf8');
    await withTransaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [filename]);
    });
    newlyApplied.push(filename);
    console.log(`[db:migrate] Aplicada migration: ${filename}`);
  }

  if (newlyApplied.length === 0) {
    console.log('[db:migrate] Nenhuma migration pendente.');
  }

  return newlyApplied;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runMigrations()
    .then(() => closePool())
    .catch(async (err) => {
      console.error('[db:migrate] Erro ao aplicar migrations:', err);
      await closePool();
      process.exit(1);
    });
}
