import { SEED_PROPERTIES } from "../src/lib/data/properties";
import { ask } from "../src/lib/assistant/respond";
import { evaluateReverseUnderwriting, priceForTargetNIY, unleveredIRR } from "../src/lib/underwrite";
import { verifyGrounding } from "../src/lib/ai/grounding";
import { analyzePortfolioGap, buildAllocation, stressTestAssets } from "../src/lib/ai/tools";

type Case = { q: string; expect: string[]; kind?: string; excluded?: string[]; ordered?: boolean; briefPrompt?: boolean };

const CASES: Case[] = [
  {
    q: "Show me all logistics assets in Europe yielding above 6.5%.",
    expect: ["eu-duisburg", "eu-rotterdam", "eu-venlo"],
    briefPrompt: true,
  },
  {
    q: "What hotels are available in the Middle East below AED 500 million?",
    expect: ["me-saadiyat", "me-creek"],
    excluded: ["me-palm"],
    briefPrompt: true,
  },
  {
    q: "Compare the three highest-yielding office assets in the UK.",
    expect: ["uk-birmingham", "uk-manchester", "uk-edinburgh"],
    kind: "compare",
    ordered: true,
    excluded: ["uk-mayfair"],
    briefPrompt: true,
  },
  {
    q: "Show me income-producing logistics investments in Europe between €50m and €150m, above 6%, excluding leasehold.",
    expect: ["eu-duisburg", "eu-rotterdam", "eu-poznan"],
    excluded: ["eu-venlo", "eu-zaragoza"],
    briefPrompt: true,
  },
  { q: "Show me all logistics assets yielding above 6.5%.", expect: ["eu-duisburg", "eu-rotterdam", "eu-venlo", "me-jebelali", "me-khalifa", "rw-monterrey"] },
  { q: "Freehold offices in London", expect: ["uk-mayfair"] },
  { q: "Hotels under €150m", expect: ["eu-lisbon", "me-creek", "me-saadiyat"], excluded: ["eu-milan"] },
  { q: "Data centres with a WAULT above 9 years", expect: ["uk-slough-dc", "eu-frankfurt", "as-jurong"] },
  { q: "What is the WAULT at Rhine-Ruhr Logistics Park?", expect: ["eu-duisburg"], kind: "lookup" },
  { q: "Top 5 by yield outside the UK", expect: ["af-nairobi", "af-midrand", "me-khalifa", "rw-saopaulo", "rw-monterrey"], ordered: false },
  { q: "logistics in Dubai", expect: ["me-jebelali"] },
  { q: "show me assets between $100m and $200m in the US", expect: ["us-inland"] },
  { q: "logisitcs in euorpe yielding above 6.5", expect: ["eu-duisburg", "eu-rotterdam", "eu-venlo"] },
  { q: "SHOW US LOGISTICS IN DUBAI", expect: ["me-jebelali"] },
  { q: "Compare Hanover Mews and Templefield House", expect: ["uk-mayfair", "uk-birmingham"], kind: "compare", ordered: true },
  { q: "assets in Europe with WAULT under 6 years", expect: ["eu-poznan"] },
  { q: "UK offices more expensive than £150m", expect: ["uk-mayfair", "uk-southbank-off"] },
];

async function main() {
  let failed = 0;

  for (const c of CASES) {
    const a = ask(c.q, SEED_PROPERTIES, []);
    const ids = a.results.map((p) => p.id);
    const ok =
      (c.expect.length === 0 ||
        (c.ordered
          ? JSON.stringify(ids) === JSON.stringify(c.expect)
          : ids.length === c.expect.length && c.expect.every((id) => ids.includes(id)))) &&
      (!c.kind || a.kind === c.kind) &&
      (!c.excluded || c.excluded.every((id) => a.exclusions.some((e) => e.property.id === id)));
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${c.q}`);
    console.log(`      → [${a.kind}] ${ids.join(", ") || "—"}`);
  }

  const climateLow = ask("show me assets with low flood risk", SEED_PROPERTIES, []);
  const climateOk =
    climateLow.results.length > 0 &&
    climateLow.results.every((p) => p.climate.floodBand === "Low") &&
    climateLow.tokens.some((t) => t.key === "flood");
  if (!climateOk) failed++;
  console.log(`${climateOk ? "PASS" : "FAIL"}  Climate filter: show me assets with low flood risk (${climateLow.results.length} assets)`);

  const pTarget = priceForTargetNIY(12_880_000, 7.0, 6.8);
  const pTargetOk = Math.abs(pTarget - 172_284_644.19) < 100;
  const irr = unleveredIRR(172_400_000, 12_880_000, 0.025, 10, 6.5);
  const irrOk = irr > 8.5 && irr < 10.5;
  const hanover = SEED_PROPERTIES.find((p) => p.id === "uk-mayfair")!;
  const uw = evaluateReverseUnderwriting(hanover);
  const uwOk = pTargetOk && irrOk && uw.offMandate && uw.indicativePrice < hanover.askingPrice && uw.grid.rows.length === 3;
  if (!uwOk) failed++;
  console.log(`${uwOk ? "PASS" : "FAIL"}  Reverse underwriting math (priceForTargetNIY=${Math.round(pTarget)}, IRR=${irr}%, Hanover indicative=${uw.indicativePrice})`);

  const gPass = verifyGrounding("Hanover Mews House yields 4.85% at £185.0m.", { niy: 4.85, askingPrice: 185_000_000, results: [{ name: "Hanover Mews House", niy: 4.85 }] });
  const gFail = verifyGrounding("Hanover Mews House yields 9.75% at £185.0m.", { niy: 4.85, askingPrice: 185_000_000 });
  const gCountFail = verifyGrounding("8 assets match your criteria.", { count: 11, results: [{ name: "Test", waultYears: 8 }] });
  const gWordFail = verifyGrounding("One hotel matches in Dubai.", { count: 2, results: [{ name: "Al Seef", tenantsCount: 1 }] });
  const gSwapFail = verifyGrounding("Hanover Mews House yields 7.15%.", {
    count: 2,
    results: [
      { name: "Hanover Mews House", niy: 4.85 },
      { name: "Templefield House", niy: 7.15 },
    ],
  });
  const groundOk = gPass.ok && !gFail.ok && !gCountFail.ok && !gWordFail.ok && !gSwapFail.ok;
  if (!groundOk) failed++;
  console.log(`${groundOk ? "PASS" : "FAIL"}  Grounding verification (pass=${gPass.ok}, num=${!gFail.ok}, digitCount=${!gCountFail.ok}, wordCount=${!gWordFail.ok}, propBind=${!gSwapFail.ok})`);

  const baseQ4 = ask("Show me income-producing logistics investments in Europe between €50m and €150m, above 6%, excluding leasehold.", SEED_PROPERTIES, []);
  const incLease = ask("Include leaseholds", SEED_PROPERTIES, [], { prevFilters: baseQ4.filters });
  const remCap = ask("Remove price ceiling", SEED_PROPERTIES, [], { prevFilters: baseQ4.filters });
  const dcGlobal = ask("DCs globally", SEED_PROPERTIES, []);
  const swapHotels = ask("what about hotels instead", SEED_PROPERTIES, [], { prevFilters: { ...baseQ4.filters, priceMin: null, priceMax: null, yieldMin: null, tenure: null } });
  const zurichCur = ask("assets under 200m in Zurich", SEED_PROPERTIES, []);
  const dubaiHotels = ask("hotels in Dubai under 400 million", SEED_PROPERTIES, []);
  const exParis = ask("offices in Europe other than Paris", SEED_PROPERTIES, []);
  const exLondon = ask("offices in the UK other than London", SEED_PROPERTIES, []);
  const hanoverLookup = ask("asking price of Hanover Mews House?", SEED_PROPERTIES, []);
  const sizeCheck = ask("assets above 50,000 sqm", SEED_PROPERTIES, []);
  const incProdUnder = ask("income-producing under £100m", SEED_PROPERTIES, []);
  const refineOk =
    incLease.filters.tenure === null &&
    incLease.results.some((p) => p.id === "eu-venlo") &&
    remCap.filters.priceMax === null &&
    dcGlobal.results.length >= 4 &&
    dcGlobal.results.every((p) => p.sector === "Data Centre") &&
    swapHotels.filters.regions.includes("europe") &&
    swapHotels.filters.classes.includes("hotels") &&
    zurichCur.filters.priceCurrency === "CHF" &&
    dubaiHotels.filters.priceCurrency === "AED" &&
    !dubaiHotels.results.some((p) => p.id === "me-palm") &&
    !exParis.filters.classes.includes("other") &&
    (exParis.filters.excludeCities?.includes("Paris") ?? false) &&
    !exParis.results.some((p) => p.city === "Paris") &&
    exLondon.results.length >= 3 &&
    exLondon.results.every((p) => p.assetClass === "offices" && p.city !== "London") &&
    hanoverLookup.kind === "lookup" &&
    hanoverLookup.focus?.id === "uk-mayfair" &&
    sizeCheck.filters.sizeMin === 50000 &&
    sizeCheck.results.length > 0 &&
    incProdUnder.filters.incomeMin === null &&
    incProdUnder.filters.priceMax === 100_000_000 &&
    incProdUnder.results.length > 0;
  if (!refineOk) failed++;
  console.log(`${refineOk ? "PASS" : "FAIL"}  Parser & lookup edge cases (DCs=${dcGlobal.results.length}, dubaiAED=${dubaiHotels.filters.priceCurrency}, size50k=${sizeCheck.results.length}, incProdUnder100m=${incProdUnder.results.length}, lookup=${hanoverLookup.focus?.id})`);

  const ukInd = SEED_PROPERTIES.filter((p) => p.region === "uk" && p.assetClass === "industrial");
  const vienna = SEED_PROPERTIES.find((p) => p.id === "eu-vienna-htl");
  const dataOk = ukInd.length >= 3 && vienna?.partnerId === "p-eu-htl";
  if (!dataOk) failed++;
  console.log(`${dataOk ? "PASS" : "FAIL"}  UK Industrial depth (${ukInd.length} assets) & Vienna partner (${vienna?.partnerId})`);

  const alloc = buildAllocation(SEED_PROPERTIES, {
    budgetGBP: 300_000_000,
    targetYieldPct: 6.2,
    regions: ["europe", "middle-east"],
    excludeLeasehold: true,
    lowFloodOnly: true,
  });
  const allocOk =
    alloc.properties.length >= 2 &&
    alloc.basket.totalCostGBP <= 315_000_000 &&
    alloc.basket.blendedNiyPct >= 6.2 &&
    alloc.properties.every((p) => p.tenure === "Freehold" && p.climate.floodBand !== "High");
  if (!allocOk) failed++;
  console.log(`${allocOk ? "PASS" : "FAIL"}  Allocation tool (${alloc.properties.length} assets, ${alloc.basket.totalCostFormatted}, blended ${alloc.basket.blendedNiyPct}% NIY)`);

  const ukOffices = SEED_PROPERTIES.filter((p) => p.region === "uk" && p.assetClass === "offices").sort((a, b) => b.niy - a.niy).slice(0, 3);
  const stress = stressTestAssets(ukOffices, { exitYieldShiftBps: 50 });
  const stressOk =
    stress.rows.length === 3 &&
    stress.rows.every((r) => r.stressedIrrPct < r.baseIrrPct && r.irrDeltaBps < 0) &&
    stress.rows[0].stressedIrrPct >= stress.rows[1].stressedIrrPct;
  if (!stressOk) failed++;
  console.log(`${stressOk ? "PASS" : "FAIL"}  Stress test tool (leader=${stress.rows[0]?.name} @ ${stress.rows[0]?.stressedIrrPct}% IRR, ${stress.rows[0]?.irrDeltaBps}bps)`);

  const gap = analyzePortfolioGap(SEED_PROPERTIES);
  const gapOk = gap.properties.length === 4 && gap.analysis.portfolioCount > 0 && gap.analysis.portfolioValueGBP > 0;
  if (!gapOk) failed++;
  console.log(`${gapOk ? "PASS" : "FAIL"}  Portfolio gap tool (${gap.properties.length} recommendations, under-allocated=${gap.analysis.underAllocatedRegions.join("/") || "none"})`);

  const liveUrl = process.env.VERIFY_LIVE_URL;
  if (liveUrl) {
    console.log(`\nChecking /api/assistant parity against ${liveUrl}...`);
    for (const c of CASES.filter((x) => x.briefPrompt)) {
      const localIds = ask(c.q, SEED_PROPERTIES, []).results.map((p) => p.id);
      const res = await fetch(`${liveUrl.replace(/\/$/, "")}/api/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: c.q, signedNdas: [] }),
      });
      const text = await res.text();
      const events = text
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>);
      const actionsEv = events.find((e) => e.type === "action") as { resultIds?: string[] } | undefined;
      const doneEv = events.find((e) => e.type === "done") as { engine?: string; model?: string } | undefined;
      const apiIds = actionsEv?.resultIds ?? [];
      const same =
        apiIds.length === localIds.length &&
        (c.ordered ? JSON.stringify(apiIds) === JSON.stringify(localIds) : localIds.every((id) => apiIds.includes(id)));
      if (!same) failed++;
      console.log(`${same ? "PASS" : "FAIL"}  [API:${doneEv?.engine ?? "unknown"}] ${c.q}`);
      if (!same) console.log(`      expected=[${localIds.join(",")}] got=[${apiIds.join(",")}]`);
    }
  }

  console.log(failed ? `\n${failed} case(s) failed` : "\nAll AI, climate, grounding & underwriting checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
