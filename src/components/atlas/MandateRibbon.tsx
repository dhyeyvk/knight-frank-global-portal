"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { recommend } from "@/lib/recommend";
import { CLASS_SHORT } from "@/lib/data/taxonomy";
import { money } from "@/lib/fx";
import { pct } from "@/lib/format";
import { CLIENT } from "@/lib/data/client";
import { KFPeriod } from "@/components/brand/Brand";
import { PillButton } from "@/components/ui/PillButton";
import type { Property } from "@/lib/types";

const ASPECTS = [1.56, 1.32, 1.68, 1.38, 1.52, 1.34, 1.62, 1.42];
const GAP = 22;

interface RibbonItem {
  key: string;
  p: Property;
  aspect: number;
}

export function MandateRibbon() {
  const { live } = useBook();
  const router = useRouter();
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
  const openDossier = useUI((s) => s.openDossier);

  const [mode, setMode] = useState<"mandate" | "global">("mandate");

  const sectionRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const subRef = useRef<HTMLSpanElement>(null);
  const yieldRef = useRef<HTMLSpanElement>(null);
  const priceRef = useRef<HTMLSpanElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const dimRefs = useRef<(HTMLDivElement | null)[]>([]);

  const items: RibbonItem[] = useMemo(() => {
    const mandateTop = recommend(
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
      8,
    ).map((r) => r.property);
    const base = mode === "mandate" ? (mandateTop.length >= 6 ? mandateTop : live.slice(0, 8)) : live.slice(0, 12);
    const source = base.length < 8 ? [...base, ...base] : base;
    return source.map((p, idx) => ({
      key: `${mode}-${p.id}-${idx}`,
      p,
      aspect: ASPECTS[idx % ASPECTS.length],
    }));
  }, [live, shortlist, recent, searches, ims, mandateRegions, mandateCountries, mandateClasses, mandateStrategies, mandateTargetNiy, mandateLotMinGBP, mandateLotMaxGBP, mode]);

  const phys = useRef({
    inView: false,
    hovered: false,
    dragging: false,
    dragLastX: 0,
    dragMoved: 0,
    target: 0,
    current: 0,
    vel: 0,
    lastScrollY: 0,
    centerIdx: -1,
    widths: [] as number[],
    offsets: [] as number[],
    total: 0,
    maxW: 520,
  });

  useEffect(() => {
    phys.current.target = 0;
    phys.current.current = 0;
    phys.current.vel = 0;
    phys.current.centerIdx = -1;
  }, [mode]);

  useEffect(() => {
    const sec = sectionRef.current;
    if (!sec) return;
    const getScroll = () => (window as unknown as { __lenis?: { scroll: number } }).__lenis?.scroll ?? window.scrollY;
    phys.current.lastScrollY = getScroll();
    const io = new IntersectionObserver(
      ([entry]) => {
        phys.current.inView = entry.isIntersecting;
        phys.current.lastScrollY = getScroll();
      },
      { threshold: 0.05 },
    );
    io.observe(sec);
    return () => io.disconnect();
  }, []);

  const recomputeLayout = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const h = strip.clientHeight || 380;
    const widths: number[] = [];
    const offsets: number[] = [];
    let acc = 0;
    let maxW = 0;
    for (let i = 0; i < items.length; i++) {
      const w = Math.round(h * items[i].aspect);
      widths.push(w);
      offsets.push(acc);
      acc += w + GAP;
      if (w > maxW) maxW = w;
      const el = cardRefs.current[i];
      if (el) el.style.width = `${w}px`;
    }
    phys.current.widths = widths;
    phys.current.offsets = offsets;
    phys.current.total = acc;
    phys.current.maxW = maxW;
  }, [items]);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;

    recomputeLayout();
    const ro = new ResizeObserver(recomputeLayout);
    ro.observe(strip);

    const getScroll = () => (window as unknown as { __lenis?: { scroll: number } }).__lenis?.scroll ?? window.scrollY;
    phys.current.lastScrollY = getScroll();

    const onStripWheel = (e: WheelEvent) => {
      const p = phys.current;
      if (!p.inView || !p.hovered) return;
      e.preventDefault();
      e.stopPropagation();
      const primary = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      p.target -= primary * 1.15;
    };

    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      const p = phys.current;
      p.dragging = true;
      p.dragLastX = e.clientX;
      p.dragMoved = 0;
      strip.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent) => {
      const p = phys.current;
      if (!p.dragging) return;
      const dx = e.clientX - p.dragLastX;
      p.dragLastX = e.clientX;
      p.dragMoved += Math.abs(dx);
      p.target += dx * 1.45;
    };
    const onPointerUp = () => {
      if (!phys.current.dragging) return;
      phys.current.dragging = false;
      strip.style.cursor = "grab";
    };

    strip.addEventListener("wheel", onStripWheel, { passive: false });
    strip.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);

    let raf = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const p = phys.current;

      const sy = getScroll();
      const sdy = sy - p.lastScrollY;
      p.lastScrollY = sy;
      if (p.inView && !p.hovered && !p.dragging && Math.abs(sdy) > 0.01) {
        p.target -= sdy * 0.62;
      }

      if (!p.total) return;

      const prev = p.current;
      const lerp = reduced ? 0.35 : 0.088;
      p.current += (p.target - p.current) * lerp;
      const instantVel = p.current - prev;
      p.vel += (instantVel - p.vel) * 0.16;
      if (Math.abs(p.vel) < 0.002) p.vel = 0;

      const vw = strip.clientWidth || window.innerWidth;
      const half = vw * 0.5;
      const total = p.total;
      const wrapMin = -(p.maxW + 120);
      const anchor = half - (p.widths[0] || 480) * 0.5;

      const velNorm = Math.max(-1, Math.min(1, p.vel / 36));

      let closestIdx = 0;
      let closestDist = Infinity;

      for (let i = 0; i < p.widths.length; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;
        const w = p.widths[i];
        const raw = p.offsets[i] + p.current + anchor;
        const x = ((((raw - wrapMin) % total) + total) % total) + wrapMin;

        const cardCenter = x + w * 0.5;
        const distNorm = Math.max(-1.4, Math.min(1.4, (cardCenter - half) / Math.max(380, half)));
        const absDist = Math.abs(distNorm);

        if (absDist < closestDist) {
          closestDist = absDist;
          closestIdx = i;
        }

        const rotY = reduced ? 0 : velNorm * 6.5;
        const skewX = reduced ? 0 : velNorm * -1.4;
        const scale = reduced ? 1 : 1 - Math.min(0.035, Math.abs(velNorm) * 0.035);

        el.style.transform = `translate3d(${x.toFixed(2)}px, 0px, 0px) rotateY(${rotY.toFixed(2)}deg) skewX(${skewX.toFixed(2)}deg) scale(${scale.toFixed(4)})`;

        const dimEl = dimRefs.current[i];
        if (dimEl) {
          const dimOpacity = Math.min(0.46, Math.max(0, (absDist - 0.18) * 0.44));
          dimEl.style.opacity = dimOpacity.toFixed(3);
        }
      }

      if (closestIdx !== p.centerIdx && items[closestIdx]) {
        p.centerIdx = closestIdx;
        const prop = items[closestIdx].p;
        if (titleRef.current) titleRef.current.textContent = prop.name;
        if (subRef.current) subRef.current.textContent = `${prop.city}, ${prop.country}`;
        if (yieldRef.current) yieldRef.current.textContent = `${pct(prop.niy)} NIY`;
        if (priceRef.current) priceRef.current.textContent = money(prop.askingPrice, prop.currency);
      }
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      strip.removeEventListener("wheel", onStripWheel);
      strip.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [items, recomputeLayout]);

  const initial = items[0]?.p;

  const nudge = (dir: -1 | 1) => {
    phys.current.target += dir * 480;
  };

  return (
    <section
      id="selected"
      ref={sectionRef}
      data-chrome="light"
      className="relative flex flex-col overflow-hidden bg-obsidian py-14 text-limewash select-none sm:py-16"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[36%]"
        style={{
          perspective: "620px",
          maskImage: "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0.9) 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0.9) 100%)",
        }}
      >
        <div
          className="h-full w-full origin-bottom"
          style={{
            transform: "rotateX(70deg) scale(1.85)",
            backgroundImage:
              "linear-gradient(to right, rgba(252,250,246,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(252,250,246,0.055) 1px, transparent 1px)",
            backgroundSize: "76px 76px",
          }}
        />
      </div>

      <div className="relative z-20 flex flex-wrap items-center justify-between gap-4 px-[var(--gutter)]">
        <span className="label text-limewash/60">Selected for {CLIENT.short}</span>

        <PillButton variant="glass" size="xs" onClick={() => router.push("/portal")}>
          All opportunities →
        </PillButton>
      </div>

      <div className="relative z-10 mt-7">
        <div className="pointer-events-none mb-4 flex items-baseline justify-between gap-6 px-[var(--gutter)]">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="display inline-flex items-baseline text-[clamp(1.7rem,2.8vw,2.55rem)] leading-none text-limewash">
              <span ref={titleRef}>{initial?.name ?? ""}</span>
              <KFPeriod tone="crimson" />
            </h2>
            <span ref={subRef} className="text-[13px] text-limewash/55">
              {initial ? `${initial.city}, ${initial.country}` : ""}
            </span>
          </div>
          <div className="hidden items-baseline gap-5 sm:flex">
            <span ref={yieldRef} className="figure text-[17px] font-medium text-crimson">
              {initial ? `${pct(initial.niy)} NIY` : ""}
            </span>
            <span ref={priceRef} className="figure text-[15.5px] text-limewash/80">
              {initial ? money(initial.askingPrice, initial.currency) : ""}
            </span>
          </div>
        </div>

        <div
          ref={stripRef}
          data-lenis-prevent
          onMouseEnter={() => {
            phys.current.hovered = true;
          }}
          onMouseMove={() => {
            if (!phys.current.hovered) {
              phys.current.hovered = true;
            }
          }}
          onMouseLeave={() => {
            phys.current.hovered = false;
          }}
          className="relative h-[clamp(270px,38svh,365px)] w-full cursor-grab overflow-hidden"
          style={{ perspective: "1400px", transformStyle: "preserve-3d" }}
        >
          <RibbonCards
            items={items}
            cardRefs={cardRefs}
            dimRefs={dimRefs}
            onCardClick={(id) => {
              if (phys.current.dragMoved > 8) return;
              openDossier(id);
            }}
          />
        </div>
      </div>

      <div className="relative z-20 mt-6 flex flex-wrap items-center justify-between gap-4 px-[var(--gutter)]">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setMode("mandate")}
            className={`label transition-opacity duration-500 ease-[cubic-bezier(.23,1,.32,1)] ${
              mode === "mandate" ? "opacity-100 text-limewash" : "opacity-40 text-limewash hover:opacity-75"
            }`}
          >
            Featured
          </button>
          <span className="h-3 w-px bg-limewash/20" />
          <button
            type="button"
            onClick={() => setMode("global")}
            className={`label transition-opacity duration-500 ease-[cubic-bezier(.23,1,.32,1)] ${
              mode === "global" ? "opacity-100 text-limewash" : "opacity-40 text-limewash hover:opacity-75"
            }`}
          >
            Full
          </button>
        </div>

        <div className="flex items-center gap-2">
          <PillButton variant="glass" size="xs" onClick={() => nudge(1)} aria-label="Scroll left">
            ←
          </PillButton>
          <PillButton variant="glass" size="xs" onClick={() => nudge(-1)} aria-label="Scroll right">
            →
          </PillButton>
        </div>
      </div>
    </section>
  );
}

const RibbonCards = memo(function RibbonCards({
  items,
  cardRefs,
  dimRefs,
  onCardClick,
}: {
  items: RibbonItem[];
  cardRefs: React.MutableRefObject<(HTMLElement | null)[]>;
  dimRefs: React.MutableRefObject<(HTMLDivElement | null)[]>;
  onCardClick: (id: string) => void;
}) {
  return (
    <>
      {items.map((item, i) => {
        const p = item.p;
        return (
          <article
            key={item.key}
            ref={(el) => {
              cardRefs.current[i] = el;
            }}
            onClick={() => onCardClick(p.id)}
            style={{ width: Math.round(370 * item.aspect), willChange: "transform", backfaceVisibility: "hidden" }}
            className="group absolute left-0 top-0 h-full cursor-pointer overflow-hidden rounded-[20px] border border-limewash/12 bg-charcoal"
          >
            <Image
              src={p.image}
              alt={`${p.name}, ${p.city}`}
              fill
              loading="eager"
              sizes="540px"
              className="pointer-events-none object-cover transition-transform duration-[900ms] ease-[cubic-bezier(.23,1,.32,1)] group-hover:scale-[1.04]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/78 via-obsidian/10 to-obsidian/15" />

            <div
              ref={(el) => {
                dimRefs.current[i] = el;
              }}
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-obsidian"
              style={{ opacity: 0, willChange: "opacity" }}
            />

            <div className="pointer-events-none absolute left-4 top-4">
              <span className="rounded-full border border-limewash/16 bg-obsidian/45 px-3 py-1 text-[10.5px] font-medium text-limewash/90 backdrop-blur-md">
                {p.city} | {CLASS_SHORT[p.assetClass]}
              </span>
            </div>

            <div className="pointer-events-none absolute inset-x-5 bottom-4 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <h3 className="serif truncate text-[20px] leading-tight text-white">{p.name}</h3>
                <div className="mt-1 flex items-center gap-2 text-[11.5px] text-limewash/75">
                  <span className="font-medium text-white">{pct(p.niy)} NIY</span>
                  <span className="opacity-40">|</span>
                  <span>{money(p.askingPrice, p.currency)}</span>
                </div>
              </div>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-obsidian/88 text-[13px] text-white ring-1 ring-limewash/18 transition-all duration-300 group-hover:scale-105 group-hover:bg-crimson group-hover:ring-crimson">
                →
              </span>
            </div>
          </article>
        );
      })}
    </>
  );
});
