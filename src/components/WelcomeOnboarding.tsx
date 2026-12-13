import { useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  ClipboardPaste,
  Loader2,
  SkipForward,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import type { Movie, UserStreaming } from '../types/movie';
import { inferDefaultMovie, parseSmartPaste } from '../utils/gachaLogic';
import {
  candidatesToMovies,
  extractMoviesFromImageFile,
  fetchAllPublicListMovies,
} from '../utils/watchlistImport';

type OnboardingMode = 'letterboxd' | 'prints-text' | null;

function StarterCatalogSvg() {
  return (
    <svg viewBox="0 0 64 64" className="w-10 h-10" aria-hidden="true">
      {/* Cute marigold 4-point sparkle stars */}
      <path
        d="M11 10 L12.8 14.2 L17 16 L12.8 17.8 L11 22 L9.2 17.8 L5 16 L9.2 14.2 Z"
        fill="#F2D388"
        stroke="#24191C"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M53 11 L54.2 13.8 L57 15 L54.2 16.2 L53 19 L51.8 16.2 L49 15 L51.8 13.8 Z"
        fill="#F2D388"
        stroke="#24191C"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Back filmstrip coil */}
      <path
        d="M18 24 C18 13 44 13 44 24 L44 35 C44 45 18 45 18 35 Z"
        fill="#8BA892"
        stroke="#24191C"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <ellipse cx="31" cy="22" rx="7.5" ry="4.5" fill="#FAF4E8" stroke="#24191C" strokeWidth="1.9" />
      <ellipse cx="31" cy="22" rx="3" ry="1.8" fill="#24191C" />

      {/* Front curving 35mm cinema filmstrip */}
      <path
        d="M9 28 C9 42 26 49 48 42 C53 40 55 36 55 30 L55 21 C55 27 51 31 46 32.5 C26 38.5 11 32 9 20 Z"
        fill="#8BA892"
        stroke="#24191C"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />

      {/* Cream film frames inside strip */}
      <rect x="13" y="29" width="7" height="7" rx="1.2" fill="#FAF4E8" stroke="#24191C" strokeWidth="1.6" />
      <rect x="23" y="33" width="8" height="7" rx="1.2" fill="#FAF4E8" stroke="#24191C" strokeWidth="1.6" />
      <rect x="34" y="33.5" width="8" height="7" rx="1.2" fill="#FAF4E8" stroke="#24191C" strokeWidth="1.6" />
      <rect x="44.5" y="30" width="7" height="7" rx="1.2" fill="#FAF4E8" stroke="#24191C" strokeWidth="1.6" />

      {/* Sprocket holes along top & bottom film margin */}
      <circle cx="15" cy="26.5" r="1.1" fill="#FAF4E8" />
      <circle cx="20" cy="28.5" r="1.1" fill="#FAF4E8" />
      <circle cx="26" cy="30.2" r="1.1" fill="#FAF4E8" />
      <circle cx="32" cy="30.8" r="1.1" fill="#FAF4E8" />
      <circle cx="38" cy="30.8" r="1.1" fill="#FAF4E8" />
      <circle cx="44" cy="29.5" r="1.1" fill="#FAF4E8" />
      <circle cx="50" cy="27.2" r="1.1" fill="#FAF4E8" />

      {/* Tiny peach-pink ticket stub tucked at bottom-right */}
      <g transform="translate(36 41) rotate(-14)">
        <path
          d="M2 0 L20 0 C20 2.2 21.5 3.6 23 3.6 L23 10.4 C21.5 10.4 20 11.8 20 14 L2 14 C2 11.8 0.5 10.4 -1 10.4 L-1 3.6 C0.5 3.6 2 2.2 2 0 Z"
          fill="#F7A8A6"
          stroke="#24191C"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line x1="6" y1="2.5" x2="6" y2="11.5" stroke="#24191C" strokeWidth="1.5" strokeDasharray="2 1.8" />
        <path
          d="M14.5 4.2 L15.4 6.1 L17.4 6.4 L15.9 7.8 L16.3 9.8 L14.5 8.8 L12.7 9.8 L13.1 7.8 L11.6 6.4 L13.6 6.1 Z"
          fill="#F2D388"
          stroke="#24191C"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

function LetterboxdGlobeSvg() {
  return (
    <svg viewBox="0 0 64 64" className="w-10 h-10" aria-hidden="true">
      {/* Globe stand in marigold */}
      <path d="M22 55 L42 55" stroke="#24191C" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M25 55 C25 51 28 49 32 49 C36 49 39 51 39 55 Z"
        fill="#F2D388"
        stroke="#24191C"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="30" y="45" width="4" height="5" fill="#F2D388" stroke="#24191C" strokeWidth="1.8" />

      {/* Outer tilted meridian arc */}
      <path
        d="M27 11 C40 11 49 20 49 32 C49 43 40 48 27 47"
        fill="none"
        stroke="#F2D388"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M27 11 C40 11 49 20 49 32 C49 43 40 48 27 47"
        fill="none"
        stroke="#24191C"
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      {/* Cream & Sage Globe sphere */}
      <circle cx="30" cy="30" r="16" fill="#FAF4E8" stroke="#24191C" strokeWidth="2.2" />
      {/* Sage continents */}
      <path
        d="M21 19 C24 18 28 19 28 22 C28 24 25 25 26 28 C27 30 30 32 28 36 C26 39 23 41 21 38 C20 35 19 31 18 28 C17 24 19 20 21 19 Z"
        fill="#8BA892"
        stroke="#24191C"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M34 18 C38 19 42 23 43 27 C43 31 40 34 38 37 C36 39 34 35 34 31 C34 27 32 23 34 18 Z"
        fill="#8BA892"
        stroke="#24191C"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Crisp longitude & latitude grid lines */}
      <ellipse cx="30" cy="30" rx="8" ry="16" fill="none" stroke="#24191C" strokeWidth="1.2" opacity="0.55" />
      <line x1="14.5" y1="30" x2="45.5" y2="30" stroke="#24191C" strokeWidth="1.2" opacity="0.55" />

      {/* Three overlapping Letterboxd-style dots (marigold, sage, peach) */}
      <circle cx="44" cy="14" r="4.2" fill="#F2D388" stroke="#24191C" strokeWidth="1.8" />
      <circle cx="50" cy="17.5" r="4.2" fill="#8BA892" stroke="#24191C" strokeWidth="1.8" />
      <circle cx="55.5" cy="21" r="4.2" fill="#F7A8A6" stroke="#24191C" strokeWidth="1.8" />

      {/* Mini cinema clapperboard at bottom-left */}
      <g transform="translate(6 38) rotate(-12)">
        <rect x="0" y="6" width="18" height="12" rx="2" fill="#FAF4E8" stroke="#24191C" strokeWidth="2" />
        <line x1="3" y1="11" x2="15" y2="11" stroke="#24191C" strokeWidth="1.4" />
        <line x1="3" y1="14.5" x2="11" y2="14.5" stroke="#24191C" strokeWidth="1.4" />
        <rect x="-1" y="1" width="19" height="5" rx="1.2" fill="#24191C" stroke="#24191C" strokeWidth="1.5" />
        <path d="M2 1.5 L5 5.5 M8 1.5 L11 5.5 M14 1.5 L17 5.5" stroke="#FAF4E8" strokeWidth="2" />
      </g>

      {/* Tiny 4-point sparkle star */}
      <path
        d="M12 13 L13.2 15.8 L16 17 L13.2 18.2 L12 21 L10.8 18.2 L8 17 L10.8 15.8 Z"
        fill="#F2D388"
        stroke="#24191C"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PrintsPolaroidSvg() {
  return (
    <svg viewBox="0 0 64 64" className="w-10 h-10" aria-hidden="true">
      {/* Camera top viewfinder & flash button */}
      <rect x="44" y="8" width="7" height="5" rx="1.5" fill="#24191C" stroke="#24191C" strokeWidth="1.5" />
      <rect x="20" y="9" width="24" height="4" rx="2" fill="#F7A8A6" stroke="#24191C" strokeWidth="1.8" />

      {/* Instant camera cream upper shell */}
      <rect x="11" y="12" width="42" height="25" rx="5" fill="#FAF4E8" stroke="#24191C" strokeWidth="2.2" />

      {/* Camera peach-pink lower body */}
      <path
        d="M11 31 L53 31 L53 38 C53 41 51 43 48 43 L16 43 C13 43 11 41 11 38 Z"
        fill="#F7A8A6"
        stroke="#24191C"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Retro color stripe down front */}
      <rect x="29" y="31" width="2" height="12" fill="#F2D388" />
      <rect x="31" y="31" width="2" height="12" fill="#F7A8A6" />
      <rect x="33" y="31" width="2" height="12" fill="#8BA892" />

      {/* Central camera lens */}
      <circle cx="32" cy="23" r="8.5" fill="#8BA892" stroke="#24191C" strokeWidth="2.1" />
      <circle cx="32" cy="23" r="5" fill="#24191C" />
      <circle cx="30" cy="21" r="1.6" fill="#FAF4E8" />

      {/* Left peach shutter button & flash strip */}
      <rect x="15" y="16" width="6" height="4" rx="1" fill="#24191C" />
      <circle cx="18" cy="25.5" r="2.8" fill="#F7A8A6" stroke="#24191C" strokeWidth="1.8" />

      {/* Right sage optical viewfinder */}
      <rect x="43" y="16" width="6.5" height="6.5" rx="1.5" fill="#8BA892" stroke="#24191C" strokeWidth="1.8" />
      <rect x="45" y="18" width="2.5" height="2.5" rx="0.5" fill="#24191C" />

      {/* Film slot */}
      <rect x="17" y="36" width="30" height="3.2" rx="1.2" fill="#24191C" />

      {/* Ejecting printed movie list card */}
      <path
        d="M19 38 L45 38 L48 56 L16 56 Z"
        fill="#FAF4E8"
        stroke="#24191C"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Tiny marigold star & movie checklist lines on print */}
      <path
        d="M23.5 42.5 L24.5 44.8 L27 45.2 L25.2 46.8 L25.6 49.2 L23.5 48 L21.4 49.2 L21.8 46.8 L20 45.2 L22.5 44.8 Z"
        fill="#F2D388"
        stroke="#24191C"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <line x1="29.5" y1="45" x2="41.5" y2="45" stroke="#24191C" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="21.5" y="50.5" width="3.5" height="3.5" rx="0.6" fill="#8BA892" stroke="#24191C" strokeWidth="1.3" />
      <line x1="27.5" y1="52.2" x2="42.5" y2="52.2" stroke="#24191C" strokeWidth="1.8" strokeLinecap="round" />

      {/* Tiny marigold sparkle */}
      <path
        d="M8 22 L9 24.4 L11.4 25.4 L9 26.4 L8 28.8 L7 26.4 L4.6 25.4 L7 24.4 Z"
        fill="#F2D388"
        stroke="#24191C"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface WelcomeOnboardingProps {
  existingCount: number;
  hasSavedList: boolean;
  userStreamings: UserStreaming[];
  onUseStarterCatalog: () => void;
  onCompleteWithMovies: (newMovies: Movie[], replaceStarter?: boolean) => void;
  onSkipWithSaved: () => void;
  onOpenStreamingModal: () => void;
}

export default function WelcomeOnboarding({
  existingCount,
  hasSavedList,
  userStreamings,
  onUseStarterCatalog,
  onCompleteWithMovies,
  onSkipWithSaved,
  onOpenStreamingModal,
}: WelcomeOnboardingProps) {
  const [activeOption, setActiveOption] = useState<OnboardingMode>(null);

  // Option 2: Letterboxd inline sync
  const [lbInput, setLbInput] = useState('');
  const [lbLoading, setLbLoading] = useState(false);
  const [lbProgress, setLbProgress] = useState<string | null>(null);
  const [lbError, setLbError] = useState<string | null>(null);
  const [lbReplaceBase, setLbReplaceBase] = useState(true);

  // Option 3: Screenshots or Smart Paste text
  const [pasteText, setPasteText] = useState('');
  const [excludedTitles, setExcludedTitles] = useState<Record<string, boolean>>({});
  const [shotLoading, setShotLoading] = useState(false);
  const [shotError, setShotError] = useState<string | null>(null);
  const [shotMovies, setShotMovies] = useState<Movie[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const parsedPasteItems = useMemo(() => parseSmartPaste(pasteText), [pasteText]);
  const activePasteMovies = useMemo(
    () =>
      parsedPasteItems
        .filter((item) => !excludedTitles[item.title.toLowerCase()])
        .map((item) => inferDefaultMovie(item.title, item.year, 'paste')),
    [parsedPasteItems, excludedTitles],
  );

  const combinedCustomMovies = useMemo(() => {
    const seen = new Set<string>();
    const out: Movie[] = [];
    for (const m of [...shotMovies, ...activePasteMovies]) {
      const k = m.title.toLowerCase().trim();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(m);
      }
    }
    return out;
  }, [shotMovies, activePasteMovies]);

  const handleLetterboxdSync = async () => {
    const clean = lbInput.trim();
    if (!clean || lbLoading) return;
    setLbLoading(true);
    setLbError(null);
    setLbProgress('Conectando ao Letterboxd...');

    const res = await fetchAllPublicListMovies(clean, (label) => setLbProgress(label));
    setLbLoading(false);
    setLbProgress(null);

    if (res.error) {
      setLbError(res.error);
      return;
    }
    if (res.items.length === 0) {
      setLbError('Nenhum filme encontrado nessa lista. Verifique o @usuario ou cole os nomes.');
      return;
    }

    const imported = candidatesToMovies(res.items, 'letterboxd');
    onCompleteWithMovies(imported, lbReplaceBase);
  };

  const processImageFile = async (file: File) => {
    setShotLoading(true);
    setShotError(null);
    const res = await extractMoviesFromImageFile(file);
    setShotLoading(false);
    if (res.error) {
      setShotError(res.error);
      return;
    }
    if (res.items.length > 0) {
      setShotMovies((prev) => {
        const seen = new Set(prev.map((m) => m.title.toLowerCase()));
        const fresh = res.items.filter((m) => !seen.has(m.title.toLowerCase()));
        return [...fresh, ...prev];
      });
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImageFile(file);
  };

  const handleDrop = async (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await processImageFile(file);
    }
  };

  return (
    <div className="w-full h-full flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto modal-scroll">
      <div className="animate-step-enter w-full max-w-2xl ink-card rounded-3xl overflow-hidden flex flex-col">
        {/* Top Retro Coral Ticket Strip (Clean Left-Aligned Typography) */}
        <div className="bg-[#F2B5A7] border-b-2 border-[#262220] px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-meta text-[9.5px] uppercase tracking-[0.14em] font-bold text-[#6E2034] truncate">
              ★ CINEMA CLUB · SESSÃO INICIAL ★
            </p>
            <h1 className="font-display-styled text-[1.08rem] sm:text-[1.38rem] text-[#262220] leading-tight truncate">
              Monte sua máquina de filmes
            </h1>
          </div>

          <button
            type="button"
            onClick={onOpenStreamingModal}
            className="ink-btn min-h-[34px] px-[13px] py-[7px] rounded-full bg-[#F2D388] hover:bg-[#ECC770] text-[12.5px] font-bold text-[#24191C] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Tv className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Streamings</span>
            <span className="font-sans tabular-nums">({userStreamings.length})</span>
          </button>
        </div>

        {/* Main Onboarding Body */}
        <div className="p-4 sm:p-6 bg-[#FCF9F2] flex flex-col gap-3">
          <p className="text-[12.5px] sm:text-[13.5px] text-[#5d554f] leading-relaxed">
            Escolha como abastecer os rolos da sua máquina. Depois é só responder 4 perguntas rápidas ou puxar a
            alavanca direto.
          </p>

          <div className="flex flex-col gap-2.5">
            {/* Option 1: Instant Starter Catalog (35 Movies) */}
            <button
              type="button"
              onClick={onUseStarterCatalog}
              className="ink-btn w-full p-3 sm:p-3.5 rounded-2xl bg-[#F2D388] hover:bg-[#ECC770] text-left flex items-center justify-between gap-3 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-12 h-12 rounded-xl bg-[#FCF9F2] border-2 border-[#262220] flex items-center justify-center shrink-0">
                  <StarterCatalogSvg />
                </span>
                <div className="min-w-0">
                  <div className="text-[13.5px] sm:text-[14.5px] font-extrabold text-[#262220] leading-snug">
                    Usar Catálogo Base (35 Filmes)
                  </div>
                  <div className="text-[11.5px] sm:text-[12px] text-[#262220]/80 leading-snug mt-0.5">
                    Comece em 1 clique com nossa curadoria pronta para girar
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#262220] shrink-0 transition-transform group-hover:translate-x-0.5" />
            </button>

            {/* Option 2: Letterboxd (@username) */}
            <div className="rounded-2xl border-2 border-[#262220] bg-[#FAF5EC] shadow-[3px_3px_0_#262220] overflow-hidden">
              <button
                type="button"
                onClick={() => setActiveOption((prev) => (prev === 'letterboxd' ? null : 'letterboxd'))}
                className="w-full p-3 sm:p-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#F2B5A7]/25 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-12 h-12 rounded-xl bg-[#FCF9F2] border-2 border-[#262220] flex items-center justify-center shrink-0">
                    <LetterboxdGlobeSvg />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] sm:text-[14.5px] font-extrabold text-[#262220] leading-snug">
                      Importar do Letterboxd (@)
                    </div>
                    <div className="text-[11.5px] sm:text-[12px] text-[#5d554f] leading-snug mt-0.5">
                      Sincronize sua watchlist pública inteira pelo seu @usuário
                    </div>
                  </div>
                </div>
                <span className="text-[12px] font-bold px-[11px] py-[5px] rounded-lg bg-[#FCF9F2] border border-[#262220] text-[#262220] shrink-0">
                  {activeOption === 'letterboxd' ? 'Fechar' : 'Abrir'}
                </span>
              </button>

              {activeOption === 'letterboxd' && (
                <div className="px-3.5 sm:px-4 pb-4 pt-1 border-t border-[#262220]/15 flex flex-col gap-2.5 bg-[#FCF9F2]">
                  <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <input
                      type="text"
                      value={lbInput}
                      onChange={(e) => setLbInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleLetterboxdSync()}
                      placeholder="@seuusuario ou link da watchlist"
                      className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-white border-2 border-[#262220] text-[13.5px] text-[#262220] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleLetterboxdSync}
                      disabled={lbLoading || !lbInput.trim()}
                      className="ink-btn min-h-[42px] px-4 rounded-xl bg-[#E2557B] text-[#FCF9F2] text-[12.8px] font-bold disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      {lbLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>Sincronizar e entrar</span>
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-2 text-[12px] text-[#5d554f] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={lbReplaceBase}
                      onChange={(e) => setLbReplaceBase(e.target.checked)}
                      className="accent-[#E2557B] w-3.5 h-3.5"
                    />
                    <span>Usar apenas minha lista do Letterboxd (substituir catálogo base)</span>
                  </label>

                  {lbLoading && lbProgress && (
                    <div className="rounded-xl bg-[#EFE6D8] border border-[#262220] px-3 py-2 text-[12px] font-bold text-[#262220] flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B23554] shrink-0" />
                      <span>{lbProgress}</span>
                    </div>
                  )}

                  {lbError && (
                    <div className="rounded-xl bg-[#FDECF1] border border-[#E2557B] px-3 py-2 text-[12px] text-[#8F2B4D] font-medium">
                      {lbError}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Option 3: Upload Screenshots or Paste Text (Netflix / Prime / Notes) */}
            <div className="rounded-2xl border-2 border-[#262220] bg-[#FAF5EC] shadow-[3px_3px_0_#262220] overflow-hidden">
              <button
                type="button"
                onClick={() => setActiveOption((prev) => (prev === 'prints-text' ? null : 'prints-text'))}
                className="w-full p-3 sm:p-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#CED8CE]/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-12 h-12 rounded-xl bg-[#FCF9F2] border-2 border-[#262220] flex items-center justify-center shrink-0">
                    <PrintsPolaroidSvg />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] sm:text-[14.5px] font-extrabold text-[#262220] leading-snug">
                      Enviar Prints ou Texto (Netflix / Prime / Notas)
                    </div>
                    <div className="text-[11.5px] sm:text-[12px] text-[#5d554f] leading-snug mt-0.5">
                      Suba capturas de tela da sua lista ou cole títulos soltos
                    </div>
                  </div>
                </div>
                <span className="text-[12px] font-bold px-[11px] py-[5px] rounded-lg bg-[#FCF9F2] border border-[#262220] text-[#262220] shrink-0">
                  {activeOption === 'prints-text' ? 'Fechar' : 'Abrir'}
                </span>
              </button>

              {activeOption === 'prints-text' && (
                <div className="px-3.5 sm:px-4 pb-4 pt-3 border-t border-[#262220]/15 flex flex-col gap-3 bg-[#FCF9F2]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handleDrop}
                      className={`min-h-[96px] rounded-xl border-2 border-dashed border-[#262220] transition-colors flex flex-col items-center justify-center gap-1 p-3 cursor-pointer text-center ${
                        isDragging ? 'bg-[#F2B5A7]/30' : 'bg-white hover:bg-[#FDECF1]/50'
                      }`}
                    >
                      {shotLoading ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin text-[#E2557B]" />
                          <span className="text-xs font-bold text-[#262220]">Lendo títulos do print...</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-5 h-5 text-[#E2557B]" />
                          <span className="text-xs font-bold text-[#262220]">Arraste ou escolha um print</span>
                          <span className="text-[10px] text-[#5d554f]">Netflix, Prime Video, Notas, TikTok</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        disabled={shotLoading}
                        className="sr-only"
                      />
                    </label>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#5d554f]">
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        <span>Ou cole seus títulos abaixo:</span>
                      </div>
                      <textarea
                        rows={3}
                        value={pasteText}
                        onChange={(e) => {
                          setPasteText(e.target.value);
                          setExcludedTitles({});
                        }}
                        placeholder={'Ex:\nPast Lives (2023)\nDuna: Parte 2\nAnatomia de uma Queda'}
                        className="w-full flex-1 p-2.5 rounded-xl bg-white border-2 border-[#262220] text-xs text-[#262220] focus:outline-none resize-none"
                      />
                    </div>
                  </div>

                  {shotError && (
                    <div className="rounded-xl bg-[#FDECF1] border border-[#E2557B] px-3 py-2 text-xs text-[#8F2B4D]">
                      {shotError}
                    </div>
                  )}

                  {combinedCustomMovies.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs font-bold text-[#467355] tabular-nums">
                        <span>{combinedCustomMovies.length} filme(s) pronto(s)</span>
                      </div>
                      <div className="max-h-28 modal-scroll flex flex-wrap gap-1.5">
                        {combinedCustomMovies.map((m) => (
                          <span
                            key={m.id}
                            className="px-2.5 py-1 rounded-lg bg-[#EFE6D8] border border-[#262220] text-xs font-medium text-[#262220] inline-flex items-center gap-1.5"
                          >
                            <span>{m.title}</span>
                            <button
                              type="button"
                              aria-label={`Remover ${m.title}`}
                              onClick={() => {
                                setShotMovies((prev) => prev.filter((x) => x.id !== m.id));
                                setExcludedTitles((prev) => ({
                                  ...prev,
                                  [m.title.toLowerCase()]: true,
                                }));
                              }}
                              className="text-[#5d554f] hover:text-[#262220]"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onCompleteWithMovies(combinedCustomMovies, false)}
                        className="ink-btn min-h-[42px] w-full rounded-xl bg-[#E2557B] text-[#FCF9F2] text-[12.8px] font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4" />
                        <span>Carregar {combinedCustomMovies.length} e começar</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Subtle Skip / Already Have Saved List Option */}
          {hasSavedList && existingCount > 0 && (
            <div className="pt-0.5 flex justify-center">
              <button
                type="button"
                onClick={onSkipWithSaved}
                className="min-h-[34px] px-[13px] py-[7px] rounded-full text-[12px] font-bold text-[#5d554f] hover:text-[#262220] hover:bg-[#EFE6D8] transition-colors inline-flex items-center gap-1.5"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Pular / Já tenho lista salva ({existingCount} filmes)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
