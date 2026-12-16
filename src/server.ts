import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { logger } from './lib/logger.js';
import { startProductSyncJob } from './jobs/product-sync.js';
import { ensureAdminAccount } from './modules/admin/bootstrap.js';

async function main() {
  console.log(`Admin account email: ${env.ADMIN_EMAIL}`);
  try {
    await prisma.$connect();
  } catch (error) {
    if (!env.RESELLAPI_API_KEY) throw error;
    app.set('databaseConnected', false);
    logger.warn({ err: error }, 'Database unavailable; starting in catalog-only mode');
    console.log('Admin status unavailable: database connection failed');
    app.listen(env.PORT, env.HOST, () => console.log(`Server is running on port ${env.PORT}`));
    return;
  }

  app.set('databaseConnected', true);
  const adminCreated = await ensureAdminAccount();
  console.log(adminCreated ? 'Admin account created' : 'Admin already created');
  startProductSyncJob();
  app.listen(env.PORT, env.HOST, () => console.log(`Server is running on port ${env.PORT}`));
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'Unable to start BazarGrid API');
  process.exitCode = 1;
});
