import { Role, type Order, type OrderItem, type OrderStatusHistory } from '@prisma/client';

type SerializedOrder = Order & { items: OrderItem[]; history: OrderStatusHistory[] };
export function orderDTO(order: SerializedOrder, role: Role) {
  const common = {
    id: order.id,
    orderNumber: order.orderNumber,
    kind: order.kind,
    status: order.status,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: order.address,
    district: order.district,
    area: order.area,
    note: order.note,
    deliveryPaisa: order.deliveryPaisa,
    codPaisa: order.codPaisa,
    courierName: order.courierName,
    trackingId: order.trackingId,
    items: order.items.map((item) => ({
      productId: item.productId,
      productTitle: item.productTitle,
      variant: item.variant,
      quantity: item.quantity,
      unitPricePaisa: item.sellingPricePaisa,
      lineTotalPaisa: item.sellingPricePaisa * item.quantity,
    })),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
  if (role === Role.ADMIN) {
    return {
      ...common,
      resellerId: order.resellerId,
      buyerUserId: order.buyerUserId,
      referralCode: order.referralCode,
      baseCostPaisa: order.baseCostPaisa,
      sellingTotalPaisa: order.sellingTotalPaisa,
      profitPaisa: order.profitPaisa,
      history: order.history,
    };
  }
  if (role === Role.RESELLER) {
    return {
      ...common,
      baseCostPaisa: order.baseCostPaisa,
      sellingTotalPaisa: order.sellingTotalPaisa,
      profitPaisa: order.profitPaisa,
      history: order.history,
    };
  }
  return common;
}
