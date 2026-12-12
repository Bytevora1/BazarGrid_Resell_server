import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { allowRoles, authenticate, optionalAuthenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { addCartItemSchema, quoteSchema } from './schema.js';
import { cartCheckoutSchema } from '../orders/schema.js';

export const cartRoutes = Router();
cartRoutes.post('/quote', optionalAuthenticate, validate(quoteSchema), controller.quote);
cartRoutes.get('/', authenticate, allowRoles(Role.CUSTOMER, Role.RESELLER), controller.get);
cartRoutes.post('/items', authenticate, allowRoles(Role.CUSTOMER, Role.RESELLER), validate(addCartItemSchema), controller.add);
cartRoutes.post('/checkout', authenticate, allowRoles(Role.CUSTOMER, Role.RESELLER), validate(cartCheckoutSchema), controller.checkout);
cartRoutes.delete('/items/:productId', authenticate, allowRoles(Role.CUSTOMER, Role.RESELLER), validate(z.object({ productId: z.string().min(1) }), 'params'), controller.remove);
