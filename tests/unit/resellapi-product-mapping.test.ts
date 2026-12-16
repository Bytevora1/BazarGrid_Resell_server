import { describe, expect, it } from 'vitest';
import { mapResellApiProduct, resellerResellApiProductDetails } from '../../src/modules/products/source.js';

describe('ResellAPI product mapping', () => {
  it('maps supplier prices, inventory, and API-hosted images to the local catalog format', () => {
    const product = mapResellApiProduct({
      id: 1805,
      source: 'dropshop',
      name: 'GearUP SL500 PRO',
      dropshipper_price: '3300.00',
      suggested_price: '4500.00',
      stock_status: 'in_stock',
      stock_qty: 76,
      category: 'All Products',
      image_url: '/products/dropshop/gearup-sl500-pro/1.jpg',
      images: ['/products/dropshop/gearup-sl500-pro/1.jpg'],
    });

    expect(product).toMatchObject({
      sourceId: 'resellapi:dropshop:1805',
      title: 'GearUP SL500 PRO',
      stock: 76,
      available: true,
      basePricePaisa: 330000,
      retailPricePaisa: 450000,
      images: ['https://api.resellapi.com/products/dropshop/gearup-sl500-pro/1.jpg'],
    });
  });

  it('marks out-of-stock products unavailable and falls back when API cost fields are hidden', () => {
    const product = mapResellApiProduct({
      id: 12,
      source: 'easydrop',
      name: 'Unavailable item',
      pricing: { reseller_price: 699 },
      regular_price: 799,
      stock_status: 'out_of_stock',
      stock_qty: 0,
    });

    expect(product).toMatchObject({
      stock: 0,
      available: false,
      basePricePaisa: 69900,
      retailPricePaisa: 79900,
    });
  });

  it('keeps the full HTML description, extracts sizes from it, and preserves the source category path', () => {
    const product = mapResellApiProduct({
      id: 74,
      source: 'dropshippingbd',
      slug: 'cotton-polo-shirt-for-mens-13234',
      name: "Cotton Polo Shirt For Men's",
      extra_data: { reseller_price: 350 },
      regular_price: 700,
      categories: ["Men's Fashion", 'Shirts', 'Polo Shirts'],
      description_html: '<h2>Cotton Polo</h2><p>Fabric: Cotton<br>Size- M, L, XL<br>M - Length 27 inches</p>',
    });

    expect(product.category).toBe("Men's Fashion > Shirts > Polo Shirts");
    expect(product.description).toBe('Cotton Polo\nFabric: Cotton\nSize- M, L, XL\nM - Length 27 inches');
    expect(product.variants).toEqual([
      { attribute: 'Size', variant: 'M', optionLabel: 'M', sizeName: 'M' },
      { attribute: 'Size', variant: 'L', optionLabel: 'L', sizeName: 'L' },
      { attribute: 'Size', variant: 'XL', optionLabel: 'XL', sizeName: 'XL' },
    ]);
  });

  it('does not invent selectable sizes for a women product with only garment measurements', () => {
    const product = mapResellApiProduct({
      id: 8,
      source: 'easydrop',
      slug: 'easydrop-3419',
      name: 'Tangail original cotton saree',
      extra_data: { reseller_price: 500 },
      regular_price: 900,
      categories: ['Women Clothing'],
      description_html: '<p>13.5 hand saree with blouse piece<br>47 inches wide</p>',
    });

    expect(product.category).toBe('Women Clothing');
    expect(product.description).toBe('13.5 hand saree with blouse piece\n47 inches wide');
    expect(product.variants).toEqual([]);
  });

  it('uses the supplier selling price when reseller-only price fields are absent', () => {
    const product = mapResellApiProduct({
      id: 82,
      source: 'dropshop',
      name: 'Glass kettle',
      selling_price: '850',
      regular_price: '1000',
    });

    expect(product.basePricePaisa).toBe(85000);
  });

  it('returns full safe detail text and sizes without leaking provider metadata', () => {
    const product = resellerResellApiProductDetails({
      id: 74,
      source: 'dropshippingbd',
      slug: 'cotton-polo-74',
      name: 'Cotton Polo',
      extra_data: { reseller_price: 350 },
      regular_price: 700,
      categories: ["Men's Fashion", 'Shirts', 'Polo Shirts'],
      description_html: '<p>Fabric: Cotton<br>Size- M, L, XL<br>M - Length 27 inches</p>',
    });

    expect(product.description).toBe('Fabric: Cotton\nSize- M, L, XL\nM - Length 27 inches');
    expect(product.product_variants).toEqual([
      { attribute: 'Size', variant: 'M', optionLabel: 'M', sizeName: 'M' },
      { attribute: 'Size', variant: 'L', optionLabel: 'L', sizeName: 'L' },
      { attribute: 'Size', variant: 'XL', optionLabel: 'XL', sizeName: 'XL' },
    ]);
    expect(product).not.toHaveProperty('extra_data');
  });
});
