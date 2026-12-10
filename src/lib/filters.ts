import type { AssetClassId, Currency, FilterState, Property, RegionId, Sector, SortKey } from "./types";
import { CLASS_SHORT, REGION_LABEL, SECTORS_BY_CLASS } from "./data/taxonomy";
import { CURRENCIES, convert, money, priceIn } from "./fx";
import { mandateScore } from "./recommend";

export const DEFAULT_FILTERS: FilterState = {
  regions: [],
  classes: [],
  sectors: [],
  countries: [],
  cities: [],
  excludeCountries: [],
  excludeCities: [],
  priceMin: null,
  priceMax: null,
  priceCurrency: "GBP",
  yieldMin: null,
  yieldMax: null,
  tenure: null,
  incomeMin: null,
  sizeMin: null,
  sizeMax: null,
  waultMin: null,
  waultMax: null,
  floodBand: null,
  crremAlignedOnly: false,
  incomeProducing: false,
  shortlistOnly: false,
  text: "",
  sort: "curated",
  limit: null,
};

export const freshFilters = (patch: Partial<FilterState> = {}): FilterState => ({ ...DEFAULT_FILTERS, ...patch });

export interface Ctx {
  shortlist: string[];
}

export type ConstraintKey =
  | "regions"
  | "countries"
  | "cities"
  | "classes"
  | "sectors"
  | "price"
  | "yield"
  | "tenure"
  | "income"
  | "size"
  | "wault"
  | "flood"
  | "crrem"
  | "incomeProducing"
  | "shortlist"
  | "text"
  | "limit";

interface Constraint {
  key: ConstraintKey;
  test: (p: Property) => boolean;
  reason: (p: Property) => string;
  disclose: boolean;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const sectorOk = (p: Property, f: FilterState) => {
  if (!f.sectors.length) return true;
  if (f.sectors.includes(p.sector)) return true;
  const classSectors = SECTORS_BY_CLASS[p.assetClass];
  return !f.sectors.some((s) => classSectors.includes(s));
};

function constraints(f: FilterState, ctx: Ctx): Constraint[] {
  const c: Constraint[] = [];
  const cur = f.priceCurrency;
  if (f.regions.length) c.push({ key: "regions", test: (p) => f.regions.includes(p.region), reason: (p) => `in ${REGION_LABEL[p.region]}`, disclose: false });
  if (f.countries.length) {
    const allowedCountries = new Set(f.countries.map(norm));
    c.push({ key: "countries", test: (p) => allowedCountries.has(norm(p.country)), reason: (p) => `in ${p.country}`, disclose: false });
  }
  if (f.cities.length) {
    const allowedCities = new Set(f.cities.map(norm));
    c.push({ key: "cities", test: (p) => allowedCities.has(norm(p.city)), reason: (p) => `in ${p.city}`, disclose: false });
  }
  if (f.excludeCountries?.length) {
    const blockedCountries = new Set(f.excludeCountries.map(norm));
    c.push({ key: "countries", test: (p) => !blockedCountries.has(norm(p.country)), reason: (p) => `in excluded country (${p.country})`, disclose: true });
  }
  if (f.excludeCities?.length) {
    const blockedCities = new Set(f.excludeCities.map(norm));
    c.push({ key: "cities", test: (p) => !blockedCities.has(norm(p.city)), reason: (p) => `in excluded city (${p.city})`, disclose: true });
  }
  if (f.classes.length || f.sectors.length) {
    const classes = new Set<AssetClassId>([...f.classes, ...f.sectors.map(classOfSector)]);
    c.push({ key: "classes", test: (p) => classes.has(p.assetClass), reason: (p) => CLASS_SHORT[p.assetClass], disclose: false });
  }
  if (f.sectors.length) c.push({ key: "sectors", test: (p) => sectorOk(p, f), reason: (p) => `${p.sector.toLowerCase()}, not ${f.sectors.join(" / ").toLowerCase()}`, disclose: false });
  if (f.priceMin != null || f.priceMax != null)
    c.push({
      key: "price",
      test: (p) => {
        const v = priceIn(p, cur);
        return (f.priceMin == null || v >= f.priceMin) && (f.priceMax == null || v <= f.priceMax);
      },
      reason: (p) => {
        const v = priceIn(p, cur);
        const native = money(p.askingPrice, p.currency);
        if (f.priceMax != null && v > f.priceMax) return `${native} is above ${money(f.priceMax, cur)}`;
        return `${native} is below ${money(f.priceMin ?? 0, cur)}`;
      },
      disclose: true,
    });
  if (f.yieldMin != null || f.yieldMax != null)
    c.push({
      key: "yield",
      test: (p) => (f.yieldMin == null || p.niy > f.yieldMin - 1e-9) && (f.yieldMax == null || p.niy < f.yieldMax + 1e-9),
      reason: (p) => (f.yieldMin != null && p.niy < f.yieldMin ? `NIY ${p.niy.toFixed(2)}% is below ${f.yieldMin.toFixed(2)}%` : `NIY ${p.niy.toFixed(2)}% is above ${f.yieldMax?.toFixed(2)}%`),
      disclose: true,
    });
  if (f.tenure)
    c.push({
      key: "tenure",
      test: (p) => p.tenure === f.tenure,
      reason: (p) => `${p.tenure.toLowerCase()} (${p.tenureDetail.split(",")[0].replace(/\s*\([^)]*\)/g, "").toLowerCase()})`,
      disclose: true,
    });
  if (f.incomeMin != null)
    c.push({ key: "income", test: (p) => convert(p.netIncome, p.currency, cur) >= f.incomeMin!, reason: (p) => `net income ${money(p.netIncome, p.currency)} below ${money(f.incomeMin!, cur)}`, disclose: true });
  if (f.sizeMin != null || f.sizeMax != null)
    c.push({
      key: "size",
      test: (p) => (f.sizeMin == null || p.areaSqm >= f.sizeMin) && (f.sizeMax == null || p.areaSqm <= f.sizeMax),
      reason: (p) => `${Math.round(p.areaSqm).toLocaleString("en-GB")} m² outside size band`,
      disclose: true,
    });
  if (f.waultMin != null || f.waultMax != null)
    c.push({
      key: "wault",
      test: (p) => (f.waultMin == null || p.waultYears >= f.waultMin) && (f.waultMax == null || p.waultYears <= f.waultMax),
      reason: (p) =>
        f.waultMin != null && p.waultYears < f.waultMin
          ? `WAULT ${p.waultYears.toFixed(1)} yrs below ${f.waultMin} yrs`
          : `WAULT ${p.waultYears.toFixed(1)} yrs above ${f.waultMax} yrs`,
      disclose: true,
    });
  if (f.floodBand)
    c.push({
      key: "flood",
      test: (p) => p.climate.floodBand === f.floodBand,
      reason: (p) => `flood band ${p.climate.floodBand} (not ${f.floodBand})`,
      disclose: true,
    });
  if (f.crremAlignedOnly)
    c.push({
      key: "crrem",
      test: (p) => p.climate.crremStrandingYear === null,
      reason: (p) => `CRREM stranding projected ${p.climate.crremStrandingYear}`,
      disclose: true,
    });
  if (f.incomeProducing) c.push({ key: "incomeProducing", test: (p) => p.incomeProducing, reason: (p) => `not yet income-producing (${p.yearBuilt})`, disclose: true });
  if (f.shortlistOnly) c.push({ key: "shortlist", test: (p) => ctx.shortlist.includes(p.id), reason: () => "not on your shortlist", disclose: false });
  if (f.text.trim()) {
    const words = norm(f.text).split(/\s+/).filter(Boolean);
    c.push({
      key: "text",
      test: (p) => {
        const hay = norm(`${p.name} ${p.city} ${p.country} ${p.district} ${p.descriptor} ${p.sector} ${CLASS_SHORT[p.assetClass]} ${REGION_LABEL[p.region]}`);
        return words.every((w) => hay.includes(w));
      },
      reason: () => "does not match search text",
      disclose: false,
    });
  }
  return c;
}

export const classOfSector = (s: Sector): AssetClassId =>
  (Object.entries(SECTORS_BY_CLASS).find(([, list]) => list.includes(s))?.[0] as AssetClassId) ?? "other";

export function sortProps(list: Property[], sort: SortKey): Property[] {
  const arr = [...list];
  const usd = (p: Property) => priceIn(p, "USD");
  switch (sort) {
    case "yield-desc":
      return arr.sort((a, b) => b.niy - a.niy);
    case "price-asc":
      return arr.sort((a, b) => usd(a) - usd(b));
    case "price-desc":
      return arr.sort((a, b) => usd(b) - usd(a));
    case "size-desc":
      return arr.sort((a, b) => b.areaSqm - a.areaSqm);
    case "income-desc":
      return arr.sort((a, b) => convert(b.netIncome, b.currency, "USD") - convert(a.netIncome, a.currency, "USD"));
    case "wault-desc":
      return arr.sort((a, b) => b.waultYears - a.waultYears);
    default:
      return arr.sort((a, b) => mandateScore(b) - mandateScore(a) || b.addedAt.localeCompare(a.addedAt));
  }
}

export interface Exclusion {
  property: Property;
  reason: string;
}

export interface FilterOutcome {
  results: Property[];
  exclusions: Exclusion[];
}

export function runFilters(all: Property[], f: FilterState, ctx: Ctx): FilterOutcome {
  const cs = constraints(f, ctx);
  const pass: Property[] = [];
  const exclusions: Exclusion[] = [];
  for (const p of all) {
    const failed = cs.filter((c) => !c.test(p));
    if (!failed.length) pass.push(p);
    else if (failed.length === 1 && failed[0].disclose) exclusions.push({ property: p, reason: failed[0].reason(p) });
  }
  let results = sortProps(pass, f.sort);
  if (f.limit != null && results.length > f.limit) {
    const cut = results.slice(f.limit);
    results = results.slice(0, f.limit);
    exclusions.unshift(...cut.map((p, i) => ({ property: p, reason: `ranks ${ordinal(f.limit! + i + 1)} ${sortPhrase(f.sort)}` })));
  }
  return { results, exclusions: exclusions.slice(0, 4) };
}

export const applyFilters = (all: Property[], f: FilterState, ctx: Ctx) => runFilters(all, f, ctx).results;

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const sortPhrase = (s: SortKey) =>
  ({ "yield-desc": "by yield", "price-asc": "by price", "price-desc": "by price", "size-desc": "by size", "income-desc": "by income", "wault-desc": "by WAULT", curated: "by mandate fit" })[s];

export interface Token {
  key: ConstraintKey;
  label: string;
}

const fmtBand = (min: number | null, max: number | null, cur: Currency) => {
  if (min != null && max != null) return `${money(min, cur, { decimals: 0 })}–${money(max, cur, { decimals: 0 }).replace(/^[^\d]+/, "")}`;
  if (min != null) return `≥ ${money(min, cur, { decimals: 0 })}`;
  return `≤ ${money(max!, cur, { decimals: 0 })}`;
};

export function describe(f: FilterState): Token[] {
  const t: Token[] = [];
  if (f.sectors.length) t.push({ key: "sectors", label: f.sectors.join(" | ") });
  else if (f.classes.length) t.push({ key: "classes", label: f.classes.map((c) => CLASS_SHORT[c]).join(" | ") });
  if (f.regions.length) {
    const all = Object.keys(REGION_LABEL) as RegionId[];
    const missing = all.filter((r) => !f.regions.includes(r));
    t.push({ key: "regions", label: f.regions.length >= 5 ? `Excl. ${missing.map((r) => REGION_LABEL[r]).join(", ")}` : f.regions.map((r) => REGION_LABEL[r]).join(" | ") });
  }
  if (f.countries.length && !(f.regions.length > 0 && f.countries.length > 3)) t.push({ key: "countries", label: f.countries.join(" | ") });
  if (f.excludeCountries?.length) t.push({ key: "countries", label: `Excl. ${f.excludeCountries.join(", ")}` });
  if (f.cities.length) t.push({ key: "cities", label: f.cities.join(" | ") });
  if (f.excludeCities?.length) t.push({ key: "cities", label: `Excl. ${f.excludeCities.join(", ")}` });
  if (f.priceMin != null || f.priceMax != null) t.push({ key: "price", label: fmtBand(f.priceMin, f.priceMax, f.priceCurrency) });
  if (f.yieldMin != null || f.yieldMax != null)
    t.push({
      key: "yield",
      label:
        f.yieldMin != null && f.yieldMax != null
          ? `NIY ${f.yieldMin.toFixed(2)}–${f.yieldMax.toFixed(2)}%`
          : f.yieldMin != null
            ? `NIY > ${f.yieldMin.toFixed(2)}%`
            : `NIY < ${f.yieldMax!.toFixed(2)}%`,
    });
  if (f.tenure) t.push({ key: "tenure", label: f.tenure === "Freehold" ? "Freehold only" : "Leasehold only" });
  if (f.incomeProducing) t.push({ key: "incomeProducing", label: "Income-producing" });
  if (f.incomeMin != null) t.push({ key: "income", label: `Income ≥ ${money(f.incomeMin, f.priceCurrency)}` });
  if (f.sizeMin != null || f.sizeMax != null)
    t.push({ key: "size", label: f.sizeMin != null && f.sizeMax != null ? `${k(f.sizeMin)}–${k(f.sizeMax)} m²` : f.sizeMin != null ? `≥ ${k(f.sizeMin)} m²` : `≤ ${k(f.sizeMax!)} m²` });
  if (f.waultMin != null || f.waultMax != null)
    t.push({
      key: "wault",
      label:
        f.waultMin != null && f.waultMax != null
          ? `WAULT ${f.waultMin}–${f.waultMax} yrs`
          : f.waultMin != null
            ? `WAULT ≥ ${f.waultMin} yrs`
            : `WAULT ≤ ${f.waultMax} yrs`,
    });
  if (f.floodBand) t.push({ key: "flood", label: `${f.floodBand} flood risk` });
  if (f.crremAlignedOnly) t.push({ key: "crrem", label: "CRREM-aligned" });
  if (f.shortlistOnly) t.push({ key: "shortlist", label: "Shortlist" });
  if (f.text.trim()) t.push({ key: "text", label: `“${f.text.trim()}”` });
  if (f.limit != null) t.push({ key: "limit", label: `Top ${f.limit} ${sortPhrase(f.sort)}` });
  return t;
}
const k = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);

export function clearConstraint(f: FilterState, key: ConstraintKey): FilterState {
  const n = { ...f };
  switch (key) {
    case "regions": n.regions = []; break;
    case "countries": n.countries = []; n.excludeCountries = []; break;
    case "cities": n.cities = []; n.excludeCities = []; break;
    case "classes": n.classes = []; n.sectors = []; break;
    case "sectors": n.sectors = []; break;
    case "price": n.priceMin = null; n.priceMax = null; break;
    case "yield": n.yieldMin = null; n.yieldMax = null; break;
    case "tenure": n.tenure = null; break;
    case "income": n.incomeMin = null; break;
    case "size": n.sizeMin = null; n.sizeMax = null; break;
    case "wault": n.waultMin = null; n.waultMax = null; break;
    case "flood": n.floodBand = null; break;
    case "crrem": n.crremAlignedOnly = false; break;
    case "incomeProducing": n.incomeProducing = false; break;
    case "shortlist": n.shortlistOnly = false; break;
    case "text": n.text = ""; break;
    case "limit": n.limit = null; break;
  }
  return n;
}

export const activeCount = (f: FilterState) => describe(f).length;

export function toQuery(f: FilterState): string {
  const q = new URLSearchParams();
  if (f.regions.length) q.set("region", f.regions.join(","));
  if (f.classes.length) q.set("class", f.classes.join(","));
  if (f.sectors.length) q.set("sector", f.sectors.join(","));
  if (f.countries.length) q.set("country", f.countries.join(","));
  if (f.cities.length) q.set("city", f.cities.join(","));
  if (f.excludeCountries?.length) q.set("excountry", f.excludeCountries.join(","));
  if (f.excludeCities?.length) q.set("excity", f.excludeCities.join(","));
  if (f.priceMin != null) q.set("pmin", String(Math.round(f.priceMin)));
  if (f.priceMax != null) q.set("pmax", String(Math.round(f.priceMax)));
  if (f.priceMin != null || f.priceMax != null || f.incomeMin != null) q.set("cur", f.priceCurrency);
  if (f.yieldMin != null) q.set("ymin", String(f.yieldMin));
  if (f.yieldMax != null) q.set("ymax", String(f.yieldMax));
  if (f.tenure) q.set("tenure", f.tenure.toLowerCase());
  if (f.incomeMin != null) q.set("imin", String(Math.round(f.incomeMin)));
  if (f.sizeMin != null) q.set("smin", String(f.sizeMin));
  if (f.sizeMax != null) q.set("smax", String(f.sizeMax));
  if (f.waultMin != null) q.set("wault", String(f.waultMin));
  if (f.waultMax != null) q.set("waultmax", String(f.waultMax));
  if (f.floodBand) q.set("flood", f.floodBand.toLowerCase());
  if (f.crremAlignedOnly) q.set("crrem", "1");
  if (f.incomeProducing) q.set("income", "1");
  if (f.shortlistOnly) q.set("shortlist", "1");
  if (f.text) q.set("q", f.text);
  if (f.sort !== "curated") q.set("sort", f.sort);
  if (f.limit != null) q.set("top", String(f.limit));
  return q.toString();
}

export function fromQuery(sp: URLSearchParams): FilterState {
  const list = (k: string) => (sp.get(k) ? sp.get(k)!.split(",").filter(Boolean) : []);
  const num = (k: string) => (sp.get(k) != null && sp.get(k) !== "" && !isNaN(Number(sp.get(k))) ? Number(sp.get(k)) : null);
  const tenure = sp.get("tenure");
  const rawCur = sp.get("cur");
  const validCur: Currency = rawCur && (CURRENCIES as readonly string[]).includes(rawCur) ? (rawCur as Currency) : "GBP";
  return {
    ...DEFAULT_FILTERS,
    regions: list("region") as RegionId[],
    classes: list("class") as AssetClassId[],
    sectors: list("sector") as Sector[],
    countries: list("country"),
    cities: list("city"),
    excludeCountries: list("excountry"),
    excludeCities: list("excity"),
    priceMin: num("pmin"),
    priceMax: num("pmax"),
    priceCurrency: validCur,
    yieldMin: num("ymin"),
    yieldMax: num("ymax"),
    tenure: tenure === "freehold" ? "Freehold" : tenure === "leasehold" ? "Leasehold" : null,
    incomeMin: num("imin"),
    sizeMin: num("smin"),
    sizeMax: num("smax"),
    waultMin: num("wault"),
    waultMax: num("waultmax"),
    floodBand: sp.get("flood") === "low" ? "Low" : sp.get("flood") === "medium" ? "Medium" : sp.get("flood") === "high" ? "High" : null,
    crremAlignedOnly: sp.get("crrem") === "1",
    incomeProducing: sp.get("income") === "1",
    shortlistOnly: sp.get("shortlist") === "1",
    text: sp.get("q") ?? "",
    sort: (sp.get("sort") as SortKey) || "curated",
    limit: num("top"),
  };
}

export interface RelaxationOption {
  label: string;
  count: number;
  filters: FilterState;
}

export function suggestRelaxations(all: Property[], f: FilterState, ctx: Ctx): RelaxationOption[] {
  const candidates: Array<{ label: string; next: FilterState }> = [];

  if (f.tenure) {
    candidates.push({ label: f.tenure === "Freehold" ? "Include leasehold" : "Include freehold", next: { ...f, tenure: null } });
  }
  if (f.yieldMin != null) {
    const stepped = Math.max(4.0, Number((f.yieldMin - 0.75).toFixed(2)));
    const steppedHits = runFilters(all, { ...f, yieldMin: stepped }, ctx).results.length;
    if (steppedHits > 0) {
      candidates.push({ label: `Lower yield to ${stepped.toFixed(1)}%`, next: { ...f, yieldMin: stepped } });
    } else {
      const peerPool = runFilters(all, { ...f, yieldMin: null }, ctx).results;
      if (peerPool.length > 0) {
        const sorted = [...peerPool].sort((a, b) => b.niy - a.niy);
        const target = Math.floor(sorted[Math.min(2, sorted.length - 1)].niy * 10) / 10;
        candidates.push({ label: `Lower yield to ${target.toFixed(1)}%`, next: { ...f, yieldMin: target } });
      }
    }
  }
  if (f.priceMax != null) {
    const raised = Math.round((f.priceMax * 1.25) / 1_000_000) * 1_000_000;
    candidates.push({ label: `Raise cap to ${money(raised, f.priceCurrency, { decimals: 0 })}`, next: { ...f, priceMax: raised } });
  }
  if (f.incomeProducing) {
    candidates.push({ label: "Include forward-funded", next: { ...f, incomeProducing: false } });
  }
  if (f.waultMin != null) {
    const lower = Math.max(3, f.waultMin - 2);
    candidates.push({ label: `Lower WAULT to ${lower} yrs`, next: { ...f, waultMin: lower } });
  }
  if (f.cities.length || f.countries.length) {
    candidates.push({ label: "Widen across region", next: { ...f, cities: [], countries: [] } });
  }

  const out: RelaxationOption[] = [];
  for (const c of candidates) {
    const n = runFilters(all, c.next, ctx).results.length;
    if (n > 0) out.push({ label: `${c.label} → ${n} asset${n === 1 ? "" : "s"}`, count: n, filters: c.next });
    if (out.length >= 3) break;
  }
  return out;
}
