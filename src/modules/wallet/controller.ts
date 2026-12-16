import type { Request, Response } from 'express';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as service from './service.js';
import type { WithdrawalListQuery } from './schema.js';

export const summary = async (req: Request, res: Response) => sendData(res, await service.summary(req.user!.id));
export const ledger = async (req: Request, res: Response) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  sendData(res, await service.ledger(req.user!.id, page, limit));
};
export const requestWithdrawal = async (req: Request, res: Response) =>
  sendData(res, await service.createWithdrawal(req.user!.id, req.body), 201);
export const myWithdrawals = async (req: Request, res: Response) => {
  const query = res.locals.validatedQuery as WithdrawalListQuery;
  sendData(res, await service.listMyWithdrawals(req.user!.id, query.page, query.limit, query.status));
};
export const listWithdrawals = async (req: Request, res: Response) =>
  sendData(res, await service.listWithdrawals(
    (res.locals.validatedQuery as WithdrawalListQuery).page,
    (res.locals.validatedQuery as WithdrawalListQuery).limit,
    (res.locals.validatedQuery as WithdrawalListQuery).status,
  ));
export const updateWithdrawal = async (req: Request, res: Response) =>
  sendData(res, await service.updateWithdrawal(routeParam(req, 'id'), req.body, req.user!.id));
