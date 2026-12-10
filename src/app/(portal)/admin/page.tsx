"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { REGIONS, ASSET_CLASSES, CLASS_SHORT, REGION_LABEL, SECTORS_BY_CLASS } from "@/lib/data/taxonomy";
import { buildProperty } from "@/lib/data/properties";
import { useBook } from "@/lib/repository";
import { usePortal, useUI } from "@/lib/store";
import { CURRENCIES, money } from "@/lib/fx";
import { pct } from "@/lib/format";
import { KFMark, KFPeriod, SampleNote } from "@/components/brand/Brand";
import { PillButton } from "@/components/ui/PillButton";
import { Magnetic } from "@/components/ui/Magnetic";
import { PlateGL } from "@/components/webgl/PlateGL";
import type { AssetClassId, Currency, RegionId, Sector, Tenure } from "@/lib/types";

const ADMIN_DEMO = {
  email: "partner@knightfrank.com",
  passkey: "KF-Desk-2026",
} as const;

const PHOTOS = [
  "/images/plate-london.jpg",
  "/images/plate-eu-logistics.jpg",
  "/images/plate-hotel-me.jpg",
  "/images/plate-datacentre.jpg",
  "/images/plate-office-nyc.jpg",
  "/images/plate-singapore.jpg",
  "/images/plate-retail.jpg",
  "/images/plate-other-specialist.jpg",
  "/images/off-manchester.jpg",
  "/images/log-venlo.jpg",
  "/images/htl-lisbon.jpg",
  "/images/mix-singapore.jpg",
  "/images/ret-paris.jpg",
  "/images/dc-frankfurt.jpg",
];

const DEFAULT_CITY: Record<RegionId, { country: string; city: string; lat: number; lng: number; cur: Currency }> = {
  uk: { country: "United Kingdom", city: "London", lat: 51.515, lng: -0.09, cur: "GBP" },
  europe: { country: "Spain", city: "Madrid", lat: 40.42, lng: -3.69, cur: "EUR" },
  "middle-east": { country: "Saudi Arabia", city: "Riyadh", lat: 24.71, lng: 46.68, cur: "USD" },
  usa: { country: "United States", city: "Austin", lat: 30.27, lng: -97.74, cur: "USD" },
  asia: { country: "Japan", city: "Tokyo", lat: 35.68, lng: 139.76, cur: "USD" },
  australia: { country: "Australia", city: "Melbourne", lat: -37.81, lng: 144.96, cur: "AUD" },
  africa: { country: "Morocco", city: "Casablanca", lat: 33.57, lng: -7.59, cur: "EUR" },
  "rest-of-world": { country: "Chile", city: "Santiago", lat: -33.45, lng: -70.67, cur: "USD" },
};

export default function AdminPage() {
  const adminSession = usePortal((s) => s.adminSession);
  const adminSignIn = usePortal((s) => s.adminSignIn);
  const adminSignOut = usePortal((s) => s.adminSignOut);
  const notify = useUI((s) => s.notify);

  if (!adminSession) {
    return (
      <AdminLoginGate
        onUnlock={(email) => {
          adminSignIn(email, "Managing Partner | Global Capital Markets");
          notify("Admin Desk unlocked", `Authenticated as ${email}`);
        }}
      />
    );
  }

  return (
    <AdminWorkspace
      partnerEmail={adminSession.email}
      onLock={() => {
        adminSignOut();
        notify("Admin Desk locked", "Internal partner session closed.");
      }}
    />
  );
}

function AdminLoginGate({ onUnlock }: { onUnlock: (email: string) => void }) {
  const router = useRouter();
  const [email, setEmail] = useState<string>(ADMIN_DEMO.email);
  const [passkey, setPasskey] = useState<string>(ADMIN_DEMO.passkey);
  const [reveal, setReveal] = useState(false);
  const [focusField, setFocusField] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [btnHover, setBtnHover] = useState(false);
  const [xray, setXray] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !passkey.trim()) {
      setError("Enter your Knight Frank partner email and desk passkey.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid Knight Frank partner email address.");
      return;
    }
    if (passkey.trim() !== ADMIN_DEMO.passkey) {
      setError("Passkey not recognised. Contact Global Capital Markets IT.");
      return;
    }
    setError(null);
    setBusy(true);
    setTimeout(() => onUnlock(email.trim()), 420);
  };

  return (
    <main
      data-chrome="light"
      className="relative flex min-h-[100svh] flex-col overflow-x-clip bg-obsidian text-limewash lg:flex-row"
    >
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: busy ? 0.15 : 1, y: 0 }}
        transition={{ duration: 0.75, ease: [0.19, 1, 0.22, 1] }}
        className="relative z-10 flex flex-1 flex-col justify-between px-[var(--gutter)] pb-10 pt-[clamp(6.2rem,12vh,7.8rem)] lg:w-[50%] lg:px-[clamp(2.5rem,5vw,5.5rem)]"
      >
        <div className="my-12 max-w-[460px] lg:my-0">
          <h1 className="display inline-flex items-baseline whitespace-nowrap text-[clamp(2.8rem,4.8vw,4.6rem)] leading-[1.06] text-limewash">
            Admin Desk<KFPeriod tone="crimson" />
          </h1>
          <p className="mt-4 text-[14.5px] leading-relaxed text-limewash/62">
            Authorised Knight Frank Global Capital Markets partners only. Sign in to publish institutional mandates, manage NDA data rooms, and curate the live book.
          </p>

          <form onSubmit={submit} className="mt-10 space-y-7" noValidate>
            <label className="relative block">
              <span className="label text-limewash/50">Partner email</span>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={() => setFocusField("email")}
                onBlur={() => setFocusField(null)}
                autoComplete="username"
                className="mt-2 w-full border-0 border-b border-limewash/18 bg-transparent pb-2.5 text-[15.5px] text-limewash outline-none placeholder:text-limewash/30"
              />
              <motion.span
                className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] w-full origin-left bg-crimson"
                initial={false}
                animate={{ scaleX: focusField === "email" ? 1 : 0 }}
                transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
              />
            </label>

            <label className="relative block">
              <span className="label text-limewash/50">Desk passkey</span>
              <span className="mt-2 flex items-center gap-3 border-b border-limewash/18 pb-2">
                <input
                  value={passkey}
                  onChange={(e) => setPasskey(e.target.value)}
                  onFocus={() => setFocusField("passkey")}
                  onBlur={() => setFocusField(null)}
                  type={reveal ? "text" : "password"}
                  autoComplete="current-password"
                  className="w-full border-0 bg-transparent text-[15.5px] tracking-[0.03em] text-limewash outline-none"
                />
                <PillButton variant="glass" size="xs" onClick={() => setReveal((r) => !r)} aria-pressed={reveal}>
                  {reveal ? "Hide" : "Reveal"}
                </PillButton>
              </span>
              <motion.span
                className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] w-full origin-left bg-crimson"
                initial={false}
                animate={{ scaleX: focusField === "passkey" ? 1 : 0 }}
                transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
              />
            </label>

            {error && (
              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-[13px] text-crimson">
                {error}
              </motion.p>
            )}

            <div className="flex flex-col gap-3 pt-2">
              <Magnetic strength={0.14} className="w-full">
                <motion.button
                  type="submit"
                  disabled={busy}
                  onMouseEnter={() => setBtnHover(true)}
                  onMouseLeave={() => setBtnHover(false)}
                  whileHover={{ y: -1.5 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.25, ease: [0.19, 1, 0.22, 1] }}
                  className="group relative flex w-full items-center justify-between rounded-full border border-limewash/15 bg-limewash py-2.5 pl-3 pr-6 text-obsidian shadow-[0_20px_50px_-18px_rgba(208,16,58,0.45)] transition-colors duration-300 hover:bg-white"
                >
                  <span className="flex items-center gap-4">
                    <motion.span
                      className="grid h-10 w-10 place-items-center rounded-full bg-obsidian shadow-pill"
                      animate={
                        busy
                          ? { rotate: 180, scale: 1.1 }
                          : btnHover
                            ? { rotate: 90, scale: 1.06 }
                            : { rotate: 0, scale: [1, 1.04, 1] }
                      }
                      transition={
                        btnHover || busy
                          ? { duration: 0.55, ease: [0.19, 1, 0.22, 1] }
                          : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
                      }
                    >
                      <KFMark size={19} tone="crimson" />
                    </motion.span>
                    <span className="text-[13px] font-medium tracking-[0.02em]">
                      {busy ? "Verifying partner session…" : "Unlock Admin Desk"}
                    </span>
                  </span>
                  <motion.span
                    animate={{ x: btnHover ? 4 : 0 }}
                    transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
                    className="text-[15px] text-obsidian/80 group-hover:text-crimson"
                  >
                    →
                  </motion.span>
                </motion.button>
              </Magnetic>

              <div className="flex items-center justify-between pt-2">
                <PillButton variant="glass" size="xs" onClick={() => router.push("/portal")}>
                  ← Return to investor portal
                </PillButton>
                <span className="label label-light text-limewash/40">55 Baker Street | London</span>
              </div>
            </div>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-limewash/12 pt-4">
          <span className="label label-light text-limewash/45">Separate from investor session</span>
          <SampleNote tone="light" />
        </div>
      </motion.section>

      <motion.section
        initial={{ opacity: 0.85, scale: 1.03 }}
        animate={{ opacity: busy ? 0 : 1, scale: busy ? 1.03 : 1 }}
        transition={{ duration: busy ? 0.45 : 1.05, ease: [0.19, 1, 0.22, 1] }}
        className="relative hidden min-h-[100svh] overflow-hidden border-l border-limewash/10 bg-obsidian lg:block lg:w-[50%]"
      >
        <PlateGL
          src="/images/plate-london.jpg"
          alt="London institutional architecture"
          dusk
          loupe
          loupeRadius={74}
          onCross={setXray}
          className="absolute inset-0 h-full w-full"
          priority
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/82 via-obsidian/22 to-obsidian/45" />
        <div className="pointer-events-none absolute inset-x-10 bottom-10 flex items-end justify-between gap-6">
          <div>
            <span className="rounded-full border border-limewash/20 bg-obsidian/45 px-3.5 py-1.5 text-[11px] font-medium text-limewash/90 backdrop-blur-md">
              {xray ? "Hold to return" : "Hold to inspect structure"}
            </span>
            <p className="serif mt-5 max-w-[34ch] text-[22px] leading-snug text-limewash/90">
              Live mandate publication syncs immediately across the Atlas, Opportunities book, and Knight Frank AI Advisor.
            </p>
          </div>
          <span className="label text-right text-limewash/50">GCM | Desk</span>
        </div>
      </motion.section>
    </main>
  );
}

function AdminWorkspace({ partnerEmail, onLock }: { partnerEmail: string; onLock: () => void }) {
  const { everything } = useBook();
  const publish = usePortal((s) => s.publish);
  const setOverride = usePortal((s) => s.setOverride);
  const log = usePortal((s) => s.log);
  const notify = useUI((s) => s.notify);
  const openDossier = useUI((s) => s.openDossier);
  const existingPhotos = useMemo(() => Array.from(new Set(PHOTOS)), []);

  const [form, setForm] = useState({
    name: "",
    descriptor: "",
    region: "europe" as RegionId,
    assetClass: "offices" as AssetClassId,
    sector: "Office" as Sector,
    country: "Spain",
    city: "Madrid",
    district: "",
    lat: 40.4295,
    lng: -3.6865,
    tenure: "Freehold" as Tenure,
    currency: "EUR" as Currency,
    priceM: 120,
    niy: 5.5,
    areaSqm: 14500,
    wault: 7.5,
    occupancy: 96,
    image: "/images/off-manchester.jpg",
    imFile: "",
    imFileDataUrl: "",
    restricted: true,
    description: "",
  });
  const fillSample = () => {
    setFormError(null);
    setForm({
      name: "Calle Serrano Forty",
      descriptor: "Limestone-clad prime office with landscaped terraces",
      region: "europe",
      assetClass: "offices",
      sector: "Office",
      country: "Spain",
      city: "Madrid",
      district: "Salamanca",
      lat: 40.4295,
      lng: -3.6865,
      tenure: "Freehold",
      currency: "EUR",
      priceM: 132,
      niy: 5.15,
      areaSqm: 14800,
      wault: 7.4,
      occupancy: 96,
      image: "/images/off-manchester.jpg",
      imFile: "",
      imFileDataUrl: "",
      restricted: true,
      description: "Prime Salamanca office let to three multinational occupiers; reversionary passing rents.",
    });
  };
  const [formError, setFormError] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const up = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setFormError(null);
    setForm((f) => ({ ...f, [k]: v }));
  };

  const pickRegion = (r: RegionId) => {
    const d = DEFAULT_CITY[r];
    setForm((f) => ({ ...f, region: r, country: d.country, city: d.city, district: "", lat: d.lat, lng: d.lng, currency: d.cur }));
  };
  const pickClass = (c: AssetClassId) => setForm((f) => ({ ...f, assetClass: c, sector: SECTORS_BY_CLASS[c][0] }));

  const onUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const maxW = 1200;
        const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth));
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
        up("image", c.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = () => up("image", String(reader.result));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const onAttachIm = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_500_000) {
      setFormError("Attached PDF exceeds 1.5 MB demo storage limit; an A4 IM will be auto-generated instead.");
      setForm((f) => ({ ...f, imFile: file.name, imFileDataUrl: "" }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, imFile: file.name, imFileDataUrl: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const submit = () => {
    const priceM = Number(form.priceM);
    const niy = Number(form.niy);
    const areaSqm = Number(form.areaSqm);
    const wault = Number(form.wault);
    const occupancy = Number(form.occupancy);

    if (!form.name.trim()) return setFormError("Enter an asset name before publishing.");
    if (!form.city.trim() || !form.country.trim()) return setFormError("City and country are required.");
    if (!Number.isFinite(priceM) || priceM <= 0 || priceM > 20000) return setFormError("Asking price must be a positive number.");
    if (!Number.isFinite(niy) || niy < 0.05 || niy > 25) return setFormError("Net initial yield must be between 0.05% and 25%.");
    if (!Number.isFinite(areaSqm) || areaSqm <= 0) return setFormError("Floor area (m²) must be greater than zero.");
    if (!Number.isFinite(wault) || wault < 0 || wault > 99) return setFormError("WAULT must be between 0 and 99 years.");
    if (!Number.isFinite(occupancy) || occupancy <= 0 || occupancy > 100) return setFormError("Occupancy must be between 1% and 100% for income-producing assets.");

    setFormError(null);
    const id = `live-${Date.now().toString(36)}`;
    const p = buildProperty({
      id,
      name: form.name.trim(),
      descriptor: form.descriptor.trim() || "Institutional real estate opportunity",
      sector: form.sector,
      assetClass: form.assetClass,
      region: form.region,
      country: form.country.trim(),
      city: form.city.trim(),
      district: form.district.trim() || form.city.trim(),
      lat: Number(form.lat),
      lng: Number(form.lng),
      tenure: form.tenure,
      tenureDetail: form.tenure === "Freehold" ? "Freehold" : "Long leasehold, 125 years unexpired",
      currency: form.currency,
      priceM,
      niy,
      areaSqm,
      wault,
      occupancy,
      esg: ["Assessment pending", "B", "ESG pack to follow in the data room"],
      yearBuilt: "2019",
      image: form.image,
      description: form.description,
      summary: `${form.description} Published by Knight Frank Global Capital Markets; full Investment Memorandum and data room available on request.`,
      restricted: form.restricted,
      addedAt: new Date().toISOString().slice(0, 10),
    });
    publish({
      ...p,
      publishedLive: true,
      imFileName: form.imFile || undefined,
      imFileDataUrl: form.imFileDataUrl || undefined,
    });
    setLastId(id);
    notify("Published live", `${p.name} added to the live book.`);
  };

  const field = "w-full border-0 border-b border-charcoal/30 bg-transparent py-2 text-[15px] outline-none transition-colors focus:border-crimson";

  return (
    <main data-chrome="dark" className="portal-canvas min-h-[100svh] overflow-x-clip px-[var(--gutter)] pb-24 pt-[clamp(6.4rem,13vh,8.4rem)]">
      <div className="flex flex-wrap items-end justify-between gap-6 border-b border-stone pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-stone/80 bg-limewash/85 px-3.5 py-1 text-[11px] font-medium text-steel shadow-pill">
              Partner Desk | {partnerEmail}
            </span>
          </div>
          <h1 className="display mt-3 text-[clamp(2.8rem,6vw,5.8rem)]">
            Admin Desk<KFPeriod />
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full border border-stone bg-limewash px-3.5 py-1.5 text-[11.5px] font-medium text-steel">
            {everything.length} listings
          </span>
          <PillButton variant="soft" size="sm" onClick={onLock}>
            Lock Admin Desk
          </PillButton>
        </div>
      </div>

      <div className="mt-10 grid gap-14 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section>
          <div className="flex items-center justify-between gap-3">
            <div className="label">01 | New opportunity</div>
            <PillButton variant="soft" size="xs" onClick={fillSample}>
              Fill sample
            </PillButton>
          </div>
          <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
            <L k="Asset name" wide>
              <input className={`${field} serif text-[22px]`} placeholder="e.g. Calle Serrano Forty" value={form.name} onChange={(e) => up("name", e.target.value)} />
            </L>
            <L k="Descriptor" wide>
              <input className={field} placeholder="e.g. Prime freehold office with landscaped terraces" value={form.descriptor} onChange={(e) => up("descriptor", e.target.value)} />
            </L>
            <L k="Region" wide>
              <div className="flex flex-wrap gap-2 pt-2.5">
                {REGIONS.map((r) => (
                  <PillButton key={r.id} variant="surface" size="xs" active={form.region === r.id} activeTone="obsidian" onClick={() => pickRegion(r.id)}>
                    {r.label}
                  </PillButton>
                ))}
              </div>
            </L>
            <L k="Asset class" wide>
              <div className="flex flex-wrap gap-2 pt-2.5">
                {ASSET_CLASSES.filter((c) => c.id !== "all").map((c) => (
                  <PillButton key={c.id} variant="surface" size="xs" active={form.assetClass === c.id} activeTone="crimson" onClick={() => pickClass(c.id as AssetClassId)}>
                    {c.short}
                  </PillButton>
                ))}
              </div>
            </L>
            <L k="Sector">
              <select className={field} value={form.sector} onChange={(e) => up("sector", e.target.value as Sector)}>
                {SECTORS_BY_CLASS[form.assetClass].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </L>
            <L k="Tenure">
              <div className="flex gap-2 pt-2.5">
                {(["Freehold", "Leasehold"] as Tenure[]).map((t) => (
                  <PillButton key={t} variant="surface" size="xs" active={form.tenure === t} activeTone="obsidian" onClick={() => up("tenure", t)}>
                    {t}
                  </PillButton>
                ))}
              </div>
            </L>
            <L k="City">
              <input className={field} value={form.city} onChange={(e) => up("city", e.target.value)} />
            </L>
            <L k="Country">
              <input className={field} value={form.country} onChange={(e) => up("country", e.target.value)} />
            </L>
            <L k="Currency">
              <select className={field} value={form.currency} onChange={(e) => up("currency", e.target.value as Currency)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </L>
            <L k="Asking price (millions)">
              <input type="number" className={`${field} tnum`} value={form.priceM} onChange={(e) => up("priceM", Number(e.target.value))} />
            </L>
            <L k="Net initial yield (%)">
              <input type="number" step="0.05" className={`${field} tnum`} value={form.niy} onChange={(e) => up("niy", Number(e.target.value))} />
            </L>
            <L k="Area (m²)">
              <input type="number" className={`${field} tnum`} value={form.areaSqm} onChange={(e) => up("areaSqm", Number(e.target.value))} />
            </L>
            <L k="WAULT (years)">
              <input type="number" step="0.1" className={`${field} tnum`} value={form.wault} onChange={(e) => up("wault", Number(e.target.value))} />
            </L>
            <L k="Occupancy (%)">
              <input type="number" className={`${field} tnum`} value={form.occupancy} onChange={(e) => up("occupancy", Number(e.target.value))} />
            </L>
            <L k="Card description" wide>
              <textarea rows={2} className={`${field} resize-none`} value={form.description} onChange={(e) => up("description", e.target.value)} />
            </L>
            <L k="Photography" wide>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {existingPhotos.map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => up("image", src)}
                    className={`relative h-14 w-20 overflow-hidden rounded-xl outline-offset-2 transition-opacity ${form.image === src ? "outline outline-2 outline-crimson opacity-100" : "opacity-65 hover:opacity-100"}`}
                  >
                    <Image src={src} alt="" fill sizes="80px" className="object-cover" />
                  </button>
                ))}
                <label className="label flex h-14 cursor-pointer items-center rounded-xl border border-dashed border-charcoal/40 px-4 hover:border-crimson hover:text-crimson">
                  Upload
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => onUpload(e.target.files?.[0])} />
                </label>
              </div>
            </L>
            <L k="Investment Memorandum (PDF)">
              <label className="label mt-2 flex cursor-pointer items-center gap-3 hover:text-crimson">
                <span className="rounded-full border border-charcoal/30 bg-limewash px-3.5 py-1.5">Attach</span>
                <span className="label-light normal-case tracking-normal text-steel">{form.imFile || "Auto-generated if none"}</span>
                <input type="file" accept="application/pdf" className="hidden" onChange={(e) => onAttachIm(e.target.files?.[0])} />
              </label>
            </L>
            <L k="Confidential (NDA-gated data room)">
              <button type="button" onClick={() => up("restricted", !form.restricted)} className="mt-2 flex items-center gap-3" role="switch" aria-checked={form.restricted}>
                <span className={`relative h-[18px] w-[34px] rounded-full border transition-colors ${form.restricted ? "border-crimson bg-crimson" : "border-charcoal/35 bg-transparent"}`}>
                  <span className={`absolute top-[2px] h-3 w-3 rounded-full transition-all ${form.restricted ? "left-[18px] bg-white" : "left-[2px] bg-charcoal/60"}`} />
                </span>
                <span className="label">{form.restricted ? "Restricted" : "Open"}</span>
              </button>
            </L>
          </div>
          {formError && (
            <p className="mt-6 text-[13px] font-medium text-crimson" role="alert">
              {formError}
            </p>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <PillButton variant="crimson" size="lg" onClick={submit}>
              Publish live to portal
            </PillButton>
            <AnimatePresence>
              {lastId && (
                <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                  <PillButton variant="surface" size="lg" onClick={() => openDossier(lastId)}>
                    Open live dossier →
                  </PillButton>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>

        <section>
          <div className="label">02 | Card preview</div>
          <div className="mt-6 max-w-[520px]">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sunken">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={form.image} alt="" className="absolute inset-0 h-full w-full object-cover" />
              <span className="label absolute left-3 top-3 rounded-full bg-limewash/92 px-3 py-1 text-charcoal backdrop-blur-sm">{CLASS_SHORT[form.assetClass]}</span>
              <span className="label absolute right-3 top-3 rounded-full bg-crimson px-3 py-1 text-white">New</span>
            </div>
            <div className="label mt-3 text-stone-500">
              {REGION_LABEL[form.region]} | {form.tenure}
            </div>
            <div className="serif mt-1 text-[24px] leading-tight">{form.name}</div>
            <div className="mt-3 grid grid-cols-3 border-t border-stone pt-3">
              <div>
                <div className="label label-light text-stone-500">NIY</div>
                <div className="figure text-[26px] text-crimson">{pct(Number(form.niy) || 0)}</div>
              </div>
              <div>
                <div className="label label-light text-stone-500">Asking</div>
                <div className="figure text-[26px]">{money((Number(form.priceM) || 0) * 1e6, form.currency)}</div>
              </div>
              <div>
                <div className="label label-light text-stone-500">Net income</div>
                <div className="figure text-[26px]">{money(((Number(form.priceM) || 0) * 1e6 * (Number(form.niy) || 0)) / 100, form.currency)}</div>
              </div>
            </div>
          </div>

          <div className="label mt-14">03 | Live book | {everything.length}</div>
          <ul className="mt-4 border-t border-stone">
            {everything.map((p) => (
              <li key={p.id} className={`grid grid-cols-[1fr_auto] items-center gap-4 border-b border-stone py-3 ${p.archived ? "opacity-45" : ""}`}>
                <button
                  onClick={() => {
                    if (p.archived) {
                      notify("Listing archived", `Restore ${p.name} to open its dossier.`);
                    } else {
                      openDossier(p.id);
                    }
                  }}
                  className="text-left"
                >
                  <span className="serif block text-[16px] leading-tight hover:text-crimson">
                    {p.name} {p.publishedLive && <span className="label ml-2 text-crimson">Live</span>}
                  </span>
                  <span className="text-[12px] text-steel">
                    {p.city} | {CLASS_SHORT[p.assetClass]} | {pct(p.niy)} | {money(p.askingPrice, p.currency)}
                  </span>
                </button>
                <span className="flex gap-2">
                  <PillButton
                    variant="soft"
                    size="xs"
                    active={p.restricted}
                    activeTone="obsidian"
                    onClick={() => {
                      setOverride(p.id, { restricted: !p.restricted });
                      log("admin", `${p.restricted ? "Opened" : "Restricted"} data room — ${p.name}`, p.id);
                    }}
                  >
                    {p.restricted ? "Confidential" : "Open"}
                  </PillButton>
                  <PillButton
                    variant="soft"
                    size="xs"
                    onClick={() => {
                      setOverride(p.id, { archived: !p.archived });
                      log("admin", `${p.archived ? "Restored" : "Archived"} ${p.name}`, p.id);
                      notify(p.archived ? "Restored to portal" : "Archived", p.name);
                    }}
                  >
                    {p.archived ? "Restore" : "Archive"}
                  </PillButton>
                </span>
              </li>
            ))}
          </ul>
          <SampleNote className="mt-4 block" />
        </section>
      </div>
    </main>
  );
}

function L({ k, children, wide }: { k: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <div className="label label-light text-stone-500">{k}</div>
      {children}
    </div>
  );
}
