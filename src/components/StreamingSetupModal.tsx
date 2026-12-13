import { Check, X } from 'lucide-react';
import { STREAMING_SERVICES } from '../data/starterMovies';
import type { UserStreaming } from '../types/movie';

interface StreamingSetupModalProps {
  selected: UserStreaming[];
  isFirstVisit: boolean;
  onToggle: (service: UserStreaming) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onConfirm: () => void;
}

export function StreamingSelectorBar({
  selected,
  onToggle,
  onSelectAll,
  onClearAll,
}: {
  selected: UserStreaming[];
  onToggle: (service: UserStreaming) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
}) {
  return (
    <div className="ink-card-sm rounded-2xl p-3.5 sm:p-4 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-sans text-[9.5px] uppercase tracking-widest font-bold text-[#567863]">
            MEUS STREAMINGS NO BRASIL
          </span>
          <h3 className="font-display-styled text-[0.98rem] sm:text-[1.06rem] text-[#262220] leading-tight">
            Assinaturas ativas (<span className="font-sans">{selected.length}</span>)
          </h3>
        </div>
        <div className="flex items-center gap-1.5 text-[12px] font-bold">
          <button
            type="button"
            onClick={onSelectAll}
            className="min-h-[32px] px-[11px] py-[5px] rounded-lg border border-[#262220] bg-[#EFE6D8] hover:bg-[#F2D388] text-[#24191C] transition-colors"
          >
            Todos
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[32px] px-[11px] py-[5px] rounded-lg border border-[#262220] bg-[#FCF9F2] hover:bg-[#FDECF1] text-[#262220] transition-colors"
          >
            Limpar
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STREAMING_SERVICES.map((service) => {
          const active = selected.includes(service.id);
          return (
            <button
              key={service.id}
              type="button"
              onClick={() => onToggle(service.id)}
              className={`ink-btn min-h-[34px] px-[13px] py-[7px] rounded-xl text-[12.8px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap leading-none ${
                active
                  ? 'bg-[#262220] text-[#FCF9F2]'
                  : 'bg-[#FCF9F2] text-[#262220] hover:bg-[#FDECF1]'
              }`}
            >
              {active && <Check className="w-3 h-3 text-[#F2D388]" />}
              <span>{service.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function StreamingSetupModal({
  selected,
  isFirstVisit,
  onToggle,
  onSelectAll,
  onClearAll,
  onConfirm,
}: StreamingSetupModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom bg-[#262220]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="streaming-setup-title"
    >
      <div className="w-full max-w-lg ink-card rounded-3xl p-5 sm:p-6 flex flex-col gap-4 max-h-[88dvh] modal-scroll">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-tech text-[9.5px] uppercase tracking-widest font-bold text-[#567863]">
              {isFirstVisit ? 'CONFIGURAÇÃO RÁPIDA · 10 SEGUNDOS' : 'MEUS STREAMINGS NO BRASIL'}
            </p>
            <h2
              id="streaming-setup-title"
              className="font-display-styled text-[1.3rem] sm:text-[1.55rem] text-[#262220] mt-1"
            >
              Quais streamings você assina?
            </h2>
          </div>
          {!isFirstVisit && (
            <button
              type="button"
              onClick={onConfirm}
              aria-label="Fechar"
              className="ink-btn min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-[#FCF9F2] text-[#262220]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <p className="text-[13.5px] text-[#5f5852] leading-relaxed">
          Marque os serviços que você já tem para a máquina priorizar filmes incluídos sem custo extra. Você pode
          alterar isso a qualquer momento.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {STREAMING_SERVICES.map((service) => {
            const active = selected.includes(service.id);
            return (
              <button
                key={service.id}
                type="button"
                onClick={() => onToggle(service.id)}
                className={`ink-btn min-h-[44px] px-[13px] py-2 rounded-2xl text-left flex items-center justify-between gap-3 ${
                  active
                    ? 'bg-[#262220] text-[#FCF9F2]'
                    : 'bg-[#FCF9F2] text-[#262220] hover:bg-[#FDECF1]'
                }`}
              >
                <span className="font-bold text-[12.8px] whitespace-nowrap">{service.label}</span>
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border-[1.5px] ${
                    active
                      ? 'bg-[#F2D388] border-[#F2D388] text-[#24191C]'
                      : 'border-[#262220]/30 text-transparent'
                  }`}
                >
                  <Check className="w-3 h-3" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-[12px] font-bold text-[#5f5852]">
            <button
              type="button"
              onClick={onSelectAll}
              className="min-h-[40px] px-2 hover:text-[#262220] underline-offset-4 hover:underline"
            >
              Marcar todos
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[40px] px-2 hover:text-[#262220] underline-offset-4 hover:underline"
            >
              Limpar
            </button>
          </div>

          <button
            type="button"
            onClick={onConfirm}
            className="ink-btn min-h-[44px] px-5 py-2 rounded-full bg-[#E86B92] text-[#FCF9F2] text-[13px] font-bold whitespace-nowrap"
          >
            {isFirstVisit ? (selected.length > 0 ? 'Continuar' : 'Configurar depois') : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}
