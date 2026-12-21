import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '@omnihub/db';

export type EcosystemType =
  | 'laboratory'
  | 'clinic'
  | 'aesthetic_barber'
  | 'restaurant'
  | 'tech_services'
  | 'generic';

export interface EcosystemPreset {
  id: EcosystemType;
  title: string;
  subtitle: string;
  catalog_label_plural: string;
  catalog_label_singular: string;
  requirement_label: string;
  requirement_placeholder: string;
  turnaround_label: string;
  turnaround_placeholder: string;
  modality_label: string;
  modality_placeholder: string;
  home_service_label: string;
  custom_reception_guidelines: string;
  suggested_stages: Array<{
    name: string;
    color: string;
    ai_criteria: string;
    is_won?: boolean;
    is_lost?: boolean;
  }>;
  suggested_appointment_types: Array<{
    name: string;
    duration_minutes: number;
    color: string;
  }>;
}

export const ECOSYSTEM_PRESETS: EcosystemPreset[] = [
  {
    id: 'laboratory',
    title: 'Laboratório & Diagnósticos',
    subtitle: 'Exames laboratoriais, preparo/jejum, prazo de laudo e coleta domiciliar',
    catalog_label_plural: 'Exames & Procedimentos',
    catalog_label_singular: 'Exame',
    requirement_label: 'Jejum / Preparo',
    requirement_placeholder: 'Ex.: Jejum: 8 horas (ou Não necessário)',
    turnaround_label: 'Prazo de Resultado',
    turnaround_placeholder: 'Ex.: No mesmo dia* ou 7 a 10 dias úteis',
    modality_label: 'Local / Coleta',
    modality_placeholder: 'Ex.: Na unidade e Em casa',
    home_service_label: 'Faz coleta em casa',
    custom_reception_guidelines:
      'Ao perguntarem sobre exames, consulte sempre o catálogo para informar com exatidão o jejum/preparo, o prazo de entrega, se há coleta em casa e o link oficial quando disponível. Se o cliente enviar foto/lista de pedido médico, convênio ou precisar de orçamento fechado, recepcione os dados e encaminhe para a equipe via pause_and_open_case. Nunca interprete resultados de exames nem indique qual exame a pessoa deve fazer.',
    suggested_stages: [
      {
        name: 'Novo Contato',
        color: '#126B55',
        ai_criteria: 'Primeiro contato recebido no canal; paciente ainda não informou os exames.',
      },
      {
        name: 'Triagem de Exames',
        color: '#0EA5E9',
        ai_criteria: 'Paciente informou quais exames procura ou tirou dúvidas de jejum, prazo e coleta.',
      },
      {
        name: 'Pedido Médico / Orçamento',
        color: '#F59E0B',
        ai_criteria: 'Paciente enviou guia/pedido médico ou aguarda conferência de convênio/orçamento pela equipe.',
      },
      {
        name: 'Coleta Agendada',
        color: '#16A34A',
        ai_criteria: 'Coleta domiciliar ou atendimento na unidade agendado e confirmado.',
        is_won: true,
      },
      {
        name: 'Não Realizado',
        color: '#DC2626',
        ai_criteria: 'Paciente desistiu ou cancelou o atendimento sem reagendar.',
        is_lost: true,
      },
    ],
    suggested_appointment_types: [
      { name: 'Coleta na Unidade', duration_minutes: 15, color: '#126B55' },
      { name: 'Coleta Domiciliar (Em casa)', duration_minutes: 40, color: '#0EA5E9' },
      { name: 'Exame Toxicológico / Especial', duration_minutes: 25, color: '#8B5CF6' },
    ],
  },
  {
    id: 'clinic',
    title: 'Clínica Médica, Odonto & Saúde',
    subtitle: 'Consultas, avaliações, orientações pré-atendimento e especialidades',
    catalog_label_plural: 'Consultas & Procedimentos',
    catalog_label_singular: 'Procedimento / Consulta',
    requirement_label: 'Orientações / Documentos',
    requirement_placeholder: 'Ex.: Trazer documento com foto e exames anteriores',
    turnaround_label: 'Duração Média',
    turnaround_placeholder: 'Ex.: 40 minutos',
    modality_label: 'Modalidade',
    modality_placeholder: 'Ex.: Presencial ou Teleconsulta',
    home_service_label: 'Atendimento domiciliar / Online',
    custom_reception_guidelines:
      'Acolha o paciente, informe procedimentos, orientações pré-consulta e disponibilidade de agenda conforme o catálogo. Nunca realize triagem clínica diagnóstica nem prescreva condutas; casos de urgência, sintomas ou convênios específicos devem ser encaminhados para a recepção humana.',
    suggested_stages: [
      {
        name: 'Novo Paciente',
        color: '#126B55',
        ai_criteria: 'Primeiro contato recebido na recepção da clínica.',
      },
      {
        name: 'Em Triagem',
        color: '#0EA5E9',
        ai_criteria: 'Paciente informou a especialidade, consulta ou procedimento desejado.',
      },
      {
        name: 'Aguardando Confirmação',
        color: '#F59E0B',
        ai_criteria: 'Verificando horários, convênio ou aguardando confirmação de data pelo paciente.',
      },
      {
        name: 'Consulta Agendada',
        color: '#16A34A',
        ai_criteria: 'Consulta ou avaliação agendada e confirmada na agenda.',
        is_won: true,
      },
      {
        name: 'Cancelado / Desistiu',
        color: '#DC2626',
        ai_criteria: 'Paciente cancelou ou informou que não deseja mais agendar.',
        is_lost: true,
      },
    ],
    suggested_appointment_types: [
      { name: 'Consulta Inicial', duration_minutes: 40, color: '#126B55' },
      { name: 'Avaliação / Procedimento', duration_minutes: 30, color: '#0EA5E9' },
      { name: 'Retorno', duration_minutes: 20, color: '#8B5CF6' },
    ],
  },
  {
    id: 'aesthetic_barber',
    title: 'Barbearia, Salão & Estética',
    subtitle: 'Serviços rápidos, combos, tempo de cadeira e agendamento direto',
    catalog_label_plural: 'Serviços & Combos',
    catalog_label_singular: 'Serviço',
    requirement_label: 'Detalhes / Observação',
    requirement_placeholder: 'Ex.: Inclui lavagem e finalização',
    turnaround_label: 'Tempo de Execução',
    turnaround_placeholder: 'Ex.: 45 min',
    modality_label: 'Local',
    modality_placeholder: 'Ex.: Na unidade',
    home_service_label: 'Atende a domicílio',
    custom_reception_guidelines:
      'Informe os serviços, valores e duração do catálogo de forma objetiva e consulte horários livres para agendar rapidamente.',
    suggested_stages: [
      {
        name: 'Novo Contato',
        color: '#126B55',
        ai_criteria: 'Cliente entrou em contato pela primeira vez.',
      },
      {
        name: 'Escolhendo Serviço / Horário',
        color: '#0EA5E9',
        ai_criteria: 'Cliente escolhendo corte/serviço ou consultando horários disponíveis.',
      },
      {
        name: 'Horário Agendado',
        color: '#16A34A',
        ai_criteria: 'Serviço agendado na agenda da equipe.',
        is_won: true,
      },
      {
        name: 'Não Agendou',
        color: '#DC2626',
        ai_criteria: 'Cliente desistiu ou cancelou o horário.',
        is_lost: true,
      },
    ],
    suggested_appointment_types: [
      { name: 'Serviço Padrão (30 min)', duration_minutes: 30, color: '#126B55' },
      { name: 'Combo Completo (60 min)', duration_minutes: 60, color: '#0EA5E9' },
    ],
  },
  {
    id: 'restaurant',
    title: 'Restaurante, Cafeteria & Delivery',
    subtitle: 'Cardápio, restrições alimentares, tempo de preparo, delivery e reservas',
    catalog_label_plural: 'Itens do Cardápio & Experiências',
    catalog_label_singular: 'Item / Prato',
    requirement_label: 'Ingredientes / Alérgenos',
    requirement_placeholder: 'Ex.: Sem lactose • Contém glúten',
    turnaround_label: 'Tempo de Preparo / Entrega',
    turnaround_placeholder: 'Ex.: 30 a 45 min',
    modality_label: 'Atendimento',
    modality_placeholder: 'Ex.: Salão, Retirada e Delivery',
    home_service_label: 'Disponível para Delivery',
    custom_reception_guidelines:
      'Apresente opções do cardápio, link de pedido, horários e faça reservas de mesa. Pedidos especiais de eventos, reclamações ou alterações de pedido em andamento devem ser encaminhados à equipe.',
    suggested_stages: [
      {
        name: 'Novo Cliente',
        color: '#126B55',
        ai_criteria: 'Cliente iniciou conversa no WhatsApp/Instagram.',
      },
      {
        name: 'Dúvida / Cardápio Enviado',
        color: '#0EA5E9',
        ai_criteria: 'Cliente consultou cardápio, delivery ou disponibilidade de reserva.',
      },
      {
        name: 'Evento / Grupo Especial',
        color: '#F59E0B',
        ai_criteria: 'Solicitação de reserva grande, aniversário ou encomenda encaminhada à equipe.',
      },
      {
        name: 'Reserva / Pedido Confirmado',
        color: '#16A34A',
        ai_criteria: 'Reserva de mesa confirmada ou pedido concluído.',
        is_won: true,
      },
      {
        name: 'Cancelado',
        color: '#DC2626',
        ai_criteria: 'Cliente desistiu da reserva ou pedido.',
        is_lost: true,
      },
    ],
    suggested_appointment_types: [
      { name: 'Reserva de Mesa (Almoço)', duration_minutes: 90, color: '#126B55' },
      { name: 'Reserva de Mesa (Jantar)', duration_minutes: 120, color: '#F59E0B' },
    ],
  },
  {
    id: 'tech_services',
    title: 'TI, Software, Suporte & Serviços B2B',
    subtitle: 'Triagem de chamados, planos, escopo comercial, SLA e reuniões',
    catalog_label_plural: 'Serviços, Planos & Módulos',
    catalog_label_singular: 'Serviço / Plano',
    requirement_label: 'Pré-requisitos / Escopo',
    requirement_placeholder: 'Ex.: Informar CNPJ e ambiente afetado',
    turnaround_label: 'SLA / Prazo Estimado',
    turnaround_placeholder: 'Ex.: Início em até 4h úteis',
    modality_label: 'Formato',
    modality_placeholder: 'Ex.: Remoto ou On-site',
    home_service_label: 'Atendimento remoto / no local do cliente',
    custom_reception_guidelines:
      'Recepcione o cliente ou usuário, identifique se é demanda comercial ou chamado técnico, colete resumo do cenário/erro e urgência, mas NUNCA tente dar suporte técnico ou resolver o incidente por conta própria — registre e encaminhe para a equipe especialista.',
    suggested_stages: [
      {
        name: 'Nova Solicitação',
        color: '#126B55',
        ai_criteria: 'Primeiro contato recebido.',
      },
      {
        name: 'Em Triagem',
        color: '#0EA5E9',
        ai_criteria: 'Coletando empresa, contexto da solicitação ou resumo do incidente.',
      },
      {
        name: 'Encaminhado ao Especialista',
        color: '#F59E0B',
        ai_criteria: 'Demanda qualificada e encaminhada para equipe técnica ou comercial.',
      },
      {
        name: 'Reunião / Proposta',
        color: '#8B5CF6',
        ai_criteria: 'Reunião agendada ou proposta comercial em avaliação.',
      },
      {
        name: 'Concluído / Fechado',
        color: '#16A34A',
        ai_criteria: 'Contrato fechado ou atendimento confirmado.',
        is_won: true,
      },
      {
        name: 'Arquivado / Perdido',
        color: '#DC2626',
        ai_criteria: 'Solicitação cancelada ou sem continuidade.',
        is_lost: true,
      },
    ],
    suggested_appointment_types: [
      { name: 'Reunião de Diagnóstico / Demo', duration_minutes: 30, color: '#126B55' },
      { name: 'Alinhamento Comercial', duration_minutes: 45, color: '#0EA5E9' },
    ],
  },
  {
    id: 'generic',
    title: 'Multi-Segmento / Personalizado',
    subtitle: 'Configure livremente os nomes dos campos para qualquer tipo de empresa',
    catalog_label_plural: 'Serviços & Produtos',
    catalog_label_singular: 'Serviço / Produto',
    requirement_label: 'Requisitos / Preparo',
    requirement_placeholder: 'Ex.: Documentação, preparo ou condição necessária',
    turnaround_label: 'Prazo / Duração',
    turnaround_placeholder: 'Ex.: Entrega em 2 dias úteis',
    modality_label: 'Modalidade',
    modality_placeholder: 'Ex.: Presencial, Em casa, Online',
    home_service_label: 'Atendimento em casa / Delivery',
    custom_reception_guidelines:
      'Recepcione o cliente com cordialidade, consulte o catálogo oficial para responder informações cadastradas dos serviços/produtos e encaminhe negociações ou resoluções para a equipe responsável.',
    suggested_stages: [
      {
        name: 'Novo Lead',
        color: '#126B55',
        ai_criteria: 'Primeiro contato recebido; cliente ainda não detalhou o que precisa.',
      },
      {
        name: 'Em Qualificação',
        color: '#0EA5E9',
        ai_criteria: 'Cliente em recepção/triagem explicando sua necessidade.',
      },
      {
        name: 'Proposta / Encaminhado',
        color: '#F59E0B',
        ai_criteria: 'Demanda qualificada, agendada ou encaminhada para a equipe.',
      },
      {
        name: 'Negociação',
        color: '#8B5CF6',
        ai_criteria: 'Cliente em tratativa final com especialista.',
      },
      {
        name: 'Ganho',
        color: '#16A34A',
        ai_criteria: 'Atendimento confirmado ou venda concluída.',
        is_won: true,
      },
      {
        name: 'Perdido',
        color: '#DC2626',
        ai_criteria: 'Cliente desistiu ou cancelou.',
        is_lost: true,
      },
    ],
    suggested_appointment_types: [
      { name: 'Atendimento', duration_minutes: 30, color: '#126B55' },
      { name: 'Reunião', duration_minutes: 45, color: '#0EA5E9' },
    ],
  },
];

export interface BusinessProfileConfig {
  ecosystem_type: EcosystemType;
  business_name: string;
  catalog_label_plural: string;
  catalog_label_singular: string;
  requirement_label: string;
  turnaround_label: string;
  modality_label: string;
  home_service_label: string;
  custom_reception_guidelines: string;
}

const profileSchema = z.object({
  ecosystem_type: z
    .enum(['laboratory', 'clinic', 'aesthetic_barber', 'restaurant', 'tech_services', 'generic'])
    .optional(),
  business_name: z.string().max(140).optional(),
  catalog_label_plural: z.string().min(2).max(80).optional(),
  catalog_label_singular: z.string().min(2).max(60).optional(),
  requirement_label: z.string().min(2).max(80).optional(),
  turnaround_label: z.string().min(2).max(80).optional(),
  modality_label: z.string().min(2).max(80).optional(),
  home_service_label: z.string().min(2).max(80).optional(),
  custom_reception_guidelines: z.string().max(2000).optional(),
});

const catalogItemSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do item (mínimo 2 caracteres).').max(200),
  category: z.string().trim().max(100).optional().nullable(),
  code: z.string().trim().max(60).optional().nullable(),
  description: z.string().trim().max(1500).optional().nullable(),
  requirement_text: z.string().trim().max(500).optional().nullable(),
  turnaround_text: z.string().trim().max(200).optional().nullable(),
  modality: z.string().trim().max(160).optional().nullable(),
  home_service: z.boolean().optional().default(false),
  price_cents: z.number().int().min(0).optional().nullable(),
  duration_minutes: z.number().int().min(5).max(1440).optional().nullable(),
  external_url: z.string().trim().max(500).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(50)).optional().default([]),
  attributes: z.record(z.string(), z.string()).optional().default({}),
  is_active: z.boolean().optional().default(true),
});

const bulkImportSchema = z.object({
  raw_text: z.string().min(3, 'Cole pelo menos um item para importar.'),
  default_category: z.string().trim().max(100).optional().nullable(),
});

const applyTemplateSchema = z.object({
  ecosystem_type: z.enum([
    'laboratory',
    'clinic',
    'aesthetic_barber',
    'restaurant',
    'tech_services',
    'generic',
  ]),
  apply_stages: z.boolean().default(false),
  apply_appointment_types: z.boolean().default(false),
});

export interface ParsedCatalogDraft {
  name: string;
  category: string | null;
  requirement_text: string | null;
  turnaround_text: string | null;
  modality: string | null;
  home_service: boolean;
  price_cents: number | null;
  external_url: string | null;
}

/**
 * Analisa listas coladas de sites (ex.: links Markdown `[Beta HCG quantitativo Jejum: Não necessário No mesmo dia* Em casa](https://...)`)
 * ou linhas separadas por `|`, `;` ou tabulação (`Nome | Preparo | Prazo | Modalidade | Preço | Link`).
 */
export function parseBulkCatalogText(
  rawText: string,
  defaultCategory?: string | null
): ParsedCatalogDraft[] {
  const results: ParsedCatalogDraft[] = [];
  const category = defaultCategory?.trim() || null;

  const parseRichInlineLabel = (labelRaw: string, url: string | null): ParsedCatalogDraft | null => {
    let working = labelRaw.replace(/\s+/g, ' ').trim();
    if (!working) return null;

    let homeService = false;
    let modality: string | null = null;

    if (/\b(em\s+casa|domiciliar|a\s+domic[ií]lio|delivery)\b/i.test(working)) {
      homeService = true;
      if (/\bdelivery\b/i.test(working)) {
        modality = 'Delivery';
      } else {
        modality = 'Em casa / Na unidade';
      }
      working = working
        .replace(/\s*\b(coleta\s+em\s+casa|em\s+casa|atendimento\s+domiciliar|a\s+domic[ií]lio|delivery)\b\s*/gi, ' ')
        .trim();
    }

    let turnaround: string | null = null;
    const turnaroundPatterns = [
      /\b(no\s+mesmo\s+dia\s*\*?)(?=\s|$)/i,
      /\b(\d+\s*(?:a|até|-)\s*\d+\s*(?:dias?\s*[úu]teis|dias?\s*corridos|dias?|horas?|minutos?|min))\b/i,
      /\b((?:em\s+at[ée]\s+)?\d+\s*(?:dias?\s*[úu]teis|dias?\s*corridos|dia\s*[úu]til|dias?))\b/i,
    ];
    for (const rx of turnaroundPatterns) {
      const m = working.match(rx);
      if (m) {
        turnaround = m[1].trim();
        working = (working.slice(0, m.index) + ' ' + working.slice((m.index ?? 0) + m[0].length))
          .replace(/\s+/g, ' ')
          .trim();
        break;
      }
    }

    let requirement: string | null = null;
    const reqMatch = working.match(/\b(jejum|preparo|requisitos?|orienta[çc][ãa]o)\s*:\s*(.+)$/i);
    if (reqMatch && reqMatch.index !== undefined) {
      requirement = `${reqMatch[1]}: ${reqMatch[2].trim()}`;
      working = working.slice(0, reqMatch.index).trim();
    }

    const cleanName = working.replace(/[-–•|]+$/, '').trim();
    if (cleanName.length < 2) return null;

    return {
      name: cleanName,
      category,
      requirement_text: requirement,
      turnaround_text: turnaround,
      modality,
      home_service: homeService,
      price_cents: null,
      external_url: url,
    };
  };

  // 1) Verifica se há links em formato Markdown `[texto](url)` (mesmo colados na mesma linha!)
  const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let match: RegExpExecArray | null;
  let matchedAnyMarkdown = false;
  while ((match = mdLinkRegex.exec(rawText)) !== null) {
    matchedAnyMarkdown = true;
    const draft = parseRichInlineLabel(match[1], match[2].trim());
    if (draft) results.push(draft);
  }

  if (matchedAnyMarkdown && results.length > 0) {
    return results;
  }

  // 2) Fallback: analisa linha a linha (`Nome | Requisito | Prazo | Modalidade | Preço | URL` ou texto livre)
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const sep = line.includes('|') ? '|' : line.includes(';') ? ';' : line.includes('\t') ? '\t' : null;
    if (sep) {
      const cols = line.split(sep).map((c) => c.trim());
      const name = cols[0];
      if (!name || name.length < 2 || /^nome\b/i.test(name)) continue;

      const req = cols[1] || null;
      const turn = cols[2] || null;
      const mod = cols[3] || null;
      const rawPrice = cols[4] || '';
      const rawUrl = cols[5] || ( /^https?:\/\//i.test(rawPrice) ? rawPrice : '' );

      let priceCents: number | null = null;
      if (rawPrice && !/^https?:\/\//i.test(rawPrice)) {
        const numeric = Number(
          rawPrice
            .replace(/[R$\s]/gi, '')
            .replace(/\./g, '')
            .replace(',', '.')
        );
        if (Number.isFinite(numeric) && numeric >= 0) {
          priceCents = Math.round(numeric * 100);
        }
      }

      const homeService = Boolean(
        mod && /\b(em\s+casa|domiciliar|domic[ií]lio|delivery|remoto|online)\b/i.test(mod)
      );

      results.push({
        name,
        category,
        requirement_text: req,
        turnaround_text: turn,
        modality: mod,
        home_service: homeService,
        price_cents: priceCents,
        external_url: rawUrl || null,
      });
    } else {
      const urlMatch = line.match(/(https?:\/\/\S+)/i);
      const url = urlMatch ? urlMatch[1] : null;
      const textWithoutUrl = url ? line.replace(url, '').trim() : line;
      const draft = parseRichInlineLabel(textWithoutUrl, url);
      if (draft) results.push(draft);
    }
  }

  return results;
}

function normalizeProfile(raw?: Partial<BusinessProfileConfig>): BusinessProfileConfig {
  const preset =
    ECOSYSTEM_PRESETS.find((p) => p.id === raw?.ecosystem_type) ??
    ECOSYSTEM_PRESETS[ECOSYSTEM_PRESETS.length - 1];

  return {
    ecosystem_type: preset.id,
    business_name: raw?.business_name ?? '',
    catalog_label_plural: raw?.catalog_label_plural?.trim() || preset.catalog_label_plural,
    catalog_label_singular: raw?.catalog_label_singular?.trim() || preset.catalog_label_singular,
    requirement_label: raw?.requirement_label?.trim() || preset.requirement_label,
    turnaround_label: raw?.turnaround_label?.trim() || preset.turnaround_label,
    modality_label: raw?.modality_label?.trim() || preset.modality_label,
    home_service_label: raw?.home_service_label?.trim() || preset.home_service_label,
    custom_reception_guidelines:
      raw?.custom_reception_guidelines !== undefined
        ? raw.custom_reception_guidelines
        : preset.custom_reception_guidelines,
  };
}

export async function catalogRoutes(app: FastifyInstance) {
  app.get('/catalog/presets', { preHandler: [app.authenticate] }, async () => {
    return { presets: ECOSYSTEM_PRESETS };
  });

  app.get('/catalog/profile', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await query<{ value_json: Partial<BusinessProfileConfig> }>(
      "SELECT value_json FROM system_settings WHERE key = 'business_profile' LIMIT 1"
    );
    return { profile: normalizeProfile(rows[0]?.value_json) };
  });

  app.patch('/catalog/profile', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = profileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Configuração de perfil inválida.',
      });
    }

    const { rows } = await query<{ value_json: Partial<BusinessProfileConfig> }>(
      "SELECT value_json FROM system_settings WHERE key = 'business_profile' LIMIT 1"
    );
    const current = normalizeProfile(rows[0]?.value_json);
    const next = normalizeProfile({ ...current, ...parsed.data });

    await query(
      `INSERT INTO system_settings (key, value_json, updated_at)
       VALUES ('business_profile', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE
         SET value_json = EXCLUDED.value_json,
             updated_at = NOW()`,
      [JSON.stringify(next)]
    );

    return { profile: next };
  });

  app.post(
    '/catalog/apply-ecosystem-template',
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const parsed = applyTemplateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Modelo de ecossistema inválido.' });
      }

      const preset = ECOSYSTEM_PRESETS.find((p) => p.id === parsed.data.ecosystem_type);
      if (!preset) {
        return reply.code(404).send({ error: 'Modelo não encontrado.' });
      }

      const result = await withTransaction(async (client) => {
        const { rows: curRows } = await client.query<{
          value_json: Partial<BusinessProfileConfig>;
        }>("SELECT value_json FROM system_settings WHERE key = 'business_profile' LIMIT 1");

        const nextProfile = normalizeProfile({
          business_name: curRows[0]?.value_json?.business_name ?? '',
          ecosystem_type: preset.id,
          catalog_label_plural: preset.catalog_label_plural,
          catalog_label_singular: preset.catalog_label_singular,
          requirement_label: preset.requirement_label,
          turnaround_label: preset.turnaround_label,
          modality_label: preset.modality_label,
          home_service_label: preset.home_service_label,
          custom_reception_guidelines: preset.custom_reception_guidelines,
        });

        await client.query(
          `INSERT INTO system_settings (key, value_json, updated_at)
           VALUES ('business_profile', $1::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE
             SET value_json = EXCLUDED.value_json,
                 updated_at = NOW()`,
          [JSON.stringify(nextProfile)]
        );

        let stagesUpdated = false;
        if (parsed.data.apply_stages) {
          const { rows: existingStages } = await client.query<{ id: string }>(
            'SELECT id FROM crm_stages ORDER BY position ASC, created_at ASC'
          );
          const firstKeepStageId = existingStages[0]?.id ?? null;

          // Cria as novas etapas sugeridas pelo ramo e realoca eventuais cards existentes para a 1ª nova etapa
          const insertedIds: string[] = [];
          for (let i = 0; i < preset.suggested_stages.length; i++) {
            const st = preset.suggested_stages[i];
            const { rows: ins } = await client.query<{ id: string }>(
              `INSERT INTO crm_stages (name, position, color, ai_criteria, is_won, is_lost)
               VALUES ($1, $2, $3, $4, $5, $6)
               RETURNING id`,
              [
                st.name,
                i + 1,
                st.color,
                st.ai_criteria,
                Boolean(st.is_won),
                Boolean(st.is_lost),
              ]
            );
            insertedIds.push(ins[0].id);
          }

          if (firstKeepStageId && insertedIds[0]) {
            const oldIds = existingStages.map((s) => s.id);
            await client.query(
              `UPDATE crm_deals
               SET stage_id = $1, updated_at = NOW()
               WHERE stage_id = ANY($2::uuid[])`,
              [insertedIds[0], oldIds]
            );
            await client.query('DELETE FROM crm_stages WHERE id = ANY($1::uuid[])', [oldIds]);
          }
          stagesUpdated = true;
        }

        let appointmentTypesUpdated = false;
        if (parsed.data.apply_appointment_types) {
          const typesPayload = preset.suggested_appointment_types.map((t) => ({
            id: crypto.randomUUID(),
            name: t.name,
            duration_minutes: t.duration_minutes,
            color: t.color,
          }));
          await client.query(
            `INSERT INTO system_settings (key, value_json, updated_at)
             VALUES ('appointment_types', $1::jsonb, NOW())
             ON CONFLICT (key) DO UPDATE
               SET value_json = EXCLUDED.value_json,
                   updated_at = NOW()`,
            [JSON.stringify(typesPayload)]
          );
          appointmentTypesUpdated = true;
        }

        return { profile: nextProfile, stagesUpdated, appointmentTypesUpdated };
      });

      return result;
    }
  );

  // --- CRUD de Itens do Catálogo ---
  app.get('/catalog/items', { preHandler: [app.authenticate] }, async (request) => {
    const { search, category, home_only, include_inactive } = request.query as {
      search?: string;
      category?: string;
      home_only?: string;
      include_inactive?: string;
    };

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (include_inactive !== 'true') {
      conditions.push('is_active = TRUE');
    }
    if (home_only === 'true') {
      conditions.push('home_service = TRUE');
    }
    if (category && category.trim()) {
      params.push(category.trim());
      conditions.push(`LOWER(COALESCE(category, '')) = LOWER($${params.length})`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      const idx = params.length;
      conditions.push(
        `(name ILIKE $${idx}
          OR COALESCE(category, '') ILIKE $${idx}
          OR COALESCE(code, '') ILIKE $${idx}
          OR COALESCE(requirement_text, '') ILIKE $${idx}
          OR COALESCE(turnaround_text, '') ILIKE $${idx}
          OR COALESCE(modality, '') ILIKE $${idx}
          OR COALESCE(description, '') ILIKE $${idx})`
      );
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT *
       FROM catalog_items
       ${where}
       ORDER BY COALESCE(category, '') ASC, name ASC
       LIMIT 1000`,
      params
    );

    return { items: rows };
  });

  app.post('/catalog/items', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = catalogItemSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Dados inválidos para o item do catálogo.',
      });
    }

    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO catalog_items (
         name, category, code, description, requirement_text, turnaround_text,
         modality, home_service, price_cents, duration_minutes, external_url,
         tags_json, attributes_json, is_active
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14)
       RETURNING *`,
      [
        d.name,
        d.category || null,
        d.code || null,
        d.description || null,
        d.requirement_text || null,
        d.turnaround_text || null,
        d.modality || null,
        d.home_service,
        d.price_cents ?? null,
        d.duration_minutes ?? null,
        d.external_url || null,
        JSON.stringify(d.tags ?? []),
        JSON.stringify(d.attributes ?? {}),
        d.is_active,
      ]
    );

    return reply.code(201).send({ item: rows[0] });
  });

  app.patch('/catalog/items/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = catalogItemSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Dados inválidos para atualizar o item.',
      });
    }

    const { rows: curRows } = await query<Record<string, unknown>>(
      'SELECT * FROM catalog_items WHERE id = $1 LIMIT 1',
      [id]
    );
    const cur = curRows[0];
    if (!cur) {
      return reply.code(404).send({ error: 'Item não encontrado no catálogo.' });
    }

    const d = parsed.data;
    const { rows } = await query(
      `UPDATE catalog_items
       SET name = $1,
           category = $2,
           code = $3,
           description = $4,
           requirement_text = $5,
           turnaround_text = $6,
           modality = $7,
           home_service = $8,
           price_cents = $9,
           duration_minutes = $10,
           external_url = $11,
           tags_json = $12::jsonb,
           attributes_json = $13::jsonb,
           is_active = $14,
           updated_at = NOW()
       WHERE id = $15
       RETURNING *`,
      [
        d.name !== undefined ? d.name : cur.name,
        d.category !== undefined ? (d.category || null) : cur.category,
        d.code !== undefined ? (d.code || null) : cur.code,
        d.description !== undefined ? (d.description || null) : cur.description,
        d.requirement_text !== undefined ? (d.requirement_text || null) : cur.requirement_text,
        d.turnaround_text !== undefined ? (d.turnaround_text || null) : cur.turnaround_text,
        d.modality !== undefined ? (d.modality || null) : cur.modality,
        d.home_service !== undefined ? d.home_service : cur.home_service,
        d.price_cents !== undefined ? d.price_cents : cur.price_cents,
        d.duration_minutes !== undefined ? d.duration_minutes : cur.duration_minutes,
        d.external_url !== undefined ? (d.external_url || null) : cur.external_url,
        JSON.stringify(d.tags !== undefined ? d.tags : (cur.tags_json ?? [])),
        JSON.stringify(d.attributes !== undefined ? d.attributes : (cur.attributes_json ?? {})),
        d.is_active !== undefined ? d.is_active : cur.is_active,
        id,
      ]
    );

    return { item: rows[0] };
  });

  app.delete('/catalog/items/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { rowCount } = await query('DELETE FROM catalog_items WHERE id = $1', [id]);
    if (rowCount === 0) {
      return reply.code(404).send({ error: 'Item não encontrado no catálogo.' });
    }
    return { ok: true };
  });

  app.post('/catalog/import', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = bulkImportSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Texto inválido para importação.',
      });
    }

    const drafts = parseBulkCatalogText(parsed.data.raw_text, parsed.data.default_category);
    if (drafts.length === 0) {
      return reply.code(400).send({
        error:
          'Não foi possível identificar itens no texto colado. Cole links Markdown ou linhas no formato Nome | Preparo | Prazo | Modalidade.',
      });
    }

    const summary = await withTransaction(async (client) => {
      let created = 0;
      let updated = 0;

      for (const draft of drafts) {
        const { rows: existing } = await client.query<{ id: string }>(
          'SELECT id FROM catalog_items WHERE LOWER(name) = LOWER($1) LIMIT 1',
          [draft.name]
        );

        if (existing[0]) {
          await client.query(
            `UPDATE catalog_items
             SET category = COALESCE($1, category),
                 requirement_text = COALESCE($2, requirement_text),
                 turnaround_text = COALESCE($3, turnaround_text),
                 modality = COALESCE($4, modality),
                 home_service = $5,
                 price_cents = COALESCE($6, price_cents),
                 external_url = COALESCE($7, external_url),
                 is_active = TRUE,
                 updated_at = NOW()
             WHERE id = $8`,
            [
              draft.category,
              draft.requirement_text,
              draft.turnaround_text,
              draft.modality,
              draft.home_service,
              draft.price_cents,
              draft.external_url,
              existing[0].id,
            ]
          );
          updated++;
        } else {
          await client.query(
            `INSERT INTO catalog_items (
               name, category, requirement_text, turnaround_text,
               modality, home_service, price_cents, external_url, is_active
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)`,
            [
              draft.name,
              draft.category,
              draft.requirement_text,
              draft.turnaround_text,
              draft.modality,
              draft.home_service,
              draft.price_cents,
              draft.external_url,
            ]
          );
          created++;
        }
      }

      const { rows: items } = await client.query(
        'SELECT * FROM catalog_items WHERE is_active = TRUE ORDER BY COALESCE(category, \'\') ASC, name ASC LIMIT 1000'
      );
      return { created, updated, totalImported: drafts.length, items };
    });

    return reply.code(201).send(summary);
  });
}
