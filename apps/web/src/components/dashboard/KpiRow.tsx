import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { MONTHLY_OVERVIEW } from '../../data/mockDashboard';

export function KpiRow() {
  const [period, setPeriod] = useState<'6m' | '3m'>('6m');
  const chartData = period === '6m' ? MONTHLY_OVERVIEW : MONTHLY_OVERVIEW.slice(3);

  return (
    <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* 3 KPI Cards (7 cols on xl) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 xl:col-span-7">
        {/* Card 1: Soft Lime-Mint (estilo "Present" da imagem) */}
        <div className="flex flex-col justify-between rounded-2xl bg-[#DFF2CF] p-5 sm:col-span-4">
          <div>
            <span className="text-[14px] font-semibold text-[#183426]">
              IA Ativa
            </span>
          </div>

          <div className="my-4 flex items-baseline justify-between gap-2">
            <div>
              <div className="text-[36px] font-bold leading-none tracking-tight text-[#13251E] tabular-nums">
                93
              </div>
              <div className="mt-1 text-[11.5px] font-medium text-[#476453]">
                Conversas
              </div>
            </div>

            <div className="text-right">
              <span className="inline-block rounded-full bg-white/65 px-2 py-0.5 text-[11.5px] font-bold text-[#15803D] tabular-nums">
                +4
              </span>
              <div className="mt-0.5 text-[10.5px] text-[#476453]">vs ontem</div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#C8E3B4] pt-3 text-[11.5px] text-[#2B4737]">
            <span>
              <strong className="font-bold text-[#13251E] tabular-nums">82</strong> WhatsApp
            </span>
            <span>
              <strong className="font-bold text-[#13251E] tabular-nums">11</strong> IG/FB
            </span>
          </div>
        </div>

        {/* Card 2: Clean White com Header Mint (estilo "On Leave" da imagem) */}
        <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E5ECE9] bg-white sm:col-span-5">
          <div className="bg-[#2CC990] px-5 py-3">
            <span className="text-[14px] font-semibold text-white">
              Em Atendimento Humano
            </span>
          </div>

          <div className="flex flex-1 flex-col justify-between p-5">
            <div className="my-1 flex items-baseline justify-between gap-2">
              <div>
                <div className="text-[36px] font-bold leading-none tracking-tight text-[#13251E] tabular-nums">
                  16
                </div>
                <div className="mt-1 text-[11.5px] font-medium text-[#70827B]">
                  Conversas
                </div>
              </div>

              <div className="text-right">
                <span className="inline-block rounded-full bg-[#E8F8F1] px-2 py-0.5 text-[11.5px] font-bold text-[#189566] tabular-nums">
                  +2
                </span>
                <div className="mt-0.5 text-[10.5px] text-[#70827B]">vs ontem</div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF2F0] pt-3 text-[11.5px] text-[#5E7069]">
              <span>
                <strong className="font-bold text-[#13251E] tabular-nums">9</strong> Comercial
              </span>
              <span>
                <strong className="font-bold text-[#13251E] tabular-nums">5</strong> Suporte
              </span>
              <span>
                <strong className="font-bold text-[#13251E] tabular-nums">2</strong> Outros
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Deep Forest Emerald (estilo "Absent" da imagem) */}
        <div className="flex flex-col justify-between rounded-2xl bg-[#084734] p-5 text-white sm:col-span-3">
          <div>
            <span className="text-[14px] font-semibold text-white/95">
              Casos IA
            </span>
          </div>

          <div className="my-4">
            <div className="text-[36px] font-bold leading-none tracking-tight text-white tabular-nums">
              3
            </div>
            <div className="mt-1 text-[11.5px] font-medium text-[#A3C9BA]">
              Pausadas
            </div>
          </div>

          <div className="flex items-center gap-1.5 border-t border-white/10 pt-3 text-[11.5px]">
            <span className="rounded-full bg-[#FCA5A5]/20 px-1.5 py-0.5 font-bold text-[#FCA5A5] tabular-nums">
              +2
            </span>
            <span className="text-[#A3C9BA]">vs ontem</span>
          </div>
        </div>
      </div>

      {/* Right Chart Card: Attendance Overview (5 cols on xl) */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#E5ECE9] bg-white p-5 xl:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#13251E]">
            Visão de Atendimentos
          </h2>

          <button
            type="button"
            onClick={() => setPeriod((prev) => (prev === '6m' ? '3m' : '6m'))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5ECE9] bg-[#F7FAF9] px-3 py-1.5 text-[12px] font-medium text-[#384B44] transition-colors hover:border-[#2CC990]"
          >
            <span>{period === '6m' ? 'Últimos 6 Meses' : 'Últimos 3 Meses'}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#687A73]" />
          </button>
        </div>

        <div className="mt-4 flex items-end gap-4">
          {/* Legend */}
          <div className="hidden space-y-2.5 pb-5 sm:block">
            <div className="flex items-center gap-2 text-[11.5px] font-medium text-[#52655E]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#DFF2CF]" />
              <span>IA Autônoma</span>
            </div>
            <div className="flex items-center gap-2 text-[11.5px] font-medium text-[#52655E]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2CC990]" />
              <span>Humano</span>
            </div>
            <div className="flex items-center gap-2 text-[11.5px] font-medium text-[#52655E]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#084734]" />
              <span>Casos IA</span>
            </div>
          </div>

          {/* Stacked Pill Bar Chart */}
          <div className="flex flex-1 items-end gap-3">
            {/* Y Axis */}
            <div className="flex h-[126px] flex-col justify-between pb-5 text-[10.5px] font-medium text-[#8C9D96] tabular-nums">
              <span>100%</span>
              <span>75%</span>
              <span>50%</span>
              <span>25%</span>
              <span>0%</span>
            </div>

            {/* Bars */}
            <div className="grid flex-1 grid-cols-6 items-end gap-2.5">
              {chartData.map((point) => (
                <div key={point.month} className="flex flex-col items-center gap-1.5">
                  <div className="flex h-[106px] w-full max-w-[26px] flex-col justify-end gap-[3px]">
                    <div
                      style={{ height: `${point.pausedPercent}%` }}
                      className="w-full rounded-[5px] bg-[#084734] transition-all duration-300"
                      title={`Casos IA: ${point.pausedPercent}%`}
                    />
                    <div
                      style={{ height: `${point.humanPercent}%` }}
                      className="w-full rounded-[5px] bg-[#2CC990] transition-all duration-300"
                      title={`Humano: ${point.humanPercent}%`}
                    />
                    <div
                      style={{ height: `${point.aiPercent}%` }}
                      className="w-full rounded-[5px] bg-[#DFF2CF] transition-all duration-300"
                      title={`IA Autônoma: ${point.aiPercent}%`}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-[#6C7E77]">
                    {point.month}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
