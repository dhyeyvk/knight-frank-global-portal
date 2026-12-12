import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import { DEFAULT_GEMINI_MODEL, DEFAULT_OPENAI_MODEL, type AiProviderPref } from "./pricing";

let cachedOpenAI: { key: string; client: OpenAI } | null = null;
let cachedGemini: { key: string; client: GoogleGenAI } | null = null;

export function getOpenAIKey(): string | null {
  const k = process.env.OPENAI_API_KEY?.trim();
  return k && k.length > 8 ? k : null;
}

export function getGeminiKey(): string | null {
  const k = process.env.GEMINI_API_KEY?.trim();
  return k && k.length > 8 ? k : null;
}

export function getOpenAIClient(): OpenAI | null {
  const key = getOpenAIKey();
  if (!key) return null;
  if (!cachedOpenAI || cachedOpenAI.key !== key) {
    cachedOpenAI = { key, client: new OpenAI({ apiKey: key }) };
  }
  return cachedOpenAI.client;
}

export function getGeminiClient(): GoogleGenAI | null {
  const key = getGeminiKey();
  if (!key) return null;
  if (!cachedGemini || cachedGemini.key !== key) {
    cachedGemini = { key, client: new GoogleGenAI({ apiKey: key }) };
  }
  return cachedGemini.client;
}

export function getOpenAIModelCandidates(): string[] {
  const primary = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
  const ordered = [primary, "gpt-5.4-mini", "gpt-4.1-mini", "gpt-6-luna", "gpt-4o-mini"];
  return [...new Set(ordered.filter(Boolean))];
}

export function getGeminiModelCandidates(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const fallback = primary === "gemini-3.1-flash-lite" ? "gemini-3.5-flash-lite" : "gemini-3.1-flash-lite";
  return [...new Set([primary, fallback])];
}

// auto tries OpenAI first, then fails over to Gemini
export function resolveProviderOrder(requestedPref?: AiProviderPref | null): Array<"openai" | "gemini"> {
  const envPref = (process.env.AI_PROVIDER?.trim().toLowerCase() || "auto") as AiProviderPref;
  const pref: AiProviderPref =
    requestedPref && ["auto", "openai", "gemini", "local"].includes(requestedPref)
      ? requestedPref
      : ["auto", "openai", "gemini", "local"].includes(envPref)
        ? envPref
        : "auto";

  if (pref === "local") return [];

  const hasOpenAI = !!getOpenAIKey();
  const hasGemini = !!getGeminiKey();
  const order: Array<"openai" | "gemini"> = [];

  if (pref === "gemini") {
    if (hasGemini) order.push("gemini");
    return order;
  }

  if (hasOpenAI) order.push("openai");
  if (hasGemini) order.push("gemini");
  return order;
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      fn();
    };
    const onAbort = () => done(() => reject(new Error("aborted")));
    const timer = setTimeout(() => done(() => reject(new Error("timeout"))), timeoutMs);
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (v) => done(() => resolve(v)),
      (e) => done(() => reject(e)),
    );
  });
}

export function isModelNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("404") || /model.*not.*found|does not exist|not_found/i.test(msg);
}

export function isRetryableProviderError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|503|502|500|rate.?limit|overloaded|unavailable|resource_exhausted/i.test(msg);
}
