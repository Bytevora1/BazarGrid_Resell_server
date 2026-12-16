import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { forgotSchema, loginSchema, profileSchema, refreshSchema, registerSchema, resellerRegisterSchema, resetSchema } from './schema.js';

export const authRoutes = Router();
const authLimit = rateLimit({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
authRoutes.post('/register', authLimit, validate(registerSchema), controller.register);
authRoutes.post('/register/reseller', authLimit, validate(resellerRegisterSchema), controller.registerReseller);
authRoutes.post('/login', authLimit, validate(loginSchema), controller.login);
authRoutes.post('/admin/login', authLimit, validate(loginSchema), controller.loginAdmin);
authRoutes.post('/refresh', authLimit, validate(refreshSchema), controller.refresh);
authRoutes.post('/logout', authenticate, validate(refreshSchema), controller.logout);
authRoutes.post('/forgot-password', authLimit, validate(forgotSchema), controller.forgot);
authRoutes.post('/reset-password', authLimit, validate(resetSchema), controller.reset);
authRoutes.get('/me', authenticate, controller.profile);
authRoutes.patch('/me', authenticate, validate(profileSchema), controller.updateProfile);
