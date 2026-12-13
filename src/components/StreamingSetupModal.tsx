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
    <div className="ink-card-sm rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-sans text-[10px] uppercase tracking-widest font-bold text-[#567863]">
            MEUS STREAMINGS NO BRASIL
          </span>
          <h3 className="font-display-styled text-lg text-[#262220] leading-tight">
            Assinaturas ativas (<span className="font-sans">{selected.length}</span>)
          </h3>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={onSelectAll}
            className="min-h-[36px] px-3 rounded-lg border border-[#262220] bg-[#EFE6D8] hover:bg-[#E8B858] text-[#262220] transition-colors"
          >
            Todos
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[36px] px-3 rounded-lg border border-[#262220] bg-[#FCF9F2] hover:bg-[#FDECF1] text-[#262220] transition-colors"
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
              className={`ink-btn min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'bg-[#262220] text-[#FCF9F2]'
                  : 'bg-[#FCF9F2] text-[#262220] hover:bg-[#FDECF1]'
              }`}
            >
              {active && <Check className="w-3 h-3 text-[#E8B858]" />}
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
      <div className="w-full max-w-lg ink-card rounded-3xl p-5 sm:p-7 flex flex-col gap-5 max-h-[88dvh] modal-scroll">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-tech text-[10px] uppercase tracking-widest font-bold text-[#567863]">
              {isFirstVisit ? 'CONFIGURAÇÃO RÁPIDA · 10 SEGUNDOS' : 'MEUS STREAMINGS NO BRASIL'}
            </p>
            <h2
              id="streaming-setup-title"
              className="font-display-styled text-2xl sm:text-3xl text-[#262220] mt-1"
            >
              Quais streamings você assina?
            </h2>
          </div>
          {!isFirstVisit && (
            <button
              type="button"
              onClick={onConfirm}
              aria-label="Fechar"
              className="ink-btn min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-[#FCF9F2] text-[#262220]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <p className="text-sm text-[#5f5852] leading-relaxed">
          Marque os serviços que você já tem para a máquina priorizar filmes incluídos sem custo extra. Você pode
          alterar isso a qualquer momento.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {STREAMING_SERVICES.map((service) => {
            const active = selected.includes(service.id);
            return (
              <button
                key={service.id}
                type="button"
                onClick={() => onToggle(service.id)}
                className={`ink-btn min-h-[48px] px-4 py-2.5 rounded-2xl text-left flex items-center justify-between gap-3 ${
                  active
                    ? 'bg-[#262220] text-[#FCF9F2]'
                    : 'bg-[#FCF9F2] text-[#262220] hover:bg-[#FDECF1]'
                }`}
              >
                <span className="font-bold text-sm whitespace-nowrap">{service.label}</span>
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border-[1.5px] ${
                    active
                      ? 'bg-[#E8B858] border-[#E8B858] text-[#262220]'
                      : 'border-[#262220]/30 text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5f5852]">
            <button
              type="button"
              onClick={onSelectAll}
              className="min-h-[44px] px-2 hover:text-[#262220] underline-offset-4 hover:underline"
            >
              Marcar todos
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[44px] px-2 hover:text-[#262220] underline-offset-4 hover:underline"
            >
              Limpar
            </button>
          </div>

          <button
            type="button"
            onClick={onConfirm}
            className="ink-btn min-h-[48px] px-6 py-2.5 rounded-full bg-[#E86B92] text-[#FCF9F2] text-sm font-bold whitespace-nowrap"
          >
            {isFirstVisit ? (selected.length > 0 ? 'Continuar' : 'Configurar depois') : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}
