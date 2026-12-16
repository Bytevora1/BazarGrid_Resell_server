import { z } from 'zod';
import { paginationSchema } from '../../lib/pagination.js';

export const favoriteListSchema = paginationSchema.pick({ page: true, limit: true });
export const adAccountSchema = z.object({
  platform: z.enum(['FACEBOOK', 'INSTAGRAM', 'TIKTOK', 'YOUTUBE', 'OTHER']),
  accountName: z.string().trim().min(2).max(80),
  accountUrl: z.string().trim().url().max(500).refine(
    (value) => /^https?:\/\//i.test(value),
    'Account URL must use HTTP or HTTPS',
  ),
  accountId: z.string().trim().max(120).optional(),
});
export const resellerIdSchema = z.object({ id: z.string().min(1) });
