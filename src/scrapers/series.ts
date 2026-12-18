import cheerio from 'cheerio';
import { AxiosResponse } from 'axios';
import { Request } from 'express';
import { ISeasonsList, ISeries, ISeriesDetails } from '@/types';

/**
 * Scrape series asynchronously
 * @param {Request} ExpressRequest
 * @param {AxiosResponse} AxiosResponse
 * @returns {Promise.<ISeries>} array of series objects
 */
export const scrapeSeries = async (
    req: Request,
    res: AxiosResponse
): Promise<ISeries[]> => {
    const $: cheerio.Root = cheerio.load(res.data);
    const payload: ISeries[] = [];
    const {
        headers: { host },
        protocol,
    } = req;

    $('article.mega-item, .main-section .gallery-grid article')
        .each((i, el) => {
            const parent: cheerio.Cheerio = $(el);
            const genres: string[] = [];

            $(parent)
                .find('footer')
                .find('div.grid-categories > a')
                .each((i, el2) => {
                    const x: string[] = $(el2).attr('href')?.split('/') ?? [];

                    if (x.length > 0 && x[1] === 'genre') {
                        genres.push(x[2]);
                    }
                });

            const href = $(parent).find('figure > a').attr('href') ?? '';
            const seriesId = href.split('?')[0].split('/').filter(Boolean).pop() ?? '';
            const image = $(parent).find('figure img').attr('src') ?? '';
            const genreText = $(parent).find('.genre').text().trim();
            if (!genres.length && genreText) {
                genres.push(...genreText.split(',').map((genre) => genre.trim()).filter(Boolean));
            }

            const obj = {} as ISeries;

            obj['_id'] = seriesId;
            obj['title'] =
                $(parent).find('figure > a > picture > img').attr('alt') ??
                $(parent).find('.poster-title').text().trim();
            obj['type'] = 'series';
            obj['posterImg'] = image.startsWith('//') ? `https:${image}` : image;
            obj['episode'] = Number(
                $(parent)
                    .find('figure > div.grid-meta > div.last-episode > span, .episode strong')
                    .text()
            );
            obj['rating'] = $(parent).find('figure').find('div.rating').text().trim();
            obj['url'] = `${protocol}://${host}/series/${seriesId}`;
            obj['genres'] = genres;

            payload.push(obj);
        });

    return payload;
};

/**
 * Scrape series details asynchronously
 * @param {Request} ExpressRequest
 * @param {AxiosResponse} AxiosResponse
 * @returns {Promise.<ISeriesDetails>} series details object
 */
export const scrapeSeriesDetails = async (
    req: Request,
    res: AxiosResponse
): Promise<ISeriesDetails> => {
    const { originalUrl } = req;

    const $: cheerio.Root = cheerio.load(res.data);
    const obj = {} as ISeriesDetails;

    const genres: string[] = [];
    const directors: string[] = [];
    const countries: string[] = [];
    const casts: string[] = [];

    obj['_id'] = originalUrl.split('/').reverse()[0];
    obj['title'] = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content') || '';
    obj['type'] = 'series';
    obj['posterImg'] = $('meta[property="og:image"]').attr('content') || '';
    obj['downloadUrl'] = $('.movie-action a').filter((i, el) => /download/i.test($(el).text())).attr('href') || '';
    obj['rating'] = $('.rating-number').first().text().trim() || $('.rating').first().text().trim();
    const infoTags = $('.movie-info').first().find('.info-tag span');
    obj['status'] = infoTags.last().text().trim();
    obj['releaseDate'] = $('h1').first().text().match(/\((\d{4})\)/)?.[1] || infoTags.eq(1).text().trim();
    obj['duration'] = '';

    $('.tag-list a').each((i, el) => {
        const href = $(el).attr('href') || '';
        const value = $(el).text().trim();
        if (href.startsWith('/genre/')) genres.push(value);
        if (href.startsWith('/country/')) countries.push(value);
    });
    $('.movie-info').eq(1).find('p').each((i, el) => {
        const text = $(el).text().trim();
        if (/^sutradara:/i.test(text)) directors.push(...text.replace(/^sutradara:/i, '').split(',').map((x) => x.trim()).filter(Boolean));
        if (/^bintang film:/i.test(text)) casts.push(...text.replace(/^bintang film:/i, '').split(',').map((x) => x.trim()).filter(Boolean));
    });
    $('div.content > div').each((i, el) => {
        /* eslint-disable */
        switch ($(el).find('h2').text().toLowerCase()) {
            case 'durasi':
                obj['duration'] = $(el).find('h3').text().trim();
                break;
            case 'imdb':
                obj['rating'] = $(el).find('h3:nth-child(2)').text().trim();
                break;
            case 'diterbitkan':
                obj['releaseDate'] = $(el).find('h3').text().trim();
                break;
            case 'status':
                obj['status'] = $(el)
                    .find('h3 > span')
                    .text()
                    .toLowerCase()
                    .trim();
                break;
            case 'sutradara':
                $(el)
                    .find('h3 > a')
                    .each((i, el) => {
                        directors.push($(el).text().trim());
                    });
                break;
            case 'negara':
                $(el)
                    .find('h3 > a')
                    .each((i, el) => {
                        countries.push($(el).text());
                    });
                break;
            case 'genre':
                $(el)
                    .find('h3 > a')
                    .each((i, el) => {
                        genres.push($(el).text());
                    });
                break;
            case 'bintang film':
                $(el)
                    .find('h3')
                    .each((i, el) => {
                        casts.push($(el).find('a').text());
                    });
                break;
            default:
                break;
        }
        /* eslint-enable */
    });

    obj['synopsis'] = $('.movie-info').eq(1).find('p').map((i, el) => $(el).text().trim()).get().find((x) => x.length > 100) || $('meta[property="og:description"]').attr('content') || '';
    obj['trailerUrl'] = $('.trailer-series iframe').attr('src') || $('iframe[src*="youtube"]').first().attr('src') || '';
    obj['genres'] = genres;
    obj['directors'] = directors;
    obj['countries'] = countries;
    obj['casts'] = casts;

    const episodes = new Map<string, { season: number; episode: number; url: string }>();
    $('a[href*="-season-"][href*="-episode-"]').each((i, el) => {
        const href = $(el).attr('href') || '';
        const match = href.match(/-season-(\d+)-episode-(\d+)-\d+\/?$/);
        if (match) {
            const season = Number(match[1]);
            const episode = Number(match[2]);
            episodes.set(`${season}:${episode}`, { season, episode, url: href });
        }
    });

    // The source keeps the complete episode catalog in this JSON block, while
    // the visible HTML only links the first and latest episodes for a season.
    // Read it as the primary catalog and retain anchor parsing as a fallback.
    const seasonDataText = $('#season-data').html()?.trim();
    if (seasonDataText) {
        try {
            const seasonData = JSON.parse(seasonDataText) as Record<string, Array<{
                s?: number | string;
                episode_no?: number | string;
                slug?: string;
            }>>;
            for (const [seasonKey, seasonEpisodes] of Object.entries(seasonData)) {
                if (!Array.isArray(seasonEpisodes)) continue;
                for (const entry of seasonEpisodes) {
                    const season = Number(entry.s ?? seasonKey);
                    const episode = Number(entry.episode_no);
                    if (!Number.isInteger(season) || season < 1 || !Number.isInteger(episode) || episode < 1) continue;
                    const rawSlug = String(entry.slug || '').trim();
                    const url = rawSlug
                        ? (/^https?:\/\//i.test(rawSlug) ? rawSlug : new URL(rawSlug, process.env.ND_URL || 'https://tv1.nontondrama.vip').toString())
                        : '';
                    episodes.set(`${season}:${episode}`, { season, episode, url });
                }
            }
        } catch {
            // Some source pages may omit or contain malformed optional episode JSON.
        }
    }

    const seasonCounts = new Map<number, number>();
    episodes.forEach((item) => seasonCounts.set(item.season, Math.max(seasonCounts.get(item.season) || 0, item.episode)));
    obj['seasons'] = [...seasonCounts].sort(([a], [b]) => a - b).map(([season, totalEpisodes]) => ({ season, totalEpisodes }));
    obj['episodes'] = obj['seasons'].flatMap(({ season, totalEpisodes }) =>
        Array.from({ length: totalEpisodes }, (_, index) => ({
            season,
            episode: index + 1,
            url: episodes.get(`${season}:${index + 1}`)?.url || '',
        }))
    );

    return obj;
};
