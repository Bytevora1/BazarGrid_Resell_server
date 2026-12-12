import { OrderStatus, LedgerType } from '@prisma/client';

export function profitMovement(
  orderId: string,
  profitPaisa: number,
  current: OrderStatus,
  next: OrderStatus,
): {
  pendingDelta: number;
  availableDelta: number;
  type: LedgerType;
  amountPaisa: number;
  idempotencyKey: string;
  description: string;
} | null {
  if (profitPaisa <= 0) return null;
  if (next === OrderStatus.DELIVERED) {
    return {
      pendingDelta: -profitPaisa,
      availableDelta: profitPaisa,
      type: LedgerType.ORDER_PROFIT,
      amountPaisa: profitPaisa,
      idempotencyKey: `order-delivered:${orderId}`,
      description: 'Reseller profit credited on delivery',
    };
  }
  if (next === OrderStatus.RETURNED || next === OrderStatus.CANCELLED) {
    if (current === OrderStatus.DELIVERED) {
      return {
        pendingDelta: 0,
        availableDelta: -profitPaisa,
        type: LedgerType.REVERSAL,
        amountPaisa: -profitPaisa,
        idempotencyKey: `order-returned:${orderId}`,
        description: 'Delivered order profit reversed after return',
      };
    }
    return {
      pendingDelta: -profitPaisa,
      availableDelta: 0,
      type: LedgerType.RELEASE,
      amountPaisa: -profitPaisa,
      idempotencyKey: `order-closed:${orderId}`,
      description: 'Pending profit released for cancelled/returned order',
    };
  }
  return null;
}
