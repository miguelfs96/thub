import Fastify from 'fastify';
import cors from '@fastify/cors';
import type { HealthResponse } from '@omnihub/shared';
import { authPlugin } from './plugins/auth.js';
import { tenantPlugin, type TenantResolver } from './plugins/tenant.js';
import { authRoutes } from './routes/auth.js';
import { teamRoutes } from './routes/team.js';
import { providerRoutes } from './routes/providers.js';
import { agentRoutes } from './routes/agents.js';
import { toolRoutes } from './routes/tools.js';
import { routerRoutes } from './routes/routers.js';
import { followupRoutes } from './routes/followups.js';
import { knowledgeRoutes } from './routes/knowledge.js';
import { caseRoutes } from './routes/cases.js';
import { conversationRoutes } from './routes/conversations.js';
import { webhookRoutes } from './routes/webhooks.js';
import { eventRoutes } from './routes/events.js';
import { whatsappRoutes } from './routes/whatsapp.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { crmRoutes } from './routes/crm.js';
import { contactRoutes } from './routes/contacts.js';
import { catalogRoutes } from './routes/catalog.js';
import { settingsRoutes } from './routes/settings.js';
import { appointmentRoutes } from './routes/appointments.js';
import { controlTenantRoutes, type TenantProvisioningAdapter } from './routes/control-tenants.js';

export interface BuildAppOptions {
  logger?: boolean;
  resolveTenant?: TenantResolver;
  tenantProvisioningAdapter?: TenantProvisioningAdapter;
}

export async function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({
    logger: options.logger ?? true,
  });

  await app.register(cors, {
    origin: process.env.CORS_ORIGIN ?? true,
    credentials: true,
  });

  await app.register(tenantPlugin, { resolveTenant: options.resolveTenant });
  await app.register(authPlugin);

  app.get('/health', async (): Promise<HealthResponse & { database: 'connected' | 'disconnected' }> => ({
    status: process.env.CONTROL_DATABASE_URL ? 'ok' : 'degraded',
    service: 'omnihub-api',
    database: process.env.CONTROL_DATABASE_URL ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
    version: '0.1.0',
  }));

  await app.register(authRoutes);
  await app.register(teamRoutes);
  await app.register(providerRoutes);
  await app.register(agentRoutes);
  await app.register(toolRoutes);
  await app.register(routerRoutes);
  await app.register(followupRoutes);
  await app.register(knowledgeRoutes);
  await app.register(caseRoutes);
  await app.register(conversationRoutes);
  await app.register(webhookRoutes);
  await app.register(eventRoutes);
  await app.register(whatsappRoutes);
  await app.register(dashboardRoutes);
  await app.register(crmRoutes);
  await app.register(contactRoutes);
  await app.register(catalogRoutes);
  await app.register(settingsRoutes);
  await app.register(appointmentRoutes);
  await app.register(controlTenantRoutes, { provisioningAdapter: options.tenantProvisioningAdapter });

  return app;
}
