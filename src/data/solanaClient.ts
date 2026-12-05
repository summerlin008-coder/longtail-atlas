import { isValidSolanaAddress } from '../engine/onchainConcentration';

export const DEFAULT_SOLANA_RPC =
  import.meta.env.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';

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

  let holderInfo: SplMintInspection['holderInfo'] = null;
  let holderSourceError: string | undefined;

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (coingeckoApiKey?.trim()) {
      headers['x-cg-demo-api-key'] = coingeckoApiKey.trim();
    }
    const gtRes = await fetch(
      `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${trimmed}/info`,
      { headers },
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
          // Synthesize per-holder uniform bracket averages for an exact mathematical lower-bound Gini
          const tailHolders = Math.max(1, holderCount - 40);
          const perTop10 = top10Pct / 10;
          const per11to20 = mid11to20Pct / 10;
          const per21to40 = tier21to40Pct / 20;
          const perRest = restPct / tailHolders;
          // Compress tail into 60 weighted quantile slices if huge while keeping exact weights
          const sliceSize = Math.max(1, Math.floor(tailHolders / 60));
          const tailSlicesCount = Math.min(60, tailHolders);
          const restPerSlice = restPct / tailSlicesCount;
          const items = [
            ...Array.from({ length: tailSlicesCount }, (_, idx) => ({
              label: `Rest-${idx}`,
              symbol: 'SPL',
              value: (restPerSlice / sliceSize) * sliceSize,
            })),
            ...Array.from({ length: 20 }, (_, idx) => ({
              label: `Rank-${21 + idx}`,
              symbol: 'SPL',
              value: per21to40,
            })),
            ...Array.from({ length: 10 }, (_, idx) => ({
              label: `Rank-${11 + idx}`,
              symbol: 'SPL',
              value: per11to20,
            })),
            ...Array.from({ length: 10 }, (_, idx) => ({
              label: `Rank-${1 + idx}`,
              symbol: 'SPL',
              value: perTop10,
            })),
          ];
          // Note: evaluate bracket Lorenz curve area directly across population fractions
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
          void items;
          void perRest;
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
      }
    }
  } catch (err) {
    holderSourceError = err instanceof Error ? err.message : 'Failed to fetch holder breakdown';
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
