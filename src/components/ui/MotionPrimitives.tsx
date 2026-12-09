"use client";

import { useRef } from "react";
import { motion, useMotionTemplate, useMotionValue, useScroll, useSpring } from "motion/react";

export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden
      style={{ scaleX }}
      className="pointer-events-none fixed inset-x-0 top-0 z-[45] h-[2px] origin-left bg-crimson/90"
    />
  );
}

export function AnimatedLine({
  className = "",
  tone = "stone",
  delay = 0,
}: {
  className?: string;
  tone?: "stone" | "light" | "crimson";
  delay?: number;
}) {
  const bg =
    tone === "light" ? "bg-limewash/18" : tone === "crimson" ? "bg-crimson" : "bg-stone";
  return (
    <motion.div
      aria-hidden
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, margin: "-6% 0px" }}
      transition={{ duration: 0.95, delay, ease: [0.19, 1, 0.22, 1] }}
      className={`h-px w-full origin-left ${bg} ${className}`}
    />
  );
}

export function CardSpotlight({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(-300);
  const my = useMotionValue(-300);
  const bg = useMotionTemplate`radial-gradient(280px circle at ${mx}px ${my}px, rgba(255, 253, 248, 0.16), transparent 70%)`;

  return (
    <div
      ref={host}
      onMouseMove={(e) => {
        if (!host.current) return;
        const r = host.current.getBoundingClientRect();
        mx.set(e.clientX - r.left);
        my.set(e.clientY - r.top);
      }}
      onMouseLeave={() => {
        mx.set(-300);
        my.set(-300);
      }}
      className={`relative ${className}`}
    >
      {children}
      <motion.div
        aria-hidden
        style={{ background: bg }}
        className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
      />
    </div>
  );
}
