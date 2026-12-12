import type { Order } from '@prisma/client';

export type CourierShipment = {
  orderId: string;
  customerName: string;
  customerPhone: string;
  address: string;
  codPaisa: number;
};

export interface CourierProvider {
  createShipment(order: CourierShipment): Promise<{ courierName: string; trackingId: string }>;
  track(trackingId: string): Promise<{ status: string }>;
}

export class ManualCourierProvider implements CourierProvider {
  async createShipment(order: CourierShipment) {
    return { courierName: 'Manual', trackingId: `MANUAL-${order.orderId}` };
  }

  async track(trackingId: string) {
    void trackingId;
    return { status: 'UNKNOWN' };
  }
}

export function toCourierShipment(order: Pick<Order, 'id' | 'customerName' | 'customerPhone' | 'address' | 'codPaisa'>): CourierShipment {
  return {
    orderId: order.id,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: order.address,
    codPaisa: order.codPaisa,
  };
}
