import { isGlobalStablecoinAsset } from '../engine/lorenzGini';
import type { MarketAsset, SectorKey, SolanaPoolRecord } from '../engine/types';

export interface CoinGeckoMarketRow {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  current_price: number | null;
  market_cap: number | null;
  fully_diluted_valuation: number | null;
  total_volume: number | null;
  price_change_percentage_24h: number | null;
}

export interface GeckoTerminalResponse {
  data?: Array<{
    id: string;
    attributes: {
      address: string;
      name: string;
      pool_created_at: string | null;
      fdv_usd: string | null;
      market_cap_usd: string | null;
      reserve_in_usd: string | null;
      price_change_percentage?: { h24?: string | null };
      volume_usd?: { h24?: string | null };
      transactions?: {
        h24?: {
          buys?: number;
          sells?: number;
          buyers?: number;
          sellers?: number;
          unique_traders?: number;
        };
      };
    };
    relationships?: {
      base_token?: { data?: { id: string } };
      quote_token?: { data?: { id: string } };
      dex?: { data?: { id: string } };
    };
  }>;
  included?: Array<{
    id: string;
    type: string;
    attributes?: {
      address?: string;
      name?: string;
      symbol?: string;
    };
  }>;
}

function posNum(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function anyNum(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : 0;
}

export function parseCoinGeckoMarkets(
  rows: CoinGeckoMarketRow[],
  sector: SectorKey | 'ecosystem',
): MarketAsset[] {
  return rows
    .filter((r) => r && r.id && r.symbol)
    .map((r) => {
      const mc = posNum(r.market_cap);
      const fdv = posNum(r.fully_diluted_valuation) || mc;
      const asset: MarketAsset = {
        id: r.id,
        symbol: r.symbol.toLowerCase(),
        name: r.name,
        sector,
        priceUsd: posNum(r.current_price),
        marketCapUsd: mc,
        fdvUsd: fdv,
        volume24hUsd: posNum(r.total_volume),
        priceChange24hPct: anyNum(r.price_change_percentage_24h),
        image: r.image,
      };
      asset.isGlobalStablecoin = isGlobalStablecoinAsset(asset);
      return asset;
    });
}

export function mergeSectorAssets(batches: {
  defi: MarketAsset[];
  meme: MarketAsset[];
  ai: MarketAsset[];
  tokenized_stocks: MarketAsset[];
}): MarketAsset[] {
  // Precedence keeps most specific narrative bucket if coin appears in multiple tags
  const map = new Map<string, MarketAsset>();
  const ordered: MarketAsset[] = [
    ...batches.defi,
    ...batches.meme,
    ...batches.ai,
    ...batches.tokenized_stocks,
  ];
  for (const asset of ordered) {
    map.set(asset.id, asset);
  }
  return Array.from(map.values());
}

export function parseGeckoTerminalPools(
  responses: GeckoTerminalResponse[],
  nowMs = Date.now(),
): SolanaPoolRecord[] {
  const tokenMap = new Map<string, { address: string; symbol: string }>();
  const dexMap = new Map<string, string>();
  const seenPools = new Map<string, SolanaPoolRecord>();

  for (const res of responses) {
    for (const inc of res.included ?? []) {
      if (inc.type === 'token' && inc.attributes) {
        tokenMap.set(inc.id, {
          address: inc.attributes.address ?? '',
          symbol: inc.attributes.symbol ?? '?',
        });
      } else if (inc.type === 'dex' && inc.attributes) {
        dexMap.set(inc.id, inc.attributes.name ?? inc.id);
      }
    }

    for (const p of res.data ?? []) {
      const attr = p.attributes;
      if (!attr || !attr.address) continue;
      if (seenPools.has(attr.address)) continue;

      const baseId = p.relationships?.base_token?.data?.id ?? '';
      const quoteId = p.relationships?.quote_token?.data?.id ?? '';
      const dexId = p.relationships?.dex?.data?.id ?? '';
      const baseToken = tokenMap.get(baseId);
      const quoteToken = tokenMap.get(quoteId);
      const dexName = dexMap.get(dexId) ?? (dexId || 'Solana DEX');

      const createdAtIso = attr.pool_created_at ?? new Date(nowMs).toISOString();
      const createdMs = Date.parse(createdAtIso);
      const ageDays = Number.isFinite(createdMs)
        ? Math.max(0, (nowMs - createdMs) / 86_400_000)
        : 0;

      const h24Tx = attr.transactions?.h24 ?? {};
      const record: SolanaPoolRecord = {
        id: p.id,
        address: attr.address,
        name: attr.name,
        dexName,
        baseSymbol: baseToken?.symbol ?? attr.name.split('/')[0]?.trim() ?? '?',
        baseMint: baseToken?.address ?? '',
        quoteSymbol: quoteToken?.symbol ?? attr.name.split('/')[1]?.trim() ?? '?',
        createdAtIso,
        ageDays,
        reserveUsd: posNum(attr.reserve_in_usd),
        fdvUsd: posNum(attr.fdv_usd),
        marketCapUsd: posNum(attr.market_cap_usd),
        volume24hUsd: posNum(attr.volume_usd?.h24),
        buys24h: posNum(h24Tx.buys),
        sells24h: posNum(h24Tx.sells),
        buyers24h: posNum(h24Tx.buyers),
        sellers24h: posNum(h24Tx.sellers),
        uniqueTraders24h: posNum(h24Tx.unique_traders),
        priceChange24hPct: anyNum(attr.price_change_percentage?.h24),
      };
      seenPools.set(attr.address, record);
    }
  }

  return Array.from(seenPools.values());
}
