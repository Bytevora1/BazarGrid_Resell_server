import { z } from 'zod';
import { bdPhone } from '../../lib/security.js';

const commonRegistration = {
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().transform((value) => {
    const compact = value.replace(/[\s()-]/g, '');
    if (/^\+?8801[3-9]\d{8}$/.test(compact)) {
      return `0${compact.replace(/^\+?880/, '')}`;
    }
    return compact;
  }).pipe(z.string().regex(bdPhone, 'Enter a valid Bangladesh mobile number (01XXXXXXXXX or +8801XXXXXXXXX)')),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(10).max(100),
};

export const registerSchema = z.object(commonRegistration);
export const resellerRegisterSchema = z.object({
  ...commonRegistration,
  shopName: z.string().trim().min(2).max(120),
  facebookPage: z.string().url().max(500).optional(),
  nid: z.string().trim().max(30).optional(),
});
export const loginSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(100),
});
export const refreshSchema = z.object({ refreshToken: z.string().min(20) });
export const forgotSchema = z.object({ email: z.string().email().transform((value) => value.toLowerCase()) });
export const resetSchema = z.object({ token: z.string().min(20), password: z.string().min(10).max(100) });
export const profileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  shopName: z.string().trim().min(2).max(120).optional(),
  facebookPage: z.string().url().max(500).nullable().optional(),
  payoutDetails: z.object({
    bkash: z.string().trim().max(30).optional(),
    nagad: z.string().trim().max(30).optional(),
    bankName: z.string().trim().max(100).optional(),
    bankAccountName: z.string().trim().max(100).optional(),
    bankAccountNumber: z.string().trim().max(40).optional(),
    branch: z.string().trim().max(100).optional(),
  }).optional(),
});
