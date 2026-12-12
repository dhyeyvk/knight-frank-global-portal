import type { FilterState, Property, ViewMode } from "../types";
import { DEFAULT_FILTERS, describe, runFilters, suggestRelaxations, type Exclusion, type RelaxationOption, type Token } from "../filters";
import { convert, money } from "../fx";
import { area, pct, years } from "../format";
import { REGIONS, REGION_LABEL } from "../data/taxonomy";
import { recommend } from "../recommend";
import { CLIENT } from "../data/client";
import { parseQuery, type Metric } from "./parse";
import { analyzePortfolioGap, buildAllocation, stressTestAssets, type AllocationBasket, type StressTestResult } from "../ai/tools";

export interface AdvisorInsight {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}

export interface AdvisorUiAction {
  type: "shortlist" | "compare" | "open_ic" | "climate_loupe" | "set_view";
  ids?: string[];
  mode?: ViewMode;
}

export interface AssistantAnswer {
  query: string;
  kind: "results" | "compare" | "lookup" | "help" | "empty" | "advisory";
  answer: string;
  tokens: Token[];
  filters: FilterState;
  results: Property[];
  exclusions: Exclusion[];
  avgYield: number | null;
  totalValueGBP: number;
  compareIds: string[];
  focus: Property | null;
  notes: string[];
  followUps: string[];
  insights?: AdvisorInsight[];
  relaxations?: RelaxationOption[];
  working?: { checkedFigures: number; sources: string[] };
  allocation?: AllocationBasket | null;
  stressTest?: StressTestResult | null;
  steps?: string[];
  uiAction?: AdvisorUiAction | null;
  action?: "reset" | "atlas" | "shortlist-top";
  engine: "local" | "llm";
}

export const STARTER_SCREENS = [
  "Show me all logistics assets in Europe yielding above 6.5%.",
  "What hotels are available in the Middle East below AED 500 million?",
  "Compare the three highest-yielding office assets in the UK.",
  "Show me income-producing logistics investments in Europe between €50m and €150m, above 6%, excluding leasehold.",
];

export const ADVISORY_PROMPTS = [
  "What fits Meridian's mandate right now?",
  "Yields by region overview",
  "Strongest ESG & BREEAM assets",
  "Data centres with a WAULT above 9 years",
];

export const SHOWCASE_PROMPTS = [
  "Build me a £300m diversified Europe & Middle East portfolio yielding above 6.2%, freehold only, zero high flood risk.",
  "Stress-test the top 3 UK offices if exit yields widen by 50bps — which holds the best 10-year IRR?",
  "Compare Meridian's existing portfolio against the live book: where are we under-allocated and what fills the gap?",
];

export const BRIEF_PROMPTS = STARTER_SCREENS;
export const MORE_PROMPTS = ADVISORY_PROMPTS;

const list = (ps: Property[]) =>
  ps.length <= 1 ? ps.map((p) => p.name).join("") : `${ps.slice(0, -1).map((p) => p.name).join(", ")} and ${ps[ps.length - 1].name}`;

export function metricAnswer(p: Property, m: Metric | null): string {
  switch (m) {
    case "yield":
      return `${p.name} guides at ${pct(p.niy)} net initial yield on ${money(p.askingPrice, p.currency)} (${p.tenure.toLowerCase()}).`;
    case "price":
      return `${p.name} is offered at ${money(p.askingPrice, p.currency)} (${p.tenure.toLowerCase()}), reflecting ${pct(p.niy)} NIY.`;
    case "income":
      return `${p.name} generates ${money(p.netIncome, p.currency)} net income p.a.${p.incomeProducing ? "" : " upon practical completion"}.`;
    case "wault":
      return `${p.name} carries a ${years(p.waultYears)} WAULT at ${p.occupancy}% occupancy across ${p.tenantsCount} ${p.tenantsCount === 1 ? "occupier" : "occupiers"}.`;
    case "occupancy":
      return `${p.name} is ${p.occupancy}% let${p.incomeProducing ? "" : " (pre-let; completion pending)"} with a ${years(p.waultYears)} WAULT.`;
    case "tenure":
      return `${p.name} is ${p.tenure.toLowerCase()} — ${p.tenureDetail}.`;
    case "size":
      return `${p.name} extends to ${area(p, { both: true })} (${p.areaBasis}).`;
    case "esg":
      return `${p.name} holds ${p.esg.rating} (EPC ${p.esg.epc}). ${p.esg.note}.`;
    case "tenants":
      return `${p.name} is let to ${p.tenantsCount} ${p.tenantsCount === 1 ? "occupier" : "occupiers"}. Covenant and rent-roll schedules unlock on NDA inside the dossier.`;
    case "built":
      return `${p.name} was delivered in ${p.yearBuilt}.`;
    default:
      return `${p.name} (${p.city}) — ${p.descriptor}. ${pct(p.niy)} NIY at ${money(p.askingPrice, p.currency)}, ${p.tenure.toLowerCase()}, ${years(p.waultYears)} WAULT.`;
  }
}

export interface AskContext {
  prevFilters?: FilterState | null;
  currentResultIds?: string[];
  signedNdas?: string[];
  recent?: string[];
  searches?: string[];
}

function tryInterrogateCohort(
  query: string,
  cohort: Property[],
  prevFilters: FilterState,
  signedNdas: Set<string>,
): AssistantAnswer | null {
  if (!cohort.length) return null;
  const q = query.toLowerCase().trim();
  const isQuestion =
    /\b(which|who|what|whose)\b/.test(q) ||
    /\b(longest|shortest|highest|lowest|cheapest|most expensive|priciest|largest|biggest|smallest|tenant|occupier|covenant|flood|esg|epc|wault|yield)\b/.test(q);
  // skip follow-up shortcut if this looks like a fresh search
  const looksLikeNewScreen =
    /\b(show me|find|list|filter|only freehold|include leasehold|remove price|compare|in europe|in uk|in dubai|in middle east|in asia|in usa|hotels|offices|logistics|retail|data cent)\b/.test(q);
  if (!isQuestion || looksLikeNewScreen) return null;

  const base = {
    query,
    filters: prevFilters,
    notes: ["Answered over the active result set without changing filters."],
    engine: "local" as const,
  };
  const avgYield = cohort.reduce((s, p) => s + p.niy, 0) / cohort.length;
  const totalValueGBP = cohort.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
  const sources = cohort.slice(0, 5).map((p) => p.name);

  const asksTenant = /\b(tenant|occupier|covenant|rent roll|who'?s in|who is the tenant|leased to|erv)\b/.test(q);
  const floodScore = (p: Property) => (p.climate.floodBand === "High" ? 3 : p.climate.floodBand === "Medium" ? 2 : 1);

  let pick: Property | null = null;
  let answer = "";
  if (/\b(longest|highest|most)\b.*\b(wault|lease|term)\b|\b(wault|lease)\b.*\b(longest|highest)\b/.test(q)) {
    pick = [...cohort].sort((a, b) => b.waultYears - a.waultYears)[0];
    answer = `${pick.name} (${pick.city}) has the longest WAULT at ${years(pick.waultYears)}, guiding at ${pct(pick.niy)} NIY (${money(pick.askingPrice, pick.currency)}).`;
  } else if (/\b(shortest|lowest)\b.*\b(wault|lease|term)\b/.test(q)) {
    pick = [...cohort].sort((a, b) => a.waultYears - b.waultYears)[0];
    answer = `${pick.name} (${pick.city}) has the shortest WAULT at ${years(pick.waultYears)} (${pct(pick.niy)} NIY).`;
  } else if (/\b(cheapest|lowest price|least expensive|smallest ticket)\b/.test(q)) {
    pick = [...cohort].sort((a, b) => convert(a.askingPrice, a.currency, "GBP") - convert(b.askingPrice, b.currency, "GBP"))[0];
    answer = `${pick.name} (${pick.city}) is the lowest ticket at ${money(pick.askingPrice, pick.currency)} (${pct(pick.niy)} NIY, ${pick.tenure}).`;
  } else if (/\b(most expensive|priciest|highest price|largest ticket)\b/.test(q)) {
    pick = [...cohort].sort((a, b) => convert(b.askingPrice, b.currency, "GBP") - convert(a.askingPrice, a.currency, "GBP"))[0];
    answer = `${pick.name} (${pick.city}) is the largest ticket at ${money(pick.askingPrice, pick.currency)} (${pct(pick.niy)} NIY).`;
  } else if (/\b(highest|top|best)\b.*\b(yield|niy|return)\b/.test(q)) {
    pick = [...cohort].sort((a, b) => b.niy - a.niy)[0];
    answer = `${pick.name} (${pick.city}) leads the current set on yield at ${pct(pick.niy)} NIY on ${money(pick.askingPrice, pick.currency)}.`;
  } else if (/\b(largest|biggest)\b.*\b(size|area|floor|building)?\b/.test(q)) {
    pick = [...cohort].sort((a, b) => b.areaSqm - a.areaSqm)[0];
    answer = `${pick.name} (${pick.city}) is the largest asset at ${area(pick)} (${pct(pick.niy)} NIY).`;
  } else if (/\b(highest|worst|most|greatest)\b.*\b(flood|climate|risk)\b/.test(q)) {
    pick = [...cohort].sort((a, b) => floodScore(b) - floodScore(a) || b.climate.physicalRiskScore - a.climate.physicalRiskScore)[0];
    answer = `${pick.name} (${pick.city}) carries the highest flood and physical climate risk in this set (Flood: ${pick.climate.floodBand}, risk score ${pick.climate.physicalRiskScore}/100, +${pick.climate.heatStressDays2050} heat days by 2050).`;
  } else if (/\b(lowest|best|safest|least)\b.*\b(flood|climate|risk)\b/.test(q)) {
    pick = [...cohort].sort((a, b) => floodScore(a) - floodScore(b) || a.climate.physicalRiskScore - b.climate.physicalRiskScore)[0];
    answer = `${pick.name} (${pick.city}) carries the lowest physical climate risk score (${pick.climate.physicalRiskScore}/100, Flood: ${pick.climate.floodBand}, ${pick.climate.epcPath}).`;
  }

  if (asksTenant) {
    const targetList = pick ? [pick] : cohort;
    const unlocked = targetList.filter((p) => !p.restricted || signedNdas.has(p.id));
    let tenantNote: string;
    if (!unlocked.length) {
      tenantNote = pick
        ? `Occupier and ERV details for ${pick.name} are confidential until an NDA is signed in the dossier.`
        : `Occupier schedules and ERV for these ${cohort.length} assets are confidential until an NDA is signed. Open any dossier and click Sign NDA to unlock the rent roll.`;
    } else {
      const lines = unlocked.slice(0, 3).map((p) => {
        const topTenant = p.confidential.rentRoll[0]?.tenant ?? p.confidential.covenant;
        return `${p.name}: ${topTenant} (${years(p.waultYears)} WAULT)`;
      });
      tenantNote = pick ? `Lead occupier: ${lines[0].replace(`${pick.name}: `, "")}.` : `Lead occupiers across the unlocked cohort: ${lines.join("; ")}.`;
    }
    answer = answer ? `${answer} ${tenantNote}` : tenantNote;
    return {
      ...base,
      kind: "advisory",
      answer,
      tokens: describe(prevFilters),
      results: cohort,
      exclusions: [],
      avgYield,
      totalValueGBP,
      compareIds: cohort.slice(0, 3).map((p) => p.id),
      focus: pick ?? unlocked[0] ?? null,
      followUps: ["Which has the highest flood risk?", "Which is cheapest?", "Compare top 3"],
      working: { checkedFigures: pick ? 3 : Math.max(1, unlocked.length), sources },
    };
  }

  if (!pick) return null;
  return {
    ...base,
    kind: "advisory",
    answer,
    tokens: describe(prevFilters),
    results: cohort,
    exclusions: [],
    avgYield,
    totalValueGBP,
    compareIds: cohort.slice(0, 3).map((p) => p.id),
    focus: pick,
    followUps: ["Which is cheapest?", "Who's the tenant?", "Compare top 3"],
    working: { checkedFigures: 3, sources },
  };
}

export function ask(
  query: string,
  all: Property[],
  shortlist: string[],
  context?: AskContext,
): AssistantAnswer {
  if (context?.currentResultIds?.length && context.prevFilters) {
    const byId = new Map(all.map((p) => [p.id, p]));
    const cohort = context.currentResultIds.map((id) => byId.get(id)).filter((p): p is Property => !!p);
    const hit = tryInterrogateCohort(query, cohort, context.prevFilters, new Set(context.signedNdas ?? []));
    if (hit) return hit;
  }

  const parsed = parseQuery(query, all, context?.prevFilters);
  const base = {
    query,
    filters: parsed.filters,
    notes: parsed.notes,
    engine: "local" as const,
  };

  if (parsed.intent === "reset") {
    const avg = all.reduce((s, p) => s + p.niy, 0) / Math.max(1, all.length);
    return {
      ...base,
      kind: "results",
      answer: `Cleared active filters — showing all ${all.length} global opportunities.`,
      tokens: [],
      results: all,
      exclusions: [],
      avgYield: avg,
      totalValueGBP: all.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0),
      compareIds: [],
      focus: null,
      followUps: ["What fits Meridian's mandate right now?", "Yields by region overview", "Compare top 3 UK offices"],
      action: "reset",
    };
  }

  const qLow = query.toLowerCase();
  if (/\b(build|deploy|allocate|construct|assemble)\b.*\b(portfolio|basket|allocation|£|\$|€|\d+\s*(?:m|bn))\b/i.test(qLow) || /\bportfolio\b.*\b(£|\$|€)\s*\d+/i.test(qLow)) {
    const budgetMatch = qLow.match(/(£|\$|€|aed\s*)?(\d+(?:\.\d+)?)\s*(bn|b|m|million|billion)/i);
    let budgetGBP = 300_000_000;
    if (budgetMatch) {
      const val = Number(budgetMatch[2]) * (/^(bn|b|billion)$/i.test(budgetMatch[3]) ? 1e9 : 1e6);
      const sym = (budgetMatch[1] ?? "").trim().toLowerCase();
      const cur = sym === "€" ? "EUR" : sym === "$" ? "USD" : sym.startsWith("aed") ? "AED" : "GBP";
      budgetGBP = convert(val, cur, "GBP");
    }
    const { basket, properties } = buildAllocation(all, {
      budgetGBP,
      targetYieldPct: parsed.filters.yieldMin,
      regions: parsed.filters.regions.length ? parsed.filters.regions : undefined,
      classes: parsed.filters.classes.length ? parsed.filters.classes : undefined,
      sectors: parsed.filters.sectors.length ? parsed.filters.sectors : undefined,
      excludeLeasehold: parsed.filters.tenure === "Freehold" || /\bno\s+leasehold|freehold\s+only|exclud\w*\s+leasehold\b/.test(qLow),
      lowFloodOnly: /\bno\s+high\s+flood|zero\s+high\s+flood|low\s+flood\b/.test(qLow),
      crremAlignedOnly: parsed.filters.crremAlignedOnly,
    });
    if (properties.length > 0) {
      return {
        ...base,
        kind: "advisory",
        answer: `Constructed a ${properties.length}-asset basket deploying ${basket.totalCostFormatted} (${basket.utilizationPct}% of ${basket.budgetFormatted}) at ${basket.blendedNiyPct.toFixed(2)}% blended NIY and ${basket.blendedWaultYears.toFixed(1)} yrs WAULT (${basket.annualIncomeFormatted} p.a. income).`,
        tokens: describe(parsed.filters),
        results: properties,
        exclusions: [],
        avgYield: basket.blendedNiyPct,
        totalValueGBP: basket.totalCostGBP,
        compareIds: properties.slice(0, 3).map((p) => p.id),
        focus: null,
        allocation: basket,
        steps: ["Screened eligible assets", `Optimised ${basket.budgetFormatted} allocation`, `Verified ${properties.length}-asset blended metrics`],
        followUps: ["Compare this basket", "Stress-test these assets +50bps exit", "Shortlist top 3"],
      };
    }
  }

  if (/\b(stress[\s-]*test|exit\s+yield\s+widen|widen\w*\s+by\s+\d+\s*bps|irr\s+under\s+stress|shock)\b/i.test(qLow)) {
    const bpsMatch = qLow.match(/([+-]?\d+)\s*bps/i);
    const shiftBps = bpsMatch ? Number(bpsMatch[1]) : 50;
    const fxMatch = qLow.match(/fx[^0-9+-]*([+-]?\d+)\s*%/i);
    const fxShift = fxMatch ? Number(fxMatch[1]) : 0;
    const cohort =
      parsed.filters.regions.length || parsed.filters.classes.length || parsed.filters.sectors.length
        ? runFilters(all, { ...parsed.filters, sort: parsed.filters.sort === "curated" ? "yield-desc" : parsed.filters.sort, limit: parsed.filters.limit ?? 3 }, { shortlist }).results
        : (context?.currentResultIds?.length
            ? context.currentResultIds.map((id) => all.find((p) => p.id === id)).filter((p): p is Property => !!p).slice(0, 3)
            : all.slice(0, 3));
    if (cohort.length > 0) {
      const stress = stressTestAssets(cohort, { exitYieldShiftBps: shiftBps, fxShiftPct: fxShift });
      const lead = stress.rows[0];
      return {
        ...base,
        kind: "advisory",
        answer: `Under a +${stress.exitYieldShiftBps}bps exit-yield shock (${stress.rentGrowthPct}% p.a. rent growth), ${lead.name} holds the highest 10-year unlevered IRR at ${lead.stressedIrrPct.toFixed(2)}% (vs ${lead.baseIrrPct.toFixed(2)}% base, ${lead.irrDeltaBps}bps).`,
        tokens: describe(parsed.filters),
        results: cohort,
        exclusions: [],
        avgYield: cohort.reduce((s, p) => s + p.niy, 0) / cohort.length,
        totalValueGBP: cohort.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0),
        compareIds: cohort.slice(0, 3).map((p) => p.id),
        focus: null,
        stressTest: stress,
        steps: ["Selected comparison cohort", `Ran 10-yr DCF (+${stress.exitYieldShiftBps}bps exit)`, "Ranked by stressed IRR"],
        followUps: ["Compare these assets", "What if we get a 5% price discount?", "Which has the lowest flood risk?"],
      };
    }
  }

  if (/\b(under[\s-]*allocated|portfolio\s+gap|existing\s+portfolio.*fill|fill\s+the\s+gap|existing\s+holdings.*book)\b/i.test(qLow)) {
    const { analysis, properties } = analyzePortfolioGap(all);
    const avg = properties.length ? properties.reduce((s, p) => s + p.niy, 0) / properties.length : null;
    const totalValueGBP = properties.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
    return {
      ...base,
      kind: "advisory",
      answer: `${CLIENT.short}'s ${analysis.portfolioCount}-asset portfolio (${analysis.portfolioValueFormatted}, ${analysis.portfolioWeightedYieldPct.toFixed(2)}% weighted yield) is under-allocated to ${analysis.underAllocatedRegions.join(", ") || "target regions"} and ${analysis.underAllocatedClasses.join(", ") || "core sectors"}. Top gap-filling matches are led by ${properties[0]?.name ?? "—"} (${properties[0] ? pct(properties[0].niy) : "—"}).`,
      tokens: [{ key: "text", label: "Portfolio gap analysis" }],
      results: properties,
      exclusions: [],
      avgYield: avg,
      totalValueGBP,
      compareIds: properties.slice(0, 3).map((p) => p.id),
      focus: null,
      steps: ["Audited Meridian owned portfolio", "Mapped mandate under-allocations", "Matched gap-filling live opportunities"],
      followUps: ["Compare the top 3", "Build a £250m allocation from these", "Check near-term lease expiries"],
    };
  }

  if (parsed.intent === "mandate") {
    const recs = recommend(all, { shortlist, recent: context?.recent ?? [], searches: context?.searches ?? [] }, 4);
    const props = recs.map((r) => r.property);
    const avg = props.length ? props.reduce((s, p) => s + p.niy, 0) / props.length : null;
    const totalValueGBP = props.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
    return {
      ...base,
      kind: "advisory",
      answer: `Four opportunities closely match ${CLIENT.name}'s core-plus mandate (${CLIENT.mandate.targetNiy.toFixed(2)}%+ target NIY across UK, Europe & Middle East): led by ${props[0]?.name ?? "—"} (${props[0] ? pct(props[0].niy) : "—"}).`,
      tokens: [{ key: "text", label: `${CLIENT.short} mandate` }],
      results: props,
      exclusions: [],
      avgYield: avg,
      totalValueGBP,
      compareIds: props.slice(0, 3).map((p) => p.id),
      focus: null,
      followUps: ["Compare the top 3", "Only freehold", "Show logistics above 6.5%"],
      insights: [
        { label: "Mandate target", value: `≥ ${pct(CLIENT.mandate.targetNiy)}`, sub: "Core-plus NIY" },
        { label: "Top match NIY", value: props[0] ? pct(props[0].niy) : "—", sub: props[0]?.city, accent: true },
        { label: "Lot range", value: "£50m–£250m", sub: "GBP equivalent" },
      ],
    };
  }

  if (parsed.intent === "market") {
    const byRegion = REGIONS.map((r) => {
      const ps = all.filter((p) => p.region === r.id);
      const avg = ps.length ? ps.reduce((s, p) => s + p.niy, 0) / ps.length : 0;
      const gbp = ps.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
      return { r, count: ps.length, avg, gbp };
    }).filter((x) => x.count > 0);
    const highest = [...byRegion].sort((a, b) => b.avg - a.avg)[0];
    const largest = [...byRegion].sort((a, b) => b.gbp - a.gbp)[0];
    const topYielders = [...all].sort((a, b) => b.niy - a.niy).slice(0, 4);
    const globalAvg = all.reduce((s, p) => s + p.niy, 0) / Math.max(1, all.length);
    const totalGbp = all.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
    const fhPct = Math.round((all.filter((p) => p.tenure === "Freehold").length / Math.max(1, all.length)) * 100);

    return {
      ...base,
      kind: "advisory",
      answer: `Across ${all.length} live opportunities (${money(totalGbp, "GBP")}, ${fhPct}% freehold), global NIY averages ${pct(globalAvg)}. ${highest.r.label} leads on income at ${pct(highest.avg)} average NIY, while ${largest.r.label} holds the deepest stock (${money(largest.gbp, "GBP")}).`,
      tokens: [],
      results: topYielders,
      exclusions: [],
      avgYield: globalAvg,
      totalValueGBP: totalGbp,
      compareIds: topYielders.slice(0, 3).map((p) => p.id),
      focus: null,
      followUps: [
        `Show ${highest.r.label} opportunities`,
        "Show Europe logistics > 6.5%",
        "Compare top 3 UK offices",
      ],
      insights: [
        { label: "Highest yield market", value: pct(highest.avg), sub: `${highest.r.label} (${highest.count} assets)`, accent: true },
        { label: "Deepest capital pool", value: money(largest.gbp, "GBP"), sub: `${largest.r.label} (${largest.count} assets)` },
        { label: "Freehold share", value: `${fhPct}%`, sub: `${all.length} total assets` },
      ],
    };
  }

  if (parsed.intent === "atlas") {
    const out = runFilters(all, parsed.filters, { shortlist });
    return {
      ...summarise(base, out.results, out.exclusions, false, parsed.unsupported),
      answer: `Switched to the 3D Capital Atlas plotting ${out.results.length} matching ${out.results.length === 1 ? "asset" : "assets"}.`,
      action: "atlas",
    };
  }

  if (parsed.intent === "shortlist-top") {
    const out = runFilters(all, parsed.filters, { shortlist });
    const target = out.results.slice(0, 3);
    return {
      ...summarise(base, out.results, out.exclusions, false, parsed.unsupported),
      answer: target.length
        ? `Added ${list(target)} to your shortlist.`
        : "No matching assets in the current view to shortlist.",
      action: "shortlist-top",
    };
  }

  if (parsed.intent === "esg") {
    const out = runFilters(all, parsed.filters, { shortlist });
    const esgHits = out.results
      .filter((p) => /Outstanding|Excellent|Platinum|6★|Minergie|A\+?/i.test(`${p.esg.rating} ${p.esg.epc}`))
      .sort((a, b) => (a.esg.epc === "A" ? -1 : 1) - (b.esg.epc === "A" ? -1 : 1) || b.niy - a.niy);
    const chosen = esgHits.slice(0, 6);
    const avg = chosen.length ? chosen.reduce((s, p) => s + p.niy, 0) / chosen.length : null;
    const totalGbp = chosen.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
    return {
      ...base,
      kind: "advisory",
      answer: `${esgHits.length} institutional assets carry top-tier ESG credentials (BREEAM Excellent/Outstanding, LEED Platinum, or EPC A). Highest yielding: ${chosen[0]?.name ?? "—"} (${chosen[0] ? `${pct(chosen[0].niy)}, ${chosen[0].esg.rating}` : "—"}).`,
      tokens: [...describe(parsed.filters), { key: "text", label: "Top ESG / EPC A" }],
      results: chosen,
      exclusions: [],
      avgYield: avg,
      totalValueGBP: totalGbp,
      compareIds: chosen.slice(0, 3).map((p) => p.id),
      focus: null,
      followUps: ["Compare the top 3", "Only freehold", "Sort by WAULT"],
    };
  }

  if (parsed.namedCompare.length >= 2) {
    const picks = parsed.namedCompare;
    const avg = picks.reduce((s, p) => s + p.niy, 0) / picks.length;
    const totalGbp = picks.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
    return {
      ...base,
      kind: "compare",
      answer: `Comparing ${picks.map((p) => `${p.name} (${pct(p.niy)}, ${money(p.askingPrice, p.currency)})`).join(" vs ")}. Average NIY ${pct(avg)} across ${money(totalGbp, "GBP")}.`,
      tokens: picks.map((p) => ({ key: "text" as const, label: p.name })),
      results: picks,
      exclusions: [],
      avgYield: avg,
      totalValueGBP: totalGbp,
      compareIds: picks.map((p) => p.id),
      focus: null,
      followUps: ["What fits Meridian's mandate right now?", "Reset filters"],
    };
  }

  if (parsed.lookup && (parsed.lookup.metric || !parsed.recognised)) {
    const p = parsed.lookup.property;
    const similar = all
      .filter((x) => x.id !== p.id && x.assetClass === p.assetClass)
      .sort((a, b) => Math.abs(a.niy - p.niy) - Math.abs(b.niy - p.niy))
      .slice(0, 2);
    return {
      ...base,
      kind: "lookup",
      answer: metricAnswer(p, parsed.lookup.metric),
      tokens: [{ key: "text", label: p.name }],
      results: [p],
      exclusions: [],
      avgYield: p.niy,
      totalValueGBP: convert(p.askingPrice, p.currency, "GBP"),
      compareIds: [p.id, ...similar.map((s) => s.id)].slice(0, 3),
      focus: p,
      followUps: [
        `What is the ESG rating at ${p.name}?`,
        `What is the net income at ${p.name}?`,
        `Show all ${REGION_LABEL[p.region]} assets`,
      ],
    };
  }

  if (parsed.unsupported.length > 0 && describe(parsed.filters).length === 0) {
    const fallback = recommend(all, { shortlist, recent: context?.recent ?? [], searches: context?.searches ?? [] }, 3).map((r) => r.property);
    return {
      ...base,
      filters: { ...DEFAULT_FILTERS },
      kind: "advisory",
      answer: `${parsed.unsupported.join(" and ")} terms aren't fixed on listings — Knight Frank Debt Advisory structures leverage per buyer mandate. You can screen instead by net initial yield, lot size, WAULT, or tenure. Top mandate picks below:`,
      tokens: [],
      results: fallback,
      exclusions: [],
      avgYield: fallback.length ? fallback.reduce((s, p) => s + p.niy, 0) / fallback.length : null,
      totalValueGBP: fallback.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0),
      compareIds: fallback.map((p) => p.id),
      focus: null,
      followUps: ["Logistics in Europe yielding above 6.5%", "Freehold assets under £150m", "Yields by region overview"],
    };
  }

  if (!parsed.recognised) {
    const textFilters = { ...parsed.filters, text: query.replace(/[?.!]/g, "").trim() };
    const out = runFilters(all, textFilters, { shortlist });
    if (out.results.length) {
      return summarise({ ...base, filters: textFilters }, out.results, out.exclusions, false, parsed.unsupported);
    }
    return {
      ...base,
      kind: "help",
      answer:
        "Ask about any geography, sector, yield, lot size, tenure, WAULT, ESG rating, or specific building — or follow up with refinements like “only freehold” or “compare the top three”.",
      tokens: [],
      results: [],
      exclusions: [],
      avgYield: null,
      totalValueGBP: 0,
      compareIds: [],
      focus: null,
      followUps: ["What fits Meridian's mandate right now?", "Yields by region overview", "Compare top 3 UK offices"],
    };
  }

  const out = runFilters(all, parsed.filters, { shortlist });
  return summarise(base, out.results, out.exclusions, parsed.compare, parsed.unsupported, all, shortlist);
}

function buildFollowUps(f: FilterState, results: Property[], exclusions: Exclusion[], compare: boolean): string[] {
  const tips: string[] = [];
  if (!results.length) {
    if (f.tenure === "Freehold") tips.push("Include leasehold");
    if (f.yieldMin != null) tips.push(`Yield above ${Math.max(4, +(f.yieldMin - 0.75).toFixed(2))}%`);
    if (f.priceMax != null) tips.push("Remove price ceiling");
    tips.push("Reset filters");
    return tips.slice(0, 3);
  }
  if (!compare && results.length >= 2) tips.push(`Compare top ${Math.min(3, results.length)}`);
  if (!f.tenure && results.some((p) => p.tenure === "Leasehold") && results.some((p) => p.tenure === "Freehold")) {
    tips.push("Only freehold");
  }
  if (f.sort !== "wault-desc" && results.length >= 2) tips.push("Sort by WAULT");
  if (results.length >= 2) tips.push("Show on Atlas globe");
  if (exclusions.length > 0 && f.tenure === "Freehold") tips.push("Include leasehold");
  return tips.slice(0, 3);
}

function summarise(
  base: Pick<AssistantAnswer, "query" | "filters" | "notes" | "engine">,
  results: Property[],
  exclusions: Exclusion[],
  compare: boolean,
  unsupported: string[] = [],
  all: Property[] = [],
  shortlist: string[] = [],
): AssistantAnswer {
  const tokens = describe(base.filters);
  const avgYield = results.length ? results.reduce((s, p) => s + p.niy, 0) / results.length : null;
  const totalValueGBP = results.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
  const cur = base.filters.priceCurrency;
  const totalInCur = results.reduce((s, p) => s + convert(p.askingPrice, p.currency, cur), 0);
  const sameCurrency = results.length > 0 && results.every((p) => p.currency === results[0].currency);
  const totalLabel = sameCurrency ? money(results.reduce((s, p) => s + p.askingPrice, 0), results[0].currency) : money(totalInCur, cur);
  const prefix = unsupported.length ? `Note: ${unsupported.join(" & ")} aren't tracked on listings. ` : "";

  if (!results.length) {
    const near = exclusions.slice(0, 2);
    const relaxations = all.length ? suggestRelaxations(all, base.filters, { shortlist }) : [];
    return {
      ...base,
      kind: "empty",
      answer: near.length
        ? `${prefix}No exact matches. Closest: ${near.map((e) => `${e.property.name} (${e.reason})`).join("; ")}.`
        : `${prefix}No exact matches in the live book. Try one of the one-click relaxations below.`,
      tokens,
      results,
      exclusions,
      avgYield,
      totalValueGBP,
      compareIds: [],
      focus: null,
      relaxations,
      working: { checkedFigures: near.length, sources: near.map((e) => e.property.name) },
      followUps: buildFollowUps(base.filters, results, exclusions, compare),
    };
  }

  let answer: string;
  const yieldsList = results.map((p) => `${p.name} (${pct(p.niy)})`);
  if (compare && results.length >= 2) {
    answer = `${prefix}Ranked by ${base.filters.sort === "yield-desc" ? "net initial yield" : "your criteria"}: ${yieldsList.join(", ")}.`;
  } else if (results.length <= 3) {
    answer = `${prefix}${results.length} ${results.length === 1 ? "asset qualifies" : "assets qualify"}: ${yieldsList.join(", ")}.`;
  } else {
    const top = [...results].sort((a, b) => b.niy - a.niy)[0];
    answer = `${prefix}${results.length} assets qualify, led by ${top.name} (${pct(top.niy)}).`;
  }
  answer += ` Average NIY ${pct(avgYield!)} across ${totalLabel}.`;
  const excl = exclusions.slice(0, 2);
  if (excl.length) answer += ` Excluded: ${excl.map((e) => `${e.property.name} (${e.reason})`).join("; ")}.`;

  return {
    ...base,
    kind: compare && results.length >= 2 ? "compare" : "results",
    answer,
    tokens,
    results,
    exclusions,
    avgYield,
    totalValueGBP,
    compareIds: compare ? results.slice(0, 3).map((p) => p.id) : results.slice(0, 3).map((p) => p.id),
    focus: null,
    working: { checkedFigures: Math.min(8, results.length * 2 + 1), sources: results.slice(0, 5).map((p) => p.name) },
    followUps: buildFollowUps(base.filters, results, exclusions, compare),
  };
}

export { list as joinNames };
