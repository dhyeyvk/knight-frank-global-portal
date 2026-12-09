"use client";

import type { Property } from "./types";
import { money } from "./fx";
import { area, coords, pct, years } from "./format";
import { CLASS_LABEL, REGION_LABEL, partnerById } from "./data/taxonomy";
import { CLIENT } from "./data/client";

async function toDataUrl(src: string, maxW = 1600): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(1, maxW / img.naturalWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.84), w: c.width, h: c.height };
  } catch {
    return null;
  }
}

const CRIMSON: [number, number, number] = [200, 16, 46];
const INK: [number, number, number] = [30, 37, 41];
const STEEL: [number, number, number] = [86, 97, 104];
const STONE: [number, number, number] = [207, 198, 181];
const PLASTER: [number, number, number] = [246, 242, 235];

export async function downloadIM(p: Property, opts: { ndaSigned: boolean }) {
  if (p.imFileDataUrl) {
    const a = document.createElement("a");
    a.href = p.imFileDataUrl;
    a.download = p.imFileName || `Knight-Frank-IM-${p.name.replace(/[^a-z0-9]+/gi, "-")}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210,
    H = 297,
    M = 18;
  const partner = partnerById(p.partnerId);

  const footer = (n: number) => {
    doc.setDrawColor(...STONE);
    doc.setLineWidth(0.2);
    doc.line(M, H - 16, W - M, H - 16);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...STEEL);
    doc.text(`KNIGHT FRANK  |  INVESTMENT MEMORANDUM  |  ${p.name.toUpperCase()}`, M, H - 11);
    doc.text(`CONFIDENTIAL  |  ${n}`, W - M, H - 11, { align: "right" });
  };
  const logo = (x: number, y: number) => {
    doc.setFillColor(...CRIMSON);
    doc.rect(x, y, 38, 11, "F");
    doc.setFont("times", "normal");
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text("Knight Frank", x + 19, y + 7.3, { align: "center" });
  };

  doc.setFillColor(...PLASTER);
  doc.rect(0, 0, W, H, "F");
  const hero = await toDataUrl(p.image);
  if (hero) {
    const ih = 178;
    const ratio = hero.w / hero.h;
    const iw = ih * ratio;
    doc.addImage(hero.data, "JPEG", Math.min(0, (W - iw) / 2), 0, Math.max(W, iw), ih);
  }
  logo(M, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...STEEL);
  doc.text("STRICTLY PRIVATE & CONFIDENTIAL", M, 192);
  doc.text(`PREPARED FOR ${CLIENT.name.toUpperCase()}`, W - M, 192, { align: "right" });
  doc.setFont("times", "normal");
  doc.setTextColor(...INK);
  doc.setFontSize(30);
  doc.text(doc.splitTextToSize(p.name, W - 2 * M), M, 210);
  doc.setFontSize(12);
  doc.setTextColor(...STEEL);
  doc.text(`${p.descriptor} — ${p.city}, ${p.country}`, M, 232);
  const figs: [string, string][] = [
    ["Asking price", money(p.askingPrice, p.currency)],
    ["Net initial yield", pct(p.niy)],
    ["Net income p.a.", money(p.netIncome, p.currency)],
    ["Tenure", p.tenure],
  ];
  doc.setDrawColor(...STONE);
  doc.line(M, 244, W - M, 244);
  figs.forEach(([k, v], i) => {
    const x = M + i * ((W - 2 * M) / 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...STEEL);
    doc.text(k.toUpperCase(), x, 252);
    doc.setFont("times", "normal");
    doc.setFontSize(17);
    doc.setTextColor(...(i === 1 ? CRIMSON : INK));
    doc.text(v, x, 262);
  });
  doc.line(M, 270, W - M, 270);
  footer(1);

  doc.addPage();
  doc.setFillColor(...PLASTER);
  doc.rect(0, 0, W, H, "F");
  logo(M, 14);
  let y = 42;
  const h2 = (t: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...CRIMSON);
    doc.text(t.toUpperCase(), M, y);
    y += 7;
  };
  h2("01  Executive summary");
  doc.setFont("times", "normal");
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  const sum = doc.splitTextToSize(p.summary, W - 2 * M);
  doc.text(sum, M, y);
  y += sum.length * 6 + 8;

  h2("02  Investment highlights");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  p.highlights.forEach((hl, i) => {
    doc.setTextColor(...CRIMSON);
    doc.text(String(i + 1).padStart(2, "0"), M, y);
    doc.setTextColor(...INK);
    doc.text(doc.splitTextToSize(hl, W - 2 * M - 12), M + 10, y);
    y += 8;
  });
  y += 6;

  h2("03  Key metrics");
  const rows: [string, string][] = [
    ["Location", `${p.district}, ${p.city}, ${p.country}`],
    ["Region / coordinates", `${REGION_LABEL[p.region]}  |  ${coords(p.lat, p.lng)}`],
    ["Asset class", `${CLASS_LABEL[p.assetClass]} — ${p.sector}`],
    [`Size (${p.areaBasis})`, area(p, { both: true })],
    ["Asking price", money(p.askingPrice, p.currency, { decimals: 1 })],
    ["Net income (annual)", money(p.netIncome, p.currency, { decimals: 2 })],
    ["Net initial yield", pct(p.niy)],
    ["Tenure", `${p.tenure} — ${p.tenureDetail}`],
    ["WAULT / occupancy", `${years(p.waultYears)}  |  ${p.occupancy}%`],
    ["ESG", `${p.esg.rating}, EPC ${p.esg.epc} — ${p.esg.note}`],
    ["Built", p.yearBuilt],
  ];
  doc.setFontSize(9.5);
  rows.forEach(([k, v]) => {
    doc.setDrawColor(...STONE);
    doc.line(M, y - 4.5, W - M, y - 4.5);
    doc.setTextColor(...STEEL);
    doc.text(k, M, y);
    doc.setTextColor(...INK);
    const lines = doc.splitTextToSize(v, 112);
    doc.text(lines, M + 62, y);
    y += Math.max(7.5, lines.length * 4.6 + 3);
  });
  footer(2);

  doc.addPage();
  doc.setFillColor(...PLASTER);
  doc.rect(0, 0, W, H, "F");
  logo(M, 14);
  y = 42;
  h2("04  Tenancy");
  if (opts.ndaSigned) {
    doc.setFontSize(9);
    doc.setTextColor(...STEEL);
    ["Occupier", "Area m²", "Rent p.a.", "Expiry"].forEach((t, i) => doc.text(t.toUpperCase(), M + [0, 92, 122, 156][i], y));
    y += 6;
    doc.setTextColor(...INK);
    p.confidential.rentRoll.forEach((r) => {
      doc.setDrawColor(...STONE);
      doc.line(M, y - 4.5, W - M, y - 4.5);
      doc.text(doc.splitTextToSize(r.tenant, 88)[0], M, y);
      doc.text(r.areaSqm.toLocaleString("en-GB"), M + 92, y);
      doc.text(money(r.rent, p.currency, { decimals: 2 }), M + 122, y);
      doc.text(r.expiry, M + 156, y);
      y += 7.5;
    });
    y += 4;
    doc.setFontSize(10);
    doc.text(doc.splitTextToSize(`Passing rent ${money(p.confidential.passingRent, p.currency, { decimals: 2 })} vs ERV ${money(p.confidential.erv, p.currency, { decimals: 2 })}. ${p.confidential.covenant} ${p.confidential.commentary}`, W - 2 * M), M, y);
    y += 22;
  } else {
    doc.setFont("times", "italic");
    doc.setFontSize(12);
    doc.setTextColor(...INK);
    doc.text(doc.splitTextToSize("Tenant schedule, passing rent versus ERV and covenant commentary are released to the data room once a non-disclosure agreement has been executed.", W - 2 * M), M, y);
    y += 20;
  }
  h2("05  Your Knight Frank contact");
  doc.setFont("times", "normal");
  doc.setFontSize(16);
  doc.setTextColor(...INK);
  doc.text(partner.name, M, y + 2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...STEEL);
  doc.text(`${partner.title} | ${partner.office}`, M, y + 9);
  y += 26;
  h2("Important notice");
  doc.setFontSize(8);
  doc.setTextColor(...STEEL);
  doc.text(
    doc.splitTextToSize(
      "This document is a prototype generated by the Knight Frank Global Investment Portal demonstration. All properties, occupiers, individuals and figures are fictional and provided as illustrative sample data only. It does not constitute an offer, investment advice or a representation of any real asset. FX conversions use fixed illustrative rates.",
      W - 2 * M,
    ),
    M,
    y,
  );
  footer(3);

  doc.save(`KF-IM-${p.id}.pdf`);
}
