import { quantile } from './sectorDispersion';
import type {
  BoxPlotStats,
  CohortId,
  EnrichedPool,
  SolanaPoolRecord,
  SurvivalCohortSummary,
} from './types';

export const COHORT_META: Record<CohortId, { label: string }> = {
  lt7d: { label: '< 7 days' },
  d7to30: { label: '7–30 days' },
  d30to180: { label: '30–180 days' },
  gt180d: { label: '180+ days' },
};

export function assignAgeCohort(ageDays: number): CohortId {
  if (!Number.isFinite(ageDays) || ageDays < 7) return 'lt7d';
  if (ageDays < 30) return 'd7to30';
  if (ageDays < 180) return 'd30to180';
  return 'gt180d';
}

export function computeBoxPlotStats(values: number[]): BoxPlotStats {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) {
    return { min: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, max: 0 };
  }
  return {
    min: clean[0],
    p10: quantile(clean, 0.1),
    p25: quantile(clean, 0.25),
    p50: quantile(clean, 0.5),
    p75: quantile(clean, 0.75),
    p90: quantile(clean, 0.9),
    max: clean[clean.length - 1],
  };
}

export function enrichPools(pools: SolanaPoolRecord[]): EnrichedPool[] {
  return pools.map((p) => {
    const totalTx = p.buys24h + p.sells24h;
    const buySellAsymmetry =
      totalTx > 0 ? Math.max(-1, Math.min(1, (p.buys24h - p.sells24h) / totalTx)) : 0;
    const traderUniqueness =
      totalTx > 0 ? Math.max(0, Math.min(1, p.uniqueTraders24h / totalTx)) : 0;
    const depthTurnover = p.reserveUsd > 0 ? p.volume24hUsd / p.reserveUsd : 0;

    return {
      ...p,
      cohort: assignAgeCohort(p.ageDays),
      buySellAsymmetry,
      traderUniqueness,
      depthTurnover,
    };
  });
}

export function computeSurvivalCohorts(pools: EnrichedPool[]): SurvivalCohortSummary[] {
  const order: CohortId[] = ['lt7d', 'd7to30', 'd30to180', 'gt180d'];
  return order.map((cohort) => {
    const rows = pools.filter((p) => p.cohort === cohort);
    const label = COHORT_META[cohort].label;
    if (rows.length === 0) {
      const emptyBox = computeBoxPlotStats([]);
      return {
        cohort,
        label,
        count: 0,
        medianVolumeUsd: 0,
        medianReserveUsd: 0,
        medianDepthTurnover: 0,
        medianTraderUniqueness: 0,
        medianBuySellAsymmetry: 0,
        boxDepthTurnover: emptyBox,
        boxTraderUniqueness: emptyBox,
      };
    }

    const vols = rows.map((r) => r.volume24hUsd).sort((a, b) => a - b);
    const reserves = rows.map((r) => r.reserveUsd).sort((a, b) => a - b);
    const turnovers = rows.map((r) => r.depthTurnover).sort((a, b) => a - b);
    const uniq = rows.map((r) => r.traderUniqueness).sort((a, b) => a - b);
    const asym = rows.map((r) => r.buySellAsymmetry).sort((a, b) => a - b);

    return {
      cohort,
      label,
      count: rows.length,
      medianVolumeUsd: quantile(vols, 0.5),
      medianReserveUsd: quantile(reserves, 0.5),
      medianDepthTurnover: quantile(turnovers, 0.5),
      medianTraderUniqueness: quantile(uniq, 0.5),
      medianBuySellAsymmetry: quantile(asym, 0.5),
      boxDepthTurnover: computeBoxPlotStats(turnovers),
      boxTraderUniqueness: computeBoxPlotStats(uniq),
    };
  });
}
