import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role, ResellerStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { forbidden, unauthorized } from '../lib/errors.js';

type AccessClaims = { sub: string; role: Role; resellerStatus: ResellerStatus | null };

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  try {
    const claims = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET) as AccessClaims;
    req.user = { id: claims.sub, role: claims.role, resellerStatus: claims.resellerStatus };
    next();
  } catch {
    next(unauthorized('Invalid or expired access token'));
  }
}

export function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (!header) return next();
  authenticate(req, _res, next);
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
