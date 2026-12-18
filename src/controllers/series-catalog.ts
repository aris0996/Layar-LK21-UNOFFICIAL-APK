import axios from 'axios';
import { NextFunction as Next, Request, Response } from 'express';
import { scrapeSeries } from '@/scrapers/series';

type TController = (req: Request, res: Response, next?: Next) => Promise<void>;

const listBy = (kind: 'genre' | 'country' | 'year'): TController => async (req, res) => {
    try {
        const value = String(req.params[kind] || '').toLowerCase();
        const page = Math.max(1, Number(req.query.page) || 1);
        const path = `/${kind}/${encodeURIComponent(value)}${page > 1 ? `/page/${page}` : ''}`;
        const response = await axios.get(`${process.env.ND_URL}${path}`);
        res.status(200).json(await scrapeSeries(req, response));
    } catch (err) {
        console.error(err);
        res.status(400).json(null);
    }
};

export const seriesByGenre = listBy('genre');
export const seriesByCountry = listBy('country');
export const seriesByYear = listBy('year');
