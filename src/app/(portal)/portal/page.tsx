"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring } from "motion/react";
import { PropertyCard } from "@/components/portal/PropertyCard";
import { Ruler } from "@/components/ui/Ruler";
import { PillButton, SegmentedPills } from "@/components/ui/PillButton";
import { ScrollProgressBar } from "@/components/ui/MotionPrimitives";
import { KFPeriod, SampleNote } from "@/components/brand/Brand";
import { ASSET_CLASSES, CLASS_LABEL, CLASS_SHORT, REGIONS, REGION_LABEL } from "@/lib/data/taxonomy";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { recommend } from "@/lib/recommend";
import { CLIENT } from "@/lib/data/client";
import { clearConstraint, describe, freshFilters, fromQuery, runFilters, toQuery } from "@/lib/filters";
import { CURRENCIES, convert, displayMoney, money, priceIn } from "@/lib/fx";
import { exportLedgerCsv } from "@/lib/csv";
import { DATA_AS_AT } from "@/lib/briefing-pdf";
import { compactNum, pct } from "@/lib/format";
import type { AssetClassId, FilterState, RegionId, SortKey, ViewMode } from "@/lib/types";
import type { GlobeMarker } from "@/components/webgl/Globe";

const Globe = dynamic(() => import("@/components/webgl/Globe"), { ssr: false, loading: () => <div className="h-full w-full" /> });

const SORTS: { id: SortKey; label: string }[] = [
  { id: "curated", label: "Curated" },
  { id: "yield-desc", label: "Highest Yield" },
  { id: "price-asc", label: "Price Low to High" },
  { id: "price-desc", label: "Price High to Low" },
  { id: "income-desc", label: "Net Income" },
  { id: "size-desc", label: "Largest Size" },
  { id: "wault-desc", label: "Longest WAULT" },
];

export default function PortalPage() {
  const { live } = useBook();
  const filters = useUI((s) => s.filters);
  const setFilters = useUI((s) => s.setFilters);
  const dossierId = useUI((s) => s.dossierId);
  const openDossier = useUI((s) => s.openDossier);
  const refineOpen = useUI((s) => s.refineOpen);
  const setRefineOpen = useUI((s) => s.setRefineOpen);
  const view = usePortal((s) => s.view);
  const setView = usePortal((s) => s.setView);
  const shortlist = usePortal((s) => s.shortlist);
  const recent = usePortal((s) => s.recent);
  const searches = usePortal((s) => s.searches);
  const ims = usePortal((s) => s.ims);
  const mandateRegions = usePortal((s) => s.mandateRegions);
  const mandateCountries = usePortal((s) => s.mandateCountries);
  const mandateClasses = usePortal((s) => s.mandateClasses);
  const mandateStrategies = usePortal((s) => s.mandateStrategies);
  const mandateTargetNiy = usePortal((s) => s.mandateTargetNiy);
  const mandateLotMinGBP = usePortal((s) => s.mandateLotMinGBP);
  const mandateLotMaxGBP = usePortal((s) => s.mandateLotMaxGBP);
  const logSearch = usePortal((s) => s.logSearch);
  const [ready, setReady] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const poppingRef = useRef(false);
  const lastUrlRef = useRef("");
  const lastNavKeyRef = useRef("");
  const urlTimerRef = useRef<number | null>(null);
  const searchLogRef = useRef<string>("");

  useEffect(() => {
    const syncFromLocation = () => {
      poppingRef.current = true;
      const sp = new URLSearchParams(window.location.search);
      const parsed = fromQuery(sp);
      setFilters(parsed);
      const asset = sp.get("asset");
      openDossier(asset);
      lastUrlRef.current = window.location.pathname + window.location.search;
      lastNavKeyRef.current = `${parsed.regions.join(",")}|${parsed.countries.join(",")}|${parsed.cities.join(",")}|${parsed.classes.join(",")}|${asset ?? ""}`;
      setTimeout(() => {
        poppingRef.current = false;
      }, 0);
    };
    syncFromLocation();
    setReady(true);
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, [setFilters, openDossier]);

  useEffect(() => {
    if (!ready || poppingRef.current) return;
    const sp = new URLSearchParams(toQuery(filters));
    if (dossierId) sp.set("asset", dossierId);
    const qs = sp.toString();
    const nextUrl = qs ? `/portal?${qs}` : "/portal";
    if (nextUrl === lastUrlRef.current) return;

    const navKey = `${filters.regions.join(",")}|${filters.countries.join(",")}|${filters.cities.join(",")}|${filters.classes.join(",")}|${filters.sectors.join(",")}|${dossierId ?? ""}`;
    const isMajorPivot = navKey !== lastNavKeyRef.current;

    if (urlTimerRef.current) window.clearTimeout(urlTimerRef.current);
    if (isMajorPivot) {
      lastUrlRef.current = nextUrl;
      lastNavKeyRef.current = navKey;
      window.history.pushState(window.history.state, "", nextUrl);
    } else {
      urlTimerRef.current = window.setTimeout(() => {
        lastUrlRef.current = nextUrl;
        window.history.replaceState(window.history.state, "", nextUrl);
      }, 220);
    }
    return () => {
      if (urlTimerRef.current) window.clearTimeout(urlTimerRef.current);
    };
  }, [filters, dossierId, ready]);

  const ctx = useMemo(() => ({ shortlist }), [shortlist]);
  const { results, exclusions } = useMemo(() => runFilters(live, filters, ctx), [live, filters, ctx]);
  const tokens = describe(filters);
  const recs = useMemo(
    () =>
      recommend(
        live,
        {
          shortlist,
          recent,
          searches,
          ims: Object.keys(ims),
          prefs: {
            regions: mandateRegions,
            countries: mandateCountries,
            classes: mandateClasses,
            strategies: mandateStrategies,
            targetNiy: mandateTargetNiy,
            lotMinGBP: mandateLotMinGBP,
            lotMaxGBP: mandateLotMaxGBP,
          },
        },
        3,
      ),
    [live, shortlist, recent, searches, ims, mandateRegions, mandateCountries, mandateClasses, mandateStrategies, mandateTargetNiy, mandateLotMinGBP, mandateLotMaxGBP],
  );

  useEffect(() => {
    const q = filters.text.trim();
    if (q.length < 3 || q === searchLogRef.current) return;
    const t = window.setTimeout(() => {
      searchLogRef.current = q;
      logSearch(q, results.length);
    }, 900);
    return () => window.clearTimeout(t);
  }, [filters.text, results.length, logSearch]);

  const regionPool = useMemo(() => runFilters(live, { ...filters, regions: [], countries: [], cities: [], limit: null }, ctx).results, [live, filters, ctx]);
  const classPool = useMemo(() => runFilters(live, { ...filters, classes: [], sectors: [], limit: null }, ctx).results, [live, filters, ctx]);

  const pivotRegion = (r: RegionId | null) => setFilters((f) => ({ ...f, regions: r ? [r] : [], countries: [], cities: [], limit: null }));
  const pivotCountry = (c: string | null) => setFilters((f) => ({ ...f, countries: c ? [c] : [], cities: [], limit: null }));
  const pivotCity = (c: string | null) => setFilters((f) => ({ ...f, cities: c ? [c] : [], limit: null }));
  const pivotClass = (c: AssetClassId | null) => setFilters((f) => ({ ...f, classes: c ? [c] : [], sectors: [], limit: null }));

  const countriesInRegion = useMemo(() => {
    if (filters.regions.length !== 1) return [];
    const pool = runFilters(live, { ...filters, countries: [], cities: [], limit: null }, ctx).results;
    const map = new Map<string, number>();
    pool.forEach((p) => map.set(p.country, (map.get(p.country) ?? 0) + 1));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [live, filters, ctx]);

  const citiesInScope = useMemo(() => {
    if (filters.countries.length !== 1 && filters.regions.length !== 1) return [];
    const pool = runFilters(live, { ...filters, cities: [], limit: null }, ctx).results;
    const map = new Map<string, number>();
    pool.forEach((p) => map.set(p.city, (map.get(p.city) ?? 0) + 1));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [live, filters, ctx]);

  return (
    <main data-chrome="dark" className="portal-canvas relative min-h-[100svh] overflow-x-clip pb-44">
      <ScrollProgressBar />
      <div className="portal-arch-lines pointer-events-none absolute inset-x-0 top-0 h-[560px]" aria-hidden />

      <section className="relative px-[var(--gutter)] pt-[clamp(6.2rem,12vh,8.2rem)]">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone/80 pb-5">
          <div>
            <h1 className="display text-[clamp(2.8rem,6.2vw,6.2rem)] leading-[1.08]">
              Opportunities<KFPeriod />
            </h1>
          </div>
          <div className="relative h-[clamp(2.8rem,6.2vw,6.2rem)] overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={results.length}
                className="display block text-[clamp(2.8rem,6.2vw,6.2rem)] leading-[1.08] text-crimson"
                initial={{ y: "100%" }}
                animate={{ y: "0%" }}
                exit={{ y: "-100%" }}
                transition={{ duration: 0.65, ease: [0.75, 0, 0.25, 1] }}
              >
                {String(results.length).padStart(2, "0")}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 md:hidden">
          <PillButton variant="surface" size="sm" onClick={() => setMobileFiltersOpen(true)}>
            <span>Filters</span>
            <span className="tnum rounded-full bg-charcoal px-1.5 py-0.5 text-[10px] text-limewash">{tokens.length}</span>
          </PillButton>
          <span className="truncate text-[12px] text-steel">
            {filters.regions.length ? filters.regions.map((r) => REGION_LABEL[r]).join(", ") : "All regions"}
            {filters.classes.length ? ` | ${filters.classes.map((c) => CLASS_SHORT[c]).join(", ")}` : ""}
          </span>
        </div>

        <AnimatePresence>
          {mobileFiltersOpen && (
            <motion.div
              className="fixed inset-0 z-[85] flex flex-col justify-end bg-obsidian/45 backdrop-blur-[2px] md:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileFiltersOpen(false)}
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ duration: 0.2, ease: [0.19, 1, 0.22, 1] }}
                className="max-h-[82svh] overflow-y-auto rounded-t-3xl border-t border-stone bg-limewash px-5 pb-8 pt-5 shadow-ambient"
              >
                <div className="mb-4 flex items-center justify-between border-b border-stone/75 pb-3">
                  <span className="label text-charcoal">Filter opportunities ({results.length})</span>
                  <PillButton variant="solid" size="xs" onClick={() => setMobileFiltersOpen(false)}>
                    Done
                  </PillButton>
                </div>
                <div className="space-y-4">
                  <PillPivotRow
                    label="Region"
                    items={[{ id: null, label: "All", n: regionPool.length }, ...REGIONS.map((r) => ({ id: r.id, label: r.label, n: regionPool.filter((p) => p.region === r.id).length }))]}
                    active={filters.regions.length === 1 ? filters.regions[0] : filters.regions.length ? "__multi" : null}
                    activeTone="obsidian"
                    onPick={(id) => pivotRegion(id as RegionId | null)}
                  />
                  {countriesInRegion.length > 1 && (
                    <PillPivotRow
                      label="Country"
                      items={[
                        { id: null, label: "All countries", n: countriesInRegion.reduce((s, [, n]) => s + n, 0) },
                        ...countriesInRegion.map(([country, n]) => ({ id: country, label: country, n })),
                      ]}
                      active={filters.countries.length === 1 ? filters.countries[0] : null}
                      activeTone="obsidian"
                      onPick={(id) => pivotCountry(id)}
                    />
                  )}
                  {citiesInScope.length > 1 && (
                    <PillPivotRow
                      label="City"
                      items={[
                        { id: null, label: "All cities", n: citiesInScope.reduce((s, [, n]) => s + n, 0) },
                        ...citiesInScope.map(([city, n]) => ({ id: city, label: city, n })),
                      ]}
                      active={filters.cities.length === 1 ? filters.cities[0] : null}
                      activeTone="obsidian"
                      onPick={(id) => pivotCity(id)}
                    />
                  )}
                  <PillPivotRow
                    label="Sector"
                    items={ASSET_CLASSES.map((c) => ({
                      id: c.id === "all" ? null : c.id,
                      label: c.short,
                      title: c.label,
                      n: c.id === "all" ? classPool.length : classPool.filter((p) => p.assetClass === c.id).length,
                    }))}
                    active={filters.classes.length === 1 ? filters.classes[0] : filters.classes.length || filters.sectors.length ? "__multi" : null}
                    activeTone="crimson"
                    onPick={(id) => pivotClass(id as AssetClassId | null)}
                  />
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-6 hidden space-y-3 md:block">
          <PillPivotRow
            label="Region"
            items={[{ id: null, label: "All", n: regionPool.length }, ...REGIONS.map((r) => ({ id: r.id, label: r.label, n: regionPool.filter((p) => p.region === r.id).length }))]}
            active={filters.regions.length === 1 ? filters.regions[0] : filters.regions.length ? "__multi" : null}
            activeTone="obsidian"
            onPick={(id) => pivotRegion(id as RegionId | null)}
          />
          <AnimatePresence initial={false}>
            {countriesInRegion.length > 1 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
                className="overflow-hidden"
              >
                <PillPivotRow
                  label="Country"
                  items={[
                    { id: null, label: "All countries", n: countriesInRegion.reduce((s, [, n]) => s + n, 0) },
                    ...countriesInRegion.map(([country, n]) => ({ id: country, label: country, n })),
                  ]}
                  active={filters.countries.length === 1 ? filters.countries[0] : null}
                  activeTone="obsidian"
                  onPick={(id) => pivotCountry(id)}
                />
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence initial={false}>
            {citiesInScope.length > 1 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
                className="overflow-hidden"
              >
                <PillPivotRow
                  label="City"
                  items={[
                    { id: null, label: "All cities", n: citiesInScope.reduce((s, [, n]) => s + n, 0) },
                    ...citiesInScope.map(([city, n]) => ({ id: city, label: city, n })),
                  ]}
                  active={filters.cities.length === 1 ? filters.cities[0] : null}
                  activeTone="obsidian"
                  onPick={(id) => pivotCity(id)}
                />
              </motion.div>
            )}
          </AnimatePresence>
          <PillPivotRow
            label="Sector"
            items={ASSET_CLASSES.map((c) => ({
              id: c.id === "all" ? null : c.id,
              label: c.short,
              title: c.label,
              n: c.id === "all" ? classPool.length : classPool.filter((p) => p.assetClass === c.id).length,
            }))}
            active={filters.classes.length === 1 ? filters.classes[0] : filters.classes.length || filters.sectors.length ? "__multi" : null}
            activeTone="crimson"
            onPick={(id) => pivotClass(id as AssetClassId | null)}
          />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-stone/80 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <AnimatePresence initial={false}>
              {tokens.map((t) => (
                <motion.div
                  layout
                  key={t.key}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.22 }}
                >
                  <PillButton
                    variant="surface"
                    size="xs"
                    onClick={() => setFilters((f) => clearConstraint(f, t.key))}
                    title="Remove filter"
                  >
                    <span>{t.label}</span>
                    <span className="text-stone-500">×</span>
                  </PillButton>
                </motion.div>
              ))}
            </AnimatePresence>
            {tokens.length > 0 ? (
              <>
                {filters.classes.length === 1 && (
                  <span className="hidden text-[12px] text-steel md:inline">
                    {CLASS_LABEL[filters.classes[0]]}
                  </span>
                )}
                <PillButton variant="soft" size="xs" onClick={() => setFilters(freshFilters())}>
                  Reset
                </PillButton>
              </>
            ) : (
              <span className="text-[12.5px] text-steel">Showing all {results.length} opportunities</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center">
              <input
                type="text"
                value={filters.text}
                onChange={(e) => setFilters((f) => ({ ...f, text: e.target.value }))}
                placeholder="Search city or asset…"
                aria-label="Search opportunities"
                className="w-[175px] rounded-full border border-stone/90 bg-white/90 py-1.5 pl-3.5 pr-7 text-[12.5px] text-charcoal shadow-pill transition-all placeholder:text-stone-500 focus:w-[220px] focus:border-crimson/55 sm:w-[200px]"
              />
              {filters.text && (
                <button
                  type="button"
                  onClick={() => setFilters((f) => ({ ...f, text: "" }))}
                  aria-label="Clear search"
                  className="absolute right-2.5 text-[12px] text-stone-500 hover:text-crimson"
                >
                  ×
                </button>
              )}
            </div>

            <SortPopover value={filters.sort} onChange={(s) => setFilters((f) => ({ ...f, sort: s }))} />

            <SegmentedPills<ViewMode>
              layoutId="portal-view-pill"
              value={view}
              onChange={setView}
              options={[
                { id: "plates", label: "Plates" },
                { id: "ledger", label: "Ledger" },
                { id: "atlas", label: "Atlas" },
              ]}
            />

            <PillButton variant="solid" size="sm" onClick={() => setRefineOpen(true)}>
              <span>Refine</span>
              {tokens.length > 0 && (
                <span className="rounded-full bg-crimson px-1.5 py-0.5 text-[10px] text-white">{tokens.length}</span>
              )}
            </PillButton>
          </div>
        </div>
      </section>

      <section className="relative mt-9 px-[var(--gutter)]">
        {results.length === 0 ? (
          <div className="py-20 text-center">
            <div className="display text-[clamp(2.2rem,4.5vw,3.8rem)]">No exact matches</div>
            <div className="mt-6">
              <PillButton variant="crimson" size="md" onClick={() => setFilters(freshFilters())}>
                Reset filters
              </PillButton>
            </div>
          </div>
        ) : view === "plates" ? (
          <div className="dim-group grid gap-x-7 gap-y-12 md:grid-cols-2 xl:grid-cols-3">
            {results.map((p, i) => (
              <PropertyCard key={p.id} p={p} index={i} />
            ))}
          </div>
        ) : view === "ledger" ? (
          <Ledger results={results} sort={filters.sort} onSort={(s) => setFilters((f) => ({ ...f, sort: s }))} />
        ) : (
          <AtlasView results={results} focusRegion={filters.regions.length === 1 ? filters.regions[0] : null} />
        )}

        {exclusions.length > 0 && (
          <div className="mt-16 border-t border-stone/80 pt-5">
            <div className="label text-steel">Near matches</div>
            <ul className="mt-3 divide-y divide-stone/70">
              {exclusions.map((x) => (
                <li key={x.property.id}>
                  <button
                    onClick={() => openDossier(x.property.id)}
                    className="group grid w-full grid-cols-[1fr_auto] items-baseline gap-4 py-3 text-left transition-colors hover:text-crimson sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]"
                  >
                    <span className="serif text-[18px] transition-transform duration-300 group-hover:translate-x-1">
                      {x.property.name}
                    </span>
                    <span className="hidden text-[13px] text-steel sm:block">
                      {x.property.city} | {x.reason}
                    </span>
                    <span className="figure text-[17px] font-medium">{pct(x.property.niy)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tokens.length === 0 && recs.length > 0 && (
          <div className="mt-16 border-t border-stone/80 pt-6">
            <div className="flex items-baseline justify-between gap-4">
              <span className="label text-crimson">Recommended for {CLIENT.short}</span>
              <span className="text-[12px] text-steel">Based on mandate, IMs, shortlist &amp; recent screens</span>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {recs.map((r) => (
                <button
                  key={r.property.id}
                  onClick={() => openDossier(r.property.id)}
                  className="group flex items-center gap-4 rounded-2xl border border-stone/80 bg-limewash/90 p-3 text-left transition-all hover:border-crimson/45 hover:shadow-pill"
                >
                  <span className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-sunken">
                    <Image src={r.property.image} alt="" fill sizes="80px" className="object-cover transition-transform duration-700 group-hover:scale-105" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="serif block truncate text-[16px] leading-tight transition-colors group-hover:text-crimson">{r.property.name}</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-steel">
                      {r.property.city} | {money(r.property.askingPrice, r.property.currency)}
                    </span>
                    {r.reasons[0] && (
                      <span className="mt-0.5 block truncate text-[10.5px] text-stone-500">{r.reasons[0]}</span>
                    )}
                  </span>
                  <span className="figure shrink-0 text-[16px] font-medium text-crimson">{pct(r.property.niy)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {recent.length > 0 && <RecentStrip ids={recent} />}

        <div className="mt-16 flex justify-end border-t border-stone/60 pt-5">
          <SampleNote />
        </div>
      </section>

      <RefineDrawer open={refineOpen} onClose={() => setRefineOpen(false)} filters={filters} setFilters={setFilters} count={results.length} />
    </main>
  );
}

function SortPopover({ value, onChange }: { value: SortKey; onChange: (s: SortKey) => void }) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const active = SORTS.find((s) => s.id === value) ?? SORTS[0];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={host} className="relative">
      <PillButton variant="surface" size="sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="text-stone-500">Sort:</span>
        <span>{active.label}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }} className="text-[10px] text-stone-500">
          ▾
        </motion.span>
      </PillButton>
      <AnimatePresence>
        {open && (
          <motion.ul
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
            className="shadow-ambient absolute right-0 top-full z-30 mt-2 min-w-[215px] overflow-hidden rounded-2xl border border-stone bg-limewash p-1.5"
          >
            {SORTS.map((s) => {
              const on = s.id === value;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(s.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-[12.5px] font-medium transition-colors ${
                      on ? "bg-obsidian text-limewash" : "text-charcoal hover:bg-charcoal/[0.05]"
                    }`}
                  >
                    <span>{s.label}</span>
                    {on && <span className="text-[11px] text-crimson">✓</span>}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

function PillPivotRow({
  label,
  items,
  active,
  activeTone,
  onPick,
}: {
  label: string;
  items: { id: string | null; label: string; title?: string; n: number }[];
  active: string | null;
  activeTone: "obsidian" | "crimson";
  onPick: (id: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-4">
      <span className="label label-light w-14 shrink-0 text-stone-500">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
        {items.map((it) => {
          const on = active === it.id;
          return (
            <PillButton
              key={it.id ?? "all"}
              variant="surface"
              size="sm"
              active={on}
              activeTone={activeTone}
              disabled={!it.n && !on}
              title={it.title ?? it.label}
              onClick={() => onPick(it.id)}
            >
              <span>{it.label}</span>
              <span className={`tnum text-[10.5px] ${on ? "opacity-75" : "text-stone-500"}`}>{it.n}</span>
            </PillButton>
          );
        })}
      </div>
    </div>
  );
}

function Ledger({ results, sort, onSort }: { results: ReturnType<typeof runFilters>["results"]; sort: SortKey; onSort: (s: SortKey) => void }) {
  const openDossier = useUI((s) => s.openDossier);
  const notify = useUI((s) => s.notify);
  const reporting = usePortal((s) => s.reporting);
  const shortlist = usePortal((s) => s.shortlist);
  const toggleShortlist = usePortal((s) => s.toggleShortlist);
  const presentationMode = usePortal((s) => s.presentationMode);
  const [hovered, setHovered] = useState<(typeof results)[number] | null>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 320, damping: 32, mass: 0.4 });
  const py = useSpring(rawY, { stiffness: 320, damping: 32, mass: 0.4 });
  const H = ({ k, s, right }: { k: string; s?: SortKey; right?: boolean }) => (
    <th className={`label label-light whitespace-nowrap px-3 py-3 font-normal text-stone-500 first:pl-0 last:pr-0 ${right ? "text-right" : "text-left"}`}>
      {s ? (
        <button onClick={() => onSort(s === "price-desc" && sort === "price-desc" ? "price-asc" : s)} className={`rounded-full px-2 py-0.5 transition-colors ${sort === s || (s === "price-desc" && sort === "price-asc") ? "bg-crimson/10 text-crimson" : "hover:text-charcoal"}`}>
          {k} {sort === s || (s === "price-desc" && sort === "price-asc") ? (sort === "price-asc" ? "↑" : "↓") : ""}
        </button>
      ) : (
        k
      )}
    </th>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <span className="label label-light text-stone-500">
          {DATA_AS_AT} | Illustrative FX
        </span>
        <PillButton
          variant="surface"
          size="xs"
          onClick={() => {
            exportLedgerCsv(results, reporting);
            notify("CSV exported", `${results.length} filtered rows downloaded for Excel.`);
          }}
        >
          Export CSV ({results.length}) ↓
        </PillButton>
      </div>
      <div
        className="thin-scroll relative overflow-x-auto rounded-2xl border border-stone/80 bg-limewash/80 px-5 shadow-pill"
        onMouseLeave={() => setHovered(null)}
        onMouseMove={(e) => {
          if (presentationMode) return;
          rawX.set(e.clientX + 22);
          rawY.set(e.clientY - 68);
        }}
      >
      <AnimatePresence>
        {hovered && !presentationMode && (
          <motion.div
            key="ledger-plate-peek"
            style={{ x: px, y: py }}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.16, ease: [0.19, 1, 0.22, 1] }}
            className="pointer-events-none fixed left-0 top-0 z-[55] hidden w-[204px] overflow-hidden rounded-xl border border-stone bg-obsidian shadow-ambient lg:block"
          >
            <div className="relative aspect-[16/10] w-full">
              <Image src={hovered.image} alt="" fill sizes="210px" className="object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-obsidian/70 via-transparent to-transparent" />
              <div className="absolute bottom-2 left-2.5 right-2.5 flex items-baseline justify-between gap-2 text-limewash">
                <span className="truncate text-[11px] font-medium">{hovered.city}</span>
                <span className="tnum text-[11px] font-semibold text-white">{pct(hovered.niy)}</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <table className="w-full min-w-[780px] border-collapse">
        <thead className="border-b border-stone">
          <tr>
            <H k="Asset" />
            <H k="Location" />
            <H k="Sector" />
            <H k="Tenure" />
            <H k="Size" s="size-desc" right />
            <H k="Net income" s="income-desc" right />
            <H k="NIY" s="yield-desc" right />
            <H k="Asking" s="price-desc" right />
            <th className="w-[72px]" />
          </tr>
        </thead>
        <tbody className="dim-group">
          {results.map((p, idx) => {
            const saved = shortlist.includes(p.id);
            return (
              <motion.tr
                key={p.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: Math.min(idx, 10) * 0.025, ease: [0.19, 1, 0.22, 1] }}
                data-cursor="Dossier"
                className="dim-item cursor-pointer border-b border-stone/65 last:border-b-0 transition-colors hover:bg-plaster/70"
                onMouseEnter={() => setHovered(p)}
                onClick={() => openDossier(p.id)}
              >
                <td className="py-3.5 pr-3">
                  <div className="flex items-center gap-3">
                    <span className="relative h-10 w-13 shrink-0 overflow-hidden rounded-lg bg-sunken">
                      <Image src={p.image} alt="" fill sizes="52px" className="object-cover" />
                    </span>
                    <span className="min-w-0">
                      <span className="serif block truncate text-[15.5px] leading-tight">{p.name}</span>
                      <span className="block truncate text-[11.5px] text-steel">{p.descriptor}</span>
                    </span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 text-[12.5px]">
                  {p.city}
                  <span className="block text-[11px] text-steel">{p.country}</span>
                </td>
                <td className="whitespace-nowrap px-3 text-[12px] font-medium text-charcoal">{CLASS_SHORT[p.assetClass]}</td>
                <td className="whitespace-nowrap px-3 text-[12.5px]">{p.tenure}</td>
                <td className="tnum whitespace-nowrap px-3 text-right text-[12.5px]">
                  {compactNum(p.areaSqm)} m²
                  <span className="block text-[10px] text-stone-500">{p.areaBasis}</span>
                </td>
                <td className="tnum whitespace-nowrap px-3 text-right text-[12.5px]">{p.incomeProducing ? displayMoney(p.netIncome, p.currency, reporting) : "On practical completion"}</td>
                <td className="figure whitespace-nowrap px-3 text-right text-[15px] font-medium text-crimson">{pct(p.niy)}</td>
                <td className="figure whitespace-nowrap px-3 text-right text-[15px] font-medium">{displayMoney(p.askingPrice, p.currency, reporting)}</td>
                <td className="pl-2 text-right">
                  <PillButton
                    variant="soft"
                    size="xs"
                    active={saved}
                    activeTone="crimson"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleShortlist(p);
                    }}
                    aria-label="Shortlist"
                  >
                    {saved ? "Saved" : "Save"}
                  </PillButton>
                </td>
              </motion.tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}

function AtlasView({ results, focusRegion }: { results: ReturnType<typeof runFilters>["results"]; focusRegion: RegionId | null }) {
  const openDossier = useUI((s) => s.openDossier);
  const [active, setActive] = useState<string | null>(null);
  const maxGbp = Math.max(1, ...results.map((p) => priceIn(p, "GBP")));
  const markers: GlobeMarker[] = results.map((p) => ({
    id: p.id,
    lat: p.lat,
    lng: p.lng,
    weight: Math.sqrt(priceIn(p, "GBP") / maxGbp),
    label: p.name,
    sub: `${p.city} | ${pct(p.niy)} | ${money(p.askingPrice, p.currency)}`,
  }));
  const r = focusRegion ? REGIONS.find((x) => x.id === focusRegion)! : null;
  const a = active ? results.find((p) => p.id === active) : null;
  const focus = a ? { lat: a.lat, lng: a.lng, zoom: 1.5 } : r ? { lat: r.lat, lng: r.lng, zoom: 1.25 } : null;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="relative h-[68vh] min-h-[440px] overflow-hidden rounded-3xl border border-stone/80 bg-limewash shadow-pill" data-cursor="Orbit">
        <div className="absolute inset-0">
          <Globe markers={markers} theme="light" arcs focus={focus} activeId={active} onHover={setActive} onSelect={(id) => openDossier(id)} className="h-full w-full" />
        </div>
      </div>
      <ul className="thin-scroll dim-group max-h-[68vh] overflow-y-auto rounded-3xl border border-stone/80 bg-limewash/85 px-5 py-2 shadow-pill" data-lenis-prevent onMouseLeave={() => setActive(null)}>
        {results.map((p, i) => (
          <li key={p.id} className="dim-item border-b border-stone/70 last:border-b-0">
            <button onMouseEnter={() => setActive(p.id)} onFocus={() => setActive(p.id)} onClick={() => openDossier(p.id)} className="group grid w-full grid-cols-[28px_1fr_auto] items-baseline gap-3 py-3 text-left">
              <span className="label text-stone-500">{String(i + 1).padStart(2, "0")}</span>
              <span>
                <span className={`serif block text-[17px] leading-tight transition-transform duration-300 group-hover:translate-x-1 ${active === p.id ? "text-crimson" : ""}`}>
                  {p.name}
                </span>
                <span className="text-[12px] text-steel">
                  {p.city}, {p.country} | {CLASS_SHORT[p.assetClass]}
                </span>
              </span>
              <span className="figure text-[17px] font-medium text-crimson">{pct(p.niy)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RecentStrip({ ids }: { ids: string[] }) {
  const { byId } = useBook();
  const openDossier = useUI((s) => s.openDossier);
  const items = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p && !p.archived);
  if (!items.length) return null;
  return (
    <div className="mt-18">
      <div className="label text-steel">Recently viewed</div>
      <div className="no-scroll mt-4 flex gap-5 overflow-x-auto pb-2">
        {items.map((p) => (
          <button key={p.id} onClick={() => openDossier(p.id)} data-cursor="Dossier" className="group w-[210px] shrink-0 text-left">
            <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-sunken shadow-pill">
              <Image src={p.image} alt="" fill sizes="210px" className="object-cover transition-transform duration-1000 group-hover:scale-[1.06]" />
            </span>
            <span className="serif mt-2 block text-[15px] leading-tight transition-colors group-hover:text-crimson">{p.name}</span>
            <span className="text-[12px] text-steel">
              {p.city} | {pct(p.niy)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function RefineDrawer({ open, onClose, filters, setFilters, count }: { open: boolean; onClose: () => void; filters: FilterState; setFilters: (f: FilterState | ((f: FilterState) => FilterState)) => void; count: number }) {
  const { live } = useBook();
  const cur = filters.priceCurrency;
  const maxPriceM = Math.ceil(Math.max(100e6, ...live.map((p) => priceIn(p, cur))) / 1e6 / 50) * 50;
  const maxIncomeM = Math.ceil(Math.max(20e6, ...live.map((p) => convert(p.netIncome, p.currency, cur))) / 1e6 / 10) * 10;
  const maxSize = Math.ceil(Math.max(50000, ...live.map((p) => p.areaSqm)) / 10000) * 10000;
  const set = (patch: Partial<FilterState>) => setFilters((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-[63] bg-obsidian/35 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            className="thin-scroll fixed bottom-0 right-0 top-0 z-[64] flex w-full max-w-[460px] flex-col overflow-y-auto bg-limewash px-8 pb-8 pt-8 shadow-ambient"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.6, ease: [0.19, 1, 0.22, 1] }}
            data-lenis-prevent
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="label text-steel">Parameters</div>
                <div className="display mt-1 text-[40px]">Refine<KFPeriod /></div>
              </div>
              <PillButton variant="soft" size="xs" onClick={onClose}>
                Close ✕
              </PillButton>
            </div>
            <div className="mt-8 space-y-8">
              <div>
                <div className="label mb-2">Keyword / city search</div>
                <input
                  value={filters.text}
                  onChange={(e) => set({ text: e.target.value })}
                  placeholder="City, country, building, or sector…"
                  className="w-full rounded-full border border-stone bg-plaster/70 px-4 py-2 text-[13.5px] text-charcoal outline-none transition-colors focus:border-crimson"
                />
              </div>
              <Ruler label="Net initial yield" min={3} max={10} step={0.25} lo={filters.yieldMin} hi={filters.yieldMax} onChange={(lo, hi) => set({ yieldMin: lo, yieldMax: hi })} fmt={(n) => `${n.toFixed(2)}%`} majorEvery={4} />
              <Ruler
                label={`Asking price (${cur})`}
                min={0}
                max={maxPriceM}
                step={10}
                lo={filters.priceMin != null ? filters.priceMin / 1e6 : null}
                hi={filters.priceMax != null ? filters.priceMax / 1e6 : null}
                onChange={(lo, hi) => set({ priceMin: lo != null ? lo * 1e6 : null, priceMax: hi != null ? hi * 1e6 : null })}
                fmt={(n) => money(n * 1e6, cur, { decimals: 0 })}
                majorEvery={5}
              />
              <Ruler
                label={`Minimum net income (${cur})`}
                mode="min"
                min={0}
                max={maxIncomeM}
                step={Math.max(1, Math.round(maxIncomeM / 40))}
                lo={filters.incomeMin != null ? filters.incomeMin / 1e6 : null}
                hi={null}
                onChange={(lo) => set({ incomeMin: lo != null ? lo * 1e6 : null })}
                fmt={(n) => money(n * 1e6, cur, { decimals: 0 })}
                majorEvery={5}
              />
              <Ruler label="Size (m²)" min={0} max={maxSize} step={2500} lo={filters.sizeMin} hi={filters.sizeMax} onChange={(lo, hi) => set({ sizeMin: lo, sizeMax: hi })} fmt={(n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)} majorEvery={4} />
              <Ruler label="Minimum WAULT" mode="min" min={0} max={20} step={0.5} lo={filters.waultMin} hi={null} onChange={(lo) => set({ waultMin: lo })} fmt={(n) => `${n} yrs`} majorEvery={4} />

              <div>
                <div className="label mb-3">Tenure</div>
                <SegmentedPills
                  layoutId="refine-tenure"
                  value={filters.tenure ?? "any"}
                  onChange={(v) => set({ tenure: v === "any" ? null : (v as "Freehold" | "Leasehold") })}
                  options={[
                    { id: "any", label: "Any" },
                    { id: "Freehold", label: "Freehold" },
                    { id: "Leasehold", label: "Leasehold" },
                  ]}
                />
              </div>

              <Toggle label="Income-producing only" on={filters.incomeProducing} set={(v) => set({ incomeProducing: v })} />
              <Toggle label="Shortlist only" on={filters.shortlistOnly} set={(v) => set({ shortlistOnly: v })} />

              <div>
                <div className="label mb-3">Currency</div>
                <div className="flex flex-wrap gap-1.5">
                  {CURRENCIES.map((c) => (
                    <PillButton
                      key={c}
                      variant="surface"
                      size="xs"
                      active={cur === c}
                      activeTone="obsidian"
                      onClick={() =>
                        set({
                          priceCurrency: c,
                          priceMin: filters.priceMin != null ? convert(filters.priceMin, cur, c) : null,
                          priceMax: filters.priceMax != null ? convert(filters.priceMax, cur, c) : null,
                          incomeMin: filters.incomeMin != null ? convert(filters.incomeMin, cur, c) : null,
                        })
                      }
                    >
                      {c}
                    </PillButton>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-auto flex items-center justify-between gap-4 pt-10">
              <PillButton
                variant="soft"
                size="md"
                onClick={() =>
                  setFilters(
                    freshFilters({
                      regions: filters.regions,
                      countries: filters.countries,
                      cities: filters.cities,
                      classes: filters.classes,
                      sort: filters.sort,
                    }),
                  )
                }
              >
                Reset
              </PillButton>
              <PillButton variant="crimson" size="md" onClick={onClose}>
                Show {count} {count === 1 ? "asset" : "assets"}
              </PillButton>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button onClick={() => set(!on)} className="flex w-full items-center justify-between border-b border-stone pb-3" role="switch" aria-checked={on}>
      <span className="text-[13px] font-medium text-charcoal">{label}</span>
      <span className={`relative h-[22px] w-[40px] rounded-full transition-colors ${on ? "bg-crimson" : "bg-charcoal/20"}`}>
        <motion.span className="absolute top-[3px] h-4 w-4 rounded-full bg-white shadow-sm" animate={{ left: on ? 21 : 3 }} transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }} />
      </span>
    </button>
  );
}
