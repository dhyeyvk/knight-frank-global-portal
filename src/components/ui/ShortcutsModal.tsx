"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { PillButton } from "./PillButton";

const SHORTCUTS: Array<[string, string]> = [
  ["⌘K / Ctrl+K", "Open Ask Knight Frank AI Advisor"],
  ["/", "Focus opportunities search"],
  ["J / K or [ / ]", "Next / previous property dossier"],
  ["S", "Shortlist active dossier"],
  ["C", "Toggle compare on active dossier"],
  ["?", "Show keyboard shortcuts"],
  ["Esc", "Close active drawer or modal"],
];

export function ShortcutsOverlay() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const { live } = useBook();
  const dossierId = useUI((s) => s.dossierId);
  const openDossier = useUI((s) => s.openDossier);
  const toggleShortlist = usePortal((s) => s.toggleShortlist);
  const toggleCompare = usePortal((s) => s.toggleCompare);
  const notify = useUI((s) => s.notify);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

      if (e.key === "Escape" && open) {
        setOpen(false);
        return;
      }
      if (inField || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }

      if (e.key === "/") {
        e.preventDefault();
        const searchEl = document.querySelector<HTMLInputElement>('input[aria-label="Search opportunities"]');
        if (searchEl) {
          searchEl.focus();
          searchEl.select();
        } else if (path !== "/portal") {
          router.push("/portal");
        }
        return;
      }

      if (e.key.toLowerCase() === "j" || e.key.toLowerCase() === "k") {
        if (!live.length) return;
        const dir = e.key.toLowerCase() === "j" ? 1 : -1;
        if (dossierId) {
          const idx = live.findIndex((p) => p.id === dossierId);
          if (idx >= 0) {
            e.preventDefault();
            const next = live[(idx + dir + live.length) % live.length];
            openDossier(next.id);
          }
        }
        return;
      }

      if (e.key.toLowerCase() === "s" && dossierId) {
        const cur = live.find((p) => p.id === dossierId);
        if (cur) {
          e.preventDefault();
          toggleShortlist(cur);
          notify("Shortlist updated", cur.name);
        }
        return;
      }

      if (e.key.toLowerCase() === "c" && dossierId) {
        const cur = live.find((p) => p.id === dossierId);
        if (cur) {
          e.preventDefault();
          toggleCompare(cur.id);
          notify("Comparison updated", cur.name);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, path, router, live, dossierId, openDossier, toggleShortlist, toggleCompare, notify]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[95] grid place-items-center bg-obsidian/45 p-4 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal
            aria-label="Keyboard shortcuts"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-[420px] rounded-2xl border border-stone/85 bg-limewash p-6 shadow-ambient"
          >
            <div className="flex items-center justify-between border-b border-stone/75 pb-3">
              <span className="label text-charcoal">Keyboard shortcuts</span>
              <PillButton variant="soft" size="xs" onClick={() => setOpen(false)}>
                Esc
              </PillButton>
            </div>
            <ul className="mt-3 divide-y divide-stone/60">
              {SHORTCUTS.map(([k, desc]) => (
                <li key={k} className="flex items-center justify-between gap-4 py-2.5 text-[13px]">
                  <span className="text-steel">{desc}</span>
                  <kbd className="rounded-md border border-stone bg-plaster px-2 py-0.5 font-mono text-[11px] font-medium text-charcoal">{k}</kbd>
                </li>
              ))}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
