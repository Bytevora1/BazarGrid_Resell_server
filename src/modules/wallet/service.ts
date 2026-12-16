import { Prisma, WithdrawalStatus } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';

async function settingNumber(key: string, fallback: number) {
  const setting = await prisma.appSetting.findUnique({ where: { key } });
  return Number(setting?.value ?? fallback);
}

export async function summary(userId: string) {
  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet) throw notFound('Wallet not found');
  const [pendingProfitPaisa, availablePaisa, totalWithdrawnPaisa] = await Promise.all([
    prisma.order.aggregate({ where: { resellerId: userId, status: { in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'] } }, _sum: { profitPaisa: true } }),
    Promise.resolve(wallet.availablePaisa),
    Promise.resolve(wallet.withdrawnPaisa),
  ]);
  return {
    currency: 'BDT',
    pendingProfitPaisa: pendingProfitPaisa._sum.profitPaisa ?? 0,
    availablePaisa,
    totalWithdrawnPaisa,
  };
}

export async function ledger(userId: string, page: number, limit: number) {
  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  if (!wallet) throw notFound('Wallet not found');
  const [items, total] = await prisma.$transaction([
    prisma.walletEntry.findMany({ where: { walletId: wallet.id }, orderBy: { createdAt: 'desc' }, ...pagination(page, limit) }),
    prisma.walletEntry.count({ where: { walletId: wallet.id } }),
  ]);
  return { items, page, limit, total, pages: Math.ceil(total / limit) };
}

export async function createWithdrawal(userId: string, input: {
  method: 'BKASH' | 'NAGAD' | 'BANK'; accountNumber: string; amountPaisa: number;
}) {
  const minimum = await settingNumber('min_withdrawal_paisa', 50000);
  if (input.amountPaisa < minimum) throw badRequest(`Minimum withdrawal is ${minimum} paisa`);
  return prisma.$transaction(async (tx) => {
    const wallet = await tx.wallet.findUnique({ where: { userId } });
    if (!wallet) throw notFound('Wallet not found');
    if (wallet.availablePaisa < input.amountPaisa) throw badRequest('Insufficient available balance');
    const withdrawal = await tx.withdrawal.create({ data: { ...input, userId, walletId: wallet.id } });
    await tx.wallet.update({ where: { id: wallet.id }, data: { availablePaisa: { decrement: input.amountPaisa } } });
    await tx.walletEntry.create({
      data: {
        walletId: wallet.id, withdrawalId: withdrawal.id, type: 'WITHDRAWAL',
        amountPaisa: -input.amountPaisa, idempotencyKey: `withdrawal-request:${withdrawal.id}`,
        description: 'Withdrawal request reserved',
      },
    });
    return withdrawal;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function listWithdrawals(page: number, limit: number, status?: WithdrawalStatus) {
  const where = status ? { status } : {};
  const [items, total] = await prisma.$transaction([
    prisma.withdrawal.findMany({ where, orderBy: { createdAt: 'desc' }, ...pagination(page, limit) }),
    prisma.withdrawal.count({ where }),
  ]);
  return { items, page, limit, total, pages: Math.ceil(total / limit) };
}

export async function listMyWithdrawals(userId: string, page: number, limit: number, status?: WithdrawalStatus) {
  const where = { userId, ...(status ? { status } : {}) };
  const [items, total] = await prisma.$transaction([
    prisma.withdrawal.findMany({ where, orderBy: { createdAt: 'desc' }, ...pagination(page, limit) }),
    prisma.withdrawal.count({ where }),
  ]);
  return { items, page, limit, total, pages: Math.ceil(total / limit) };
}

export async function updateWithdrawal(id: string, input: {
  status: WithdrawalStatus; transactionRef?: string; adminNote?: string;
}, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const withdrawal = await tx.withdrawal.findUnique({ where: { id } });
    if (!withdrawal) throw notFound('Withdrawal not found');
    if (withdrawal.status === WithdrawalStatus.PAID || withdrawal.status === WithdrawalStatus.REJECTED) {
      throw badRequest('Withdrawal is already finalized');
    }
    if (input.status === WithdrawalStatus.REJECTED) {
      const wallet = await tx.wallet.update({
        where: { id: withdrawal.walletId }, data: { availablePaisa: { increment: withdrawal.amountPaisa } },
      });
      await tx.walletEntry.create({
        data: {
          walletId: wallet.id, withdrawalId: withdrawal.id, type: 'ADJUSTMENT',
          amountPaisa: withdrawal.amountPaisa, idempotencyKey: `withdrawal-rejected:${withdrawal.id}`,
          description: 'Rejected withdrawal returned to available balance',
        },
      });
    }
    if (input.status === WithdrawalStatus.PAID) {
      if (withdrawal.status !== WithdrawalStatus.APPROVED) throw badRequest('Approve withdrawal before marking it paid');
      await tx.wallet.update({
        where: { id: withdrawal.walletId }, data: { withdrawnPaisa: { increment: withdrawal.amountPaisa } },
      });
      await tx.walletEntry.create({
        data: {
          walletId: withdrawal.walletId, withdrawalId: withdrawal.id, type: 'WITHDRAWAL',
          amountPaisa: 0, idempotencyKey: `withdrawal-paid:${withdrawal.id}`,
          description: `Withdrawal paid${input.transactionRef ? ` (${input.transactionRef})` : ''}`,
        },
      });
    }
    const updated = await tx.withdrawal.update({
      where: { id },
      data: { status: input.status, transactionRef: input.transactionRef, adminNote: input.adminNote },
    });
    await tx.notification.create({
      data: {
        userId: withdrawal.userId, type: 'WITHDRAWAL_STATUS', title: 'Withdrawal updated',
        message: `Your withdrawal request is now ${input.status}.`,
        metadata: { withdrawalId: withdrawal.id },
      },
    });
    await tx.auditLog.create({
      data: { actorId, action: `WITHDRAWAL_${input.status}`, entity: 'Withdrawal', entityId: id },
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
