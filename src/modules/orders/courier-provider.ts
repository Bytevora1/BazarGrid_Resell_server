import { OrderStatus, Role } from '@prisma/client';
import { productSource } from '../products/source.js';
import { syncProviderOrderStatus } from './service.js';

export async function createMohasagorOrder(body: unknown): Promise<unknown> {
  const source = productSource();
  if (!source.createOrder) throw new Error('Mohasagor order creation is not available');
  return source.createOrder(body);
}

export async function getMohasagorOrderStatus(invoiceNumbers: string[], actorId: string, actorRole: Role): Promise<unknown> {
  const source = productSource();
  if (!source.fetchOrderStatus) throw new Error('Mohasagor status lookup is not available');
  const payload = await source.fetchOrderStatus(invoiceNumbers) as { data?: Array<{ invoice_no:string; status:string; courier?:string|null; tracking_id?:string|null }> };
  for (const item of payload.data ?? []) {
    const status: OrderStatus | null = item.status === 'shipped' ? OrderStatus.SHIPPED
      : item.status === 'delivered' ? 'DELIVERED'
        : item.status === 'cancelled' ? OrderStatus.CANCELLED
          : item.status === 'returned' ? OrderStatus.RETURNED
            : item.status === 'packaging' ? OrderStatus.PROCESSING
              : item.status === 'approved' ? OrderStatus.CONFIRMED : null;
    if (!status) continue;
    await syncProviderOrderStatus(item.invoice_no, status, actorId, actorRole, {
      courierName: item.courier ?? undefined,
      trackingId: item.tracking_id ?? undefined,
    });
  }
  return payload;
}
