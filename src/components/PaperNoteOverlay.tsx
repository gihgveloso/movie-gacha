import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ExternalLink, EyeOff, Play, RotateCw, X } from 'lucide-react';
import { VIBE_META } from '../data/starterMovies';
import type { Movie, SpinResult } from '../types/movie';
import type { NoteScreenRect } from './GachaCanvas3D';
import { formatRuntime, getPosterUrl } from '../utils/gachaLogic';
import { OptionIllustration } from './CinemaIllustrations';

interface PaperNoteOverlayProps {
  result: SpinResult;
  noteRect: NoteScreenRect | null;
  onPosterResolved?: (movieId: string, posterUrl: string) => void;
  onImdbResolved?: (movieId: string, imdbId: string, imdbRating: number | null) => void;
  onSpinAgain: () => void;
  onSnooze: () => void;
  onMarkWatched: () => void;
  onClose: () => void;
}

function StreamingMiniBadge({ provider }: { provider: string }) {
  const key = provider.toLowerCase();
  let bg = '#F2D388';
  let fg = '#262220';
  let label = provider === 'Rent' ? 'Aluguel' : provider;
  let accentDot: string | null = null;

  if (key.includes('netflix')) {
    bg = '#D81F26';
    fg = '#FCF9F2';
    label = 'Netflix';
  } else if (key.includes('prime')) {
    bg = '#0D2538';
    fg = '#FCF9F2';
    accentDot = '#00A8E1';
    label = 'Prime Video';
  } else if (key.includes('max') || key.includes('hbo')) {
    bg = '#3B1E8A';
    fg = '#FCF9F2';
    accentDot = '#C6B7FF';
    label = 'Max';
  } else if (key.includes('disney')) {
    bg = '#113CCF';
    fg = '#FCF9F2';
    accentDot = '#6AE3FF';
    label = 'Disney+';
  } else if (key.includes('mubi')) {
    bg = '#262220';
    fg = '#FCF9F2';
    accentDot = '#F2D388';
    label = 'MUBI';
  } else if (key.includes('apple')) {
    bg = '#2B2624';
    fg = '#FCF9F2';
    accentDot = '#F2D388';
    label = 'Apple TV+';
  } else if (key.includes('paramount')) {
    bg = '#0064FF';
    fg = '#FCF9F2';
    label = 'Paramount+';
  } else if (key.includes('globo')) {
    bg = '#D63A62';
    fg = '#FCF9F2';
    label = 'Globoplay';
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border-[1.5px] border-[#262220] shadow-[1.5px_1.5px_0_#262220] text-[11px] font-bold leading-none whitespace-nowrap"
      style={{ backgroundColor: bg, color: fg }}
    >
      {accentDot && (
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: accentDot }}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}

function CinemaClubStampSeal() {
  const [failed, setFailed] = useState(false);

  if (!failed) {
    return (
      <img
        src="/assets/illustrations/image_b1fdbcd0.png"
        alt="Cinema Club Admit One"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover scale-[1.42] pointer-events-none select-none"
      />
    );
  }

  return (
    <svg
      viewBox="0 0 96 96"
      className="w-16 h-16 pointer-events-none select-none -rotate-12"
      aria-hidden="true"
    >
      <circle
        cx="48"
        cy="48"
        r="43"
        fill="#FCF9F2"
        stroke="#8F2B4D"
        strokeWidth="2.5"
        strokeDasharray="3.5 2"
      />
      <circle cx="48" cy="48" r="35" fill="none" stroke="#8F2B4D" strokeWidth="1.2" />
      <path
        d="M48 34 L51.4 42.2 L60 43 L53.4 48.6 L55.4 57 L48 52.4 L40.6 57 L42.6 48.6 L36 43 L44.6 42.2 Z"
        fill="#F2D388"
        stroke="#262220"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TicketPoster({
  movie,
  size = 'lg',
  onPosterResolved,
}: {
  movie: Movie;
  size?: 'lg' | 'sm';
  onPosterResolved?: (movieId: string, posterUrl: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [fetchedPoster, setFetchedPoster] = useState<string>('');
  const meta = VIBE_META[movie.vibe];

  const initialPoster = getPosterUrl(movie);
  const activePoster = initialPoster || fetchedPoster;

  useEffect(() => {
    setImgFailed(false);
    if (getPosterUrl(movie)) return;
    let cancelled = false;
    fetch(`/api/tmdb?title=${encodeURIComponent(movie.title)}&year=${movie.year}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { poster?: string } | null) => {
        if (!cancelled && data?.poster) {
          const url = getPosterUrl({ poster: data.poster } as Movie);
          if (url) {
            setFetchedPoster(url);
            onPosterResolved?.(movie.id, url);
          }
        }
      })
      .catch(() => {
        // Keep fallback
      });
    return () => {
      cancelled = true;
    };
  }, [movie.id, movie.title, movie.year, movie.poster, movie.poster_path, onPosterResolved]);

  const sizeClass = size === 'sm' ? 'w-20 sm:w-24' : 'w-28 sm:w-36';
  const cleanTitle = movie.title.split('(')[0].trim();

  return (
    <div className="relative shrink-0">
      {/* Postage-stamp outer ivory border + thick #262220 ink outline */}
      <div
        className={`${sizeClass} aspect-[2/3] p-1.5 rounded-[10px] bg-[#FCF9F2] border-2 border-[#262220] shadow-[4px_4px_0_#262220] relative`}
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(38,34,32,0.16) 1px, transparent 1px)',
          backgroundSize: '8px 8px',
        }}
      >
        <div className="w-full h-full rounded-[6px] border-[1.5px] border-[#262220] overflow-hidden bg-[#FCF9F2]">
          {activePoster && !imgFailed ? (
            <img
              src={activePoster}
              alt={`Pôster de ${movie.title}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div
              className="w-full h-full flex flex-col justify-between p-2 select-none"
              style={{ backgroundColor: meta.bgTint }}
            >
              <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-[#262220]">
                <span className="truncate uppercase" style={{ color: meta.accentHex }}>
                  {meta.shortLabel}
                </span>
                <span className="tabular-nums shrink-0">{movie.year}</span>
              </div>

              <div className="flex items-center justify-center my-auto py-0.5">
                <OptionIllustration
                  kind={movie.vibe}
                  className={size === 'sm' ? 'w-9 h-9' : 'w-12 h-12 sm:w-14 sm:h-14'}
                />
              </div>

              <div className="border-t border-[#262220]/25 pt-1 text-center">
                <div
                  className={`font-display-styled leading-tight text-[#262220] line-clamp-2 ${
                    size === 'sm' ? 'text-[10px]' : 'text-[12px]'
                  }`}
                >
                  {cleanTitle}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {size === 'lg' && (
        <div className="absolute -bottom-5 -right-4 z-10 w-[76px] h-[76px] sm:w-[86px] sm:h-[86px] rounded-full overflow-hidden -rotate-12 mix-blend-normal opacity-100 pointer-events-none select-none">
          <CinemaClubStampSeal />
        </div>
      )}
    </div>
  );
}

function youtubeTrailerUrl(title: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} trailer oficial`)}`;
}

function whereToWatchUrl(title: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${title} onde assistir`)}`;
}

function imdbMovieUrl(title: string, imdbId?: string): string {
  if (imdbId) {
    return `https://www.imdb.com/title/${imdbId}/`;
  }
  const clean = title.split('(')[0].trim();
  return `https://www.imdb.com/find/?q=${encodeURIComponent(clean)}`;
}

function ImdbBadge({
  movie,
  onImdbResolved,
}: {
  movie: Movie;
  onImdbResolved?: (movieId: string, imdbId: string, imdbRating: number | null) => void;
}) {
  const [resolvedId, setResolvedId] = useState<string>(movie.imdbId ?? '');
  const [resolvedRating, setResolvedRating] = useState<number | null>(movie.imdbRating ?? null);

  useEffect(() => {
    setResolvedId(movie.imdbId ?? '');
    setResolvedRating(movie.imdbRating ?? null);
    if (movie.imdbId && movie.imdbRating != null) return;

    let cancelled = false;
    fetch(`/api/tmdb?title=${encodeURIComponent(movie.title)}&year=${movie.year}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { imdbId?: string; imdbRating?: number | null } | null) => {
        if (cancelled || !data) return;
        const nextId = data.imdbId || movie.imdbId || '';
        const nextRating = typeof data.imdbRating === 'number' ? data.imdbRating : (movie.imdbRating ?? null);
        if (nextId) setResolvedId(nextId);
        if (nextRating != null) setResolvedRating(nextRating);
        if (nextId || nextRating != null) {
          onImdbResolved?.(movie.id, nextId, nextRating);
        }
      })
      .catch(() => {
        // Keep clean IMDb link fallback
      });
    return () => {
      cancelled = true;
    };
  }, [movie.id, movie.title, movie.year, movie.imdbId, movie.imdbRating, onImdbResolved]);

  const activeId = movie.imdbId || resolvedId;
  const activeRating = movie.imdbRating ?? resolvedRating;

  return (
    <a
      href={imdbMovieUrl(movie.title, activeId)}
      target="_blank"
      rel="noopener noreferrer"
      title="Abrir página do filme no IMDb"
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F2D388] hover:bg-[#ECC770] border-[1.5px] border-[#24191C] shadow-[1.5px_1.5px_0_#24191C] text-[11px] font-extrabold text-[#24191C] leading-none whitespace-nowrap transition-transform active:translate-y-[1px]"
    >
      <span>★ IMDb{typeof activeRating === 'number' && activeRating > 0 ? ` ${activeRating.toFixed(1)}` : ''}</span>
      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
    </a>
  );
}

export default function PaperNoteOverlay({
  result,
  noteRect,
  onPosterResolved,
  onImdbResolved,
  onSpinAgain,
  onSnooze,
  onMarkWatched,
  onClose,
}: PaperNoteOverlayProps) {
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isDouble = result.mode === 'double' && result.movies.length === 2;
  const totalRuntime = result.movies.reduce((acc, m) => acc + m.runtime, 0);

  // Seamless continuous expansion directly from the dispensed mini ticket rect (noteRect) to screen center over 0.8s
  useLayoutEffect(() => {
    const card = cardRef.current;
    const backdrop = backdropRef.current;
    if (!card || !backdrop) return;

    const finalRect = card.getBoundingClientRect();
    let dx = 0;
    let dy = 80;
    let sx = 0.24;
    let sy = 0.24;

    if (noteRect && noteRect.width > 8 && noteRect.height > 8 && finalRect.width > 0 && finalRect.height > 0) {
      dx = noteRect.left + noteRect.width / 2 - (finalRect.left + finalRect.width / 2);
      dy = noteRect.top + noteRect.height / 2 - (finalRect.top + finalRect.height / 2);
      sx = Math.min(0.95, Math.max(0.16, noteRect.width / finalRect.width));
      sy = Math.min(0.95, Math.max(0.16, noteRect.height / finalRect.height));
    }

    // Frame 0: lock ticket cleanly onto the dispensed slot position with zero transition
    card.style.transition = 'none';
    card.style.transformOrigin = 'center center';
    card.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
    card.style.opacity = '1';

    backdrop.style.transition = 'none';
    backdrop.style.backgroundColor = 'rgba(20, 14, 16, 0)';
    backdrop.style.backdropFilter = 'blur(0px) brightness(1)';

    // Force layout flush before triggering continuous 0.8s expansion
    void card.offsetWidth;

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        card.style.transition = 'transform 760ms cubic-bezier(0.22, 1, 0.36, 1)';
        card.style.transform = 'translate3d(0px, 0px, 0) scale(1, 1)';

        backdrop.style.transition =
          'background-color 760ms cubic-bezier(0.22, 1, 0.36, 1), backdrop-filter 760ms cubic-bezier(0.22, 1, 0.36, 1)';
        backdrop.style.backgroundColor = 'rgba(20, 14, 16, 0.36)';
        backdrop.style.backdropFilter = 'blur(4px) brightness(0.4)';
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [noteRect]);

  return (
    <div
      ref={backdropRef}
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 safe-top safe-bottom"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Ingresso de filme sorteado"
    >
      <div
        ref={cardRef}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[560px] max-h-[88dvh] modal-scroll rounded-[18px] bg-[#FCF9F2] border-2 border-[#262220] shadow-[6px_6px_0_#262220] flex flex-col overflow-x-hidden will-change-transform"
      >
        {/* Top Retro Cinema Admission Band (Monospace strictly on ticket serial code) */}
        <div className="relative bg-[#8F2B4D] border-b-2 border-[#262220] px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 font-meta text-[10px] sm:text-[11px] uppercase tracking-[0.14em] font-bold text-[#F5DC9C]">
              <span>★ ADMIT ONE ★</span>
              <span aria-hidden="true">•</span>
              <span className="truncate">NO. 042-GACHA</span>
            </div>
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#FCF9F2]/95 mt-0.5">
              Sessão Selecionada
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar ingresso"
            className="w-8 h-8 rounded-full bg-[#FCF9F2] border-2 border-[#262220] shadow-[2px_2px_0_#262220] flex items-center justify-center text-[#262220] hover:bg-[#F2D388] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Upper Punched Side Notches Strip */}
        <div className="relative flex items-center bg-[#E8527A] border-b-2 border-[#262220] px-5 py-1.5" aria-hidden="true">
          <span className="w-3.5 h-6 -ml-5 rounded-r-full bg-[#262220]/55 border-y-2 border-r-2 border-[#262220]" />
          <div className="flex-1 flex items-center justify-between px-2 font-meta text-[9px] uppercase tracking-[0.18em] font-bold text-[#FCF9F2]">
            <span>★ CINEMA CLUB ★</span>
            <span>EXIBIÇÃO ESPECIAL</span>
            <span>★ 35MM ★</span>
          </div>
          <span className="w-3.5 h-6 -mr-5 rounded-l-full bg-[#262220]/55 border-y-2 border-l-2 border-[#262220]" />
        </div>

        {/* Main Ticket Body */}
        <div className="p-4 sm:p-6 flex flex-col gap-4 bg-[#FCF9F2]">
          {result.relaxedNote && (
            <p className="text-xs font-semibold text-[#262220] bg-[#FBF1DB] border-2 border-[#262220] rounded-xl px-3.5 py-2 leading-snug">
              {result.relaxedNote}
            </p>
          )}

          {!isDouble ? (
            (() => {
              const movie = result.movies[0];
              const meta = VIBE_META[movie.vibe];

              return (
                <>
                  <div className="flex items-start justify-between gap-4 sm:gap-5">
                    <div className="min-w-0 flex-1 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs uppercase tracking-wider font-bold text-[#5d554f] tabular-nums leading-snug">
                        <span>
                          Duração: <span className="text-[#262220]">{formatRuntime(movie.runtime)}</span>
                          {' • '}
                          Ano: <span className="text-[#262220]">{movie.year}</span>
                          {' • '}
                          Vibe: <span style={{ color: meta.accentHex }}>{meta.shortLabel}</span>
                        </span>
                        <ImdbBadge movie={movie} onImdbResolved={onImdbResolved} />
                      </div>

                      {/* Chunky Fraunces Movie Title */}
                      <h2 className="font-display-styled text-[1.35rem] sm:text-[1.75rem] text-[#262220] leading-[1.08] text-balance">
                        {movie.title}
                      </h2>

                      {/* Miniature Colorful Streaming Logo Badges */}
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[11px] uppercase tracking-wide font-bold text-[#3D7A55]">
                          Onde assistir no Brasil
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {movie.providers.map((p) => (
                            <StreamingMiniBadge key={p} provider={p} />
                          ))}
                        </div>
                      </div>
                    </div>

                    <TicketPoster movie={movie} size="lg" onPosterResolved={onPosterResolved} />
                  </div>

                  {/* Readable Editorial Why Line */}
                  <p className="text-[13px] sm:text-[13.8px] font-medium text-[#262220] leading-relaxed bg-[#F5EFE6] border-2 border-[#262220] rounded-xl p-3 shadow-[2px_2px_0_#262220]">
                    “{movie.why}”
                  </p>

                  {/* Coupon-Styled Primary Links */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <a
                      href={youtubeTrailerUrl(movie.title)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ink-btn min-h-[42px] px-[13px] py-[7px] rounded-xl bg-[#262220] text-[#FCF9F2] text-[12.8px] font-bold flex items-center justify-center gap-2"
                    >
                      <Play className="w-3.5 h-3.5 text-[#F2D388]" />
                      <span>Ver trailer</span>
                    </a>
                    <a
                      href={whereToWatchUrl(movie.title)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ink-btn min-h-[42px] px-[13px] py-[7px] rounded-xl bg-[#FCF9F2] text-[#262220] text-[12.8px] font-bold flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#8F2B4D]" />
                      <span>Onde assistir</span>
                    </a>
                  </div>
                </>
              );
            })()
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-dashed border-[#262220]/35">
                <h2 className="font-display-styled text-[1.3rem] sm:text-[1.45rem] text-[#262220]">
                  Sessão Dupla
                </h2>
                <span className="text-[11px] uppercase font-bold bg-[#F2D388] border-2 border-[#262220] px-2.5 py-0.5 rounded-lg tabular-nums">
                  {formatRuntime(totalRuntime)} total
                </span>
              </div>

              <div className="relative flex flex-col gap-5 pl-7">
                <div
                  className="absolute left-[11px] top-4 bottom-6 border-l-2 border-dotted border-[#262220]/40"
                  aria-hidden="true"
                />

                {result.movies.map((movie, idx) => {
                  const meta = VIBE_META[movie.vibe];
                  const checked = !!checkedIds[movie.id];
                  return (
                    <div key={movie.id} className="relative flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => toggleCheck(movie.id)}
                        aria-label={`Marcar ${movie.title} como assistido na sessão`}
                        className={`absolute -left-7 top-0.5 w-6 h-6 rounded-md border-2 border-[#262220] flex items-center justify-center transition-colors ${
                          checked
                            ? 'bg-[#E8527A] text-[#FCF9F2]'
                            : 'bg-[#FCF9F2] text-transparent hover:bg-[#FDECF1]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>

                      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-[#5d554f] tabular-nums">
                          <span>
                            <span className="bg-[#EFE6D8] border border-[#262220]/50 px-1.5 py-0.5 rounded text-[#262220] mr-1.5">
                              {idx === 0 ? '1º Filme' : '2º Filme'}
                            </span>
                            <span style={{ color: meta.accentHex }}>{meta.shortLabel}</span>
                            {' • '}
                            <span>{movie.year}</span>
                            {' • '}
                            <span>{formatRuntime(movie.runtime)}</span>
                          </span>
                          <ImdbBadge movie={movie} onImdbResolved={onImdbResolved} />
                        </div>

                        <h3
                          className={`font-display-styled text-lg sm:text-xl leading-snug ${
                            checked ? 'line-through text-[#5d554f]' : 'text-[#262220]'
                          }`}
                        >
                          {movie.title}
                        </h3>

                        <div className="flex flex-wrap gap-1.5">
                          {movie.providers.map((p) => (
                            <StreamingMiniBadge key={p} provider={p} />
                          ))}
                        </div>

                        <p className="text-xs sm:text-sm text-[#262220] leading-snug">“{movie.why}”</p>

                        <div className="flex items-center gap-3 pt-0.5 text-xs font-bold">
                          <a
                            href={youtubeTrailerUrl(movie.title)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] inline-flex items-center gap-1.5 text-[#262220] underline-offset-4 hover:underline"
                          >
                            <Play className="w-3 h-3" />
                            <span>Ver trailer</span>
                          </a>
                          <span className="text-[#262220]/30" aria-hidden="true">
                            ·
                          </span>
                          <a
                            href={whereToWatchUrl(movie.title)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] inline-flex items-center gap-1.5 text-[#262220] underline-offset-4 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Onde assistir</span>
                          </a>
                        </div>
                      </div>

                      <TicketPoster movie={movie} size="sm" onPosterResolved={onPosterResolved} />
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Perforated Tear-Off Stub Separator with Circular Punched Notches */}
        <div className="relative flex items-center bg-[#FCF9F2]" aria-hidden="true">
          <span className="w-4 h-7 -ml-[2px] rounded-r-full bg-[#262220]/55 border-y-2 border-r-2 border-[#262220]" />
          <div className="flex-1 border-t-2 border-dashed border-[#262220]/60 mx-2" />
          <span className="w-4 h-7 -mr-[2px] rounded-l-full bg-[#262220]/55 border-y-2 border-l-2 border-[#262220]" />
        </div>

        {/* Bottom Perforated Tear-Off Stub Actions */}
        <div className="p-4 sm:px-6 sm:py-4 flex flex-wrap items-center justify-between gap-2 bg-[#F5EFE6]">
          <button
            type="button"
            onClick={onSpinAgain}
            className="ink-btn min-h-[40px] px-[13px] py-[7px] rounded-xl bg-[#F2D388] hover:bg-[#ECC770] text-[12.8px] font-bold text-[#24191C] inline-flex items-center gap-1.5"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Girar de novo</span>
          </button>

          <button
            type="button"
            onClick={onSnooze}
            className="ink-btn min-h-[40px] px-[13px] py-[7px] rounded-xl bg-[#FCF9F2] text-[12.8px] font-semibold text-[#262220] inline-flex items-center gap-1.5"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Esconder 3 semanas</span>
          </button>

          <button
            type="button"
            onClick={onMarkWatched}
            className="ink-btn min-h-[40px] px-[14px] py-[7px] rounded-xl bg-[#E8527A] text-[12.8px] font-bold text-[#FCF9F2] inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isDouble ? 'Já vimos os dois' : 'Já vi'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
