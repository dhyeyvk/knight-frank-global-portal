import { CLIENT, PORTFOLIO } from "../data/client";
import { CLASS_SHORT, REGION_LABEL } from "../data/taxonomy";
import { runFilters, type Exclusion } from "../filters";
import { evaluateMandateFit, type MandatePrefs } from "../fit";
import { convert, money } from "../fx";
import { unleveredIRR } from "../underwrite";
import type { AssetClassId, Currency, FilterState, Property, RegionId, Sector } from "../types";

export interface ExtendedSearchParams {
  currencies?: Currency[];
  statuses?: Property["status"][];
  epcGrades?: string[];
  maxPhysicalRisk?: number | null;
  maxHeatDays?: number | null;
  minOccupancy?: number | null;
  excludeSectors?: Sector[];
  minMandateFit?: number | null;
  includeIds?: string[];
}

export interface AllocationBasketItem {
  id: string;
  name: string;
  city: string;
  country: string;
  region: RegionId;
  sector: Sector;
  askingFormatted: string;
  askingGBP: number;
  niy: number;
  waultYears: number;
  tenure: Property["tenure"];
  floodBand: Property["climate"]["floodBand"];
  weightPct: number;
}

export interface AllocationBasket {
  budgetGBP: number;
  budgetFormatted: string;
  totalCostGBP: number;
  totalCostFormatted: string;
  utilizationPct: number;
  blendedNiyPct: number;
  blendedWaultYears: number;
  annualIncomeGBP: number;
  annualIncomeFormatted: string;
  targetYieldPct: number | null;
  meetsTargetYield: boolean;
  highFloodRiskCount: number;
  regionMix: { label: string; pct: number }[];
  sectorMix: { label: string; pct: number }[];
  items: AllocationBasketItem[];
}

export interface StressTestRow {
  id: string;
  name: string;
  city: string;
  currency: Currency;
  askingFormatted: string;
  stressedPriceFormatted: string;
  entryNiyPct: number;
  baseExitYieldPct: number;
  stressedExitYieldPct: number;
  baseIrrPct: number;
  stressedIrrPct: number;
  irrDeltaBps: number;
  annualIncomeGBPFormatted: string;
  fxAdjustedIncomeGBPFormatted: string;
}

export interface StressTestResult {
  exitYieldShiftBps: number;
  priceDiscountPct: number;
  fxShiftPct: number;
  rentGrowthPct: number;
  rows: StressTestRow[];
  leaderId: string | null;
}

export interface PortfolioGapAnalysis {
  portfolioCount: number;
  portfolioValueGBP: number;
  portfolioValueFormatted: string;
  portfolioWeightedYieldPct: number;
  nearTermExpiries: { name: string; city: string; sector: string; leaseExpiry: number }[];
  currentRegionMix: { label: string; pct: number }[];
  underAllocatedRegions: string[];
  underAllocatedClasses: string[];
  recommendedIds: string[];
}

const EPC_ORDER = ["A+", "A", "B", "C", "D", "E", "F", "G"];

function epcMatch(epc: string, allowed: string[]): boolean {
  const norm = epc.toUpperCase().trim();
  return allowed.some((g) => {
    const clean = g.toUpperCase().trim();
    if (clean === "A") return norm === "A" || norm === "A+";
    if (clean.endsWith("+") && clean !== "A+") {
      const idx = EPC_ORDER.indexOf(clean.replace("+", ""));
      const pIdx = EPC_ORDER.indexOf(norm);
      return idx >= 0 && pIdx >= 0 && pIdx <= idx;
    }
    return norm === clean;
  });
}

// static index for prompt caching (confidential NDA schedules are never included here)
export function buildRichCatalogue(allProps: Property[]): string {
  return allProps
    .map((p) => {
      const gbp = convert(p.askingPrice, p.currency, "GBP");
      const capValPerSqm = Math.round(gbp / Math.max(1, p.areaSqm));
      const crrem = p.climate.crremStrandingYear ? `strand:${p.climate.crremStrandingYear}` : "crrem:2050";
      const nda = p.restricted ? "NDA" : "open";
      const status = p.status === "Available" ? "Avail" : p.status;
      return `${p.id}|${p.name}|${p.city},${p.country}|${p.region}|${p.assetClass}/${p.sector}|${status}|${p.currency}${(p.askingPrice / 1e6).toFixed(1)}m(£${(gbp / 1e6).toFixed(0)}m)|${p.niy}%|£${capValPerSqm}/m2|${Math.round(p.areaSqm)}m2|${p.waultYears}y|occ:${p.occupancy}%|${p.tenure[0]}|EPC:${p.esg.epc}|flood:${p.climate.floodBand}|heat:+${p.climate.heatStressDays2050}d|${crrem}|risk:${p.climate.physicalRiskScore}|${p.yearBuilt}|${nda}|${p.district}`;
    })
    .join("\n");
}

export function applyExtendedSearch(
  allProps: Property[],
  baseFilters: FilterState,
  extra: ExtendedSearchParams,
  shortlist: string[],
  mandate?: MandatePrefs,
): { results: Property[]; exclusions: Exclusion[]; extraNotes: string[] } {
  const extraNotes: string[] = [];
  const baseOut = runFilters(allProps, baseFilters, { shortlist });
  let list = baseOut.results;
  const exclusions: Exclusion[] = [...baseOut.exclusions];

  if (extra.includeIds?.length) {
    const idSet = new Set(extra.includeIds);
    const byId = list.filter((p) => idSet.has(p.id));
    if (byId.length > 0) {
      list = byId;
    } else {
      const fromAll = extra.includeIds.map((id) => allProps.find((p) => p.id === id)).filter((p): p is Property => !!p);
      if (fromAll.length > 0) list = fromAll;
    }
  }

  if (extra.currencies?.length) {
    const curSet = new Set(extra.currencies);
    list = list.filter((p) => curSet.has(p.currency));
    extraNotes.push(`Currencies: ${extra.currencies.join(", ")}`);
  }

  if (extra.statuses?.length) {
    const stSet = new Set(extra.statuses);
    list = list.filter((p) => stSet.has(p.status));
    extraNotes.push(`Status: ${extra.statuses.join(", ")}`);
  }

  if (extra.epcGrades?.length) {
    list = list.filter((p) => epcMatch(p.esg.epc, extra.epcGrades!));
    extraNotes.push(`EPC: ${extra.epcGrades.join("/")}`);
  }

  if (typeof extra.maxPhysicalRisk === "number" && Number.isFinite(extra.maxPhysicalRisk)) {
    const cap = extra.maxPhysicalRisk;
    list = list.filter((p) => p.climate.physicalRiskScore <= cap);
    extraNotes.push(`Physical risk ≤ ${cap}/100`);
  }

  if (typeof extra.maxHeatDays === "number" && Number.isFinite(extra.maxHeatDays)) {
    const cap = extra.maxHeatDays;
    list = list.filter((p) => p.climate.heatStressDays2050 <= cap);
    extraNotes.push(`Heat stress ≤ +${cap}d`);
  }

  if (typeof extra.minOccupancy === "number" && Number.isFinite(extra.minOccupancy)) {
    const min = extra.minOccupancy;
    list = list.filter((p) => p.occupancy >= min);
    extraNotes.push(`Occupancy ≥ ${min}%`);
  }

  if (extra.excludeSectors?.length) {
    const blocked = new Set(extra.excludeSectors);
    list = list.filter((p) => !blocked.has(p.sector));
    extraNotes.push(`Excl. ${extra.excludeSectors.join(", ")}`);
  }

  if (typeof extra.minMandateFit === "number" && extra.minMandateFit > 0 && mandate) {
    const floor = extra.minMandateFit;
    list = list.filter((p) => evaluateMandateFit(p, mandate).matched >= floor);
    extraNotes.push(`Mandate fit ≥ ${floor}/5`);
  }

  return { results: list, exclusions, extraNotes };
}

export function buildAllocation(
  allProps: Property[],
  params: {
    budgetGBP: number;
    targetYieldPct?: number | null;
    maxAssets?: number | null;
    regions?: RegionId[];
    classes?: AssetClassId[];
    sectors?: Sector[];
    currencies?: Currency[];
    excludeLeasehold?: boolean;
    lowFloodOnly?: boolean;
    crremAlignedOnly?: boolean;
    diversifyRegions?: boolean;
  },
): { basket: AllocationBasket; properties: Property[] } {
  const budgetGBP = Math.max(30_000_000, Math.min(2_500_000_000, Math.round(params.budgetGBP || 300_000_000)));
  const maxAssets = Math.max(2, Math.min(6, Math.round(params.maxAssets || 4)));
  const targetYield = typeof params.targetYieldPct === "number" && Number.isFinite(params.targetYieldPct) ? params.targetYieldPct : null;
  const diversify = params.diversifyRegions !== false;

  const eligible = allProps.filter((p) => {
    if (p.archived || !p.incomeProducing) return false;
    const gbp = convert(p.askingPrice, p.currency, "GBP");
    if (gbp > budgetGBP * 0.95) return false;
    if (params.regions?.length && !params.regions.includes(p.region)) return false;
    if (params.classes?.length && !params.classes.includes(p.assetClass)) return false;
    if (params.sectors?.length && !params.sectors.includes(p.sector)) return false;
    if (params.currencies?.length && !params.currencies.includes(p.currency)) return false;
    if (params.excludeLeasehold && p.tenure !== "Freehold") return false;
    if (params.lowFloodOnly && p.climate.floodBand === "High") return false;
    if (params.crremAlignedOnly && p.climate.crremStrandingYear !== null) return false;
    return true;
  });

  // cap candidate pool to top 16 so subset search stays instant
  const scored = eligible
    .map((p) => {
      const gbp = convert(p.askingPrice, p.currency, "GBP");
      const incGBP = convert(p.netIncome, p.currency, "GBP");
      const climateBonus = (p.climate.floodBand === "Low" ? 0.25 : 0) + (p.climate.crremStrandingYear === null ? 0.2 : 0);
      return { p, gbp, incGBP, score: p.niy + climateBonus + Math.min(p.waultYears, 12) * 0.04 };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 16);

  let bestCombo: typeof scored = [];
  let bestObj = -Infinity;

  const evalCombo = (combo: typeof scored, sumGbp: number) => {
    if (combo.length === 0) return;
    const util = sumGbp / budgetGBP;
    const blendedNiy = combo.reduce((s, x) => s + x.p.niy * x.gbp, 0) / sumGbp;
    const uniqueRegions = new Set(combo.map((x) => x.p.region)).size;
    const uniqueSectors = new Set(combo.map((x) => x.p.assetClass)).size;
    const yieldPenalty = targetYield != null && blendedNiy < targetYield ? (targetYield - blendedNiy) * 28 : 0;
    const overPenalty = util > 1.03 ? (util - 1.03) * 120 : 0;
    const underPenalty = util < 0.7 ? (0.7 - util) * 12 : 0;
    const divScore = diversify ? uniqueRegions * 1.4 + uniqueSectors * 0.7 : 0;
    const obj = blendedNiy * 3.2 + Math.min(util, 1.0) * 5.0 + divScore - yieldPenalty - overPenalty - underPenalty;
    if (obj > bestObj) {
      bestObj = obj;
      bestCombo = [...combo];
    }
  };

  const dfs = (idx: number, chosen: typeof scored, sumGbp: number) => {
    if (chosen.length > 0) evalCombo(chosen, sumGbp);
    if (chosen.length >= maxAssets || idx >= scored.length) return;
    for (let i = idx; i < scored.length; i++) {
      const nextSum = sumGbp + scored[i].gbp;
      if (nextSum <= budgetGBP * 1.04) {
        chosen.push(scored[i]);
        dfs(i + 1, chosen, nextSum);
        chosen.pop();
      }
    }
  };

  dfs(0, [], 0);

  const chosen = bestCombo.sort((a, b) => b.p.niy - a.p.niy);
  const totalCostGBP = chosen.reduce((s, x) => s + x.gbp, 0);
  const annualIncomeGBP = chosen.reduce((s, x) => s + x.incGBP, 0);
  const blendedNiyPct = totalCostGBP > 0 ? Number((chosen.reduce((s, x) => s + x.p.niy * x.gbp, 0) / totalCostGBP).toFixed(2)) : 0;
  const blendedWaultYears = annualIncomeGBP > 0 ? Number((chosen.reduce((s, x) => s + x.p.waultYears * x.incGBP, 0) / annualIncomeGBP).toFixed(1)) : 0;
  const utilizationPct = budgetGBP > 0 ? Number(((totalCostGBP / budgetGBP) * 100).toFixed(1)) : 0;

  const regMap = new Map<string, number>();
  const secMap = new Map<string, number>();
  for (const x of chosen) {
    const rLabel = REGION_LABEL[x.p.region];
    regMap.set(rLabel, (regMap.get(rLabel) ?? 0) + x.gbp);
    const sLabel = CLASS_SHORT[x.p.assetClass];
    secMap.set(sLabel, (secMap.get(sLabel) ?? 0) + x.gbp);
  }

  const regionMix = [...regMap.entries()]
    .map(([label, v]) => ({ label, pct: totalCostGBP > 0 ? Math.round((v / totalCostGBP) * 100) : 0 }))
    .sort((a, b) => b.pct - a.pct);
  const sectorMix = [...secMap.entries()]
    .map(([label, v]) => ({ label, pct: totalCostGBP > 0 ? Math.round((v / totalCostGBP) * 100) : 0 }))
    .sort((a, b) => b.pct - a.pct);

  const items: AllocationBasketItem[] = chosen.map((x) => ({
    id: x.p.id,
    name: x.p.name,
    city: x.p.city,
    country: x.p.country,
    region: x.p.region,
    sector: x.p.sector,
    askingFormatted: money(x.p.askingPrice, x.p.currency),
    askingGBP: Math.round(x.gbp),
    niy: x.p.niy,
    waultYears: x.p.waultYears,
    tenure: x.p.tenure,
    floodBand: x.p.climate.floodBand,
    weightPct: totalCostGBP > 0 ? Math.round((x.gbp / totalCostGBP) * 100) : 0,
  }));

  return {
    basket: {
      budgetGBP,
      budgetFormatted: money(budgetGBP, "GBP"),
      totalCostGBP: Math.round(totalCostGBP),
      totalCostFormatted: money(totalCostGBP, "GBP"),
      utilizationPct,
      blendedNiyPct,
      blendedWaultYears,
      annualIncomeGBP: Math.round(annualIncomeGBP),
      annualIncomeFormatted: money(annualIncomeGBP, "GBP", { decimals: 2 }),
      targetYieldPct: targetYield,
      meetsTargetYield: targetYield == null || blendedNiyPct >= targetYield,
      highFloodRiskCount: chosen.filter((x) => x.p.climate.floodBand === "High").length,
      regionMix,
      sectorMix,
      items,
    },
    properties: chosen.map((x) => x.p),
  };
}

export function stressTestAssets(
  props: Property[],
  params: {
    exitYieldShiftBps?: number | null;
    priceDiscountPct?: number | null;
    fxShiftPct?: number | null;
    rentGrowthPct?: number | null;
  },
): StressTestResult {
  const exitShiftBps = typeof params.exitYieldShiftBps === "number" && Number.isFinite(params.exitYieldShiftBps) ? Math.max(-200, Math.min(300, Math.round(params.exitYieldShiftBps))) : 50;
  const discountPct = typeof params.priceDiscountPct === "number" && Number.isFinite(params.priceDiscountPct) ? Math.max(-20, Math.min(30, params.priceDiscountPct)) : 0;
  const fxShiftPct = typeof params.fxShiftPct === "number" && Number.isFinite(params.fxShiftPct) ? Math.max(-25, Math.min(25, params.fxShiftPct)) : 0;
  const rentGrowthPct = typeof params.rentGrowthPct === "number" && Number.isFinite(params.rentGrowthPct) ? Math.max(0, Math.min(6, params.rentGrowthPct)) : 2.5;

  const rows: StressTestRow[] = props.slice(0, 4).map((p) => {
    const baseExitYield = Number(Math.max(3.25, p.niy + 0.15).toFixed(2));
    const stressedExitYield = Number(Math.max(2.75, baseExitYield + exitShiftBps / 100).toFixed(2));
    const stressedPrice = Math.round(p.askingPrice * (1 - discountPct / 100));
    const entryNiy = stressedPrice > 0 ? Number(((p.netIncome / (stressedPrice * 1.068)) * 100).toFixed(2)) : p.niy;
    const baseIrr = Number(unleveredIRR(p.askingPrice, p.netIncome, rentGrowthPct / 100, 10, baseExitYield).toFixed(2));
    const stressedIrr = Number(unleveredIRR(stressedPrice, p.netIncome, rentGrowthPct / 100, 10, stressedExitYield).toFixed(2));
    const gbpInc = convert(p.netIncome, p.currency, "GBP");
    const fxInc = p.currency === "GBP" ? gbpInc : gbpInc * (1 + fxShiftPct / 100);

    return {
      id: p.id,
      name: p.name,
      city: p.city,
      currency: p.currency,
      askingFormatted: money(p.askingPrice, p.currency),
      stressedPriceFormatted: money(stressedPrice, p.currency),
      entryNiyPct: discountPct === 0 ? p.niy : entryNiy,
      baseExitYieldPct: baseExitYield,
      stressedExitYieldPct: stressedExitYield,
      baseIrrPct: baseIrr,
      stressedIrrPct: stressedIrr,
      irrDeltaBps: Math.round((stressedIrr - baseIrr) * 100),
      annualIncomeGBPFormatted: money(gbpInc, "GBP", { decimals: 2 }),
      fxAdjustedIncomeGBPFormatted: money(fxInc, "GBP", { decimals: 2 }),
    };
  });

  rows.sort((a, b) => b.stressedIrrPct - a.stressedIrrPct);
  return {
    exitYieldShiftBps: exitShiftBps,
    priceDiscountPct: discountPct,
    fxShiftPct,
    rentGrowthPct,
    rows,
    leaderId: rows[0]?.id ?? null,
  };
}

export function analyzePortfolioGap(
  allProps: Property[],
  mandate?: Partial<MandatePrefs>,
): { analysis: PortfolioGapAnalysis; properties: Property[] } {
  const mRegions: RegionId[] = mandate?.regions?.length ? mandate.regions : CLIENT.mandate.regions;
  const mClasses: AssetClassId[] = mandate?.classes?.length ? mandate.classes : CLIENT.mandate.classes;
  const targetNiy = mandate?.targetNiy ?? CLIENT.mandate.targetNiy;
  const lotMinGBP = mandate?.lotMinGBP ?? CLIENT.mandate.lotMinGBP;
  const lotMaxGBP = mandate?.lotMaxGBP ?? CLIENT.mandate.lotMaxGBP;

  let totalValGBP = 0;
  let weightedYieldNum = 0;
  const regVal = new Map<RegionId, number>();
  const clsVal = new Map<AssetClassId, number>();

  const sectorToClass = (s: string): AssetClassId => {
    const low = s.toLowerCase();
    if (low.includes("logistic") || low.includes("data")) return "industrial";
    if (low.includes("office")) return "offices";
    if (low.includes("hotel") || low.includes("resort")) return "hotels";
    if (low.includes("retail")) return "retail";
    if (low.includes("mixed")) return "mixed-use";
    return "other";
  };

  for (const h of PORTFOLIO) {
    const gbp = convert(h.valuation, h.currency, "GBP");
    const hYield = h.valuation > 0 ? (h.income / h.valuation) * 100 : 0;
    totalValGBP += gbp;
    weightedYieldNum += hYield * gbp;
    regVal.set(h.region, (regVal.get(h.region) ?? 0) + gbp);
    const cls = sectorToClass(h.sector);
    clsVal.set(cls, (clsVal.get(cls) ?? 0) + gbp);
  }

  const currentRegionMix = [...regVal.entries()]
    .map(([r, v]) => ({ label: REGION_LABEL[r], pct: Math.round((v / Math.max(1, totalValGBP)) * 100) }))
    .sort((a, b) => b.pct - a.pct);

  const underRegions = mRegions.filter((r) => ((regVal.get(r) ?? 0) / Math.max(1, totalValGBP)) < 0.2);
  const underClasses = mClasses.filter((c) => ((clsVal.get(c) ?? 0) / Math.max(1, totalValGBP)) < 0.2);

  const nearTermExpiries = PORTFOLIO.filter((h) => h.leaseExpiry <= 2029).map((h) => ({
    name: h.name,
    city: h.city,
    sector: h.sector,
    leaseExpiry: h.leaseExpiry,
  }));

  const gapPicks = allProps
    .filter((p) => !p.archived && p.incomeProducing)
    .map((p) => {
      const gbp = convert(p.askingPrice, p.currency, "GBP");
      let score = 0;
      if (underRegions.includes(p.region)) score += 4;
      else if (mRegions.includes(p.region)) score += 1.5;
      if (underClasses.includes(p.assetClass)) score += 4;
      else if (mClasses.includes(p.assetClass)) score += 1.5;
      if (p.niy >= targetNiy) score += 2.5 + (p.niy - targetNiy) * 0.5;
      if (gbp >= lotMinGBP && gbp <= lotMaxGBP) score += 2;
      if (p.waultYears >= 8) score += 1.2;
      if (p.climate.floodBand === "Low") score += 0.6;
      return { p, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.p);

  return {
    analysis: {
      portfolioCount: PORTFOLIO.length,
      portfolioValueGBP: Math.round(totalValGBP),
      portfolioValueFormatted: money(totalValGBP, "GBP"),
      portfolioWeightedYieldPct: Number((weightedYieldNum / Math.max(1, totalValGBP)).toFixed(2)),
      nearTermExpiries,
      currentRegionMix,
      underAllocatedRegions: underRegions.map((r) => REGION_LABEL[r]),
      underAllocatedClasses: underClasses.map((c) => CLASS_SHORT[c]),
      recommendedIds: gapPicks.map((p) => p.id),
    },
    properties: gapPicks,
  };
}
