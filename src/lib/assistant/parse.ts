import type { AssetClassId, Currency, FilterState, Property, RegionId, Sector, SortKey } from "../types";
import { DEFAULT_FILTERS } from "../filters";
import { REGION_CURRENCY } from "../fx";

export interface ParsedQuery {
  filters: FilterState;
  compare: boolean;
  recognised: boolean;
  notes: string[];
  lookup: { property: Property; metric: Metric | null } | null;
  namedCompare: Property[];
  intent: "screen" | "mandate" | "market" | "reset" | "atlas" | "shortlist-top" | "esg";
  unsupported: string[];
  isRefinement: boolean;
}

export type Metric = "yield" | "price" | "income" | "wault" | "occupancy" | "tenure" | "size" | "esg" | "tenants" | "built";

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1 };

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u2012-\u2015]/g, "-")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/[’']/g, "'")
    .replace(/\b(logisitcs|logstics|logistcs|logisitics)\b/g, "logistics")
    .replace(/\b(warehous|warhouse|warehouss)\b/g, "warehouse")
    .replace(/\b(offce|offces|ofices?)\b/g, "offices")
    .replace(/\b(hotle|hotles|hotell?s)\b/g, "hotels")
    .replace(/\b(retial|reatil)\b/g, "retail")
    .replace(/\b(freehld|frehold)\b/g, "freehold")
    .replace(/\b(leasehld|lesehold)\b/g, "leasehold")
    .replace(/\b(euorpe|eruope|europ)\b/g, "europe")
    .replace(/\b(dubia)\b/g, "dubai")
    .replace(/\b(singapor)\b/g, "singapore")
    .replace(/\s+/g, " ")
    .trim();

const has = (q: string, re: RegExp) => re.test(q);

const REGION_RULES: [RegExp, RegionId[]][] = [
  [/\b(middle[- ]east(ern)?|gulf|gcc|mena|uae|emirates|emirati|saudi|ksa|qatar)\b/, ["middle-east"]],
  [/\b(asia[- ]pacific|apac)\b/, ["asia", "australia"]],
  [/\b(asia|asian)\b/, ["asia"]],
  [/\b(australia|australian|aus)\b/, ["australia"]],
  [/\b(continental europe|europe|european|eurozone|benelux|nordics?)\b/, ["europe"]],
  [/\b(uk|u\.k\.|united kingdom|britain|british|great britain|england|english|scotland|scottish)\b/, ["uk"]],
  [/\b(usa|u\.s\.a?\.?|united states|america|american|north america)\b/, ["usa"]],
  [/\b(africa|african|sub[- ]saharan)\b/, ["africa"]],
  [/\b(rest of (the )?world|row|latin america|latam|south america|americas ex[- ]us|emerging markets?)\b/, ["rest-of-world"]],
];

const SECTOR_RULES: [RegExp, Sector][] = [
  [/\b(logistics|warehouses?|warehousing|distribution|fulfil?ment|big[- ]box|cross[- ]dock|sheds?|last[- ]mile)\b/, "Logistics"],
  [/\b(data ?cent(re|er)s?|dcs?|hyperscale|colocation|co-location|digital infrastructure)\b/, "Data Centre"],
  [/\b(retail parks?|out[- ]of[- ]town retail)\b/, "Retail Park"],
  [/\b(flagships?|luxury retail|high street|bond street)\b/, "Luxury Flagship"],
  [/\b(resorts?)\b/, "Resort"],
  [/\b(care homes?|senior living|retirement|later living|healthcare|assisted living)\b/, "Senior Living"],
  [/\b(education|universit(y|ies)|student|schools?|campus(es)?)\b/, "Education"],
  [/\b(life sciences?|labs?|laborator(y|ies)|biotech|r&d)\b/, "Life Sciences"],
];

const CLASS_RULES: [RegExp, AssetClassId][] = [
  [/\b(industrial|industrials)\b/, "industrial"],
  [/\b(retail|shops?|shopping|malls?|stores?)\b/, "retail"],
  [/\b(offices?|workplaces?|workspaces?|grade[- ]a|cbd)\b/, "offices"],
  [/\b(hotels?|hospitality|keys)\b/, "hotels"],
  [/\b(mixed[- ]use)\b/, "mixed-use"],
  [/\b(specialist|alternatives?|misc(ellaneous)?)\b|\bother\b(?!\s+than\b)/, "other"],
];

const CUR_TOKEN =
  "(us\\$|usd|s\\$|sgd|a\\$|aud|£|gbp|pounds?|sterling|€|eur|euros?|aed|dirhams?|chf|swiss francs?|francs?|\\$|dollars?)";

function currencyOf(tok?: string | null): Currency | null {
  if (!tok) return null;
  const t = tok.trim();
  if (/^(us\$|usd|\$|dollars?)$/.test(t)) return "USD";
  if (/^(s\$|sgd)$/.test(t)) return "SGD";
  if (/^(a\$|aud)$/.test(t)) return "AUD";
  if (/^(£|gbp|pounds?|sterling)$/.test(t)) return "GBP";
  if (/^(€|eur|euros?)$/.test(t)) return "EUR";
  if (/^(aed|dirhams?)$/.test(t)) return "AED";
  if (/^(chf|swiss francs?|francs?)$/.test(t)) return "CHF";
  return null;
}

function magnitude(tok?: string | null): number | null {
  if (!tok) return null;
  if (/^(bn|b|billion)$/.test(tok)) return 1e9;
  if (/^(m|mn|mm|million|mil)$/.test(tok)) return 1e6;
  if (/^(k|thousand)$/.test(tok)) return 1e3;
  return null;
}

const MIN_WORDS = /(above|over|more than|more expensive than|pricier than|costing more than|greater than|at least|minimum( of)?|min\.?|>=?|exceeding|in excess of|north of|upwards of|from|starting at|no less than|higher than|better than)\s*$/;
const MAX_WORDS = /(below|under|less than|lower than|up to|maximum( of)?|max\.?|<=?|south of|no more than|cheaper than|costing less than|within|beneath|sub)\s*$/;

interface MoneyHit {
  value: number;
  currency: Currency | null;
  start: number;
  end: number;
  hadMagnitude: boolean;
}

function looksLikeRefinement(q: string): boolean {
  return (
    /^\s*(only|just|narrow|refine|filter|also|add|and|now|but|include|including|exclude|excluding|without|remove|drop|clear|keep|instead|what about|how about|under|below|above|over|sort|rank|order|compare (these|them|the top)|shortlist (these|them|the top)|which (one|is|has))\b/.test(
      q,
    ) || /\b(these|them|those|of these|from these|above results|instead)\b/.test(q)
  );
}

export function parseQuery(
  raw: string,
  properties: Property[],
  prevFilters?: FilterState | null,
): ParsedQuery {
  let q = ` ${norm(raw)} `;
  const original = raw;
  const notes: string[] = [];
  const unsupported: string[] = [];
  let recognised = false;

  const typoChecks: [RegExp, string][] = [
    [/\b(logisitcs|logstics|logistcs|logisitics)\b/i, "logistics"],
    [/\b(euorpe|eruope|europ)\b/i, "Europe"],
    [/\b(offce|offces|ofices?)\b/i, "offices"],
    [/\b(hotle|hotles)\b/i, "hotels"],
    [/\b(retial|reatil)\b/i, "retail"],
    [/\b(freehld|frehold)\b/i, "freehold"],
    [/\b(leasehld|lesehold)\b/i, "leasehold"],
    [/\b(dubia)\b/i, "Dubai"],
    [/\b(singapor)\b/i, "Singapore"],
  ];
  for (const [re, target] of typoChecks) {
    const m = original.match(re);
    if (m) notes.push(`Interpreted “${m[0]}” as ${target}`);
  }

  if (has(q, /\b(reset|clear( all)?( filters?)?|start over|show (all|everything|the (whole|full|complete) book))\b/) && !has(q, /\b(in|above|below|under|over|freehold|leasehold|logistics|office|hotel|retail)\b/)) {
    return {
      filters: { ...DEFAULT_FILTERS },
      compare: false,
      recognised: true,
      notes: [],
      lookup: null,
      namedCompare: [],
      intent: "reset",
      unsupported: [],
      isRefinement: false,
    };
  }

  if (has(q, /\b(what fits|fits (my|our) mandate|mandate (match|fit|picks?)|recommend(ed|ations?)? (for (me|us|meridian))?|suggest (assets?|opportunities)|best for (me|meridian|our mandate))\b/)) {
    return {
      filters: { ...DEFAULT_FILTERS, sort: "curated" },
      compare: false,
      recognised: true,
      notes: [],
      lookup: null,
      namedCompare: [],
      intent: "mandate",
      unsupported: [],
      isRefinement: false,
    };
  }

  if (has(q, /\b(market overview|yields? by region|regional (yields?|breakdown|summary|overview)|book (overview|summary)|where (are|is) the highest yield|portfolio overview|global summary)\b/)) {
    return {
      filters: { ...DEFAULT_FILTERS },
      compare: false,
      recognised: true,
      notes: [],
      lookup: null,
      namedCompare: [],
      intent: "market",
      unsupported: [],
      isRefinement: false,
    };
  }

  if (has(q, /\b(show on (the )?(map|globe|atlas)|open (the )?(map|globe|atlas)|switch to (atlas|map|globe))\b/)) {
    return {
      filters: prevFilters ? { ...prevFilters } : { ...DEFAULT_FILTERS },
      compare: false,
      recognised: true,
      notes: [],
      lookup: null,
      namedCompare: [],
      intent: "atlas",
      unsupported: [],
      isRefinement: !!prevFilters,
    };
  }

  if (has(q, /\b(shortlist|save) (these|them|this|the top( \d+| one| two| three)?)\b/)) {
    return {
      filters: prevFilters ? { ...prevFilters } : { ...DEFAULT_FILTERS },
      compare: false,
      recognised: true,
      notes: [],
      lookup: null,
      namedCompare: [],
      intent: "shortlist-top",
      unsupported: [],
      isRefinement: !!prevFilters,
    };
  }

  const refine = !!prevFilters && looksLikeRefinement(norm(raw));
  const f: FilterState = refine
    ? {
        ...prevFilters,
        regions: [...prevFilters.regions],
        classes: [...prevFilters.classes],
        sectors: [...prevFilters.sectors],
        countries: [...prevFilters.countries],
        cities: [...prevFilters.cities],
        excludeCountries: [...(prevFilters.excludeCountries ?? [])],
        excludeCities: [...(prevFilters.excludeCities ?? [])],
        limit: has(q, /\b(compare (these|them)|these|them)\b/) ? prevFilters.limit : null,
      }
    : { ...DEFAULT_FILTERS, regions: [], classes: [], sectors: [], countries: [], cities: [], excludeCountries: [], excludeCities: [] };

  if (has(q, /\b(ltv|loan[- ]to[- ]value|leverage|debt|gearing|financing|capex|irr)\b/)) {
    if (has(q, /\b(ltv|loan[- ]to[- ]value|leverage|debt|gearing|financing)\b/)) {
      unsupported.push("LTV / debt financing");
      q = q.replace(/(\d+(?:\.\d+)?)\s*(%|per ?cent|pc)?\s*(ltv|loan[- ]to[- ]value|leverage|debt|gearing)\b/g, " ");
      q = q.replace(/\b(ltv|loan[- ]to[- ]value|leverage|debt|gearing)\s*(of|at|above|below|under|over|<=?|>=?)?\s*(\d+(?:\.\d+)?)\s*(%|per ?cent|pc)?/g, " ");
    }
    if (has(q, /\birr\b/)) {
      unsupported.push("target IRR");
      q = q.replace(/(\d+(?:\.\d+)?)\s*(%|per ?cent|pc)?\s*irr\b/g, " ");
      q = q.replace(/\birr\s*(of|at|above|below|under|over)?\s*(\d+(?:\.\d+)?)\s*(%|per ?cent|pc)?/g, " ");
    }
  }

  const esgIntent = has(q, /\b(breeam|leed|epc ?a\+?|\bgreen(est)?\b|net[- ]zero|sustainab\w*|strongest esg|best esg|esg leaders?)\b/);

  const compare = has(q, /\b(compare|comparison|side[- ]by[- ]side|versus|vs\.?|benchmark)\b/);
  if (has(q, /\b(my )?(shortlist|shortlisted|saved|favou?rites?|watchlist)\b/)) {
    f.shortlistOnly = true;
    recognised = true;
  }

  const SIZE_RE = /(above|over|more than|at least|min(?:imum)?|below|under|less than|up to|max(?:imum)?|>|<)?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k|thousand)?\s*(sq\.? ?ft|sqft|square feet|sq\.? ?m|sqm|m2|m²|square met(?:re|er)s?)/g;
  q = q.replace(SIZE_RE, (_m, cmp: string | undefined, n: string, mag: string | undefined, unit: string) => {
    let v = parseFloat(n.replace(/,/g, "")) * (mag ? 1000 : 1);
    if (/ft|feet/.test(unit)) v = v / 10.7639;
    v = Math.round(v);
    if (cmp && /below|under|less|up to|max|</.test(cmp)) f.sizeMax = v;
    else f.sizeMin = v;
    recognised = true;
    return " ";
  });

  q = q.replace(
    /\b(?:max(?:imum)?|under|below|less than)\s+(?:of\s+)?(wault|unexpired (?:lease )?term|lease length)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(?:years?|yrs?)?/g,
    (_m, _k, n: string) => {
      f.waultMax = parseFloat(n);
      recognised = true;
      return " ";
    },
  );
  q = q.replace(
    /(wault|unexpired (?:lease )?term|lease length|income duration)\s*(?:of\s*)?(below|under|less than|lower than|up to|max(?:imum)?\s*(?:of)?|<=?)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)?/g,
    (_m, _k, _cmp, n: string) => {
      f.waultMax = parseFloat(n);
      recognised = true;
      return " ";
    },
  );
  q = q.replace(/(wault|unexpired (?:lease )?term|lease length|income duration)\s*(?:of\s*)?(?:above|over|more than|at least|>=?|min(?:imum)?\s*(?:of)?)?\s*(\d+(?:\.\d+)?)\s*(?:\+\s*)?(?:years?|yrs?)?/g, (_m, _k, n: string) => {
    f.waultMin = parseFloat(n);
    recognised = true;
    return " ";
  });
  q = q.replace(/(\d+(?:\.\d+)?)\s*\+?\s*(years?|yrs?)\s*(\+\s*)?(of\s*)?(wault|unexpired|income|lease)/g, (_m, n: string) => {
    f.waultMin = parseFloat(n);
    recognised = true;
    return " ";
  });

  const between = /between\s*(\d+(?:\.\d+)?)\s*%?\s*(?:and|-|to)\s*(\d+(?:\.\d+)?)\s*(%|per ?cent|pc)/;
  const bm = q.match(between);
  if (bm) {
    f.yieldMin = parseFloat(bm[1]);
    f.yieldMax = parseFloat(bm[2]);
    q = q.replace(between, " ");
    recognised = true;
  }
  q = q.replace(/(\d+(?:\.\d+)?)\s*(%|per ?cent\b|pc\b)/g, (m, n: string, _u, offset: number, whole: string) => {
    const before = whole.slice(Math.max(0, offset - 34), offset);
    const after = whole.slice(offset + m.length, offset + m.length + 26);
    if (/occup|let\b|vacan|ltv|loan|leverage|debt|gearing|irr/.test(before) || /^\s*(occup|let\b|vacan|ltv|loan|leverage|debt|gearing|irr)/.test(after)) {
      return " ";
    }
    const v = parseFloat(n);
    if (v > 25) {
      unsupported.push(`${v}% threshold`);
      return " ";
    }
    if (MAX_WORDS.test(before.trimEnd() + " ") || MAX_WORDS.test(before)) f.yieldMax = v;
    else f.yieldMin = v;
    recognised = true;
    return " ";
  });
  q = q.replace(
    /\b(?:yield(?:ing|s)?|niy|cap rate)\s*(?:of\s*)?(above|over|more than|greater than|at least|>=?|below|under|less than|lower than|<=?)?\s*(\d+(?:\.\d+)?)\b(?!\s*(?:%|per ?cent|pc|m\b|mn\b|mm\b|bn\b|b\b|k\b|million|billion|years?|yrs?|sq))/g,
    (m, cmp: string | undefined, n: string) => {
      const v = parseFloat(n);
      if (v <= 0 || v > 25) return m;
      if (cmp && /below|under|less|lower|</.test(cmp)) f.yieldMax = v;
      else f.yieldMin = v;
      recognised = true;
      return " ";
    },
  );

  const hits: MoneyHit[] = [];
  const MONEY_RE = new RegExp(`${CUR_TOKEN}?\\s*(\\d+(?:\\.\\d+)?)\\s*(bn|billion|b|mn|mm|million|mil|m|k|thousand)?\\b\\s*${CUR_TOKEN}?`, "g");
  let mm: RegExpExecArray | null;
  while ((mm = MONEY_RE.exec(q))) {
    const [whole, c1, num, mag, c2] = mm;
    if (!whole.trim()) {
      MONEY_RE.lastIndex++;
      continue;
    }
    const cur = currencyOf(c1) ?? currencyOf(c2);
    const m = magnitude(mag);
    if (!cur && !m) continue;
    hits.push({ value: parseFloat(num) * (m ?? 1e6), currency: cur, start: mm.index, end: mm.index + whole.length, hadMagnitude: !!m });
  }

  const rangeRe = new RegExp(`(between|from)?\\s*${CUR_TOKEN}?\\s*(\\d+(?:\\.\\d+)?)\\s*(bn|billion|b|mn|mm|million|m)?\\s*(?:-|to|and)\\s*${CUR_TOKEN}?\\s*(\\d+(?:\\.\\d+)?)\\s*(bn|billion|b|mn|mm|million|m)\\b\\s*${CUR_TOKEN}?`);
  const rm = q.match(rangeRe);
  let priceHandled = false;
  if (rm) {
    const cur = currencyOf(rm[2]) ?? currencyOf(rm[5]) ?? currencyOf(rm[8]);
    const m2 = magnitude(rm[7])!;
    const m1 = magnitude(rm[4]) ?? m2;
    const before = q.slice(0, rm.index ?? 0);
    const isIncome = /(income|noi|rent(al)?)\s*(of\s*)?$/.test(before.trimEnd().slice(-24));
    if (!isIncome) {
      f.priceMin = parseFloat(rm[3]) * m1;
      f.priceMax = parseFloat(rm[6]) * m2;
      f.priceCurrency = cur ?? f.priceCurrency;
      priceHandled = true;
      recognised = true;
    }
  }
  if (!priceHandled) {
    for (const h of hits) {
      const before = q.slice(Math.max(0, h.start - 40), h.start);
      // ignore "income-producing" so it doesn't set an income floor
      const isIncome = /(income(?!-producing|-yielding)|noi|rent(al)?|earning)[^.]{0,20}$/.test(before);
      const cur = h.currency;
      if (isIncome) {
        f.incomeMin = h.value;
        if (cur) f.priceCurrency = cur;
        recognised = true;
        continue;
      }
      if (MAX_WORDS.test(before)) f.priceMax = h.value;
      else if (MIN_WORDS.test(before)) f.priceMin = h.value;
      else f.priceMax = h.value;
      if (cur) f.priceCurrency = cur;
      recognised = true;
    }
  }

  const mentionedRegions: RegionId[] = [];
  const excludedRegions: RegionId[] = [];
  for (const [re, ids] of REGION_RULES) {
    const g = new RegExp(re.source, "g");
    let m: RegExpExecArray | null;
    while ((m = g.exec(q))) {
      const before = q.slice(Math.max(0, m.index - 18), m.index);
      const negated = /(outside( of)?( the)?|excluding( the)?|except( the)?|ex[- ]|not in( the)?|beyond( the)?|other than( the)?)\s*$/.test(before);
      ids.forEach((id) => {
        const target = negated ? excludedRegions : mentionedRegions;
        if (!target.includes(id)) target.push(id);
      });
      recognised = true;
    }
  }
  const letters = original.replace(/[^a-zA-Z]/g, "");
  const isAllCaps = letters.length >= 6 && letters === letters.toUpperCase();
  const pronounUS = /\b(show|give|tell|find|for|to|with|help|send|let)\s+us\b/i.test(original);
  const geoUS =
    /\b(in|across|from|outside|ex[- ])\s+(the\s+)?us\b/i.test(original) ||
    /\bus\s+(offices?|logistics|hotels?|retail|assets?|properties|deals|data ?cent(re|er)s?|mixed[- ]use|industrial|market)\b/i.test(original);
  if (((!isAllCaps && /\bUS\b/.test(original)) || geoUS) && !pronounUS && !mentionedRegions.includes("usa")) {
    mentionedRegions.push("usa");
    recognised = true;
  }
  if (mentionedRegions.length) {
    f.regions = refine && has(q, /\b(also|add|plus|and)\b/)
      ? [...new Set([...f.regions, ...mentionedRegions])]
      : mentionedRegions;
    if (!has(q, /\b(also|add)\b/)) {
      f.countries = [];
      f.cities = [];
    }
  }
  if (excludedRegions.length) {
    const ALL: RegionId[] = ["asia", "australia", "europe", "uk", "usa", "africa", "middle-east", "rest-of-world"];
    const base = f.regions.length ? f.regions : ALL;
    f.regions = base.filter((r) => !excludedRegions.includes(r));
  }

  const countries = [...new Set(properties.map((p) => p.country))];
  const cities = [...new Set(properties.map((p) => p.city))];
  const exclRe = /(outside( of)?( the)?|excluding( the)?|except( the)?|ex[- ]|not in( the)?|beyond( the)?|other than( the)?)\s*$/;
  for (const c of countries) {
    if (["United Kingdom", "United States"].includes(c)) continue;
    const cm = q.match(new RegExp(`\\b${norm(c)}\\b`));
    if (cm && cm.index != null) {
      const before = q.slice(Math.max(0, cm.index - 22), cm.index);
      if (exclRe.test(before)) {
        f.excludeCountries = [...new Set([...(f.excludeCountries ?? []), c])];
      } else if (!f.countries.includes(c)) {
        f.countries.push(c);
      }
      recognised = true;
    }
  }
  for (const c of cities) {
    const cm = q.match(new RegExp(`\\b${norm(c)}\\b`));
    if (cm && cm.index != null && !f.countries.some((k) => norm(k) === norm(c))) {
      const before = q.slice(Math.max(0, cm.index - 22), cm.index);
      if (exclRe.test(before)) {
        f.excludeCities = [...new Set([...(f.excludeCities ?? []), c])];
      } else if (!f.cities.includes(c)) {
        f.cities.push(c);
      }
      recognised = true;
    }
  }
  if (f.cities.length || f.countries.length) {
    const implied = new Set(properties.filter((p) => f.cities.includes(p.city) || f.countries.includes(p.country)).map((p) => p.region));
    f.regions = f.regions.filter((r) => !implied.has(r) || f.regions.length > implied.size);
  }

  const mentionedSectors: Sector[] = [];
  const mentionedClasses: AssetClassId[] = [];
  const excludedClasses: AssetClassId[] = [];
  for (const [re, s] of SECTOR_RULES) {
    const m = q.match(re);
    if (m && m.index != null) {
      const before = q.slice(Math.max(0, m.index - 20), m.index);
      if (!/(other than|excluding|except|not|no)\s+$/.test(before)) {
        mentionedSectors.push(s);
        recognised = true;
      }
    }
  }
  for (const [re, c] of CLASS_RULES) {
    const m = q.match(re);
    if (m && m.index != null) {
      const before = q.slice(Math.max(0, m.index - 20), m.index);
      if (/(other than|excluding|except|not|no)\s+$/.test(before)) {
        if (!excludedClasses.includes(c)) excludedClasses.push(c);
        recognised = true;
      } else if (!mentionedClasses.includes(c)) {
        mentionedClasses.push(c);
        recognised = true;
      }
    }
  }
  if (mentionedSectors.length || mentionedClasses.length) {
    f.sectors = refine && has(q, /\b(also|add|plus)\b/) ? [...new Set([...f.sectors, ...mentionedSectors])] : mentionedSectors;
    f.classes = refine && has(q, /\b(also|add|plus)\b/) ? [...new Set([...f.classes, ...mentionedClasses])] : mentionedClasses;
  } else if (excludedClasses.length) {
    const ALL_CLASSES: AssetClassId[] = ["industrial", "retail", "offices", "hotels", "mixed-use", "other"];
    f.classes = ALL_CLASSES.filter((c) => !excludedClasses.includes(c));
    f.sectors = [];
  }
  if (f.classes.includes("hotels")) f.sectors = f.sectors.filter((s) => s !== "Resort");

  if (has(q, /\b(remove|drop|clear|lift|no)\s+(the\s+)?price\s+(ceiling|cap|limit|max(imum)?)\b/)) {
    f.priceMax = null;
    recognised = true;
  }
  if (has(q, /\b(remove|drop|clear|lift|no)\s+(the\s+)?price\s+(floor|min(imum)?)\b/)) {
    f.priceMin = null;
    recognised = true;
  }
  if (has(q, /\b(remove|drop|clear|lift|no)\s+(the\s+)?yield\s+(floor|min(imum)?|target|threshold)\b/)) {
    f.yieldMin = null;
    recognised = true;
  }

  if (has(q, /\b(include|including|allow|with)\s+(any\s+|all\s+)?(long\s+)?(leaseholds?|freeholds?|both tenures?)\b/)) {
    f.tenure = null;
    recognised = true;
  } else if (
    has(q, /\b(exclud\w*|excluding|ex\.?|no|not|without|except|avoid(ing)?|other than|non[- ])\s*(any\s+|all\s+)?(long\s+)?leaseholds?\b/) ||
    has(q, /\bfreehold (only|assets only)\b/)
  ) {
    f.tenure = "Freehold";
    recognised = true;
  } else if (has(q, /\b(exclud\w*|excluding|ex\.?|no|not|without|except|non[- ])\s*(any\s+)?freeholds?\b/)) {
    f.tenure = "Leasehold";
    recognised = true;
  } else if (has(q, /\bfreeholds?\b/)) {
    f.tenure = "Freehold";
    recognised = true;
  } else if (has(q, /\bleaseholds?\b/)) {
    f.tenure = "Leasehold";
    recognised = true;
  }

  const floodMatch = q.match(/\b(low|medium|high)\s+flood(\s+risk|\s+band)?\b/);
  if (floodMatch) {
    const b = floodMatch[1];
    f.floodBand = b === "low" ? "Low" : b === "medium" ? "Medium" : "High";
    recognised = true;
  }
  if (has(q, /\b(crrem[- ]aligned|no stranding|non[- ]stranding|aligned to 2050)\b/)) {
    f.crremAlignedOnly = true;
    recognised = true;
  }

  if (has(q, /\b(income[- ]producing|income[- ]yielding|stabili[sz]ed|standing (let )?investments?|let investments?|core income)\b/)) {
    f.incomeProducing = true;
    recognised = true;
  }

  const sortRules: [RegExp, SortKey][] = [
    [/\b(highest|best|top|strongest)[- ]?(yield(ing)?|niy|returns?)\b|\bby yield\b|\byield(ing)? (the )?most\b/, "yield-desc"],
    [/\b(cheapest|lowest[- ]priced?|least expensive|smallest lots?|lowest price)\b/, "price-asc"],
    [/\b(most expensive|largest lots?|biggest tickets?|highest[- ]priced?|trophy)\b/, "price-desc"],
    [/\b(largest|biggest)\b(?! lots?| tickets?)|\bby size\b/, "size-desc"],
    [/\b(highest|most|largest) (net )?income\b/, "income-desc"],
    [/\b(longest (wault|lease|income)|most secure income|by wault)\b/, "wault-desc"],
  ];
  for (const [re, s] of sortRules) {
    if (re.test(q)) {
      f.sort = s;
      recognised = true;
      break;
    }
  }

  const nm = q.match(/\b(?:top|the|best|show me|give me|list)?\s*(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:highest|best|top|largest|biggest|cheapest|lowest|most|strongest|leading|prime)?[- ]?(?:yielding|yield|priced|income)?\s*(?:[a-z]+\s){0,3}?(?:assets?|properties|opportunities|deals|offices?|hotels?|warehouses?|investments?|logistics|options|buildings)/);
  if (nm) {
    const n = NUM_WORDS[nm[1]] ?? parseInt(nm[1], 10);
    if (n > 0 && n <= 20) {
      f.limit = n;
      recognised = true;
    }
  } else {
    const tm = q.match(/\btop\s*(\d{1,2}|two|three|four|five)\b/);
    if (tm) {
      f.limit = NUM_WORDS[tm[1]] ?? parseInt(tm[1], 10);
      recognised = true;
    }
  }
  if (compare) {
    recognised = true;
    if (f.limit == null) f.limit = 3;
    if (f.sort === "curated") f.sort = "yield-desc";
  }

  if ((f.priceMin != null || f.priceMax != null || f.incomeMin != null) && !/[£€$]|\b(aed|usd|gbp|eur|sgd|aud|chf|dirhams?|euros?|pounds?|dollars?|francs?|sterling)\b/.test(norm(raw))) {
    const cityMatch = f.cities.length === 1 ? properties.find((p) => p.city === f.cities[0]) : undefined;
    const countryMatch = !cityMatch && f.countries.length === 1 ? properties.find((p) => p.country === f.countries[0]) : undefined;
    const rc = f.regions.length === 1 ? REGION_CURRENCY[f.regions[0]] : undefined;
    f.priceCurrency = cityMatch?.currency ?? countryMatch?.currency ?? rc ?? "GBP";
    notes.push(`Amounts read in ${f.priceCurrency}`);
  }

  const lookup = findLookup(norm(raw), properties);
  const namedCompare = compare ? findNamedCompare(norm(raw), properties) : [];

  if (esgIntent && !lookup) {
    return {
      filters: f,
      compare,
      recognised: true,
      notes,
      lookup: null,
      namedCompare: [],
      intent: "esg",
      unsupported,
      isRefinement: refine,
    };
  }

  return {
    filters: f,
    compare,
    recognised: recognised || unsupported.length > 0 || namedCompare.length >= 2,
    notes,
    lookup,
    namedCompare,
    intent: "screen",
    unsupported,
    isRefinement: refine,
  };
}

const STOP = new Set(["the", "house", "hotel", "park", "logistics", "centre", "campus", "tower", "building", "estate", "hub", "offices", "office", "distribution", "data", "resort", "grand", "quarter", "street", "new", "two", "no.", "3", "c", "—", "-", "flagship", "science", "life", "sciences", "digital", "edge", "gardens", "garden", "senior", "living", "sanctuary", "north", "east", "west", "place", "court", "yard", "port", "bay", "harbour", "river", "fulfilment", "bonded", "modernist", "pavilion", "courtyard"]);

function nameTokens(p: Property) {
  return norm(p.name)
    .split(/[\s,\-—.]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
}

const METRIC_RULES: [RegExp, Metric][] = [
  [/\b(yield|niy|return)\b/, "yield"],
  [/\b(price|cost|asking|valuation|worth)\b/, "price"],
  [/\b(income|noi|rent)\b/, "income"],
  [/\b(wault|lease length|unexpired|term certain)\b/, "wault"],
  [/\b(occupancy|occupied|vacancy|let)\b/, "occupancy"],
  [/\b(tenure|freehold|leasehold)\b/, "tenure"],
  [/\b(size|area|gla|nla|sq ?ft|m2|how big)\b/, "size"],
  [/\b(esg|breeam|leed|epc|green|carbon|sustainab\w*)\b/, "esg"],
  [/\b(tenants?|occupiers?|covenant)\b/, "tenants"],
  [/\b(built|age|year|completed)\b/, "built"],
];

function findLookup(q: string, properties: Property[]) {
  if (/\b(show|list|find|all|compare|which|any)\b/.test(q)) return null;
  let best: { p: Property; score: number } | null = null;
  for (const p of properties) {
    const toks = nameTokens(p);
    const score = toks.filter((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(q)).length;
    if (score > 0 && (!best || score > best.score)) best = { p, score };
  }
  if (!best) return null;
  const metric = METRIC_RULES.find(([re]) => re.test(q))?.[1] ?? null;
  return { property: best.p, metric };
}

function findNamedCompare(q: string, properties: Property[]): Property[] {
  const scored: { p: Property; score: number; pos: number }[] = [];
  for (const p of properties) {
    const toks = nameTokens(p);
    let score = 0;
    let firstPos = Infinity;
    for (const t of toks) {
      const m = q.match(new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
      if (m && m.index != null) {
        score++;
        if (m.index < firstPos) firstPos = m.index;
      }
    }
    if (score > 0) scored.push({ p, score, pos: firstPos });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.pos - b.pos)
    .slice(0, 3)
    .sort((a, b) => a.pos - b.pos)
    .map((x) => x.p);
}
