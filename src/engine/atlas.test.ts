import { describe, expect, it } from 'vitest';
import {
  computeLorenzAnalysis,
  evaluateLorenzAt,
  filterAssetsForMethodology,
  isGlobalStablecoinAsset,
  STABLECOIN_POLICY_NOTES,
} from './lorenzGini';
import {
  classifyQuadrant,
  computeSectorDispersion,
  computeSpearmanCorrelation,
  quantile,
} from './sectorDispersion';
import {
  assignAgeCohort,
  computeBoxPlotStats,
  computeSurvivalCohorts,
  enrichPools,
} from './poolSurvival';
import {
  computeMintConcentration,
  computeWalletLongTailAudit,
  isValidSolanaAddress,
} from './onchainConcentration';
import { buildEditorialThread, buildPublicationSvgWrapper, formatProvenanceTag } from './storyExport';
import { buildCsvDocument } from './csvExport';
import { resolveVerifiedMint } from '../data/verifiedMints';
import { enqueueCoingeckoRequest, enqueueGeckoterminalRequest } from '../data/requestQueue';
import type { MarketAsset, SolanaPoolRecord } from './types';

describe('Lorenz & Gini Concentration Engine', () => {
  it('yields Gini = 0 and HHI = 10000/N for perfectly equal weights', () => {
    const res = computeLorenzAnalysis([
      { label: 'A', symbol: 'A', value: 100 },
      { label: 'B', symbol: 'B', value: 100 },
      { label: 'C', symbol: 'C', value: 100 },
      { label: 'D', symbol: 'D', value: 100 },
    ]);
    expect(res.gini).toBeCloseTo(0, 8);
    expect(res.hhi).toBeCloseTo(2500, 6);
    expect(res.top10Share).toBeCloseTo(0.1, 6);
    expect(res.bottom50Share).toBeCloseTo(0.5, 6);
    expect(res.nakamoto50Count).toBe(2);
    expect(res.points[res.points.length - 1]).toMatchObject({ popShare: 1, metricShare: 1 });
  });

  it('approaches 1 - 1/N for near-monopoly and remains strictly monotone concave', () => {
    const items = Array.from({ length: 20 }, (_, i) => ({
      label: `Asset ${i}`,
      symbol: `T${i}`,
      value: i === 19 ? 1_000_000 : 1,
    }));
    const res = computeLorenzAnalysis(items);
    expect(res.gini).toBeGreaterThan(0.9);
    expect(res.gini).toBeLessThan(1);
    expect(res.nakamoto50Count).toBe(1);
    expect(res.hhi).toBeGreaterThan(9900);

    // Lorenz curve convexity: cumulative shares and slopes are non-decreasing
    let prevSlope = -1;
    let prevX = 0;
    let prevY = 0;
    for (const pt of res.points) {
      expect(pt.popShare).toBeGreaterThan(prevX);
      expect(pt.metricShare).toBeGreaterThanOrEqual(prevY);
      const slope = (pt.metricShare - prevY) / (pt.popShare - prevX);
      expect(slope).toBeGreaterThanOrEqual(prevSlope - 1e-9);
      prevSlope = slope;
      prevX = pt.popShare;
      prevY = pt.metricShare;
    }
    expect(evaluateLorenzAt(res.points, 0)).toBe(0);
    expect(evaluateLorenzAt(res.points, 1)).toBe(1);
  });

  it('handles empty, single-element, and negative/NaN inputs safely', () => {
    const empty = computeLorenzAnalysis([
      { label: 'Bad1', symbol: 'X', value: -5 },
      { label: 'Bad2', symbol: 'Y', value: Number.NaN },
      { label: 'Zero', symbol: 'Z', value: 0 },
    ]);
    expect(empty.assetCount).toBe(0);
    expect(empty.gini).toBe(0);
    expect(empty.palmaRatio).toBeNull();

    const single = computeLorenzAnalysis([{ label: 'SOL', symbol: 'SOL', value: 500 }]);
    expect(single.assetCount).toBe(1);
    expect(single.gini).toBe(0);
    expect(single.hhi).toBeCloseTo(10000, 6);
    expect(single.nakamoto50Count).toBe(1);
  });

  it('classifies all 7 cited stablecoin/synthetic-dollar IDs and recomputes Lorenz Gini consistently across toggle states', () => {
    const fixture: MarketAsset[] = [
      { id: 'tether', symbol: 'usdt', name: 'Tether', sector: 'ecosystem', priceUsd: 1, marketCapUsd: 170e9, fdvUsd: 178e9, volume24hUsd: 140e9, priceChange24hPct: 0 },
      { id: 'usd-coin', symbol: 'usdc', name: 'USDC', sector: 'ecosystem', priceUsd: 1, marketCapUsd: 68e9, fdvUsd: 68e9, volume24hUsd: 33e9, priceChange24hPct: 0 },
      { id: 'usd1-wlfi', symbol: 'usd1', name: 'USD1', sector: 'ecosystem', priceUsd: 1, marketCapUsd: 2.1e9, fdvUsd: 2.1e9, volume24hUsd: 1.6e9, priceChange24hPct: 0 },
      { id: 'global-dollar', symbol: 'usdg', name: 'Global Dollar', sector: 'ecosystem', priceUsd: 1, marketCapUsd: 2.5e9, fdvUsd: 2.5e9, volume24hUsd: 760e6, priceChange24hPct: 0 },
      { id: 'sofiusd', symbol: 'sofid', name: 'SoFiUSD', sector: 'ecosystem', priceUsd: 1, marketCapUsd: 410e6, fdvUsd: 410e6, volume24hUsd: 420e6, priceChange24hPct: 0 },
      { id: 'usdgo', symbol: 'usdgo', name: 'USDGO', sector: 'ecosystem', priceUsd: 1, marketCapUsd: 950e6, fdvUsd: 950e6, volume24hUsd: 39e6, priceChange24hPct: 0 },
      { id: 'euro-coin', symbol: 'eurc', name: 'EURC', sector: 'ecosystem', priceUsd: 1.08, marketCapUsd: 512e6, fdvUsd: 512e6, volume24hUsd: 95e6, priceChange24hPct: 0.1 },
      { id: 'societe-generale-forge-eurcv', symbol: 'eurcv', name: 'EUR CoinVertible', sector: 'ecosystem', priceUsd: 1.08, marketCapUsd: 185e6, fdvUsd: 185e6, volume24hUsd: 194e6, priceChange24hPct: 0.05 },
      { id: 'ethena-staked-usde', symbol: 'susde', name: 'Ethena Staked USDe', sector: 'ecosystem', priceUsd: 1.26, marketCapUsd: 992e6, fdvUsd: 992e6, volume24hUsd: 42e6, priceChange24hPct: 0 },
      { id: 'solana', symbol: 'sol', name: 'Solana', sector: 'ecosystem', priceUsd: 54, marketCapUsd: 31e9, fdvUsd: 34e9, volume24hUsd: 10e9, priceChange24hPct: -5 },
      { id: 'jupiter-exchange-solana', symbol: 'jup', name: 'Jupiter', sector: 'ecosystem', priceUsd: 0.17, marketCapUsd: 500e6, fdvUsd: 1.7e9, volume24hUsd: 80e6, priceChange24hPct: 4 },
    ];

    expect(isGlobalStablecoinAsset(fixture[0])).toBe(true);
    expect(isGlobalStablecoinAsset(fixture[2])).toBe(true); // usd1-wlfi
    expect(isGlobalStablecoinAsset(fixture[3])).toBe(true); // global-dollar
    expect(isGlobalStablecoinAsset(fixture[4])).toBe(true); // sofiusd
    expect(isGlobalStablecoinAsset(fixture[5])).toBe(true); // usdgo
    expect(isGlobalStablecoinAsset(fixture[6])).toBe(true); // euro-coin
    expect(isGlobalStablecoinAsset(fixture[7])).toBe(true); // eurcv
    expect(isGlobalStablecoinAsset(fixture[8])).toBe(false); // ethena-staked-usde retained
    expect(STABLECOIN_POLICY_NOTES['ethena-staked-usde'].includedWhenExcluded).toBe(true);

    const excludedList = filterAssetsForMethodology(fixture, true);
    expect(excludedList.map((a) => a.id)).toEqual([
      'ethena-staked-usde',
      'solana',
      'jupiter-exchange-solana',
    ]);
    const includedList = filterAssetsForMethodology(fixture, false);
    expect(includedList.length).toBe(11);

    const excludedLorenz = computeLorenzAnalysis(
      excludedList.map((a) => ({ label: a.name, symbol: a.symbol, value: a.volume24hUsd })),
    );
    const includedLorenz = computeLorenzAnalysis(
      includedList.map((a) => ({ label: a.name, symbol: a.symbol, value: a.volume24hUsd })),
    );
    expect(excludedLorenz.assetCount).toBe(3);
    expect(excludedLorenz.totalValue).toBeCloseTo(10_122_000_000, -3);
    expect(excludedLorenz.gini).toBeGreaterThan(0.6);
    expect(includedLorenz.assetCount).toBe(11);
    expect(includedLorenz.gini).not.toBeCloseTo(excludedLorenz.gini, 3);
  });
});

describe('Sector Dispersion & Efficiency Quadrant Engine', () => {
  it('computes exact Spearman rank correlation and quantile bounds', () => {
    expect(computeSpearmanCorrelation([1, 2, 3, 4, 5], [10, 20, 30, 40, 50])).toBeCloseTo(1, 8);
    expect(computeSpearmanCorrelation([1, 2, 3, 4, 5], [50, 40, 30, 20, 10])).toBeCloseTo(-1, 8);
    expect(quantile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(classifyQuadrant(500, 0.4, 200, 0.2)).toBe('High-Velocity Workhorse');
    expect(classifyQuadrant(100, 0.4, 200, 0.2)).toBe('Thin-Float Churn');
    expect(classifyQuadrant(500, 0.05, 200, 0.2)).toBe('Heavy-FDV Dormant');
    expect(classifyQuadrant(100, 0.05, 200, 0.2)).toBe('Illiquid Long Tail');
  });

  it('aggregates sectors without mixing ecosystem-only assets into niche quadrants', () => {
    const assets: MarketAsset[] = [
      { id: 'sol', symbol: 'sol', name: 'Solana', sector: 'ecosystem', priceUsd: 54, marketCapUsd: 30e9, fdvUsd: 34e9, volume24hUsd: 9e9, priceChange24hPct: 1 },
      { id: 'nvdax', symbol: 'nvdax', name: 'NVIDIA xStock', sector: 'tokenized_stocks', priceUsd: 131, marketCapUsd: 118e6, fdvUsd: 242e6, volume24hUsd: 20e6, priceChange24hPct: -2 },
      { id: 'coinx', symbol: 'coinx', name: 'Coinbase xStock', sector: 'tokenized_stocks', priceUsd: 82, marketCapUsd: 9e6, fdvUsd: 86e6, volume24hUsd: 18e6, priceChange24hPct: -4 },
      { id: 'wif', symbol: 'wif', name: 'dogwifhat', sector: 'meme', priceUsd: 0.1, marketCapUsd: 105e6, fdvUsd: 105e6, volume24hUsd: 60e6, priceChange24hPct: -8 },
    ];
    const res = computeSectorDispersion(assets);
    expect(res.allPoints.length).toBe(3);
    const xstocks = res.summaries.find((s) => s.sector === 'tokenized_stocks')!;
    expect(xstocks.count).toBe(2);
    expect(xstocks.medianTurnoverRatio).toBeGreaterThan(0.1);
  });
});

describe('Solana Pool Survival & Microstructure Engine', () => {
  it('enforces bounded buy/sell asymmetry, unique-trader ratio, and quantile ordering', () => {
    const pools: SolanaPoolRecord[] = [
      {
        id: 'p1', address: 'addr1', name: 'NEW / SOL', dexName: 'PumpSwap', baseSymbol: 'NEW',
        baseMint: 'mint1', quoteSymbol: 'SOL', createdAtIso: '2026-12-03T00:00:00Z', ageDays: 2,
        reserveUsd: 25000, fdvUsd: 400000, marketCapUsd: 400000, volume24hUsd: 200000,
        buys24h: 1200, sells24h: 800, buyers24h: 150, sellers24h: 120, uniqueTraders24h: 220, priceChange24hPct: 15,
      },
      {
        id: 'p2', address: 'addr2', name: 'JUP / USDC', dexName: 'Orca', baseSymbol: 'JUP',
        baseMint: 'mint2', quoteSymbol: 'USDC', createdAtIso: '2024-02-01T00:00:00Z', ageDays: 400,
        reserveUsd: 5_000_000, fdvUsd: 1_700_000_000, marketCapUsd: 500_000_000, volume24hUsd: 15_000_000,
        buys24h: 4000, sells24h: 4000, buyers24h: 1800, sellers24h: 1700, uniqueTraders24h: 2800, priceChange24hPct: 2,
      },
    ];
    const enriched = enrichPools(pools);
    expect(enriched[0].cohort).toBe('lt7d');
    expect(enriched[1].cohort).toBe('gt180d');
    expect(enriched[0].buySellAsymmetry).toBeCloseTo(0.2, 6);
    expect(enriched[0].traderUniqueness).toBeCloseTo(220 / 2000, 6);
    expect(enriched[0].depthTurnover).toBeCloseTo(8, 6);

    const cohorts = computeSurvivalCohorts(enriched);
    const newborn = cohorts.find((c) => c.cohort === 'lt7d')!;
    expect(newborn.boxDepthTurnover.min).toBeLessThanOrEqual(newborn.boxDepthTurnover.p50);
    expect(newborn.boxDepthTurnover.p50).toBeLessThanOrEqual(newborn.boxDepthTurnover.max);
    expect(assignAgeCohort(15)).toBe('d7to30');
    expect(assignAgeCohort(90)).toBe('d30to180');
    const box = computeBoxPlotStats([5, 1, 9, 3, 7]);
    expect(box.min).toBe(1);
    expect(box.p50).toBe(5);
    expect(box.max).toBe(9);
  });
});

describe('On-Chain SPL Mint Concentration & Story Export Engine', () => {
  it('validates Base58 Solana addresses and computes bounded holder Gini & Top-N share', () => {
    expect(isValidSolanaAddress('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN')).toBe(true);
    expect(isValidSolanaAddress('0x12345')).toBe(false);

    const mintRes = computeMintConcentration({
      mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
      symbol: 'JUP',
      slot: 477791302,
      fetchedAtIso: '2026-12-05T13:20:00Z',
      totalSupplyUi: 1000,
      decimals: 6,
      largestAccounts: [
        { address: 'Holder1111111111111111111111111111111111111', uiAmount: 400 },
        { address: 'Holder2222222222222222222222222222222222222', uiAmount: 200 },
        { address: 'Holder3333333333333333333333333333333333333', uiAmount: 100 },
      ],
    });
    expect(mintRes.top1Pct).toBeCloseTo(40, 5);
    expect(mintRes.top10Pct).toBeCloseTo(70, 5);
    expect(mintRes.top20Pct).toBeCloseTo(70, 5);
    expect(mintRes.top20Gini).toBeGreaterThan(0.2);
    expect(mintRes.top20Gini).toBeLessThan(1);

    const walletAudit = computeWalletLongTailAudit({
      owner: 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg',
      slot: 477791302,
      fetchedAtIso: '2026-12-05T13:20:00Z',
      rawAccounts: [
        { mint: 'CoreMint1111111111111111111111111111111111', uiAmount: 10, decimals: 9 },
        { mint: 'TailMint1111111111111111111111111111111111', uiAmount: 100, decimals: 6 },
      ],
      ecosystemRankedAssets: [
        { id: 'sol', symbol: 'sol', name: 'Solana', sector: 'ecosystem', priceUsd: 50, marketCapUsd: 30e9, fdvUsd: 34e9, volume24hUsd: 9e9, priceChange24hPct: 0, mintAddress: 'CoreMint1111111111111111111111111111111111' },
      ],
      pools: [],
    });
    expect(walletAudit.totalTokenAccounts).toBe(2);
    expect(walletAudit.longTailCountShare).toBeCloseTo(50, 5);
  });

  it('embeds mandatory CoinGecko attribution and provenance in SVG & editorial export', () => {
    const svg = buildPublicationSvgWrapper({
      chartSvgInner: '<circle cx="100" cy="100" r="40" fill="#0E7C66" />',
      viewBoxWidth: 800,
      viewBoxHeight: 440,
      headline: 'Solana Liquidity Gini',
      subtitle: 'Top 10% control 91% of volume',
      provenanceLine: formatProvenanceTag('LIVE_API', '2026-12-05T13:20:00Z', 477791302),
      cardAspect: '16:9',
    });
    expect(svg).toContain('Data by CoinGecko API');
    expect(svg).toContain('477,791,302');
    expect(svg).toContain('2026-12-05 13:20:00 UTC');

    const thread = buildEditorialThread({
      activeTab: 'lorenz',
      headline: 'Headline',
      thesis: 'Thesis',
      provenanceLabel: 'LIVE',
      lorenz: computeLorenzAnalysis([{ label: 'SOL', symbol: 'SOL', value: 100 }]),
      sectors: [],
      cohorts: [],
      excludeStablecoins: true,
    });
    expect(thread).toContain('Data by CoinGecko API');

    const squareSvg = buildPublicationSvgWrapper({
      chartSvgInner: '<rect width="10" height="10" />',
      viewBoxWidth: 760,
      viewBoxHeight: 420,
      headline: 'Stocks & DeFi <Test> Multi-Line Headline Verification for Publication Export Studio',
      subtitle: 'Escaped & Verified',
      methodologyNote: 'Sample: n=74 assets · Excl. stablecoins',
      provenanceLine: 'LIVE',
      cardAspect: '1:1',
    });
    expect(squareSvg).toContain('width="1200" height="1200"');
    expect(squareSvg).toContain('&lt;Test&gt;');
    expect(squareSvg).toContain('Sample: n=74 assets');
  });

  it('builds RFC-4180 CSV documents, resolves verified mints strictly, and isolates API queues', async () => {
    const csv = buildCsvDocument({
      provenanceComment: 'Test Export · Data by CoinGecko API',
      headers: ['Asset', 'Volume'],
      rows: [
        ['Solana, "SOL"', 1000],
        ['Jupiter', 250],
      ],
    });
    expect(csv).toContain('# Test Export');
    expect(csv).toContain('"Solana, ""SOL""",1000');

    expect(
      resolveVerifiedMint({ id: 'jupiter-exchange-solana', symbol: 'jup' }, []),
    ).toBe('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN');
    expect(
      resolveVerifiedMint({ id: 'unknown-token', symbol: 'FAKE' }, []),
    ).toBeNull();

    // Queue isolation check: long CoinGecko task does not stall GeckoTerminal channel
    const events: string[] = [];
    const slowCg = enqueueCoingeckoRequest(0, async () => {
      await new Promise((r) => setTimeout(r, 45));
      events.push('cg');
      return 'cg';
    });
    const fastGt = enqueueGeckoterminalRequest(0, async () => {
      events.push('gt');
      return 'gt';
    });
    await Promise.all([slowCg, fastGt]);
    expect(events[0]).toBe('gt');
  });
});
