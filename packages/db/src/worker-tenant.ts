import { getControlPool } from './client.js';
import { resolveLocalTenantDatabase } from './control.js';
import { runWithTenant, type TenantContext } from './tenant.js';

/** Resolve queue tenant against the control catalog and run the entire job in its DB context. */
export async function withTenantJob<T>(tenantId: string, callback: (context: TenantContext) => Promise<T>): Promise<T> {
  if (!tenantId || !/^[a-f0-9-]{36}$/i.test(tenantId)) throw new Error('Job sem tenantId válido; processamento bloqueado.');
  const { rows } = await getControlPool().query<{ status: 'active' | 'suspended' | 'provisioning' | 'deleting' | 'deleted'; database_secret_ref: string }>(
    'SELECT status, database_secret_ref FROM tenants WHERE id = $1 LIMIT 1',
    [tenantId]
  );
  const tenant = rows[0];
  if (!tenant || tenant.status !== 'active') throw new Error('Tenant inexistente ou inativo; processamento bloqueado.');
  const context = resolveLocalTenantDatabase(tenantId, tenant.database_secret_ref, tenant.status);
  return runWithTenant(context, () => callback(context));
}
