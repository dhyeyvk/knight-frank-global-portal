import { NextResponse } from "next/server";
import { z } from "zod";
import { estimateUsageCost, type AiProviderPref } from "@/lib/ai/pricing";
import { verifyGrounding } from "@/lib/ai/grounding";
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

export const runtime = "nodejs";

const UnderwriteRequestSchema = z.object({
  fallbackHeadline: z.string().max(400).optional().default(""),
  provider: z.enum(["auto", "openai", "gemini", "local"]).optional(),
  factPack: z
    .record(z.string(), z.unknown())
    .refine((obj) => Object.keys(obj).length > 0 && JSON.stringify(obj).length <= 8000, "Invalid factPack"),
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = UnderwriteRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Valid factPack required" }, { status: 400 });
    }
    const { factPack, fallbackHeadline: fallback, provider } = parsed.data;
    const providerOrder = resolveProviderOrder((provider ?? null) as AiProviderPref | null);

    if (providerOrder.length === 0) {
      return NextResponse.json({ engine: "local", commentary: fallback, usage: null });
    }

    const prompt = `Fact pack (JSON): ${JSON.stringify(factPack)}\n\nWrite ONE concise, institutional sentence (max 28 words) explaining the pricing bridge and IRR resilience for the investment committee. Use ONLY numbers that appear in the fact pack. Do not invent any figure.`;
    const sys =
      "You are a senior Knight Frank Capital Markets partner. Write one crisp, understated institutional underwriting sentence strictly grounded in the JSON fact pack. Zero hype, zero unverified numbers.";

    for (const prov of providerOrder) {
      if (prov === "openai") {
        const client = getOpenAIClient();
        if (!client) continue;
        for (const model of getOpenAIModelCandidates()) {
          try {
            const res = await withTimeout(
              client.responses.create({
                model,
                instructions: sys,
                input: prompt,
                temperature: 0.2,
                max_output_tokens: 120,
              }),
              8_500,
              req.signal,
            );
            const text = (res.output_text ?? "").trim();
            const check = verifyGrounding(text, factPack);
            const usage = res.usage
              ? estimateUsageCost(
                  model,
                  res.usage.input_tokens ?? 0,
                  res.usage.output_tokens ?? 0,
                  res.usage.total_tokens ?? 0,
                  res.usage.input_tokens_details?.cached_tokens ?? 0,
                )
              : null;
            return NextResponse.json({
              engine: check.ok ? "openai" : "local",
              model,
              commentary: check.ok && text ? text : fallback,
              usage,
            });
          } catch (err) {
            if (isModelNotFoundError(err) || isRetryableProviderError(err)) continue;
            break;
          }
        }
      } else if (prov === "gemini") {
        const ai = getGeminiClient();
        if (!ai) continue;
        for (const model of getGeminiModelCandidates()) {
          try {
            const res = await withTimeout(
              ai.models.generateContent({
                model,
                contents: prompt,
                config: { systemInstruction: sys, temperature: 0.2, maxOutputTokens: 120 },
              }),
              8_500,
              req.signal,
            );
            const text = (res.text ?? "").trim();
            const check = verifyGrounding(text, factPack);
            const usage = res.usageMetadata
              ? estimateUsageCost(
                  model,
                  res.usageMetadata.promptTokenCount ?? 0,
                  (res.usageMetadata.candidatesTokenCount ?? 0) + (res.usageMetadata.thoughtsTokenCount ?? 0),
                  res.usageMetadata.totalTokenCount ?? 0,
                )
              : null;
            return NextResponse.json({
              engine: check.ok ? "gemini" : "local",
              model,
              commentary: check.ok && text ? text : fallback,
              usage,
            });
          } catch (err) {
            if (isModelNotFoundError(err) || isRetryableProviderError(err)) continue;
            break;
          }
        }
      }
    }

    return NextResponse.json({ engine: "local", commentary: fallback, usage: null });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
