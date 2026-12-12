import type { Request, Response } from 'express';
import { sendData } from '../../lib/response.js';
import { routeParam } from '../../lib/route-param.js';
import { orderDTO } from '../orders/serializer.js';
import { checkoutFromCart } from '../orders/service.js';
import { Role } from '@prisma/client';
import * as service from './service.js';

export const get = async (req: Request, res: Response) => sendData(res, await service.getCart(req.user!.id, req.user!.role));
export const add = async (req: Request, res: Response) =>
  sendData(res, await service.addItem(req.user!.id, req.body.productId, req.body.quantity, req.body.variant), 201);
export const remove = async (req: Request, res: Response) => sendData(res, await service.removeItem(req.user!.id, routeParam(req, 'productId')));
export const quote = async (req: Request, res: Response) => {
  const role = req.user?.role === 'ADMIN'
    ? req.user.role
    : req.user?.role === 'RESELLER' && req.user.resellerStatus === 'APPROVED'
      ? req.user.role
      : null;
  sendData(res, await service.quote(req.body, role));
};
export const checkout = async (req: Request, res: Response) => {
  const order = await checkoutFromCart(req.user!.id, req.user!.role, req.body, req.header('idempotency-key'));
  sendData(res, orderDTO(order, req.user!.role === Role.RESELLER ? Role.RESELLER : Role.CUSTOMER), 201);
};
