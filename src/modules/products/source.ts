import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { getResellApiProduct, listResellApiProducts } from '../resellapi/service.js';

export type SourceProduct = {
  sourceId: string;
  title: string;
  description: string;
  images: string[];
  category: string;
  variants: unknown[];
  stock: number;
  available: boolean;
  updatedAt?: string;
  imageVersion?: string;
  videoUrl?: string;
  basePricePaisa: number;
  retailPricePaisa: number;
};

export interface ProductSource {
  fetchProducts(updatedSince?: string): Promise<SourceProduct[]>;
  fetchAvailability?(codes: string[]): Promise<unknown[]>;
  fetchCities?(): Promise<unknown>;
  createOrder?(body: unknown): Promise<unknown>;
  fetchOrderStatus?(invoiceNumbers: string[]): Promise<unknown>;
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

export function productDescriptionText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (entity, decimal: string) => {
      const codePoint = Number(decimal);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : entity;
    })
    .replace(/&#x([0-9a-f]+);/gi, (entity, hex: string) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : entity;
    })
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function productSizesFromDescription(description: string): string[] {
  const sizePattern = /^(?:XXS|XS|S|M|L|XL|XXL|XXXL|[2-9]XL|ONE\s*SIZE|FREE\s*SIZE|\d{2,3}(?:\s*(?:CM|EU))?|ছোট|মাঝারি|বড়|বড়)$/i;
  const sizes = new Set<string>();
  const listPattern = /(?:available\s+)?sizes?\s*(?:(?:are|is)\s*)?[:=-]\s*([^\n•;|.]+)/gi;
  for (const match of description.matchAll(listPattern)) {
    const list = match[1];
    if (!list) continue;
    for (const candidate of list.split(/,|\/|\||\band\b|&/i)) {
      const label = candidate.trim().replace(/[.:]+$/g, '');
      if (sizePattern.test(label)) sizes.add(label);
    }
  }
  const measurementPattern = /(?:^|[\n•])\s*(XXS|XXL|XXXL|XS|XL|S|M|L|[2-9]XL)\s*[-=:]\s*(?=(?:length|chest|waist|body|bust|লম্বা|বুক|কোমর)\b)/gim;
  for (const match of description.matchAll(measurementPattern)) {
    if (match[1]) sizes.add(match[1]);
  }
  return [...sizes];
}

function sourceDescription(record: Record<string, unknown>): string {
  const value = [
    record.description_html,
    record.details,
    record.description,
    record.short_description,
  ].find((candidate): candidate is string => typeof candidate === 'string' && candidate.trim().length > 0);
  return productDescriptionText(value);
}

export function mapMohasagorProduct(input: unknown): SourceProduct {
  if (!input || typeof input !== 'object') throw new Error('Invalid Mohasagor product record');
  const record = input as Record<string, unknown>;
  const sourceId = String(record.product_code ?? record.id ?? record.product_id ?? '');
  const title = String(record.name ?? record.title ?? '').trim();
  if (!sourceId || !title) throw new Error('Mohasagor product is missing id or name/title');
  const nativeImages = record.product_images;
  const imagesInput = (Array.isArray(nativeImages)
    ? nativeImages.map((image) => typeof image === 'object' && image
      ? (image as Record<string, unknown>).product_image
      : undefined)
    : undefined) ?? record.images ?? record.image;
  const images = Array.isArray(imagesInput)
    ? imagesInput.map((image) => typeof image === 'string' ? image : String((image as Record<string, unknown>)?.url ?? '')).filter(Boolean)
    : typeof record.thumbnail_img === 'string'
      ? [record.thumbnail_img]
      : typeof imagesInput === 'string' && imagesInput ? [imagesInput] : [];
  return {
    sourceId,
    title,
    description: sourceDescription(record),
    images,
    category: String(record.category_name ?? record.category ?? 'Uncategorized'),
    variants: Array.isArray(record.product_variants)
      ? record.product_variants
      : Array.isArray(record.variants) ? record.variants : [],
    stock: typeof record.in_stock === 'boolean'
      ? (record.in_stock ? toStock(record.stock ?? record.quantity ?? 100) : 0)
      : toStock(record.stock ?? record.quantity),
    available: record.available !== false,
    updatedAt: typeof record.updated_at === 'string' ? record.updated_at : undefined,
    imageVersion: typeof record.image_version === 'string' ? record.image_version : undefined,
    videoUrl: typeof record.video_url === 'string' ? record.video_url : undefined,
    basePricePaisa: toPaisa(record.wholesale_price ?? record.base_price ?? record.sale_price ?? record.price, 'sale/wholesale price'),
    retailPricePaisa: toPaisa(record.retail_price ?? record.suggested_retail_price ?? record.price, 'retail price'),
  };
}

function resellApiImage(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value, 'https://api.resellapi.com');
    return url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function resellApiPrice(values: unknown[], field: string): number {
  const value = values.find((item) => item !== undefined && item !== null && item !== '');
  if (value === undefined) throw new Error(`Missing ResellAPI product ${field}`);
  return toPaisa(value, field);
}

export function mapResellApiProduct(input: unknown): SourceProduct {
  if (!input || typeof input !== 'object') throw new Error('Invalid ResellAPI product record');
  const record = input as Record<string, unknown>;
  const id = String(record.id ?? '').trim();
  const source = String(record.source ?? '').trim();
  const title = String(record.name ?? '').trim();
  if (!id || !source || !title) throw new Error('ResellAPI product is missing id, source, or name');

  const pricing = record.pricing && typeof record.pricing === 'object'
    ? record.pricing as Record<string, unknown>
    : {};
  const extraData = record.extra_data && typeof record.extra_data === 'object'
    ? record.extra_data as Record<string, unknown>
    : {};
  if (
    record.dropshipper_price == null &&
    pricing.reseller_price == null &&
    extraData.reseller_price == null &&
    extraData.reselling_price == null &&
    record.selling_price == null &&
    record.regular_price == null
  ) {
    throw new AppError(
      502,
      'ResellAPI product is missing a reseller or selling price field.',
      'RESELLAPI_REQUIRED_FIELD_HIDDEN',
    );
  }
  const imageValues = [
    ...(Array.isArray(record.images) ? record.images : []),
    ...(Array.isArray(record.remote_images) ? record.remote_images : []),
    record.image_url,
  ];
  const images = [...new Set(imageValues.map(resellApiImage).filter((image): image is string => Boolean(image)))];
  const description = sourceDescription(record);
  const sourceVariants = Array.isArray(record.product_variants) ? record.product_variants : [];
  const variants = [
    ...sourceVariants,
    ...productSizesFromDescription(description).map((size) => ({
      attribute: 'Size',
      variant: size,
      optionLabel: size,
      sizeName: size,
    })),
  ];
  const categoryPath = Array.isArray(record.categories)
    ? record.categories.filter((category): category is string => typeof category === 'string' && category.trim().length > 0)
    : [];
  const stockStatus = record.stock_status;
  const stock = record.stock_qty === undefined || record.stock_qty === null
    ? (stockStatus === 'in_stock' ? 100 : 0)
    : toStock(record.stock_qty);
  const available = stock > 0 && stockStatus !== 'out_of_stock';
  const basePricePaisa = resellApiPrice([
    record.dropshipper_price,
    pricing.reseller_price,
    extraData.reseller_price,
    extraData.reselling_price,
    record.selling_price,
    record.regular_price,
  ], 'supplier price');
  const retailPricePaisa = resellApiPrice([
    record.suggested_price,
    record.regular_price,
    record.selling_price,
    record.dropshipper_price,
    pricing.reseller_price,
  ], 'retail price');
  const updatedAt = typeof record.updated_at === 'string' && !Number.isNaN(Date.parse(record.updated_at))
    ? record.updated_at
    : undefined;

  return {
    sourceId: `resellapi:${source}:${id}`,
    title,
    description,
    images,
    category: categoryPath.length
      ? categoryPath.join(' > ')
      : typeof record.category === 'string' && record.category.trim() ? record.category.trim() : 'Uncategorized',
    variants,
    stock,
    available,
    updatedAt,
    basePricePaisa,
    retailPricePaisa,
  };
}

export function resellerResellApiProductDetails(input: unknown) {
  if (!input || typeof input !== 'object') throw new AppError(502, 'ResellAPI product details are invalid.', 'RESELLAPI_INVALID_RESPONSE');
  const record = input as Record<string, unknown>;
  if (
    (typeof record.id !== 'string' && typeof record.id !== 'number') ||
    typeof record.source !== 'string' ||
    typeof record.slug !== 'string' ||
    typeof record.name !== 'string'
  ) {
    throw new AppError(502, 'ResellAPI product details are missing identifiers.', 'RESELLAPI_INVALID_RESPONSE');
  }
  const description = sourceDescription(record);
  const variants = [
    ...(Array.isArray(record.product_variants) ? record.product_variants : []),
    ...productSizesFromDescription(description).map((size) => ({
      attribute: 'Size',
      variant: size,
      optionLabel: size,
      sizeName: size,
    })),
  ];
  const categories = Array.isArray(record.categories)
    ? record.categories.filter((category): category is string => typeof category === 'string')
    : [];
  const images = Array.isArray(record.images)
    ? record.images.filter((image): image is string => typeof image === 'string')
    : [];
  return {
    id: record.id,
    source: record.source,
    slug: record.slug,
    sku: typeof record.sku === 'string' ? record.sku : null,
    name: record.name,
    description,
    short_description: typeof record.short_description === 'string' ? record.short_description : null,
    regular_price: typeof record.regular_price === 'string' || typeof record.regular_price === 'number' ? record.regular_price : null,
    suggested_price: typeof record.suggested_price === 'string' || typeof record.suggested_price === 'number' ? record.suggested_price : null,
    selling_price: typeof record.selling_price === 'string' || typeof record.selling_price === 'number' ? record.selling_price : null,
    stock_status: typeof record.stock_status === 'string' ? record.stock_status : null,
    stock_qty: typeof record.stock_qty === 'number' ? record.stock_qty : null,
    rating: typeof record.rating === 'string' || typeof record.rating === 'number' ? record.rating : null,
    verified: typeof record.verified === 'boolean' ? record.verified : null,
    product_variants: variants,
    category: typeof record.category === 'string' ? record.category : null,
    categories,
    image_url: typeof record.image_url === 'string' ? record.image_url : null,
    images,
  };
}

export async function fetchResellApiProducts(): Promise<{ products: SourceProduct[]; message?: string }> {
  const query = { limit: 100, sort: 'updated_at' as const, order: 'desc' as const };
  const firstPage = await listResellApiProducts({ ...query, page: 1 });
  const records = [...firstPage.items];
  for (let page = 2; page <= firstPage.meta.totalPages; page++) {
    const result = await listResellApiProducts({ ...query, page });
    records.push(...result.items);
  }
  try {
    const products = await mapWithConcurrency(records, 4, async (item) => {
      if (!item || typeof item !== 'object') throw new Error('ResellAPI product record is invalid');
      const record = item as Record<string, unknown>;
      if (typeof record.slug !== 'string' || !record.slug.trim()) {
        throw new Error('ResellAPI product is missing slug for detail lookup');
      }
      const details = await getResellApiProduct(record.slug);
      if (String(details.id) !== String(record.id) || details.source !== record.source) {
        throw new Error(`ResellAPI details did not match product ${String(record.id)}`);
      }
      return mapResellApiProduct({
        ...record,
        ...details,
        categories: Array.isArray(details.categories) && details.categories.length ? details.categories : record.categories,
        images: Array.isArray(details.images) && details.images.length ? details.images : record.images,
        image_url: details.image_url ?? record.image_url,
        extra_data: details.extra_data ?? record.extra_data,
      });
    });
    return { products, ...(firstPage.message ? { message: firstPage.message } : {}) };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, 'Unable to map ResellAPI product response');
    throw new AppError(502, 'ResellAPI returned an unsupported product format.', 'RESELLAPI_INVALID_RESPONSE');
  }
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, map: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await map(items[index]!);
    }
  }));
  return results;
}

export class MohasagorProductSource implements ProductSource {
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async authenticatedFetch(path: string, includeSecret = true): Promise<unknown> {
    const response = await fetch(`https://mohasagor.com${path}`, {
      headers: {
        Accept: 'application/json',
        'api-key': env.MOHASAGOR_API_KEY ?? '',
        ...(includeSecret ? { 'secret-key': env.MOHASAGOR_API_SECRET ?? '' } : {}),
      },
      signal: AbortSignal.timeout(15000),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (response.status === 429) throw new AppError(429, 'Rate limit exceeded. Wait one minute before retrying.', 'MOHASAGOR_RATE_LIMIT');
    if (response.status === 401) throw new AppError(401, 'Invalid Mohasagor API credentials.', 'MOHASAGOR_UNAUTHORIZED');
    if (response.status === 403) throw new AppError(403, 'Mohasagor reseller identity does not match the API key.', 'MOHASAGOR_FORBIDDEN');
    if (response.status === 422) throw new AppError(422, 'codes or invoice_no is required.', 'MOHASAGOR_BAD_REQUEST');
    if (!response.ok) {
      const message = payload && typeof payload === 'object'
        ? String((payload as Record<string, unknown>).message ?? 'Mohasagor API request failed')
        : 'Mohasagor API request failed';
      throw new AppError(502, message, 'SOURCE_ERROR');
    }
    return payload;
  }

  async fetchProducts(updatedSince?: string): Promise<SourceProduct[]> {
    if (!env.MOHASAGOR_API_URL || !env.MOHASAGOR_API_KEY || !env.MOHASAGOR_API_SECRET) {
      throw new AppError(503, 'Mohasagor API URL and credentials are required when PRODUCT_SOURCE=mohasagor', 'SOURCE_NOT_CONFIGURED');
    }
    const all: SourceProduct[] = [];
    let page = 1;
    let lastPage = 1;
    do {
      const separator = env.MOHASAGOR_API_URL.includes('?') ? '&' : '?';
      const params = new URLSearchParams({ page: String(page) });
      if (updatedSince) params.set('updated_since', updatedSince);
      const response = await fetch(`${env.MOHASAGOR_API_URL}${separator}${params.toString()}`, {
        headers: {
          Accept: 'application/json',
          'api-key': env.MOHASAGOR_API_KEY,
          'secret-key': env.MOHASAGOR_API_SECRET,
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new AppError(502, `Product source returned HTTP ${response.status}`, 'SOURCE_ERROR');
      const payload = await response.json() as Record<string, unknown>;
      const rows = Array.isArray(payload.products)
        ? payload.products
        : Array.isArray(payload.data)
          ? payload.data
          : Array.isArray(payload)
            ? payload
            : null;
      if (!rows) throw new AppError(502, 'Product source response must contain a products/data array', 'SOURCE_FORMAT_ERROR');
      try {
        all.push(...rows.map(mapMohasagorProduct));
      } catch (error) {
        logger.error({ err: error }, 'Unable to map Mohasagor product response');
        throw new AppError(502, 'Product source returned an unsupported product format', 'SOURCE_FORMAT_ERROR');
      }
      lastPage = Number(payload.last_page ?? 1);
      if (page < lastPage) await this.sleep(15000);
      page++;
    } while (page <= lastPage);
    return all;
  }

  async fetchAvailability(codes: string[]): Promise<unknown[]> {
    if (!codes.length) return [];
    const unique = [...new Set(codes.map((code) => code.trim()).filter(Boolean))].slice(0, 100);
    const payload = await this.authenticatedFetch(`/api/reseller/product/availability?codes=${encodeURIComponent(unique.join(','))}`);
    const record = payload as Record<string, unknown>;
    return Array.isArray(record.data) ? record.data : [];
  }

  async fetchCities(): Promise<unknown> {
    return this.authenticatedFetch('/api/reseller/cities');
  }

  async createOrder(body: unknown): Promise<unknown> {
    const response = await fetch('https://mohasagor.com/api/reseller/order/store', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'api-key': env.MOHASAGOR_API_KEY ?? '',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (response.status === 429) throw new AppError(429, 'Rate limit exceeded. Wait one minute before retrying.', 'MOHASAGOR_RATE_LIMIT');
    if (response.status === 401) throw new AppError(401, 'Invalid Mohasagor API key.', 'MOHASAGOR_UNAUTHORIZED');
    if (response.status === 403) throw new AppError(403, 'reseller_id does not match the API key.', 'MOHASAGOR_FORBIDDEN');
    if (!response.ok) {
      const message = payload && typeof payload === 'object'
        ? String((payload as Record<string, unknown>).message ?? 'Mohasagor order creation failed')
        : 'Mohasagor order creation failed';
      throw new AppError(502, message, 'SOURCE_ERROR');
    }
    return payload;
  }

  async fetchOrderStatus(invoiceNumbers: string[]): Promise<unknown> {
    if (!invoiceNumbers.length) return { status: false, message: 'invoice_no is required' };
    const unique = [...new Set(invoiceNumbers.map((value) => value.trim()).filter(Boolean))].slice(0, 50);
    return this.authenticatedFetch(`/api/reseller/order/status?invoice_no=${encodeURIComponent(unique.join(','))}`);
  }
}

export class MockProductSource implements ProductSource {
  async fetchProducts(): Promise<SourceProduct[]> {
    return [
      {
        sourceId: 'demo-cotton-panjabi',
        title: 'Classic Cotton Panjabi',
        description: 'Comfortable cotton panjabi in multiple sizes.',
        images: ['/placeholder.svg'],
        category: 'Menswear',
        variants: [{ name: 'Size', options: ['M', 'L', 'XL'] }, { name: 'Color', options: ['Black', 'Navy'] }],
        stock: 100,
        available: true,
        basePricePaisa: 85000,
        retailPricePaisa: 120000,
      },
      {
        sourceId: 'demo-canvas-bag',
        title: 'Everyday Canvas Bag',
        description: 'Reusable canvas shopping bag.',
        images: ['/placeholder.svg'],
        category: 'Accessories',
        variants: [{ name: 'Color', options: ['Natural', 'Olive'] }],
        stock: 60,
        available: true,
        basePricePaisa: 35000,
        retailPricePaisa: 55000,
      },
    ];
  }
}

export function productSource(): ProductSource {
  return env.PRODUCT_SOURCE === 'mohasagor' ? new MohasagorProductSource() : new MockProductSource();
}
