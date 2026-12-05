import React, { useEffect, useRef, useState } from 'react';
import {
  fetchMintHolderBrackets,
  fetchSplMintOnChain,
  fetchWalletSplHoldings,
  type SplMintHolderInfo,
  type SplMintOnChain,
} from '../data/solanaClient';
import {
  computeWalletLongTailAudit,
  isValidSolanaAddress,
} from '../engine/onchainConcentration';
import { formatUsdCompact } from '../engine/storyExport';
import type { EnrichedPool, MarketAsset, WalletLongTailAudit } from '../engine/types';

const PRESET_MINTS = [
  { label: 'JUP (Jupiter)', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'NVDAx (NVIDIA xStock)', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh' },
  { label: 'WIF (dogwifhat)', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { label: 'PUMP (Token-2022)', mint: 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn' },
];

interface OnChainAuditPanelProps {
  solanaRpcUrl: string;
  coingeckoApiKey: string;
  requestedMint?: string | null;
  pools: EnrichedPool[];
  ecosystemAssets: MarketAsset[];
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSvgStateChange?: (ready: boolean) => void;
  onOpenSettings: () => void;
}

export const OnChainAuditPanel: React.FC<OnChainAuditPanelProps> = ({
  solanaRpcUrl,
  coingeckoApiKey,
  requestedMint,
  pools,
  ecosystemAssets,
  svgRef,
  onSvgStateChange,
  onOpenSettings,
}) => {
  const [auditMode, setAuditMode] = useState<'mint' | 'wallet'>('mint');

  // Mint audit state (decoupled RPC stage + async holder bracket stage)
  const [mintInput, setMintInput] = useState(requestedMint || PRESET_MINTS[0].mint);
  const [mintLoadingRpc, setMintLoadingRpc] = useState(false);
  const [holderLoading, setHolderLoading] = useState(false);
  const [mintError, setMintError] = useState<string | null>(null);
  const [onChainMint, setOnChainMint] = useState<SplMintOnChain | null>(null);
  const [holderInfo, setHolderInfo] = useState<SplMintHolderInfo | null>(null);
  const [holderError, setHolderError] = useState<string | null>(null);
  const mintSeqRef = useRef(0);

  // Wallet Long-Tail Audit state (wires computeWalletLongTailAudit directly to Solana RPC)
  const [walletInput, setWalletInput] = useState('vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg');
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletAudit, setWalletAudit] = useState<WalletLongTailAudit | null>(null);
  const walletSeqRef = useRef(0);

  const runMintAudit = async (targetMint: string) => {
    const clean = targetMint.trim();
    if (!isValidSolanaAddress(clean)) {
      setMintError('Enter a valid Base58 Solana SPL token mint address (32–44 characters).');
      return;
    }

    const seq = ++mintSeqRef.current;
    setMintInput(clean);
    setMintLoadingRpc(true);
    setHolderLoading(true);
    setMintError(null);
    setHolderError(null);
    setOnChainMint(null);
    setHolderInfo(null);
    onSvgStateChange?.(false);

    try {
      const rpcRes = await fetchSplMintOnChain(clean, solanaRpcUrl);
      if (mintSeqRef.current !== seq) return;
      setOnChainMint(rpcRes);
      setMintLoadingRpc(false);

      const bracketRes = await fetchMintHolderBrackets(clean, coingeckoApiKey);
      if (mintSeqRef.current !== seq) return;
      setHolderInfo(bracketRes.holderInfo);
      setHolderError(bracketRes.holderSourceError ?? null);
    } catch (e) {
      if (mintSeqRef.current !== seq) return;
      setMintError(e instanceof Error ? e.message : 'Failed to inspect SPL mint on Solana Mainnet.');
      setOnChainMint(null);
      onSvgStateChange?.(false);
    } finally {
      if (mintSeqRef.current === seq) {
        setMintLoadingRpc(false);
        setHolderLoading(false);
      }
    }
  };

  const runWalletAudit = async (ownerAddress: string) => {
    const clean = ownerAddress.trim();
    if (!isValidSolanaAddress(clean)) {
      setWalletError('Enter a valid Base58 Solana wallet address (32–44 characters).');
      return;
    }

    const seq = ++walletSeqRef.current;
    setWalletInput(clean);
    setWalletLoading(true);
    setWalletError(null);
    setWalletAudit(null);
    onSvgStateChange?.(false);

    try {
      const live = await fetchWalletSplHoldings(clean, solanaRpcUrl);
      if (walletSeqRef.current !== seq) return;
      const computed = computeWalletLongTailAudit({
        owner: clean,
        slot: live.slot,
        fetchedAtIso: live.fetchedAtIso,
        rawAccounts: live.accounts,
        ecosystemRankedAssets: ecosystemAssets,
        pools,
      });
      setWalletAudit(computed);
    } catch (e) {
      if (walletSeqRef.current !== seq) return;
      setWalletAudit(null);
      setWalletError(e instanceof Error ? e.message : 'Failed to query wallet token accounts.');
      onSvgStateChange?.(false);
    } finally {
      if (walletSeqRef.current === seq) {
        setWalletLoading(false);
      }
    }
  };

  useEffect(() => {
    const ready =
      auditMode === 'mint' ? Boolean(onChainMint) : Boolean(walletAudit);
    onSvgStateChange?.(ready);
  }, [auditMode, onChainMint, holderInfo, walletAudit, onSvgStateChange]);

  useEffect(() => {
    if (requestedMint && isValidSolanaAddress(requestedMint)) {
      setAuditMode('mint');
      void runMintAudit(requestedMint);
    } else if (!onChainMint && !mintLoadingRpc) {
      void runMintAudit(PRESET_MINTS[0].mint);
    }
  }, [requestedMint]);

  const segments =
    holderInfo && holderInfo.top10Pct != null
      ? [
          { label: 'Top 10 wallets', pct: holderInfo.top10Pct ?? 0, color: '#B45309' },
          { label: 'Rank 11–20', pct: holderInfo.mid11to20Pct ?? 0, color: '#1D4ED8' },
          { label: 'Rank 21–40', pct: holderInfo.tier21to40Pct ?? 0, color: '#0E7C66' },
          { label: 'Long-tail holders', pct: holderInfo.restPct ?? 0, color: '#64748B' },
        ]
      : [];

  const matchedPools = onChainMint
    ? pools.filter((p) => p.baseMint === onChainMint.mint).slice(0, 5)
    : [];

  const walletTierStats = walletAudit
    ? (['Core (Top 10)', 'Mid Cap', 'Long Tail / Unindexed'] as const).map((tier) => {
        const items = walletAudit.holdings.filter((h) => h.tier === tier);
        const usd = items.reduce((s, h) => s + h.estimatedUsdValue, 0);
        return {
          tier,
          count: items.length,
          usd,
          pct: walletAudit.indexedUsdValue > 0 ? (usd / walletAudit.indexedUsdValue) * 100 : 0,
        };
      })
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div className="tab-strip" role="tablist" aria-label="On-chain audit mode">
          <button
            type="button"
            role="tab"
            aria-selected={auditMode === 'mint'}
            className={`tab-btn ${auditMode === 'mint' ? 'active' : ''}`}
            onClick={() => setAuditMode('mint')}
          >
            SPL Mint Audit
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={auditMode === 'wallet'}
            className={`tab-btn ${auditMode === 'wallet' ? 'active' : ''}`}
            onClick={() => setAuditMode('wallet')}
          >
            Wallet Long-Tail Audit
          </button>
        </div>
        <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
          RPC: {solanaRpcUrl.replace(/^https?:\/\//, '').slice(0, 34)}
        </span>
      </div>

      {auditMode === 'mint' && (
        <>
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
              disabled={mintLoadingRpc}
              onClick={() => runMintAudit(mintInput)}
            >
              {mintLoadingRpc ? 'Querying Solana RPC…' : 'Audit Mint On-Chain'}
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {PRESET_MINTS.map((p) => (
              <button
                key={p.mint}
                type="button"
                className={`toggle-chip ${mintInput === p.mint ? 'on' : ''}`}
                onClick={() => runMintAudit(p.mint)}
              >
                {p.label}
              </button>
            ))}
          </div>

          {mintError && (
            <div className="notice-banner">
              <span>{mintError}</span>
            </div>
          )}

          {onChainMint && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="kpi-strip">
                <div className="kpi-cell">
                  <div className="kpi-label">Live Solana Supply</div>
                  <div className="kpi-val tabular" style={{ fontSize: '16px' }}>
                    {onChainMint.supplyUi.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </div>
                  <div className="kpi-hint mono">Slot #{onChainMint.slot.toLocaleString('en-US')}</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Mint / Freeze Authority</div>
                  <div className="kpi-val" style={{ fontSize: '15px' }}>
                    {onChainMint.mintAuthority ? 'Mint Active' : 'Mint Renounced'}
                  </div>
                  <div className="kpi-hint">
                    {onChainMint.freezeAuthority ? 'Freeze Active (Custodial)' : 'Freeze Disabled'}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Top-10 Holder Share</div>
                  <div className="kpi-val tabular">
                    {holderInfo?.top10Pct != null
                      ? `${holderInfo.top10Pct.toFixed(1)}%`
                      : holderLoading
                        ? '…'
                        : '—'}
                  </div>
                  <div className="kpi-hint tabular">
                    {holderInfo?.holderCount
                      ? `${holderInfo.holderCount.toLocaleString('en-US')} total holders`
                      : holderLoading
                        ? 'Fetching holder brackets…'
                        : 'Holder bracket unavailable'}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Holder Gini (Lower Bound)</div>
                  <div className="kpi-val tabular">
                    {holderInfo?.bracketGiniLowerBound != null
                      ? holderInfo.bracketGiniLowerBound.toFixed(3)
                      : holderLoading
                        ? '…'
                        : '—'}
                  </div>
                  <div className="kpi-hint tabular">
                    {holderInfo?.gtScore != null
                      ? `GT Score ${holderInfo.gtScore.toFixed(1)}/100`
                      : onChainMint.program}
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
                      {`${holderInfo?.name ?? 'SPL Token'} (${holderInfo?.symbol ?? 'SPL'}) · ${holderInfo?.holderCount?.toLocaleString('en-US') ?? '—'} Holders`}
                    </text>
                    <text x="24" y="54" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fill="#526072">
                      {`Mint: ${onChainMint.mint} · Live Slot #${onChainMint.slot.toLocaleString('en-US')}`}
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
                      {`Solana Mainnet SPL Mint Audit · ${onChainMint.program.toUpperCase()}`}
                    </text>
                    <text x="24" y="54" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fill="#526072">
                      {`Mint: ${onChainMint.mint} · Live Slot #${onChainMint.slot.toLocaleString('en-US')}`}
                    </text>
                    <rect x="24" y="76" width="340" height="72" rx="4" fill="#EEF2F6" stroke="#D8E0E8" />
                    <text x="38" y="100" fontFamily="Inter, sans-serif" fontSize="11.5" fontWeight="600" fill="#526072">
                      Verified On-Chain Supply
                    </text>
                    <text x="38" y="128" fontFamily="JetBrains Mono, monospace" fontSize="18" fontWeight="700" fill="#0F172A">
                      {`${onChainMint.supplyUi.toLocaleString('en-US', { maximumFractionDigits: 0 })} (${onChainMint.decimals} dec)`}
                    </text>
                    <rect x="384" y="76" width="352" height="72" rx="4" fill="#ECFDF5" stroke="#A7F3D0" />
                    <text x="398" y="100" fontFamily="Inter, sans-serif" fontSize="11.5" fontWeight="600" fill="#065F46">
                      Authority Controls
                    </text>
                    <text x="398" y="128" fontFamily="Inter, sans-serif" fontSize="15" fontWeight="700" fill="#065F46">
                      {`${onChainMint.mintAuthority ? 'Mint Active' : 'Mint Renounced'} · ${onChainMint.freezeAuthority ? 'Freeze Active' : 'Freeze Disabled'}`}
                    </text>
                    <text x="24" y="178" fontFamily="Inter, sans-serif" fontSize="12" fontWeight="600" fill="#0F172A">
                      {matchedPools.length > 0
                        ? `Active DEX Liquidity Venues Indexed (${matchedPools.length} pools):`
                        : holderLoading
                          ? 'Fetching GeckoTerminal holder concentration brackets…'
                          : 'Holder bracket telemetry unavailable from this endpoint; Solana RPC fields verified live.'}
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

              {holderError && (
                <div style={{ fontSize: '12px', color: 'var(--accent-amber)' }}>
                  Note: Solana Mainnet RPC verification succeeded (Slot #{onChainMint.slot.toLocaleString('en-US')}), while holder enrichment reported: {holderError}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {auditMode === 'wallet' && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <input
              type="text"
              className="input-well mono"
              value={walletInput}
              onChange={(e) => setWalletInput(e.target.value)}
              placeholder="Paste any Solana wallet address (Base58)..."
              aria-label="Solana Wallet Owner Address"
              style={{ flex: '1 1 300px', minWidth: 0 }}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={walletLoading}
              onClick={() => runWalletAudit(walletInput)}
            >
              {walletLoading ? 'Scanning Token Accounts…' : 'Scan Wallet Exposure'}
            </button>
          </div>

          <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
            Queries live SPL Token &amp; Token-2022 holdings via{' '}
            <code className="mono">getTokenAccountsByOwner</code> and classifies Core Top-10 vs Mid-Cap vs Long-Tail exposure against active market data.
          </div>

          {walletError && (
            <div className="notice-banner" role="alert">
              <span>{walletError}</span>
              <button type="button" className="btn" onClick={onOpenSettings}>
                Configure Custom RPC
              </button>
            </div>
          )}

          {walletAudit && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="kpi-strip">
                <div className="kpi-cell">
                  <div className="kpi-label">SPL Token Accounts</div>
                  <div className="kpi-val tabular">{walletAudit.totalTokenAccounts}</div>
                  <div className="kpi-hint mono">Slot #{walletAudit.slot.toLocaleString('en-US')}</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Indexed USD Value</div>
                  <div className="kpi-val tabular">{formatUsdCompact(walletAudit.indexedUsdValue)}</div>
                  <div className="kpi-hint">Matched against live prices</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Long-Tail Value Share</div>
                  <div className="kpi-val tabular">{walletAudit.longTailUsdShare.toFixed(1)}%</div>
                  <div className="kpi-hint">Non-Top-10 ecosystem exposure</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Long-Tail Account Share</div>
                  <div className="kpi-val tabular">{walletAudit.longTailCountShare.toFixed(1)}%</div>
                  <div className="kpi-hint">Share of held SPL mints</div>
                </div>
              </div>

              <div className="chart-frame">
                <svg
                  ref={svgRef}
                  viewBox="0 0 760 220"
                  className="chart-svg"
                  role="img"
                  aria-label="Wallet SPL Long-Tail Exposure Breakdown"
                >
                  <rect width="760" height="220" fill="#FFFFFF" />
                  <text x="24" y="32" fontFamily="Inter, sans-serif" fontSize="14" fontWeight="700" fill="#0F172A">
                    Wallet SPL Portfolio Tier Composition
                  </text>
                  <text x="24" y="50" fontFamily="JetBrains Mono, monospace" fontSize="11" fill="#526072">
                    {`Owner: ${walletAudit.owner} · Slot #${walletAudit.slot.toLocaleString('en-US')}`}
                  </text>
                  {walletTierStats.map((st, idx) => {
                    const y = 74 + idx * 44;
                    const maxW = 420;
                    const w = Math.max(4, (st.pct / 100) * maxW);
                    const color =
                      idx === 0 ? '#1D4ED8' : idx === 1 ? '#0E7C66' : '#B45309';
                    return (
                      <g key={st.tier}>
                        <text x="24" y={y + 16} fontFamily="Inter, sans-serif" fontSize="12" fontWeight="600" fill="#0F172A">
                          {st.tier}
                        </text>
                        <rect x="200" y={y} width={maxW} height={22} rx={3} fill="#EEF2F6" />
                        <rect x="200" y={y} width={w} height={22} rx={3} fill={color} />
                        <text x={200 + maxW + 12} y={y + 16} fontFamily="JetBrains Mono, monospace" fontSize="11.5" fill="#0F172A">
                          {`${st.pct.toFixed(1)}% (${st.count} accts)`}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
