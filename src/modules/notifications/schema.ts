import { z } from 'zod';
import { paginationSchema } from '../../lib/pagination.js';
export const notificationListSchema = paginationSchema.extend({ unreadOnly: z.coerce.boolean().optional() });
export type NotificationListQuery = z.infer<typeof notificationListSchema>;
