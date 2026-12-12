import { createHash, randomBytes } from 'node:crypto';

export const randomToken = () => randomBytes(32).toString('hex');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const referralCode = () => randomBytes(5).toString('hex').toUpperCase();
export const slugify = (text: string) =>
  text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const bdPhone = /^01[3-9]\d{8}$/;
