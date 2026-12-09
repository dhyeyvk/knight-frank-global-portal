import type { Currency, Property, RegionId } from "./types";

export const USD_PER: Record<Currency, number> = {
  GBP: 1.27,
  EUR: 1.08,
  AED: 0.2723,
  USD: 1,
  SGD: 0.745,
  AUD: 0.655,
  CHF: 1.13,
};
export const FX_NOTE = "Illustrative FX, fixed 1 Dec 2026";

export const CURRENCIES = Object.keys(USD_PER) as Currency[];

export const convert = (amount: number, from: Currency, to: Currency) => (amount * USD_PER[from]) / USD_PER[to];

export type ReportingCurrency = "native" | "GBP" | "USD" | "EUR";

const PREFIX: Record<Currency, string> = {
  GBP: "£",
  EUR: "€",
  USD: "US$",
  AED: "AED ",
  SGD: "S$",
  AUD: "A$",
  CHF: "CHF ",
};

export const currencyPrefix = (c: Currency) => PREFIX[c];

export function money(amount: number, currency: Currency, opts: { decimals?: number; plain?: boolean } = {}) {
  const abs = Math.abs(amount);
  let value: string;
  if (abs >= 1e9) value = `${parseFloat((amount / 1e9).toFixed(opts.decimals ?? 2))}bn`;
  else if (abs >= 1e6) {
    const mv = amount / 1e6;
    const d = opts.decimals ?? (Math.abs(mv - Math.round(mv)) < 0.05 ? 0 : 1);
    value = `${mv.toFixed(d)}m`;
  }
  else if (abs >= 1e3) value = `${(amount / 1e3).toFixed(0)}k`;
  else value = amount.toFixed(0);
  return opts.plain ? value : `${PREFIX[currency]}${value}`;
}

export function displayMoney(amount: number, native: Currency, reporting: ReportingCurrency, decimals?: number) {
  if (reporting === "native" || reporting === native) return money(amount, native, { decimals });
  return money(convert(amount, native, reporting), reporting, { decimals });
}

export const priceIn = (p: Property, c: Currency) => convert(p.askingPrice, p.currency, c);
export const incomeIn = (p: Property, c: Currency) => convert(p.netIncome, p.currency, c);

export const REGION_CURRENCY: Partial<Record<RegionId, Currency>> = {
  uk: "GBP",
  europe: "EUR",
  "middle-east": "AED",
  usa: "USD",
  asia: "SGD",
  australia: "AUD",
  africa: "USD",
  "rest-of-world": "USD",
};
