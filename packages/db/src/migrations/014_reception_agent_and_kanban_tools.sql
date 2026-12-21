-- ============================================================================
-- OmniHub Platform - Migration 014: Agente Estrito de Recepção & Automação Kanban
-- 1) Atualiza apenas o agente padrão 'Triagem Geral' que ainda estiver com o
--    prompt antigo de fábrica (preserva qualquer customização feita pelo usuário).
-- 2) Vincula move_kanban_stage e update_contact_info aos agentes existentes.
-- 3) Preenche critérios padrão orientativos nas etapas padrão do Kanban onde
--    ai_criteria ainda estiver vazio (sem sobrescrever critérios já editados).
-- Apply ONLY to tenant databases, never to CONTROL_DATABASE_URL.
-- ============================================================================

UPDATE ai_agents
SET description = 'Recepção omnichannel responsável por acolher o cliente, qualificar a demanda, agendar horários e encaminhar para a equipe.',
    system_prompt = 'Você atua exclusivamente na recepção e triagem inicial da empresa. Acolha o cliente com cordialidade, entenda o que ele precisa, colete os dados básicos (nome e resumo objetivo da solicitação), responda apenas dúvidas institucionais da base de conhecimento, realize agendamentos quando solicitado e encaminhe qualquer resolução de problema ou análise técnica/comercial para a equipe humana.',
    pause_criteria = 'Nunca tente resolver, diagnosticar ou dar soluções para o problema do cliente por conta própria. Assim que recepcionar e entender a demanda que exige atuação da equipe, ou quando não encontrar informação na base RAG ou o cliente pedir um atendente, acione pause_and_open_case com o resumo completo.',
    pause_transition_message = 'Perfeito! Já anotei todos os detalhes e encaminhei seu atendimento para nossa equipe responsável dar continuidade.',
    updated_at = NOW()
WHERE system_prompt = 'Você é o assistente virtual de triagem da empresa. Seja cordial, objetivo e nunca invente informações que não estejam na base de conhecimento.';

INSERT INTO ai_agent_tools (agent_id, tool_id)
SELECT a.id, t.id
FROM ai_agents a
CROSS JOIN ai_tools t
WHERE t.name IN ('pause_and_open_case', 'move_kanban_stage', 'update_contact_info')
ON CONFLICT DO NOTHING;

UPDATE crm_stages
SET ai_criteria = 'Primeiro contato recebido; cliente ainda não detalhou o que precisa.'
WHERE LOWER(name) = 'novo lead' AND (ai_criteria IS NULL OR TRIM(ai_criteria) = '');

UPDATE crm_stages
SET ai_criteria = 'Cliente em recepção/triagem: já começou a explicar sua necessidade, dúvida ou solicitação.'
WHERE LOWER(name) IN ('em qualificação', 'em qualificacao') AND (ai_criteria IS NULL OR TRIM(ai_criteria) = '');

UPDATE crm_stages
SET ai_criteria = 'Demanda qualificada na recepção, agendamento solicitado/realizado ou encaminhada para proposta/atendimento da equipe.'
WHERE LOWER(name) = 'proposta enviada' AND (ai_criteria IS NULL OR TRIM(ai_criteria) = '');

UPDATE crm_stages
SET ai_criteria = 'Cliente avaliando condições, confirmando detalhes finais ou em tratativa com o especialista.'
WHERE LOWER(name) IN ('negociação', 'negociacao') AND (ai_criteria IS NULL OR TRIM(ai_criteria) = '');

UPDATE crm_stages
SET ai_criteria = 'Atendimento/agendamento confirmado com sucesso ou negócio fechado.'
WHERE LOWER(name) = 'ganho' AND (ai_criteria IS NULL OR TRIM(ai_criteria) = '');

UPDATE crm_stages
SET ai_criteria = 'Cliente desistiu, cancelou sem reagendar ou informou que não tem mais interesse.'
WHERE LOWER(name) = 'perdido' AND (ai_criteria IS NULL OR TRIM(ai_criteria) = '');
