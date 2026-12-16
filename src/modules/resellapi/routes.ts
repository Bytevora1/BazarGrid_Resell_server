import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate, requireApprovedReseller } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { productListSchema, productSlugSchema } from './schema.js';

export const resellApiRoutes = Router();

resellApiRoutes.post(
  '/products/:slug/ensure-orderable',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  authenticate,
  requireApprovedReseller,
  validate(productSlugSchema, 'params'),
  controller.ensureOrderableProduct,
);
resellApiRoutes.get(
  '/products',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({
      success: false,
      data: null,
      error: { code: 'RATE_LIMITED', message: 'Too many catalog requests. Please try again later.' },
    }),
  }),
  validate(productListSchema, 'query'),
  controller.listProducts,
);
resellApiRoutes.get(
  '/products/:slug',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({
      success: false,
      data: null,
      error: { code: 'RATE_LIMITED', message: 'Too many product detail requests. Please try again later.' },
    }),
  }),
  validate(productSlugSchema, 'params'),
  controller.getProduct,
);
