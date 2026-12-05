import React, { useState } from 'react';
import { Download, FileCode, Copy, Check } from 'lucide-react';
import {
  buildEditorialThread,
  buildPublicationSvgWrapper,
  formatUsdCompact,
} from '../engine/storyExport';
import type {
  DispersionPoint,
  EnrichedPool,
  LorenzAnalysis,
  MarketAsset,
  SectorSummary,
  SurvivalCohortSummary,
  ViewTab,
} from '../engine/types';

interface StoryCardRailProps {
  activeTab: ViewTab;
  headline: string;
  onHeadlineChange: (v: string) => void;
  thesis: string;
  onThesisChange: (v: string) => void;
  provenanceLine: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  lorenz: LorenzAnalysis;
  sectors: SectorSummary[];
  cohorts: SurvivalCohortSummary[];
  excludeStablecoins: boolean;
  selectedAsset: MarketAsset | null;
  selectedPoint: DispersionPoint | null;
  selectedPool: EnrichedPool | null;
  onJumpToMintAudit: (mint?: string) => void;
}

export const StoryCardRail: React.FC<StoryCardRailProps> = ({
  activeTab,
  headline,
  onHeadlineChange,
  thesis,
  onThesisChange,
  provenanceLine,
  svgRef,
  lorenz,
  sectors,
  cohorts,
  excludeStablecoins,
  selectedAsset,
  selectedPoint,
  selectedPool,
  onJumpToMintAudit,
}) => {
  const [cardAspect, setCardAspect] = useState<'16:9' | '1:1'>('16:9');
  const [copiedThread, setCopiedThread] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const buildSvgString = (): string | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const vb = svg.getAttribute('viewBox')?.split(' ').map(Number) ?? [760, 410];
    const vw = vb[2] || 760;
    const vh = vb[3] || 410;
    return buildPublicationSvgWrapper({
      chartSvgInner: svg.innerHTML,
      viewBoxWidth: vw,
      viewBoxHeight: vh,
      headline,
      subtitle: thesis,
      provenanceLine,
      cardAspect,
    });
  };

  const handleExportSvg = () => {
    const svgStr = buildSvgString();
    if (!svgStr) {
      setExportStatus('Switch to Lorenz, Sector, or Survival chart view to export SVG.');
      return;
    }
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `longtail-atlas-${activeTab}-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus('Exported vector SVG with CoinGecko attribution.');
  };

  const handleExportPng = () => {
    const svgStr = buildSvgString();
    if (!svgStr) {
      setExportStatus('Switch to Lorenz, Sector, or Survival chart view to export PNG.');
      return;
    }
    const w = 1200;
    const h = cardAspect === '16:9' ? 675 : 1200;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const dlUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `longtail-atlas-${activeTab}-${cardAspect.replace(':', 'x')}-2x.png`;
        a.click();
        URL.revokeObjectURL(dlUrl);
        setExportStatus(`Exported ${w * scale}×${h * scale} PNG story card.`);
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setExportStatus('PNG serialization blocked; download SVG instead.');
    };
    img.src = url;
  };

  const handleCopyThread = async () => {
    const text = buildEditorialThread({
      activeTab,
      headline,
      thesis,
      provenanceLabel: provenanceLine,
      lorenz,
      sectors,
      cohorts,
      excludeStablecoins,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedThread(true);
      setTimeout(() => setCopiedThread(false), 2000);
    } catch {
      setExportStatus('Clipboard unavailable; allow clipboard permissions.');
    }
  };

  return (
    <aside className="rail-col" aria-label="Editorial Story Studio and Inspector">
      <div className="rail-card">
        <h2 className="rail-title">Editorial Story Card Studio</h2>

        <div style={{ marginBottom: '10px' }}>
          <label className="field-label" htmlFor="story-headline">
            Figure headline
          </label>
          <input
            id="story-headline"
            type="text"
            className="input-well"
            style={{ width: '100%' }}
            value={headline}
            onChange={(e) => onHeadlineChange(e.target.value)}
          />
        </div>

        <div style={{ marginBottom: '10px' }}>
          <label className="field-label" htmlFor="story-thesis">
            Editorial thesis caption
          </label>
          <textarea
            id="story-thesis"
            rows={3}
            className="textarea-well"
            value={thesis}
            onChange={(e) => onThesisChange(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <span className="field-label" style={{ margin: 0 }}>Card frame ratio</span>
          <div className="tab-strip">
            <button
              type="button"
              className={`tab-btn ${cardAspect === '16:9' ? 'active' : ''}`}
              onClick={() => setCardAspect('16:9')}
            >
              X / 16:9
            </button>
            <button
              type="button"
              className={`tab-btn ${cardAspect === '1:1' ? 'active' : ''}`}
              onClick={() => setCardAspect('1:1')}
            >
              Square 1:1
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExportPng}
          >
            <Download size={14} />
            Export PNG (2x)
          </button>
          <button
            type="button"
            className="btn"
            onClick={handleExportSvg}
          >
            <FileCode size={14} />
            Export SVG
          </button>
        </div>

        <div style={{ fontSize: '11px', color: 'var(--ink-muted)', marginBottom: '8px' }} className="mono">
          {cardAspect === '16:9' ? '2400×1350px Retina PNG / Vector SVG' : '2400×2400px Square PNG / Vector SVG'}
        </div>

        <button
          type="button"
          className="btn"
          style={{ width: '100%' }}
          onClick={handleCopyThread}
        >
          {copiedThread ? <Check size={14} /> : <Copy size={14} />}
          {copiedThread ? 'Copied X / Brief Summary' : 'Copy X Summary Thread'}
        </button>

        {exportStatus && (
          <div style={{ marginTop: '8px', fontSize: '11.5px', color: 'var(--accent-atlas)' }}>
            {exportStatus}
          </div>
        )}

        <div
          style={{
            marginTop: '10px',
            paddingTop: '8px',
            borderTop: '1px solid var(--border-hairline)',
            fontSize: '11px',
            color: 'var(--ink-muted)',
          }}
        >
          Exports automatically embed <strong style={{ color: 'var(--accent-atlas)' }}>Data by CoinGecko API</strong> and exact UTC sync metadata.
        </div>
      </div>

      {/* Micro-Inspector */}
      <div className="rail-card">
        <h2 className="rail-title">Micro-Structure Inspector</h2>

        {selectedPoint ? (
          <div style={{ fontSize: '12.5px', lineHeight: 1.55 }} className="tabular">
            <div style={{ fontWeight: 700, fontSize: '14px' }}>
              {selectedPoint.asset.name} ({selectedPoint.asset.symbol.toUpperCase()})
            </div>
            <div style={{ color: 'var(--ink-muted)', marginBottom: '8px' }}>
              Quadrant: <strong>{selectedPoint.quadrant}</strong>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              <div>FDV: <strong>{formatUsdCompact(selectedPoint.asset.fdvUsd)}</strong></div>
              <div>24h Vol: <strong>{formatUsdCompact(selectedPoint.asset.volume24hUsd)}</strong></div>
              <div>Vol / FDV: <strong>{(selectedPoint.turnoverRatio * 100).toFixed(2)}%</strong></div>
              <div>
                Float / FDV:{' '}
                <strong>
                  {selectedPoint.floatRatio != null
                    ? `${(selectedPoint.floatRatio * 100).toFixed(1)}%`
                    : '—'}
                </strong>
              </div>
            </div>
          </div>
        ) : selectedPool ? (
          <div style={{ fontSize: '12.5px', lineHeight: 1.55 }} className="tabular">
            <div style={{ fontWeight: 700, fontSize: '14px' }}>{selectedPool.name}</div>
            <div style={{ color: 'var(--ink-muted)', marginBottom: '8px' }}>
              {selectedPool.dexName} · Age {selectedPool.ageDays.toFixed(1)} days
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              <div>Reserve: <strong>{formatUsdCompact(selectedPool.reserveUsd)}</strong></div>
              <div>24h Vol: <strong>{formatUsdCompact(selectedPool.volume24hUsd)}</strong></div>
              <div>Depth Turn: <strong>{selectedPool.depthTurnover.toFixed(2)}x</strong></div>
              <div>Unique Ratio: <strong>{(selectedPool.traderUniqueness * 100).toFixed(1)}%</strong></div>
              <div>Buy/Sell Skew: <strong>{(selectedPool.buySellAsymmetry * 100).toFixed(1)}%</strong></div>
              <div>24h Tx: <strong>{(selectedPool.buys24h + selectedPool.sells24h).toLocaleString('en-US')}</strong></div>
            </div>
            {selectedPool.baseMint && (
              <button
                type="button"
                className="btn"
                style={{ width: '100%', marginTop: '10px' }}
                onClick={() => onJumpToMintAudit(selectedPool.baseMint)}
              >
                Inspect Base Mint On-Chain
              </button>
            )}
          </div>
        ) : selectedAsset ? (
          <div style={{ fontSize: '12.5px', lineHeight: 1.55 }} className="tabular">
            <div style={{ fontWeight: 700, fontSize: '14px' }}>
              {selectedAsset.name} ({selectedAsset.symbol.toUpperCase()})
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '8px' }}>
              <div>Price: <strong>${selectedAsset.priceUsd < 0.01 ? selectedAsset.priceUsd.toFixed(6) : selectedAsset.priceUsd.toFixed(3)}</strong></div>
              <div>24h Move: <strong>{selectedAsset.priceChange24hPct.toFixed(2)}%</strong></div>
              <div>Market Cap: <strong>{formatUsdCompact(selectedAsset.marketCapUsd)}</strong></div>
              <div>24h Vol: <strong>{formatUsdCompact(selectedAsset.volume24hUsd)}</strong></div>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)', lineHeight: 1.5 }}>
            Click any point on a chart or any row in the ledger below to inspect its exact capital efficiency, float ratio, or on-chain SPL Mint state.
          </div>
        )}
      </div>
    </aside>
  );
};
