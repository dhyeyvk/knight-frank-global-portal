import { NextResponse } from "next/server";
import { z } from "zod";
import { buildSignedNdaCookie, readSignedNdasFromRequest } from "@/lib/ai/nda-cookie";

export const runtime = "nodejs";

const NdaBodySchema = z.object({
  propertyId: z.string().min(1).max(80),
});

export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = NdaBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "propertyId required" }, { status: 400 });
  }
  const existing = readSignedNdasFromRequest(req);
  existing.add(parsed.data.propertyId);
  const res = NextResponse.json({ ok: true, signedCount: existing.size });
  res.headers.set("Set-Cookie", buildSignedNdaCookie(existing));
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.headers.set("Set-Cookie", `kf_nda_signed=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  return res;
}
