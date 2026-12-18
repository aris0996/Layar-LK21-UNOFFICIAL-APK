import cheerio from 'cheerio';
import { AxiosResponse } from 'axios';
import { Request } from 'express';
import { ISearchedMoviesOrSeries } from '@/types';

const normalizePoster = (value: string): string => {
    if (!value) return '';
    try {
        const url = new URL(value, 'https://www.lk21.de');
        if (url.hostname === 'gudangvape.com' || url.hostname.endsWith('.gudangvape.com')) {
            const path = url.pathname.startsWith('/wp-content/uploads/')
                ? url.pathname
                : `/wp-content/uploads${url.pathname.startsWith('/') ? '' : '/'}${url.pathname}`;
            return `https://poster.assetsy.de${path}`;
        }
        return url.href;
    } catch {
        return '';
    }
};

const absolute = (value: string): string => {
    if (!value) return '';
    try {
        return new URL(value, 'https://www.lk21.de').href;
    } catch {
        return '';
    }
};

export const scrapeSearchedMoviesOrSeries = async (
    req: Request,
    res: AxiosResponse
): Promise<ISearchedMoviesOrSeries[]> => {
    const $: cheerio.Root = cheerio.load(res.data);
    const payload: ISearchedMoviesOrSeries[] = [];
    const { headers: { host }, protocol } = req;

    $('article.mega-item, .main-section .gallery-grid article, .search-wrapper > .search-item').each((_, el) => {
        const card = $(el);
        const titleLink = card.find('h2 a, h3 a, figure > a').first();
        const href = titleLink.attr('href') || '';
        const id = href.split('?')[0].split('/').filter(Boolean).pop() || '';
        const title = titleLink.text().trim() || card.find('img[alt]').first().attr('alt') || card.find('.poster-title').text().trim();
        if (!id || !title) return;

        const genres: string[] = [];
        card.find('a[href*="/genre/"]').each((_, link) => {
            const label = $(link).text().trim();
            if (label) genres.push(label);
        });
        const metaGenre = card.find('[itemprop="genre"]').attr('content') || card.find('.genre').text();
        if (!genres.length && metaGenre) genres.push(...metaGenre.split(',').map((value) => value.trim()).filter(Boolean));

        const image = card.find('img').first();
        const poster = image.attr('data-src') || image.attr('data-lazy-src') || image.attr('src') || image.attr('data-srcset') || '';
        const pathname = absolute(href).toLowerCase();
        const type = card.find('.episode, .last-episode').length || /series|episode/.test(pathname) ? 'series' : 'movie';
        const people: Record<string, string[]> = { directors: [], casts: [] };
        card.find('.search-content p, .movie-info p').each((_, paragraph) => {
            const text = $(paragraph).text().trim();
            if (/^(sutradara|director)/i.test(text)) people.directors.push(...text.replace(/^[^:]+:\s*/,'').split(',').map((value) => value.trim()).filter(Boolean));
            if (/^(bintang|cast)/i.test(text)) people.casts.push(...text.replace(/^[^:]+:\s*/,'').split(',').map((value) => value.trim()).filter(Boolean));
        });

        payload.push({
            _id: id,
            title: title.replace(/\s*\(.*?\)\s*$/, '').trim() || title,
            type,
            posterImg: normalizePoster(poster),
            url: `${protocol}://${host}/${type === 'series' ? 'series' : 'movies'}/${encodeURIComponent(id)}`,
            genres: [...new Set(genres)],
            directors: people.directors,
            casts: people.casts,
        });
    });

    return payload;
};
