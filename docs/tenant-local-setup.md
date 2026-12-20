# Setup local da fundação multi-tenant (sem migrar dados)

> **Estado:** fundação parcialmente implementada. Não use dados de pacientes/empresas nem implante em produção. A aplicação não provisiona bancos automaticamente. Webhooks Meta/WAHA respondem `503` até existir associação verificada canal→tenant.

## O que existe

- Um Postgres central para catálogo `tenants` e `tenant_domains`.
- Um banco Postgres operacional dedicado para cada empresa.
- `CONTROL_DATABASE_URL` aponta exclusivamente para o Postgres central.
- `TENANT_DATABASE_URL_<SECRET_REF>` aponta para o banco operacional do tenant.
- `LOCAL_TENANT_ID`, `LOCAL_TENANT_SLUG` e `LOCAL_TENANT_SECRET_REF` habilitam resolução de um único tenant para host local (`localhost`, `127.0.0.1`, `[::1]`).
- Workers exigem `tenantId`, consultam o catálogo central e não fazem fallback para `DATABASE_URL`.

## Preparar localmente

1. Faça backup do ambiente existente e **não reutilize como tenant** a base que recebeu seeds/dados anteriores sem plano de migração aprovado.
2. Crie dois bancos vazios separados no PostgreSQL local: um para controle e outro para o tenant de desenvolvimento. Para desenvolvimento, podem estar no mesmo servidor, mas devem ter nomes, usuários/credenciais e permissões separados.
3. No `.env` (não versionar), configure:

```dotenv
NODE_ENV=development
JWT_SECRET=<segredo aleatório com pelo menos 32 caracteres>
CONTROL_DATABASE_URL=<URL somente do banco de controle>
LOCAL_TENANT_ID=<UUID novo reservado para o tenant local>
LOCAL_TENANT_SLUG=local
LOCAL_TENANT_SECRET_REF=LOCAL_DEV
TENANT_DATABASE_URL_LOCAL_DEV=<URL somente do banco operacional desse tenant>
PG_CONTROL_POOL_MAX=5
PG_TENANT_POOL_MAX=5
```

A variável `DATABASE_URL` legada não é usada como fallback pelo cliente DB. Não a copie para `TENANT_DATABASE_URL_LOCAL_DEV` sem ter criado e verificado um banco operacional isolado.

4. Construa os pacotes antes da API:

```bash
npm ci
npm run build:shared
npm run build:db
```

5. A migration de controle só pode ser aplicada **depois de conferir que `CONTROL_DATABASE_URL` aponta para o banco vazio de controle**. É uma ação manual e altera schema:

```bash
npm run migrate --workspace=@omnihub/db -- control
```

6. A API tem `GET/POST /control/tenants`, protegida por `CONTROL_OPERATOR_TOKEN`; sem adapter de infraestrutura configurado, o POST retorna `503` e não provisiona nada. O fluxo de bootstrap do primeiro administrador e de consumo do convite ainda não está implementado, então tenants permanecem em `provisioning` e não podem receber tráfego normal. Não use SQL manual para forçar `active`.
7. Antes de usar a API, aplique as migrations operacionais somente no banco vazio e isolado do tenant, após revisar target/env:

```dotenv
MIGRATION_TENANT_ID=<mesmo UUID>
MIGRATION_TENANT_SLUG=local
MIGRATION_TENANT_SECRET_REF=LOCAL_DEV
```

```bash
npm run migrate --workspace=@omnihub/db -- tenant
```

8. O seed atual é legado e ainda não foi adaptado para tenancy. Não o execute contra produção nem contra banco contendo dados. A API não executa migration/seed no startup.

## Verificação antes de iniciar

- Confirme visualmente que as duas URLs são diferentes e apontam para bancos distintos.
- Confirme no catálogo que o tenant está ativo e a secret ref é `LOCAL_DEV`.
- Rode `npm run typecheck` e `npm run build:api`.
- Rode testes de DB/API disponíveis. Eles são testes unitários; **ainda não substituem** teste de isolamento real usando dois bancos de teste.
- Não inicie workers se `CONTROL_DATABASE_URL`/tenant DB não estiver configurado; jobs sem tenant devem falhar.

## O que ainda bloqueia uso real

- Adapter real de provisioning (cloud/local), secret manager e endpoint seguro de bootstrap/consumo do convite, com rate limiting e tenant ativo somente após credencial inicial confirmada.
- Migração segura da instalação/base existentes.
- `runSeed` adaptado ao banco de tenant e bootstrap de primeiro admin.
- Mapeamento verificado da conta Meta e sessão WAHA a tenants; webhooks ficam indisponíveis até isso.
- Testes de integração/isolamento cruzado em PostgreSQL, testes de jobs/outbox e operação de rotação de segredos.
- Escolha de cloud/secret manager, backups testados, RPO/RTO e revisão de privacidade antes de produção.
