export { getPool, getControlPool, query, withTransaction, closePool } from './client.js';
export { runWithTenant, enterTenantContext, getTenantContext, getTenantPool, closeTenantPools, configureTenantDatabaseResolver, resolveTenantContext } from './tenant.js';
export { resolveTenantBySlug, resolveTenantByHost, resolveChannelAccount, resolveLocalTenantDatabase, normalizeTenantSlug, configureSecretReferenceResolver } from './control.js';
export { withTenantJob } from './worker-tenant.js';

export type { TenantRecord, ChannelAccountRecord } from './control.js';
export type { TenantContext, TenantStatus } from './tenant.js';
export { encryptSecret, decryptSecret, maskSecret } from './crypto.js';
export {
  runMigrations,
  runControlMigrations,
  runStartupMigrations,
  ensureTenantMigrated,
} from './migrate.js';
export { runSeed } from './seed.js';
