import { Role } from '@prisma/client';
import { Router } from 'express';
import { allowRoles, authenticate, requireApprovedReseller } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import {
  createTicketSchema,
  ticketIdSchema,
  ticketListSchema,
  ticketMessageSchema,
  ticketStatusSchema,
} from './schema.js';

export const supportRoutes = Router();
supportRoutes.use(authenticate);
supportRoutes.get('/tickets', allowRoles(Role.ADMIN, Role.RESELLER), validate(ticketListSchema, 'query'), controller.list);
supportRoutes.post('/tickets', requireApprovedReseller, validate(createTicketSchema), controller.create);
supportRoutes.get('/tickets/:id', allowRoles(Role.ADMIN, Role.RESELLER), validate(ticketIdSchema, 'params'), controller.get);
supportRoutes.post('/tickets/:id/messages', allowRoles(Role.ADMIN, Role.RESELLER), validate(ticketIdSchema, 'params'), validate(ticketMessageSchema), controller.reply);
supportRoutes.patch('/tickets/:id/status', allowRoles(Role.ADMIN), validate(ticketIdSchema, 'params'), validate(ticketStatusSchema), controller.updateStatus);
