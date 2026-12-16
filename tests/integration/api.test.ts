import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)('API integration and price privacy', () => {
  let app: typeof import('../../src/app.js').app;
  let prisma: typeof import('../../src/db/prisma.js').prisma;
  let customerToken = '';
  let resellerToken = '';
  let otherResellerToken = '';
  let adminToken = '';
  let productId = '';
  let outOfStockProductId = '';
  let orderId = '';
  let resellerId = '';
  let otherResellerOrderId = '';
  let affiliateOrderId = '';
  const suffix = `${Date.now()}`;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL!;
    ({ app } = await import('../../src/app.js'));
    ({ prisma } = await import('../../src/db/prisma.js'));
    const customer = await request(app).post('/api/v1/auth/register').send({
      name: 'Test Customer', phone: `017${suffix.slice(-8)}`, email: `customer-${suffix}@example.test`, password: 'CustomerPass123!',
    });
    expect(customer.status).toBe(201);
    customerToken = customer.body.data.accessToken;
    const customerLogin = await request(app).post('/api/v1/auth/login').send({
      email: `customer-${suffix}@example.test`, password: 'CustomerPass123!',
    });
    expect(customerLogin.status).toBe(200);
    customerToken = customerLogin.body.data.accessToken;
    const p = await prisma.product.create({
      data: {
        title: `Privacy Product ${suffix}`, slug: `privacy-product-${suffix}`, description: 'Test product',
        category: 'Test', images: [], variants: [], stock: 50,
        basePricePaisa: 10000, minPricePaisa: 11000, retailPricePaisa: 20000,
        videoUrl: 'https://example.test/product-video.mp4',
      },
    });
    productId = p.id;
    const outOfStockProduct = await prisma.product.create({
      data: {
        title: `Out of Stock Product ${suffix}`, slug: `out-of-stock-product-${suffix}`, description: 'Test product',
        category: 'Test', images: [], variants: [], stock: 0,
        basePricePaisa: 10000, minPricePaisa: 11000, retailPricePaisa: 20000,
      },
    });
    outOfStockProductId = outOfStockProduct.id;
    const reseller = await prisma.user.create({
      data: {
        name: 'Test Reseller', phone: `016${suffix.slice(-8)}`, email: `reseller-${suffix}@example.test`,
        passwordHash: '$2a$10$abcdefghijklmnopqrstuu2IuGMeZPsRZcB2h2GBOQnHnUCG8/sy',
        role: 'RESELLER', resellerStatus: 'APPROVED', shopName: 'Test Shop',
        referralCode: `T${suffix.slice(-8)}`, wallet: { create: {} },
      },
    });
    resellerId = reseller.id;
    await prisma.shopProduct.create({ data: { resellerId, productId, sellingPricePaisa: 25000 } });
    const secondReseller = await prisma.user.create({
      data: {
        name: 'Another Reseller', phone: `015${suffix.slice(-8)}`, email: `other-${suffix}@example.test`,
        passwordHash: '$2a$10$abcdefghijklmnopqrstuu2IuGMeZPsRZcB2h2GBOQnHnUCG8/sy',
        role: 'RESELLER', resellerStatus: 'APPROVED', shopName: 'Other Shop',
        referralCode: `O${suffix.slice(-8)}`, wallet: { create: {} },
      },
    });
    const jwt = await import('jsonwebtoken');
    const { env } = await import('../../src/config/env.js');
    resellerToken = jwt.default.sign(
      { role: 'RESELLER', resellerStatus: 'APPROVED' }, env.JWT_ACCESS_SECRET, { subject: resellerId, expiresIn: '10m' },
    );
    otherResellerToken = jwt.default.sign(
      { role: 'RESELLER', resellerStatus: 'APPROVED' }, env.JWT_ACCESS_SECRET, { subject: secondReseller.id, expiresIn: '10m' },
    );
    const admin = await prisma.user.create({
      data: {
        name: 'Test Admin', phone: `014${suffix.slice(-8)}`, email: `admin-${suffix}@example.test`,
        passwordHash: '$2a$10$abcdefghijklmnopqrstuu2IuGMeZPsRZcB2h2GBOQnHnUCG8/sy',
        role: 'ADMIN',
      },
    });
    adminToken = jwt.default.sign(
      { role: 'ADMIN' }, env.JWT_ACCESS_SECRET, { subject: admin.id, expiresIn: '10m' },
    );
    const affiliateOrder = await prisma.order.create({
      data: {
        orderNumber: `AFF-${suffix}`, kind: 'CUSTOMER', resellerId, referralCode: `T${suffix.slice(-8)}`,
        status: 'DELIVERED', customerName: 'Affiliate Customer', customerPhone: '01712345678',
        address: 'Affiliate test address, Dhaka', district: 'Dhaka', area: 'INSIDE_DHAKA',
        baseCostPaisa: 10000, sellingTotalPaisa: 20000, deliveryPaisa: 7000,
        codPaisa: 27000, profitPaisa: 10000,
      },
    });
    affiliateOrderId = affiliateOrder.id;
    const otherOrder = await prisma.order.create({
      data: {
        orderNumber: `PRIV-${suffix}`, kind: 'RESELLER', resellerId: secondReseller.id,
        customerName: 'Private Customer', customerPhone: '01712345678', address: 'Test address, Dhaka',
        district: 'Dhaka', area: 'INSIDE_DHAKA', baseCostPaisa: 10000,
        sellingTotalPaisa: 20000, deliveryPaisa: 7000, codPaisa: 27000, profitPaisa: 10000,
      },
    });
    otherResellerOrderId = otherOrder.id;
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  const privateFields = ['basePricePaisa', 'minimumSellingPricePaisa', 'minPricePaisa', 'profitPaisa', 'baseCostPaisa'];
  const assertPrivateFieldsAbsent = (value: unknown) => {
    const encoded = JSON.stringify(value);
    for (const field of privateFields) expect(encoded).not.toContain(`"${field}"`);
  };

  it('does not expose reseller prices in guest/customer product, cart, order or invoice responses', async () => {
    const guestProducts = await request(app).get('/api/v1/products');
    assertPrivateFieldsAbsent(guestProducts.body);
    const guestProduct = await request(app).get(`/api/v1/products/${(await prisma.product.findUniqueOrThrow({ where: { id: productId } })).slug}`);
    assertPrivateFieldsAbsent(guestProduct.body);
    const guestQuote = await request(app).post('/api/v1/cart/quote').send({
      items: [{ productId, quantity: 1 }],
    });
    assertPrivateFieldsAbsent(guestQuote.body);
    const guestOrder = await request(app).post('/api/v1/orders/checkout').send({
      customerName: 'Guest Customer', customerPhone: '01712345678', address: '21 Guest Road, Dhaka',
      district: 'Dhaka', area: 'INSIDE_DHAKA', items: [{ productId, quantity: 1 }],
    });
    expect(guestOrder.status).toBe(201);
    assertPrivateFieldsAbsent(guestOrder.body);
    const guestOrderRead = await request(app).get(`/api/v1/orders/${guestOrder.body.data.id}`);
    expect(guestOrderRead.status).toBe(401);
    const customerProducts = await request(app).get('/api/v1/products').set('Authorization', `Bearer ${customerToken}`);
    assertPrivateFieldsAbsent(customerProducts.body);
    const cartQuote = await request(app).post('/api/v1/cart/quote').set('Authorization', `Bearer ${customerToken}`)
      .send({ items: [{ productId, quantity: 1 }] });
    expect(cartQuote.status).toBe(200);
    assertPrivateFieldsAbsent(cartQuote.body);
    const customerCart = await request(app).post('/api/v1/cart/items').set('Authorization', `Bearer ${customerToken}`)
      .send({ productId, quantity: 1 });
    expect(customerCart.status).toBe(201);
    const cart = await request(app).get('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    assertPrivateFieldsAbsent(cart.body);
    const order = await request(app).post('/api/v1/cart/checkout').set('Authorization', `Bearer ${customerToken}`).send({
      customerName: 'Test Customer', customerPhone: '01712345678', address: '20 Test Road, Dhaka',
      district: 'Dhaka', area: 'INSIDE_DHAKA',
    });
    expect(order.status).toBe(201);
    assertPrivateFieldsAbsent(order.body);
    orderId = order.body.data.id;
    const emptiedCart = await request(app).get('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    expect(emptiedCart.body.data.items).toHaveLength(0);
    const detail = await request(app).get(`/api/v1/orders/${orderId}`).set('Authorization', `Bearer ${customerToken}`);
    const invoice = await request(app).get(`/api/v1/orders/${orderId}/invoice`).set('Authorization', `Bearer ${customerToken}`);
    assertPrivateFieldsAbsent(detail.body);
    assertPrivateFieldsAbsent(invoice.body);
  });

  it('prevents a reseller from reading another reseller order', async () => {
    const response = await request(app).get(`/api/v1/orders/${otherResellerOrderId}`)
      .set('Authorization', `Bearer ${resellerToken}`);
    expect(response.status).toBe(403);
  });

  it('hides seeded and mock-source products from the reseller catalog', async () => {
    const placeholders = await Promise.all(['demo', 'seed'].map((source) => prisma.product.create({
      data: {
        sourceId: `${source}-${suffix}`,
        title: `${source} placeholder ${suffix}`,
        slug: `${source}-placeholder-${suffix}`,
        description: 'Placeholder product for catalog filtering test',
        category: 'Test',
        images: [],
        variants: [],
        stock: 5,
        basePricePaisa: 10000,
        minPricePaisa: 11000,
        retailPricePaisa: 20000,
      },
    })));
    try {
      const response = await request(app).get(`/api/v1/reseller/products?search=${suffix}`)
        .set('Authorization', `Bearer ${resellerToken}`);
      expect(response.status).toBe(200);
      expect(response.body.data.items.some((item: { id: string }) => item.id === productId)).toBe(true);
      expect(response.body.data.items.some((item: { id: string }) => placeholders.some(({ id }) => id === item.id))).toBe(false);
    } finally {
      await prisma.product.deleteMany({ where: { id: { in: placeholders.map(({ id }) => id) } } });
    }
  });

  it('filters reseller products, tracks favorites, accounts, affiliate sales and withdrawals', async () => {
    const token = `Bearer ${resellerToken}`;
    const videos = await request(app).get('/api/v1/reseller/products?hasVideo=true').set('Authorization', token);
    expect(videos.status).toBe(200);
    expect(videos.body.data.items.some((item: { id: string }) => item.id === productId)).toBe(true);
    const outOfStock = await request(app).get('/api/v1/reseller/products?inStock=false').set('Authorization', token);
    expect(outOfStock.status).toBe(200);
    expect(outOfStock.body.data.items.some((item: { id: string }) => item.id === outOfStockProductId)).toBe(true);

    const favorite = await request(app).post(`/api/v1/reseller/favorites/${productId}`).set('Authorization', token);
    expect(favorite.status).toBe(201);
    const favorites = await request(app).get('/api/v1/reseller/favorites').set('Authorization', token);
    expect(favorites.body.data.items.some((item: { id: string }) => item.id === productId)).toBe(true);
    const otherFavorites = await request(app).get('/api/v1/reseller/favorites').set('Authorization', `Bearer ${otherResellerToken}`);
    expect(otherFavorites.body.data.items.some((item: { id: string }) => item.id === productId)).toBe(false);

    const addedCartItem = await request(app).post('/api/v1/cart/items').set('Authorization', token)
      .send({ productId, quantity: 1 });
    expect(addedCartItem.status).toBe(201);
    const resellerCart = await request(app).get('/api/v1/cart').set('Authorization', token);
    expect(resellerCart.body.data.items).toHaveLength(1);
    expect(resellerCart.body.data.items[0].unitPricePaisa).toBe(10000);
    expect(resellerCart.body.data.items[0].product.sellingPricePaisa).toBe(25000);
    const removedCartItem = await request(app).delete(`/api/v1/cart/items/${productId}`).set('Authorization', token);
    expect(removedCartItem.status).toBe(200);

    const account = await request(app).post('/api/v1/reseller/accounts').set('Authorization', token).send({
      platform: 'FACEBOOK', accountName: 'Test Page', accountUrl: `https://facebook.com/page-${suffix}`,
    });
    expect(account.status).toBe(201);
    const otherAccountDelete = await request(app).delete(`/api/v1/reseller/accounts/${account.body.data.id}`)
      .set('Authorization', `Bearer ${otherResellerToken}`);
    expect(otherAccountDelete.status).toBe(404);

    const affiliateOrders = await request(app).get('/api/v1/orders?kind=CUSTOMER').set('Authorization', token);
    expect(affiliateOrders.status).toBe(200);
    expect(affiliateOrders.body.data.items.some((item: { id: string }) => item.id === affiliateOrderId)).toBe(true);
    const sales = await request(app).get('/api/v1/reseller/sales').set('Authorization', token);
    expect(sales.status).toBe(200);
    expect(sales.body.data.affiliateOrders).toBe(1);
    expect(sales.body.data.realizedProfitPaisa).toBe(10000);

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: resellerId } });
    const withdrawal = await prisma.withdrawal.create({
      data: {
        userId: resellerId, walletId: wallet.id, method: 'BKASH',
        accountNumber: '01700000000', amountPaisa: 50000,
      },
    });
    const withdrawals = await request(app).get('/api/v1/wallet/me/withdrawals').set('Authorization', token);
    expect(withdrawals.status).toBe(200);
    expect(withdrawals.body.data.items.some((item: { id: string }) => item.id === withdrawal.id)).toBe(true);
  });

  it('keeps support tickets private and allows admin replies', async () => {
    const created = await request(app).post('/api/v1/support/tickets').set('Authorization', `Bearer ${resellerToken}`).send({
      subject: 'Help with an order', category: 'ORDER', message: 'Please help me review this order.',
    });
    expect(created.status).toBe(201);
    const ticketId = created.body.data.id as string;
    const ownerRead = await request(app).get(`/api/v1/support/tickets/${ticketId}`).set('Authorization', `Bearer ${resellerToken}`);
    expect(ownerRead.status).toBe(200);
    const otherRead = await request(app).get(`/api/v1/support/tickets/${ticketId}`).set('Authorization', `Bearer ${otherResellerToken}`);
    expect(otherRead.status).toBe(403);
    const adminReply = await request(app).post(`/api/v1/support/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${adminToken}`).send({ message: 'We are reviewing your order now.' });
    expect(adminReply.status).toBe(200);
    expect(adminReply.body.data.status).toBe('IN_PROGRESS');
    const resolved = await request(app).patch(`/api/v1/support/tickets/${ticketId}/status`)
      .set('Authorization', `Bearer ${adminToken}`).send({ status: 'RESOLVED' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('RESOLVED');
  });
});
