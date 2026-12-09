"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AdaptiveLogo, KFMark } from "../brand/Brand";
import { Magnetic } from "../ui/Magnetic";
import { useChromeTone } from "@/lib/hooks";
import { usePortal, useUI } from "@/lib/store";
import { freshFilters } from "@/lib/filters";
import { CLIENT } from "@/lib/data/client";

export function Header() {
  const path = usePathname();
  const router = useRouter();
  const tone = useChromeTone(36, [path]);
  const signOut = usePortal((s) => s.signOut);
  const adminSession = usePortal((s) => s.adminSession);
  const adminSignOut = usePortal((s) => s.adminSignOut);
  const setOffice = useUI((s) => s.setOffice);
  const setFilters = useUI((s) => s.setFilters);
  const openDossier = useUI((s) => s.openDossier);
  const officeOpen = useUI((s) => !!s.office);
  const notify = useUI((s) => s.notify);
  const light = tone === "light";
  const isAdmin = path === "/admin";

  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const lastY = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 48);
      if (y > 260 && y > lastY.current + 12) {
        setHidden(true);
        setMobileOpen(false);
      } else if (y < lastY.current - 8 || y < 120) {
        setHidden(false);
      }
      lastY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const goOpportunities = () => {
    setOffice(null);
    openDossier(null);
    setMobileOpen(false);
    if (path === "/portal") {
      setFilters(freshFilters());
    } else {
      router.push("/portal");
    }
  };

  const items: { id: string; label: string; href?: string; onClick?: () => void; active?: boolean }[] = isAdmin
    ? [
        { id: "atlas", label: "Atlas", href: "/atlas", active: false },
        { id: "portal", label: "Opportunities", onClick: goOpportunities, active: false },
        { id: "admin", label: "Admin", href: "/admin", active: true },
      ]
    : [
        { id: "atlas", label: "Atlas", href: "/atlas", active: path === "/atlas" && !officeOpen },
        { id: "portal", label: "Opportunities", onClick: goOpportunities, active: path === "/portal" && !officeOpen },
        { id: "office", label: "Private Office", onClick: () => { setMobileOpen(false); setOffice("mandate"); }, active: officeOpen },
        { id: "admin", label: "Admin", href: "/admin", active: path === "/admin" && !officeOpen },
      ];

  const surface = scrolled || mobileOpen
    ? light
      ? "bg-obsidian/80 backdrop-blur-md border-b border-limewash/10"
      : "bg-plaster/95 backdrop-blur-md border-b border-stone/70"
    : "bg-transparent border-b border-transparent";

  return (
    <motion.header
      animate={{ y: hidden ? "-100%" : "0%" }}
      transition={{ duration: 0.45, ease: [0.19, 1, 0.22, 1] }}
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-500 ${surface} ${
        light ? "text-limewash" : "text-charcoal"
      }`}
    >
      <div className="flex items-center justify-between px-[var(--gutter)] py-4">
        <Link href="/atlas" onClick={() => { setOffice(null); setMobileOpen(false); }} aria-label="Knight Frank — Home" className="group flex items-center">
          <AdaptiveLogo light={light} height={28} />
        </Link>

        <nav className="flex items-center gap-5 sm:gap-8" aria-label="Primary">
          <div className="hidden items-center gap-7 md:flex">
            {items.map((it) => {
              const inner = (
                <span className="relative inline-flex items-center py-1">
                  <span className={`label transition-opacity duration-300 ${it.active ? "opacity-100" : "opacity-70 group-hover:opacity-100"}`}>
                    <span className="roll">
                      <span data-text={it.label}>{it.label}</span>
                    </span>
                  </span>
                  {it.active && (
                    <motion.span
                      layoutId="nav-active-bar"
                      className="absolute -bottom-0.5 left-0 right-0 h-[1.5px] bg-crimson"
                      transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
                    />
                  )}
                </span>
              );
              return it.href ? (
                <Link key={it.id} href={it.href} onClick={() => setOffice(null)} className="roll-host group">
                  {inner}
                </Link>
              ) : (
                <button key={it.id} onClick={it.onClick} className="roll-host group">
                  {inner}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
              className={`rounded-full border px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] transition-colors md:hidden ${
                light
                  ? "border-limewash/35 text-limewash hover:border-limewash"
                  : "border-charcoal/25 text-charcoal hover:border-crimson hover:text-crimson"
              }`}
            >
              {mobileOpen ? "Close" : "Menu"}
            </button>

            {isAdmin ? (
              adminSession ? (
                <>
                  <span
                    className="grid h-9 w-9 place-items-center rounded-full border border-charcoal/20 bg-limewash/90 shadow-pill"
                    title={`Knight Frank Partner | ${adminSession.email}`}
                    aria-label="Knight Frank Partner session"
                  >
                    <KFMark size={16} tone="crimson" />
                  </span>
                  <button
                    onClick={() => {
                      adminSignOut();
                      notify("Admin Desk locked", "Internal partner session closed.");
                    }}
                    className="label label-light text-stone-500 transition-opacity hover:text-crimson"
                    aria-label="Lock Admin Desk"
                  >
                    Lock Admin
                  </button>
                </>
              ) : (
                <span className="label label-light text-limewash/55">Partner Gate</span>
              )
            ) : (
              <>
                <Magnetic strength={0.25}>
                  <button
                    onClick={() => {
                      setMobileOpen(false);
                      setOffice("mandate");
                    }}
                    className={`grid h-9 w-9 place-items-center rounded-full border transition-all duration-300 ${
                      light
                        ? "border-limewash/40 hover:border-limewash hover:bg-limewash hover:text-charcoal"
                        : "border-charcoal/25 hover:border-charcoal hover:bg-charcoal hover:text-limewash"
                    }`}
                    aria-label={`${CLIENT.name} account`}
                    title={CLIENT.name}
                  >
                    <span className="label text-[9.5px] tracking-[0.08em]">{CLIENT.monogram}</span>
                  </button>
                </Magnetic>
                <button
                  onClick={() => {
                    fetch("/api/nda", { method: "DELETE" }).catch(() => {});
                    signOut();
                    router.push("/");
                  }}
                  className={`hidden label label-light transition-opacity sm:inline ${
                    light ? "text-limewash/65 hover:text-limewash" : "text-stone-500 hover:text-crimson"
                  }`}
                  aria-label="Lock session"
                >
                  Lock
                </button>
              </>
            )}
          </div>
        </nav>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: [0.19, 1, 0.22, 1] }}
            className={`overflow-hidden border-t md:hidden ${light ? "border-limewash/15 bg-obsidian/95" : "border-stone/80 bg-limewash"}`}
          >
            <div className="flex flex-wrap items-center gap-2 px-[var(--gutter)] py-3.5">
              {items.map((it) =>
                it.href ? (
                  <Link
                    key={it.id}
                    href={it.href}
                    onClick={() => {
                      setOffice(null);
                      setMobileOpen(false);
                    }}
                    className={`rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                      it.active
                        ? "border-crimson bg-crimson text-white"
                        : light
                          ? "border-limewash/25 text-limewash/85"
                          : "border-stone bg-plaster text-charcoal"
                    }`}
                  >
                    {it.label}
                  </Link>
                ) : (
                  <button
                    key={it.id}
                    onClick={it.onClick}
                    className={`rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                      it.active
                        ? "border-crimson bg-crimson text-white"
                        : light
                          ? "border-limewash/25 text-limewash/85"
                          : "border-stone bg-plaster text-charcoal"
                    }`}
                  >
                    {it.label}
                  </button>
                ),
              )}
              {!isAdmin && (
                <button
                  onClick={() => {
                    setMobileOpen(false);
                    fetch("/api/nda", { method: "DELETE" }).catch(() => {});
                    signOut();
                    router.push("/");
                  }}
                  className={`ml-auto rounded-full border px-3 py-1.5 text-[11.5px] font-medium ${
                    light ? "border-limewash/25 text-limewash/75" : "border-stone text-steel"
                  }`}
                >
                  Lock
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
