import { isValidSolanaAddress } from '../engine/onchainConcentration';
import { enqueueCoingeckoRequest } from './requestQueue';

export const DEFAULT_SOLANA_RPC =
  import.meta.env.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';

const MINT_INFO_STORAGE_PREFIX = 'longtail_atlas_mint_info_v1_';
const MINT_INFO_CACHE = new Map<string, SplMintInspection['holderInfo']>();

function readPersistedMintInfo(mint: string): SplMintInspection['holderInfo'] | null {
  const mem = MINT_INFO_CACHE.get(mint);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(MINT_INFO_STORAGE_PREFIX + mint);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; info: SplMintInspection['holderInfo'] };
    if (Date.now() - parsed.savedAt > 15 * 60 * 1000) return null;
    MINT_INFO_CACHE.set(mint, parsed.info);
    return parsed.info;
  } catch {
    return null;
  }
}

function writePersistedMintInfo(mint: string, info: SplMintInspection['holderInfo']) {
  MINT_INFO_CACHE.set(mint, info);
  try {
    localStorage.setItem(
      MINT_INFO_STORAGE_PREFIX + mint,
      JSON.stringify({ savedAt: Date.now(), info }),
    );
  } catch {
    // ignore storage errors
  }
}

export interface SolanaTelemetry {
  rpcUrl: string;
  slot: number;
  epoch: number;
  blockHeight: number;
  tps: number | null;
  fetchedAtIso: string;
}

export interface SplMintInspection {
  mint: string;
  rpcUrl: string;
  slot: number;
  fetchedAtIso: string;
  program: string;
  supplyRaw: string;
  decimals: number;
  supplyUi: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  holderInfo: {
    name?: string;
    symbol?: string;
    coingeckoCoinId?: string;
    gtScore?: number;
    holderCount?: number;
    top10Pct?: number;
    mid11to20Pct?: number;
    tier21to40Pct?: number;
    restPct?: number;
    bracketGiniLowerBound?: number;
    lastUpdated?: string;
  } | null;
  holderSourceError?: string;
}

async function rpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status} on ${method}`);
  }
  const json = await res.json();
  if (json.error) {
    throw new Error(`Solana RPC error (${json.error.code}): ${json.error.message}`);
  }
  return json.result as T;
}

export async function fetchSolanaTelemetry(rpcUrl = DEFAULT_SOLANA_RPC): Promise<SolanaTelemetry> {
  const epochInfo = await rpcCall<{
    absoluteSlot: number;
    blockHeight: number;
    epoch: number;
  }>(rpcUrl, 'getEpochInfo', []);

  let tps: number | null = null;
  try {
    const samples = await rpcCall<
      Array<{ numNonVoteTransactions: number; samplePeriodSecs?: number; samplePeriodSec?: number }>
    >(rpcUrl, 'getRecentPerformanceSamples', [2]);
    if (Array.isArray(samples) && samples[0]) {
      const secs = samples[0].samplePeriodSecs ?? samples[0].samplePeriodSec ?? 60;
      if (secs > 0) {
        tps = Math.round(samples[0].numNonVoteTransactions / secs);
      }
    }
  } catch {
    tps = null;
  }

  return {
    rpcUrl,
    slot: epochInfo.absoluteSlot,
    epoch: epochInfo.epoch,
    blockHeight: epochInfo.blockHeight,
    tps,
    fetchedAtIso: new Date().toISOString(),
  };
}

export async function inspectSplMint(
  mint: string,
  rpcUrl = DEFAULT_SOLANA_RPC,
  coingeckoApiKey?: string,
): Promise<SplMintInspection> {
  const trimmed = mint.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error('Invalid Solana Base58 mint address.');
  }

  const accountRes = await rpcCall<{
    context: { slot: number };
    value: {
      owner: string;
      data?: {
        program?: string;
        parsed?: {
          type?: string;
          info?: {
            decimals?: number;
            supply?: string;
            mintAuthority?: string | null;
            freezeAuthority?: string | null;
          };
        };
      };
    } | null;
  }>(rpcUrl, 'getAccountInfo', [trimmed, { encoding: 'jsonParsed' }]);

  if (!accountRes.value) {
    throw new Error(`Mint account ${trimmed} not found on Solana Mainnet.`);
  }
  const parsedInfo = accountRes.value.data?.parsed?.info;
  if (!parsedInfo || accountRes.value.data?.parsed?.type !== 'mint') {
    throw new Error(`Account ${trimmed} is not an initialized SPL Token Mint.`);
  }

  const decimals = parsedInfo.decimals ?? 0;
  const supplyRaw = parsedInfo.supply ?? '0';
  const supplyUi = Number(supplyRaw) / Math.pow(10, decimals);

  let holderInfo: SplMintInspection['holderInfo'] = readPersistedMintInfo(trimmed);
  let holderSourceError: string | undefined;

  if (!holderInfo) {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (coingeckoApiKey?.trim()) {
        headers['x-cg-demo-api-key'] = coingeckoApiKey.trim();
      }
      const gtRes = await enqueueCoingeckoRequest(coingeckoApiKey?.trim() ? 300 : 1200, () =>
        fetch(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${trimmed}/info`, {
          headers,
        }),
      );
      if (!gtRes.ok) {
        holderSourceError = `GeckoTerminal /info HTTP ${gtRes.status}`;
      } else {
        const gtJson = await gtRes.json();
        const attr = gtJson?.data?.attributes;
        if (attr) {
          const dist = attr.holders?.distribution_percentage;
          const top10Pct = dist?.top_10 != null ? Number(dist.top_10) : undefined;
          const mid11to20Pct = dist?.['11_20'] != null ? Number(dist['11_20']) : undefined;
          const tier21to40Pct = dist?.['21_40'] != null ? Number(dist['21_40']) : undefined;
          const restPct = dist?.rest != null ? Number(dist.rest) : undefined;

          let bracketGiniLowerBound: number | undefined;
          const holderCount = typeof attr.holders?.count === 'number' ? attr.holders.count : undefined;
          if (
            holderCount &&
            holderCount > 40 &&
            top10Pct != null &&
            mid11to20Pct != null &&
            tier21to40Pct != null &&
            restPct != null
          ) {
            const tailHolders = Math.max(1, holderCount - 40);
            const sortedBrackets = [
              { popFrac: tailHolders / holderCount, valShare: restPct / 100 },
              { popFrac: 20 / holderCount, valShare: tier21to40Pct / 100 },
              { popFrac: 10 / holderCount, valShare: mid11to20Pct / 100 },
              { popFrac: 10 / holderCount, valShare: top10Pct / 100 },
            ];
            let areaUnderLorenz = 0;
            let cumY = 0;
            for (const b of sortedBrackets) {
              const nextY = cumY + b.valShare;
              areaUnderLorenz += b.popFrac * ((cumY + nextY) / 2);
              cumY = nextY;
            }
            bracketGiniLowerBound = Math.max(0, Math.min(1, 1 - 2 * areaUnderLorenz));
          }

          holderInfo = {
            name: attr.name,
            symbol: attr.symbol,
            coingeckoCoinId: attr.coingecko_coin_id ?? undefined,
            gtScore: typeof attr.gt_score === 'number' ? attr.gt_score : undefined,
            holderCount,
            top10Pct,
            mid11to20Pct,
            tier21to40Pct,
            restPct,
            bracketGiniLowerBound,
            lastUpdated: attr.holders?.last_updated ?? undefined,
          };
          writePersistedMintInfo(trimmed, holderInfo);
        }
      }
    } catch {
      holderSourceError =
        'GeckoTerminal /tokens/{mint}/info throttled (HTTP 429 / CORS omitted). Retry in ~30s or supply a CoinGecko API key.';
    }
  }

  return {
    mint: trimmed,
    rpcUrl,
    slot: accountRes.context.slot,
    fetchedAtIso: new Date().toISOString(),
    program: accountRes.value.data?.program ?? accountRes.value.owner,
    supplyRaw,
    decimals,
    supplyUi,
    mintAuthority: parsedInfo.mintAuthority ?? null,
    freezeAuthority: parsedInfo.freezeAuthority ?? null,
    holderInfo,
    holderSourceError,
  };
}
