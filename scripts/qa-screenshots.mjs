import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3200";
const OUT = "qa/screens";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (m) => m.type() === "error" && errors.push(`[console] ${m.text()} @ ${m.location()?.url ?? ""}`));
page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message} @ ${page.url()}\n${(e.stack ?? "").split("\n").slice(0, 6).join("\n")}`));
page.on("response", (r) => r.status() >= 400 && errors.push(`[${r.status()}] ${r.url()}`));

const shot = async (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(BASE, { waitUntil: "networkidle" });
await wait(2500);
await shot("01-login");
await page.getByRole("button", { name: /enter the portal/i }).click();
await page.waitForURL("**/atlas", { timeout: 30000 });
await wait(1200);
await shot("02-ceremony");
await wait(5200);
await shot("03-atlas-hero");
await page.getByRole("button", { name: /by dusk/i }).first().click();
await wait(2000);
await shot("04-atlas-dusk");
await page.locator("#atlas").scrollIntoViewIfNeeded();
await wait(2500);
await shot("05-capital-atlas");

await page.goto(`${BASE}/portal`, { waitUntil: "networkidle" });
await wait(2500);
await shot("06-portal-plates");
await page.getByRole("button", { name: /^ledger$/i }).click();
await wait(1200);
await shot("07-portal-ledger");
await page.getByRole("button", { name: /^atlas$/i }).click();
await wait(3000);
await shot("08-portal-atlas");
await page.getByRole("button", { name: /^plates$/i }).click();

await page.keyboard.press("Control+k");
await wait(600);
await page.keyboard.type("Show me income-producing logistics assets in Europe with a yield above 6%");
await page.keyboard.press("Enter");
await wait(2200);
await shot("09-ai-q1");
await page.keyboard.press("Escape");
await wait(600);
await shot("10-portal-after-ai");

await page.locator("article button[aria-label^='Open']").first().click();
await wait(2500);
await shot("11-dossier");
await page.keyboard.press("Escape");
await wait(1000);

await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
await wait(2000);
await shot("12-admin");

for (const [w, h, n] of [
  [834, 1112, "tablet"],
  [390, 844, "mobile"],
]) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(`${BASE}/portal`, { waitUntil: "networkidle" });
  await wait(2000);
  await shot(`13-portal-${n}`);
}

await browser.close();
console.log(errors.length ? `ERRORS (${errors.length}):\n${[...new Set(errors)].join("\n")}` : "No console / page / HTTP errors.");
