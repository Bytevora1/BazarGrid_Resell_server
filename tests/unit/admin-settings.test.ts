import { describe, expect, it } from 'vitest';
import { settingsSchema } from '../../src/modules/admin/schema.js';

describe('admin settings validation', () => {
  it('accepts reseller hero image URLs', () => {
    const result = settingsSchema.safeParse({
      resellerHeroImageUrls: ['https://cdn.example.com/slide-1.webp'],
    });

    expect(result.success).toBe(true);
  });

  it('rejects unsupported image URL protocols and more than six slides', () => {
    expect(settingsSchema.safeParse({
      resellerHeroImageUrls: ['javascript:alert(1)'],
    }).success).toBe(false);
    expect(settingsSchema.safeParse({
      resellerHeroImageUrls: Array.from({ length: 7 }, (_, index) => `https://cdn.example.com/${index}.webp`),
    }).success).toBe(false);
  });
});
