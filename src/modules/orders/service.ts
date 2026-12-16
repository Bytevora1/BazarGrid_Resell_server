import { OrderKind, OrderStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { AppError, badRequest, forbidden, notFound } from '../../lib/errors.js';
import { pagination } from '../../lib/pagination.js';
import { orderDTO } from './serializer.js';
import { assertOrderTransition, calculateProfit, calculateStockOrderProfit } from './rules.js';
import { profitMovement } from '../wallet/rules.js';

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
  kind: OrderKind; buyerUserId?: string; resellerId?: string; referralCode?: string;
  idempotencyKey?: string; clearCartUserId?: string;
}) {
  if (options.idempotencyKey && options.idempotencyKey.length > 128) {
    throw badRequest('Idempotency-Key must be 128 characters or fewer');
  }
  const scopedIdempotencyKey = options.idempotencyKey
    ? `${options.buyerUserId ?? options.resellerId ?? 'guest'}:${options.clearCartUserId ? 'cart' : 'order'}:${options.kind}:${options.idempotencyKey}`
    : undefined;
  if (scopedIdempotencyKey) {
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey: scopedIdempotencyKey }, include: { items: true, history: true },
    });
    if (existing) {
      if (
        !options.buyerUserId && !options.resellerId
        || (existing.buyerUserId ?? undefined) !== options.buyerUserId
        || (existing.resellerId ?? undefined) !== options.resellerId
      ) {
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
      let profitSellingPricePaisa: number;
      if (options.kind === OrderKind.CUSTOMER) {
        sellingPricePaisa = product.retailPricePaisa;
        if (options.resellerId) {
          const shopItem = await tx.shopProduct.findUnique({
            where: { resellerId_productId: { resellerId: options.resellerId, productId: product.id } },
          });
          if (shopItem && shopItem.sellingPricePaisa < product.minPricePaisa) {
            throw badRequest(`${product.title}: reseller selling price is below the current minimum`);
          }
          if (shopItem) sellingPricePaisa = shopItem.sellingPricePaisa;
        }
        profitSellingPricePaisa = sellingPricePaisa;
      } else if (input.stockPurchase) {
        sellingPricePaisa = product.basePricePaisa;
        const shopItem = options.resellerId
          ? await tx.shopProduct.findUnique({
            where: { resellerId_productId: { resellerId: options.resellerId, productId: product.id } },
          })
          : null;
        profitSellingPricePaisa = shopItem?.sellingPricePaisa
          ?? Math.max(product.retailPricePaisa, product.minPricePaisa);
        if (profitSellingPricePaisa < product.minPricePaisa) {
          throw badRequest(`${product.title}: reseller selling price is below the current minimum`);
        }
      } else {
        if (item.sellingPricePaisa === undefined) throw badRequest('Selling price is required for reseller drop-ship orders');
        sellingPricePaisa = item.sellingPricePaisa;
        if (sellingPricePaisa < product.minPricePaisa) throw badRequest(`${product.title}: selling price is below the minimum`);
        profitSellingPricePaisa = sellingPricePaisa;
      }
      if (product.stock < item.quantity) throw new AppError(409, `${product.title} is out of stock`, 'OUT_OF_STOCK');
      resolved.push({ product, quantity: item.quantity, variant: item.variant, sellingPricePaisa, profitSellingPricePaisa });
    }
    const baseCostPaisa = resolved.reduce((total, item) => total + item.product.basePricePaisa * item.quantity, 0);
    const sellingTotalPaisa = resolved.reduce((total, item) => total + item.sellingPricePaisa * item.quantity, 0);
    const profitPaisa = input.stockPurchase
      ? calculateStockOrderProfit(resolved.map((item) => ({
        basePricePaisa: item.product.basePricePaisa,
        resellerSellingPricePaisa: item.profitSellingPricePaisa,
        quantity: item.quantity,
      })))
      : calculateProfit(resolved.map((item) => ({
        basePricePaisa: item.product.basePricePaisa,
        sellingPricePaisa: item.profitSellingPricePaisa,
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
        idempotencyKey: scopedIdempotencyKey,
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
          idempotencyKey: `order-pending:${order.id}`,
          description: input.stockPurchase ? 'Reseller margin pending delivery' : 'Profit pending delivery',
        },
      });
    }
    if (options.clearCartUserId) {
      const cart = await tx.cart.findUnique({ where: { userId: options.clearCartUserId } });
      if (cart) await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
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
  return checkoutWithOptions(input, buyerUserId, key);
}

async function checkoutWithOptions(input: OrderInput, buyerUserId?: string, key?: string, clearCartUserId?: string) {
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
    idempotencyKey: key, clearCartUserId,
  });
}

export async function checkoutFromCart(
  userId: string,
  role: Role,
  address: Omit<OrderInput, 'items' | 'stockPurchase'>,
  key?: string,
) {
  if (key && key.length > 128) throw badRequest('Idempotency-Key must be 128 characters or fewer');
  if (key) {
    const storedKey = `${userId}:cart:${role === Role.RESELLER ? OrderKind.RESELLER : OrderKind.CUSTOMER}:${key}`;
    const existing = await prisma.order.findUnique({
      where: { idempotencyKey: storedKey }, include: { items: true, history: true },
    });
    if (existing) {
      const owns = role === Role.RESELLER ? existing.resellerId === userId : existing.buyerUserId === userId;
      if (!owns) throw new AppError(409, 'Idempotency key has already been used', 'IDEMPOTENCY_CONFLICT');
      return existing;
    }
  }
  const cart = await prisma.cart.findUnique({
    where: { userId }, include: { items: true },
  });
  if (!cart?.items.length) throw badRequest('Cart is empty');
  const input: OrderInput = {
    ...address,
    items: cart.items.map((item) => ({
      productId: item.productId, quantity: item.quantity, variant: item.variant ?? undefined,
    })),
  };
  if (role === Role.RESELLER) {
    return createOrder({ ...input, stockPurchase: true }, {
      kind: OrderKind.RESELLER, resellerId: userId, idempotencyKey: key, clearCartUserId: userId,
    });
  }
  return checkoutWithOptions(input, userId, key, userId);
}

export async function listOrders(user: { id: string; role: Role }, query: {
  page: number; limit: number; sortBy?: string; sortOrder: 'asc' | 'desc'; status?: OrderStatus; kind?: OrderKind; activeOnly?: boolean;
}) {
  const activeStatuses = [
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.SHIPPED,
  ];
  const statuses = query.activeOnly
    ? activeStatuses.filter((status) => !query.status || status === query.status)
    : query.status ? [query.status] : undefined;
  const where: Prisma.OrderWhereInput = {
    ...(user.role === Role.RESELLER ? { resellerId: user.id } : user.role === Role.CUSTOMER ? { buyerUserId: user.id } : {}),
    ...(statuses ? { status: { in: statuses } } : {}),
    ...(query.kind ? { kind: query.kind } : {}),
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
  const movement = profitMovement(order.id, order.profitPaisa, order.status, next);
  if (!order.resellerId || !movement) return;
  const existingEntry = await tx.walletEntry.findUnique({
    where: { idempotencyKey: movement.idempotencyKey },
    select: { id: true },
  });
  if (existingEntry) return;
  const wallet = await tx.wallet.findUnique({ where: { userId: order.resellerId } });
  if (!wallet) throw new AppError(500, 'Reseller wallet is missing', 'WALLET_MISSING');
  await tx.wallet.update({
    where: { id: wallet.id },
    data: {
      pendingPaisa: movement.pendingDelta ? { increment: movement.pendingDelta } : undefined,
      availablePaisa: movement.availableDelta ? { increment: movement.availableDelta } : undefined,
    },
  });
  await tx.walletEntry.create({
    data: {
      walletId: wallet.id, orderId: order.id, type: movement.type,
      amountPaisa: movement.amountPaisa, idempotencyKey: movement.idempotencyKey,
      description: movement.description,
    },
  });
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
    if (actorRole === Role.ADMIN) {
      await tx.auditLog.create({
        data: { actorId, action: `ORDER_${status}`, entity: 'Order', entityId: id, metadata: input.note ? { note: input.note } : undefined },
      });
    }
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return orderDTO(result, actorRole);
}

const providerStatusRank: Partial<Record<OrderStatus, number>> = {
  PENDING: 0,
  CONFIRMED: 1,
  PROCESSING: 2,
  SHIPPED: 3,
  DELIVERED: 4,
};

function providerStatusCanAdvance(current: OrderStatus, next: OrderStatus) {
  if (current === next) return true;
  if (current === OrderStatus.CANCELLED || current === OrderStatus.RETURNED) return false;
  if (next === OrderStatus.RETURNED) {
    return current === OrderStatus.SHIPPED || current === OrderStatus.DELIVERED;
  }
  if (next === OrderStatus.CANCELLED) return current !== OrderStatus.DELIVERED;
  const currentRank = providerStatusRank[current];
  const nextRank = providerStatusRank[next];
  return currentRank !== undefined && nextRank !== undefined && nextRank > currentRank;
}

export async function syncProviderOrderStatus(orderNumber: string, status: OrderStatus, actorId: string, actorRole: Role, input: {
  courierName?: string; trackingId?: string;
}) {
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { orderNumber } });
    if (!order || (actorRole === Role.RESELLER && order.resellerId !== actorId)) return;

    if (order.status !== status && !providerStatusCanAdvance(order.status, status)) {
      await tx.order.update({
        where: { id: order.id },
        data: { courierName: input.courierName ?? undefined, trackingId: input.trackingId ?? undefined },
      });
      return;
    }

    if (order.status === status) {
      if (status === OrderStatus.DELIVERED) await applyProfitTransition(tx, order, status);
      await tx.order.update({
        where: { id: order.id },
        data: { courierName: input.courierName ?? undefined, trackingId: input.trackingId ?? undefined },
      });
      return;
    }

    await applyProfitTransition(tx, order, status);
    await tx.order.update({
      where: { id: order.id },
      data: {
        status,
        courierName: input.courierName ?? undefined,
        trackingId: input.trackingId ?? undefined,
        history: { create: { status, changedBy: actorId, note: 'Synchronized from courier status' } },
      },
    });
    if (status === OrderStatus.CANCELLED) {
      const items = await tx.orderItem.findMany({ where: { orderId: order.id } });
      for (const item of items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }
    const recipient = order.resellerId ?? order.buyerUserId;
    if (recipient) await tx.notification.create({
      data: {
        userId: recipient,
        type: 'ORDER_STATUS',
        title: 'Order updated',
        message: `Order ${order.orderNumber} is now ${status}.`,
        metadata: { orderId: order.id },
      },
    });
    if (actorRole === Role.ADMIN) {
      await tx.auditLog.create({
        data: { actorId, action: `ORDER_${status}`, entity: 'Order', entityId: order.id },
      });
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function cancelResellerOrder(id: string, userId: string) {
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order || order.resellerId !== userId) throw notFound('Order not found');
  if (order.status !== OrderStatus.PENDING) throw badRequest('Resellers may cancel only pending orders');
  return changeOrderStatus(id, OrderStatus.CANCELLED, userId, {}, Role.RESELLER);
}
