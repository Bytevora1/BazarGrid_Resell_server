import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().default('postgresql://bazargrid:bazargrid@localhost:5432/bazargrid?schema=public'),
  JWT_ACCESS_SECRET: z.string().min(24).default('development-access-secret-change-before-deploy'),
  JWT_REFRESH_SECRET: z.string().min(24).default('development-refresh-secret-change-before-deploy'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  PRODUCT_SOURCE: z.enum(['mock', 'mohasagor']).default('mock'),
  MOHASAGOR_API_URL: z.string().optional(),
  MOHASAGOR_API_KEY: z.string().optional(),
  MOHASAGOR_API_SECRET: z.string().optional(),
  RESELLAPI_API_KEY: z.string().optional(),
  PRODUCT_SYNC_MINUTES: z.coerce.number().int().min(1).default(30),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  ADMIN_EMAIL: z.string().email().default('admin@bazargrid.local'),
  ADMIN_PASSWORD: z.string().min(8).default('ChangeMe123!'),
  ADMIN_PHONE: z.string().regex(/^01[3-9]\d{8}$/).default('01700000001'),
});

export const env = envSchema.parse(process.env);
