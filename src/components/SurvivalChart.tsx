import React, { useState } from 'react';
import { formatUsdCompact } from '../engine/storyExport';
import type { EnrichedPool, SurvivalCohortSummary } from '../engine/types';

interface SurvivalChartProps {
  cohorts: SurvivalCohortSummary[];
  pools: EnrichedPool[];
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelectPool?: (pool: EnrichedPool) => void;
}

export const SurvivalChart: React.FC<SurvivalChartProps> = ({
  cohorts,
  pools,
  svgRef,
  onSelectPool,
}) => {
  const [hoveredPool, setHoveredPool] = useState<EnrichedPool | null>(null);

  const W = 760;
  const H = 400;
  const pad = { top: 28, right: 32, bottom: 52, left: 62 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  // Dual structure: quantile box plots of Depth Turnover (capped visual axis p90/max) per Age Cohort + overlaid pool dots
  const maxTurn = Math.max(
    2,
    ...cohorts.map((c) => Math.min(12, c.boxDepthTurnover.p90 * 1.25 || 1)),
  );
  const yPx = (turn: number) =>
    pad.top + (1 - Math.min(maxTurn, Math.max(0, turn)) / maxTurn) * plotH;

  const colW = plotW / cohorts.length;

  return (
    <div className="chart-frame">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        role="img"
        aria-label="Solana DEX pool survival cohorts showing liquidity depth turnover quartiles"
      >
        <rect width={W} height={H} fill="#FFFFFF" />

        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const val = frac * maxTurn;
          const y = yPx(val);
          return (
            <g key={frac}>
              <line
                x1={pad.left}
                y1={y}
                x2={W - pad.right}
                y2={y}
                stroke={frac === 0 ? '#94A3B8' : '#EEF2F6'}
                strokeWidth={1}
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontFamily="JetBrains Mono, monospace"
                fontSize="11"
                fill="#526072"
              >
                {`${val.toFixed(1)}x`}
              </text>
            </g>
          );
        })}

        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={H - pad.bottom} stroke="#94A3B8" strokeWidth={1} />

        {cohorts.map((c, idx) => {
          const cx = pad.left + colW * (idx + 0.5);
          const boxW = Math.min(54, colW * 0.42);
          const box = c.boxDepthTurnover;
          const cohortPools = pools.filter((p) => p.cohort === c.cohort);

          return (
            <g key={c.cohort}>
              {/* Whiskers p10 to p90 */}
              {c.count > 0 && (
                <>
                  <line
                    x1={cx}
                    y1={yPx(box.p10)}
                    x2={cx}
                    y2={yPx(box.p90)}
                    stroke="#64748B"
                    strokeWidth={1.4}
                  />
                  <line x1={cx - 10} y1={yPx(box.p90)} x2={cx + 10} y2={yPx(box.p90)} stroke="#64748B" strokeWidth={1.4} />
                  <line x1={cx - 10} y1={yPx(box.p10)} x2={cx + 10} y2={yPx(box.p10)} stroke="#64748B" strokeWidth={1.4} />

                  {/* IQR Box p25 to p75 */}
                  <rect
                    x={cx - boxW / 2}
                    y={yPx(box.p75)}
                    width={boxW}
                    height={Math.max(2, yPx(box.p25) - yPx(box.p75))}
                    fill="#0E7C66"
                    fillOpacity={0.14}
                    stroke="#0E7C66"
                    strokeWidth={1.6}
                    rx={2}
                  />

                  {/* Median Line */}
                  <line
                    x1={cx - boxW / 2}
                    y1={yPx(box.p50)}
                    x2={cx + boxW / 2}
                    y2={yPx(box.p50)}
                    stroke="#0F172A"
                    strokeWidth={2.5}
                  />
                </>
              )}

              {/* Jittered Pool Dots */}
              {cohortPools.map((pool, pIdx) => {
                const offset = ((pIdx % 7) - 3) * 6;
                const y = yPx(pool.depthTurnover);
                const isHov = hoveredPool?.address === pool.address;
                return (
                  <circle
                    key={pool.address}
                    cx={cx + offset}
                    cy={y}
                    r={isHov ? 5.5 : 3.5}
                    fill={pool.traderUniqueness >= 0.35 ? '#1D4ED8' : '#B45309'}
                    fillOpacity={0.8}
                    stroke="#FFFFFF"
                    strokeWidth={1}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredPool(pool)}
                    onMouseLeave={() => setHoveredPool(null)}
                    onClick={() => onSelectPool?.(pool)}
                  />
                );
              })}

              {/* Cohort Axis Label */}
              <text
                x={cx}
                y={H - pad.bottom + 18}
                textAnchor="middle"
                fontFamily="Inter, sans-serif"
                fontSize="11.5"
                fontWeight="600"
                fill="#0F172A"
              >
                {c.label}
              </text>
              <text
                x={cx}
                y={H - pad.bottom + 34}
                textAnchor="middle"
                fontFamily="JetBrains Mono, monospace"
                fontSize="10.5"
                fill="#526072"
              >
                {`n=${c.count} · ${(c.medianTraderUniqueness * 100).toFixed(0)}% uniq`}
              </text>
            </g>
          );
        })}

        {/* Legend Top-Right */}
        <g transform={`translate(${W - pad.right - 270}, ${pad.top})`}>
          <circle cx={6} cy={6} r={4} fill="#1D4ED8" />
          <text x={15} y={10} fontFamily="Inter, sans-serif" fontSize="11" fill="#0F172A">
            High organic breadth (≥35% unique traders)
          </text>
          <circle cx={6} cy={22} r={4} fill="#B45309" />
          <text x={15} y={26} fontFamily="Inter, sans-serif" fontSize="11" fill="#0F172A">
            Bot / concentrated churn (&lt;35% unique)
          </text>
        </g>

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
          24h Volume / Reserve Depth (Turnover Multiple)
        </text>
      </svg>

      {hoveredPool && (
        <div className="chart-tooltip tabular" style={{ left: '76px', top: '16px' }}>
          <div style={{ fontWeight: 700 }}>{hoveredPool.name}</div>
          <div>DEX: {hoveredPool.dexName} · Age: {hoveredPool.ageDays.toFixed(1)}d</div>
          <div>Reserve: {formatUsdCompact(hoveredPool.reserveUsd)}</div>
          <div>24h Vol: {formatUsdCompact(hoveredPool.volume24hUsd)} ({hoveredPool.depthTurnover.toFixed(2)}x)</div>
          <div>Unique Traders / Tx: {(hoveredPool.traderUniqueness * 100).toFixed(1)}%</div>
        </div>
      )}
    </div>
  );
};
