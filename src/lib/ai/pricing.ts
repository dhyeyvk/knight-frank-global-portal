import { convert } from "../fx";

export interface ModelRate {
  inputUsdPer1M: number;
  outputUsdPer1M: number;
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const GEMINI_PRICING: Record<string, ModelRate> = {
  "gemini-3.5-flash-lite": { inputUsdPer1M: 0.3, outputUsdPer1M: 2.5 },
  "gemini-3.1-flash-lite": { inputUsdPer1M: 0.25, outputUsdPer1M: 1.5 },
  "gemini-3.5-flash": { inputUsdPer1M: 0.5, outputUsdPer1M: 3.0 },
  "gemini-2.5-flash": { inputUsdPer1M: 0.3, outputUsdPer1M: 2.5 },
  "gemini-2.5-flash-lite": { inputUsdPer1M: 0.1, outputUsdPer1M: 0.4 },
  "gemini-2.5-pro": { inputUsdPer1M: 1.25, outputUsdPer1M: 10.0 },
};

export interface UsageSummary {
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  costGbp: number;
}

export function estimateUsageCost(model: string, inputTokens: number, outputTokens: number, totalTokens?: number): UsageSummary {
  const rate = GEMINI_PRICING[model] ?? GEMINI_PRICING[DEFAULT_GEMINI_MODEL];
  const safeIn = Math.max(0, Math.round(inputTokens || 0));
  const safeOut = Math.max(0, Math.round(outputTokens || 0));
  const safeTotal = Math.max(safeIn + safeOut, Math.round(totalTokens || 0));
  const costUsd = (safeIn / 1_000_000) * rate.inputUsdPer1M + (safeOut / 1_000_000) * rate.outputUsdPer1M;
  const costGbp = convert(costUsd, "USD", "GBP");
  return {
    model,
    inputTokens: safeIn,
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
