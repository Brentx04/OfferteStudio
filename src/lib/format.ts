// One way to show dates and missing values across the app (Belgian Dutch, Brussels time, so
// server and browser print the same day).

const short = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "short", year: "numeric" });
const long = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "long", year: "numeric" });
const month = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", month: "long", year: "numeric" });

const parse = (d: string | Date) => (d instanceof Date ? d : new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00Z` : d));

/** "10 dec. 2026": dates in lists and tables. */
export const formatDate = (d: string | Date | null | undefined) => (d ? short.format(parse(d)).replace(".", "") : "–");

/** "10 december 2026": dates in sentences and documents. */
export const formatDateLong = (d: string | Date | null | undefined) => (d ? long.format(parse(d)) : "–");

/** "december 2026": a period such as a progress statement month. */
export const formatMonth = (d: string | Date | null | undefined) => (d ? month.format(parse(d)) : "–");

/** Placeholder for a value that does not exist (not for a real zero). */
export const NONE = "–";
