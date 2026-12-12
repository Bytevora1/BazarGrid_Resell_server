import type { Request, Response } from 'express';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as service from './service.js';

export const list = async (req: Request, res: Response) =>
  sendData(res, await service.listNotifications(req.user!.id, Number(req.query.page ?? 1), Number(req.query.limit ?? 20), req.query.unreadOnly as never));
export const markRead = async (req: Request, res: Response) =>
  sendData(res, await service.markRead(req.user!.id, routeParam(req, 'id')));
