import { z } from 'zod';
import { paginationSchema } from '../../lib/pagination.js';

export const resellerListSchema = paginationSchema.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']).optional(),
  search: z.string().max(100).optional(),
});
export const resellerLedgerSchema = paginationSchema;
export type ResellerLedgerQuery = z.infer<typeof resellerLedgerSchema>;
export const resellerStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
  note: z.string().trim().max(500).optional(),
});
export const settingsSchema = z.object({
  deliveryInsideDhakaPaisa: z.number().int().nonnegative().optional(),
  deliveryOutsideDhakaPaisa: z.number().int().nonnegative().optional(),
  minWithdrawalPaisa: z.number().int().positive().optional(),
  syncIntervalMinutes: z.number().int().min(1).max(1440).optional(),
  resellerHeroImageUrls: z.array(
    z.string().trim().url().refine((url) => /^https?:\/\//i.test(url), 'Image URLs must use HTTP or HTTPS'),
  ).max(6).optional(),
}).refine((value) => Object.keys(value).length > 0);
export type ResellerListQuery = z.infer<typeof resellerListSchema>;
