import { describe, expect, it } from 'vitest';
import { OrderStatus, Role } from '@prisma/client';
import { assertOrderTransition, calculateProfit, calculateStockOrderProfit } from '../../src/modules/orders/rules.js';
import { publicProductDTO, resellerProductDTO } from '../../src/modules/products/serializer.js';
import { profitMovement } from '../../src/modules/wallet/rules.js';

describe('order and pricing rules', () => {
  it('calculates reseller margin in integer paisa for quantity', () => {
    expect(calculateProfit([
      { basePricePaisa: 10000, sellingPricePaisa: 14500, quantity: 2 },
      { basePricePaisa: 8000, sellingPricePaisa: 9000, quantity: 1 },
    ])).toBe(10000);
  });

  it('calculates stock-order reseller margin without changing the amount charged at base cost', () => {
    expect(calculateStockOrderProfit([
      { basePricePaisa: 10000, resellerSellingPricePaisa: 14500, quantity: 2 },
      { basePricePaisa: 8000, resellerSellingPricePaisa: 9000, quantity: 1 },
    ])).toBe(10000);
  });

  it('accepts valid order progression and rejects skipping states', () => {
    expect(() => assertOrderTransition(OrderStatus.PENDING, OrderStatus.CONFIRMED)).not.toThrow();
    expect(() => assertOrderTransition(OrderStatus.PENDING, OrderStatus.DELIVERED)).toThrow();
    expect(() => assertOrderTransition(OrderStatus.DELIVERED, OrderStatus.CANCELLED)).toThrow();
  });

  it('moves pending profit into available once on delivery and reverses it on return', () => {
    const credit = profitMovement('order-1', 5000, OrderStatus.SHIPPED, OrderStatus.DELIVERED);
    expect(credit).toMatchObject({
      pendingDelta: -5000, availableDelta: 5000, amountPaisa: 5000,
      idempotencyKey: 'order-delivered:order-1',
    });
    const reversal = profitMovement('order-1', 5000, OrderStatus.DELIVERED, OrderStatus.RETURNED);
    expect(reversal).toMatchObject({
      pendingDelta: 0, availableDelta: -5000, amountPaisa: -5000,
      idempotencyKey: 'order-returned:order-1',
    });
  });

  it('serializes a public product without internal pricing fields', () => {
    const dto = publicProductDTO({
      id: 'p1', title: 'Sample', slug: 'sample', description: '', images: [], category: 'Demo',
      variants: [], stock: 2, basePricePaisa: 100, retailPricePaisa: 200, minPricePaisa: 150,
      active: true, sourceId: 'source', createdAt: new Date(), updatedAt: new Date(),
      sourceAvailable: true, sourceUpdatedAt: null, sourceImageVersion: null, videoUrl: null,
    });
    expect(dto).toHaveProperty('retailPricePaisa', 200);
    expect(dto).not.toHaveProperty('basePricePaisa');
    expect(dto).not.toHaveProperty('minPricePaisa');
    expect(dto).not.toHaveProperty('profitPaisa');
    expect(resellerProductDTO({
      id: 'p1', title: 'Sample', slug: 'sample', description: '', images: [], category: 'Demo',
      variants: [], stock: 2, basePricePaisa: 100, retailPricePaisa: 200, minPricePaisa: 150,
      active: true, sourceId: 'source', createdAt: new Date(), updatedAt: new Date(),
      sourceAvailable: true, sourceUpdatedAt: null, sourceImageVersion: null, videoUrl: null,
    }, 250)).toHaveProperty('sellingPricePaisa', 250);
    expect(Role.RESELLER).toBe('RESELLER');
  });
});
