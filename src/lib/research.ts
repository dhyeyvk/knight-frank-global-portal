import type { AssetClassId, RegionId } from "./types";

export interface ResearchNote {
  headline: string;
  verifiedContext: string;
  url: string;
}

const REGION_COMMENTARY: Record<RegionId, string> = {
  uk: "Illustrative market view: overseas institutional buyers remain selective on prime London offices and well-let national logistics corridors.",
  europe: "Illustrative market view: continental logistics gateways and supply-constrained European hospitality continue to attract core-plus capital.",
  "middle-east": "Illustrative market view: Dubai and Abu Dhabi hospitality and bonded logistics hubs remain active targets for regional and sovereign mandates.",
  asia: "Illustrative market view: Singapore and Tokyo draw defensive institutional capital focused on prime workspaces and powered digital infrastructure.",
  usa: "Illustrative market view: US gateway Class-A workplaces and coastal logistics parks show a widening spread between prime ESG stock and older assets.",
  australia: "Illustrative market view: Sydney and Melbourne industrial and mixed-use stock remain supported by urban logistics demand and freehold depth.",
  africa: "Illustrative market view: regional headquarters and digital infrastructure in Johannesburg and Nairobi offer higher income yields for long-term buyers.",
  "rest-of-world": "Illustrative market view: cross-border logistics corridors and prime gateway offices provide yield-accretive geographic diversification.",
};

const ACTIVE_CAPITAL_VERIFIED: Record<AssetClassId, string> = {
  offices: "Knight Frank Active Capital 2026 projects $144bn of planned global cross-border investment, with offices identified as the most-targeted sector.",
  industrial: "Knight Frank Active Capital 2026 projects $144bn of planned global cross-border investment, alongside sustained institutional demand for logistics and digital infrastructure.",
  hotels: "Knight Frank Active Capital 2026 projects $144bn of planned global cross-border investment across commercial sectors including gateway hospitality.",
  retail: "Knight Frank Active Capital 2026 projects $144bn of planned global cross-border investment as selective private capital revisits prime retail.",
  "mixed-use": "Knight Frank Active Capital 2026 projects $144bn of planned global cross-border investment across prime urban commercial and mixed-use formats.",
  other: "Knight Frank Active Capital 2026 projects $144bn of planned global cross-border investment, with specialist beds and living sectors drawing institutional allocations.",
};

export function researchForAsset(region: RegionId, assetClass: AssetClassId): ResearchNote {
  return {
    headline: REGION_COMMENTARY[region],
    verifiedContext: ACTIVE_CAPITAL_VERIFIED[assetClass],
    url: "https://www.knightfrank.com/research",
  };
}
