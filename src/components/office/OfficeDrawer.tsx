"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { usePortal, useUI } from "@/lib/store";
import { useBook } from "@/lib/repository";
import { CLIENT, PORTFOLIO } from "@/lib/data/client";
import { ASSET_CLASSES, REGIONS, REGION_LABEL, partnerById } from "@/lib/data/taxonomy";
import { convert, displayMoney, money, type ReportingCurrency } from "@/lib/fx";
import { clock, pct, timeAgo } from "@/lib/format";
import { formatGbpCost, formatLatency, type AiProviderPref } from "@/lib/ai/pricing";
import { recommend } from "@/lib/recommend";
import { downloadShortlistBriefing } from "@/lib/briefing-pdf";
import { Logo, SampleNote } from "../brand/Brand";
import { PillButton, SegmentedPills } from "../ui/PillButton";
import { RollingNumber } from "../ui/RollingNumber";
import type { ActivityKind, AssetClassId } from "@/lib/types";

const TABS = [
  { id: "mandate", label: "Mandate" },
  { id: "portfolio", label: "Portfolio" },
  { id: "activity", label: "Activity" },
  { id: "saved", label: "Saved" },
] as const;

const KIND_LABEL: Record<ActivityKind, string> = {
  login: "Session",
  view: "Viewed",
  shortlist: "Saved",
  unshortlist: "Removed",
  im: "IM",
  nda: "NDA",
  enquiry: "Enquiry",
  search: "Advisor",
  compare: "Compare",
  admin: "Admin",
  ic: "IC Memo",
  share: "Shared",
};

const PREFERRED_COUNTRIES: { value: string; label: string }[] = [
  { value: "United Kingdom", label: "United Kingdom" },
  { value: "Germany", label: "Germany" },
  { value: "Netherlands", label: "Netherlands" },
  { value: "United Arab Emirates", label: "UAE" },
  { value: "France", label: "France" },
  { value: "Singapore", label: "Singapore" },
  { value: "United States", label: "United States" },
  { value: "Australia", label: "Australia" },
];

export function OfficeDrawer() {
  const tab = useUI((s) => s.office);
  const setTab = useUI((s) => s.setOffice);

  useEffect(() => {
    if (!tab) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTab(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, setTab]);

  return (
    <AnimatePresence>
      {tab && (
        <>
          <motion.div
            className="fixed inset-0 z-[65] bg-obsidian/30 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setTab(null)}
          />
          <motion.aside
            className="shadow-ambient fixed bottom-0 right-0 top-0 z-[66] flex w-full max-w-[580px] flex-col bg-limewash text-charcoal"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.55, ease: [0.19, 1, 0.22, 1] }}
            role="dialog"
            aria-modal
            aria-label="Private Office"
          >
            <header className="border-b border-stone/80 px-7 pb-5 pt-6">
              <div className="mb-5 flex items-center justify-between">
                <Logo tone="crimson" height={19} />
                <PillButton variant="soft" size="xs" onClick={() => setTab(null)} aria-label="Close">
                  Close
                </PillButton>
              </div>
              <div className="flex items-center gap-3.5">
                <span
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-charcoal text-limewash ring-1 ring-bronze/35"
                  aria-label={`${CLIENT.name} crest`}
                >
                  <svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
                    <polygon points="18,3 33,18 18,33 3,18" fill="none" stroke="#9C7A4E" strokeWidth="1.2" opacity="0.85" />
                    <path d="M10.5 23V13l4.2 5.4L18.9 13v10M25.5 14.5c-.9-.9-2.7-1.1-3.6-.1-.8.9-.4 2.1 1.4 2.7 1.8.6 2.8 1.5 2.4 3.2-.4 1.6-2.4 2.3-4.3 1.3" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <div className="serif text-[21px] leading-tight">{CLIENT.name}</div>
                  <div className="mt-0.5 text-[12px] text-stone-500">{CLIENT.descriptor}</div>
                </div>
              </div>
              <div className="mt-5">
                <SegmentedPills
                  layoutId="office-tab-pill"
                  value={tab}
                  onChange={(t) => setTab(t)}
                  options={TABS.map((t) => ({ id: t.id, label: t.label }))}
                />
              </div>
            </header>

            <div className="thin-scroll flex-1 overflow-y-auto px-7 py-7" data-lenis-prevent>
              {tab === "mandate" && <Mandate />}
              {tab === "portfolio" && <Portfolio />}
              {tab === "activity" && <Activity />}
              {tab === "saved" && <Saved />}
              <div className="mt-10 border-t border-stone/60 pt-4">
                <SampleNote />
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function Mandate() {
  const rm = partnerById(CLIENT.relationshipManagerId);
  const { live } = useBook();
  const shortlist = usePortal((s) => s.shortlist);
  const recent = usePortal((s) => s.recent);
  const searches = usePortal((s) => s.searches);
  const ims = usePortal((s) => s.ims);
  const mandateRegions = usePortal((s) => s.mandateRegions);
  const mandateCountries = usePortal((s) => s.mandateCountries);
  const mandateClasses = usePortal((s) => s.mandateClasses);
  const mandateStrategies = usePortal((s) => s.mandateStrategies ?? CLIENT.mandate.strategies);
  const mandateTargetNiy = usePortal((s) => s.mandateTargetNiy);
  const mandateLotMinGBP = usePortal((s) => s.mandateLotMinGBP ?? CLIENT.mandate.lotMinGBP);
  const mandateLotMaxGBP = usePortal((s) => s.mandateLotMaxGBP);
  const toggleMandateRegion = usePortal((s) => s.toggleMandateRegion);
  const toggleMandateCountry = usePortal((s) => s.toggleMandateCountry);
  const toggleMandateClass = usePortal((s) => s.toggleMandateClass);
  const toggleMandateStrategy = usePortal((s) => s.toggleMandateStrategy);
  const setMandateTargetNiy = usePortal((s) => s.setMandateTargetNiy);
  const setMandateLotMinGBP = usePortal((s) => s.setMandateLotMinGBP);
  const setMandateLotMaxGBP = usePortal((s) => s.setMandateLotMaxGBP);
  const reporting = usePortal((s) => s.reporting);
  const setReporting = usePortal((s) => s.setReporting);
  const presentationMode = usePortal((s) => s.presentationMode);
  const setPresentationMode = usePortal((s) => s.setPresentationMode);
  const aiProvider = usePortal((s) => s.aiProvider ?? "auto");
  const setAiProvider = usePortal((s) => s.setAiProvider);
  const resetDemo = usePortal((s) => s.resetDemo);
  const openDossier = useUI((s) => s.openDossier);
  const notify = useUI((s) => s.notify);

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

  return (
    <div className="space-y-9">
      <section>
        <div className="label text-stone-500">Recommended for {CLIENT.short}</div>
        <ul className="mt-3 divide-y divide-stone/70 border-y border-stone/80">
          {recs.map((r) => (
            <li key={r.property.id}>
              <button onClick={() => openDossier(r.property.id)} className="group flex w-full items-center gap-4 py-3.5 text-left">
                <span className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-sunken">
                  <Image src={r.property.image} alt="" fill sizes="64px" className="object-cover transition-transform duration-700 group-hover:scale-105" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="serif block truncate text-[16.5px] leading-tight transition-colors group-hover:text-crimson">
                    {r.property.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-steel">
                    {r.property.city} | {money(r.property.askingPrice, r.property.currency)}
                  </span>
                </span>
                <span className="figure shrink-0 text-[17px] font-medium text-crimson">{pct(r.property.niy)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-5">
        <div className="label text-stone-500">Investment preferences</div>

        <div>
          <div className="mb-2 text-[12px] text-steel">Regions</div>
          <div className="flex flex-wrap gap-1.5">
            {REGIONS.map((r) => (
              <PillButton
                key={r.id}
                variant="surface"
                size="xs"
                active={mandateRegions.includes(r.id)}
                activeTone="obsidian"
                onClick={() => toggleMandateRegion(r.id)}
              >
                {r.label}
              </PillButton>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 text-[12px] text-steel">Countries</div>
          <div className="flex flex-wrap gap-1.5">
            {PREFERRED_COUNTRIES.map((country) => (
              <PillButton
                key={country.value}
                variant="surface"
                size="xs"
                active={mandateCountries.includes(country.value)}
                activeTone="obsidian"
                onClick={() => toggleMandateCountry(country.value)}
              >
                {country.label}
              </PillButton>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 text-[12px] text-steel">Sectors</div>
          <div className="flex flex-wrap gap-1.5">
            {ASSET_CLASSES.filter((c) => c.id !== "all").map((c) => (
              <PillButton
                key={c.id}
                variant="surface"
                size="xs"
                active={mandateClasses.includes(c.id as AssetClassId)}
                activeTone="crimson"
                onClick={() => toggleMandateClass(c.id as AssetClassId)}
              >
                {c.short}
              </PillButton>
            ))}
          </div>
        </div>

        <div className="space-y-4 pt-1">
          <div>
            <div className="mb-2 text-[12px] text-steel">Investment strategies</div>
            <div className="flex flex-wrap gap-1.5">
              {["Core-plus", "Income with reversion", "Logistics & digital infrastructure", "Core income", "Value-add"].map((st) => (
                <PillButton
                  key={st}
                  variant="surface"
                  size="xs"
                  active={mandateStrategies.includes(st)}
                  activeTone="obsidian"
                  onClick={() => toggleMandateStrategy(st)}
                >
                  {st}
                </PillButton>
              ))}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-[12px] text-steel">Target yield</div>
              <div className="flex flex-wrap gap-1.5">
                {[5.0, 5.5, 5.75, 6.25, 6.75].map((y) => (
                  <PillButton
                    key={y}
                    variant="surface"
                    size="xs"
                    active={mandateTargetNiy === y}
                    activeTone="crimson"
                    onClick={() => setMandateTargetNiy(y)}
                  >
                    {y.toFixed(2)}%
                  </PillButton>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 text-[12px] text-steel">
                Lot size range ({money(mandateLotMinGBP, "GBP", { decimals: 0 })} to {money(mandateLotMaxGBP, "GBP", { decimals: 0 })})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[25_000_000, 50_000_000, 100_000_000].map((floor) => (
                  <PillButton
                    key={`min-${floor}`}
                    variant="surface"
                    size="xs"
                    active={mandateLotMinGBP === floor}
                    activeTone="crimson"
                    onClick={() => setMandateLotMinGBP(floor)}
                  >
                    Min {money(floor, "GBP", { decimals: 0 })}
                  </PillButton>
                ))}
                {[150_000_000, 250_000_000, 350_000_000, 500_000_000].map((cap) => (
                  <PillButton
                    key={`max-${cap}`}
                    variant="surface"
                    size="xs"
                    active={mandateLotMaxGBP === cap}
                    activeTone="obsidian"
                    onClick={() => setMandateLotMaxGBP(cap)}
                  >
                    Max {money(cap, "GBP", { decimals: 0 })}
                  </PillButton>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 border-t border-stone/75 pt-6 sm:grid-cols-2">
        <div>
          <div className="label text-stone-500">Investment team</div>
          <ul className="mt-3 space-y-2 text-[13.5px]">
            {CLIENT.team.map((t) => (
              <li key={t.name}>
                <span className="font-medium text-charcoal">{t.name}</span>
                <span className="block text-[12px] text-steel">{t.role}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="label text-stone-500">Relationship manager</div>
          <div className="mt-3 flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-crimson text-white">
              <span className="text-[12px] font-medium tracking-[0.06em]">{rm.initials}</span>
            </span>
            <div className="text-[13.5px]">
              <div className="font-medium text-charcoal">{rm.name}</div>
              <div className="text-[12px] text-steel">{rm.title}</div>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-5 border-t border-stone/75 pt-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label mb-2.5 text-stone-500">Reporting currency</div>
            <SegmentedPills<ReportingCurrency>
              layoutId="office-currency"
              value={reporting}
              onChange={setReporting}
              options={[
                { id: "native", label: "Native" },
                { id: "GBP", label: "GBP" },
                { id: "USD", label: "USD" },
                { id: "EUR", label: "EUR" },
              ]}
            />
          </div>
          <div>
            <div className="label mb-2.5 text-stone-500">AI Advisor engine</div>
            <SegmentedPills<AiProviderPref>
              layoutId="office-ai-provider"
              value={aiProvider === "openai" ? "auto" : aiProvider}
              onChange={(p) => {
                setAiProvider(p);
                notify(
                  "AI engine updated",
                  p === "auto"
                    ? "OpenAI primary with automatic Gemini failover."
                    : p === "gemini"
                      ? "Routed directly to Gemini failover engine."
                      : "Running local deterministic engine offline.",
                );
              }}
              options={[
                { id: "auto", label: "OpenAI → Gemini" },
                { id: "gemini", label: "Gemini" },
                { id: "local", label: "Offline" },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PillButton
            variant="surface"
            size="xs"
            active={presentationMode}
            activeTone="obsidian"
            onClick={() => {
              const next = !presentationMode;
              setPresentationMode(next);
              notify(next ? "Presentation mode on" : "Presentation mode off", next ? "Custom cursor & magnetic effects disabled." : "Full motion restored.");
            }}
          >
            {presentationMode ? "Presentation mode: On" : "Presentation mode"}
          </PillButton>
          <PillButton
            variant="soft"
            size="xs"
            onClick={() => {
              resetDemo();
              fetch("/api/nda", { method: "DELETE" }).catch(() => {});
              notify("Demo reset", "Session preferences and activity restored.");
            }}
          >
            Reset demo
          </PillButton>
        </div>
      </section>
    </div>
  );
}

function Portfolio() {
  const reporting = usePortal((s) => s.reporting);
  const kpiCur = reporting === "native" ? "GBP" : reporting;
  const [hoverYr, setHoverYr] = useState<number | null>(null);
  const rows = PORTFOLIO.map((h) => ({
    ...h,
    valCur: convert(h.valuation, h.currency, kpiCur),
    costCur: convert(h.acquisitionPrice, h.currency, kpiCur),
    incCur: convert(h.income, h.currency, kpiCur),
  }));
  const totVal = rows.reduce((s, r) => s + r.valCur, 0);
  const totCost = rows.reduce((s, r) => s + r.costCur, 0);
  const totInc = rows.reduce((s, r) => s + r.incCur, 0);
  const bySector = group(rows, (r) => r.sector, (r) => r.valCur);
  const byRegion = group(rows, (r) => REGION_LABEL[r.region], (r) => r.valCur);
  const yearsArr = Array.from({ length: 2041 - 2027 + 1 }, (_, i) => 2027 + i);
  const expiry = yearsArr.map((y) => {
    const matching = rows.filter((r) => r.leaseExpiry === y);
    return { y, v: matching.reduce((s, r) => s + r.incCur, 0), names: matching.map((r) => r.name) };
  });
  const maxExp = Math.max(1, ...expiry.map((e) => e.v));
  const activeExp = expiry.find((e) => e.y === hoverYr);

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-2 border-y border-stone/80 sm:grid-cols-4">
        {[
          { k: "Valuation", num: totVal, fmt: (n: number) => money(n, kpiCur) },
          { k: "Cost", num: totCost, fmt: (n: number) => money(n, kpiCur) },
          { k: "Net income", num: totInc, fmt: (n: number) => money(n, kpiCur, { decimals: 1 }) },
          { k: "Yield", num: (totInc / totVal) * 100, fmt: (n: number) => pct(n) },
        ].map((item, i) => (
          <div key={item.k} className="border-r border-stone/75 py-3 pr-2 last:border-r-0 [&:not(:first-child)]:pl-3">
            <div className="label label-light text-stone-500">{item.k}</div>
            <div className={`figure mt-1 text-[20px] font-medium ${i === 3 ? "text-crimson" : ""}`}>
              <RollingNumber value={item.num} format={item.fmt} />
            </div>
          </div>
        ))}
      </section>

      <section>
        <div className="label text-stone-500">Current holdings</div>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-stone/75 bg-white/90 px-4 py-1.5 shadow-pill">
          <table className="w-full min-w-[460px] text-[12.5px]">
            <thead>
              <tr className="label label-light text-left text-stone-500">
                <th className="py-2 font-normal">Asset</th>
                <th className="py-2 text-right font-normal">Acquired</th>
                <th className="py-2 text-right font-normal">Valuation</th>
                <th className="py-2 text-right font-normal">Income</th>
                <th className="py-2 text-right font-normal">Yield</th>
                <th className="py-2 text-right font-normal">Expiry</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="border-t border-stone/65">
                  <td className="py-2.5 pr-2">
                    <div className="serif text-[15px] leading-tight">{r.name}</div>
                    <div className="text-[11.5px] text-steel">
                      {r.city} | {r.sector}
                    </div>
                  </td>
                  <td className="tnum py-2.5 text-right">
                    {r.acquired}
                    <div className="text-[11px] text-steel">{displayMoney(r.acquisitionPrice, r.currency, reporting)}</div>
                  </td>
                  <td className="tnum py-2.5 text-right">{displayMoney(r.valuation, r.currency, reporting)}</td>
                  <td className="tnum py-2.5 text-right">{displayMoney(r.income, r.currency, reporting, 1)}</td>
                  <td className="tnum py-2.5 text-right font-medium text-crimson">{pct((r.income / r.valuation) * 100)}</td>
                  <td className="tnum py-2.5 text-right">{r.leaseExpiry}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="flex items-baseline justify-between gap-4">
          <span className="label text-stone-500">Lease expiry profile</span>
          {activeExp && activeExp.v > 0 && (
            <span className="text-[12px] text-crimson">
              {activeExp.y} | {money(activeExp.v, kpiCur, { decimals: 1 })} ({((activeExp.v / totInc) * 100).toFixed(0)}%)
            </span>
          )}
        </div>
        <div className="mt-4 flex h-[120px] items-end gap-1.5 border-b border-stone/80 pb-1" onMouseLeave={() => setHoverYr(null)}>
          {expiry.map((e, idx) => {
            const hPct = e.v > 0 ? Math.max(14, (e.v / maxExp) * 100) : 0;
            const active = hoverYr === e.y;
            return (
              <div
                key={e.y}
                onMouseEnter={() => setHoverYr(e.y)}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              >
                <div className="relative flex w-full flex-1 items-end">
                  <motion.div
                    className={`w-full rounded-t-sm transition-colors duration-200 ${
                      e.v > 0 ? (active ? "bg-crimson" : "bg-charcoal") : "bg-stone/45"
                    }`}
                    initial={{ height: 0 }}
                    animate={{ height: e.v > 0 ? `${hPct}%` : "2px" }}
                    transition={{ duration: 0.65, delay: idx * 0.02, ease: [0.19, 1, 0.22, 1] }}
                  />
                </div>
                <span className={`text-[9.5px] transition-colors ${active ? "font-semibold text-crimson" : "text-steel"}`}>
                  {String(e.y).slice(2)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <Exposure title="Sector allocation" data={bySector} total={totVal} />
        <Exposure title="Regional allocation" data={byRegion} total={totVal} />
      </section>
    </div>
  );
}

function group<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const m = new Map<string, number>();
  rows.forEach((r) => m.set(key(r), (m.get(key(r)) ?? 0) + val(r)));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function Exposure({ title, data, total }: { title: string; data: [string, number][]; total: number }) {
  return (
    <div>
      <div className="label text-stone-500">{title}</div>
      <ul className="mt-3 space-y-2.5">
        {data.map(([k, v], i) => (
          <li key={k}>
            <div className="flex justify-between text-[13px]">
              <span>{k}</span>
              <span className="tnum text-steel">{((v / total) * 100).toFixed(0)}%</span>
            </div>
            <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-stone/45">
              <motion.div
                className={`h-full rounded-full ${i === 0 ? "bg-crimson" : "bg-charcoal"}`}
                initial={{ width: 0 }}
                animate={{ width: `${(v / total) * 100}%` }}
                transition={{ duration: 0.8, delay: i * 0.05, ease: [0.19, 1, 0.22, 1] }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Activity() {
  const { byId } = useBook();
  const activity = usePortal((s) => s.activity);
  const ims = usePortal((s) => Object.keys(s.ims).length);
  const ndas = usePortal((s) => Object.keys(s.nda).length);
  const enquiries = usePortal((s) => s.enquiries);
  const views = activity.filter((a) => a.kind === "view").length;
  const rawShortlist = usePortal((s) => s.shortlist);
  const shortlisted = rawShortlist.filter((id) => {
    const p = byId.get(id);
    return !!p && !p.archived;
  }).length;
  const openDossier = useUI((s) => s.openDossier);
  const aiSession = useUI((s) => s.aiSession);
  const avgLatency = aiSession.queries > 0 ? Math.round(aiSession.totalLatencyMs / aiSession.queries) : 0;

  return (
    <div className="space-y-7">
      <section className="grid grid-cols-3 border-y border-stone/80 sm:grid-cols-5">
        {[
          ["Viewed", views],
          ["Saved", shortlisted],
          ["IMs", ims],
          ["NDAs", ndas],
          ["Enquiries", enquiries.length],
        ].map(([k, v]) => (
          <div key={k} className="border-r border-stone/75 py-3 pl-2 last:border-r-0">
            <div className="label label-light text-stone-500">{k}</div>
            <div className="figure mt-1 text-[21px] font-medium">{v}</div>
          </div>
        ))}
      </section>

      {enquiries.length > 0 && (
        <section>
          <div className="label text-stone-500">Enquiries</div>
          <ul className="mt-2.5 divide-y divide-stone/70 border-y border-stone/80">
            {enquiries.map((e) => {
              const prop = byId.get(e.propertyId);
              const partner = partnerById(e.partnerId);
              return (
                <li key={e.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <button
                      onClick={() => openDossier(e.propertyId)}
                      className="serif text-left text-[15.5px] leading-tight transition-colors hover:text-crimson"
                    >
                      {prop?.name ?? e.propertyId}
                    </button>
                    <span className="shrink-0 text-[11px] font-medium text-crimson">Partner assigned</span>
                  </div>
                  <div className="mt-1 text-[12px] text-steel">
                    {e.topic} | {partner.name} | Ref {e.reference}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between">
          <span className="label text-stone-500">Recent activity</span>
          {activity[0] && <span className="text-[11.5px] text-stone-500">{timeAgo(activity[0].at)}</span>}
        </div>
        <ol className="mt-3 border-t border-stone/80">
          {activity.map((a) => (
            <li key={a.id} className="grid grid-cols-[48px_72px_1fr] gap-3 border-b border-stone/65 py-2.5 text-[13px]">
              <span className="tnum text-steel">{clock(a.at)}</span>
              <span className={`label pt-0.5 ${a.kind === "nda" || a.kind === "enquiry" || a.kind === "im" ? "text-crimson" : "text-stone-500"}`}>
                {KIND_LABEL[a.kind]}
              </span>
              {a.propertyId ? (
                <button onClick={() => openDossier(a.propertyId!)} className="text-left transition-colors hover:text-crimson">
                  {a.label}
                </button>
              ) : (
                <span>{a.label}</span>
              )}
            </li>
          ))}
          {!activity.length && <li className="py-6 text-[13px] text-steel">No activity yet.</li>}
        </ol>
      </section>

      {aiSession.queries > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone/70 pt-3 text-[11.5px] text-steel">
          <span className="label text-stone-500">Advisor usage</span>
          <span className="tnum">
            {aiSession.queries} {aiSession.queries === 1 ? "query" : "queries"} | avg {formatLatency(avgLatency)} |{" "}
            <span className="font-medium text-charcoal">{formatGbpCost(aiSession.totalCostGbp)} est.</span>
          </span>
        </div>
      )}
    </div>
  );
}

function Saved() {
  const { byId } = useBook();
  const shortlist = usePortal((s) => s.shortlist);
  const recent = usePortal((s) => s.recent);
  const compare = usePortal((s) => s.compare);
  const toggleCompare = usePortal((s) => s.toggleCompare);
  const openDossier = useUI((s) => s.openDossier);
  const setCompareOpen = useUI((s) => s.setCompareOpen);
  const setOffice = useUI((s) => s.setOffice);

  const List = ({ ids, empty }: { ids: string[]; empty: string }) => {
    const visible = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p && !p.archived);
    return (
    <ul className="mt-3 divide-y divide-stone/70 rounded-2xl border border-stone/75 bg-white/90 px-4 shadow-pill">
      {visible.map((p) => (
        <li key={p.id} className="flex items-center gap-4 py-3">
          <button onClick={() => openDossier(p.id)} className="group flex min-w-0 flex-1 items-center gap-3.5 text-left">
            <span className="relative h-11 w-15 shrink-0 overflow-hidden rounded-lg bg-sunken">
              <Image src={p.image} alt="" fill sizes="60px" className="object-cover transition-transform duration-700 group-hover:scale-105" />
            </span>
            <span className="min-w-0">
              <span className="serif block truncate text-[15.5px] leading-tight transition-colors group-hover:text-crimson">{p.name}</span>
              <span className="text-[12px] text-steel">
                {p.city} | {pct(p.niy)}
              </span>
            </span>
          </button>
          <PillButton variant="soft" size="xs" active={compare.includes(p.id)} activeTone="crimson" onClick={() => toggleCompare(p.id)}>
            {compare.includes(p.id) ? "✓ Compare" : "+ Compare"}
          </PillButton>
        </li>
      ))}
      {!visible.length && <li className="py-4 text-[13px] text-steel">{empty}</li>}
    </ul>
    );
  };

  const reporting = usePortal((s) => s.reporting);
  const notify = useUI((s) => s.notify);
  const visibleShortlist = shortlist
    .map((id) => byId.get(id))
    .filter((p): p is NonNullable<typeof p> => !!p && !p.archived);
  const visibleCompareCount = compare.filter((id) => {
    const p = byId.get(id);
    return !!p && !p.archived;
  }).length;

  return (
    <div className="space-y-8">
      <section>
        <div className="flex items-center justify-between">
          <div className="label text-stone-500">Comparison</div>
          {visibleCompareCount >= 2 && (
            <PillButton
              variant="crimson"
              size="xs"
              onClick={() => {
                setOffice(null);
                setCompareOpen(true);
              }}
            >
              Open matrix →
            </PillButton>
          )}
        </div>
        <List ids={compare} empty="Select two or three assets to compare." />
      </section>
      <section>
        <div className="flex items-center justify-between">
          <div className="label text-stone-500">Shortlist</div>
          {visibleShortlist.length > 0 && (
            <PillButton
              variant="surface"
              size="xs"
              onClick={() => {
                downloadShortlistBriefing(visibleShortlist, reporting);
                notify("CIO Briefing PDF ready", `${visibleShortlist.length} shortlisted assets exported.`);
              }}
            >
              CIO Briefing PDF →
            </PillButton>
          )}
        </div>
        <List ids={shortlist} empty="Nothing shortlisted yet." />
      </section>
      <section>
        <div className="label text-stone-500">Recently viewed</div>
        <List ids={recent} empty="Opened dossiers appear here." />
      </section>
    </div>
  );
}
