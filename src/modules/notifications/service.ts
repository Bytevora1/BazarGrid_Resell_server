import { prisma } from '../../db/prisma.js';
import { notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';

export async function listNotifications(userId: string, page: number, limit: number, unreadOnly?: boolean) {
  const where = { userId, ...(unreadOnly ? { readAt: null } : {}) };
  const [items, total] = await prisma.$transaction([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...pagination(page, limit) }),
    prisma.notification.count({ where }),
  ]);
  return { items, page, limit, total, pages: Math.ceil(total / limit) };
}

export async function markRead(userId: string, id: string) {
  const updated = await prisma.notification.updateMany({
    where: { id, userId }, data: { readAt: new Date() },
  });
  if (!updated.count) throw notFound('Notification not found');
  return { id, read: true };
}
