import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { closePool, withTransaction } from './client.js';

const __filename = fileURLToPath(import.meta.url);

const NATIVE_TOOLS = [
  {
    name: 'pause_and_open_case',
    description:
      'Pausa imediatamente a atuação automática da IA nesta conversa e abre um caso estruturado para o atendente humano quando não houver resposta confiável na base ou houver exceção de negócio.',
    inputSchema: {
      type: 'object',
      required: ['reason', 'context_summary', 'agent_question'],
      properties: {
        reason: {
          type: 'string',
          enum: ['no_knowledge', 'cannot_complete_task', 'tool_error', 'user_requested_human'],
        },
        context_summary: { type: 'string' },
        agent_question: { type: 'string' },
        suggested_reply: { type: 'string' },
      },
    },
  },
  {
    name: 'transfer_to_human_queue',
    description: 'Transfere a conversa diretamente para uma fila de atendimento humano.',
    inputSchema: {
      type: 'object',
      required: ['queue_name'],
      properties: {
        queue_name: { type: 'string' },
        note: { type: 'string' },
      },
    },
  },
  {
    name: 'transfer_to_ai_agent',
    description: 'Transfere a conversa para outro agente de IA especializado.',
    inputSchema: {
      type: 'object',
      required: ['agent_name'],
      properties: {
        agent_name: { type: 'string' },
        reason: { type: 'string' },
      },
    },
  },
  {
    name: 'update_contact_info',
    description: 'Atualiza nome, telefone ou metadados do contato.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        phone: { type: 'string' },
        metadata: { type: 'object' },
      },
    },
  },
  {
    name: 'add_conversation_tag',
    description: 'Adiciona uma tag de classificação ao contato/conversa.',
    inputSchema: {
      type: 'object',
      required: ['tag'],
      properties: {
        tag: { type: 'string' },
      },
    },
  },
  {
    name: 'schedule_followup',
    description: 'Agenda uma cadência de follow-up caso o cliente não responda.',
    inputSchema: {
      type: 'object',
      required: ['rule_name'],
      properties: {
        rule_name: { type: 'string' },
      },
    },
  },
  {
    name: 'close_conversation',
    description: 'Encerra a conversa após confirmação de resolução com o cliente.',
    inputSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
      },
    },
  },
  {
    name: 'move_kanban_stage',
    description:
      'Cria ou move o card da conversa atual para uma etapa do funil Kanban CRM (ex.: Novo Lead, Em Qualificação, Proposta Enviada, Negociação, Ganho, Perdido).',
    inputSchema: {
      type: 'object',
      required: ['stage_name'],
      properties: {
        stage_name: { type: 'string' },
        title: { type: 'string' },
        value_reais: { type: 'number' },
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'search_business_catalog',
    description:
      'Consulta o catálogo oficial de serviços, exames, procedimentos ou produtos da empresa (incluindo preparo/jejum, prazos, modalidade/atendimento em casa, valores e links oficiais).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        home_service_only: { type: 'boolean' },
      },
    },
  },
] as const;

export async function runSeed(): Promise<void> {
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@omnihub.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123';
  const passwordHash = await bcrypt.hash(adminPassword, 10);

  await withTransaction(async (client) => {
    // 1. Usuário ADMIN padrão
    const adminRes = await client.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'ADMIN')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      ['Administrador', adminEmail, passwordHash]
    );
    const adminId = adminRes.rows[0].id;

    // 2. Filas padrão
    const defaultQueues = [
      { name: 'Triagem', description: 'Fila inicial de atendimento e casos gerais' },
      { name: 'Comercial', description: 'Orçamentos, vendas e negociações' },
      { name: 'Suporte Técnico', description: 'Dúvidas técnicas e resolução de incidentes' },
      { name: 'Pós-venda', description: 'Acompanhamento, trocas e relacionamento' },
    ];

    let triagemQueueId: string | null = null;

    for (const q of defaultQueues) {
      const qRes = await client.query<{ id: string }>(
        `INSERT INTO queues (name, description)
         VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description
         RETURNING id`,
        [q.name, q.description]
      );
      if (q.name === 'Triagem') {
        triagemQueueId = qRes.rows[0].id;
      }
      await client.query(
        `INSERT INTO queue_members (queue_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [qRes.rows[0].id, adminId]
      );
    }

    // 3. Tools Nativas (Built-in)
    const coreToolIds: string[] = [];
    for (const tool of NATIVE_TOOLS) {
      const tRes = await client.query<{ id: string }>(
        `INSERT INTO ai_tools (name, description, tool_type, config_json, input_schema_json)
         VALUES ($1, $2, 'builtin', '{}'::jsonb, $3::jsonb)
         ON CONFLICT (name) DO UPDATE
           SET description = EXCLUDED.description,
               input_schema_json = EXCLUDED.input_schema_json
         RETURNING id`,
        [tool.name, tool.description, JSON.stringify(tool.inputSchema)]
      );
      if (
        tool.name === 'pause_and_open_case' ||
        tool.name === 'move_kanban_stage' ||
        tool.name === 'update_contact_info' ||
        tool.name === 'search_business_catalog'
      ) {
        coreToolIds.push(tRes.rows[0].id);
      }
    }

    // 4. Agente de Triagem Modelo (caso ainda não exista agente padrão)
    const existingAgent = await client.query<{ id: string }>(
      `SELECT id FROM ai_agents WHERE is_default = TRUE LIMIT 1`
    );

    if (existingAgent.rowCount === 0) {
      const agentRes = await client.query<{ id: string }>(
        `INSERT INTO ai_agents (
          name,
          description,
          model_name,
          temperature,
          system_prompt,
          pause_criteria,
          pause_transition_message,
          fallback_queue_id,
          is_default,
          is_active
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, TRUE)
        RETURNING id`,
        [
          'Triagem Geral',
          'Recepção omnichannel responsável por acolher o cliente, qualificar a demanda, agendar horários e encaminhar para a equipe.',
          'gpt-4o-mini',
          0.3,
          'Você atua exclusivamente na recepção e triagem inicial da empresa. Acolha o cliente com cordialidade, entenda o que ele precisa, colete os dados básicos (nome e resumo objetivo da solicitação), responda apenas dúvidas institucionais da base de conhecimento, realize agendamentos quando solicitado e encaminhe qualquer resolução de problema ou análise técnica/comercial para a equipe humana.',
          'Nunca tente resolver, diagnosticar ou dar soluções para o problema do cliente por conta própria. Assim que recepcionar e entender a demanda que exige atuação da equipe, ou quando não encontrar informação na base RAG ou o cliente pedir um atendente, acione pause_and_open_case com o resumo completo.',
          'Perfeito! Já anotei todos os detalhes e encaminhei seu atendimento para nossa equipe responsável dar continuidade.',
          triagemQueueId,
        ]
      );

      for (const toolId of coreToolIds) {
        await client.query(
          `INSERT INTO ai_agent_tools (agent_id, tool_id)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [agentRes.rows[0].id, toolId]
        );
      }
    }

    // 5. Etapas padrão do Funil Kanban (se vazio)
    const existingStages = await client.query<{ id: string }>(
      'SELECT id FROM crm_stages LIMIT 1'
    );
    if (existingStages.rowCount === 0) {
      const defaultStages = [
        {
          name: 'Novo Lead',
          position: 1,
          color: '#126B55',
          aiCriteria: 'Primeiro contato recebido; cliente ainda não detalhou o que precisa.',
          isWon: false,
          isLost: false,
        },
        {
          name: 'Em Qualificação',
          position: 2,
          color: '#0EA5E9',
          aiCriteria:
            'Cliente em recepção/triagem: já começou a explicar sua necessidade, dúvida ou solicitação.',
          isWon: false,
          isLost: false,
        },
        {
          name: 'Proposta Enviada',
          position: 3,
          color: '#F59E0B',
          aiCriteria:
            'Demanda qualificada na recepção, agendamento solicitado/realizado ou encaminhada para atendimento da equipe.',
          isWon: false,
          isLost: false,
        },
        {
          name: 'Negociação',
          position: 4,
          color: '#8B5CF6',
          aiCriteria:
            'Cliente avaliando condições, confirmando detalhes finais ou em tratativa com o especialista.',
          isWon: false,
          isLost: false,
        },
        {
          name: 'Ganho',
          position: 5,
          color: '#16A34A',
          aiCriteria: 'Atendimento/agendamento confirmado com sucesso ou negócio fechado.',
          isWon: true,
          isLost: false,
        },
        {
          name: 'Perdido',
          position: 6,
          color: '#DC2626',
          aiCriteria:
            'Cliente desistiu, cancelou sem reagendar ou informou que não tem mais interesse.',
          isWon: false,
          isLost: false,
        },
      ];
      for (const st of defaultStages) {
        await client.query(
          `INSERT INTO crm_stages (name, position, color, ai_criteria, is_won, is_lost)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [st.name, st.position, st.color, st.aiCriteria, st.isWon, st.isLost]
        );
      }
    }

    // 6. Respostas Rápidas modelo
    const defaultReplies = [
      {
        shortcut: '/oi',
        title: 'Boas-vindas',
        content: 'Olá! Seja muito bem-vindo(a)! Como posso ajudar você hoje?',
      },
      {
        shortcut: '/horario',
        title: 'Horário de Atendimento',
        content: 'Nosso atendimento funciona de segunda a sexta, das 08h às 18h.',
      },
      {
        shortcut: '/pix',
        title: 'Dados para Pagamento',
        content: 'Para finalizar via PIX, me confirme seu e-mail ou CPF que já envio o código.',
      },
    ];
    for (const qr of defaultReplies) {
      await client.query(
        `INSERT INTO quick_replies (shortcut, title, content)
         VALUES ($1, $2, $3)
         ON CONFLICT (shortcut) DO NOTHING`,
        [qr.shortcut, qr.title, qr.content]
      );
    }
  });

  console.log(`[db:seed] Seed concluído. Admin: ${adminEmail}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runSeed()
    .then(() => closePool())
    .catch(async (err) => {
      console.error('[db:seed] Erro ao executar seed:', err);
      await closePool();
      process.exit(1);
    });
}
