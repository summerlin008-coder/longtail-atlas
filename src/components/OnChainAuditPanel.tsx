import React, { useEffect, useState } from 'react';
import { inspectSplMint, type SplMintInspection } from '../data/solanaClient';
import { isValidSolanaAddress } from '../engine/onchainConcentration';
import { formatUsdCompact } from '../engine/storyExport';
import type { EnrichedPool } from '../engine/types';

const PRESET_MINTS = [
  { label: 'JUP (Jupiter)', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'NVDAx (NVIDIA xStock)', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh' },
  { label: 'WIF (dogwifhat)', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
];

interface OnChainAuditPanelProps {
  solanaRpcUrl: string;
  coingeckoApiKey: string;
  requestedMint?: string | null;
  pools: EnrichedPool[];
  svgRef: React.RefObject<SVGSVGElement | null>;
}

export const OnChainAuditPanel: React.FC<OnChainAuditPanelProps> = ({
  solanaRpcUrl,
  coingeckoApiKey,
  requestedMint,
  pools,
  svgRef,
}) => {
  const [mintInput, setMintInput] = useState(requestedMint || PRESET_MINTS[0].mint);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SplMintInspection | null>(null);

  const runAudit = async (targetMint: string) => {
    const clean = targetMint.trim();
    if (!isValidSolanaAddress(clean)) {
      setError('Enter a valid Base58 Solana SPL token mint address (32–44 characters).');
      return;
    }
    setMintInput(clean);
    setLoading(true);
    setError(null);
    try {
      const data = await inspectSplMint(clean, solanaRpcUrl, coingeckoApiKey);
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to inspect SPL mint');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (requestedMint && isValidSolanaAddress(requestedMint)) {
      void runAudit(requestedMint);
    } else if (!result && !loading) {
      void runAudit(PRESET_MINTS[0].mint);
    }
  }, [requestedMint]);

  const segments =
    result?.holderInfo && result.holderInfo.top10Pct != null
      ? [
          { label: 'Top 10 wallets', pct: result.holderInfo.top10Pct ?? 0, color: '#B45309' },
          { label: 'Rank 11–20', pct: result.holderInfo.mid11to20Pct ?? 0, color: '#1D4ED8' },
          { label: 'Rank 21–40', pct: result.holderInfo.tier21to40Pct ?? 0, color: '#0E7C66' },
          { label: 'Long-tail holders', pct: result.holderInfo.restPct ?? 0, color: '#64748B' },
        ]
      : [];

  const matchedPools = result
    ? pools.filter((p) => p.baseMint === result.mint).slice(0, 5)
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        <input
          type="text"
          className="input-well mono"
          value={mintInput}
          onChange={(e) => setMintInput(e.target.value)}
          placeholder="Paste Solana SPL Mint address..."
          aria-label="Solana SPL Mint Address"
          style={{ flex: '1 1 300px', minWidth: 0 }}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={loading}
          onClick={() => runAudit(mintInput)}
        >
          {loading ? 'Querying Mainnet…' : 'Audit Mint On-Chain'}
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {PRESET_MINTS.map((p) => (
          <button
            key={p.mint}
            type="button"
            className={`toggle-chip ${mintInput === p.mint ? 'on' : ''}`}
            onClick={() => runAudit(p.mint)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="notice-banner">
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="kpi-strip">
            <div className="kpi-cell">
              <div className="kpi-label">Live Solana Supply</div>
              <div className="kpi-val tabular" style={{ fontSize: '16px' }}>
                {result.supplyUi.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </div>
              <div className="kpi-hint mono">Slot #{result.slot.toLocaleString('en-US')}</div>
            </div>
            <div className="kpi-cell">
              <div className="kpi-label">Mint / Freeze Authority</div>
              <div className="kpi-val" style={{ fontSize: '15px' }}>
                {result.mintAuthority ? 'Mint Active' : 'Mint Renounced'}
              </div>
              <div className="kpi-hint">
                {result.freezeAuthority ? 'Freeze Active (Custodial)' : 'Freeze Disabled'}
              </div>
            </div>
            <div className="kpi-cell">
              <div className="kpi-label">Top-10 Holder Share</div>
              <div className="kpi-val tabular">
                {result.holderInfo?.top10Pct != null
                  ? `${result.holderInfo.top10Pct.toFixed(1)}%`
                  : '—'}
              </div>
              <div className="kpi-hint tabular">
                {result.holderInfo?.holderCount
                  ? `${result.holderInfo.holderCount.toLocaleString('en-US')} total holders`
                  : 'Holder bracket throttled'}
              </div>
            </div>
            <div className="kpi-cell">
              <div className="kpi-label">Holder Gini (Lower Bound)</div>
              <div className="kpi-val tabular">
                {result.holderInfo?.bracketGiniLowerBound != null
                  ? result.holderInfo.bracketGiniLowerBound.toFixed(3)
                  : '—'}
              </div>
              <div className="kpi-hint tabular">
                {result.holderInfo?.gtScore != null
                  ? `GT Score ${result.holderInfo.gtScore.toFixed(1)}/100`
                  : result.program}
              </div>
            </div>
          </div>

          {segments.length > 0 ? (
            <div className="chart-frame">
              <svg
                ref={svgRef}
                viewBox="0 0 760 280"
                className="chart-svg"
                role="img"
                aria-label="Holder distribution concentration chart"
              >
                <rect width="760" height="280" fill="#FFFFFF" />
                <text x="24" y="34" fontFamily="Inter, sans-serif" fontSize="14" fontWeight="700" fill="#0F172A">
                  {`${result.holderInfo?.name ?? 'SPL Token'} (${result.holderInfo?.symbol ?? 'SPL'}) · ${result.holderInfo?.holderCount?.toLocaleString('en-US') ?? '—'} Holders`}
                </text>
                <text x="24" y="54" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fill="#526072">
                  {`Mint: ${result.mint} · Live Slot #${result.slot.toLocaleString('en-US')}`}
                </text>

                {segments.map((seg, idx) => {
                  const barY = 82 + idx * 44;
                  const maxW = 470;
                  const barW = Math.max(4, (seg.pct / 100) * maxW);
                  return (
                    <g key={seg.label}>
                      <text x="24" y={barY + 17} fontFamily="Inter, sans-serif" fontSize="12.5" fontWeight="600" fill="#0F172A">
                        {seg.label}
                      </text>
                      <rect x="175" y={barY} width={maxW} height={24} rx={3} fill="#EEF2F6" />
                      <rect x="175" y={barY} width={barW} height={24} rx={3} fill={seg.color} />
                      <text x={175 + maxW + 14} y={barY + 17} fontFamily="JetBrains Mono, monospace" fontSize="12.5" fontWeight="600" fill="#0F172A">
                        {`${seg.pct.toFixed(2)}%`}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          ) : (
            <div className="chart-frame">
              <svg
                ref={svgRef}
                viewBox="0 0 760 260"
                className="chart-svg"
                role="img"
                aria-label="Solana Mainnet Mint authority and pool depth card"
              >
                <rect width="760" height="260" fill="#FFFFFF" />
                <text x="24" y="34" fontFamily="Inter, sans-serif" fontSize="14" fontWeight="700" fill="#0F172A">
                  {`Solana Mainnet SPL Mint Audit · ${result.program.toUpperCase()}`}
                </text>
                <text x="24" y="54" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fill="#526072">
                  {`Mint: ${result.mint} · Live Slot #${result.slot.toLocaleString('en-US')}`}
                </text>
                <rect x="24" y="76" width="340" height="72" rx="4" fill="#EEF2F6" stroke="#D8E0E8" />
                <text x="38" y="100" fontFamily="Inter, sans-serif" fontSize="11.5" fontWeight="600" fill="#526072">
                  Verified On-Chain Supply
                </text>
                <text x="38" y="128" fontFamily="JetBrains Mono, monospace" fontSize="18" fontWeight="700" fill="#0F172A">
                  {`${result.supplyUi.toLocaleString('en-US', { maximumFractionDigits: 0 })} (${result.decimals} dec)`}
                </text>
                <rect x="384" y="76" width="352" height="72" rx="4" fill="#ECFDF5" stroke="#A7F3D0" />
                <text x="398" y="100" fontFamily="Inter, sans-serif" fontSize="11.5" fontWeight="600" fill="#065F46">
                  Authority Controls
                </text>
                <text x="398" y="128" fontFamily="Inter, sans-serif" fontSize="15" fontWeight="700" fill="#065F46">
                  {`${result.mintAuthority ? 'Mint Active' : 'Mint Renounced'} · ${result.freezeAuthority ? 'Freeze Active' : 'Freeze Disabled'}`}
                </text>
                <text x="24" y="178" fontFamily="Inter, sans-serif" fontSize="12" fontWeight="600" fill="#0F172A">
                  {matchedPools.length > 0
                    ? `Active DEX Liquidity Venues Indexed (${matchedPools.length} pools):`
                    : 'Holder bracket telemetry temporarily throttled; retry Audit Mint On-Chain in ~30s.'}
                </text>
                {matchedPools.slice(0, 3).map((mp, idx) => (
                  <text
                    key={mp.address}
                    x="24"
                    y={202 + idx * 18}
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="11.5"
                    fill="#526072"
                  >
                    {`• ${mp.name} (${mp.dexName}) — Reserve ${formatUsdCompact(mp.reserveUsd)} · 24h Vol ${formatUsdCompact(mp.volume24hUsd)}`}
                  </text>
                ))}
              </svg>
            </div>
          )}

          {result.holderSourceError && (
            <div style={{ fontSize: '12px', color: 'var(--accent-amber)' }}>
              Note: Solana Mainnet RPC inspection succeeded (Slot #{result.slot.toLocaleString('en-US')}), while CoinGecko holder brackets reported: {result.holderSourceError}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
