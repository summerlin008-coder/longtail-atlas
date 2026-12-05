# DESIGN_SPEC.md — LongTail Atlas

## 1. Visual Direction & Benchmarks
- **Product Identity**: *LongTail Atlas* — Interactive Data Journalism & Solana Market Structure Atlas Studio for researchers, economists, and crypto media creators.
- **Public Visual Benchmarks**:
  - **Our World in Data Grapher** (`ref_owid_grapher.png`): Authoritative editorial chart frame, serif figure headlines paired with clean tabular sans controls, integrated chart-mode switcher (`Chart | Dispersion | Survival | On-Chain`), right-hand searchable ranking inspector, and inline export attribution badge.
  - **Artemis Terminal** (`ref_artemis.png`): Compact single-line utility top bar (`52px`), crisp `1px` hairline structural borders instead of drop-shadow card walls, neutral tonal contrast for active pills and input wells.
  - **Superteam × CoinGecko Long Tail** (`ref_superteam_longtail.png`): Crisp white editorial grid aesthetic paired with authoritative CoinGecko attribution.

## 2. Color Tokens (Strictly 6 Named Tokens)
| Token | Hex | Semantic Role |
|---|---|---|
| `--bg-canvas` | `#F6F8FA` | Editorial newsprint / analytical desk canvas |
| `--bg-surface` | `#FFFFFF` | Primary chart sheet, export card frame, and inspector rail |
| `--bg-well` | `#EEF2F6` | Input wells, table header strip, inactive segment tracks |
| `--border-hairline` | `#D8E0E8` | Structural `1px` dividers and chart axis hairlines (zero heavy shadows) |
| `--ink-primary` | `#0F172A` | Primary figure headlines, axis ticks, and active values |
| `--ink-muted` | `#526072` | Secondary annotations, methodology notes, axis subtitles |
| `--accent-atlas` | `#0E7C66` | Primary CTA, Lorenz curve stroke, organic liquidity emphasis |
| `--accent-cobalt` | `#1D4ED8` | Perfect-equality diagonal, sector benchmark, secondary comparison series |
| `--accent-amber` | `#B45309` | Concentration alert, negative divergence, simulation / rate-limit notice |

## 3. Typography & Numeric Discipline
- **Editorial Display / Figure Titles**: `'Newsreader', 'Georgia', serif` (used strictly for the primary chart headline and story card title so the workspace reads like *FT / Economist* data journalism).
- **UI & Analytical Labels**: `'Inter', system-ui, -apple-system, sans-serif` (sentence case, plain active verbs).
- **Monospace & Telemetry**: `'JetBrains Mono', ui-monospace, monospace` for Solana mints, timestamps, slot heights, and tabular columns.
- **Mandatory Numeric Rule**: Every percentage, Gini, Palma, HHI, USD market cap, FDV, 24h volume, turnover ratio, and slot height MUST apply `font-variant-numeric: tabular-nums`.

## 4. Layout & Wireframe
- **Desktop (`>= 1024px`)**:
  - Single-row `52px` sticky utility header (`Brand + Title | Live Provenance Pill | CoinGecko/RPC Settings | Export Story Card CTA`).
  - Workspace split: `grid-template-columns: minmax(0, 1fr) 360px` (`min-width: 0; overflow: hidden` on the primary column to prevent table/SVG horizontal blowout).
  - Primary Column (`minmax(0, 1fr)`):
    1. **View Mode Switcher & Methodology Controls** (Lorenz & Gini | Sector Quadrant | Pool Survival | On-Chain Concentration) + `Exclude Global Stablecoins` toggle + `Sample Depth` selector.
    2. **Focal Chart Sheet** (`#FFFFFF`, `1px solid #D8E0E8`, `6px` radius): Figure title, subtitle thesis sentence, key summary KPI strip (max 4 metrics inline inside the chart header), interactive SVG visualization with hover crosshair/tooltip, and bottom provenance bar (`Data by CoinGecko API · GeckoTerminal · Solana Mainnet RPC · UTC Timestamp`).
    3. **Sortable Long-Tail Ledger** below the chart sheet: compact search filter + tabular breakdown of the active cohort.
  - Sticky Right Inspector Rail (`360px`, `position: sticky; top: 68px`):
    - **Editorial Story Card Studio**: Editable chart headline & thesis caption, aspect preset (`X / Twitter 16:9` vs `Square 1:1`), live preview of attribution watermark (`Data by CoinGecko API`), and 1-click **Export PNG (2x)** / **Export SVG** / **Copy Summary Thread** buttons.
    - **Selected Asset / Cohort Micro-Inspector**: Click any point/row on the chart to inspect its exact Turnover/FDV ratio, liquidity concentration rank, and 1-click live Solana SPL Mint Holder Gini query.
- **Mobile (`390px`)**: Single-column vertical stack, horizontally scrollable segmented tabs if needed without breaking `scrollWidth <= innerWidth`, chart SVG scales smoothly via `viewBox` with touch-friendly tooltips.

## 5. Anti-AI-Slop & Truthfulness Rules
1. Zero shadowed card walls (`box-shadow` omitted on data panels).
2. Zero purple/cyan gradients or decorative glowing blurs.
3. Zero ALL-CAPS eyebrow labels above every card heading.
4. Zero `→` suffixes on CTA buttons; use clear verb phrases (`Export PNG Card`, `Run Mint Gini Audit`, `Retry Live Sync`).
5. Zero fabricated fallback arrays disguised as live data: `LIVE COINGECKO API` / `LIVE GECKOTERMINAL + SOLANA RPC` vs `RATE LIMITED (HTTP 429)` / `VERIFIED CAPTURED SNAPSHOT (Explicit User Load)` / `DETERMINISTIC SIMULATION ONLY`.
