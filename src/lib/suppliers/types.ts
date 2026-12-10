/** One article as a supplier lists it: what an import or a webservice delivers. */
export type SupplierArticleInput = {
  article_number: string;
  description: string;
  manufacturer?: string | null;
  unit: string;
  /** Net purchase price per unit in euro. */
  price: number;
  /** ISO date (yyyy-mm-dd) the price is valid on. */
  price_date: string;
};

/** A refreshed price for an article number the catalogue already knows. */
export type SupplierPrice = {
  article_number: string;
  price: number;
  price_date: string;
  unit?: string;
};

/** Every supplier sits behind this interface; the database column suppliers.adapter picks the implementation. */
export interface SupplierAdapter {
  code: string;
  name: string;
  /** False while the supplier key is missing: fetchPrices must then never contact the supplier. */
  isConfigured(): boolean;
  fetchPrices(articleNumbers: string[]): Promise<SupplierPrice[]>;
  searchArticles?(query: string): Promise<SupplierArticleInput[]>;
}
