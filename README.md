# Knight Frank Global Investment Portal

Working prototype I built for the **Knight Frank AI Intern Technical Challenge**. It's designed for institutional real estate investors (sovereign wealth funds, family offices, private equity, REITs, and UHNW buyers) to screen, compare, and underwrite global commercial real estate opportunities without feeling like a residential listing site.

- **Live prototype:** https://knight-frank-global-portal.vercel.app
- **Demo logins (pre-filled on screen):**
  - **Investor (`/`):** `investor@meridian-sovereign.partners` / `Meridian-2026`
  - **Partner Admin (`/admin`):** `partner@knightfrank.com` / `KF-Desk-2026`

*(Disclosure: all 63 properties, tenants, rent rolls, climate projections, partner profiles, and Meridian Sovereign Partners data are illustrative sample data.)*

---

## Running It Locally

I'd recommend running the production build if you're testing locally so Next.js doesn't cold-compile pages on first click:

```bash
npm install
npm run build
npm run start -- -p 3200
```

Then open **`http://localhost:3200`** (desktop `1440×900` looks best, though tablet and mobile work cleanly too). If you want hot reload while poking around the code, just run `npm run dev`.

---

## Turning On Live OpenAI + Gemini Failover (Optional)

The portal works out of the box even with no API keys because every AI route has a deterministic offline fallback. For live AI, it defaults to **OpenAI primary with automatic Gemini failover** (and you can also switch between `OpenAI → Gemini`, `Gemini`, and `Offline` inside Private Office):

1. Copy `.env.example` to `.env.local` (gitignored, server-only):
   ```env
   AI_PROVIDER=auto
   OPENAI_API_KEY=your_openai_key
   OPENAI_MODEL=gpt-5.4-mini
   GEMINI_API_KEY=your_google_ai_studio_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
2. Rebuild and restart (`npm run build && npm run start -- -p 3200`).

With keys set, **Ask Knight Frank AI Advisor (`⌘K`)** uses OpenAI Responses API function calling with prompt caching over 10 deterministic TypeScript real-estate tools (including capital allocation baskets, 10-year DCF stress testing, portfolio gap audits, and live workspace actions), audits every number against computed fact packs (*Show your working*), and fails over cleanly to Gemini or the local engine if anything goes wrong. **Investment Committee View** streams all three voices (ending with a strict JSON-schema Chair verdict), and **Reverse Underwriting** adds a grounded one-line summary.

---

## Quick Verification Commands

```bash
npm run verify:ai                                                              # 25 local checks (brief prompts, allocation, stress test, portfolio gap, climate, DCF, grounding)
VERIFY_LIVE_URL=https://knight-frank-global-portal.vercel.app npm run verify:ai # + 4 live production API parity checks (29 total)
npx tsc --noEmit                                                               # Strict TypeScript check (0 errors)
npm run build                                                                  # Full Next.js production build
```

---

## What's Inside

- **`/` (Login):** Split-screen arrival with Knight Frank branding, pre-filled institutional demo credentials, and an interactive WebGL Blueprint X-Ray plate.
- **`/atlas` (Global Landing):** Scroll-linked Day to Dusk architectural hero, **The Capital Atlas** (all 8 global regions alongside an interactive 3D Three.js globe with SVG fallback), **Seven Sectors** expanding monoliths, and a hover-locked **Mandate Ribbon**.
- **`/portal` (63-Asset Opportunities Portal):** Pivot across Region, Country, City, and Asset Class in place without ever going back home, with real browser Back/Forward history (`pushState`/`popstate`), inline search, `Plates / Ledger / Atlas` views (with one-click CSV/Excel export on the Ledger), a 7-currency Refine drawer (`GBP`, `EUR`, `USD`, `AED`, `SGD`, `AUD`, `CHF`), live Mandate Fit badges, keyboard shortcuts (`?`), and a mobile filter bottom sheet.
- **Ask Knight Frank AI Advisor (`⌘K`):** Conversational search with live tool calling, follow-up interrogation on current results, transparent *Show your working* grounding audit, one-click relaxations on zero-match queries, saved search alerts, automatic Comparison Matrix launch on compare queries, and layering right over the comparison table.
- **Property Dossier (`?asset=<id>`):**
  - Dual-mode WebGL2 loupe (**Structure** Blueprint X-Ray + **Climate 2050** flood/heat/EPC/CRREM view)
  - **Investment Committee View**: 3-voice streaming debate + downloadable 1-page IC Memo PDF
  - **Dossier Analytics Tabs**: Market Value benchmark, Portfolio Impact preview, FX Yield-on-Cost lens, and Market Commentary, plus a live Deal Stage tracker, Share with Colleague, and Partner Call Slots
  - **Reverse Underwriting**: 10-year DCF target pricing, sensitivity grid, and one-click pre-filled indicative offer enquiry on off-mandate assets
  - **Server-signed NDA & Branded PDFs**: DOM-redacted rent rolls + interactive Income Expiry Timeline unlocked via an HMAC-signed `HttpOnly; Secure` cookie, on-the-fly 3-page branded IM PDFs, and multi-asset **CIO Briefing Pack PDF** exports
- **Private Office (`MS`):** Editable client mandate (regions, countries, sectors, strategies, target yield, min/max lot size), Meridian's owned portfolio with lease-expiry chart, recommendations, activity ledger, Presentation Mode (reduced motion), and Reset Demo.
- **`/admin` (Partner Admin Desk):** Role-separated Knight Frank partner login with live listing publishing, compressed image uploads, custom PDF IM serving, NDA toggles, and archive/restore controls synced into search and AI.

---

## Other Docs

- [TECHNICAL_NOTE.md](./TECHNICAL_NOTE.md) — Architecture, standout stretch features, AI workflow notes, and what I'd build next for production.
- [DESIGN_ARCHITECTURE.md](./DESIGN_ARCHITECTURE.md) — Visual direction, palette, typography, and motion choices.
- [DEMO_SCRIPT.md](./DEMO_SCRIPT.md) — My 10-minute walkthrough script for the live presentation.
