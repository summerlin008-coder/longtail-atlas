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
  const H = 468;
  // Generous header legend band (top = 74) holds sector rows + benchmark key cleanly above plot
  const pad = { top: 74, right: 34, bottom: 50, left: 66 };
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
  // Place labels cleanly along the middle/right interior segment away from top/bottom corner badges
  const isoLines = [
    { ratio: 1.0, label: '100% turnover', tLabel: 0.72 },
    { ratio: 0.1, label: '10% turnover', tLabel: 0.76 },
    { ratio: 0.01, label: '1% turnover', tLabel: 0.80 },
  ];

  const medX = globalMedianFdv > 0 ? xPx(Math.log10(globalMedianFdv)) : null;

  const medianTurnSegment = useMemo(() => {
    if (globalMedianTurnover <= 0) return null;
    const offset = Math.log10(globalMedianTurnover);
    const x1 = Math.max(minX, minY - offset);
    const x2 = Math.min(maxX, maxY - offset);
    if (x2 <= x1) return null;
    return { x1, y1: x1 + offset, x2, y2: x2 + offset };
  }, [globalMedianTurnover, minX, maxX, minY, maxY]);

  // Compute iso-line label boxes first so ticker callouts never collide with them or quadrant badges
  const isoLabelBoxes = useMemo(() => {
    return isoLines
      .map((iso) => {
        const offset = Math.log10(iso.ratio);
        const x1 = Math.max(minX, minY - offset);
        const x2 = Math.min(maxX, maxY - offset);
        if (x2 <= x1) return null;
        const y1 = x1 + offset;
        const y2 = x2 + offset;
        const lx = xPx(x1 + (x2 - x1) * iso.tLabel);
        const ly = yPx(y1 + (y2 - y1) * iso.tLabel);
        return {
          ...iso,
          x1,
          y1,
          x2,
          y2,
          lx,
          ly,
          box: { left: lx - 40, right: lx + 40, top: ly - 10, bottom: ly + 6 },
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [minX, maxX, minY, maxY]);

  // Top 3 volume leaders with true 2D bounding-box collision avoidance
  const topCallouts = useMemo(() => {
    const leaders = [...filtered]
      .sort((a, b) => b.asset.volume24hUsd - a.asset.volume24hUsd)
      .slice(0, 3);

    const occupied: Array<{ left: number; right: number; top: number; bottom: number }> = [
      // 4 quadrant corner badges
      { left: pad.left + 6, right: pad.left + 130, top: pad.top + 6, bottom: pad.top + 28 },
      { left: W - pad.right - 170, right: W - pad.right - 4, top: pad.top + 6, bottom: pad.top + 28 },
      { left: pad.left + 6, right: pad.left + 126, top: H - pad.bottom - 26, bottom: H - pad.bottom - 4 },
      { left: W - pad.right - 138, right: W - pad.right - 4, top: H - pad.bottom - 26, bottom: H - pad.bottom - 4 },
      ...isoLabelBoxes.map((il) => il.box),
    ];

    const intersects = (
      a: { left: number; right: number; top: number; bottom: number },
      b: { left: number; right: number; top: number; bottom: number },
    ) => Math.min(a.right, b.right) > Math.max(a.left, b.left) - 2 && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) - 2;

    const placed: Array<{ pt: DispersionPoint; x: number; y: number; anchor: 'start' | 'end' }> = [];
    for (const pt of leaders) {
      const cx = xPx(pt.log10Fdv);
      const cy = yPx(pt.log10Volume);
      const labelW = pt.asset.symbol.length * 6.5 + 8;
      const candidates: Array<{ x: number; y: number; anchor: 'start' | 'end' }> = [
        { x: Math.min(W - pad.right - labelW, cx + 8), y: cy - 8, anchor: 'start' },
        { x: Math.min(W - pad.right - labelW, cx + 8), y: cy + 14, anchor: 'start' },
        { x: Math.max(pad.left + labelW, cx - 8), y: cy - 8, anchor: 'end' },
        { x: Math.max(pad.left + labelW, cx - 8), y: cy + 14, anchor: 'end' },
        { x: Math.min(W - pad.right - labelW, cx + 8), y: cy - 22, anchor: 'start' },
        { x: Math.min(W - pad.right - labelW, cx + 8), y: cy + 28, anchor: 'start' },
      ];

      for (const cand of candidates) {
        if (cand.y < pad.top + 14 || cand.y > H - pad.bottom - 8) continue;
        const box =
          cand.anchor === 'start'
            ? { left: cand.x, right: cand.x + labelW, top: cand.y - 10, bottom: cand.y + 3 }
            : { left: cand.x - labelW, right: cand.x, top: cand.y - 10, bottom: cand.y + 3 };
        if (box.left < pad.left + 4 || box.right > W - pad.right - 4) continue;
        if (!occupied.some((occ) => intersects(box, occ))) {
          occupied.push(box);
          placed.push({ pt, ...cand });
          break;
        }
      }
    }
    return placed;
  }, [filtered, isoLabelBoxes, minX, maxX, minY, maxY]);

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

        {/* Dedicated Header Legend & Benchmark Band (completely outside plot box -> zero overlap) */}
        <g transform={`translate(${pad.left}, 10)`}>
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
          {/* Row 3 in header band: crisp dashed benchmark legend (eliminates plot-corner text collisions) */}
          <g transform="translate(0, 38)">
            <line x1={0} y1={6} x2={18} y2={6} stroke="#64748B" strokeWidth={1.3} strokeDasharray="3 3" />
            <text x={24} y={10} fontFamily="Inter, sans-serif" fontSize="10.5" fontWeight="600" fill="#526072">
              {`Median FDV: ${globalMedianFdv > 0 ? formatUsdCompact(globalMedianFdv) : '—'}`}
            </text>
            <line x1={202} y1={6} x2={220} y2={6} stroke="#0E7C66" strokeWidth={1.6} strokeDasharray="5 3" />
            <text x={226} y={10} fontFamily="Inter, sans-serif" fontSize="10.5" fontWeight="600" fill="#0E7C66">
              {`Global median turnover: ${(globalMedianTurnover * 100).toFixed(1)}%`}
            </text>
          </g>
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

        {/* Iso-turnover efficiency diagonals with collision-free interior midpoint labels */}
        {isoLabelBoxes.map((iso) => (
          <g key={iso.label}>
            <line
              x1={xPx(iso.x1)}
              y1={yPx(iso.y1)}
              x2={xPx(iso.x2)}
              y2={yPx(iso.y2)}
              stroke="#CBD5E1"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
            <rect
              x={iso.lx - 38}
              y={iso.ly - 9}
              width={76}
              height={14}
              rx={2}
              fill="#FFFFFF"
              fillOpacity={0.88}
            />
            <text
              x={iso.lx}
              y={iso.ly + 2}
              textAnchor="middle"
              fontFamily="Inter, sans-serif"
              fontSize="9.5"
              fontWeight="600"
              fill="#64748B"
            >
              {iso.label}
            </text>
          </g>
        ))}

        {/* Diagonal Global Median Vol/FDV boundary */}
        {medianTurnSegment && (
          <line
            x1={xPx(medianTurnSegment.x1)}
            y1={yPx(medianTurnSegment.y1)}
            x2={xPx(medianTurnSegment.x2)}
            y2={yPx(medianTurnSegment.y2)}
            stroke="#0E7C66"
            strokeOpacity={0.8}
            strokeWidth={1.5}
            strokeDasharray="6 3"
          />
        )}

        {/* Global Median FDV vertical divider */}
        {medX !== null && medX > pad.left && medX < W - pad.right && (
          <line
            x1={medX}
            y1={pad.top}
            x2={medX}
            y2={H - pad.bottom}
            stroke="#64748B"
            strokeWidth={1.1}
            strokeDasharray="3 3"
          />
        )}

        {/* Clean Corner Quadrant Badges (completely isolated from axis/diagonal labels) */}
        <g pointerEvents="none">
          <rect x={pad.left + 8} y={pad.top + 8} width={118} height={17} rx={3} fill="#F8FAFC" fillOpacity={0.92} />
          <text x={pad.left + 14} y={pad.top + 20} fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#64748B">
            THIN-FLOAT CHURN
          </text>

          <rect x={W - pad.right - 166} y={pad.top + 8} width={158} height={17} rx={3} fill="#F8FAFC" fillOpacity={0.92} />
          <text x={W - pad.right - 14} y={pad.top + 20} textAnchor="end" fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#64748B">
            HIGH-VELOCITY WORKHORSE
          </text>

          <rect x={pad.left + 8} y={H - pad.bottom - 23} width={114} height={17} rx={3} fill="#F8FAFC" fillOpacity={0.92} />
          <text x={pad.left + 14} y={H - pad.bottom - 11} fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#64748B">
            ILLIQUID LONG TAIL
          </text>

          <rect x={W - pad.right - 134} y={H - pad.bottom - 23} width={126} height={17} rx={3} fill="#F8FAFC" fillOpacity={0.92} />
          <text x={W - pad.right - 14} y={H - pad.bottom - 11} textAnchor="end" fontFamily="Inter, sans-serif" fontSize="9.5" fontWeight="700" fill="#64748B">
            HEAVY-FDV DORMANT
          </text>
        </g>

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

        {/* De-conflicted direct ticker labels on top 3 volume leaders */}
        {topCallouts.map(({ pt, x, y, anchor }) => (
          <text
            key={`callout-${pt.sector}-${pt.asset.id}`}
            x={x}
            y={y}
            textAnchor={anchor}
            fontFamily="JetBrains Mono, monospace"
            fontSize="9.5"
            fontWeight="700"
            fill="#0F172A"
            pointerEvents="none"
          >
            {pt.asset.symbol.toUpperCase()}
          </text>
        ))}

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
        <div className="chart-tooltip tabular" style={{ right: '20px', top: '74px' }}>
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
