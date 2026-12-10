"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring } from "motion/react";
import { usePortal } from "@/lib/store";

export function Cursor() {
  const presentationMode = usePortal((s) => s.presentationMode);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [pressed, setPressed] = useState(false);

  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);
  const ringX = useSpring(rawX, { stiffness: 420, damping: 36, mass: 0.35 });
  const ringY = useSpring(rawY, { stiffness: 420, damping: 36, mass: 0.35 });
  const stretchX = useSpring(1, { stiffness: 280, damping: 24 });
  const stretchY = useSpring(1, { stiffness: 280, damping: 24 });
  const angle = useMotionValue(0);

  const last = useRef({ x: 0, y: 0, t: 0 });
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduced || presentationMode) {
      setEnabled(false);
      return;
    }
    setEnabled(true);

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const dt = Math.max(8, now - last.current.t);
      const dx = e.clientX - last.current.x;
      const dy = e.clientY - last.current.y;
      const speed = Math.hypot(dx, dy) / dt;

      rawX.set(e.clientX);
      rawY.set(e.clientY);
      if (!visible) setVisible(true);

      if (speed > 0.4) {
        const stretch = Math.min(0.28, speed * 0.12);
        stretchX.set(1 + stretch);
        stretchY.set(1 - stretch * 0.42);
        angle.set((Math.atan2(dy, dx) * 180) / Math.PI);
      }
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => {
        stretchX.set(1);
        stretchY.set(1);
      }, 80);

      last.current = { x: e.clientX, y: e.clientY, t: now };

      const target = e.target as HTMLElement | null;
      const isAction = !!target?.closest?.("a, button, input, select, textarea, [role='button'], article");
      setInteractive((prev) => (prev === isAction ? prev : isAction));
    };

    const onDown = () => setPressed(true);
    const onUp = () => setPressed(false);
    const onLeave = () => {
      setVisible(false);
      setInteractive(false);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.removeEventListener("mouseleave", onLeave);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!enabled) return null;

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[220]"
      style={{ x: ringX, y: ringY }}
      animate={{ opacity: visible ? 1 : 0 }}
      transition={{ duration: 0.22 }}
    >
      <motion.div
        className="-translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
        style={{
          scaleX: stretchX,
          scaleY: stretchY,
          rotate: angle,
        }}
      >
        <motion.div
          className={`flex items-center justify-center rounded-full transition-colors duration-300 ${
            interactive
              ? "border border-crimson/65 bg-crimson/[0.04]"
              : "border border-charcoal/24"
          }`}
          animate={{
            width: interactive ? 34 : 22,
            height: interactive ? 34 : 22,
            scale: pressed ? 0.8 : 1,
          }}
          transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
        >
          <motion.span
            className="h-[3px] w-[3px] rounded-full bg-crimson/85"
            animate={{ scale: interactive ? 0.45 : 1, opacity: interactive ? 0.65 : 0.9 }}
            transition={{ duration: 0.25 }}
          />
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
