import { logger } from '../../lib/logger.js';

export interface SmsProvider {
  send(phone: string, message: string): Promise<void>;
}

export class ConsoleSmsProvider implements SmsProvider {
  async send(phone: string, message: string): Promise<void> {
    logger.info({ phone, message }, 'Mock SMS delivery');
  }
}

export const smsProvider: SmsProvider = new ConsoleSmsProvider();
