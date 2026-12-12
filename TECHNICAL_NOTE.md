# Knight Frank Global Investment Portal : Technical Note

**Live prototype:** https://knight-frank-global-portal.vercel.app  
*(All 63 properties, rent rolls, climate models, partner names, and client figures are illustrative sample data built for this prototype.)*

---

## Standout & Stretch Features Working Live

Rather than stopping at a static property grid, I wanted this to feel like a real private-office workspace that an institutional investor could actually screen deals out of. Almost every stretch item in the brief is built and working end-to-end, plus a few workflows I added on top:

- **Ask Knight Frank AI Advisor (`⌘K`)**: Runs on **OpenAI (`gpt-5.4-mini`)** via the Responses API with ~94% prompt caching (~£0.002/query), automatic **Google Gemini (`gemini-3.5-flash-lite`)** failover if anything goes wrong, and an instant offline fallback — plus a live **AI Advisor engine** switch inside Private Office (`OpenAI → Gemini`, `Gemini`, `Offline`). It drives 10 grounded TypeScript tools including multi-asset **Capital Allocation Baskets**, **10-year DCF / FX Stress Tests**, **Portfolio Gap Audits**, follow-up interrogation (*"Which has the longest WAULT?"*), workspace commands (*"Open Hanover Mews in Climate 2050"*), *"Show your working"* grounding audits, one-click relaxations on zero-match queries, saved search alerts, and auto-launching Comparison Matrices.
- **Investment Committee View (3-Voice AI Debate)**: Inside any property dossier, you can spin up a live three-column debate between *The Partner* (bull case), *The Risk Officer* (bear case covering WAULT, FX, flood, and CRREM), and *Meridian's Chair*, who outputs a Zod-validated verdict, conditions, and a downloadable 1-page IC Memo PDF.
- **Dossier Underwriting & Analytics**: Alongside **Reverse Underwriting** (*"What would make this a yes?"* — pure TypeScript 10-year DCF pricing, IRR sensitivity grid, and one-click pre-filled indicative offer enquiry), each dossier includes a clean tabbed analytics block covering **Market Value** benchmarks vs regional sector medians, **Portfolio Impact** (live before/after yield, WAULT, and exposure shift if added to Meridian's book), **FX Lens** (±10% yield-on-GBP-cost sensitivity), and **Market Commentary**, plus a live **Deal Stage** tracker, **Share with Colleague** deep links, and **Book a Call** partner slots.
- **Dual-Mode WebGL2 Architectural Loupe**: Every dossier hero photo runs a custom GLSL shader with two modes: **Structure** (Sobel architectural Blueprint X-Ray with underwriting callouts) and **Climate 2050** (animated flood-depth water band, heat shimmer, EPC decarbonisation path, and CRREM stranding status), alongside continuous Day to Dusk lighting on the landing hero and a one-click **Presentation Mode** (reduced motion) toggle in Private Office.
- **3D Capital Atlas & In-Place Pivoting**: A custom Three.js 32k-point globe (with an automatic SVG fallback) connects all 8 global regions straight into `/portal`, where Region, Country, City, Asset Class, and 7-currency filters switch in place with real browser Back/Forward history (`pushState`/`popstate`), `Plates / Ledger / Atlas` views, live **CSV/Excel export** from the Ledger, keyboard shortcuts (`?`), and a compact mobile filter bottom sheet at `390px`.
- **Server-Signed NDA Gate & Branded PDFs**: Clicking *Sign NDA* sets an HMAC-signed `HttpOnly; Secure` cookie on the server and unlocks DOM-redacted rent rolls plus an interactive **Income Expiry Timeline** (and strips confidential data from Gemini prompts until signed, wiping everything on Lock). *Download IM* builds a 3-page branded A4 PDF on the fly, or serves a custom PDF uploaded from Admin, and shortlisted assets can be exported together as a **CIO Briefing Pack PDF**.
- **Private Office (`MS`) & Partner Admin Desk (`/admin`)**: Private Office lets the investor tune Regions, Countries, Sectors, Investment Strategies, Target Yield, and Min/Max Lot Size live, inspect Meridian's owned portfolio (valuation, income, yield, interactive lease-expiry profile, geographic and sector exposure), browse multi-signal recommendations, and check session activity. Behind a separate partner login at `/admin`, Knight Frank staff can publish new listings with compressed photos and PDF IMs, flip confidentiality flags, or archive assets with changes flowing straight into the portal and AI search.

---

## Submission Summary

- **Approximate hours spent:** Roughly 16 to 18 hours end-to-end (design direction, modelling the 63-asset dataset, custom WebGL2/Three.js work, Gemini tool calling + grounding, and iterative desktop/mobile browser QA).
- **Stack & tools used:** Next.js 16 (App Router), React 19, strict TypeScript, Tailwind CSS v4, Zustand, Motion, Three.js, jsPDF, Zod, the official `openai` SDK (Responses API) with `@google/genai` failover, deployed on Vercel. During development I used Antigravity (Gemini) and Claude coding/QA agents, OpenAI API, Google AI Studio, and AI architectural image generation.
- **Where AI helped in my process:** AI sped up boilerplate, multi-currency property modelling, GLSL shader iteration, and adversarial QA sweeps (which caught real regex edge cases, mobile spacing bugs, and an NDA lock-reset desync). Every product call, Knight Frank brand decision, and final QA check was human-directed.
- **What I deliberately didn't build (and why):** Production enterprise SSO/OIDC, a Postgres/CRM backend, legally binding DocuSign webhooks, and paid live FX or physical climate APIs. Everything sits behind clean TypeScript adapters (`repository.ts`, `fx.ts`, `store.ts`) so I could put the time into commercial UX, trustworthy financial math, and a live demo that won't fall over.

---

## Architecture & Engineering Choices

- **Single source of truth (`src/lib/repository.ts`, `properties.ts`, `filters.ts`)**: One 63-asset institutional book spanning all 8 regions, 7 asset classes, and 7 currencies (`GBP`, `EUR`, `USD`, `AED`, `SGD`, `AUD`, `CHF`) feeds `/atlas`, `/portal`, the 3D globe, recommendations, Private Office, and the Gemini tools. Admin publications and archive/confidential overrides merge into that same hook and get forwarded cleanly to `/api/assistant` (with large base64 uploads stripped out before POSTing so payloads stay light).
- **Strict numerical grounding (`src/lib/ai/grounding.ts`, `underwrite.ts`)**: LLMs are great at understanding messy investor phrasing and writing concise summaries, and terrible at doing dependable real estate math. So TypeScript runs 100% of the filtering, currency conversion, and 10-year IRR bisection, passes a tight JSON fact pack into Gemini, and verifies every numeric figure, count, and property yield in the generated prose before sending it down the stream. If the API key is missing, rate-limited, or an answer fails grounding, it swaps cleanly to deterministic prose computed from the exact same results.
- **Security & confidentiality boundaries**: `OPENAI_API_KEY`, `GEMINI_API_KEY`, and both AI SDKs only ever run inside Node route handlers. All API routes validate inputs with Zod and cap query sizes. Confidential rent rolls and ERV stay completely out of the browser DOM and out of AI prompts until `/api/nda` verifies an HMAC-SHA256 signed `HttpOnly; Secure` session cookie (using `crypto.timingSafeEqual`). Locking the session or resetting the demo clears both client state and the server cookie together.
- **Graphics & performance hygiene**: Both `Inter` and `Newsreader` are self-hosted via `next/font/google` so typography never drops offline. Both Three.js (`Globe.tsx`) and raw WebGL2 (`PlateGL.tsx`) dispose of GPU buffers, geometries, and contexts cleanly on unmount and pause via `IntersectionObserver` when scrolled off-screen.

---

## Verification & Known Prototype Boundaries

- **Automated & live checks:** `npx tsc --noEmit` passes with 0 errors, `npm run build` compiles all 11 routes cleanly, and `npm run verify:ai` runs 25 offline assertions (the 4 brief prompts, allocation baskets, 10-year DCF stress testing, portfolio gap analysis, typos, currency inference, size/income bounds, climate filters, and grounding traps) plus 4 live parity checks against Vercel Production (29/29 passing, 0 runtime errors). I also ran live browser walkthroughs across `1440×900` desktop, `834×1194` tablet, and `390×844` mobile.
- **Prototype boundaries:** Login and Admin credentials are demo session gates rather than federated SSO; Admin publications and edits persist in `localStorage` per browser rather than a shared database; FX rates and 2050 climate profiles are static illustrative models rather than live market feeds.

---

## What I'd Build Next for Production

1. **Identity & document security:** Replace the demo login and cookie-scoped NDA with Knight Frank SSO/OIDC, database-backed RBAC, DocuSign or Adobe Sign webhooks, and dynamically watermarked PDFs served via short-lived signed S3 URLs.
2. **Live deal & market data:** Point the existing `repository.ts` and Gemini tool interfaces at Knight Frank's internal deal database, live ECB/Bloomberg FX feeds, and institutional climate providers (e.g. Moody's RMS or Jupiter Intelligence) without rewriting the UI or grounding layer.
3. **Advisor CRM feedback loop:** Stream Private Office intent signals (shortlists, IM downloads, reverse-underwriting price points, IC memos, and Advisor queries) straight into partner CRM dashboards with per-user rate limiting, audit logs, and full OpenTelemetry tracing.
