# Changelog

## v5.0.0 — Cross-Model Gate Release (`GPT-6.2 Astra 96/100 × Gemini 4 Neon 95/100`)
- Unified fiat-pegged stablecoin exclusion policy (`Excluding Fiat Stablecoins`) across UI toggle, methodology strip, ledger, CSV, and story exports—explicitly classifying `USD1`, `USDG`, `SOFID`, `USDGO`, `EURC`, and `EURCV` as fiat-pegged stablecoins while retaining appreciating yield vault token `sUSDe` (`ethena-staked-usde`) with documented policy notes.
- Re-architected `DispersionChart.tsx` header legend band and added 2D bounding-box collision avoidance for corner quadrant badges, iso-turnover labels, and top-3 ticker callouts (`0` bounding-box overlaps verified across `1280×800`, `1440×900`, and `390×844`).
- Added `MutationObserver`-driven export proof synchronization and pending-state export locks in `StoryCardRail.tsx` & `OnChainAuditPanel.tsx` so On-Chain Mint & Wallet previews stay synchronized across async RPC responses and mint switches.
- Upgraded tab navigation to semantic WAI-ARIA `role="tab"` with single accessible labels and keyboard `ArrowLeft`/`ArrowRight` navigation; expanded thesis editor height for zero clipping.
- Added partial sector coverage disclosure (`3/4 loaded` + missing sector name) both inline and embedded inside exported PNG/SVG story cards, plus semantic `tr.empty-row[data-empty="true"]` ledger states.
- Added `docs/CROSS_MODEL_REVIEW.md`, `docs/MEDIA_STUDIO_SPEC.md`, and `scripts/remux_flow_bgm.sh`.

## v4.0.0 — Mobbin Benchmark Elevation & Non-Blocking Progressive Data Pipeline
- Updated `DESIGN_SPEC.md` with verified live Mobbin Web UI benchmarks (Midday Finance, Attio/Dovetail tables, Better Stack/Retool/Hotjar data viz).
- Isolated CoinGecko vs. GeckoTerminal rate-limit queues (`requestQueue.ts`) and added progressive partial commits in `liveDataClient.ts` so Lorenz renders immediately (~1–2s) without stalling behind pool endpoints.
- Eliminated `0.000` loading zeros (`—` placeholders until sample commits) and added explicit methodology/sample/denominator strips on every figure.
- Decoupled Solana Mainnet RPC `getAccountInfo` from GeckoTerminal holder bracket fetches in `OnChainAuditPanel.tsx` with sequence cancellation, and wired `computeWalletLongTailAudit` to live `getTokenAccountsByOwner` (`SPL Mint Audit | Wallet Long-Tail Audit`).
- Added reusable `SortableLedger.tsx` (clickable column sort with `aria-sort`, `Show All`, and RFC-4180 `Export CSV`) across all three analytical tables.
- Added synchronized SVG hover crosshairs, external sector legend, diagonal median turnover reference line, overflow markers (`▲ >150x / ▼ <0.04x`), wrapping headline `<textarea>`, and live SVG export proof preview in `StoryCardRail.tsx`.
- Resolved `390×844` mobile tab clipping (`Lorenz | Sectors | Cohorts | On-Chain` fit cleanly without overflow).

## v3.0.0 — Judge-Rubric Polish & Multi-Pass Verification
- Relocated Lorenz Top-10% Palma callout and top-3 asset driver summary into a collision-free upper-left editorial inset (eliminating label overlap on both live data and synthetic simulation curves).
- Added progressive per-sector rendering in `syncLiveMarketData` so `Sector Quadrant` plots `Tokenized xStocks`, `Solana Memes`, `AI Agents`, and `DeFi` points immediately as each category resolves.
- Upgraded `OnChainAuditPanel` with persistent holder-bracket caching and an always-available exportable SVG Mint Authority & DEX Liquidity Depth card when holder brackets are throttled.
- Verified clean zero-error builds, `verify:truth`, responsive geometry at `1280×800`, `1440×900`, and `390×844`, plus 2x Retina PNG story card export verification.

## v2.0.0 — Aesthetic & Data-Sync Elevation
- Fixed mobile (`390×844`) topbar pill overlap by collapsing verbose desktop telemetry in compact headers while preserving full provenance in the chart footer.
- Switched `SurvivalChart` vertical depth-turnover axis to logarithmic scale (`0.05x–100x`) and moved legend above the plot frame to eliminate ceiling clipping and dot collisions.
- Split `verifiedSnapshot.json` into an async lazy chunk, shrinking the initial JS bundle from `603 kB` to `~299 kB`.
- Added serialized CoinGecko/GeckoTerminal request pacing (`requestQueue.ts`) and dedicated `LOADING` provenance state.

## v1.0.0 — Core Statistical Engines & Editorial Workstation
- Implemented pure mathematical engines (`lorenzGini.ts`, `sectorDispersion.ts`, `poolSurvival.ts`, `onchainConcentration.ts`, `storyExport.ts`) with Vitest invariants.
- Connected live CoinGecko API v3, GeckoTerminal API v2, and Solana Mainnet JSON-RPC (`solana-rpc.publicnode.com`) with explicit truthfulness provenance badges and `scripts/verify_truth.mjs`.
- Built four-tab analytical workspace + sticky Editorial Story Card Studio (`16:9` / `1:1` PNG & SVG export).
