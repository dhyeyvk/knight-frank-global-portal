"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useScroll, useTransform } from "motion/react";
import { PlateGL } from "@/components/webgl/PlateGL";
import { ArchText, KFMark, KFPeriod, KFQuestion, Logo, SampleNote } from "@/components/brand/Brand";
import { SplitReveal, Curtain } from "@/components/ui/SplitReveal";
import { Magnetic } from "@/components/ui/Magnetic";
import { PillButton } from "@/components/ui/PillButton";
import { AnimatedLine, ScrollProgressBar } from "@/components/ui/MotionPrimitives";
import { MandateRibbon } from "@/components/atlas/MandateRibbon";
import { ASSET_CLASSES, REGIONS } from "@/lib/data/taxonomy";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { convert, money } from "@/lib/fx";
import { pct } from "@/lib/format";
import { freshFilters, toQuery } from "@/lib/filters";
import { CLIENT } from "@/lib/data/client";
import type { AssetClassId, RegionId } from "@/lib/types";
import type { GlobeMarker } from "@/components/webgl/Globe";

const CLASSES = ASSET_CLASSES;
const Globe = dynamic(() => import("@/components/webgl/Globe"), { ssr: false, loading: () => <div className="h-full w-full" /> });

export default function AtlasPage() {
  const router = useRouter();
  const setFilters = useUI((s) => s.setFilters);
  const [crossed, setCrossed] = useState(false);
  const heroRunwayRef = useRef<HTMLElement>(null);

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRunwayRef,
    offset: ["start start", "end end"],
  });
  const duskProgress = useTransform(heroScroll, [0.02, 0.94], [0, 1]);
  const heroScale = useTransform(heroScroll, [0, 1], [1, 1.065]);
  const heroTitleY = useTransform(heroScroll, [0, 1], ["0%", "-12%"]);
  const heroTitleOpacity = useTransform(heroScroll, [0, 0.85, 1], [1, 0.94, 0.45]);
  const solarFillScale = useTransform(duskProgress, [0, 1], [0.04, 1]);

  const go = (patch: { region?: RegionId; cls?: AssetClassId | "all" }) => {
    const f = freshFilters({
      regions: patch.region ? [patch.region] : [],
      classes: patch.cls && patch.cls !== "all" ? [patch.cls] : [],
    });
    setFilters(f);
    router.push(`/portal?${toQuery(f)}`);
  };

  return (
    <main className="overflow-x-clip bg-plaster">
      <ScrollProgressBar />
      <ScrollGauge />

      <section ref={heroRunwayRef} data-chrome="light" className="relative h-[135svh] bg-obsidian" id="hero">
        <div className="sticky top-0 h-[100svh] min-h-[640px] overflow-hidden bg-obsidian">
          <motion.div style={{ scale: heroScale, willChange: "transform" }} className="absolute inset-0">
            <PlateGL
              src="/images/hero-hq.jpg"
              alt="Architectural pavilion beside reflecting pool"
              dusk={false}
              duskProgress={duskProgress}
              loupe
              loupeRadius={78}
              onCross={setCrossed}
              className="h-full w-full"
              priority
            />
          </motion.div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-obsidian/42 via-obsidian/8 to-obsidian/58" />

          <motion.div
            style={{ y: heroTitleY, opacity: heroTitleOpacity, willChange: "transform, opacity" }}
            className="pointer-events-none absolute inset-x-0 top-[15vh] flex flex-col items-center px-[var(--gutter)] text-limewash"
          >
            <SplitReveal
              text="Capital, Made Architecture."
              as="h1"
              className="display text-center text-[clamp(2.9rem,7.8vw,7.8rem)]"
              delay={0.14}
              stagger={0.022}
            />
            <motion.div
              className="mt-2.5 flex items-center gap-4"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 0.62, ease: [0.19, 1, 0.22, 1] }}
            >
              <span className="home-italic text-center text-[clamp(1.35rem,2.4vw,2.25rem)] leading-tight text-limewash/95">
                A private selection for {CLIENT.name}
              </span>
            </motion.div>

            <motion.div
              className="mt-7 flex items-center gap-3.5 rounded-full border border-limewash/20 bg-obsidian/35 px-4 py-1.5 backdrop-blur-md"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.82, ease: [0.19, 1, 0.22, 1] }}
            >
              <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-limewash/80">Day</span>
              <span className="relative h-[4px] w-24 overflow-hidden rounded-full bg-limewash/18">
                <motion.span
                  className="absolute inset-y-0 left-0 w-full origin-left rounded-full"
                  style={{
                    scaleX: solarFillScale,
                    background: "linear-gradient(90deg, #F6EEDB 0%, #DF9B55 48%, #4C6BA8 100%)",
                  }}
                />
              </span>
              <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-limewash/80">Dusk</span>
            </motion.div>
          </motion.div>

          <div className="pointer-events-none absolute bottom-24 left-[var(--gutter)] right-[var(--gutter)] z-20 flex items-end justify-between text-limewash sm:bottom-28">
            <span className="rounded-full border border-limewash/18 bg-obsidian/30 px-3.5 py-1.5 text-[11px] font-medium text-limewash/88 backdrop-blur-md">
              {crossed ? "Hold to return" : "Hold for X-Ray"}
            </span>
            <Magnetic strength={0.22}>
              <PillButton
                variant="glass"
                size="md"
                className="pointer-events-auto"
                onClick={() => document.getElementById("atlas")?.scrollIntoView({ behavior: "smooth" })}
                data-plate-ignore
              >
                <span>Explore atlas</span>
                <motion.span
                  animate={{ y: [0, 3, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                >
                  ↓
                </motion.span>
              </PillButton>
            </Magnetic>
            <span className="hidden w-[112px] md:block" aria-hidden />
          </div>
        </div>
      </section>

      <ArchSection />

      <AtlasSection onRegion={(r) => go({ region: r })} />

      <SectorMonoliths onClass={(c) => go({ cls: c })} />

      <MandateRibbon />

      <footer data-chrome="light" className="relative overflow-hidden bg-oxblood px-[var(--gutter)] pb-32 pt-24 text-limewash">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-8% 0px" }}
          transition={{ duration: 0.85, ease: [0.19, 1, 0.22, 1] }}
          className="flex flex-wrap items-center justify-between gap-10"
        >
          <div>
            <Logo tone="light" height={44} />
            <p className="mt-4 text-[14px] text-limewash/70">Global Capital Markets | Private Office</p>
          </div>
          <KFMark size={50} tone="light" animate />
        </motion.div>
        <div className="mt-16">
          <AnimatedLine tone="light" />
          <div className="flex flex-wrap items-center justify-between gap-4 pt-6">
            <span className="label label-light text-limewash/60">Est. 1896 | London | 55 Baker Street</span>
            <SampleNote tone="light" />
          </div>
        </div>
      </footer>
    </main>
  );
}

function ArchSection() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const scaleX = useTransform(scrollYProgress, [0, 0.55], [0.88, 1.16]);

  return (
    <section
      ref={ref}
      data-chrome="dark"
      className="relative z-10 -mt-[3vh] flex flex-col items-center justify-center overflow-hidden bg-transparent pb-10 pt-12 sm:pb-12 sm:pt-14"
    >
      <motion.div
        className="arch-top pointer-events-none absolute inset-x-0 top-0 h-full origin-center bg-plaster"
        style={{ scaleX, willChange: "transform" }}
      />
      <div className="relative mx-auto flex w-full max-w-[1040px] flex-col items-center justify-center px-[var(--gutter)] text-center">
        <div className="w-[min(560px,80vw)]">
          <ArchText text="EIGHT REGIONS | ONE PLATFORM" size={21} />
        </div>
        <Curtain className="-mt-1" delay={0.06}>
          <h2 className="display pt-1 text-[clamp(2.8rem,5.6vw,5.4rem)] leading-[1.12] text-charcoal">
            Where to Build<KFQuestion />
          </h2>
        </Curtain>
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-8% 0px" }}
          transition={{ duration: 0.85, delay: 0.12, ease: [0.19, 1, 0.22, 1] }}
          className="mt-2.5 text-[15px] leading-relaxed text-steel md:whitespace-nowrap"
        >
          Choose a market to begin; region, country and sector can be changed later
        </motion.p>
      </div>
    </section>
  );
}

function AtlasSection({ onRegion }: { onRegion: (r: RegionId) => void }) {
  const { live } = useBook();
  const [hover, setHover] = useState<RegionId | null>(null);
  const [hoverAsset, setHoverAsset] = useState<string | null>(null);
  const openDossier = useUI((s) => s.openDossier);
  const shortlist = usePortal((s) => s.shortlist);
  const publishedCount = usePortal((s) => s.published.length);
  const savedUnderOffer = live.filter((p) => shortlist.includes(p.id) && p.status === "Under offer").length;
  const recentAddedCount = publishedCount > 0 ? publishedCount : live.filter((p) => p.addedAt >= "2026-11-28").length;

  const stats = useMemo(
    () =>
      REGIONS.map((r) => {
        const ps = live.filter((p) => p.region === r.id);
        return {
          r,
          count: ps.length,
          gbp: ps.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0),
          avg: ps.length ? ps.reduce((s, p) => s + p.niy, 0) / ps.length : 0,
        };
      }),
    [live],
  );

  const maxGbp = Math.max(1, ...live.map((p) => convert(p.askingPrice, p.currency, "GBP")));
  const markers: GlobeMarker[] = useMemo(
    () =>
      live.map((p) => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        weight: Math.sqrt(convert(p.askingPrice, p.currency, "GBP") / maxGbp),
        label: p.name,
        sub: `${p.city} | ${pct(p.niy)} | ${money(p.askingPrice, p.currency)}`,
        dim: !!hover && p.region !== hover,
      })),
    [live, hover, maxGbp],
  );
  const focusRegion = hover ? REGIONS.find((r) => r.id === hover)! : null;

  return (
    <section id="atlas" data-chrome="light" className="relative bg-obsidian px-[var(--gutter)] py-14 text-limewash lg:py-16">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-10">
        <div className="relative z-10 flex flex-col justify-center">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <span className="label text-limewash/55">Global markets</span>
            <span className="text-[11.5px] text-limewash/60">
              {recentAddedCount} new listings{savedUnderOffer > 0 ? ` | ${savedUnderOffer} saved under offer` : ` | ${shortlist.length} shortlisted`}
            </span>
          </div>

          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onMouseLeave={() => setHover(null)}
          >
            {stats.map(({ r }, i) => {
              const active = hover === r.id;
              return (
                <motion.button
                  key={r.id}
                  type="button"
                  onMouseEnter={() => setHover(r.id)}
                  onFocus={() => setHover(r.id)}
                  onClick={() => onRegion(r.id)}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-4% 0px" }}
                  transition={{ duration: 0.6, delay: i * 0.04, ease: [0.19, 1, 0.22, 1] }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.985 }}
                  className={`group relative flex min-h-[104px] items-center justify-between gap-4 overflow-hidden rounded-2xl border px-5 py-4 text-left transition-all duration-400 sm:px-6 sm:py-5 ${
                    active
                      ? "border-crimson/65 bg-[#1B2027] shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
                      : "border-limewash/[0.09] bg-[#15191F]/90 hover:border-limewash/25"
                  }`}
                >
                  <div
                    aria-hidden
                    className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-[cubic-bezier(.19,1,.22,1)] ${
                      active ? "opacity-30" : "opacity-0 group-hover:opacity-25"
                    }`}
                  >
                    <Image src={r.plate} alt="" fill sizes="320px" className="object-cover scale-105 transition-transform duration-1000 group-hover:scale-100" />
                    <div className="absolute inset-0 bg-gradient-to-tr from-[#13171C] via-[#13171C]/75 to-transparent" />
                  </div>

                  <motion.span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] origin-left bg-gradient-to-r from-crimson via-crimson/70 to-transparent"
                    initial={false}
                    animate={{ scaleX: active ? 1 : 0 }}
                    transition={{ duration: 0.45, ease: [0.19, 1, 0.22, 1] }}
                  />

                  <div className="relative z-10 min-w-0">
                    <h3 className="display text-[clamp(1.45rem,1.9vw,1.85rem)] leading-tight text-white transition-transform duration-400 group-hover:translate-x-1">
                      {r.label}
                    </h3>
                    <p className="mt-1 line-clamp-1 text-[12px] text-limewash/55">{r.blurb}</p>
                  </div>

                  <span
                    className={`relative z-10 shrink-0 text-[15px] transition-all duration-300 ${
                      active ? "translate-x-1 text-crimson" : "text-limewash/40 group-hover:text-limewash/80"
                    }`}
                  >
                    →
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="relative h-[440px] w-full sm:h-[500px] lg:h-[580px]">
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40 blur-[100px]"
            style={{ background: "radial-gradient(circle, rgba(77,98,120,0.45) 0%, rgba(208,16,58,0.14) 48%, transparent 74%)" }}
          />
          <div className="absolute inset-0">
            <Globe
              markers={markers}
              theme="dark"
              arcs
              focus={focusRegion ? { lat: focusRegion.lat, lng: focusRegion.lng, zoom: 1.15 } : null}
              activeId={hoverAsset}
              onHover={setHoverAsset}
              onSelect={(id) => openDossier(id)}
              className="h-full w-full"
            />
          </div>

          <AnimatePresence mode="wait">
            {focusRegion && (
              <motion.div
                key={focusRegion.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.35, ease: [0.19, 1, 0.22, 1] }}
                className="pointer-events-none absolute bottom-3 right-2 hidden items-center gap-3.5 rounded-2xl border border-limewash/15 bg-obsidian/80 p-2.5 pr-4 backdrop-blur-md lg:flex"
              >
                <span className="relative h-12 w-16 overflow-hidden rounded-xl bg-charcoal">
                  <Image src={focusRegion.plate} alt="" fill sizes="64px" className="object-cover" />
                </span>
                <div>
                  <div className="serif text-[16px] leading-tight text-white">{focusRegion.label}</div>
                  <div className="mt-0.5 text-[11px] text-limewash/60">{focusRegion.blurb}</div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function SectorMonoliths({ onClass }: { onClass: (c: AssetClassId | "all") => void }) {
  const { live } = useBook();
  const [active, setActive] = useState<number>(1);

  const sectorStats = useMemo(
    () =>
      CLASSES.map((c) => {
        const ps = c.id === "all" ? live : live.filter((p) => p.assetClass === c.id);
        const ys = ps.map((p) => p.niy);
        return {
          c,
          count: ps.length,
          range: ys.length ? `${Math.min(...ys).toFixed(2)}–${Math.max(...ys).toFixed(2)}% NIY` : "—",
        };
      }),
    [live],
  );

  return (
    <section id="sectors" data-chrome="dark" className="relative bg-plaster px-[var(--gutter)] pb-28 pt-24">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <span className="label text-stone-500">Asset classes</span>
          <Curtain className="mt-1">
            <h2 className="display text-[clamp(2.6rem,5.4vw,5.4rem)] leading-[1.12] text-charcoal">
              Seven sectors<KFPeriod />
            </h2>
          </Curtain>
        </div>
      </div>

      <div className="mt-10 hidden h-[520px] gap-3 lg:flex">
        {sectorStats.map(({ c }, i) => {
          const isOpen = active === i;
          return (
            <motion.button
              key={c.id}
              type="button"
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={() => onClass(c.id)}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-6% 0px" }}
              transition={{ duration: 0.7, delay: i * 0.05, ease: [0.19, 1, 0.22, 1] }}
              style={{
                flex: isOpen ? 3.8 : 1,
                transition: "flex 0.72s cubic-bezier(0.19, 1, 0.22, 1)",
              }}
              className="group relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-[24px] bg-obsidian text-left text-limewash shadow-ambient"
            >
              <Image
                src={c.plate}
                alt={c.label}
                fill
                sizes="(min-width: 1280px) 40vw, 60vw"
                className={`object-cover transition-all duration-[1100ms] ease-[cubic-bezier(.19,1,.22,1)] ${
                  isOpen ? "scale-100 brightness-[0.86]" : "scale-110 brightness-[0.44] grayscale-[30%]"
                }`}
              />
              <div
                className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${
                  isOpen
                    ? "bg-gradient-to-t from-obsidian/88 via-obsidian/20 to-obsidian/30 opacity-100"
                    : "bg-gradient-to-t from-obsidian/92 via-obsidian/45 to-obsidian/40 opacity-100"
                }`}
              />

              <div className="relative z-10 flex items-center justify-between p-5">
                <span className={`label transition-colors duration-300 ${isOpen ? "text-crimson" : "text-limewash/60"}`}>
                  {String(i + 1).padStart(2, "0")}
                </span>
              </div>

              <div
                className={`pointer-events-none absolute inset-x-0 bottom-7 z-10 flex justify-center transition-opacity duration-300 ${
                  isOpen ? "opacity-0" : "opacity-100"
                }`}
              >
                <span
                  className="serif whitespace-nowrap text-[18px] tracking-[-0.01em] text-limewash/90"
                  style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
                >
                  {c.short}
                </span>
              </div>

              <div
                className={`relative z-10 p-6 transition-all duration-500 ease-[cubic-bezier(.19,1,.22,1)] ${
                  isOpen ? "translate-y-0 opacity-100 delay-100" : "pointer-events-none translate-y-4 opacity-0"
                }`}
              >
                <h3 className="display max-w-[16ch] text-[clamp(1.7rem,2.4vw,2.45rem)] leading-[1.08] text-white">
                  {c.label}
                </h3>
                <p className="mt-2 max-w-[34ch] text-[13.5px] text-limewash/75">{c.note}</p>
                <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-limewash/25 bg-limewash/12 px-4 py-2 text-[12px] font-medium text-white backdrop-blur-md transition-colors duration-300 group-hover:border-crimson group-hover:bg-crimson">
                  <span>Explore sector</span>
                  <span>→</span>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:hidden">
        {sectorStats.map(({ c }, i) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onClass(c.id)}
            className="group relative flex h-[220px] flex-col justify-between overflow-hidden rounded-2xl bg-obsidian p-5 text-left text-limewash shadow-pill"
          >
            <Image src={c.plate} alt={c.label} fill sizes="50vw" className="object-cover brightness-[0.65] transition-transform duration-700 group-hover:scale-105" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/85 via-obsidian/20 to-obsidian/30" />
            <div className="relative z-10 flex items-center justify-between">
              <span className="label text-crimson">{String(i + 1).padStart(2, "0")}</span>
            </div>
            <div className="relative z-10">
              <h3 className="display text-[22px] leading-tight text-white">{c.label}</h3>
              <p className="mt-1 text-[12px] text-limewash/70">{c.note}</p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

const CHAPTERS = [
  { id: "hero", label: "Hero", pos: 0 },
  { id: "atlas", label: "Atlas", pos: 33 },
  { id: "sectors", label: "Sectors", pos: 67 },
  { id: "selected", label: "Selected", pos: 100 },
] as const;

function ScrollGauge() {
  const { scrollYProgress } = useScroll();
  const y = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);
  const opacity = useTransform(scrollYProgress, [0.12, 0.22], [0, 1]);
  const [hovered, setHovered] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    return scrollYProgress.on("change", (v) => {
      const idx = v < 0.22 ? 0 : v < 0.52 ? 1 : v < 0.82 ? 2 : 3;
      setActiveIdx((prev) => (prev === idx ? prev : idx));
    });
  }, [scrollYProgress]);

  return (
    <motion.nav
      aria-label="Page chapters"
      style={{ opacity }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed left-[calc(var(--gutter)*0.45)] top-1/2 z-30 hidden -translate-y-1/2 mix-blend-difference lg:block"
    >
      <div className="relative h-[144px] w-px bg-white/35">
        {CHAPTERS.map((ch, idx) => {
          const isCurrent = idx === activeIdx;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => document.getElementById(ch.id)?.scrollIntoView({ behavior: "smooth" })}
              style={{ top: `${ch.pos}%` }}
              className="group absolute -left-1.5 flex -translate-y-1/2 items-center gap-2.5 py-1.5 text-left"
              aria-label={`Jump to ${ch.label}`}
            >
              <span
                className={`block h-px transition-all ${
                  isCurrent ? "w-5 bg-white" : "w-3 bg-white/55 group-hover:w-5 group-hover:bg-white"
                }`}
              />
              <span
                className={`label whitespace-nowrap text-[9.5px] text-white transition-all duration-300 ${
                  hovered ? (isCurrent ? "translate-x-0 opacity-100" : "translate-x-0 opacity-65 hover:opacity-100") : "pointer-events-none -translate-x-1 opacity-0"
                }`}
              >
                {ch.label}
              </span>
            </button>
          );
        })}
        <motion.span className="pointer-events-none absolute -left-[3px] h-[7px] w-[7px] rounded-full bg-white" style={{ top: y }} />
      </div>
    </motion.nav>
  );
}
