"use client";

import Image from "next/image";
import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { CLASS_SHORT, REGION_LABEL } from "@/lib/data/taxonomy";
import { convert, displayMoney, money } from "@/lib/fx";
import { area, pct, years } from "@/lib/format";
import { KFMark, KFPeriod, Logo, SampleNote } from "../brand/Brand";
import { PillButton } from "../ui/PillButton";
import type { Property } from "@/lib/types";

type Row = {
  k: string;
  v: (p: Property) => string;
  score?: (p: Property) => number;
  sub?: (p: Property) => string | undefined;
};

export function CompareMatrix() {
  const open = useUI((s) => s.compareOpen);
  const setOpen = useUI((s) => s.setCompareOpen);
  const setDockOpen = useUI((s) => s.setDockOpen);
  const openDossier = useUI((s) => s.openDossier);
  const ids = usePortal((s) => s.compare);
  const toggleCompare = usePortal((s) => s.toggleCompare);
  const reporting = usePortal((s) => s.reporting);
  const { byId } = useBook();
  const items = ids.map((id) => byId.get(id)).filter((p): p is Property => !!p && !p.archived);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !useUI.getState().dockOpen) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  useEffect(() => {
    if (open && items.length < 2) setOpen(false);
  }, [open, items.length, setOpen]);

  const gbp = (p: Property, n: number) => convert(n, p.currency, "GBP");
  const rows: Row[] = [
    { k: "Geography", v: (p) => `${p.city}, ${p.country}`, sub: (p) => REGION_LABEL[p.region] },
    { k: "Sector", v: (p) => CLASS_SHORT[p.assetClass], sub: (p) => p.sector },
    { k: "Asking price", v: (p) => displayMoney(p.askingPrice, p.currency, reporting), sub: (p) => `≈ ${money(gbp(p, p.askingPrice), "GBP")}` },
    { k: "Net initial yield", v: (p) => pct(p.niy), score: (p) => p.niy },
    { k: "Net income p.a.", v: (p) => displayMoney(p.netIncome, p.currency, reporting, 2), sub: (p) => `≈ ${money(gbp(p, p.netIncome), "GBP", { decimals: 2 })}`, score: (p) => gbp(p, p.netIncome) },
    { k: "Size", v: (p) => area(p, { short: true }), sub: (p) => p.areaBasis },
    { k: "Capital value / m²", v: (p) => `£${Math.round(gbp(p, p.askingPrice) / p.areaSqm).toLocaleString("en-GB")}`, sub: () => "GBP equivalent" },
    { k: "Tenure", v: (p) => p.tenure, sub: (p) => p.tenureDetail, score: (p) => (p.tenure === "Freehold" ? 1 : 0) },
    { k: "WAULT", v: (p) => years(p.waultYears), score: (p) => p.waultYears },
    { k: "Occupancy", v: (p) => `${p.occupancy}%`, score: (p) => p.occupancy },
    { k: "ESG", v: (p) => p.esg.rating, sub: (p) => `EPC ${p.esg.epc}`, score: (p) => "ABCDEFG".length - "ABCDEFG".indexOf(p.esg.epc) },
  ];

  const best = (r: Row) => {
    if (!r.score || items.length < 2) return new Set<string>();
    const scores = items.map((p) => r.score!(p));
    const max = Math.max(...scores);
    if (scores.every((s) => s === max)) return new Set<string>();
    return new Set(items.filter((p, i) => scores[i] === max).map((p) => p.id));
  };

  return (
    <AnimatePresence>
      {open && items.length >= 2 && (
        <motion.div
          className="portal-canvas fixed inset-0 z-[70]"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 18 }}
          transition={{ duration: 0.45, ease: [0.19, 1, 0.22, 1] }}
          role="dialog"
          aria-modal
          aria-label="Side-by-side comparison"
        >
          <div className="thin-scroll h-full overflow-auto px-[var(--gutter)] pb-28 pt-6" data-lenis-prevent>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone pb-5">
              <div>
                <div className="flex items-center gap-4">
                  <Logo tone="crimson" height={22} />
                  <span className="h-3.5 w-px bg-stone" />
                  <span className="label text-crimson">Side-by-side | {items.length} assets</span>
                </div>
                <h2 className="display mt-3 text-[clamp(2.4rem,5vw,4.6rem)]">
                  Comparison<KFPeriod />
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <PillButton variant="crimson" size="md" onClick={() => setDockOpen(true)}>
                  <KFMark size={13} tone="light" />
                  <span>Ask Knight Frank AI Advisor</span>
                </PillButton>
                <PillButton variant="surface" size="md" onClick={() => setOpen(false)}>
                  Close | Esc
                </PillButton>
              </div>
            </div>

            <div className="mt-8 min-w-[740px] rounded-3xl border border-stone/75 bg-white/90 p-6 shadow-pill">
              <div className="grid" style={{ gridTemplateColumns: `190px repeat(${items.length}, minmax(0, 1fr))` }}>
                <div />
                {items.map((p, i) => (
                  <motion.div
                    key={p.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12 + i * 0.06, duration: 0.55, ease: [0.19, 1, 0.22, 1] }}
                    className="pr-6 pb-5"
                  >
                    <button onClick={() => openDossier(p.id)} data-cursor="Dossier" className="group relative block aspect-[16/10] w-full overflow-hidden rounded-2xl bg-sunken shadow-pill">
                      <Image src={p.image} alt={p.name} fill sizes="30vw" className="object-cover transition-transform duration-1000 group-hover:scale-[1.04]" />
                      <span className="absolute left-3 top-3 rounded-full bg-obsidian/80 px-2.5 py-0.5 text-[11px] font-medium text-limewash backdrop-blur-sm">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                    </button>
                    <h3 className="serif mt-3 text-[21px] leading-tight">{p.name}</h3>
                    <div className="mt-2.5 flex gap-2">
                      <PillButton variant="surface" size="xs" onClick={() => openDossier(p.id)}>
                        Dossier →
                      </PillButton>
                      <PillButton variant="soft" size="xs" onClick={() => toggleCompare(p.id)}>
                        Remove
                      </PillButton>
                    </div>
                  </motion.div>
                ))}
                {rows.map((r) => {
                  const b = best(r);
                  return (
                    <div key={r.k} className="contents">
                      <div className="label border-t border-stone py-4 pr-4 text-stone-500">{r.k}</div>
                      {items.map((p) => (
                        <div key={p.id + r.k} className="border-t border-stone py-3.5 pr-6">
                          <div className={`figure flex items-center gap-2 text-[clamp(1.1rem,1.45vw,1.38rem)] font-medium ${b.has(p.id) ? "text-crimson" : "text-charcoal"}`}>
                            <span>{r.v(p)}</span>
                            {b.has(p.id) && (
                              <span className="rounded-full bg-crimson/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-crimson">
                                Lead
                              </span>
                            )}
                          </div>
                          {r.sub?.(p) && <div className="mt-0.5 line-clamp-1 text-[12px] text-steel">{r.sub(p)}</div>}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-stone/70 pt-4">
              <p className="label label-light text-stone-500">Group leaders highlighted in crimson | GBP equivalents at reference FX</p>
              <SampleNote />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
