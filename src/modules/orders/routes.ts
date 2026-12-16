import { Role } from '@prisma/client';
import { Router } from 'express';
import { allowRoles, authenticate, optionalAuthenticate, requireApprovedReseller } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { checkoutSchema, orderListSchema, providerOrderSchema, resellerOrderSchema, statusSchema } from './schema.js';
import { z } from 'zod';
import { createMohasagorOrder, getMohasagorOrderStatus } from './courier-provider.js';

const idSchema = z.object({ id: z.string().min(1) });
export const orderRoutes = Router();
orderRoutes.post('/provider/create', authenticate, allowRoles(Role.ADMIN, Role.RESELLER), validate(providerOrderSchema), (req, res, next) => {
  createMohasagorOrder(req.body).then((data) => res.json({ success: true, data, error: null })).catch(next);
});
orderRoutes.get('/provider/status', authenticate, allowRoles(Role.ADMIN, Role.RESELLER), (req, res, next) => {
  const invoiceNo = typeof req.query.invoice_no === 'string'
    ? req.query.invoice_no.split(',').map((value) => value.trim()).filter(Boolean)
    : [];
  getMohasagorOrderStatus(invoiceNo, req.user!.id, req.user!.role)
    .then((data) => res.json({ success: true, data, error: null }))
    .catch(next);
});
orderRoutes.post('/checkout', optionalAuthenticate, validate(checkoutSchema), controller.checkout);
orderRoutes.post('/reseller', authenticate, requireApprovedReseller, validate(resellerOrderSchema), controller.createResellerOrder);
orderRoutes.get('/', authenticate, allowRoles(Role.ADMIN, Role.RESELLER, Role.CUSTOMER), validate(orderListSchema, 'query'), controller.list);
orderRoutes.get('/:id/invoice', authenticate, allowRoles(Role.ADMIN, Role.RESELLER, Role.CUSTOMER), validate(idSchema, 'params'), controller.invoice);
orderRoutes.get('/:id', authenticate, allowRoles(Role.ADMIN, Role.RESELLER, Role.CUSTOMER), validate(idSchema, 'params'), controller.get);
orderRoutes.post('/:id/cancel', authenticate, requireApprovedReseller, validate(idSchema, 'params'), controller.cancel);
orderRoutes.patch('/:id/status', authenticate, allowRoles(Role.ADMIN), validate(idSchema, 'params'), validate(statusSchema), controller.changeStatus);
