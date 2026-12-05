# LongTail Atlas — Media Studio Specification (`Google Flow Music` & `Google AI Studio`)

This specification stages copy-paste-ready creative prompts for desktop **Google Flow Music.app** and **Google AI Studio.app** so studio-grade background music and editorial visuals can be swapped into `longtail-atlas_demo.mp4` once desktop GUI control is idle, without colliding with concurrent sessions.

---

## 1. Google Flow Music.app — Original BGM Prompts

- **Target Track Length**: `100–120 seconds` (trimmed cleanly to match the demo video runtime via `scripts/remux_flow_bgm.sh`)
- **Tempo / Mood**: `94 BPM`, editorial data-journalism documentary underscore, crisp and understated so narrator voiceover stays 100% intelligible.
- **Recommended Prompt**:
  > Minimalist financial documentary and data journalism ambient underscore, subtle muted plucked cello ostinato, warm felt piano chords, soft brushed modular pulse at 94 BPM, clean dry studio mix, zero vocals, calm analytical precision.
- **Alternative Prompt (Slightly Higher Momentum for Chart Transitions)**:
  > Modern quantitative research newsroom underscore, restrained analog marimba ticks, warm Rhodes harmonic pads, gentle upright bass pulse at 96 BPM, spacious headroom for speech narration, no drums overload, no vocals.

After downloading your generated audio (e.g. `~/Downloads/longtail_atlas_flow.mp3` or `.wav`), run:

```bash
./scripts/remux_flow_bgm.sh ~/Downloads/longtail_atlas_flow.wav
```

---

## 2. Google AI Studio.app — Cover Thumbnail, Scene B-Roll & End Card Prompts

### A. Video Cover Thumbnail (`1280×720` / `16:9` — `longtail-atlas_thumbnail.png`)
> Minimalist broadsheet data journalism cover composition on crisp alabaster newsprint (`#F6F8FA`) with fine `#D8E0E8` architectural hairline gridlines. On the right half, subtle translucent emerald (`#0E7C66`) and cobalt (`#1D4ED8`) topographic Lorenz curve contour lines sweep upward cleanly. Crisp editorial visual restraint, zero purple neon gradients, zero text overlays, ultra-sharp vector aesthetic.

### B. Opening B-Roll Motion / Scene Illustration (`16:9`)
> Clean editorial cartographic animation aesthetic: thin emerald (`#0E7C66`) Lorenz inequality curve drawing smoothly across an alabaster (`#FFFFFF`) coordinate grid with cobalt (`#1D4ED8`) dashed equality diagonal and warm amber (`#B45309`) top-decile cutoff marker. Flat Swiss newsroom typography mood, zero glow, zero text clutter.

### C. Closing Brand End Card (`1280×720` / `16:9` — `longtail-atlas_endcard.png`)
> Minimalist newsroom closing slate on `#F6F8FA` alabaster background with a thin top `#0E7C66` emerald accent bar, subtle cartographic contour lines tucked along the bottom-right corner, clean open negative space on the left for crisp typographic attribution (`LongTail Atlas · Data by CoinGecko API · Solana Mainnet RPC`).

---

## 3. Narrated Demo Storyboard (5 Scenes · `< 115s`)

| Scene | Time | UI Choreography | Narration Focus |
|---|---|---|---|
| **1. Cold Open & Gini** | `0:00–0:20` | Live Lorenz & Gini curve (`n=68`, `Gini ~0.86`) + `Excluding Fiat Stablecoins` toggle ON -> OFF -> ON | Introduce LongTail Atlas & why excluding 1:1 fiat stablecoins exposes true Solana-native liquidity concentration |
| **2. Sector Quadrant** | `0:20–0:44` | Switch to `Sector Quadrant`, inspect `xStocks` vs `Memes` vs `AI` vs `DeFi`, hover `NVDAx` / `TRUMP` crosshair | Contrast FDV vs 24h Volume on log-log axes with diagonal median turnover & corner quadrants |
| **3. Pool Age Cohorts** | `0:44–1:04` | Switch to `Pool Cohorts`, inspect `<7d` vs `180+d` boxplots + overflow `▲ >150x` markers, sort ledger & click row | Explain cross-sectional depth turnover & unique-trader breadth across Solana DEX pools |
| **4. Live On-Chain Audit** | `1:04–1:24` | Jump via `Inspect Base Mint On-Chain` / switch to `On-Chain Audit`, run `JUP` -> `BONK` + `Wallet Long-Tail Audit` view | Show decoupled Solana Mainnet RPC `getAccountInfo` slot verification + holder brackets + wallet scan |
| **5. Story Studio & End Card** | `1:24–1:42` | Toggle `16:9` / `1:1` Live Export Proof, click `Export CSV` & `Export PNG (2x)`, fade into 5s End Card | Highlight publication-ready exports with embedded CoinGecko attribution, UTC timestamp & Solana slot |
