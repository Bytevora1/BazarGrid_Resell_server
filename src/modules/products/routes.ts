import { Role } from '@prisma/client';
import { Router } from 'express';
import { allowRoles, authenticate, optionalAuthenticate, requireApprovedReseller } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { productIdSchema, productListSchema, productOverrideSchema, referralSchema, saveShopProductSchema, slugSchema } from './schema.js';

export const productRoutes = Router();
productRoutes.get('/', optionalAuthenticate, validate(productListSchema, 'query'), controller.list);
productRoutes.get('/best-sellers', controller.bestSellers);
productRoutes.get('/ref/:code', validate(referralSchema, 'params'), controller.validateReferral);
productRoutes.get('/:slug', optionalAuthenticate, validate(slugSchema, 'params'), controller.get);
productRoutes.post('/my-shop', authenticate, requireApprovedReseller, validate(saveShopProductSchema), controller.saveShopProduct);
productRoutes.post('/admin/sync', authenticate, allowRoles(Role.ADMIN), controller.sync);
productRoutes.get('/admin/source-health', authenticate, allowRoles(Role.ADMIN), controller.sourceHealth);
productRoutes.get('/admin/availability', authenticate, allowRoles(Role.ADMIN), controller.availability);
productRoutes.post('/admin/availability/sync', authenticate, allowRoles(Role.ADMIN), controller.syncAvailability);
productRoutes.get('/admin/cities', authenticate, allowRoles(Role.ADMIN), controller.cities);
productRoutes.patch('/admin/:id', authenticate, allowRoles(Role.ADMIN), validate(productIdSchema, 'params'), validate(productOverrideSchema), controller.override);
