import cheerio from 'cheerio';
import { AxiosResponse } from 'axios';
import { Request } from 'express';
import { ISetOfCountries } from '@/types';

/**
 * Scrape a set of countries asynchronously
 * @param {Request} ExpressRequest
 * @param {AxiosResponse} AxiosResponse
 * @returns {Promise.<ISetOfCountries[]>} a set of countries
 */
export const scrapeSetOfCountries = async (
    req: Request,
    res: AxiosResponse
) => {
    const $: cheerio.Root = cheerio.load(res.data);
    const payload: ISetOfCountries[] = [];
    const {
        protocol,
        headers: { host },
    } = req;

    $('select[name="country"] option').each((i, el) => {
        const parameter = $(el).attr('value') || '';
        const name = $(el).text().trim();
        if (!parameter || payload.some((item) => item.parameter === parameter)) return;
        payload.push({ parameter, name, numberOfContents: 0, url: `${protocol}://${host}/countries/${parameter}` });
    });

    return payload;
};
