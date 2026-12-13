import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import letterboxdHandler from './api/letterboxd';
import tmdbHandler from './api/tmdb';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'movie-gacha-app',
      },
    },
  });
}

function isSafeExternalUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('172.16.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .trim();
}

function parseLetterboxdOrImdbHtml(
  html: string,
  sourceUrl: string,
  page = 1,
): { items: Array<{ title: string; year?: number; slug?: string }>; hasNextPage: boolean } {
  const results: Array<{ title: string; year?: number; slug?: string }> = [];
  const seen = new Set<string>();

  const pushItem = (rawTitle: string, rawYear?: number, rawSlug?: string) => {
    const title = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim();
    if (!title || title.length < 2) return;
    const slug = rawSlug?.trim().toLowerCase() || undefined;
    const key = slug ? `slug:${slug}` : `${title.toLowerCase()}-${rawYear ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ title, year: rawYear, slug });
  };

  if (sourceUrl.includes('letterboxd.com')) {
    // Pattern 1: RSS feed items (<letterboxd:filmTitle> / <letterboxd:filmYear>)
    const filmTitleMatches = html.matchAll(
      /<letterboxd:filmTitle>([^<]+)<\/letterboxd:filmTitle>[\s\S]*?(?:<letterboxd:filmYear>(\d{4})<\/letterboxd:filmYear>)?/gi,
    );
    for (const m of filmTitleMatches) {
      pushItem(m[1], m[2] ? Number(m[2]) : undefined);
    }

    // Pattern 2: Tag-level Letterboxd poster containers (captures name, slug & optional release year together)
    const posterTagMatches = html.matchAll(/<[^>]*\bdata-(?:film|item)-name="([^"]+)"[^>]*>/gi);
    for (const m of posterTagMatches) {
      const tag = m[0];
      const text = m[1];
      const slugMatch = tag.match(/\bdata-(?:film|item)-slug="([^"]+)"/i);
      const yearAttrMatch = tag.match(/\bdata-film-release-year="(\d{4})"/i);
      const yearMatch = text.match(/^(.*?)\s*\((\d{4})\)$/);
      const slug = slugMatch?.[1];
      if (yearMatch) {
        pushItem(yearMatch[1], Number(yearMatch[2]), slug);
      } else {
        pushItem(text, yearAttrMatch ? Number(yearAttrMatch[1]) : undefined, slug);
      }
    }

    // Pattern 3: frame-title spans or poster alt attributes or data-film-slug
    if (results.length === 0) {
      const frameTitleMatches = html.matchAll(/class="frame-title"[^>]*>([^<]+)</gi);
      for (const m of frameTitleMatches) {
        const text = m[1];
        const yearMatch = text.match(/^(.*?)\s*\((\d{4})\)$/);
        if (yearMatch) pushItem(yearMatch[1], Number(yearMatch[2]));
        else pushItem(text);
      }
    }

    if (results.length === 0) {
      const altMatches = html.matchAll(/class="image"[^>]*alt="([^"]+)"/gi);
      for (const m of altMatches) {
        pushItem(m[1]);
      }
    }

    if (results.length === 0) {
      const slugMatches = html.matchAll(/data-(?:film|item)-slug="([a-z0-9-]+)"/gi);
      for (const m of slugMatches) {
        const readable = m[1]
          .split('-')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
        pushItem(readable, undefined, m[1]);
      }
    }

    const nextPageRegex = new RegExp(`/page/${page + 1}/`, 'i');
    const hasNextPage =
      /<a\b[^>]*class="[^"]*\bnext\b[^"]*"[^>]*href="/i.test(html) ||
      /<link\b[^>]*rel="next"/i.test(html) ||
      nextPageRegex.test(html);

    return { items: results, hasNextPage };
  }

  if (sourceUrl.includes('imdb.com')) {
    // Pattern 1: JSON-LD ItemList
    const jsonLdMatches = html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi);
    for (const m of jsonLdMatches) {
      try {
        const data = JSON.parse(m[1]);
        const list = data?.mainEntity?.itemListElement ?? data?.itemListElement ?? [];
        if (Array.isArray(list)) {
          for (const entry of list) {
            const name = entry?.item?.name ?? entry?.name;
            if (typeof name === 'string') {
              pushItem(name);
            }
          }
        }
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    }

    // Pattern 2: IMDb list title tags
    if (results.length === 0) {
      const titleMatches = html.matchAll(/class="ipc-title__text"[^>]*>(?:\d+\.\s*)?([^<]+)</gi);
      for (const m of titleMatches) {
        const cleaned = m[1].trim();
        if (cleaned && !/^(List|Watchlist|Recently|More to)/i.test(cleaned)) {
          pushItem(cleaned);
        }
      }
    }
  } else {
    // Generic HTML title list fallback (og:title / h2 / li)
    const liMatches = html.matchAll(/<li[^>]*>([^<]{2,80})<\/li>/gi);
    for (const m of liMatches) {
      pushItem(m[1]);
    }
  }

  return { items: results, hasNextPage: false };
}

const VALID_VIBES = ['cozy', 'thriller', 'mind-bending', 'tearjerker', 'adrenaline'] as const;
const VALID_COMPANIES = ['solo', 'date', 'friends'] as const;

function mapTmdbGenreToVibe(genreIds: number[]): (typeof VALID_VIBES)[number] {
  if (genreIds.includes(878) || genreIds.includes(9648)) return 'mind-bending';
  if (genreIds.includes(53) || genreIds.includes(27) || genreIds.includes(80)) return 'thriller';
  if (genreIds.includes(28) || genreIds.includes(12)) return 'adrenaline';
  if (genreIds.includes(18) || genreIds.includes(10749)) return 'tearjerker';
  return 'cozy';
}

function normalizeProviderName(raw: string): string | null {
  const lower = raw.toLowerCase();
  if (lower.includes('netflix')) return 'Netflix';
  if (lower.includes('prime video') || lower.includes('amazon')) return 'Prime Video';
  if (lower.includes('max') || lower.includes('hbo')) return 'Max';
  if (lower.includes('disney')) return 'Disney+';
  if (lower.includes('apple tv')) return 'Apple TV+';
  if (lower.includes('mubi')) return 'MUBI';
  if (lower.includes('paramount')) return 'Paramount+';
  if (lower.includes('globoplay')) return 'Globoplay';
  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // 0. Vercel-compatible Letterboxd watchlist & list importer
  app.get('/api/letterboxd', (req, res) => {
    void letterboxdHandler(req, res);
  });

  // 0b. Vercel-compatible TMDB/OMDb movie metadata & overview hydrator
  app.get('/api/tmdb', (req, res) => {
    void tmdbHandler(req, res);
  });

  // 1. Public list / Letterboxd / IMDb importer (supports multi-page Letterboxd watchlists & lists)
  app.get('/api/import-list', async (req, res) => {
    const rawInput = String(req.query.url ?? '').trim();
    const page = Math.max(1, Math.min(200, Math.floor(Number(req.query.page) || 1)));
    if (!rawInput) {
      res.status(400).json({ error: 'Informe um @usuário do Letterboxd ou uma URL pública.' });
      return;
    }

    let targetUrl = rawInput;
    if (!/^https?:\/\//i.test(targetUrl)) {
      const username = targetUrl.replace(/^@/, '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!username) {
        res.status(400).json({ error: 'Nome de usuário inválido.' });
        return;
      }
      targetUrl = `https://letterboxd.com/${username}/watchlist/`;
    }

    const parsed = isSafeExternalUrl(targetUrl);
    if (!parsed) {
      res.status(400).json({ error: 'URL inválida para importação.' });
      return;
    }

    if (parsed.hostname.toLowerCase().includes('letterboxd.com') && !/\.rss$/i.test(parsed.pathname)) {
      const cleanPath = parsed.pathname.replace(/\/page\/\d+\/?$/i, '').replace(/\/?$/, '/');
      parsed.pathname = page > 1 ? `${cleanPath}page/${page}/` : cleanPath;
    }

    try {
      const response = await fetch(parsed.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(9000),
      });

      if (response.status === 403 || response.status === 401) {
        res.status(403).json({
          privateList: true,
          error: 'Essa lista parece privada ou bloqueada. Tente copiar os títulos e usar "Colar Lista".',
        });
        return;
      }

      if (response.status === 404) {
        if (page > 1) {
          res.json({ items: [], hasNextPage: false, page, sourceUrl: parsed.toString() });
          return;
        }
        res.status(404).json({
          error: 'Lista ou perfil não encontrado. Confira se o @usuário está correto e público.',
        });
        return;
      }

      if (!response.ok) {
        res.status(502).json({
          error: `Não foi possível acessar a lista (HTTP ${response.status}).`,
        });
        return;
      }

      const html = await response.text();
      if (/This profile is private|This list is private/i.test(html)) {
        res.status(403).json({
          privateList: true,
          error: 'Esta lista está marcada como privada no Letterboxd. Deixe pública ou use "Colar Lista".',
        });
        return;
      }

      const canonicalUrl = response.url || parsed.toString();
      const { items, hasNextPage } = parseLetterboxdOrImdbHtml(html, canonicalUrl, page);
      if (items.length === 0) {
        res.status(200).json({
          items: [],
          hasNextPage: false,
          page,
          sourceUrl: canonicalUrl,
          warning:
            page === 1
              ? 'Nenhum filme foi detectado automaticamente nessa página. Se a lista for privada ou carregada via JavaScript, copie e cole os nomes na aba "Colar Lista".'
              : undefined,
        });
        return;
      }

      res.json({ items, hasNextPage, page, sourceUrl: canonicalUrl });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro de rede';
      res.status(502).json({
        error: `Falha ao buscar lista pública (${message}). Você pode tentar novamente ou usar "Colar Lista".`,
      });
    }
  });

  // 2. Movie instant search (TMDB server key if available, otherwise Gemini enrichment)
  app.get('/api/search-movie', async (req, res) => {
    const query = String(req.query.q ?? '').trim();
    if (query.length < 2) {
      res.json({ results: [], source: 'empty' });
      return;
    }

    const tmdbKey = process.env.TMDB_API_KEY?.trim();
    if (tmdbKey && tmdbKey !== 'OPTIONAL_TMDB_API_KEY') {
      try {
        const searchResp = await fetch(
          `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&language=pt-BR&query=${encodeURIComponent(query)}&include_adult=false`,
          { signal: AbortSignal.timeout(7000) },
        );
        if (searchResp.ok) {
          const searchData = (await searchResp.json()) as {
            results?: Array<{
              id: number;
              title: string;
              original_title: string;
              release_date?: string;
              poster_path?: string;
              overview?: string;
              genre_ids?: number[];
            }>;
          };
          const top = (searchData.results ?? []).slice(0, 5);
          const detailed = await Promise.all(
            top.map(async (item) => {
              let runtime = 110;
              let imdbId: string | undefined;
              let imdbRating: number | null = null;
              const providers: string[] = [];
              try {
                const detResp = await fetch(
                  `https://api.themoviedb.org/3/movie/${item.id}?api_key=${encodeURIComponent(tmdbKey)}&language=pt-BR&append_to_response=watch/providers,external_ids`,
                  { signal: AbortSignal.timeout(5000) },
                );
                if (detResp.ok) {
                  const det = (await detResp.json()) as {
                    runtime?: number;
                    vote_average?: number;
                    external_ids?: { imdb_id?: string | null };
                    'watch/providers'?: {
                      results?: {
                        BR?: {
                          flatrate?: Array<{ provider_name: string }>;
                          rent?: Array<{ provider_name: string }>;
                        };
                      };
                    };
                  };
                  if (det.runtime && det.runtime > 0) runtime = det.runtime;
                  if (det.external_ids?.imdb_id) imdbId = det.external_ids.imdb_id;
                  if (typeof det.vote_average === 'number' && det.vote_average > 0) {
                    imdbRating = Math.round(det.vote_average * 10) / 10;
                  }
                  const br = det['watch/providers']?.results?.BR;
                  for (const p of br?.flatrate ?? []) {
                    const norm = normalizeProviderName(p.provider_name) ?? p.provider_name;
                    if (!providers.includes(norm)) providers.push(norm);
                  }
                  if (providers.length === 0 && (br?.rent?.length ?? 0) > 0) {
                    providers.push('Rent');
                  }
                }
              } catch {
                // Keep defaults
              }
              const year = item.release_date ? Number(item.release_date.slice(0, 4)) : 2020;
              const displayTitle =
                item.original_title && item.original_title !== item.title
                  ? `${item.original_title} (${item.title})`
                  : item.title;
              return {
                id: `tmdb-${item.id}`,
                title: displayTitle,
                year: Number.isFinite(year) ? year : 2020,
                runtime,
                vibe: mapTmdbGenreToVibe(item.genre_ids ?? []),
                company: ['solo', 'date'] as Array<(typeof VALID_COMPANIES)[number]>,
                providers: providers.length > 0 ? providers : ['Rent'],
                why:
                  (item.overview?.slice(0, 110).trim() || 'Filme adicionado da busca do TMDB.') +
                  (item.overview && item.overview.length > 110 ? '...' : ''),
                poster: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '',
                imdbId,
                imdbRating,
              };
            }),
          );
          res.json({ results: detailed, source: 'tmdb' });
          return;
        }
      } catch {
        // Fall through to Gemini search
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.json({ results: [], source: 'local' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Você é um curador de cinema brasileiro. O usuário buscou por: "${query}".
Retorne até 4 filmes reais correspondentes a essa busca.
Para cada filme, retorne:
- title: título oficial (e título em português entre parênteses se for diferente e conhecido)
- year: ano de lançamento (número)
- runtime: duração aproximada em minutos (número)
- vibe: exatamente um de ["cozy", "thriller", "mind-bending", "tearjerker", "adrenaline"]
- company: lista de melhores companhias dentre ["solo", "date", "friends"]
- providers: onde costuma estar disponível no Brasil dentre ["Netflix", "Prime Video", "Max", "Disney+", "Apple TV+", "MUBI", "Paramount+", "Globoplay", "Rent"]
- why: uma frase curta, casual e envolvente em português do Brasil explicando por que vale assistir.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                year: { type: Type.INTEGER },
                runtime: { type: Type.INTEGER },
                vibe: { type: Type.STRING },
                company: { type: Type.ARRAY, items: { type: Type.STRING } },
                providers: { type: Type.ARRAY, items: { type: Type.STRING } },
                why: { type: Type.STRING },
              },
              required: ['title', 'year', 'runtime', 'vibe', 'company', 'providers', 'why'],
            },
          },
        },
      });

      const raw = JSON.parse((response.text ?? '[]').trim()) as Array<Record<string, unknown>>;
      const normalized = raw.slice(0, 5).map((item, idx) => {
        const title = String(item.title ?? query).trim();
        const slug = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const vibeRaw = String(item.vibe ?? 'cozy');
        const vibe = VALID_VIBES.includes(vibeRaw as (typeof VALID_VIBES)[number])
          ? (vibeRaw as (typeof VALID_VIBES)[number])
          : 'cozy';
        const compArr = Array.isArray(item.company)
          ? item.company
              .map(String)
              .filter((c): c is (typeof VALID_COMPANIES)[number] =>
                VALID_COMPANIES.includes(c as (typeof VALID_COMPANIES)[number]),
              )
          : ['solo'];
        const providers =
          Array.isArray(item.providers) && item.providers.length > 0 ? item.providers.map(String) : ['Rent'];
        return {
          id: `${slug || 'filme'}-${item.year ?? idx}`,
          title,
          year: Number(item.year) || 2020,
          runtime: Math.max(60, Math.min(240, Number(item.runtime) || 110)),
          vibe,
          company: compArr.length > 0 ? compArr : ['solo'],
          providers,
          why: String(item.why ?? 'Boa pedida adicionada pela busca inteligente.'),
          poster: '',
        };
      });

      res.json({ results: normalized, source: 'ai' });
    } catch (err) {
      res.status(500).json({
        results: [],
        source: 'error',
        error: err instanceof Error ? err.message : 'Erro ao buscar filmes',
      });
    }
  });

  // 2b. Lightweight poster resolver (cached in-memory on server)
  const posterCache = new Map<string, string>();
  app.get('/api/poster', async (req, res) => {
    const rawTitle = String(req.query.title ?? '').trim();
    const year = String(req.query.year ?? '').trim();
    if (!rawTitle) {
      res.json({ poster: '' });
      return;
    }

    const cleanPrimary = rawTitle.split('(')[0].trim();
    const cacheKey = `${cleanPrimary.toLowerCase()}::${year}`;
    if (posterCache.has(cacheKey)) {
      res.json({ poster: posterCache.get(cacheKey) ?? '' });
      return;
    }

    const tmdbKey = process.env.TMDB_API_KEY?.trim();
    if (!tmdbKey || tmdbKey === 'OPTIONAL_TMDB_API_KEY') {
      res.json({ poster: '' });
      return;
    }

    try {
      const yearParam = /^\d{4}$/.test(year) ? `&year=${year}` : '';
      let searchResp = await fetch(
        `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPrimary)}${yearParam}&include_adult=false`,
        { signal: AbortSignal.timeout(5000) },
      );
      let data = searchResp.ok
        ? ((await searchResp.json()) as { results?: Array<{ poster_path?: string }> })
        : null;

      // Retry without year constraint if no result
      if ((!data?.results || data.results.length === 0) && yearParam) {
        searchResp = await fetch(
          `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPrimary)}&include_adult=false`,
          { signal: AbortSignal.timeout(5000) },
        );
        if (searchResp.ok) {
          data = (await searchResp.json()) as { results?: Array<{ poster_path?: string }> };
        }
      }

      const posterPath = data?.results?.find((r) => r.poster_path)?.poster_path;
      const posterUrl = posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : '';
      posterCache.set(cacheKey, posterUrl);
      res.json({ poster: posterUrl });
    } catch {
      res.json({ poster: '' });
    }
  });

  // 2d. Cached IMDb ID + Rating resolver (TMDB external_ids + OMDb + public IMDb suggestion fallback)
  const imdbCache = new Map<string, { imdbId: string; imdbRating: number | null }>();
  app.get('/api/imdb-info', async (req, res) => {
    const rawTitle = String(req.query.title ?? '').trim();
    const yearRaw = String(req.query.year ?? '').trim();
    if (!rawTitle) {
      res.json({ imdbId: '', imdbRating: null });
      return;
    }

    const cleanPrimary = rawTitle.split('(')[0].trim();
    const cacheKey = `${cleanPrimary.toLowerCase()}::${yearRaw}`;
    const cached = imdbCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    let imdbId = '';
    let imdbRating: number | null = null;
    const tmdbKey = process.env.TMDB_API_KEY?.trim();
    const omdbKey = process.env.OMDB_API_KEY?.trim();

    if (tmdbKey && tmdbKey !== 'OPTIONAL_TMDB_API_KEY') {
      try {
        const yearParam = /^\d{4}$/.test(yearRaw) ? `&year=${yearRaw}` : '';
        let searchResp = await fetch(
          `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPrimary)}${yearParam}&include_adult=false`,
          { signal: AbortSignal.timeout(4500) },
        );
        let sData = searchResp.ok
          ? ((await searchResp.json()) as { results?: Array<{ id: number; vote_average?: number }> })
          : null;
        if ((!sData?.results || sData.results.length === 0) && yearParam) {
          searchResp = await fetch(
            `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPrimary)}&include_adult=false`,
            { signal: AbortSignal.timeout(4500) },
          );
          if (searchResp.ok) {
            sData = (await searchResp.json()) as { results?: Array<{ id: number; vote_average?: number }> };
          }
        }
        const hit = sData?.results?.[0];
        if (hit) {
          if (typeof hit.vote_average === 'number' && hit.vote_average > 0) {
            imdbRating = Math.round(hit.vote_average * 10) / 10;
          }
          const detResp = await fetch(
            `https://api.themoviedb.org/3/movie/${hit.id}/external_ids?api_key=${encodeURIComponent(tmdbKey)}`,
            { signal: AbortSignal.timeout(4000) },
          );
          if (detResp.ok) {
            const ext = (await detResp.json()) as { imdb_id?: string | null };
            if (ext.imdb_id) imdbId = ext.imdb_id;
          }
        }
      } catch {
        // Fall through to public IMDb suggestion endpoint
      }
    }

    if (!imdbId) {
      try {
        const suggResp = await fetch(
          `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(cleanPrimary)}.json`,
          { signal: AbortSignal.timeout(4500) },
        );
        if (suggResp.ok) {
          const suggData = (await suggResp.json()) as {
            d?: Array<{ id?: string; l?: string; y?: number; qid?: string }>;
          };
          const targetYear = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;
          const candidates = (suggData.d ?? []).filter((d) => d.id?.startsWith('tt'));
          const movieCandidates = candidates.filter((d) => !d.qid || d.qid === 'movie' || d.qid === 'tvMovie');
          const pool = movieCandidates.length > 0 ? movieCandidates : candidates;
          const exactYear =
            targetYear !== null ? pool.find((d) => typeof d.y === 'number' && Math.abs(d.y - targetYear) <= 1) : null;
          const best = exactYear ?? pool[0];
          if (best?.id) imdbId = best.id;
        }
      } catch {
        // Keep empty imdbId
      }
    }

    if (omdbKey && omdbKey !== 'OPTIONAL_OMDB_API_KEY') {
      try {
        const omdbQuery = imdbId
          ? `i=${encodeURIComponent(imdbId)}`
          : `t=${encodeURIComponent(cleanPrimary)}${/^\d{4}$/.test(yearRaw) ? `&y=${yearRaw}` : ''}`;
        const omdbResp = await fetch(`https://www.omdbapi.com/?${omdbQuery}&apikey=${encodeURIComponent(omdbKey)}`, {
          signal: AbortSignal.timeout(4500),
        });
        if (omdbResp.ok) {
          const omdbData = (await omdbResp.json()) as { imdbID?: string; imdbRating?: string };
          if (!imdbId && omdbData.imdbID) imdbId = omdbData.imdbID;
          const parsedScore = Number(omdbData.imdbRating);
          if (Number.isFinite(parsedScore) && parsedScore > 0) {
            imdbRating = Math.round(parsedScore * 10) / 10;
          }
        }
      } catch {
        // Keep fallback rating
      }
    }

    const result = { imdbId, imdbRating };
    imdbCache.set(cacheKey, result);
    res.json(result);
  });

  // 2c. CORS-safe proxy exclusively for TMDB poster images used in 3D WebGL reel textures
  app.get('/api/poster-image', async (req, res) => {
    const rawUrl = String(req.query.url ?? '').trim();
    if (!/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+\/[a-zA-Z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(rawUrl)) {
      res.status(400).end();
      return;
    }
    try {
      const imgResp = await fetch(rawUrl, { signal: AbortSignal.timeout(6000) });
      if (!imgResp.ok) {
        res.status(404).end();
        return;
      }
      const contentType = imgResp.headers.get('content-type') || 'image/jpeg';
      const buf = Buffer.from(await imgResp.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  // 3. Screenshot Reader (Gemini Vision)
  app.post('/api/extract-movie', async (req, res) => {
    const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
    if (!imageBase64 || !mimeType) {
      res.status(400).json({ error: 'Envie uma imagem válida para leitura.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Leitor de prints com IA indisponível no momento (chave Gemini não configurada no ambiente). Use "Colar Lista" ou a busca rápida.',
      });
      return;
    }

    try {
      const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: `Analise este print (pode ser de TikTok, Instagram Reels, Letterboxd, WhatsApp ou lista de recomendações) e extraia TODOS os títulos de filmes visíveis ou citados na imagem.
Para cada filme encontrado, forneça:
- title: título oficial (e título em português entre parênteses se conhecido)
- year: ano de lançamento aproximado ou exato
- runtime: duração em minutos
- vibe: um de ["cozy", "thriller", "mind-bending", "tearjerker", "adrenaline"]
- company: melhores companhias dentre ["solo", "date", "friends"]
- providers: streaming provável no Brasil dentre ["Netflix", "Prime Video", "Max", "Disney+", "Apple TV+", "MUBI", "Paramount+", "Globoplay", "Rent"]
- why: frase curta em português explicando o apelo do filme.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                year: { type: Type.INTEGER },
                runtime: { type: Type.INTEGER },
                vibe: { type: Type.STRING },
                company: { type: Type.ARRAY, items: { type: Type.STRING } },
                providers: { type: Type.ARRAY, items: { type: Type.STRING } },
                why: { type: Type.STRING },
              },
              required: ['title', 'year', 'runtime', 'vibe', 'company', 'providers', 'why'],
            },
          },
        },
      });

      const items = JSON.parse((response.text ?? '[]').trim()) as Array<Record<string, unknown>>;
      const normalized = items.map((item, idx) => {
        const title = String(item.title ?? '').trim();
        const slug = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const vibeRaw = String(item.vibe ?? 'cozy');
        const vibe = VALID_VIBES.includes(vibeRaw as (typeof VALID_VIBES)[number])
          ? (vibeRaw as (typeof VALID_VIBES)[number])
          : 'cozy';
        const compArr = Array.isArray(item.company)
          ? item.company
              .map(String)
              .filter((c): c is (typeof VALID_COMPANIES)[number] =>
                VALID_COMPANIES.includes(c as (typeof VALID_COMPANIES)[number]),
              )
          : ['solo'];
        const providers =
          Array.isArray(item.providers) && item.providers.length > 0 ? item.providers.map(String) : ['Rent'];
        return {
          id: `${slug || 'print'}-${Date.now()}-${idx}`,
          title,
          year: Number(item.year) || 2022,
          runtime: Math.max(60, Math.min(240, Number(item.runtime) || 110)),
          vibe,
          company: compArr.length > 0 ? compArr : ['solo'],
          providers,
          why: String(item.why ?? 'Extraído do seu print de recomendação.'),
          poster: '',
        };
      });

      res.json({ items: normalized });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao processar a imagem.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Movie Gacha server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
