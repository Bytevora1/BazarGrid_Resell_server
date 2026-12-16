import { Role } from '@prisma/client';
import { prisma } from '../../db/prisma.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { publicProductDTO, resellerProductDTO } from '../products/serializer.js';

function cartItemDTO(
  product: NonNullable<Awaited<ReturnType<typeof prisma.product.findUnique>>>,
  quantity: number,
  variant: string | null,
  role: Role,
  price?: number,
  resellerSellingPricePaisa?: number,
) {
  const reseller = role === Role.RESELLER;
  const unitPricePaisa = reseller ? product.basePricePaisa : (price ?? product.retailPricePaisa);
  return {
    product: reseller
      ? resellerProductDTO(product, resellerSellingPricePaisa)
      : publicProductDTO(product, unitPricePaisa),
    quantity,
    variant,
    unitPricePaisa,
    lineTotalPaisa: unitPricePaisa * quantity,
  };
}

export async function getCart(userId: string, role: Role) {
  const cart = await prisma.cart.findUnique({
    where: { userId }, include: { items: { include: { product: true } } },
  });
  const activeItems = (cart?.items ?? []).filter((item) => item.product.active);
  const shopPrices = role === Role.RESELLER && activeItems.length
    ? await prisma.shopProduct.findMany({
      where: { resellerId: userId, productId: { in: activeItems.map((item) => item.productId) } },
      select: { productId: true, sellingPricePaisa: true },
    })
    : [];
  const sellingPriceByProduct = new Map(shopPrices.map((item) => [item.productId, item.sellingPricePaisa]));
  const items = activeItems.map((item) =>
    cartItemDTO(item.product, item.quantity, item.variant, role, undefined, sellingPriceByProduct.get(item.productId)));
  return { items, subtotalPaisa: items.reduce((total, item) => total + item.lineTotalPaisa, 0) };
}

export async function addItem(userId: string, productId: string, quantity: number, variant?: string) {
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || !product.active) throw notFound('Product not found');
  if (quantity > product.stock) throw badRequest('Requested quantity exceeds available stock');
  return prisma.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({ where: { userId }, create: { userId }, update: {} });
    const current = await tx.cartItem.findFirst({
      where: { cartId: cart.id, productId, variant: variant ?? null },
    });
    const nextQuantity = (current?.quantity ?? 0) + quantity;
    if (nextQuantity > product.stock) throw badRequest('Cart quantity exceeds available stock');
    if (current) {
      await tx.cartItem.update({ where: { id: current.id }, data: { quantity: nextQuantity } });
    } else {
      await tx.cartItem.create({ data: { cartId: cart.id, productId, quantity, variant } });
    }
    return { productId, quantity: nextQuantity };
  });
}

export async function removeItem(userId: string, productId: string) {
  const cart = await prisma.cart.findUnique({ where: { userId } });
  if (!cart) throw notFound('Cart item not found');
  const removed = await prisma.cartItem.deleteMany({ where: { cartId: cart.id, productId } });
  if (!removed.count) throw notFound('Cart item not found');
  return { removed: true };
}

export async function quote(input: {
  items: Array<{ productId: string; quantity: number; variant?: string }>; referralCode?: string;
}, role: Role | null) {
  let resellerId: string | undefined;
  if (input.referralCode) {
    const reseller = await prisma.user.findFirst({
      where: { referralCode: input.referralCode, role: Role.RESELLER, resellerStatus: 'APPROVED' },
      select: { id: true },
    });
    resellerId = reseller?.id;
  }
  const items = [];
  for (const requested of input.items) {
    const product = await prisma.product.findUnique({ where: { id: requested.productId } });
    if (!product || !product.active) throw notFound('Product not found');
    const shopItem = resellerId ? await prisma.shopProduct.findUnique({
      where: { resellerId_productId: { resellerId, productId: product.id } },
    }) : null;
    const referralPrice = shopItem && shopItem.sellingPricePaisa >= product.minPricePaisa
      ? shopItem.sellingPricePaisa
      : undefined;
    items.push(cartItemDTO(product, requested.quantity, requested.variant ?? null, role ?? Role.CUSTOMER, referralPrice));
  }
  return { items, subtotalPaisa: items.reduce((total, item) => total + item.lineTotalPaisa, 0) };
}
