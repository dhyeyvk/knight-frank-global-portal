"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import type { ReactNode } from "react";

export type PillVariant = "soft" | "surface" | "solid" | "crimson" | "glass" | "glassLight";
export type PillSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLS: Record<PillSize, string> = {
  xs: "h-7 px-3 text-[11px] gap-1.5",
  sm: "h-8 px-3.5 text-[11.5px] gap-2",
  md: "h-9.5 px-4.5 text-[12px] gap-2",
  lg: "h-11 px-6 text-[12.5px] gap-2.5",
};

const VARIANT_CLS: Record<PillVariant, string> = {
  soft: "bg-charcoal/[0.055] text-charcoal border border-charcoal/[0.08] hover:bg-charcoal/[0.11] hover:border-charcoal/[0.18]",
  surface: "bg-limewash/95 text-charcoal border border-stone/85 shadow-pill hover:bg-white hover:border-charcoal/35",
  solid: "bg-obsidian text-limewash border border-obsidian shadow-pill hover:bg-crimson hover:border-crimson",
  crimson: "bg-crimson text-white border border-crimson shadow-pill hover:bg-crimson-deep hover:border-crimson-deep",
  glass: "bg-obsidian/45 text-limewash border border-limewash/22 backdrop-blur-md hover:bg-obsidian/70 hover:border-limewash/45",
  glassLight: "bg-limewash/92 text-charcoal border border-white/70 backdrop-blur-md shadow-pill hover:bg-obsidian hover:text-limewash hover:border-obsidian",
};

export interface PillButtonProps extends Omit<HTMLMotionProps<"button">, "children"> {
  children: ReactNode;
  variant?: PillVariant;
  size?: PillSize;
  active?: boolean;
  activeTone?: "obsidian" | "crimson";
}

export function PillButton({
  children,
  variant = "surface",
  size = "sm",
  active = false,
  activeTone = "obsidian",
  className = "",
  disabled,
  type = "button",
  ...rest
}: PillButtonProps) {
  const activeCls =
    activeTone === "crimson"
      ? "bg-crimson text-white border border-crimson shadow-pill hover:bg-crimson-deep"
      : "bg-obsidian text-limewash border border-obsidian shadow-pill hover:bg-obsidian/90";

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-medium tracking-[0.01em] whitespace-nowrap transition-colors duration-200 disabled:pointer-events-none disabled:opacity-35 ${SIZE_CLS[size]} ${
        active ? activeCls : VARIANT_CLS[variant]
      } ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

export function SegmentedPills<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  size = "sm",
  tone = "light",
  className = "",
}: {
  options: { id: T; label: string; count?: number; disabled?: boolean }[];
  value: T | null;
  onChange: (id: T) => void;
  layoutId: string;
  size?: "xs" | "sm";
  tone?: "light" | "dark";
  className?: string;
}) {
  const trackCls =
    tone === "dark"
      ? "bg-limewash/[0.08] border border-limewash/15"
      : "bg-charcoal/[0.05] border border-charcoal/[0.08]";

  return (
    <div className={`inline-flex items-center gap-0.5 rounded-full p-1 ${trackCls} ${className}`}>
      {options.map((opt) => {
        const on = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={opt.disabled}
            onClick={() => onChange(opt.id)}
            className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium whitespace-nowrap transition-colors duration-200 disabled:opacity-30 ${
              size === "xs" ? "px-3 py-1 text-[11px]" : "px-3.5 py-1.5 text-[11.5px]"
            } ${
              on
                ? tone === "dark"
                  ? "text-charcoal"
                  : "text-limewash"
                : tone === "dark"
                  ? "text-limewash/70 hover:text-limewash"
                  : "text-charcoal/70 hover:text-charcoal"
            }`}
          >
            {on && (
              <motion.span
                layoutId={layoutId}
                transition={{ duration: 0.42, ease: [0.19, 1, 0.22, 1] }}
                className={`absolute inset-0 rounded-full shadow-pill ${tone === "dark" ? "bg-limewash" : "bg-obsidian"}`}
              />
            )}
            <span className="relative z-10">{opt.label}</span>
            {opt.count !== undefined && (
              <span className={`relative z-10 tnum text-[10px] ${on ? "opacity-70" : "opacity-45"}`}>
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
