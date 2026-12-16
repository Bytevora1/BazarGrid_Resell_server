import { OrderStatus, ResellerStatus, Role } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { AppError, badRequest, notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';
import { referralCode } from '../../lib/security.js';

export async function dashboard() {
  const [totalResellers, resellerCounts, orderCounts, sales, walletMovements, pendingWithdrawals] = await Promise.all([
    prisma.user.count({ where: { role: Role.RESELLER } }),
    prisma.user.groupBy({ by: ['resellerStatus'], where: { role: Role.RESELLER }, _count: { _all: true } }),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.order.aggregate({ where: { status: OrderStatus.DELIVERED }, _sum: { sellingTotalPaisa: true } }),
    prisma.walletEntry.aggregate({ where: { type: { in: ['ORDER_PROFIT', 'REVERSAL'] } }, _sum: { amountPaisa: true } }),
    prisma.withdrawal.aggregate({ where: { status: { in: ['PENDING', 'APPROVED'] } }, _sum: { amountPaisa: true }, _count: { _all: true } }),
  ]);
  const resellerCountsByStatus: Record<ResellerStatus, number> = {
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
    SUSPENDED: 0,
  };
  for (const row of resellerCounts) {
    if (row.resellerStatus) resellerCountsByStatus[row.resellerStatus] = row._count._all;
  }
  return {
    totalResellers,
    resellerCountsByStatus,
    ordersByStatus: Object.fromEntries(orderCounts.map((row) => [row.status, row._count._all])),
    deliveredSalesPaisa: sales._sum.sellingTotalPaisa ?? 0,
    profitCreditedNetPaisa: walletMovements._sum.amountPaisa ?? 0,
    pendingWithdrawals: { count: pendingWithdrawals._count._all, amountPaisa: pendingWithdrawals._sum.amountPaisa ?? 0 },
  };
}

export async function listResellers(query: {
  page: number; limit: number; sortBy?: string; sortOrder: 'asc' | 'desc'; status?: ResellerStatus; search?: string;
}) {
  const where = {
    role: Role.RESELLER,
    ...(query.status ? { resellerStatus: query.status } : {}),
    ...(query.search ? { OR: [
      { name: { contains: query.search, mode: 'insensitive' as const } },
      { email: { contains: query.search, mode: 'insensitive' as const } },
      { phone: { contains: query.search } },
      { shopName: { contains: query.search, mode: 'insensitive' as const } },
    ] } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({
      where, select: {
        id: true, name: true, email: true, phone: true, resellerStatus: true, shopName: true,
        facebookPage: true, referralCode: true, payoutDetails: true, createdAt: true,
        wallet: {
          select: {
            availablePaisa: true, pendingPaisa: true, withdrawnPaisa: true,
            _count: { select: { entries: true } },
          },
        },
      },
      orderBy: { createdAt: query.sortOrder }, ...pagination(query.page, query.limit),
    }),
    prisma.user.count({ where }),
  ]);
  return { items, page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) };
}

export async function resellerLedger(id: string, page: number, limit: number) {
  const reseller = await prisma.user.findFirst({
    where: { id, role: Role.RESELLER },
    select: { id: true },
  });
  if (!reseller) throw notFound('Reseller not found');

  const wallet = await prisma.wallet.findUnique({
    where: { userId: id },
    select: { id: true, availablePaisa: true, pendingPaisa: true, withdrawnPaisa: true },
  });
  if (!wallet) {
    return {
      wallet: { availablePaisa: 0, pendingPaisa: 0, withdrawnPaisa: 0 },
      items: [], page, limit, total: 0, pages: 0,
    };
  }

  const where = { walletId: wallet.id };
  const [items, total] = await prisma.$transaction([
    prisma.walletEntry.findMany({
      where,
      select: {
        id: true, type: true, amountPaisa: true, description: true,
        orderId: true, withdrawalId: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      ...pagination(page, limit),
    }),
    prisma.walletEntry.count({ where }),
  ]);
  return {
    wallet: {
      availablePaisa: wallet.availablePaisa,
      pendingPaisa: wallet.pendingPaisa,
      withdrawnPaisa: wallet.withdrawnPaisa,
    },
    items, page, limit, total, pages: Math.ceil(total / limit),
  };
}

export async function changeResellerStatus(
  id: string, status: ResellerStatus, actorId: string, note?: string,
) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id, role: Role.RESELLER } });
    if (!user) throw notFound('Reseller not found');
    const updated = await tx.user.update({
      where: { id },
      data: {
        resellerStatus: status,
        ...(status === ResellerStatus.APPROVED && !user.referralCode ? { referralCode: referralCode() } : {}),
        ...(status === ResellerStatus.APPROVED ? { wallet: { upsert: { create: {}, update: {} } } } : {}),
      },
      select: {
        id: true, name: true, email: true, phone: true, resellerStatus: true,
        shopName: true, referralCode: true,
      },
    });
    await tx.auditLog.create({
      data: { actorId, action: `RESELLER_${status}`, entity: 'User', entityId: id, metadata: note ? { note } : undefined },
    });
    await tx.notification.create({
      data: {
        userId: id, type: 'RESELLER_STATUS', title: 'Reseller application updated',
        message: `Your reseller account is ${status.toLowerCase()}.`,
      },
    });
    return updated;
  });
}

export async function deleteReseller(id: string, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({
      where: { id, role: Role.RESELLER },
      select: { id: true },
    });
    if (!user) throw notFound('Reseller not found');

    const wallet = await tx.wallet.findUnique({
      where: { userId: id },
      select: {
        availablePaisa: true,
        pendingPaisa: true,
        withdrawnPaisa: true,
        _count: { select: { entries: true, withdrawals: true } },
      },
    });
    if (wallet && (
      wallet.availablePaisa !== 0
      || wallet.pendingPaisa !== 0
      || wallet.withdrawnPaisa !== 0
      || wallet._count.entries > 0
      || wallet._count.withdrawals > 0
    )) {
      throw new AppError(
        409,
        'This reseller has wallet or withdrawal history and cannot be permanently deleted. Suspend the account instead.',
        'RESELLER_HAS_FINANCIAL_HISTORY',
      );
    }

    await tx.user.delete({ where: { id } });
    await tx.auditLog.create({
      data: { actorId, action: 'RESELLER_DELETED', entity: 'User', entityId: id },
    });
    return { id };
  });
}

const settingNames: Record<string, string> = {
  deliveryInsideDhakaPaisa: 'delivery_inside_dhaka_paisa',
  deliveryOutsideDhakaPaisa: 'delivery_outside_dhaka_paisa',
  minWithdrawalPaisa: 'min_withdrawal_paisa',
  syncIntervalMinutes: 'product_sync_minutes',
  resellerHeroImageUrls: 'reseller_hero_image_urls',
};

export async function getSettings() {
  const rows = await prisma.appSetting.findMany();
  return Object.fromEntries(rows.map((item) => [item.key, item.value]));
}

export async function updateSettings(input: Record<string, number | string[]>, actorId: string) {
  await prisma.$transaction(async (tx) => {
    for (const [field, value] of Object.entries(input)) {
      const key = settingNames[field];
      if (!key) throw badRequest(`Unsupported setting: ${field}`);
      await tx.appSetting.upsert({
        where: { key }, create: { key, value }, update: { value },
      });
    }
    await tx.auditLog.create({
      data: { actorId, action: 'SETTINGS_UPDATED', entity: 'AppSetting', metadata: input },
    });
  });
  return getSettings();
}

export async function resellerDashboard(userId: string) {
  const [totalOrders, deliveredOrders, returnedOrders, wallet] = await Promise.all([
    prisma.order.count({ where: { resellerId: userId } }),
    prisma.order.count({ where: { resellerId: userId, status: OrderStatus.DELIVERED } }),
    prisma.order.count({ where: { resellerId: userId, status: OrderStatus.RETURNED } }),
    prisma.wallet.findUnique({ where: { userId } }),
  ]);
  const pending = await prisma.order.aggregate({
    where: { resellerId: userId, status: { in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'] } },
    _sum: { profitPaisa: true },
  });
  return {
    totalOrders, deliveredOrders, returnedOrders,
    pendingProfitPaisa: pending._sum.profitPaisa ?? 0,
    availableBalancePaisa: wallet?.availablePaisa ?? 0,
  };
}
