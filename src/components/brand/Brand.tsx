"use client";

import { motion } from "motion/react";

export function Logo({
  className = "",
  tone = "crimson",
  height = 30,
}: {
  className?: string;
  tone?: "crimson" | "light" | "dark";
  height?: number;
}) {
  const src =
    tone === "light"
      ? "/brand/kf-logo-white.png"
      : tone === "dark"
        ? "/brand/kf-logo-charcoal.png"
        : "/brand/kf-logo-crimson.png";

  return (
    <span className={`inline-flex select-none items-center ${className}`} aria-label="Knight Frank">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="Knight Frank"
        height={height}
        style={{ height, width: "auto" }}
        className="block shrink-0 object-contain transition-opacity duration-500"
        draggable={false}
      />
    </span>
  );
}

export function KFMark({
  size = 24,
  tone = "crimson",
  animate = false,
  className = "",
}: {
  size?: number;
  tone?: "crimson" | "light" | "dark";
  animate?: boolean;
  className?: string;
}) {
  const src =
    tone === "light"
      ? "/brand/kf-mark-white.png"
      : tone === "dark"
        ? "/brand/kf-mark-charcoal.png"
        : "/brand/kf-mark-crimson.png";

  return (
    <motion.span
      className={`inline-flex shrink-0 select-none items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      animate={
        animate
          ? {
              scale: [1, 1.07, 1],
              rotate: [0, 90, 90, 180, 180, 270, 270, 360],
            }
          : undefined
      }
      transition={
        animate
          ? {
              duration: 14,
              repeat: Infinity,
              ease: [0.65, 0, 0.35, 1],
              times: [0, 0.08, 0.25, 0.33, 0.5, 0.58, 0.75, 0.83],
            }
          : undefined
      }
      aria-hidden
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="block object-contain"
        draggable={false}
      />
    </motion.span>
  );
}

export function KFPeriod({ className = "", tone = "crimson" }: { className?: string; tone?: "crimson" | "light" }) {
  const src = tone === "light" ? "/brand/kf-mark-white.png" : "/brand/kf-mark-crimson.png";
  return (
    <motion.span
      aria-hidden
      whileHover={{ rotate: 90, scale: 1.12 }}
      transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
      className={`ml-[0.12em] inline-block align-baseline ${className}`}
      style={{ width: "0.26em", height: "0.26em", transform: "translateY(-0.02em)" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="block h-full w-full object-contain" draggable={false} />
    </motion.span>
  );
}

export function KFQuestion({ className = "", tone = "crimson" }: { className?: string; tone?: "crimson" | "light" }) {
  const src = tone === "light" ? "/brand/kf-mark-white.png" : "/brand/kf-mark-crimson.png";
  return (
    <span className={`relative ml-[0.04em] inline-block align-baseline leading-none ${className}`} aria-label="?">
      <span
        aria-hidden
        className="inline-block select-none"
        style={{ clipPath: "inset(0 0 41% 0)" }}
      >
        ?
      </span>
      <motion.span
        aria-hidden
        whileHover={{ rotate: 90, scale: 1.12 }}
        transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
        className="absolute left-[45%] block -translate-x-1/2"
        style={{ width: "0.17em", height: "0.17em", bottom: "0.24em" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="block h-full w-full object-contain" draggable={false} />
      </motion.span>
    </span>
  );
}

export function AdaptiveLogo({ light, height = 28, className = "" }: { light: boolean; height?: number; className?: string }) {
  return (
    <span className={`relative inline-flex select-none items-center ${className}`} style={{ height }} aria-label="Knight Frank">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/kf-logo-crimson.png"
        alt="Knight Frank"
        style={{ height, width: "auto" }}
        className={`block object-contain transition-all duration-500 ease-[cubic-bezier(.19,1,.22,1)] ${light ? "opacity-0 scale-[0.98]" : "opacity-100 scale-100"}`}
        draggable={false}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/kf-logo-white.png"
        alt=""
        aria-hidden
        style={{ height, width: "auto" }}
        className={`pointer-events-none absolute left-0 top-0 block object-contain transition-all duration-500 ease-[cubic-bezier(.19,1,.22,1)] ${light ? "opacity-100 scale-100" : "opacity-0 scale-[0.98]"}`}
        draggable={false}
      />
    </span>
  );
}

export function ArchText({ text, width = 900, color = "#1E2529", size = 24 }: { text: string; width?: number; color?: string; size?: number }) {
  const h = width * 0.15;
  const r = width * 0.96;
  return (
    <svg viewBox={`0 0 ${width} ${h}`} width="100%" className="block overflow-visible" aria-label={text}>
      <defs>
        <path
          id={`arch-${text.length}-${width}`}
          d={`M ${width * 0.08},${h - 6} A ${r},${r} 0 0 1 ${width * 0.92},${h - 6}`}
        />
      </defs>
      <text fill={color} textAnchor="middle" style={{ fontFamily: "var(--font-sans)", fontSize: size, letterSpacing: "0.28em", fontWeight: 500 }}>
        <textPath href={`#arch-${text.length}-${width}`} startOffset="50%">
          {text.toUpperCase()}
        </textPath>
      </text>
    </svg>
  );
}

export function Roll({ children, className = "" }: { children: string; className?: string }) {
  return (
    <span className={`roll ${className}`}>
      <span data-text={children}>{children}</span>
    </span>
  );
}

export function SampleNote({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={`label label-light text-[11px] ${tone === "dark" ? "text-stone-500" : "text-limewash/70"} ${className}`}>
      Illustrative sample data
    </span>
  );
}
