import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { allowRoles, authenticate, requireApprovedReseller } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './controller.js';
import { ledgerListSchema, withdrawalListSchema, withdrawalRequestSchema, withdrawalUpdateSchema } from './schema.js';

export const walletRoutes = Router();
const idSchema = z.object({ id: z.string().min(1) });
walletRoutes.get('/me', authenticate, requireApprovedReseller, controller.summary);
walletRoutes.get('/me/ledger', authenticate, requireApprovedReseller, validate(ledgerListSchema, 'query'), controller.ledger);
walletRoutes.get('/me/withdrawals', authenticate, requireApprovedReseller, validate(withdrawalListSchema, 'query'), controller.myWithdrawals);
walletRoutes.post('/me/withdrawals', authenticate, requireApprovedReseller, validate(withdrawalRequestSchema), controller.requestWithdrawal);
walletRoutes.get('/admin/withdrawals', authenticate, allowRoles(Role.ADMIN), validate(withdrawalListSchema, 'query'), controller.listWithdrawals);
walletRoutes.patch('/admin/withdrawals/:id', authenticate, allowRoles(Role.ADMIN), validate(idSchema, 'params'), validate(withdrawalUpdateSchema), controller.updateWithdrawal);
