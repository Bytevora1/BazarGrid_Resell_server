import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

export interface PasswordResetDelivery {
  assertConfigured(): void;
  sendResetLink(email: string, token: string): Promise<void>;
}

export class ConsolePasswordResetDelivery implements PasswordResetDelivery {
  assertConfigured(): void {
    if (env.NODE_ENV === 'production') {
      throw new AppError(503, 'Password reset delivery provider is not configured', 'DELIVERY_NOT_CONFIGURED');
    }
  }

  async sendResetLink(email: string, token: string): Promise<void> {
    this.assertConfigured();
    logger.info({ email, resetToken: token }, 'Password reset token (development only)');
  }
}

export const passwordResetDelivery: PasswordResetDelivery = new ConsolePasswordResetDelivery();
