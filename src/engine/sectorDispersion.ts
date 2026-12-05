import type {
  DispersionPoint,
  MarketAsset,
  QuadrantLabel,
  SectorKey,
  SectorSummary,
} from './types';

export const SECTOR_META: Record<
  SectorKey,
  { label: string; color: string; coingeckoCategory: string }
> = {
  defi: {
    label: 'Solana & DeFi Infrastructure',
    color: '#0E7C66',
    coingeckoCategory: 'decentralized-finance-defi',
  },
  meme: {
    label: 'Solana Meme',
    color: '#B45309',
    coingeckoCategory: 'solana-meme-coins',
  },
  ai: {
    label: 'AI Agents',
    color: '#1D4ED8',
    coingeckoCategory: 'ai-agents',
  },
  tokenized_stocks: {
    label: 'Tokenized Stocks (xStocks)',
    color: '#6D28D9',
    coingeckoCategory: 'xstocks-ecosystem',
  },
};

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const clamped = Math.max(0, Math.min(1, q));
  const pos = (sorted.length - 1) * clamped;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function rankWithTies(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

export function computeSpearmanCorrelation(xs: number[], ys: number[]): number {
  if (xs.length !== ys.length || xs.length < 2) return 0;
  const rx = rankWithTies(xs);
  const ry = rankWithTies(ys);
  const n = xs.length;
  const meanX = (n + 1) / 2;
  const meanY = (n + 1) / 2;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den <= 1e-12) return 0;
  return Math.max(-1, Math.min(1, num / den));
}

export function classifyQuadrant(
  fdvUsd: number,
  turnoverRatio: number,
  fdvThreshold: number,
  turnoverThreshold: number,
): QuadrantLabel {
  const highFdv = fdvUsd >= fdvThreshold;
  const highTurn = turnoverRatio >= turnoverThreshold;
  if (highFdv && highTurn) return 'High-Velocity Workhorse';
  if (!highFdv && highTurn) return 'Thin-Float Churn';
  if (highFdv && !highTurn) return 'Heavy-FDV Dormant';
  return 'Illiquid Long Tail';
}

export function computeSectorDispersion(assets: MarketAsset[]): {
  summaries: SectorSummary[];
  allPoints: DispersionPoint[];
  globalMedianFdv: number;
  globalMedianTurnover: number;
} {
  const eligible = assets.filter(
    (a): a is MarketAsset & { sector: SectorKey } =>
      a.sector !== 'ecosystem' &&
      Number.isFinite(a.fdvUsd) &&
      a.fdvUsd > 0 &&
      Number.isFinite(a.volume24hUsd) &&
      a.volume24hUsd > 0,
  );

  if (eligible.length === 0) {
    return {
      summaries: (Object.keys(SECTOR_META) as SectorKey[]).map((sector) => ({
        sector,
        label: SECTOR_META[sector].label,
        color: SECTOR_META[sector].color,
        count: 0,
        totalVolume24h: 0,
        totalFdv: 0,
        medianTurnoverRatio: 0,
        iqrTurnover: [0, 0],
        medianFdvUsd: 0,
        medianVolumeUsd: 0,
        spearmanLogVolFdv: 0,
        points: [],
      })),
      allPoints: [],
      globalMedianFdv: 0,
      globalMedianTurnover: 0,
    };
  }

  const allFdvs = eligible.map((a) => a.fdvUsd).sort((a, b) => a - b);
  const allTurnovers = eligible
    .map((a) => a.volume24hUsd / a.fdvUsd)
    .sort((a, b) => a - b);

  const globalMedianFdv = quantile(allFdvs, 0.5);
  const globalMedianTurnover = quantile(allTurnovers, 0.5);

  const allPoints: DispersionPoint[] = eligible.map((asset) => {
    const turnoverRatio = asset.volume24hUsd / asset.fdvUsd;
    const volToMcapRatio =
      asset.marketCapUsd > 0 ? asset.volume24hUsd / asset.marketCapUsd : turnoverRatio;
    const floatRatio =
      asset.marketCapUsd > 0 && asset.fdvUsd > 0
        ? Math.min(1, asset.marketCapUsd / asset.fdvUsd)
        : null;

    return {
      asset,
      sector: asset.sector,
      log10Fdv: Math.log10(asset.fdvUsd),
      log10Volume: Math.log10(asset.volume24hUsd),
      turnoverRatio,
      volToMcapRatio,
      floatRatio,
      quadrant: classifyQuadrant(
        asset.fdvUsd,
        turnoverRatio,
        globalMedianFdv,
        globalMedianTurnover,
      ),
    };
  });

  const summaries: SectorSummary[] = (Object.keys(SECTOR_META) as SectorKey[]).map((sector) => {
    const pts = allPoints.filter((p) => p.sector === sector);
    const meta = SECTOR_META[sector];
    if (pts.length === 0) {
      return {
        sector,
        label: meta.label,
        color: meta.color,
        count: 0,
        totalVolume24h: 0,
        totalFdv: 0,
        medianTurnoverRatio: 0,
        iqrTurnover: [0, 0],
        medianFdvUsd: 0,
        medianVolumeUsd: 0,
        spearmanLogVolFdv: 0,
        points: [],
      };
    }

    const sortedTurn = pts.map((p) => p.turnoverRatio).sort((a, b) => a - b);
    const sortedFdv = pts.map((p) => p.asset.fdvUsd).sort((a, b) => a - b);
    const sortedVol = pts.map((p) => p.asset.volume24hUsd).sort((a, b) => a - b);

    return {
      sector,
      label: meta.label,
      color: meta.color,
      count: pts.length,
      totalVolume24h: pts.reduce((s, p) => s + p.asset.volume24hUsd, 0),
      totalFdv: pts.reduce((s, p) => s + p.asset.fdvUsd, 0),
      medianTurnoverRatio: quantile(sortedTurn, 0.5),
      iqrTurnover: [quantile(sortedTurn, 0.25), quantile(sortedTurn, 0.75)],
      medianFdvUsd: quantile(sortedFdv, 0.5),
      medianVolumeUsd: quantile(sortedVol, 0.5),
      spearmanLogVolFdv: computeSpearmanCorrelation(
        pts.map((p) => p.log10Fdv),
        pts.map((p) => p.log10Volume),
      ),
      points: pts,
    };
  });

  return { summaries, allPoints, globalMedianFdv, globalMedianTurnover };
}
