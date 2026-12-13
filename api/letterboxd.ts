import type { IncomingMessage, ServerResponse } from 'node:http';

export const maxDuration = 60;

export interface LetterboxdFilmItem {
  title: string;
  year?: number;
  slug?: string;
}

interface VercelRequest extends IncomingMessage {
  query?: Record<string, unknown>;
}

interface VercelResponse extends ServerResponse {
  status?: (statusCode: number) => VercelResponse;
  json?: (body: unknown) => void;
}

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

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
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .trim();
}

function isCloudflareOrBotChallenge(html: string, status: number): boolean {
  if (status === 429) return true;
  if (
    /<title>\s*(?:Just a moment\.\.\.|Attention Required!\s*\|\s*Cloudflare)/i.test(html) ||
    /cf-browser-verification|Enable JavaScript and cookies to continue/i.test(html)
  ) {
    return true;
  }
  if ((status === 403 || status === 503) && !/letterboxd/i.test(html)) {
    return true;
  }
  return false;
}

function isPrivateHtml(html: string): boolean {
  return /This profile is private|This list is private|This user(?:'|&#39;|&rsquo;)s watchlist is private|watchlist is private/i.test(
    html,
  );
}

function parseLetterboxdPage(
  html: string,
  page: number,
): {
  items: LetterboxdFilmItem[];
  hasNextPage: boolean;
  maxPageFound: number;
} {
  const results: LetterboxdFilmItem[] = [];
  const seen = new Set<string>();

  const pushItem = (rawTitle: string, rawYear?: number, rawSlug?: string) => {
    const title = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim();
    if (!title || title.length < 2) return;
    const slug = rawSlug?.trim().toLowerCase() || undefined;
    const key = slug ? `slug:${slug}` : `${title.toLowerCase()}::${rawYear ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ title, year: rawYear, slug });
  };

  // 1. Tag-level attributes: data-film-name / data-item-name with slug and optional release year
  const posterTagMatches = html.matchAll(/<[^>]*\bdata-(?:film|item)-name="([^"]+)"[^>]*>/gi);
  for (const m of posterTagMatches) {
    const tag = m[0];
    const rawName = m[1];
    const slugMatch = tag.match(/\bdata-(?:film|item)-slug="([^"]+)"/i);
    const yearAttrMatch = tag.match(/\bdata-film-release-year="(\d{4})"/i);
    const yearMatch = rawName.match(/^(.*?)\s*\((\d{4})\)$/);
    const slug = slugMatch?.[1];
    if (yearMatch) {
      pushItem(yearMatch[1], Number(yearMatch[2]), slug);
    } else {
      pushItem(rawName, yearAttrMatch ? Number(yearAttrMatch[1]) : undefined, slug);
    }
  }

  // 2. .poster-container blocks (catches React/LazyPoster or nested img[alt] paired with data-film-slug)
  const containerMatches = html.matchAll(
    /<li\b[^>]*class="[^"]*\bposter-container\b[^"]*"[^>]*>[\s\S]*?<\/li>/gi,
  );
  for (const m of containerMatches) {
    const block = m[0];
    const slugMatch = block.match(/\bdata-(?:film|item)-slug="([^"]+)"/i);
    const nameMatch = block.match(/\bdata-(?:film|item)-name="([^"]+)"/i);
    const altMatch = block.match(/<img\b[^>]*\balt="([^"]+)"/i);
    const yearAttrMatch = block.match(/\bdata-film-release-year="(\d{4})"/i);
    const rawTitle = nameMatch?.[1] ?? altMatch?.[1];
    const slug = slugMatch?.[1];
    if (rawTitle) {
      const ym = rawTitle.match(/^(.*?)\s*\((\d{4})\)$/);
      if (ym) {
        pushItem(ym[1], Number(ym[2]), slug);
      } else {
        pushItem(rawTitle, yearAttrMatch ? Number(yearAttrMatch[1]) : undefined, slug);
      }
    } else if (slug) {
      const readable = slug
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      pushItem(readable, yearAttrMatch ? Number(yearAttrMatch[1]) : undefined, slug);
    }
  }

  // 3. Fallback: .frame-title or img.image alt
  if (results.length === 0) {
    const frameTitleMatches = html.matchAll(/class="[^"]*\bframe-title\b[^"]*"[^>]*>([^<]+)</gi);
    for (const m of frameTitleMatches) {
      const text = m[1];
      const ym = text.match(/^(.*?)\s*\((\d{4})\)$/);
      if (ym) pushItem(ym[1], Number(ym[2]));
      else pushItem(text);
    }
  }

  if (results.length === 0) {
    const slugMatches = html.matchAll(/\bdata-(?:film|item)-slug="([a-z0-9-]+)"/gi);
    for (const m of slugMatches) {
      const readable = m[1]
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      pushItem(readable, undefined, m[1]);
    }
  }

  let maxPageFound = page;
  const pageLinkMatches = html.matchAll(/href="[^"]*\/page\/(\d+)\/?"/gi);
  for (const m of pageLinkMatches) {
    const num = Number(m[1]);
    if (Number.isFinite(num) && num > maxPageFound && num <= 200) {
      maxPageFound = num;
    }
  }

  const nextPageRegex = new RegExp(`/page/${page + 1}/`, 'i');
  const hasNextPage =
    maxPageFound > page ||
    /<a\b[^>]*class="[^"]*\bnext\b[^"]*"[^>]*href="/i.test(html) ||
    /<link\b[^>]*rel="next"/i.test(html) ||
    nextPageRegex.test(html);

  return { items: results, hasNextPage, maxPageFound };
}

function resolveTarget(rawUsername: string, rawUrl: string): {
  baseUrl: string;
  username?: string;
  error?: string;
} {
  if (rawUrl) {
    const trimmed = rawUrl.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        const host = parsed.hostname.toLowerCase();
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          return { baseUrl: '', error: 'URL inválida.' };
        }
        if (host !== 'letterboxd.com' && host !== 'www.letterboxd.com') {
          return { baseUrl: '', error: 'Apenas URLs públicas do letterboxd.com são permitidas.' };
        }
        const cleanPath = parsed.pathname.replace(/\/page\/\d+\/?$/i, '').replace(/\/?$/, '/');
        const userMatch = cleanPath.match(/^\/([a-zA-Z0-9_-]+)\//);
        return {
          baseUrl: `https://letterboxd.com${cleanPath}`,
          username: userMatch?.[1],
        };
      } catch {
        return { baseUrl: '', error: 'URL do Letterboxd inválida.' };
      }
    }
    rawUsername = trimmed;
  }

  const cleanUser = rawUsername.trim().replace(/^@/, '');
  if (!cleanUser || !/^[a-zA-Z0-9_-]{1,64}$/.test(cleanUser)) {
    return {
      baseUrl: '',
      error: 'Nome de usuário do Letterboxd inválido. Use apenas letras, números, "_" ou "-".',
    };
  }

  return {
    baseUrl: `https://letterboxd.com/${cleanUser}/watchlist/`,
    username: cleanUser,
  };
}

async function fetchLetterboxdPage(pageUrl: string): Promise<{
  status: number;
  ok: boolean;
  url: string;
  html: string;
}> {
  const response = await fetch(pageUrl, {
    headers: BROWSER_HEADERS,
    redirect: 'follow',
    signal: AbortSignal.timeout(12000),
  });
  const html = await response.text();
  return {
    status: response.status,
    ok: response.ok,
    url: response.url || pageUrl,
    html,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Método não permitido.' });
    return;
  }

  const rawUsername = getQueryParam(req, 'username');
  const rawUrl = getQueryParam(req, 'url');

  if (!rawUsername.trim() && !rawUrl.trim()) {
    sendJson(res, 400, { error: 'Informe um @usuário do Letterboxd ou uma URL pública.' });
    return;
  }

  const target = resolveTarget(rawUsername, rawUrl);
  if (target.error || !target.baseUrl) {
    sendJson(res, 400, { error: target.error || 'Parâmetros inválidos.' });
    return;
  }

  try {
    const first = await fetchLetterboxdPage(target.baseUrl);

    if (isCloudflareOrBotChallenge(first.html, first.status)) {
      sendJson(res, 429, {
        rateLimited: true,
        error: 'O Letterboxd bloqueou temporariamente a requisição do servidor. Tentando alternativa...',
      });
      return;
    }

    if (first.url.includes('/sign-in') || isPrivateHtml(first.html)) {
      sendJson(res, 403, {
        privateList: true,
        error: target.username
          ? `A watchlist de "@${target.username}" está privada no Letterboxd. Deixe o perfil/watchlist público ou use "Colar Lista".`
          : 'Esta watchlist ou lista está marcada como privada no Letterboxd.',
      });
      return;
    }

    if (first.status === 403 || first.status === 401 || first.status === 404) {
      if (first.status === 404 && target.username) {
        try {
          const rssCheck = await fetchLetterboxdPage(`https://letterboxd.com/${target.username}/rss/`);
          if (rssCheck.ok) {
            sendJson(res, 403, {
              privateList: true,
              error: `O perfil "@${target.username}" existe, mas sua watchlist está marcada como privada no Letterboxd. Deixe a watchlist pública nas configurações do Letterboxd ou use "Colar Lista".`,
            });
            return;
          }
        } catch {
          // Fall through to clear 404 message below
        }

        sendJson(res, 404, {
          notFound: true,
          error: `Perfil "@${target.username}" não encontrado ou com perfil/watchlist privado no Letterboxd. Confira se o @usuário está correto e público.`,
        });
        return;
      }

      if (first.status === 403 || first.status === 401) {
        const looksLikeLetterboxd = /letterboxd/i.test(first.html);
        if (!looksLikeLetterboxd) {
          sendJson(res, 429, {
            rateLimited: true,
            error: 'O Letterboxd bloqueou a requisição do servidor. Tentando via proxy alternativo...',
          });
          return;
        }
        sendJson(res, 403, {
          privateList: true,
          error: target.username
            ? `A watchlist de "@${target.username}" está privada no Letterboxd. Deixe pública nas configurações do Letterboxd ou use "Colar Lista".`
            : 'Esta lista está marcada como privada no Letterboxd. Deixe pública ou use "Colar Lista".',
        });
        return;
      }

      sendJson(res, 404, {
        notFound: true,
        error: 'Lista não encontrada ou privada no Letterboxd. Confira se o link está correto e público.',
      });
      return;
    }

    if (!first.ok) {
      sendJson(res, first.status >= 500 ? 502 : first.status, {
        rateLimited: first.status >= 500,
        error: `Não foi possível acessar o Letterboxd (HTTP ${first.status}).`,
      });
      return;
    }

    const canonicalBase = (first.url || target.baseUrl).replace(/\/page\/\d+\/?$/i, '').replace(/\/?$/, '/');
    const page1 = parseLetterboxdPage(first.html, 1);

    const collected: LetterboxdFilmItem[] = [];
    const seen = new Set<string>();
    const addItems = (items: LetterboxdFilmItem[]) => {
      for (const item of items) {
        const key = item.slug ? `slug:${item.slug}` : `${item.title.toLowerCase()}::${item.year ?? ''}`;
        if (!seen.has(key)) {
          seen.add(key);
          collected.push(item);
        }
      }
    };

    addItems(page1.items);

    let pagesFetched = 1;
    let totalPages = Math.min(80, Math.max(page1.maxPageFound, page1.hasNextPage ? 2 : 1));

    // Fetch known pages concurrently in batches of 3
    if (totalPages > 1) {
      const BATCH_SIZE = 3;
      let cursor = 2;
      while (cursor <= totalPages) {
        const batchPages: number[] = [];
        for (let i = 0; i < BATCH_SIZE && cursor + i <= totalPages; i++) {
          batchPages.push(cursor + i);
        }

        const batchResults = await Promise.all(
          batchPages.map(async (p) => {
            try {
              const resp = await fetchLetterboxdPage(`${canonicalBase}page/${p}/`);
              if (!resp.ok || isCloudflareOrBotChallenge(resp.html, resp.status)) {
                return { page: p, items: [] as LetterboxdFilmItem[], hasNextPage: false, maxPageFound: p };
              }
              const parsed = parseLetterboxdPage(resp.html, p);
              return { page: p, ...parsed };
            } catch {
              return { page: p, items: [] as LetterboxdFilmItem[], hasNextPage: false, maxPageFound: p };
            }
          }),
        );

        let discoveredHigherPage = totalPages;
        let stopEarly = false;
        for (const resPage of batchResults) {
          pagesFetched += 1;
          if (resPage.items.length === 0) {
            stopEarly = true;
          } else {
            addItems(resPage.items);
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

    sendJson(res, 200, {
      username: target.username,
      items: collected,
      totalPages,
      pagesFetched,
      sourceUrl: canonicalBase,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro de rede';
    sendJson(res, 500, {
      rateLimited: true,
      error: `Falha ao conectar com o Letterboxd (${message}).`,
    });
  }
}
