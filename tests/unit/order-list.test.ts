import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const order = {
    findMany: vi.fn(),
    count: vi.fn(),
  };
  const prisma = {
    order,
    $transaction: vi.fn(async (queries: Promise<unknown>[]) => Promise.all(queries)),
  };
  return { prisma, order };
});

vi.mock('../../src/db/prisma.js', () => ({ prisma: mocks.prisma }));

import { OrderStatus, Role } from '@prisma/client';
import { listOrders } from '../../src/modules/orders/service.js';
import { orderListSchema } from '../../src/modules/orders/schema.js';

describe('active order list filter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.$transaction.mockImplementation(async (queries) => Promise.all(queries));
    mocks.order.findMany.mockResolvedValue([]);
    mocks.order.count.mockResolvedValue(0);
  });

  it('limits active orders to pending, confirmed, processing, and shipped', async () => {
    const query = orderListSchema.parse({ activeOnly: 'true', page: '1', limit: '10' });
    expect(query.activeOnly).toBe(true);

    await listOrders({ id: 'reseller-1', role: Role.RESELLER }, query);

    expect(mocks.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        resellerId: 'reseller-1',
        status: {
          in: [
            OrderStatus.PENDING,
            OrderStatus.CONFIRMED,
            OrderStatus.PROCESSING,
            OrderStatus.SHIPPED,
          ],
        },
      },
    }));
  });

  it('intersects an active filter with a selected status', async () => {
    const query = orderListSchema.parse({
      activeOnly: 'true',
      status: 'CANCELLED',
      page: '1',
      limit: '10',
    });

    await listOrders({ id: 'reseller-1', role: Role.RESELLER }, query);

    expect(mocks.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { resellerId: 'reseller-1', status: { in: [] } },
    }));
  });
});
