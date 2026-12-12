import { z } from 'zod';
import { PayoutMethod } from '@prisma/client';
import { paginationSchema } from '../../lib/pagination.js';
export const ledgerListSchema = paginationSchema.pick({ page: true, limit: true });

export const withdrawalRequestSchema = z.object({
  method: z.nativeEnum(PayoutMethod),
  accountNumber: z.string().trim().min(5).max(40),
  amountPaisa: z.number().int().positive(),
});
export const withdrawalUpdateSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'PAID']),
  transactionRef: z.string().trim().max(150).optional(),
  adminNote: z.string().trim().max(500).optional(),
});
export const withdrawalListSchema = paginationSchema.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'PAID']).optional(),
});
export type WithdrawalListQuery = z.infer<typeof withdrawalListSchema>;
