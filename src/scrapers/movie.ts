import { Request } from 'express';
import cheerio from 'cheerio';
import { AxiosResponse } from 'axios';
import { IMovies, IMovieDetails } from '@/types';

/**
 * Scrape movies asynchronously
 * @param {Request} ExpressRequest
 * @param {AxiosResponse} AxiosResponse
 * @returns {Promise.<IMovies[]>} array of movies objects
 */
export const scrapeMovies = async (
    req: Request,
    res: AxiosResponse
): Promise<IMovies[]> => {
    const $: cheerio.Root = cheerio.load(res.data);
    const payload: IMovies[] = [];
    const {
        protocol,
        headers: { host },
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
            const movieId = href.split('?')[0].split('/').filter(Boolean).pop() ?? '';
            const image = $(parent).find('figure img').attr('src') ?? '';
            const genreText = $(parent).find('.genre').text().trim();
            if (!genres.length && genreText) {
                genres.push(...genreText.split(',').map((genre) => genre.trim()).filter(Boolean));
            }

            const obj = {} as IMovies;

            obj['_id'] = movieId;
            obj['title'] =
                $(parent).find('figure > a > picture > img').attr('alt') ??
                $(parent).find('.poster-title').text().trim();
            obj['type'] = $(parent).find('.episode').length ? 'series' : 'movie';
            obj['posterImg'] = image.startsWith('//') ? `https:${image}` : image;
            obj['rating'] = $(parent).find('figure').find('div.rating').text().trim();
            obj['url'] = `${protocol}://${host}/movies/${movieId}`;
            obj['qualityResolution'] = $(parent)
                .find('figure')
                .find('div.quality')
                .text().trim() || $(parent).find('.year').text().trim();
            obj['genres'] = genres;

            payload.push(obj);
        });

    return payload;
};

/**
 * Scrape movie details asynchronously
 * @param {Request} ExpressRequest
 * @param {AxiosResponse} AxiosResponse
 * @returns {Promise.<IMovieDetails>} movie details object
 */
export const scrapeMovieDetails = async (
    req: Request,
    res: AxiosResponse
): Promise<IMovieDetails> => {
    const { originalUrl } = req;

    const $: cheerio.Root = cheerio.load(res.data);
    const obj = {} as IMovieDetails;

    const genres: string[] = [];
    const directors: string[] = [];
    const countries: string[] = [];
    const casts: string[] = [];

    $('div.content').find('blockquote').find('strong').remove();

    obj['_id'] = originalUrl.split('/').reverse()[0];
    obj['title'] = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content') || '';
    obj['type'] = 'movie';
    obj['posterImg'] = $('meta[property="og:image"]').attr('content') || '';
    obj['downloadUrl'] = $('.movie-action a').filter((i, el) => /download/i.test($(el).text())).attr('href') || '';
    obj['rating'] = $('.rating-number').first().text().trim() || $('.rating').first().text().trim();
    obj['quality'] = $('.info-tag').first().children('span').eq(0).text().trim();
    obj['duration'] = $('.info-tag').first().children('span').eq(2).text().trim();
    obj['releaseDate'] = $('h1').first().text().match(/\((\d{4})\)/)?.[1] || $('.year').first().text().trim();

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
            case 'kualitas':
                obj['quality'] = $(el).find('h3 > a').text().trim();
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
    obj['trailerUrl'] =
        $('div.action-player').find('a.fancybox').attr('href') ?? $('iframe[src*="youtube.com"], iframe[src*="youtu.be"]').first().attr('src') ?? '';
    obj['genres'] = genres;
    obj['directors'] = directors;
    obj['countries'] = countries;
    obj['casts'] = casts;

    return obj;
};
