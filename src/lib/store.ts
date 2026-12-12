"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { ActivityEntry, ActivityKind, Enquiry, FilterState, Property, ViewMode } from "./types";
import type { ReportingCurrency } from "./fx";
import { DEFAULT_FILTERS } from "./filters";
import type { AssistantAnswer } from "./assistant/respond";
import type { AiEngine, AiProviderPref } from "./ai/pricing";
import { uid } from "./format";

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  filters: FilterState;
  createdAt: string;
  lastCount: number;
}

interface PortalState {
  session: { email: string; org: string; at: string } | null;
  adminSession: { email: string; role: string; at: string } | null;
  reporting: ReportingCurrency;
  mandateRegions: import("./types").RegionId[];
  mandateCountries: string[];
  mandateClasses: import("./types").AssetClassId[];
  mandateStrategies: string[];
  mandateTargetNiy: number;
  mandateLotMinGBP: number;
  mandateLotMaxGBP: number;
  shortlist: string[];
  compare: string[];
  recent: string[];
  nda: Record<string, string>;
  ims: Record<string, string>;
  enquiries: Enquiry[];
  activity: ActivityEntry[];
  searches: string[];
  savedSearches: SavedSearch[];
  published: Property[];
  overrides: Record<string, { archived?: boolean; restricted?: boolean }>;
  view: ViewMode;
  presentationMode: boolean;
  aiProvider: AiProviderPref;
  lastVisitAt: string | null;

  signIn: (email: string, org: string) => void;
  signOut: () => void;
  adminSignIn: (email: string, role: string) => void;
  adminSignOut: () => void;
  toggleMandateRegion: (r: import("./types").RegionId) => void;
  toggleMandateCountry: (country: string) => void;
  toggleMandateClass: (c: import("./types").AssetClassId) => void;
  toggleMandateStrategy: (strategy: string) => void;
  setMandateTargetNiy: (niy: number) => void;
  setMandateLotMinGBP: (lotMinGBP: number) => void;
  setMandateLotMaxGBP: (lotMaxGBP: number) => void;
  setReporting: (r: ReportingCurrency) => void;
  toggleShortlist: (p: Property) => void;
  toggleCompare: (id: string) => void;
  setCompare: (ids: string[]) => void;
  markViewed: (p: Property) => void;
  signNda: (p: Property) => void;
  logIm: (p: Property) => void;
  addEnquiry: (e: Enquiry, p: Property) => void;
  logSearch: (q: string, results: number) => void;
  saveSearch: (name: string, query: string, filters: FilterState, matchCount: number) => void;
  removeSavedSearch: (id: string) => void;
  ackSavedSearch: (id: string, matchCount: number) => void;
  log: (kind: ActivityKind, label: string, propertyId?: string) => void;
  publish: (p: Property) => void;
  setOverride: (id: string, patch: { archived?: boolean; restricted?: boolean }) => void;
  setView: (v: ViewMode) => void;
  setPresentationMode: (on: boolean) => void;
  setAiProvider: (p: AiProviderPref) => void;
  recordVisit: () => void;
  resetDemo: () => void;
}

const initial = {
  session: null,
  adminSession: null,
  reporting: "native" as ReportingCurrency,
  mandateRegions: ["uk", "europe", "middle-east"] as import("./types").RegionId[],
  mandateCountries: ["United Kingdom", "Germany", "Netherlands", "United Arab Emirates"],
  mandateClasses: ["industrial", "offices", "hotels"] as import("./types").AssetClassId[],
  mandateStrategies: ["Core-plus", "Income with reversion", "Logistics & digital infrastructure"],
  mandateTargetNiy: 5.75,
  mandateLotMinGBP: 50_000_000,
  mandateLotMaxGBP: 250_000_000,
  shortlist: ["eu-duisburg", "me-saadiyat"],
  compare: [] as string[],
  recent: [] as string[],
  nda: {} as Record<string, string>,
  ims: {} as Record<string, string>,
  enquiries: [] as Enquiry[],
  activity: [] as ActivityEntry[],
  searches: [] as string[],
  savedSearches: [] as SavedSearch[],
  published: [] as Property[],
  overrides: {} as Record<string, { archived?: boolean; restricted?: boolean }>,
  view: "plates" as ViewMode,
  presentationMode: false,
  aiProvider: "auto" as AiProviderPref,
  lastVisitAt: null as string | null,
};

const now = () => new Date().toISOString();

export const usePortal = create<PortalState>()(
  persist(
    (set, get) => ({
      ...initial,
      signIn: (email, org) => {
        set({ session: { email, org, at: now() } });
        get().log("login", `Signed in as ${org}`);
      },
      signOut: () => set({ session: null, adminSession: null, nda: {} }),
      adminSignIn: (email, role) => {
        set({ adminSession: { email, role, at: now() } });
        get().log("admin", `Admin desk unlocked (${email})`);
      },
      adminSignOut: () => set({ adminSession: null }),
      toggleMandateRegion: (r) => {
        const cur = get().mandateRegions;
        const next = cur.includes(r) ? (cur.length > 1 ? cur.filter((x) => x !== r) : cur) : [...cur, r];
        set({ mandateRegions: next });
      },
      toggleMandateCountry: (country) => {
        const cur = get().mandateCountries;
        const next = cur.includes(country) ? cur.filter((x) => x !== country) : [...cur, country];
        set({ mandateCountries: next });
      },
      toggleMandateClass: (c) => {
        const cur = get().mandateClasses;
        const next = cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : [...cur, c];
        set({ mandateClasses: next });
      },
      toggleMandateStrategy: (strategy) => {
        const cur = get().mandateStrategies ?? [];
        const next = cur.includes(strategy) ? (cur.length > 1 ? cur.filter((x) => x !== strategy) : cur) : [...cur, strategy];
        set({ mandateStrategies: next });
      },
      setMandateTargetNiy: (mandateTargetNiy) => set({ mandateTargetNiy }),
      setMandateLotMinGBP: (mandateLotMinGBP) => set({ mandateLotMinGBP }),
      setMandateLotMaxGBP: (mandateLotMaxGBP) => set({ mandateLotMaxGBP }),
      setReporting: (reporting) => set({ reporting }),
      toggleShortlist: (p) => {
        const on = get().shortlist.includes(p.id);
        set({ shortlist: on ? get().shortlist.filter((x) => x !== p.id) : [p.id, ...get().shortlist] });
        get().log(on ? "unshortlist" : "shortlist", `${on ? "Removed" : "Shortlisted"} ${p.name}`, p.id);
      },
      toggleCompare: (id) => {
        const c = get().compare;
        if (c.includes(id)) set({ compare: c.filter((x) => x !== id) });
        else set({ compare: [...c, id].slice(-3) });
      },
      setCompare: (ids) => set({ compare: ids.slice(0, 3) }),
      markViewed: (p) => {
        const last = get().activity[0];
        const isDup =
          last &&
          last.kind === "view" &&
          last.propertyId === p.id &&
          Date.now() - new Date(last.at).getTime() < 30_000;
        set({ recent: [p.id, ...get().recent.filter((x) => x !== p.id)].slice(0, 8) });
        if (!isDup) get().log("view", `Viewed ${p.name}`, p.id);
      },
      signNda: (p) => {
        set({ nda: { ...get().nda, [p.id]: now() } });
        get().log("nda", `NDA executed — ${p.name}`, p.id);
      },
      logIm: (p) => {
        set({ ims: { ...get().ims, [p.id]: now() } });
        get().log("im", `Investment Memorandum downloaded — ${p.name}`, p.id);
      },
      addEnquiry: (e, p) => {
        set({ enquiries: [e, ...get().enquiries] });
        get().log("enquiry", `Enquiry ${e.reference} — ${p.name}`, p.id);
      },
      logSearch: (q, results) => {
        set({ searches: [q, ...get().searches.filter((s) => s !== q)].slice(0, 6) });
        get().log("search", `Asked: “${q}” → ${results} result${results === 1 ? "" : "s"}`);
      },
      saveSearch: (name, query, filters, matchCount) => {
        const entry: SavedSearch = { id: uid("ss"), name: name.trim() || query.slice(0, 42), query, filters, createdAt: now(), lastCount: matchCount };
        set({ savedSearches: [entry, ...(get().savedSearches ?? []).filter((s) => s.query !== query)].slice(0, 8) });
        get().log("search", `Saved alert: “${entry.name}” (${matchCount})`);
      },
      removeSavedSearch: (id) => set({ savedSearches: (get().savedSearches ?? []).filter((s) => s.id !== id) }),
      ackSavedSearch: (id, matchCount) =>
        set({ savedSearches: (get().savedSearches ?? []).map((s) => (s.id === id ? { ...s, lastCount: matchCount } : s)) }),
      log: (kind, label, propertyId) => set({ activity: [{ id: uid("a"), kind, label, propertyId, at: now() }, ...get().activity].slice(0, 80) }),
      publish: (p) => {
        set({ published: [p, ...get().published] });
        get().log("admin", `Admin published ${p.name}`, p.id);
      },
      setOverride: (id, patch) => set({ overrides: { ...get().overrides, [id]: { ...get().overrides[id], ...patch } } }),
      setView: (view) => set({ view }),
      setPresentationMode: (presentationMode) => set({ presentationMode }),
      setAiProvider: (aiProvider) => set({ aiProvider }),
      recordVisit: () => set({ lastVisitAt: now() }),
      resetDemo: () => set({ ...initial, session: get().session }),
    }),
    { name: "kf-portal-v1", storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);

export interface QueryTelemetry {
  engine: AiEngine;
  model: string;
  latencyMs: number;
  ttftMs: number;
  inputTokens: number;
  cachedTokens?: number;
  outputTokens: number;
  totalTokens: number;
  costGbp: number;
  costUsd: number;
}

export interface AdvisorTurn {
  id: string;
  query: string;
  answer: AssistantAnswer;
  streaming?: boolean;
  telemetry?: QueryTelemetry;
}

export interface AiSessionTotals {
  queries: number;
  liveQueries: number;
  totalLatencyMs: number;
  totalCostGbp: number;
  totalTokens: number;
}

interface UIState {
  filters: FilterState;
  dossierId: string | null;
  dossierIntent: { loupeMode?: "structure" | "climate"; openIc?: boolean } | null;
  compareOpen: boolean;
  office: null | "mandate" | "portfolio" | "activity" | "saved";
  dockOpen: boolean;
  refineOpen: boolean;
  answer: AssistantAnswer | null;
  thread: AdvisorTurn[];
  aiSession: AiSessionTotals;
  lastEngine: AiEngine;
  toast: { id: string; title: string; body?: string } | null;
  lensPulse: number;
  setFilters: (f: FilterState | ((f: FilterState) => FilterState)) => void;
  openDossier: (id: string | null, intent?: { loupeMode?: "structure" | "climate"; openIc?: boolean } | null) => void;
  clearDossierIntent: () => void;
  setCompareOpen: (v: boolean) => void;
  setOffice: (v: UIState["office"]) => void;
  setDockOpen: (v: boolean) => void;
  setRefineOpen: (v: boolean) => void;
  setAnswer: (a: AssistantAnswer | null) => void;
  pushTurn: (query: string, answer: AssistantAnswer, opts?: { streaming?: boolean; telemetry?: QueryTelemetry }) => void;
  replaceLastTurn: (answer: AssistantAnswer, opts?: { streaming?: boolean; telemetry?: QueryTelemetry }) => void;
  recordAiMetric: (t: QueryTelemetry) => void;
  clearThread: () => void;
  notify: (title: string, body?: string) => void;
}

export const useUI = create<UIState>()((set, get) => ({
  filters: DEFAULT_FILTERS,
  dossierId: null,
  dossierIntent: null,
  compareOpen: false,
  office: null,
  dockOpen: false,
  refineOpen: false,
  answer: null,
  thread: [],
  aiSession: { queries: 0, liveQueries: 0, totalLatencyMs: 0, totalCostGbp: 0, totalTokens: 0 },
  lastEngine: "local",
  toast: null,
  lensPulse: 0,
  setFilters: (f) => set({ filters: typeof f === "function" ? f(get().filters) : f }),
  openDossier: (dossierId, intent = null) =>
    set(dossierId ? { dossierId, dossierIntent: intent, dockOpen: false, refineOpen: false, office: null } : { dossierId: null, dossierIntent: null }),
  clearDossierIntent: () => set({ dossierIntent: null }),
  setCompareOpen: (compareOpen) =>
    set(compareOpen ? { compareOpen: true, dockOpen: false, refineOpen: false, office: null } : { compareOpen: false }),
  setOffice: (office) =>
    set(office ? { office, dockOpen: false, refineOpen: false, compareOpen: false } : { office: null }),
  setDockOpen: (dockOpen) =>
    set(dockOpen ? { dockOpen: true, refineOpen: false, office: null } : { dockOpen: false }),
  setRefineOpen: (refineOpen) =>
    set(refineOpen ? { refineOpen: true, dockOpen: false, office: null, compareOpen: false } : { refineOpen: false }),
  setAnswer: (answer) => set({ answer, lensPulse: get().lensPulse + 1 }),
  pushTurn: (query, answer, opts) =>
    set({
      answer,
      thread: [...get().thread.slice(-7), { id: uid("turn"), query, answer, streaming: opts?.streaming, telemetry: opts?.telemetry }],
      lensPulse: get().lensPulse + 1,
    }),
  replaceLastTurn: (answer, opts) => {
    const cur = get().thread;
    if (!cur.length) return set({ answer });
    const next = [...cur];
    const prev = next[next.length - 1];
    next[next.length - 1] = {
      ...prev,
      answer,
      streaming: opts?.streaming ?? false,
      telemetry: opts?.telemetry ?? prev.telemetry,
    };
    set({ answer, thread: next, lensPulse: get().lensPulse + 1 });
  },
  recordAiMetric: (t) =>
    set((s) => ({
      lastEngine: t.engine,
      aiSession: {
        queries: s.aiSession.queries + 1,
        liveQueries: s.aiSession.liveQueries + (t.engine !== "local" ? 1 : 0),
        totalLatencyMs: s.aiSession.totalLatencyMs + t.latencyMs,
        totalCostGbp: s.aiSession.totalCostGbp + t.costGbp,
        totalTokens: s.aiSession.totalTokens + t.totalTokens,
      },
    })),
  clearThread: () => set({ thread: [], answer: null }),
  notify: (title, body) => set({ toast: { id: uid("t"), title, body } }),
}));
