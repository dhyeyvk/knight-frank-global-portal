"use client";

import { useRef } from "react";

type Mode = "range" | "min" | "max";

export function Ruler({
  label,
  min,
  max,
  step,
  lo,
  hi,
  mode = "range",
  onChange,
  fmt,
  majorEvery = 5,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  lo: number | null;
  hi: number | null;
  mode?: Mode;
  onChange: (lo: number | null, hi: number | null) => void;
  fmt: (n: number) => string;
  majorEvery?: number;
}) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<"lo" | "hi" | null>(null);
  const L = Math.max(min, Math.min(max, lo ?? min));
  const H = Math.max(min, Math.min(max, hi ?? max));
  const toPct = (v: number) => ((v - min) / (max - min)) * 100;
  const snap = (v: number) => Math.min(max, Math.max(min, Math.round((v - min) / step) * step + min));
  const emit = (nl: number, nh: number) =>
    onChange(mode === "max" || nl <= min + 1e-9 ? null : +nl.toFixed(4), mode === "min" || nh >= max - 1e-9 ? null : +nh.toFixed(4));
  const valueAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return snap(min + ((clientX - r.left) / r.width) * (max - min));
  };
  const move = (v: number) => {
    if (drag.current === "lo") emit(Math.min(v, H), H);
    else if (drag.current === "hi") emit(L, Math.max(v, L));
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const v = valueAt(e.clientX);
    drag.current = mode === "min" ? "lo" : mode === "max" ? "hi" : Math.abs(v - L) < Math.abs(v - H) ? "lo" : Math.abs(v - L) > Math.abs(v - H) ? "hi" : v > L ? "hi" : "lo";
    e.currentTarget.setPointerCapture(e.pointerId);
    move(v);
  };
  const key = (which: "lo" | "hi") => (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? step : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : 0;
    if (!d) return;
    e.preventDefault();
    drag.current = which;
    move(snap((which === "lo" ? L : H) + d));
    drag.current = null;
  };

  const n = Math.round((max - min) / step);
  const every = Math.max(1, Math.ceil(n / 60));
  const ticks = Array.from({ length: Math.floor(n / every) + 1 }, (_, i) => min + i * every * step);
  const active = (mode !== "max" && lo != null) || (mode !== "min" && hi != null);
  const readout =
    mode === "min" ? (lo == null ? "Any" : `≥ ${fmt(L)}`) : mode === "max" ? (hi == null ? "Any" : `≤ ${fmt(H)}`) : lo == null && hi == null ? "Any" : `${fmt(L)} — ${fmt(H)}`;

  return (
    <div className="select-none">
      <div className="flex items-baseline justify-between">
        <span className="label text-charcoal">{label}</span>
        <span className={`figure text-[22px] ${active ? "text-crimson" : "text-stone-500"}`}>{readout}</span>
      </div>
      <div ref={track} className="relative mt-3 h-11 cursor-ew-resize touch-none" onPointerDown={onDown} onPointerMove={(e) => drag.current && move(valueAt(e.clientX))} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
        {ticks.map((t, i) => {
          const major = Math.round((t - min) / step) % (majorEvery * every) === 0;
          const inBand = t >= L - 1e-9 && t <= H + 1e-9;
          return (
            <span
              key={i}
              className={`absolute bottom-4 w-px ${inBand && active ? "bg-crimson" : "bg-charcoal/35"}`}
              style={{ left: `${toPct(t)}%`, height: major ? 12 : 6 }}
            />
          );
        })}
        <span className="absolute bottom-4 left-0 right-0 h-px bg-charcoal/35" />
        <span className="absolute bottom-4 h-[2px] bg-crimson" style={{ left: `${toPct(L)}%`, width: `${toPct(H) - toPct(L)}%`, opacity: active ? 1 : 0.15 }} />
        {(() => {
          const labels = ticks.filter((t) => Math.round((t - min) / step) % (majorEvery * every * 2) === 0);
          return labels.map((t, i) => (
            <span
              key={`n${i}`}
              className={`label label-light absolute bottom-0 whitespace-nowrap text-[8.5px] text-stone-500 ${
                i === 0 ? "translate-x-0" : i === labels.length - 1 ? "-translate-x-full" : "-translate-x-1/2"
              }`}
              style={{ left: `${toPct(t)}%` }}
            >
              {fmt(t)}
            </span>
          ));
        })()}
        {(["lo", "hi"] as const)
          .filter((w) => (w === "lo" ? mode !== "max" : mode !== "min"))
          .map((w) => (
            <span
              key={w}
              role="slider"
              tabIndex={0}
              aria-label={`${label} ${w === "lo" ? "minimum" : "maximum"}`}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={w === "lo" ? L : H}
              onKeyDown={key(w)}
              className="absolute bottom-[10px] top-0 w-4 -translate-x-1/2 outline-none focus-visible:ring-1 focus-visible:ring-crimson"
              style={{ left: `${toPct(w === "lo" ? L : H)}%` }}
            >
              <span className="absolute bottom-[6px] left-1/2 top-1 w-px -translate-x-1/2 bg-charcoal" />
              <span className="absolute left-1/2 top-0 h-[7px] w-[7px] -translate-x-1/2 rotate-45 bg-charcoal" />
            </span>
          ))}
      </div>
    </div>
  );
}
