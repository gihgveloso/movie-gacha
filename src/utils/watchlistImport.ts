import type { Movie } from '../types/movie';
import { inferDefaultMovie } from './gachaLogic';

export interface PublicListCandidate {
  title: string;
  year?: number;
  slug?: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/gi, (_, num) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .trim();
}

function splitTitleAndYear(rawText: string, explicitYear?: string | null): { title: string; year?: number } {
  const cleaned = decodeHtmlEntities(rawText).replace(/\s+/g, ' ').trim();
  const ym = cleaned.match(/^(.*?)\s*\((\d{4})\)$/);
  if (ym) {
    return { title: ym[1].trim(), year: Number(ym[2]) };
  }
  const parsedExplicit = explicitYear && /^\d{4}$/.test(explicitYear) ? Number(explicitYear) : undefined;
  return { title: cleaned, year: parsedExplicit };
}

function isCloudflareOrBotChallenge(html: string): boolean {
  return (
    /<title>\s*(?:Just a moment\.\.\.|Attention Required!\s*\|\s*Cloudflare)/i.test(html) ||
    /cf-browser-verification|Enable JavaScript and cookies to continue/i.test(html)
  );
}

function isPrivateLetterboxdHtml(html: string): boolean {
  return /This profile is private|This list is private|This user(?:'|&#39;|&rsquo;)s watchlist is private|watchlist is private/i.test(
    html,
  );
}

function isNotFoundLetterboxdHtml(html: string): boolean {
  return /Sorry,\s*we\s*can(?:’|'|&#8217;|&#39;)t\s*find\s*the\s*page\s*you(?:’|'|&#8217;|&#39;)ve\s*requested|<title>\s*404\b/i.test(
    html,
  );
}

function parseClientHtmlFallback(
  html: string,
  url: string,
  page = 1,
): { items: PublicListCandidate[]; hasNextPage: boolean; maxPageFound: number } {
  const results: PublicListCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (title: string, year?: number, slug?: string) => {
    const normalizedTitle = title.replace(/\s+/g, ' ').trim();
    if (!normalizedTitle || normalizedTitle.length < 2) return;
    const cleanSlug = slug?.trim().toLowerCase() || undefined;
    const key = cleanSlug ? `slug:${cleanSlug}` : `${normalizedTitle.toLowerCase()}::${year ?? ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({ title: normalizedTitle, year, slug: cleanSlug });
    }
  };

  // Safe DOMParser pass in browser (never executes scripts, parses .poster-container & data-* cleanly)
  if (typeof DOMParser !== 'undefined' && url.includes('letterboxd.com')) {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const containers = doc.querySelectorAll(
        '.poster-container, [data-film-slug], [data-item-slug], [data-film-name], [data-item-name]',
      );
      containers.forEach((el) => {
        const inner =
          el.querySelector('[data-film-name], [data-item-name], [data-film-slug], [data-item-slug]') ?? el;
        const rawName =
          inner.getAttribute('data-film-name') ??
          inner.getAttribute('data-item-name') ??
          el.getAttribute('data-film-name') ??
          el.getAttribute('data-item-name') ??
          el.querySelector('img')?.getAttribute('alt') ??
          '';
        const slug =
          inner.getAttribute('data-film-slug') ??
          inner.getAttribute('data-item-slug') ??
          el.getAttribute('data-film-slug') ??
          el.getAttribute('data-item-slug') ??
          undefined;
        const rawYear =
          inner.getAttribute('data-film-release-year') ??
          el.getAttribute('data-film-release-year');

        if (rawName) {
          const { title, year } = splitTitleAndYear(rawName, rawYear);
          pushCandidate(title, year, slug);
        } else if (slug) {
          const readable = slug
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
          const parsedYear = rawYear && /^\d{4}$/.test(rawYear) ? Number(rawYear) : undefined;
          pushCandidate(readable, parsedYear, slug);
        }
      });

      if (results.length === 0) {
        doc.querySelectorAll('.frame-title').forEach((el) => {
          const text = el.textContent?.trim() ?? '';
          if (text) {
            const { title, year } = splitTitleAndYear(text);
            pushCandidate(title, year);
          }
        });
      }
    } catch {
      // Fall through to regex parser below
    }
  }

  // Regex fallback for data-film-name / data-item-name & IMDb
  if (results.length === 0) {
    const matches = html.matchAll(/<[^>]*\bdata-(?:film|item)-name="([^"]+)"[^>]*>/gi);
    for (const m of matches) {
      const tag = m[0];
      const slugMatch = tag.match(/\bdata-(?:film|item)-slug="([^"]+)"/i);
      const yearAttrMatch = tag.match(/\bdata-film-release-year="(\d{4})"/i);
      const { title, year } = splitTitleAndYear(m[1], yearAttrMatch?.[1]);
      pushCandidate(title, year, slugMatch?.[1]);
    }
  }

  if (results.length === 0 && url.includes('letterboxd.com')) {
    const slugMatches = html.matchAll(/\bdata-(?:film|item)-slug="([a-z0-9-]+)"/gi);
    for (const m of slugMatches) {
      const readable = m[1]
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      pushCandidate(readable, undefined, m[1]);
    }
  }

  if (results.length === 0 && url.includes('imdb.com')) {
    const imdbMatches = html.matchAll(/class="ipc-title__text"[^>]*>(?:\d+\.\s*)?([^<]+)</gi);
    for (const m of imdbMatches) {
      pushCandidate(decodeHtmlEntities(m[1]));
    }
  }

  let maxPageFound = page;
  if (url.includes('letterboxd.com')) {
    const pageLinkMatches = html.matchAll(/href="[^"]*\/page\/(\d+)\/?"/gi);
    for (const m of pageLinkMatches) {
      const num = Number(m[1]);
      if (Number.isFinite(num) && num > maxPageFound && num <= 200) {
        maxPageFound = num;
      }
    }
  }

  const nextPageRegex = new RegExp(`/page/${page + 1}/`, 'i');
  const hasNextPage =
    url.includes('letterboxd.com') &&
    (maxPageFound > page ||
      /<a\b[^>]*class="[^"]*\bnext\b[^"]*"[^>]*href="/i.test(html) ||
      /<link\b[^>]*rel="next"/i.test(html) ||
      nextPageRegex.test(html));

  return { items: results, hasNextPage, maxPageFound };
}

type CorsProxyKind = 'allorigins' | 'corsproxy';

async function fetchHtmlViaCorsProxy(
  targetUrl: string,
  proxy: CorsProxyKind,
): Promise<{ html: string; httpStatus?: number; ok: boolean }> {
  if (proxy === 'allorigins') {
    const resp = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`, {
      signal: AbortSignal.timeout(14000),
    });
    if (!resp.ok) return { html: '', httpStatus: resp.status, ok: false };
    const json = (await resp.json()) as {
      contents?: string;
      status?: { http_code?: number };
    };
    const httpCode = json.status?.http_code;
    const html = json.contents ?? '';
    if (httpCode && httpCode >= 400) {
      return { html, httpStatus: httpCode, ok: false };
    }
    return { html, httpStatus: httpCode ?? 200, ok: Boolean(html) };
  }

  const resp = await fetch(`https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`, {
    signal: AbortSignal.timeout(14000),
  });
  const html = await resp.text();
  return { html, httpStatus: resp.status, ok: resp.ok && Boolean(html) };
}

async function fetchHtmlWithCorsFallbacks(
  targetUrl: string,
  preferredProxy?: CorsProxyKind,
): Promise<{
  html: string;
  httpStatus?: number;
  ok: boolean;
  usedProxy?: CorsProxyKind;
}> {
  const order: CorsProxyKind[] =
    preferredProxy === 'corsproxy' ? ['corsproxy', 'allorigins'] : ['allorigins', 'corsproxy'];

  let lastResult: { html: string; httpStatus?: number; ok: boolean } = { html: '', ok: false };

  for (const proxy of order) {
    try {
      const res = await fetchHtmlViaCorsProxy(targetUrl, proxy);
      if (isPrivateLetterboxdHtml(res.html) || isNotFoundLetterboxdHtml(res.html)) {
        return { ...res, usedProxy: proxy };
      }
      if (res.ok && !isCloudflareOrBotChallenge(res.html)) {
        return { ...res, usedProxy: proxy };
      }
      lastResult = res;
    } catch {
      // Try next CORS proxy
    }
  }

  return lastResult;
}

function buildLetterboxdFallbackError(
  username: string | undefined,
  httpStatus?: number,
  html = '',
): { error: string; privateList?: boolean } {
  if (isPrivateLetterboxdHtml(html) || httpStatus === 403 || httpStatus === 401) {
    return {
      privateList: true,
      error: username
        ? `A watchlist ou perfil de "@${username}" está privado no Letterboxd. Deixe público nas configurações do Letterboxd ou use "Colar Lista".`
        : 'Esta watchlist está configurada como privada no Letterboxd. Deixe pública ou use "Colar Lista".',
    };
  }
  if (isNotFoundLetterboxdHtml(html) || httpStatus === 404) {
    return {
      error: username
        ? `Usuário "@${username}" não encontrado ou watchlist privada no Letterboxd. Verifique se o @usuário está correto e público.`
        : 'Lista ou perfil não encontrado no Letterboxd. Verifique se o link está correto e público.',
    };
  }
  return {
    error:
      'Não foi possível acessar essa lista do Letterboxd (pode estar privada, inexistente ou bloqueada temporariamente). Tente novamente ou cole os títulos na aba "Colar Lista".',
  };
}

export async function fetchAllPublicListMovies(
  rawInput: string,
  onProgress?: (label: string) => void,
): Promise<{
  items: PublicListCandidate[];
  error?: string;
  privateList?: boolean;
}> {
  const raw = rawInput.trim();
  if (!raw) return { items: [] };

  const isUrl = /^https?:\/\//i.test(raw);
  const extractedUsername = !isUrl
    ? raw.replace(/^@/, '').replace(/[^a-zA-Z0-9_-]/g, '')
    : raw.match(/letterboxd\.com\/([a-zA-Z0-9_-]+)\//i)?.[1];

  const normalizedBase = isUrl
    ? raw
    : `https://letterboxd.com/${extractedUsername}/watchlist/`;

  const isLetterboxd = normalizedBase.toLowerCase().includes('letterboxd.com') && !/\.rss$/i.test(normalizedBase);

  const collected: PublicListCandidate[] = [];
  const seenKeys = new Set<string>();
  const addUniqueItems = (items: PublicListCandidate[]): number => {
    let added = 0;
    for (const item of items) {
      const key = item.slug
        ? `slug:${item.slug.toLowerCase()}`
        : `${item.title.toLowerCase()}::${item.year ?? ''}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        collected.push(item);
        added += 1;
      }
    }
    return added;
  };

  // Primary path for Letterboxd: /api/letterboxd (Vercel Serverless Function + local Express route)
  if (isLetterboxd) {
    onProgress?.('Conectando ao Letterboxd...');

    let shouldTryClientCorsFallback = false;
    try {
      const isStandardWatchlist =
        !isUrl ||
        /letterboxd\.com\/[a-zA-Z0-9_-]+\/watchlist\/?$/i.test(normalizedBase);

      const endpoint =
        isStandardWatchlist && extractedUsername
          ? `/api/letterboxd?username=${encodeURIComponent(extractedUsername)}`
          : `/api/letterboxd?url=${encodeURIComponent(normalizedBase)}`;

      const resp = await fetch(endpoint);
      const contentType = resp.headers.get('content-type') ?? '';
      interface LetterboxdApiResponse {
        items?: PublicListCandidate[];
        error?: string;
        privateList?: boolean;
        notFound?: boolean;
        rateLimited?: boolean;
      }
      let data: LetterboxdApiResponse | null = null;

      if (contentType.includes('application/json')) {
        data = (await resp.json()) as LetterboxdApiResponse;
      }

      if (data?.privateList && !data.rateLimited) {
        return {
          items: [],
          privateList: true,
          error:
            data.error ||
            'Esta watchlist está marcada como privada no Letterboxd. Deixe pública no perfil ou cole os títulos manualmente.',
        };
      }

      if (data?.notFound) {
        return {
          items: [],
          error:
            data.error ||
            'Perfil ou watchlist não encontrado no Letterboxd. Confira se o @usuário está correto e público.',
        };
      }

      if (resp.ok && data && Array.isArray(data.items)) {
        if (data.items.length > 0) {
          addUniqueItems(data.items);
          return { items: collected };
        }
        return {
          items: [],
          error: extractedUsername
            ? `A watchlist pública de "@${extractedUsername}" está vazia no Letterboxd.`
            : 'Nenhum filme encontrado nessa lista do Letterboxd.',
        };
      }

      // Trigger CORS fallback on 403/429/500/502/504/404-SPA-HTML or network error
      if (
        !resp.ok ||
        !data ||
        data.rateLimited ||
        resp.status === 403 ||
        resp.status === 429 ||
        resp.status >= 500
      ) {
        shouldTryClientCorsFallback = true;
      }
    } catch {
      shouldTryClientCorsFallback = true;
    }

    if (shouldTryClientCorsFallback) {
      onProgress?.('Sincronizando watchlist via rota alternativa...');
      const cleanBase = normalizedBase.replace(/\/page\/\d+\/?$/i, '').replace(/\/?$/, '/');

      const firstPage = await fetchHtmlWithCorsFallbacks(cleanBase);
      if (isPrivateLetterboxdHtml(firstPage.html)) {
        return {
          items: [],
          privateList: true,
          error: extractedUsername
            ? `A watchlist de "@${extractedUsername}" está privada no Letterboxd. Deixe pública no perfil ou use "Colar Lista".`
            : 'Esta watchlist está privada no Letterboxd. Deixe pública ou use "Colar Lista".',
        };
      }

      if (!firstPage.ok || isCloudflareOrBotChallenge(firstPage.html)) {
        const errInfo = buildLetterboxdFallbackError(
          extractedUsername,
          firstPage.httpStatus,
          firstPage.html,
        );
        return { items: [], ...errInfo };
      }

      const parsedFirst = parseClientHtmlFallback(firstPage.html, cleanBase, 1);
      if (parsedFirst.items.length === 0) {
        const errInfo = buildLetterboxdFallbackError(
          extractedUsername,
          firstPage.httpStatus,
          firstPage.html,
        );
        return { items: [], ...errInfo };
      }

      addUniqueItems(parsedFirst.items);
      const preferredProxy = firstPage.usedProxy;
      let totalPages = Math.min(80, Math.max(parsedFirst.maxPageFound, parsedFirst.hasNextPage ? 2 : 1));

      if (totalPages > 1) {
        const BATCH_SIZE = 3;
        let cursor = 2;
        while (cursor <= totalPages) {
          const batchEnd = Math.min(totalPages, cursor + BATCH_SIZE - 1);
          onProgress?.(
            `Buscando páginas ${cursor}${batchEnd > cursor ? `–${batchEnd}` : ''} (${collected.length} filmes)...`,
          );

          const batchPages: number[] = [];
          for (let p = cursor; p <= batchEnd; p++) {
            batchPages.push(p);
          }

          const batchResults = await Promise.all(
            batchPages.map(async (p) => {
              const pageUrl = `${cleanBase}page/${p}/`;
              const res = await fetchHtmlWithCorsFallbacks(pageUrl, preferredProxy);
              if (!res.ok || isCloudflareOrBotChallenge(res.html)) {
                return { page: p, items: [] as PublicListCandidate[], hasNextPage: false, maxPageFound: p };
              }
              const parsed = parseClientHtmlFallback(res.html, pageUrl, p);
              return { page: p, ...parsed };
            }),
          );

          let discoveredHigherPage = totalPages;
          let stopEarly = false;
          for (const resPage of batchResults) {
            if (resPage.items.length === 0) {
              stopEarly = true;
            } else {
              const added = addUniqueItems(resPage.items);
              if (added === 0) stopEarly = true;
            }
            if (resPage.maxPageFound > discoveredHigherPage) {
              discoveredHigherPage = Math.min(80, resPage.maxPageFound);
            } else if (resPage.hasNextPage && resPage.page === discoveredHigherPage && discoveredHigherPage < 80) {
              discoveredHigherPage += 1;
            }
          }

          totalPages = discoveredHigherPage;
          cursor += batchPages.length;
          if (stopEarly) break;
        }
      }

      return { items: collected };
    }
  }

  // Non-Letterboxd public lists (e.g., IMDb or Letterboxd .rss)
  try {
    onProgress?.('Buscando lista pública...');
    const resp = await fetch(`/api/import-list?url=${encodeURIComponent(normalizedBase)}&page=1`);
    const contentType = resp.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json()) as {
        items?: PublicListCandidate[];
        error?: string;
        warning?: string;
        privateList?: boolean;
      };
      if (data.privateList) {
        return {
          items: [],
          privateList: true,
          error:
            data.error ||
            'Esta lista está marcada como privada. Deixe pública ou copie os títulos na aba "Colar Lista".',
        };
      }
      if (resp.ok && data.items && data.items.length > 0) {
        addUniqueItems(data.items);
        return { items: collected };
      }
    }

    const proxied = await fetchHtmlWithCorsFallbacks(normalizedBase);
    if (proxied.ok) {
      const parsed = parseClientHtmlFallback(proxied.html, normalizedBase, 1);
      if (parsed.items.length > 0) {
        addUniqueItems(parsed.items);
        return { items: collected };
      }
    }

    return {
      items: [],
      error: 'Não foi possível ler essa lista (pode estar privada ou bloqueada). Cole os nomes na opção de texto.',
    };
  } catch {
    if (collected.length > 0) return { items: collected };
    return {
      items: [],
      error: 'Erro de conexão ao buscar a lista. Tente novamente ou cole os títulos diretamente.',
    };
  }
}

export function candidatesToMovies(
  candidates: PublicListCandidate[],
  source: 'letterboxd' | 'paste',
): Movie[] {
  return candidates.map((c) => inferDefaultMovie(c.title, c.year, source));
}

export async function extractMoviesFromImageFile(file: File): Promise<{
  items: Movie[];
  error?: string;
}> {
  try {
    const dataUrl: string = await new Promise((resolve, reject) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const MAX_WIDTH = 1200;
        let w = img.width;
        let h = img.height;
        if (w > MAX_WIDTH) {
          h = Math.round((h * MAX_WIDTH) / w);
          w = MAX_WIDTH;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Falha ao ler arquivo de imagem'));
      };
      img.src = objectUrl;
    });

    const resp = await fetch('/api/extract-movie', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: dataUrl,
        mimeType: 'image/jpeg',
      }),
    });

    const data = (await resp.json()) as { items?: Movie[]; error?: string };
    if (!resp.ok) {
      return { items: [], error: data.error || 'Não foi possível extrair filmes dessa imagem.' };
    }
    if (!data.items || data.items.length === 0) {
      return {
        items: [],
        error: 'Nenhum título de filme identificado nesse print. Tente outro recorte ou cole os nomes.',
      };
    }
    return {
      items: data.items.map((m) => ({ ...m, source: 'screenshot', addedAt: Date.now() })),
    };
  } catch {
    return { items: [], error: 'Erro ao enviar a imagem para análise.' };
  }
}
