"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";
import { ask, type AssistantAnswer } from "./assistant/respond";
import { useBook } from "./repository";
import { usePortal, useUI, type QueryTelemetry } from "./store";
import { describe, toQuery } from "./filters";
import { convert } from "./fx";
import type { FilterState, Property, ViewMode } from "./types";

export function useAssistant() {
  const { live, byId } = useBook();
  const router = useRouter();
  const path = usePathname();
  const shortlist = usePortal((s) => s.shortlist);
  const recent = usePortal((s) => s.recent);
  const searches = usePortal((s) => s.searches);
  const nda = usePortal((s) => s.nda);
  const published = usePortal((s) => s.published);
  const overrides = usePortal((s) => s.overrides);
  const logSearch = usePortal((s) => s.logSearch);
  const setCompare = usePortal((s) => s.setCompare);
  const toggleShortlist = usePortal((s) => s.toggleShortlist);
  const setView = usePortal((s) => s.setView);
  const log = usePortal((s) => s.log);

  const applySideEffects = useCallback(
    (a: AssistantAnswer, opts?: { dossierId?: string | null; view?: ViewMode | null }) => {
      const ui = useUI.getState();

      if (a.action === "shortlist-top") {
        const added: string[] = [];
        for (const p of a.results.slice(0, 3)) {
          if (!usePortal.getState().shortlist.includes(p.id)) {
            toggleShortlist(p);
            added.push(p.name);
          }
        }
        if (added.length) ui.notify("Shortlist updated", `${added.length} asset${added.length === 1 ? "" : "s"} saved`);
        return;
      }

      if (opts?.view) {
        setView(opts.view);
      } else if (a.action === "atlas") {
        setView("atlas");
      }

      if (opts?.dossierId) {
        ui.setFilters(a.filters);
        ui.openDossier(opts.dossierId);
        return;
      }

      if (a.kind === "lookup" || a.kind === "help") return;

      if (a.kind !== "advisory" || a.action === "reset") {
        ui.setFilters(a.filters);
      }

      if (a.kind === "compare" && a.compareIds.length >= 2) {
        setCompare(a.compareIds);
        log("compare", `Prepared ${a.compareIds.length}-asset comparison via Advisor`);
        ui.openDossier(null);
        ui.setDockOpen(false);
        ui.setCompareOpen(true);
        return;
      }

      ui.openDossier(null);
      if (a.kind !== "advisory" && path !== "/portal") {
        router.push(`/portal?${toQuery(a.filters)}`);
      }
    },
    [log, path, router, setCompare, setView, toggleShortlist],
  );

  return useCallback(
    async (query: string) => {
      const q = query.trim();
      if (!q) return null;

      const tStart = performance.now();
      let ttftMs = 0;
      const ui = useUI.getState();
      const prevTurn = ui.thread.length > 0 ? ui.thread[ui.thread.length - 1] : null;
      const prevFilters = prevTurn ? prevTurn.answer.filters : null;
      const currentResultIds = prevTurn ? prevTurn.answer.results.map((p) => p.id) : [];

      const baseline = ask(q, live, shortlist, {
        prevFilters,
        currentResultIds,
        signedNdas: Object.keys(nda),
        recent,
        searches,
      });
      ui.pushTurn(q, { ...baseline, answer: "" }, { streaming: true });

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 16_000);

      try {
        const leanPublished = published.map((p) => ({
          ...p,
          image: p.image.startsWith("data:") ? "/images/hero-hq.jpg" : p.image,
          gallery: p.gallery.map((g) => (g.startsWith("data:") ? "/images/hero-hq.jpg" : g)),
          imFileDataUrl: undefined,
        }));
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            prevFilters,
            currentResultIds,
            shortlist,
            recent,
            searches,
            signedNdas: Object.keys(nda),
            published: leanPublished,
            overrides,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) throw new Error("stream_unavailable");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let currentAnswer: AssistantAnswer = { ...baseline, answer: "" };
        let engine: "gemini" | "local" = "local";
        let model = "deterministic-parser";
        type UsagePayload = { inputTokens: number; outputTokens: number; totalTokens: number; costUsd: number; costGbp: number };
        let finalUsage: UsagePayload | null = null;
        let dossierTarget: string | null = null;
        let viewTarget: ViewMode | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            const ev = JSON.parse(line) as Record<string, unknown>;

            if (ev.type === "meta") {
              engine = ev.engine === "gemini" ? "gemini" : "local";
              model = typeof ev.model === "string" ? ev.model : model;
            } else if (ev.type === "action") {
              const ids = Array.isArray(ev.resultIds) ? (ev.resultIds as string[]) : [];
              const mapped = ids.map((id) => byId.get(id)).filter((x): x is Property => !!x);
              const filters = (ev.filters as FilterState) ?? baseline.filters;
              const exclRaw = Array.isArray(ev.exclusions)
                ? (ev.exclusions as { id: string; reason: string }[])
                    .map((e) => {
                      const prop = byId.get(e.id);
                      return prop ? { property: prop, reason: e.reason } : null;
                    })
                    .filter((x): x is { property: Property; reason: string } => !!x)
                : baseline.exclusions;

              dossierTarget = typeof ev.dossierId === "string" ? ev.dossierId : null;
              viewTarget = ev.view === "plates" || ev.view === "ledger" || ev.view === "atlas" ? ev.view : null;
              const avgYield = mapped.length ? mapped.reduce((s, p) => s + p.niy, 0) / mapped.length : null;
              const totalValueGBP = mapped.reduce((s, p) => s + convert(p.askingPrice, p.currency, "GBP"), 0);

              currentAnswer = {
                ...currentAnswer,
                kind: (ev.kind as AssistantAnswer["kind"]) ?? baseline.kind,
                filters,
                tokens: Array.isArray(ev.tokens) ? (ev.tokens as AssistantAnswer["tokens"]) : describe(filters),
                results: mapped.length ? mapped : ev.kind === "empty" ? [] : baseline.results,
                exclusions: exclRaw,
                compareIds: Array.isArray(ev.compareIds) ? (ev.compareIds as string[]) : mapped.slice(0, 3).map((p) => p.id),
                focus: dossierTarget ? (byId.get(dossierTarget) ?? null) : baseline.focus,
                avgYield,
                totalValueGBP,
                notes: Array.isArray(ev.notes) ? (ev.notes as string[]) : baseline.notes,
                followUps: Array.isArray(ev.followUps) ? (ev.followUps as string[]) : baseline.followUps,
                insights: (ev.insights as AssistantAnswer["insights"]) ?? baseline.insights,
                relaxations: Array.isArray(ev.relaxations) ? (ev.relaxations as AssistantAnswer["relaxations"]) : baseline.relaxations,
                action: (ev.action as AssistantAnswer["action"]) ?? baseline.action,
                engine: engine === "gemini" ? "llm" : "local",
              };
              useUI.getState().replaceLastTurn(currentAnswer, { streaming: true });
            } else if (ev.type === "delta" && typeof ev.text === "string") {
              if (!ttftMs) ttftMs = Math.max(1, Math.round(performance.now() - tStart));
              currentAnswer = { ...currentAnswer, answer: currentAnswer.answer + ev.text };
              useUI.getState().replaceLastTurn(currentAnswer, { streaming: true });
            } else if (ev.type === "done") {
              if (!ttftMs) ttftMs = Math.max(1, Math.round(performance.now() - tStart));
              engine = ev.engine === "gemini" ? "gemini" : "local";
              model = typeof ev.model === "string" ? ev.model : model;
              const working = (ev.working as AssistantAnswer["working"]) ?? baseline.working;
              if (typeof ev.answer === "string" && ev.answer.trim()) {
                currentAnswer = { ...currentAnswer, answer: ev.answer.trim(), working, engine: engine === "gemini" ? "llm" : "local" };
              } else if (working) {
                currentAnswer = { ...currentAnswer, working };
              }
              if (ev.usage && typeof ev.usage === "object") {
                finalUsage = ev.usage as UsagePayload;
              }
            }
          }
        }

        clearTimeout(timeout);
        const latencyMs = Math.max(1, Math.round(performance.now() - tStart));
        const telemetry: QueryTelemetry = {
          engine,
          model,
          latencyMs,
          ttftMs: ttftMs || latencyMs,
          inputTokens: finalUsage?.inputTokens ?? 0,
          outputTokens: finalUsage?.outputTokens ?? 0,
          totalTokens: finalUsage?.totalTokens ?? 0,
          costGbp: finalUsage?.costGbp ?? 0,
          costUsd: finalUsage?.costUsd ?? 0,
        };

        useUI.getState().replaceLastTurn(currentAnswer, { streaming: false, telemetry });
        useUI.getState().recordAiMetric(telemetry);
        logSearch(q, currentAnswer.results.length);
        applySideEffects(currentAnswer, { dossierId: dossierTarget, view: viewTarget });
        return currentAnswer;
      } catch {
        clearTimeout(timeout);
        const latencyMs = Math.max(1, Math.round(performance.now() - tStart));
        const telemetry: QueryTelemetry = {
          engine: "local",
          model: "deterministic-parser",
          latencyMs,
          ttftMs: latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          costGbp: 0,
          costUsd: 0,
        };
        useUI.getState().replaceLastTurn(baseline, { streaming: false, telemetry });
        useUI.getState().recordAiMetric(telemetry);
        logSearch(q, baseline.results.length);
        applySideEffects(baseline);
        return baseline;
      }
    },
    [applySideEffects, byId, live, logSearch, nda, overrides, published, recent, searches, shortlist],
  );
}
