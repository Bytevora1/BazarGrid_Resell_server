import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const tx = {
    order: { findUnique: vi.fn(), update: vi.fn() },
    walletEntry: { findUnique: vi.fn(), create: vi.fn() },
    wallet: { findUnique: vi.fn(), update: vi.fn() },
    orderItem: { findMany: vi.fn() },
    product: { update: vi.fn() },
    notification: { create: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  return { prisma, tx };
});

vi.mock('../../src/db/prisma.js', () => ({ prisma: mocks.prisma }));

import { OrderStatus, Role } from '@prisma/client';
import { syncProviderOrderStatus } from '../../src/modules/orders/service.js';

describe('courier status wallet synchronization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tx.order.findUnique.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'BG-ORDER-1',
      status: OrderStatus.SHIPPED,
      resellerId: 'reseller-1',
      buyerUserId: null,
      profitPaisa: 2500,
    });
    mocks.tx.walletEntry.findUnique.mockResolvedValue(null);
    mocks.tx.wallet.findUnique.mockResolvedValue({ id: 'wallet-1' });
  });

  it('credits pending reseller profit when courier status becomes delivered', async () => {
    await syncProviderOrderStatus('BG-ORDER-1', OrderStatus.DELIVERED, 'admin-1', Role.ADMIN, {});

    expect(mocks.tx.wallet.update).toHaveBeenCalledWith({
      where: { id: 'wallet-1' },
      data: { pendingPaisa: { increment: -2500 }, availablePaisa: { increment: 2500 } },
    });
    expect(mocks.tx.walletEntry.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        idempotencyKey: 'order-delivered:order-1',
        amountPaisa: 2500,
      }),
    }));
    expect(mocks.tx.order.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: OrderStatus.DELIVERED }),
    }));
  });

  it('does not credit the same delivered order twice', async () => {
    mocks.tx.order.findUnique.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'BG-ORDER-1',
      status: OrderStatus.DELIVERED,
      resellerId: 'reseller-1',
      buyerUserId: null,
      profitPaisa: 2500,
    });
    mocks.tx.walletEntry.findUnique.mockResolvedValue({ id: 'entry-1' });

    await syncProviderOrderStatus('BG-ORDER-1', OrderStatus.DELIVERED, 'admin-1', Role.ADMIN, {});

    expect(mocks.tx.wallet.update).not.toHaveBeenCalled();
    expect(mocks.tx.walletEntry.create).not.toHaveBeenCalled();
  });

  it('does not update another reseller’s order from a reseller status lookup', async () => {
    mocks.tx.order.findUnique.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'BG-ORDER-1',
      status: OrderStatus.SHIPPED,
      resellerId: 'another-reseller',
      buyerUserId: null,
      profitPaisa: 2500,
    });

    await syncProviderOrderStatus('BG-ORDER-1', OrderStatus.DELIVERED, 'reseller-1', Role.RESELLER, {});

    expect(mocks.tx.order.update).not.toHaveBeenCalled();
    expect(mocks.tx.wallet.update).not.toHaveBeenCalled();
  });
});
