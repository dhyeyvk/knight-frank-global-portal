"use client";

import { useEffect, useState } from "react";
import { usePortal } from "./store";

export function useHydrated() {
  const [h, setH] = useState(false);
  useEffect(() => {
    if (usePortal.persist.hasHydrated()) setH(true);
    const unsub = usePortal.persist.onFinishHydration(() => setH(true));
    return unsub;
  }, []);
  return h;
}

export function useChromeTone(y = 36, deps: unknown[] = []) {
  const [tone, setTone] = useState<"dark" | "light">("dark");
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const els = document.elementsFromPoint(window.innerWidth / 2, y);
      const host = els.map((e) => (e as HTMLElement).closest?.("[data-chrome]") as HTMLElement | null).find(Boolean);
      setTone(host?.dataset.chrome === "light" ? "light" : "dark");
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    const t = setInterval(check, 600);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      clearInterval(t);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return tone;
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(q);
    setM(mq.matches);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}
