import React, { useMemo, useState } from 'react';
import { SECTOR_META } from '../engine/sectorDispersion';
import { formatUsdCompact } from '../engine/storyExport';
import type { DispersionPoint, SectorKey, SectorSummary } from '../engine/types';

interface DispersionChartProps {
  points: DispersionPoint[];
  summaries: SectorSummary[];
  globalMedianFdv: number;
  globalMedianTurnover: number;
  activeSectors: Record<SectorKey, boolean>;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelectPoint?: (pt: DispersionPoint) => void;
}

export const DispersionChart: React.FC<DispersionChartProps> = ({
  points,
  summaries,
  globalMedianFdv,
  globalMedianTurnover,
  activeSectors,
  svgRef,
  onSelectPoint,
}) => {
  const [hovered, setHovered] = useState<DispersionPoint | null>(null);

  const filtered = useMemo(
    () => points.filter((p) => activeSectors[p.sector]),
    [points, activeSectors],
  );

  const W = 760;
  const H = 420;
  const pad = { top: 28, right: 30, bottom: 48, left: 66 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { minX, maxX, minY, maxY } = useMemo(() => {
    if (filtered.length === 0) return { minX: 6, maxX: 11, minY: 4, maxY: 10 };
    const xs = filtered.map((p) => p.log10Fdv);
    const ys = filtered.map((p) => p.log10Volume);
    return {
      minX: Math.floor(Math.min(...xs) * 2) / 2 - 0.3,
      maxX: Math.ceil(Math.max(...xs) * 2) / 2 + 0.3,
      minY: Math.floor(Math.min(...ys) * 2) / 2 - 0.3,
      maxY: Math.ceil(Math.max(...ys) * 2) / 2 + 0.3,
    };
  }, [filtered]);

  const xPx = (lx: number) => pad.left + ((lx - minX) / Math.max(0.5, maxX - minX)) * plotW;
  const yPx = (ly: number) => pad.top + (1 - (ly - minY) / Math.max(0.5, maxY - minY)) * plotH;

  const xTicks = useMemo(() => {
    const arr: number[] = [];
    for (let v = Math.ceil(minX); v <= Math.floor(maxX); v++) arr.push(v);
    return arr;
  }, [minX, maxX]);

  const yTicks = useMemo(() => {
    const arr: number[] = [];
    for (let v = Math.ceil(minY); v <= Math.floor(maxY); v++) arr.push(v);
    return arr;
  }, [minY, maxY]);

  const formatPow10 = (exp: number) => formatUsdCompact(Math.pow(10, exp)).replace('.00', '').replace('.0', '');

  // Diagonal iso-turnover guides: log10(Vol) = log10(FDV) + log10(turnover)
  const isoLines = [
    { ratio: 1.0, label: '100% daily turnover' },
    { ratio: 0.1, label: '10% daily turnover' },
    { ratio: 0.01, label: '1% turnover' },
  ];

  const medX = globalMedianFdv > 0 ? xPx(Math.log10(globalMedianFdv)) : null;

  return (
    <div className="chart-frame">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        role="img"
        aria-label="Cross-sector dispersion scatter plot of FDV versus 24-hour trading volume"
      >
        <rect width={W} height={H} fill="#FFFFFF" />

        {/* Grid ticks */}
        {xTicks.map((t) => (
          <g key={`x-${t}`}>
            <line x1={xPx(t)} y1={pad.top} x2={xPx(t)} y2={H - pad.bottom} stroke="#EEF2F6" strokeWidth={1} />
            <text x={xPx(t)} y={H - pad.bottom + 18} textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="11" fill="#526072">
              {formatPow10(t)}
            </text>
          </g>
        ))}
        {yTicks.map((t) => (
          <g key={`y-${t}`}>
            <line x1={pad.left} y1={yPx(t)} x2={W - pad.right} y2={yPx(t)} stroke="#EEF2F6" strokeWidth={1} />
            <text x={pad.left - 8} y={yPx(t) + 4} textAnchor="end" fontFamily="JetBrains Mono, monospace" fontSize="11" fill="#526072">
              {formatPow10(t)}
            </text>
          </g>
        ))}

        {/* Iso-turnover efficiency diagonals */}
        {isoLines.map((iso) => {
          const offset = Math.log10(iso.ratio);
          const x1 = Math.max(minX, minY - offset);
          const x2 = Math.min(maxX, maxY - offset);
          if (x2 <= x1) return null;
          const y1 = x1 + offset;
          const y2 = x2 + offset;
          return (
            <g key={iso.label}>
              <line
                x1={xPx(x1)}
                y1={yPx(y1)}
                x2={xPx(x2)}
                y2={yPx(y2)}
                stroke="#CBD5E1"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <text
                x={xPx(x2) - 6}
                y={yPx(y2) + 13}
                textAnchor="end"
                fontFamily="Inter, sans-serif"
                fontSize="10"
                fill="#64748B"
              >
                {iso.label}
              </text>
            </g>
          );
        })}

        {/* Global Median FDV vertical divider */}
        {medX !== null && medX > pad.left && medX < W - pad.right && (
          <line
            x1={medX}
            y1={pad.top}
            x2={medX}
            y2={H - pad.bottom}
            stroke="#94A3B8"
            strokeWidth={1}
            strokeDasharray="2 3"
          />
        )}

        {/* Frame Axes */}
        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={H - pad.bottom} stroke="#94A3B8" strokeWidth={1} />
        <line x1={pad.left} y1={H - pad.bottom} x2={W - pad.right} y2={H - pad.bottom} stroke="#94A3B8" strokeWidth={1} />

        {/* Data Points */}
        {filtered.map((pt) => {
          const cx = xPx(pt.log10Fdv);
          const cy = yPx(pt.log10Volume);
          const color = SECTOR_META[pt.sector].color;
          const isHov = hovered?.asset.id === pt.asset.id;
          return (
            <circle
              key={`${pt.sector}-${pt.asset.id}`}
              cx={cx}
              cy={cy}
              r={isHov ? 7 : 5}
              fill={color}
              fillOpacity={isHov ? 0.95 : 0.72}
              stroke="#FFFFFF"
              strokeWidth={1.2}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHovered(pt)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelectPoint?.(pt)}
            />
          );
        })}

        {/* Sector Legend inline top-left */}
        <g transform={`translate(${pad.left + 10}, ${pad.top + 8})`}>
          {summaries
            .filter((s) => activeSectors[s.sector] && s.count > 0)
            .map((s, idx) => (
              <g key={s.sector} transform={`translate(0, ${idx * 17})`}>
                <circle cx={5} cy={5} r={4.5} fill={s.color} />
                <text x={15} y={9} fontFamily="Inter, sans-serif" fontSize="11" fontWeight="600" fill="#0F172A">
                  {`${s.label} (${s.count}) · med turnover ${(s.medianTurnoverRatio * 100).toFixed(1)}%`}
                </text>
              </g>
            ))}
        </g>

        {/* Axis Titles */}
        <text
          x={pad.left + plotW / 2}
          y={H - 10}
          textAnchor="middle"
          fontFamily="Inter, sans-serif"
          fontSize="12"
          fontWeight="600"
          fill="#0F172A"
        >
          {`Fully Diluted Valuation (log₁₀ USD) · Median ${(globalMedianTurnover * 100).toFixed(1)}% turnover`}
        </text>
        <text
          x={16}
          y={pad.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90, 16, ${pad.top + plotH / 2})`}
          fontFamily="Inter, sans-serif"
          fontSize="12"
          fontWeight="600"
          fill="#0F172A"
        >
          24h Trading Volume (log₁₀ USD)
        </text>
      </svg>

      {hovered && (
        <div className="chart-tooltip tabular" style={{ right: '20px', top: '16px' }}>
          <div style={{ fontWeight: 700 }}>
            {hovered.asset.name} ({hovered.asset.symbol.toUpperCase()})
          </div>
          <div>{SECTOR_META[hovered.sector].label}</div>
          <div>FDV: {formatUsdCompact(hovered.asset.fdvUsd)}</div>
          <div>24h Vol: {formatUsdCompact(hovered.asset.volume24hUsd)}</div>
          <div>Vol/FDV Turnover: {(hovered.turnoverRatio * 100).toFixed(2)}%</div>
          <div>Quadrant: {hovered.quadrant}</div>
        </div>
      )}
    </div>
  );
};
