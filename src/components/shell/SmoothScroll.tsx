"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { useUI } from "@/lib/store";

export function SmoothScroll() {
  const locked = useUI((s) => !!s.dossierId || s.compareOpen || !!s.office);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({
      duration: 1.12,
      easing: (t) => 1 - Math.pow(1 - t, 4),
      smoothWheel: true,
    });
    (window as unknown as { __lenis?: Lenis }).__lenis = lenis;

    let smoothVel = 0;
    let raf = 0;
    const loop = (t: number) => {
      lenis.raf(t);
      const targetVel = Math.max(-1, Math.min(1, (lenis.velocity || 0) / 48));
      smoothVel += (targetVel - smoothVel) * 0.14;
      if (Math.abs(smoothVel) < 0.001) smoothVel = 0;
      document.documentElement.style.setProperty("--kf-vel", smoothVel.toFixed(4));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      document.documentElement.style.removeProperty("--kf-vel");
      lenis.destroy();
    };
  }, []);

  useEffect(() => {
    const l = (window as unknown as { __lenis?: Lenis }).__lenis;
    if (!l) return;
    if (locked) l.stop();
    else l.start();
  }, [locked]);

  return null;
}
