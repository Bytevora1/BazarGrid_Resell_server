import { describe, expect, it } from 'vitest';
import { resellerRegisterSchema } from '../../src/modules/auth/schema.js';

const validRegistration = {
  name: 'Test Reseller',
  phone: '01712345678',
  email: 'reseller@example.com',
  password: 'a-secure-password',
  shopName: 'Test Shop',
};

describe('reseller registration validation', () => {
  it.each([
    ['national format', '01712345678'],
    ['international format', '+8801712345678'],
    ['formatted international number', '+880 1712-345678'],
  ])('accepts a Bangladesh mobile number in %s', (_format, phone) => {
    const result = resellerRegisterSchema.safeParse({ ...validRegistration, phone });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.phone).toBe('01712345678');
  });

  it('rejects invalid Bangladesh mobile numbers', () => {
    const result = resellerRegisterSchema.safeParse({ ...validRegistration, phone: '01234567890' });

    expect(result.success).toBe(false);
  });
});
