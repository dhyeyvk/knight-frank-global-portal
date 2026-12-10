"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { PlateGL } from "@/components/webgl/PlateGL";
import { KFMark, KFPeriod, Logo, SampleNote } from "@/components/brand/Brand";
import { PillButton } from "@/components/ui/PillButton";
import { Magnetic } from "@/components/ui/Magnetic";
import { usePortal } from "@/lib/store";
import { CLIENT, DEMO_CREDENTIALS } from "@/lib/data/client";

const KINETIC_WORDS = ["Capital", "Advisory", "Portfolios", "Markets"];

function KineticMorphWord({ word }: { word: string }) {
  return (
    <span className="relative inline-flex items-baseline" style={{ perspective: 900 }}>
      <AnimatePresence mode="wait">
        <motion.span key={word} className="inline-flex items-baseline" aria-label={`${word}.`}>
          {word.split("").map((ch, i) => (
            <span key={`${word}-${i}`} className="inline-block overflow-hidden align-bottom pb-[0.06em] -mb-[0.06em]">
              <motion.span
                className="inline-block"
                style={{ transformOrigin: "50% 80%" }}
                initial={{ y: "105%", opacity: 0, rotateX: 52 }}
                animate={{ y: "0%", opacity: 1, rotateX: 0 }}
                exit={{ y: "-105%", opacity: 0, rotateX: -52 }}
                transition={{
                  duration: 0.62,
                  delay: i * 0.032,
                  ease: [0.19, 1, 0.22, 1],
                }}
              >
                {ch}
              </motion.span>
            </span>
          ))}
          <motion.span
            className="inline-block"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ duration: 0.4, delay: word.length * 0.032 + 0.06, ease: [0.19, 1, 0.22, 1] }}
          >
            <KFPeriod />
          </motion.span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function KineticStaticWord({ text }: { text: string }) {
  return (
    <span className="inline-flex" aria-label={text} style={{ perspective: 900 }}>
      {text.split("").map((ch, i) => (
        <span key={i} className="inline-block overflow-hidden align-bottom pb-[0.06em] -mb-[0.06em]">
          <motion.span
            className="inline-block"
            initial={{ y: "100%", opacity: 0, rotateX: 45 }}
            animate={{ y: "0%", opacity: 1, rotateX: 0 }}
            transition={{ duration: 0.85, delay: 0.08 + i * 0.04, ease: [0.19, 1, 0.22, 1] }}
          >
            {ch}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const signIn = usePortal((s) => s.signIn);
  const [email, setEmail] = useState(DEMO_CREDENTIALS.email);
  const [key, setKey] = useState(DEMO_CREDENTIALS.accessKey);
  const [reveal, setReveal] = useState(false);
  const [focusField, setFocusField] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [xray, setXray] = useState(false);
  const [wordIdx, setWordIdx] = useState(0);
  const [btnHover, setBtnHover] = useState(false);

  useEffect(() => {
    router.prefetch("/atlas");
  }, [router]);

  useEffect(() => {
    const t = setInterval(() => setWordIdx((i) => (i + 1) % KINETIC_WORDS.length), 3400);
    return () => clearInterval(t);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !key.trim()) return setError("Enter your email and access key.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid institutional email address.");
    if (key.trim() !== DEMO_CREDENTIALS.accessKey) return setError("Access key not recognised.");
    setError(null);
    setBusy(true);
    signIn(email.trim(), CLIENT.name);
    try {
      sessionStorage.setItem("kf-ceremony", "1");
    } catch {}
    let dest = "/atlas";
    try {
      const next = new URLSearchParams(window.location.search).get("next");
      if (next && next.startsWith("/") && !next.startsWith("//")) dest = next;
    } catch {}
    setTimeout(() => router.push(dest), 520);
  };

  return (
    <main className="relative flex min-h-[100svh] flex-col overflow-x-clip bg-plaster lg:flex-row">
      <motion.section
        data-cursor={xray ? "Photo" : "X-Ray"}
        className="relative h-[44svh] overflow-hidden bg-obsidian lg:h-auto lg:min-h-[100svh] lg:w-[55%]"
        initial={{ opacity: 0.94, scale: 1.03 }}
        animate={{ opacity: busy ? 0 : 1, scale: busy ? 1.03 : 1 }}
        transition={{ duration: busy ? 0.55 : 1.05, ease: [0.19, 1, 0.22, 1] }}
      >
        <PlateGL
          src="/images/login-plate.jpg"
          alt="Limestone colonnade in raking light"
          dusk={false}
          loupe
          loupeRadius={76}
          onCross={setXray}
          className="absolute inset-0 h-full w-full"
          priority
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/55 via-transparent to-obsidian/22" />
        <div className="pointer-events-none absolute bottom-7 left-[var(--gutter)] right-[var(--gutter)] flex items-end justify-between gap-6 text-limewash">
          <span className="rounded-full border border-limewash/20 bg-obsidian/35 px-3.5 py-1.5 text-[11px] font-medium tracking-[0.03em] text-limewash/90 backdrop-blur-md">
            {xray ? "Hold to return" : "Hold to inspect structure"}
          </span>
          <span className="label hidden text-right text-limewash/60 md:block">
            51.5072° N | 0.1276° W
          </span>
        </div>
      </motion.section>

      <motion.section
        className="relative flex flex-1 flex-col justify-between bg-limewash px-[var(--gutter)] py-8 lg:px-[clamp(2.5rem,5vw,5.5rem)] lg:py-11"
        animate={{ opacity: busy ? 0.15 : 1, x: busy ? 24 : 0 }}
        transition={{ duration: 0.5, ease: [0.19, 1, 0.22, 1] }}
      >
        <motion.div
          className="flex items-center justify-between"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, ease: [0.19, 1, 0.22, 1] }}
        >
          <Logo tone="crimson" height={34} />
        </motion.div>

        <div className="my-12 lg:my-0">
          <h1 className="display text-[clamp(3.3rem,6.4vw,6.1rem)] leading-[1.02] text-charcoal">
            <span className="block">
              <KineticStaticWord text="Global" />
            </span>
            <span className="block min-h-[1.06em]">
              <KineticMorphWord word={KINETIC_WORDS[wordIdx]} />
            </span>
          </h1>

          <motion.form
            onSubmit={submit}
            className="mt-11 max-w-[420px] space-y-7"
            noValidate
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.4, ease: [0.19, 1, 0.22, 1] }}
          >
            <label className="relative block">
              <span className="label text-stone-500">Email</span>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={() => setFocusField("email")}
                onBlur={() => setFocusField(null)}
                autoComplete="username"
                className="mt-2 w-full border-0 border-b border-stone bg-transparent pb-2.5 text-[15.5px] text-charcoal outline-none"
              />
              <motion.span
                className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] w-full origin-left bg-crimson"
                initial={false}
                animate={{ scaleX: focusField === "email" ? 1 : 0 }}
                transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
              />
            </label>

            <label className="relative block">
              <span className="label text-stone-500">Access key</span>
              <span className="mt-2 flex items-center gap-3 border-b border-stone pb-2">
                <input
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  onFocus={() => setFocusField("key")}
                  onBlur={() => setFocusField(null)}
                  type={reveal ? "text" : "password"}
                  autoComplete="current-password"
                  className="w-full border-0 bg-transparent text-[15.5px] tracking-[0.03em] text-charcoal outline-none"
                />
                <PillButton
                  variant="soft"
                  size="xs"
                  onClick={() => setReveal((r) => !r)}
                  aria-pressed={reveal}
                >
                  {reveal ? "Hide" : "Reveal"}
                </PillButton>
              </span>
              <motion.span
                className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] w-full origin-left bg-crimson"
                initial={false}
                animate={{ scaleX: focusField === "key" ? 1 : 0 }}
                transition={{ duration: 0.4, ease: [0.19, 1, 0.22, 1] }}
              />
            </label>

            {error && (
              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-[13px] text-crimson">
                {error}
              </motion.p>
            )}

            <div className="pt-3">
              <Magnetic strength={0.14} className="w-full">
                <motion.button
                  type="submit"
                  disabled={busy}
                  data-cursor="Enter"
                  onMouseEnter={() => setBtnHover(true)}
                  onMouseLeave={() => setBtnHover(false)}
                  whileHover={{ y: -1.5 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.25, ease: [0.19, 1, 0.22, 1] }}
                  className="group relative flex w-full items-center justify-between rounded-full bg-obsidian py-2.5 pl-3 pr-6 text-limewash shadow-ambient transition-colors duration-300 hover:bg-charcoal"
                >
                  <span className="flex items-center gap-4">
                    <motion.span
                      className="grid h-10 w-10 place-items-center rounded-full bg-limewash shadow-pill"
                      animate={
                        busy
                          ? { rotate: 180, scale: 1.12 }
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
                      <KFMark size={20} tone="crimson" />
                    </motion.span>
                    <span className="text-[13px] font-medium tracking-[0.02em]">
                      {busy ? "Opening portal…" : "Enter portal"}
                    </span>
                  </span>
                  <motion.span
                    animate={{ x: btnHover ? 4 : 0 }}
                    transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
                    className="text-[15px] text-limewash/80 group-hover:text-white"
                  >
                    →
                  </motion.span>
                </motion.button>
              </Magnetic>
            </div>
          </motion.form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-stone/80 pt-4">
          <span className="label label-light text-stone-500">Your partners in property | {CLIENT.name}</span>
          <SampleNote />
        </div>
      </motion.section>
    </main>
  );
}
