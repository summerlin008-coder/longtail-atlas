import type {
  DataProvenance,
  MarketAsset,
  SectorKey,
  SolanaPoolRecord,
} from '../engine/types';
import {
  enqueueCoingeckoRequest,
  enqueueGeckoterminalRequest,
} from './requestQueue';
import {
  mergeSectorAssets,
  parseCoinGeckoMarkets,
  parseGeckoTerminalPools,
  type CoinGeckoMarketRow,
  type GeckoTerminalResponse,
} from './transformers';

export type SourceState = 'idle' | 'loading' | 'live' | 'cached' | 'snapshot' | 'simulation' | 'error';

export interface SectorFailureInfo {
  sector: SectorKey;
  label: string;
  reason: string;
}

export interface AtlasDataset {
  provenance: DataProvenance;
  fetchedAtIso: string;
  ecosystem: MarketAsset[];
  sectorAssets: MarketAsset[];
  pools: SolanaPoolRecord[];
  sourceStatus?: {
    ecosystem: SourceState;
    sectors: SourceState;
    pools: SourceState;
  };
  sourceErrors?: {
    ecosystem?: string;
    sectors?: string;
    pools?: string;
  };
  sectorCoverage?: {
    loaded: SectorKey[];
    failed: SectorFailureInfo[];
  };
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

const CACHE_KEY = 'longtail_atlas_live_cache_v3';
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

function computeSectorCoverage(
  sectors: CachedPayload['sectors'],
  failed: SectorFailureInfo[] = [],
): AtlasDataset['sectorCoverage'] {
  const loaded: SectorKey[] = [];
  if (sectors.defi.length > 0) loaded.push('defi');
  if (sectors.meme.length > 0) loaded.push('meme');
  if (sectors.ai.length > 0) loaded.push('ai');
  if (sectors.tokenized_stocks.length > 0) loaded.push('tokenized_stocks');
  return { loaded, failed };
}

function materializePayload(
  payload: CachedPayload,
  provenance: DataProvenance,
  opts?: {
    partialErrors?: string[];
    sourceStatus?: AtlasDataset['sourceStatus'];
    sourceErrors?: AtlasDataset['sourceErrors'];
    failedSectors?: SectorFailureInfo[];
  },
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
    sourceStatus: opts?.sourceStatus ?? {
      ecosystem: ecosystem.length > 0 ? 'live' : 'idle',
      sectors: sectorAssets.length > 0 ? 'live' : 'idle',
      pools: pools.length > 0 ? 'live' : 'idle',
    },
    sourceErrors: opts?.sourceErrors,
    sectorCoverage: computeSectorCoverage(payload.sectors, opts?.failedSectors),
    partialErrors:
      opts?.partialErrors && opts.partialErrors.length > 0
        ? opts.partialErrors
        : undefined,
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
    const ds = materializePayload(parsed, 'CACHED_LIVE');
    ds.sourceStatus = {
      ecosystem: ds.ecosystem.length > 0 ? 'cached' : 'idle',
      sectors: ds.sectorAssets.length > 0 ? 'cached' : 'idle',
      pools: ds.pools.length > 0 ? 'cached' : 'idle',
    };
    return ds;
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
    {
      sourceStatus: {
        ecosystem: 'snapshot',
        sectors: 'snapshot',
        pools: 'snapshot',
      },
    },
  );
  ds.snapshotSlot = snap.solanaSlot ?? null;
  ds.snapshotTps = snap.solanaTps ?? null;
  return ds;
}

class FeedFetchError extends Error {
  isOpaqueNetworkOrCors: boolean;
  statusCode?: number;
  retryAfterSecs?: number;
  constructor(
    message: string,
    opts?: { isOpaqueNetworkOrCors?: boolean; statusCode?: number; retryAfterSecs?: number },
  ) {
    super(message);
    this.isOpaqueNetworkOrCors = Boolean(opts?.isOpaqueNetworkOrCors);
    this.statusCode = opts?.statusCode;
    this.retryAfterSecs = opts?.retryAfterSecs;
  }
}

async function fetchJsonStrict<T>(
  channel: 'coingecko' | 'geckoterminal',
  url: string,
  headers: Record<string, string>,
  gapMs: number,
  sourceLabel: string,
): Promise<T> {
  const enqueue = channel === 'coingecko' ? enqueueCoingeckoRequest : enqueueGeckoterminalRequest;
  return enqueue(gapMs, async () => {
    let res: Response;
    try {
      res = await fetch(url, { headers });
    } catch {
      throw new FeedFetchError(
        `${sourceLabel} unreachable from browser origin (network/CORS block or upstream throttle; HTTP status unavailable).`,
        { isOpaqueNetworkOrCors: true },
      );
    }
    if (!res.ok) {
      const retryHeader = res.headers.get('Retry-After');
      const retrySecs = retryHeader ? Number(retryHeader) : undefined;
      let detail = `${sourceLabel} returned HTTP ${res.status}`;
      if (res.status === 429) {
        detail = `${sourceLabel} confirmed rate limit (HTTP 429)${retrySecs ? `; retry after ${retrySecs}s` : ' on public tier'}.`;
      } else {
        try {
          const errJson = await res.json();
          const msg = errJson?.status?.error_message || errJson?.error;
          if (msg) detail += `: ${String(msg).slice(0, 140)}`;
        } catch {
          // ignore non-json
        }
      }
      throw new FeedFetchError(detail, {
        statusCode: res.status,
        retryAfterSecs: Number.isFinite(retrySecs) ? retrySecs : undefined,
      });
    }
    return (await res.json()) as T;
  });
}

let activeCoreSync: Promise<AtlasDataset> | null = null;
let activeSectorSync: Promise<AtlasDataset> | null = null;

export async function syncLiveMarketData(
  settings: ApiSettings,
  includeAllSectors: boolean,
  onProgress?: (msg: string) => void,
  onPartialUpdate?: (partial: AtlasDataset) => void,
): Promise<AtlasDataset> {
  if (!includeAllSectors && activeCoreSync) return activeCoreSync;
  if (includeAllSectors && activeSectorSync) return activeSectorSync;

  const runner = (async (): Promise<AtlasDataset> => {
    const { base, headers } = buildCgHeaders(settings);
    const hasKey = Boolean(settings.coingeckoApiKey.trim());
    const cgGapMs = hasKey ? 350 : 2100;
    const gtGapMs = hasKey ? 350 : 2100;
    const partialErrors: string[] = [];
    const failedSectors: SectorFailureInfo[] = [];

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

    const sourceStatus: NonNullable<AtlasDataset['sourceStatus']> = {
      ecosystem: payload.ecosystem.length > 0 ? 'cached' : 'idle',
      sectors:
        payload.sectors.defi.length +
          payload.sectors.meme.length +
          payload.sectors.ai.length +
          payload.sectors.tokenized_stocks.length >
        0
          ? 'cached'
          : 'idle',
      pools: payload.pools.length > 0 ? 'cached' : 'idle',
    };
    const sourceErrors: NonNullable<AtlasDataset['sourceErrors']> = {};

    let freshEcosystemCount = 0;
    let freshPoolsCount = 0;
    let freshSectorCount = 0;

    if (!includeAllSectors) {
      sourceStatus.ecosystem = 'loading';
      sourceStatus.pools = 'loading';
      onProgress?.('Fetching CoinGecko Solana ecosystem markets…');

      const gtHeaders: Record<string, string> = { Accept: 'application/json' };
      if (hasKey && settings.coingeckoTier === 'pro') {
        gtHeaders['x-cg-pro-api-key'] = settings.coingeckoApiKey.trim();
      }

      const ecoTask = (async () => {
        try {
          const eco = await fetchJsonStrict<CoinGeckoMarketRow[]>(
            'coingecko',
            `${base}/coins/markets?vs_currency=usd&category=solana-ecosystem&order=volume_desc&per_page=80&page=1&price_change_percentage=24h`,
            headers,
            cgGapMs,
            'CoinGecko Solana Ecosystem',
          );
          payload.ecosystem = eco;
          freshEcosystemCount = eco.length;
          sourceStatus.ecosystem = 'live';
          delete sourceErrors.ecosystem;
          onPartialUpdate?.(
            materializePayload(payload, 'LIVE_API', {
              partialErrors: [...partialErrors],
              sourceStatus: { ...sourceStatus },
              sourceErrors: { ...sourceErrors },
              failedSectors: [...failedSectors],
            }),
          );
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          sourceStatus.ecosystem = payload.ecosystem.length > 0 ? 'cached' : 'error';
          sourceErrors.ecosystem = msg;
          partialErrors.push(msg);
        }
      })();

      const poolsTask = (async () => {
        const freshPools: GeckoTerminalResponse[] = [];
        for (const endpoint of ['pools', 'trending_pools', 'new_pools']) {
          onProgress?.(`Fetching GeckoTerminal Solana ${endpoint.replace('_', ' ')}…`);
          try {
            const gtData = await fetchJsonStrict<GeckoTerminalResponse>(
              'geckoterminal',
              `https://api.geckoterminal.com/api/v2/networks/solana/${endpoint}?include=base_token,quote_token,dex&page=1`,
              gtHeaders,
              gtGapMs,
              `GeckoTerminal ${endpoint.replace('_', ' ')}`,
            );
            freshPools.push(gtData);
            freshPoolsCount += gtData.data?.length ?? 0;
            payload.pools = freshPools;
            sourceStatus.pools = 'live';
            delete sourceErrors.pools;
            onPartialUpdate?.(
              materializePayload(payload, freshEcosystemCount > 0 ? 'LIVE_API' : 'CACHED_LIVE', {
                partialErrors: [...partialErrors],
                sourceStatus: { ...sourceStatus },
                sourceErrors: { ...sourceErrors },
                failedSectors: [...failedSectors],
              }),
            );
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            sourceErrors.pools = msg;
            partialErrors.push(msg);
            if (freshPools.length === 0) {
              sourceStatus.pools = payload.pools.length > 0 ? 'cached' : 'error';
            }
            if (
              e instanceof FeedFetchError &&
              (e.isOpaqueNetworkOrCors || e.statusCode === 429)
            ) {
              break;
            }
          }
        }
      })();

      await Promise.all([ecoTask, poolsTask]);
    }

    if (includeAllSectors) {
      sourceStatus.sectors = 'loading';
      const sectorSpecs: Array<[SectorKey, string, string]> = [
        ['tokenized_stocks', 'xstocks-ecosystem', 'Tokenized xStocks'],
        ['meme', 'solana-meme-coins', 'Solana Memes'],
        ['ai', 'ai-agents', 'AI Agents'],
        ['defi', 'decentralized-finance-defi', 'Solana & DeFi Infrastructure'],
      ];
      for (let i = 0; i < sectorSpecs.length; i++) {
        const [key, slug, label] = sectorSpecs[i];
        onProgress?.(`Syncing sector ${i + 1}/4: ${label}…`);
        try {
          const rows = await fetchJsonStrict<CoinGeckoMarketRow[]>(
            'coingecko',
            `${base}/coins/markets?vs_currency=usd&category=${slug}&order=volume_desc&per_page=35&page=1&price_change_percentage=24h`,
            headers,
            cgGapMs,
            `CoinGecko ${label}`,
          );
          payload.sectors[key] = rows;
          freshSectorCount += rows.length;
          sourceStatus.sectors = 'live';
          onPartialUpdate?.(
            materializePayload(payload, 'LIVE_API', {
              partialErrors: [...partialErrors],
              sourceStatus: { ...sourceStatus },
              sourceErrors: { ...sourceErrors },
              failedSectors: [...failedSectors],
            }),
          );
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          failedSectors.push({ sector: key, label, reason: msg });
          partialErrors.push(msg);
          if (e instanceof FeedFetchError && (e.statusCode === 429 || e.isOpaqueNetworkOrCors)) {
            // Record any remaining unattempted sectors transparently so reader sees exact coverage
            for (let j = i + 1; j < sectorSpecs.length; j++) {
              const [remKey, , remLabel] = sectorSpecs[j];
              if (payload.sectors[remKey].length === 0) {
                failedSectors.push({
                  sector: remKey,
                  label: remLabel,
                  reason: 'Skipped after upstream CoinGecko throttle/CORS interruption.',
                });
              }
            }
            break;
          }
        }
      }

      if (failedSectors.length > 0) {
        sourceErrors.sectors = failedSectors
          .map((f) => `${f.label}: ${f.reason}`)
          .join(' | ');
        if (freshSectorCount === 0) {
          const anyCachedSectors =
            payload.sectors.defi.length +
              payload.sectors.meme.length +
              payload.sectors.ai.length +
              payload.sectors.tokenized_stocks.length >
            0;
          sourceStatus.sectors = anyCachedSectors ? 'cached' : 'error';
        }
      }
    }

    const gotAnyFresh = freshEcosystemCount > 0 || freshPoolsCount > 0 || freshSectorCount > 0;
    const hasAnyUsableData =
      payload.ecosystem.length > 0 || payload.pools.length > 0 || freshSectorCount > 0;

    if (!gotAnyFresh && !hasAnyUsableData) {
      return {
        provenance: 'ERROR',
        fetchedAtIso: new Date().toISOString(),
        ecosystem: [],
        sectorAssets: [],
        pools: [],
        sourceStatus,
        sourceErrors,
        sectorCoverage: computeSectorCoverage(payload.sectors, failedSectors),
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
        // ignore storage quota
      }
    }

    return materializePayload(payload, gotAnyFresh ? 'LIVE_API' : 'CACHED_LIVE', {
      partialErrors,
      sourceStatus,
      sourceErrors,
      failedSectors,
    });
  })();

  if (!includeAllSectors) {
    activeCoreSync = runner.finally(() => {
      activeCoreSync = null;
    });
    return activeCoreSync;
  }
  activeSectorSync = runner.finally(() => {
    activeSectorSync = null;
  });
  return activeSectorSync;
}
