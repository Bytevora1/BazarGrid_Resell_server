import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { logger } from './lib/logger.js';
import { startProductSyncJob } from './jobs/product-sync.js';

async function main() {
  await prisma.$connect();
  startProductSyncJob();
  app.listen(env.PORT, () => logger.info({ port: env.PORT }, 'BazarGrid API listening'));
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'Unable to start BazarGrid API');
  process.exitCode = 1;
});
