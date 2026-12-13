import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Camera, Check, ClipboardPaste, Globe, Loader2, Plus, Search, X } from 'lucide-react';
import { VIBE_META } from '../data/starterMovies';
import type { Movie } from '../types/movie';
import { inferDefaultMovie, parseSmartPaste } from '../utils/gachaLogic';

interface WatchlistImportPanelProps {
  existingMovies: Movie[];
  onAddMovies: (movies: Movie[]) => void;
}

interface ImportWatchlistModalProps extends WatchlistImportPanelProps {
  onClose: () => void;
}

type ImportTab = 'letterboxd' | 'paste' | 'search' | 'screenshot';

interface ParsedCandidate {
  title: string;
  year?: number;
  selected: boolean;
}

function parseClientHtmlFallback(html: string, url: string): Array<{ title: string; year?: number }> {
  const results: Array<{ title: string; year?: number }> = [];
  const seen = new Set<string>();
  const matches = html.matchAll(/data-(?:film|item)-name="([^"]+)"/gi);
  for (const m of matches) {
    const raw = m[1].trim();
    const ym = raw.match(/^(.*?)\s*\((\d{4})\)$/);
    const title = (ym ? ym[1] : raw).trim();
    const year = ym ? Number(ym[2]) : undefined;
    const key = title.toLowerCase();
    if (title.length > 1 && !seen.has(key)) {
      seen.add(key);
      results.push({ title, year });
    }
  }
  if (results.length === 0 && url.includes('imdb.com')) {
    const imdbMatches = html.matchAll(/class="ipc-title__text"[^>]*>(?:\d+\.\s*)?([^<]+)</gi);
    for (const m of imdbMatches) {
      const title = m[1].trim();
      if (title.length > 1 && !seen.has(title.toLowerCase())) {
        seen.add(title.toLowerCase());
        results.push({ title });
      }
    }
  }
  return results.slice(0, 60);
}

export function WatchlistImportPanel({
  existingMovies,
  onAddMovies,
}: WatchlistImportPanelProps) {
  const [activeTab, setActiveTab] = useState<ImportTab>('paste');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [listInput, setListInput] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [listCandidates, setListCandidates] = useState<ParsedCandidate[]>([]);

  const [pasteText, setPasteText] = useState('');
  const [excludedPasteTitles, setExcludedPasteTitles] = useState<Record<string, boolean>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Movie[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [addedSearchIds, setAddedSearchIds] = useState<Record<string, boolean>>({});

  const [shotLoading, setShotLoading] = useState(false);
  const [shotError, setShotError] = useState<string | null>(null);
  const [shotMovies, setShotMovies] = useState<Movie[]>([]);

  const existingTitleSet = useMemo(
    () => new Set(existingMovies.map((m) => m.title.toLowerCase().split('(')[0].trim())),
    [existingMovies],
  );

  const parsedPasteItems = useMemo(() => parseSmartPaste(pasteText), [pasteText]);
  const activePasteItems = useMemo(
    () => parsedPasteItems.filter((item) => !excludedPasteTitles[item.title.toLowerCase()]),
    [parsedPasteItems, excludedPasteTitles],
  );

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch(`/api/search-movie?q=${encodeURIComponent(q)}`);
        if (!resp.ok) throw new Error('Falha na busca');
        const data = (await resp.json()) as { results?: Movie[] };
        if (!cancelled) {
          setSearchResults(data.results ?? []);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3200);
  };

  const handleFetchPublicList = async () => {
    const raw = listInput.trim();
    if (!raw) return;
    setListLoading(true);
    setListError(null);
    setListCandidates([]);

    try {
      const resp = await fetch(`/api/import-list?url=${encodeURIComponent(raw)}`);
      const data = (await resp.json()) as {
        items?: Array<{ title: string; year?: number }>;
        error?: string;
        warning?: string;
        privateList?: boolean;
      };

      if (resp.ok && data.items && data.items.length > 0) {
        setListCandidates(data.items.map((item) => ({ ...item, selected: true })));
        setListLoading(false);
        return;
      }

      if (data.privateList) {
        setListError(
          data.error ||
            'Esta lista está privada. Deixe pública no perfil ou copie os títulos e cole na aba "Colar Lista".',
        );
        setListLoading(false);
        return;
      }

      const normalizedUrl = /^https?:\/\//i.test(raw)
        ? raw
        : `https://letterboxd.com/${raw.replace(/^@/, '').replace(/[^a-zA-Z0-9_-]/g, '')}/watchlist/`;

      try {
        const proxyResp = await fetch(
          `https://api.allorigins.win/get?url=${encodeURIComponent(normalizedUrl)}`,
        );
        if (proxyResp.ok) {
          const proxyJson = (await proxyResp.json()) as { contents?: string };
          const parsed = proxyJson.contents ? parseClientHtmlFallback(proxyJson.contents, normalizedUrl) : [];
          if (parsed.length > 0) {
            setListCandidates(parsed.map((item) => ({ ...item, selected: true })));
            setListLoading(false);
            return;
          }
        }
      } catch {
        // Ignore CORS proxy fallback failure
      }

      setListError(
        data.error ||
          data.warning ||
          'Não foi possível ler essa lista (pode estar privada ou bloqueada). Cole os nomes na aba "Colar Lista".',
      );
    } catch {
      setListError('Erro de conexão ao buscar a lista. Tente novamente ou use "Colar Lista".');
    } finally {
      setListLoading(false);
    }
  };

  const handleConfirmPublicList = () => {
    const chosen = listCandidates.filter((c) => c.selected);
    if (chosen.length === 0) return;
    const newMovies = chosen
      .filter((c) => !existingTitleSet.has(c.title.toLowerCase()))
      .map((c) => inferDefaultMovie(c.title, c.year, 'letterboxd'));

    if (newMovies.length > 0) {
      onAddMovies(newMovies);
      showToast(`${newMovies.length} filme(s) entraram na máquina!`);
    } else {
      showToast('Esses filmes já estavam na sua watchlist!');
    }
    setListCandidates([]);
    setListInput('');
  };

  const handleConfirmSmartPaste = () => {
    if (activePasteItems.length === 0) return;
    const newMovies = activePasteItems
      .filter((c) => !existingTitleSet.has(c.title.toLowerCase()))
      .map((c) => inferDefaultMovie(c.title, c.year, 'paste'));

    if (newMovies.length > 0) {
      onAddMovies(newMovies);
      showToast(`${newMovies.length} filme(s) entraram na máquina!`);
    } else {
      showToast('Todos esses filmes já estavam na sua watchlist!');
    }
    setPasteText('');
    setExcludedPasteTitles({});
  };

  const handleAddSingleMovie = (movie: Movie) => {
    onAddMovies([{ ...movie, source: 'search', addedAt: Date.now() }]);
    setAddedSearchIds((prev) => ({ ...prev, [movie.id]: true }));
    showToast(`"${movie.title}" entrou na máquina!`);
  };

  const handleQuickAddTyped = () => {
    const clean = searchQuery.trim();
    if (clean.length < 2) return;
    if (existingTitleSet.has(clean.toLowerCase())) {
      showToast(`"${clean}" já está na sua watchlist!`);
      return;
    }
    const inferred = inferDefaultMovie(clean, undefined, 'search');
    onAddMovies([inferred]);
    showToast(`"${inferred.title}" adicionado em 1 toque!`);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleScreenshotUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setShotLoading(true);
    setShotError(null);
    setShotMovies([]);

    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/extract-movie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: file.type || 'image/png',
        }),
      });

      const data = (await resp.json()) as { items?: Movie[]; error?: string };
      if (!resp.ok) {
        setShotError(data.error || 'Não foi possível extrair filmes dessa imagem.');
      } else if (!data.items || data.items.length === 0) {
        setShotError('Nenhum título de filme identificado nesse print. Tente outro recorte ou use "Colar Lista".');
      } else {
        setShotMovies(data.items.map((m) => ({ ...m, source: 'screenshot', addedAt: Date.now() })));
      }
    } catch {
      setShotError('Erro ao enviar a imagem para análise.');
    } finally {
      setShotLoading(false);
      e.target.value = '';
    }
  };

  const tabs: Array<{ id: ImportTab; label: string; icon: typeof ClipboardPaste }> = [
    { id: 'paste', label: 'Colar Lista', icon: ClipboardPaste },
    { id: 'letterboxd', label: 'Letterboxd', icon: Globe },
    { id: 'search', label: 'Busca', icon: Search },
    { id: 'screenshot', label: 'Ler Print', icon: Camera },
  ];

  return (
    <div className="ink-card-sm rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
      <div>
        <p className="font-tech text-[10px] uppercase tracking-widest font-bold text-[#567863]">
          SEM CSV · ZERO FRICÇÃO
        </p>
        <h3 className="font-display-styled text-xl sm:text-2xl text-[#262220] mt-0.5">
          Adicionar / Sincronizar
        </h3>
      </div>

      {/* Tactile Ink Segmented Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 bg-[#EFE6D8] border-[1.5px] border-[#262220] rounded-xl">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#E8B858] text-[#262220] border-[1.5px] border-[#262220]'
                  : 'text-[#5f5852] hover:text-[#262220] border-[1.5px] border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {toastMsg && (
        <div className="rounded-xl bg-[#E9EFE9] border-[1.5px] border-[#567863] px-3.5 py-2 font-tech text-xs font-bold text-[#3B5745] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* TAB 1: Letterboxd / Public URL */}
      {activeTab === 'letterboxd' && (
        <div className="flex flex-col gap-3">
          <p className="text-xs sm:text-sm text-[#5f5852]">
            Digite seu <strong>@usuario</strong> do Letterboxd ou cole o link de uma lista pública do Letterboxd ou
            IMDb.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={listInput}
              onChange={(e) => setListInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleFetchPublicList()}
              placeholder="@seuusuario ou https://letterboxd.com/..."
              className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#FCF9F2] border-[1.5px] border-[#262220] text-sm text-[#262220] focus:outline-none focus:bg-white"
            />
            <button
              type="button"
              onClick={handleFetchPublicList}
              disabled={listLoading || !listInput.trim()}
              className="ink-btn min-h-[46px] px-5 rounded-xl bg-[#262220] text-[#FCF9F2] text-xs sm:text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {listLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Buscar lista</span>
            </button>
          </div>

          {listError && (
            <div className="rounded-xl bg-[#FDECF1] border-[1.5px] border-[#E86B92] p-3 text-xs sm:text-sm text-[#9E264C]">
              {listError}
            </div>
          )}

          {listCandidates.length > 0 && (
            <div className="flex flex-col gap-3 pt-1">
              <div className="flex items-center justify-between font-tech text-[11px] uppercase font-bold text-[#5f5852] tabular-nums">
                <span>{listCandidates.length} filmes encontrados</span>
                <span>{listCandidates.filter((c) => c.selected).length} selecionados</span>
              </div>
              <div className="max-h-52 modal-scroll rounded-xl border-[1.5px] border-[#262220] bg-[#FCF9F2] divide-y divide-[#262220]/15">
                {listCandidates.map((item, idx) => (
                  <button
                    key={`${item.title}-${idx}`}
                    type="button"
                    onClick={() =>
                      setListCandidates((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, selected: !p.selected } : p)),
                      )
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-3 text-left hover:bg-[#FDECF1]/50"
                  >
                    <span className="text-sm font-medium text-[#262220] truncate">
                      {item.title} {item.year ? <span className="text-[#5f5852]">({item.year})</span> : null}
                    </span>
                    <span
                      className={`w-5 h-5 rounded border-[1.5px] border-[#262220] flex items-center justify-center shrink-0 ${
                        item.selected ? 'bg-[#E86B92] text-[#FCF9F2]' : 'bg-[#FCF9F2] text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleConfirmPublicList}
                className="ink-btn min-h-[48px] w-full rounded-xl bg-[#E86B92] text-[#FCF9F2] text-sm font-bold"
              >
                Adicionar selecionados à máquina
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Smart Paste */}
      {activeTab === 'paste' && (
        <div className="flex flex-col gap-3">
          <p className="text-xs sm:text-sm text-[#5f5852]">
            Cole aqui mensagens do WhatsApp, bloco de Notas ou vários links de uma vez. Limpamos datas, emojis e
            números automaticamente.
          </p>
          <textarea
            rows={4}
            value={pasteText}
            onChange={(e) => {
              setPasteText(e.target.value);
              setExcludedPasteTitles({});
            }}
            placeholder={
              '[12/12, 20:14] Ana: 1. Bastardos Inglórios (2009)\n- Duna: Parte 2\nhttps://letterboxd.com/film/drive-my-car/'
            }
            className="w-full p-3.5 rounded-xl bg-[#FCF9F2] border-[1.5px] border-[#262220] text-sm text-[#262220] focus:outline-none focus:bg-white resize-none"
          />

          {parsedPasteItems.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between font-tech text-[11px] uppercase font-bold text-[#567863] tabular-nums">
                <span>{activePasteItems.length} filme(s) pronto(s) para entrar</span>
              </div>
              <div className="max-h-36 modal-scroll flex flex-wrap gap-1.5">
                {activePasteItems.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() =>
                      setExcludedPasteTitles((prev) => ({ ...prev, [item.title.toLowerCase()]: true }))
                    }
                    title="Remover da importação"
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#F5EFE6] border border-[#262220] text-xs font-medium text-[#262220] inline-flex items-center gap-1.5 hover:bg-[#FDECF1]"
                  >
                    <span>
                      {item.title}
                      {item.year ? ` (${item.year})` : ''}
                    </span>
                    <X className="w-3 h-3 text-[#5f5852]" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleConfirmSmartPaste}
                disabled={activePasteItems.length === 0}
                className="ink-btn min-h-[48px] w-full rounded-xl bg-[#E86B92] text-[#FCF9F2] text-sm font-bold disabled:opacity-50"
              >
                Adicionar {activePasteItems.length} à máquina
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Instant Search */}
      {activeTab === 'search' && (
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5f5852] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim().length >= 2 && searchResults.length === 0) {
                  handleQuickAddTyped();
                }
              }}
              placeholder="Digite o nome de qualquer filme..."
              className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-[#FCF9F2] border-[1.5px] border-[#262220] text-sm text-[#262220] focus:outline-none focus:bg-white"
            />
          </div>

          {searchQuery.trim().length >= 2 && (
            <button
              type="button"
              onClick={handleQuickAddTyped}
              className="ink-btn min-h-[44px] px-4 py-2 rounded-xl bg-[#E8B858] text-xs sm:text-sm font-bold text-[#262220] flex items-center justify-between gap-2"
            >
              <span className="truncate">Adicionar “{searchQuery.trim()}” direto em 1 toque</span>
              <Plus className="w-4 h-4 shrink-0" />
            </button>
          )}

          {searchLoading && (
            <div className="py-5 flex items-center justify-center gap-2 font-tech text-xs text-[#5f5852]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Buscando detalhes e streamings no Brasil...</span>
            </div>
          )}

          {!searchLoading && searchResults.length > 0 && (
            <div className="max-h-64 modal-scroll divide-y divide-[#262220]/15 rounded-xl border-[1.5px] border-[#262220] bg-[#FCF9F2]">
              {searchResults.map((movie) => {
                const alreadyAdded = addedSearchIds[movie.id];
                const meta = VIBE_META[movie.vibe];
                return (
                  <div key={movie.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-display-styled text-base text-[#262220] truncate">
                        {movie.title}
                      </div>
                      <div className="font-tech text-[11px] text-[#5f5852] tabular-nums mt-0.5 truncate">
                        {movie.year} · {movie.runtime} min · {meta.shortLabel} · {movie.providers.join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddSingleMovie(movie)}
                      className={`ink-btn min-h-[42px] px-3.5 rounded-xl text-xs font-bold shrink-0 inline-flex items-center gap-1.5 ${
                        alreadyAdded
                          ? 'bg-[#E9EFE9] text-[#3B5745]'
                          : 'bg-[#262220] text-[#FCF9F2]'
                      }`}
                    >
                      {alreadyAdded ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{alreadyAdded ? 'Salvo' : 'Adicionar'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Screenshot Reader */}
      {activeTab === 'screenshot' && (
        <div className="flex flex-col gap-3">
          <p className="text-xs sm:text-sm text-[#5f5852]">
            Suba um print de TikTok, Reel ou indicação de filme que lemos o título e preenchemos tudo automaticamente.
          </p>
          <label className="min-h-[96px] rounded-xl border-2 border-dashed border-[#262220] bg-[#FCF9F2] hover:bg-[#FDECF1]/50 transition-colors flex flex-col items-center justify-center gap-1.5 p-4 cursor-pointer text-center">
            {shotLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-[#E86B92]" />
                <span className="font-tech text-xs font-bold text-[#262220]">Lendo filmes do print...</span>
              </>
            ) : (
              <>
                <Camera className="w-5 h-5 text-[#E86B92]" />
                <span className="text-sm font-bold text-[#262220]">Escolher print da galeria</span>
                <span className="font-tech text-[10px] uppercase text-[#5f5852]">PNG, JPG ou WebP</span>
              </>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={handleScreenshotUpload}
              disabled={shotLoading}
              className="sr-only"
            />
          </label>

          {shotError && (
            <div className="rounded-xl bg-[#FDECF1] border-[1.5px] border-[#E86B92] p-3 text-xs sm:text-sm text-[#9E264C]">
              {shotError}
            </div>
          )}

          {shotMovies.length > 0 && (
            <div className="divide-y divide-[#262220]/15 rounded-xl border-[1.5px] border-[#262220] bg-[#FCF9F2]">
              {shotMovies.map((m) => (
                <div key={m.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-display-styled text-base text-[#262220] truncate">
                      {m.title}
                    </div>
                    <div className="font-tech text-[11px] text-[#5f5852] tabular-nums">
                      {m.year} · {m.runtime} min · {m.providers.join(', ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onAddMovies([m]);
                      setShotMovies((prev) => prev.filter((x) => x.id !== m.id));
                      showToast(`"${m.title}" entrou na máquina!`);
                    }}
                    className="ink-btn min-h-[42px] px-3.5 rounded-xl bg-[#E86B92] text-[#FCF9F2] text-xs font-bold shrink-0"
                  >
                    Adicionar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ImportWatchlistModal({
  existingMovies,
  onAddMovies,
  onClose,
}: ImportWatchlistModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom bg-[#262220]/45"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Adicionar e sincronizar watchlist"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl ink-card rounded-3xl p-4 sm:p-6 flex flex-col gap-3 max-h-[88dvh] modal-scroll"
      >
        <div className="flex items-center justify-between">
          <span className="font-tech text-[11px] uppercase tracking-widest font-bold text-[#567863]">
            IMPORTAÇÃO RÁPIDA
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de importação"
            className="ink-btn min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full bg-[#FCF9F2] text-[#262220]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <WatchlistImportPanel existingMovies={existingMovies} onAddMovies={onAddMovies} />
      </div>
    </div>
  );
}
