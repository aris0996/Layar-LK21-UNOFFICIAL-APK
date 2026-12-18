import cheerio from 'cheerio';
import { AxiosResponse } from 'axios';
import { Request } from 'express';
import { ISetOfYears } from '@/types';

/**
 * Scrape a set of release years asynchronously
 * @param {Request} ExpressRequest
 * @param {AxiosResponse} AxiosResponse
 * @returns {Promise.<ISetOfYears[]>} a set of release years
 */
export const scrapeSetOfYears = async (
    req: Request,
    res: AxiosResponse
): Promise<ISetOfYears[]> => {
    const $: cheerio.Root = cheerio.load(res.data);
    const payload: ISetOfYears[] = [];
    const {
        protocol,
        headers: { host },
    } = req;

    $('select[name="tahun"] option').each((i, el) => {
        const parameter = $(el).attr('value') || '';
        if (!/^\d{4}$/.test(parameter) || payload.some((item) => item.parameter === parameter)) return;
        payload.push({ parameter, numberOfContents: 0, url: `${protocol}://${host}/years/${parameter}` });
    });

    return payload;
};
