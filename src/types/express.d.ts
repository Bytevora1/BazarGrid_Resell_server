import type { Role, ResellerStatus } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; role: Role; resellerStatus: ResellerStatus | null };
    }
  }
}

export {};
