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
  selectedId?: string | null;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelectPoint?: (pt: DispersionPoint) => void;
}

export const DispersionChart: React.FC<DispersionChartProps> = ({
  points,
  summaries,
  globalMedianFdv,
  globalMedianTurnover,
  activeSectors,
  selectedId,
  svgRef,
  onSelectPoint,
}) => {
  const [hovered, setHovered] = useState<DispersionPoint | null>(null);

  const filtered = useMemo(
    () => points.filter((p) => activeSectors[p.sector]),
    [points, activeSectors],
  );

  const W = 760;
  const H = 448;
  // Dedicated header band for external legend (zero scatter collision)
  const pad = { top: 58, right: 32, bottom: 50, left: 66 };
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

  const formatPow10 = (exp: number) =>
    formatUsdCompact(Math.pow(10, exp)).replace('.00', '').replace('.0', '');

  // Diagonal iso-turnover guides: log10(Vol) = log10(FDV) + log10(turnover)
  const isoLines = [
    { ratio: 1.0, label: '100% daily turnover' },
    { ratio: 0.1, label: '10% turnover' },
    { ratio: 0.01, label: '1% turnover' },
  ];

  const medX = globalMedianFdv > 0 ? xPx(Math.log10(globalMedianFdv)) : null;

  // Compute diagonal global median turnover segment on log-log plane
  const medianTurnSegment = useMemo(() => {
    if (globalMedianTurnover <= 0) return null;
    const offset = Math.log10(globalMedianTurnover);
    const x1 = Math.max(minX, minY - offset);
    const x2 = Math.min(maxX, maxY - offset);
    if (x2 <= x1) return null;
    return { x1, y1: x1 + offset, x2, y2: x2 + offset };
  }, [globalMedianTurnover, minX, maxX, minY, maxY]);

  // Callout labels for top 3 highest-volume visible points (spaced vertically if close)
  const topCallouts = useMemo(() => {
    return [...filtered]
      .sort((a, b) => b.asset.volume24hUsd - a.asset.volume24hUsd)
      .slice(0, 3);
  }, [filtered]);

  const activeLegendSummaries = summaries.filter((s) => activeSectors[s.sector] && s.count > 0);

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

        {/* Dedicated External Legend Band above plot (2x2 clean grid, zero scatter overlap) */}
        <g transform={`translate(${pad.left}, 12)`}>
          {activeLegendSummaries.map((s, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            return (
              <g key={s.sector} transform={`translate(${col * 336}, ${row * 18})`}>
                <circle cx={5} cy={6} r={4.5} fill={s.color} />
                <text
                  x={15}
                  y={10}
                  fontFamily="Inter, sans-serif"
                  fontSize="11"
                  fontWeight="600"
                  fill="#0F172A"
                >
                  {`${s.label} (n=${s.count}) · med ${(s.medianTurnoverRatio * 100).toFixed(1)}%`}
                </text>
              </g>
            );
          })}
        </g>

        {/* Grid ticks */}
        {xTicks.map((t) => (
          <g key={`x-${t}`}>
            <line x1={xPx(t)} y1={pad.top} x2={xPx(t)} y2={H - pad.bottom} stroke="#EEF2F6" strokeWidth={1} />
            <text
              x={xPx(t)}
              y={H - pad.bottom + 18}
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              fontSize="11"
              fill="#526072"
            >
              {formatPow10(t)}
            </text>
          </g>
        ))}
        {yTicks.map((t) => (
          <g key={`y-${t}`}>
            <line x1={pad.left} y1={yPx(t)} x2={W - pad.right} y2={yPx(t)} stroke="#EEF2F6" strokeWidth={1} />
            <text
              x={pad.left - 8}
              y={yPx(t) + 4}
              textAnchor="end"
              fontFamily="JetBrains Mono, monospace"
              fontSize="11"
              fill="#526072"
            >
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

        {/* Diagonal Global Median Vol/FDV boundary (true constant-ratio threshold on log-log plane) */}
        {medianTurnSegment && (
          <g>
            <line
              x1={xPx(medianTurnSegment.x1)}
              y1={yPx(medianTurnSegment.y1)}
              x2={xPx(medianTurnSegment.x2)}
              y2={yPx(medianTurnSegment.y2)}
              stroke="#0E7C66"
              strokeOpacity={0.75}
              strokeWidth={1.4}
              strokeDasharray="6 3"
            />
            <text
              x={xPx(medianTurnSegment.x1) + 8}
              y={yPx(medianTurnSegment.y1) - 6}
              fontFamily="Inter, sans-serif"
              fontSize="10"
              fontWeight="600"
              fill="#0E7C66"
            >
              {`Median turnover (${(globalMedianTurnover * 100).toFixed(1)}%)`}
            </text>
          </g>
        )}

        {/* Global Median FDV vertical divider */}
        {medX !== null && medX > pad.left && medX < W - pad.right && (
          <g>
            <line
              x1={medX}
              y1={pad.top}
              x2={medX}
              y2={H - pad.bottom}
              stroke="#64748B"
              strokeWidth={1.1}
              strokeDasharray="3 3"
            />
            <text
              x={medX + 5}
              y={pad.top + 13}
              fontFamily="Inter, sans-serif"
              fontSize="10"
              fontWeight="600"
              fill="#526072"
            >
              {`Med FDV ${formatUsdCompact(globalMedianFdv)}`}
            </text>
          </g>
        )}

        {/* Subtle Corner Quadrant Classifications */}
        <text x={pad.left + 8} y={pad.top + 14} fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#94A3B8">
          THIN-FLOAT CHURN
        </text>
        <text x={W - pad.right - 8} y={pad.top + 14} textAnchor="end" fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#94A3B8">
          HIGH-VELOCITY WORKHORSE
        </text>
        <text x={pad.left + 8} y={H - pad.bottom - 8} fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#94A3B8">
          ILLIQUID LONG TAIL
        </text>
        <text x={W - pad.right - 8} y={H - pad.bottom - 8} textAnchor="end" fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#94A3B8">
          HEAVY-FDV DORMANT
        </text>

        {/* Frame Axes */}
        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={H - pad.bottom} stroke="#94A3B8" strokeWidth={1} />
        <line x1={pad.left} y1={H - pad.bottom} x2={W - pad.right} y2={H - pad.bottom} stroke="#94A3B8" strokeWidth={1} />

        {/* Hover Crosshair */}
        {hovered && (
          <g pointerEvents="none">
            <line
              x1={xPx(hovered.log10Fdv)}
              y1={pad.top}
              x2={xPx(hovered.log10Fdv)}
              y2={H - pad.bottom}
              stroke="#0F172A"
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <line
              x1={pad.left}
              y1={yPx(hovered.log10Volume)}
              x2={W - pad.right}
              y2={yPx(hovered.log10Volume)}
              stroke="#0F172A"
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          </g>
        )}

        {/* Data Points */}
        {filtered.map((pt) => {
          const cx = xPx(pt.log10Fdv);
          const cy = yPx(pt.log10Volume);
          const color = SECTOR_META[pt.sector].color;
          const isHov = hovered?.asset.id === pt.asset.id;
          const isSel = selectedId === pt.asset.id;
          return (
            <g key={`${pt.sector}-${pt.asset.id}`}>
              {(isHov || isSel) && (
                <circle cx={cx} cy={cy} r={9} fill="none" stroke="#0F172A" strokeWidth={1.4} />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isHov || isSel ? 6.5 : 5}
                fill={color}
                fillOpacity={isHov || isSel ? 0.96 : 0.75}
                stroke="#FFFFFF"
                strokeWidth={1.2}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHovered(pt)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectPoint?.(pt)}
              />
            </g>
          );
        })}

        {/* Direct ticker labels on top 3 volume leaders */}
        {topCallouts.map((pt, idx) => {
          const cx = xPx(pt.log10Fdv);
          const cy = yPx(pt.log10Volume);
          const yShift = idx === 0 ? -9 : idx === 1 ? 14 : -9;
          return (
            <text
              key={`callout-${pt.sector}-${pt.asset.id}`}
              x={Math.min(W - pad.right - 36, cx + 7)}
              y={Math.max(pad.top + 12, cy + yShift)}
              fontFamily="JetBrains Mono, monospace"
              fontSize="9.5"
              fontWeight="600"
              fill="#0F172A"
              pointerEvents="none"
            >
              {pt.asset.symbol.toUpperCase()}
            </text>
          );
        })}

        {/* Axis Titles */}
        <text
          x={pad.left + plotW / 2}
          y={H - 12}
          textAnchor="middle"
          fontFamily="Inter, sans-serif"
          fontSize="12"
          fontWeight="600"
          fill="#0F172A"
        >
          {`Fully Diluted Valuation (log₁₀ USD) · Visible sample n=${filtered.length}`}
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
        <div className="chart-tooltip tabular" style={{ right: '20px', top: '56px' }}>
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
