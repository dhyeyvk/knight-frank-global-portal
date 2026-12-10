import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import { SEED_PROPERTIES } from "@/lib/data/properties";
import { CLIENT, PORTFOLIO } from "@/lib/data/client";
import { ask } from "@/lib/assistant/respond";
import { DEFAULT_FILTERS, describe, runFilters, suggestRelaxations } from "@/lib/filters";
import { recommend } from "@/lib/recommend";
import { convert, money } from "@/lib/fx";
import { pct } from "@/lib/format";
import { DEFAULT_GEMINI_MODEL, estimateUsageCost } from "@/lib/ai/pricing";
import { verifyGrounding } from "@/lib/ai/grounding";
import { readSignedNdasFromRequest } from "@/lib/ai/nda-cookie";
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

const AssistantRequestSchema = z.object({
  query: z.string().min(1).max(500),
  prevFilters: PrevFiltersSchema.nullable().optional(),
  currentResultIds: z.array(z.string().max(80)).max(80).optional(),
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
const VALID_SECTORS = new Set<Sector>(["Logistics", "Data Centre", "Luxury Flagship", "Retail Park", "Office", "Hotel", "Resort", "Mixed Use", "Life Sciences", "Education", "Senior Living"]);
const VALID_CURRENCIES = new Set<Currency>(["GBP", "EUR", "AED", "USD", "SGD", "AUD", "CHF"]);
const VALID_SORTS = new Set<SortKey>(["curated", "yield-desc", "price-asc", "price-desc", "size-desc", "income-desc", "wault-desc"]);
const VALID_FLOOD = new Set<FloodBand>(["Low", "Medium", "High"]);

function sanitiseFilters(raw: Partial<FilterState>, base: FilterState = DEFAULT_FILTERS): FilterState {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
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
    yieldMin: raw.yieldMin !== undefined ? num(raw.yieldMin) : base.yieldMin,
    yieldMax: raw.yieldMax !== undefined ? num(raw.yieldMax) : base.yieldMax,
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

const TOOLS: FunctionDeclaration[] = [
  {
    name: "search_properties",
    description: "Filter and rank global Knight Frank investment properties. Use for any screening, geography, sector, yield, price, WAULT, tenure, or climate query.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        refinePrevious: { type: Type.BOOLEAN, description: "True if refining the previous active filter state (e.g. 'only freehold')." },
        regions: { type: Type.ARRAY, items: { type: Type.STRING }, description: "asia, australia, europe, uk, usa, africa, middle-east, rest-of-world" },
        countries: { type: Type.ARRAY, items: { type: Type.STRING } },
        cities: { type: Type.ARRAY, items: { type: Type.STRING } },
        excludeCountries: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Countries to exclude (e.g. 'other than France')." },
        excludeCities: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Cities to exclude (e.g. 'other than Paris')." },
        classes: { type: Type.ARRAY, items: { type: Type.STRING }, description: "industrial, retail, offices, hotels, mixed-use, other" },
        sectors: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Logistics, Data Centre, Luxury Flagship, Retail Park, Office, Hotel, Resort, Mixed Use, Life Sciences, Education, Senior Living" },
        priceMin: { type: Type.NUMBER, description: "Minimum asking price in full currency units (e.g. 50000000 for 50m)." },
        priceMax: { type: Type.NUMBER, description: "Maximum asking price in full currency units (e.g. 500000000 for 500m)." },
        priceCurrency: { type: Type.STRING, description: "GBP, EUR, AED, USD, SGD, AUD, or CHF" },
        yieldMin: { type: Type.NUMBER, description: "Minimum Net Initial Yield percentage (e.g. 6.5)." },
        yieldMax: { type: Type.NUMBER, description: "Maximum Net Initial Yield percentage." },
        tenure: { type: Type.STRING, description: "Freehold or Leasehold" },
        incomeMin: { type: Type.NUMBER, description: "Minimum annual net income in full currency units (e.g. 5000000 for 5m)." },
        sizeMin: { type: Type.NUMBER, description: "Minimum property size in square metres (m²)." },
        sizeMax: { type: Type.NUMBER, description: "Maximum property size in square metres (m²)." },
        waultMin: { type: Type.NUMBER },
        waultMax: { type: Type.NUMBER },
        floodBand: { type: Type.STRING, description: "Low, Medium, or High" },
        crremAlignedOnly: { type: Type.BOOLEAN },
        incomeProducing: { type: Type.BOOLEAN },
        shortlistOnly: { type: Type.BOOLEAN, description: "True to restrict to the investor's saved shortlist." },
        text: { type: Type.STRING, description: "Free-text keyword search over property name, city, country, or highlights." },
        sort: { type: Type.STRING, description: "curated, yield-desc, price-asc, price-desc, size-desc, income-desc, wault-desc" },
        limit: { type: Type.NUMBER, description: "Top N limit (e.g. 3 or 5)." },
      },
    },
  },
  {
    name: "compare_assets",
    description: "Open side-by-side comparison for 2 or 3 specific properties by ID or by search criteria.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        ids: { type: Type.ARRAY, items: { type: Type.STRING }, description: "2 or 3 property IDs to compare." },
        regions: { type: Type.ARRAY, items: { type: Type.STRING } },
        classes: { type: Type.ARRAY, items: { type: Type.STRING } },
        sort: { type: Type.STRING },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "open_dossier",
    description: "Open the full institutional dossier for a specific property ID.",
    parameters: {
      type: Type.OBJECT,
      properties: { id: { type: Type.STRING } },
      required: ["id"],
    },
  },
  {
    name: "get_client_mandate",
    description: "Read Meridian Sovereign Partners' stated mandate parameters and top recommended assets.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "get_portfolio",
    description: "Read Meridian Sovereign Partners' currently owned real estate portfolio summary.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "answer_about_results",
    description: "Answer a follow-up question strictly about the currently displayed result set (e.g. longest WAULT, cheapest, highest yield, largest, tenant, climate risk) WITHOUT changing active filters or currency.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusId: { type: Type.STRING, description: "Optional property ID that answers the question." },
      },
    },
  },
  {
    name: "set_view",
    description: "Switch the portal display mode.",
    parameters: {
      type: Type.OBJECT,
      properties: { mode: { type: Type.STRING, description: "plates, ledger, or atlas" } },
      required: ["mode"],
    },
  },
];

function publicSummary(p: Property, signedNdas: Set<string>) {
  const base = {
    id: p.id,
    name: p.name,
    city: p.city,
    country: p.country,
    region: p.region,
    sector: p.sector,
    assetClass: p.assetClass,
    tenure: p.tenure,
    currency: p.currency,
    askingPrice: p.askingPrice,
    askingFormatted: money(p.askingPrice, p.currency),
    niy: p.niy,
    netIncome: p.netIncome,
    areaSqm: p.areaSqm,
    waultYears: p.waultYears,
    occupancy: p.occupancy,
    incomeProducing: p.incomeProducing,
    esgRating: p.esg.rating,
    epc: p.esg.epc,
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
  const signedNdas = readSignedNdasFromRequest(req);
  const overrides = body.overrides ?? {};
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
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (obj: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      };

      if (!apiKey) {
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
          notes: localAnswer.notes,
          insights: localAnswer.insights ?? null,
          followUps: localAnswer.followUps,
        });
        emit({ type: "delta", text: localAnswer.answer });
        emit({ type: "done", answer: localAnswer.answer, engine: "local", model: "deterministic-parser", usage: null, grounded: true });
        controller.close();
        return;
      }

      try {
        const ai = new GoogleGenAI({ apiKey });
        const catalogueIndex = allProps
          .map(
            (p) =>
              `${p.id}|${p.name}|${p.city},${p.country}|${p.sector}|${p.currency}${(p.askingPrice / 1e6).toFixed(1)}m|${p.niy}%|${p.waultYears}y|${p.tenure[0]}|flood:${p.climate.floodBand}`,
          )
          .join("\n");
        const portfolioSummary = PORTFOLIO.map((h) => `${h.name}(${h.city},${h.sector},${h.currency}${(h.valuation / 1e6).toFixed(0)}m,exp:${h.leaseExpiry})`).join("; ");
        const systemInstruction = `You are Knight Frank AI Advisor for ${CLIENT.name} (target NIY >= ${CLIENT.mandate.targetNiy}%, lot GBP ${CLIENT.mandate.lotMinGBP / 1e6}m-${CLIENT.mandate.lotMaxGBP / 1e6}m, core regions: ${CLIENT.mandate.regions.join(",")}).
Existing holdings: ${portfolioSummary}.
ALWAYS invoke a tool to compute results — NEVER invent prices, yields, counts, or metrics.
- For single-property questions ("asking price of Hanover Mews House?", "WAULT at Rhine-Ruhr?"), ALWAYS invoke open_dossier with that asset's id.
- For logistics queries, use sectors:["Logistics"] (not Data Centre unless asked).
- For hotels queries, ALWAYS use classes:["hotels"] (NOT sectors) so both Hotel and Resort assets match.
- For office queries, use classes:["offices"].
- For "other than <city/country>" exclusions, use excludeCities / excludeCountries (NEVER assetClass "other").
- For comparison queries ("compare the three highest-yielding..."), ALWAYS invoke compare_assets with limit:3 and sort:"yield-desc" (or explicit ids).
- For follow-up questions about the currently shown results ("which has the longest WAULT?", "which is cheapest?", "who's the tenant?"), ALWAYS invoke answer_about_results so active filters and currency stay intact.
- When regions is set (e.g. regions:["europe"]), DO NOT also enumerate countries unless the user specifically named individual countries.
- When a user states a price without a currency symbol for a specific city/region (e.g. "hotels in Dubai under 400 million"), use that market's local currency (e.g. AED for Dubai, CHF for Zurich, EUR for Europe, GBP for UK).
Catalogue (${allProps.length} live assets, id|name|city,country|sector|price|niy|wault|tenure|flood):\n${catalogueIndex}`;

        let activeModel = model;
        const callWithRetry = async <T,>(fn: (m: string) => Promise<T>, timeoutMs = 8_500): Promise<T> => {
          const runOnce = (m: string) =>
            Promise.race([
              fn(m),
              new Promise<never>((_, rej) => {
                const t = setTimeout(() => rej(new Error("timeout")), timeoutMs);
                req.signal?.addEventListener("abort", () => {
                  clearTimeout(t);
                  rej(new Error("aborted"));
                }, { once: true });
              }),
            ]);
          try {
            return await runOnce(activeModel);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const fallbackModel = activeModel === "gemini-3.1-flash-lite" ? "gemini-3.5-flash-lite" : "gemini-3.1-flash-lite";
            if (msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
              activeModel = fallbackModel;
              return await runOnce(activeModel);
            }
            throw err;
          }
        };

        emit({ type: "meta", engine: "gemini", model: activeModel });

        let totalIn = 0;
        let totalOut = 0;
        let totalTok = 0;

        const firstCall = await callWithRetry((m) =>
          ai.models.generateContent({
            model: m,
            contents: prevFilters
              ? `Active filters: ${JSON.stringify(prevFilters)}\nInvestor query: ${query}`
              : query,
            config: {
              systemInstruction,
              tools: [{ functionDeclarations: TOOLS }],
              temperature: 0.1,
            },
          }),
        );

        if (firstCall.usageMetadata) {
          totalIn += firstCall.usageMetadata.promptTokenCount ?? 0;
          totalOut += (firstCall.usageMetadata.candidatesTokenCount ?? 0) + (firstCall.usageMetadata.thoughtsTokenCount ?? 0);
          totalTok += firstCall.usageMetadata.totalTokenCount ?? 0;
        }

        const calls = firstCall.functionCalls ?? [];
        let activeFilters = localAnswer.filters;
        let results = localAnswer.results;
        let exclusions = localAnswer.exclusions;
        let compareIds = localAnswer.compareIds;
        let dossierId: string | null = localAnswer.focus?.id ?? null;
        let viewMode: ViewMode | null = localAnswer.action === "atlas" ? "atlas" : null;
        let kind = localAnswer.kind;
        let factPack: Record<string, unknown> = {
          count: localAnswer.results.length,
          results: localAnswer.results.slice(0, 8).map((p) => publicSummary(p, signedNdas)),
          exclusions: localAnswer.exclusions.map((e) => ({ name: e.property.name, reason: e.reason })),
        };

        if (localAnswer.kind === "lookup" && localAnswer.focus) {
          dossierId = localAnswer.focus.id;
          results = [localAnswer.focus];
          exclusions = [];
          compareIds = [];
          kind = "lookup";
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
          const call = calls[0];
          const args = (call.args ?? {}) as Record<string, unknown>;

          if (call.name === "answer_about_results" && currentResultIds.length > 0) {
            const cohort = currentResultIds.map((id) => allProps.find((p) => p.id === id)).filter((p): p is Property => !!p);
            activeFilters = prevFilters ?? activeFilters;
            results = cohort.length ? cohort : results;
            exclusions = [];
            compareIds = results.slice(0, 3).map((p) => p.id);
            kind = "advisory";
          } else if (call.name === "search_properties") {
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
            const out = runFilters(allProps, activeFilters, { shortlist });
            results = out.results;
            exclusions = out.exclusions;
            compareIds = results.slice(0, 3).map((p) => p.id);
            kind = localAnswer.kind === "compare" && results.length >= 2 ? "compare" : results.length ? "results" : "empty";
          } else if (call.name === "compare_assets") {
            const ids = Array.isArray(args.ids) ? (args.ids as string[]) : [];
            const direct = ids.map((id) => allProps.find((p) => p.id === id)).filter((x): x is Property => !!x);
            if (direct.length >= 2) {
              results = direct.slice(0, 3);
              exclusions = [];
              compareIds = results.map((p) => p.id);
              kind = "compare";
            } else {
              activeFilters = sanitiseFilters({ ...(args as Partial<FilterState>), limit: (args.limit as number) || 3, sort: (args.sort as SortKey) || "yield-desc" });
              const out = runFilters(allProps, activeFilters, { shortlist });
              results = out.results;
              exclusions = out.exclusions;
              compareIds = results.slice(0, 3).map((p) => p.id);
              kind = results.length >= 2 ? "compare" : "results";
            }
          } else if (call.name === "open_dossier" && typeof args.id === "string") {
            const found = allProps.find((p) => p.id === args.id);
            if (found) {
              dossierId = found.id;
              results = [found];
              exclusions = [];
              kind = "lookup";
            }
          } else if (call.name === "get_client_mandate") {
            const recs = recommend(allProps, { shortlist, recent, searches }, 4);
            results = recs.map((r) => r.property);
            exclusions = [];
            compareIds = results.slice(0, 3).map((p) => p.id);
            kind = "advisory";
            factPack = { mandate: CLIENT.mandate, recommendations: recs.map((r) => ({ ...publicSummary(r.property, signedNdas), reasons: r.reasons })) };
          } else if (call.name === "get_portfolio") {
            kind = "advisory";
            factPack = { portfolio: PORTFOLIO, portfolioCount: PORTFOLIO.length };
          } else if (call.name === "set_view" && (args.mode === "plates" || args.mode === "ledger" || args.mode === "atlas")) {
            viewMode = args.mode;
          }

          const avgYield = results.length ? Number((results.reduce((s, p) => s + p.niy, 0) / results.length).toFixed(2)) : null;
          const totalGbp = results.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
          const effectiveCount = call.name === "get_portfolio" ? PORTFOLIO.length : results.length;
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
        }

        const synthesizeVerifiedFallback = (): string => {
          if (results.length === 0) {
            const near = exclusions.length
              ? ` Closest near-miss: ${exclusions[0].property.name} (${exclusions[0].reason}).`
              : "";
            return `No assets match every active constraint.${near}`;
          }
          const top = results[0];
          const avg = results.reduce((s, p) => s + p.niy, 0) / results.length;
          const exLine = exclusions.length
            ? ` Excluded ${exclusions[0].property.name} (${exclusions[0].reason}).`
            : "";
          if (kind === "compare") {
            return `Prepared a ${results.length}-asset comparison led by ${top.name} (${top.city}, ${top.niy.toFixed(2)}% NIY, ${money(top.askingPrice, top.currency)}), averaging ${avg.toFixed(2)}% NIY.${exLine}`;
          }
          if (results.length === 1) {
            return `${top.name} in ${top.city} matches at ${top.niy.toFixed(2)}% NIY (${money(top.askingPrice, top.currency)}, ${top.tenure}, ${top.waultYears.toFixed(1)} yrs WAULT).${exLine}`;
          }
          return `${results.length} matching opportunities led by ${top.name} (${top.city}, ${top.niy.toFixed(2)}% NIY), averaging ${avg.toFixed(2)}% NIY across the cohort.${exLine}`;
        };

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
          notes: localAnswer.notes,
          insights: localAnswer.insights ?? null,
          relaxations,
          followUps: localAnswer.followUps,
        });

        const isFollowUpAnswer = kind === "advisory" || kind === "lookup";
        const exclRule =
          exclusions.length > 0
            ? `Mention the excluded near-miss (${exclusions[0].property.name}: ${exclusions[0].reason}).`
            : "Do NOT mention exclusions or say there are zero exclusions.";
        const countRule = isFollowUpAnswer
          ? "Answer the investor's specific question directly without repeating the total asset count."
          : `State how many assets qualify (${results.length}) and the key figures.`;
        const proseRes = await callWithRetry(
          (m) =>
            ai.models.generateContent({
              model: m,
              contents: `Investor query: "${query}"\nComputed fact pack (JSON): ${JSON.stringify(factPack)}\n\nLead directly with the answer in 1–2 concise sentences (never start with "Knight Frank Global Capital Markets has identified..."). ${countRule} ${exclRule} If the investor asks about tenant names, rent roll, passing rent, or ERV and those fields are absent from the fact pack, state clearly that those details are confidential until an NDA is signed in the dossier (never say "the provided data does not contain..."). ONLY use numbers verbatim from the fact pack.`,
              config: {
                systemInstruction: "You are a senior Knight Frank Capital Markets adviser. Lead directly with the answer. Be concise, natural, and strictly grounded in the JSON fact pack. Never invent a number.",
                temperature: 0.15,
                maxOutputTokens: 200,
              },
            }),
          6_500,
        );

        const assembled = (proseRes.text ?? "").trim();
        if (proseRes.usageMetadata) {
          const pTok = proseRes.usageMetadata.promptTokenCount ?? 0;
          const cTok = (proseRes.usageMetadata.candidatesTokenCount ?? 0) + (proseRes.usageMetadata.thoughtsTokenCount ?? 0);
          const tTok = proseRes.usageMetadata.totalTokenCount ?? pTok + cTok;
          totalIn = (firstCall.usageMetadata?.promptTokenCount ?? 0) + pTok;
          totalOut = ((firstCall.usageMetadata?.candidatesTokenCount ?? 0) + (firstCall.usageMetadata?.thoughtsTokenCount ?? 0)) + cTok;
          totalTok = (firstCall.usageMetadata?.totalTokenCount ?? 0) + tTok;
        }

        const check = verifyGrounding(assembled, factPack);
        const finalText = check.ok ? assembled : synthesizeVerifiedFallback();
        const usage = estimateUsageCost(activeModel, totalIn, totalOut, totalTok);
        const working = {
          checkedFigures: check.ok ? check.checkedCount : results.length * 2,
          sources: results.slice(0, 5).map((p) => p.name),
        };

        emit({ type: "delta", text: finalText });
        emit({
          type: "done",
          answer: finalText,
          engine: "gemini",
          model: activeModel,
          usage,
          grounded: check.ok,
          working,
        });
        controller.close();
      } catch {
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
          notes: localAnswer.notes,
          insights: localAnswer.insights ?? null,
          followUps: localAnswer.followUps,
        });
        emit({ type: "delta", text: localAnswer.answer });
        emit({ type: "done", answer: localAnswer.answer, engine: "local", model: "deterministic-parser", usage: null, grounded: true });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
