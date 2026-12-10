import type { Property } from "./types";
import { CLASS_SHORT, REGION_LABEL } from "./data/taxonomy";
import { displayMoney, type ReportingCurrency } from "./fx";

const esc = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportLedgerCsv(rows: Property[], reporting: ReportingCurrency) {
  const headers = [
    "Asset",
    "City",
    "Country",
    "Region",
    "Asset Class",
    "Sector",
    "Tenure",
    "Area (m2)",
    "Area Basis",
    "Net Income",
    "NIY (%)",
    "Asking Price",
    "Native Currency",
    "WAULT (yrs)",
    "Occupancy (%)",
    "ESG Rating",
    "Flood Band",
    "Status",
  ];

  const lines = [
    headers.join(","),
    ...rows.map((p) =>
      [
        p.name,
        p.city,
        p.country,
        REGION_LABEL[p.region],
        CLASS_SHORT[p.assetClass],
        p.sector,
        p.tenure,
        Math.round(p.areaSqm),
        p.areaBasis,
        p.incomeProducing ? displayMoney(p.netIncome, p.currency, reporting) : "On practical completion",
        p.niy.toFixed(2),
        displayMoney(p.askingPrice, p.currency, reporting),
        p.currency,
        p.waultYears.toFixed(1),
        p.occupancy,
        p.esg.rating,
        p.climate.floodBand,
        p.status,
      ]
        .map(esc)
        .join(","),
    ),
  ];

  const bom = "\uFEFF";
  const blob = new Blob([bom + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `knight-frank-opportunities-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
