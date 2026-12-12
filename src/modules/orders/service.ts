import { OrderKind, OrderStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { AppError, badRequest, forbidden, notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';
import { orderDTO } from './serializer.js';
import { assertOrderTransition, calculateProfit } from './rules.js';

type OrderInput = {
  customerName: string; customerPhone: string; address: string; district: string; area: string; note?: string;
  items: Array<{ productId: string; quantity: number; variant?: string; sellingPricePaisa?: number }>;
  stockPurchase?: boolean; referralCode?: string;
};

function orderNumber() {
  return `BG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

async function deliveryCharge(area: string) {
  const key = area === 'INSIDE_DHAKA' ? 'delivery_inside_dhaka_paisa' : 'delivery_outside_dhaka_paisa';
  const setting = await prisma.appSetting.findUnique({ where: { key } });
  return Number(setting?.value ?? (area === 'INSIDE_DHAKA' ? 7000 : 12000));
}

async function createOrder(input: OrderInput, options: {
  kind: OrderKind; buyerUserId?: string; resellerId?: string; referralCode?: string; idempotencyKey?: string;
}) {
  if (options.idempotencyKey) {
    const existing = await prisma.order.findUnique({ where: { idempotencyKey: options.idempotencyKey }, include: { items: true, history: true } });
    if (existing) {
      if (existing.buyerUserId !== options.buyerUserId || existing.resellerId !== options.resellerId) {
        throw new AppError(409, 'Idempotency key has already been used', 'IDEMPOTENCY_CONFLICT');
      }
      return existing;
    }
  }
  return prisma.$transaction(async (tx) => {
    const resolved = [];
    for (const item of input.items) {
      const product = await tx.product.findUnique({ where: { id: item.productId } });
      if (!product || !product.active) throw notFound(`Product ${item.productId} is unavailable`);
      let sellingPricePaisa: number;
      if (options.kind === OrderKind.CUSTOMER) {
        sellingPricePaisa = product.retailPricePaisa;
        if (options.resellerId) {
          const shopItem = await tx.shopProduct.findUnique({
            where: { resellerId_productId: { resellerId: options.resellerId, productId: product.id } },
          });
          if (shopItem) sellingPricePaisa = shopItem.sellingPricePaisa;
        }
      } else if (input.stockPurchase) {
        sellingPricePaisa = product.basePricePaisa;
      } else {
        if (item.sellingPricePaisa === undefined) throw badRequest('Selling price is required for reseller drop-ship orders');
        sellingPricePaisa = item.sellingPricePaisa;
        if (sellingPricePaisa < product.minPricePaisa) throw badRequest(`${product.title}: selling price is below the minimum`);
      }
      if (product.stock < item.quantity) throw new AppError(409, `${product.title} is out of stock`, 'OUT_OF_STOCK');
      resolved.push({ product, quantity: item.quantity, variant: item.variant, sellingPricePaisa });
    }
    const baseCostPaisa = resolved.reduce((total, item) => total + item.product.basePricePaisa * item.quantity, 0);
    const sellingTotalPaisa = resolved.reduce((total, item) => total + item.sellingPricePaisa * item.quantity, 0);
    const profitPaisa = input.stockPurchase ? 0 : calculateProfit(resolved.map((item) => ({
      basePricePaisa: item.product.basePricePaisa,
      sellingPricePaisa: item.sellingPricePaisa,
      quantity: item.quantity,
    })));
    if (profitPaisa < 0) throw badRequest('Order selling price cannot be below product cost');
    const charge = await deliveryCharge(input.area);
    for (const item of resolved) {
      const update = await tx.product.updateMany({
        where: { id: item.product.id, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (update.count !== 1) throw new AppError(409, `${item.product.title} is out of stock`, 'OUT_OF_STOCK');
    }
    const order = await tx.order.create({
      data: {
        orderNumber: orderNumber(),
        kind: input.stockPurchase ? OrderKind.STOCK_PURCHASE : options.kind,
        stockPurchase: input.stockPurchase ?? false,
        buyerUserId: options.buyerUserId,
        resellerId: options.resellerId,
        referralCode: options.referralCode,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        address: input.address,
        district: input.district,
        area: input.area,
        note: input.note,
        baseCostPaisa,
        sellingTotalPaisa,
        deliveryPaisa: charge,
        codPaisa: sellingTotalPaisa + charge,
        profitPaisa,
        idempotencyKey: options.idempotencyKey,
        items: {
          create: resolved.map((item) => ({
            productId: item.product.id, productTitle: item.product.title, variant: item.variant,
            quantity: item.quantity, basePricePaisa: item.product.basePricePaisa,
            sellingPricePaisa: item.sellingPricePaisa,
          })),
        },
        history: { create: { status: OrderStatus.PENDING, changedBy: options.buyerUserId ?? options.resellerId } },
      },
      include: { items: true, history: true },
    });
    if (options.resellerId && profitPaisa > 0) {
      const wallet = await tx.wallet.upsert({
        where: { userId: options.resellerId },
        create: { userId: options.resellerId, pendingPaisa: profitPaisa },
        update: { pendingPaisa: { increment: profitPaisa } },
      });
      await tx.walletEntry.create({
        data: {
          walletId: wallet.id, orderId: order.id, type: 'RESERVATION', amountPaisa: profitPaisa,
          idempotencyKey: `order-pending:${order.id}`, description: 'Profit pending delivery',
        },
      });
    }
    return order;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function createResellerOrder(userId: string, input: OrderInput, key?: string) {
  return createOrder(input, {
    kind: OrderKind.RESELLER, resellerId: userId, idempotencyKey: key,
  });
}

export async function checkout(input: OrderInput, buyerUserId?: string, key?: string) {
  let resellerId: string | undefined;
  if (input.referralCode) {
    const reseller = await prisma.user.findFirst({
      where: { referralCode: input.referralCode, role: Role.RESELLER, resellerStatus: 'APPROVED' },
      select: { id: true },
    });
    resellerId = reseller?.id;
  }
  return createOrder(input, {
    kind: OrderKind.CUSTOMER, buyerUserId, resellerId, referralCode: resellerId ? input.referralCode : undefined,
    idempotencyKey: key,
  });
}

export async function listOrders(user: { id: string; role: Role }, query: {
  page: number; limit: number; sortBy?: string; sortOrder: 'asc' | 'desc'; status?: OrderStatus;
}) {
  const where: Prisma.OrderWhereInput = {
    ...(user.role === Role.RESELLER ? { resellerId: user.id } : user.role === Role.CUSTOMER ? { buyerUserId: user.id } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const [orders, total] = await prisma.$transaction([
    prisma.order.findMany({
      where, include: { items: true, history: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: query.sortOrder }, ...pagination(query.page, query.limit),
    }),
    prisma.order.count({ where }),
  ]);
  return {
    items: orders.map((order) => orderDTO(order, user.role)),
    page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit),
  };
}

export async function getOrder(id: string, user: { id: string; role: Role }, invoice = false) {
  const order = await prisma.order.findUnique({
    where: { id }, include: { items: true, history: { orderBy: { createdAt: 'asc' } } },
  });
  if (!order) throw notFound('Order not found');
  if (user.role === Role.RESELLER && order.resellerId !== user.id) throw forbidden();
  if (user.role === Role.CUSTOMER && order.buyerUserId !== user.id) throw forbidden();
  if (invoice && user.role === Role.RESELLER) {
    return {
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      address: order.address,
      items: order.items.map((item) => ({
        title: item.productTitle, variant: item.variant, quantity: item.quantity,
        unitPricePaisa: item.sellingPricePaisa, totalPaisa: item.sellingPricePaisa * item.quantity,
      })),
      deliveryPaisa: order.deliveryPaisa, totalPaisa: order.codPaisa,
    };
  }
  return orderDTO(order, user.role);
}

async function applyProfitTransition(
  tx: Prisma.TransactionClient,
  order: { id: string; resellerId: string | null; profitPaisa: number; status: OrderStatus },
  next: OrderStatus,
) {
  if (!order.resellerId || !order.profitPaisa) return;
  const wallet = await tx.wallet.findUnique({ where: { userId: order.resellerId } });
  if (!wallet) throw new AppError(500, 'Reseller wallet is missing', 'WALLET_MISSING');
  if (next === OrderStatus.DELIVERED) {
    await tx.wallet.update({
      where: { id: wallet.id },
      data: { pendingPaisa: { decrement: order.profitPaisa }, availablePaisa: { increment: order.profitPaisa } },
    });
    await tx.walletEntry.create({
      data: {
        walletId: wallet.id, orderId: order.id, type: 'ORDER_PROFIT',
        amountPaisa: order.profitPaisa, idempotencyKey: `order-delivered:${order.id}`,
        description: 'Reseller profit credited on delivery',
      },
    });
  } else if (next === OrderStatus.RETURNED || next === OrderStatus.CANCELLED) {
    if (order.status === OrderStatus.DELIVERED) {
      await tx.wallet.update({ where: { id: wallet.id }, data: { availablePaisa: { decrement: order.profitPaisa } } });
      await tx.walletEntry.create({
        data: {
          walletId: wallet.id, orderId: order.id, type: 'REVERSAL', amountPaisa: -order.profitPaisa,
          idempotencyKey: `order-returned:${order.id}`, description: 'Delivered order profit reversed after return',
        },
      });
    } else {
      await tx.wallet.update({ where: { id: wallet.id }, data: { pendingPaisa: { decrement: order.profitPaisa } } });
      await tx.walletEntry.create({
        data: {
          walletId: wallet.id, orderId: order.id, type: 'RELEASE', amountPaisa: -order.profitPaisa,
          idempotencyKey: `order-closed:${order.id}`, description: 'Pending profit released for cancelled/returned order',
        },
      });
    }
  }
}

export async function changeOrderStatus(id: string, status: OrderStatus, actorId: string, input: {
  note?: string; courierName?: string; trackingId?: string;
}, actorRole: Role) {
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id } });
    if (!order) throw notFound('Order not found');
    assertOrderTransition(order.status, status);
    await applyProfitTransition(tx, order, status);
    const updated = await tx.order.update({
      where: { id },
      data: {
        status, courierName: input.courierName ?? undefined, trackingId: input.trackingId ?? undefined,
        history: { create: { status, changedBy: actorId, note: input.note } },
      },
      include: { items: true, history: { orderBy: { createdAt: 'asc' } } },
    });
    if (status === OrderStatus.CANCELLED) {
      const items = await tx.orderItem.findMany({ where: { orderId: id } });
      for (const item of items) {
        await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
      }
    }
    const recipient = order.resellerId ?? order.buyerUserId;
    if (recipient) await tx.notification.create({
      data: { userId: recipient, type: 'ORDER_STATUS', title: 'Order updated', message: `Order ${order.orderNumber} is now ${status}.`, metadata: { orderId: order.id } },
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return orderDTO(result, actorRole);
}

export async function cancelResellerOrder(id: string, userId: string) {
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order || order.resellerId !== userId) throw notFound('Order not found');
  if (order.status !== OrderStatus.PENDING) throw badRequest('Resellers may cancel only pending orders');
  return changeOrderStatus(id, OrderStatus.CANCELLED, userId, {}, Role.RESELLER);
}
