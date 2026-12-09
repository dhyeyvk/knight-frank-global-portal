"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion } from "motion/react";
import { Logo } from "../brand/Brand";

export function ArchReveal() {
  const [show, setShow] = useState(false);
  const arch = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    let flag = false;
    try {
      flag = sessionStorage.getItem("kf-ceremony") === "1";
      sessionStorage.removeItem("kf-ceremony");
    } catch {}
    if (flag) setShow(true);
  }, []);

  useEffect(() => {
    if (!show || !arch.current) return;
    const el = arch.current;
    const narrow = window.innerWidth < 992;
    let cancelled = false;
    (async () => {
      await new Promise((r) => setTimeout(r, 240));
      if (cancelled) return;
      setPhase(1);
      await animate(el, { top: "14vh", width: narrow ? "56vw" : "36vw" }, { duration: 0.34, ease: [0.75, 0, 0.25, 1] });
      if (cancelled) return;
      setPhase(2);
      await animate(el, { top: "-120vh", width: "260vw" }, { duration: 0.38, ease: [0.6, 0, 0, 1] });
      if (!cancelled) setShow(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [show]);

  if (!show) return null;
  return (
    <div className="pointer-events-auto fixed inset-0 z-[200] overflow-hidden" aria-hidden>
      <div
        ref={arch}
        className="arch-window absolute left-1/2 -translate-x-1/2"
        style={{ top: "104vh", width: "24vw", height: "320vh", boxShadow: "0 0 0 400vmax #2D0B14" }}
      />
      <motion.div
        className="absolute inset-0 grid place-items-center text-limewash"
        animate={{ opacity: phase >= 1 ? 0 : 1, y: phase >= 1 ? -24 : 0 }}
        transition={{ duration: 0.42, ease: [0.5, 0, 0.75, 0] }}
      >
        <div className="flex flex-col items-center">
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.52, ease: [0.19, 1, 0.22, 1] }}
          >
            <Logo tone="light" height={48} />
          </motion.div>
          <motion.span
            className="label mt-4 tracking-[0.22em] text-limewash/70"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.14, ease: [0.19, 1, 0.22, 1] }}
          >
            Private Office
          </motion.span>
        </div>
        <div className="absolute bottom-[8vh] left-1/2 h-[40px] w-px -translate-x-1/2 overflow-hidden bg-limewash/15">
          <motion.div
            className="h-full w-full bg-limewash"
            initial={{ y: "-100%" }}
            animate={{ y: "0%" }}
            transition={{ duration: 0.55, ease: [0.25, 0.6, 0.3, 1] }}
          />
        </div>
      </motion.div>
    </div>
  );
}
