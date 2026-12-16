import { OrderKind, OrderStatus, Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';
import { resellerProductDTO } from '../products/serializer.js';

export async function listFavorites(resellerId: string, page: number, limit: number) {
  const where = { resellerId, product: { active: true, sourceAvailable: true } };
  const [rows, total] = await prisma.$transaction([
    prisma.resellerFavorite.findMany({
      where, include: { product: true }, orderBy: { createdAt: 'desc' }, ...pagination(page, limit),
    }),
    prisma.resellerFavorite.count({ where }),
  ]);
  return {
    items: rows.map((row) => ({ ...resellerProductDTO(row.product), savedAt: row.createdAt })),
    page, limit, total, pages: Math.ceil(total / limit),
  };
}

export async function addFavorite(resellerId: string, productId: string) {
  const product = await prisma.product.findFirst({
    where: { id: productId, active: true, sourceAvailable: true },
    select: { id: true },
  });
  if (!product) throw notFound('Product not found');
  await prisma.resellerFavorite.upsert({
    where: { resellerId_productId: { resellerId, productId } },
    create: { resellerId, productId },
    update: {},
  });
  return { productId, saved: true };
}

export async function removeFavorite(resellerId: string, productId: string) {
  await prisma.resellerFavorite.deleteMany({ where: { resellerId, productId } });
  return { productId, saved: false };
}

export async function listAdAccounts(resellerId: string) {
  return prisma.resellerAdAccount.findMany({ where: { resellerId }, orderBy: { createdAt: 'desc' } });
}

export async function addAdAccount(resellerId: string, input: {
  platform: string; accountName: string; accountUrl: string; accountId?: string;
}) {
  try {
    return await prisma.resellerAdAccount.create({ data: { ...input, resellerId } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw badRequest('This account is already linked');
    }
    throw error;
  }
}

export async function removeAdAccount(resellerId: string, id: string) {
  const deleted = await prisma.resellerAdAccount.deleteMany({ where: { id, resellerId } });
  if (!deleted.count) throw notFound('Account not found');
  return { id, deleted: true };
}

export async function salesSummary(resellerId: string) {
  const eligibleOrdersWhere: Prisma.OrderWhereInput = {
    resellerId,
    status: { notIn: [OrderStatus.CANCELLED, OrderStatus.RETURNED] },
  };
  const [
    lifetime,
    delivered,
    pending,
    totalOrders,
    deliveredOrders,
    affiliateOrders,
    statusGroups,
  ] = await prisma.$transaction([
    prisma.order.aggregate({
      where: eligibleOrdersWhere,
      _sum: { sellingTotalPaisa: true, profitPaisa: true },
    }),
    prisma.order.aggregate({
      where: { resellerId, status: OrderStatus.DELIVERED },
      _sum: { sellingTotalPaisa: true, profitPaisa: true },
    }),
    prisma.order.aggregate({
      where: { resellerId, status: { in: [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.SHIPPED] } },
      _sum: { profitPaisa: true },
    }),
    prisma.order.count({ where: eligibleOrdersWhere }),
    prisma.order.count({ where: { resellerId, status: OrderStatus.DELIVERED } }),
    prisma.order.count({
      where: {
        resellerId, kind: OrderKind.CUSTOMER, referralCode: { not: null },
        status: { notIn: [OrderStatus.CANCELLED, OrderStatus.RETURNED] },
      },
    }),
    prisma.order.groupBy({ by: ['status'], where: { resellerId }, orderBy: { status: 'asc' }, _count: { _all: true } }),
  ]);
  return {
    totalOrders,
    deliveredOrders,
    affiliateOrders,
    grossSalesPaisa: lifetime._sum?.sellingTotalPaisa ?? 0,
    totalProfitPaisa: lifetime._sum?.profitPaisa ?? 0,
    realizedSalesPaisa: delivered._sum?.sellingTotalPaisa ?? 0,
    realizedProfitPaisa: delivered._sum?.profitPaisa ?? 0,
    pendingProfitPaisa: pending._sum?.profitPaisa ?? 0,
    ordersByStatus: statusGroups.map((row) => ({
      status: row.status,
      count: typeof row._count === 'object' ? row._count._all ?? 0 : 0,
    })),
  };
}
