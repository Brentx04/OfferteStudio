import "server-only";
import type { SupplierAdapter, SupplierPrice } from "./types";

/**
 * Cebeo B2B webservice adapter (XML over HTTP POST, version 2.0.0, see
 * https://b2b.cebeo.be/nl/webservices/index.html).
 *
 * Server-only environment variables (never NEXT_PUBLIC_):
 *   CEBEO_CUSTOMER_NUMBER  customer number
 *   CEBEO_USERNAME         user name
 *   CEBEO_PASSWORD         separate connection password ("koppelingspaswoord")
 *   CEBEO_ENDPOINT         optional, defaults to https://b2b.cebeo.be/webservices/xml
 *
 * Without the three credentials isConfigured() is false and nothing is ever sent to Cebeo.
 *
 * Caveat: Cebeo's XML schema pages (eshop.cebeo.be/b2b/XMLschema/2.0.0) answer 403 without a
 * key, so the element names below are modelled from the public overview, not from the schema.
 * Check buildPriceRequestXml() and parsePriceResponseXml() against the schema as soon as the
 * key arrives; they are the only two places that know the message shape.
 */

export const CEBEO_VERSION = "2.0.0";
const DEFAULT_ENDPOINT = "https://b2b.cebeo.be/webservices/xml";
const BATCH = 100;
export const CEBEO_KEY_MISSING =
  "Cebeo-sleutel ontbreekt: vraag klantnummer, gebruikersnaam en koppelingspaswoord aan via de accountmanager.";

type Credentials = { customerNumber: string; username: string; password: string };

function credentials(): Credentials | null {
  const customerNumber = process.env.CEBEO_CUSTOMER_NUMBER?.trim();
  const username = process.env.CEBEO_USERNAME?.trim();
  const password = process.env.CEBEO_PASSWORD;
  return customerNumber && username && password ? { customerNumber, username, password } : null;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const unesc = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Builds the price request message. Exported so it can be inspected without credentials or network. */
export function buildPriceRequestXml(articleNumbers: string[], creds: Credentials = { customerNumber: "", username: "", password: "" }): string {
  const articles = articleNumbers.map((n) => `    <Article><ArticleNumber>${esc(n)}</ArticleNumber></Article>`).join("\n");
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<Request version="${CEBEO_VERSION}" type="PriceRequest">`,
    `  <Credentials>`,
    `    <CustomerNumber>${esc(creds.customerNumber)}</CustomerNumber>`,
    `    <UserName>${esc(creds.username)}</UserName>`,
    `    <Password>${esc(creds.password)}</Password>`,
    `  </Credentials>`,
    `  <Articles>`,
    articles,
    `  </Articles>`,
    `</Request>`,
  ].join("\n");
}

const tag = (block: string, names: string[]): string | null => {
  for (const n of names) {
    const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i").exec(block);
    if (m) return unesc((m[1] ?? "").trim());
  }
  return null;
};

const toNumber = (s: string | null) => {
  if (!s) return NaN;
  const t = s.replace(/\s/g, "");
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};

/** Reads the known response shape: one <Article> block per article with number, net price, unit and date. */
export function parsePriceResponseXml(xml: string): SupplierPrice[] {
  const out: SupplierPrice[] = [];
  const re = /<Article(?:\s[^>]*)?>([\s\S]*?)<\/Article>/gi;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const block = m[1] ?? "";
    const article_number = tag(block, ["ArticleNumber", "ArticleNr"]);
    // TODO: confirm the element name against the schema. Prices quoted per 100 or per 1000 carry a factor.
    const per = toNumber(tag(block, ["PriceQuantity", "PriceUnit"]));
    const factor = Number.isFinite(per) && per > 0 ? per : 1;
    const price = toNumber(tag(block, ["NetPrice", "Price"])) / factor;
    if (!article_number || !Number.isFinite(price) || price < 0) continue;
    const date = tag(block, ["PriceDate", "Date"]);
    out.push({
      article_number,
      price,
      price_date: date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : new Date().toISOString().slice(0, 10),
      unit: tag(block, ["Unit", "OrderUnit"]) ?? undefined,
    });
  }
  return out;
}

export const cebeoAdapter: SupplierAdapter = {
  code: "CEBEO",
  name: "Cebeo",
  isConfigured: () => credentials() !== null,
  async fetchPrices(articleNumbers) {
    const creds = credentials();
    if (!creds) throw new Error(CEBEO_KEY_MISSING);
    const endpoint = process.env.CEBEO_ENDPOINT?.trim() || DEFAULT_ENDPOINT;
    const result: SupplierPrice[] = [];
    for (let i = 0; i < articleNumbers.length; i += BATCH) {
      let res: Response;
      try {
        res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "text/xml; charset=utf-8", Accept: "text/xml" },
          body: buildPriceRequestXml(articleNumbers.slice(i, i + BATCH), creds),
          signal: AbortSignal.timeout(20_000),
          cache: "no-store",
        });
      } catch {
        throw new Error("Cebeo is niet bereikbaar. Probeer het later opnieuw.");
      }
      if (!res.ok) throw new Error(`Cebeo weigerde de aanvraag (status ${res.status}). Controleer de gegevens van de koppeling.`);
      result.push(...parsePriceResponseXml(await res.text()));
    }
    return result;
  },
};
