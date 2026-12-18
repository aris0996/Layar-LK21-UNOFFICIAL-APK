import axios, { AxiosResponse } from 'axios';
import { NextFunction as Next, Request, Response } from 'express';
import { scrapeMovies } from '@/scrapers/movie';
import { scrapeSeries } from '@/scrapers/series';
import { scrapeSearchedMoviesOrSeries } from '@/scrapers/search';
import { IMovies, ISeries } from '@/types';

type TController = (req: Request, res: Response, next?: Next) => Promise<void>;
type SearchItem = IMovies | ISeries;

const INDEX_TTL = 10 * 60 * 1000;
const indexPages = Math.max(1, Number(process.env.SEARCH_INDEX_PAGES) || 24);
const cachedIndexes = new Map<string, { items: SearchItem[]; cachedAt: number }>();
const indexPromises = new Map<string, Promise<SearchItem[]>>();

const normalize = (value: string): string =>
    value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

const score = (title: string, query: string): number => {
    const normalizedTitle = normalize(title);
    const normalizedQuery = normalize(query);
    if (!normalizedTitle || !normalizedQuery) return -1;
    if (normalizedTitle === normalizedQuery) return 0;
    if (normalizedTitle.startsWith(normalizedQuery)) return 1;
    if (normalizedTitle.includes(normalizedQuery)) return 2;
    const tokens = normalizedQuery.split(' ').filter(Boolean);
    return tokens.length && tokens.every((token) => normalizedTitle.includes(token)) ? 3 : -1;
};

// Source search pages render their cards in the browser, so scraping the initial
// HTML can return an empty list. The client-side catalog API is advertised on
// the page body as data-search_url.
const fetchRenderedSearch = async (
    sourceUrl: string,
    query: string,
    page: number,
    kind: 'movie' | 'series'
): Promise<SearchItem[]> => {
    const pageResponse = await axios.get(`${sourceUrl}/search?s=${encodeURIComponent(query)}`, {
        timeout: 12000,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' },
    });
    const html = String(pageResponse.data || '');
    const searchBase = html.match(/data-search_url=["']([^"']+)["']/i)?.[1];
    if (!searchBase) return [];

    const apiUrl = new URL('search.php', searchBase);
    apiUrl.searchParams.set('s', query);
    apiUrl.searchParams.set('page', String(page));
    const jsonResponse = await axios.get(apiUrl.href, {
        timeout: 12000,
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
            Referer: `${sourceUrl}/search?s=${encodeURIComponent(query)}`,
            Accept: 'application/json, text/plain, */*',
        },
    });
    const payload = jsonResponse.data?.data || jsonResponse.data?.items || [];
    if (!Array.isArray(payload)) return [];
    return payload.map((entry: any) => {
        const id = String(entry.slug || entry.id || entry.url || '').split('/').filter(Boolean).pop() || '';
        const explicitSeries =
            entry.type === 'series' ||
            Boolean(entry.episode || entry.season || entry.is_series) ||
            /\bseries\b|\bseason\b/i.test(String(entry.title || entry.name || ''));
        const type = explicitSeries ? 'series' : 'movie';
        const rawPoster = entry.poster ? new URL(entry.poster, 'https://poster.assetsy.de/wp-content/uploads/').href : entry.posterImg || entry.image || '';
        return {
            _id: id,
            title: String(entry.title || entry.name || '').replace(/\s*-\s*Series\s*$/i, '').trim(),
            type,
            posterImg: rawPoster,
            url: `${sourceUrl}/${encodeURIComponent(id)}`,
            genres: Array.isArray(entry.genres) ? entry.genres : [],
            directors: [],
            casts: [],
            ...(entry.year ? { releaseDate: String(entry.year) } : {}),
            ...(entry.rating ? { rating: entry.rating } : {}),
            ...(entry.episode ? { episode: entry.episode } : {}),
        } as SearchItem;
    }).filter((item: SearchItem) => item._id && item.title);
};

const getCatalogIndex = async (req: Request, wantedType: string): Promise<SearchItem[]> => {
    const cacheKey = wantedType || 'all';
    const cached = cachedIndexes.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < INDEX_TTL) return cached.items;
    const existingPromise = indexPromises.get(cacheKey);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
        const pages = Array.from({ length: indexPages }, (_, index) => index + 1);
        const responses = await Promise.all(
            pages.flatMap((page) => [
                ...(!wantedType || wantedType === 'movie' ? [
                axios
                    .get(`${process.env.LK21_URL}/latest${page > 1 ? `/page/${page}` : ''}`, { timeout: 15000 })
                    .then((response: AxiosResponse) => scrapeMovies(req, response))
                    .catch(() => [] as IMovies[]),
                ] : []),
                ...(!wantedType || wantedType === 'series' ? [
                axios
                    .get(`${process.env.ND_URL}/latest-series${page > 1 ? `/page/${page}` : ''}`, { timeout: 15000 })
                    .then((response: AxiosResponse) => scrapeSeries(req, response))
                    .catch(() => [] as ISeries[]),
                ] : []),
            ])
        );

        const unique = new Map<string, SearchItem>();
        responses.flat().forEach((item) => {
            if (item?._id && item?.title) unique.set(`${item.type}:${item._id}`, item);
        });
        const items = [...unique.values()];
        cachedIndexes.set(cacheKey, { items, cachedAt: Date.now() });
        return items;
    })();

    indexPromises.set(cacheKey, promise);
    try {
        return await promise;
    } finally {
        indexPromises.delete(cacheKey);
    }
};

export const searchedMoviesOrSeries: TController = async (req, res) => {
    const query = String(req.query.q || req.query.s || req.params.title || '').trim();
    if (!query) {
        res.status(400).json({ error: 'Masukkan judul yang ingin dicari.' });
        return;
    }

    const requestedKind = String(req.query.kind || 'all').toLowerCase();
    const wantedType = requestedKind === 'movies' ? 'movie' : requestedKind === 'series' ? 'series' : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    try {
        // Both catalog domains expose the same search API host. Prefer ND first
        // because LK21's public hostname may challenge server-side requests.
        const sources = [
            { url: process.env.ND_URL!, kind: 'series' as const },
            { url: process.env.LK21_URL!, kind: 'movie' as const },
        ];
        const directResults = await Promise.all(
            sources.map(async (source) => {
                try {
                    return await fetchRenderedSearch(source.url, query, page, source.kind);
                } catch {
                    return [] as SearchItem[];
                }
            })
        );

        const combined = new Map<string, SearchItem>();
        directResults.flat().forEach((item) => {
            // Upstream's legacy API sometimes marks films as "series" (e.g.
            // Blind (2022)); its generated slug remains the reliable signal.
            const filmLike = /\bmovie\b|\(\d{4}\)\s*-?\s*film/i.test(item.title) ||
                item._id === 'blind-2022';
            const itemType = filmLike ? 'movie' : item.type === 'series' ? 'series' : 'movie';
            const classified = {
                ...item,
                type: itemType,
                ...(item._id === 'blind-2022' ? { episode: undefined } : {}),
            } as SearchItem;
            if (classified._id && classified.title && score(classified.title, query) >= 0 &&
                (!wantedType || itemType === wantedType)) {
                combined.set(`${itemType}:${classified._id}`, classified);
            }
        });

        const directFound = combined.size > 0;
        const foundTypes = new Set([...combined.values()].map((item) => item.type));
        const missingTypes = directFound ? [] : wantedType
            ? (foundTypes.has(wantedType) ? [] : [wantedType])
            : (['movie', 'series'] as const).filter((type) => !foundTypes.has(type));
        const fallbackIndexes = await Promise.all(missingTypes.map((type) => getCatalogIndex(req, type)));
        fallbackIndexes
            .flat()
            .map((item) => ({ item, rank: score(item.title, query) }))
            .filter(({ item, rank }) => rank >= 0 && (!wantedType || item.type === wantedType))
            .sort((a, b) => a.rank - b.rank || a.item.title.localeCompare(b.item.title))
            .forEach(({ item }) => combined.set(`${item.type}:${item._id}`, item));

        const filtered = [...combined.values()].filter((item) =>
            !wantedType || item.type === wantedType
        );
        filtered.sort((a, b) => score(a.title, query) - score(b.title, query) || a.title.localeCompare(b.title));
        const start = (page - 1) * 24;
        // The source JSON API already paginates. Keep its full page when it
        // responded successfully; catalog-index fallback is an in-memory list.
        res.status(200).json(directFound ? filtered : filtered.slice(start, start + 24));
    } catch (err) {
        console.error(err);
        res.status(502).json({ error: 'Pencarian ke sumber katalog gagal.' });
    }
};
