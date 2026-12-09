"use client";

import { motion } from "motion/react";

export function SplitReveal({
  text,
  className = "",
  delay = 0.12,
  stagger = 0.028,
  as = "span",
  play = true,
}: {
  text: string;
  className?: string;
  delay?: number;
  stagger?: number;
  as?: "span" | "h1" | "h2" | "div";
  play?: boolean;
}) {
  const Tag = motion[as];
  const words = text.split(" ");
  let charOffset = 0;

  return (
    <Tag className={className} aria-label={text} style={{ perspective: 900 }}>
      {words.map((word, w) => {
        const startIndex = charOffset;
        charOffset += word.length + 1;
        return (
          <span key={w} aria-hidden className="inline-block whitespace-nowrap">
            {word.split("").map((ch, i) => (
              <span
                key={i}
                className="inline-block overflow-hidden align-bottom"
                style={{ paddingBottom: "0.08em", marginBottom: "-0.08em" }}
              >
                <motion.span
                  className="inline-block"
                  style={{ transformOrigin: "50% 100%", whiteSpace: "pre" }}
                  initial={{ opacity: 0, y: "88%", rotateX: 38 }}
                  animate={play ? { opacity: 1, y: "0%", rotateX: 0 } : undefined}
                  transition={{ duration: 0.95, delay: delay + (startIndex + i) * stagger, ease: [0.19, 1, 0.22, 1] }}
                >
                  {ch}
                </motion.span>
              </span>
            ))}
            {w < words.length - 1 && "\u00A0"}
          </span>
        );
      })}
    </Tag>
  );
}

export function Curtain({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={`py-2 ${className}`}
      initial={{ clipPath: "inset(-12% 0% 100% 0%)", y: 18, opacity: 0.2 }}
      whileInView={{ clipPath: "inset(-12% 0% -12% 0%)", y: 0, opacity: 1 }}
      viewport={{ once: true, margin: "-8% 0px" }}
      transition={{ duration: 0.95, delay, ease: [0.19, 1, 0.22, 1] }}
    >
      {children}
    </motion.div>
  );
}
