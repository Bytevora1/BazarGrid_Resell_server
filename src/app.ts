import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { sanitizeInput } from './middleware/sanitize.js';
import { authRoutes } from './modules/auth/routes.js';
import { productRoutes } from './modules/products/routes.js';
import { cartRoutes } from './modules/cart/routes.js';
import { orderRoutes } from './modules/orders/routes.js';
import { walletRoutes } from './modules/wallet/routes.js';
import { adminRoutes } from './modules/admin/routes.js';
import { notificationRoutes } from './modules/notifications/routes.js';
import { openapi } from './openapi.js';
import { sendData } from './lib/response.js';

export const app = express();
const origins = env.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.includes(origin)) return callback(null, true);
    callback(new Error('Origin is not allowed by CORS'));
  },
  credentials: true,
}));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(sanitizeInput);
app.use(pinoHttp({ logger }));
app.get('/health', (_req, res) => sendData(res, { status: 'ok' }));
app.get('/openapi.json', (_req, res) => res.json(openapi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/cart', cartRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/wallet', walletRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use((_req, res) => {
  res.status(404).json({ success: false, data: null, error: { code: 'NOT_FOUND', message: 'Route not found' } });
});
app.use(errorHandler);
