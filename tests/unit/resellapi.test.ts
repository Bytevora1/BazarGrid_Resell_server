import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('ResellAPI product proxy', () => {
  it('forwards validated filters with the server-side API key and maps pagination metadata', async () => {
    vi.stubEnv('RESELLAPI_API_KEY', 'dsh_test_key');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: [{ id: 8, name: 'Test product' }],
      meta: { total: 1, page: 2, limit: 10, total_pages: 1 },
      message: 'Products selected for this API key.',
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { listResellApiProducts } = await import('../../src/modules/resellapi/service.js');
    const result = await listResellApiProducts({
      page: 2,
      limit: 10,
      source: 'easydrop',
      category: 'Audio',
      min_price: 100,
      in_stock: true,
      search: 'headphone',
      sort: 'updated_at',
      order: 'desc',
    });

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('source=easydrop');
    expect(url).toContain('in_stock=true');
    expect(new Headers(options.headers).get('X-API-Key')).toBe('dsh_test_key');
    expect(result).toEqual({
      items: [{ id: 8, name: 'Test product' }],
      meta: { total: 1, page: 2, limit: 10, totalPages: 1 },
      message: 'Products selected for this API key.',
    });
  });

  it('fails explicitly when the server key is not configured', async () => {
    vi.stubEnv('RESELLAPI_API_KEY', '');
    vi.resetModules();
    const { listResellApiProducts } = await import('../../src/modules/resellapi/service.js');

    await expect(listResellApiProducts({
      page: 1,
      limit: 30,
      sort: 'updated_at',
      order: 'desc',
    })).rejects.toMatchObject({ statusCode: 503, code: 'RESELLAPI_NOT_CONFIGURED' });
  });

  it('fetches a product detail by the documented supplier slug endpoint', async () => {
    vi.stubEnv('RESELLAPI_API_KEY', 'dsh_test_key');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: { id: 74, source: 'dropshippingbd', slug: 'cotton-polo-74', name: 'Cotton Polo' },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { getResellApiProduct } = await import('../../src/modules/resellapi/service.js');
    const result = await getResellApiProduct('cotton-polo-74');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resellapi.com/api/v1/products/cotton-polo-74');
    expect(new Headers(options.headers).get('X-API-Key')).toBe('dsh_test_key');
    expect(result).toMatchObject({ id: 74, slug: 'cotton-polo-74' });
  });

  it('fetches all pages of selected supplier products for the reseller catalog', async () => {
    vi.stubEnv('RESELLAPI_API_KEY', 'dsh_test_key');
    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      const url = new URL(input);
      if (url.pathname.endsWith('/products/supplier-product-1') || url.pathname.endsWith('/products/supplier-product-2')) {
        const id = Number(url.pathname.endsWith('supplier-product-1') ? 1 : 2);
        return new Response(JSON.stringify({
          success: true,
          data: {
            id,
            source: 'dropshop',
            slug: `supplier-product-${id}`,
            name: `Supplier product ${id}`,
            dropshipper_price: 100,
            regular_price: 200,
            stock_status: 'in_stock',
            stock_qty: 5,
            description_html: '<p>Sizes: M, L, XL</p>',
            categories: ["Men's Fashion", 'Shirts', 'Polo Shirts'],
          },
        }), { status: 200 });
      }
      const page = Number(url.searchParams.get('page'));
      return new Response(JSON.stringify({
        success: true,
        data: [{
          id: page,
          source: 'dropshop',
          slug: `supplier-product-${page}`,
          name: `Supplier product ${page}`,
          dropshipper_price: 100,
          regular_price: 200,
          stock_status: 'in_stock',
          stock_qty: 5,
        }],
        meta: { total: 101, page, limit: 100, total_pages: 2 },
      }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { fetchResellApiProducts } = await import('../../src/modules/products/source.js');
    const result = await fetchResellApiProducts();

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(result.products.map((product) => product.sourceId)).toEqual([
      'resellapi:dropshop:1',
      'resellapi:dropshop:2',
    ]);
    const firstProduct = result.products[0];
    if (!firstProduct) throw new Error('Expected the first supplier product');
    expect(firstProduct.description).toBe('Sizes: M, L, XL');
    expect(firstProduct.variants).toHaveLength(3);
    expect(firstProduct.category).toBe("Men's Fashion > Shirts > Polo Shirts");
  });
});
