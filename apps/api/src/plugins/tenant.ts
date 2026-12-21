import fp from 'fastify-plugin';
import type { FastifyRequest } from 'fastify';
import {
  ensureTenantMigrated,
  runWithTenant,
  resolveLocalTenantDatabase,
  resolveTenantByHost,
  resolveTenantBySlug,
} from '@omnihub/db';
import type { TenantContext, TenantStatus } from '@omnihub/db';

export interface RequestTenant {
  id: string;
  slug: string;
  status: TenantStatus;
  databaseSecretRef: string;
  context: TenantContext;
}
export type TenantResolver = (hostHeader: string) => Promise<RequestTenant | null>;

declare module 'fastify' { interface FastifyRequest { tenant: RequestTenant | null; } }

function localTenantForHost(hostHeader: string): RequestTenant | null {
  const host = hostHeader.trim().toLowerCase();
  const hostname = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.replace(/:\d+$/, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) return null;
  const slug = process.env.LOCAL_TENANT_SLUG?.trim().toLowerCase();
  const id = process.env.LOCAL_TENANT_ID;
  const secretRef = process.env.LOCAL_TENANT_SECRET_REF;
  if (!slug || !id || !secretRef || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) return null;
  try {
    const context = resolveLocalTenantDatabase(id, secretRef);
    return { id, slug, status: 'active', databaseSecretRef: secretRef, context };
  } catch { return null; }
}

export async function resolveRequestTenant(hostHeader: string): Promise<RequestTenant | null> {
  const host = hostHeader.trim().toLowerCase();
  const hostname = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.replace(/:\d+$/, '');
  const local = localTenantForHost(host);
  if (local) return local;
  const record = await resolveTenantByHost(host);
  if (record) {
    const context = resolveLocalTenantDatabase(record.id, record.database_secret_ref, record.status);
    return { id: record.id, slug: record.slug, status: record.status, databaseSecretRef: record.database_secret_ref, context };
  }
  const baseDomain = process.env.TENANT_BASE_DOMAIN?.trim().toLowerCase();
  if (!baseDomain || !hostname.endsWith(`.${baseDomain}`)) return null;
  const slug = hostname.slice(0, -(baseDomain.length + 1));
  const found = await resolveTenantBySlug(slug);
  if (!found) return null;
  const context = resolveLocalTenantDatabase(found.id, found.database_secret_ref, found.status);
  return { id: found.id, slug: found.slug, status: found.status, databaseSecretRef: found.database_secret_ref, context };
}

export const tenantPlugin = fp(async (app, options: { resolveTenant?: TenantResolver } = {}) => {
  app.decorateRequest('tenant', null);
  const resolver = options.resolveTenant ?? resolveRequestTenant;

  app.addHook('onRequest', async (request, reply) => {
    if (request.url === '/health' || request.url.startsWith('/webhooks/') || request.url.startsWith('/control/')) return;
    try {
      request.tenant = await resolver(request.headers.host ?? '');
    } catch (error) {
      request.log.error({ err: error }, 'tenant resolution failed');
      return reply.code(503).send({ error: 'Plano de controle indisponível.' });
    }
    if (!request.tenant) return reply.code(404).send({ error: 'Empresa não encontrada ou não configurada.' });
    if (request.tenant.status !== 'active') return reply.code(403).send({ error: 'Empresa indisponível.' });
    if (!options.resolveTenant && process.env.NODE_ENV !== 'test') {
      try {
        await ensureTenantMigrated(request.tenant.context);
      } catch (error) {
        request.log.error({ err: error, tenantId: request.tenant.id }, 'tenant schema migration failed');
        return reply.code(503).send({ error: 'Falha ao atualizar estrutura do banco da empresa.' });
      }
    }
  });

  // Wrap route handlers so AsyncLocalStorage scope encloses the entire handler and its awaits.
  app.addHook('onRoute', (routeOptions) => {
    if (routeOptions.url === '/health' || routeOptions.url.startsWith('/webhooks/') || routeOptions.url.startsWith('/control/')) return;
    const original = routeOptions.handler;
    routeOptions.handler = function tenantScopedHandler(request, reply) {
      if (!request.tenant) return reply.code(404).send({ error: 'Empresa não encontrada ou não configurada.' });
      return runWithTenant(request.tenant.context, () => original.call(this, request, reply));
    };
  });
});

export function isTenantRequest(request: FastifyRequest): request is FastifyRequest & { tenant: RequestTenant } {
  return request.tenant?.status === 'active';
}
