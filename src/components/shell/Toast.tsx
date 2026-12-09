"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useUI } from "@/lib/store";
import { KFMark } from "../brand/Brand";

export function Toast() {
  const toast = useUI((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => useUI.setState({ toast: null }), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <div className="pointer-events-none fixed bottom-24 right-4 z-[90] sm:right-6" aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            className="shadow-ambient flex min-w-[240px] max-w-[340px] items-center gap-3 rounded-full border border-limewash/15 bg-obsidian px-4 py-3 text-limewash"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-limewash/10">
              <KFMark size={13} tone="light" />
            </span>
            <div className="min-w-0">
              <div className="text-[12px] font-medium leading-tight text-limewash">{toast.title}</div>
              {toast.body && <div className="mt-0.5 truncate text-[11.5px] text-limewash/70">{toast.body}</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
