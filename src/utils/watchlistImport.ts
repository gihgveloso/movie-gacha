import type { Movie } from '../types/movie';
import { inferDefaultMovie } from './gachaLogic';

export interface PublicListCandidate {
  title: string;
  year?: number;
  slug?: string;
}

function parseClientHtmlFallback(
  html: string,
  url: string,
  page = 1,
): { items: PublicListCandidate[]; hasNextPage: boolean } {
  const results: PublicListCandidate[] = [];
  const seen = new Set<string>();
  const matches = html.matchAll(/<[^>]*\bdata-(?:film|item)-name="([^"]+)"[^>]*>/gi);
  for (const m of matches) {
    const tag = m[0];
    const raw = m[1].trim();
    const slugMatch = tag.match(/\bdata-(?:film|item)-slug="([^"]+)"/i);
    const yearAttrMatch = tag.match(/\bdata-film-release-year="(\d{4})"/i);
    const ym = raw.match(/^(.*?)\s*\((\d{4})\)$/);
    const title = (ym ? ym[1] : raw).trim();
    const year = ym ? Number(ym[2]) : yearAttrMatch ? Number(yearAttrMatch[1]) : undefined;
    const slug = slugMatch?.[1]?.trim().toLowerCase();
    const key = slug ? `slug:${slug}` : `${title.toLowerCase()}::${year ?? ''}`;
    if (title.length > 1 && !seen.has(key)) {
      seen.add(key);
      results.push({ title, year, slug });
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
  const nextPageRegex = new RegExp(`/page/${page + 1}/`, 'i');
  const hasNextPage =
    url.includes('letterboxd.com') &&
    (/<a\b[^>]*class="[^"]*\bnext\b[^"]*"[^>]*href="/i.test(html) ||
      /<link\b[^>]*rel="next"/i.test(html) ||
      nextPageRegex.test(html));
  return { items: results, hasNextPage };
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

  const normalizedBase = /^https?:\/\//i.test(raw)
    ? raw
    : `https://letterboxd.com/${raw.replace(/^@/, '').replace(/[^a-zA-Z0-9_-]/g, '')}/watchlist/`;

  const isLetterboxd = normalizedBase.toLowerCase().includes('letterboxd.com') && !/\.rss$/i.test(normalizedBase);
  const maxPages = isLetterboxd ? 100 : 1;

  const collected: PublicListCandidate[] = [];
  const seenKeys = new Set<string>();
  let activeBaseUrl = raw;
  let useProxyFallback = false;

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

  try {
    for (let page = 1; page <= maxPages; page++) {
      onProgress?.(`Buscando página ${page}${collected.length > 0 ? ` (${collected.length} filmes)` : ''}...`);

      let pageItems: PublicListCandidate[] = [];
      let hasNextPage = false;

      if (!useProxyFallback) {
        const resp = await fetch(`/api/import-list?url=${encodeURIComponent(activeBaseUrl)}&page=${page}`);
        const data = (await resp.json()) as {
          items?: PublicListCandidate[];
          hasNextPage?: boolean;
          sourceUrl?: string;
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
              'Esta lista está marcada como privada. Deixe pública no perfil ou copie os títulos e cole na aba "Colar Lista".',
          };
        }

        if (resp.ok && data.items && data.items.length > 0) {
          pageItems = data.items;
          hasNextPage = Boolean(data.hasNextPage);
          if (data.sourceUrl) {
            activeBaseUrl = data.sourceUrl.replace(/\/page\/\d+\/?$/i, '/');
          }
        } else if (page === 1) {
          try {
            const proxyResp = await fetch(
              `https://api.allorigins.win/get?url=${encodeURIComponent(normalizedBase)}`,
            );
            if (proxyResp.ok) {
              const proxyJson = (await proxyResp.json()) as { contents?: string };
              if (proxyJson.contents) {
                const parsed = parseClientHtmlFallback(proxyJson.contents, normalizedBase, page);
                if (parsed.items.length > 0) {
                  useProxyFallback = true;
                  pageItems = parsed.items;
                  hasNextPage = parsed.hasNextPage;
                }
              }
            }
          } catch {
            // Ignore CORS fallback error
          }

          if (pageItems.length === 0) {
            return {
              items: [],
              error:
                data.error ||
                data.warning ||
                'Não foi possível ler essa lista (pode estar privada ou bloqueada). Cole os nomes na opção de texto.',
            };
          }
        } else {
          break;
        }
      } else {
        const cleanBase = normalizedBase.replace(/\/page\/\d+\/?$/i, '').replace(/\/?$/, '/');
        const pageUrl = page > 1 ? `${cleanBase}page/${page}/` : cleanBase;
        const proxyResp = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(pageUrl)}`);
        if (!proxyResp.ok) break;
        const proxyJson = (await proxyResp.json()) as { contents?: string };
        if (!proxyJson.contents) break;
        const parsed = parseClientHtmlFallback(proxyJson.contents, pageUrl, page);
        pageItems = parsed.items;
        hasNextPage = parsed.hasNextPage;
      }

      if (pageItems.length === 0) break;
      const newlyAdded = addUniqueItems(pageItems);
      if (newlyAdded === 0 || !hasNextPage) break;

      await new Promise((resolve) => window.setTimeout(resolve, 240));
    }

    return { items: collected };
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
