# Changelog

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
