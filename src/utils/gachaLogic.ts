import { VIBE_META } from '../data/starterMovies';
import type {
  AvailabilityPref,
  DurationPref,
  GachaFilters,
  Movie,
  SpinResult,
  UserStreaming,
  Vibe,
} from '../types/movie';

export function formatRuntime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function matchesDuration(runtime: number, pref: DurationPref | 'any'): boolean {
  if (pref === 'any') return true;
  if (pref === 'short') return runtime <= 100;
  if (pref === 'normal') return runtime > 100 && runtime <= 135;
  return runtime >= 135;
}

function matchesAvailability(
  providers: string[],
  pref: AvailabilityPref,
  userStreamings: UserStreaming[],
): boolean {
  if (pref === 'anywhere') return true;
  const lowerUser = userStreamings.map((s) => s.toLowerCase());
  const hasUserStreaming = providers.some((p) => {
    const lp = p.toLowerCase();
    return lowerUser.some((u) => lp === u || lp.includes(u) || (u === 'max' && lp.includes('hbo')));
  });
  if (pref === 'mine') {
    return userStreamings.length === 0 ? true : hasUserStreaming;
  }
  return hasUserStreaming || providers.some((p) => p.toLowerCase() === 'rent');
}

function weightedPick(pool: Movie[]): Movie {
  const weights = pool.map((m) => (m.source && m.source !== 'starter' ? 2.6 : 1));
  const total = weights.reduce((acc, w) => acc + w, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function selectMoviesForSpin(
  allMovies: Movie[],
  watchedIds: Set<string>,
  snoozedMap: Record<string, number>,
  recentHistoryIds: string[],
  userStreamings: UserStreaming[],
  filters: GachaFilters,
): SpinResult | null {
  const now = Date.now();
  const recentSet = new Set(recentHistoryIds.slice(-5));

  const eligibleBase = allMovies.filter(
    (m) => !watchedIds.has(m.id) && !(snoozedMap[m.id] && snoozedMap[m.id] > now),
  );

  if (eligibleBase.length === 0) {
    return null;
  }

  const runFilter = (opts: {
    useRecent: boolean;
    useVibe: boolean;
    useDuration: boolean;
    useAvailability: boolean;
    useCompany: boolean;
  }): Movie[] => {
    return eligibleBase.filter((m) => {
      if (opts.useRecent && recentSet.has(m.id)) return false;
      if (opts.useVibe && filters.vibe !== 'any' && m.vibe !== filters.vibe) return false;
      if (opts.useDuration && !matchesDuration(m.runtime, filters.duration)) return false;
      if (opts.useCompany && filters.company !== 'any' && !m.company.includes(filters.company)) return false;
      if (opts.useAvailability && !matchesAvailability(m.providers, filters.availability, userStreamings)) {
        return false;
      }
      return true;
    });
  };

  const neededCount = filters.mode === 'double' ? 2 : 1;

  // Progressive relaxation order: strict -> vibe -> duration -> availability -> company -> recent
  const steps: Array<{
    opts: Parameters<typeof runFilter>[0];
    note: string | null;
  }> = [
    {
      opts: { useRecent: true, useVibe: true, useDuration: true, useAvailability: true, useCompany: true },
      note:
        filters.availability === 'mine' && userStreamings.length === 0
          ? 'Nenhum streaming marcado — exibindo filmes de qualquer catálogo.'
          : null,
    },
    {
      opts: { useRecent: true, useVibe: false, useDuration: true, useAvailability: true, useCompany: true },
      note: 'Ampliamos a vibe para encontrar uma cápsula perfeita.',
    },
    {
      opts: { useRecent: true, useVibe: false, useDuration: false, useAvailability: true, useCompany: true },
      note: 'Ampliamos a vibe e a duração para encontrar ótimas opções.',
    },
    {
      opts: { useRecent: true, useVibe: false, useDuration: false, useAvailability: false, useCompany: true },
      note: 'Incluímos outros streamings além dos seus para não faltar opção.',
    },
    {
      opts: { useRecent: true, useVibe: false, useDuration: false, useAvailability: false, useCompany: false },
      note: 'Relaxamos os filtros de companhia e catálogo para abrir mais opções.',
    },
    {
      opts: { useRecent: false, useVibe: false, useDuration: false, useAvailability: false, useCompany: false },
      note: 'Liberamos filmes sorteados recentemente porque o globo ficou enxuto.',
    },
  ];

  let pool: Movie[] = [];
  let relaxedNote: string | null = null;

  for (const step of steps) {
    const found = runFilter(step.opts);
    if (found.length >= neededCount) {
      pool = found;
      relaxedNote = step.note;
      break;
    }
  }

  if (pool.length === 0) {
    pool = eligibleBase;
    relaxedNote = 'Mostrando filmes disponíveis no seu globo.';
  }

  if (filters.mode === 'single' || pool.length === 1) {
    const picked = weightedPick(pool);
    return {
      mode: 'single',
      movies: [picked],
      relaxedNote,
      capsuleColor: VIBE_META[picked.vibe].capsuleHex,
    };
  }

  const maxCombined = filters.duration === 'epic' ? 320 : filters.duration === 'short' ? 215 : 250;

  const openerCandidates = pool.filter((m) => m.runtime <= 122);
  const openerPool = openerCandidates.length > 0 ? openerCandidates : pool;
  const opener = weightedPick(openerPool);

  const remaining = pool.filter((m) => m.id !== opener.id);
  const complementary = remaining.filter((m) => {
    const combined = opener.runtime + m.runtime;
    const goodLength = combined <= maxCombined;
    const goodPairing =
      opener.vibe === 'cozy'
        ? m.vibe !== 'cozy'
        : opener.vibe === 'adrenaline'
          ? m.vibe !== 'adrenaline'
          : true;
    return goodLength && goodPairing;
  });

  const secondPool =
    complementary.length > 0
      ? complementary
      : remaining.filter((m) => opener.runtime + m.runtime <= maxCombined + 30);

  const second = weightedPick(secondPool.length > 0 ? secondPool : remaining);

  const ordered = opener.runtime <= second.runtime ? [opener, second] : [second, opener];

  return {
    mode: 'double',
    movies: ordered,
    relaxedNote,
    capsuleColor: VIBE_META[ordered[0].vibe].capsuleHex,
  };
}

export function parseSmartPaste(rawText: string): Array<{ title: string; year?: number }> {
  const lines = rawText.split(/\r?\n/).flatMap((rawLine) => {
    // Strip WhatsApp timestamps BEFORE checking commas because timestamps often contain ", "
    const preCleaned = rawLine
      .trim()
      // Format: [20:14, 12/12/2025] Maria: ... or [12/12, 20:14] Maria: ...
      .replace(/^\[?\d{1,2}[:h]\d{2}(?::\d{2})?(?:\s*[AP]M)?,?\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\]?\s*[-–]?\s*[^:]{1,32}:\s*/i, '')
      .replace(/^\[?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?\]?\s*[-–]?\s*[^:]{1,32}:\s*/i, '')
      .replace(/^\d{1,2}:\d{2}\s*[-–]\s*[^:]{1,32}:\s*/i, '');

    if (preCleaned.includes('http')) {
      return [preCleaned];
    }

    const parts = preCleaned.split(',');
    if (parts.length >= 2) {
      const looksLikeSubtitle =
        parts.length === 2 && /^(?:part|parte|vol|volume|cap|chapter|o\s|a\s|the\s)/i.test(parts[1].trim());
      if (!looksLikeSubtitle && parts.every((p) => p.trim().length >= 3)) {
        return parts;
      }
    }
    return [preCleaned];
  });

  const results: Array<{ title: string; year?: number }> = [];
  const seen = new Set<string>();

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;

    // Extract title from Letterboxd URL if pasted directly
    const lbMatch = line.match(/letterboxd\.com\/film\/([a-z0-9-]+)\/?/i);
    if (lbMatch) {
      const slugTitle = lbMatch[1]
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      line = slugTitle;
    } else if (/^https?:\/\/\S+$/i.test(line)) {
      continue;
    }

    // Remove inline URLs
    line = line.replace(/https?:\/\/\S+/gi, '').trim();

    // Remove bullets, numbers, checkboxes, emojis/stars
    line = line
      .replace(/^[\s•●▪◦\-*–—[\]✓✔☑️🎬🍿✨🔥🎥📽️]+/g, '')
      .replace(/^\d{1,3}[.)\]]\s*/, '')
      .replace(/[★☆⭐🎬🍿✨🔥❤️💔🎥📽️]+/g, '')
      .trim();

    if (!line || line.length < 2) continue;

    let year: number | undefined;
    const yearParen = line.match(/^(.*?)\s*\((\d{4})\)\s*$/);
    const yearDash = line.match(/^(.*?)\s*[-–]\s*(\d{4})\s*$/);
    if (yearParen) {
      line = yearParen[1].trim();
      year = Number(yearParen[2]);
    } else if (yearDash) {
      line = yearDash[1].trim();
      year = Number(yearDash[2]);
    }

    if (line.length < 2) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ title: line, year });
  }

  return results;
}

export function inferDefaultMovie(
  title: string,
  year?: number,
  source: Movie['source'] = 'paste',
  overrides?: Partial<Movie>,
): Movie {
  const cleanTitle = title.trim();
  const slug = cleanTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const lower = cleanTitle.toLowerCase();
  let inferredVibe: Vibe = 'cozy';
  if (/kill|blood|murder|saw|se7en|zodiac|scream|halloween|dark|night|gone|sicario|corra|suspeit/.test(lower)) {
    inferredVibe = 'thriller';
  } else if (/dune|duna|matrix|interstellar|interestelar|arrival|dream|moon|mirror|primer|donnie|origem|tempo|multivers/.test(lower)) {
    inferredVibe = 'mind-bending';
  } else if (/love|past|portrait|blue|tear|sun|aftersun|vida|amor|adeus|chorar|mar/.test(lower)) {
    inferredVibe = 'tearjerker';
  } else if (/mad|fury|wick|mission|top gun|spider|rush|speed|heat|veloz|ação|bat/.test(lower)) {
    inferredVibe = 'adrenaline';
  }

  return {
    id: `${slug || 'filme'}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title: cleanTitle,
    year: year ?? new Date().getFullYear() - 2,
    runtime: 112,
    vibe: inferredVibe,
    company: ['solo', 'date', 'friends'],
    providers: ['Rent'],
    why: 'Da sua lista pessoal — pronto para sair na cápsula quando bater a vontade.',
    poster: '',
    source,
    addedAt: Date.now(),
    ...overrides,
  };
}

export function getPosterUrl(movie?: Movie | null): string {
  if (!movie) return '';
  const raw = movie.poster || movie.poster_path || '';
  const str = String(raw).trim();
  if (!str) return '';
  if (str.startsWith('/')) {
    return `https://image.tmdb.org/t/p/w500${str}`;
  }
  if (str.startsWith('http://')) {
    return str.replace(/^http:\/\//i, 'https://');
  }
  return str;
}
