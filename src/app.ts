import express, { type NextFunction, type Request, type Response } from 'express';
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
import { resellApiRoutes } from './modules/resellapi/routes.js';
import { cartRoutes } from './modules/cart/routes.js';
import { orderRoutes } from './modules/orders/routes.js';
import { walletRoutes } from './modules/wallet/routes.js';
import { adminRoutes } from './modules/admin/routes.js';
import { notificationRoutes } from './modules/notifications/routes.js';
import { resellerRoutes } from './modules/reseller/routes.js';
import { supportRoutes } from './modules/support/routes.js';
import { openapi } from './openapi.js';
import { sendData } from './lib/response.js';
import { prisma } from './db/prisma.js';

export const app = express();
const origins = env.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);

function respondDatabaseUnavailable(
  res: Response,
  data: { status: 'degraded'; database: 'unavailable' } | null = null,
) {
  res.status(503).json({
    success: false,
    data,
    error: { code: 'DATABASE_UNAVAILABLE', message: 'Database-backed features are temporarily unavailable.' },
  });
}

function requireDatabase(req: Request, res: Response, next: NextFunction) {
  if (req.app.get('databaseConnected') === false) {
    respondDatabaseUnavailable(res);
    return;
  }
  next();
}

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
app.get('/health', (req, res) => {
  if (req.app.get('databaseConnected') === false) {
    respondDatabaseUnavailable(res, { status: 'degraded', database: 'unavailable' });
    return;
  }
  sendData(res, { status: 'ok', database: 'connected' });
});
app.get('/openapi.json', (_req, res) => res.json(openapi));
app.get('/api/v1/home', (_req, res) => sendData(res, {
  banners: [],
  campaigns: [],
  gadgetBanners: [],
  newArrivals: [],
  trendingProducts: [],
}));
app.get('/api/v1/pages', (_req, res) => sendData(res, []));
app.get('/api/v1/pages/:slug', (req, res) => sendData(res, {
  slug: req.params.slug,
  title: req.params.slug,
  content: '',
  body: '',
}));
app.get('/api/v1/settings', async (_req, res, next) => {
  try {
    const heroImageSetting = await prisma.appSetting.findUnique({
      where: { key: 'reseller_hero_image_urls' },
      select: { value: true },
    });
    const resellerHeroImageUrls = Array.isArray(heroImageSetting?.value)
      ? heroImageSetting.value.filter((item): item is string => typeof item === 'string')
      : [];
    sendData(res, {
      storeName: 'BazarGrid',
      primaryColor: '#ff6a00',
      secondaryColor: '#173e9d',
      resellerHeroImageUrls,
    });
  } catch (error) {
    next(error);
  }
});
app.get('/api/v1/catalog', async (_req, res, next) => {
  try {
    const rows = await prisma.product.findMany({
      where: { active: true, sourceAvailable: true },
      distinct: ['category'],
      select: { category: true },
    });
    const categories = rows.map((row, index) => ({
      id: String(index + 1),
      name: row.category,
      slug: row.category.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      imageUrl: null,
    }));
    sendData(res, { categories, brands: [], colors: [], sizes: [], fabrics: [] });
  } catch (error) { next(error); }
});
app.get('/api/v1/categories', async (_req, res, next) => {
  try {
    const rows = await prisma.product.findMany({
      where: { active: true, sourceAvailable: true },
      distinct: ['category'],
      select: { category: true },
    });
    sendData(res, rows.map((row, index) => ({
      id: String(index + 1),
      name: row.category,
      slug: row.category.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      imageUrl: null,
    })));
  } catch (error) { next(error); }
});
app.get('/api/v1/brands', (_req, res) => sendData(res, []));
app.get('/api/v1/promotions/active', (_req, res) => sendData(res, []));
app.get('/api/v1/delivery-zones', (_req, res) => sendData(res, []));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.use('/api/v1/auth', requireDatabase, authRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/resellapi', resellApiRoutes);
app.use('/api/v1/cart', cartRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/wallet', walletRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/reseller', resellerRoutes);
app.use('/api/v1/support', supportRoutes);
app.use((_req, res) => {
  res.status(404).json({ success: false, data: null, error: { code: 'NOT_FOUND', message: 'Route not found' } });
});
app.use(errorHandler);
