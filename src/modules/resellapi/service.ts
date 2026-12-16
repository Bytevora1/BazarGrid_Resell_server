import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import type { ProductListQuery } from './schema.js';

const API_BASE_URL = 'https://api.resellapi.com/api/v1';
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 100;
type ProductPage = {
  items: unknown[];
  meta: { total: number; page: number; limit: number; totalPages: number };
  message?: string;
};
const cache = new Map<string, { expiresAt: number; value: ProductPage }>();
const productDetailCache = new Map<string, { expiresAt: number; value: Record<string, unknown> }>();

function providerMessage(payload: unknown): { message: string; code?: string } {
  if (!payload || typeof payload !== 'object') return { message: 'ResellAPI request failed.' };
  const record = payload as Record<string, unknown>;
  return {
    message: typeof record.error === 'string' ? record.error : 'ResellAPI request failed.',
    ...(typeof record.code === 'string' ? { code: record.code } : {}),
  };
}

async function fetchProviderPayload(url: string): Promise<unknown> {
  if (!env.RESELLAPI_API_KEY) {
    throw new AppError(503, 'ResellAPI is not configured on this server.', 'RESELLAPI_NOT_CONFIGURED');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json', 'X-API-Key': env.RESELLAPI_API_KEY },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new AppError(502, 'Unable to reach ResellAPI. Please try again shortly.', 'RESELLAPI_UNAVAILABLE');
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AppError(502, 'ResellAPI returned an unreadable response.', 'RESELLAPI_INVALID_RESPONSE');
  }
  if (!response.ok) {
    const error = providerMessage(payload);
    if (error.code === 'SUBSCRIPTION_EXPIRED' || error.code === 'ACCOUNT_NOT_APPROVED') {
      throw new AppError(403, error.message, error.code);
    }
    if (error.code === 'QUOTA_EXCEEDED' || response.status === 429) {
      throw new AppError(429, error.message, error.code ?? 'RESELLAPI_QUOTA_EXCEEDED');
    }
    if (error.code === 'API_KEY_INVALID' || error.code === 'API_KEY_REVOKED' || error.code === 'API_KEY_EXPIRED') {
      throw new AppError(503, 'The configured ResellAPI key is invalid or expired.', 'RESELLAPI_KEY_INVALID');
    }
    throw new AppError(502, error.message, 'RESELLAPI_UPSTREAM_ERROR');
  }
  return payload;
}

export async function listResellApiProducts(query: ProductListQuery): Promise<ProductPage> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const url = `${API_BASE_URL}/products?${params.toString()}`;
  const cached = cache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const payload = await fetchProviderPayload(url);

  if (!payload || typeof payload !== 'object') {
    throw new AppError(502, 'ResellAPI returned an invalid response.', 'RESELLAPI_INVALID_RESPONSE');
  }
  const record = payload as Record<string, unknown>;
  const meta = record.meta as Record<string, unknown> | null;
  if (
    record.success !== true ||
    !Array.isArray(record.data) ||
    !meta ||
    typeof meta.total !== 'number' ||
    typeof meta.page !== 'number' ||
    typeof meta.limit !== 'number' ||
    typeof meta.total_pages !== 'number'
  ) {
    throw new AppError(502, 'ResellAPI returned an unsupported product response.', 'RESELLAPI_INVALID_RESPONSE');
  }

  const result: ProductPage = {
    items: record.data,
    meta: {
      total: meta.total,
      page: meta.page,
      limit: meta.limit,
      totalPages: meta.total_pages,
    },
    ...(typeof record.message === 'string' ? { message: record.message } : {}),
  };
  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [key, entry] of cache) {
      if (entry.expiresAt <= Date.now() || cache.size >= MAX_CACHE_ENTRIES) cache.delete(key);
    }
  }
  cache.set(url, { expiresAt: Date.now() + CACHE_TTL_MS, value: result });
  return result;
}

export async function getResellApiProduct(slug: string): Promise<Record<string, unknown>> {
  if (!slug.trim()) throw new AppError(400, 'A product slug is required.', 'RESELLAPI_PRODUCT_SLUG_REQUIRED');
  const url = `${API_BASE_URL}/products/${encodeURIComponent(slug)}`;
  const cached = productDetailCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const payload = await fetchProviderPayload(url);
  if (!payload || typeof payload !== 'object') {
    throw new AppError(502, 'ResellAPI returned an invalid product detail response.', 'RESELLAPI_INVALID_RESPONSE');
  }
  const record = payload as Record<string, unknown>;
  if (record.success !== true || !record.data || typeof record.data !== 'object' || Array.isArray(record.data)) {
    throw new AppError(502, 'ResellAPI returned an unsupported product detail response.', 'RESELLAPI_INVALID_RESPONSE');
  }
  const product = record.data as Record<string, unknown>;
  if (typeof product.name !== 'string' || typeof product.slug !== 'string') {
    throw new AppError(502, 'ResellAPI product details are missing a name or slug.', 'RESELLAPI_INVALID_RESPONSE');
  }
  if (productDetailCache.size >= MAX_CACHE_ENTRIES) {
    for (const [key, entry] of productDetailCache) {
      if (entry.expiresAt <= Date.now() || productDetailCache.size >= MAX_CACHE_ENTRIES) productDetailCache.delete(key);
    }
  }
  productDetailCache.set(url, { expiresAt: Date.now() + CACHE_TTL_MS, value: product });
  return product;
}
