import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';

const { Pool } = pg;

export type TenantStatus = 'provisioning' | 'active' | 'suspended' | 'deleting' | 'deleted';

export interface TenantContext {
  tenantId: string;
  status: TenantStatus;
  databaseUrl: string;
}

export type TenantDatabaseResolver = (tenantId: string, secretRef: string) => string | Promise<string>;

const tenantStorage = new AsyncLocalStorage<TenantContext>();
const pools = new Map<string, pg.Pool>();
const poolUrls = new Map<string, string>();
let databaseResolver: TenantDatabaseResolver | null = null;

export function configureTenantDatabaseResolver(resolver: TenantDatabaseResolver): void {
  if (pools.size > 0) throw new Error('Não é possível trocar o resolver após criar pools.');
  databaseResolver = resolver;
}

export async function resolveTenantContext(input: {
  tenantId: string;
  status: TenantStatus;
  databaseSecretRef: string;
}): Promise<TenantContext> {
  if (input.status !== 'active') throw new Error(`Tenant não está ativo: ${input.status}`);
  if (!databaseResolver) throw new Error('Resolver de banco de tenant não configurado.');
  const databaseUrl = await databaseResolver(input.tenantId, input.databaseSecretRef);
  if (!databaseUrl?.trim()) throw new Error('Referência de banco do tenant não configurada.');
  return { tenantId: input.tenantId, status: input.status, databaseUrl };
}

export function enterTenantContext(context: TenantContext): void {
  if (!context.tenantId.trim() || context.status !== 'active' || !context.databaseUrl.trim()) {
    throw new Error('Contexto de tenant inválido.');
  }
  tenantStorage.enterWith(context);
}

export function runWithTenant<T>(context: TenantContext, callback: () => T): T {
  if (!context.tenantId.trim()) throw new Error('tenantId obrigatório.');
  if (context.status !== 'active') throw new Error(`Tenant não está ativo: ${context.status}`);
  if (!context.databaseUrl.trim()) throw new Error('Referência de banco do tenant não configurada.');
  return tenantStorage.run(context, callback);
}

export function getTenantContext(): TenantContext {
  const context = tenantStorage.getStore();
  if (!context) throw new Error('Contexto de tenant ausente; acesso ao banco operacional negado.');
  if (context.status !== 'active') throw new Error(`Tenant não está ativo: ${context.status}`);
  return context;
}

export function getTenantPool(): pg.Pool {
  const context = getTenantContext();
  let pool = pools.get(context.tenantId);
  if (pool) {
    if (poolUrls.get(context.tenantId) !== context.databaseUrl) {
      throw new Error('Referência de banco do tenant mudou; drene o pool antes de reutilizar o tenantId.');
    }
    return pool;
  }
  pool = new Pool({
    connectionString: context.databaseUrl,
    max: Number(process.env.PG_TENANT_POOL_MAX ?? 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  pools.set(context.tenantId, pool);
  poolUrls.set(context.tenantId, context.databaseUrl);
  return pool;
}

export async function closeTenantPools(): Promise<void> {
  const activePools = [...pools.values()];
  pools.clear();
  poolUrls.clear();
  await Promise.all(activePools.map((pool) => pool.end()));
}

export function tenantPoolCount(): number {
  return pools.size;
}
