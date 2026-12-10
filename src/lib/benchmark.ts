import type { Currency, Property } from "./types";
import { PORTFOLIO } from "./data/client";
import { CLASS_SHORT, REGION_LABEL } from "./data/taxonomy";
import { convert, money, type ReportingCurrency } from "./fx";

export interface PortfolioSnapshot {
  totalValuation: number;
  totalIncome: number;
  weightedYield: number;
  avgExpiryYear: number;
  holdingCount: number;
  regionSharePct: number;
  sectorSharePct: number;
  currencySharePct: number;
}

export interface PortfolioImpactResult {
  currency: Currency;
  before: PortfolioSnapshot;
  after: PortfolioSnapshot;
  yieldDeltaBps: number;
  expiryDeltaYrs: number;
  regionLabel: string;
  sectorLabel: string;
  assetCurrency: Currency;
}

export function computePortfolioImpact(p: Property, reporting: ReportingCurrency): PortfolioImpactResult {
  const cur: Currency = reporting === "native" ? "GBP" : reporting;
  const norm = (s: string) => s.toLowerCase().trim().replace(/ies$/, "y").replace(/s$/, "");
  const targetSector = norm(p.sector);

  const baseRows = PORTFOLIO.map((h) => ({
    val: convert(h.valuation, h.currency, cur),
    inc: convert(h.income, h.currency, cur),
    region: h.region,
    sector: norm(h.sector),
    currency: h.currency,
    expiry: h.leaseExpiry,
  }));

  const snap = (rows: typeof baseRows): PortfolioSnapshot => {
    const totalValuation = rows.reduce((s, r) => s + r.val, 0);
    const totalIncome = rows.reduce((s, r) => s + r.inc, 0);
    const weightedYield = totalValuation > 0 ? (totalIncome / totalValuation) * 100 : 0;
    const avgExpiryYear = totalValuation > 0 ? rows.reduce((s, r) => s + r.expiry * r.val, 0) / totalValuation : 2033;
    const regionVal = rows.filter((r) => r.region === p.region).reduce((s, r) => s + r.val, 0);
    const sectorVal = rows.filter((r) => r.sector === targetSector).reduce((s, r) => s + r.val, 0);
    const curVal = rows.filter((r) => r.currency === p.currency).reduce((s, r) => s + r.val, 0);
    return {
      totalValuation,
      totalIncome,
      weightedYield,
      avgExpiryYear,
      holdingCount: rows.length,
      regionSharePct: totalValuation > 0 ? (regionVal / totalValuation) * 100 : 0,
      sectorSharePct: totalValuation > 0 ? (sectorVal / totalValuation) * 100 : 0,
      currencySharePct: totalValuation > 0 ? (curVal / totalValuation) * 100 : 0,
    };
  };

  const assetExpiry = Math.round(2026 + p.waultYears);
  const assetRow = {
    val: convert(p.askingPrice, p.currency, cur),
    inc: convert(p.netIncome, p.currency, cur),
    region: p.region,
    sector: targetSector,
    currency: p.currency,
    expiry: assetExpiry,
  };

  const before = snap(baseRows);
  const after = snap([...baseRows, assetRow]);

  return {
    currency: cur,
    before,
    after,
    yieldDeltaBps: Math.round((after.weightedYield - before.weightedYield) * 100),
    expiryDeltaYrs: Number((after.avgExpiryYear - before.avgExpiryYear).toFixed(1)),
    regionLabel: REGION_LABEL[p.region],
    sectorLabel: p.sector,
    assetCurrency: p.currency,
  };
}

export interface MarketBenchmark {
  peerLabel: string;
  peerCount: number;
  assetCapValGbpSqm: number;
  medianCapValGbpSqm: number;
  priceDiffPct: number;
  assetNiy: number;
  medianNiy: number;
  yieldDiffBps: number;
  headline: string;
}

const median = (nums: number[]): number => {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export function computeMarketBenchmark(p: Property, live: Property[]): MarketBenchmark {
  const regionalClassPeers = live.filter((x) => x.region === p.region && x.assetClass === p.assetClass);
  const classPeers = live.filter((x) => x.assetClass === p.assetClass);
  const peers = regionalClassPeers.length >= 3 ? regionalClassPeers : classPeers;
  const peerLabel =
    regionalClassPeers.length >= 3
      ? `${REGION_LABEL[p.region]} ${CLASS_SHORT[p.assetClass].toLowerCase()}`
      : `Global ${CLASS_SHORT[p.assetClass].toLowerCase()}`;

  const capVal = (x: Property) => convert(x.askingPrice, x.currency, "GBP") / Math.max(1, x.areaSqm);
  const assetCapValGbpSqm = capVal(p);
  const medianCapValGbpSqm = median(peers.map(capVal));
  const priceDiffPct = medianCapValGbpSqm > 0 ? Math.round(((assetCapValGbpSqm - medianCapValGbpSqm) / medianCapValGbpSqm) * 100) : 0;

  const medianNiy = Number(median(peers.map((x) => x.niy)).toFixed(2));
  const yieldDiffBps = Math.round((p.niy - medianNiy) * 100);

  const pricePhrase =
    Math.abs(priceDiffPct) <= 2
      ? `In line with the ${peerLabel} median per m²`
      : `Priced ${Math.abs(priceDiffPct)}% ${priceDiffPct < 0 ? "below" : "above"} the ${peerLabel} median per m²`;
  const yieldPhrase =
    Math.abs(yieldDiffBps) <= 5
      ? "with yield in line."
      : `with yield ${Math.abs(yieldDiffBps)} bps ${yieldDiffBps > 0 ? "above" : "below"}.`;

  return {
    peerLabel,
    peerCount: peers.length,
    assetCapValGbpSqm,
    medianCapValGbpSqm,
    priceDiffPct,
    assetNiy: p.niy,
    medianNiy,
    yieldDiffBps,
    headline: `${pricePhrase}, ${yieldPhrase}`,
  };
}

export interface FxBandRow {
  label: string;
  shiftPct: number;
  askingAtSpot: string;
  incomeInRep: string;
  yieldOnCost: string;
}

export interface FxSensitivity {
  sameCurrency: boolean;
  reportingCurrency: Currency;
  nativeCurrency: Currency;
  spotAskingFormatted: string;
  rows: FxBandRow[];
}

export function computeFxSensitivity(p: Property, reporting: ReportingCurrency): FxSensitivity {
  const repCur: Currency = reporting === "native" ? "GBP" : reporting;
  const sameCurrency = p.currency === repCur;
  const baseAsk = convert(p.askingPrice, p.currency, repCur);
  const baseInc = convert(p.netIncome, p.currency, repCur);
  const spotAskingFormatted = money(baseAsk, repCur);

  const shifts = [
    { label: `${p.currency} −10%`, shiftPct: -10 },
    { label: "Spot", shiftPct: 0 },
    { label: `${p.currency} +10%`, shiftPct: 10 },
  ];

  // keep purchase price fixed at spot so each row shows yield on GBP cost
  const rows: FxBandRow[] = shifts.map(({ label, shiftPct }) => {
    const mult = 1 + shiftPct / 100;
    const inc = baseInc * mult;
    const yoc = baseAsk > 0 ? (inc / baseAsk) * 100 : p.niy;
    return {
      label,
      shiftPct,
      askingAtSpot: spotAskingFormatted,
      incomeInRep: money(inc, repCur, { decimals: 2 }),
      yieldOnCost: `${yoc.toFixed(2)}%`,
    };
  });

  return { sameCurrency, reportingCurrency: repCur, nativeCurrency: p.currency, spotAskingFormatted, rows };
}
