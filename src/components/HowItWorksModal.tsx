import { useMemo, useState } from 'react';
import { Search, Trash2, X } from 'lucide-react';
import { STREAMING_SERVICES, VIBE_META } from '../data/starterMovies';
import type { Movie, Vibe } from '../types/movie';
import { formatRuntime } from '../utils/gachaLogic';

interface WatchlistCatalogProps {
  movies: Movie[];
  watchedIds: Set<string>;
  onRemoveMovie: (movieId: string) => void;
  onResetStarter: () => void;
  showRules?: boolean;
}

interface HowItWorksModalProps extends WatchlistCatalogProps {
  onClose: () => void;
}

export function WatchlistCatalogSection({
  movies,
  watchedIds,
  onRemoveMovie,
  onResetStarter,
  showRules = true,
}: WatchlistCatalogProps) {
  const [search, setSearch] = useState('');

  const inMachineMovies = useMemo(() => movies.filter((m) => !watchedIds.has(m.id)), [movies, watchedIds]);

  const vibeCounts = useMemo(() => {
    const counts: Record<Vibe, number> = {
      cozy: 0,
      thriller: 0,
      'mind-bending': 0,
      tearjerker: 0,
      adrenaline: 0,
    };
    for (const m of inMachineMovies) {
      counts[m.vibe]++;
    }
    return counts;
  }, [inMachineMovies]);

  const providerCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of STREAMING_SERVICES) map[s.id] = 0;
    map['Rent'] = 0;
    for (const m of inMachineMovies) {
      for (const p of m.providers) {
        map[p] = (map[p] ?? 0) + 1;
      }
    }
    return Object.entries(map).filter(([, count]) => count > 0);
  }, [inMachineMovies]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return movies;
    return movies.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.providers.some((p) => p.toLowerCase().includes(q)) ||
        VIBE_META[m.vibe].label.toLowerCase().includes(q),
    );
  }, [movies, search]);

  return (
    <div className="flex flex-col gap-4">
      {showRules && (
        <div className="grid sm:grid-cols-3 gap-2.5 text-xs sm:text-sm text-[#262220]">
          <div className="ink-card-sm rounded-2xl p-3.5">
            <div className="font-tech text-[11px] uppercase font-bold text-[#9E264C] mb-1">01. SEM REPETIÇÕES</div>
            <p className="text-xs text-[#5f5852] leading-relaxed">
              Os últimos 5 sorteios não se repetem. Filmes que você trouxe da sua lista têm prioridade extra.
            </p>
          </div>
          <div className="ink-card-sm rounded-2xl p-3.5">
            <div className="font-tech text-[11px] uppercase font-bold text-[#567863] mb-1">02. NUNCA TRAVA</div>
            <p className="text-xs text-[#5f5852] leading-relaxed">
              Se nenhum título bater 100% com os filtros, abrimos primeiro a vibe, depois duração e catálogo.
            </p>
          </div>
          <div className="ink-card-sm rounded-2xl p-3.5">
            <div className="font-tech text-[11px] uppercase font-bold text-[#8C5B12] mb-1">03. SALVO AQUI</div>
            <p className="text-xs text-[#5f5852] leading-relaxed">
              Suas listas, notas no Pote e streamings ficam guardados localmente no navegador.
            </p>
          </div>
        </div>
      )}

      {/* Breakdown by Vibe and Streaming */}
      <div className="ink-card-sm rounded-2xl p-4 grid sm:grid-cols-2 gap-4">
        <div>
          <h3 className="font-tech text-[10px] uppercase tracking-widest font-bold text-[#567863] mb-2">
            POR VIBE NA MÁQUINA ({inMachineMovies.length})
          </h3>
          <div className="flex flex-col gap-1.5 text-[12.5px] sm:text-[13.5px]">
            {(Object.keys(VIBE_META) as Vibe[]).map((v) => (
              <div key={v} className="flex items-center justify-between">
                <span className="text-[#262220] font-medium">{VIBE_META[v].label}</span>
                <span className="font-tech text-xs font-bold text-[#262220] tabular-nums">{vibeCounts[v]}</span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="font-tech text-[10px] uppercase tracking-widest font-bold text-[#567863] mb-2">
            POR STREAMING NO BRASIL
          </h3>
          <div className="flex flex-col gap-1.5 text-[12.5px] sm:text-[13.5px]">
            {providerCounts.map(([provider, count]) => (
              <div key={provider} className="flex items-center justify-between">
                <span className="text-[#262220] font-medium">
                  {provider === 'Rent' ? 'Aluguel Digital' : provider}
                </span>
                <span className="font-tech text-xs font-bold text-[#262220] tabular-nums">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Searchable Full Watchlist */}
      <div className="ink-card-sm rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display-styled text-[1.05rem] sm:text-[1.15rem] text-[#262220]">
            Catálogo Completo ({filteredList.length})
          </h3>
          <button
            type="button"
            onClick={onResetStarter}
            className="min-h-[32px] px-[13px] py-[6px] rounded-lg border border-[#262220] bg-[#EFE6D8] hover:bg-[#F2D388] text-[12px] font-bold text-[#24191C] transition-colors"
          >
            Restaurar 35 iniciais
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5f5852] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar filme, vibe ou streaming..."
            className="w-full min-h-[40px] pl-10 pr-4 rounded-xl bg-[#F5EFE6] border-[1.5px] border-[#262220] text-[13.5px] text-[#262220] focus:outline-none focus:bg-white"
          />
        </div>

        <div className="max-h-72 modal-scroll rounded-xl border-[1.5px] border-[#262220] bg-[#FCF9F2] divide-y divide-[#262220]/15">
          {filteredList.map((m) => (
            <div key={m.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13.5px] font-bold text-[#262220] truncate">
                  {m.title}{' '}
                  {watchedIds.has(m.id) ? (
                    <span className="font-tech text-[10px] uppercase text-[#9E264C]">· NO POTE</span>
                  ) : null}
                </div>
                <div className="font-tech text-[11px] text-[#5f5852] tabular-nums truncate">
                  {m.year} · {formatRuntime(m.runtime)} · {VIBE_META[m.vibe].shortLabel} ·{' '}
                  {m.providers.map((p) => (p === 'Rent' ? 'Aluguel' : p)).join(', ')}
                  {m.source && m.source !== 'starter' ? ' · SUA LISTA' : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRemoveMovie(m.id)}
                aria-label={`Remover ${m.title}`}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-[#5f5852] hover:text-[#9E264C] hover:bg-[#FDECF1] shrink-0 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HowItWorksModal({
  movies,
  watchedIds,
  onRemoveMovie,
  onResetStarter,
  onClose,
}: HowItWorksModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom bg-[#262220]/45"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl ink-card rounded-3xl p-5 sm:p-7 flex flex-col gap-5 max-h-[88dvh] modal-scroll"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-tech text-[10px] uppercase tracking-widest font-bold text-[#567863]">
              MANUAL DE INSTRUÇÕES DO CLUBE
            </p>
            <h2
              id="how-modal-title"
              className="font-display-styled text-[1.28rem] sm:text-[1.55rem] text-[#262220] mt-0.5"
            >
              Como funciona & Catálogo
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="ink-btn min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full bg-[#FCF9F2] text-[#262220]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <WatchlistCatalogSection
          movies={movies}
          watchedIds={watchedIds}
          onRemoveMovie={onRemoveMovie}
          onResetStarter={onResetStarter}
        />
      </div>
    </div>
  );
}
