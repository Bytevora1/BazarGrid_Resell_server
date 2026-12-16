import type { Request, Response } from 'express';
import { sendData } from '../../lib/response.js';
import * as service from './service.js';

export const register = async (req: Request, res: Response) => sendData(res, await service.registerCustomer(req.body), 201);
export const registerReseller = async (req: Request, res: Response) => sendData(res, await service.registerReseller(req.body), 201);
export const login = async (req: Request, res: Response) => sendData(res, await service.login(req.body));
export const loginAdmin = async (req: Request, res: Response) => sendData(res, await service.loginAdmin(req.body));
export const refresh = async (req: Request, res: Response) => sendData(res, await service.refreshSession(req.body.refreshToken));
export const logout = async (req: Request, res: Response) => {
  await service.logout(req.body.refreshToken);
  sendData(res, { message: 'Logged out' });
};
export const forgot = async (req: Request, res: Response) => {
  await service.requestPasswordReset(req.body.email);
  sendData(res, { message: 'If the email exists, password reset instructions will be sent.' });
};
export const reset = async (req: Request, res: Response) => {
  await service.resetPassword(req.body.token, req.body.password);
  sendData(res, { message: 'Password has been reset' });
};
export const profile = async (req: Request, res: Response) => sendData(res, await service.getProfile(req.user!.id));
export const updateProfile = async (req: Request, res: Response) =>
  sendData(res, await service.updateProfile(req.user!.id, req.body));
