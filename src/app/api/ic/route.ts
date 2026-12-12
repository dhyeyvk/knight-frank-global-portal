import { Type } from "@google/genai";
import { z } from "zod";
import { SEED_PROPERTIES } from "@/lib/data/properties";
import { CLIENT } from "@/lib/data/client";
import { convert, money } from "@/lib/fx";
import { pct, years } from "@/lib/format";
import { mandateScore } from "@/lib/recommend";
import { evaluateReverseUnderwriting } from "@/lib/underwrite";
import { estimateUsageCost, type AiProviderPref } from "@/lib/ai/pricing";
import { verifyGrounding } from "@/lib/ai/grounding";
import { readSignedNdasFromRequest } from "@/lib/ai/nda-cookie";
import {
  getGeminiClient,
  getGeminiModelCandidates,
  getOpenAIClient,
  getOpenAIModelCandidates,
  isModelNotFoundError,
  isRetryableProviderError,
  resolveProviderOrder,
  withTimeout,
} from "@/lib/ai/provider";
import type { Property } from "@/lib/types";

export const runtime = "nodejs";

const IcRequestSchema = z.object({
  propertyId: z.string().min(1).max(80).optional(),
  property: z.record(z.string(), z.unknown()).optional(),
  ndaSigned: z.boolean().optional(),
  provider: z.enum(["auto", "openai", "gemini", "local"]).optional(),
});

const ChairSchema = z.object({
  vote: z.enum(["Approve", "Approve with conditions", "Decline"]),
  conditions: z.array(z.string().min(3).max(160)).max(4),
  memo: z.object({
    thesis: z.string().min(10).max(480),
    risks: z.string().min(10).max(480),
    recommendation: z.string().min(10).max(480),
  }),
});

export type ChairDecision = z.infer<typeof ChairSchema>;

function buildFactPack(p: Property, ndaSigned: boolean) {
  const m = CLIENT.mandate;
  const gbpPrice = convert(p.askingPrice, p.currency, "GBP");
  const uw = evaluateReverseUnderwriting(p);
  const fitScore = mandateScore(p);
  const yieldDeltaBps = Math.round((p.niy - m.targetNiy) * 100);

  const pack: Record<string, unknown> = {
    assetName: p.name,
    city: p.city,
    country: p.country,
    region: p.region,
    sector: p.sector,
    tenure: p.tenure,
    currency: p.currency,
    askingPrice: p.askingPrice,
    askingFormatted: money(p.askingPrice, p.currency),
    askingGBP: Math.round(gbpPrice),
    askingGBPFormatted: money(gbpPrice, "GBP"),
    niyPct: p.niy,
    targetNiyPct: m.targetNiy,
    yieldDeltaBps,
    netIncome: p.netIncome,
    netIncomeFormatted: money(p.netIncome, p.currency),
    areaSqm: p.areaSqm,
    waultYears: p.waultYears,
    occupancyPct: p.occupancy,
    incomeProducing: p.incomeProducing,
    esgRating: p.esg.rating,
    epc: p.esg.epc,
    climate: p.climate,
    mandateFitScore: fitScore,
    lotRangeGBP: `${money(m.lotMinGBP, "GBP")} to ${money(m.lotMaxGBP, "GBP")}`,
    indicativePriceFormatted: money(uw.indicativePrice, p.currency),
    indicativeIrrPct: uw.irrAtIndicative,
    ndaSigned,
  };

  if (ndaSigned) {
    const revPct = Math.round(((p.confidential.erv - p.confidential.passingRent) / Math.max(1, p.confidential.passingRent)) * 100);
    pack.confidential = {
      passingRentFormatted: money(p.confidential.passingRent, p.currency),
      ervFormatted: money(p.confidential.erv, p.currency),
      reversionPct: revPct,
      covenant: p.confidential.covenant,
      occupiersCount: p.confidential.rentRoll.length,
    };
  }
  return { pack, uw, fitScore, gbpPrice };
}

function deterministicDebate(p: Property, ndaSigned: boolean) {
  const { pack, uw, gbpPrice } = buildFactPack(p, ndaSigned);
  const m = CLIENT.mandate;
  const revClause = ndaSigned
    ? ` Verified data-room schedules confirm ${Math.round(((p.confidential.erv - p.confidential.passingRent) / Math.max(1, p.confidential.passingRent)) * 100)}% reversion to ERV.`
    : " Full tenant covenants and ERV reversion schedules await NDA execution.";

  const partner = `${p.name} in ${p.city} offers ${pct(p.niy)} NIY at ${money(p.askingPrice, p.currency)} (${p.tenure.toLowerCase()}, ${years(p.waultYears)} WAULT, ${p.occupancy}% occupied). ${p.esg.rating} (EPC ${p.esg.epc}) anchors institutional liquidity in ${p.sector.toLowerCase()}, generating ${money(p.netIncome, p.currency)} annual net income.${revClause} For ${CLIENT.short}, the asset provides durable real-asset exposure in ${p.country} with immediate income visibility.`;

  const climateWarn = p.climate.crremStrandingYear
    ? `CRREM stranding is projected in ${p.climate.crremStrandingYear}, requiring capex along ${p.climate.epcPath}.`
    : `the building is CRREM-aligned to 2050, though projected heat stress reaches +${p.climate.heatStressDays2050} days by 2050.`;
  const priceRisk =
    p.niy < m.targetNiy
      ? `At ${pct(p.niy)} NIY, pricing sits ${(m.targetNiy - p.niy).toFixed(2)}% below Meridian's ${pct(m.targetNiy)} hurdle.`
      : gbpPrice > m.lotMaxGBP
        ? `At ${money(gbpPrice, "GBP")}, equity exposure exceeds Meridian's ${money(m.lotMaxGBP, "GBP")} single-asset ceiling.`
        : `Currency exposure in ${p.currency} requires hedging against Meridian's GBP reporting base.`;
  const risk = `Primary underwriting discipline centres on pricing and physical resilience. ${priceRisk} Flood exposure is rated ${p.climate.floodBand} (physical risk score ${p.climate.physicalRiskScore}/100) and ${climateWarn} ${p.waultYears < 6 ? `A ${years(p.waultYears)} WAULT introduces near-term re-letting risk.` : `Income duration (${years(p.waultYears)}) still requires close covenant verification upon NDA.`}`;

  let vote: ChairDecision["vote"] = "Approve";
  if (p.niy < m.targetNiy - 0.65 || (p.climate.floodBand === "High" && p.niy < m.targetNiy)) {
    vote = "Decline";
  } else if (uw.offMandate || p.climate.crremStrandingYear !== null || !ndaSigned || p.tenure === "Leasehold") {
    vote = "Approve with conditions";
  }

  const conditions: string[] = [];
  if (!ndaSigned) conditions.push("Execute NDA and verify full tenant rent roll, passing rent, and covenant pack.");
  if (uw.offMandate) conditions.push(`Re-price indicative bid toward ${money(uw.indicativePrice, p.currency)} to clear ${pct(m.targetNiy)} target NIY (${pct(uw.irrAtIndicative)} unlevered IRR).`);
  if (p.climate.crremStrandingYear) conditions.push(`Price decarbonisation capex to resolve ${p.climate.crremStrandingYear} CRREM stranding (${p.climate.epcPath}).`);
  if (p.climate.floodBand === "High") conditions.push("Obtain independent flood-resilience engineering sign-off and insurance quote.");
  if (!conditions.length) conditions.push("Complete standard technical, legal, and environmental due diligence within 21 days.");

  const chair: ChairDecision = {
    vote,
    conditions: conditions.slice(0, 4),
    memo: {
      thesis: `${p.name} (${p.city}) delivers ${pct(p.niy)} NIY on ${money(p.askingPrice, p.currency)} with ${years(p.waultYears)} WAULT and ${p.esg.rating} credentials.`,
      risks: `${priceRisk} Flood band is ${p.climate.floodBand} with +${p.climate.heatStressDays2050} projected heat days by 2050${p.climate.crremStrandingYear ? ` and ${p.climate.crremStrandingYear} CRREM stranding` : ""}.`,
      recommendation:
        vote === "Approve"
          ? `Proceed to heads of terms at ${money(p.askingPrice, p.currency)} subject to confirmatory due diligence.`
          : vote === "Approve with conditions"
            ? `Advance selectively subject to ${conditions.length} binding underwriting conditions, targeting ${money(uw.offMandate ? uw.indicativePrice : p.askingPrice, p.currency)}.`
            : `Decline at current ${money(p.askingPrice, p.currency)} guide; re-engage only if vendor revises toward ${money(uw.indicativePrice, p.currency)}.`,
    },
  };

  return { pack, partner, risk, chair };
}

export async function POST(req: Request) {
  const encoder = new TextEncoder();
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400 });
  }
  const parsed = IcRequestSchema.safeParse(raw);
  if (!parsed.success || (!parsed.data.propertyId && !parsed.data.property)) {
    return new Response(JSON.stringify({ error: "Valid propertyId required" }), { status: 400 });
  }

  const seeded = parsed.data.propertyId ? SEED_PROPERTIES.find((p) => p.id === parsed.data.propertyId) : undefined;
  const prop: Property | undefined = seeded ?? (parsed.data.property as Property | undefined);
  if (!prop) return new Response(JSON.stringify({ error: "Property not found" }), { status: 404 });

  const serverSigned = readSignedNdasFromRequest(req);
  const ndaSigned = !prop.restricted || serverSigned.has(prop.id);
  const det = deterministicDebate(prop, ndaSigned);
  const providerOrder = resolveProviderOrder((parsed.data.provider ?? null) as AiProviderPref | null);

  const PARTNER_SYS =
    "You are The Partner at Knight Frank Global Capital Markets presenting the institutional bull case to an Investment Committee. Maximum 110 words. Crisp prose only (no bullet points). Use ONLY numbers from the JSON fact pack. Never invent a figure.";
  const RISK_SYS =
    "You are The Risk Officer for an institutional sovereign investor presenting the bear case to an Investment Committee (WAULT, yield vs target, FX, flood, heat stress, CRREM stranding). Maximum 110 words. Crisp prose only (no bullets). Use ONLY numbers from the JSON fact pack.";
  const CHAIR_SYS =
    "You are Meridian Sovereign Partners' Investment Committee Chair. Weigh both voices and issue a disciplined institutional vote with concrete conditions and concise memo.";
  const factJson = JSON.stringify(det.pack);

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (obj: Record<string, unknown>) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

      const streamFallback = async () => {
        emit({ type: "meta", engine: "local", model: "deterministic-ic" });
        for (const [voice, text] of [
          ["partner", det.partner],
          ["risk", det.risk],
        ] as const) {
          emit({ type: "voice-start", voice });
          const words = text.split(" ");
          for (let i = 0; i < words.length; i += 4) {
            emit({ type: "delta", voice, text: (i > 0 ? " " : "") + words.slice(i, i + 4).join(" ") });
            await sleep(16);
          }
          emit({ type: "voice-done", voice, text });
        }
        emit({ type: "voice-start", voice: "chair" });
        await sleep(50);
        emit({ type: "chair", decision: det.chair });
        emit({ type: "done", engine: "local", model: "deterministic-ic", usage: null });
      };

      const runOpenAI = async (): Promise<boolean> => {
        const client = getOpenAIClient();
        if (!client) return false;
        for (const model of getOpenAIModelCandidates()) {
          try {
            let totalIn = 0;
            let totalCached = 0;
            let totalOut = 0;
            let totalTok = 0;

            const runVoice = async (voice: "partner" | "risk", instructions: string, input: string, fallbackText: string) => {
              emit({ type: "voice-start", voice });
              const s = await withTimeout(
                client.responses.create({
                  model,
                  instructions,
                  input,
                  temperature: 0.25,
                  max_output_tokens: 220,
                  stream: true,
                }),
                12_000,
                req.signal,
              );
              let full = "";
              for await (const ev of s) {
                if (ev.type === "response.output_text.delta" && ev.delta) {
                  full += ev.delta;
                  emit({ type: "delta", voice, text: ev.delta });
                } else if (ev.type === "response.completed" && ev.response?.usage) {
                  totalIn += ev.response.usage.input_tokens ?? 0;
                  totalCached += ev.response.usage.input_tokens_details?.cached_tokens ?? 0;
                  totalOut += ev.response.usage.output_tokens ?? 0;
                  totalTok += ev.response.usage.total_tokens ?? 0;
                }
              }
              const check = verifyGrounding(full, det.pack);
              const safe = check.ok && full.trim() ? full.trim() : fallbackText;
              emit({ type: "voice-done", voice, text: safe, grounded: check.ok });
              return safe;
            };

            emit({ type: "meta", engine: "openai", model });
            const partnerText = await runVoice("partner", PARTNER_SYS, `Fact pack:\n${factJson}\n\nPresent the bull case for Meridian Sovereign Partners.`, det.partner);
            const riskText = await runVoice("risk", RISK_SYS, `Fact pack:\n${factJson}\n\nPartner's bull case:\n${partnerText}\n\nPresent the bear case and underwriting risks.`, det.risk);

            emit({ type: "voice-start", voice: "chair" });
            const chairRes = await withTimeout(
              client.responses.create({
                model,
                instructions: CHAIR_SYS,
                input: `Fact pack:\n${factJson}\n\nPartner (Bull):\n${partnerText}\n\nRisk Officer (Bear):\n${riskText}\n\nDeliver Meridian's Chair decision as strict JSON. Use ONLY numbers from the fact pack.`,
                temperature: 0.15,
                max_output_tokens: 420,
                text: {
                  format: {
                    type: "json_schema",
                    name: "ic_chair_decision",
                    strict: true,
                    schema: {
                      type: "object",
                      properties: {
                        vote: { type: "string", enum: ["Approve", "Approve with conditions", "Decline"] },
                        conditions: { type: "array", items: { type: "string" } },
                        memo: {
                          type: "object",
                          properties: {
                            thesis: { type: "string" },
                            risks: { type: "string" },
                            recommendation: { type: "string" },
                          },
                          required: ["thesis", "risks", "recommendation"],
                          additionalProperties: false,
                        },
                      },
                      required: ["vote", "conditions", "memo"],
                      additionalProperties: false,
                    },
                  },
                },
              }),
              12_000,
              req.signal,
            );

            if (chairRes.usage) {
              totalIn += chairRes.usage.input_tokens ?? 0;
              totalCached += chairRes.usage.input_tokens_details?.cached_tokens ?? 0;
              totalOut += chairRes.usage.output_tokens ?? 0;
              totalTok += chairRes.usage.total_tokens ?? 0;
            }

            let decision: ChairDecision = det.chair;
            try {
              const pDecision = ChairSchema.parse(JSON.parse(chairRes.output_text ?? "{}"));
              const combined = `${pDecision.memo.thesis} ${pDecision.memo.risks} ${pDecision.memo.recommendation} ${pDecision.conditions.join(" ")}`;
              if (verifyGrounding(combined, det.pack).ok) decision = pDecision;
            } catch {
              decision = det.chair;
            }

            const usage = estimateUsageCost(model, totalIn, totalOut, totalTok, totalCached);
            emit({ type: "chair", decision });
            emit({ type: "done", engine: "openai", model, usage });
            return true;
          } catch (err) {
            if (isModelNotFoundError(err) || isRetryableProviderError(err)) continue;
            return false;
          }
        }
        return false;
      };

      const runGemini = async (): Promise<boolean> => {
        const ai = getGeminiClient();
        if (!ai) return false;
        for (const model of getGeminiModelCandidates()) {
          try {
            emit({ type: "meta", engine: "gemini", model });
            let totalIn = 0;
            let totalOut = 0;
            let totalTok = 0;

            const runVoice = async (voice: "partner" | "risk", systemInstruction: string, prompt: string, fallbackText: string) => {
              emit({ type: "voice-start", voice });
              const res = await withTimeout(
                ai.models.generateContentStream({
                  model,
                  contents: prompt,
                  config: { systemInstruction, temperature: 0.25, maxOutputTokens: 220 },
                }),
                12_000,
                req.signal,
              );
              let full = "";
              let vIn = 0;
              let vOut = 0;
              let vTot = 0;
              for await (const chunk of res) {
                const t = chunk.text ?? "";
                if (t) {
                  full += t;
                  emit({ type: "delta", voice, text: t });
                }
                if (chunk.usageMetadata) {
                  vIn = chunk.usageMetadata.promptTokenCount ?? vIn;
                  vOut = ((chunk.usageMetadata.candidatesTokenCount ?? 0) + (chunk.usageMetadata.thoughtsTokenCount ?? 0)) || vOut;
                  vTot = chunk.usageMetadata.totalTokenCount ?? vIn + vOut;
                }
              }
              totalIn += vIn;
              totalOut += vOut;
              totalTok += vTot;
              const check = verifyGrounding(full, det.pack);
              const safe = check.ok && full.trim() ? full.trim() : fallbackText;
              emit({ type: "voice-done", voice, text: safe, grounded: check.ok });
              return safe;
            };

            const partnerText = await runVoice("partner", PARTNER_SYS, `Fact pack:\n${factJson}\n\nPresent the bull case for Meridian Sovereign Partners.`, det.partner);
            const riskText = await runVoice("risk", RISK_SYS, `Fact pack:\n${factJson}\n\nPartner's bull case:\n${partnerText}\n\nPresent the bear case and underwriting risks.`, det.risk);

            emit({ type: "voice-start", voice: "chair" });
            const chairRes = await withTimeout(
              ai.models.generateContent({
                model,
                contents: `Fact pack:\n${factJson}\n\nPartner (Bull):\n${partnerText}\n\nRisk Officer (Bear):\n${riskText}\n\nDeliver Meridian's Chair decision as strict JSON. Use ONLY numbers from the fact pack.`,
                config: {
                  systemInstruction: CHAIR_SYS,
                  responseMimeType: "application/json",
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      vote: { type: Type.STRING, enum: ["Approve", "Approve with conditions", "Decline"] },
                      conditions: { type: Type.ARRAY, items: { type: Type.STRING } },
                      memo: {
                        type: Type.OBJECT,
                        properties: {
                          thesis: { type: Type.STRING },
                          risks: { type: Type.STRING },
                          recommendation: { type: Type.STRING },
                        },
                        required: ["thesis", "risks", "recommendation"],
                      },
                    },
                    required: ["vote", "conditions", "memo"],
                  },
                  temperature: 0.15,
                  maxOutputTokens: 420,
                },
              }),
              12_000,
              req.signal,
            );

            if (chairRes.usageMetadata) {
              totalIn += chairRes.usageMetadata.promptTokenCount ?? 0;
              totalOut += (chairRes.usageMetadata.candidatesTokenCount ?? 0) + (chairRes.usageMetadata.thoughtsTokenCount ?? 0);
              totalTok += chairRes.usageMetadata.totalTokenCount ?? 0;
            }

            let decision: ChairDecision = det.chair;
            try {
              const pDecision = ChairSchema.parse(JSON.parse(chairRes.text ?? "{}"));
              const combined = `${pDecision.memo.thesis} ${pDecision.memo.risks} ${pDecision.memo.recommendation} ${pDecision.conditions.join(" ")}`;
              if (verifyGrounding(combined, det.pack).ok) decision = pDecision;
            } catch {
              decision = det.chair;
            }

            const usage = estimateUsageCost(model, totalIn, totalOut, totalTok);
            emit({ type: "chair", decision });
            emit({ type: "done", engine: "gemini", model, usage });
            return true;
          } catch (err) {
            if (isModelNotFoundError(err) || isRetryableProviderError(err)) continue;
            return false;
          }
        }
        return false;
      };

      try {
        for (const prov of providerOrder) {
          const ok = prov === "openai" ? await runOpenAI() : await runGemini();
          if (ok) {
            controller.close();
            return;
          }
        }
      } catch {
        // fall back cleanly
      }
      await streamFallback();
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
