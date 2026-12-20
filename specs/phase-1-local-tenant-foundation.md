# Plano de implementação — Fase 1 local: fundação multi-tenant

- **Status:** Aprovado pelo solicitante em 2026-12-20; implementação parcial em andamento, não aprovada para produção.
- **Pré-requisito:** dependências instaladas via lockfile; baseline typecheck/build/testes capturada.
- **Não incluído:** cloud, provisionamento real de banco, migração de dados atuais, integração de agenda/prontuário, operação de tenants de produção.

## Escopo fechado

1. Adicionar modelo e validação puros de contexto de tenant; rotas API passam a resolver contexto autenticado sem aceitar tenant do payload.
2. Adicionar registro de controle de tenants/domínios e resolução de banco por configuração de secret-ref fornecida pelo ambiente local; nenhum valor padrão inseguro/fallback para banco operacional deve permitir cross-tenant.
3. Criar pool de banco por tenant com limites, lifecycle e testes unitários; manter APIs para query/transação compatíveis ou migrar callers de forma atômica e explícita.
4. Propagar `tenantId` nas interfaces compartilhadas de InboxEventJob, AiExecutionJob, FollowupJob, OutboundMessageJob e RealtimeEvent; atualizar todos os producers/consumers encontrados. Jobs sem tenant são rejeitados.
5. Adaptar login para resolver tenant por host/slug configurado e consultar usuário somente no banco desse tenant; JWT inclui tenantId, sem segredo de conexão.
6. Aplicar proteção de tenant em requisições operacionais e workers, com suspensão falhando fechado.
7. Testes: resolução de host, tenant ausente/inativo, token/host divergente, isolamento A/B, job sem tenant, workers e regressão local. Não conectar ao banco atual.

## Critérios de aceite

- Todos os critérios AC-1 a AC-4 da especificação principal aplicáveis à fase local têm testes automatizados.
- `npm run build:shared && npm run build:db && npm run typecheck && npm run test:db && npm run build:api && npm run build:web` passam.
- Nenhum teste depende de serviço/banco externo; não rodar `db:migrate`, `db:seed` nem iniciar workers contra credenciais locais existentes.
- Busca estática confirma todos os producers/consumers de job foram atualizados e nenhuma rota operacional mantém acesso a banco default sem tenant.
- Rollback: reverter commit da fase em ambiente local; nenhum dado persistente foi migrado/modificado. Alterações de contrato de job são versionadas e deployment coordenado de workers é obrigatório.

## Estado real da implementação (2026-12-20)

- Feito: pools/contexto de tenant com falha fechada; schema de catálogo central (migration ainda não aplicada); resolver host/local; JWT inclui tenant; validação token/tenant; wrapper de rota com AsyncLocalStorage; contratos de job/realtime carregam tenant; workers inbox/AI/follow-up/outbound consultam catálogo e executam dentro do banco do tenant; realtime em canais por tenant; webhooks Meta/WAHA bloqueados com 503 até existir vínculo autenticado conta/sessão→tenant; API não faz auto-migrate/seed no startup.
- Não feito: adapter idempotente de provisionamento cloud/local; endpoint seguro de bootstrap/consumo do convite (com rate limiting); ativação do tenant só após credencial inicial consumida; challenge de verificação de domínio; cadastro operacional do primeiro tenant; migração dos dados existentes; associação real de canais; rotas CRUD testadas contra PostgreSQL; ambiente de integração com dois bancos; workflow clínico e follow-ups por evento. O endpoint control-plane responde 202 com token one-time e tenant segue provisioning; nenhum host fica verificado. O worker de follow-up aceita apenas fixed_text validado dentro da janela; ai_generated/template seguem para needs_review sem enviar. As migrations não foram aplicadas.
- Risco de compatibilidade: instalação single-tenant existente que dependia de `DATABASE_URL` não funciona automaticamente. Não criar fallback para esse URL. A stack deve permanecer parada para operações até cadastro/secret refs de tenant serem provisionados.
- Testes atuais validam lógica pura, filtros e contratos; não provam isolamento com PostgreSQL real nem comportamento de migrations contra a versão suportada.

## Plano por fatias

A. abstrações testáveis e contratos; B. registro/resolvedor/pools; C. auth e contexto HTTP; D. filas/workers/realtime; E. provisionamento/migração do ambiente local; F. webhooks clínicos/canais; G. testes de isolamento com PostgreSQL de teste. Cada fatia roda testes relevantes antes da seguinte. Se exigir incompatibilidade ou fallback inseguro, parar e revisar escopo.