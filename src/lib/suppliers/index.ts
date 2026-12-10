import "server-only";
import { cebeoAdapter } from "./cebeo";
import { createImportAdapter } from "./import-adapter";
import type { SupplierAdapter } from "./types";

export type { SupplierAdapter, SupplierArticleInput, SupplierPrice } from "./types";

/** Picks the adapter for a supplier row (suppliers.adapter). Unknown values fall back to the import adapter. */
export function getAdapter(supplier: { adapter: string; code: string; name: string }): SupplierAdapter {
  if (supplier.adapter === "cebeo") return cebeoAdapter;
  return createImportAdapter(supplier.code, supplier.name);
}
