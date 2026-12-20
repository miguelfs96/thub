import test from 'node:test';
import assert from 'node:assert/strict';
import { configureSecretReferenceResolver, resolveLocalTenantDatabase } from './control.js';
import { configureTenantDatabaseResolver, resolveTenantContext } from './tenant.js';

test('secret resolver rejects malformed references and honors tenant status', async () => {
  configureSecretReferenceResolver((ref, tenantId) => ref === 'DB_A' && tenantId === 'tenant-a' ? 'postgres://localhost/a' : undefined);
  assert.throws(() => resolveLocalTenantDatabase('tenant-a', 'db-a'), /inválida/);
  assert.equal(resolveLocalTenantDatabase('tenant-a', 'DB_A').databaseUrl, 'postgres://localhost/a');
  await assert.rejects(() => resolveTenantContext({ tenantId: 'tenant-a', status: 'suspended', databaseSecretRef: 'DB_A' }), /não está ativo/);
  configureTenantDatabaseResolver((tenantId, ref) => tenantId === 'tenant-a' && ref === 'DB_A' ? 'postgres://localhost/a' : '');
  await assert.rejects(() => resolveTenantContext({ tenantId: 'tenant-b', status: 'active', databaseSecretRef: 'DB_A' }), /não configurada/);
});
