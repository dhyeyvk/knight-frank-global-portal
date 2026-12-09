"use client";

import { useEffect, useRef, useState } from "react";
import { KFMark } from "../brand/Brand";

export function HoldButton({
  label,
  doneLabel,
  done,
  onComplete,
  ms = 420,
  tone = "dark",
}: {
  label: string;
  doneLabel: string;
  done: boolean;
  onComplete: () => void;
  ms?: number;
  tone?: "dark" | "light";
}) {
  const [p, setP] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);
  const running = useRef(false);

  const runSeal = () => {
    if (done || running.current) return;
    running.current = true;
    start.current = performance.now();
    const tick = () => {
      if (!running.current) return;
      const v = Math.min(1, (performance.now() - start.current) / ms);
      setP(v);
      if (v >= 1) {
        running.current = false;
        onComplete();
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const R = 17;
  const C = 2 * Math.PI * R;
  const ink =
    tone === "dark"
      ? "bg-plaster/80 text-charcoal border-stone hover:border-crimson/60"
      : "bg-obsidian/40 text-limewash border-limewash/30";
  return (
    <button
      type="button"
      onClick={runSeal}
      aria-label={done ? doneLabel : `${label} — click to execute`}
      className={`group relative flex w-full select-none items-center gap-3.5 rounded-full border py-2 pl-2.5 pr-5 text-left shadow-pill transition-colors ${ink} ${
        done ? "border-crimson/50 bg-crimson/[0.04]" : ""
      }`}
    >
      <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white shadow-pill">
        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90">
          <circle cx="20" cy="20" r={R} fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="1.5" />
          <circle cx="20" cy="20" r={R} fill="none" stroke="#C8102E" strokeWidth="2" strokeDasharray={C} strokeDashoffset={C * (1 - (done ? 1 : p))} />
        </svg>
        {done ? (
          <svg viewBox="0 0 16 16" width="14" height="14" className="text-crimson">
            <path d="M3 8.5 L6.5 12 L13 4.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
          </svg>
        ) : (
          <KFMark size={15} tone="crimson" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-medium text-charcoal">{done ? doneLabel : label}</span>
        <span className="block text-[11px] text-steel">
          {done ? "Data room unlocked | countersigned by Knight Frank" : p > 0 ? "Executing confidentiality agreement…" : "Click to execute NDA & unlock data room"}
        </span>
      </span>
    </button>
  );
}
