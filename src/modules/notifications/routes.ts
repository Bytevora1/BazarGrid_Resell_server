import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { notificationListSchema } from './schema.js';

export const notificationRoutes = Router();
notificationRoutes.get('/', authenticate, validate(notificationListSchema, 'query'), controller.list);
notificationRoutes.patch('/:id/read', authenticate, validate(z.object({ id: z.string().min(1) }), 'params'), controller.markRead);
