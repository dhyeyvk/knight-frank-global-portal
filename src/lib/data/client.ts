import type { AssetClassId, Currency, RegionId } from "../types";

export const DEMO_CREDENTIALS = {
  email: "investor@meridian-sovereign.partners",
  accessKey: "Meridian-2026",
};

export const CLIENT = {
  name: "Meridian Sovereign Partners",
  short: "Meridian",
  monogram: "MS",
  descriptor: "Sovereign real-assets mandate | Abu Dhabi / London",
  aum: "US$38bn real assets",
  team: [
    { name: "Amira Saleh", role: "Head of Real Assets" },
    { name: "Jonathan Pryce", role: "Director, Europe & UK" },
    { name: "Kenji Morita", role: "Associate, Asia-Pacific" },
  ],
  relationshipManagerId: "p-uk",
  mandate: {
    regions: ["uk", "europe", "middle-east"] as RegionId[],
    classes: ["industrial", "offices", "hotels"] as AssetClassId[],
    lotMinGBP: 50_000_000,
    lotMaxGBP: 250_000_000,
    targetNiy: 5.75,
    strategies: ["Core-plus", "Income with reversion", "Logistics & digital infrastructure"],
    esg: "BREEAM Excellent / equivalent or credible pathway",
    tenure: "Freehold preferred; long leasehold (125+ yrs) acceptable",
  },
};

export interface Holding {
  name: string;
  city: string;
  country: string;
  region: RegionId;
  sector: string;
  currency: Currency;
  acquired: string;
  acquisitionPrice: number;
  valuation: number;
  income: number;
  leaseExpiry: number;
  lat: number;
  lng: number;
}

export const PORTFOLIO: Holding[] = [
  { name: "One Riverside Place", city: "London", country: "United Kingdom", region: "uk", sector: "Offices", currency: "GBP", acquired: "2019", acquisitionPrice: 212_000_000, valuation: 198_500_000, income: 10_900_000, leaseExpiry: 2031, lat: 51.505, lng: -0.02 },
  { name: "Süderelbe Logistics Centre", city: "Hamburg", country: "Germany", region: "europe", sector: "Logistics", currency: "EUR", acquired: "2021", acquisitionPrice: 96_000_000, valuation: 104_200_000, income: 5_400_000, leaseExpiry: 2033, lat: 53.48, lng: 9.95 },
  { name: "Design District Pavilions", city: "Dubai", country: "United Arab Emirates", region: "middle-east", sector: "Offices", currency: "AED", acquired: "2020", acquisitionPrice: 380_000_000, valuation: 455_000_000, income: 30_100_000, leaseExpiry: 2029, lat: 25.186, lng: 55.297 },
  { name: "Zuidas Canal Hotel", city: "Amsterdam", country: "Netherlands", region: "europe", sector: "Hotels", currency: "EUR", acquired: "2018", acquisitionPrice: 140_000_000, valuation: 151_000_000, income: 7_600_000, leaseExpiry: 2041, lat: 52.338, lng: 4.873 },
  { name: "Eastern Creek Logistics", city: "Sydney", country: "Australia", region: "australia", sector: "Logistics", currency: "AUD", acquired: "2022", acquisitionPrice: 120_000_000, valuation: 128_400_000, income: 6_700_000, leaseExpiry: 2032, lat: -33.8, lng: 150.85 },
];
