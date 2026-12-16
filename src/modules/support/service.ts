import { Role, SupportTicketStatus } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';

const ticketInclude = {
  messages: {
    orderBy: { createdAt: 'asc' as const },
    include: { sender: { select: { id: true, name: true, role: true } } },
  },
  user: { select: { id: true, name: true } },
};

export async function listTickets(user: { id: string; role: Role }, page: number, limit: number, status?: SupportTicketStatus) {
  const where = {
    ...(user.role === Role.ADMIN ? {} : { userId: user.id }),
    ...(status ? { status } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.supportTicket.findMany({
      where,
      select: { id: true, subject: true, category: true, status: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' }, ...pagination(page, limit),
    }),
    prisma.supportTicket.count({ where }),
  ]);
  return { items, page, limit, total, pages: Math.ceil(total / limit) };
}

export async function createTicket(userId: string, input: { subject: string; category: string; message: string }) {
  return prisma.supportTicket.create({
    data: {
      userId, subject: input.subject, category: input.category,
      messages: { create: { senderId: userId, body: input.message } },
    },
    include: ticketInclude,
  });
}

export async function getTicket(id: string, user: { id: string; role: Role }) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, include: ticketInclude });
  if (!ticket) throw notFound('Support ticket not found');
  if (user.role !== Role.ADMIN && ticket.userId !== user.id) throw forbidden();
  return ticket;
}

export async function addTicketMessage(id: string, user: { id: string; role: Role }, body: string) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw notFound('Support ticket not found');
    if (user.role !== Role.ADMIN && ticket.userId !== user.id) throw forbidden();
    if (ticket.status === SupportTicketStatus.CLOSED) throw badRequest('This ticket is closed');
    const nextStatus = user.role === Role.ADMIN
      ? SupportTicketStatus.IN_PROGRESS
      : ticket.status === SupportTicketStatus.RESOLVED ? SupportTicketStatus.OPEN : ticket.status;
    await tx.supportTicketMessage.create({ data: { ticketId: id, senderId: user.id, body } });
    return tx.supportTicket.update({
      where: { id },
      data: { status: nextStatus },
      include: ticketInclude,
    });
  });
}

export async function updateTicketStatus(id: string, status: SupportTicketStatus, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw notFound('Support ticket not found');
    const updated = await tx.supportTicket.update({ where: { id }, data: { status }, include: ticketInclude });
    await tx.auditLog.create({
      data: { actorId, action: `SUPPORT_TICKET_${status}`, entity: 'SupportTicket', entityId: id },
    });
    return updated;
  });
}
