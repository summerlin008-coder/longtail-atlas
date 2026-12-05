#!/usr/bin/env bash
set -euo pipefail

# One-click upgrade script to swap fallback OpenAI TTS / Remotion-FFmpeg media
# with native Google Gemini Media (Lyria 3.5 BGM, Gemini Omni 1.2 Flash video,
# and Gemini 3.8 Flash TTS voiceover) once GEMINI_API_KEY is configured.

GEMINI_BIN="${GEMINI_BIN:-$HOME/.local/bin/gemini-api}"
OUT_DIR="${1:-./media-upgrade}"
mkdir -p "$OUT_DIR"

if ! command -v "$GEMINI_BIN" >/dev/null 2>&1; then
  echo "Error: gemini-api CLI not found at $GEMINI_BIN"
  exit 1
fi

if [ -z "${GEMINI_API_KEY:-}" ]; then
  if "$GEMINI_BIN" whoami 2>/dev/null | grep -q "not set"; then
    echo "GEMINI_API_KEY is not configured. Export GEMINI_API_KEY or run: $GEMINI_BIN configure --api-key YOUR_KEY"
    exit 1
  fi
fi

echo "[1/4] Generating original editorial underscore music via Lyria 3.5..."
MUSIC_PATH=$("$GEMINI_BIN" music "Minimalist documentary financial newsroom ambient underscore, subtle plucked cello pulse and warm Rhodes chords, steady 96 BPM, no vocals" -m lyria-3.5 --out "$OUT_DIR/longtail_atlas_bgm.wav")
echo "  -> $MUSIC_PATH"

echo "[2/4] Generating multi-speaker / narrator voiceover via Gemini 3.8 Flash TTS..."
TTS_PATH=$("$GEMINI_BIN" tts "Welcome to LongTail Atlas, an interactive Solana market structure and data journalism studio powered by CoinGecko API and Solana Mainnet RPC." -m gemini-3.8-flash-tts --voice Kore --out "$OUT_DIR/intro_narration.wav")
echo "  -> $TTS_PATH"

echo "[3/4] Generating 16:9 cartographic intro motion clip via Gemini Omni 1.2 Flash..."
VID_ID=$("$GEMINI_BIN" video "Clean minimalist editorial data visualization of glowing emerald and cobalt topographic contour lines tracing a financial Lorenz curve across a crisp alabaster newsprint grid, slow camera pan, documentary style" -m gemini-omni-1.2-flash --aspect-ratio 16:9 --resolution 1080p --async)
"$GEMINI_BIN" video --resume "$VID_ID" --out "$OUT_DIR/atlas_intro_broll.mp4"

echo "[4/4] Generating 4K editorial cover illustration via Nano Banana 2.1..."
COVER_PATH=$("$GEMINI_BIN" image "Editorial broadsheet cover art showing a precision cartographic compass and emerald Lorenz liquidity curve on crisp architectural newsprint grid, zero text" -m gemini-nano-banana-2.1 --aspect-ratio 16:9 --image-size 2K --out "$OUT_DIR/atlas_cover_2k.png")
echo "  -> $COVER_PATH"

echo "Gemini media assets generated inside $OUT_DIR. Ready to mux into final demo video."
