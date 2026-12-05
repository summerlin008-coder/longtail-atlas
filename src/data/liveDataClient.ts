import type {
  DataProvenance,
  MarketAsset,
  SolanaPoolRecord,
} from '../engine/types';
import {
  mergeSectorAssets,
  parseCoinGeckoMarkets,
  parseGeckoTerminalPools,
  type CoinGeckoMarketRow,
  type GeckoTerminalResponse,
} from './transformers';
import verifiedSnapshotRaw from './verifiedSnapshot.json';

export interface AtlasDataset {
  provenance: DataProvenance;
  fetchedAtIso: string;
  ecosystem: MarketAsset[];
  sectorAssets: MarketAsset[];
  pools: SolanaPoolRecord[];
  errorMessage?: string;
  partialErrors?: string[];
  snapshotSlot?: number | null;
  snapshotTps?: number | null;
}

export interface ApiSettings {
  coingeckoApiKey: string;
  coingeckoTier: 'public' | 'demo' | 'pro';
  solanaRpcUrl: string;
}

const CACHE_KEY = 'longtail_atlas_live_cache_v1';
const CACHE_TTL_MS = 15 * 60 * 1000;

interface CachedPayload {
  fetchedAtIso: string;
  ecosystem: CoinGeckoMarketRow[];
  sectors: {
    defi: CoinGeckoMarketRow[];
    meme: CoinGeckoMarketRow[];
    ai: CoinGeckoMarketRow[];
    tokenized_stocks: CoinGeckoMarketRow[];
  };
  pools: GeckoTerminalResponse[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildCgHeaders(settings: ApiSettings): { base: string; headers: Record<string, string> } {
  const key = settings.coingeckoApiKey.trim();
  if (key && settings.coingeckoTier === 'pro') {
    return {
      base: 'https://pro-api.coingecko.com/api/v3',
      headers: { Accept: 'application/json', 'x-cg-pro-api-key': key },
    };
  }
  if (key) {
    return {
      base: 'https://api.coingecko.com/api/v3',
      headers: { Accept: 'application/json', 'x-cg-demo-api-key': key },
    };
  }
  return {
    base: 'https://api.coingecko.com/api/v3',
    headers: { Accept: 'application/json' },
  };
}

function materializePayload(
  payload: CachedPayload,
  provenance: DataProvenance,
  partialErrors?: string[],
): AtlasDataset {
  const nowMs = Date.parse(payload.fetchedAtIso) || Date.now();
  const ecosystem = parseCoinGeckoMarkets(payload.ecosystem, 'ecosystem');
  const sectorAssets = mergeSectorAssets({
    defi: parseCoinGeckoMarkets(payload.sectors.defi, 'defi'),
    meme: parseCoinGeckoMarkets(payload.sectors.meme, 'meme'),
    ai: parseCoinGeckoMarkets(payload.sectors.ai, 'ai'),
    tokenized_stocks: parseCoinGeckoMarkets(
      payload.sectors.tokenized_stocks,
      'tokenized_stocks',
    ),
  });
  const pools = parseGeckoTerminalPools(payload.pools, nowMs);

  return {
    provenance,
    fetchedAtIso: payload.fetchedAtIso,
    ecosystem,
    sectorAssets,
    pools,
    partialErrors: partialErrors && partialErrors.length > 0 ? partialErrors : undefined,
  };
}

export function readCachedLiveDataset(): AtlasDataset | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPayload;
    const age = Date.now() - Date.parse(parsed.fetchedAtIso);
    if (!Number.isFinite(age) || age > CACHE_TTL_MS) return null;
    if (!parsed.ecosystem?.length && !parsed.pools?.length) return null;
    return materializePayload(parsed, 'CACHED_LIVE');
  } catch {
    return null;
  }
}

export function loadVerifiedSnapshotDataset(): AtlasDataset {
  const snap = verifiedSnapshotRaw as {
    capturedAtIso: string;
    ecosystem: CoinGeckoMarketRow[];
    sectors: {
      defi: CoinGeckoMarketRow[];
      meme: CoinGeckoMarketRow[];
      ai: CoinGeckoMarketRow[];
      tokenized_stocks: CoinGeckoMarketRow[];
    };
    pools: GeckoTerminalResponse[];
    solanaSlot?: number | null;
    solanaTps?: number | null;
  };
  const ds = materializePayload(
    {
      fetchedAtIso: snap.capturedAtIso,
      ecosystem: snap.ecosystem,
      sectors: snap.sectors,
      pools: snap.pools,
    },
    'VERIFIED_SNAPSHOT',
  );
  ds.snapshotSlot = snap.solanaSlot ?? null;
  ds.snapshotTps = snap.solanaTps ?? null;
  return ds;
}

async function fetchJsonStrict<T>(url: string, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      const msg = errJson?.status?.error_message || errJson?.error;
      if (msg) detail += `: ${String(msg).slice(0, 140)}`;
    } catch {
      // ignore non-json err
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export async function syncLiveMarketData(
  settings: ApiSettings,
  includeAllSectors: boolean,
): Promise<AtlasDataset> {
  const { base, headers } = buildCgHeaders(settings);
  const gapMs = settings.coingeckoApiKey.trim() ? 350 : 1800;
  const partialErrors: string[] = [];

  const cachedRaw = (() => {
    try {
      const r = localStorage.getItem(CACHE_KEY);
      return r ? (JSON.parse(r) as CachedPayload) : null;
    } catch {
      return null;
    }
  })();

  const payload: CachedPayload = {
    fetchedAtIso: new Date().toISOString(),
    ecosystem: [],
    sectors: {
      defi: cachedRaw?.sectors?.defi ?? [],
      meme: cachedRaw?.sectors?.meme ?? [],
      ai: cachedRaw?.sectors?.ai ?? [],
      tokenized_stocks: cachedRaw?.sectors?.tokenized_stocks ?? [],
    },
    pools: [],
  };

  // 1. Primary Solana Ecosystem Markets (powers Lorenz + Gini)
  try {
    payload.ecosystem = await fetchJsonStrict<CoinGeckoMarketRow[]>(
      `${base}/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=80&page=1&price_change_percentage=24h`,
      headers,
    );
  } catch (e) {
    partialErrors.push(`CoinGecko solana-ecosystem: ${e instanceof Error ? e.message : String(e)}`);
  }

  await sleep(gapMs);

  // 2. GeckoTerminal Solana DEX Pools (pools + new_pools for survival cohort diversity)
  const gtHeaders: Record<string, string> = { Accept: 'application/json' };
  if (settings.coingeckoApiKey.trim() && settings.coingeckoTier === 'pro') {
    gtHeaders['x-cg-pro-api-key'] = settings.coingeckoApiKey.trim();
  }
  for (const endpoint of ['pools', 'new_pools']) {
    try {
      const gtData = await fetchJsonStrict<GeckoTerminalResponse>(
        `https://api.geckoterminal.com/api/v2/networks/solana/${endpoint}?include=base_token,quote_token,dex&page=1`,
        gtHeaders,
      );
      payload.pools.push(gtData);
    } catch (e) {
      partialErrors.push(`GeckoTerminal ${endpoint}: ${e instanceof Error ? e.message : String(e)}`);
    }
    await sleep(900);
  }

  // 3. Sector Categories (either on-demand or full sync)
  if (includeAllSectors) {
    const sectorSpecs: Array<[keyof CachedPayload['sectors'], string]> = [
      ['tokenized_stocks', 'xstocks-ecosystem'],
      ['meme', 'solana-meme-coins'],
      ['ai', 'ai-agents'],
      ['defi', 'decentralized-finance-defi'],
    ];
    for (const [key, slug] of sectorSpecs) {
      try {
        payload.sectors[key] = await fetchJsonStrict<CoinGeckoMarketRow[]>(
          `${base}/coins/markets?vs_currency=usd&category=${slug}&order=volume_desc&per_page=35&page=1&price_change_percentage=24h`,
          headers,
        );
      } catch (e) {
        partialErrors.push(`CoinGecko ${slug}: ${e instanceof Error ? e.message : String(e)}`);
      }
      await sleep(gapMs);
    }
  }

  // Strict Truthfulness Guard: if primary calls failed completely with zero fresh data, return ERROR state (never silently swap snapshot!)
  const gotFreshPrimary = payload.ecosystem.length > 0 || payload.pools.length > 0;
  if (!gotFreshPrimary) {
    return {
      provenance: 'ERROR',
      fetchedAtIso: new Date().toISOString(),
      ecosystem: [],
      sectorAssets: [],
      pools: [],
      errorMessage:
        partialErrors[0] ||
        'CoinGecko public API rate limit reached or unreachable. Retry shortly or explicitly load a verified snapshot.',
      partialErrors,
    };
  }

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // storage quota ignored
  }

  return materializePayload(payload, 'LIVE_API', partialErrors);
}
