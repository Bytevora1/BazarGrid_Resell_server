import type { Request, Response } from 'express';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import * as service from './service.js';
import type { TicketListQuery } from './types.js';

export const list = async (req: Request, res: Response) => {
  const query = res.locals.validatedQuery as TicketListQuery;
  sendData(res, await service.listTickets(req.user!, query.page, query.limit, query.status));
};
export const create = async (req: Request, res: Response) =>
  sendData(res, await service.createTicket(req.user!.id, req.body), 201);
export const get = async (req: Request, res: Response) =>
  sendData(res, await service.getTicket(routeParam(req, 'id'), req.user!));
export const reply = async (req: Request, res: Response) =>
  sendData(res, await service.addTicketMessage(routeParam(req, 'id'), req.user!, req.body.message));
export const updateStatus = async (req: Request, res: Response) =>
  sendData(res, await service.updateTicketStatus(routeParam(req, 'id'), req.body.status, req.user!.id));
