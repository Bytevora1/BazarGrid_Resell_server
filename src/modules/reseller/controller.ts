import type { Request, Response } from 'express';
import { Role } from '@prisma/client';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as productsService from '../products/service.js';
import type { ProductListQuery } from '../products/schema.js';
import * as service from './service.js';

export const products = async (req: Request, res: Response) =>
  sendData(res, await productsService.listProducts(
    res.locals.validatedQuery as ProductListQuery,
    { id: req.user!.id, role: Role.RESELLER },
  ));
export const favorites = async (req: Request, res: Response) => {
  const query = res.locals.validatedQuery as { page: number; limit: number };
  sendData(res, await service.listFavorites(req.user!.id, query.page, query.limit));
};
export const addFavorite = async (req: Request, res: Response) =>
  sendData(res, await service.addFavorite(req.user!.id, routeParam(req, 'id')), 201);
export const removeFavorite = async (req: Request, res: Response) =>
  sendData(res, await service.removeFavorite(req.user!.id, routeParam(req, 'id')));
export const adAccounts = async (req: Request, res: Response) =>
  sendData(res, await service.listAdAccounts(req.user!.id));
export const addAdAccount = async (req: Request, res: Response) =>
  sendData(res, await service.addAdAccount(req.user!.id, req.body), 201);
export const removeAdAccount = async (req: Request, res: Response) =>
  sendData(res, await service.removeAdAccount(req.user!.id, routeParam(req, 'id')));
export const sales = async (req: Request, res: Response) =>
  sendData(res, await service.salesSummary(req.user!.id));
