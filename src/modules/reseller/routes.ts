import { Router } from 'express';
import { authenticate, requireApprovedReseller } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { productListSchema } from '../products/schema.js';
import * as controller from './controller.js';
import { adAccountSchema, favoriteListSchema, resellerIdSchema } from './schema.js';

export const resellerRoutes = Router();
resellerRoutes.use(authenticate, requireApprovedReseller);
resellerRoutes.get('/products', validate(productListSchema, 'query'), controller.products);
resellerRoutes.get('/sales', controller.sales);
resellerRoutes.get('/favorites', validate(favoriteListSchema, 'query'), controller.favorites);
resellerRoutes.post('/favorites/:id', validate(resellerIdSchema, 'params'), controller.addFavorite);
resellerRoutes.delete('/favorites/:id', validate(resellerIdSchema, 'params'), controller.removeFavorite);
resellerRoutes.get('/accounts', controller.adAccounts);
resellerRoutes.post('/accounts', validate(adAccountSchema), controller.addAdAccount);
resellerRoutes.delete('/accounts/:id', validate(resellerIdSchema, 'params'), controller.removeAdAccount);
