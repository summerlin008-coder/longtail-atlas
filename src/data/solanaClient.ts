import { isValidSolanaAddress } from '../engine/onchainConcentration';
import { enqueueGeckoterminalRequest } from './requestQueue';

export const DEFAULT_SOLANA_RPC =
  import.meta.env.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';

const MINT_INFO_STORAGE_PREFIX = 'longtail_atlas_mint_info_v1_';
const MINT_INFO_CACHE = new Map<string, SplMintHolderInfo>();

export type SplMintHolderInfo = {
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
};

function readPersistedMintInfo(mint: string): SplMintHolderInfo | null {
  const mem = MINT_INFO_CACHE.get(mint);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(MINT_INFO_STORAGE_PREFIX + mint);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; info: SplMintHolderInfo };
    if (Date.now() - parsed.savedAt > 15 * 60 * 1000) return null;
    MINT_INFO_CACHE.set(mint, parsed.info);
    return parsed.info;
  } catch {
    return null;
  }
}

function writePersistedMintInfo(mint: string, info: SplMintHolderInfo) {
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

export interface SplMintOnChain {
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
}

export interface SplMintInspection extends SplMintOnChain {
  holderInfo: SplMintHolderInfo | null;
  holderSourceError?: string;
}

export interface WalletSplAccountRaw {
  mint: string;
  uiAmount: number;
  decimals: number;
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

/**
 * Direct Solana Mainnet JSON-RPC getAccountInfo probe.
 * Executes immediately without waiting on any CoinGecko/GeckoTerminal rate-limit queue.
 */
export async function fetchSplMintOnChain(
  mint: string,
  rpcUrl = DEFAULT_SOLANA_RPC,
): Promise<SplMintOnChain> {
  const trimmed = mint.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error('Invalid Solana Base58 mint address (expected 32–44 Base58 characters).');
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
  };
}

/**
 * Asynchronous holder bracket enrichment via GeckoTerminal /tokens/{mint}/info.
 */
export async function fetchMintHolderBrackets(
  mint: string,
  coingeckoApiKey?: string,
): Promise<{ holderInfo: SplMintHolderInfo | null; holderSourceError?: string }> {
  const trimmed = mint.trim();
  const cached = readPersistedMintInfo(trimmed);
  if (cached) {
    return { holderInfo: cached };
  }

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (coingeckoApiKey?.trim()) {
      headers['x-cg-demo-api-key'] = coingeckoApiKey.trim();
    }
    const gtRes = await enqueueGeckoterminalRequest(coingeckoApiKey?.trim() ? 350 : 1800, () =>
      fetch(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${trimmed}/info`, {
        headers,
      }),
    );
    if (!gtRes.ok) {
      return {
        holderInfo: null,
        holderSourceError: `GeckoTerminal holder distribution unavailable (HTTP ${gtRes.status}).`,
      };
    }

    const gtJson = await gtRes.json();
    const attr = gtJson?.data?.attributes;
    if (!attr) {
      return { holderInfo: null, holderSourceError: 'No holder metadata indexed for this mint.' };
    }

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

    const info: SplMintHolderInfo = {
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
    writePersistedMintInfo(trimmed, info);
    return { holderInfo: info };
  } catch {
    return {
      holderInfo: null,
      holderSourceError:
        'Holder distribution feed unavailable from browser origin (rate-limited or CORS-restricted).',
    };
  }
}

export async function inspectSplMint(
  mint: string,
  rpcUrl = DEFAULT_SOLANA_RPC,
  coingeckoApiKey?: string,
): Promise<SplMintInspection> {
  const onChain = await fetchSplMintOnChain(mint, rpcUrl);
  const { holderInfo, holderSourceError } = await fetchMintHolderBrackets(
    onChain.mint,
    coingeckoApiKey,
  );
  return {
    ...onChain,
    holderInfo,
    holderSourceError,
  };
}

const SPL_TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
];

/**
 * Fetches live SPL Token + Token-2022 accounts owned by a Solana address.
 * Surfaces exact RPC policy errors (e.g. public RPC -32602 blocks) without fabrication.
 */
export async function fetchWalletSplHoldings(
  owner: string,
  rpcUrl = DEFAULT_SOLANA_RPC,
): Promise<{ slot: number; fetchedAtIso: string; accounts: WalletSplAccountRaw[] }> {
  const trimmed = owner.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error('Invalid Solana Base58 wallet address (expected 32–44 Base58 characters).');
  }

  let latestSlot = 0;
  const merged: WalletSplAccountRaw[] = [];

  for (const programId of SPL_TOKEN_PROGRAMS) {
    try {
      const res = await rpcCall<{
        context: { slot: number };
        value: Array<{
          account?: {
            data?: {
              parsed?: {
                info?: {
                  mint?: string;
                  tokenAmount?: { uiAmount?: number | null; decimals?: number };
                };
              };
            };
          };
        }>;
      }>(rpcUrl, 'getTokenAccountsByOwner', [
        trimmed,
        { programId },
        { encoding: 'jsonParsed' },
      ]);
      latestSlot = Math.max(latestSlot, res.context.slot);
      for (const item of res.value ?? []) {
        const info = item.account?.data?.parsed?.info;
        const mint = info?.mint;
        const uiAmount = info?.tokenAmount?.uiAmount ?? 0;
        const decimals = info?.tokenAmount?.decimals ?? 0;
        if (mint && Number.isFinite(uiAmount) && uiAmount > 0) {
          merged.push({ mint, uiAmount, decimals });
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('-32602') || msg.includes('Request blocked') || msg.includes('403')) {
        throw new Error(
          `RPC policy blocked getTokenAccountsByOwner on ${rpcUrl}. Configure a dedicated Helius / QuickNode RPC URL in "API & Sandbox" to scan live wallet portfolios.`,
        );
      }
      throw e;
    }
  }

  return {
    slot: latestSlot,
    fetchedAtIso: new Date().toISOString(),
    accounts: merged,
  };
}
