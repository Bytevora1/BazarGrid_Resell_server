import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role, ResellerStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { prisma } from '../db/prisma.js';

type AccessClaims = { sub: string };

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  let claims: AccessClaims;
  try {
    const verified: unknown = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET);
    if (!verified || typeof verified !== 'object' || typeof (verified as { sub?: unknown }).sub !== 'string') {
      return next(unauthorized('Invalid access token'));
    }
    claims = verified as AccessClaims;
  } catch {
    return next(unauthorized('Invalid or expired access token'));
  }
  const user = await prisma.user.findUnique({
    where: { id: claims.sub },
    select: { id: true, role: true, resellerStatus: true },
  });
  if (!user) return next(unauthorized('Account no longer exists'));
  req.user = user;
  next();
}

export async function optionalAuthenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.header('authorization');
  if (!header) return next();
  await authenticate(req, res, next);
}

export function allowRoles(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    if (req.user.role === Role.RESELLER && req.user.resellerStatus !== ResellerStatus.APPROVED) {
      return next(forbidden('Reseller account is not approved'));
    }
    next();
  };
}

export function requireApprovedReseller(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== Role.RESELLER) return next(forbidden('Reseller access required'));
  if (req.user.resellerStatus !== ResellerStatus.APPROVED) {
    return next(forbidden('Reseller account is not approved'));
  }
  next();
}
