# LongTail Atlas

**Interactive Data Journalism & Solana Market Structure Atlas Studio** built for **Superteam Earn — Long Tail Hackathon (Track 1: Analytics, Data & Media)**, powered by **Data by CoinGecko API**, **GeckoTerminal API**, and **Solana Mainnet RPC**.

LongTail Atlas equips crypto researchers, macro analysts, and media creators with quantitative concentration cartography, cross-sector turnover dispersion analysis, DEX pool survival diagnostics, on-chain SPL mint governance audits, and one-click editorial PNG/SVG story card exports.

![Lorenz & Gini Market Concentration Atlas](docs/screenshots/lorenz-atlas.png)

## Why LongTail Atlas (Not Another Trading Dashboard)

Most Solana dashboards focus on price tickers or swap execution. LongTail Atlas focuses strictly on **market structure economics and publication-grade data journalism**:

1. **Ecosystem Lorenz Curve & Gini Coefficient (`src/engine/lorenzGini.ts`)**: Quantifies how unequal Solana 24-hour liquidity and market capitalization really are via exact discrete Gini, Palma Ratio (Top 10% / Bottom 40%), Nakamoto-50 liquidity count, and HHI concentration—including an explicit **Excluding USDT/USDC** methodological toggle so global multi-chain stablecoins do not distort Solana-native concentration.
2. **Cross-Sector Capital Dispersion & Efficiency Quadrant (`src/engine/sectorDispersion.ts`)**: Contrasts **DeFi Infrastructure**, **Solana Memes**, **AI Agents**, and **Tokenized Stocks (`xStocks`)** on a log–log FDV vs. 24h Volume plane with iso-turnover efficiency diagonals (`1%`, `10%`, `100%`), Spearman rank correlation, and dynamic quadrant classification.
3. **Solana DEX Pool Survival & Microstructure Cohorts (`src/engine/poolSurvival.ts`)**: Stratifies live Solana DEX pools across age cohorts (`<7d`, `7–30d`, `30–180d`, `180+d`) using logarithmic volume/reserve depth boxplots, buy/sell asymmetry, and unique-traders-per-transaction ratios.
4. **On-Chain SPL Mint Audit (`src/engine/onchainConcentration.ts`)**: Pairs live Solana Mainnet RPC `getAccountInfo` mint/freeze authority & supply verification with CoinGecko / GeckoTerminal holder distribution brackets (`Top 10`, `11–20`, `21–40`, `Rest`) and lower-bound holder Gini.
5. **Editorial Story Card Studio (`src/engine/storyExport.ts`)**: Custom figure headlines, thesis captions, X/Twitter `16:9` (`2400×1350`) or `1:1` (`2400×2400`) aspect ratios, one-click Retina PNG & vector SVG downloads, and copyable thread summaries—every export embeds **`Data by CoinGecko API`** and the exact UTC sync timestamp & Solana slot.

| Sector Quadrant (incl. Tokenized xStocks) | Pool Survival & Depth Boxplots | On-Chain SPL Mint Audit |
|---|---|---|
| ![Sector Quadrant](docs/screenshots/sector-quadrant.png) | ![Pool Survival](docs/screenshots/pool-survival.png) | ![On-Chain Mint Audit](docs/screenshots/onchain-mint-audit.png) |

---

## How CoinGecko API Is Used

- **CoinGecko REST API v3 (`/api/v3/coins/markets`)**:
  - `category=solana-ecosystem` powers the Lorenz Curve, Gini, Palma Ratio, Nakamoto-50, and HHI calculations.
  - `category=xstocks-ecosystem`, `solana-meme-coins`, `ai-agents`, and `decentralized-finance-defi` drive cross-sector FDV vs. 24h trading volume dispersion and capital turnover benchmarks.
- **GeckoTerminal On-Chain API v2 (`/api/v2/networks/solana/...`)**:
  - `pools`, `trending_pools`, and `new_pools` (`include=base_token,quote_token,dex`) drive age-cohort survival boxplots, buy/sell asymmetry, and unique-trader breadth metrics.
  - `/tokens/{mint}/info` provides multi-bracket holder concentration (`top_10`, `11_20`, `21_40`, `rest`), holder count, and `gt_score`.
- **Attribution & Rate-Limit Resilience**:
  - All charts, exports, and thread summaries carry mandatory **`Data by CoinGecko API`** attribution and exact UTC fetch timestamps.
  - Requests pass through a serialized pacing queue (`src/data/requestQueue.ts`) with optional Demo (`x-cg-demo-api-key`) or Pro (`x-cg-pro-api-key`) key support, strict `429` error surfacing, explicit user-triggered verified snapshot loading, and an explicitly badged `DETERMINISTIC SIMULATION ONLY` Pareto sandbox.

## How Solana Is Used

- **Live Solana Mainnet JSON-RPC (`src/data/solanaClient.ts`)**:
  - `getEpochInfo` & `getRecentPerformanceSamples` stream live Mainnet slot height, epoch, and non-vote TPS into the studio telemetry bar and chart provenance footers.
  - `getAccountInfo` (`jsonParsed`) verifies any SPL Token or Token-2022 mint's live circulating supply, decimals, `mintAuthority` status, and `freezeAuthority` status directly against Solana Mainnet.
  - Cross-links discovered DEX pools from GeckoTerminal directly into the On-Chain Mint Audit inspector (`Inspect Base Mint On-Chain`).

---

## Quick Start

```bash
npm install
cp .env.example .env   # optional: add VITE_COINGECKO_DEMO_API_KEY or custom VITE_SOLANA_RPC_URL
npm run test           # run Vitest mathematical engine invariants
npm run verify:truth   # run automated truthfulness & secret hygiene guard
npm run build          # type-check & build static bundle for GitHub Pages (dist/)
npm run dev            # launch local development server
```

### Verification & Automated Guards

- `npm run test`: Verifies Gini/Lorenz convexity, discrete bounds, stablecoin exclusion, Spearman rank correlation, pool survival quantiles, Base58 validation, and SVG attribution escaping.
- `npm run verify:truth`: Scans `src/` for placeholder strings, fabricated transaction constants, exposed keys, and mandatory provenance/attribution tags.

---

## Attribution

**Data by CoinGecko API** · On-chain DEX pool & holder telemetry via GeckoTerminal API · Live network slot & SPL mint state via Solana Mainnet RPC.
