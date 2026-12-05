import React, { useState } from 'react';
import { formatUsdCompact } from '../engine/storyExport';
import type { EnrichedPool, SurvivalCohortSummary } from '../engine/types';

interface SurvivalChartProps {
  cohorts: SurvivalCohortSummary[];
  pools: EnrichedPool[];
  selectedAddress?: string | null;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelectPool?: (pool: EnrichedPool) => void;
}

const MIN_LOG_TURNOVER = 0.04;
const MAX_LOG_TURNOVER = 150;

export const SurvivalChart: React.FC<SurvivalChartProps> = ({
  cohorts,
  pools,
  selectedAddress,
  svgRef,
  onSelectPool,
}) => {
  const [hoveredPool, setHoveredPool] = useState<EnrichedPool | null>(null);

  const W = 760;
  const H = 430;
  // Top band cleanly separates legend + overflow ceiling from plot grid
  const pad = { top: 54, right: 32, bottom: 54, left: 68 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const LOG_MIN = Math.log10(MIN_LOG_TURNOVER);
  const LOG_MAX = Math.log10(MAX_LOG_TURNOVER);
  const mapTurnover = (val: number) =>
    Math.log10(Math.min(MAX_LOG_TURNOVER, Math.max(MIN_LOG_TURNOVER, val)));
  const yPx = (turn: number) => {
    const lv = mapTurnover(turn);
    const frac = (lv - LOG_MIN) / (LOG_MAX - LOG_MIN);
    return pad.top + (1 - Math.max(0, Math.min(1, frac))) * plotH;
  };

  const logTicks = [0.05, 0.25, 1, 5, 25, 100];
  const colW = plotW / cohorts.length;

  return (
    <div className="chart-frame">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        role="img"
        aria-label="Solana DEX pool age cohorts showing logarithmic liquidity depth turnover quartiles"
      >
        <rect width={W} height={H} fill="#FFFFFF" />

        {/* Dedicated Header Legend Band (Zero dot collision) */}
        <g transform={`translate(${pad.left}, 14)`}>
          <circle cx={6} cy={6} r={4.5} fill="#1D4ED8" />
          <text x={16} y={10} fontFamily="Inter, sans-serif" fontSize="11" fontWeight="600" fill="#0F172A">
            High organic breadth (≥35% unique/tx)
          </text>
          <circle cx={268} cy={6} r={4.5} fill="#B45309" />
          <text x={278} y={10} fontFamily="Inter, sans-serif" fontSize="11" fontWeight="600" fill="#0F172A">
            Concentrated churn (&lt;35%)
          </text>
          <text x={456} y={10} fontFamily="JetBrains Mono, monospace" fontSize="10.5" fill="#526072">
            ▲ &gt;150x / ▼ &lt;0.04x overflow
          </text>
        </g>

        {/* Explicit Overflow Ceiling & Floor Guides */}
        <line
          x1={pad.left}
          y1={pad.top}
          x2={W - pad.right}
          y2={pad.top}
          stroke="#CBD5E1"
          strokeWidth={1}
          strokeDasharray="2 3"
        />
        <text
          x={pad.left - 8}
          y={pad.top + 4}
          textAnchor="end"
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fill="#64748B"
        >
          ≥150x
        </text>

        {logTicks.map((val) => {
          const y = yPx(val);
          return (
            <g key={val}>
              <line
                x1={pad.left}
                y1={y}
                x2={W - pad.right}
                y2={y}
                stroke={val === 1 ? '#CBD5E1' : '#EEF2F6'}
                strokeWidth={1}
                strokeDasharray={val === 1 ? '4 3' : undefined}
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontFamily="JetBrains Mono, monospace"
                fontSize="11"
                fill="#526072"
              >
                {`${val}x`}
              </text>
            </g>
          );
        })}

        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={H - pad.bottom} stroke="#94A3B8" strokeWidth={1} />
        <line x1={pad.left} y1={H - pad.bottom} x2={W - pad.right} y2={H - pad.bottom} stroke="#94A3B8" strokeWidth={1} />

        {/* Horizontal Hover Guide Line */}
        {hoveredPool && (
          <line
            x1={pad.left}
            y1={yPx(hoveredPool.depthTurnover)}
            x2={W - pad.right}
            y2={yPx(hoveredPool.depthTurnover)}
            stroke="#0F172A"
            strokeOpacity={0.35}
            strokeWidth={1}
            strokeDasharray="3 3"
            pointerEvents="none"
          />
        )}

        {cohorts.map((c, idx) => {
          const cx = pad.left + colW * (idx + 0.5);
          const boxW = Math.min(58, colW * 0.44);
          const box = c.boxDepthTurnover;
          const cohortPools = pools.filter((p) => p.cohort === c.cohort);

          return (
            <g key={c.cohort}>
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

                  <rect
                    x={cx - boxW / 2}
                    y={yPx(box.p75)}
                    width={boxW}
                    height={Math.max(4, yPx(box.p25) - yPx(box.p75))}
                    fill="#0E7C66"
                    fillOpacity={0.14}
                    stroke="#0E7C66"
                    strokeWidth={1.6}
                    rx={2}
                  />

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

              {cohortPools.map((pool, pIdx) => {
                const offset = (((pIdx * 17) % 11) - 5) * 4.2;
                const px = cx + offset;
                const py = yPx(pool.depthTurnover);
                const isHighOverflow = pool.depthTurnover > MAX_LOG_TURNOVER;
                const isLowOverflow = pool.depthTurnover < MIN_LOG_TURNOVER;
                const color = pool.traderUniqueness >= 0.35 ? '#1D4ED8' : '#B45309';
                const isHov = hoveredPool?.address === pool.address;
                const isSel = selectedAddress === pool.address;

                if (isHighOverflow) {
                  const pts = `${px},${py - 6} ${px - 4.5},${py + 2.5} ${px + 4.5},${py + 2.5}`;
                  return (
                    <polygon
                      key={pool.address}
                      points={pts}
                      fill={color}
                      stroke="#FFFFFF"
                      strokeWidth={1}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredPool(pool)}
                      onMouseLeave={() => setHoveredPool(null)}
                      onClick={() => onSelectPool?.(pool)}
                    />
                  );
                }

                if (isLowOverflow) {
                  const pts = `${px},${py + 6} ${px - 4.5},${py - 2.5} ${px + 4.5},${py - 2.5}`;
                  return (
                    <polygon
                      key={pool.address}
                      points={pts}
                      fill={color}
                      stroke="#FFFFFF"
                      strokeWidth={1}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredPool(pool)}
                      onMouseLeave={() => setHoveredPool(null)}
                      onClick={() => onSelectPool?.(pool)}
                    />
                  );
                }

                return (
                  <g key={pool.address}>
                    {(isHov || isSel) && (
                      <circle cx={px} cy={py} r={7.5} fill="none" stroke="#0F172A" strokeWidth={1.3} />
                    )}
                    <circle
                      cx={px}
                      cy={py}
                      r={isHov || isSel ? 5.5 : 3.8}
                      fill={color}
                      fillOpacity={0.85}
                      stroke="#FFFFFF"
                      strokeWidth={1}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredPool(pool)}
                      onMouseLeave={() => setHoveredPool(null)}
                      onClick={() => onSelectPool?.(pool)}
                    />
                  </g>
                );
              })}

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
          24h Volume / Reserve Depth (Log Scale)
        </text>
      </svg>

      {hoveredPool && (
        <div className="chart-tooltip tabular" style={{ right: '18px', top: '52px' }}>
          <div style={{ fontWeight: 700 }}>{hoveredPool.name}</div>
          <div>DEX: {hoveredPool.dexName} · Age: {hoveredPool.ageDays.toFixed(1)}d</div>
          <div>Reserve: {formatUsdCompact(hoveredPool.reserveUsd)}</div>
          <div>
            24h Vol: {formatUsdCompact(hoveredPool.volume24hUsd)} (
            {hoveredPool.depthTurnover.toFixed(2)}x
            {hoveredPool.depthTurnover > MAX_LOG_TURNOVER
              ? ' · above 150x scale'
              : hoveredPool.depthTurnover < MIN_LOG_TURNOVER
                ? ' · below 0.04x scale'
                : ''}
            )
          </div>
          <div>Unique Traders / Tx: {(hoveredPool.traderUniqueness * 100).toFixed(1)}%</div>
        </div>
      )}
    </div>
  );
};
