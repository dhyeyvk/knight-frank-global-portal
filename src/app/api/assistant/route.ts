import { Type, type FunctionDeclaration } from "@google/genai";
import type OpenAI from "openai";
import { z } from "zod";
import { SEED_PROPERTIES } from "@/lib/data/properties";
import { CLIENT, PORTFOLIO } from "@/lib/data/client";
import { ask, type AdvisorUiAction } from "@/lib/assistant/respond";
import { DEFAULT_FILTERS, describe, runFilters, suggestRelaxations } from "@/lib/filters";
import { recommend } from "@/lib/recommend";
import { convert, money } from "@/lib/fx";
import { estimateUsageCost, type AiEngine, type AiProviderPref } from "@/lib/ai/pricing";
import { verifyGrounding } from "@/lib/ai/grounding";
import { readSignedNdasFromRequest } from "@/lib/ai/nda-cookie";
import {
  getGeminiClient,
  getGeminiModelCandidates,
  getOpenAIClient,
  getOpenAIModelCandidates,
  isModelNotFoundError,
  isRetryableProviderError,
  resolveProviderOrder,
  withTimeout,
} from "@/lib/ai/provider";
import {
  analyzePortfolioGap,
  applyExtendedSearch,
  buildAllocation,
  buildRichCatalogue,
  stressTestAssets,
  type AllocationBasket,
  type ExtendedSearchParams,
  type StressTestResult,
} from "@/lib/ai/tools";
import type { MandatePrefs } from "@/lib/fit";
import type { AssetClassId, Currency, FilterState, FloodBand, Property, RegionId, Sector, SortKey, ViewMode } from "@/lib/types";

export const runtime = "nodejs";

const PrevFiltersSchema = z
  .object({
    regions: z.array(z.string().max(32)).max(8).optional(),
    classes: z.array(z.string().max(32)).max(6).optional(),
    sectors: z.array(z.string().max(40)).max(12).optional(),
    countries: z.array(z.string().max(60)).max(20).optional(),
    cities: z.array(z.string().max(60)).max(20).optional(),
    excludeCountries: z.array(z.string().max(60)).max(20).optional(),
    excludeCities: z.array(z.string().max(60)).max(20).optional(),
    priceMin: z.number().finite().nullable().optional(),
    priceMax: z.number().finite().nullable().optional(),
    priceCurrency: z.string().max(6).optional(),
    yieldMin: z.number().finite().nullable().optional(),
    yieldMax: z.number().finite().nullable().optional(),
    tenure: z.enum(["Freehold", "Leasehold"]).nullable().optional(),
    incomeMin: z.number().finite().nullable().optional(),
    sizeMin: z.number().finite().nullable().optional(),
    sizeMax: z.number().finite().nullable().optional(),
    waultMin: z.number().finite().nullable().optional(),
    waultMax: z.number().finite().nullable().optional(),
    floodBand: z.enum(["Low", "Medium", "High"]).nullable().optional(),
    crremAlignedOnly: z.boolean().optional(),
    incomeProducing: z.boolean().optional(),
    shortlistOnly: z.boolean().optional(),
    text: z.string().max(120).optional(),
    sort: z.string().max(24).optional(),
    limit: z.number().int().min(1).max(20).nullable().optional(),
  })
  .strict();

const HistoryItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().max(420),
  resultIds: z.array(z.string().max(80)).max(12).optional(),
});

const MandateInputSchema = z.object({
  regions: z.array(z.string().max(32)).max(8).optional(),
  countries: z.array(z.string().max(60)).max(20).optional(),
  classes: z.array(z.string().max(32)).max(6).optional(),
  targetNiy: z.number().finite().min(0).max(25).optional(),
  lotMinGBP: z.number().finite().min(0).max(5_000_000_000).optional(),
  lotMaxGBP: z.number().finite().min(0).max(5_000_000_000).optional(),
});

const AssistantRequestSchema = z.object({
  query: z.string().min(1).max(500),
  provider: z.enum(["auto", "openai", "gemini", "local"]).optional(),
  prevFilters: PrevFiltersSchema.nullable().optional(),
  currentResultIds: z.array(z.string().max(80)).max(80).optional(),
  history: z.array(HistoryItemSchema).max(8).optional(),
  mandate: MandateInputSchema.nullable().optional(),
  shortlist: z.array(z.string().max(80)).max(50).optional(),
  recent: z.array(z.string().max(80)).max(20).optional(),
  searches: z.array(z.string().max(250)).max(15).optional(),
  signedNdas: z.array(z.string().max(80)).max(100).optional(),
  published: z.array(z.record(z.string(), z.unknown())).max(25).optional(),
  overrides: z
    .record(
      z.string().max(80),
      z.object({
        archived: z.boolean().optional(),
        restricted: z.boolean().optional(),
      }),
    )
    .optional(),
});

const VALID_REGIONS = new Set<RegionId>(["asia", "australia", "europe", "uk", "usa", "africa", "middle-east", "rest-of-world"]);
const VALID_CLASSES = new Set<AssetClassId>(["industrial", "retail", "offices", "hotels", "mixed-use", "other"]);
const VALID_SECTORS = new Set<Sector>([
  "Logistics",
  "Data Centre",
  "Luxury Flagship",
  "Retail Park",
  "Office",
  "Hotel",
  "Resort",
  "Mixed Use",
  "Life Sciences",
  "Education",
  "Senior Living",
]);
const VALID_CURRENCIES = new Set<Currency>(["GBP", "EUR", "AED", "USD", "SGD", "AUD", "CHF"]);
const VALID_SORTS = new Set<SortKey>(["curated", "yield-desc", "price-asc", "price-desc", "size-desc", "income-desc", "wault-desc"]);
const VALID_FLOOD = new Set<FloodBand>(["Low", "Medium", "High"]);
const VALID_STATUSES = new Set<Property["status"]>(["Available", "Off-market", "Under offer"]);

function sanitiseFilters(raw: Partial<FilterState>, base: FilterState = DEFAULT_FILTERS): FilterState {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const normYield = (v: unknown) => {
    const n = num(v);
    if (n == null) return null;
    return n > 0 && n < 1 ? Number((n * 100).toFixed(2)) : n;
  };
  return {
    ...base,
    regions: Array.isArray(raw.regions) ? raw.regions.filter((r): r is RegionId => VALID_REGIONS.has(r as RegionId)) : base.regions,
    classes: Array.isArray(raw.classes) ? raw.classes.filter((c): c is AssetClassId => VALID_CLASSES.has(c as AssetClassId)) : base.classes,
    sectors: Array.isArray(raw.sectors) ? raw.sectors.filter((s): s is Sector => VALID_SECTORS.has(s as Sector)) : base.sectors,
    countries: Array.isArray(raw.countries) ? raw.countries.filter((x): x is string => typeof x === "string").slice(0, 20) : base.countries,
    cities: Array.isArray(raw.cities) ? raw.cities.filter((x): x is string => typeof x === "string").slice(0, 20) : base.cities,
    excludeCountries: Array.isArray(raw.excludeCountries)
      ? raw.excludeCountries.filter((x): x is string => typeof x === "string").slice(0, 20)
      : (base.excludeCountries ?? []),
    excludeCities: Array.isArray(raw.excludeCities)
      ? raw.excludeCities.filter((x): x is string => typeof x === "string").slice(0, 20)
      : (base.excludeCities ?? []),
    priceMin: raw.priceMin !== undefined ? num(raw.priceMin) : base.priceMin,
    priceMax: raw.priceMax !== undefined ? num(raw.priceMax) : base.priceMax,
    priceCurrency: VALID_CURRENCIES.has(raw.priceCurrency as Currency) ? (raw.priceCurrency as Currency) : base.priceCurrency,
    yieldMin: raw.yieldMin !== undefined ? normYield(raw.yieldMin) : base.yieldMin,
    yieldMax: raw.yieldMax !== undefined ? normYield(raw.yieldMax) : base.yieldMax,
    tenure: raw.tenure === "Freehold" || raw.tenure === "Leasehold" ? raw.tenure : raw.tenure === null ? null : base.tenure,
    incomeMin: raw.incomeMin !== undefined ? num(raw.incomeMin) : base.incomeMin,
    sizeMin: raw.sizeMin !== undefined ? num(raw.sizeMin) : base.sizeMin,
    sizeMax: raw.sizeMax !== undefined ? num(raw.sizeMax) : base.sizeMax,
    waultMin: raw.waultMin !== undefined ? num(raw.waultMin) : base.waultMin,
    waultMax: raw.waultMax !== undefined ? num(raw.waultMax) : base.waultMax,
    floodBand: raw.floodBand === null ? null : VALID_FLOOD.has(raw.floodBand as FloodBand) ? (raw.floodBand as FloodBand) : base.floodBand,
    crremAlignedOnly: typeof raw.crremAlignedOnly === "boolean" ? raw.crremAlignedOnly : base.crremAlignedOnly,
    incomeProducing: typeof raw.incomeProducing === "boolean" ? raw.incomeProducing : base.incomeProducing,
    shortlistOnly: typeof raw.shortlistOnly === "boolean" ? raw.shortlistOnly : base.shortlistOnly,
    text: typeof raw.text === "string" ? raw.text.slice(0, 120) : base.text,
    sort: VALID_SORTS.has(raw.sort as SortKey) ? (raw.sort as SortKey) : base.sort,
    limit: raw.limit === null ? null : typeof raw.limit === "number" && raw.limit > 0 && raw.limit <= 20 ? Math.round(raw.limit) : base.limit,
  };
}

function extractExtendedParams(args: Record<string, unknown>): ExtendedSearchParams {
  return {
    currencies: Array.isArray(args.currencies) ? args.currencies.filter((c): c is Currency => VALID_CURRENCIES.has(c as Currency)) : undefined,
    statuses: Array.isArray(args.statuses) ? args.statuses.filter((s): s is Property["status"] => VALID_STATUSES.has(s as Property["status"])) : undefined,
    epcGrades: Array.isArray(args.epcGrades) ? args.epcGrades.filter((g): g is string => typeof g === "string" && g.length <= 3) : undefined,
    maxPhysicalRisk: typeof args.maxPhysicalRisk === "number" && Number.isFinite(args.maxPhysicalRisk) ? args.maxPhysicalRisk : null,
    maxHeatDays: typeof args.maxHeatDays === "number" && Number.isFinite(args.maxHeatDays) ? args.maxHeatDays : null,
    minOccupancy: typeof args.minOccupancy === "number" && Number.isFinite(args.minOccupancy) ? args.minOccupancy : null,
    excludeSectors: Array.isArray(args.excludeSectors) ? args.excludeSectors.filter((s): s is Sector => VALID_SECTORS.has(s as Sector)) : undefined,
    minMandateFit: typeof args.minMandateFit === "number" && Number.isFinite(args.minMandateFit) ? args.minMandateFit : null,
    includeIds: Array.isArray(args.includeIds) ? args.includeIds.filter((id): id is string => typeof id === "string").slice(0, 15) : undefined,
  };
}

const OPENAI_TOOLS: OpenAI.Responses.Tool[] = [
  {
    type: "function",
    name: "search_properties",
    description:
      "Filter and rank global Knight Frank investment properties. Supports structured geography, sector, price, yield, WAULT, tenure, climate, ESG/EPC, status, safe-haven currencies, mandate fit, and semantic ID picks.",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        refinePrevious: { type: "boolean", description: "True if refining previous active filters (e.g. 'only freehold')." },
        regions: { type: "array", items: { type: "string" }, description: "asia, australia, europe, uk, usa, africa, middle-east, rest-of-world" },
        countries: { type: "array", items: { type: "string" } },
        cities: { type: "array", items: { type: "string" } },
        excludeCountries: { type: "array", items: { type: "string" } },
        excludeCities: { type: "array", items: { type: "string" } },
        classes: { type: "array", items: { type: "string" }, description: "industrial, retail, offices, hotels, mixed-use, other" },
        sectors: {
          type: "array",
          items: { type: "string" },
          description: "Logistics, Data Centre, Luxury Flagship, Retail Park, Office, Hotel, Resort, Mixed Use, Life Sciences, Education, Senior Living",
        },
        excludeSectors: { type: "array", items: { type: "string" } },
        priceMin: { type: "number", description: "Minimum asking price in full currency units (e.g. 50000000)." },
        priceMax: { type: "number", description: "Maximum asking price in full currency units (e.g. 500000000)." },
        priceCurrency: { type: "string", description: "GBP, EUR, AED, USD, SGD, AUD, or CHF" },
        currencies: { type: "array", items: { type: "string" }, description: "Filter by asset native denomination currencies (e.g. ['CHF','GBP','USD'])." },
        statuses: { type: "array", items: { type: "string" }, description: "Available, Off-market, or Under offer" },
        yieldMin: { type: "number", description: "Minimum Net Initial Yield percentage (e.g. 6.5, NEVER decimal 0.065)." },
        yieldMax: { type: "number", description: "Maximum Net Initial Yield percentage (e.g. 8.0)." },
        tenure: { type: "string", description: "Freehold or Leasehold" },
        incomeMin: { type: "number", description: "ONLY set when user explicitly requests minimum annual net income (e.g. 'income above £5m'). NEVER set for 'income-producing'." },
        sizeMin: { type: "number" },
        sizeMax: { type: "number" },
        waultMin: { type: "number" },
        waultMax: { type: "number" },
        minOccupancy: { type: "number" },
        epcGrades: { type: "array", items: { type: "string" }, description: "e.g. ['A+','A'] or ['B+']" },
        floodBand: { type: "string", description: "Low, Medium, or High" },
        crremAlignedOnly: { type: "boolean" },
        maxPhysicalRisk: { type: "number", description: "Maximum climate physical risk score (0-100)." },
        maxHeatDays: { type: "number", description: "Maximum projected 2050 extra heat-stress days." },
        minMandateFit: { type: "number", description: "Minimum mandate criteria matched (1-5)." },
        incomeProducing: { type: "boolean" },
        shortlistOnly: { type: "boolean" },
        includeIds: { type: "array", items: { type: "string" }, description: "Specific asset IDs picked semantically from the catalogue." },
        text: { type: "string" },
        sort: { type: "string", description: "curated, yield-desc, price-asc, price-desc, size-desc, income-desc, wault-desc" },
        limit: { type: "number" },
      },
    },
  },
  {
    type: "function",
    name: "build_allocation",
    description:
      "Construct an optimal multi-asset institutional capital deployment basket within a GBP budget, computing exact blended NIY, blended WAULT, utilization %, and geographic/sector diversification.",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        budgetGBP: { type: "number", description: "Total capital to deploy in GBP full units (e.g. 300000000 for £300m). Convert EUR/USD/AED budgets to GBP approx if needed." },
        targetYieldPct: { type: "number", description: "Optional minimum blended NIY target (e.g. 6.2)." },
        maxAssets: { type: "number", description: "Maximum number of assets in the basket (2 to 6, default 4)." },
        regions: { type: "array", items: { type: "string" } },
        classes: { type: "array", items: { type: "string" } },
        sectors: { type: "array", items: { type: "string" } },
        currencies: { type: "array", items: { type: "string" } },
        excludeLeasehold: { type: "boolean" },
        lowFloodOnly: { type: "boolean", description: "True to exclude High flood risk assets." },
        crremAlignedOnly: { type: "boolean" },
        diversifyRegions: { type: "boolean" },
      },
      required: ["budgetGBP"],
    },
  },
  {
    type: "function",
    name: "stress_test_assets",
    description:
      "Run a live 10-year unlevered DCF IRR and FX sensitivity stress test across 1 to 4 properties under exit-yield widening (bps), price discount (%), or FX shocks (%).",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        ids: { type: "array", items: { type: "string" }, description: "Property IDs to stress-test (omit to use current results or search criteria)." },
        regions: { type: "array", items: { type: "string" } },
        classes: { type: "array", items: { type: "string" } },
        limit: { type: "number" },
        exitYieldShiftBps: { type: "number", description: "Exit yield shift in basis points (e.g. 50 for +50bps widening)." },
        priceDiscountPct: { type: "number", description: "Entry price discount % (e.g. 5 for 5% below asking)." },
        fxShiftPct: { type: "number", description: "FX income shift % (e.g. -10 for 10% currency depreciation)." },
        rentGrowthPct: { type: "number", description: "Annual rent growth % (default 2.5)." },
      },
    },
  },
  {
    type: "function",
    name: "analyze_portfolio_gap",
    description:
      "Compare Meridian Sovereign Partners' currently owned portfolio against its live investment mandate, identify under-allocated regions/sectors and near-term lease expiries, and recommend live book assets that fill the gap.",
    strict: false,
    parameters: { type: "object", properties: {} },
  },
  {
    type: "function",
    name: "compare_assets",
    description: "Open side-by-side comparison matrix for 2 or 3 specific properties by ID or by search criteria.",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        ids: { type: "array", items: { type: "string" } },
        regions: { type: "array", items: { type: "string" } },
        classes: { type: "array", items: { type: "string" } },
        sectors: { type: "array", items: { type: "string" } },
        sort: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    type: "function",
    name: "open_dossier",
    description: "Open the full institutional dossier for a specific property ID.",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        id: { type: "string" },
        loupeMode: { type: "string", description: "Optional: 'structure' or 'climate' to open directly into Climate 2050 view." },
        openIc: { type: "boolean", description: "True if investor asked to convene Investment Committee on this asset." },
      },
      required: ["id"],
    },
  },
  {
    type: "function",
    name: "trigger_ui_action",
    description: "Execute a workspace UI action requested by the investor: shortlist specific assets, open comparison matrix, open IC debate, open Climate 2050 loupe, or switch view mode.",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        type: { type: "string", description: "shortlist, compare, open_ic, climate_loupe, or set_view" },
        ids: { type: "array", items: { type: "string" }, description: "Target property IDs (for shortlist, compare, open_ic, climate_loupe)." },
        mode: { type: "string", description: "plates, ledger, or atlas (for set_view)." },
      },
      required: ["type"],
    },
  },
  {
    type: "function",
    name: "get_client_mandate",
    description: "Read Meridian Sovereign Partners' live mandate parameters and top recommended assets.",
    strict: false,
    parameters: { type: "object", properties: {} },
  },
  {
    type: "function",
    name: "get_portfolio",
    description: "Read Meridian Sovereign Partners' currently owned real estate portfolio summary.",
    strict: false,
    parameters: { type: "object", properties: {} },
  },
  {
    type: "function",
    name: "answer_about_results",
    description:
      "Answer a follow-up question strictly about the currently displayed result set (longest WAULT, cheapest, highest yield, capital value/m2, tenant, climate/CRREM risk) WITHOUT changing active filters.",
    strict: false,
    parameters: {
      type: "object",
      properties: {
        focusId: { type: "string", description: "Optional property ID that answers the question." },
      },
    },
  },
];

const GEMINI_TOOLS: FunctionDeclaration[] = [
  {
    name: "search_properties",
    description: "Filter and rank global Knight Frank investment properties across geography, sector, price, yield, WAULT, tenure, climate, ESG, status, currencies, and semantic IDs.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        refinePrevious: { type: Type.BOOLEAN },
        regions: { type: Type.ARRAY, items: { type: Type.STRING } },
        countries: { type: Type.ARRAY, items: { type: Type.STRING } },
        cities: { type: Type.ARRAY, items: { type: Type.STRING } },
        excludeCountries: { type: Type.ARRAY, items: { type: Type.STRING } },
        excludeCities: { type: Type.ARRAY, items: { type: Type.STRING } },
        classes: { type: Type.ARRAY, items: { type: Type.STRING } },
        sectors: { type: Type.ARRAY, items: { type: Type.STRING } },
        excludeSectors: { type: Type.ARRAY, items: { type: Type.STRING } },
        priceMin: { type: Type.NUMBER },
        priceMax: { type: Type.NUMBER },
        priceCurrency: { type: Type.STRING },
        currencies: { type: Type.ARRAY, items: { type: Type.STRING } },
        statuses: { type: Type.ARRAY, items: { type: Type.STRING } },
        yieldMin: { type: Type.NUMBER, description: "Minimum NIY percentage (e.g. 6.5, NOT 0.065)." },
        yieldMax: { type: Type.NUMBER, description: "Maximum NIY percentage." },
        tenure: { type: Type.STRING, description: "Freehold or Leasehold" },
        incomeMin: { type: Type.NUMBER, description: "ONLY set when user asks for minimum annual net income (e.g. 'income above £5m'); NEVER set for 'income-producing'." },
        sizeMin: { type: Type.NUMBER },
        sizeMax: { type: Type.NUMBER },
        waultMin: { type: Type.NUMBER },
        waultMax: { type: Type.NUMBER },
        minOccupancy: { type: Type.NUMBER },
        epcGrades: { type: Type.ARRAY, items: { type: Type.STRING } },
        floodBand: { type: Type.STRING },
        crremAlignedOnly: { type: Type.BOOLEAN },
        maxPhysicalRisk: { type: Type.NUMBER },
        maxHeatDays: { type: Type.NUMBER },
        minMandateFit: { type: Type.NUMBER },
        incomeProducing: { type: Type.BOOLEAN },
        shortlistOnly: { type: Type.BOOLEAN },
        includeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        text: { type: Type.STRING },
        sort: { type: Type.STRING },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "build_allocation",
    description: "Construct an optimal multi-asset capital deployment basket within a GBP budget.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        budgetGBP: { type: Type.NUMBER },
        targetYieldPct: { type: Type.NUMBER },
        maxAssets: { type: Type.NUMBER },
        regions: { type: Type.ARRAY, items: { type: Type.STRING } },
        classes: { type: Type.ARRAY, items: { type: Type.STRING } },
        sectors: { type: Type.ARRAY, items: { type: Type.STRING } },
        currencies: { type: Type.ARRAY, items: { type: Type.STRING } },
        excludeLeasehold: { type: Type.BOOLEAN },
        lowFloodOnly: { type: Type.BOOLEAN },
        crremAlignedOnly: { type: Type.BOOLEAN },
        diversifyRegions: { type: Type.BOOLEAN },
      },
      required: ["budgetGBP"],
    },
  },
  {
    name: "stress_test_assets",
    description: "Run a 10-year unlevered IRR and FX sensitivity stress test across properties.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        ids: { type: Type.ARRAY, items: { type: Type.STRING } },
        regions: { type: Type.ARRAY, items: { type: Type.STRING } },
        classes: { type: Type.ARRAY, items: { type: Type.STRING } },
        limit: { type: Type.NUMBER },
        exitYieldShiftBps: { type: Type.NUMBER },
        priceDiscountPct: { type: Type.NUMBER },
        fxShiftPct: { type: Type.NUMBER },
        rentGrowthPct: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "analyze_portfolio_gap",
    description: "Compare Meridian's owned portfolio against its mandate and find gap-filling opportunities.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "compare_assets",
    description: "Open side-by-side comparison for 2 or 3 properties.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        ids: { type: Type.ARRAY, items: { type: Type.STRING } },
        regions: { type: Type.ARRAY, items: { type: Type.STRING } },
        classes: { type: Type.ARRAY, items: { type: Type.STRING } },
        sectors: { type: Type.ARRAY, items: { type: Type.STRING } },
        sort: { type: Type.STRING },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "open_dossier",
    description: "Open the institutional dossier for a specific property ID.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING },
        loupeMode: { type: Type.STRING },
        openIc: { type: Type.BOOLEAN },
      },
      required: ["id"],
    },
  },
  {
    name: "trigger_ui_action",
    description: "Trigger shortlist, compare, open_ic, climate_loupe, or set_view.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING },
        ids: { type: Type.ARRAY, items: { type: Type.STRING } },
        mode: { type: Type.STRING },
      },
      required: ["type"],
    },
  },
  { name: "get_client_mandate", description: "Read client mandate and recommendations.", parameters: { type: Type.OBJECT, properties: {} } },
  { name: "get_portfolio", description: "Read owned portfolio summary.", parameters: { type: Type.OBJECT, properties: {} } },
  {
    name: "answer_about_results",
    description: "Answer a follow-up question strictly about the currently displayed result set without changing active filters.",
    parameters: { type: Type.OBJECT, properties: { focusId: { type: Type.STRING } } },
  },
];

function publicSummary(p: Property, signedNdas: Set<string>) {
  const gbp = convert(p.askingPrice, p.currency, "GBP");
  const base = {
    id: p.id,
    name: p.name,
    city: p.city,
    country: p.country,
    region: p.region,
    sector: p.sector,
    assetClass: p.assetClass,
    status: p.status,
    tenure: p.tenure,
    currency: p.currency,
    askingPrice: p.askingPrice,
    askingFormatted: money(p.askingPrice, p.currency),
    askingGBP: Math.round(gbp),
    askingGBPFormatted: money(gbp, "GBP"),
    capitalValuePerSqmGBP: Math.round(gbp / Math.max(1, p.areaSqm)),
    niy: p.niy,
    netIncome: p.netIncome,
    netIncomeFormatted: money(p.netIncome, p.currency),
    areaSqm: p.areaSqm,
    waultYears: p.waultYears,
    occupancy: p.occupancy,
    incomeProducing: p.incomeProducing,
    esgRating: p.esg.rating,
    epc: p.esg.epc,
    yearBuilt: p.yearBuilt,
    climate: p.climate,
  };
  if (signedNdas.has(p.id)) {
    return { ...base, confidential: p.confidential };
  }
  return base;
}

export async function POST(req: Request) {
  const encoder = new TextEncoder();
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400 });
  }
  const parsed = AssistantRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: "Invalid assistant request" }), { status: 400 });
  }
  const body = parsed.data;
  const query = body.query.trim().slice(0, 500);
  if (!query) {
    return new Response(JSON.stringify({ error: "Query required" }), { status: 400 });
  }

  const prevFilters = body.prevFilters ? sanitiseFilters(body.prevFilters as Partial<FilterState>) : null;
  const currentResultIds = body.currentResultIds ?? [];
  const shortlist = body.shortlist ?? [];
  const recent = body.recent ?? [];
  const searches = body.searches ?? [];
  const history = body.history ?? [];
  const signedNdas = readSignedNdasFromRequest(req);
  const overrides = body.overrides ?? {};

  const mandate = {
    regions: (body.mandate?.regions?.filter((r): r is RegionId => VALID_REGIONS.has(r as RegionId)) ?? CLIENT.mandate.regions),
    countries: body.mandate?.countries ?? [],
    classes: (body.mandate?.classes?.filter((c): c is AssetClassId => VALID_CLASSES.has(c as AssetClassId)) ?? CLIENT.mandate.classes),
    targetNiy: body.mandate?.targetNiy ?? CLIENT.mandate.targetNiy,
    lotMinGBP: body.mandate?.lotMinGBP ?? CLIENT.mandate.lotMinGBP,
    lotMaxGBP: body.mandate?.lotMaxGBP ?? CLIENT.mandate.lotMaxGBP,
  };

  const mergedProps: Property[] = body.published?.length
    ? [...(body.published as unknown as Property[]), ...SEED_PROPERTIES]
    : SEED_PROPERTIES;
  const allProps: Property[] = mergedProps
    .map((p) => {
      const ov = overrides[p.id];
      return ov
        ? {
            ...p,
            archived: ov.archived ?? p.archived,
            restricted: ov.restricted ?? p.restricted,
          }
        : p;
    })
    .filter((p) => !p.archived);

  const localAnswer = ask(query, allProps, shortlist, {
    prevFilters,
    currentResultIds,
    signedNdas: [...signedNdas],
    recent,
    searches,
  });

  const providerOrder = resolveProviderOrder((body.provider ?? null) as AiProviderPref | null);

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (obj: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      };

      const emitLocalFallback = () => {
        emit({ type: "meta", engine: "local", model: "deterministic-parser" });
        emit({
          type: "action",
          kind: localAnswer.kind,
          filters: localAnswer.filters,
          tokens: localAnswer.tokens,
          resultIds: localAnswer.results.map((p) => p.id),
          exclusions: localAnswer.exclusions.map((e) => ({ id: e.property.id, name: e.property.name, reason: e.reason })),
          compareIds: localAnswer.compareIds,
          dossierId: localAnswer.focus?.id ?? null,
          view: localAnswer.action === "atlas" ? "atlas" : null,
          action: localAnswer.action ?? null,
          uiAction: localAnswer.uiAction ?? null,
          allocation: localAnswer.allocation ?? null,
          stressTest: localAnswer.stressTest ?? null,
          steps: localAnswer.steps ?? [],
          notes: localAnswer.notes,
          insights: localAnswer.insights ?? null,
          relaxations: localAnswer.relaxations ?? [],
          followUps: localAnswer.followUps,
        });
        emit({ type: "delta", text: localAnswer.answer });
        emit({ type: "done", answer: localAnswer.answer, engine: "local", model: "deterministic-parser", usage: null, grounded: true });
        controller.close();
      };

      if (providerOrder.length === 0) {
        emitLocalFallback();
        return;
      }

      const catalogueIndex = buildRichCatalogue(allProps);
      const portfolioSummary = PORTFOLIO.map(
        (h) => `${h.name}(${h.city},${h.sector},${h.currency}${(h.valuation / 1e6).toFixed(0)}m,niy:${((h.income / h.valuation) * 100).toFixed(2)}%,exp:${h.leaseExpiry})`,
      ).join("; ");

      const systemInstruction = `You are Knight Frank AI Advisor for ${CLIENT.name} (live mandate: target NIY >= ${mandate.targetNiy}%, lot GBP ${Math.round(mandate.lotMinGBP / 1e6)}m-${Math.round(mandate.lotMaxGBP / 1e6)}m, core regions: ${mandate.regions.join(",")}, core classes: ${mandate.classes.join(",")}).
Existing holdings: ${portfolioSummary}.
You can handle ANY institutional real estate query — multi-constraint screens, portfolio construction/allocation baskets, DCF/IRR/FX stress tests, portfolio gap audits, climate/EPC/CRREM queries, safe-haven currency screens, off-market hunting, follow-up interrogation, and workspace actions.
RULES:
1. ALWAYS invoke one or more tools to compute results — NEVER invent prices, yields, IRRs, counts, or metrics.
2. For single-property lookups ("asking price of Hanover Mews House?", "WAULT at Rhine-Ruhr?"), ALWAYS invoke open_dossier with that asset's id.
3. For logistics queries, use sectors:["Logistics"] (not Data Centre unless asked). For hotels queries, ALWAYS use classes:["hotels"] so both Hotel and Resort match. For office queries, use classes:["offices"].
4. For "other than <city/country>" exclusions, use excludeCities / excludeCountries (NEVER class "other").
5. For comparison queries ("compare the three highest-yielding..."), ALWAYS invoke compare_assets with limit:3 and sort:"yield-desc" (or explicit ids).
6. For capital deployment / basket queries ("build me a £300m portfolio..."), ALWAYS invoke build_allocation.
7. For IRR / exit-yield / FX stress tests ("stress-test top 3 UK offices +50bps..."), ALWAYS invoke stress_test_assets.
8. For portfolio gap / under-allocation queries, ALWAYS invoke analyze_portfolio_gap.
9. For follow-up questions strictly about the currently displayed results ("which has the longest WAULT?", "which is cheapest?", "who's the tenant?"), ALWAYS invoke answer_about_results without changing active filters.
10. When regions is set, DO NOT also enumerate countries unless the user specifically named countries. When a user states a price without a currency symbol for a specific city/region (e.g. "hotels in Dubai under 400 million"), use that market's local currency (AED for Dubai, CHF for Zurich, EUR for Europe, GBP for UK).
11. For workspace commands ("shortlist top 2", "open Hanover Mews in Climate 2050", "convene IC on Rhine-Ruhr"), invoke trigger_ui_action or open_dossier with loupeMode/openIc.
12. Final prose: lead directly with the answer in 1–3 crisp institutional sentences (never start with "Knight Frank Global Capital Markets has identified..."). Use ONLY exact numbers returned by tools. If asked about tenant names, passing rent, rent roll, or ERV and those fields are absent, state that those schedules are confidential until an NDA is signed in the dossier. Never mention exclusions when there are zero exclusions.

Live Institutional Book (${allProps.length} assets, id|name|city,country|region|class/sector|status|price(GBP)|niy|capVal/m2|area|wault|occ|tenure|EPC|flood|heat2050|crrem|risk|yrBuilt|nda|district):
${catalogueIndex}`;

      let activeFilters = localAnswer.filters;
      let results = localAnswer.results;
      let exclusions = localAnswer.exclusions;
      let compareIds = localAnswer.compareIds;
      let dossierId: string | null = localAnswer.focus?.id ?? null;
      let viewMode: ViewMode | null = localAnswer.action === "atlas" ? "atlas" : null;
      let kind = localAnswer.kind;
      let allocation: AllocationBasket | null = null;
      let stressTest: StressTestResult | null = null;
      let uiAction: AdvisorUiAction | null = null;
      let hasPrimaryResults = false;
      const extraNotes: string[] = [];
      const steps: string[] = [];
      let factPack: Record<string, unknown> = {
        count: localAnswer.results.length,
        results: localAnswer.results.slice(0, 8).map((p) => publicSummary(p, signedNdas)),
        exclusions: localAnswer.exclusions.map((e) => ({ name: e.property.name, reason: e.reason })),
      };

      const pushStep = (label: string) => {
        if (!steps.includes(label)) {
          steps.push(label);
          emit({ type: "step", label });
        }
      };

      const resetState = () => {
        activeFilters = localAnswer.filters;
        results = localAnswer.results;
        exclusions = localAnswer.exclusions;
        compareIds = localAnswer.compareIds;
        dossierId = localAnswer.focus?.id ?? null;
        viewMode = localAnswer.action === "atlas" ? "atlas" : null;
        kind = localAnswer.kind;
        allocation = null;
        stressTest = null;
        uiAction = null;
        hasPrimaryResults = false;
        extraNotes.length = 0;
        steps.length = 0;
        factPack = {
          count: localAnswer.results.length,
          results: localAnswer.results.slice(0, 8).map((p) => publicSummary(p, signedNdas)),
          exclusions: localAnswer.exclusions.map((e) => ({ name: e.property.name, reason: e.reason })),
        };
      };

      const executeTool = (name: string, args: Record<string, unknown>): Record<string, unknown> => {
        // keep single-property lookups pinned so they don't widen to the full book
        if (localAnswer.kind === "lookup" && localAnswer.focus && name === "search_properties") {
          pushStep(`Inspecting ${localAnswer.focus.name}`);
          dossierId = localAnswer.focus.id;
          results = [localAnswer.focus];
          exclusions = [];
          compareIds = [];
          kind = "lookup";
          factPack = { count: 1, results: [publicSummary(localAnswer.focus, signedNdas)], exclusions: [] };
          return factPack;
        }

        if (name === "answer_about_results" && currentResultIds.length > 0) {
          pushStep(`Interrogating ${currentResultIds.length} active results`);
          const cohort = currentResultIds.map((id) => allProps.find((p) => p.id === id)).filter((p): p is Property => !!p);
          activeFilters = prevFilters ?? activeFilters;
          results = cohort.length ? cohort : results;
          exclusions = [];
          compareIds = results.slice(0, 3).map((p) => p.id);
          kind = "advisory";
          if (typeof args.focusId === "string") {
            const focused = cohort.find((p) => p.id === args.focusId);
            if (focused) factPack.focusedAsset = publicSummary(focused, signedNdas);
          }
        } else if (name === "search_properties") {
          pushStep(`Screening ${allProps.length} global assets`);
          const baseF = args.refinePrevious && prevFilters ? prevFilters : DEFAULT_FILTERS;
          activeFilters = sanitiseFilters(args as Partial<FilterState>, baseF);
          // drop auto-filled country lists if user only asked for a region
          if (activeFilters.regions.length > 0 && activeFilters.countries.length > 2 && localAnswer.filters.countries.length === 0) {
            activeFilters = { ...activeFilters, countries: [] };
          }
          const lf = localAnswer.filters;
          if (localAnswer.kind === "compare" && activeFilters.limit == null && lf.limit != null) {
            activeFilters = { ...activeFilters, limit: lf.limit };
          }
          if (lf.incomeProducing && !activeFilters.incomeProducing) activeFilters = { ...activeFilters, incomeProducing: true };
          if (lf.shortlistOnly && !activeFilters.shortlistOnly) activeFilters = { ...activeFilters, shortlistOnly: true };
          if (lf.tenure && !activeFilters.tenure) activeFilters = { ...activeFilters, tenure: lf.tenure };
          if (args.refinePrevious && prevFilters?.tenure && lf.tenure === null && activeFilters.tenure === prevFilters.tenure) {
            activeFilters = { ...activeFilters, tenure: null };
          }
          if (args.refinePrevious && prevFilters?.priceMax != null && lf.priceMax === null && activeFilters.priceMax === prevFilters.priceMax) {
            activeFilters = { ...activeFilters, priceMax: null };
          }
          if (lf.incomeMin != null && activeFilters.incomeMin == null) {
            activeFilters = { ...activeFilters, incomeMin: lf.incomeMin, priceCurrency: lf.priceCurrency };
          } else if (lf.incomeMin == null && activeFilters.incomeMin != null && (activeFilters.incomeMin === activeFilters.priceMin || activeFilters.incomeMin >= 30_000_000)) {
            activeFilters = { ...activeFilters, incomeMin: null };
          }
          if (lf.sizeMin != null && activeFilters.sizeMin == null) activeFilters = { ...activeFilters, sizeMin: lf.sizeMin };
          if (lf.sizeMax != null && activeFilters.sizeMax == null) activeFilters = { ...activeFilters, sizeMax: lf.sizeMax };
          if (lf.yieldMin != null && activeFilters.yieldMin == null) activeFilters = { ...activeFilters, yieldMin: lf.yieldMin };
          if (lf.yieldMax != null && activeFilters.yieldMax == null) activeFilters = { ...activeFilters, yieldMax: lf.yieldMax };
          if (lf.priceMin != null || lf.priceMax != null) {
            const currencyMismatch = activeFilters.priceCurrency !== lf.priceCurrency;
            const missingBound = (lf.priceMin != null && activeFilters.priceMin == null) || (lf.priceMax != null && activeFilters.priceMax == null);
            if (currencyMismatch || missingBound) {
              activeFilters = {
                ...activeFilters,
                priceMin: lf.priceMin ?? activeFilters.priceMin,
                priceMax: lf.priceMax ?? activeFilters.priceMax,
                priceCurrency: lf.priceCurrency,
              };
            }
          }
          if (lf.excludeCities?.length && !activeFilters.excludeCities?.length) {
            activeFilters = { ...activeFilters, excludeCities: lf.excludeCities };
          }
          if (lf.excludeCountries?.length && !activeFilters.excludeCountries?.length) {
            activeFilters = { ...activeFilters, excludeCountries: lf.excludeCountries };
          }
          if (lf.sectors.length && !activeFilters.sectors.length && !activeFilters.classes.length) {
            activeFilters = { ...activeFilters, sectors: lf.sectors };
          }
          if (lf.regions.length && !activeFilters.regions.length && !activeFilters.countries.length && !activeFilters.cities.length) {
            activeFilters = { ...activeFilters, regions: lf.regions };
          }

          const extra = extractExtendedParams(args);
          const out = applyExtendedSearch(allProps, activeFilters, extra, shortlist, mandate);
          results = out.results;
          exclusions = out.exclusions;
          extraNotes.push(...out.extraNotes);
          compareIds = results.slice(0, 3).map((p) => p.id);
          kind = localAnswer.kind === "compare" && results.length >= 2 ? "compare" : results.length ? "results" : "empty";
          hasPrimaryResults = true;
          if (localAnswer.stressTest && results.length > 0) {
            const cohort = results.slice(0, activeFilters.limit ?? 3);
            stressTest = stressTestAssets(cohort, {
              exitYieldShiftBps: localAnswer.stressTest.exitYieldShiftBps,
              fxShiftPct: localAnswer.stressTest.fxShiftPct,
            });
            results = stressTest.rows.map((r) => allProps.find((p) => p.id === r.id)).filter((p): p is Property => !!p);
            compareIds = results.slice(0, 3).map((p) => p.id);
            kind = "advisory";
            factPack = { ...factPack, stressTest };
          }
        } else if (name === "build_allocation") {
          const budgetGBP = typeof args.budgetGBP === "number" && Number.isFinite(args.budgetGBP) ? args.budgetGBP : 300_000_000;
          pushStep(`Optimising ${money(budgetGBP, "GBP")} capital allocation`);
          const { basket, properties } = buildAllocation(allProps, {
            budgetGBP,
            targetYieldPct: typeof args.targetYieldPct === "number" ? args.targetYieldPct : null,
            maxAssets: typeof args.maxAssets === "number" ? args.maxAssets : 4,
            regions: Array.isArray(args.regions) ? args.regions.filter((r): r is RegionId => VALID_REGIONS.has(r as RegionId)) : undefined,
            classes: Array.isArray(args.classes) ? args.classes.filter((c): c is AssetClassId => VALID_CLASSES.has(c as AssetClassId)) : undefined,
            sectors: Array.isArray(args.sectors) ? args.sectors.filter((s): s is Sector => VALID_SECTORS.has(s as Sector)) : undefined,
            currencies: Array.isArray(args.currencies) ? args.currencies.filter((c): c is Currency => VALID_CURRENCIES.has(c as Currency)) : undefined,
            excludeLeasehold: Boolean(args.excludeLeasehold),
            lowFloodOnly: Boolean(args.lowFloodOnly),
            crremAlignedOnly: Boolean(args.crremAlignedOnly),
            diversifyRegions: args.diversifyRegions !== false,
          });
          allocation = basket;
          results = properties;
          exclusions = [];
          compareIds = properties.slice(0, 3).map((p) => p.id);
          kind = properties.length ? "advisory" : "empty";
          hasPrimaryResults = true;
          factPack = { ...factPack, allocation: basket };
        } else if (name === "stress_test_assets") {
          const shiftBps = typeof args.exitYieldShiftBps === "number" ? args.exitYieldShiftBps : 50;
          pushStep(`Running 10-yr DCF stress test (${shiftBps >= 0 ? "+" : ""}${shiftBps}bps exit)`);
          let targetProps: Property[] = [];
          if (Array.isArray(args.ids) && args.ids.length) {
            targetProps = (args.ids as string[]).map((id) => allProps.find((p) => p.id === id)).filter((p): p is Property => !!p);
          } else if (Array.isArray(args.regions) || Array.isArray(args.classes)) {
            const sf = sanitiseFilters({
              regions: args.regions as RegionId[] | undefined,
              classes: args.classes as AssetClassId[] | undefined,
              sort: "yield-desc",
              limit: typeof args.limit === "number" ? args.limit : 3,
            });
            targetProps = runFilters(allProps, sf, { shortlist }).results;
          } else if (results.length > 0 && results.length <= 6) {
            targetProps = results.slice(0, 4);
          } else if (currentResultIds.length > 0) {
            targetProps = currentResultIds.map((id) => allProps.find((p) => p.id === id)).filter((p): p is Property => !!p).slice(0, 4);
          } else {
            targetProps = allProps.slice(0, 3);
          }
          const st = stressTestAssets(targetProps, {
            exitYieldShiftBps: typeof args.exitYieldShiftBps === "number" ? args.exitYieldShiftBps : 50,
            priceDiscountPct: typeof args.priceDiscountPct === "number" ? args.priceDiscountPct : 0,
            fxShiftPct: typeof args.fxShiftPct === "number" ? args.fxShiftPct : 0,
            rentGrowthPct: typeof args.rentGrowthPct === "number" ? args.rentGrowthPct : 2.5,
          });
          stressTest = st;
          results = st.rows.map((r) => allProps.find((p) => p.id === r.id)).filter((p): p is Property => !!p);
          exclusions = [];
          compareIds = results.slice(0, 3).map((p) => p.id);
          kind = "advisory";
          hasPrimaryResults = true;
          factPack = { ...factPack, stressTest: st };
        } else if (name === "analyze_portfolio_gap") {
          pushStep("Auditing Meridian portfolio vs live mandate");
          const { analysis, properties } = analyzePortfolioGap(allProps, mandate);
          results = properties;
          exclusions = [];
          compareIds = properties.slice(0, 3).map((p) => p.id);
          kind = "advisory";
          hasPrimaryResults = true;
          factPack = { ...factPack, portfolioGap: analysis };
        } else if (name === "compare_assets") {
          pushStep("Building side-by-side comparison matrix");
          const ids = Array.isArray(args.ids) ? (args.ids as string[]) : [];
          const direct = ids.map((id) => allProps.find((p) => p.id === id)).filter((x): x is Property => !!x);
          if (direct.length >= 2) {
            results = direct.slice(0, 3);
            exclusions = [];
            compareIds = results.map((p) => p.id);
            kind = "compare";
          } else {
            activeFilters = sanitiseFilters({
              ...(args as Partial<FilterState>),
              limit: (args.limit as number) || 3,
              sort: (args.sort as SortKey) || "yield-desc",
            });
            const out = runFilters(allProps, activeFilters, { shortlist });
            results = out.results;
            exclusions = out.exclusions;
            compareIds = results.slice(0, 3).map((p) => p.id);
            kind = results.length >= 2 ? "compare" : "results";
          }
        } else if (name === "open_dossier" && typeof args.id === "string") {
          const found = allProps.find((p) => p.id === args.id);
          if (found) {
            pushStep(`Opening ${found.name} dossier`);
            dossierId = found.id;
            results = [found];
            exclusions = [];
            kind = "lookup";
            if (args.openIc) {
              uiAction = { type: "open_ic", ids: [found.id] };
            } else if (args.loupeMode === "climate") {
              uiAction = { type: "climate_loupe", ids: [found.id] };
            }
          }
        } else if (name === "trigger_ui_action" && typeof args.type === "string") {
          const actType = args.type as AdvisorUiAction["type"];
          const targetIds = Array.isArray(args.ids)
            ? (args.ids as string[]).filter((id) => allProps.some((p) => p.id === id))
            : results.slice(0, 3).map((p) => p.id);
          if (actType === "set_view" && (args.mode === "plates" || args.mode === "ledger" || args.mode === "atlas")) {
            pushStep(`Switching view to ${args.mode}`);
            viewMode = args.mode;
            uiAction = { type: "set_view", mode: args.mode };
          } else if (["shortlist", "compare", "open_ic", "climate_loupe"].includes(actType)) {
            pushStep(`Executing workspace action (${actType.replace("_", " ")})`);
            uiAction = { type: actType, ids: targetIds };
            if (targetIds.length) {
              const matched = targetIds.map((id) => allProps.find((p) => p.id === id)).filter((p): p is Property => !!p);
              if (matched.length) results = matched;
              if (actType === "compare" && matched.length >= 2) {
                compareIds = matched.slice(0, 3).map((p) => p.id);
                kind = "compare";
              } else if ((actType === "open_ic" || actType === "climate_loupe") && matched[0]) {
                dossierId = matched[0].id;
                kind = "lookup";
              }
            }
          }
        } else if (name === "get_client_mandate") {
          pushStep("Evaluating live Meridian mandate fit");
          const recs = recommend(allProps, { shortlist, recent, searches, prefs: mandate }, 4);
          if (!hasPrimaryResults) {
            results = recs.map((r) => r.property);
            exclusions = [];
            compareIds = results.slice(0, 3).map((p) => p.id);
            kind = "advisory";
          }
          factPack = { ...factPack, mandate, recommendations: recs.map((r) => ({ ...publicSummary(r.property, signedNdas), reasons: r.reasons })) };
        } else if (name === "get_portfolio") {
          pushStep("Loading Meridian owned portfolio");
          if (!hasPrimaryResults) kind = "advisory";
          factPack = { ...factPack, portfolio: PORTFOLIO, portfolioCount: PORTFOLIO.length };
        }

        const avgYield = results.length ? Number((results.reduce((s, p) => s + p.niy, 0) / results.length).toFixed(2)) : null;
        const totalGbp = results.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
        const effectiveCount = name === "get_portfolio" ? PORTFOLIO.length : results.length;
        factPack = {
          ...factPack,
          count: effectiveCount,
          excludedCount: exclusions.length,
          avgYield,
          totalValueGBP: Math.round(totalGbp),
          totalValueGBPFormatted: money(totalGbp, "GBP"),
          appliedFilters: {
            yieldMin: activeFilters.yieldMin,
            yieldMax: activeFilters.yieldMax,
            priceMin: activeFilters.priceMin,
            priceMax: activeFilters.priceMax,
            priceCurrency: activeFilters.priceCurrency,
            incomeMin: activeFilters.incomeMin,
            waultMin: activeFilters.waultMin,
            waultMax: activeFilters.waultMax,
            sizeMin: activeFilters.sizeMin,
            sizeMax: activeFilters.sizeMax,
            limit: activeFilters.limit,
          },
          results: results.slice(0, 8).map((p) => publicSummary(p, signedNdas)),
          exclusions: exclusions.slice(0, 3).map((e) => ({ name: e.property.name, reason: e.reason })),
        };
        return factPack;
      };

      const synthesizeVerifiedFallback = (): string => {
        if (allocation && allocation.items.length > 0) {
          return `Constructed a ${allocation.items.length}-asset basket deploying ${allocation.totalCostFormatted} (${allocation.utilizationPct}% of ${allocation.budgetFormatted}) at ${allocation.blendedNiyPct.toFixed(2)}% blended NIY and ${allocation.blendedWaultYears.toFixed(1)} yrs WAULT.`;
        }
        if (stressTest && stressTest.rows.length > 0) {
          const lead = stressTest.rows[0];
          return `Under a ${stressTest.exitYieldShiftBps >= 0 ? "+" : ""}${stressTest.exitYieldShiftBps}bps exit-yield shift, ${lead.name} leads with ${lead.stressedIrrPct.toFixed(2)}% unlevered 10-year IRR (vs ${lead.baseIrrPct.toFixed(2)}% base).`;
        }
        if (results.length === 0) {
          const near = exclusions.length ? ` Closest near-miss: ${exclusions[0].property.name} (${exclusions[0].reason}).` : "";
          return `No assets match every active constraint.${near}`;
        }
        const top = results[0];
        const avg = results.reduce((s, p) => s + p.niy, 0) / results.length;
        const exLine = exclusions.length ? ` Excluded ${exclusions[0].property.name} (${exclusions[0].reason}).` : "";
        if (kind === "compare") {
          return `Prepared a ${results.length}-asset comparison led by ${top.name} (${top.city}, ${top.niy.toFixed(2)}% NIY, ${money(top.askingPrice, top.currency)}), averaging ${avg.toFixed(2)}% NIY.${exLine}`;
        }
        if (results.length === 1) {
          return `${top.name} in ${top.city} matches at ${top.niy.toFixed(2)}% NIY (${money(top.askingPrice, top.currency)}, ${top.tenure}, ${top.waultYears.toFixed(1)} yrs WAULT).${exLine}`;
        }
        return `${results.length} matching opportunities led by ${top.name} (${top.city}, ${top.niy.toFixed(2)}% NIY), averaging ${avg.toFixed(2)}% NIY across the cohort.${exLine}`;
      };

      const polishProse = (rawText: string): string => {
        const cleaned = rawText
          .replace(
            /[^.!?]*\b(?:tenant|occupier|rent\s*roll|passing\s*rent|erv|covenant)[^.!?]*\b(?:not\s+(?:contained|included|provided|available|specified|listed)|does\s+not\s+contain|doesn't\s+contain|missing|unavailable)[^.!?]*[.!?]?/gi,
            "Tenant schedules, passing rent, and ERV are confidential and unlock upon signing the NDA inside the dossier.",
          )
          .replace(
            /[^.!?]*\b(?:provided|fact\s*pack|available)\s+(?:data|fact\s*pack|information)[^.!?]*\b(?:does\s+not|doesn't|not\s+contain)[^.!?]*[.!?]?/gi,
            "Confidential tenant and rent-roll schedules unlock upon signing the NDA inside the dossier.",
          )
          .replace(/\s{2,}/g, " ")
          .trim();
        return cleaned;
      };

      const emitFinalAction = () => {
        const relaxations = results.length === 0 ? suggestRelaxations(allProps, activeFilters, { shortlist }) : [];
        emit({
          type: "action",
          kind,
          filters: activeFilters,
          tokens: describe(activeFilters),
          resultIds: results.map((p) => p.id),
          exclusions: exclusions.map((e) => ({ id: e.property.id, name: e.property.name, reason: e.reason })),
          compareIds,
          dossierId,
          view: viewMode,
          action: viewMode === "atlas" ? "atlas" : localAnswer.action ?? null,
          uiAction,
          allocation,
          stressTest,
          steps,
          notes: [...new Set([...localAnswer.notes, ...extraNotes])],
          insights: localAnswer.insights ?? null,
          relaxations,
          followUps: localAnswer.followUps,
        });
      };

      const runOpenAI = async (): Promise<boolean> => {
        const client = getOpenAIClient();
        if (!client) return false;
        const candidates = getOpenAIModelCandidates();

        for (const modelId of candidates) {
          try {
            resetState();
            emit({ type: "meta", engine: "openai", model: modelId });

            const historyLines = history
              .slice(-6)
              .map((h) => `${h.role === "user" ? "Investor" : "Advisor"}: ${h.text}${h.resultIds?.length ? ` [results: ${h.resultIds.slice(0, 6).join(",")}]` : ""}`)
              .join("\n");

            const contextPrefix = [
              historyLines ? `Recent conversation:\n${historyLines}` : "",
              prevFilters ? `Active filters: ${JSON.stringify(prevFilters)}` : "",
              currentResultIds.length ? `Currently shown result IDs: ${currentResultIds.slice(0, 10).join(", ")}` : "",
              `Investor query: ${query}`,
            ]
              .filter(Boolean)
              .join("\n\n");

            type InputItem = OpenAI.Responses.ResponseInputItem;
            const inputItems: InputItem[] = [{ role: "user", content: contextPrefix }];

            let totalIn = 0;
            let totalCached = 0;
            let totalOut = 0;
            let totalTok = 0;
            let finalProse = "";
            let didCallTool = false;

            for (let turn = 0; turn < 4; turn++) {
              const res = await withTimeout(
                client.responses.create({
                  model: modelId,
                  instructions: systemInstruction,
                  input: inputItems,
                  tools: OPENAI_TOOLS,
                  temperature: turn === 0 ? 0.1 : 0.15,
                  max_output_tokens: 340,
                }),
                turn === 0 ? 10_500 : 8_000,
                req.signal,
              );

              if (res.usage) {
                totalIn += res.usage.input_tokens ?? 0;
                totalCached += res.usage.input_tokens_details?.cached_tokens ?? 0;
                totalOut += res.usage.output_tokens ?? 0;
                totalTok += res.usage.total_tokens ?? 0;
              }

              const fnCalls = (res.output ?? []).filter(
                (item): item is OpenAI.Responses.ResponseFunctionToolCall => item.type === "function_call",
              );

              if (fnCalls.length === 0) {
                finalProse = (res.output_text ?? "").trim();
                break;
              }

              didCallTool = true;
              for (const fc of fnCalls) {
                inputItems.push(fc);
                let parsedArgs: Record<string, unknown> = {};
                try {
                  parsedArgs = fc.arguments ? (JSON.parse(fc.arguments) as Record<string, unknown>) : {};
                } catch {
                  parsedArgs = {};
                }
                const toolResult = executeTool(fc.name, parsedArgs);
                inputItems.push({
                  type: "function_call_output",
                  call_id: fc.call_id,
                  output: JSON.stringify(toolResult),
                });
              }
            }

            if (!didCallTool && currentResultIds.length > 0 && localAnswer.notes.some((n) => n.includes("active result set"))) {
              activeFilters = prevFilters ?? localAnswer.filters;
              results = localAnswer.results;
              exclusions = [];
              kind = "advisory";
            }

            pushStep("Verifying figures against book");
            emitFinalAction();

            const check = verifyGrounding(finalProse, factPack);
            const finalText = check.ok && finalProse ? polishProse(finalProse) : synthesizeVerifiedFallback();
            const usage = estimateUsageCost(modelId, totalIn, totalOut, totalTok, totalCached);
            const working = {
              checkedFigures: check.ok ? check.checkedCount : results.length * 2,
              sources: results.slice(0, 5).map((p) => p.name),
            };

            emit({ type: "delta", text: finalText });
            emit({
              type: "done",
              answer: finalText,
              engine: "openai" as AiEngine,
              model: modelId,
              usage,
              grounded: check.ok,
              working,
            });
            controller.close();
            return true;
          } catch (err) {
            if (req.signal?.aborted) throw err;
            if (isModelNotFoundError(err) || isRetryableProviderError(err)) {
              continue;
            }
            return false;
          }
        }
        return false;
      };

      const runGemini = async (): Promise<boolean> => {
        const ai = getGeminiClient();
        if (!ai) return false;
        const candidates = getGeminiModelCandidates();

        for (const modelId of candidates) {
          try {
            resetState();
            emit({ type: "meta", engine: "gemini", model: modelId });

            let totalIn = 0;
            let totalOut = 0;
            let totalTok = 0;

            const firstCall = await withTimeout(
              ai.models.generateContent({
                model: modelId,
                contents: prevFilters ? `Active filters: ${JSON.stringify(prevFilters)}\nInvestor query: ${query}` : query,
                config: {
                  systemInstruction,
                  tools: [{ functionDeclarations: GEMINI_TOOLS }],
                  temperature: 0.1,
                },
              }),
              8_500,
              req.signal,
            );

            if (firstCall.usageMetadata) {
              totalIn += firstCall.usageMetadata.promptTokenCount ?? 0;
              totalOut += (firstCall.usageMetadata.candidatesTokenCount ?? 0) + (firstCall.usageMetadata.thoughtsTokenCount ?? 0);
              totalTok += firstCall.usageMetadata.totalTokenCount ?? 0;
            }

            const calls = firstCall.functionCalls ?? [];
            if (localAnswer.kind === "lookup" && localAnswer.focus) {
              executeTool("open_dossier", { id: localAnswer.focus.id });
            } else if (
              currentResultIds.length > 0 &&
              localAnswer.kind === "advisory" &&
              localAnswer.notes.some((n) => n.includes("active result set"))
            ) {
              activeFilters = prevFilters ?? localAnswer.filters;
              results = localAnswer.results;
              exclusions = [];
              compareIds = localAnswer.compareIds;
              kind = "advisory";
            } else if (calls.length > 0) {
              for (const call of calls.slice(0, 2)) {
                executeTool(call.name ?? "", (call.args ?? {}) as Record<string, unknown>);
              }
            }

            emitFinalAction();

            const isFollowUpAnswer = kind === "advisory" || kind === "lookup";
            const exclRule =
              exclusions.length > 0
                ? `Mention the excluded near-miss (${exclusions[0].property.name}: ${exclusions[0].reason}).`
                : "Do NOT mention exclusions or say there are zero exclusions.";
            const countRule = isFollowUpAnswer
              ? "Answer the investor's specific question directly without repeating the total asset count."
              : `State how many assets qualify (${results.length}) and the key figures.`;

            const proseRes = await withTimeout(
              ai.models.generateContent({
                model: modelId,
                contents: `Investor query: "${query}"\nComputed fact pack (JSON): ${JSON.stringify(factPack)}\n\nLead directly with the answer in 1–2 concise sentences. ${countRule} ${exclRule} ONLY if the investor explicitly asked about tenant names, rent roll, passing rent, or ERV and those fields are absent, note that they unlock upon NDA in the dossier (never mention NDA otherwise, and never say "the provided data/fact pack does not contain..."). ONLY use numbers verbatim from the fact pack.`,
                config: {
                  systemInstruction: "You are a senior Knight Frank Capital Markets adviser. Lead directly with the answer. Be concise and strictly grounded in the JSON fact pack.",
                  temperature: 0.15,
                  maxOutputTokens: 220,
                },
              }),
              6_500,
              req.signal,
            );

            const assembled = (proseRes.text ?? "").trim();
            if (proseRes.usageMetadata) {
              const pTok = proseRes.usageMetadata.promptTokenCount ?? 0;
              const cTok = (proseRes.usageMetadata.candidatesTokenCount ?? 0) + (proseRes.usageMetadata.thoughtsTokenCount ?? 0);
              totalIn += pTok;
              totalOut += cTok;
              totalTok += proseRes.usageMetadata.totalTokenCount ?? pTok + cTok;
            }

            const check = verifyGrounding(assembled, factPack);
            const finalText = check.ok && assembled ? polishProse(assembled) : synthesizeVerifiedFallback();
            const usage = estimateUsageCost(modelId, totalIn, totalOut, totalTok);
            const working = {
              checkedFigures: check.ok ? check.checkedCount : results.length * 2,
              sources: results.slice(0, 5).map((p) => p.name),
            };

            emit({ type: "delta", text: finalText });
            emit({
              type: "done",
              answer: finalText,
              engine: "gemini" as AiEngine,
              model: modelId,
              usage,
              grounded: check.ok,
              working,
            });
            controller.close();
            return true;
          } catch (err) {
            if (req.signal?.aborted) throw err;
            if (isRetryableProviderError(err) || isModelNotFoundError(err)) continue;
            return false;
          }
        }
        return false;
      };

      try {
        for (const prov of providerOrder) {
          const ok = prov === "openai" ? await runOpenAI() : await runGemini();
          if (ok) return;
        }
      } catch {
        // fall through to local deterministic engine
      }
      emitLocalFallback();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
