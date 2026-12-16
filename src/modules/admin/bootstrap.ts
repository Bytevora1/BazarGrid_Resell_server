import { Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { prisma } from '../../db/prisma.js';

export async function ensureAdminAccount() {
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { role: true },
  });

  if (existing) {
    if (existing.role !== Role.ADMIN) {
      throw new Error('Configured admin email belongs to a non-admin account.');
    }
    return false;
  }

  const phoneOwner = await prisma.user.findUnique({
    where: { phone: env.ADMIN_PHONE },
    select: { email: true },
  });
  if (phoneOwner) {
    throw new Error('Configured admin phone already belongs to another account. Set a unique ADMIN_PHONE.');
  }

  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
  const result = await prisma.user.createMany({
    data: [{
      name: 'BazarGrid Admin',
      email,
      phone: env.ADMIN_PHONE,
      passwordHash,
      role: Role.ADMIN,
    }],
    skipDuplicates: true,
  });
  const admin = await prisma.user.findUnique({
    where: { email },
    select: { role: true },
  });

  if (admin?.role !== Role.ADMIN) {
    throw new Error('Configured admin account could not be created.');
  }
  return result.count === 1;
}
