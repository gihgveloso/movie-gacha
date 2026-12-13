import { RotateCcw, Star, X } from 'lucide-react';
import { VIBE_META } from '../data/starterMovies';
import type { WatchedEntry } from '../types/movie';

interface JarContentProps {
  entries: WatchedEntry[];
  onRate: (movieId: string, rating: number) => void;
  onReturnToGlobe: (movieId: string) => void;
}

interface JarModalProps extends JarContentProps {
  onClose: () => void;
}

const FOUR_WEEKS_MS = 28 * 24 * 60 * 60 * 1000;

export function JarContent({ entries, onRate, onReturnToGlobe }: JarContentProps) {
  const now = Date.now();

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-tech text-[9.5px] uppercase tracking-widest font-bold text-[#567863] tabular-nums">
            {entries.length} {entries.length === 1 ? 'INGRESSO GUARDADO' : 'INGRESSOS GUARDADOS'}
          </p>
          <h2 className="font-display-styled text-[1.28rem] sm:text-[1.55rem] text-[#262220] mt-0.5 leading-tight">
            O Pote de Assistidos
          </h2>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="ink-card-sm rounded-2xl py-9 px-5 text-center flex flex-col items-center gap-2">
          <p className="font-display-styled text-[1.08rem] text-[#262220]">Seu pote ainda está vazio.</p>
          <p className="text-[13.5px] text-[#5f5852] max-w-sm leading-relaxed">
            Quando você puxar a alavanca e marcar um filme como “Já vi”, o ingresso vem morar aqui para você dar nota.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {entries.map((entry) => {
            const elapsed = now - entry.watchedAt;
            const canReturn = elapsed >= FOUR_WEEKS_MS;
            const daysRemaining = Math.max(1, Math.ceil((FOUR_WEEKS_MS - elapsed) / (24 * 60 * 60 * 1000)));
            const dateLabel = new Date(entry.watchedAt).toLocaleDateString('pt-BR');
            const meta = VIBE_META[entry.movie.vibe];

            return (
              <div key={entry.movieId} className="ink-card-sm rounded-2xl p-3 sm:p-3.5 flex flex-col gap-2">
                <div className="min-w-0">
                  <div className="font-tech text-[9.5px] uppercase font-bold text-[#5f5852] tabular-nums">
                    <span style={{ color: meta.accentHex }}>{meta.shortLabel}</span> · {entry.movie.year} · ASSISTIDO EM{' '}
                    {dateLabel}
                  </div>
                  <h3 className="font-display-styled text-[0.98rem] sm:text-[1.08rem] text-[#262220] leading-snug mt-0.5">
                    {entry.movie.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-dashed border-[#262220]/25">
                  {/* 1-5 Star Stamp Rating */}
                  <div className="flex items-center" role="group" aria-label={`Avaliação para ${entry.movie.title}`}>
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= entry.rating;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => onRate(entry.movieId, star)}
                          aria-label={`${star} estrela${star > 1 ? 's' : ''}`}
                          className="min-h-[38px] min-w-[32px] flex items-center justify-center transition-transform active:scale-90"
                        >
                          <Star
                            className="w-4 h-4"
                            fill={active ? '#F2D388' : 'none'}
                            stroke={active ? '#262220' : '#a19890'}
                            strokeWidth={2}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {canReturn ? (
                    <button
                      type="button"
                      onClick={() => onReturnToGlobe(entry.movieId)}
                      className="ink-btn min-h-[36px] px-[13px] py-[7px] rounded-xl bg-[#F2D388] hover:bg-[#ECC770] text-[12.8px] font-bold text-[#24191C] inline-flex items-center gap-1.5 leading-none"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Devolver à máquina</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="font-sans text-[11px] font-semibold text-[#5f5852] tabular-nums">
                        Volta em {daysRemaining}d
                      </span>
                      <button
                        type="button"
                        onClick={() => onReturnToGlobe(entry.movieId)}
                        className="ink-btn min-h-[34px] px-[13px] py-[7px] rounded-lg bg-[#FCF9F2] text-[12.8px] font-bold text-[#9E264C] leading-none"
                      >
                        Devolver antes
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function JarModal({ entries, onRate, onReturnToGlobe, onClose }: JarModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom bg-[#262220]/45"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="O Pote de Filmes Assistidos"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg ink-card rounded-3xl p-5 sm:p-7 flex flex-col gap-4 max-h-[88dvh] modal-scroll"
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar O Pote"
            className="ink-btn min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full bg-[#FCF9F2] text-[#262220]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <JarContent entries={entries} onRate={onRate} onReturnToGlobe={onReturnToGlobe} />
      </div>
    </div>
  );
}
