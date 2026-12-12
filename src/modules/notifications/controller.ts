import type { Request, Response } from 'express';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as service from './service.js';
import type { NotificationListQuery } from './schema.js';

export const list = async (req: Request, res: Response) =>
{
  const query = res.locals.validatedQuery as NotificationListQuery;
  sendData(res, await service.listNotifications(req.user!.id, query.page, query.limit, query.unreadOnly));
};
export const markRead = async (req: Request, res: Response) =>
  sendData(res, await service.markRead(req.user!.id, routeParam(req, 'id')));
