import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      createMany: vi.fn(),
    },
  },
}));

vi.mock('../../src/db/prisma.js', () => ({ prisma: mocks.prisma }));

import { Role } from '@prisma/client';
import { env } from '../../src/config/env.js';
import { ensureAdminAccount } from '../../src/modules/admin/bootstrap.js';

describe('ensureAdminAccount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps an existing admin account unchanged', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ role: Role.ADMIN });

    await expect(ensureAdminAccount()).resolves.toBe(false);
    expect(mocks.prisma.user.createMany).not.toHaveBeenCalled();
  });

  it('creates a missing admin account using configured credentials', async () => {
    mocks.prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ role: Role.ADMIN });
    mocks.prisma.user.createMany.mockResolvedValue({ count: 1 });

    await expect(ensureAdminAccount()).resolves.toBe(true);
    expect(mocks.prisma.user.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({
        email: env.ADMIN_EMAIL.toLowerCase(),
        phone: env.ADMIN_PHONE,
        role: Role.ADMIN,
        passwordHash: expect.any(String),
      })],
      skipDuplicates: true,
    }));
  });

  it('rejects an admin phone already used by another account', async () => {
    mocks.prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ email: 'reseller@bazargrid.local' });

    await expect(ensureAdminAccount()).rejects.toThrow('Set a unique ADMIN_PHONE.');
    expect(mocks.prisma.user.createMany).not.toHaveBeenCalled();
  });

  it('does not replace a non-admin account using the configured email', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ role: Role.CUSTOMER });

    await expect(ensureAdminAccount()).rejects.toThrow('Configured admin email belongs to a non-admin account.');
    expect(mocks.prisma.user.createMany).not.toHaveBeenCalled();
  });
});
