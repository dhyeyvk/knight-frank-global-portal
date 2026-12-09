# Design Architecture & Creative Direction

*(Prototype for the Knight Frank AI Intern Technical Challenge. All 63 properties, clients, people, climate models, and numbers are illustrative sample data.)*

## Why It Looks & Feels This Way

Institutional real estate investors don't browse listings the way retail buyers do; they screen against a mandate. Every screen here is built to answer three questions in a few seconds: *does this fit my mandate, why (yield, income quality, climate resilience, entry price), and what do I do next?*

A few principles drove most of the UI decisions:

1. **Pivot without going back home.** Region, Country, City, Asset Class, and calibrated numeric sliders all stay reachable right inside `/portal`. Major pivots push real browser history (`pushState` + `popstate`) so the Back button actually behaves like you expect, while typing and slider drags debounce `replaceState` quietly.
2. **Ask instead of filling out ten dropdowns.** Pressing `⌘K` opens **Knight Frank Advisor AI**, which combines live Gemini tool calling with our deterministic filter engine, removable constraint chips, transparent near-miss exclusions, and direct layering on top of the Comparison Matrix.
3. **Let architecture carry the page.** High-resolution photography sets the pacing instead of noisy SaaS cards. On dossiers, the WebGL2 plate shader lets you inspect **Structure** (Sobel Blueprint X-Ray) or **Climate 2050** (flood band, heat shimmer, and elevation contours) directly on the photograph, while the `/atlas` hero shifts continuously from daylight through golden hour to dusk as you scroll.
4. **Keep commitment steps deliberate.** Signing an NDA isn't just un-blurring CSS. Until the single-click animated NDA fires and sets the server cookie, confidential tenant covenants, passing rent, and ERV aren't rendered in the DOM or sent to Gemini.
5. **Separate the investor and partner worlds.** Client personalisation (editable countries, regions, sectors, investment strategies, target yield, min/max lot size, holdings, lease expiry profile, and session ledger) lives in the **Private Office** (`MS`) drawer. Internal Knight Frank listing management sits behind its own **Partner Admin** login at `/admin`.

## Visual Tokens & Brand Craft

- **Palette:** Warm plaster `#F6F2EB`, alabaster `#FAF8F4`, limewash `#FCFAF6`, obsidian `#111417`, charcoal `#1E2529`, stone hairline `#CFC6B5`, stone-500 `#6E685C`, steel `#505B61`, and **Knight Frank Crimson `#C8102E`** (deep `#A8182E`).
- **Typography:** Self-hosted via `next/font/google` so nothing breaks offline: **Newsreader** for editorial serif display headlines (close match to Knight Frank's Tiempos Headline) paired with **Inter** for crisp UI copy and tabular financial numerals (close match to Suisse Int'l).
- **Subtle brand punctuation:** Aligned Knight Frank wordmarks, clean ` | ` metadata dividers instead of dot clutter, a subtle crimson Knight Frank mark used as editorial punctuation (`<KFPeriod />` and `<KFQuestion />` where the diamond replaces the bottom dot of `Where to Build?`), and a custom geometric SVG crest for Meridian Sovereign Partners.

## Key Technical Pieces

- **WebGL2 Plate Shader (`PlateGL.tsx` + `plate-shader.ts`):** Dual-mode loupe (Structure Sobel X-Ray + Climate 2050 flood/heat/contour view) plus 3-stage photometric Day to Golden Hour to Dusk lighting.
- **3D Capital Atlas (`Globe.tsx`):** Three.js 32k-point Natural Earth dotted globe with continuous antimeridian unwrapping, London HQ capital-flow arcs, full WebGL memory cleanup, and an automatic SVG fallback if WebGL isn't available.
- **Live Gemini AI Layer (`/api/assistant`, `/api/ic`, `/api/underwrite`, `grounding.ts`, `pricing.ts`):** Server-only `@google/genai` tool calling, Zod-validated Chair JSON output, pure-TypeScript reverse-underwriting DCF (`underwrite.ts`), strict numeric grounding checks, and silent deterministic fallback.
- **Unified Book (`repository.ts` + `properties.ts`):** 63 assets across all 8 regions, 7 asset classes, and 7 currencies merged cleanly with Zustand-persisted Admin publications and overrides.
