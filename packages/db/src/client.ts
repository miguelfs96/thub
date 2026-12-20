import pg from 'pg';

const { Pool } = pg;

import { getTenantContext, getTenantPool } from './tenant.js';

let controlPool: pg.Pool | null = null;

/** Control-plane pool. Operational route/worker code must use the tenant pool. */
export function getControlPool(): pg.Pool {
  if (!controlPool) {
    const connectionString = process.env.CONTROL_DATABASE_URL;
    if (!connectionString) {
      throw new Error('CONTROL_DATABASE_URL obrigatório para o plano de controle.');
    }
    controlPool = new Pool({
      connectionString,
      max: Number(process.env.PG_CONTROL_POOL_MAX ?? 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return controlPool;
}

/** @deprecated Use getTenantPool() or getControlPool() explicitly. */
export function getPool(): pg.Pool {
  getTenantContext();
  return getTenantPool();
}

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<pg.QueryResult<T>> {
  return getTenantPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (controlPool) {
    await controlPool.end();
    controlPool = null;
  }
  const { closeTenantPools } = await import('./tenant.js');
  await closeTenantPools();
}
