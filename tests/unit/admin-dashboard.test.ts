import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: { count: vi.fn(), groupBy: vi.fn() },
  order: { groupBy: vi.fn(), aggregate: vi.fn() },
  walletEntry: { aggregate: vi.fn() },
  withdrawal: { aggregate: vi.fn() },
}));

vi.mock('../../src/db/prisma.js', () => ({ prisma: mocks }));

import { dashboard } from '../../src/modules/admin/service.js';

describe('admin dashboard reseller counts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.count.mockResolvedValue(3);
    mocks.user.groupBy.mockResolvedValue([
      { resellerStatus: 'APPROVED', _count: { _all: 2 } },
      { resellerStatus: 'PENDING', _count: { _all: 1 } },
    ]);
    mocks.order.groupBy.mockResolvedValue([]);
    mocks.order.aggregate.mockResolvedValue({ _sum: { sellingTotalPaisa: null } });
    mocks.walletEntry.aggregate.mockResolvedValue({ _sum: { amountPaisa: null } });
    mocks.withdrawal.aggregate.mockResolvedValue({ _sum: { amountPaisa: null }, _count: { _all: 0 } });
  });

  it('returns total reseller accounts and counts by status', async () => {
    await expect(dashboard()).resolves.toMatchObject({
      totalResellers: 3,
      resellerCountsByStatus: {
        APPROVED: 2,
        PENDING: 1,
        REJECTED: 0,
        SUSPENDED: 0,
      },
    });
  });
});
