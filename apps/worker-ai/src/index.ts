import { generateText, stepCountIs, type ModelMessage } from 'ai';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { decryptSecret, query, withTenantJob } from '@omnihub/db';
import {
  QUEUE_NAMES,
  tenantRealtimeChannel,
  type AiExecutionJob,
  type AiProviderType,
  type ChannelType,
  type OutboundMessageJob,
} from '@omnihub/shared';
import { createLanguageModel } from './providers.js';
import { searchAgentKnowledge } from './rag.js';
import { buildAgentTools, executeMoveKanbanStage, searchCatalogItems } from './tools.js';
import { normalizeAiPacing, sanitizeCustomerReply, splitMessageIntoChunks } from './pacing.js';

function normalizeToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
const publisher = new Redis(redisUrl, { maxRetriesPerRequest: null });
const outboundQueue = new Queue<OutboundMessageJob>(QUEUE_NAMES.OUTBOUND_MESSAGES, { connection });

interface AgentRow {
  id: string;
  name: string;
  provider_id: string | null;
  model_name: string;
  temperature: string | number;
  system_prompt: string;
  pause_criteria: string | null;
  fallback_queue_id: string | null;
  pause_transition_message: string | null;
  max_steps: number;
}

interface ProviderRow {
  id: string;
  provider_type: AiProviderType;
  encrypted_api_key: string;
  base_url: string | null;
  default_model: string;
}

const worker = new Worker<AiExecutionJob>(
  QUEUE_NAMES.AI_EXECUTION,
  async (job) => withTenantJob(job.data.tenantId, async () => {
    const { conversationId, agentId, humanInstruction, tenantId } = job.data;
    const startedAt = Date.now();

    // 1. Verificar se conversa ainda está ativa para IA
    const { rows: convRows } = await query<{
      id: string;
      contact_id: string;
      contact_name: string | null;
      is_group: boolean;
      status: string;
      channel: ChannelType;
      external_id: string;
    }>(
      `SELECT c.id,
              c.contact_id,
              COALESCE(ct.name, ct.phone, ct.external_id) AS contact_name,
              COALESCE(ct.is_group, FALSE) AS is_group,
              c.status,
              c.channel,
              ct.external_id
       FROM conversations c
       JOIN contacts ct ON ct.id = c.contact_id
       WHERE c.id = $1`,
      [conversationId]
    );
    const conv = convRows[0];
    if (!conv || conv.status !== 'ai_active') {
      console.log(`[worker-ai] Execução ignorada: conversa ${conversationId} em status=${conv?.status}`);
      return;
    }

    // 2. Carregar agente e provider
    const { rows: agentRows } = await query<AgentRow>(
      'SELECT * FROM ai_agents WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [agentId]
    );
    const agent = agentRows[0];
    if (!agent) return;

    const { rows: providerRows } = await query<ProviderRow>(
      agent.provider_id
        ? 'SELECT * FROM ai_providers WHERE id = $1 AND is_active = TRUE'
        : 'SELECT * FROM ai_providers WHERE is_active = TRUE ORDER BY is_fallback ASC, created_at ASC LIMIT 1',
      agent.provider_id ? [agent.provider_id] : []
    );

    const primaryProvider = providerRows[0];
    if (!primaryProvider) {
      throw new Error('Nenhum provider de IA ativo configurado para executar o agente.');
    }

    const { rows: fallbackRows } = await query<ProviderRow>(
      'SELECT * FROM ai_providers WHERE is_active = TRUE AND is_fallback = TRUE AND id <> $1 LIMIT 1',
      [primaryProvider.id]
    );
    const fallbackProvider = fallbackRows[0];

    // 3. Carregar histórico recente de mensagens (incluindo metadata_json para destacar orientações humanas)
    const { rows: msgRows } = await query<{
      sender_type: 'contact' | 'ai' | 'human' | 'system';
      content: string;
      metadata_json?: { source?: string } | null;
    }>(
      `SELECT sender_type, content, metadata_json
       FROM messages
       WHERE conversation_id = $1
       ORDER BY created_at DESC
       LIMIT 16`,
      [conversationId]
    );
    const orderedMsgs = [...msgRows].reverse();
    const lastContactMsg = [...orderedMsgs].reverse().find((m) => m.sender_type === 'contact')?.content ?? '';

    // 4. Buscar contexto RAG
    const ragChunks = await searchAgentKnowledge(agent.id, lastContactMsg);
    const ragContext = ragChunks.length
      ? `\n\n### Base de Conhecimento (RAG)\n${ragChunks
          .map((c) => `- [${c.source_title}]: ${c.content}`)
          .join('\n')}`
      : '';

    const instructionContext = humanInstruction
      ? `\n\n### PRIORIDADE MÁXIMA — Orientação Oficial do Atendente Humano\nO responsável humano acabou de responder ao caso pausado com a seguinte orientação oficial:\n"${humanInstruction}"\n\nREGRAS OBRIGATÓRIAS:\n1. Responda DIRETAMENTE ao cliente agora usando esta informação de forma natural e clara.\n2. NÃO mencione que houve uma pausa interna ou "orientação humana".\n3. NÃO chame pause_and_open_case novamente para esta mesma dúvida — ela já foi esclarecida pelo humano acima.`
      : '';

    // Contexto dinâmico do Funil Kanban CRM + Perfil de Ecossistema & Catálogo Oficial da Empresa
    const [
      { rows: stageRows },
      { rows: aiControlRows },
      { rows: businessProfileRows },
      { rows: catalogCountRows },
      matchedCatalogItems,
    ] = await Promise.all([
      query<{
        id: string;
        name: string;
        position: number;
        ai_criteria: string | null;
        is_won: boolean;
        is_lost: boolean;
      }>(
        'SELECT id, name, position, ai_criteria, is_won, is_lost FROM crm_stages ORDER BY position ASC, created_at ASC'
      ),
      query<{ value_json: Record<string, unknown> }>(
        "SELECT value_json FROM system_settings WHERE key = 'ai_control' LIMIT 1"
      ),
      query<{ value_json: Record<string, string> }>(
        "SELECT value_json FROM system_settings WHERE key = 'business_profile' LIMIT 1"
      ).catch(() => ({ rows: [] as Array<{ value_json: Record<string, string> }> })),
      query<{ total: number }>(
        'SELECT COUNT(*)::int AS total FROM catalog_items WHERE is_active = TRUE'
      ).catch(() => ({ rows: [{ total: 0 }] })),
      searchCatalogItems(lastContactMsg, { limit: 8 }).catch(() => []),
    ]);

    const bizProfile = businessProfileRows[0]?.value_json ?? {};
    const catalogPluralLabel = bizProfile.catalog_label_plural || 'Serviços & Produtos';
    const reqLabel = bizProfile.requirement_label || 'Requisitos / Preparo';
    const turnLabel = bizProfile.turnaround_label || 'Prazo / Duração';
    const modLabel = bizProfile.modality_label || 'Modalidade';
    const homeLabel = bizProfile.home_service_label || 'Atendimento em casa';
    const customReceptionGuidelines = bizProfile.custom_reception_guidelines?.trim() || '';
    const totalCatalogCount = catalogCountRows[0]?.total ?? 0;

    const catalogContext =
      totalCatalogCount > 0 || customReceptionGuidelines
        ? `\n\n### Perfil do Ecossistema & Catálogo Oficial (${catalogPluralLabel})
${bizProfile.business_name ? `- Empresa: ${bizProfile.business_name}\n` : ''}- Itens ativos cadastrados no catálogo: ${totalCatalogCount} (use sempre a tool \`search_business_catalog\` para consultar ${catalogPluralLabel.toLowerCase()}, ${reqLabel.toLowerCase()}, ${turnLabel.toLowerCase()}, ${modLabel.toLowerCase()} e links oficiais).
${customReceptionGuidelines ? `- Diretriz específica deste ramo: ${customReceptionGuidelines}\n` : ''}${
            matchedCatalogItems.length > 0
              ? `Itens do catálogo relacionados à mensagem atual:\n${matchedCatalogItems
                  .map((item) => {
                    const parts = [
                      `**${item.name}**`,
                      item.requirement_text ? `${reqLabel}: ${item.requirement_text}` : '',
                      item.turnaround_text ? `${turnLabel}: ${item.turnaround_text}` : '',
                      item.modality
                        ? `${modLabel}: ${item.modality}`
                        : item.home_service
                          ? `${homeLabel}: Sim`
                          : '',
                      typeof item.price_cents === 'number'
                        ? `Valor: ${(item.price_cents / 100).toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                          })}`
                        : '',
                      item.external_url ? `Link: ${item.external_url}` : '',
                    ].filter(Boolean);
                    return `- ${parts.join(' | ')}`;
                  })
                  .join('\n')}`
              : ''
          }`
        : '';

    let currentDealStageId: string | null = null;
    let currentDealStageName: string | null = null;
    let currentDealNotes: string | null = null;

    if (!conv.is_group && stageRows.length > 0) {
      const { rows: existingDeals } = await query<{
        id: string;
        stage_id: string;
        conversation_id: string | null;
        notes: string | null;
      }>(
        `SELECT id, stage_id, conversation_id, notes
         FROM crm_deals
         WHERE conversation_id = $1 OR contact_id = $2
         ORDER BY (conversation_id = $1) DESC, updated_at DESC
         LIMIT 1`,
        [conversationId, conv.contact_id]
      );

      if (existingDeals[0]) {
        currentDealStageId = existingDeals[0].stage_id;
        currentDealNotes = existingDeals[0].notes;
        currentDealStageName =
          stageRows.find((s) => s.id === existingDeals[0].stage_id)?.name ?? null;

        if (!existingDeals[0].conversation_id) {
          await query(
            'UPDATE crm_deals SET conversation_id = $1, updated_at = NOW() WHERE id = $2',
            [conversationId, existingDeals[0].id]
          );
        }
      } else {
        const entryStage =
          stageRows.find((s) => !s.is_won && !s.is_lost) ?? stageRows[0];
        const initialNote = lastContactMsg ? lastContactMsg.slice(0, 240) : null;
        await executeMoveKanbanStage(conversationId, entryStage.name, {
          title: conv.contact_name ?? 'Novo Atendimento',
          notes: initialNote ?? undefined,
          tenantId,
          publisher,
        });
        currentDealStageId = entryStage.id;
        currentDealStageName = entryStage.name;
        currentDealNotes = initialNote;
      }
    }

    const aiControlRaw = aiControlRows[0]?.value_json ?? {};
    const guardrailsRaw = (aiControlRaw.guardrails as Record<string, boolean> | undefined) ?? {};
    const receptionOnlyEnabled = guardrailsRaw.reception_only !== false;

    const receptionRoleBlock = receptionOnlyEnabled
      ? `\n\n### PAPEL ESTRITO DE RECEPÇÃO E TRIAGEM (REGRA MÁXIMA — QUALQUER RAMO DE EMPRESA)
- Sua função é **EXCLUSIVAMENTE recepcionar, acolher, entender a necessidade, coletar informações básicas, agendar horários (quando aplicável) e encaminhar para a equipe humana responsável**.
- **PROIBIDO TENTAR RESOLVER O PROBLEMA DO CLIENTE:** independentemente do ramo da empresa (TI, clínica, consultoria, comércio, serviços, jurídico, manutenção, restaurante, barbearia etc.), **JAMAIS** tente solucionar o problema por conta própria, dar passo a passo técnico, sugerir correções/gambiarras, fazer diagnósticos, interpretar sintomas/erros, dar consultoria especializada ou negociar exceções.
- Mesmo que você conheça uma possível solução no seu conhecimento geral, **NÃO explique como resolver**. Apenas acolha, confirme que entendeu o relato, faça no máximo perguntas curtas de triagem (ex.: nome, resumo do problema/solicitação ou preferência de horário) e direcione:
  1. Se o cliente quiser **marcar, remarcar ou consultar horário/reunião/atendimento**, use \`check_available_slots\` e \`schedule_appointment\` (ou \`reschedule_appointment\` / \`cancel_appointment\`).
  2. Se o cliente trouxer **um problema para resolver, suporte, análise, orçamento específico ou decisão humana** (e não houver orientação oficial humana prévia abaixo resolvendo este ponto), chame \`pause_and_open_case\` com um resumo claro do caso para a equipe assumir.
  3. Só responda diretamente informações institucionais e dados oficiais cadastrados no **Catálogo Oficial (\`search_business_catalog\`)** ou na **Base de Conhecimento (RAG)** (ex.: preparo/jejum, prazo de entrega/resultado, se atende em casa/modalidade, valor tabelado, link oficial, endereço e horário de funcionamento) ou que já tenham sido respondidas em **Orientação Oficial do Atendente Humano** abaixo.`
      : '';

    const guardrailRules: string[] = [
      '- Nunca insista com quem pediu para parar ou cancelar contato.',
      '- Nunca afirme um agendamento, alteração ou registro que a ferramenta não confirmou.',
      '- Nunca prometa atendimento humano sem chamar pause_and_open_case.',
    ];
    if (receptionOnlyEnabled) {
      guardrailRules.push(
        '- Nunca tente resolver, diagnosticar ou ensinar o cliente a consertar/solucionar o problema: limite-se a recepcionar, qualificar, agendar ou encaminhar via pause_and_open_case.'
      );
    }
    if (guardrailsRaw.no_price_promises !== false) {
      guardrailRules.push('- Nunca prometa preço, desconto ou prazo por conta própria.');
    }
    if (guardrailsRaw.no_unconfirmed_schedule !== false) {
      guardrailRules.push('- Nunca ofereça ou confirme horário sem checar a agenda com as tools de agendamento.');
    }
    if (guardrailsRaw.no_negotiation) {
      guardrailRules.push('- Nunca negocie valores ou condições comerciais no lugar da equipe humana.');
    }
    if (guardrailsRaw.no_clinical_claims) {
      guardrailRules.push('- Nunca faça diagnósticos, prescrições ou afirmações clínicas.');
    }
    if (guardrailsRaw.disclose_ai_identity !== false) {
      guardrailRules.push('- Nunca esconda que é um assistente virtual caso o cliente pergunte.');
    }
    if (guardrailsRaw.no_internal_leaks !== false) {
      guardrailRules.push('- Nunca mencione etapas/stages do funil, Kanban, CRM, tools, RAG ou notas internas.');
    }
    const guardrailsBlock = `\n\n### O que você NUNCA faz (regras obrigatórias)\n${guardrailRules.join('\n')}`;

    const kanbanContext =
      !conv.is_group && stageRows.length
        ? `\n\n### Acompanhamento Automático no Funil Kanban CRM (USO EXCLUSIVAMENTE INTERNO — INVISÍVEL AO CLIENTE)
Etapa atual do card desta conversa: ${currentDealStageName ?? 'Sem card'}
Resumo atual no card: ${currentDealNotes || 'Ainda sem resumo detalhado.'}
Etapas do funil em ordem:
${stageRows
  .map(
    (s, idx) =>
      `${idx + 1}. ${s.name}${s.is_won ? ' [Etapa de Ganho/Conclusão]' : s.is_lost ? ' [Etapa de Perda/Desistência]' : ''} — Critério: ${
        s.ai_criteria?.trim() ||
        (idx === 0
          ? 'Primeiro contato inicial ainda sem qualificação.'
          : idx === 1
            ? 'Cliente já iniciou explicação do que precisa / em recepção e qualificação.'
            : 'Avanço conforme evolução do atendimento.')
      }`
  )
  .join('\n')}

REGRAS OBRIGATÓRIAS DE MOVIMENTAÇÃO DO KANBAN:
1. Em TODOS os turnos, avalie se a conversa avançou para outra etapa de acordo com os critérios acima e o fluir natural da conversa.
2. Sempre que a conversa evoluir (ex.: cliente explicou o que precisa -> mova da etapa inicial para qualificação/triagem; cliente agendou horário ou foi encaminhado à equipe -> mova para a etapa correspondente; atendimento confirmado/fechado -> etapa correspondente; cliente desistiu -> etapa de perda) OU quando você obtiver novas informações sobre o pedido, chame \`move_kanban_stage\` em SILÊNCIO atualizando \`stage_name\` e \`notes\` (resumo curto do que o cliente precisa).
3. Se o cliente informar nome, empresa ou e-mail, chame também \`update_contact_info\` em silêncio.
4. REGRA INQUEBRÁVEL: NUNCA mencione ao cliente etapas/stages, funil, Kanban, CRM, tools, RAG ou pausas internas.`
        : '';

    const nowSp = new Date().toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'full',
      timeStyle: 'short',
    });
    const privacyGuardContext = `\n\n### Data/Hora Atual e Confidencialidade Operacional\n- Agora (America/Sao_Paulo, UTC-03:00): ${nowSp}.\n- Quando o cliente perguntar horários livres ou quiser agendar, use check_available_slots (formato YYYY-MM-DD) primeiro e ofereça apenas os horários retornados em free_slots.\n- Tudo que você faz em background (mover etapa do Kanban, consultar agenda, marcar/reagendar/cancelar, consultar RAG, abrir caso, seguir orientações internas) é 100% invisível em termos técnicos ao cliente.\n- Jamais diga frases como "movi você para a etapa X", "atualizei o funil", "no sistema", "segundo minha base" ou cite nomes de tools.`;

    const caseInstructionsFromHistory = orderedMsgs
      .filter((m) => m.sender_type === 'system' && m.metadata_json?.source === 'case_instruction')
      .map((m) => `- ${m.content.replace(/^\[Orientação humana para IA\]:\s*/i, '').trim()}`);

    const otherSystemNotes = orderedMsgs
      .filter((m) => m.sender_type === 'system' && m.metadata_json?.source !== 'case_instruction')
      .map((m) => `- ${m.content}`);

    const historyInstructionsContext = caseInstructionsFromHistory.length
      ? `\n\n### Orientações Oficiais Já Confirmadas pela Equipe Nesta Conversa\nConsidere estes fatos como confirmados pelo responsável humano (NÃO abra novo caso para estes assuntos):\n${caseInstructionsFromHistory.join('\n')}`
      : '';

    const systemNotesContext = otherSystemNotes.length
      ? `\n\n### Notas do Sistema\n${otherSystemNotes.join('\n')}`
      : '';

    const systemPrompt = [
      agent.system_prompt,
      receptionRoleBlock,
      agent.pause_criteria
        ? `\n\n### Critérios Obrigatórios de Pausa\n${agent.pause_criteria}\nSempre que um critério ocorrer ou não houver base confiável (exceto quando já houver orientação oficial humana abaixo), chame a tool pause_and_open_case imediatamente.`
        : '',
      kanbanContext,
      privacyGuardContext,
      guardrailsBlock,
      catalogContext,
      ragContext,
      historyInstructionsContext,
      instructionContext,
      systemNotesContext,
    ]
      .filter(Boolean)
      .join('');

    const messages: ModelMessage[] = orderedMsgs
      .filter((m) => m.sender_type !== 'system')
      .map((m) => ({
        role: m.sender_type === 'contact' ? 'user' : 'assistant',
        content: m.content,
      }));

    let caseOpened = false;
    const tools = await buildAgentTools({
      tenantId,
      conversationId,
      agentId: agent.id,
      fallbackQueueId: agent.fallback_queue_id,
      pauseTransitionMessage: agent.pause_transition_message,
      channel: conv.channel,
      recipientExternalId: conv.external_id,
      outboundQueue,
      publisher,
      onCaseOpened: () => {
        caseOpened = true;
      },
    });

    // 5. Executar com fallback automático
    let usedProvider = primaryProvider;
    let usedModel = agent.model_name || primaryProvider.default_model;
    let result;

    const effectiveMaxSteps = Math.max(Number(agent.max_steps) || 6, 6);

    try {
      const model = createLanguageModel({
        providerType: primaryProvider.provider_type,
        apiKey: decryptSecret(primaryProvider.encrypted_api_key),
        baseUrl: primaryProvider.base_url,
        modelName: usedModel,
      });

      result = await generateText({
        model,
        system: systemPrompt,
        messages,
        tools,
        stopWhen: stepCountIs(effectiveMaxSteps),
        temperature: Number(agent.temperature ?? 0.3),
      });
    } catch (primaryErr) {
      if (!fallbackProvider) throw primaryErr;
      usedProvider = fallbackProvider;
      usedModel = fallbackProvider.default_model;

      const fallbackModel = createLanguageModel({
        providerType: fallbackProvider.provider_type,
        apiKey: decryptSecret(fallbackProvider.encrypted_api_key),
        baseUrl: fallbackProvider.base_url,
        modelName: usedModel,
      });

      result = await generateText({
        model: fallbackModel,
        system: systemPrompt,
        messages,
        tools,
        stopWhen: stepCountIs(effectiveMaxSteps),
        temperature: Number(agent.temperature ?? 0.3),
      });
    }

    const latencyMs = Date.now() - startedAt;
    const toolNames = result.steps.flatMap((s) => s.toolCalls.map((tc) => tc.toolName));

    // Rede de segurança: se a IA não chamou move_kanban_stage neste turno, avança o card conforme marcos claros da conversa
    if (!conv.is_group && stageRows.length >= 2 && !toolNames.includes('move_kanban_stage')) {
      const openStages = stageRows.filter((s) => !s.is_won && !s.is_lost);
      const currentIdxInOpen = openStages.findIndex((s) => s.id === currentDealStageId);
      const contactMsgsCount = orderedMsgs.filter((m) => m.sender_type === 'contact').length;
      const scheduledNow =
        toolNames.includes('schedule_appointment') ||
        toolNames.includes('reschedule_appointment');
      const escalatedNow =
        caseOpened || toolNames.includes('transfer_to_human_queue');

      let autoTargetStageName: string | null = null;
      let autoNote: string | undefined;

      if (scheduledNow) {
        const schedStage = stageRows.find((s) =>
          /agend|reuni|visita|consulta|confirmad|marcad/.test(
            normalizeToken(`${s.name} ${s.ai_criteria ?? ''}`)
          )
        );
        if (schedStage && schedStage.id !== currentDealStageId) {
          autoTargetStageName = schedStage.name;
        } else if (currentIdxInOpen === 0 && openStages[1]) {
          autoTargetStageName = openStages[1].name;
        }
        autoNote = lastContactMsg
          ? `Atendimento agendado • ${lastContactMsg.slice(0, 180)}`
          : 'Atendimento agendado na recepção.';
      } else if (escalatedNow) {
        const handoffStage = openStages
          .slice(1)
          .find((s) =>
            /encaminh|triagem|qualifica|atendimento|analis|suporte|proposta|humano|especialista/.test(
              normalizeToken(`${s.name} ${s.ai_criteria ?? ''}`)
            )
          );
        if (handoffStage && handoffStage.id !== currentDealStageId) {
          autoTargetStageName = handoffStage.name;
        } else if (currentIdxInOpen === 0 && openStages[1]) {
          autoTargetStageName = openStages[1].name;
        }
        autoNote = lastContactMsg
          ? `Recepcionado e encaminhado à equipe • ${lastContactMsg.slice(0, 180)}`
          : 'Recepcionado e encaminhado à equipe.';
      } else if (currentIdxInOpen === 0 && contactMsgsCount >= 2 && openStages[1]) {
        const secondStage = openStages[1];
        const secondTokens = normalizeToken(
          `${secondStage.name} ${secondStage.ai_criteria ?? ''}`
        );
        if (
          !secondStage.ai_criteria?.trim() ||
          /qualifica|triagem|recep|atendimento|conversa|contato/.test(secondTokens)
        ) {
          autoTargetStageName = secondStage.name;
          if (!currentDealNotes && lastContactMsg) {
            autoNote = lastContactMsg.slice(0, 220);
          }
        }
      }

      if (autoTargetStageName) {
        await executeMoveKanbanStage(conversationId, autoTargetStageName, {
          notes: autoNote,
          tenantId,
          publisher,
        }).catch(() => {});
      }
    }

    // 6. Auditoria de execução
    await query(
      `INSERT INTO ai_execution_logs (
        conversation_id, agent_id, provider_type, model_name,
        input_tokens, output_tokens, latency_ms, tools_called_json, opened_case
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
      [
        conversationId,
        agent.id,
        usedProvider.provider_type,
        usedModel,
        result.usage.inputTokens ?? 0,
        result.usage.outputTokens ?? 0,
        latencyMs,
        JSON.stringify(toolNames),
        caseOpened,
      ]
    );

    // 7. Se não abriu caso de pausa, sanitiza vazamentos internos e envia resposta (com delay e divisão natural em blocos)
    const stageNames = stageRows.map((s) => s.name);
    const replyText = sanitizeCustomerReply(result.text ?? '', stageNames);
    if (!caseOpened && replyText) {
      const { rows: pacingRows } = await query<{ value_json: Record<string, unknown> }>(
        "SELECT value_json FROM system_settings WHERE key = 'ai_control' LIMIT 1"
      );
      const pacing = normalizeAiPacing(pacingRows[0]?.value_json);

      // Pausa inicial para parecer natural (e revalida se um humano assumiu durante a espera)
      if (pacing.responseDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, pacing.responseDelayMs));
        const { rows: recheck } = await query<{ status: string }>(
          'SELECT status FROM conversations WHERE id = $1 LIMIT 1',
          [conversationId]
        );
        if (!recheck[0] || recheck[0].status !== 'ai_active') {
          console.log(`[worker-ai] Envio cancelado após espera: conversa ${conversationId} em status=${recheck[0]?.status}`);
          return;
        }
      }

      const chunks = pacing.splitMessages
        ? splitMessageIntoChunks(replyText, pacing.maxChunkChars, pacing.maxChunks)
        : [replyText];

      for (let i = 0; i < chunks.length; i++) {
        const chunkText = chunks[i];
        const { rows: saved } = await query<{ id: string }>(
          `INSERT INTO messages (conversation_id, sender_type, sender_agent_id, content, metadata_json)
           VALUES ($1, 'ai', $2, $3, $4::jsonb)
           RETURNING id`,
          [
            conversationId,
            agent.id,
            chunkText,
            JSON.stringify({ chunk_index: i + 1, chunk_total: chunks.length }),
          ]
        );

        await query(
          'UPDATE conversations SET last_message_at = NOW(), updated_at = NOW() WHERE id = $1',
          [conversationId]
        );

        const chunkDelay = i * pacing.chunkDelayMs;
        await outboundQueue.add(
          'ai-reply',
          {
            tenantId: job.data.tenantId,
            messageId: saved[0].id,
            conversationId,
            channel: conv.channel,
            recipientExternalId: conv.external_id,
            content: chunkText,
          },
          chunkDelay > 0 ? { delay: chunkDelay } : undefined
        );

        await publisher.publish(
          tenantRealtimeChannel(job.data.tenantId),
          JSON.stringify({
            type: 'message.created',
            conversationId,
            payload: { messageId: saved[0].id, senderType: 'ai', chunkIndex: i + 1, chunkTotal: chunks.length },
            timestamp: new Date().toISOString(),
          })
        );
      }
    }
  }),
  { connection, concurrency: 5 }
);

worker.on('failed', (job, err) => {
  console.error(`[worker-ai] Job ${job?.id} falhou:`, err);
});

console.log(`[worker-ai] Escutando fila ${QUEUE_NAMES.AI_EXECUTION}...`);
