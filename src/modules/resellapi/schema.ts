import { z } from 'zod';

export const productListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).default(30).transform((value) => Math.min(value, 100)),
  source: z.enum(['easydrop', 'dropshop', 'dropshippingbd', 'resellkori']).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  min_price: z.coerce.number().nonnegative().optional(),
  max_price: z.coerce.number().nonnegative().optional(),
  in_stock: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  search: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(['updated_at', 'price', 'dropshipper_price', 'name', 'first_seen_at']).default('updated_at'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).refine(
  (value) => value.min_price === undefined || value.max_price === undefined || value.min_price <= value.max_price,
  { message: 'min_price must not be greater than max_price', path: ['min_price'] },
);

export const productSlugSchema = z.object({
  slug: z.string().trim().min(1).max(200),
});

export type ProductListQuery = z.infer<typeof productListSchema>;
