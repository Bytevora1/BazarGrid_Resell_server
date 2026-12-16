import type { Request, Response } from 'express';
import { routeParam } from '../../lib/route-param.js';
import { sendData } from '../../lib/response.js';
import { resellerProductDTO } from '../products/serializer.js';
import { ensureResellApiOrderProduct } from '../products/service.js';
import { resellerResellApiProductDetails } from '../products/source.js';
import * as service from './service.js';
import type { ProductListQuery } from './schema.js';

export const listProducts = async (_req: Request, res: Response) =>
  sendData(res, await service.listResellApiProducts(res.locals.validatedQuery as ProductListQuery));

export const getProduct = async (req: Request, res: Response) => {
  const product = await service.getResellApiProduct(routeParam(req, 'slug'));
  sendData(res, resellerResellApiProductDetails(product));
};

export const ensureOrderableProduct = async (req: Request, res: Response) => {
  const product = await ensureResellApiOrderProduct(routeParam(req, 'slug'));
  sendData(res, resellerProductDTO(product));
};
