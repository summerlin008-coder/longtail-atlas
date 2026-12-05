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
import { SortableLedger, type LedgerColumn } from './components/SortableLedger';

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
    title: 'Younger Solana DEX pools show wider turnover spread with thinner trader breadth',
    thesis:
      'Cross-sectional liquidity depth turnover (Volume / Reserve) and unique-trader ratios stratified across pool creation age cohorts.',
  },
  onchain: {
    title: 'On-chain SPL Mint authority & multi-bracket holder Gini verification',
    thesis:
      'Live Solana Mainnet RPC account parsing paired with CoinGecko / GeckoTerminal holder concentration brackets and wallet long-tail scans.',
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
  const [svgVersion, setSvgVersion] = useState(0);
  const dataEpochRef = useRef(0);
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 768px)');
    const sync = () => setIsCompactViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const runLiveSync = async (includeAllSectors: boolean, customSettings = settings) => {
    const epoch = ++dataEpochRef.current;
    setSyncing(true);
    setSyncProgress('Connecting to CoinGecko API & Solana RPC…');
    try {
      const [marketRes, solRes] = await Promise.all([
        syncLiveMarketData(
          customSettings,
          includeAllSectors,
          (msg) => setSyncProgress(msg),
          (partial) => {
            if (dataEpochRef.current === epoch) setDataset(partial);
          },
        ),
        fetchSolanaTelemetry(customSettings.solanaRpcUrl).catch(() => null),
      ]);
      if (dataEpochRef.current === epoch) {
        setDataset(marketRes);
      }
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
      dataset.sourceStatus?.sectors !== 'error' &&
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
      dataset.sourceStatus?.sectors !== 'error' &&
      !syncing
    ) {
      void runLiveSync(true);
    }
  };

  const handleLoadSnapshot = async () => {
    dataEpochRef.current += 1;
    const snap = await loadVerifiedSnapshotDatasetAsync();
    setDataset(snap);
  };

  const handleEnterSimulation = (alpha: number) => {
    dataEpochRef.current += 1;
    setSimAlpha(alpha);
    const sim = generateDeterministicParetoSimulation({ alpha, count: 50 });
    setDataset({
      provenance: 'SIMULATION',
      fetchedAtIso: new Date().toISOString(),
      ecosystem: sim.ecosystem,
      sectorAssets: sim.sectorAssets,
      pools: sim.pools,
      sourceStatus: {
        ecosystem: 'simulation',
        sectors: 'simulation',
        pools: 'simulation',
      },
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
  const isInitialEcoLoading = syncing && (!dataset || dataset.ecosystem.length === 0);
  const provenance = dataset?.provenance ?? (syncing ? 'LIVE_API' : 'ERROR');
  const provenanceLabel = isInitialEcoLoading
    ? syncProgress.toUpperCase()
    : formatProvenanceTag(provenance, dataset?.fetchedAtIso ?? null, effectiveSlot);

  const pillClass = isInitialEcoLoading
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

  // Explicit Methodology Context Strip (Sample, Filter, Denominator, Partial Coverage)
  const methodologyNote = useMemo(() => {
    if (activeTab === 'lorenz') {
      const denom = lorenzAnalysis.assetCount > 0 ? formatUsdCompact(lorenzAnalysis.totalValue) : 'pending';
      const excl = excludeStablecoins
        ? 'Excl. fiat stablecoins (USDT/USDC/USD1/USDG/SOFID/PYUSD/USDS/USDe/EURC)'
        : 'Incl. all fiat-pegged stablecoins';
      return `Sample: Top 80 CoinGecko Solana markets (n=${lorenzAnalysis.assetCount}) · ${excl} · Denom (${lorenzMetric === 'volume' ? '24h Vol' : 'MCap'}): ${denom}`;
    }
    if (activeTab === 'dispersion') {
      const visibleCount = dispersion.allPoints.filter((p) => activeSectors[p.sector]).length;
      const loadedCount = dispersion.summaries.filter((s) => s.count > 0).length;
      const failedList = dataset?.sectorCoverage?.failed ?? [];
      const partialTag =
        failedList.length > 0
          ? ` · Partial coverage (${loadedCount}/4 sectors; unavailable: ${failedList.map((f) => f.label).join(', ')})`
          : ` · Coverage: ${loadedCount}/4 sectors`;
      return `Sample: n=${visibleCount} assets (top 35/sector) · Median turnover ${(dispersion.globalMedianTurnover * 100).toFixed(1)}%${partialTag}`;
    }
    if (activeTab === 'survival') {
      return `Sample: n=${enrichedPools.length} active Solana DEX pools (cross-sectional age-cohort turnover, not longitudinal survival) · Organic ≥35% unique/tx`;
    }
    return `Live Solana Mainnet JSON-RPC (getAccountInfo / getTokenAccountsByOwner) paired with CoinGecko & GeckoTerminal holder brackets`;
  }, [activeTab, lorenzAnalysis, excludeStablecoins, lorenzMetric, dispersion, activeSectors, enrichedPools.length, dataset?.sectorCoverage]);

  // Filtered collections (full list — SortableLedger handles typed sorting, Show All, and CSV export)
  const filteredLedgerAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = [...lorenzAssets].sort((a, b) =>
      lorenzMetric === 'volume' ? b.volume24hUsd - a.volume24hUsd : b.marketCapUsd - a.marketCapUsd,
    );
    if (!q) return base;
    return base.filter(
      (a) => a.name.toLowerCase().includes(q) || a.symbol.toLowerCase().includes(q),
    );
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
      );
  }, [dispersion.allPoints, activeSectors, searchQuery]);

  const filteredPools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedPools.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.dexName.toLowerCase().includes(q) ||
        p.baseSymbol.toLowerCase().includes(q),
    );
  }, [enrichedPools, searchQuery]);

  // Scoped panel warning (only shown inside the affected tab, never pushing global mobile tabs down)
  const scopedFeedError =
    activeTab === 'lorenz'
      ? dataset?.sourceErrors?.ecosystem
      : activeTab === 'dispersion'
        ? dataset?.sourceErrors?.sectors
        : activeTab === 'survival'
          ? dataset?.sourceErrors?.pools
          : undefined;

  const lorenzColumns: Array<LedgerColumn<MarketAsset>> = useMemo(() => {
    const total = lorenzAnalysis.totalValue;
    return [
      {
        key: 'name',
        label: 'Asset',
        align: 'left',
        sortValue: (a) => a.symbol.toUpperCase(),
        render: (a, idx) => (
          <>
            <span className="mono" style={{ color: 'var(--ink-muted)', marginRight: '6px' }}>
              #{idx + 1}
            </span>
            <strong>{a.symbol.toUpperCase()}</strong>{' '}
            <span style={{ color: 'var(--ink-muted)' }}>{a.name}</span>
          </>
        ),
        csvValue: (a) => `${a.symbol.toUpperCase()} (${a.name})`,
      },
      {
        key: 'price',
        label: 'Price',
        align: 'right',
        sortValue: (a) => a.priceUsd,
        render: (a) => `$${a.priceUsd < 0.01 ? a.priceUsd.toFixed(6) : a.priceUsd.toFixed(3)}`,
        csvValue: (a) => a.priceUsd,
      },
      {
        key: 'change',
        label: '24h Move',
        align: 'right',
        sortValue: (a) => a.priceChange24hPct,
        render: (a) => (
          <span style={{ color: a.priceChange24hPct >= 0 ? 'var(--accent-atlas)' : 'var(--accent-amber)' }}>
            {a.priceChange24hPct >= 0 ? '+' : ''}
            {a.priceChange24hPct.toFixed(2)}%
          </span>
        ),
        csvValue: (a) => Number(a.priceChange24hPct.toFixed(4)),
      },
      {
        key: 'mcap',
        label: 'Market Cap',
        align: 'right',
        sortValue: (a) => a.marketCapUsd,
        render: (a) => formatUsdCompact(a.marketCapUsd),
        csvValue: (a) => a.marketCapUsd,
      },
      {
        key: 'vol',
        label: '24h Volume',
        align: 'right',
        sortValue: (a) => a.volume24hUsd,
        render: (a) => formatUsdCompact(a.volume24hUsd),
        csvValue: (a) => a.volume24hUsd,
      },
      {
        key: 'share',
        label: 'Share %',
        align: 'right',
        sortValue: (a) =>
          total > 0 ? (lorenzMetric === 'volume' ? a.volume24hUsd : a.marketCapUsd) / total : 0,
        render: (a) => {
          const val = lorenzMetric === 'volume' ? a.volume24hUsd : a.marketCapUsd;
          return total > 0 ? `${((val / total) * 100).toFixed(2)}%` : '—';
        },
        csvValue: (a) => {
          const val = lorenzMetric === 'volume' ? a.volume24hUsd : a.marketCapUsd;
          return total > 0 ? Number(((val / total) * 100).toFixed(4)) : null;
        },
      },
      {
        key: 'turnover',
        label: 'Vol / MC',
        align: 'right',
        sortValue: (a) => (a.marketCapUsd > 0 ? a.volume24hUsd / a.marketCapUsd : null),
        render: (a) =>
          a.marketCapUsd > 0 ? `${((a.volume24hUsd / a.marketCapUsd) * 100).toFixed(1)}%` : '—',
        csvValue: (a) =>
          a.marketCapUsd > 0 ? Number(((a.volume24hUsd / a.marketCapUsd) * 100).toFixed(2)) : null,
      },
    ];
  }, [lorenzAnalysis.totalValue, lorenzMetric]);

  const dispersionColumns: Array<LedgerColumn<DispersionPoint>> = useMemo(
    () => [
      {
        key: 'asset',
        label: 'Asset',
        align: 'left',
        sortValue: (p) => p.asset.symbol.toUpperCase(),
        render: (p) => (
          <>
            <strong>{p.asset.symbol.toUpperCase()}</strong>{' '}
            <span style={{ color: 'var(--ink-muted)' }}>{p.asset.name}</span>
          </>
        ),
        csvValue: (p) => `${p.asset.symbol.toUpperCase()} (${p.asset.name})`,
      },
      {
        key: 'sector',
        label: 'Sector',
        align: 'left',
        sortValue: (p) => SECTOR_META[p.sector].label,
        render: (p) => (
          <span className="sector-badge" style={{ color: SECTOR_META[p.sector].color }}>
            {SECTOR_META[p.sector].label}
          </span>
        ),
        csvValue: (p) => SECTOR_META[p.sector].label,
      },
      {
        key: 'quadrant',
        label: 'Quadrant',
        align: 'left',
        sortValue: (p) => p.quadrant,
        render: (p) => p.quadrant,
        csvValue: (p) => p.quadrant,
      },
      {
        key: 'fdv',
        label: 'FDV',
        align: 'right',
        sortValue: (p) => p.asset.fdvUsd,
        render: (p) => formatUsdCompact(p.asset.fdvUsd),
        csvValue: (p) => p.asset.fdvUsd,
      },
      {
        key: 'vol',
        label: '24h Volume',
        align: 'right',
        sortValue: (p) => p.asset.volume24hUsd,
        render: (p) => formatUsdCompact(p.asset.volume24hUsd),
        csvValue: (p) => p.asset.volume24hUsd,
      },
      {
        key: 'turnover',
        label: 'Vol / FDV',
        align: 'right',
        sortValue: (p) => p.turnoverRatio,
        render: (p) => `${(p.turnoverRatio * 100).toFixed(2)}%`,
        csvValue: (p) => Number((p.turnoverRatio * 100).toFixed(4)),
      },
      {
        key: 'float',
        label: 'Float %',
        align: 'right',
        sortValue: (p) => p.floatRatio,
        render: (p) => (p.floatRatio != null ? `${(p.floatRatio * 100).toFixed(1)}%` : '—'),
        csvValue: (p) => (p.floatRatio != null ? Number((p.floatRatio * 100).toFixed(2)) : null),
      },
    ],
    [],
  );

  const poolColumns: Array<LedgerColumn<EnrichedPool>> = useMemo(
    () => [
      {
        key: 'pool',
        label: 'Pool',
        align: 'left',
        sortValue: (p) => p.name,
        render: (p) => <strong>{p.name}</strong>,
        csvValue: (p) => p.name,
      },
      {
        key: 'dex',
        label: 'DEX',
        align: 'left',
        sortValue: (p) => p.dexName,
        render: (p) => p.dexName,
        csvValue: (p) => p.dexName,
      },
      {
        key: 'age',
        label: 'Age',
        align: 'right',
        sortValue: (p) => p.ageDays,
        render: (p) => `${p.ageDays.toFixed(1)}d`,
        csvValue: (p) => Number(p.ageDays.toFixed(2)),
      },
      {
        key: 'reserve',
        label: 'Reserve',
        align: 'right',
        sortValue: (p) => p.reserveUsd,
        render: (p) => formatUsdCompact(p.reserveUsd),
        csvValue: (p) => p.reserveUsd,
      },
      {
        key: 'vol',
        label: '24h Volume',
        align: 'right',
        sortValue: (p) => p.volume24hUsd,
        render: (p) => formatUsdCompact(p.volume24hUsd),
        csvValue: (p) => p.volume24hUsd,
      },
      {
        key: 'turn',
        label: 'Depth Turn',
        align: 'right',
        sortValue: (p) => p.depthTurnover,
        render: (p) => `${p.depthTurnover.toFixed(2)}x`,
        csvValue: (p) => Number(p.depthTurnover.toFixed(4)),
      },
      {
        key: 'uniq',
        label: 'Unique / Tx',
        align: 'right',
        sortValue: (p) => p.traderUniqueness,
        render: (p) => `${(p.traderUniqueness * 100).toFixed(1)}%`,
        csvValue: (p) => Number((p.traderUniqueness * 100).toFixed(2)),
      },
    ],
    [],
  );

  const quickTopAssets = useMemo(() => {
    if (activeTab === 'lorenz') return filteredLedgerAssets.slice(0, 3);
    if (activeTab === 'dispersion') return filteredDispersion.slice(0, 3).map((p) => p.asset);
    return [];
  }, [activeTab, filteredLedgerAssets, filteredDispersion]);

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
          {/* View Switcher & Methodology Controls pinned cleanly at top */}
          <div className="controls-bar">
            <nav
              className="tab-strip"
              role="tablist"
              aria-label="Analytical views"
              onKeyDown={(e) => {
                const order: ViewTab[] = ['lorenz', 'dispersion', 'survival', 'onchain'];
                const idx = order.indexOf(activeTab);
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  handleTabChange(order[(idx + 1) % order.length]);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  handleTabChange(order[(idx - 1 + order.length) % order.length]);
                }
              }}
            >
              {(
                [
                  { id: 'lorenz', desktop: 'Lorenz & Gini', mobile: 'Lorenz' },
                  { id: 'dispersion', desktop: 'Sector Quadrant', mobile: 'Sectors' },
                  { id: 'survival', desktop: 'Pool Cohorts', mobile: 'Cohorts' },
                  { id: 'onchain', desktop: 'On-Chain Audit', mobile: 'On-Chain' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => handleTabChange(tab.id)}
                >
                  {isCompactViewport ? tab.mobile : tab.desktop}
                </button>
              ))}
            </nav>

            <div className="filter-cluster">
              {activeTab === 'lorenz' && (
                <>
                  <button
                    type="button"
                    className={`toggle-chip ${excludeStablecoins ? 'on' : ''}`}
                    onClick={() => setExcludeStablecoins((v) => !v)}
                  >
                    {excludeStablecoins ? 'Excluding Fiat Stablecoins' : 'Including Fiat Stablecoins'}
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

          {/* Global Simulation / Verified Snapshot / Full Failure Banners */}
          {dataset?.provenance === 'ERROR' && (
            <div className="notice-banner" role="alert">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={15} />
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
                <strong>VERIFIED CAPTURED SNAPSHOT:</strong> Historical unmodified CoinGecko &amp; GeckoTerminal payload captured at {dataset.fetchedAtIso.replace('T', ' ').slice(0, 19)} UTC.
              </span>
              <button type="button" className="btn" onClick={() => runLiveSync(activeTab === 'dispersion')}>
                Attempt Live Re-Sync
              </button>
            </div>
          )}

          {/* Primary Focal Chart Sheet */}
          <article className="sheet">
            <div className="sheet-header">
              <div>
                <h1 className="sheet-title serif-title">{currentStory.title}</h1>
                <p className="sheet-subtitle">{currentStory.thesis}</p>
              </div>
            </div>

            <div className="methodology-strip tabular">{methodologyNote}</div>

            {/* Panel-scoped partial warning (only shown when THIS tab's feed failed/throttled) */}
            {dataset?.provenance !== 'ERROR' && scopedFeedError && (
              <div className="notice-banner" role="status" style={{ marginBottom: '12px', padding: '9px 12px' }}>
                <span>
                  {activeTab === 'dispersion' && dataset?.sectorCoverage ? (
                    <>
                      <strong>
                        Partial Sector Coverage ({dataset.sectorCoverage.loaded.length}/4 loaded):
                      </strong>{' '}
                      {scopedFeedError}
                    </>
                  ) : (
                    <>
                      <strong>Feed Notice:</strong> {scopedFeedError}
                    </>
                  )}
                </span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={syncing}
                    onClick={() => runLiveSync(activeTab === 'dispersion')}
                  >
                    Retry Feed
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleLoadSnapshot}>
                    Load Verified Captured Snapshot
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'lorenz' && (
              <>
                <div className="kpi-strip">
                  <div className="kpi-cell">
                    <div className="kpi-label">Gini Coefficient</div>
                    <div className="kpi-val tabular">
                      {lorenzAnalysis.assetCount > 0 ? lorenzAnalysis.gini.toFixed(3) : '—'}
                    </div>
                    <div className="kpi-hint">0.00 = equal · 1.00 = monopoly</div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-label">Top 10% Share</div>
                    <div className="kpi-val tabular">
                      {lorenzAnalysis.assetCount > 0 ? formatPct(lorenzAnalysis.top10Share) : '—'}
                    </div>
                    <div className="kpi-hint tabular">
                      Bottom 50%: {lorenzAnalysis.assetCount > 0 ? formatPct(lorenzAnalysis.bottom50Share) : '—'}
                    </div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-label">Nakamoto-50 Count</div>
                    <div className="kpi-val tabular">
                      {lorenzAnalysis.assetCount > 0
                        ? `${lorenzAnalysis.nakamoto50Count} / ${lorenzAnalysis.assetCount}`
                        : '—'}
                    </div>
                    <div className="kpi-hint">Assets driving 50% of total</div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-label">HHI Concentration</div>
                    <div className="kpi-val tabular">
                      {lorenzAnalysis.assetCount > 0
                        ? Math.round(lorenzAnalysis.hhi).toLocaleString('en-US')
                        : '—'}
                    </div>
                    <div className="kpi-hint">Scale 0–10,000 (&gt;2,500 high)</div>
                  </div>
                </div>

                {lorenzAnalysis.assetCount > 0 ? (
                  <LorenzChart
                    analysis={lorenzAnalysis}
                    metricLabel={lorenzMetric === 'volume' ? '24h Volume' : 'Market Cap'}
                    selectedSymbol={selectedAsset?.symbol ?? null}
                    svgRef={svgRef}
                    onSelectAsset={(sym) => {
                      const hit = lorenzAssets.find((a) => a.symbol === sym);
                      if (hit) setSelectedAsset(hit);
                    }}
                  />
                ) : (
                  <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
                    {syncing
                      ? 'Fetching live Solana ecosystem markets from CoinGecko…'
                      : 'No ecosystem data loaded yet. Use Sync Live or Load Verified Snapshot.'}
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
                        {s.count > 0 ? `${(s.medianTurnoverRatio * 100).toFixed(1)}%` : '—'}
                      </div>
                      <div className="kpi-hint tabular">
                        {s.count > 0
                          ? `Med Vol/FDV · n=${s.count} · ρ=${s.spearmanLogVolFdv.toFixed(2)}`
                          : dataset?.sourceStatus?.sectors === 'loading'
                            ? 'Syncing sector…'
                            : 'No data synced'}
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
                    selectedId={selectedPoint?.asset.id ?? null}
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
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-primary" onClick={() => runLiveSync(true)}>
                          Sync All 4 Sectors
                        </button>
                        <button type="button" className="btn" onClick={handleLoadSnapshot}>
                          Load Verified Captured Snapshot
                        </button>
                      </div>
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
                      <div className="kpi-val tabular">
                        {c.count > 0 ? `${c.medianDepthTurnover.toFixed(2)}x` : '—'}
                      </div>
                      <div className="kpi-hint tabular">
                        {c.count > 0
                          ? `n=${c.count} · Med Res ${formatUsdCompact(c.medianReserveUsd)}`
                          : dataset?.sourceStatus?.pools === 'loading'
                            ? 'Syncing pools…'
                            : 'No cohort pools'}
                      </div>
                    </div>
                  ))}
                </div>

                {enrichedPools.length > 0 ? (
                  <SurvivalChart
                    cohorts={survivalCohorts}
                    pools={enrichedPools}
                    selectedAddress={selectedPool?.address ?? null}
                    svgRef={svgRef}
                    onSelectPool={(pool) => setSelectedPool(pool)}
                  />
                ) : (
                  <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
                    <p style={{ marginBottom: '12px' }}>
                      {dataset?.sourceStatus?.pools === 'loading' || syncing
                        ? 'Loading Solana DEX pool cohorts from GeckoTerminal…'
                        : 'Pool feed unavailable from this origin. Retry or load the verified captured snapshot.'}
                    </p>
                    {!syncing && (
                      <button type="button" className="btn btn-primary" onClick={handleLoadSnapshot}>
                        Load Verified Captured Snapshot
                      </button>
                    )}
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
                ecosystemAssets={dataset?.ecosystem ?? []}
                svgRef={svgRef}
                onSvgStateChange={() => setSvgVersion((v) => v + 1)}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            )}

            <footer className="sheet-footer">
              <span className="coingecko-badge">Data by CoinGecko API</span>
              <span className="mono">{provenanceLabel}</span>
            </footer>
          </article>

          {/* Reusable Sortable & CSV-Exportable Long-Tail Ledger */}
          {activeTab === 'lorenz' && (
            <SortableLedger
              title="Ranked Ecosystem Constituent Ledger"
              sampleLabel={excludeStablecoins ? 'Excl. fiat stablecoins' : 'Incl. fiat stablecoins'}
              rows={filteredLedgerAssets}
              rowKey={(a) => a.id}
              columns={lorenzColumns}
              defaultSortKey={lorenzMetric === 'volume' ? 'vol' : 'mcap'}
              defaultSortDir="desc"
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedKey={selectedAsset?.id ?? null}
              onSelectRow={(a) => setSelectedAsset(a)}
              csvFilename={`longtail-atlas-lorenz-${lorenzMetric}.csv`}
              provenanceLine={provenanceLabel}
              emptyMessage={syncing ? 'Loading Solana ecosystem assets…' : 'No matching assets.'}
            />
          )}

          {activeTab === 'dispersion' && (
            <SortableLedger
              title="Cross-Sector Turnover & Float Ledger"
              sampleLabel={`${Object.values(activeSectors).filter(Boolean).length} active sectors`}
              rows={filteredDispersion}
              rowKey={(p) => `${p.sector}-${p.asset.id}`}
              columns={dispersionColumns}
              defaultSortKey="turnover"
              defaultSortDir="desc"
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedKey={selectedPoint ? `${selectedPoint.sector}-${selectedPoint.asset.id}` : null}
              onSelectRow={(p) => setSelectedPoint(p)}
              csvFilename="longtail-atlas-sector-dispersion.csv"
              provenanceLine={provenanceLabel}
              emptyMessage={syncing ? 'Syncing cross-sector datasets…' : 'No matching sector assets.'}
            />
          )}

          {activeTab === 'survival' && (
            <SortableLedger
              title="Solana DEX Pool Age-Cohort Ledger"
              sampleLabel="GeckoTerminal Solana pools"
              rows={filteredPools}
              rowKey={(p) => p.address}
              columns={poolColumns}
              defaultSortKey="vol"
              defaultSortDir="desc"
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedKey={selectedPool?.address ?? null}
              onSelectRow={(p) => setSelectedPool(p)}
              csvFilename="longtail-atlas-pool-cohorts.csv"
              provenanceLine={provenanceLabel}
              emptyMessage={syncing ? 'Loading Solana DEX pools…' : 'No pool cohort data loaded.'}
            />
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
          methodologyNote={methodologyNote}
          provenanceLine={provenanceLabel}
          svgRef={svgRef}
          svgVersion={svgVersion}
          lorenz={lorenzAnalysis}
          sectors={dispersion.summaries}
          cohorts={survivalCohorts}
          pools={dataset?.pools ?? []}
          topAssets={quickTopAssets}
          excludeStablecoins={excludeStablecoins}
          selectedAsset={selectedAsset}
          selectedPoint={selectedPoint}
          selectedPool={selectedPool}
          onSelectQuickAsset={(asset) => {
            if (activeTab === 'dispersion') {
              const hit = dispersion.allPoints.find((p) => p.asset.id === asset.id);
              if (hit) setSelectedPoint(hit);
            } else {
              setSelectedAsset(asset);
            }
          }}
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
