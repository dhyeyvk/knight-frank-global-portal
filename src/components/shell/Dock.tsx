"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useAssistant } from "@/lib/useAssistant";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { ADVISORY_PROMPTS, SHOWCASE_PROMPTS, STARTER_SCREENS } from "@/lib/assistant/respond";
import { clearConstraint, describe, runFilters, suggestRelaxations, toQuery } from "@/lib/filters";
import { downloadShortlistBriefing } from "@/lib/briefing-pdf";
import type { FilterState } from "@/lib/types";
import { convert, money } from "@/lib/fx";
import { pct } from "@/lib/format";
import { formatGbpCost, formatLatency } from "@/lib/ai/pricing";
import { KFMark, KFPeriod } from "../brand/Brand";
import { PillButton } from "../ui/PillButton";
import { Magnetic } from "../ui/Magnetic";

export function Dock() {
  const path = usePathname();
  const router = useRouter();
  const { live, byId } = useBook();
  const open = useUI((s) => s.dockOpen);
  const setOpen = useUI((s) => s.setDockOpen);
  const thread = useUI((s) => s.thread);
  const replaceLastTurn = useUI((s) => s.replaceLastTurn);
  const clearThread = useUI((s) => s.clearThread);
  const setFilters = useUI((s) => s.setFilters);
  const openDossier = useUI((s) => s.openDossier);
  const setOffice = useUI((s) => s.setOffice);
  const setCompareOpen = useUI((s) => s.setCompareOpen);
  const compareOpen = useUI((s) => s.compareOpen);
  const dossierId = useUI((s) => s.dossierId);
  const shortlist = usePortal((s) => s.shortlist);
  const compare = usePortal((s) => s.compare);
  const toggleShortlist = usePortal((s) => s.toggleShortlist);
  const toggleCompare = usePortal((s) => s.toggleCompare);
  const setCompare = usePortal((s) => s.setCompare);
  const savedSearches = usePortal((s) => s.savedSearches ?? []);
  const saveSearch = usePortal((s) => s.saveSearch);
  const removeSavedSearch = usePortal((s) => s.removeSavedSearch);
  const ackSavedSearch = usePortal((s) => s.ackSavedSearch);
  const reporting = usePortal((s) => s.reporting);
  const notify = useUI((s) => s.notify);
  const run = useAssistant();

  const [q, setQ] = useState("");
  const [thinking, setThinking] = useState(false);
  const [showShowcase, setShowShowcase] = useState(false);
  const [expandedTurns, setExpandedTurns] = useState<Record<string, boolean>>({});
  const [workingOpen, setWorkingOpen] = useState<Record<string, boolean>>({});
  const input = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const hideDock = path === "/admin";
  const activeShortlistCount = shortlist.filter((id) => {
    const p = byId.get(id);
    return !!p && !p.archived;
  }).length;
  const activeCompareItems = compare
    .map((id) => byId.get(id))
    .filter((p): p is NonNullable<typeof p> => !!p && !p.archived);
  const activeCompareCount = activeCompareItems.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hideDock) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useUI.getState().dockOpen);
      }
      if (e.key === "Escape" && useUI.getState().dockOpen) {
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [setOpen, hideDock]);

  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 220);
  }, [open]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [thread.length, thinking, open]);

  if (hideDock) return null;

  const submit = async (text: string) => {
    const clean = text.trim();
    if (!clean || thinking) return;
    setQ("");
    setThinking(true);
    try {
      await run(clean);
    } finally {
      setThinking(false);
    }
  };

  const applyFilterState = (f: FilterState, label?: string) => {
    const latest = thread[thread.length - 1]?.answer;
    const out = runFilters(live, f, { shortlist });
    const avgYield = out.results.length ? out.results.reduce((s, p) => s + p.niy, 0) / out.results.length : null;
    const totalValueGBP = out.results.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);
    setFilters(f);
    if (latest) {
      replaceLastTurn({
        ...latest,
        filters: f,
        tokens: describe(f),
        results: out.results,
        exclusions: out.exclusions,
        relaxations: out.results.length ? [] : suggestRelaxations(live, f, { shortlist }),
        avgYield,
        totalValueGBP,
        kind: out.results.length ? "results" : "empty",
        answer: out.results.length
          ? `${label ? `${label}: ` : ""}${out.results.length} ${out.results.length === 1 ? "asset qualifies" : "assets qualify"} (${avgYield ? pct(avgYield) : "—"} avg NIY).`
          : "No exact matches for the remaining filters.",
      });
    }
    if (path !== "/portal") router.push(`/portal?${toQuery(f)}`);
  };

  const removeToken = (key: Parameters<typeof clearConstraint>[1]) => {
    const latest = thread[thread.length - 1]?.answer;
    if (!latest) return;
    applyFilterState(clearConstraint(latest.filters, key));
  };

  const showCollapsedPill = !open && !dossierId;

  return (
    <>
      <AnimatePresence>
        {showCollapsedPill && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
            className="pointer-events-none fixed inset-x-0 bottom-5 z-[74] flex justify-center px-4 sm:bottom-6"
          >
            <div className="glass pointer-events-auto flex w-full max-w-[540px] items-center gap-2 rounded-full p-1.5 text-charcoal">
              <button
                onClick={() => setOpen(true)}
                data-cursor="Ask"
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-full py-1.5 pl-1.5 pr-3 text-left transition-colors hover:bg-charcoal/[0.04]"
                aria-label="Ask Knight Frank AI Advisor (Command K)"
              >
                <Magnetic strength={0.28}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white shadow-pill ring-1 ring-charcoal/[0.06]">
                    <KFMark size={18} tone="crimson" animate />
                  </span>
                </Magnetic>
                <span className="truncate text-[13.5px] font-medium text-charcoal/85 transition-colors group-hover:text-charcoal">
                  {compareOpen ? "Ask Knight Frank AI Advisor about this comparison" : "Ask Knight Frank AI Advisor"}
                </span>
                <span className="ml-auto hidden shrink-0 rounded-full border border-charcoal/15 bg-plaster px-2 py-0.5 text-[10.5px] font-medium text-stone-500 sm:inline">
                  ⌘K
                </span>
              </button>

              {!compareOpen && (
                <div className="flex shrink-0 items-center gap-1.5 pr-0.5">
                  <PillButton variant="soft" size="sm" onClick={() => setOffice("saved")}>
                    <span className="text-[11px] sm:text-inherit">Saved</span>
                    <span className="tnum font-semibold">{activeShortlistCount}</span>
                  </PillButton>
                  <PillButton
                    variant={activeCompareCount >= 2 ? "crimson" : "soft"}
                    size="sm"
                    onClick={() => (activeCompareCount >= 2 ? setCompareOpen(true) : setOffice("saved"))}
                  >
                    {activeCompareItems.length > 0 && (
                      <span className="hidden -space-x-1.5 sm:flex" aria-hidden>
                        {activeCompareItems.slice(0, 3).map((item) => (
                          <span key={item.id} className="relative h-4 w-4 overflow-hidden rounded-full ring-1 ring-white/80">
                            <Image src={item.image} alt="" fill sizes="20px" className="object-cover" />
                          </span>
                        ))}
                      </span>
                    )}
                    <span className="text-[11px] sm:text-inherit">Compare</span>
                    <span className="tnum font-semibold">{activeCompareCount}</span>
                  </PillButton>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-[76] bg-obsidian/22 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28 }}
              onClick={() => setOpen(false)}
            />
            <motion.aside
              role="dialog"
              aria-modal
              aria-label="Ask Knight Frank AI Advisor"
              initial={{ x: "100%", opacity: 0.7 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "100%", opacity: 0.7 }}
              transition={{ duration: 0.48, ease: [0.19, 1, 0.22, 1] }}
              className="shadow-ambient fixed bottom-3 right-3 top-3 z-[78] flex w-[calc(100%-24px)] max-w-[520px] flex-col overflow-hidden rounded-3xl border border-stone/85 bg-alabaster text-charcoal"
              data-lenis-prevent
            >
              <div className="relative h-[2px] w-full shrink-0 overflow-hidden bg-transparent">
                {thinking && (
                  <motion.span
                    className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-crimson to-transparent"
                    animate={{ x: ["-100%", "360%"] }}
                    transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
                  />
                )}
              </div>

              <header className="flex shrink-0 items-center justify-between border-b border-stone/70 bg-limewash/90 px-5 py-3.5 sm:px-6">
                <div className="flex items-center gap-3">
                  <span className="grid h-8 w-8 place-items-center rounded-full border border-stone/70 bg-white shadow-pill">
                    <KFMark size={16} tone="crimson" animate={thinking} />
                  </span>
                  <span className="serif text-[17px] font-medium tracking-[-0.015em] text-charcoal">
                    Ask Knight Frank AI Advisor
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {thread.length > 0 && (
                    <PillButton variant="soft" size="xs" onClick={() => clearThread()}>
                      New chat
                    </PillButton>
                  )}
                  <PillButton variant="surface" size="xs" onClick={() => setOpen(false)}>
                    Esc
                  </PillButton>
                </div>
              </header>

              <div ref={scrollRef} className="thin-scroll flex-1 overflow-y-auto px-5 py-6 sm:px-6">
                {thread.length === 0 && !thinking ? (
                  <div className="flex flex-col">
                    <div className="mb-7 flex flex-col items-start">
                      <div className="grid h-11 w-11 place-items-center rounded-2xl border border-stone/70 bg-white shadow-pill">
                        <KFMark size={22} tone="crimson" animate />
                      </div>
                      <h2 className="display mt-4 text-[27px] leading-[1.12] text-charcoal">
                        Screen the global book<KFPeriod />
                      </h2>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-steel">
                        Ask by region, sector, yield, lot size, tenure, WAULT, or climate profile.
                      </p>
                    </div>

                    <div className="space-y-5">
                      <div>
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <span className="label text-stone-500">Quick screens</span>
                          <button
                            type="button"
                            onClick={() => setShowShowcase((v) => !v)}
                            className="text-[11px] font-medium text-crimson transition-opacity hover:opacity-75"
                          >
                            {showShowcase ? "Brief prompts" : "Advanced scenarios →"}
                          </button>
                        </div>
                        <div className="space-y-2">
                          {(showShowcase ? SHOWCASE_PROMPTS : STARTER_SCREENS).map((p) => (
                            <button
                              key={p}
                              onClick={() => submit(p)}
                              className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-stone/75 bg-white px-4 py-3 text-left text-[13px] text-charcoal transition-all duration-200 hover:border-crimson/45 hover:shadow-pill"
                            >
                              <span className="leading-snug">{p}</span>
                              <span className="shrink-0 text-stone-500 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-crimson">
                                →
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {savedSearches.length > 0 && (
                        <div>
                          <div className="label mb-2.5 text-stone-500">Saved alerts</div>
                          <div className="space-y-2">
                            {savedSearches.map((ss) => {
                              const currentCount = runFilters(live, ss.filters, { shortlist }).results.length;
                              const newMatches = Math.max(0, currentCount - ss.lastCount);
                              return (
                                <div
                                  key={ss.id}
                                  className="flex items-center justify-between gap-2 rounded-2xl border border-stone/75 bg-white px-3.5 py-2.5"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      ackSavedSearch(ss.id, currentCount);
                                      submit(ss.query);
                                    }}
                                    className="min-w-0 flex-1 text-left"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="truncate text-[13px] font-medium text-charcoal">{ss.name}</span>
                                      {newMatches > 0 && (
                                        <span className="shrink-0 rounded-full bg-crimson px-2 py-0.5 text-[10px] font-medium text-white">
                                          {newMatches} new match{newMatches === 1 ? "" : "es"}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-steel">{currentCount} matching now</div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeSavedSearch(ss.id)}
                                    aria-label="Delete saved alert"
                                    className="px-1.5 text-[12px] text-stone-500 hover:text-crimson"
                                  >
                                    ×
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="label mb-2.5 text-stone-500">Advisory</div>
                        <div className="flex flex-wrap gap-2">
                          {ADVISORY_PROMPTS.map((p) => (
                            <PillButton key={p} variant="surface" size="sm" onClick={() => submit(p)}>
                              {p}
                            </PillButton>
                          ))}
                          {activeShortlistCount > 0 && (
                            <PillButton
                              variant="soft"
                              size="sm"
                              onClick={() => {
                                const items = shortlist
                                  .map((id) => byId.get(id))
                                  .filter((p): p is NonNullable<typeof p> => !!p && !p.archived);
                                downloadShortlistBriefing(items, reporting);
                                notify("CIO Briefing PDF ready", `${items.length} shortlisted assets compiled.`);
                              }}
                            >
                              Prepare CIO briefing PDF ({activeShortlistCount})
                            </PillButton>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {thread.map((turn, idx) => {
                      const a = turn.answer;
                      const isLatest = idx === thread.length - 1;
                      return (
                        <motion.div
                          key={turn.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.35, ease: [0.19, 1, 0.22, 1] }}
                          className="space-y-3"
                        >
                          <div className="flex justify-end">
                            <div className="max-w-[84%] rounded-2xl rounded-br-sm bg-charcoal px-4 py-2.5 text-[13.5px] leading-snug text-limewash shadow-pill">
                              {turn.query}
                            </div>
                          </div>

                          <div className="rounded-2xl rounded-tl-sm border border-stone/75 bg-white p-4 shadow-pill">
                            <div className="mb-2.5 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <KFMark size={13} tone="crimson" />
                                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone-500">
                                  Knight Frank AI Advisor
                                </span>
                              </div>
                              {turn.telemetry && (
                                <span
                                  className="tnum text-[10.5px] text-stone-500"
                                  title={
                                    turn.telemetry.engine !== "local"
                                      ? `Provider: ${turn.telemetry.engine.toUpperCase()} | Model: ${turn.telemetry.model} | Input: ${turn.telemetry.inputTokens.toLocaleString("en-GB")} tok${turn.telemetry.cachedTokens ? ` (${turn.telemetry.cachedTokens.toLocaleString("en-GB")} cached)` : ""} | Output: ${turn.telemetry.outputTokens.toLocaleString("en-GB")} tok | TTFT: ${formatLatency(turn.telemetry.ttftMs)} | Total: ${formatLatency(turn.telemetry.latencyMs)}`
                                      : `Deterministic engine | TTFT: ${formatLatency(turn.telemetry.ttftMs)} | Total: ${formatLatency(turn.telemetry.latencyMs)}`
                                  }
                                >
                                  {turn.telemetry.engine !== "local"
                                    ? `${formatLatency(turn.telemetry.latencyMs)} | ${formatGbpCost(turn.telemetry.costGbp)} est. | ${turn.telemetry.totalTokens.toLocaleString("en-GB")} tok`
                                    : `${formatLatency(turn.telemetry.latencyMs)} | £0.000`}
                                </span>
                              )}
                            </div>

                            <div className="space-y-3">
                              {turn.streaming && a.steps && a.steps.length > 0 && !a.answer && (
                                <div className="flex flex-wrap items-center gap-1.5 border-l-2 border-crimson/55 bg-plaster/70 px-3 py-2 text-[11.5px] text-steel">
                                  {a.steps.map((st, si) => (
                                    <span key={st} className="inline-flex items-center gap-1.5">
                                      {si > 0 && <span className="text-stone-500">→</span>}
                                      <span className={si === a.steps!.length - 1 ? "font-medium text-charcoal" : ""}>{st}</span>
                                    </span>
                                  ))}
                                </div>
                              )}

                              <p className="text-[13.8px] leading-[1.6] text-charcoal/95">
                                {a.answer || "Screening matching assets…"}
                              </p>

                              {a.allocation && a.allocation.items.length > 0 && (
                                <div className="rounded-xl border border-stone/80 bg-plaster/80 p-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone/70 pb-2">
                                    <span className="label text-[9.5px] text-crimson">Capital Allocation Basket</span>
                                    <span className="tnum text-[11px] font-medium text-charcoal">
                                      {a.allocation.utilizationPct}% of {a.allocation.budgetFormatted}
                                    </span>
                                  </div>
                                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                                    <div>
                                      <div className="label label-light text-[9px] text-stone-500">Deployed</div>
                                      <div className="figure text-[16px] font-medium text-charcoal">{a.allocation.totalCostFormatted}</div>
                                    </div>
                                    <div>
                                      <div className="label label-light text-[9px] text-stone-500">Blended NIY</div>
                                      <div className="figure text-[16px] font-medium text-crimson">{a.allocation.blendedNiyPct.toFixed(2)}%</div>
                                    </div>
                                    <div>
                                      <div className="label label-light text-[9px] text-stone-500">Avg WAULT</div>
                                      <div className="figure text-[16px] font-medium text-charcoal">{a.allocation.blendedWaultYears.toFixed(1)} yrs</div>
                                    </div>
                                  </div>
                                  {a.allocation.regionMix.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-steel">
                                      {a.allocation.regionMix.map((r) => (
                                        <span key={r.label}>
                                          {r.label} <strong className="tnum font-medium text-charcoal">{r.pct}%</strong>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-stone/65 pt-2.5">
                                    {a.allocation.items.length >= 2 && (
                                      <PillButton
                                        variant="crimson"
                                        size="xs"
                                        onClick={() => {
                                          setCompare(a.allocation!.items.slice(0, 3).map((x) => x.id));
                                          setOpen(false);
                                          setCompareOpen(true);
                                        }}
                                      >
                                        Compare basket →
                                      </PillButton>
                                    )}
                                    <PillButton
                                      variant="surface"
                                      size="xs"
                                      onClick={() => {
                                        let added = 0;
                                        for (const it of a.allocation!.items) {
                                          const prop = byId.get(it.id);
                                          if (prop && !shortlist.includes(prop.id)) {
                                            toggleShortlist(prop);
                                            added++;
                                          }
                                        }
                                        notify("Basket shortlisted", added ? `${added} assets added to shortlist.` : "All basket assets already shortlisted.");
                                      }}
                                    >
                                      Shortlist all
                                    </PillButton>
                                  </div>
                                </div>
                              )}

                              {a.stressTest && a.stressTest.rows.length > 0 && (
                                <div className="rounded-xl border border-stone/80 bg-plaster/80 p-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone/70 pb-2">
                                    <span className="label text-[9.5px] text-crimson">
                                      10-Yr Unlevered IRR Stress ({a.stressTest.exitYieldShiftBps >= 0 ? "+" : ""}
                                      {a.stressTest.exitYieldShiftBps}bps exit)
                                    </span>
                                    {a.stressTest.fxShiftPct !== 0 && (
                                      <span className="tnum text-[10.5px] text-steel">FX {a.stressTest.fxShiftPct}%</span>
                                    )}
                                  </div>
                                  <div className="mt-2 divide-y divide-stone/60 text-[12px]">
                                    {a.stressTest.rows.map((row, ri) => (
                                      <div key={row.id} className="flex items-center justify-between gap-2 py-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            openDossier(row.id);
                                            setOpen(false);
                                          }}
                                          className="truncate text-left font-medium text-charcoal hover:text-crimson"
                                        >
                                          {row.name}
                                        </button>
                                        <span className="tnum shrink-0">
                                          <span className="text-steel">{row.baseIrrPct.toFixed(1)}% → </span>
                                          <strong className={ri === 0 ? "text-crimson" : "text-charcoal"}>{row.stressedIrrPct.toFixed(2)}%</strong>
                                          <span className="ml-1 text-[10.5px] text-stone-500">({row.irrDeltaBps}bps)</span>
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {isLatest && a.tokens.length > 0 && a.kind !== "advisory" && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {a.tokens.map((t, i) => (
                                    <PillButton
                                      key={t.key + i}
                                      variant="soft"
                                      size="xs"
                                      className="max-w-full"
                                      onClick={() => removeToken(t.key)}
                                      title={`${t.label} — remove filter`}
                                    >
                                      <span className="max-w-[210px] truncate">{t.label}</span>
                                      <span className="shrink-0 text-stone-500">×</span>
                                    </PillButton>
                                  ))}
                                </div>
                              )}

                              {a.exclusions.length > 0 && (
                                <div className="space-y-0.5 border-l-2 border-crimson/35 bg-plaster/65 py-2 pl-3 pr-2.5 text-[11.5px] text-steel">
                                  {a.exclusions.slice(0, 3).map((e) => (
                                    <div key={e.property.id}>
                                      <span className="font-medium text-charcoal">Excluded:</span> {e.property.name} ({e.reason})
                                    </div>
                                  ))}
                                </div>
                              )}

                              {a.notes.length > 0 && (
                                <div className="text-[11.5px] text-steel">{a.notes.join(" | ")}</div>
                              )}

                              {a.insights && a.insights.length > 0 && (
                                <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-stone/75 bg-plaster/75">
                                  {a.insights.map((ins) => (
                                    <div key={ins.label} className="border-r border-stone/65 px-2.5 py-2 last:border-r-0">
                                      <div className="label label-light text-[9px] text-stone-500">{ins.label}</div>
                                      <div className={`figure mt-0.5 text-[17px] font-medium ${ins.accent ? "text-crimson" : "text-charcoal"}`}>
                                        {ins.value}
                                      </div>
                                      {ins.sub && <div className="truncate text-[10.5px] text-steel">{ins.sub}</div>}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {a.results.length > 0 && (
                                <div className="space-y-2 pt-0.5">
                                  <AssetShelfList
                                    items={expandedTurns[turn.id] ? a.results : a.results.slice(0, 4)}
                                    shortlist={shortlist}
                                    compare={compare}
                                    onOpen={(id) => {
                                      openDossier(id);
                                      setOpen(false);
                                    }}
                                    onCompare={toggleCompare}
                                    onShortlist={toggleShortlist}
                                  />
                                  {a.results.length > 4 && (
                                    <button
                                      type="button"
                                      onClick={() => setExpandedTurns((prev) => ({ ...prev, [turn.id]: !prev[turn.id] }))}
                                      className="text-[12px] font-medium text-steel transition-colors hover:text-crimson"
                                    >
                                      {expandedTurns[turn.id] ? "Show fewer" : `Show all ${a.results.length} matches`}
                                    </button>
                                  )}
                                </div>
                              )}

                              {a.results.length === 0 && a.relaxations && a.relaxations.length > 0 && (
                                <div className="space-y-1.5 rounded-xl border border-stone/75 bg-plaster/65 p-3">
                                  <div className="label text-[9.5px] text-stone-500">One-click alternatives</div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {a.relaxations.map((opt) => (
                                      <PillButton
                                        key={opt.label}
                                        variant="surface"
                                        size="xs"
                                        onClick={() => applyFilterState(opt.filters, opt.label.split(" → ")[0])}
                                      >
                                        {opt.label}
                                      </PillButton>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {a.working && a.working.sources.length > 0 && !turn.streaming && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => setWorkingOpen((prev) => ({ ...prev, [turn.id]: !prev[turn.id] }))}
                                    className="text-[11px] font-medium text-stone-500 transition-colors hover:text-charcoal"
                                  >
                                    {workingOpen[turn.id] ? "Hide working" : "Show working"} | {a.working.checkedFigures} figures checked against property data
                                  </button>
                                  {workingOpen[turn.id] && (
                                    <div className="mt-1.5 rounded-xl border border-stone/65 bg-plaster/55 px-3 py-2 text-[11px] leading-relaxed text-steel">
                                      <span className="font-medium text-charcoal">Sources:</span> {a.working.sources.join(", ")}
                                    </div>
                                  )}
                                </div>
                              )}

                              {(a.results.length > 0 || a.compareIds.length >= 2 || (a.kind === "lookup" && a.focus) || a.tokens.length > 0) && (
                                <div className="flex flex-wrap items-center gap-2 border-t border-stone/55 pt-3">
                                  {a.results.length > 0 && a.kind !== "lookup" && (
                                    <PillButton
                                      variant="solid"
                                      size="xs"
                                      onClick={() => {
                                        setFilters(a.filters);
                                        setCompareOpen(false);
                                        setOpen(false);
                                        if (path !== "/portal") router.push(`/portal?${toQuery(a.filters)}`);
                                      }}
                                    >
                                      View {a.results.length} on portal →
                                    </PillButton>
                                  )}
                                  {a.tokens.length > 0 && a.kind !== "lookup" && (
                                    <PillButton
                                      variant="soft"
                                      size="xs"
                                      onClick={() => {
                                        const label = a.tokens
                                          .slice(0, 2)
                                          .map((t) => t.label)
                                          .join(" · ");
                                        saveSearch(label || turn.query.slice(0, 36), turn.query, a.filters, a.results.length);
                                        notify("Search alert saved", "New Admin listings matching this screen will trigger an alert.");
                                      }}
                                    >
                                      Save alert
                                    </PillButton>
                                  )}
                                  {a.compareIds.length >= 2 && (
                                    <PillButton
                                      variant="crimson"
                                      size="xs"
                                      onClick={() => {
                                        setCompare(a.compareIds);
                                        setCompareOpen(true);
                                        setOpen(false);
                                      }}
                                    >
                                      Compare ({a.compareIds.length}) →
                                    </PillButton>
                                  )}
                                  {a.kind === "lookup" && a.focus && (
                                    <PillButton
                                      variant="crimson"
                                      size="xs"
                                      onClick={() => {
                                        openDossier(a.focus!.id);
                                        setOpen(false);
                                      }}
                                    >
                                      Open dossier →
                                    </PillButton>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {isLatest && a.followUps.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pl-1">
                              {a.followUps.map((fu) => (
                                <PillButton key={fu} variant="surface" size="xs" onClick={() => submit(fu)}>
                                  {fu}
                                </PillButton>
                              ))}
                            </div>
                          )}
                        </motion.div>
                      );
                    })}

                    {thinking && (
                      <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-tl-sm border border-stone/75 bg-white px-4 py-3 shadow-pill">
                        <KFMark size={14} tone="crimson" animate />
                        <span className="text-[12.5px] text-steel">Screening global book…</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="shrink-0 border-t border-stone/70 bg-plaster/70 p-4 sm:px-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit(q);
                  }}
                  className="flex items-center gap-2 rounded-full border border-stone bg-white py-1.5 pl-4 pr-1.5 shadow-pill transition-all duration-200 focus-within:border-crimson/55 focus-within:shadow-[0_0_0_3px_rgba(200,16,46,0.08)]"
                >
                  <input
                    ref={input}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={
                      thread.length
                        ? "Refine (e.g. “only freehold”, “compare top 2”)…"
                        : "Ask about markets, yields, ESG, or assets…"
                    }
                    className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-charcoal !outline-none focus:!outline-none focus-visible:!outline-none placeholder:text-stone-500"
                    aria-label="Ask Knight Frank AI Advisor"
                  />
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    aria-label="Send query"
                    className="inline-flex h-9 items-center gap-2 rounded-full bg-crimson px-4 text-[12px] font-medium text-white shadow-pill transition-colors hover:bg-crimson-deep"
                  >
                    <span>Ask</span>
                    <KFMark size={12} tone="light" />
                  </motion.button>
                </form>
                <p className="mt-2 text-center text-[10.5px] leading-snug text-stone-500">
                  Knight Frank AI Advisor can make mistakes. Verify figures against official memoranda.
                </p>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

function AssetShelfList({
  items,
  shortlist,
  compare,
  onOpen,
  onCompare,
  onShortlist,
}: {
  items: ReturnType<typeof runFilters>["results"];
  shortlist: string[];
  compare: string[];
  onOpen: (id: string) => void;
  onCompare: (id: string) => void;
  onShortlist: (p: ReturnType<typeof runFilters>["results"][number]) => void;
}) {
  return (
    <div className="space-y-1.5">
      {items.map((p) => {
        const saved = shortlist.includes(p.id);
        const inComp = compare.includes(p.id);
        return (
          <div
            key={p.id}
            className="flex items-center gap-2.5 rounded-xl border border-stone/65 bg-plaster/45 p-2 transition-all hover:border-crimson/35 hover:bg-plaster/85"
          >
            <button onClick={() => onOpen(p.id)} className="group flex min-w-0 flex-1 items-center gap-2.5 text-left">
              <span className="relative h-10 w-13 shrink-0 overflow-hidden rounded-lg bg-sunken">
                <Image src={p.image} alt="" fill sizes="52px" className="object-cover transition-transform duration-700 group-hover:scale-105" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="serif block truncate text-[14.5px] leading-tight transition-colors group-hover:text-crimson">
                  {p.name}
                </span>
                <span className="block truncate text-[11px] text-steel">
                  {p.city} | {p.tenure} | {money(p.askingPrice, p.currency)}
                </span>
              </span>
              <span className="figure shrink-0 text-[15px] font-medium text-crimson">{pct(p.niy)}</span>
            </button>
            <div className="flex shrink-0 items-center gap-1">
              <PillButton
                variant="soft"
                size="xs"
                active={inComp}
                activeTone="crimson"
                className="!px-2"
                onClick={() => onCompare(p.id)}
                title="Compare"
              >
                {inComp ? "✓" : "+"}
              </PillButton>
              <PillButton
                variant="soft"
                size="xs"
                active={saved}
                activeTone="obsidian"
                className="!px-2"
                onClick={() => onShortlist(p)}
                title={saved ? "Remove from shortlist" : "Shortlist"}
              >
                <svg viewBox="0 0 16 16" width="11" height="11">
                  <path d="M4 2.5h8v11l-4-3-4 3z" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </PillButton>
            </div>
          </div>
        );
      })}
    </div>
  );
}
