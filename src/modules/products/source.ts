import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

export type SourceProduct = {
  sourceId: string;
  title: string;
  description: string;
  images: string[];
  category: string;
  variants: unknown[];
  stock: number;
  basePricePaisa: number;
  retailPricePaisa: number;
};

export interface ProductSource {
  fetchProducts(): Promise<SourceProduct[]>;
}

function toPaisa(value: unknown, field: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error(`Invalid product ${field}`);
  return Math.round(amount * 100);
}

function toStock(value: unknown): number {
  const stock = Number(value ?? 0);
  if (!Number.isFinite(stock) || stock < 0) throw new Error('Invalid product stock');
  return Math.trunc(stock);
}

export function mapMohasagorProduct(input: unknown): SourceProduct {
  if (!input || typeof input !== 'object') throw new Error('Invalid Mohasagor product record');
  const record = input as Record<string, unknown>;
  const sourceId = String(record.id ?? record.product_id ?? '');
  const title = String(record.name ?? record.title ?? '').trim();
  if (!sourceId || !title) throw new Error('Mohasagor product is missing id or name/title');
  const imagesInput = record.images ?? record.image;
  const images = Array.isArray(imagesInput)
    ? imagesInput.map((image) => typeof image === 'string' ? image : String((image as Record<string, unknown>)?.url ?? '')).filter(Boolean)
    : typeof imagesInput === 'string' && imagesInput ? [imagesInput] : [];
  return {
    sourceId,
    title,
    description: String(record.description ?? ''),
    images,
    category: String(record.category_name ?? record.category ?? 'Uncategorized'),
    variants: Array.isArray(record.variants) ? record.variants : [],
    stock: toStock(record.stock ?? record.quantity),
    basePricePaisa: toPaisa(record.wholesale_price ?? record.base_price ?? record.price, 'wholesale price'),
    retailPricePaisa: toPaisa(record.retail_price ?? record.suggested_retail_price ?? record.price, 'retail price'),
  };
}

export class MohasagorProductSource implements ProductSource {
  async fetchProducts(): Promise<SourceProduct[]> {
    if (!env.MOHASAGOR_API_URL || !env.MOHASAGOR_API_KEY || !env.MOHASAGOR_API_SECRET) {
      throw new AppError(503, 'Mohasagor API URL and credentials are required when PRODUCT_SOURCE=mohasagor', 'SOURCE_NOT_CONFIGURED');
    }
    const response = await fetch(env.MOHASAGOR_API_URL, {
      headers: {
        Accept: 'application/json',
        'X-API-KEY': env.MOHASAGOR_API_KEY,
        'X-API-SECRET': env.MOHASAGOR_API_SECRET,
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new AppError(502, `Product source returned HTTP ${response.status}`, 'SOURCE_ERROR');
    const payload: unknown = await response.json();
    const rows = Array.isArray(payload)
      ? payload
      : payload && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).data)
        ? (payload as { data: unknown[] }).data
        : null;
    if (!rows) throw new AppError(502, 'Product source response must be an array or contain a data array', 'SOURCE_FORMAT_ERROR');
    try {
      return rows.map(mapMohasagorProduct);
    } catch (error) {
      logger.error({ err: error }, 'Unable to map Mohasagor product response');
      throw new AppError(502, 'Product source returned an unsupported product format', 'SOURCE_FORMAT_ERROR');
    }
  }
}

export class MockProductSource implements ProductSource {
  async fetchProducts(): Promise<SourceProduct[]> {
    return [
      {
        sourceId: 'demo-cotton-panjabi',
        title: 'Classic Cotton Panjabi',
        description: 'Comfortable cotton panjabi in multiple sizes.',
        images: ['https://example.invalid/products/panjabi.jpg'],
        category: 'Menswear',
        variants: [{ name: 'Size', options: ['M', 'L', 'XL'] }, { name: 'Color', options: ['Black', 'Navy'] }],
        stock: 100,
        basePricePaisa: 85000,
        retailPricePaisa: 120000,
      },
      {
        sourceId: 'demo-canvas-bag',
        title: 'Everyday Canvas Bag',
        description: 'Reusable canvas shopping bag.',
        images: ['https://example.invalid/products/canvas-bag.jpg'],
        category: 'Accessories',
        variants: [{ name: 'Color', options: ['Natural', 'Olive'] }],
        stock: 60,
        basePricePaisa: 35000,
        retailPricePaisa: 55000,
      },
    ];
  }
}

export function productSource(): ProductSource {
  return env.PRODUCT_SOURCE === 'mohasagor' ? new MohasagorProductSource() : new MockProductSource();
}
