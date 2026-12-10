import type { SupplierAdapter, SupplierPrice } from "./types";

/**
 * Default adapter: prices come from an imported list (CSV or Excel) that is stored in
 * supplier_articles. There is nothing to fetch remotely, so a refresh returns no new prices.
 */
export function createImportAdapter(code: string, name: string): SupplierAdapter {
  return {
    code,
    name,
    isConfigured: () => true,
    async fetchPrices(): Promise<SupplierPrice[]> {
      return [];
    },
  };
}
