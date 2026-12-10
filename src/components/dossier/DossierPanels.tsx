"use client";

import { useMemo, useState } from "react";
import type { Property } from "@/lib/types";
import { CLIENT } from "@/lib/data/client";
import { computeFxSensitivity, computeMarketBenchmark, computePortfolioImpact } from "@/lib/benchmark";
import { researchForAsset } from "@/lib/research";
import { money, type ReportingCurrency } from "@/lib/fx";
import { pct } from "@/lib/format";
import { usePortal, useUI } from "@/lib/store";
import { PillButton, SegmentedPills } from "../ui/PillButton";

export function DossierAnalyticsTabs({ p, live, reporting }: { p: Property; live: Property[]; reporting: ReportingCurrency }) {
  const fx = useMemo(() => computeFxSensitivity(p, reporting), [p, reporting]);
  const [tab, setTab] = useState<"market" | "portfolio" | "fx" | "commentary">("market");
  const activeTab = tab === "fx" && fx.sameCurrency ? "market" : tab;

  const options = [
    { id: "market", label: "Market value" },
    { id: "portfolio", label: "Portfolio impact" },
    ...(!fx.sameCurrency ? [{ id: "fx", label: "FX lens" }] : []),
    { id: "commentary", label: "Commentary" },
  ] as { id: "market" | "portfolio" | "fx" | "commentary"; label: string }[];

  return (
    <div className="mt-7 rounded-2xl border border-stone/80 bg-white/90 p-5 shadow-pill">
      <div className="mb-4 overflow-x-auto pb-0.5">
        <SegmentedPills
          layoutId={`dossier-analytics-${p.id}`}
          value={activeTab}
          onChange={setTab}
          options={options}
        />
      </div>
      {activeTab === "market" && <MarketBenchmarkCard p={p} live={live} bare />}
      {activeTab === "portfolio" && <PortfolioImpactPanel p={p} reporting={reporting} bare />}
      {activeTab === "fx" && <FxSensitivityPanel p={p} reporting={reporting} bare />}
      {activeTab === "commentary" && <ResearchContextCard p={p} bare />}
    </div>
  );
}

export function DealTracker({ p, ndaSigned, imDownloaded }: { p: Property; ndaSigned: boolean; imDownloaded: boolean }) {
  const stages = ["Teaser", "NDA", "IM", "First-round bids", "Exclusivity"];
  let activeIdx = 0;
  if (p.status === "Under offer") activeIdx = 4;
  else if (imDownloaded) activeIdx = 2;
  else if (ndaSigned || !p.restricted) activeIdx = 1;

  return (
    <div className="mt-5 rounded-2xl border border-stone/75 bg-limewash/75 px-4 py-3">
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span className="label text-stone-500">Deal stage</span>
        <span className="font-medium text-charcoal">{stages[activeIdx]}</span>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {stages.map((s, i) => {
          const done = i <= activeIdx;
          const current = i === activeIdx;
          return (
            <div key={s} className="space-y-1">
              <div className={`h-1.5 w-full rounded-full ${current ? "bg-crimson" : done ? "bg-charcoal" : "bg-stone/60"}`} />
              <div className={`truncate text-[10px] ${current ? "font-medium text-crimson" : done ? "text-charcoal" : "text-stone-500"}`}>{s}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MarketBenchmarkCard({ p, live, bare = false }: { p: Property; live: Property[]; bare?: boolean }) {
  const bm = useMemo(() => computeMarketBenchmark(p, live), [p, live]);
  const capRatio = Math.min(100, Math.max(12, Math.round((bm.assetCapValGbpSqm / Math.max(1, bm.medianCapValGbpSqm * 1.6)) * 100)));
  const medCapRatio = Math.min(100, Math.max(12, Math.round((bm.medianCapValGbpSqm / Math.max(1, bm.medianCapValGbpSqm * 1.6)) * 100)));
  const yldRatio = Math.min(100, Math.max(12, Math.round((bm.assetNiy / Math.max(1, bm.medianNiy * 1.5)) * 100)));
  const medYldRatio = Math.min(100, Math.max(12, Math.round((bm.medianNiy / Math.max(1, bm.medianNiy * 1.5)) * 100)));

  return (
    <div className={bare ? "" : "mt-6 rounded-2xl border border-stone/80 bg-white/90 p-5 shadow-pill"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label text-stone-500">Value against the market</span>
        <span className="text-[11px] text-steel">{bm.peerCount} peers ({bm.peerLabel})</span>
      </div>
      <p className="mt-2 text-[13.5px] font-medium text-charcoal">{bm.headline}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <div className="flex justify-between text-[11.5px] text-steel">
            <span>Capital value / m² (GBP eq.)</span>
            <span className="tnum font-medium text-charcoal">
              £{Math.round(bm.assetCapValGbpSqm).toLocaleString("en-GB")} vs £{Math.round(bm.medianCapValGbpSqm).toLocaleString("en-GB")}
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-sunken">
              <div className="h-full rounded-full bg-charcoal" style={{ width: `${capRatio}%` }} />
            </div>
            <div className="h-1.5 w-full rounded-full bg-sunken">
              <div className="h-full rounded-full bg-stone-500/55" style={{ width: `${medCapRatio}%` }} />
            </div>
          </div>
        </div>
        <div>
          <div className="flex justify-between text-[11.5px] text-steel">
            <span>Net initial yield</span>
            <span className="tnum font-medium text-crimson">
              {pct(bm.assetNiy)} vs {pct(bm.medianNiy)} median
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-sunken">
              <div className="h-full rounded-full bg-crimson" style={{ width: `${yldRatio}%` }} />
            </div>
            <div className="h-1.5 w-full rounded-full bg-sunken">
              <div className="h-full rounded-full bg-stone-500/55" style={{ width: `${medYldRatio}%` }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PortfolioImpactPanel({ p, reporting, bare = false }: { p: Property; reporting: ReportingCurrency; bare?: boolean }) {
  const [simulated, setSimulated] = useState(bare);
  const impact = useMemo(() => computePortfolioImpact(p, reporting), [p, reporting]);

  return (
    <div className={bare ? "" : "mt-6 rounded-2xl border border-stone/80 bg-white/90 p-5 shadow-pill"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="label text-stone-500">Portfolio impact preview</div>
          <div className="mt-0.5 text-[12.5px] text-steel">Simulate adding this asset to {CLIENT.name}</div>
        </div>
        <PillButton variant="surface" size="xs" active={simulated} activeTone="crimson" onClick={() => setSimulated((v) => !v)}>
          {simulated ? "✓ Added to Meridian portfolio" : "+ Add to Meridian portfolio"}
        </PillButton>
      </div>

      {simulated && (
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone/70 pt-4 sm:grid-cols-4">
          <div>
            <div className="label label-light text-[10px] text-stone-500">Portfolio value</div>
            <div className="tnum mt-1 text-[13px] font-medium text-charcoal">
              {money(impact.before.totalValuation, impact.currency)} → {money(impact.after.totalValuation, impact.currency)}
            </div>
          </div>
          <div>
            <div className="label label-light text-[10px] text-stone-500">Weighted NIY</div>
            <div className="tnum mt-1 text-[13px] font-medium text-crimson">
              {pct(impact.before.weightedYield)} → {pct(impact.after.weightedYield)}{" "}
              <span className="text-[11px] text-steel">({impact.yieldDeltaBps >= 0 ? "+" : ""}{impact.yieldDeltaBps} bps)</span>
            </div>
          </div>
          <div>
            <div className="label label-light text-[10px] text-stone-500">{impact.regionLabel} share</div>
            <div className="tnum mt-1 text-[13px] font-medium text-charcoal">
              {impact.before.regionSharePct.toFixed(0)}% → {impact.after.regionSharePct.toFixed(0)}%
            </div>
          </div>
          <div>
            <div className="label label-light text-[10px] text-stone-500">{impact.assetCurrency} / {impact.sectorLabel}</div>
            <div className="tnum mt-1 text-[13px] font-medium text-charcoal">
              {impact.before.currencySharePct.toFixed(0)}% → {impact.after.currencySharePct.toFixed(0)}% ({impact.sectorLabel}: {impact.after.sectorSharePct.toFixed(0)}%)
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function FxSensitivityPanel({ p, reporting, bare = false }: { p: Property; reporting: ReportingCurrency; bare?: boolean }) {
  const fx = useMemo(() => computeFxSensitivity(p, reporting), [p, reporting]);
  if (fx.sameCurrency) return null;

  return (
    <div className={bare ? "" : "mt-6 rounded-2xl border border-stone/80 bg-white/90 p-5 shadow-pill"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label text-stone-500">FX sensitivity lens ({fx.nativeCurrency} → {fx.reportingCurrency})</span>
        <span className="text-[11px] text-steel">Spot cost {fx.spotAskingFormatted} | ±10% income FX move</span>
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-stone/65">
        <table className="w-full text-[12px]">
          <thead className="bg-plaster/70 text-stone-500">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Scenario</th>
              <th className="px-3 py-2 text-right font-medium">Spot cost ({fx.reportingCurrency})</th>
              <th className="px-3 py-2 text-right font-medium">Income p.a.</th>
              <th className="px-3 py-2 text-right font-medium">Yield on {fx.reportingCurrency} cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone/60">
            {fx.rows.map((r) => (
              <tr key={r.label} className={r.shiftPct === 0 ? "bg-crimson/[0.04] font-medium" : ""}>
                <td className="px-3 py-2 text-charcoal">{r.label}</td>
                <td className="tnum px-3 py-2 text-right text-steel">{r.askingAtSpot}</td>
                <td className="tnum px-3 py-2 text-right text-charcoal">{r.incomeInRep}</td>
                <td className="tnum px-3 py-2 text-right text-crimson">{r.yieldOnCost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function IncomeTimeline({ p }: { p: Property }) {
  const roll = p.confidential.rentRoll;
  if (!roll.length) return null;
  const maxRent = Math.max(1, ...roll.map((r) => r.rent));
  const sorted = [...roll].sort((a, b) => Number(a.expiry) - Number(b.expiry));

  return (
    <div className="mt-4 rounded-xl border border-stone/70 bg-plaster/65 p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="label text-[10px] text-stone-500">Income expiry timeline</span>
        <span className="text-[11px] text-steel">{sorted.length} lease events</span>
      </div>
      <div className="space-y-2">
        {sorted.map((line) => (
          <div key={`${line.tenant}-${line.expiry}`} className="grid grid-cols-[44px_1fr_76px] items-center gap-2.5 text-[11.5px]">
            <span className="tnum font-medium text-charcoal">{line.expiry}</span>
            <div className="min-w-0">
              <div className="truncate text-[11px] text-steel">{line.tenant}</div>
              <div className="mt-1 h-1.5 w-full rounded-full bg-stone/45">
                <div className="h-full rounded-full bg-crimson/85" style={{ width: `${Math.max(12, Math.round((line.rent / maxRent) * 100))}%` }} />
              </div>
            </div>
            <span className="tnum text-right font-medium text-charcoal">{money(line.rent, p.currency, { decimals: 2 })}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ResearchContextCard({ p, bare = false }: { p: Property; bare?: boolean }) {
  const note = researchForAsset(p.region, p.assetClass);
  return (
    <div className={bare ? "" : "mt-6 rounded-2xl border border-stone/75 bg-limewash/80 p-5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label text-crimson">Market commentary (illustrative)</span>
        <a
          href={note.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11.5px] font-medium text-steel underline-offset-4 hover:text-crimson hover:underline"
        >
          Knight Frank Research ↗
        </a>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-charcoal">{note.verifiedContext}</p>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-steel">{note.headline}</p>
    </div>
  );
}

export function ShareColleagueButton({ p }: { p: Property }) {
  const [open, setOpen] = useState(false);
  const log = usePortal((s) => s.log);
  const notify = useUI((s) => s.notify);

  const shareWith = (memberName: string) => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/portal?asset=${encodeURIComponent(p.id)}` : `/portal?asset=${p.id}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    log("share", `Shared ${p.name} with ${memberName}`, p.id);
    notify("Link shared", `Copied deep link for ${memberName} (${CLIENT.short}).`);
    setOpen(false);
  };

  return (
    <div className="relative">
      <PillButton variant="soft" size="xs" onClick={() => setOpen((v) => !v)}>
        Share
      </PillButton>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-60 rounded-2xl border border-stone/85 bg-white p-2 shadow-ambient">
          <div className="label px-2.5 py-1.5 text-[10px] text-stone-500">Share with {CLIENT.short} team</div>
          {CLIENT.team.map((m) => (
            <button
              key={m.name}
              type="button"
              onClick={() => shareWith(m.name)}
              className="flex w-full flex-col rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-plaster"
            >
              <span className="text-[12.5px] font-medium text-charcoal">{m.name}</span>
              <span className="text-[11px] text-steel">{m.role}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
