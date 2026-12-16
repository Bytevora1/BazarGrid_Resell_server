import type { Request, Response } from 'express';
import { ResellerStatus } from '@prisma/client';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as service from './service.js';
import type { ResellerLedgerQuery, ResellerListQuery } from './schema.js';

export const dashboard = async (_req: Request, res: Response) => sendData(res, await service.dashboard());
export const listResellers = async (req: Request, res: Response) =>
  sendData(res, await service.listResellers(res.locals.validatedQuery as ResellerListQuery));
export const resellerLedger = async (req: Request, res: Response) => {
  const { page, limit } = res.locals.validatedQuery as ResellerLedgerQuery;
  sendData(res, await service.resellerLedger(routeParam(req, 'id'), page, limit));
};
export const changeResellerStatus = async (req: Request, res: Response) => {
  const data = await service.changeResellerStatus(routeParam(req, 'id'), req.body.status as ResellerStatus, req.user!.id, req.body.note);
  sendData(res, data);
};
export const deleteReseller = async (req: Request, res: Response) =>
  sendData(res, await service.deleteReseller(routeParam(req, 'id'), req.user!.id));
export const settings = async (_req: Request, res: Response) => sendData(res, await service.getSettings());
export const updateSettings = async (req: Request, res: Response) =>
  sendData(res, await service.updateSettings(req.body, req.user!.id));
export const resellerDashboard = async (req: Request, res: Response) =>
  sendData(res, await service.resellerDashboard(req.user!.id));
