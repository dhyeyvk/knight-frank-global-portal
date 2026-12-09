import type { Property } from "./types";
import { CLIENT } from "./data/client";
import { convert, money } from "./fx";
import { pct } from "./format";

export function priceForTargetNIY(netIncome: number, targetNIY: number, purchaserCostsPct = 6.8): number {
  if (netIncome <= 0 || targetNIY <= 0) return 0;
  const grossFactor = 1 + purchaserCostsPct / 100;
  return netIncome / ((targetNIY / 100) * grossFactor);
}

export function unleveredIRR(
  price: number,
  income: number,
  rentGrowth: number,
  holdYears = 10,
  exitYield: number,
  purchaserCostsPct = 6.8,
): number {
  if (price <= 0 || income <= 0 || exitYield <= 0 || holdYears < 1) return 0;
  const grossEntry = price * (1 + purchaserCostsPct / 100);
  const cfs: number[] = [-grossEntry];
  for (let t = 1; t <= holdYears; t++) {
    const noi = income * Math.pow(1 + rentGrowth, t - 1);
    if (t === holdYears) {
      const exitNoi = income * Math.pow(1 + rentGrowth, holdYears);
      const exitNet = (exitNoi / (exitYield / 100)) * 0.985;
      cfs.push(noi + exitNet);
    } else {
      cfs.push(noi);
    }
  }

  const npv = (r: number) => {
    let sum = 0;
    for (let t = 0; t < cfs.length; t++) sum += cfs[t] / Math.pow(1 + r, t);
    return sum;
  };

  // bisect across [-35%, 85%] for unlevered IRR
  let lo = -0.35;
  let hi = 0.85;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) * 0.5;
    if (npv(mid) > 0) lo = mid;
    else hi = mid;
  }
  return Number((((lo + hi) * 0.5) * 100).toFixed(2));
}

export interface SensitivityCell {
  discountPct: number;
  price: number;
  exitYield: number;
  irr: number;
  meetsTarget: boolean;
}

export interface SensitivityGrid {
  discounts: number[];
  exitYields: number[];
  rows: SensitivityCell[][];
}

export function buildSensitivityGrid(
  basePrice: number,
  income: number,
  rentGrowth: number,
  baseExitYield: number,
  targetIRR = 8.0,
): SensitivityGrid {
  const discounts = [-10, -6, -3, 0];
  const exitYields = [
    Number(Math.max(2.5, baseExitYield - 0.5).toFixed(2)),
    Number(baseExitYield.toFixed(2)),
    Number((baseExitYield + 0.5).toFixed(2)),
  ];
  const rows = exitYields.map((ey) =>
    discounts.map((d) => {
      const price = basePrice * (1 + d / 100);
      const irr = unleveredIRR(price, income, rentGrowth, 10, ey);
      return { discountPct: d, price, exitYield: ey, irr, meetsTarget: irr >= targetIRR };
    }),
  );
  return { discounts, exitYields, rows };
}

export interface ReverseUnderwriting {
  offMandate: boolean;
  reasons: string[];
  targetNIY: number;
  targetIRR: number;
  lotMaxGBP: number;
  minWault: number;
  askingPrice: number;
  askingGBP: number;
  indicativePrice: number;
  discountPct: number;
  baseExitYield: number;
  rentGrowthPct: number;
  irrAtIndicative: number;
  irrAtAsking: number;
  grid: SensitivityGrid;
  headline: string;
}

export function evaluateReverseUnderwriting(p: Property, minWault = 5.0, targetIRR = 8.0): ReverseUnderwriting {
  const m = CLIENT.mandate;
  const askingGBP = convert(p.askingPrice, p.currency, "GBP");
  const yieldMiss = p.niy < m.targetNiy;
  const lotMiss = askingGBP > m.lotMaxGBP;
  const waultMiss = p.waultYears < minWault;
  const offMandate = yieldMiss || lotMiss || waultMiss;

  const reasons: string[] = [];
  if (yieldMiss) reasons.push(`NIY ${pct(p.niy)} is ${(m.targetNiy - p.niy).toFixed(2)}% below Meridian's ${pct(m.targetNiy)} target`);
  if (lotMiss) reasons.push(`Lot size ${money(askingGBP, "GBP")} exceeds ${money(m.lotMaxGBP, "GBP")} ceiling`);
  if (waultMiss) reasons.push(`WAULT ${p.waultYears.toFixed(1)} yrs sits below ${minWault.toFixed(1)} yr minimum`);

  let indicativePrice = yieldMiss
    ? priceForTargetNIY(p.netIncome, m.targetNiy, 6.8)
    : p.askingPrice * 0.94;
  indicativePrice = Math.max(p.askingPrice * 0.68, Math.min(p.askingPrice * 0.98, indicativePrice));
  indicativePrice = Math.round(indicativePrice / 100_000) * 100_000;

  const discountPct = Number((((indicativePrice - p.askingPrice) / p.askingPrice) * 100).toFixed(1));
  const rentGrowth = p.assetClass === "industrial" || p.sector === "Data Centre" ? 0.032 : 0.025;
  const baseExitYield = Number(Math.max(m.targetNiy, p.niy + 0.25).toFixed(2));
  const irrAtIndicative = unleveredIRR(indicativePrice, p.netIncome, rentGrowth, 10, baseExitYield);
  const irrAtAsking = unleveredIRR(p.askingPrice, p.netIncome, rentGrowth, 10, baseExitYield);
  const grid = buildSensitivityGrid(p.askingPrice, p.netIncome, rentGrowth, baseExitYield, targetIRR);

  const headline = `At ${money(indicativePrice, p.currency)} (${discountPct}% vs asking) it clears your ${pct(m.targetNiy)} target NIY. At a ${pct(baseExitYield)} exit, 10-year unlevered IRR holds at ${pct(irrAtIndicative)}.`;

  return {
    offMandate,
    reasons,
    targetNIY: m.targetNiy,
    targetIRR,
    lotMaxGBP: m.lotMaxGBP,
    minWault,
    askingPrice: p.askingPrice,
    askingGBP,
    indicativePrice,
    discountPct,
    baseExitYield,
    rentGrowthPct: Number((rentGrowth * 100).toFixed(1)),
    irrAtIndicative,
    irrAtAsking,
    grid,
    headline,
  };
}
