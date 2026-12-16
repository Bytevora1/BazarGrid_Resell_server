import type { Product, ShopProduct, User } from '@prisma/client';

type ProductWithShop = Product & { shopProducts?: (ShopProduct & { reseller?: User })[] };

export function publicProductDTO(product: ProductWithShop, retailPricePaisa = product.retailPricePaisa) {
  return {
    id: product.id,
    title: product.title,
    slug: product.slug,
    description: product.description,
    images: product.images,
    videoUrl: 'videoUrl' in product ? product.videoUrl : null,
    category: product.category,
    variants: product.variants,
    stock: product.stock,
    retailPricePaisa,
    active: product.active,
  };
}

export function resellerProductDTO(product: Product, sellingPricePaisa?: number) {
  return {
    ...publicProductDTO(product),
    sourceId: product.sourceId,
    basePricePaisa: product.basePricePaisa,
    minimumSellingPricePaisa: product.minPricePaisa,
    suggestedRetailPricePaisa: product.retailPricePaisa,
    sellingPricePaisa: sellingPricePaisa ?? Math.max(product.retailPricePaisa, product.minPricePaisa),
  };
}

export function adminProductDTO(product: Product) {
  return {
    ...resellerProductDTO(product),
    sourceId: product.sourceId,
    active: product.active,
    updatedAt: product.updatedAt,
  };
}
