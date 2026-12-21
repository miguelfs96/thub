-- Register native scheduling tools in ai_tools so they appear in the Tools UI and Agent Studio.
-- Apply ONLY to tenant databases, never to CONTROL_DATABASE_URL.

INSERT INTO ai_tools (name, description, tool_type, config_json, is_active)
VALUES
  (
    'check_available_slots',
    'Consulta os horários livres disponíveis na agenda para uma data específica (YYYY-MM-DD), descontando compromissos já marcados.',
    'builtin',
    '{"native":true}'::jsonb,
    TRUE
  ),
  (
    'list_contact_appointments',
    'Lista os agendamentos futuros (ativos ou reagendados) do contato atual.',
    'builtin',
    '{"native":true}'::jsonb,
    TRUE
  ),
  (
    'schedule_appointment',
    'Marca uma nova reunião, reserva ou atendimento na agenda interna após verificar disponibilidade.',
    'builtin',
    '{"native":true}'::jsonb,
    TRUE
  ),
  (
    'reschedule_appointment',
    'Reagenda um compromisso existente do contato para nova data e hora, validando conflito.',
    'builtin',
    '{"native":true}'::jsonb,
    TRUE
  ),
  (
    'cancel_appointment',
    'Desmarca/cancela um compromisso existente do contato registrando o motivo.',
    'builtin',
    '{"native":true}'::jsonb,
    TRUE
  )
ON CONFLICT (name) DO NOTHING;
