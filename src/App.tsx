import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, SlidersHorizontal, Sparkles, Tv } from 'lucide-react';
import GachaCanvas3D, {
  type DispenseFrame,
  type MachinePhase,
  type NoteScreenRect,
} from './components/GachaCanvas3D';
import GachaFallback2D from './components/GachaFallback2D';
import HowItWorksModal, { WatchlistCatalogSection } from './components/HowItWorksModal';
import { WatchlistImportPanel } from './components/ImportWatchlistModal';
import { JarContent } from './components/JarModal';
import PaperNoteOverlay from './components/PaperNoteOverlay';
import QuestionFlow from './components/QuestionFlow';
import StreamingSetupModal, { StreamingSelectorBar } from './components/StreamingSetupModal';
import WelcomeOnboarding from './components/WelcomeOnboarding';
import { STARTER_MOVIES, VIBE_META } from './data/starterMovies';
import type {
  AvailabilityPref,
  Company,
  DurationPref,
  GachaFilters,
  Movie,
  SpinResult,
  UserStreaming,
  Vibe,
  WatchedEntry,
} from './types/movie';
import { formatRuntime, selectMoviesForSpin } from './utils/gachaLogic';

const STORAGE_KEYS = {
  streamings: 'mg_streamings_v1',
  configured: 'mg_streamings_configured_v1',
  onboardingDone: 'movie_gacha_onboarded',
  legacyOnboardingDone: 'mg_onboarding_done_v1',
  movies: 'mg_movies_v1',
  watched: 'mg_watched_v1',
  snoozed: 'mg_snoozed_v1',
  history: 'mg_history_v1',
};

const DEFAULT_FILTERS: GachaFilters = {
  mode: 'single',
  duration: 'normal',
  company: 'solo',
  vibe: 'any',
  availability: 'anywhere',
};

type FolderTabId = 'machine' | 'watchlist' | 'jar';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeFolder, setActiveFolder] = useState<FolderTabId>('machine');

  const [userStreamings, setUserStreamings] = useState<UserStreaming[]>(() =>
    readStorage<UserStreaming[]>(STORAGE_KEYS.streamings, ['Netflix', 'Prime Video']),
  );
  const [hasConfiguredStreamings, setHasConfiguredStreamings] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.configured, false),
  );
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(() => {
    try {
      const flag = localStorage.getItem(STORAGE_KEYS.onboardingDone);
      if (flag === 'true') return true;
      const legacy = localStorage.getItem(STORAGE_KEYS.legacyOnboardingDone);
      if (legacy === 'true') {
        localStorage.setItem(STORAGE_KEYS.onboardingDone, 'true');
        return true;
      }
      return false;
    } catch {
      return false;
    }
  });
  const [hasSavedMoviesInStorage] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.movies);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0;
    } catch {
      return false;
    }
  });
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !hasCompletedOnboarding);
  const [movies, setMovies] = useState<Movie[]>(() =>
    readStorage<Movie[]>(STORAGE_KEYS.movies, STARTER_MOVIES),
  );
  const [watchedEntries, setWatchedEntries] = useState<WatchedEntry[]>(() =>
    readStorage<WatchedEntry[]>(STORAGE_KEYS.watched, []),
  );
  const [snoozedMap, setSnoozedMap] = useState<Record<string, number>>(() =>
    readStorage<Record<string, number>>(STORAGE_KEYS.snoozed, {}),
  );
  const [recentHistory, setRecentHistory] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.history, []),
  );

  // Flow & Machine State: subsequent visits open directly onto the 3D slot machine
  const [showStreamingModal, setShowStreamingModal] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'questions' | 'machine'>(() =>
    hasCompletedOnboarding ? 'machine' : 'questions',
  );
  const [questionStep, setQuestionStep] = useState<number>(0);
  const [filters, setFilters] = useState<GachaFilters>(DEFAULT_FILTERS);

  const [machinePhase, setMachinePhase] = useState<MachinePhase>('idle');
  const [spinResult, setSpinResult] = useState<SpinResult | null>(null);
  const [noteRect, setNoteRect] = useState<NoteScreenRect | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [emptyAlert, setEmptyAlert] = useState<string | null>(null);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  const dispenseWrapRef = useRef<HTMLDivElement | null>(null);
  const dispenseCardRef = useRef<HTMLDivElement | null>(null);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Persist state in localStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.streamings, JSON.stringify(userStreamings));
  }, [userStreamings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.configured, JSON.stringify(hasConfiguredStreamings));
  }, [hasConfiguredStreamings]);

  useEffect(() => {
    if (hasCompletedOnboarding) {
      localStorage.setItem(STORAGE_KEYS.onboardingDone, 'true');
    } else {
      localStorage.removeItem(STORAGE_KEYS.onboardingDone);
    }
  }, [hasCompletedOnboarding]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.movies, JSON.stringify(movies));
  }, [movies]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.watched, JSON.stringify(watchedEntries));
  }, [watchedEntries]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.snoozed, JSON.stringify(snoozedMap));
  }, [snoozedMap]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(recentHistory));
  }, [recentHistory]);

  const watchedIds = useMemo(() => new Set(watchedEntries.map((e) => e.movieId)), [watchedEntries]);

  const globeCapsules = useMemo(() => {
    const now = Date.now();
    return movies
      .filter((m) => !watchedIds.has(m.id) && !(snoozedMap[m.id] && snoozedMap[m.id] > now))
      .map((m) => ({
        id: m.id,
        color: VIBE_META[m.vibe].capsuleHex,
        isUserAdded: Boolean(m.source && m.source !== 'starter'),
      }));
  }, [movies, watchedIds, snoozedMap]);

  const toggleStreaming = (service: UserStreaming) => {
    setUserStreamings((prev) =>
      prev.includes(service) ? prev.filter((s) => s !== service) : [...prev, service],
    );
  };

  const handlePosterResolved = useCallback((movieId: string, posterUrl: string) => {
    if (!posterUrl) return;
    setMovies((prev) =>
      prev.map((m) => (m.id === movieId && !m.poster ? { ...m, poster: posterUrl } : m)),
    );
    setSpinResult((prev) => {
      if (!prev) return prev;
      const changed = prev.movies.some((m) => m.id === movieId && !m.poster);
      if (!changed) return prev;
      return {
        ...prev,
        movies: prev.movies.map((m) => (m.id === movieId ? { ...m, poster: posterUrl } : m)),
      };
    });
  }, []);

  const handleImdbResolved = useCallback((movieId: string, imdbId: string, imdbRating: number | null) => {
    if (!imdbId && imdbRating == null) return;
    setMovies((prev) =>
      prev.map((m) =>
        m.id === movieId
          ? {
              ...m,
              imdbId: imdbId || m.imdbId,
              imdbRating: imdbRating ?? m.imdbRating,
            }
          : m,
      ),
    );
    setSpinResult((prev) => {
      if (!prev) return prev;
      const changed = prev.movies.some(
        (m) => m.id === movieId && ((imdbId && m.imdbId !== imdbId) || (imdbRating != null && m.imdbRating !== imdbRating)),
      );
      if (!changed) return prev;
      return {
        ...prev,
        movies: prev.movies.map((m) =>
          m.id === movieId
            ? { ...m, imdbId: imdbId || m.imdbId, imdbRating: imdbRating ?? m.imdbRating }
            : m,
        ),
      };
    });
  }, []);

  // Pick a real starter movie for Reel 2's idle poster display and resolve its TMDB art automatically
  const previewMovie = useMemo(
    () => movies.find((m) => m.id === 'coco') ?? movies[0] ?? null,
    [movies],
  );

  useEffect(() => {
    if (!previewMovie || previewMovie.poster) return;
    let cancelled = false;
    fetch(`/api/poster?title=${encodeURIComponent(previewMovie.title)}&year=${previewMovie.year}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { poster?: string } | null) => {
        if (!cancelled && data?.poster) {
          handlePosterResolved(previewMovie.id, data.poster);
        }
      })
      .catch(() => {
        // Keep clean illustrated fallback card
      });
    return () => {
      cancelled = true;
    };
  }, [previewMovie, handlePosterResolved]);

  const triggerSpin = useCallback(
    (overrideFilters?: GachaFilters) => {
      if (machinePhase === 'spinning') return;
      const activeFilters = overrideFilters ?? filters;
      const picked = selectMoviesForSpin(
        movies,
        watchedIds,
        snoozedMap,
        recentHistory,
        userStreamings,
        activeFilters,
      );

      if (!picked) {
        setEmptyAlert(
          'Todos os filmes foram assistidos ou escondidos. Adicione novos títulos na Watchlist ou devolva algum filme dos Assistidos.',
        );
        return;
      }

      setEmptyAlert(null);
      setNoteRect(null);
      setSpinResult(picked);
      setMachinePhase('spinning');
      setRecentHistory((prev) => [...prev, ...picked.movies.map((m) => m.id)].slice(-10));

      // Auto-fetch missing TMDB/OMDb posters, overview & IMDb details during spin
      for (const m of picked.movies) {
        if (!m.poster || !m.overview || !m.imdbId || m.imdbRating == null) {
          fetch(`/api/tmdb?title=${encodeURIComponent(m.title)}&year=${m.year}`)
            .then((r) => (r.ok ? r.json() : null))
            .then(
              (
                data: {
                  poster?: string;
                  overview?: string;
                  imdbId?: string;
                  imdbRating?: number | null;
                } | null,
              ) => {
                if (!data) return;
                const posterUrl = data.poster ? data.poster.replace(/^http:\/\//i, 'https://') : '';
                setMovies((prev) =>
                  prev.map((item) =>
                    item.id === m.id
                      ? {
                          ...item,
                          poster: item.poster || posterUrl,
                          overview: item.overview || data.overview || '',
                          imdbId: item.imdbId || data.imdbId || '',
                          imdbRating: item.imdbRating ?? data.imdbRating ?? null,
                        }
                      : item,
                  ),
                );
                setSpinResult((prevRes) => {
                  if (!prevRes) return prevRes;
                  return {
                    ...prevRes,
                    movies: prevRes.movies.map((item) =>
                      item.id === m.id
                        ? {
                            ...item,
                            poster: item.poster || posterUrl,
                            overview: item.overview || data.overview || '',
                            imdbId: item.imdbId || data.imdbId || '',
                            imdbRating: item.imdbRating ?? data.imdbRating ?? null,
                          }
                        : item,
                    ),
                  };
                });
              },
            )
            .catch(() => {
              // Graceful fallback
            });
        }
      }
    },
    [
      filters,
      handleImdbResolved,
      handlePosterResolved,
      machinePhase,
      movies,
      recentHistory,
      snoozedMap,
      userStreamings,
      watchedIds,
    ],
  );

  const handleDispenseProgress = useCallback((frame: DispenseFrame) => {
    const wrap = dispenseWrapRef.current;
    const card = dispenseCardRef.current;
    if (!wrap || !card) return;

    if (!frame.active) {
      wrap.style.opacity = '0';
      wrap.style.visibility = 'hidden';
      return;
    }

    const ticketW = Math.max(114, Math.round(frame.chuteWidth * 1.06));
    const ticketLeft = Math.round(frame.chuteLeft + (frame.chuteWidth - ticketW) / 2);
    const ticketTop = Math.round(frame.chuteTop);

    wrap.style.visibility = 'visible';
    wrap.style.opacity = '1';
    wrap.style.left = `${ticketLeft}px`;
    wrap.style.top = `${ticketTop}px`;
    wrap.style.width = `${ticketW}px`;

    const cardH = card.offsetHeight || Math.round(ticketW * 1.32);
    const slideY = -cardH + frame.progress * (cardH + 10);
    card.style.transform = `translate3d(0px, ${slideY.toFixed(1)}px, 0)`;
  }, []);

  const handleRevealComplete = useCallback((fallbackRect: NoteScreenRect) => {
    const domRect = dispenseCardRef.current?.getBoundingClientRect();
    if (domRect && domRect.width > 12 && domRect.height > 12) {
      setNoteRect({
        left: domRect.left,
        top: domRect.top,
        width: domRect.width,
        height: domRect.height,
      });
    } else {
      setNoteRect(fallbackRect);
    }
    setMachinePhase('revealed');
  }, []);

  // 2D fallback transition to revealed ticket
  useEffect(() => {
    if (!webglUnavailable || machinePhase !== 'spinning') return;
    const t = window.setTimeout(() => {
      setMachinePhase('revealed');
    }, reducedMotion ? 100 : 1100);
    return () => window.clearTimeout(t);
  }, [webglUnavailable, machinePhase, reducedMotion]);

  const handleSelectMode = (mode: 'single' | 'double' | 'surprise') => {
    if (mode === 'surprise') {
      const surpriseFilters: GachaFilters = {
        mode: 'single',
        duration: 'any',
        company: 'any',
        vibe: 'any',
        availability: userStreamings.length > 0 ? 'mine' : 'anywhere',
      };
      setFilters(surpriseFilters);
      setActiveFolder('machine');
      setViewMode('machine');
      window.setTimeout(() => triggerSpin(surpriseFilters), 120);
      return;
    }
    setFilters((prev) => ({ ...prev, mode }));
    setQuestionStep(1);
  };

  const handleSelectDuration = (duration: DurationPref) => {
    setFilters((prev) => ({ ...prev, duration }));
    setQuestionStep(2);
  };

  const handleSelectCompany = (company: Company) => {
    setFilters((prev) => ({ ...prev, company }));
    setQuestionStep(3);
  };

  const handleSelectVibe = (vibe: Vibe | 'any') => {
    setFilters((prev) => ({ ...prev, vibe }));
    setQuestionStep(4);
  };

  const handleSelectAvailability = (availability: AvailabilityPref) => {
    setFilters((prev) => ({ ...prev, availability }));
    setActiveFolder('machine');
    setViewMode('machine');
    setMachinePhase('idle');
  };

  const handleSnooze = () => {
    if (!spinResult) return;
    const threeWeeksMs = 21 * 24 * 60 * 60 * 1000;
    const until = Date.now() + threeWeeksMs;
    setSnoozedMap((prev) => {
      const next = { ...prev };
      for (const m of spinResult.movies) next[m.id] = until;
      return next;
    });
    setMachinePhase('idle');
    setSpinResult(null);
  };

  const handleMarkWatched = () => {
    if (!spinResult) return;
    const now = Date.now();
    setWatchedEntries((prev) => {
      const existing = new Set(prev.map((e) => e.movieId));
      const added: WatchedEntry[] = spinResult.movies
        .filter((m) => !existing.has(m.id))
        .map((m) => ({
          movieId: m.id,
          movie: m,
          watchedAt: now,
          rating: 0,
        }));
      return [...added, ...prev];
    });
    setMachinePhase('idle');
    setSpinResult(null);
  };

  const handleSpinAgain = () => {
    setMachinePhase('idle');
    window.setTimeout(() => triggerSpin(), 60);
  };

  const handleAddMovies = (newItems: Movie[]) => {
    if (newItems.length === 0) return;
    setMovies((prev) => {
      const existingTitles = new Set(prev.map((m) => m.title.toLowerCase()));
      const deduped = newItems.filter((item) => !existingTitles.has(item.title.toLowerCase()));
      return [...deduped, ...prev];
    });
  };

  const handleRemoveMovie = (movieId: string) => {
    setMovies((prev) => prev.filter((m) => m.id !== movieId));
  };

  const handleResetStarter = () => {
    setMovies((prev) => {
      const userAdded = prev.filter((m) => m.source && m.source !== 'starter');
      return [...userAdded, ...STARTER_MOVIES];
    });
  };

  const handleUseStarterOnboarding = () => {
    setMovies((prev) => {
      const userAdded = prev.filter((m) => m.source && m.source !== 'starter');
      return [...userAdded, ...STARTER_MOVIES];
    });
    localStorage.setItem(STORAGE_KEYS.onboardingDone, 'true');
    setHasCompletedOnboarding(true);
    setHasConfiguredStreamings(true);
    setShowOnboarding(false);
    setActiveFolder('machine');
    setViewMode('questions');
    setQuestionStep(0);
  };

  const handleCompleteOnboardingWithMovies = (newItems: Movie[], replaceStarter = false) => {
    if (replaceStarter) {
      setMovies(newItems);
    } else {
      handleAddMovies(newItems);
    }
    localStorage.setItem(STORAGE_KEYS.onboardingDone, 'true');
    setHasCompletedOnboarding(true);
    setHasConfiguredStreamings(true);
    setShowOnboarding(false);
    setActiveFolder('machine');
    setViewMode('questions');
    setQuestionStep(0);
  };

  const handleSkipOnboarding = () => {
    localStorage.setItem(STORAGE_KEYS.onboardingDone, 'true');
    setHasCompletedOnboarding(true);
    setHasConfiguredStreamings(true);
    setShowOnboarding(false);
    setActiveFolder('machine');
    setViewMode('machine');
  };

  const handleRateJar = (movieId: string, rating: number) => {
    setWatchedEntries((prev) =>
      prev.map((e) => (e.movieId === movieId ? { ...e, rating } : e)),
    );
  };

  const handleReturnFromJar = (movieId: string) => {
    setWatchedEntries((prev) => prev.filter((e) => e.movieId !== movieId));
  };

  const filterSummaryText = useMemo(() => {
    const modeStr = filters.mode === 'double' ? 'Sessão Dupla' : '1 Filme';
    const durStr =
      filters.duration === 'any'
        ? 'Surpresa'
        : filters.duration === 'short'
          ? 'Curto'
          : filters.duration === 'epic'
            ? 'Épico'
            : '~2h';
    const compStr =
      filters.company === 'any'
        ? 'Livre'
        : filters.company === 'date'
          ? 'Date'
          : filters.company === 'friends'
            ? 'Galera'
            : 'Só eu';
    const vibeStr = filters.vibe === 'any' ? 'Qualquer vibe' : VIBE_META[filters.vibe].shortLabel;
    return `${modeStr} · ${durStr} · ${compStr} · ${vibeStr}`;
  }, [filters]);

  const folderLipColor =
    activeFolder === 'machine'
      ? '#E5D6C3'
      : activeFolder === 'watchlist'
        ? '#E69B8C'
        : '#CED8CE';

  return (
    <div className="relative w-full h-[100dvh] flex flex-col overflow-hidden select-none">
      {/* Retro-Editorial Header: Hand-drawn Ticket + 35mm Reel Badge + Bold Movie Gacha Wordmark + Streamings button */}
      <header className="w-full max-w-5xl mx-auto px-3 sm:px-6 safe-top shrink-0 z-20">
        <div className="pt-1.5 pb-2.5 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveFolder('machine');
              setMachinePhase('idle');
              setSpinResult(null);
            }}
            className="text-left focus-visible:outline-2 focus-visible:outline-[#B23554] rounded-lg min-w-0 py-0.5 inline-flex items-center gap-1.5 sm:gap-2.5 group shrink"
          >
            <img
              src="/assets/illustrations/image_52293a50.png"
              alt=""
              className="h-8 sm:h-10 w-auto shrink-0 object-contain transition-transform duration-200 group-hover:-rotate-3"
              aria-hidden="true"
            />

            <span className="font-display-styled retro-logo-shadow text-[clamp(1.35rem,5.5vw,1.85rem)] sm:text-[38px] leading-none tracking-tight block whitespace-nowrap">
              Movie Gacha
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowStreamingModal(true)}
            className="ink-btn min-h-[34px] sm:min-h-[40px] px-[13px] py-[6px] rounded-full bg-[#F2D388] hover:bg-[#ECC770] text-[12px] sm:text-[12.8px] font-bold text-[#24191C] inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0"
          >
            <Tv className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>Streamings</span>
            <span className="font-sans tabular-nums">({userStreamings.length})</span>
          </button>
        </div>
      </header>

      {/* Stacked Manila / Pastel Folder Tabs */}
      <nav
        aria-label="Pastas do Movie Gacha"
        className="w-full max-w-5xl mx-auto px-3 sm:px-6 shrink-0 z-10 flex items-end gap-1 sm:gap-1.5"
      >
        <button
          type="button"
          onClick={() => setActiveFolder('machine')}
          className={`min-h-[40px] px-3.5 sm:px-5 py-1.5 rounded-t-2xl border-x-2 border-t-2 border-[#262220] text-[12px] sm:text-[12.8px] font-bold text-[#262220] transition-all duration-250 ease-[cubic-bezier(0.25,1,0.5,1)] whitespace-nowrap ${
            activeFolder === 'machine'
              ? 'bg-[#E5D6C3] z-20 -mb-[2px] pb-2 translate-y-0'
              : 'bg-[#E5D6C3]/80 z-0 opacity-85 hover:opacity-100 translate-y-0.5'
          }`}
        >
          Máquina
        </button>

        <button
          type="button"
          onClick={() => setActiveFolder('watchlist')}
          className={`min-h-[40px] px-3.5 sm:px-5 py-1.5 rounded-t-2xl border-x-2 border-t-2 border-[#262220] text-[12px] sm:text-[12.8px] font-bold text-[#262220] transition-all duration-250 ease-[cubic-bezier(0.25,1,0.5,1)] whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeFolder === 'watchlist'
              ? 'bg-[#F2B5A7] z-20 -mb-[2px] pb-2 translate-y-0'
              : 'bg-[#F2B5A7]/80 z-0 opacity-85 hover:opacity-100 translate-y-0.5'
          }`}
        >
          <span>Watchlist</span>
          <span className="font-sans text-[10.5px] tabular-nums opacity-80">({movies.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFolder('jar')}
          className={`min-h-[40px] px-3.5 sm:px-5 py-1.5 rounded-t-2xl border-x-2 border-t-2 border-[#262220] text-[12px] sm:text-[12.8px] font-bold text-[#262220] transition-all duration-250 ease-[cubic-bezier(0.25,1,0.5,1)] whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeFolder === 'jar'
              ? 'bg-[#CED8CE] z-20 -mb-[2px] pb-2 translate-y-0'
              : 'bg-[#CED8CE]/80 z-0 opacity-85 hover:opacity-100 translate-y-0.5'
          }`}
        >
          <span>Assistidos</span>
          <span className="font-sans text-[10.5px] tabular-nums opacity-80">({watchedEntries.length})</span>
        </button>
      </nav>

      {/* Active Manila Folder Body */}
      <main className="w-full max-w-5xl mx-auto px-3 sm:px-6 pb-2.5 sm:pb-5 safe-bottom flex-1 min-h-0 flex flex-col z-10">
        <div
          className="relative flex-1 min-h-0 flex flex-col rounded-b-3xl rounded-tr-3xl border-2 border-[#262220] shadow-[4px_4px_0_#262220] overflow-hidden transition-colors duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]"
          style={{ backgroundColor: folderLipColor }}
        >
          {/* Inner Cream Scattered-Dot Paper Sheet */}
          <div className="m-1.5 sm:m-2 flex-1 min-h-0 rounded-[18px] border-2 border-[#262220] risograph-paper relative flex flex-col overflow-hidden">
            {/* TAB 1: MÁQUINA */}
            {activeFolder === 'machine' && (
              <div key="folder-machine" className="animate-folder-enter flex-1 min-h-0 relative flex flex-col">
                {showOnboarding ? (
                  <WelcomeOnboarding
                    existingCount={movies.length}
                    hasSavedList={hasSavedMoviesInStorage || hasCompletedOnboarding}
                    userStreamings={userStreamings}
                    onUseStarterCatalog={handleUseStarterOnboarding}
                    onCompleteWithMovies={handleCompleteOnboardingWithMovies}
                    onSkipWithSaved={handleSkipOnboarding}
                    onOpenStreamingModal={() => setShowStreamingModal(true)}
                  />
                ) : (
                  <>
                {/* Keep upper strip ONLY during QuestionFlow so the 3D Machine illustration breathes cleanly */}
                {viewMode === 'questions' && (
                  <div className="relative z-20 px-3 sm:px-5 pt-2 flex items-center justify-between gap-2 pointer-events-none">
                    <button
                      type="button"
                      onClick={() => setShowOnboarding(true)}
                      className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EFE6D8] hover:bg-[#F2B5A7]/55 border-[1.5px] border-[#262220] text-xs font-semibold text-[#467355] transition-colors"
                    >
                      <span className="font-sans font-bold text-[#262220] tabular-nums">
                        {movies.length - watchedEntries.length}
                      </span>
                      <span>filmes nos rolos</span>
                    </button>

                    <div className="pointer-events-auto flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowOnboarding(true)}
                        className="ink-btn min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 py-1 rounded-full bg-[#F2B5A7] text-xs font-bold text-[#262220] inline-flex items-center gap-1 shrink-0"
                        title="Reabrir tela inicial de configuração"
                      >
                        <Sparkles className="w-3 h-3 text-[#8F2B4D]" />
                        <span className="hidden sm:inline">Setup inicial</span>
                        <span className="sm:hidden">Setup</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHowItWorks(true)}
                        className="ink-btn min-h-[38px] sm:min-h-[40px] px-3 py-1 rounded-full bg-[#FCF9F2] text-xs font-bold text-[#262220] inline-flex items-center gap-1.5 shrink-0"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-[#467355]" />
                        <span className="hidden sm:inline">Como funciona</span>
                        <span className="sm:hidden">Ajuda</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Stage: Questions OR 3D Retro Kawaii Slot Machine */}
                <div className="relative flex-1 min-h-0 flex flex-col">
                  {viewMode === 'questions' ? (
                    <QuestionFlow
                      step={questionStep}
                      filters={filters}
                      onBack={() => setQuestionStep((s) => Math.max(0, s - 1))}
                      onSelectMode={handleSelectMode}
                      onSelectDuration={handleSelectDuration}
                      onSelectCompany={handleSelectCompany}
                      onSelectVibe={handleSelectVibe}
                      onSelectAvailability={handleSelectAvailability}
                      onSkipToMachine={() => setViewMode('machine')}
                    />
                  ) : (
                    <>
                      {/* Balanced upper canvas stage with horizontal mobile breathing room and overflow-visible so emerging ticket never clips */}
                      <div className="relative flex-1 min-h-0 overflow-visible px-3 sm:px-0">
                        {!webglUnavailable ? (
                          <GachaCanvas3D
                            phase={machinePhase}
                            capsuleColor={spinResult?.capsuleColor ?? '#E2557B'}
                            winningMovie={spinResult?.movies[0] ?? null}
                            previewMovie={previewMovie}
                            globeCapsules={globeCapsules}
                            reducedMotion={reducedMotion}
                            onDialTap={() => triggerSpin()}
                            onDispenseProgress={handleDispenseProgress}
                            onRevealComplete={handleRevealComplete}
                            onWebGLUnavailable={() => setWebglUnavailable(true)}
                          />
                        ) : (
                          <GachaFallback2D
                            phase={machinePhase}
                            capsuleColor={spinResult?.capsuleColor ?? '#E2557B'}
                            globeCapsules={globeCapsules}
                            onDialTap={() => triggerSpin()}
                          />
                        )}
                      </div>

                      {/* Non-overlapping Bottom Controls below the machine base (16px top spacing; kept mounted invisibly during spin so canvas never resizes) */}
                      <div
                        className={`shrink-0 z-20 px-3 sm:px-6 pt-4 pb-3 sm:pb-4 flex flex-col items-center gap-2 transition-opacity duration-200 ${
                          machinePhase === 'idle'
                            ? 'opacity-100 pointer-events-auto'
                            : 'opacity-0 pointer-events-none'
                        }`}
                        aria-hidden={machinePhase !== 'idle'}
                      >
                        {emptyAlert && (
                          <div className="max-w-md w-full rounded-xl bg-[#FDECF1] border-2 border-[#D94167] px-3.5 py-2 text-xs text-center font-medium text-[#8D3652]">
                            {emptyAlert}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => triggerSpin()}
                          tabIndex={machinePhase === 'idle' ? 0 : -1}
                          className="ink-btn min-h-[44px] px-6 py-2 rounded-2xl bg-[#E2557B] hover:bg-[#D4446B] text-[#FAF3E6] text-[13px] sm:text-[13.5px] font-extrabold uppercase tracking-wider"
                        >
                          Puxar alavanca
                        </button>

                        <p className="text-[11.5px] font-medium text-[#5d554f] text-center">
                          Ou puxe a alavanca na lateral
                        </p>

                        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-[12px] font-semibold text-[#5d554f] pt-0.5">
                          <button
                            type="button"
                            tabIndex={machinePhase === 'idle' ? 0 : -1}
                            onClick={() => {
                              setMachinePhase('idle');
                              setSpinResult(null);
                              setQuestionStep(0);
                              setViewMode('questions');
                            }}
                            className="min-h-[32px] px-[12px] py-[6px] rounded-full bg-[#FCF9F2] border border-[#262220]/35 hover:border-[#262220] text-[#262220] inline-flex items-center gap-1.5 transition-colors"
                          >
                            <SlidersHorizontal className="w-3 h-3 text-[#E26D90] shrink-0" />
                            <span>Alterar filtros ({filterSummaryText})</span>
                          </button>

                          <button
                            type="button"
                            tabIndex={machinePhase === 'idle' ? 0 : -1}
                            onClick={() => setShowHowItWorks(true)}
                            className="min-h-[32px] px-[12px] py-[6px] rounded-full bg-[#FCF9F2] border border-[#262220]/35 hover:border-[#262220] text-[#262220] inline-flex items-center gap-1.5 transition-colors"
                          >
                            <HelpCircle className="w-3 h-3 text-[#467B5A] shrink-0" />
                            <span>Como funciona</span>
                          </button>

                          <button
                            type="button"
                            tabIndex={machinePhase === 'idle' ? 0 : -1}
                            onClick={() => setShowOnboarding(true)}
                            className="min-h-[32px] px-[12px] py-[6px] rounded-full bg-[#F2B5A7]/55 border border-[#262220]/35 hover:border-[#262220] text-[#262220] inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Sparkles className="w-3 h-3 text-[#8F2B4D] shrink-0" />
                            <span>Trocar lista inicial</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 2: WATCHLIST */}
            {activeFolder === 'watchlist' && (
              <div
                key="folder-watchlist"
                className="animate-folder-enter flex-1 min-h-0 modal-scroll p-3.5 sm:p-5 flex flex-col gap-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#262220]/15">
                  <span className="text-[12.5px] sm:text-[13.5px] font-medium text-[#5d554f] leading-snug">
                    Gerencie seus streamings e filmes carregados na máquina
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem(STORAGE_KEYS.onboardingDone);
                      setHasCompletedOnboarding(false);
                      setActiveFolder('machine');
                      setShowOnboarding(true);
                    }}
                    className="ink-btn min-h-[34px] px-[13px] py-[7px] rounded-full bg-[#F2B5A7] text-[12.8px] font-bold text-[#262220] inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#8F2B4D]" />
                    <span>Trocar catálogo / Resetar</span>
                  </button>
                </div>

                <StreamingSelectorBar
                  selected={userStreamings}
                  onToggle={toggleStreaming}
                  onSelectAll={() =>
                    setUserStreamings([
                      'Netflix',
                      'Prime Video',
                      'Max',
                      'Disney+',
                      'Apple TV+',
                      'MUBI',
                      'Paramount+',
                    ])
                  }
                  onClearAll={() => setUserStreamings([])}
                />

                <WatchlistImportPanel
                  existingMovies={movies}
                  onAddMovies={handleAddMovies}
                />

                <WatchlistCatalogSection
                  movies={movies}
                  watchedIds={watchedIds}
                  onRemoveMovie={handleRemoveMovie}
                  onResetStarter={handleResetStarter}
                  showRules={false}
                />
              </div>
            )}

            {/* TAB 3: ASSISTIDOS (O POTE) */}
            {activeFolder === 'jar' && (
              <div key="folder-jar" className="animate-folder-enter flex-1 min-h-0 modal-scroll p-3.5 sm:p-6">
                <JarContent
                  entries={watchedEntries}
                  onRate={handleRateJar}
                  onReturnToGlobe={handleReturnFromJar}
                />
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Unclipped DOM Emerging Ticket anchored strictly to the brass chute mouth (clips ONLY at top edge inside slot!) */}
      <div
        ref={dispenseWrapRef}
        className="fixed z-30 pointer-events-none select-none overflow-visible opacity-0 invisible"
        style={{
          clipPath: 'inset(0px -240px -600px -240px)',
          WebkitClipPath: 'inset(0px -240px -600px -240px)',
        }}
        aria-hidden="true"
      >
        {spinResult?.movies[0] && (
          <div
            ref={dispenseCardRef}
            className="w-full rounded-[10px] bg-[#FCF9F2] border-2 border-[#261C1F] shadow-[3px_3px_0_#261C1F] overflow-hidden will-change-transform"
          >
            <div className="bg-[#8F2B4D] border-b border-[#261C1F] px-2 py-1 text-center font-meta text-[7px] uppercase tracking-[0.12em] font-bold text-[#F5DC9C] leading-none">
              ★ ADMIT ONE ★
            </div>
            <div className="bg-[#E8527A] border-b border-[#261C1F] px-2 py-0.5 text-center font-meta text-[6px] uppercase tracking-[0.14em] font-bold text-[#FCF9F2] leading-none">
              ★ CINEMA CLUB ★
            </div>
            <div className="p-2 flex flex-col items-center gap-1.5 bg-[#FCF9F2]">
              <div className="w-[46px] aspect-[2/3] rounded-[4px] border-[1.5px] border-[#261C1F] overflow-hidden bg-[#F5EFE6] shadow-[1.5px_1.5px_0_#261C1F]">
                {spinResult.movies[0].poster ? (
                  <img
                    src={spinResult.movies[0].poster}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center p-1 text-center font-display-styled text-[7px] leading-tight text-[#261C1F]"
                    style={{ backgroundColor: VIBE_META[spinResult.movies[0].vibe].bgTint }}
                  >
                    {spinResult.movies[0].title.split('(')[0].trim()}
                  </div>
                )}
              </div>
              <div className="w-full text-center">
                <div className="font-display-styled text-[9.5px] leading-tight text-[#261C1F] line-clamp-2">
                  {spinResult.movies[0].title}
                </div>
                <div className="text-[7px] font-bold text-[#5d554f] tabular-nums mt-0.5">
                  {spinResult.movies[0].year} · {formatRuntime(spinResult.movies[0].runtime)}
                </div>
              </div>
            </div>
            <div className="border-t border-dashed border-[#261C1F]/45 bg-[#F5EFE6] px-2 py-1 text-center font-meta text-[6px] font-bold text-[#261C1F]/70 uppercase tracking-wider">
              NO. 042-GACHA
            </div>
          </div>
        )}
      </div>

      {/* Revealed Unfolded Vintage Cinema Ticket */}
      {machinePhase === 'revealed' && spinResult && (
        <PaperNoteOverlay
          result={spinResult}
          noteRect={noteRect}
          onPosterResolved={handlePosterResolved}
          onImdbResolved={handleImdbResolved}
          onSpinAgain={handleSpinAgain}
          onSnooze={handleSnooze}
          onMarkWatched={handleMarkWatched}
          onClose={() => {
            setMachinePhase('idle');
            setSpinResult(null);
          }}
        />
      )}

      {/* First-Visit & Quick Streaming Modal */}
      {showStreamingModal && (
        <StreamingSetupModal
          selected={userStreamings}
          isFirstVisit={!hasConfiguredStreamings}
          onToggle={toggleStreaming}
          onSelectAll={() =>
            setUserStreamings([
              'Netflix',
              'Prime Video',
              'Max',
              'Disney+',
              'Apple TV+',
              'MUBI',
              'Paramount+',
            ])
          }
          onClearAll={() => setUserStreamings([])}
          onConfirm={() => {
            setHasConfiguredStreamings(true);
            setShowStreamingModal(false);
          }}
        />
      )}

      {showHowItWorks && (
        <HowItWorksModal
          movies={movies}
          watchedIds={watchedIds}
          onRemoveMovie={handleRemoveMovie}
          onResetStarter={handleResetStarter}
          onClose={() => setShowHowItWorks(false)}
        />
      )}
    </div>
  );
}
