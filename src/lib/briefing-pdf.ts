import { jsPDF } from "jspdf";
import type { Property } from "./types";
import { CLIENT } from "./data/client";
import { CLASS_SHORT, REGION_LABEL } from "./data/taxonomy";
import { convert, FX_NOTE, money, type ReportingCurrency } from "./fx";
import { pct } from "./format";

export const DATA_AS_AT = "Data as at 10 Dec 2026";

export function downloadShortlistBriefing(items: Property[], reporting: ReportingCurrency) {
  if (!items.length) return;
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const W = 210;
  const M = 18;
  const cur = reporting === "native" ? "GBP" : reporting;

  doc.setFillColor(246, 242, 235);
  doc.rect(0, 0, W, 297, "F");

  doc.setFillColor(200, 16, 46);
  doc.rect(0, 0, W, 2.2, "F");

  doc.setTextColor(200, 16, 46);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("KNIGHT FRANK  |  GLOBAL CAPITAL MARKETS", M, 14);
  doc.setTextColor(110, 104, 92);
  doc.setFont("helvetica", "normal");
  doc.text(`CIO BRIEFING PACK  |  ${DATA_AS_AT.toUpperCase()}`, W - M, 14, { align: "right" });

  doc.setTextColor(30, 37, 41);
  doc.setFont("times", "normal");
  doc.setFontSize(22);
  doc.text(`Shortlist Briefing — ${CLIENT.name}`, M, 27);

  const totalVal = items.reduce((s, p) => s + convert(p.askingPrice, p.currency, cur), 0);
  const totalInc = items.reduce((s, p) => s + convert(p.netIncome, p.currency, cur), 0);
  const weightedNiy = totalVal > 0 ? (totalInc / totalVal) * 100 : 0;
  const avgWault = items.reduce((s, p) => s + p.waultYears, 0) / items.length;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(80, 91, 97);
  doc.text(
    `Prepared for Chief Investment Officer review across ${items.length} shortlisted institutional ${items.length === 1 ? "asset" : "assets"}.`,
    M,
    33.5,
  );

  doc.setDrawColor(207, 198, 181);
  doc.setLineWidth(0.35);
  doc.line(M, 38, W - M, 38);

  const kpis: Array<[string, string]> = [
    ["SHORTLISTED ASSETS", String(items.length)],
    [`COMBINED VALUE (${cur})`, money(totalVal, cur)],
    ["WEIGHTED NIY", pct(weightedNiy)],
    ["AVG WAULT", `${avgWault.toFixed(1)} yrs`],
  ];
  const colW = (W - 2 * M) / 4;
  kpis.forEach(([k, v], i) => {
    const x = M + i * colW;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(110, 104, 92);
    doc.text(k, x, 45);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13.5);
    doc.setTextColor(i === 2 ? 200 : 30, i === 2 ? 16 : 37, i === 2 ? 46 : 41);
    doc.text(v, x, 52);
  });
  doc.line(M, 57, W - M, 57);

  let y = 65;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(110, 104, 92);
  doc.text("ASSET", M, y);
  doc.text("MARKET", M + 60, y);
  doc.text("SECTOR", M + 96, y);
  doc.text("TENURE", M + 125, y);
  doc.text("NIY", M + 150, y, { align: "right" });
  doc.text("ASKING", W - M, y, { align: "right" });
  y += 3;
  doc.line(M, y, W - M, y);
  y += 6;

  items.slice(0, 12).forEach((p) => {
    if (y > 258) return;
    doc.setFont("times", "normal");
    doc.setFontSize(11);
    doc.setTextColor(30, 37, 41);
    doc.text(p.name.slice(0, 32), M, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(80, 91, 97);
    doc.text(`${p.city}, ${REGION_LABEL[p.region]}`.slice(0, 22), M + 60, y);
    doc.text(CLASS_SHORT[p.assetClass].slice(0, 18), M + 96, y);
    doc.text(p.tenure, M + 125, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(200, 16, 46);
    doc.text(pct(p.niy), M + 150, y, { align: "right" });
    doc.setTextColor(30, 37, 41);
    doc.text(money(p.askingPrice, p.currency), W - M, y, { align: "right" });

    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(110, 104, 92);
    const note = doc.splitTextToSize(`${p.description} | WAULT ${p.waultYears.toFixed(1)} yrs | ${p.esg.rating} | Flood: ${p.climate.floodBand}`, W - 2 * M);
    doc.text(note[0] ?? "", M, y);
    y += 4;
    doc.setDrawColor(226, 219, 206);
    doc.line(M, y, W - M, y);
    y += 5.5;
  });

  doc.setDrawColor(207, 198, 181);
  doc.line(M, 278, W - M, 278);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(110, 104, 92);
  doc.text(`Knight Frank LLP | Est. 1896, London | ${DATA_AS_AT} | ${FX_NOTE}`, M, 284);
  doc.text("Illustrative sample data — confidential for Meridian Sovereign Partners CIO review.", M, 289);

  doc.save("KF-Shortlist-CIO-Briefing.pdf");
}
