import type { Request, Response } from 'express';
import { prisma } from '../../db/prisma.js';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as service from './service.js';
import { productSource } from './source.js';
import type { ProductListQuery } from './schema.js';

export const list = async (req: Request, res: Response) => {
  const isApprovedReseller = req.user?.role === 'RESELLER' && req.user.resellerStatus === 'APPROVED';
  const viewer = req.user
    ? { id: req.user.id, role: req.user.role === 'ADMIN' ? req.user.role : isApprovedReseller ? req.user.role : 'CUSTOMER' as const }
    : null;
  const result = await service.listProducts(res.locals.validatedQuery as ProductListQuery, viewer);
  sendData(res, result);
};
export const get = async (req: Request, res: Response) =>
  sendData(res, await service.getProduct(
    routeParam(req, 'slug'),
    req.user
      ? { id: req.user.id, role: req.user.role === 'ADMIN' ? req.user.role : req.user.role === 'RESELLER' && req.user.resellerStatus === 'APPROVED' ? req.user.role : 'CUSTOMER' }
      : null,
    typeof req.query.ref === 'string' ? req.query.ref : undefined,
  ));
export const saveShopProduct = async (req: Request, res: Response) =>
  sendData(res, await service.saveShopProduct(req.user!.id, req.body.productId, req.body.sellingPricePaisa), 201);
export const sync = async (req: Request, res: Response) => {
  const result = await service.syncProducts();
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: 'PRODUCT_SYNCED', entity: 'Product', metadata: result },
  });
  sendData(res, result);
};
export const override = async (req: Request, res: Response) => {
  const id = routeParam(req, 'id');
  const product = await service.overrideProduct(id, req.body);
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: 'PRODUCT_UPDATED', entity: 'Product', entityId: id, metadata: req.body },
  });
  sendData(res, product);
};
export const validateReferral = async (req: Request, res: Response) =>
  sendData(res, await service.validateReferral(routeParam(req, 'code')));
export const sourceHealth = async (_req: Request, res: Response) => {
  const products = await productSource().fetchProducts();
  sendData(res, { reachable: true, count: products.length });
};
