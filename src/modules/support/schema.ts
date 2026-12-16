import { SupportTicketStatus } from '@prisma/client';
import { z } from 'zod';
import { paginationSchema } from '../../lib/pagination.js';

export const ticketListSchema = paginationSchema.pick({ page: true, limit: true }).extend({
  status: z.nativeEnum(SupportTicketStatus).optional(),
});
export const ticketIdSchema = z.object({ id: z.string().min(1) });
export const createTicketSchema = z.object({
  subject: z.string().trim().min(5).max(120),
  category: z.enum(['ORDER', 'PAYMENT', 'PRODUCT', 'ACCOUNT', 'OTHER']),
  message: z.string().trim().min(10).max(5000),
});
export const ticketMessageSchema = z.object({ message: z.string().trim().min(1).max(5000) });
export const ticketStatusSchema = z.object({ status: z.nativeEnum(SupportTicketStatus) });
