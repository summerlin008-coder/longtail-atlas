import { computeLorenzAnalysis } from './lorenzGini';
import type {
  EnrichedPool,
  MarketAsset,
  MintConcentrationAnalysis,
  TokenHolderAccount,
  WalletHolding,
  WalletLongTailAudit,
} from './types';

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaAddress(address: string): boolean {
  return BASE58_RE.test(address.trim());
}

export function computeMintConcentration(params: {
  mint: string;
  symbol?: string;
  slot?: number;
  fetchedAtIso: string;
  totalSupplyUi: number;
  decimals: number;
  largestAccounts: Array<{ address: string; uiAmount: number }>;
}): MintConcentrationAnalysis {
  const cleanSupply =
    Number.isFinite(params.totalSupplyUi) && params.totalSupplyUi > 0
      ? params.totalSupplyUi
      : 0;

  const sorted = [...params.largestAccounts]
    .filter((a) => Number.isFinite(a.uiAmount) && a.uiAmount > 0)
    .sort((a, b) => b.uiAmount - a.uiAmount)
    .slice(0, 20);

  const denominator =
    cleanSupply > 0 ? cleanSupply : sorted.reduce((s, a) => s + a.uiAmount, 0);

  const accounts: TokenHolderAccount[] = sorted.map((a) => ({
    address: a.address,
    uiAmount: a.uiAmount,
    pctOfSupply: denominator > 0 ? Math.min(100, (a.uiAmount / denominator) * 100) : 0,
  }));

  const sumTop = (k: number) =>
    Math.min(
      100,
      accounts.slice(0, k).reduce((s, a) => s + a.pctOfSupply, 0),
    );

  const lorenzTop20 = computeLorenzAnalysis(
    accounts.map((a) => ({
      label: a.address.slice(0, 6) + '…' + a.address.slice(-4),
      symbol: params.symbol ?? 'SPL',
      value: a.uiAmount,
    })),
  );

  return {
    mint: params.mint.trim(),
    symbol: params.symbol,
    slot: params.slot,
    fetchedAtIso: params.fetchedAtIso,
    totalSupplyUi: cleanSupply,
    decimals: params.decimals,
    top1Pct: sumTop(1),
    top10Pct: sumTop(10),
    top20Pct: sumTop(20),
    top20Gini: lorenzTop20.gini,
    top20Hhi: lorenzTop20.hhi,
    accounts,
  };
}

export function computeWalletLongTailAudit(params: {
  owner: string;
  slot: number;
  fetchedAtIso: string;
  rawAccounts: Array<{ mint: string; uiAmount: number; decimals: number }>;
  ecosystemRankedAssets: MarketAsset[];
  pools: EnrichedPool[];
}): WalletLongTailAudit {
  const top10Ids = new Set(
    [...params.ecosystemRankedAssets]
      .sort((a, b) => b.marketCapUsd - a.marketCapUsd)
      .slice(0, 10)
      .map((a) => a.mintAddress?.toLowerCase())
      .filter(Boolean),
  );

  const poolByMint = new Map<string, EnrichedPool>();
  for (const pool of params.pools) {
    if (!poolByMint.has(pool.baseMint)) {
      poolByMint.set(pool.baseMint, pool);
    }
  }

  const assetByMint = new Map<string, MarketAsset>();
  for (const a of params.ecosystemRankedAssets) {
    if (a.mintAddress) {
      assetByMint.set(a.mintAddress, a);
    }
  }

  const nonZero = params.rawAccounts.filter((a) => Number.isFinite(a.uiAmount) && a.uiAmount > 0);
  const holdings: WalletHolding[] = nonZero.map((acc) => {
    const matchedAsset = assetByMint.get(acc.mint);
    const matchedPool = poolByMint.get(acc.mint);
    const unitPrice = matchedAsset?.priceUsd ?? 0;
    const estimatedUsdValue = acc.uiAmount * unitPrice;

    let tier: WalletHolding['tier'] = 'Long Tail / Unindexed';
    if (top10Ids.has(acc.mint.toLowerCase())) {
      tier = 'Core (Top 10)';
    } else if (matchedAsset || matchedPool) {
      tier = 'Mid Cap';
    }

    return {
      mint: acc.mint,
      uiAmount: acc.uiAmount,
      decimals: acc.decimals,
      matchedAsset,
      matchedPool,
      estimatedUsdValue,
      tier,
    };
  });

  holdings.sort((a, b) => b.estimatedUsdValue - a.estimatedUsdValue);

  const indexedUsdValue = holdings.reduce((s, h) => s + h.estimatedUsdValue, 0);
  const longTailUsd = holdings
    .filter((h) => h.tier !== 'Core (Top 10)')
    .reduce((s, h) => s + h.estimatedUsdValue, 0);
  const longTailCount = holdings.filter((h) => h.tier !== 'Core (Top 10)').length;

  return {
    owner: params.owner.trim(),
    slot: params.slot,
    fetchedAtIso: params.fetchedAtIso,
    totalTokenAccounts: holdings.length,
    indexedUsdValue,
    longTailUsdShare: indexedUsdValue > 0 ? (longTailUsd / indexedUsdValue) * 100 : 0,
    longTailCountShare: holdings.length > 0 ? (longTailCount / holdings.length) * 100 : 0,
    holdings,
  };
}
