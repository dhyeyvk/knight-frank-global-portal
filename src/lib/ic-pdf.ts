"use client";

import type { Property } from "./types";
import type { ChairDecision } from "@/app/api/ic/route";
import type { AiEngine } from "./ai/pricing";
import { money } from "./fx";
import { pct, years } from "./format";
import { CLIENT } from "./data/client";

const CRIMSON: [number, number, number] = [200, 16, 46];
const INK: [number, number, number] = [30, 37, 41];
const STEEL: [number, number, number] = [80, 91, 97];
const STONE: [number, number, number] = [207, 198, 181];
const PLASTER: [number, number, number] = [246, 242, 235];

export async function downloadICMemo(
  p: Property,
  data: { partner: string; risk: string; chair: ChairDecision; engine: AiEngine },
) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210,
    H = 297,
    M = 16;

  doc.setFillColor(...PLASTER);
  doc.rect(0, 0, W, H, "F");

  doc.setFillColor(...CRIMSON);
  doc.rect(M, 14, 34, 9, "F");
  doc.setFont("times", "normal");
  doc.setFontSize(11.5);
  doc.setTextColor(255, 255, 255);
  doc.text("Knight Frank", M + 17, 20.1, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...STEEL);
  doc.text(`INVESTMENT COMMITTEE MEMORANDUM  |  ${CLIENT.name.toUpperCase()}`, W - M, 19.5, { align: "right" });

  doc.setDrawColor(...STONE);
  doc.setLineWidth(0.25);
  doc.line(M, 27, W - M, 27);

  doc.setFont("times", "normal");
  doc.setFontSize(22);
  doc.setTextColor(...INK);
  doc.text(p.name, M, 39);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...STEEL);
  doc.text(`${p.city}, ${p.country}  |  ${p.sector}  |  ${p.tenure}  |  ${new Date().toISOString().slice(0, 10)}`, M, 45);

  const voteText = data.chair.vote.toUpperCase();
  doc.setDrawColor(...CRIMSON);
  doc.setLineWidth(0.5);
  doc.rect(W - M - 58, 32, 58, 14);
  doc.setFont("times", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...CRIMSON);
  doc.text(voteText, W - M - 29, 40.5, { align: "center" });

  const stripY = 51;
  doc.setDrawColor(...STONE);
  doc.setLineWidth(0.2);
  doc.line(M, stripY, W - M, stripY);
  doc.line(M, stripY + 15, W - M, stripY + 15);
  const cols: [string, string][] = [
    ["ASKING PRICE", money(p.askingPrice, p.currency)],
    ["NET INITIAL YIELD", pct(p.niy)],
    ["WAULT | OCC.", `${years(p.waultYears)} | ${p.occupancy}%`],
    ["FLOOD | HEAT 2050", `${p.climate.floodBand} | +${p.climate.heatStressDays2050}d`],
    ["CRREM PATH", p.climate.crremStrandingYear ? `Stranded ${p.climate.crremStrandingYear}` : "Aligned 2050"],
  ];
  const cw = (W - 2 * M) / cols.length;
  cols.forEach(([k, v], i) => {
    const x = M + i * cw;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(...STEEL);
    doc.text(k, x, stripY + 5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...(i === 1 ? CRIMSON : INK));
    doc.text(v, x, stripY + 11.5);
  });

  let y = 75;
  const writeSection = (label: string, text: string, maxLines = 4) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...CRIMSON);
    doc.text(label, M, y);
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    const lines = doc.splitTextToSize(text, W - 2 * M).slice(0, maxLines);
    doc.text(lines, M, y);
    y += lines.length * 4.2 + 5;
  };

  writeSection("CHAIR SYNTHESIS — INVESTMENT THESIS", data.chair.memo.thesis, 3);
  writeSection("CHAIR SYNTHESIS — KEY RISKS", data.chair.memo.risks, 3);
  writeSection("CHAIR RECOMMENDATION", data.chair.memo.recommendation, 3);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...CRIMSON);
  doc.text("BINDING CONDITIONS", M, y);
  y += 4.8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(...INK);
  data.chair.conditions.slice(0, 4).forEach((c, idx) => {
    const lines = doc.splitTextToSize(`${idx + 1}. ${c}`, W - 2 * M).slice(0, 2);
    doc.text(lines, M, y);
    y += lines.length * 4.1 + 1.5;
  });

  y = Math.max(y + 4, 178);
  doc.setDrawColor(...STONE);
  doc.line(M, y, W - M, y);
  y += 7;
  const halfW = (W - 2 * M - 10) / 2;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text("01 | THE PARTNER (BULL CASE)", M, y);
  doc.text("02 | THE RISK OFFICER (BEAR CASE)", M + halfW + 10, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(...STEEL);
  const pLines = doc.splitTextToSize(data.partner, halfW).slice(0, 18);
  const rLines = doc.splitTextToSize(data.risk, halfW).slice(0, 18);
  doc.text(pLines, M, y + 5.5);
  doc.text(rLines, M + halfW + 10, y + 5.5);

  doc.setDrawColor(...STONE);
  doc.line(M, H - 15, W - M, H - 15);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...STEEL);
  const engLabel = data.engine === "openai" ? "OPENAI LIVE" : data.engine === "gemini" ? "GEMINI FAILOVER" : "OFFLINE ENGINE";
  doc.text(`ILLUSTRATIVE SAMPLE DATA  |  ENGINE: ${engLabel}`, M, H - 10);
  doc.text("KNIGHT FRANK GLOBAL CAPITAL MARKETS  |  PAGE 1 OF 1", W - M, H - 10, { align: "right" });

  doc.save(`Knight-Frank-IC-Memo-${p.name.replace(/[^a-z0-9]+/gi, "-")}.pdf`);
}
