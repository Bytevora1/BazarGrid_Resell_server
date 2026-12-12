import type { Request } from 'express';
import { badRequest } from './errors.js';

export function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  if (typeof value !== 'string') throw badRequest(`Invalid route parameter: ${name}`);
  return value;
}
