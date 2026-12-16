import 'dotenv/config';
import { PrismaClient, Role, ResellerStatus, OrderStatus, OrderKind } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@bazargrid.local';
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';
  const adminPhone = process.env.ADMIN_PHONE ?? '01700000001';
  const passwordHash = await bcrypt.hash(adminPassword, 12);
  await prisma.user.upsert({
    where: { email: adminEmail },
    create: {
      name: 'BazarGrid Admin', email: adminEmail, phone: adminPhone,
      passwordHash, role: Role.ADMIN,
    },
    update: { passwordHash, role: Role.ADMIN },
  });

  const resellerOne = await prisma.user.upsert({
    where: { email: 'reseller1@bazargrid.local' },
    create: {
      name: 'Sample Reseller One', phone: '01711111111', email: 'reseller1@bazargrid.local',
      passwordHash: await bcrypt.hash('Reseller123!', 12), role: Role.RESELLER,
      resellerStatus: ResellerStatus.APPROVED, shopName: 'Sample Shop One', referralCode: 'BGDEMO01',
      wallet: { create: {} },
    },
    update: { resellerStatus: ResellerStatus.APPROVED, referralCode: 'BGDEMO01' },
  });
  const resellerTwo = await prisma.user.upsert({
    where: { email: 'reseller2@bazargrid.local' },
    create: {
      name: 'Sample Reseller Two', phone: '01722222222', email: 'reseller2@bazargrid.local',
      passwordHash: await bcrypt.hash('Reseller123!', 12), role: Role.RESELLER,
      resellerStatus: ResellerStatus.APPROVED, shopName: 'Sample Shop Two', referralCode: 'BGDEMO02',
      wallet: { create: {} },
    },
    update: { resellerStatus: ResellerStatus.APPROVED, referralCode: 'BGDEMO02' },
  });
  await prisma.wallet.upsert({ where: { userId: resellerOne.id }, create: { userId: resellerOne.id }, update: {} });
  await prisma.wallet.upsert({ where: { userId: resellerTwo.id }, create: { userId: resellerTwo.id }, update: {} });

  const products = [
    { sourceId: 'seed-cotton-panjabi', title: 'Seed Cotton Panjabi', slug: 'seed-cotton-panjabi', category: 'Menswear', basePricePaisa: 85000, retailPricePaisa: 120000 },
    { sourceId: 'seed-canvas-bag', title: 'Seed Canvas Bag', slug: 'seed-canvas-bag', category: 'Accessories', basePricePaisa: 35000, retailPricePaisa: 55000 },
  ];
  for (const [index, product] of products.entries()) {
    await prisma.product.upsert({
      where: { sourceId: product.sourceId },
      create: {
        ...product, description: 'Seed product for local development and API testing.',
        images: [], variants: [{ name: 'Size', options: ['M', 'L', 'XL'] }],
        stock: 100, minPricePaisa: product.basePricePaisa,
      },
      update: { ...product, stock: 100 },
    });
    const stored = await prisma.product.findUniqueOrThrow({ where: { sourceId: product.sourceId } });
    await prisma.shopProduct.upsert({
      where: { resellerId_productId: { resellerId: resellerOne.id, productId: stored.id } },
      create: { resellerId: resellerOne.id, productId: stored.id, sellingPricePaisa: product.retailPricePaisa + 10000 },
      update: { sellingPricePaisa: product.retailPricePaisa + 10000 },
    });
    if (index === 0) {
      const delivered = await prisma.order.upsert({
        where: { orderNumber: 'BG-SEED-DELIVERED-01' },
        create: {
          orderNumber: 'BG-SEED-DELIVERED-01', kind: OrderKind.RESELLER, status: OrderStatus.DELIVERED,
          resellerId: resellerOne.id, customerName: 'Sample Customer', customerPhone: '01733333333',
          address: '12 Sample Road, Dhaka', district: 'Dhaka', area: 'INSIDE_DHAKA',
          baseCostPaisa: product.basePricePaisa, sellingTotalPaisa: product.retailPricePaisa + 10000,
          deliveryPaisa: 7000, codPaisa: product.retailPricePaisa + 17000,
          profitPaisa: 10000, items: { create: [{
            productId: stored.id, productTitle: product.title, quantity: 1,
            basePricePaisa: product.basePricePaisa, sellingPricePaisa: product.retailPricePaisa + 10000,
          }] },
          history: { create: [{ status: OrderStatus.PENDING }, { status: OrderStatus.DELIVERED }] },
        },
        update: {},
      });
      const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: resellerOne.id } });
      const deliveredCreditKey = `order-delivered:${delivered.id}`;
      if (!(await prisma.walletEntry.findUnique({ where: { idempotencyKey: deliveredCreditKey } }))) {
        await prisma.$transaction([
          prisma.wallet.update({ where: { id: wallet.id }, data: { availablePaisa: { increment: 10000 } } }),
          prisma.walletEntry.create({
            data: {
              walletId: wallet.id, orderId: delivered.id, type: 'ORDER_PROFIT', amountPaisa: 10000,
              idempotencyKey: deliveredCreditKey, description: 'Seed delivered order profit',
            },
          }),
        ]);
      }
      const pending = await prisma.order.upsert({
        where: { orderNumber: 'BG-SEED-PENDING-01' },
        create: {
          orderNumber: 'BG-SEED-PENDING-01', kind: OrderKind.RESELLER, status: OrderStatus.PENDING,
          resellerId: resellerOne.id, customerName: 'Pending Sample Customer', customerPhone: '01744444444',
          address: '15 Sample Road, Dhaka', district: 'Dhaka', area: 'INSIDE_DHAKA',
          baseCostPaisa: product.basePricePaisa, sellingTotalPaisa: product.retailPricePaisa + 15000,
          deliveryPaisa: 7000, codPaisa: product.retailPricePaisa + 22000,
          profitPaisa: 15000, items: { create: [{
            productId: stored.id, productTitle: product.title, quantity: 1,
            basePricePaisa: product.basePricePaisa, sellingPricePaisa: product.retailPricePaisa + 15000,
          }] },
          history: { create: { status: OrderStatus.PENDING } },
        },
        update: {},
      });
      const pendingKey = `order-pending:${pending.id}`;
      if (!(await prisma.walletEntry.findUnique({ where: { idempotencyKey: pendingKey } }))) {
        await prisma.$transaction([
          prisma.wallet.update({ where: { id: wallet.id }, data: { pendingPaisa: { increment: 15000 } } }),
          prisma.walletEntry.create({
            data: {
              walletId: wallet.id, orderId: pending.id, type: 'RESERVATION', amountPaisa: 15000,
              idempotencyKey: pendingKey, description: 'Seed pending reseller profit',
            },
          }),
        ]);
      }
    }
  }
  await prisma.appSetting.createMany({
    data: [
      { key: 'delivery_inside_dhaka_paisa', value: 7000 },
      { key: 'delivery_outside_dhaka_paisa', value: 12000 },
      { key: 'min_withdrawal_paisa', value: 50000 },
      { key: 'product_sync_minutes', value: Number(process.env.PRODUCT_SYNC_MINUTES ?? 30) },
    ],
    skipDuplicates: true,
  });
  console.info(`Seeded admin ${adminEmail}, approved reseller ${resellerOne.email}, pending reseller ${resellerTwo.email}`);
}

main().catch((error: unknown) => {
  console.error('Seed failed', error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
