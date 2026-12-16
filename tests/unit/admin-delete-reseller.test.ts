import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const tx = {
    user: {
      findFirst: vi.fn(),
      delete: vi.fn(),
    },
    wallet: {
      findUnique: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  };
  const prisma = {
    $transaction: vi.fn(async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx)),
  };
  return { prisma, tx };
});

vi.mock('../../src/db/prisma.js', () => ({ prisma: mocks.prisma }));

import { deleteReseller } from '../../src/modules/admin/service.js';

describe('deleteReseller', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$transaction.mockImplementation(async (operation) => operation(mocks.tx));
    mocks.tx.user.findFirst.mockResolvedValue({ id: 'reseller-1' });
    mocks.tx.wallet.findUnique.mockResolvedValue({
      availablePaisa: 0,
      pendingPaisa: 0,
      withdrawnPaisa: 0,
      _count: { entries: 0, withdrawals: 0 },
    });
    mocks.tx.user.delete.mockResolvedValue({ id: 'reseller-1' });
    mocks.tx.auditLog.create.mockResolvedValue({});
  });

  it('deletes a reseller and records the admin action', async () => {
    await expect(deleteReseller('reseller-1', 'admin-1')).resolves.toEqual({ id: 'reseller-1' });

    expect(mocks.tx.user.findFirst).toHaveBeenCalledWith({
      where: { id: 'reseller-1', role: 'RESELLER' },
      select: { id: true },
    });
    expect(mocks.tx.user.delete).toHaveBeenCalledWith({ where: { id: 'reseller-1' } });
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith({
      data: { actorId: 'admin-1', action: 'RESELLER_DELETED', entity: 'User', entityId: 'reseller-1' },
    });
  });

  it.each([
    ['wallet balance', { availablePaisa: 100 }],
    ['pending wallet balance', { pendingPaisa: 100 }],
    ['withdrawn wallet balance', { withdrawnPaisa: 100 }],
    ['wallet ledger entries', { _count: { entries: 1, withdrawals: 0 } }],
    ['withdrawals', { _count: { entries: 0, withdrawals: 1 } }],
  ])('blocks deletion when %s exists', async (_history, walletChanges) => {
    mocks.tx.wallet.findUnique.mockResolvedValue({
      availablePaisa: 0,
      pendingPaisa: 0,
      withdrawnPaisa: 0,
      _count: { entries: 0, withdrawals: 0 },
      ...walletChanges,
    });

    await expect(deleteReseller('reseller-1', 'admin-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'RESELLER_HAS_FINANCIAL_HISTORY',
    });
    expect(mocks.tx.user.delete).not.toHaveBeenCalled();
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('does not delete customer or missing accounts', async () => {
    mocks.tx.user.findFirst.mockResolvedValue(null);

    await expect(deleteReseller('customer-1', 'admin-1')).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
    expect(mocks.tx.wallet.findUnique).not.toHaveBeenCalled();
    expect(mocks.tx.user.delete).not.toHaveBeenCalled();
  });
});
