import cron from 'node-cron';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { logger } from '../lib/logger.js';
import { syncProducts } from '../modules/products/service.js';

export function startProductSyncJob() {
  let lastRunAt = Date.now();
  const task = cron.schedule('* * * * *', async () => {
    const savedInterval = await prisma.appSetting.findUnique({ where: { key: 'product_sync_minutes' } });
    const intervalMinutes = Number(savedInterval?.value ?? env.PRODUCT_SYNC_MINUTES);
    if (Date.now() - lastRunAt < intervalMinutes * 60_000) return;
    try {
      const result = await syncProducts();
      lastRunAt = Date.now();
      logger.info({ ...result }, 'Scheduled product sync finished');
    } catch (error) {
      logger.error({ err: error }, 'Scheduled product sync failed');
    }
  });
  return task;
}
