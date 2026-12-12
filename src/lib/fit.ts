import type { Property } from "./types";
import type { MandatePrefs } from "./recommend";
export type { MandatePrefs };
import { CLIENT } from "./data/client";
import { convert } from "./fx";

export interface FitCheck {
  key: "yield" | "lot" | "sector" | "region" | "tenure";
  label: string;
  ok: boolean;
}

export interface MandateFit {
  matched: number;
  total: number;
  checks: FitCheck[];
  summary: string;
}

export function evaluateMandateFit(p: Property, prefs?: MandatePrefs): MandateFit {
  const m = CLIENT.mandate;
  const regions = prefs?.regions?.length ? prefs.regions : m.regions;
  const countries = prefs?.countries ?? [];
  const classes = prefs?.classes?.length ? prefs.classes : m.classes;
  const targetNiy = prefs?.targetNiy ?? m.targetNiy;
  const lotMin = prefs?.lotMinGBP ?? m.lotMinGBP;
  const lotMax = prefs?.lotMaxGBP ?? m.lotMaxGBP;

  const lotGBP = convert(p.askingPrice, p.currency, "GBP");
  const geoOk = regions.includes(p.region) || (countries.length > 0 && countries.includes(p.country));

  const checks: FitCheck[] = [
    { key: "yield", label: "yield", ok: p.niy >= targetNiy },
    { key: "lot", label: "lot size", ok: lotGBP >= lotMin && lotGBP <= lotMax },
    { key: "sector", label: "sector", ok: classes.includes(p.assetClass) },
    { key: "tenure", label: "freehold", ok: p.tenure === "Freehold" },
    { key: "region", label: "region", ok: geoOk },
  ];

  const matched = checks.filter((c) => c.ok).length;
  const summary = checks.map((c) => `${c.ok ? "✓" : "✗"} ${c.label}`).join(" ");
  return { matched, total: checks.length, checks, summary };
}
