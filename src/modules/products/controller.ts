import type { Request, Response } from 'express';
import { prisma } from '../../db/prisma.js';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as service from './service.js';
import { productSource } from './source.js';
import type { ProductListQuery } from './schema.js';

export const list = async (req: Request, res: Response) => {
  const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
  const categoryIds = typeof req.query.categoryIds === 'string'
    ? req.query.categoryIds.split(',').map((value) => value.trim()).filter(Boolean)
    : [];
  if (categoryId || categoryIds.length) {
    const rows = await prisma.product.findMany({
      where: { active: true, sourceAvailable: true },
      distinct: ['category'],
      select: { category: true },
    });
    const categoryNames = rows.map((row, index) => ({ id: String(index + 1), name: row.category }));
    const selectedIds = categoryId ? [categoryId] : categoryIds;
    const selected = categoryNames.filter((item) => selectedIds.includes(item.id));
    if (selected[0]) {
      const validated = res.locals.validatedQuery as ProductListQuery;
      res.locals.validatedQuery = { ...validated, category: selected[0].name };
    }
  }
  const isApprovedReseller = req.user?.role === 'RESELLER' && req.user.resellerStatus === 'APPROVED';
  const viewer = req.user
    ? { id: req.user.id, role: req.user.role === 'ADMIN' ? req.user.role : isApprovedReseller ? req.user.role : 'CUSTOMER' as const }
    : null;
  const result = await service.listProducts(res.locals.validatedQuery as ProductListQuery, viewer);
  if (typeof req.query.status === 'string' || typeof req.query.limit === 'string') {
    const items = result.items.map((item) => ({
      id: item.id,
      name: item.title,
      slug: item.slug,
      description: item.description,
      basePrice: item.retailPricePaisa,
      price: item.retailPricePaisa,
      compareAtPrice: null,
      isNew: false,
      onSale: false,
      images: item.images.map((url: string, index: number) => ({
        id: `${item.id}-${index}`,
        url,
        alt: item.title,
        isPrimary: index === 0,
      })),
      imageUrl: item.images[0] ?? null,
      category: { id: item.category, name: item.category, slug: item.category.toLowerCase().replace(/[^a-z0-9]+/g, '-') },
      stock: item.stock,
      variants: item.variants,
    }));
    sendData(res, items);
    return;
  }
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
export const bestSellers = async (req: Request, res: Response) => {
  const result = await service.listProducts({
    page: 1,
    limit: 12,
    sortBy: 'stock',
    sortOrder: 'desc',
  } as ProductListQuery, null);
  sendData(res, result.items.map((item) => ({
    id: item.id,
    name: item.title,
    slug: item.slug,
    basePrice: item.retailPricePaisa,
    price: item.retailPricePaisa,
    images: item.images.map((url: string, index: number) => ({ id: `${item.id}-${index}`, url, isPrimary: index === 0 })),
    imageUrl: item.images[0] ?? null,
  })));
};
export const sourceHealth = async (_req: Request, res: Response) => {
  const products = await productSource().fetchProducts();
  sendData(res, { reachable: true, count: products.length });
};
export const availability = async (req: Request, res: Response) => {
  const source = productSource();
  if (!source.fetchAvailability) throw new Error('Availability is not supported by this product source');
  const codes = typeof req.query.codes === 'string'
    ? req.query.codes.split(',').map((code) => code.trim()).filter(Boolean)
    : [];
  sendData(res, await source.fetchAvailability(codes));
};
export const syncAvailability = async (_req: Request, res: Response) =>
  sendData(res, await service.syncAvailability());
export const cities = async (_req: Request, res: Response) => {
  const source = productSource();
  if (!source.fetchCities) throw new Error('Cities are not supported by this product source');
  const data = await source.fetchCities();
  await prisma.appSetting.upsert({
    where: { key: 'mohasagor_cities' },
    create: { key: 'mohasagor_cities', value: data as object },
    update: { value: data as object },
  });
  sendData(res, data);
};
