export type RegionId = "asia" | "australia" | "europe" | "uk" | "usa" | "africa" | "middle-east" | "rest-of-world";

export type AssetClassId = "industrial" | "retail" | "offices" | "hotels" | "mixed-use" | "other";

export type Sector =
  | "Logistics"
  | "Data Centre"
  | "Luxury Flagship"
  | "Retail Park"
  | "Office"
  | "Hotel"
  | "Resort"
  | "Mixed Use"
  | "Life Sciences"
  | "Education"
  | "Senior Living";

export type Currency = "GBP" | "EUR" | "AED" | "USD" | "SGD" | "AUD" | "CHF";

export type Tenure = "Freehold" | "Leasehold";

export type FloodBand = "Low" | "Medium" | "High";

export interface ClimateProfile {
  floodBand: FloodBand;
  heatStressDays2050: number;
  epcNow: string;
  epcPath: string;
  crremStrandingYear: number | null;
  physicalRiskScore: number;
}

export interface Partner {
  id: string;
  name: string;
  title: string;
  office: string;
  covers: RegionId[];
  initials: string;
}

export interface RentRollLine {
  tenant: string;
  areaSqm: number;
  rent: number;
  expiry: string;
}

export interface ConfidentialPack {
  passingRent: number;
  erv: number;
  covenant: string;
  rentRoll: RentRollLine[];
  commentary: string;
}

export interface Property {
  id: string;
  name: string;
  descriptor: string;
  sector: Sector;
  assetClass: AssetClassId;
  region: RegionId;
  country: string;
  city: string;
  district: string;
  lat: number;
  lng: number;
  tenure: Tenure;
  tenureDetail: string;
  currency: Currency;
  askingPrice: number;
  niy: number;
  netIncome: number;
  areaSqm: number;
  areaBasis: "GLA" | "NLA";
  waultYears: number;
  occupancy: number;
  incomeProducing: boolean;
  esg: { rating: string; epc: string; note: string };
  climate: ClimateProfile;
  yearBuilt: string;
  floors?: number;
  tenantsCount: number;
  image: string;
  gallery: string[];
  description: string;
  summary: string;
  highlights: string[];
  confidential: ConfidentialPack;
  partnerId: string;
  restricted: boolean;
  archived?: boolean;
  publishedLive?: boolean;
  imFileName?: string;
  imFileDataUrl?: string;
  addedAt: string;
  status: "Available" | "Off-market" | "Under offer";
}

export type SortKey = "curated" | "yield-desc" | "price-asc" | "price-desc" | "size-desc" | "income-desc" | "wault-desc";

export type ViewMode = "plates" | "ledger" | "atlas";

export interface FilterState {
  regions: RegionId[];
  classes: AssetClassId[];
  sectors: Sector[];
  countries: string[];
  cities: string[];
  excludeCountries?: string[];
  excludeCities?: string[];
  priceMin: number | null;
  priceMax: number | null;
  priceCurrency: Currency;
  yieldMin: number | null;
  yieldMax: number | null;
  tenure: Tenure | null;
  incomeMin: number | null;
  sizeMin: number | null;
  sizeMax: number | null;
  waultMin: number | null;
  waultMax: number | null;
  floodBand: FloodBand | null;
  crremAlignedOnly: boolean;
  incomeProducing: boolean;
  shortlistOnly: boolean;
  text: string;
  sort: SortKey;
  limit: number | null;
}

export type ActivityKind = "login" | "view" | "shortlist" | "unshortlist" | "im" | "nda" | "enquiry" | "search" | "compare" | "admin" | "ic" | "share";

export interface ActivityEntry {
  id: string;
  kind: ActivityKind;
  label: string;
  propertyId?: string;
  at: string;
}

export interface Enquiry {
  id: string;
  propertyId: string;
  partnerId: string;
  topic: string;
  message: string;
  at: string;
  reference: string;
}
