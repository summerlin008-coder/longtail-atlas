import React, { useMemo, useState } from 'react';
import { formatPct, formatUsdCompact } from '../engine/storyExport';
import type { LorenzAnalysis, LorenzPoint } from '../engine/types';

interface LorenzChartProps {
  analysis: LorenzAnalysis;
  metricLabel: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelectAsset?: (symbol: string) => void;
}

export const LorenzChart: React.FC<LorenzChartProps> = ({
  analysis,
  metricLabel,
  svgRef,
  onSelectAsset,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const W = 760;
  const H = 410;
  const pad = { top: 24, right: 32, bottom: 48, left: 58 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const xPx = (popShare: number) => pad.left + popShare * plotW;
  const yPx = (metricShare: number) => pad.top + (1 - metricShare) * plotH;

  const { curvePath, areaPath, diagonalPath } = useMemo(() => {
    const pts = analysis.points;
    if (pts.length === 0) {
      return { curvePath: '', areaPath: '', diagonalPath: `M ${xPx(0)} ${yPx(0)} L ${xPx(1)} ${yPx(1)}` };
    }
    const coords = [[xPx(0), yPx(0)], ...pts.map((p) => [xPx(p.popShare), yPx(p.metricShare)])];
    const cPath = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const aPath = `${cPath} L ${xPx(1).toFixed(1)} ${yPx(0).toFixed(1)} Z`;
    const dPath = `M ${xPx(0).toFixed(1)} ${yPx(0).toFixed(1)} L ${xPx(1).toFixed(1)} ${yPx(1).toFixed(1)}`;
    return { curvePath: cPath, areaPath: aPath, diagonalPath: dPath };
  }, [analysis.points]);

  const activePoint: LorenzPoint | null =
    hoverIdx !== null && analysis.points[hoverIdx] ? analysis.points[hoverIdx] : null;

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const top10X = xPx(0.9);
  const top10Y = yPx(1 - analysis.top10Share);

  return (
    <div className="chart-frame">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        role="img"
        aria-label={`Lorenz curve showing ${metricLabel} concentration`}
      >
        <rect width={W} height={H} fill="#FFFFFF" />

        {/* Horizontal & vertical hairline grid */}
        {ticks.map((t) => (
          <g key={`grid-${t}`}>
            <line
              x1={pad.left}
              y1={yPx(t)}
              x2={W - pad.right}
              y2={yPx(t)}
              stroke={t === 0 ? '#94A3B8' : '#E2E8F0'}
              strokeWidth={1}
            />
            <line
              x1={xPx(t)}
              y1={pad.top}
              x2={xPx(t)}
              y2={H - pad.bottom}
              stroke={t === 0 ? '#94A3B8' : '#EEF2F6'}
              strokeWidth={1}
            />
            <text
              x={pad.left - 10}
              y={yPx(t) + 4}
              textAnchor="end"
              fontFamily="JetBrains Mono, monospace"
              fontSize="11"
              fill="#526072"
            >
              {`${Math.round(t * 100)}%`}
            </text>
            <text
              x={xPx(t)}
              y={H - pad.bottom + 18}
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              fontSize="11"
              fill="#526072"
            >
              {`${Math.round(t * 100)}%`}
            </text>
          </g>
        ))}

        {/* Shaded inequality gap area between equality diagonal and Lorenz curve */}
        {analysis.points.length > 0 && (
          <path
            d={`${diagonalPath} L ${xPx(1).toFixed(1)} ${yPx(0).toFixed(1)} Z`}
            fill="#F8FAFC"
          />
        )}
        {areaPath && <path d={areaPath} fill="#0E7C66" fillOpacity={0.11} />}

        {/* Perfect Equality Line */}
        <path
          d={diagonalPath}
          fill="none"
          stroke="#1D4ED8"
          strokeWidth={1.6}
          strokeDasharray="5 4"
        />
        <text
          x={xPx(0.32)}
          y={yPx(0.37)}
          transform={`rotate(-26, ${xPx(0.32)}, ${yPx(0.37)})`}
          fontFamily="Inter, sans-serif"
          fontSize="11"
          fontWeight="600"
          fill="#1D4ED8"
        >
          Perfect equality (Gini = 0.00)
        </text>

        {/* Empirical Lorenz Curve */}
        {curvePath && (
          <path d={curvePath} fill="none" stroke="#0E7C66" strokeWidth={2.6} strokeLinejoin="round" />
        )}

        {/* Top 10% Callout Bracket */}
        {analysis.points.length >= 5 && (
          <g>
            <line
              x1={top10X}
              y1={pad.top}
              x2={top10X}
              y2={H - pad.bottom}
              stroke="#B45309"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle cx={top10X} cy={top10Y} r={4} fill="#B45309" />
            <rect
              x={Math.min(top10X - 196, W - pad.right - 210)}
              y={Math.max(pad.top + 8, top10Y - 34)}
              width={186}
              height={26}
              rx={3}
              fill="#FFFBEB"
              stroke="#F59E0B"
            />
            <text
              x={Math.min(top10X - 103, W - pad.right - 117)}
              y={Math.max(pad.top + 25, top10Y - 17)}
              textAnchor="middle"
              fontFamily="Inter, sans-serif"
              fontSize="11"
              fontWeight="600"
              fill="#92400E"
            >
              {`Top 10% hold ${formatPct(analysis.top10Share)} of ${metricLabel}`}
            </text>
          </g>
        )}

        {/* Interactive Data Nodes */}
        {analysis.points.map((pt, idx) => (
          <circle
            key={`${pt.symbol}-${idx}`}
            cx={xPx(pt.popShare)}
            cy={yPx(pt.metricShare)}
            r={hoverIdx === idx ? 5.5 : 3}
            fill={hoverIdx === idx ? '#0F172A' : '#0E7C66'}
            stroke="#FFFFFF"
            strokeWidth={1}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            onClick={() => onSelectAsset?.(pt.symbol)}
          />
        ))}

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
          Cumulative share of indexed assets (ranked smallest to largest)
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
          {`Cumulative share of ${metricLabel}`}
        </text>
      </svg>

      {activePoint && (
        <div
          className="chart-tooltip tabular"
          style={{
            left: `${Math.min(72, Math.max(8, activePoint.popShare * 82))}%`,
            top: '18px',
          }}
        >
          <div style={{ fontWeight: 700 }}>
            {activePoint.label} ({activePoint.symbol.toUpperCase()})
          </div>
          <div>Rank #{activePoint.rank} by {metricLabel}</div>
          <div>Value: {formatUsdCompact(activePoint.value)}</div>
          <div>
            Bottom {(activePoint.popShare * 100).toFixed(0)}% cumulative share:{' '}
            {(activePoint.metricShare * 100).toFixed(2)}%
          </div>
        </div>
      )}
    </div>
  );
};
