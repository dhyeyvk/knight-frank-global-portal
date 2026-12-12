"use client";

import Image from "next/image";
import { motion } from "motion/react";
import type { Property } from "@/lib/types";
import { displayMoney } from "@/lib/fx";
import { CLASS_SHORT } from "@/lib/data/taxonomy";
import { area, pct } from "@/lib/format";
import { usePortal, useUI } from "@/lib/store";
import { evaluateMandateFit } from "@/lib/fit";
import { PillButton } from "@/components/ui/PillButton";
import { CardSpotlight } from "@/components/ui/MotionPrimitives";

export function PropertyCard({ p, index = 0, size = "md" }: { p: Property; index?: number; size?: "md" | "lg" }) {
  const reporting = usePortal((s) => s.reporting);
  const shortlisted = usePortal((s) => s.shortlist.includes(p.id));
  const comparing = usePortal((s) => s.compare.includes(p.id));
  const toggleShortlist = usePortal((s) => s.toggleShortlist);
  const toggleCompare = usePortal((s) => s.toggleCompare);
  const nda = usePortal((s) => !!s.nda[p.id]);
  const mandateRegions = usePortal((s) => s.mandateRegions);
  const mandateCountries = usePortal((s) => s.mandateCountries);
  const mandateClasses = usePortal((s) => s.mandateClasses);
  const mandateTargetNiy = usePortal((s) => s.mandateTargetNiy);
  const mandateLotMinGBP = usePortal((s) => s.mandateLotMinGBP);
  const mandateLotMaxGBP = usePortal((s) => s.mandateLotMaxGBP);
  const openDossier = useUI((s) => s.openDossier);
  const fit = evaluateMandateFit(p, {
    regions: mandateRegions,
    countries: mandateCountries,
    classes: mandateClasses,
    targetNiy: mandateTargetNiy,
    lotMinGBP: mandateLotMinGBP,
    lotMaxGBP: mandateLotMaxGBP,
  });

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.32, delay: Math.min(index, 5) * 0.025, ease: [0.19, 1, 0.22, 1] }}
      className="dim-item group relative flex min-w-0 max-w-full flex-col"
    >
      <CardSpotlight className="overflow-hidden rounded-2xl bg-sunken shadow-pill">
        <button
          onClick={() => openDossier(p.id)}
          data-cursor="Dossier"
          className="relative block w-full overflow-hidden text-left"
          aria-label={`Open ${p.name}`}
        >
          <div className={`relative w-full overflow-hidden bg-sunken ${size === "lg" ? "aspect-[16/10]" : "aspect-[4/3]"}`}>
            <Image
              src={p.image}
              alt={`${p.name}, ${p.city}`}
              fill
              loading={index < 6 ? "eager" : "lazy"}
              priority={index < 3}
              sizes="(min-width: 1280px) 32vw, (min-width: 768px) 48vw, 100vw"
              className="object-cover transition-transform duration-[1.35s] ease-[cubic-bezier(.19,1,.22,1)] group-hover:scale-[1.05]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/35 via-transparent to-transparent opacity-60 transition-opacity duration-500 group-hover:opacity-80" />
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 hidden translate-y-1.5 items-center justify-between text-[10.5px] font-medium tracking-[0.03em] text-limewash/95 opacity-0 transition-all duration-200 ease-[cubic-bezier(.19,1,.22,1)] [@media(hover:hover)]:flex [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100">
              <span className="rounded-full bg-obsidian/70 px-2.5 py-1 backdrop-blur-md">
                {p.waultYears.toFixed(1)} yr WAULT | EPC {p.esg.epc} | {p.climate.floodBand} flood
              </span>
              <span className="rounded-full bg-crimson/90 px-2.5 py-1 text-white">Inspect →</span>
            </div>
          </div>
        </button>

        {(p.publishedLive || (p.restricted && !nda)) && (
          <div className="pointer-events-none absolute left-3 top-3 z-20 flex gap-1.5">
            {p.publishedLive && (
              <span className="rounded-full bg-crimson px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.06em] text-white">
                New
              </span>
            )}
            {p.restricted && !nda && (
              <span className="rounded-full bg-obsidian/70 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.06em] text-limewash backdrop-blur-md">
                NDA
              </span>
            )}
          </div>
        )}

        <div
          className={`absolute right-3 top-3 z-20 flex items-center gap-1.5 transition-opacity duration-300 ${
            comparing || shortlisted ? "opacity-100" : "opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-within:opacity-100"
          }`}
        >
          <PillButton
            variant="glassLight"
            size="xs"
            active={comparing}
            activeTone="crimson"
            onClick={(e) => {
              e.stopPropagation();
              toggleCompare(p.id);
            }}
            aria-pressed={comparing}
            title={comparing ? "Remove from comparison" : "Add to comparison"}
          >
            {comparing ? "✓ Compare" : "+ Compare"}
          </PillButton>
          <PillButton
            variant="glassLight"
            size="xs"
            active={shortlisted}
            activeTone="obsidian"
            className="!px-2.5"
            onClick={(e) => {
              e.stopPropagation();
              toggleShortlist(p);
            }}
            aria-pressed={shortlisted}
            title={shortlisted ? "Remove from shortlist" : "Shortlist"}
          >
            <svg viewBox="0 0 16 16" width="12" height="12">
              <path d="M4 2.5h8v11l-4-3-4 3z" fill={shortlisted ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.35" />
            </svg>
          </PillButton>
        </div>
      </CardSpotlight>

      <div className="relative border-b border-stone/80 pb-3 pt-4">
        <div className="truncate text-[11.5px] font-medium text-stone-500">
          {p.city}, {p.country} | {CLASS_SHORT[p.assetClass]} | {p.tenure}
        </div>
        <h3 className="serif mt-1 text-[21px] leading-[1.18] text-charcoal">
          <button
            onClick={() => openDossier(p.id)}
            className="text-left transition-colors duration-250 group-hover:text-crimson"
          >
            {p.name}
          </button>
        </h3>
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] w-full origin-left scale-x-0 bg-crimson transition-transform duration-500 ease-[cubic-bezier(.19,1,.22,1)] group-hover:scale-x-100"
        />
      </div>

      <dl className="grid grid-cols-3 border-b border-stone/80">
        <Spec k="NIY" v={pct(p.niy)} accent />
        <Spec k="Asking" v={displayMoney(p.askingPrice, p.currency, reporting)} />
        <Spec k={p.areaBasis} v={area(p, { short: true })} />
      </dl>

      <div className="flex items-baseline justify-between gap-3 pt-2.5">
        <p className="line-clamp-1 text-[12.5px] text-steel">{p.description}</p>
        <div className="flex shrink-0 items-center gap-2.5">
          <span
            className={`text-[11px] font-medium ${fit.matched >= 4 ? "text-crimson" : "text-stone-500"}`}
            title={`Mandate fit (${fit.matched}/${fit.total}): ${fit.summary}`}
          >
            Fits {fit.matched}/{fit.total}
          </span>
          <span className="tnum text-[12px] font-medium text-charcoal/80" title="Net income per annum">
            {displayMoney(p.netIncome, p.currency, reporting)}
            {!p.incomeProducing ? " on PC" : " p.a."}
          </span>
        </div>
      </div>
    </motion.article>
  );
}

function Spec({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div className="border-r border-stone/80 py-2.5 pr-2 last:border-r-0 [&:not(:first-child)]:pl-3">
      <dt className="label label-light text-stone-500">{k}</dt>
      <dd className={`figure mt-1 whitespace-nowrap text-[clamp(1.1rem,1.45vw,1.38rem)] font-medium ${accent ? "text-crimson" : "text-charcoal"}`}>
        {v}
      </dd>
    </div>
  );
}
