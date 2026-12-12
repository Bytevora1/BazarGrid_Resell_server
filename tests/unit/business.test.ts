import { describe, expect, it } from 'vitest';
import { OrderStatus, Role } from '@prisma/client';
import { assertOrderTransition, calculateProfit } from '../../src/modules/orders/rules.js';
import { publicProductDTO, resellerProductDTO } from '../../src/modules/products/serializer.js';

describe('order and pricing rules', () => {
  it('calculates reseller margin in integer paisa for quantity', () => {
    expect(calculateProfit([
      { basePricePaisa: 10000, sellingPricePaisa: 14500, quantity: 2 },
      { basePricePaisa: 8000, sellingPricePaisa: 9000, quantity: 1 },
    ])).toBe(10000);
  });

  it('accepts valid order progression and rejects skipping states', () => {
    expect(() => assertOrderTransition(OrderStatus.PENDING, OrderStatus.CONFIRMED)).not.toThrow();
    expect(() => assertOrderTransition(OrderStatus.PENDING, OrderStatus.DELIVERED)).toThrow();
    expect(() => assertOrderTransition(OrderStatus.DELIVERED, OrderStatus.CANCELLED)).toThrow();
  });

  it('serializes a public product without internal pricing fields', () => {
    const dto = publicProductDTO({
      id: 'p1', title: 'Sample', slug: 'sample', description: '', images: [], category: 'Demo',
      variants: [], stock: 2, basePricePaisa: 100, retailPricePaisa: 200, minPricePaisa: 150,
      active: true, sourceId: 'source', createdAt: new Date(), updatedAt: new Date(),
    });
    expect(dto).toHaveProperty('retailPricePaisa', 200);
    expect(dto).not.toHaveProperty('basePricePaisa');
    expect(dto).not.toHaveProperty('minPricePaisa');
    expect(dto).not.toHaveProperty('profitPaisa');
    expect(resellerProductDTO({
      id: 'p1', title: 'Sample', slug: 'sample', description: '', images: [], category: 'Demo',
      variants: [], stock: 2, basePricePaisa: 100, retailPricePaisa: 200, minPricePaisa: 150,
      active: true, sourceId: 'source', createdAt: new Date(), updatedAt: new Date(),
    }, 250)).toHaveProperty('sellingPricePaisa', 250);
    expect(Role.RESELLER).toBe('RESELLER');
  });
});
