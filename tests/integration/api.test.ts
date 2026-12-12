import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

const enabled = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!enabled)('API integration and price privacy', () => {
  let app: typeof import('../../src/app.js').app;
  let prisma: typeof import('../../src/db/prisma.js').prisma;
  let customerToken = '';
  let resellerToken = '';
  let productId = '';
  let orderId = '';
  let resellerId = '';
  let otherResellerOrderId = '';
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
      },
    });
    productId = p.id;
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
    await prisma.user.create({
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
    const secondReseller = await prisma.user.findUniqueOrThrow({ where: { email: `other-${suffix}@example.test` } });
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
});
