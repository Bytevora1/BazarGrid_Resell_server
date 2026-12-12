import { Prisma, Role } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';
import { slugify } from '../../lib/security.js';
import { adminProductDTO, publicProductDTO, resellerProductDTO } from './serializer.js';
import { productSource } from './source.js';

export async function syncProducts() {
  const source = await productSource();
  const incoming = await source.fetchProducts();
  let inserted = 0;
  for (const product of incoming) {
    const baseSlug = slugify(product.title) || product.sourceId;
    const current = await prisma.product.findUnique({ where: { sourceId: product.sourceId } });
    const slug = current?.slug ?? `${baseSlug}-${product.sourceId.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 12)}`;
    const reservations = current ? await prisma.orderItem.aggregate({
      where: {
        productId: current.id,
        order: { status: { in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'] } },
      },
      _sum: { quantity: true },
    }) : null;
    const availableStock = Math.max(0, product.stock - (reservations?._sum.quantity ?? 0));
    await prisma.product.upsert({
      where: { sourceId: product.sourceId },
      create: {
        sourceId: product.sourceId, title: product.title, slug, description: product.description,
        images: product.images, category: product.category, variants: product.variants as Prisma.InputJsonValue,
        stock: availableStock, basePricePaisa: product.basePricePaisa, retailPricePaisa: product.retailPricePaisa,
        minPricePaisa: product.basePricePaisa,
      },
      update: {
        title: product.title, description: product.description, images: product.images,
        category: product.category, variants: product.variants as Prisma.InputJsonValue,
        stock: availableStock, basePricePaisa: product.basePricePaisa, retailPricePaisa: product.retailPricePaisa,
        minPricePaisa: Math.max(
          product.basePricePaisa,
          current && current.minPricePaisa > current.basePricePaisa
            ? current.minPricePaisa
            : product.basePricePaisa,
        ),
      },
    });
    if (!current) inserted++;
  }
  return { fetched: incoming.length, inserted, updated: incoming.length - inserted };
}

export async function listProducts(query: {
  page: number; limit: number; sortBy?: string; sortOrder: 'asc' | 'desc'; search?: string;
  category?: string; minPrice?: number; maxPrice?: number; inStock?: boolean; ref?: string;
}, viewer: { role: Role; id?: string } | null) {
  const isAdmin = viewer?.role === Role.ADMIN;
  const isReseller = viewer?.role === Role.RESELLER;
  const priceRange = {
    ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
    ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
  };
  const where: Prisma.ProductWhereInput = {
    ...(isAdmin ? {} : { active: true }),
    ...(query.category ? { category: { equals: query.category, mode: 'insensitive' } } : {}),
    ...(query.search ? { OR: [{ title: { contains: query.search, mode: 'insensitive' } }, { description: { contains: query.search, mode: 'insensitive' } }] } : {}),
    ...(Object.keys(priceRange).length ? { retailPricePaisa: priceRange } : {}),
    ...(query.inStock === true ? { stock: { gt: 0 } } : query.inStock === false ? { stock: 0 } : {}),
  };
  const orderBy = ['title', 'retailPricePaisa', 'stock', 'createdAt'].includes(query.sortBy ?? '')
    ? { [query.sortBy!]: query.sortOrder }
    : { createdAt: query.sortOrder };
  const [products, total] = await prisma.$transaction([
    prisma.product.findMany({ where, orderBy, ...pagination(query.page, query.limit) }),
    prisma.product.count({ where }),
  ]);
  let referral: { id: string; referralCode: string | null } | null = null;
  if (query.ref) referral = await prisma.user.findFirst({
    where: { referralCode: query.ref, role: Role.RESELLER, resellerStatus: 'APPROVED' },
    select: { id: true, referralCode: true },
  });
  let saved: Map<string, number> = new Map();
  if (isReseller && viewer) {
    const shop = await prisma.shopProduct.findMany({ where: { resellerId: viewer.id }, select: { productId: true, sellingPricePaisa: true } });
    const minPrices = new Map(products.map((product) => [product.id, product.minPricePaisa]));
    saved = new Map(shop
      .filter((item) => item.sellingPricePaisa >= (minPrices.get(item.productId) ?? Number.MAX_SAFE_INTEGER))
      .map((item) => [item.productId, item.sellingPricePaisa]));
  }
  const referralPrices = new Map<string, number>();
  if (referral) {
    const shopItems = await prisma.shopProduct.findMany({
      where: { resellerId: referral.id, productId: { in: products.map((item) => item.id) } },
      select: { productId: true, sellingPricePaisa: true },
    });
    for (const item of shopItems) {
      const product = products.find((candidate) => candidate.id === item.productId);
      if (product && item.sellingPricePaisa >= product.minPricePaisa) {
        referralPrices.set(item.productId, item.sellingPricePaisa);
      }
    }
  }
  const data = products.map((product) => {
    if (isAdmin) return adminProductDTO(product);
    if (isReseller) return resellerProductDTO(product, saved.get(product.id));
    return publicProductDTO(product, referralPrices.get(product.id) ?? product.retailPricePaisa);
  });
  return { items: data, page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit), referralCodeValid: query.ref ? Boolean(referral) : undefined };
}

export async function getProduct(slug: string, viewer: { role: Role; id?: string } | null, ref?: string) {
  const product = await prisma.product.findUnique({ where: { slug } });
  if (!product || (!product.active && viewer?.role !== Role.ADMIN)) throw notFound('Product not found');
  if (viewer?.role === Role.ADMIN) return adminProductDTO(product);
  if (viewer?.role === Role.RESELLER && viewer.id) {
    const shopProduct = await prisma.shopProduct.findUnique({ where: { resellerId_productId: { resellerId: viewer.id, productId: product.id } } });
    return resellerProductDTO(
      product,
      shopProduct && shopProduct.sellingPricePaisa >= product.minPricePaisa
        ? shopProduct.sellingPricePaisa
        : undefined,
    );
  }
  if (ref) {
    const reseller = await prisma.user.findFirst({ where: { referralCode: ref, role: 'RESELLER', resellerStatus: 'APPROVED' } });
    if (reseller) {
      const shopProduct = await prisma.shopProduct.findUnique({ where: { resellerId_productId: { resellerId: reseller.id, productId: product.id } } });
      if (shopProduct && shopProduct.sellingPricePaisa >= product.minPricePaisa) {
        return publicProductDTO(product, shopProduct.sellingPricePaisa);
      }
    }
  }
  return publicProductDTO(product);
}

export async function saveShopProduct(resellerId: string, productId: string, sellingPricePaisa: number) {
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || !product.active) throw notFound('Active product not found');
  if (sellingPricePaisa < product.minPricePaisa) throw badRequest('Selling price cannot be below the product minimum');
  return prisma.shopProduct.upsert({
    where: { resellerId_productId: { resellerId, productId } },
    create: { resellerId, productId, sellingPricePaisa },
    update: { sellingPricePaisa },
  });
}

export async function overrideProduct(id: string, data: {
  basePricePaisa?: number; retailPricePaisa?: number; minPricePaisa?: number; active?: boolean;
}) {
  const product = await prisma.product.findUnique({ where: { id } });
  if (!product) throw notFound('Product not found');
  const basePricePaisa = data.basePricePaisa ?? product.basePricePaisa;
  const minPricePaisa = data.minPricePaisa ?? product.minPricePaisa;
  if (minPricePaisa < basePricePaisa) {
    throw badRequest('Minimum selling price cannot be below the base price');
  }
  return adminProductDTO(await prisma.product.update({ where: { id }, data }));
}

export async function validateReferral(code: string) {
  const user = await prisma.user.findFirst({
    where: { referralCode: code, role: Role.RESELLER, resellerStatus: 'APPROVED' },
    select: { id: true, referralCode: true, shopName: true },
  });
  return user ? { valid: true, referralCode: user.referralCode, shopName: user.shopName } : { valid: false };
}

