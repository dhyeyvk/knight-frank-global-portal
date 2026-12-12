import { convert } from "../fx";

export type AiEngine = "openai" | "gemini" | "local";
export type AiProviderPref = "auto" | "openai" | "gemini" | "local";

export interface ModelRate {
  inputUsdPer1M: number;
  cachedInputUsdPer1M?: number;
  outputUsdPer1M: number;
}

export const DEFAULT_OPENAI_MODEL = "gpt-5.4-mini";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

// Pricing checked against OpenAI & Google AI Studio official rate cards
export const MODEL_PRICING: Record<string, ModelRate> = {
  // OpenAI models
  "gpt-6.3-astra": { inputUsdPer1M: 8.0, cachedInputUsdPer1M: 0.4, outputUsdPer1M: 40.0 },
  "gpt-6.2-sol": { inputUsdPer1M: 2.0, cachedInputUsdPer1M: 0.1, outputUsdPer1M: 10.0 },
  "gpt-6.1-terra": { inputUsdPer1M: 1.0, cachedInputUsdPer1M: 0.05, outputUsdPer1M: 5.0 },
  "gpt-6-luna": { inputUsdPer1M: 0.1, cachedInputUsdPer1M: 0.01, outputUsdPer1M: 0.5 },
  "gpt-5.4-mini": { inputUsdPer1M: 0.75, cachedInputUsdPer1M: 0.075, outputUsdPer1M: 4.5 },
  "gpt-5.4-nano": { inputUsdPer1M: 0.15, cachedInputUsdPer1M: 0.015, outputUsdPer1M: 0.9 },
  "gpt-5-mini": { inputUsdPer1M: 0.25, cachedInputUsdPer1M: 0.025, outputUsdPer1M: 2.0 },
  "gpt-4.1": { inputUsdPer1M: 2.0, cachedInputUsdPer1M: 0.5, outputUsdPer1M: 8.0 },
  "gpt-4.1-mini": { inputUsdPer1M: 0.4, cachedInputUsdPer1M: 0.1, outputUsdPer1M: 1.6 },
  "gpt-4.1-nano": { inputUsdPer1M: 0.1, cachedInputUsdPer1M: 0.025, outputUsdPer1M: 0.4 },
  "gpt-4o-mini": { inputUsdPer1M: 0.15, cachedInputUsdPer1M: 0.075, outputUsdPer1M: 0.6 },
  // Gemini models
  "gemini-3.5-flash-lite": { inputUsdPer1M: 0.3, cachedInputUsdPer1M: 0.075, outputUsdPer1M: 2.5 },
  "gemini-3.1-flash-lite": { inputUsdPer1M: 0.25, cachedInputUsdPer1M: 0.06, outputUsdPer1M: 1.5 },
  "gemini-3.5-flash": { inputUsdPer1M: 0.5, cachedInputUsdPer1M: 0.125, outputUsdPer1M: 3.0 },
  "gemini-2.5-flash": { inputUsdPer1M: 0.3, cachedInputUsdPer1M: 0.075, outputUsdPer1M: 2.5 },
  "gemini-2.5-flash-lite": { inputUsdPer1M: 0.1, cachedInputUsdPer1M: 0.025, outputUsdPer1M: 0.4 },
  "gemini-2.5-pro": { inputUsdPer1M: 1.25, cachedInputUsdPer1M: 0.31, outputUsdPer1M: 10.0 },
};

export const GEMINI_PRICING = MODEL_PRICING;

export interface UsageSummary {
  model: string;
  inputTokens: number;
  cachedTokens?: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  costGbp: number;
}

export function estimateUsageCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
  totalTokens?: number,
  cachedTokens = 0,
): UsageSummary {
  const normalized = Object.keys(MODEL_PRICING).find((k) => model === k || model.startsWith(`${k}-`));
  const fallbackKey = model.startsWith("gpt") || model.startsWith("o") ? DEFAULT_OPENAI_MODEL : DEFAULT_GEMINI_MODEL;
  const rate = MODEL_PRICING[normalized ?? fallbackKey] ?? MODEL_PRICING[DEFAULT_OPENAI_MODEL];

  const safeIn = Math.max(0, Math.round(inputTokens || 0));
  const safeCached = Math.min(safeIn, Math.max(0, Math.round(cachedTokens || 0)));
  const uncachedIn = Math.max(0, safeIn - safeCached);
  const safeOut = Math.max(0, Math.round(outputTokens || 0));
  const safeTotal = Math.max(safeIn + safeOut, Math.round(totalTokens || 0));

  const cachedRate = rate.cachedInputUsdPer1M ?? rate.inputUsdPer1M * 0.25;
  const costUsd =
    (uncachedIn / 1_000_000) * rate.inputUsdPer1M +
    (safeCached / 1_000_000) * cachedRate +
    (safeOut / 1_000_000) * rate.outputUsdPer1M;
  const costGbp = convert(costUsd, "USD", "GBP");

  return {
    model,
    inputTokens: safeIn,
    cachedTokens: safeCached,
    outputTokens: safeOut,
    totalTokens: safeTotal,
    costUsd,
    costGbp,
  };
}

export function formatGbpCost(gbp: number): string {
  if (gbp <= 0) return "£0.000";
  if (gbp < 0.0005) return "£0.0001";
  return `£${gbp.toFixed(3)}`;
}

export function formatLatency(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
