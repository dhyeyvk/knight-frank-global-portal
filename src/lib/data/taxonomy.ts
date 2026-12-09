import type { AssetClassId, Partner, RegionId, Sector } from "../types";

export interface RegionDef {
  id: RegionId;
  label: string;
  code: string;
  lat: number;
  lng: number;
  blurb: string;
  plate: string;
}

export const REGIONS: RegionDef[] = [
  { id: "asia", label: "Asia", code: "AS", lat: 12, lng: 104, blurb: "Singapore core, digital infrastructure", plate: "/images/mix-singapore.jpg" },
  { id: "australia", label: "Australia", code: "AU", lat: -30, lng: 148, blurb: "Harbourfront and logistics depth", plate: "/images/mix-sydney.jpg" },
  { id: "europe", label: "Europe", code: "EU", lat: 49, lng: 9, blurb: "Logistics corridors, palazzo hotels", plate: "/images/htl-milan.jpg" },
  { id: "uk", label: "UK", code: "UK", lat: 53.5, lng: -2.5, blurb: "Prime offices, Bond Street, Oxford", plate: "/images/off-mayfair.jpg" },
  { id: "usa", label: "USA", code: "US", lat: 38, lng: -97, blurb: "Park Avenue, sunbelt living, big-box", plate: "/images/off-newyork.jpg" },
  { id: "africa", label: "Africa", code: "AF", lat: -10, lng: 30, blurb: "High-yield edge data and offices", plate: "/images/dc-johannesburg.jpg" },
  { id: "middle-east", label: "Middle East", code: "ME", lat: 24.5, lng: 54.5, blurb: "Bonded logistics, travertine resorts", plate: "/images/htl-saadiyat.jpg" },
  { id: "rest-of-world", label: "Rest of the World", code: "RW", lat: 5, lng: -75, blurb: "Latin American offices and nearshoring", plate: "/images/log-monterrey.jpg" },
];

export interface AssetClassDef {
  id: AssetClassId | "all";
  label: string;
  short: string;
  note: string;
  plate: string;
}

export const ASSET_CLASSES: AssetClassDef[] = [
  { id: "all", label: "All Assets", short: "All Assets", note: "The complete global book", plate: "/images/hero-hq.jpg" },
  { id: "industrial", label: "Industrial, Logistics & Data Centres", short: "Industrial & Logistics", note: "Big-box, bonded, hyperscale", plate: "/images/log-duisburg.jpg" },
  { id: "retail", label: "Retail — Units, Malls & Retail Parks", short: "Retail", note: "Flagships to retail parks", plate: "/images/ret-bondst.jpg" },
  { id: "offices", label: "Offices", short: "Offices", note: "Grade-A, freehold HQs", plate: "/images/off-edinburgh.jpg" },
  { id: "hotels", label: "Hotels", short: "Hotels", note: "Palazzo, resort, heritage", plate: "/images/htl-saadiyat.jpg" },
  { id: "mixed-use", label: "Mixed Use", short: "Mixed Use", note: "Waterfront pavilions", plate: "/images/mix-singapore.jpg" },
  { id: "other", label: "Other / Miscellaneous — including care homes, education and specialist assets", short: "Other / Misc.", note: "Care homes, education & specialist assets", plate: "/images/oth-zurich.jpg" },
];

export const CLASS_LABEL: Record<AssetClassId, string> = {
  industrial: "Industrial, Logistics & Data Centres",
  retail: "Retail — Units, Malls & Retail Parks",
  offices: "Offices",
  hotels: "Hotels",
  "mixed-use": "Mixed Use",
  other: "Other / Miscellaneous — including care homes, education and specialist assets",
};

export const CLASS_SHORT: Record<AssetClassId, string> = {
  industrial: "Industrial & Logistics",
  retail: "Retail",
  offices: "Offices",
  hotels: "Hotels",
  "mixed-use": "Mixed Use",
  other: "Specialist",
};

export const REGION_LABEL: Record<RegionId, string> = Object.fromEntries(REGIONS.map((r) => [r.id, r.label])) as Record<RegionId, string>;

export const SECTORS_BY_CLASS: Record<AssetClassId, Sector[]> = {
  industrial: ["Logistics", "Data Centre"],
  retail: ["Luxury Flagship", "Retail Park"],
  offices: ["Office"],
  hotels: ["Hotel", "Resort"],
  "mixed-use": ["Mixed Use"],
  other: ["Life Sciences", "Education", "Senior Living"],
};

export const PARTNERS: Partner[] = [
  { id: "p-uk", name: "Eleanor Whitcombe", title: "Partner, UK Capital Markets", office: "London", covers: ["uk"], initials: "EW" },
  { id: "p-eu", name: "Matthias Kessler", title: "Partner, European Logistics & Industrial", office: "Frankfurt", covers: ["europe"], initials: "MK" },
  { id: "p-eu-htl", name: "Camille Laurent", title: "Partner, European Hotels & Hospitality", office: "Paris & Vienna", covers: ["europe"], initials: "CL" },
  { id: "p-me", name: "Layla Haddad", title: "Partner, Middle East Capital Markets", office: "Dubai", covers: ["middle-east"], initials: "LH" },
  { id: "p-us", name: "Daniel Okafor", title: "Partner, US Cross-Border Capital", office: "New York", covers: ["usa"], initials: "DO" },
  { id: "p-as", name: "Wei Ling Tan", title: "Partner, Asia-Pacific Capital Markets", office: "Singapore", covers: ["asia"], initials: "WT" },
  { id: "p-au", name: "Hamish Calder", title: "Partner, Australian Investment", office: "Sydney", covers: ["australia"], initials: "HC" },
  { id: "p-af", name: "Thandiwe Mokoena", title: "Partner, Africa Investment", office: "Johannesburg", covers: ["africa"], initials: "TM" },
  { id: "p-rw", name: "Rafael Montenegro", title: "Partner, International Capital — Americas", office: "São Paulo", covers: ["rest-of-world"], initials: "RM" },
];

export const partnerById = (id: string) => PARTNERS.find((p) => p.id === id) ?? PARTNERS[0];
export const partnerForRegion = (r: RegionId) => PARTNERS.find((p) => p.covers.includes(r)) ?? PARTNERS[0];
export const partnerForAsset = (r: RegionId, c: AssetClassId) => {
  if (r === "europe" && c === "hotels") return partnerById("p-eu-htl");
  return partnerForRegion(r);
};
