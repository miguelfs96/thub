import { getControlPool } from './client.js';
import type { TenantContext, TenantStatus } from './tenant.js';

export interface TenantRecord {
  id: string;
  slug: string;
  display_name: string;
  status: TenantStatus;
  database_secret_ref: string;
}

export type SecretReferenceResolver = (secretRef: string, tenantId: string) => string | undefined;
let secretReferenceResolver: SecretReferenceResolver = (secretRef) => {
  if (!/^[A-Z0-9_]{1,64}$/.test(secretRef)) return undefined;
  return process.env[`TENANT_DATABASE_URL_${secretRef}`];
};

export function configureSecretReferenceResolver(resolver: SecretReferenceResolver): void {
  secretReferenceResolver = resolver;
}

export function normalizeTenantSlug(slugInput: string): string | null {
  const slug = slugInput.trim().toLowerCase();
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) ? slug : null;
}

/** Resolve a tenant from a server-verified hostname/slug. Never accept tenant ID as authority. */
export async function resolveTenantBySlug(slugInput: string): Promise<TenantRecord | null> {
  const slug = normalizeTenantSlug(slugInput);
  if (!slug) return null;
  const { rows } = await getControlPool().query<TenantRecord>(
    `SELECT id, slug, display_name, status, database_secret_ref
     FROM tenants WHERE slug = $1 LIMIT 1`,
    [slug]
  );
  return rows[0] ?? null;
}

/** Resolve a verified hostname. Unverified custom domains never route to a tenant. */
export async function resolveTenantByHost(hostInput: string): Promise<TenantRecord | null> {
  const host = hostInput.trim().toLowerCase().replace(/:\d+$/, '');
  if (!host || host.includes('/') || host.includes('@') || host.includes('..')) return null;
  const { rows } = await getControlPool().query<TenantRecord>(
    `SELECT t.id, t.slug, t.display_name, t.status, t.database_secret_ref
     FROM tenant_domains d
     JOIN tenants t ON t.id = d.tenant_id
     WHERE d.hostname = $1 AND d.verified_at IS NOT NULL
     LIMIT 1`,
    [host]
  );
  return rows[0] ?? null;
}

export interface ChannelAccountRecord {
  id: string;
  tenant_id: string;
  tenant_status: TenantStatus;
  channel: 'whatsapp' | 'instagram' | 'messenger';
  provider: 'waha' | 'meta_cloud' | 'instagram_graph' | 'messenger_graph';
  external_account_id: string;
  webhook_secret_hash: string | null;
  is_active: boolean;
}

/** Resolve the owning tenant for an inbound webhook channel account/session. Never trust payload tenantId. */
export async function resolveChannelAccount(
  provider: ChannelAccountRecord['provider'],
  externalAccountIdInput: string
): Promise<ChannelAccountRecord | null> {
  const externalAccountId = externalAccountIdInput.trim();
  if (!externalAccountId) return null;
  const { rows } = await getControlPool().query<ChannelAccountRecord>(
    `SELECT ca.id, ca.tenant_id, t.status AS tenant_status, ca.channel, ca.provider,
            ca.external_account_id, ca.webhook_secret_hash, ca.is_active
     FROM channel_accounts ca
     JOIN tenants t ON t.id = ca.tenant_id
     WHERE ca.provider = $1 AND ca.external_account_id = $2
     LIMIT 1`,
    [provider, externalAccountId]
  );
  return rows[0] ?? null;
}

/** Local development resolver. Production should inject a secret-manager-backed resolver. */
export function resolveLocalTenantDatabase(tenantId: string, secretRef: string, status: TenantStatus = 'active'): TenantContext {
  if (!/^[A-Z0-9_]{1,64}$/.test(secretRef)) throw new Error('Referência local de segredo inválida.');
  const databaseUrl = secretReferenceResolver(secretRef, tenantId);
  if (!databaseUrl) throw new Error(`Referência de banco do tenant não configurada: ${secretRef}`);
  return { tenantId, status, databaseUrl };
}
