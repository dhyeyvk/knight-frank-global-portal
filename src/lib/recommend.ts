import type { AssetClassId, Property, RegionId } from "./types";
import { CLIENT, PORTFOLIO } from "./data/client";
import { convert } from "./fx";
import { CLASS_SHORT, REGION_LABEL } from "./data/taxonomy";

export interface MandatePrefs {
  regions?: RegionId[];
  countries?: string[];
  classes?: AssetClassId[];
  strategies?: string[];
  targetNiy?: number;
  lotMinGBP?: number;
  lotMaxGBP?: number;
}

export function mandateScore(p: Property, prefs?: MandatePrefs): number {
  const m = CLIENT.mandate;
  const regions = prefs?.regions?.length ? prefs.regions : m.regions;
  const countries = prefs?.countries ?? [];
  const classes = prefs?.classes?.length ? prefs.classes : m.classes;
  const strategies = prefs?.strategies?.length ? prefs.strategies : m.strategies;
  const targetNiy = prefs?.targetNiy ?? m.targetNiy;
  const lotMin = prefs?.lotMinGBP ?? m.lotMinGBP;
  const lotMax = prefs?.lotMaxGBP ?? m.lotMaxGBP;

  let s = 0;
  if (regions.includes(p.region)) s += 26;
  if (countries.length && countries.includes(p.country)) s += 10;
  if (classes.includes(p.assetClass)) s += 24;
  const lot = convert(p.askingPrice, p.currency, "GBP");
  if (lot >= lotMin && lot <= lotMax) s += 18;
  else if (lot >= lotMin * 0.7 && lot <= lotMax * 1.3) s += 7;
  if (p.niy >= targetNiy) s += 15 + Math.min(5, (p.niy - targetNiy) * 4);
  if (strategies.some((st) => /logistics|digital/i.test(st)) && p.assetClass === "industrial") s += 5;
  if (strategies.some((st) => /reversion/i.test(st)) && (/reversion/i.test(p.summary) || p.highlights.some((h) => /reversion/i.test(h)))) s += 4;
  if (strategies.some((st) => /core-plus|value/i.test(st)) && p.niy >= targetNiy) s += 3;
  if (strategies.some((st) => /core income/i.test(st)) && p.incomeProducing && p.waultYears >= 8) s += 4;
  if (p.tenure === "Freehold") s += 5;
  if (/Outstanding|Excellent|Platinum|Gold|6★|Minergie|Advanced/.test(p.esg.rating)) s += 5;
  return Math.round(Math.min(100, s));
}

export interface Signals {
  shortlist: string[];
  recent: string[];
  searches: string[];
  ims?: string[];
  prefs?: MandatePrefs;
}

export interface Recommendation {
  property: Property;
  score: number;
  reasons: string[];
}

export function recommend(all: Property[], sig: Signals, n = 4): Recommendation[] {
  const imIds = sig.ims ?? [];
  const liked = all.filter((p) => sig.shortlist.includes(p.id) || imIds.includes(p.id) || sig.recent.slice(0, 4).includes(p.id));
  const likedClasses = new Set(liked.map((p) => p.assetClass));
  const likedRegions = new Set(liked.map((p) => p.region));
  const searchText = sig.searches.join(" ").toLowerCase();

  const regions = sig.prefs?.regions?.length ? sig.prefs.regions : CLIENT.mandate.regions;
  const countries = sig.prefs?.countries ?? [];
  const classes = sig.prefs?.classes?.length ? sig.prefs.classes : CLIENT.mandate.classes;
  const targetNiy = sig.prefs?.targetNiy ?? CLIENT.mandate.targetNiy;

  const normSector = (s: string) => s.toLowerCase().trim().replace(/ies$/, "y").replace(/s$/, "");
  const portfolioRegions = new Set(PORTFOLIO.map((h) => h.region));
  const portfolioSectors = new Set(PORTFOLIO.map((h) => normSector(h.sector)));

  return all
    .filter((p) => !sig.shortlist.includes(p.id))
    .map((p) => {
      const reasons: string[] = [];
      let score = mandateScore(p, sig.prefs);

      if (countries.includes(p.country)) {
        reasons.push(`Preferred country (${p.country})`);
      } else if (regions.includes(p.region) && classes.includes(p.assetClass)) {
        reasons.push(`${REGION_LABEL[p.region]} ${CLASS_SHORT[p.assetClass].toLowerCase()}`);
      }

      if (p.niy >= targetNiy) reasons.push(`NIY ${p.niy.toFixed(2)}% vs ${targetNiy.toFixed(2)}% target`);

      if (likedClasses.has(p.assetClass) && likedRegions.has(p.region)) {
        score += 12;
        reasons.push("Aligned with shortlisted or IM-downloaded assets");
      }

      if (
        searchText &&
        (searchText.includes(p.sector.toLowerCase()) ||
          searchText.includes(p.city.toLowerCase()) ||
          searchText.includes(p.country.toLowerCase()) ||
          searchText.includes(REGION_LABEL[p.region].toLowerCase()) ||
          searchText.includes(CLASS_SHORT[p.assetClass].toLowerCase()))
      ) {
        score += 8;
        reasons.push("Matches recent search");
      }

      if (regions.includes(p.region) && !portfolioSectors.has(normSector(p.sector))) {
        score += 5;
        reasons.push("Diversifies existing Meridian holdings");
      } else if (portfolioRegions.has(p.region) && p.niy >= targetNiy + 0.4) {
        score += 4;
        reasons.push("Accretive to existing portfolio yield");
      }

      if (sig.recent.includes(p.id)) score -= 6;
      return { property: p, score, reasons: reasons.slice(0, 2) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}
