import { Request } from 'express';
import cheerio from 'cheerio';
import { AxiosResponse } from 'axios';
import { IStreamSources } from '@/types';

/**
 * Scrape stream sources asynchronously
 * @param {Request} ExpressRequest
 * @param {AxiosResponse} AxiosResponse
 * @returns {Promise.<IStreamSources[]>} array of stream sources objects
 */
export const scrapeStreamSources = async (
    req: Request,
    res: AxiosResponse
): Promise<IStreamSources[]> => {
    const $: cheerio.Root = cheerio.load(res.data);
    const payload: IStreamSources[] = [];

    const seen = new Set<string>();
    $('#player-list li a[data-url], #load-sources ul > li').each((i, el) => {
        const item = $(el);
        const anchor = item.is('a') ? item : item.find('a').first();
        const url = anchor.attr('data-url') || anchor.attr('href') || '';
        if (!/^https?:\/\//i.test(url) || seen.has(url)) return;
        seen.add(url);

        const resolutions: string[] = [];
        item.find('div > span, .quality, [data-quality]').each((_, label) => {
            const value = $(label).attr('data-quality') || $(label).text().trim();
            if (value && !resolutions.includes(value)) resolutions.push(value);
        });
        payload.push({
            provider: anchor.attr('data-server') || anchor.text().trim() || `Player ${payload.length + 1}`,
            url,
            resolutions,
        });
    });

    if (!payload.length) {
        $('iframe[src]').each((i, el) => {
            const url = $(el).attr('src') || '';
            if (/^https?:\/\//i.test(url)) {
                payload.push({ provider: 'Player sumber', url, resolutions: [] });
            }
        });
    }

    return payload;
};
