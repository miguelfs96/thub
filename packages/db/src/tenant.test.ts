import test from 'node:test';
import assert from 'node:assert/strict';
import { closeTenantPools, getTenantContext, getTenantPool, runWithTenant, tenantPoolCount } from './tenant.js';
import { resolveLocalTenantDatabase } from './control.js';

test('acesso operacional sem contexto de tenant falha fechado', () => {
  assert.throws(() => getTenantContext(), /Contexto de tenant ausente/);
  assert.throws(() => getTenantPool(), /Contexto de tenant ausente/);
});

test('tenant inativo não pode abrir pool operacional', () => {
  assert.throws(
    () => runWithTenant({ tenantId: 'tenant-a', status: 'suspended', databaseUrl: 'postgres://localhost/a' }, () => getTenantPool()),
    /Tenant não está ativo/
  );
});

test('contexto assíncrono seleciona pools distintos e recupera o contexto', async () => {
  await closeTenantPools();
  const a = runWithTenant(
    { tenantId: 'tenant-a', status: 'active', databaseUrl: 'postgres://localhost/db_a' },
    async () => {
      assert.equal(getTenantContext().tenantId, 'tenant-a');
      const pool = getTenantPool();
      await new Promise((resolve) => setTimeout(resolve, 5));
      assert.equal(getTenantContext().tenantId, 'tenant-a');
      return pool;
    }
  );
  const b = runWithTenant(
    { tenantId: 'tenant-b', status: 'active', databaseUrl: 'postgres://localhost/db_b' },
    () => {
      assert.equal(getTenantContext().tenantId, 'tenant-b');
      return getTenantPool();
    }
  );
  assert.notEqual(await a, b);
  assert.equal(tenantPoolCount(), 2);
  await closeTenantPools();
});

test('tenant com URL vazia é rejeitado', () => {
  assert.throws(
    () => runWithTenant({ tenantId: 'tenant-a', status: 'active', databaseUrl: ' ' }, () => undefined),
    /Referência de banco do tenant não configurada/
  );
});

test('resolver local exige secret-ref configurada e não retorna tenant com valor ausente', () => {
  const previous = process.env.TENANT_DATABASE_URL_ACME_DB;
  delete process.env.TENANT_DATABASE_URL_ACME_DB;
  assert.throws(() => resolveLocalTenantDatabase('acme', 'ACME_DB'), /não configurada/);
  process.env.TENANT_DATABASE_URL_ACME_DB = 'postgres://localhost/acme';
  assert.deepEqual(resolveLocalTenantDatabase('acme', 'ACME_DB'), {
    tenantId: 'acme', status: 'active', databaseUrl: 'postgres://localhost/acme',
  });
  if (previous === undefined) delete process.env.TENANT_DATABASE_URL_ACME_DB;
  else process.env.TENANT_DATABASE_URL_ACME_DB = previous;
});
