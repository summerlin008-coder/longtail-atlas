import type { MarketAsset, SolanaPoolRecord } from '../engine/types';

/**
 * Deterministic Pareto-alpha synthetic stress model.
 * ONLY activated when the user explicitly selects "Deterministic Simulation Sandbox".
 * Never masquerades as live CoinGecko or Solana RPC telemetry.
 */
export function generateDeterministicParetoSimulation(params: {
  alpha: number;
  count: number;
}): {
  ecosystem: MarketAsset[];
  sectorAssets: MarketAsset[];
  pools: SolanaPoolRecord[];
} {
  const alpha = Math.max(0.7, Math.min(2.5, params.alpha));
  const n = Math.max(20, Math.min(80, params.count));

  const ecosystem: MarketAsset[] = Array.from({ length: n }, (_, idx) => {
    const rank = idx + 1;
    const fdvUsd = 3.2e10 / Math.pow(rank, alpha);
    const turnover = 0.04 + 0.32 * Math.exp(-idx / 12);
    const volume24hUsd = fdvUsd * turnover;
    const floatPct = Math.min(1, 0.25 + 0.015 * idx);
    return {
      id: `sim-asset-${rank}`,
      symbol: `SIM${rank}`,
      name: `Synthetic Asset #${rank} (α=${alpha.toFixed(2)})`,
      sector: 'ecosystem',
      priceUsd: Math.max(0.001, 100 / Math.pow(rank, 0.85)),
      marketCapUsd: fdvUsd * floatPct,
      fdvUsd,
      volume24hUsd,
      priceChange24hPct: ((idx % 7) - 3) * 2.4,
      isGlobalStablecoin: false,
    };
  });

  const sectors: Array<'defi' | 'meme' | 'ai' | 'tokenized_stocks'> = [
    'defi',
    'meme',
    'ai',
    'tokenized_stocks',
  ];

  const sectorAssets: MarketAsset[] = [];
  sectors.forEach((sec, sIdx) => {
    for (let i = 0; i < 12; i++) {
      const rank = i + 1;
      const baseScale =
        sec === 'defi' ? 4e9 : sec === 'meme' ? 8e8 : sec === 'ai' ? 1.2e9 : 3e8;
      const fdvUsd = baseScale / Math.pow(rank, alpha * (0.85 + sIdx * 0.1));
      const baseTurn =
        sec === 'meme' ? 0.55 : sec === 'tokenized_stocks' ? 0.18 : sec === 'ai' ? 0.28 : 0.12;
      const volume24hUsd = fdvUsd * Math.max(0.01, baseTurn / Math.pow(rank, 0.35));
      sectorAssets.push({
        id: `sim-${sec}-${rank}`,
        symbol: `${sec.slice(0, 2).toUpperCase()}${rank}`,
        name: `Sim ${sec} #${rank}`,
        sector: sec,
        priceUsd: Math.max(0.01, 50 / rank),
        marketCapUsd: fdvUsd * (sec === 'tokenized_stocks' ? 0.4 : 0.65),
        fdvUsd,
        volume24hUsd,
        priceChange24hPct: ((i + sIdx) % 5 - 2) * 3.1,
      });
    }
  });

  const agePresets = [2, 4, 12, 22, 45, 110, 240, 420];
  const pools: SolanaPoolRecord[] = Array.from({ length: 24 }, (_, idx) => {
    const ageDays = agePresets[idx % agePresets.length] + (idx % 3);
    const reserveUsd = 40_000 * Math.pow(ageDays + 1, 0.78);
    const volume24hUsd = reserveUsd * (ageDays < 7 ? 3.4 : ageDays < 30 ? 1.8 : 0.85);
    const totalTx = Math.round(600 + volume24hUsd / 350);
    const buys24h = Math.round(totalTx * (0.48 + ((idx % 5) - 2) * 0.04));
    const sells24h = Math.max(1, totalTx - buys24h);
    const uniqueTraders24h = Math.round(totalTx * (ageDays < 7 ? 0.19 : ageDays < 30 ? 0.32 : 0.48));
    return {
      id: `sim-pool-${idx}`,
      address: `SimPool${String(idx + 1).padStart(36, '1')}`,
      name: `SIM${idx + 1} / USDC`,
      dexName: idx % 3 === 0 ? 'Raydium' : idx % 3 === 1 ? 'Orca' : 'Meteora',
      baseSymbol: `SIM${idx + 1}`,
      baseMint: `SimMint${String(idx + 1).padStart(36, '1')}`,
      quoteSymbol: 'USDC',
      createdAtIso: new Date(Date.now() - ageDays * 86_400_000).toISOString(),
      ageDays,
      reserveUsd,
      fdvUsd: reserveUsd * 12,
      marketCapUsd: reserveUsd * 8,
      volume24hUsd,
      buys24h,
      sells24h,
      buyers24h: Math.round(uniqueTraders24h * 0.6),
      sellers24h: Math.round(uniqueTraders24h * 0.55),
      uniqueTraders24h,
      priceChange24hPct: ((idx % 7) - 3) * 4.5,
    };
  });

  return { ecosystem, sectorAssets, pools };
}
