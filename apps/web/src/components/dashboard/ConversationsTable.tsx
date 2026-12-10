import { useMemo, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  ChevronDown,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { RECENT_CONVERSATIONS, type TableStatus } from '../../data/mockDashboard';

interface ConversationsTableProps {
  globalSearch: string;
  onOpenInbox: () => void;
}

const STATUS_BADGE: Record<TableStatus, string> = {
  'IA Ativa': 'bg-[#2CC990] text-white',
  'Pausado (Caso)': 'bg-[#EEF8DF] text-[#4D7C0F]',
  Aguardando: 'bg-[#F1F5F3] text-[#475569]',
  Humano: 'bg-[#084734] text-white',
};

const CHANNEL_DOT: Record<'whatsapp' | 'instagram' | 'messenger', string> = {
  whatsapp: 'bg-[#2CC990]',
  instagram: 'bg-[#084734]',
  messenger: 'bg-[#64748B]',
};

export function ConversationsTable({ globalSearch, onOpenInbox }: ConversationsTableProps) {
  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TableStatus>('ALL');
  const [sortBy, setSortBy] = useState<'name' | 'status'>('name');
  const [page, setPage] = useState(1);

  const filteredRows = useMemo(() => {
    const query = (localSearch || globalSearch).trim().toLowerCase();

    const list = RECENT_CONVERSATIONS.filter((row) => {
      const matchesStatus = statusFilter === 'ALL' || row.status === statusFilter;
      const matchesQuery =
        !query ||
        row.contactName.toLowerCase().includes(query) ||
        row.contactCode.toLowerCase().includes(query) ||
        row.agentOrQueue.toLowerCase().includes(query) ||
        row.channelLabel.toLowerCase().includes(query);

      return matchesStatus && matchesQuery;
    });

    return [...list].sort((a, b) =>
      sortBy === 'name'
        ? a.contactName.localeCompare(b.contactName)
        : a.status.localeCompare(b.status)
    );
  }, [globalSearch, localSearch, statusFilter, sortBy]);

  return (
    <section className="rounded-2xl border border-[#E5ECE9] bg-white p-5">
      {/* Table Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[16px] font-bold text-[#13251E]">
          Atendimentos Recentes
        </h2>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7C8E87]" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Buscar contato..."
              className="h-9 w-[190px] rounded-xl border border-[#E5ECE9] bg-[#F7FAF9] pr-3 pl-8.5 text-[12.5px] text-[#13251E] placeholder-[#8A9B94] focus:border-[#2CC990] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Filter Dropdown Button (estilo verde suave da imagem) */}
          <div className="relative">
            <SlidersHorizontal className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#183426]" />
            <select
              aria-label="Filtrar por status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TableStatus)}
              className="h-9 cursor-pointer appearance-none rounded-xl bg-[#DFF2CF] pr-8 pl-8.5 text-[12.5px] font-semibold text-[#183426] transition-colors hover:bg-[#D2EBBF] focus:outline-none"
            >
              <option value="ALL">Filtrar: Todos</option>
              <option value="IA Ativa">IA Ativa</option>
              <option value="Pausado (Caso)">Pausado (Caso)</option>
              <option value="Humano">Humano</option>
              <option value="Aguardando">Aguardando</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#183426]" />
          </div>

          {/* Sort Button */}
          <button
            type="button"
            onClick={() => setSortBy((prev) => (prev === 'name' ? 'status' : 'name'))}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E5ECE9] bg-[#F7FAF9] px-3 text-[12.5px] font-medium text-[#384B44] transition-colors hover:border-[#2CC990]"
          >
            <span className="text-[#788A83]">Ordenar:</span>
            <span className="font-semibold text-[#13251E]">
              {sortBy === 'name' ? 'Nome' : 'Status'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#687A73]" />
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead>
            <tr className="rounded-xl bg-[#F5F8F7] text-[12px] font-semibold text-[#5E7069]">
              <th className="rounded-l-xl px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Contato <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
              <th className="px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Agente / Fila <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
              <th className="px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Data <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
              <th className="px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Canal <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
              <th className="px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Início - Fim <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
              <th className="px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Duração <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
              <th className="px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Execução <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
              <th className="rounded-r-xl px-4 py-3 text-right">
                <span className="inline-flex items-center gap-1">
                  Status <ArrowUpDown className="h-3 w-3 opacity-60" />
                </span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F0F4F2] text-[13px]">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[13px] text-[#687A73]">
                  Nenhuma conversa encontrada com os filtros atuais.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr
                  key={row.id}
                  onClick={onOpenInbox}
                  className="cursor-pointer transition-colors hover:bg-[#F7FBF9]"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div
                        style={{ backgroundColor: row.avatarBg }}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold text-[#13251E]"
                      >
                        {row.initials}
                      </div>
                      <div>
                        <div className="font-semibold text-[#13251E]">
                          {row.contactName}
                        </div>
                        <div className="text-[11px] font-medium text-[#84958E] tabular-nums">
                          {row.contactCode}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <div className="font-medium text-[#13251E]">{row.agentOrQueue}</div>
                    <div className="text-[11px] text-[#84958E]">{row.department}</div>
                  </td>

                  <td className="px-4 py-3 font-medium text-[#384B44] tabular-nums">
                    {row.date}
                  </td>

                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 font-medium text-[#384B44]">
                      <span className={`h-2 w-2 rounded-full ${CHANNEL_DOT[row.channel]}`} />
                      {row.channelLabel}
                    </span>
                  </td>

                  <td className="px-4 py-3 font-medium text-[#384B44] tabular-nums">
                    {row.windowTime}
                  </td>

                  <td className="px-4 py-3 font-medium text-[#384B44] tabular-nums">
                    {row.duration}
                  </td>

                  <td className="px-4 py-3 font-medium text-[#5E7069] tabular-nums">
                    {row.tokensOrSteps}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <span
                      className={`inline-flex min-w-[96px] items-center justify-center rounded-full px-3 py-1 text-[11.5px] font-semibold ${STATUS_BADGE[row.status]}`}
                    >
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F0F4F2] pt-4 text-[12.5px] text-[#687A73]">
        <div className="flex items-center gap-2">
          <span>Mostrando</span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-[#E5ECE9] bg-[#F7FAF9] px-2.5 py-1 font-semibold text-[#13251E] tabular-nums">
            {filteredRows.length}
          </span>
          <span>de 102 resultados</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5ECE9] text-[#687A73] transition-colors hover:bg-[#F3F8F6]"
            aria-label="Página anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {[1, 2, 3].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => setPage(num)}
              className={`flex h-8 w-8 items-center justify-center rounded-lg text-[12.5px] font-semibold tabular-nums transition-colors ${
                page === num
                  ? 'bg-[#2CC990] text-white shadow-sm'
                  : 'text-[#5E7069] hover:bg-[#F3F8F6]'
              }`}
            >
              {num}
            </button>
          ))}

          <span className="px-1 text-[#93A39D]">...</span>

          <button
            type="button"
            onClick={() => setPage(11)}
            className={`flex h-8 w-8 items-center justify-center rounded-lg text-[12.5px] font-semibold tabular-nums transition-colors ${
              page === 11
                ? 'bg-[#2CC990] text-white shadow-sm'
                : 'text-[#5E7069] hover:bg-[#F3F8F6]'
            }`}
          >
            11
          </button>

          <button
            type="button"
            onClick={() => setPage((p) => Math.min(11, p + 1))}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5ECE9] text-[#687A73] transition-colors hover:bg-[#F3F8F6]"
            aria-label="Próxima página"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
