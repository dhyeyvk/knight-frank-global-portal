"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { usePortal, useUI, type QueryTelemetry } from "@/lib/store";
import { downloadICMemo } from "@/lib/ic-pdf";
import { formatGbpCost, formatLatency, type AiEngine } from "@/lib/ai/pricing";
import { money } from "@/lib/fx";
import { pct } from "@/lib/format";
import { CLIENT } from "@/lib/data/client";
import { PillButton } from "../ui/PillButton";
import type { ChairDecision } from "@/app/api/ic/route";
import type { Property } from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  property: Property;
  ndaSigned: boolean;
}

export function ICPanel({ open, onClose, property, ndaSigned }: Props) {
  const log = usePortal((s) => s.log);
  const aiProvider = usePortal((s) => s.aiProvider ?? "auto");
  const recordAiMetric = useUI((s) => s.recordAiMetric);
  const notify = useUI((s) => s.notify);

  const [partnerText, setPartnerText] = useState("");
  const [riskText, setRiskText] = useState("");
  const [chair, setChair] = useState<ChairDecision | null>(null);
  const [activeVoice, setActiveVoice] = useState<"partner" | "risk" | "chair" | null>(null);
  const [engine, setEngine] = useState<AiEngine>("local");
  const [telemetry, setTelemetry] = useState<QueryTelemetry | null>(null);
  const [running, setRunning] = useState(false);

  const convene = useCallback(async () => {
    setRunning(true);
    setPartnerText("");
    setRiskText("");
    setChair(null);
    setTelemetry(null);
    setActiveVoice("partner");
    log("ic", `IC convened — ${property.name}`, property.id);

    const t0 = performance.now();
    let ttft = 0;

    try {
      const res = await fetch("/api/ic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: property.id,
          property: property.publishedLive ? property : undefined,
          ndaSigned,
          provider: aiProvider,
        }),
      });
      if (!res.ok || !res.body) throw new Error("ic_failed");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let eng: AiEngine = "local";
      let model = "deterministic-ic";
      type UsagePayload = { inputTokens: number; outputTokens: number; totalTokens: number; costUsd: number; costGbp: number };
      let usage: UsagePayload | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          const ev = JSON.parse(line) as Record<string, unknown>;
          if (ev.type === "meta") {
            eng = ev.engine === "openai" ? "openai" : ev.engine === "gemini" ? "gemini" : "local";
            model = typeof ev.model === "string" ? ev.model : model;
            setEngine(eng);
          } else if (ev.type === "voice-start") {
            setActiveVoice(ev.voice as "partner" | "risk" | "chair");
          } else if (ev.type === "delta" && typeof ev.text === "string") {
            if (!ttft) ttft = Math.max(1, Math.round(performance.now() - t0));
            if (ev.voice === "partner") setPartnerText((s) => s + ev.text);
            else if (ev.voice === "risk") setRiskText((s) => s + ev.text);
          } else if (ev.type === "voice-done" && typeof ev.text === "string") {
            if (ev.voice === "partner") setPartnerText(ev.text);
            else if (ev.voice === "risk") setRiskText(ev.text);
          } else if (ev.type === "chair" && ev.decision) {
            setChair(ev.decision as ChairDecision);
          } else if (ev.type === "done") {
            eng = ev.engine === "openai" ? "openai" : ev.engine === "gemini" ? "gemini" : "local";
            model = typeof ev.model === "string" ? ev.model : model;
            setEngine(eng);
            if (ev.usage && typeof ev.usage === "object") usage = ev.usage as UsagePayload;
          }
        }
      }

      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      const t: QueryTelemetry = {
        engine: eng,
        model,
        latencyMs,
        ttftMs: ttft || latencyMs,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        totalTokens: usage?.totalTokens ?? 0,
        costGbp: usage?.costGbp ?? 0,
        costUsd: usage?.costUsd ?? 0,
      };
      setTelemetry(t);
      recordAiMetric(t);
    } catch {
      notify("IC unavailable", "Please retry convening the committee.");
    } finally {
      setActiveVoice(null);
      setRunning(false);
    }
  }, [aiProvider, log, ndaSigned, notify, property, recordAiMetric]);

  useEffect(() => {
    if (!open) return;
    convene();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, property.id, ndaSigned]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal
          aria-label={`Investment Committee — ${property.name}`}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.45, ease: [0.19, 1, 0.22, 1] }}
          className="fixed inset-0 z-[82] flex flex-col bg-plaster text-charcoal"
          data-lenis-prevent
        >
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-stone/80 bg-limewash px-[var(--gutter)] py-4">
            <div className="flex flex-wrap items-center gap-4">
              <span className="label text-crimson">Investment Committee</span>
              <span className="h-3.5 w-px bg-stone" />
              <span className="serif text-[19px] leading-none">{property.name}</span>
              <span className="hidden text-[12px] text-steel sm:inline">
                {property.city} | {pct(property.niy)} NIY | {money(property.askingPrice, property.currency)} | {ndaSigned ? "NDA unlocked" : "Pre-NDA public data"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {chair && (
                <PillButton
                  variant="crimson"
                  size="sm"
                  onClick={() => {
                    downloadICMemo(property, { partner: partnerText, risk: riskText, chair, engine });
                    notify("IC Memo downloaded", `${property.name} | 1-page PDF`);
                  }}
                >
                  Download IC Memo (PDF)
                </PillButton>
              )}
              <PillButton variant="surface" size="sm" onClick={onClose}>
                Close | Esc
              </PillButton>
            </div>
          </header>

          <div className="thin-scroll flex-1 overflow-y-auto px-[var(--gutter)] py-6">
            <div className="grid min-h-full grid-cols-1 gap-5 md:grid-cols-3">
              <article className="flex flex-col rounded-2xl border border-stone/80 bg-white/95 p-6 shadow-pill lg:p-7">
                <div className="flex items-baseline justify-between border-b border-stone/75 pb-3.5">
                  <div>
                    <div className="label text-stone-500">01 | Knight Frank Capital Markets</div>
                    <h2 className="serif mt-1 text-[23px] leading-tight">The Partner</h2>
                  </div>
                  <span className="label text-steel">{activeVoice === "partner" ? "Presenting…" : "Bull case"}</span>
                </div>
                <p className="mt-5 text-[14.5px] leading-[1.72] text-charcoal/90">
                  {partnerText || (running ? "Reviewing asset fundamentals and mandate fit…" : "")}
                </p>
              </article>

              <article className="flex flex-col rounded-2xl border border-stone/80 bg-white/95 p-6 shadow-pill lg:p-7">
                <div className="flex items-baseline justify-between border-b border-stone/75 pb-3.5">
                  <div>
                    <div className="label text-stone-500">02 | Underwriting &amp; Physical Risk</div>
                    <h2 className="serif mt-1 text-[23px] leading-tight">The Risk Officer</h2>
                  </div>
                  <span className="label text-steel">{activeVoice === "risk" ? "Challenging…" : "Bear case"}</span>
                </div>
                <p className="mt-5 text-[14.5px] leading-[1.72] text-charcoal/90">
                  {riskText || (activeVoice === "partner" ? "Awaiting Partner submission…" : "Evaluating WAULT, FX, flood, and CRREM stranding…")}
                </p>
              </article>

              <article className="flex flex-col rounded-2xl border border-stone/80 bg-limewash p-6 shadow-pill lg:p-7">
                <div className="flex items-baseline justify-between border-b border-stone/75 pb-3.5">
                  <div>
                    <div className="label text-stone-500">03 | {CLIENT.name}</div>
                    <h2 className="serif mt-1 text-[23px] leading-tight">Meridian&apos;s Chair</h2>
                  </div>
                  <span className="label text-crimson">{activeVoice === "chair" ? "Deliberating…" : "Verdict"}</span>
                </div>

                {chair ? (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
                    className="mt-5 space-y-5"
                  >
                    <div className="inline-block rounded-2xl border border-crimson/45 bg-crimson/[0.05] px-5 py-3">
                      <div className="label text-[9.5px] text-crimson">Committee Vote</div>
                      <div className="display mt-0.5 text-[clamp(1.6rem,2.3vw,2.15rem)] leading-tight text-crimson">
                        {chair.vote}
                      </div>
                    </div>

                    {chair.conditions.length > 0 && (
                      <div className="rounded-xl border border-stone/70 bg-white/85 p-4">
                        <div className="label text-stone-500">Conditions</div>
                        <ol className="mt-2.5 space-y-2 text-[13.5px] leading-snug text-charcoal">
                          {chair.conditions.map((c, idx) => (
                            <li key={idx} className="grid grid-cols-[20px_1fr] gap-2">
                              <span className="tnum font-medium text-crimson">{String(idx + 1).padStart(2, "0")}</span>
                              <span>{c}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <dl className="space-y-3.5 border-t border-stone/75 pt-4 text-[13.5px] leading-relaxed">
                      <div>
                        <dt className="label text-stone-500">Thesis</dt>
                        <dd className="mt-1 text-charcoal/90">{chair.memo.thesis}</dd>
                      </div>
                      <div>
                        <dt className="label text-stone-500">Key Risks</dt>
                        <dd className="mt-1 text-charcoal/90">{chair.memo.risks}</dd>
                      </div>
                      <div>
                        <dt className="label text-stone-500">Recommendation</dt>
                        <dd className="mt-1 font-medium text-charcoal">{chair.memo.recommendation}</dd>
                      </div>
                    </dl>
                  </motion.div>
                ) : (
                  <p className="mt-5 text-[13.5px] text-steel">
                    {activeVoice === "chair" ? "Synthesising both voices into structured committee vote…" : "Awaiting Partner and Risk Officer submissions…"}
                  </p>
                )}
              </article>
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-stone/80 bg-limewash px-[var(--gutter)] py-3 text-[11px] text-stone-500">
            <span>All figures grounded in Knight Frank portfolio fact pack | Illustrative sample data</span>
            {telemetry && (
              <span className="tnum">
                {telemetry.engine !== "local"
                  ? `${telemetry.engine === "openai" ? "OpenAI" : "Gemini"} | ${formatLatency(telemetry.latencyMs)} | ${formatGbpCost(telemetry.costGbp)} est. | ${telemetry.totalTokens.toLocaleString("en-GB")} tok`
                  : `${formatLatency(telemetry.latencyMs)} | £0.000 | offline`}
              </span>
            )}
          </footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
