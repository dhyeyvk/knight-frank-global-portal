import type { Property } from "./types";

const SQFT = 10.7639;

export const pct = (n: number, d = 2) => `${n.toFixed(d)}%`;

export const nf = (n: number) => Math.round(n).toLocaleString("en-GB");

export const usesSqft = (p: Pick<Property, "region">) => p.region === "uk" || p.region === "usa";

export function area(p: Pick<Property, "region" | "areaSqm">, opts: { both?: boolean; short?: boolean } = {}) {
  const sqft = p.areaSqm * SQFT;
  const primary = usesSqft(p) ? `${opts.short ? compactNum(sqft) : nf(sqft)} sq ft` : `${opts.short ? compactNum(p.areaSqm) : nf(p.areaSqm)} m²`;
  if (!opts.both) return primary;
  const secondary = usesSqft(p) ? `${nf(p.areaSqm)} m²` : `${nf(sqft)} sq ft`;
  return `${primary} | ${secondary}`;
}

export const compactNum = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}m` : n >= 1e4 ? `${(n / 1e3).toFixed(0)}k` : nf(n));

export const years = (n: number) => `${n.toFixed(1)} yrs`;

export const coords = (lat: number, lng: number) =>
  `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "N" : "S"}  ${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? "E" : "W"}`;

export const timeAgo = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export const uid = (prefix = "id") => `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

export const ref = (prefix: string) => `${prefix}-${Math.floor(100000 + Math.random() * 899999)}`;
