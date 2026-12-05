import React, { useState } from 'react';
import { inspectSplMint, type SplMintInspection } from '../data/solanaClient';
import { isValidSolanaAddress } from '../engine/onchainConcentration';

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
}

export const OnChainAuditPanel: React.FC<OnChainAuditPanelProps> = ({
  solanaRpcUrl,
  coingeckoApiKey,
  requestedMint,
}) => {
  const [mintInput, setMintInput] = useState(requestedMint || PRESET_MINTS[0].mint);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SplMintInspection | null>(null);

  React.useEffect(() => {
    if (requestedMint && isValidSolanaAddress(requestedMint)) {
      void runAudit(requestedMint);
    }
  }, [requestedMint]);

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
            className="toggle-chip"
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

      {!result && !error && !loading && (
        <div
          style={{
            padding: '22px',
            border: '1px dashed var(--border-hairline)',
            borderRadius: '4px',
            color: 'var(--ink-muted)',
            fontSize: '13px',
          }}
        >
          Select a preset token or paste any Solana SPL Mint address to query live Mainnet supply,
          mint/freeze authority status via Solana RPC, and multi-bracket holder Lorenz concentration
          via CoinGecko / GeckoTerminal on-chain data.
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
                  : 'Holder bracket unavailable'}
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

          {result.holderInfo && result.holderInfo.top10Pct != null && (
            <div style={{ border: '1px solid var(--border-hairline)', borderRadius: '4px', padding: '12px' }}>
              <div style={{ fontSize: '12.5px', fontWeight: 700, marginBottom: '8px' }}>
                Holder Distribution Brackets — {result.holderInfo.name ?? result.mint.slice(0, 8)} (
                {result.holderInfo.symbol ?? 'SPL'})
              </div>
              <div style={{ display: 'flex', height: '22px', borderRadius: '3px', overflow: 'hidden', border: '1px solid var(--border-hairline)' }}>
                {[
                  { label: 'Top 10', pct: result.holderInfo.top10Pct ?? 0, color: '#B45309' },
                  { label: '11–20', pct: result.holderInfo.mid11to20Pct ?? 0, color: '#1D4ED8' },
                  { label: '21–40', pct: result.holderInfo.tier21to40Pct ?? 0, color: '#0E7C66' },
                  { label: 'Long Tail', pct: result.holderInfo.restPct ?? 0, color: '#94A3B8' },
                ].map((seg) => (
                  <div
                    key={seg.label}
                    title={`${seg.label}: ${seg.pct.toFixed(2)}%`}
                    style={{
                      width: `${Math.max(0.5, seg.pct)}%`,
                      background: seg.color,
                    }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '8px', fontSize: '12px' }} className="tabular">
                <span><strong style={{ color: '#B45309' }}>Top 10:</strong> {(result.holderInfo.top10Pct ?? 0).toFixed(2)}%</span>
                <span><strong style={{ color: '#1D4ED8' }}>11–20:</strong> {(result.holderInfo.mid11to20Pct ?? 0).toFixed(2)}%</span>
                <span><strong style={{ color: '#0E7C66' }}>21–40:</strong> {(result.holderInfo.tier21to40Pct ?? 0).toFixed(2)}%</span>
                <span><strong style={{ color: '#526072' }}>Remaining tail:</strong> {(result.holderInfo.restPct ?? 0).toFixed(2)}%</span>
              </div>
            </div>
          )}

          {result.holderSourceError && (
            <div style={{ fontSize: '12px', color: 'var(--accent-amber)' }}>
              Note: On-chain RPC Mint inspection succeeded, but CoinGecko holder bracket query reported: {result.holderSourceError}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
