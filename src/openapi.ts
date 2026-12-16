const bearer = [{ bearerAuth: [] }];
const ok = { description: 'JSON response: { success, data, error }' };
const body = {
  required: true,
  content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } },
};

const routeDefinitions: Record<string, Record<string, { summary: string; auth?: boolean; requestBody?: boolean }>> = {
  '/health': { get: { summary: 'Health check' } },
  '/settings': { get: { summary: 'Get public storefront settings, including reseller hero slider images' } },
  '/auth/register': { post: { summary: 'Register a customer', requestBody: true } },
  '/auth/register/reseller': { post: { summary: 'Register an active reseller', requestBody: true } },
  '/auth/login': { post: { summary: 'Login and create access/refresh tokens', requestBody: true } },
  '/auth/admin/login': { post: { summary: 'Admin-only login and token creation', requestBody: true } },
  '/auth/refresh': { post: { summary: 'Rotate refresh token', requestBody: true } },
  '/auth/logout': { post: { summary: 'Revoke refresh token', auth: true, requestBody: true } },
  '/auth/forgot-password': { post: { summary: 'Request password reset', requestBody: true } },
  '/auth/reset-password': { post: { summary: 'Reset password', requestBody: true } },
  '/auth/me': {
    get: { summary: 'Get current profile', auth: true },
    patch: { summary: 'Update current profile and payout details', auth: true, requestBody: true },
  },
  '/products': { get: { summary: 'Search/filter products with role-specific pricing' } },
  '/products/ref/{code}': { get: { summary: 'Validate reseller referral code' } },
  '/products/{slug}': { get: { summary: 'Get product with role/referral-specific price' } },
  '/products/my-shop': { post: { summary: 'Save product and reseller selling price', auth: true, requestBody: true } },
  '/reseller/products': { get: { summary: 'Search the reseller catalog, including stock and video filters', auth: true } },
  '/reseller/sales': { get: { summary: 'Get reseller sales, profit and affiliate summary', auth: true } },
  '/reseller/favorites': { get: { summary: 'List saved reseller products', auth: true } },
  '/reseller/favorites/{id}': {
    post: { summary: 'Save a product to reseller favorites', auth: true },
    delete: { summary: 'Remove a product from reseller favorites', auth: true },
  },
  '/reseller/accounts': {
    get: { summary: 'List linked reseller marketing accounts', auth: true },
    post: { summary: 'Link a reseller marketing account', auth: true, requestBody: true },
  },
  '/reseller/accounts/{id}': { delete: { summary: 'Remove a linked reseller account', auth: true } },
  '/products/admin/sync': { post: { summary: 'Sync products from configured source', auth: true } },
  '/products/admin/source-health': { get: { summary: 'Test configured product source', auth: true } },
  '/products/admin/{id}': { patch: { summary: 'Override product price/visibility', auth: true, requestBody: true } },
  '/cart/quote': { post: { summary: 'Calculate a public/customer-safe cart quote', requestBody: true } },
  '/cart': { get: { summary: 'Get signed-in user cart', auth: true } },
  '/cart/items': { post: { summary: 'Add item to signed-in user cart', auth: true, requestBody: true } },
  '/cart/items/{productId}': { delete: { summary: 'Remove product from cart', auth: true } },
  '/cart/checkout': { post: { summary: 'Place a customer cart order or reseller stock purchase', auth: true, requestBody: true } },
  '/orders/checkout': { post: { summary: 'Place website customer order (guest or signed in)', requestBody: true } },
  '/orders/reseller': { post: { summary: 'Create reseller dropship/stock purchase order', auth: true, requestBody: true } },
  '/orders': { get: { summary: 'List own orders or all orders as admin; supports status, order-kind, and active-only filters', auth: true } },
  '/orders/{id}': { get: { summary: 'Get authorized order detail', auth: true } },
  '/orders/{id}/invoice': { get: { summary: 'Get role-safe customer invoice', auth: true } },
  '/orders/{id}/cancel': { post: { summary: 'Cancel own pending reseller order', auth: true } },
  '/orders/{id}/status': { patch: { summary: 'Update order status (admin)', auth: true, requestBody: true } },
  '/wallet/me': { get: { summary: 'Get reseller wallet balances', auth: true } },
  '/wallet/me/ledger': { get: { summary: 'Get reseller wallet ledger', auth: true } },
  '/wallet/me/withdrawals': {
    get: { summary: 'List own payout requests', auth: true },
    post: { summary: 'Request payout', auth: true, requestBody: true },
  },
  '/wallet/admin/withdrawals': { get: { summary: 'List payout requests (admin)', auth: true } },
  '/wallet/admin/withdrawals/{id}': { patch: { summary: 'Approve/reject/mark payout paid', auth: true, requestBody: true } },
  '/admin/dashboard': { get: { summary: 'Admin dashboard statistics', auth: true } },
  '/admin/resellers': { get: { summary: 'List reseller accounts', auth: true } },
  '/admin/resellers/{id}': { delete: { summary: 'Permanently delete a reseller without financial history', auth: true } },
  '/admin/resellers/{id}/status': { patch: { summary: 'Suspend/restore reseller access', auth: true, requestBody: true } },
  '/admin/settings': {
    get: { summary: 'Get platform settings', auth: true },
    patch: { summary: 'Update platform settings and reseller hero slider images', auth: true, requestBody: true },
  },
  '/admin/reseller-dashboard': { get: { summary: 'Get current reseller dashboard stats', auth: true } },
  '/notifications': { get: { summary: 'List current user notifications', auth: true } },
  '/notifications/{id}/read': { patch: { summary: 'Mark own notification read', auth: true } },
  '/support/tickets': {
    get: { summary: 'List own support tickets or all tickets as admin', auth: true },
    post: { summary: 'Create a reseller support ticket', auth: true, requestBody: true },
  },
  '/support/tickets/{id}': { get: { summary: 'Read an authorized support ticket and messages', auth: true } },
  '/support/tickets/{id}/messages': { post: { summary: 'Reply to an authorized support ticket', auth: true, requestBody: true } },
  '/support/tickets/{id}/status': { patch: { summary: 'Update support ticket status (admin)', auth: true, requestBody: true } },
};

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'BazarGrid Reseller Platform API',
    version: '1.0.0',
    description: 'All monetary values are integer paisa (BDT). Public/customer DTOs intentionally omit reseller cost, profit and minimum price.',
  },
  servers: [{ url: '/api/v1' }],
  paths: Object.fromEntries(Object.entries(routeDefinitions).map(([path, methods]) => [
    path,
    Object.fromEntries(Object.entries(methods).map(([method, details]) => [
      method,
      {
        summary: details.summary,
        ...(details.auth ? { security: bearer } : {}),
        ...(details.requestBody ? { requestBody: body } : {}),
        responses: { '200': ok, '400': { description: 'Validation error' }, '401': { description: 'Unauthenticated' }, '403': { description: 'Forbidden' }, '409': { description: 'Conflict' }, '500': { description: 'Server error' } },
      },
    ])),
  ])),
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Envelope: {
        type: 'object',
        required: ['success', 'data', 'error'],
        properties: { success: { type: 'boolean' }, data: {}, error: { nullable: true } },
      },
      PublicProductDTO: {
        type: 'object',
        properties: {
          id: { type: 'string' }, title: { type: 'string' }, slug: { type: 'string' },
          retailPricePaisa: { type: 'integer' }, stock: { type: 'integer' },
        },
        description: 'Never includes reseller base price, minimum selling price, or reseller profit.',
      },
    },
  },
};
