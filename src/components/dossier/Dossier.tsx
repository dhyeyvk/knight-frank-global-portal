"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { PlateGL } from "../webgl/PlateGL";
import { HoldButton } from "../ui/HoldButton";
import { PillButton, SegmentedPills } from "../ui/PillButton";
import { ArchText, KFMark, Logo, SampleNote } from "../brand/Brand";
import { PropertyCard } from "../portal/PropertyCard";
import { EnquiryModal } from "./EnquiryModal";
import { ICPanel } from "./ICPanel";
import {
  DealTracker,
  DossierAnalyticsTabs,
  IncomeTimeline,
  ShareColleagueButton,
} from "./DossierPanels";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { CLASS_LABEL, REGION_LABEL, partnerById } from "@/lib/data/taxonomy";
import { displayMoney, money } from "@/lib/fx";
import { area, coords, pct, years } from "@/lib/format";
import { downloadIM } from "@/lib/im";
import { evaluateReverseUnderwriting } from "@/lib/underwrite";
import { runFilters } from "@/lib/filters";
import type { Property } from "@/lib/types";

export function Dossier() {
  const id = useUI((s) => s.dossierId);
  const { byId } = useBook();
  const raw = id ? byId.get(id) : undefined;
  const p = raw && !raw.archived ? raw : undefined;
  return <AnimatePresence>{p && <DossierView key={p.id} p={p} />}</AnimatePresence>;
}

function DossierView({ p }: { p: Property }) {
  const close = () => useUI.getState().openDossier(null);
  const reporting = usePortal((s) => s.reporting);
  const ndaAt = usePortal((s) => s.nda[p.id]);
  const imAt = usePortal((s) => s.ims[p.id]);
  const shortlisted = usePortal((s) => s.shortlist.includes(p.id));
  const comparing = usePortal((s) => s.compare.includes(p.id));
  const shortlist = usePortal((s) => s.shortlist);
  const aiProvider = usePortal((s) => s.aiProvider ?? "auto");
  const { markViewed, signNda, logIm, toggleShortlist, toggleCompare } = usePortal.getState();
  const notify = useUI((s) => s.notify);
  const filters = useUI((s) => s.filters);
  const dossierIntent = useUI((s) => s.dossierIntent);
  const clearDossierIntent = useUI((s) => s.clearDossierIntent);
  const openDossier = useUI((s) => s.openDossier);
  const { live } = useBook();
  const [dusk, setDusk] = useState(false);
  const [loupeMode, setLoupeMode] = useState<"structure" | "climate">(dossierIntent?.loupeMode ?? "structure");
  const [crossed, setCrossed] = useState(false);
  const [tab, setTab] = useState<"summary" | "highlights" | "data">("summary");
  const [enquire, setEnquire] = useState(false);
  const [enquiryPreset, setEnquiryPreset] = useState<{ topic?: string; message?: string }>({});
  const [icOpen, setIcOpen] = useState(Boolean(dossierIntent?.openIc));
  const [imBusy, setImBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const partner = partnerById(p.partnerId);
  const unlocked = !p.restricted || !!ndaAt;

  const cohort = useMemo(() => {
    const filtered = runFilters(live, filters, { shortlist }).results;
    return filtered.some((x) => x.id === p.id) ? filtered : live;
  }, [live, filters, shortlist, p.id]);
  const cohortIdx = cohort.findIndex((x) => x.id === p.id);
  const prevAsset = cohort.length > 1 && cohortIdx >= 0 ? cohort[(cohortIdx - 1 + cohort.length) % cohort.length] : null;
  const nextAsset = cohort.length > 1 && cohortIdx >= 0 ? cohort[(cohortIdx + 1) % cohort.length] : null;

  useEffect(() => {
    if (!dossierIntent) return;
    if (dossierIntent.loupeMode) setLoupeMode(dossierIntent.loupeMode);
    if (dossierIntent.openIc) setIcOpen(true);
    clearDossierIntent();
  }, [dossierIntent, clearDossierIntent]);

  const uw = useMemo(() => evaluateReverseUnderwriting(p), [p]);
  const [uwCommentary, setUwCommentary] = useState<string>(uw.headline);

  useEffect(() => {
    setUwCommentary(uw.headline);
    if (!uw.offMandate) return;
    let alive = true;
    fetch("/api/underwrite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fallbackHeadline: uw.headline,
        provider: aiProvider,
        factPack: {
          asset: p.name,
          city: p.city,
          currency: p.currency,
          askingPrice: money(p.askingPrice, p.currency),
          niyPct: p.niy,
          targetNiyPct: uw.targetNIY,
          indicativePrice: money(uw.indicativePrice, p.currency),
          discountPct: uw.discountPct,
          baseExitYieldPct: uw.baseExitYield,
          irrAtIndicativePct: uw.irrAtIndicative,
          irrAtAskingPct: uw.irrAtAsking,
          rentGrowthPct: uw.rentGrowthPct,
          reasons: uw.reasons,
        },
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!alive || !data || typeof data.commentary !== "string" || !data.commentary.trim()) return;
        setUwCommentary(data.commentary);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [p.id, p.name, p.city, p.currency, p.askingPrice, p.niy, uw]);

  useEffect(() => {
    markViewed(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (enquire || icOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") close();
      else if (e.key === "[" && prevAsset) openDossier(prevAsset.id);
      else if (e.key === "]" && nextAsset) openDossier(nextAsset.id);
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enquire, icOpen, prevAsset?.id, nextAsset?.id]);

  const similar = useMemo(
    () =>
      live
        .filter((x) => x.id !== p.id)
        .map((x) => ({ x, s: (x.assetClass === p.assetClass ? 2 : 0) + (x.region === p.region ? 1.5 : 0) - Math.abs(x.niy - p.niy) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .map((r) => r.x),
    [live, p],
  );

  const im = async () => {
    setImBusy(true);
    try {
      await downloadIM(p, { ndaSigned: unlocked });
      logIm(p);
      notify("Investment Memorandum downloaded", `${p.name} | PDF`);
    } finally {
      setImBusy(false);
    }
  };

  const refCode = `KF-${p.region.slice(0, 2).toUpperCase()}-${String(Math.abs([...p.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) % 900 + 100)}`;
  const floodLevel = p.climate.floodBand === "High" ? 0.72 : p.climate.floodBand === "Medium" ? 0.48 : 0.22;
  const heatIntensity = Math.min(1, Math.max(0.15, p.climate.heatStressDays2050 / 55));

  const openEnquiry = (preset?: { topic?: string; message?: string }) => {
    setEnquiryPreset(preset ?? {});
    setEnquire(true);
  };

  return (
    <motion.div
      className="fixed inset-0 z-[60] bg-limewash"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 18 }}
      transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
      role="dialog"
      aria-modal
      aria-label={`${p.name} — investment dossier`}
    >
      <div ref={scroller} className="thin-scroll h-full overflow-y-auto overflow-x-clip" data-lenis-prevent>
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-stone bg-limewash/95 px-[var(--gutter)] py-3 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <PillButton variant="soft" size="sm" onClick={close}>
              <span>←</span>
              <span>Back</span>
            </PillButton>
            {prevAsset && nextAsset && (
              <div className="hidden items-center gap-1 rounded-full border border-stone/80 bg-white/80 px-1.5 py-0.5 sm:flex">
                <button
                  type="button"
                  onClick={() => openDossier(prevAsset.id)}
                  title={`Previous: ${prevAsset.name} ([)`}
                  aria-label="Previous property"
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium text-charcoal transition-colors hover:bg-plaster hover:text-crimson"
                >
                  ←
                </button>
                <span className="tnum px-1 text-[10.5px] text-stone-500">
                  {String(cohortIdx + 1).padStart(2, "0")}/{String(cohort.length).padStart(2, "0")}
                </span>
                <button
                  type="button"
                  onClick={() => openDossier(nextAsset.id)}
                  title={`Next: ${nextAsset.name} (])`}
                  aria-label="Next property"
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium text-charcoal transition-colors hover:bg-plaster hover:text-crimson"
                >
                  →
                </button>
              </div>
            )}
          </div>

          <div className="hidden items-center gap-4 md:flex">
            <Logo tone="crimson" height={19} />
            <span className="h-3.5 w-px bg-stone" />
            <span className="label text-stone-500">
              {refCode} | {REGION_LABEL[p.region]} | {CLASS_LABEL[p.assetClass]}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <ShareColleagueButton p={p} />
            <PillButton variant="surface" size="sm" active={comparing} activeTone="crimson" onClick={() => toggleCompare(p.id)}>
              {comparing ? "✓ Compare" : "+ Compare"}
            </PillButton>
            <PillButton variant="surface" size="sm" active={shortlisted} activeTone="obsidian" onClick={() => toggleShortlist(p)}>
              {shortlisted ? "✓ Saved" : "Shortlist"}
            </PillButton>
          </div>
        </div>

        <section className="grid gap-0 lg:grid-cols-12">
          <div className="relative lg:col-span-7" data-cursor={crossed ? "Photo" : loupeMode === "climate" ? "Climate" : "X-Ray"}>
            <div className="relative h-[56svh] bg-obsidian lg:sticky lg:top-[57px] lg:h-[calc(100svh-57px)]">
              <PlateGL
                src={p.image}
                alt={`${p.name}, ${p.city}`}
                dusk={dusk}
                loupe
                loupeMode={loupeMode}
                floodLevel={floodLevel}
                heatIntensity={heatIntensity}
                onCross={setCrossed}
                className="absolute inset-0 h-full w-full"
                priority
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/55 via-transparent to-obsidian/15" />

              <AnimatePresence mode="wait">
                {loupeMode === "climate" ? (
                  <motion.div
                    key="climate-callouts"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
                    className="pointer-events-none absolute inset-x-[var(--gutter)] top-6 z-10 max-w-[460px]"
                  >
                    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-limewash/20 bg-obsidian/84 text-limewash shadow-ambient backdrop-blur-md">
                      <div className="border-b border-r border-limewash/15 px-4 py-3">
                        <div className="label text-[9.5px] text-limewash/60">Flood exposure</div>
                        {p.climate.floodBand === "High" ? (
                          <div className="mt-1 inline-block rounded-full bg-crimson px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-white">
                            Flood: High
                          </div>
                        ) : (
                          <div className="figure mt-1 text-[15px] font-medium text-white">
                            Flood: {p.climate.floodBand}
                          </div>
                        )}
                        <div className="mt-0.5 text-[10.5px] text-limewash/65">
                          Physical score {p.climate.physicalRiskScore}/100
                        </div>
                      </div>
                      <div className="border-b border-limewash/15 px-4 py-3">
                        <div className="label text-[9.5px] text-limewash/60">Thermal projection</div>
                        <div className="figure mt-1 text-[15px] font-medium text-white">
                          +{p.climate.heatStressDays2050} heat days by 2050
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-limewash/65">RCP 4.5 urban island model</div>
                      </div>
                      <div className="border-r border-limewash/15 px-4 py-3">
                        <div className="label text-[9.5px] text-limewash/60">Decarbonisation path</div>
                        <div className="figure mt-1 text-[14.5px] font-medium text-white">
                          EPC {p.climate.epcPath}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-limewash/65">2026 to 2035 trajectory</div>
                      </div>
                      <div className="px-4 py-3">
                        <div className="label text-[9.5px] text-limewash/60">CRREM 1.5°C pathway</div>
                        {p.climate.crremStrandingYear ? (
                          <div className="mt-1 inline-block rounded-full border border-crimson/70 bg-crimson/25 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-white">
                            STRANDED {p.climate.crremStrandingYear}
                          </div>
                        ) : (
                          <div className="figure mt-1 text-[14px] font-medium text-white">
                            CRREM-aligned to 2050
                          </div>
                        )}
                        <div className="mt-0.5 text-[10.5px] text-limewash/65">
                          {p.climate.crremStrandingYear ? "Capex retrofit required" : "No retrofit stranding"}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 inline-block rounded-full border border-limewash/20 bg-obsidian/70 px-3 py-1 text-[10px] uppercase tracking-[0.08em] text-limewash/75 backdrop-blur-md">
                      Illustrative climate model | sample data
                    </div>
                  </motion.div>
                ) : (
                  crossed && (
                    <motion.div
                      key="structure-callouts"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.45, ease: [0.19, 1, 0.22, 1] }}
                      className="pointer-events-none absolute inset-x-[var(--gutter)] top-8 z-10 grid grid-cols-2 gap-3 sm:max-w-[440px]"
                    >
                      {[
                        { k: "Net Initial Yield", v: pct(p.niy), sub: `${p.tenure} | ${p.areaBasis}`, accent: true },
                        {
                          k: "Passing vs ERV",
                          v: unlocked ? `${money(p.confidential.passingRent, p.currency, { decimals: 1 })} / ${money(p.confidential.erv, p.currency, { decimals: 1 })}` : "NDA Required",
                          sub: unlocked ? `+${Math.round(((p.confidential.erv - p.confidential.passingRent) / Math.max(1, p.confidential.passingRent)) * 100)}% reversion` : "Execute NDA to reveal",
                        },
                        { k: "WAULT & Occupancy", v: `${years(p.waultYears)} | ${p.occupancy}%`, sub: `${p.tenantsCount} ${p.tenantsCount === 1 ? "occupier" : "occupiers"}` },
                        { k: "ESG & Efficiency", v: p.esg.rating, sub: `EPC ${p.esg.epc} | ${area(p, { short: true })}` },
                      ].map((d, idx) => (
                        <motion.div
                          key={d.k}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.4, delay: idx * 0.06, ease: [0.19, 1, 0.22, 1] }}
                          className="border border-limewash/20 bg-obsidian/82 px-3.5 py-2.5 text-limewash"
                        >
                          <div className="label text-[9.5px] text-limewash/55">{d.k}</div>
                          <div className={`figure mt-1 text-[15px] font-medium ${d.accent ? "text-crimson" : "text-white"}`}>{d.v}</div>
                          <div className="mt-0.5 truncate text-[10.5px] text-limewash/65">{d.sub}</div>
                        </motion.div>
                      ))}
                    </motion.div>
                  )
                )}
              </AnimatePresence>

              <div className="absolute bottom-5 left-[var(--gutter)] right-[var(--gutter)] flex flex-wrap items-center justify-between gap-2.5 text-limewash" data-plate-ignore>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-limewash/20 bg-obsidian/55 px-3.5 py-1.5 text-[11px] font-medium text-limewash/90 backdrop-blur-md">
                    {crossed ? "Hold to return" : loupeMode === "climate" ? "Move or hold for Climate 2050" : "Hold for X-Ray"}
                  </span>
                  <div className="inline-flex overflow-hidden rounded-full border border-limewash/25 bg-obsidian/65 p-0.5 backdrop-blur-md" role="group" aria-label="Loupe inspection mode">
                    <button
                      type="button"
                      onClick={() => setLoupeMode("structure")}
                      className={`rounded-full px-3 py-1 text-[10.5px] font-medium uppercase tracking-[0.07em] transition-colors ${
                        loupeMode === "structure" ? "bg-limewash text-charcoal" : "text-limewash/75 hover:text-white"
                      }`}
                    >
                      Structure
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoupeMode("climate")}
                      className={`rounded-full px-3 py-1 text-[10.5px] font-medium uppercase tracking-[0.07em] transition-colors ${
                        loupeMode === "climate" ? "bg-crimson text-white" : "text-limewash/75 hover:text-white"
                      }`}
                    >
                      Climate 2050
                    </button>
                  </div>
                </div>
                <SegmentedPills
                  layoutId={`dossier-light-${p.id}`}
                  size="xs"
                  tone="dark"
                  value={dusk ? "dusk" : "day"}
                  onChange={(v) => setDusk(v === "dusk")}
                  options={[
                    { id: "day", label: "Day" },
                    { id: "dusk", label: "Dusk" },
                  ]}
                />
              </div>
            </div>
          </div>

          <aside className="px-[var(--gutter)] pb-14 pt-8 lg:col-span-5 lg:pl-10">
            <div className="label text-crimson">{refCode}</div>
            <h1 className="display mt-2 text-[clamp(2.3rem,3.8vw,3.6rem)] leading-[1.06] text-charcoal">{p.name}</h1>
            <p className="mt-2.5 text-[15px] leading-snug text-steel">{p.descriptor}</p>
            <div className="label label-light mt-2.5 text-stone-500">
              {p.district}, {p.city}, {p.country} | {coords(p.lat, p.lng)}
            </div>

            <dl className="mt-7 grid grid-cols-2 border-t border-stone">
              <Spec k="Asking price" v={displayMoney(p.askingPrice, p.currency, reporting)} sub={reporting !== "native" && reporting !== p.currency ? money(p.askingPrice, p.currency) : undefined} />
              <Spec k="Net initial yield" v={pct(p.niy)} accent />
              <Spec k={p.incomeProducing ? "Net income p.a." : "Net income on practical completion"} v={displayMoney(p.netIncome, p.currency, reporting, 2)} />
              <Spec k={`Size (${p.areaBasis})`} v={area(p, { short: true })} sub={area(p, { both: true }).split(" | ")[1]} />
              <Spec k="Asset class" v={CLASS_LABEL[p.assetClass]} sub={p.sector} />
              <Spec k="Tenure" v={p.tenure} sub={p.tenureDetail} />
              <Spec k="WAULT" v={years(p.waultYears)} sub={`${p.tenantsCount} ${p.tenantsCount === 1 ? "occupier" : "occupiers"}`} />
              <Spec k="Occupancy & ESG" v={`${p.occupancy}% | EPC ${p.esg.epc}`} sub={`${p.esg.rating} | ${p.incomeProducing ? "Income-producing" : "Pre-let"}`} />
            </dl>

            <DealTracker p={p} ndaSigned={unlocked} imDownloaded={!!imAt} />

            <div className="mt-8">
              <SegmentedPills
                layoutId="dossier-tab-pill"
                value={tab}
                onChange={(v) => setTab(v as "summary" | "highlights" | "data")}
                options={[
                  { id: "summary", label: "Summary" },
                  { id: "highlights", label: "Highlights" },
                  { id: "data", label: `Data room | ${unlocked ? "open" : "locked"}` },
                ]}
              />
            </div>

            <div className="min-h-[180px] pt-5">
              <AnimatePresence mode="wait">
                {tab === "summary" && (
                  <motion.p key="summary" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.28 }} className="text-[15px] leading-[1.65] text-charcoal/90">
                    {p.summary}
                  </motion.p>
                )}
                {tab === "highlights" && (
                  <motion.ol key="highlights" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.28 }} className="space-y-3">
                    {p.highlights.map((h, i) => (
                      <li key={h} className="flex gap-4 border-b border-stone/70 pb-3">
                        <span className="figure text-[16px] font-medium text-crimson">{String(i + 1).padStart(2, "0")}</span>
                        <span className="text-[14.5px] leading-snug">{h}</span>
                      </li>
                    ))}
                  </motion.ol>
                )}
                {tab === "data" && (
                  <motion.div key="data" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.28 }}>
                    <DataRoom p={p} unlocked={unlocked} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {uw.offMandate && (
              <section
                aria-label="Reverse underwriting analysis"
                className="mt-7 rounded-2xl border border-stone/80 bg-white/95 p-5 shadow-pill"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
                  <span className="label text-crimson">What would make this a yes?</span>
                  <span className="text-[11px] font-medium text-stone-500">10-year DCF</span>
                </div>

                <p className="text-[14.5px] font-medium leading-relaxed text-charcoal">
                  {uwCommentary}
                </p>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {uw.reasons.map((r) => (
                    <span
                      key={r}
                      className="inline-flex rounded-full border border-stone/75 bg-plaster/75 px-3 py-1 text-[11px] text-steel"
                    >
                      {r}
                    </span>
                  ))}
                </div>

                <div className="mt-4 overflow-x-auto rounded-xl border border-stone/65 bg-plaster/45 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between text-[10.5px] font-medium uppercase tracking-[0.07em] text-stone-500">
                    <span>Unlevered 10-yr IRR sensitivity</span>
                    <span className="tnum text-charcoal">Target ≥ {uw.targetIRR.toFixed(1)}%</span>
                  </div>
                  <table className="w-full border-separate border-spacing-y-1 text-[12px]">
                    <thead>
                      <tr className="text-stone-500">
                        <th className="pb-1.5 text-left text-[10.5px] font-medium uppercase tracking-[0.06em]">Exit / Price</th>
                        {uw.grid.discounts.map((d) => (
                          <th key={d} className="tnum pb-1.5 text-right text-[11px] font-medium">
                            {d === 0 ? "Asking" : `${d}%`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {uw.grid.rows.map((row, ri) => (
                        <tr key={uw.grid.exitYields[ri]}>
                          <td className="tnum py-1.5 pr-2 text-left font-medium text-charcoal">
                            {pct(uw.grid.exitYields[ri])}
                          </td>
                          {row.map((cell) => (
                            <td key={cell.discountPct} className="tnum py-1 pl-1 text-right">
                              <span
                                className={`inline-block rounded-lg px-2 py-1 transition-colors ${
                                  cell.meetsTarget
                                    ? "bg-crimson/12 font-semibold text-crimson"
                                    : "text-steel"
                                }`}
                              >
                                {cell.irr.toFixed(1)}%
                              </span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11.5px] text-stone-500">
                    6.8% purchaser costs | {uw.rentGrowthPct}% p.a. growth
                  </span>
                  <PillButton
                    variant="crimson"
                    size="md"
                    onClick={() =>
                      openEnquiry({
                        topic: "Pricing & process",
                        message: `Indicative off-mandate offer for ${p.name} (${refCode}): Meridian Sovereign Partners can progress subject to indicative pricing around ${money(uw.indicativePrice, p.currency)} (${uw.discountPct}% vs asking, clearing our ${pct(uw.targetNIY)} target NIY and ${pct(uw.irrAtIndicative)} 10-year unlevered IRR at ${pct(uw.baseExitYield)} exit). Please advise on vendor price flexibility.`,
                      })
                    }
                  >
                    <span>Request indicative offer at {money(uw.indicativePrice, p.currency)}</span>
                    <span>→</span>
                  </PillButton>
                </div>
              </section>
            )}

            <div className="mt-6 space-y-3">
              <HoldButton
                label={p.restricted ? "Sign NDA | unlock data room" : "Request data-room access"}
                doneLabel={p.restricted ? `NDA executed ✓ ${ndaAt ? new Date(ndaAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}` : "Data room open"}
                done={unlocked && (!!ndaAt || !p.restricted)}
                onComplete={async () => {
                  try {
                    await fetch("/api/nda", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ propertyId: p.id }),
                    });
                  } catch {
                    // keep going with local state if offline
                  }
                  signNda(p);
                  setTab("data");
                  notify("NDA executed", `Data room unlocked — ${p.name}`);
                }}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <PillButton variant="surface" size="lg" onClick={im} disabled={imBusy} className="w-full justify-between">
                  <span>{imBusy ? "Preparing…" : "Download IM"}</span>
                  <span className="text-stone-500">{imAt ? "✓" : "PDF"}</span>
                </PillButton>
                <PillButton variant="surface" size="lg" onClick={() => setIcOpen(true)} className="w-full justify-between">
                  <span>Investment Committee</span>
                  <span className="text-crimson">3 voices</span>
                </PillButton>
              </div>
              <PillButton variant="crimson" size="lg" onClick={() => openEnquiry()} className="w-full justify-between">
                <span>Speak to advisor</span>
                <span>→</span>
              </PillButton>
            </div>

            <div className="mt-8 flex items-center gap-4 border-t border-stone pt-5">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-charcoal text-limewash">
                <span className="text-[13px] font-medium tracking-[0.06em]">{partner.initials}</span>
              </span>
              <div>
                <div className="serif text-[17px] leading-tight">{partner.name}</div>
                <div className="text-[12px] text-stone-500">
                  {partner.title} | {partner.office}
                </div>
              </div>
            </div>

            <DossierAnalyticsTabs p={p} live={live} reporting={reporting} />
          </aside>
        </section>

        <section className="grid gap-[2px] bg-stone md:grid-cols-2">
          {p.gallery.slice(1).map((g, i) => (
            <motion.div
              key={g}
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{ duration: 0.65 }}
              className="group relative aspect-[4/3] overflow-hidden bg-sunken"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={g}
                alt={`${p.name} — detail ${i + 1}`}
                loading="eager"
                className="h-full w-full object-cover transition-transform duration-[1.4s] ease-[cubic-bezier(.19,1,.22,1)] group-hover:scale-[1.04]"
              />
              <span className="absolute bottom-3 left-3 rounded-full bg-limewash/92 px-3 py-1 text-[11px] font-medium text-charcoal backdrop-blur-sm">
                Plate {String(i + 2).padStart(2, "0")} | {i === 0 ? "Interior" : "Detail"}
              </span>
            </motion.div>
          ))}
        </section>

        <section className="relative overflow-hidden bg-obsidian text-limewash">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-28" />
          <div className="absolute inset-0 bg-gradient-to-br from-obsidian/92 via-obsidian/75 to-obsidian/80" />
          <div className="relative grid gap-12 px-[var(--gutter)] py-20 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)] lg:items-end lg:py-28">
            <div>
              <div className="label text-crimson">Investment thesis</div>
              <ul className="mt-6 space-y-4">
                {p.highlights.map((h, i) => (
                  <motion.li
                    key={h}
                    className="flex items-baseline gap-5 border-b border-limewash/15 pb-4"
                    initial={{ opacity: 0, x: -18 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.7, delay: i * 0.08, ease: [0.19, 1, 0.22, 1] }}
                  >
                    <span className="label text-crimson">{String(i + 1).padStart(2, "0")}</span>
                    <span className="display text-[clamp(1.35rem,2.3vw,2.2rem)] leading-[1.14] text-limewash">{h}</span>
                  </motion.li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col justify-between gap-8 border-t border-limewash/20 pt-6 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
              <div>
                <div className="label text-limewash/55">Credentials</div>
                <p className="mt-3 text-[14.5px] leading-relaxed text-limewash/85">
                  {p.esg.note}. Built {p.yearBuilt}.
                </p>
              </div>
              <div>
                <PillButton variant="glass" size="lg" onClick={() => openEnquiry()}>
                  Request information →
                </PillButton>
              </div>
            </div>
          </div>
        </section>

        <section className="relative overflow-x-clip bg-plaster pb-28 pt-16">
          <div className="mx-auto flex flex-col items-center px-[var(--gutter)]">
            <div className="w-[min(620px,82vw)]">
              <ArchText text="Similar opportunities" size={22} />
            </div>
            <div className="mt-1 grid h-12 w-12 place-items-center rounded-full border border-stone/80 bg-limewash shadow-pill">
              <KFMark size={22} tone="crimson" animate />
            </div>
          </div>
          <div className="dim-group mx-auto mt-10 grid max-w-[1500px] gap-x-7 gap-y-12 px-[var(--gutter)] md:grid-cols-3">
            {similar.map((s, i) => (
              <div key={s.id} onClickCapture={() => scroller.current?.scrollTo({ top: 0, behavior: "smooth" })}>
                <PropertyCard p={s} index={i} />
              </div>
            ))}
          </div>
          <div className="mx-auto mt-12 max-w-[1500px] px-[var(--gutter)]">
            <SampleNote />
          </div>
        </section>
      </div>
      <EnquiryModal
        open={enquire}
        onClose={() => setEnquire(false)}
        p={p}
        initialTopic={enquiryPreset.topic}
        initialMessage={enquiryPreset.message}
      />
      <ICPanel open={icOpen} onClose={() => setIcOpen(false)} property={p} ndaSigned={unlocked} />
    </motion.div>
  );
}

function Spec({ k, v, sub, accent }: { k: string; v: string; sub?: string; accent?: boolean }) {
  return (
    <div className="border-b border-stone py-3.5 pr-3 odd:border-r odd:pr-4 even:pl-4">
      <dt className="label label-light text-stone-500">{k}</dt>
      <dd className={`figure mt-1 text-[clamp(1.25rem,1.7vw,1.65rem)] font-medium ${accent ? "text-crimson" : "text-charcoal"}`}>{v}</dd>
      {sub && <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-steel">{sub}</div>}
    </div>
  );
}

function DataRoom({ p, unlocked }: { p: Property; unlocked: boolean }) {
  if (!unlocked) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-stone/80 bg-plaster/65 p-5">
        <div className="pointer-events-none select-none space-y-3 opacity-35" aria-hidden>
          <div className="flex justify-between text-[12px]">
            <span className="h-2.5 w-24 rounded-full bg-charcoal/25" />
            <span className="h-2.5 w-16 rounded-full bg-charcoal/25" />
          </div>
          <div className="h-[3px] w-full rounded-full bg-stone/60" />
          <div className="flex justify-between text-[12px]">
            <span className="h-2.5 w-32 rounded-full bg-charcoal/25" />
            <span className="h-2.5 w-16 rounded-full bg-crimson/35" />
          </div>
          <div className="h-[3px] w-full rounded-full bg-stone/60" />
          <div className="mt-4 space-y-2.5 pt-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center justify-between border-t border-stone/60 pt-2.5">
                <span className="h-2.5 w-36 rounded-full bg-charcoal/20" />
                <span className="h-2.5 w-12 rounded-full bg-charcoal/20" />
                <span className="h-2.5 w-14 rounded-full bg-charcoal/20" />
              </div>
            ))}
          </div>
        </div>
        <div className="absolute inset-0 grid place-items-center p-4">
          <div className="shadow-ambient max-w-[310px] rounded-2xl border border-stone bg-limewash px-5 py-4 text-center">
            <div className="label text-crimson">Confidential | NDA Required</div>
            <p className="mt-1.5 text-[13px] leading-snug text-charcoal">
              Execute the NDA below to unlock tenant covenants, rent roll, passing rent, and ERV.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const c = p.confidential;
  const max = Math.max(c.passingRent, c.erv);
  return (
    <div className="relative">
      <div>
        <div className="space-y-2.5">
          {[
            ["Passing rent", c.passingRent],
            ["Estimated rental value", c.erv],
          ].map(([k, v]) => (
            <div key={k as string}>
              <div className="flex justify-between text-[12.5px]">
                <span className="text-steel">{k}</span>
                <span className="tnum font-medium">{money(v as number, p.currency, { decimals: 2 })}</span>
              </div>
              <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-stone/50">
                <motion.div className={`h-full rounded-full ${k === "Passing rent" ? "bg-charcoal" : "bg-crimson"}`} initial={{ width: 0 }} animate={{ width: `${((v as number) / max) * 100}%` }} transition={{ duration: 0.85, ease: [0.19, 1, 0.22, 1] }} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 overflow-x-auto rounded-2xl border border-stone/75 bg-white/90 px-4 py-2 shadow-pill">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="label label-light text-left text-stone-500">
                <th className="py-2 font-normal">Occupier</th>
                <th className="py-2 text-right font-normal">m²</th>
                <th className="py-2 text-right font-normal">Rent p.a.</th>
                <th className="py-2 text-right font-normal">Expiry</th>
              </tr>
            </thead>
            <tbody>
              {c.rentRoll.map((r) => (
                <tr key={r.tenant} className="border-t border-stone/65">
                  <td className="py-2.5 pr-2 font-medium text-charcoal">{r.tenant}</td>
                  <td className="tnum py-2.5 text-right">{r.areaSqm.toLocaleString("en-GB")}</td>
                  <td className="tnum py-2.5 text-right">{money(r.rent, p.currency, { decimals: 2 })}</td>
                  <td className="tnum py-2.5 text-right">{r.expiry}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <IncomeTimeline p={p} />
        <p className="mt-4 text-[13px] leading-relaxed text-charcoal/85">
          <span className="label mr-2 text-crimson">Covenant</span>
          {c.covenant} {c.commentary}
        </p>
      </div>
    </div>
  );
}
