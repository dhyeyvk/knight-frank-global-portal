"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Property } from "@/lib/types";
import { partnerById } from "@/lib/data/taxonomy";
import { CLIENT } from "@/lib/data/client";
import { usePortal, useUI } from "@/lib/store";
import { ref, uid } from "@/lib/format";
import { KFPeriod, Logo } from "../brand/Brand";
import { PillButton } from "../ui/PillButton";

const TOPICS = ["Further information", "Site inspection", "Pricing & process", "Full data room"];

function partnerSlots(office: string): string[] {
  const tz = /Dubai|Abu Dhabi/i.test(office)
    ? "GST"
    : /Singapore|Hong Kong/i.test(office)
      ? "SGT"
      : /Sydney/i.test(office)
        ? "AEDT"
        : /New York/i.test(office)
          ? "EST"
          : /Frankfurt|Paris|Zurich/i.test(office)
            ? "CET"
            : "GMT";
  return [`Tomorrow 10:00 ${tz}`, `Tomorrow 15:30 ${tz}`, `Thu 11:00 ${tz}`];
}

export function EnquiryModal({
  open,
  onClose,
  p,
  initialTopic,
  initialMessage,
}: {
  open: boolean;
  onClose: () => void;
  p: Property;
  initialTopic?: string;
  initialMessage?: string;
}) {
  const partner = partnerById(p.partnerId);
  const session = usePortal((s) => s.session);
  const addEnquiry = usePortal((s) => s.addEnquiry);
  const notify = useUI((s) => s.notify);
  const [topic, setTopic] = useState(initialTopic ?? TOPICS[0]);
  const [msg, setMsg] = useState(
    initialMessage ?? `We would like to discuss pricing guidance and process timetable for ${p.name}.`,
  );
  const [sent, setSent] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const slots = partnerSlots(partner.office);

  useEffect(() => {
    if (!open) return;
    setSent(null);
    setSlot(null);
    setTopic(initialTopic && TOPICS.includes(initialTopic) ? initialTopic : TOPICS[0]);
    setMsg(initialMessage ?? `We would like to discuss pricing guidance and process timetable for ${p.name}.`);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, initialTopic, initialMessage, p.name, onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const reference = ref("ENQ");
    const fullMsg = slot ? `${msg.trim()}\n\nPreferred call slot: ${slot}` : msg;
    addEnquiry({ id: uid("e"), propertyId: p.id, partnerId: partner.id, topic, message: fullMsg, at: new Date().toISOString(), reference }, p);
    setSent(reference);
    notify("Enquiry sent", `${partner.name} | ref ${reference}`);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] grid place-items-center bg-obsidian/50 p-4 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            role="dialog"
            aria-modal
            aria-label="Speak to Knight Frank"
            onClick={(e) => e.stopPropagation()}
            className="shadow-ambient relative grid w-full max-w-[920px] overflow-hidden rounded-3xl bg-limewash text-charcoal md:grid-cols-[0.92fr_1px_1.15fr]"
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.42, ease: [0.19, 1, 0.22, 1] }}
          >
            <PillButton variant="soft" size="xs" onClick={onClose} className="absolute right-5 top-5 z-10 !px-2.5" aria-label="Close">
              ×
            </PillButton>

            <div className="flex flex-col justify-between bg-plaster p-8">
              <div>
                <Logo tone="crimson" height={24} />
                <h2 className="display mt-6 text-[clamp(2rem,3.4vw,2.8rem)] leading-[1.08] text-charcoal">
                  Speak to an advisor<KFPeriod />
                </h2>
                <p className="mt-4 max-w-[30ch] text-[14px] leading-relaxed text-steel">
                  Routed directly to the partner leading <span className="font-medium text-charcoal">{p.name}</span>.
                </p>
                <p className="mt-3 max-w-[30ch] text-[12px] leading-relaxed text-stone-500">
                  Your enquiry is handled within Knight Frank&apos;s network of 740 offices across 50+ territories. Typically replies within one working day.
                </p>
              </div>
              <div className="mt-10 flex items-center gap-4 border-t border-stone pt-5">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-charcoal text-limewash">
                  <span className="text-[13px] font-medium tracking-[0.06em]">{partner.initials}</span>
                </span>
                <div>
                  <div className="serif text-[17px] leading-tight">{partner.name}</div>
                  <div className="text-[12px] text-steel">
                    {partner.title} | {partner.office}
                  </div>
                </div>
              </div>
            </div>

            <div className="hidden bg-stone md:block" />

            <div className="p-8">
              {sent ? (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex h-full flex-col justify-center">
                  <div className="label text-crimson">Enquiry received</div>
                  <div className="display mt-2 text-[clamp(2rem,3.4vw,2.8rem)]">Ref. {sent}</div>
                  <p className="mt-3 text-[14px] leading-relaxed text-steel">
                    Logged in your Private Office activity. {partner.name.split(" ")[0]} has the dossier reference and your mandate profile.
                  </p>
                  <div className="mt-8">
                    <PillButton variant="surface" size="md" onClick={onClose}>
                      Return to dossier
                    </PillButton>
                  </div>
                </motion.div>
              ) : (
                <form onSubmit={submit} className="space-y-6 pt-4">
                  <Field label="From" value={`${session?.email ?? "investor"} | ${CLIENT.name}`} readOnly />
                  <div className="block">
                    <span className="label text-stone-500">Topic</span>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {TOPICS.map((t) => (
                        <PillButton
                          key={t}
                          variant="soft"
                          size="xs"
                          active={topic === t}
                          activeTone="crimson"
                          onClick={() => setTopic(t)}
                        >
                          {t}
                        </PillButton>
                      ))}
                    </div>
                  </div>
                  <label className="block">
                    <span className="label text-stone-500">Message</span>
                    <textarea
                      value={msg}
                      onChange={(e) => setMsg(e.target.value)}
                      rows={4}
                      className="mt-2 w-full resize-none border-0 border-b border-charcoal/25 bg-transparent pb-2 text-[14.5px] leading-relaxed outline-none transition-colors focus:border-crimson"
                    />
                  </label>
                  <div className="block">
                    <span className="label text-stone-500">Book a call ({partner.office}) — optional</span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {slots.map((s) => (
                        <PillButton
                          key={s}
                          variant="surface"
                          size="xs"
                          active={slot === s}
                          activeTone="obsidian"
                          onClick={() => setSlot((cur) => (cur === s ? null : s))}
                        >
                          {s}
                        </PillButton>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <span className="label label-light text-stone-500">Typically replies within 1 working day</span>
                    <PillButton type="submit" variant="solid" size="lg">
                      {slot ? "Book call & send →" : "Send enquiry →"}
                    </PillButton>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Field({ label, value, readOnly }: { label: string; value: string; readOnly?: boolean }) {
  return (
    <label className="block">
      <span className="label text-stone-500">{label}</span>
      <input value={value} readOnly={readOnly} className="mt-2 w-full border-0 border-b border-charcoal/25 bg-transparent pb-2 text-[14.5px] outline-none" />
    </label>
  );
}
