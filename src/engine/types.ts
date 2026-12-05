export type DataProvenance =
  | 'LIVE_API'
  | 'CACHED_LIVE'
  | 'VERIFIED_SNAPSHOT'
  | 'SIMULATION'
  | 'ERROR';

export type SectorKey = 'defi' | 'meme' | 'ai' | 'tokenized_stocks';

export type ViewTab = 'lorenz' | 'dispersion' | 'survival' | 'onchain';

export type QuadrantLabel =
  | 'High-Velocity Workhorse'
  | 'Thin-Float Churn'
  | 'Heavy-FDV Dormant'
  | 'Illiquid Long Tail';

export type CohortId = 'lt7d' | 'd7to30' | 'd30to180' | 'gt180d';

export interface MarketAsset {
  id: string;
  symbol: string;
  name: string;
  sector: SectorKey | 'ecosystem';
  priceUsd: number;
  marketCapUsd: number;
  fdvUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  image?: string;
  mintAddress?: string;
  isGlobalStablecoin?: boolean;
}

export interface LorenzPoint {
  popShare: number;
  metricShare: number;
  rank: number;
  label: string;
  symbol: string;
  value: number;
}

export interface LorenzAnalysis {
  points: LorenzPoint[];
  gini: number;
  palmaRatio: number | null;
  nakamoto50Count: number;
  nakamoto50PctOfAssets: number;
  hhi: number;
  top10Share: number;
  bottom40Share: number;
  bottom50Share: number;
  totalValue: number;
  assetCount: number;
}

export interface DispersionPoint {
  asset: MarketAsset;
  sector: SectorKey;
  log10Fdv: number;
  log10Volume: number;
  turnoverRatio: number;
  volToMcapRatio: number;
  floatRatio: number | null;
  quadrant: QuadrantLabel;
}

export interface SectorSummary {
  sector: SectorKey;
  label: string;
  color: string;
  count: number;
  totalVolume24h: number;
  totalFdv: number;
  medianTurnoverRatio: number;
  iqrTurnover: [number, number];
  medianFdvUsd: number;
  medianVolumeUsd: number;
  spearmanLogVolFdv: number;
  points: DispersionPoint[];
}

export interface SolanaPoolRecord {
  id: string;
  address: string;
  name: string;
  dexName: string;
  baseSymbol: string;
  baseMint: string;
  quoteSymbol: string;
  createdAtIso: string;
  ageDays: number;
  reserveUsd: number;
  fdvUsd: number;
  marketCapUsd: number;
  volume24hUsd: number;
  buys24h: number;
  sells24h: number;
  buyers24h: number;
  sellers24h: number;
  uniqueTraders24h: number;
  priceChange24hPct: number;
}

export interface EnrichedPool extends SolanaPoolRecord {
  cohort: CohortId;
  buySellAsymmetry: number;
  traderUniqueness: number;
  depthTurnover: number;
}

export interface BoxPlotStats {
  min: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  max: number;
}

export interface SurvivalCohortSummary {
  cohort: CohortId;
  label: string;
  count: number;
  medianVolumeUsd: number;
  medianReserveUsd: number;
  medianDepthTurnover: number;
  medianTraderUniqueness: number;
  medianBuySellAsymmetry: number;
  boxDepthTurnover: BoxPlotStats;
  boxTraderUniqueness: BoxPlotStats;
}

export interface TokenHolderAccount {
  address: string;
  uiAmount: number;
  pctOfSupply: number;
}

export interface MintConcentrationAnalysis {
  mint: string;
  symbol?: string;
  slot?: number;
  fetchedAtIso: string;
  totalSupplyUi: number;
  decimals: number;
  top1Pct: number;
  top10Pct: number;
  top20Pct: number;
  top20Gini: number;
  top20Hhi: number;
  accounts: TokenHolderAccount[];
}

export interface WalletHolding {
  mint: string;
  uiAmount: number;
  decimals: number;
  matchedAsset?: MarketAsset;
  matchedPool?: EnrichedPool;
  estimatedUsdValue: number;
  tier: 'Core (Top 10)' | 'Mid Cap' | 'Long Tail / Unindexed';
}

export interface WalletLongTailAudit {
  owner: string;
  slot: number;
  fetchedAtIso: string;
  totalTokenAccounts: number;
  indexedUsdValue: number;
  longTailUsdShare: number;
  longTailCountShare: number;
  holdings: WalletHolding[];
}
