import { OrderStatus } from '@prisma/client';
import { badRequest } from '../../lib/errors.js';

const allowed: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  CONFIRMED: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
  PROCESSING: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  SHIPPED: [OrderStatus.DELIVERED, OrderStatus.RETURNED],
  DELIVERED: [OrderStatus.RETURNED],
  CANCELLED: [],
  RETURNED: [],
};

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!allowed[from].includes(to)) throw badRequest(`Order cannot transition from ${from} to ${to}`);
}

export function calculateProfit(items: Array<{ basePricePaisa: number; sellingPricePaisa: number; quantity: number }>) {
  return items.reduce((total, item) => total + (item.sellingPricePaisa - item.basePricePaisa) * item.quantity, 0);
}

export function calculateStockOrderProfit(items: Array<{
  basePricePaisa: number;
  resellerSellingPricePaisa: number;
  quantity: number;
}>) {
  return calculateProfit(items.map((item) => ({
    basePricePaisa: item.basePricePaisa,
    sellingPricePaisa: item.resellerSellingPricePaisa,
    quantity: item.quantity,
  })));
}
