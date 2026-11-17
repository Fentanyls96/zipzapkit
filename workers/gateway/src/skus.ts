/** The sole source of SKU terms and display prices. Fake-provider placeholders, not live offers. */
export const skus = [
  {
    id: 'pass-7d',
    nameKey: 'weekPass',
    features: ['export-all-pages', 'redact'],
    durationSeconds: 7 * 24 * 60 * 60,
    priceMinor: 0,
    currency: 'USD',
  },
] as const;

export type Sku = (typeof skus)[number];
export function findSku(id: string): Sku | undefined { return skus.find(sku => sku.id === id); }
