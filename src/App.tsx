import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, SlidersHorizontal, AlertTriangle, Database } from 'lucide-react';
import {
  loadVerifiedSnapshotDatasetAsync,
  readCachedLiveDataset,
  syncLiveMarketData,
  type ApiSettings,
  type AtlasDataset,
} from './data/liveDataClient';
import { generateDeterministicParetoSimulation } from './data/simulationModel';
import {
  DEFAULT_SOLANA_RPC,
  fetchSolanaTelemetry,
  type SolanaTelemetry,
} from './data/solanaClient';
import { computeLorenzAnalysis, filterAssetsForMethodology } from './engine/lorenzGini';
import { computeSurvivalCohorts, enrichPools } from './engine/poolSurvival';
import { computeSectorDispersion, SECTOR_META } from './engine/sectorDispersion';
import { formatPct, formatProvenanceTag, formatUsdCompact } from './engine/storyExport';
import type {
  DispersionPoint,
  EnrichedPool,
  MarketAsset,
  SectorKey,
  ViewTab,
} from './engine/types';
import { LorenzChart } from './components/LorenzChart';
import { DispersionChart } from './components/DispersionChart';
import { SurvivalChart } from './components/SurvivalChart';
import { OnChainAuditPanel } from './components/OnChainAuditPanel';
import { StoryCardRail } from './components/StoryCardRail';
import { SettingsModal } from './components/SettingsModal';

const DEFAULT_HEADLINES: Record<ViewTab, { title: string; thesis: string }> = {
  lorenz: {
    title: 'Solana liquidity remains deeply skewed toward top-decile assets',
    thesis:
      'Lorenz distribution of 24-hour trading volume and market capitalization across CoinGecko Solana ecosystem markets.',
  },
  dispersion: {
    title: 'Tokenized equities (xStocks) punch above their FDV weight in daily turnover',
    thesis:
      'Cross-sector comparison of FDV scale versus 24-hour trading volume across DeFi, Solana Memes, AI Agents, and Tokenized Stocks.',
  },
  survival: {
    title: 'Newborn Solana DEX pools churn harder with thinner unique-trader breadth',
    thesis:
      'Liquidity depth turnover (Volume / Reserve) and unique-trader ratios stratified across pool creation age cohorts.',
  },
  onchain: {
    title: 'On-chain SPL Mint authority & multi-bracket holder Gini verification',
    thesis:
      'Live Solana Mainnet RPC account parsing paired with CoinGecko / GeckoTerminal holder concentration brackets.',
  },
};

export function App() {
  const [settings, setSettings] = useState<ApiSettings>(() => ({
    coingeckoApiKey:
      import.meta.env.VITE_COINGECKO_DEMO_API_KEY ||
      import.meta.env.VITE_COINGECKO_PRO_API_KEY ||
      '',
    coingeckoTier: import.meta.env.VITE_COINGECKO_PRO_API_KEY
      ? 'pro'
      : import.meta.env.VITE_COINGECKO_DEMO_API_KEY
        ? 'demo'
        : 'public',
    solanaRpcUrl: DEFAULT_SOLANA_RPC,
  }));

  const [activeTab, setActiveTab] = useState<ViewTab>('lorenz');
  const [lorenzMetric, setLorenzMetric] = useState<'volume' | 'market_cap'>('volume');
  const [excludeStablecoins, setExcludeStablecoins] = useState(true);
  const [activeSectors, setActiveSectors] = useState<Record<SectorKey, boolean>>({
    defi: true,
    meme: true,
    ai: true,
    tokenized_stocks: true,
  });

  const [dataset, setDataset] = useState<AtlasDataset | null>(() => readCachedLiveDataset());
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string>('Syncing CoinGecko & Solana RPC…');
  const [telemetry, setTelemetry] = useState<SolanaTelemetry | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [simAlpha, setSimAlpha] = useState(1.35);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<MarketAsset | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<DispersionPoint | null>(null);
  const [selectedPool, setSelectedPool] = useState<EnrichedPool | null>(null);
  const [requestedMint, setRequestedMint] = useState<string | null>(null);

  const [headlines, setHeadlines] = useState(DEFAULT_HEADLINES);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const runLiveSync = async (includeAllSectors: boolean, customSettings = settings) => {
    setSyncing(true);
    setSyncProgress('Connecting to CoinGecko API & Solana RPC…');
    try {
      const [marketRes, solRes] = await Promise.all([
        syncLiveMarketData(
          customSettings,
          includeAllSectors,
          (msg) => setSyncProgress(msg),
          (partial) => setDataset(partial),
        ),
        fetchSolanaTelemetry(customSettings.solanaRpcUrl).catch(() => null),
      ]);
      setDataset(marketRes);
      if (solRes) setTelemetry(solRes);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    fetchSolanaTelemetry(settings.solanaRpcUrl)
      .then((t) => setTelemetry(t))
      .catch(() => null);

    if (!dataset) {
      void runLiveSync(false, settings);
    }
  }, []);

  useEffect(() => {
    if (
      activeTab === 'dispersion' &&
      dataset &&
      dataset.provenance !== 'SIMULATION' &&
      dataset.provenance !== 'VERIFIED_SNAPSHOT' &&
      dataset.sectorAssets.length === 0 &&
      !syncing
    ) {
      void runLiveSync(true);
    }
  }, [activeTab, dataset, syncing]);

  const handleTabChange = (next: ViewTab) => {
    setActiveTab(next);
    setSelectedAsset(null);
    setSelectedPoint(null);
    setSelectedPool(null);
    if (
      next === 'dispersion' &&
      dataset &&
      dataset.provenance !== 'SIMULATION' &&
      dataset.provenance !== 'VERIFIED_SNAPSHOT' &&
      dataset.sectorAssets.length === 0 &&
      !syncing
    ) {
      void runLiveSync(true);
    }
  };

  const handleLoadSnapshot = async () => {
    const snap = await loadVerifiedSnapshotDatasetAsync();
    setDataset(snap);
  };

  const handleEnterSimulation = (alpha: number) => {
    setSimAlpha(alpha);
    const sim = generateDeterministicParetoSimulation({ alpha, count: 50 });
    setDataset({
      provenance: 'SIMULATION',
      fetchedAtIso: new Date().toISOString(),
      ecosystem: sim.ecosystem,
      sectorAssets: sim.sectorAssets,
      pools: sim.pools,
    });
  };

  // Pure Engine Computations
  const lorenzAssets = useMemo(
    () => filterAssetsForMethodology(dataset?.ecosystem ?? [], excludeStablecoins),
    [dataset?.ecosystem, excludeStablecoins],
  );

  const lorenzAnalysis = useMemo(
    () =>
      computeLorenzAnalysis(
        lorenzAssets.map((a) => ({
          label: a.name,
          symbol: a.symbol,
          value: lorenzMetric === 'volume' ? a.volume24hUsd : a.marketCapUsd,
        })),
      ),
    [lorenzAssets, lorenzMetric],
  );

  const dispersion = useMemo(
    () => computeSectorDispersion(dataset?.sectorAssets ?? []),
    [dataset?.sectorAssets],
  );

  const enrichedPools = useMemo(() => enrichPools(dataset?.pools ?? []), [dataset?.pools]);
  const survivalCohorts = useMemo(() => computeSurvivalCohorts(enrichedPools), [enrichedPools]);

  const effectiveSlot = telemetry?.slot ?? dataset?.snapshotSlot ?? null;
  const isInitialLoading = syncing && !dataset;
  const provenance = dataset?.provenance ?? 'ERROR';
  const provenanceLabel = isInitialLoading
    ? syncProgress.toUpperCase()
    : formatProvenanceTag(provenance, dataset?.fetchedAtIso ?? null, effectiveSlot);

  const pillClass = isInitialLoading
    ? 'loading'
    : provenance === 'LIVE_API'
      ? 'live'
      : provenance === 'CACHED_LIVE'
        ? 'cached'
        : provenance === 'VERIFIED_SNAPSHOT'
          ? 'snapshot'
          : provenance === 'SIMULATION'
            ? 'simulation'
            : 'error';

  const currentStory = headlines[activeTab];

  const filteredLedgerAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...lorenzAssets].sort((a, b) =>
      lorenzMetric === 'volume' ? b.volume24hUsd - a.volume24hUsd : b.marketCapUsd - a.marketCapUsd,
    );
    if (!q) return sorted.slice(0, 25);
    return sorted
      .filter((a) => a.name.toLowerCase().includes(q) || a.symbol.toLowerCase().includes(q))
      .slice(0, 25);
  }, [lorenzAssets, lorenzMetric, searchQuery]);

  const filteredDispersion = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dispersion.allPoints
      .filter((p) => activeSectors[p.sector])
      .filter(
        (p) =>
          !q ||
          p.asset.name.toLowerCase().includes(q) ||
          p.asset.symbol.toLowerCase().includes(q),
      )
      .sort((a, b) => b.turnoverRatio - a.turnoverRatio)
      .slice(0, 30);
  }, [dispersion.allPoints, activeSectors, searchQuery]);

  const filteredPools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedPools
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.dexName.toLowerCase().includes(q),
      )
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
      .slice(0, 30);
  }, [enrichedPools, searchQuery]);

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-lockup">
            <img src="./brand-mark.png" alt="LongTail Atlas emblem" className="brand-mark" />
            <span className="brand-name">LongTail Atlas</span>
            <span className="brand-sub hide-mobile">Solana Market Structure Studio</span>
          </div>

          <div className="topbar-telemetry">
            <span className={`provenance-pill ${pillClass}`} title={provenanceLabel}>
              <span className="provenance-dot" />
              <span className="mono">{provenanceLabel}</span>
            </span>
            {telemetry?.tps && (
              <span className="provenance-pill hide-mobile mono">
                {telemetry.tps.toLocaleString('en-US')} TPS
              </span>
            )}
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn"
              disabled={syncing}
              onClick={() => runLiveSync(activeTab === 'dispersion')}
            >
              <RefreshCw size={13} />
              {syncing ? 'Syncing…' : 'Sync Live'}
            </button>
            <button type="button" className="btn" onClick={() => setSettingsOpen(true)}>
              <SlidersHorizontal size={13} />
              <span className="hide-mobile">API & Sandbox</span>
            </button>
          </div>
        </div>
      </header>

      <main className="workspace">
        <section className="main-col">
          {/* Truthfulness & Rate-Limit Notice Banner */}
          {dataset?.provenance === 'ERROR' && (
            <div className="notice-banner" role="alert">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={16} />
                <span>
                  <strong>Live API Sync Unavailable:</strong> {dataset.errorMessage}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" className="btn" onClick={() => runLiveSync(activeTab === 'dispersion')}>
                  Retry Live Sync
                </button>
                <button type="button" className="btn btn-primary" onClick={handleLoadSnapshot}>
                  Load Verified Captured Snapshot
                </button>
                <button type="button" className="btn btn-amber" onClick={() => handleEnterSimulation(simAlpha)}>
                  Enter Deterministic Simulation
                </button>
              </div>
            </div>
          )}

          {dataset?.provenance !== 'ERROR' &&
            dataset?.partialErrors &&
            dataset.partialErrors.length > 0 && (
              <div className="notice-banner" role="status">
                <span>
                  <strong>Partial Rate Limit Notice:</strong> {dataset.partialErrors[0]}
                </span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={syncing}
                    onClick={() => runLiveSync(activeTab === 'dispersion')}
                  >
                    Retry Missing Feeds
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleLoadSnapshot}>
                    Load Verified Captured Snapshot
                  </button>
                </div>
              </div>
            )}

          {dataset?.provenance === 'SIMULATION' && (
            <div className="notice-banner">
              <span>
                <strong>DETERMINISTIC SIMULATION ONLY:</strong> Viewing synthetic Pareto power-law model (α = {simAlpha.toFixed(2)}). Not live CoinGecko data.
              </span>
              <button type="button" className="btn btn-primary" onClick={() => runLiveSync(false)}>
                Exit to Live CoinGecko Sync
              </button>
            </div>
          )}

          {dataset?.provenance === 'VERIFIED_SNAPSHOT' && (
            <div className="notice-banner" style={{ background: '#EFF6FF', borderColor: '#93C5FD', color: '#1E3A8A' }}>
              <span>
                <strong>VERIFIED CAPTURED SNAPSHOT:</strong> Historical unmodified CoinGecko & GeckoTerminal payload captured at {dataset.fetchedAtIso.replace('T', ' ').slice(0, 19)} UTC.
              </span>
              <button type="button" className="btn" onClick={() => runLiveSync(activeTab === 'dispersion')}>
                Attempt Live Re-Sync
              </button>
            </div>
          )}

          {/* View Switcher & Methodology Controls */}
          <div className="controls-bar">
            <nav className="tab-strip" aria-label="Analytical views">
              <button
                type="button"
                className={`tab-btn ${activeTab === 'lorenz' ? 'active' : ''}`}
                onClick={() => handleTabChange('lorenz')}
              >
                Lorenz & Gini
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'dispersion' ? 'active' : ''}`}
                onClick={() => handleTabChange('dispersion')}
              >
                Sector Quadrant
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'survival' ? 'active' : ''}`}
                onClick={() => handleTabChange('survival')}
              >
                Pool Survival
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === 'onchain' ? 'active' : ''}`}
                onClick={() => handleTabChange('onchain')}
              >
                On-Chain Mint Audit
              </button>
            </nav>

            <div className="filter-cluster">
              {activeTab === 'lorenz' && (
                <>
                  <button
                    type="button"
                    className={`toggle-chip ${excludeStablecoins ? 'on' : ''}`}
                    onClick={() => setExcludeStablecoins((v) => !v)}
                  >
                    {excludeStablecoins ? 'Excluding USDT/USDC' : 'Including Global Stables'}
                  </button>
                  <div className="tab-strip">
                    <button
                      type="button"
                      className={`tab-btn ${lorenzMetric === 'volume' ? 'active' : ''}`}
                      onClick={() => setLorenzMetric('volume')}
                    >
                      24h Volume
                    </button>
                    <button
                      type="button"
                      className={`tab-btn ${lorenzMetric === 'market_cap' ? 'active' : ''}`}
                      onClick={() => setLorenzMetric('market_cap')}
                    >
                      Market Cap
                    </button>
                  </div>
                </>
              )}

              {activeTab === 'dispersion' && (
                <>
                  {(Object.keys(SECTOR_META) as SectorKey[]).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className={`toggle-chip ${activeSectors[sec] ? 'on' : ''}`}
                      onClick={() =>
                        setActiveSectors((prev) => ({ ...prev, [sec]: !prev[sec] }))
                      }
                    >
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          background: SECTOR_META[sec].color,
                        }}
                      />
                      {sec === 'tokenized_stocks'
                        ? 'xStocks'
                        : sec === 'meme'
                          ? 'Memes'
                          : sec === 'ai'
                            ? 'AI'
                            : 'DeFi'}
                    </button>
                  ))}
                  {dataset && dataset.sectorAssets.length === 0 && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={syncing}
                      onClick={() => runLiveSync(true)}
                    >
                      <Database size={13} />
                      Sync All 4 Sectors
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Primary Focal Chart Sheet */}
          <article className="sheet">
            <div className="sheet-header">
              <div>
                <h1 className="sheet-title serif-title">{currentStory.title}</h1>
                <p className="sheet-subtitle">{currentStory.thesis}</p>
              </div>
            </div>

            {activeTab === 'lorenz' && (
              <>
                <div className="kpi-strip">
                  <div className="kpi-cell">
                    <div className="kpi-label">Gini Coefficient</div>
                    <div className="kpi-val tabular">{lorenzAnalysis.gini.toFixed(3)}</div>
                    <div className="kpi-hint">0.00 = equal · 1.00 = monopoly</div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-label">Top 10% Share</div>
                    <div className="kpi-val tabular">{formatPct(lorenzAnalysis.top10Share)}</div>
                    <div className="kpi-hint tabular">
                      Bottom 50%: {formatPct(lorenzAnalysis.bottom50Share)}
                    </div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-label">Nakamoto-50 Count</div>
                    <div className="kpi-val tabular">
                      {lorenzAnalysis.nakamoto50Count} / {lorenzAnalysis.assetCount}
                    </div>
                    <div className="kpi-hint">Assets driving 50% of total</div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-label">HHI Concentration</div>
                    <div className="kpi-val tabular">
                      {Math.round(lorenzAnalysis.hhi).toLocaleString('en-US')}
                    </div>
                    <div className="kpi-hint">Scale 0–10,000 (&gt;2,500 high)</div>
                  </div>
                </div>

                {lorenzAnalysis.assetCount > 0 ? (
                  <LorenzChart
                    analysis={lorenzAnalysis}
                    metricLabel={lorenzMetric === 'volume' ? '24h Volume' : 'Market Cap'}
                    svgRef={svgRef}
                    onSelectAsset={(sym) => {
                      const hit = lorenzAssets.find((a) => a.symbol === sym);
                      if (hit) setSelectedAsset(hit);
                    }}
                  />
                ) : (
                  <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
                    {syncing ? 'Fetching live Solana ecosystem markets from CoinGecko…' : 'No ecosystem data loaded yet. Use Sync Live or Load Verified Snapshot above.'}
                  </div>
                )}
              </>
            )}

            {activeTab === 'dispersion' && (
              <>
                <div className="kpi-strip">
                  {dispersion.summaries.map((s) => (
                    <div className="kpi-cell" key={s.sector}>
                      <div className="kpi-label" style={{ color: s.color }}>{s.label}</div>
                      <div className="kpi-val tabular">
                        {(s.medianTurnoverRatio * 100).toFixed(1)}%
                      </div>
                      <div className="kpi-hint tabular">
                        Med Vol/FDV · n={s.count} · ρ={s.spearmanLogVolFdv.toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>

                {dispersion.allPoints.length > 0 ? (
                  <DispersionChart
                    points={dispersion.allPoints}
                    summaries={dispersion.summaries}
                    globalMedianFdv={dispersion.globalMedianFdv}
                    globalMedianTurnover={dispersion.globalMedianTurnover}
                    activeSectors={activeSectors}
                    svgRef={svgRef}
                    onSelectPoint={(pt) => setSelectedPoint(pt)}
                  />
                ) : (
                  <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
                    <p style={{ marginBottom: '12px' }}>
                      {syncing
                        ? syncProgress
                        : 'Click "Sync All 4 Sectors" or load the verified snapshot to compare cross-sector efficiency.'}
                    </p>
                    {!syncing && (
                      <button type="button" className="btn btn-primary" onClick={() => runLiveSync(true)}>
                        Sync All 4 Sectors
                      </button>
                    )}
                  </div>
                )}
              </>
            )}

            {activeTab === 'survival' && (
              <>
                <div className="kpi-strip">
                  {survivalCohorts.map((c) => (
                    <div className="kpi-cell" key={c.cohort}>
                      <div className="kpi-label">Age {c.label}</div>
                      <div className="kpi-val tabular">{c.medianDepthTurnover.toFixed(2)}x</div>
                      <div className="kpi-hint tabular">
                        n={c.count} · Med Res {formatUsdCompact(c.medianReserveUsd)}
                      </div>
                    </div>
                  ))}
                </div>

                {enrichedPools.length > 0 ? (
                  <SurvivalChart
                    cohorts={survivalCohorts}
                    pools={enrichedPools}
                    svgRef={svgRef}
                    onSelectPool={(pool) => setSelectedPool(pool)}
                  />
                ) : (
                  <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
                    {syncing ? 'Loading Solana DEX pool cohorts from GeckoTerminal…' : 'No pool cohort data loaded yet.'}
                  </div>
                )}
              </>
            )}

            {activeTab === 'onchain' && (
              <OnChainAuditPanel
                solanaRpcUrl={settings.solanaRpcUrl}
                coingeckoApiKey={settings.coingeckoApiKey}
                requestedMint={requestedMint}
                pools={enrichedPools}
                svgRef={svgRef}
              />
            )}

            <footer className="sheet-footer">
              <span className="coingecko-badge">Data by CoinGecko API</span>
              <span className="mono">{provenanceLabel}</span>
            </footer>
          </article>

          {/* Searchable Ledger Table below chart */}
          {activeTab !== 'onchain' && (
            <section className="sheet" aria-label="Underlying Cohort Ledger">
              <div className="ledger-controls">
                <strong style={{ fontSize: '13.5px' }}>
                  {activeTab === 'lorenz'
                    ? 'Ranked Ecosystem Constituent Ledger'
                    : activeTab === 'dispersion'
                      ? 'Cross-Sector Turnover & Float Ledger'
                      : 'Solana DEX Pool Microstructure Ledger'}
                </strong>
                <input
                  type="search"
                  className="input-well"
                  placeholder="Filter by ticker, name, or DEX…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ width: '220px' }}
                />
              </div>

              <div className="table-scroll">
                {activeTab === 'lorenz' && (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Asset</th>
                        <th className="num-right">Price</th>
                        <th className="num-right">24h Move</th>
                        <th className="num-right">Market Cap</th>
                        <th className="num-right">24h Volume</th>
                        <th className="num-right">Vol / MC</th>
                      </tr>
                    </thead>
                    <tbody className="tabular">
                      {filteredLedgerAssets.map((a, i) => (
                        <tr
                          key={a.id}
                          className={selectedAsset?.id === a.id ? 'selected' : ''}
                          onClick={() => setSelectedAsset(a)}
                        >
                          <td className="mono">#{i + 1}</td>
                          <td>
                            <strong>{a.symbol.toUpperCase()}</strong>{' '}
                            <span style={{ color: 'var(--ink-muted)' }}>{a.name}</span>
                          </td>
                          <td className="num-right">${a.priceUsd < 0.01 ? a.priceUsd.toFixed(6) : a.priceUsd.toFixed(3)}</td>
                          <td
                            className="num-right"
                            style={{ color: a.priceChange24hPct >= 0 ? 'var(--accent-atlas)' : 'var(--accent-amber)' }}
                          >
                            {a.priceChange24hPct >= 0 ? '+' : ''}
                            {a.priceChange24hPct.toFixed(2)}%
                          </td>
                          <td className="num-right">{formatUsdCompact(a.marketCapUsd)}</td>
                          <td className="num-right">{formatUsdCompact(a.volume24hUsd)}</td>
                          <td className="num-right">
                            {a.marketCapUsd > 0 ? `${((a.volume24hUsd / a.marketCapUsd) * 100).toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === 'dispersion' && (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Asset</th>
                        <th>Sector</th>
                        <th>Quadrant</th>
                        <th className="num-right">FDV</th>
                        <th className="num-right">24h Volume</th>
                        <th className="num-right">Vol / FDV</th>
                        <th className="num-right">Float %</th>
                      </tr>
                    </thead>
                    <tbody className="tabular">
                      {filteredDispersion.map((p) => (
                        <tr
                          key={`${p.sector}-${p.asset.id}`}
                          className={selectedPoint?.asset.id === p.asset.id ? 'selected' : ''}
                          onClick={() => setSelectedPoint(p)}
                        >
                          <td>
                            <strong>{p.asset.symbol.toUpperCase()}</strong>{' '}
                            <span style={{ color: 'var(--ink-muted)' }}>{p.asset.name}</span>
                          </td>
                          <td>
                            <span className="sector-badge" style={{ color: SECTOR_META[p.sector].color }}>
                              {SECTOR_META[p.sector].label}
                            </span>
                          </td>
                          <td>{p.quadrant}</td>
                          <td className="num-right">{formatUsdCompact(p.asset.fdvUsd)}</td>
                          <td className="num-right">{formatUsdCompact(p.asset.volume24hUsd)}</td>
                          <td className="num-right">{(p.turnoverRatio * 100).toFixed(2)}%</td>
                          <td className="num-right">
                            {p.floatRatio != null ? `${(p.floatRatio * 100).toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === 'survival' && (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Pool</th>
                        <th>DEX</th>
                        <th className="num-right">Age</th>
                        <th className="num-right">Reserve</th>
                        <th className="num-right">24h Volume</th>
                        <th className="num-right">Depth Turn</th>
                        <th className="num-right">Unique / Tx</th>
                      </tr>
                    </thead>
                    <tbody className="tabular">
                      {filteredPools.map((p) => (
                        <tr
                          key={p.address}
                          className={selectedPool?.address === p.address ? 'selected' : ''}
                          onClick={() => setSelectedPool(p)}
                        >
                          <td><strong>{p.name}</strong></td>
                          <td>{p.dexName}</td>
                          <td className="num-right">{p.ageDays.toFixed(1)}d</td>
                          <td className="num-right">{formatUsdCompact(p.reserveUsd)}</td>
                          <td className="num-right">{formatUsdCompact(p.volume24hUsd)}</td>
                          <td className="num-right">{p.depthTurnover.toFixed(2)}x</td>
                          <td className="num-right">{(p.traderUniqueness * 100).toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          )}
        </section>

        <StoryCardRail
          activeTab={activeTab}
          headline={currentStory.title}
          onHeadlineChange={(val) =>
            setHeadlines((prev) => ({
              ...prev,
              [activeTab]: { ...prev[activeTab], title: val },
            }))
          }
          thesis={currentStory.thesis}
          onThesisChange={(val) =>
            setHeadlines((prev) => ({
              ...prev,
              [activeTab]: { ...prev[activeTab], thesis: val },
            }))
          }
          provenanceLine={provenanceLabel}
          svgRef={svgRef}
          lorenz={lorenzAnalysis}
          sectors={dispersion.summaries}
          cohorts={survivalCohorts}
          excludeStablecoins={excludeStablecoins}
          selectedAsset={selectedAsset}
          selectedPoint={selectedPoint}
          selectedPool={selectedPool}
          onJumpToMintAudit={(mint) => {
            if (mint) setRequestedMint(mint);
            setActiveTab('onchain');
          }}
        />
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          simAlpha={simAlpha}
          isSimulation={provenance === 'SIMULATION'}
          onSaveSettings={(next) => {
            setSettings(next);
            void runLiveSync(activeTab === 'dispersion', next);
          }}
          onEnterSimulation={handleEnterSimulation}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
