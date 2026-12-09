import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { DEFAULT_GEMINI_MODEL, estimateUsageCost } from "@/lib/ai/pricing";
import { verifyGrounding } from "@/lib/ai/grounding";

export const runtime = "nodejs";

const UnderwriteRequestSchema = z.object({
  fallbackHeadline: z.string().max(400).optional().default(""),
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
    const { factPack, fallbackHeadline: fallback } = parsed.data;

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

    if (!apiKey) {
      return NextResponse.json({
        engine: "local",
        commentary: fallback,
        usage: null,
      });
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const res = await Promise.race([
        ai.models.generateContent({
          model,
          contents: `Fact pack (JSON): ${JSON.stringify(factPack)}\n\nWrite ONE concise, institutional sentence (max 28 words) explaining the pricing bridge and IRR resilience for the investment committee. Use ONLY numbers that appear in the fact pack. Do not invent any figure.`,
          config: {
            systemInstruction:
              "You are a senior Knight Frank Capital Markets partner. Write one crisp, understated institutional underwriting sentence strictly grounded in the JSON fact pack. Zero hype, zero unverified numbers.",
            temperature: 0.2,
            maxOutputTokens: 120,
          },
        }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 8_500)),
      ]);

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
        commentary: check.ok ? text : fallback,
        usage,
      });
    } catch {
      return NextResponse.json({
        engine: "local",
        commentary: fallback,
        usage: null,
      });
    }
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
