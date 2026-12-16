import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    product: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    orderItem: {
      aggregate: vi.fn(),
    },
  },
  getResellApiProduct: vi.fn(),
  listResellApiProducts: vi.fn(),
}));

vi.mock('../../src/db/prisma.js', () => ({ prisma: mocks.prisma }));
vi.mock('../../src/modules/resellapi/service.js', () => ({
  getResellApiProduct: mocks.getResellApiProduct,
  listResellApiProducts: mocks.listResellApiProducts,
}));

import { ensureResellApiOrderProduct } from '../../src/modules/products/service.js';

const supplierProduct = {
  id: 7,
  source: 'easydrop',
  slug: 'easydrop-3420',
  name: 'Tangail cotton saree',
  dropshipper_price: 900,
  suggested_price: 1200,
  stock_status: 'in_stock',
  stock_qty: 5,
  categories: ['Women Clothing'],
  description_html: '<p>১৩.৫ হাত শাড়ি<br>৪৭ ইঞ্চি বহর</p>',
};

const productRecord = {
  id: 'product-7',
  sourceId: 'resellapi:easydrop:7',
  title: 'Tangail cotton saree',
  slug: 'tangail-cotton-saree-hop-7',
  description: '১৩.৫ হাত শাড়ি\n৪৭ ইঞ্চি বহর',
  images: [],
  category: 'Women Clothing',
  variants: [],
  stock: 5,
  basePricePaisa: 90000,
  retailPricePaisa: 120000,
  minPricePaisa: 90000,
  active: true,
  sourceAvailable: true,
};

describe('ensure ResellAPI order product', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getResellApiProduct.mockResolvedValue(supplierProduct);
    mocks.prisma.product.findUnique.mockResolvedValue(null);
    mocks.prisma.orderItem.aggregate.mockResolvedValue({ _sum: { quantity: 0 } });
    mocks.prisma.product.upsert.mockResolvedValue(productRecord);
  });

  it('creates only the selected source product with its actual supplier metadata', async () => {
    await ensureResellApiOrderProduct('easydrop-3420');

    expect(mocks.prisma.product.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { sourceId: 'resellapi:easydrop:7' },
      create: expect.objectContaining({
        sourceId: 'resellapi:easydrop:7',
        description: '১৩.৫ হাত শাড়ি\n৪৭ ইঞ্চি বহর',
        category: 'Women Clothing',
        stock: 5,
        basePricePaisa: 90000,
      }),
    }));
    expect(mocks.prisma.product.upsert).toHaveBeenCalledTimes(1);
  });

  it('refreshes only the requested product and subtracts active-order reservations', async () => {
    mocks.prisma.product.findUnique.mockResolvedValue({
      ...productRecord,
      basePricePaisa: 90000,
      minPricePaisa: 110000,
    });
    mocks.prisma.orderItem.aggregate.mockResolvedValue({ _sum: { quantity: 2 } });

    await ensureResellApiOrderProduct('easydrop-3420');

    expect(mocks.prisma.orderItem.aggregate).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ productId: 'product-7' }),
    }));
    expect(mocks.prisma.product.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ stock: 3, minPricePaisa: 110000 }),
    }));
  });

  it('does not create unavailable or intentionally inactive products', async () => {
    mocks.getResellApiProduct.mockResolvedValue({
      ...supplierProduct,
      stock_status: 'out_of_stock',
      stock_qty: 0,
    });
    await expect(ensureResellApiOrderProduct('easydrop-3420')).rejects.toThrow();
    expect(mocks.prisma.product.upsert).not.toHaveBeenCalled();

    mocks.getResellApiProduct.mockResolvedValue(supplierProduct);
    mocks.prisma.product.findUnique.mockResolvedValue({ ...productRecord, active: false });
    await expect(ensureResellApiOrderProduct('easydrop-3420')).rejects.toThrow();
    expect(mocks.prisma.product.upsert).not.toHaveBeenCalled();
  });
});
