const NUM_RE = /\d+(?:,\d{3})*(?:\.\d+)?/g;

const WORD_COUNTS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

const COUNT_NOUNS =
  "(?:matching\\s+|qualifying\\s+|available\\s+|freehold\\s+|leasehold\\s+|income-producing\\s+|prime\\s+|european\\s+|uk\\s+|global\\s+)?(?:assets?|properties|opportunities|matches|hotels?|offices?|buildings?|deals?|investments?|logistics|data\\s*cent(?:re|er)s?)";

const WORD_COUNT_RE = new RegExp(`\\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\\s+${COUNT_NOUNS}\\b`, "gi");
const DIGIT_COUNT_RE = new RegExp(`\\b(\\d{1,3})\\s+${COUNT_NOUNS}\\b`, "gi");

function extractNormalizedNumbers(text: string): number[] {
  const hits = text.match(NUM_RE);
  if (!hits) return [];
  return hits.map((h) => Number(h.replace(/,/g, ""))).filter((n) => Number.isFinite(n));
}

export function verifyGrounding(prose: string, factPack: unknown): { ok: boolean; ungrounded: number[]; checkedCount: number } {
  const clean = prose.trim();
  if (!clean) return { ok: false, ungrounded: [], checkedCount: 0 };

  const factStr = typeof factPack === "string" ? factPack : JSON.stringify(factPack);
  const rawFactNums = extractNormalizedNumbers(factStr);
  const allowed = new Set<number>();

  for (const n of rawFactNums) {
    allowed.add(n);
    allowed.add(Number(n.toFixed(2)));
    allowed.add(Number(n.toFixed(1)));
    allowed.add(Math.round(n));
    if (n >= 1e5) {
      const m = n / 1e6;
      allowed.add(Number(m.toFixed(2)));
      allowed.add(Number(m.toFixed(1)));
      allowed.add(Math.round(m));
      const b = n / 1e9;
      allowed.add(Number(b.toFixed(2)));
      allowed.add(Number(b.toFixed(1)));
    }
    if (n >= 1000 && n < 1e6) {
      const k = n / 1e3;
      allowed.add(Number(k.toFixed(1)));
      allowed.add(Math.round(k));
    }
  }
  for (const yr of [2025, 2026, 2027, 2028, 2029, 2030, 2035, 2040, 2050]) allowed.add(yr);

  const ungrounded: number[] = [];

  const proseNums = extractNormalizedNumbers(clean);
  for (const pn of proseNums) {
    let matched = allowed.has(pn);
    if (!matched) {
      const isSmallInteger = Number.isInteger(pn) && pn <= 20;
      if (!isSmallInteger) {
        for (const a of allowed) {
          if (Math.abs(pn - a) <= Math.max(0.06, Math.abs(a) * 0.006)) {
            matched = true;
            break;
          }
        }
      }
    }
    if (!matched) ungrounded.push(pn);
  }

  if (factPack && typeof factPack === "object" && "count" in (factPack as Record<string, unknown>)) {
    const rec = factPack as Record<string, unknown>;
    const validCounts = new Set<number>();
    if (typeof rec.count === "number") validCounts.add(rec.count);
    if (typeof rec.excludedCount === "number") validCounts.add(rec.excludedCount);

    let m: RegExpExecArray | null;
    const wRe = new RegExp(WORD_COUNT_RE.source, "gi");
    while ((m = wRe.exec(clean))) {
      const val = WORD_COUNTS[m[1].toLowerCase()];
      if (val !== undefined && !validCounts.has(val)) ungrounded.push(val);
    }

    const dRe = new RegExp(DIGIT_COUNT_RE.source, "gi");
    while ((m = dRe.exec(clean))) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && !validCounts.has(val)) ungrounded.push(val);
    }
  }

  if (factPack && typeof factPack === "object" && Array.isArray((factPack as Record<string, unknown>).results)) {
    const items = (factPack as { results: Array<{ name?: string; niy?: number }> }).results.filter(
      (r) => typeof r?.name === "string" && typeof r?.niy === "number",
    );
    if (items.length > 0) {
      const sentences = clean.split(/(?<=[.!?])\s+/);
      for (const sent of sentences) {
        const low = sent.toLowerCase();
        const mentioned = items.filter((r) => {
          const full = r.name!.toLowerCase();
          const firstTok = full.split(/\s+/).find((t) => t.length >= 5);
          return low.includes(full) || (firstTok ? new RegExp(`\\b${firstTok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(low) : false);
        });
        if (mentioned.length === 1) {
          const target = mentioned[0];
          const pctMatches = [...sent.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((x) => Number(x[1]));
          for (const pctVal of pctMatches) {
            if (pctVal >= 2 && pctVal <= 15 && Math.abs(pctVal - target.niy!) > 0.06) {
              const nearAvgOrTarget = new RegExp(`\\b(average|avg|target|above|below|over|under|between|exit|hurdle)\\b[^.]{0,24}${pctVal}`).test(low);
              if (!nearAvgOrTarget) ungrounded.push(pctVal);
            }
          }
        }
      }
    }
  }

  return { ok: ungrounded.length === 0, ungrounded, checkedCount: proseNums.length };
}
