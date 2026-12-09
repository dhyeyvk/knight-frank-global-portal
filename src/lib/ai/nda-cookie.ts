import crypto from "crypto";

const COOKIE_NAME = "kf_nda_signed";
const SECRET =
  process.env.NDA_COOKIE_SECRET?.trim() ||
  process.env.GEMINI_API_KEY?.trim() ||
  "kf-portal-session-nda-key-2026";

function sign(payload: string): string {
  return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export function readSignedNdasFromRequest(req: Request): Set<string> {
  const cookieHeader = req.headers.get("cookie") ?? "";
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE_NAME}=`));
  if (!match) return new Set();

  const raw = decodeURIComponent(match.slice(COOKIE_NAME.length + 1));
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return new Set();

  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = sign(payload);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    // constant-time check to avoid timing leaks on cookie sig
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return new Set();
    const list = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!Array.isArray(list)) return new Set();
    return new Set(list.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, 100));
  } catch {
    return new Set();
  }
}

export function buildSignedNdaCookie(ids: Set<string>): string {
  const arr = [...ids].slice(0, 100);
  const payload = Buffer.from(JSON.stringify(arr), "utf8").toString("base64url");
  const sig = sign(payload);
  const value = encodeURIComponent(`${payload}.${sig}`);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`;
}
