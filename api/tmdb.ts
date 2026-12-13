import type { IncomingMessage, ServerResponse } from 'node:http';

export const maxDuration = 30;

interface VercelRequest extends IncomingMessage {
  query?: Record<string, unknown>;
}

interface VercelResponse extends ServerResponse {
  status?: (statusCode: number) => VercelResponse;
  json?: (body: unknown) => void;
}

function sendJson(res: VercelResponse, statusCode: number, body: unknown): void {
  const statusFn = res.status;
  const jsonFn = res.json;
  if (typeof statusFn === 'function' && typeof jsonFn === 'function') {
    res.setHeader('Cache-Control', 'no-store');
    const targetRes = statusFn.call(res, statusCode);
    if (typeof targetRes.json === 'function') {
      targetRes.json(body);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function getQueryParam(req: VercelRequest, name: string): string {
  if (req.query && req.query[name] !== undefined) {
    const val = req.query[name];
    return Array.isArray(val) ? String(val[0] ?? '') : String(val ?? '');
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams.get(name) ?? '';
  } catch {
    return '';
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const tmdbKey = process.env.TMDB_API_KEY?.trim() || process.env.VITE_TMDB_API_KEY?.trim();
  if (!tmdbKey || tmdbKey === 'OPTIONAL_TMDB_API_KEY') {
    sendJson(res, 200, { poster: '', overview: '', imdbId: '', imdbRating: null });
    return;
  }

  const rawTitle = getQueryParam(req, 'title');
  const year = getQueryParam(req, 'year');
  if (!rawTitle) {
    sendJson(res, 400, { error: 'Informe o título do filme.' });
    return;
  }

  const cleanPrimary = rawTitle.split('(')[0].trim();

  try {
    const yearParam = /^\d{4}$/.test(year) ? `&year=${year}` : '';
    let results: Array<{ id: number; poster_path?: string; overview?: string; vote_average?: number }> = [];

    // Attempt search with year if provided
    if (yearParam) {
      const searchResp = await fetch(
        `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPrimary)}${yearParam}&include_adult=false`,
        { signal: AbortSignal.timeout(6000) },
      );
      if (searchResp.ok) {
        const sData = (await searchResp.json()) as { results?: typeof results };
        results = sData.results ?? [];
      }
    }

    // If 0 results or no poster found, retry without year
    if (results.length === 0 || !results.some((r) => r.poster_path)) {
      const fallbackResp = await fetch(
        `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(cleanPrimary)}&include_adult=false`,
        { signal: AbortSignal.timeout(6000) },
      );
      if (fallbackResp.ok) {
        const fData = (await fallbackResp.json()) as { results?: typeof results };
        const fallbackResults = fData.results ?? [];
        if (fallbackResults.length > 0) {
          results = fallbackResults;
        }
      }
    }

    // Pick first result that has a poster_path, or just the first result
    const hit = results.find((r) => Boolean(r.poster_path)) ?? results[0];
    if (!hit) {
      sendJson(res, 200, { poster: '', overview: '', imdbId: '', imdbRating: null });
      return;
    }

    const posterUrl = hit.poster_path ? `https://image.tmdb.org/t/p/w500${hit.poster_path}` : '';
    let overview = hit.overview ?? '';
    let imdbId = '';
    let imdbRating: number | null =
      typeof hit.vote_average === 'number' && hit.vote_average > 0
        ? Math.round(hit.vote_average * 10) / 10
        : null;

    // Fetch details in Portuguese (with English fallback) for overview & IMDb ID
    try {
      const detResp = await fetch(
        `https://api.themoviedb.org/3/movie/${hit.id}?api_key=${encodeURIComponent(tmdbKey)}&language=pt-BR&append_to_response=external_ids`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (detResp.ok) {
        const det = (await detResp.json()) as {
          overview?: string;
          external_ids?: { imdb_id?: string | null };
        };
        if (det.overview && det.overview.trim().length > 5) {
          overview = det.overview;
        }
        if (det.external_ids?.imdb_id) {
          imdbId = det.external_ids.imdb_id;
        }
      } else {
        // Fallback to English overview if pt-BR fails
        const detEn = await fetch(
          `https://api.themoviedb.org/3/movie/${hit.id}?api_key=${encodeURIComponent(tmdbKey)}&language=en-US&append_to_response=external_ids`,
          { signal: AbortSignal.timeout(4000) },
        );
        if (detEn.ok) {
          const dEn = (await detEn.json()) as {
            overview?: string;
            external_ids?: { imdb_id?: string | null };
          };
          if (dEn.overview) overview = dEn.overview;
          if (dEn.external_ids?.imdb_id) imdbId = dEn.external_ids.imdb_id;
        }
      }
    } catch {
      // Keep search result overview & rating
    }

    // Check OMDb if OMDB_API_KEY is available
    const omdbKey = process.env.OMDB_API_KEY?.trim() || process.env.VITE_OMDB_API_KEY?.trim();
    if (omdbKey && omdbKey !== 'OPTIONAL_OMDB_API_KEY') {
      try {
        const omdbQuery = imdbId
          ? `i=${encodeURIComponent(imdbId)}`
          : `t=${encodeURIComponent(cleanPrimary)}${/^\d{4}$/.test(year) ? `&y=${year}` : ''}`;
        const omdbResp = await fetch(`https://www.omdbapi.com/?${omdbQuery}&apikey=${encodeURIComponent(omdbKey)}`, {
          signal: AbortSignal.timeout(4500),
        });
        if (omdbResp.ok) {
          const omdbData = (await omdbResp.json()) as { imdbID?: string; imdbRating?: string; Plot?: string };
          if (!imdbId && omdbData.imdbID) imdbId = omdbData.imdbID;
          const parsedScore = Number(omdbData.imdbRating);
          if (Number.isFinite(parsedScore) && parsedScore > 0) {
            imdbRating = Math.round(parsedScore * 10) / 10;
          }
          if ((!overview || overview.length < 10) && omdbData.Plot && omdbData.Plot !== 'N/A') {
            overview = omdbData.Plot;
          }
        }
      } catch {
        // Keep TMDB fallback rating & overview
      }
    }

    sendJson(res, 200, {
      poster: posterUrl,
      overview,
      imdbId,
      imdbRating,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro';
    sendJson(res, 502, { error: message });
  }
}
