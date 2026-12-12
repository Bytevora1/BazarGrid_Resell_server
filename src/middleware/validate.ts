import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { badRequest } from '../lib/errors.js';

export function validate<T>(schema: ZodType<T>, source: 'body' | 'query' | 'params' = 'body') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(badRequest(result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')));
    }
    if (source === 'query') {
      res.locals.validatedQuery = result.data;
    } else {
      Object.assign(req, { [source]: result.data });
    }
    next();
  };
}
