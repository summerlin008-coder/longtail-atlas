import type {
  DataProvenance,
  MarketAsset,
  SolanaPoolRecord,
} from '../engine/types';
import { enqueueCoingeckoRequest } from './requestQueue';
import {
  mergeSectorAssets,
  parseCoinGeckoMarkets,
  parseGeckoTerminalPools,
  type CoinGeckoMarketRow,
  type GeckoTerminalResponse,
} from './transformers';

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

const CACHE_KEY = 'longtail_atlas_live_cache_v2';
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

export async function loadVerifiedSnapshotDatasetAsync(): Promise<AtlasDataset> {
  const mod = await import('./verifiedSnapshot.json');
  const snap = mod.default as {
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

async function fetchJsonStrict<T>(
  url: string,
  headers: Record<string, string>,
  gapMs: number,
): Promise<T> {
  return enqueueCoingeckoRequest(gapMs, async () => {
    let res: Response;
    try {
      res = await fetch(url, { headers });
    } catch {
      throw new Error(
        'Rate limit (HTTP 429) or CORS block on CoinGecko/GeckoTerminal public endpoint. Wait ~30s and retry or supply a CoinGecko Demo API key.',
      );
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        const msg = errJson?.status?.error_message || errJson?.error;
        if (msg) detail += `: ${String(msg).slice(0, 140)}`;
      } catch {
        // ignore non-json
      }
      throw new Error(detail);
    }
    return (await res.json()) as T;
  });
}

export async function syncLiveMarketData(
  settings: ApiSettings,
  includeAllSectors: boolean,
  onProgress?: (msg: string) => void,
  onPartialUpdate?: (partial: AtlasDataset) => void,
): Promise<AtlasDataset> {
  const { base, headers } = buildCgHeaders(settings);
  const hasKey = Boolean(settings.coingeckoApiKey.trim());
  const cgGapMs = hasKey ? 350 : 2100;
  const gtGapMs = hasKey ? 300 : 1200;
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
    ecosystem: cachedRaw?.ecosystem ?? [],
    sectors: {
      defi: cachedRaw?.sectors?.defi ?? [],
      meme: cachedRaw?.sectors?.meme ?? [],
      ai: cachedRaw?.sectors?.ai ?? [],
      tokenized_stocks: cachedRaw?.sectors?.tokenized_stocks ?? [],
    },
    pools: cachedRaw?.pools ?? [],
  };

  let freshEcosystemCount = 0;
  let freshPoolsCount = 0;
  let freshSectorCount = 0;

  if (!includeAllSectors) {
    onProgress?.('Fetching CoinGecko Solana ecosystem markets…');
    try {
      const eco = await fetchJsonStrict<CoinGeckoMarketRow[]>(
        `${base}/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=80&page=1&price_change_percentage=24h`,
        headers,
        cgGapMs,
      );
      payload.ecosystem = eco;
      freshEcosystemCount = eco.length;
    } catch (e) {
      partialErrors.push(`CoinGecko solana-ecosystem: ${e instanceof Error ? e.message : String(e)}`);
    }

    const gtHeaders: Record<string, string> = { Accept: 'application/json' };
    if (hasKey && settings.coingeckoTier === 'pro') {
      gtHeaders['x-cg-pro-api-key'] = settings.coingeckoApiKey.trim();
    }
    const freshPools: GeckoTerminalResponse[] = [];
    for (const endpoint of ['pools', 'trending_pools', 'new_pools']) {
      onProgress?.(`Fetching GeckoTerminal Solana ${endpoint.replace('_', ' ')}…`);
      try {
        const gtData = await fetchJsonStrict<GeckoTerminalResponse>(
          `https://api.geckoterminal.com/api/v2/networks/solana/${endpoint}?include=base_token,quote_token,dex&page=1`,
          gtHeaders,
          gtGapMs,
        );
        freshPools.push(gtData);
        freshPoolsCount += gtData.data?.length ?? 0;
      } catch (e) {
        partialErrors.push(`GeckoTerminal ${endpoint}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (freshPools.length > 0) {
      payload.pools = freshPools;
    }
  }

  if (includeAllSectors) {
    const sectorSpecs: Array<[keyof CachedPayload['sectors'], string, string]> = [
      ['tokenized_stocks', 'xstocks-ecosystem', 'Tokenized xStocks'],
      ['meme', 'solana-meme-coins', 'Solana Memes'],
      ['ai', 'ai-agents', 'AI Agents'],
      ['defi', 'decentralized-finance-defi', 'DeFi Infrastructure'],
    ];
    for (let i = 0; i < sectorSpecs.length; i++) {
      const [key, slug, label] = sectorSpecs[i];
      onProgress?.(`Syncing sector ${i + 1}/4: ${label}…`);
      try {
        const rows = await fetchJsonStrict<CoinGeckoMarketRow[]>(
          `${base}/coins/markets?vs_currency=usd&category=${slug}&order=volume_desc&per_page=35&page=1&price_change_percentage=24h`,
          headers,
          cgGapMs,
        );
        payload.sectors[key] = rows;
        freshSectorCount += rows.length;
        onPartialUpdate?.(materializePayload(payload, 'LIVE_API', partialErrors));
      } catch (e) {
        partialErrors.push(`CoinGecko ${slug}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  const gotAnyFresh = freshEcosystemCount > 0 || freshPoolsCount > 0 || freshSectorCount > 0;
  const hasAnyUsableData = payload.ecosystem.length > 0 || payload.pools.length > 0 || freshSectorCount > 0;

  if (!gotAnyFresh && !hasAnyUsableData) {
    return {
      provenance: 'ERROR',
      fetchedAtIso: new Date().toISOString(),
      ecosystem: [],
      sectorAssets: [],
      pools: [],
      errorMessage:
        partialErrors[0] ||
        'CoinGecko public API rate limit reached. Wait 30–60s and retry, or explicitly load the verified snapshot.',
      partialErrors,
    };
  }

  if (gotAnyFresh) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  return materializePayload(payload, gotAnyFresh ? 'LIVE_API' : 'CACHED_LIVE', partialErrors);
}
