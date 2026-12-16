import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: { findFirst: vi.fn() },
  wallet: { findUnique: vi.fn() },
  walletEntry: { findMany: vi.fn(), count: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../../src/db/prisma.js', () => ({ prisma: mocks }));

import { resellerLedger } from '../../src/modules/admin/service.js';

describe('resellerLedger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.findFirst.mockResolvedValue({ id: 'reseller-1' });
    mocks.wallet.findUnique.mockResolvedValue({
      id: 'wallet-1',
      availablePaisa: 25000,
      pendingPaisa: 12000,
      withdrawnPaisa: 5000,
    });
    mocks.walletEntry.findMany.mockResolvedValue([{
      id: 'entry-1',
      type: 'ORDER_PROFIT',
      amountPaisa: 25000,
      description: 'Order profit',
      orderId: 'order-1',
      withdrawalId: null,
      createdAt: new Date('2026-12-01T10:00:00Z'),
    }]);
    mocks.walletEntry.count.mockResolvedValue(1);
    mocks.$transaction.mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries));
  });

  it('returns wallet balances and newest ledger entries for an existing reseller', async () => {
    const result = await resellerLedger('reseller-1', 1, 20);

    expect(result).toMatchObject({
      wallet: { availablePaisa: 25000, pendingPaisa: 12000, withdrawnPaisa: 5000 },
      items: [{ id: 'entry-1', amountPaisa: 25000, orderId: 'order-1' }],
      page: 1,
      limit: 20,
      total: 1,
      pages: 1,
    });
    expect(mocks.walletEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { walletId: 'wallet-1' },
      orderBy: { createdAt: 'desc' },
      take: 20,
      skip: 0,
    }));
  });

  it('rejects accounts that are not resellers', async () => {
    mocks.user.findFirst.mockResolvedValue(null);

    await expect(resellerLedger('customer-1', 1, 20)).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
    expect(mocks.wallet.findUnique).not.toHaveBeenCalled();
  });

  it('returns zero balances when the reseller has no wallet yet', async () => {
    mocks.wallet.findUnique.mockResolvedValue(null);

    await expect(resellerLedger('reseller-1', 1, 20)).resolves.toMatchObject({
      wallet: { availablePaisa: 0, pendingPaisa: 0, withdrawnPaisa: 0 },
      items: [],
      total: 0,
      pages: 0,
    });
    expect(mocks.walletEntry.findMany).not.toHaveBeenCalled();
  });
});
