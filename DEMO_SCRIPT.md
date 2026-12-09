# 10-Minute Live Demo Walkthrough

**30-second pre-flight before presenting:**
1. Open **`https://knight-frank-global-portal.vercel.app`** in Chrome or Edge at `1440×900` (100% zoom), or run locally via `npm run build && npx next start -p 3200`.
2. If you already clicked around earlier, open **Private Office → Mandate → Reset demo**, then hit **Lock** so you start cleanly at the Login screen.

---

## 0:00 – 1:00 | Framing & Institutional Login (`/`)
- **Talk track:** *"Institutional investors don't browse like residential buyers; they screen against a mandate. I built this around three ideas: Knight Frank's editorial restraint, pivoting anywhere without going back home, and grounded AI underwriting that turns natural language into real investment decisions."*
- **Click:** Sweep over the left architectural plate to show the **Blueprint X-Ray Loupe**, then hit **Enter portal →** (`investor@meridian-sovereign.partners`) for the quick arch reveal into `/atlas`.

## 1:00 – 2:15 | Global Landing (`/atlas`)
- **Click:** Scroll gently down the hero to show the continuous **Day → Golden Hour → Dusk** lighting shift, pausing briefly at `"Where to Build?"` (pointing out the Knight Frank crimson mark replacing the bottom dot of the `?`), then land on **Global markets** (all 8 regions + interactive 3D Globe with London HQ arcs). Hover **Europe** and **Middle East** to show live globe targeting.
- **Click:** Glide through **Seven sectors** (the 7 expanding monolith panels) and the hover-locked **Selected for Meridian** ribbon, then click **All opportunities →**.

## 2:15 – 3:30 | Frictionless Pivoting & Multi-View Screening (`/portal`)
- **Talk track:** *"Once you're inside the 63-asset book, you can jump across regions, countries, cities, and asset classes in place, and the browser Back button actually works."*
- **Click:** Pick **Middle East → Industrial & Logistics**, jump straight to **UK → Industrial & Logistics** (showing Golden Triangle, Thames Gateway, and Slough Hyperscale), then hit browser **Back** once to prove real history navigation.
- **Click:** Hit **Reset**, switch across **Plates → Ledger → Atlas (3D Globe)**, and pop open **Refine** to show the 7-currency calibrated sliders (`GBP`, `EUR`, `USD`, `AED`, `SGD`, `AUD`, `CHF`). Close **Refine**.

## 3:30 – 5:30 | Knight Frank Advisor AI (`⌘K`) — All 4 Brief Prompts
Press **`⌘K` / `Ctrl+K`** to open **Knight Frank Advisor AI**:
1. **Q1:** *"Show me all logistics assets in Europe yielding above 6.5%."* → Returns all **3 European logistics matches** (`Rhine-Ruhr`, `Maasvlakte`, `Venlo`), excludes `FRA-7 Hyperscale Campus` (data centre), and flags near-misses.
2. **Q2:** *"What hotels are available in the Middle East below AED 500 million?"* → Returns `Al Seef` and `Saadiyat` while noting `Palm Crescent` and `Lusail Marina` sit above the ceiling.
3. **Q3:** *"Compare the three highest-yielding office assets in the UK."* → **Auto-opens the Comparison Matrix** (`Templefield House 7.15%`, `No. 3 Irwell Yard 6.95%`, `Exchange Quarter Two 6.40%`). Click **Ask Advisor AI** right from the comparison header to show the chat layered cleanly over the table, press `Esc` once to close just the chat, then close Compare.
4. **Q4:** Reopen `⌘K` and run *"Show me income-producing logistics investments in Europe between €50m and €150m, above 6%, excluding leasehold."* → Returns `Rhine-Ruhr`, `Maasvlakte`, and `Poznań` while explaining why `Venlo` (leasehold) and `Zaragoza` (forward-funded) were excluded. Type `"Include leaseholds"` to show live multi-turn refinement.

## 5:30 – 8:00 | Property Dossier: Climate 2050, Reverse Underwriting, Convene IC & NDA
- **Click:** Open **Hanover Mews House** (`4.85%` NIY vs Meridian's `5.75%` target).
- **Climate 2050 Loupe:** Toggle **Climate 2050** on the hero photo bar and sweep across it to show the WebGL flood-depth band, heat shimmer, contour lines, and climate badges (`Flood: Medium`, `+18 heat days by 2050`, `EPC A → Net Zero by 2035`, `CRREM-aligned to 2050`).
- **Reverse Underwriting ("What would make this a yes?"):** Walk through the pure-TS DCF panel showing the exact entry price (`£147.3m`, `-21%` vs asking) needed to clear `5.75%` and the 3×4 unlevered IRR sensitivity grid. Click **Request indicative offer at £147.3m →** to show the pre-filled enquiry modal routed to the UK partner, then close it.
- **Convene IC:** Click **Convene IC** next to **Download IM**. Watch *The Partner* (bull), *The Risk Officer* (bear), and *Meridian's Chair* (Zod-validated verdict stamp + conditions + memo) stream across three columns. Click **Download IC Memo (PDF)**, then close IC.
- **NDA & IM Download:** Click **Data room | locked** (showing confidential rent roll isn't even in the DOM), click **Sign NDA | unlock data room** to reveal passing rent vs ERV and tenant covenants via the signed server cookie, and hit **Download IM** for the 3-page branded A4 PDF.

## 8:00 – 9:15 | Private Office (`MS` Header Pill)
- **Click:** Open **Private Office** (`MS` top-right):
  - **Mandate:** Toggle preferred **Countries**, **Investment Strategies**, **Target Yield**, or **Lot Size Range** and watch recommendations recalculate live.
  - **Portfolio:** Show Meridian's owned assets with **Income p.a.**, reporting currency switch, **interactive Lease Expiry Profile**, and Sector/Regional allocation bars.
  - **Activity:** Show the live session ledger (`IC Memo`, `NDA`, `IM`, `Advisor`, `Viewed`) plus cumulative **Advisor usage** telemetry.

## 9:15 – 10:00 | Partner Admin Desk (`/admin`) & Wrap-Up
- **Click:** Open **Admin** and unlock with `partner@knightfrank.com` / `KF-Desk-2026`. Show live listing creation, compressed photo & PDF IM uploads, confidentiality switches, and archive controls (propagating right into `/portal` and live AI search).
- **Wrap:** Point to [TECHNICAL_NOTE.md](./TECHNICAL_NOTE.md) and open the floor for Q&A.
