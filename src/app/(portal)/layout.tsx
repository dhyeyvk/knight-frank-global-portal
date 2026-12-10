"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePortal } from "@/lib/store";
import { useHydrated } from "@/lib/hooks";
import { Header } from "@/components/shell/Header";
import { Dock } from "@/components/shell/Dock";
import { ArchReveal } from "@/components/shell/ArchReveal";
import { Toast } from "@/components/shell/Toast";
import { SmoothScroll } from "@/components/shell/SmoothScroll";
import { Dossier } from "@/components/dossier/Dossier";
import { CompareMatrix } from "@/components/compare/CompareMatrix";
import { OfficeDrawer } from "@/components/office/OfficeDrawer";
import { ShortcutsOverlay } from "@/components/ui/ShortcutsModal";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const session = usePortal((s) => s.session);
  const router = useRouter();
  const path = usePathname();
  const isAdmin = path === "/admin";

  useEffect(() => {
    if (hydrated && !session) {
      const target = typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : path;
      const qs = target && target !== "/" && target !== "/atlas" ? `?next=${encodeURIComponent(target)}` : "";
      router.replace(`/${qs}`);
    }
  }, [hydrated, session, router, path]);

  if (!hydrated || !session) return <div className="min-h-[100svh] bg-plaster" />;

  return (
    <>
      <SmoothScroll />
      <Header />
      {children}
      <Dock />
      <Dossier />
      <CompareMatrix />
      {!isAdmin && <OfficeDrawer />}
      <Toast />
      <ShortcutsOverlay />
      <ArchReveal />
    </>
  );
}
