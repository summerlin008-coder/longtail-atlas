import type { MarketAsset, SolanaPoolRecord } from '../engine/types';

/**
 * Canonical Solana SPL / Token-2022 mints verified directly via Solana Mainnet JSON-RPC getAccountInfo.
 * Keyed strictly by CoinGecko coin ID so ambiguous tickers never mis-link.
 */
export const VERIFIED_SOLANA_MINTS: Record<string, string> = {
  solana: 'So11111111111111111111111111111111111111112',
  'wrapped-solana': 'So11111111111111111111111111111111111111112',
  'jupiter-exchange-solana': 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  bonk: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  dogwifcoin: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  'pyth-network': 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
  raydium: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  'jito-governance-token': 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  'nvidia-xstock': 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
  'pudgy-penguins': '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
  'pump-fun': 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn',
  'render-token': 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  grass: 'Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs',
  'jito-staked-sol': 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
  'usd-coin': 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  tether: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
};

/**
 * Returns a verified Solana mint address ONLY if directly present on the asset,
 * explicitly verified in VERIFIED_SOLANA_MINTS by CoinGecko ID, or matched by
 * live GeckoTerminal pool baseMint for a unique base symbol.
 */
export function resolveVerifiedMint(
  asset: Pick<MarketAsset, 'id' | 'symbol' | 'mintAddress'>,
  pools: SolanaPoolRecord[] = [],
): string | null {
  if (asset.mintAddress) return asset.mintAddress;
  const byId = VERIFIED_SOLANA_MINTS[asset.id];
  if (byId) return byId;

  const sym = asset.symbol.trim().toLowerCase();
  if (!sym) return null;
  const poolMatches = pools.filter(
    (p) => p.baseMint && p.baseSymbol.trim().toLowerCase() === sym,
  );
  const uniqueMints = new Set(poolMatches.map((p) => p.baseMint));
  if (uniqueMints.size === 1) {
    return poolMatches[0].baseMint;
  }
  return null;
}
