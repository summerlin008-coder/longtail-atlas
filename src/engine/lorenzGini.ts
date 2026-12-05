import type { LorenzAnalysis, LorenzPoint, MarketAsset } from './types';

const GLOBAL_STABLECOIN_IDS = new Set([
  'tether',
  'usd-coin',
  'dai',
  'first-digital-usd',
  'paypal-usd',
  'ethena-usde',
  'true-usd',
  'usds',
  'usdd',
  'frax',
  'ondo-us-dollar-yield',
]);

const GLOBAL_STABLECOIN_SYMBOLS = new Set([
  'usdt',
  'usdc',
  'dai',
  'fdusd',
  'pyusd',
  'usde',
  'tusd',
  'usds',
  'usdd',
]);

export function isGlobalStablecoinAsset(asset: Pick<MarketAsset, 'id' | 'symbol' | 'isGlobalStablecoin'>): boolean {
  if (asset.isGlobalStablecoin) return true;
  const id = asset.id.toLowerCase();
  const sym = asset.symbol.toLowerCase();
  return GLOBAL_STABLECOIN_IDS.has(id) || GLOBAL_STABLECOIN_SYMBOLS.has(sym);
}

export function filterAssetsForMethodology(
  assets: MarketAsset[],
  excludeGlobalStablecoins: boolean,
): MarketAsset[] {
  if (!excludeGlobalStablecoins) return assets;
  return assets.filter((a) => !isGlobalStablecoinAsset(a));
}

export function evaluateLorenzAt(points: LorenzPoint[], p: number): number {
  if (points.length === 0) return 0;
  if (p <= 0) return 0;
  if (p >= 1) return points[points.length - 1]?.metricShare ?? 1;

  let prevX = 0;
  let prevY = 0;
  for (const pt of points) {
    if (p <= pt.popShare) {
      const span = pt.popShare - prevX;
      if (span <= 0) return pt.metricShare;
      const t = (p - prevX) / span;
      return prevY + t * (pt.metricShare - prevY);
    }
    prevX = pt.popShare;
    prevY = pt.metricShare;
  }
  return 1;
}

export function computeLorenzAnalysis(
  items: Array<{ label: string; symbol: string; value: number }>,
): LorenzAnalysis {
  const valid = items
    .filter((item) => Number.isFinite(item.value) && item.value > 0)
    .sort((a, b) => a.value - b.value);

  const n = valid.length;
  if (n === 0) {
    return {
      points: [],
      gini: 0,
      palmaRatio: null,
      nakamoto50Count: 0,
      nakamoto50PctOfAssets: 0,
      hhi: 0,
      top10Share: 0,
      bottom40Share: 0,
      bottom50Share: 0,
      totalValue: 0,
      assetCount: 0,
    };
  }

  const totalValue = valid.reduce((acc, item) => acc + item.value, 0);
  if (totalValue <= 0) {
    return {
      points: [],
      gini: 0,
      palmaRatio: null,
      nakamoto50Count: 0,
      nakamoto50PctOfAssets: 0,
      hhi: 0,
      top10Share: 0,
      bottom40Share: 0,
      bottom50Share: 0,
      totalValue: 0,
      assetCount: n,
    };
  }

  let cumulative = 0;
  let weightedSum = 0;
  let hhi = 0;

  const points: LorenzPoint[] = valid.map((item, idx) => {
    const i = idx + 1;
    cumulative += item.value;
    weightedSum += (2 * i - n - 1) * item.value;
    const pctShare = (item.value / totalValue) * 100;
    hhi += pctShare * pctShare;

    return {
      popShare: i / n,
      metricShare: Math.min(1, cumulative / totalValue),
      rank: n - idx,
      label: item.label,
      symbol: item.symbol,
      value: item.value,
    };
  });

  // Ensure terminal endpoint locks cleanly to 1.0
  if (points.length > 0) {
    points[points.length - 1].popShare = 1;
    points[points.length - 1].metricShare = 1;
  }

  const rawGini = weightedSum / (n * totalValue);
  const gini = Math.max(0, Math.min(1, rawGini));

  const bottom40Share = evaluateLorenzAt(points, 0.4);
  const bottom50Share = evaluateLorenzAt(points, 0.5);
  const top10Share = Math.max(0, 1 - evaluateLorenzAt(points, 0.9));
  const palmaRatio = bottom40Share > 1e-9 ? top10Share / bottom40Share : null;

  // Nakamoto coefficient: smallest count of largest assets reaching >= 50% of totalValue
  let descCum = 0;
  let nakamoto50Count = 0;
  for (let idx = n - 1; idx >= 0; idx--) {
    descCum += valid[idx].value;
    nakamoto50Count += 1;
    if (descCum >= 0.5 * totalValue - 1e-12) {
      break;
    }
  }

  return {
    points,
    gini,
    palmaRatio,
    nakamoto50Count,
    nakamoto50PctOfAssets: (nakamoto50Count / n) * 100,
    hhi: Math.min(10000, Math.max(0, hhi)),
    top10Share,
    bottom40Share,
    bottom50Share,
    totalValue,
    assetCount: n,
  };
}
