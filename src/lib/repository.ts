"use client";

import { useMemo } from "react";
import { SEED_PROPERTIES } from "./data/properties";
import { usePortal } from "./store";
import type { Property } from "./types";

export function useBook() {
  const published = usePortal((s) => s.published);
  const overrides = usePortal((s) => s.overrides);
  return useMemo(() => {
    const everything: Property[] = [...published, ...SEED_PROPERTIES].map((p) => {
      const o = overrides[p.id];
      return o ? { ...p, archived: o.archived ?? p.archived, restricted: o.restricted ?? p.restricted } : p;
    });
    const live = everything.filter((p) => !p.archived);
    const byId = new Map(everything.map((p) => [p.id, p]));
    return { everything, live, byId };
  }, [published, overrides]);
}

export const findSeed = (id: string) => SEED_PROPERTIES.find((p) => p.id === id);
