#!/usr/bin/env bash
set -euo pipefail

# One-click BGM remux utility for LongTail Atlas demo video.
# Mixes a generated Google Flow Music track softly (-18 dB) underneath the
# existing narrated voiceover in ../longtail-atlas_demo.mp4 without overwriting
# the source until encoding completes cleanly.

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <bgm_audio_file.mp3|wav> [target_mp4]"
  exit 1
fi

BGM_FILE="$1"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TARGET_MP4="${2:-$REPO_ROOT/../longtail-atlas_demo.mp4}"

if [ ! -f "$BGM_FILE" ]; then
  echo "Error: BGM file not found: $BGM_FILE"
  exit 1
fi

if [ ! -f "$TARGET_MP4" ]; then
  echo "Error: Target demo video not found: $TARGET_MP4"
  exit 1
fi

FFMPEG_BIN="${FFMPEG_BIN:-$(command -v ffmpeg || true)}"
if [ -z "$FFMPEG_BIN" ]; then
  FFMPEG_BIN="$(node -e "try{console.log(require('ffmpeg-static'))}catch{}" 2>/dev/null || true)"
fi
if [ -z "$FFMPEG_BIN" ]; then
  FFMPEG_BIN="$(find "$HOME/.gemini/antigravity/brain" -name ffmpeg -type f 2>/dev/null | head -n 1 || true)"
fi

if [ -z "$FFMPEG_BIN" ] || [ ! -x "$FFMPEG_BIN" ]; then
  echo "Error: ffmpeg binary not found on PATH or in scratch demo-recorder."
  exit 1
fi

TMP_OUT="${TARGET_MP4%.mp4}.bgm_tmp.mp4"
BACKUP_OUT="/tmp/longtail-atlas_pre_bgm_backup.mp4"

# Probe video duration via ffmpeg stderr
DUR_SECS=$({ "$FFMPEG_BIN" -i "$TARGET_MP4" 2>&1 || true; } | sed -n 's/.*Duration: \([0-9]*\):\([0-9]*\):\([0-9.]*\).*/\1 \2 \3/p' | head -n 1 | awk '{printf "%.2f", ($1*3600)+($2*60)+$3}')
FADE_OUT_START=$(awk -v d="${DUR_SECS:-95}" 'BEGIN{s=d-3.2; if(s<1.0)s=1.0; printf "%.2f", s}')

echo "Remuxing '$BGM_FILE' under narration of '$TARGET_MP4' (duration ~${DUR_SECS}s)..."

"$FFMPEG_BIN" -y \
  -i "$TARGET_MP4" \
  -stream_loop -1 -i "$BGM_FILE" \
  -filter_complex "[0:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=1.25,asplit=2[vo_sc][vo_mix];[1:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${DUR_SECS},afade=t=in:st=0:d=1.2,afade=t=out:st=${FADE_OUT_START}:d=3.0,volume=0.14[bgm];[bgm][vo_sc]sidechaincompress=threshold=0.025:ratio=3.5:attack=40:release=350[ducked];[vo_mix][ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]" \
  -map 0:v:0 -map "[aout]" \
  -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart \
  "$TMP_OUT"

cp "$TARGET_MP4" "$BACKUP_OUT"
mv "$TMP_OUT" "$TARGET_MP4"

echo "Done! Updated $TARGET_MP4 with Google Flow BGM (backup saved at $BACKUP_OUT)."
