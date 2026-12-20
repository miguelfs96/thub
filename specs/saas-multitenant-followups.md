# Especificação — OmniHub SaaS multiempresa e follow-ups configuráveis

- **Data:** 2026-12-20
- **Status:** Plano aprovado pelo solicitante; execução em fases (A → G).
- **Substitui:** [saas-multitenant-clinical-followups.md](saas-multitenant-clinical-followups.md) (clínica passa a ser apenas um perfil opcional de segmento).

## 1. Visão e decisões confirmadas

| Tema | Decisão |
|---|---|
| Modelo | SaaS multiempresa, **um banco PostgreSQL por tenant**, catálogo central de controle |
| Segmentos iniciais | **Barbearias** e **restaurantes**, além do perfil **genérico**. Clínica é perfil opcional |
| Canais (ordem) | **WhatsApp** (WAHA + Meta Cloud) → **Instagram** → **Facebook (Messenger)** sobre a inbox existente. E-mail e LinkedIn ficam fora do escopo atual |
| Follow-up | Configurável e amigável no modelo **Quando → Esperar → Se → Então**, com perfis de segmento em dados (não código) |
| IA no follow-up | Envio sem revisão permitido apenas por **opt-in do tenant e da regra**, exclusivo para mensagens geradas pelo gatilho de follow-up, com guardrails e kill switch |
| Domínios | Domínio base **`tdeti.com.br`** configurável (`PLATFORM_BASE_DOMAIN` / control plane). Tenant usa subdomínio ou domínio próprio verificado |
| Cobrança | Externa por enquanto; control plane mantém `status`, `plan_label` e cotas manuais |
| Hospedagem e backup | VPS **Contabo** (Docker Compose no servidor). Backup em armazenamento **S3-compatível** criptografado por tenant |
| Capacidade inicial | `max_tenants_per_node = 4` (editável no control plane; alerta em 80%) |
| Administradores da plataforma | Tabela `platform_users` separada dos tenants; papéis `OWNER`, `ADMIN`, `SUPPORT`; convite + 2FA (TOTP) em `admin.<dominio-base>` |
| Acesso de suporte (impersonation) | Permitido com motivo obrigatório, prazo curto, banner visível, ações sensíveis bloqueadas por padrão, auditoria imutável visível ao admin do tenant, e opção de aprovação prévia por tenant |
| CI e testes | **GitHub Actions** em `miguelfs96/thub` (Node 22 + Postgres service container). Sem Docker local |
| Dados reais | Ainda não existem; não há migração de legado |

## 2. Arquitetura

- **Plano de controle (`CONTROL_DATABASE_URL`):** `tenants`, `tenant_domains`, `tenant_integrations`, `platform_users`, `control_audit_events`, configurações globais (`base_domain`, `max_tenants_per_node`).
- **Plano de dados (um banco por tenant):** resolvido exclusivamente por host/credencial autenticada e confirmado no JWT; **fail-closed**, sem fallback para `DATABASE_URL`.
- **Contratos de job e realtime:** carregam `tenantId` obrigatório; workers (`inbox`, `ai`, `followup`, `outbound`) rejeitam jobs sem tenant ou de tenant suspenso.
- **Abstração multicanal (`ChannelAdapter`):** cada conta de canal pertence a um tenant (`channel_accounts`), incluindo o provedor WhatsApp (`waha` ou `meta_cloud`), sem variável global de processo.

## 3. Follow-up genérico (Quando → Esperar → Se → Então)

- **Gatilhos (`business_events` + `event_types`):** eventos internos (mensagem sem resposta, mudança de etapa Kanban, tarefa concluída) ou externos (API/webhook com chave por tenant).
- **Espera:** atraso relativo ou próximo horário útil no fuso IANA configurado.
- **Condições:** filtros sobre contato, tags, etapa, canal e atributos personalizados (`contact_attributes`).
- **Ações:** texto fixo, template aprovado WhatsApp, mensagem gerada por IA (`review` por padrão; `auto` só com opt-in e guardrails), mover etapa Kanban, criar tarefa, abrir caso humano.
- **Parada:** resposta do contato, evento cancelado, opt-out/consentimento revogado, mudança de etapa ou pausa da regra.
- **Segurança de envio:** consentimento por contato e por canal (`consents`), janela de 24h da Meta sem fallback para texto livre, idempotência por `(regra, evento)`, limite diário por tenant, conteúdo externo tratado como dado não confiável.
- **Perfis de segmento (dados):**
  - **Barbearia:** agendamento criado, atendimento concluído, no-show, inatividade; lembrete 2h antes, pós-corte, retorno 30 dias, reativação, aniversário.
  - **Restaurante:** reserva criada/concluída, pedido entregue, inatividade; confirmação, pesquisa pós-visita, cupom de retorno, reativação, promoção com opt-in.
  - **Genérico:** sem resposta 24h, pós-venda, reengajamento.
  - **Clínica (opcional):** consulta/procedimento concluído, com cuidados adicionais de dado sensível (LGPD).

## 4. Critérios de pronto por fase

| Fase | Escopo | Pronto quando |
|---|---|---|
| A | Higiene, specs genéricas, `MEMORY.md`, GitHub Actions CI, commits por fatia | Push aciona o CI e ele passa; branch protegida |
| B | Testes de isolamento em Postgres real (migrations 007–009) | Isolamento A/B, suspensão, host/token divergente e job sem tenant passam no CI |
| C | Provisionamento, bootstrap por convite, verificação de domínio, `platform_users` (2FA + auditoria), impersonation, `max_tenants_per_node` | Provisiona do zero e ativa só após credencial consumida; RBAC/auditoria de plataforma testados |
| D | `ChannelAdapter`, `channel_accounts` (provedor por conta), webhooks WhatsApp/Instagram/Facebook | Vínculo autenticado por tenant, sem cross-tenant; 503 removido |
| E | Motor de eventos e follow-up genérico + perfis barbearia, restaurante e genérico | Evento → regra → execução → envio/revisão com consentimento, janela, DST e idempotência |
| F | UI amigável: galeria de modelos, construtor visual, simulação, fila de revisão, painel | Fluxos principais funcionando com E2E leves no CI |
| G | Backup S3 + restauração testada, deploy Contabo por CI, observabilidade, carga, exportação/exclusão LGPD | Métricas e restauração validadas; teto por VPS confirmado |

## 5. Regras de execução

1. Uma fase por vez, encerrando com CI verde e resumo para validação antes da próxima.
2. Nunca rodar `db:migrate`/`db:seed` contra bancos que não sejam de teste; zero fallback para `DATABASE_URL`.
3. Mudanças de contrato de job são versionadas, com deploy coordenado de workers.
4. Qualquer necessidade insegura ou fora do escopo interrompe a execução para revisão.
