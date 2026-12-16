import { Role, ResellerStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { prisma } from '../../db/prisma.js';
import { badRequest, unauthorized } from '../../lib/errors.js';
import { hashToken, randomToken, referralCode } from '../../lib/security.js';
import { passwordResetDelivery } from './password-reset-delivery.js';

function accessToken(user: { id: string; role: Role; resellerStatus: ResellerStatus | null }) {
  return jwt.sign({ role: user.role, resellerStatus: user.resellerStatus }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
  });
}

function safeUser(user: {
  id: string; name: string; email: string; phone: string; role: Role;
  resellerStatus: ResellerStatus | null; shopName: string | null; referralCode: string | null;
}) {
  return {
    id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role,
    resellerStatus: user.resellerStatus, shopName: user.shopName, referralCode: user.referralCode,
  };
}

async function issueSession(user: Parameters<typeof safeUser>[0]) {
  const refreshToken = randomToken();
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 86400000),
    },
  });
  return { user: safeUser(user), accessToken: accessToken(user), refreshToken };
}

export async function registerCustomer(input: { name: string; phone: string; email: string; password: string }) {
  const { password, ...details } = input;
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { ...details, email: input.email.toLowerCase(), passwordHash, role: Role.CUSTOMER },
  });
  return issueSession(user);
}

export async function registerReseller(input: {
  name: string; phone: string; email: string; password: string; shopName: string; facebookPage?: string; nid?: string;
}) {
  const { password, ...details } = input;
  const user = await prisma.user.create({
    data: {
      ...details,
      email: input.email.toLowerCase(),
      passwordHash: await bcrypt.hash(password, 12),
      role: Role.RESELLER,
      resellerStatus: ResellerStatus.APPROVED,
      referralCode: referralCode(),
      wallet: { create: {} },
    },
  });
  return issueSession(user);
}

export async function login(input: { email: string; password: string }) {
  const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw unauthorized('Email or password is incorrect');
  }
  return issueSession(user);
}

export async function loginAdmin(input: { email: string; password: string }) {
  const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (!user) throw unauthorized('Email or password is incorrect');
  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordMatches || user.role !== Role.ADMIN) {
    throw unauthorized('Email or password is incorrect');
  }
  return issueSession(user);
}

export async function refreshSession(rawToken: string) {
  const tokenHash = hashToken(rawToken);
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: true } });
  if (!existing || existing.revokedAt || existing.expiresAt <= new Date()) {
    throw unauthorized('Invalid or expired refresh token');
  }
  const nextToken = randomToken();
  await prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) throw unauthorized('Refresh token has already been used');
    await tx.refreshToken.create({
      data: {
        userId: existing.userId, tokenHash: hashToken(nextToken),
        expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 86400000),
      },
    });
  });
  return {
    user: safeUser(existing.user),
    accessToken: accessToken(existing.user),
    refreshToken: nextToken,
  };
}

export async function logout(rawToken: string) {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function requestPasswordReset(email: string) {
  passwordResetDelivery.assertConfigured();
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) return;
  const rawToken = randomToken();
  await prisma.passwordReset.create({
    data: { userId: user.id, tokenHash: hashToken(rawToken), expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
  });
  await passwordResetDelivery.sendResetLink(user.email, rawToken);
}

export async function resetPassword(rawToken: string, password: string) {
  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: hashToken(rawToken) } });
  if (!reset || reset.usedAt || reset.expiresAt <= new Date()) throw badRequest('Invalid or expired reset token');
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: reset.userId }, data: { passwordHash } }),
    prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
    prisma.refreshToken.updateMany({ where: { userId: reset.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, name: true, email: true, phone: true, role: true, resellerStatus: true,
      shopName: true, facebookPage: true, referralCode: true, payoutDetails: true, createdAt: true,
    },
  });
  return user;
}

export async function updateProfile(userId: string, data: {
  name?: string; shopName?: string; facebookPage?: string | null; payoutDetails?: Record<string, string>;
}) {
  return prisma.user.update({
    where: { id: userId },
    data: { ...data, payoutDetails: data.payoutDetails },
    select: {
      id: true, name: true, email: true, phone: true, role: true, resellerStatus: true,
      shopName: true, facebookPage: true, referralCode: true, payoutDetails: true,
    },
  });
}
