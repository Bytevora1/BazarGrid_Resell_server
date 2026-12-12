import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { allowRoles, authenticate, requireApprovedReseller } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { resellerListSchema, resellerStatusSchema, settingsSchema } from './schema.js';

export const adminRoutes = Router();
const idSchema = z.object({ id: z.string().min(1) });
adminRoutes.get('/dashboard', authenticate, allowRoles(Role.ADMIN), controller.dashboard);
adminRoutes.get('/resellers', authenticate, allowRoles(Role.ADMIN), validate(resellerListSchema, 'query'), controller.listResellers);
adminRoutes.patch('/resellers/:id/status', authenticate, allowRoles(Role.ADMIN), validate(idSchema, 'params'), validate(resellerStatusSchema), controller.changeResellerStatus);
adminRoutes.get('/settings', authenticate, allowRoles(Role.ADMIN), controller.settings);
adminRoutes.patch('/settings', authenticate, allowRoles(Role.ADMIN), validate(settingsSchema), controller.updateSettings);
adminRoutes.get('/reseller-dashboard', authenticate, requireApprovedReseller, controller.resellerDashboard);
