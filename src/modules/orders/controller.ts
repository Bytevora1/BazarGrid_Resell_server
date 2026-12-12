import type { Request, Response } from 'express';
import { Role } from '@prisma/client';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import { orderDTO } from './serializer.js';
import * as service from './service.js';
import type { OrderListQuery } from './schema.js';

export const checkout = async (req: Request, res: Response) => {
  const { referralCode, ...input } = req.body;
  const order = await service.checkout({ ...input, referralCode }, req.user?.id, req.header('idempotency-key'));
  const role = req.user?.role === Role.ADMIN
    ? Role.ADMIN
    : req.user?.role === Role.RESELLER && req.user.resellerStatus === 'APPROVED'
      ? Role.RESELLER
      : Role.CUSTOMER;
  sendData(res, orderDTO(order, role), 201);
};
export const createResellerOrder = async (req: Request, res: Response) =>
  sendData(res, orderDTO(
    await service.createResellerOrder(req.user!.id, req.body, req.header('idempotency-key')),
    Role.RESELLER,
  ), 201);
export const list = async (req: Request, res: Response) =>
  sendData(res, await service.listOrders(req.user!, res.locals.validatedQuery as OrderListQuery));
export const get = async (req: Request, res: Response) =>
  sendData(res, await service.getOrder(routeParam(req, 'id'), req.user!));
export const invoice = async (req: Request, res: Response) =>
  sendData(res, await service.getOrder(routeParam(req, 'id'), req.user!, true));
export const cancel = async (req: Request, res: Response) =>
  sendData(res, await service.cancelResellerOrder(routeParam(req, 'id'), req.user!.id));
export const changeStatus = async (req: Request, res: Response) =>
  sendData(res, await service.changeOrderStatus(
    routeParam(req, 'id'), req.body.status, req.user!.id, req.body, req.user!.role as Role,
  ));
