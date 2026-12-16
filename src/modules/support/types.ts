import type { SupportTicketStatus } from '@prisma/client';

export type TicketListQuery = {
  page: number;
  limit: number;
  status?: SupportTicketStatus;
};
