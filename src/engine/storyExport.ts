import type {
  DataProvenance,
  LorenzAnalysis,
  SectorSummary,
  SurvivalCohortSummary,
  ViewTab,
} from './types';

export function formatUsdCompact(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

export function formatPct(ratioOrPct: number, isRatio = true): string {
  if (!Number.isFinite(ratioOrPct)) return '—';
  const val = isRatio ? ratioOrPct * 100 : ratioOrPct;
  return `${val.toFixed(1)}%`;
}

export function formatProvenanceTag(
  provenance: DataProvenance,
  fetchedAtIso: string | null,
  slot?: number | null,
): string {
  const ts = fetchedAtIso ? fetchedAtIso.replace('T', ' ').slice(0, 19) + ' UTC' : 'No sync yet';
  const slotSuffix = slot ? ` · Slot #${slot.toLocaleString('en-US')}` : '';
  switch (provenance) {
    case 'LIVE_API':
      return `LIVE COINGECKO + GECKOTERMINAL${slotSuffix} · ${ts}`;
    case 'CACHED_LIVE':
      return `CACHED LIVE RESPONSE${slotSuffix} · ${ts}`;
    case 'VERIFIED_SNAPSHOT':
      return `VERIFIED CAPTURED SNAPSHOT · ${ts}`;
    case 'SIMULATION':
      return `DETERMINISTIC SIMULATION ONLY · SYNTHETIC STRESS MODEL`;
    case 'ERROR':
      return `API SYNC DEGRADED / RATE LIMITED · ${ts}`;
  }
}

export function buildEditorialThread(params: {
  activeTab: ViewTab;
  headline: string;
  thesis: string;
  provenanceLabel: string;
  lorenz: LorenzAnalysis;
  sectors: SectorSummary[];
  cohorts: SurvivalCohortSummary[];
  excludeStablecoins: boolean;
}): string {
  const { activeTab, headline, thesis, provenanceLabel, lorenz, sectors, cohorts, excludeStablecoins } = params;
  const lines: string[] = [
    headline.trim(),
    '',
    thesis.trim(),
    '',
  ];

  if (activeTab === 'lorenz') {
    lines.push(
      `• Gini coefficient: ${lorenz.gini.toFixed(3)} (${excludeStablecoins ? 'excluding global USDT/USDC' : 'including global stablecoins'})`,
      `• Top 10% share vs Bottom 50%: ${formatPct(lorenz.top10Share)} vs ${formatPct(lorenz.bottom50Share)}`,
      `• Nakamoto-50 liquidity count: ${lorenz.nakamoto50Count} of ${lorenz.assetCount} assets control 50% of volume`,
      `• HHI concentration: ${Math.round(lorenz.hhi).toLocaleString('en-US')} / 10,000`,
    );
  } else if (activeTab === 'dispersion') {
    for (const s of sectors.filter((x) => x.count > 0)) {
      lines.push(
        `• ${s.label} (n=${s.count}): median 24h Vol/FDV = ${(s.medianTurnoverRatio * 100).toFixed(2)}%, Spearman ρ(FDV,Vol) = ${s.spearmanLogVolFdv.toFixed(2)}`,
      );
    }
  } else if (activeTab === 'survival') {
    for (const c of cohorts.filter((x) => x.count > 0)) {
      lines.push(
        `• Pool cohort ${c.label} (n=${c.count}): median depth turnover ${c.medianDepthTurnover.toFixed(2)}x, unique-trader ratio ${(c.medianTraderUniqueness * 100).toFixed(1)}%`,
      );
    }
  } else {
    lines.push(
      '• Live Solana Mainnet SPL Mint holder concentration audit & wallet long-tail exposure diagnostics.',
    );
  }

  lines.push('', `Source: ${provenanceLabel}`, 'Data by CoinGecko API · Built with LongTail Atlas');
  return lines.join('\n');
}

export function buildPublicationSvgWrapper(params: {
  chartSvgInner: string;
  viewBoxWidth: number;
  viewBoxHeight: number;
  headline: string;
  subtitle: string;
  provenanceLine: string;
  cardAspect: '16:9' | '1:1';
}): string {
  const outW = 1200;
  const outH = params.cardAspect === '16:9' ? 675 : 1200;
  const padX = 56;
  const headerH = 126;
  const footerH = 62;
  const availW = outW - padX * 2;
  const availH = outH - headerH - footerH - 24;

  const scale = Math.min(availW / params.viewBoxWidth, availH / params.viewBoxHeight);
  const drawW = params.viewBoxWidth * scale;
  const drawH = params.viewBoxHeight * scale;
  const offsetX = padX + (availW - drawW) / 2;
  const offsetY = headerH + (availH - drawH) / 2;

  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">
  <rect width="${outW}" height="${outH}" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${outW}" height="6" fill="#0E7C66"/>
  <text x="${padX}" y="54" font-family="Newsreader, Georgia, serif" font-size="32" font-weight="700" fill="#0F172A">${esc(params.headline.slice(0, 72))}</text>
  <text x="${padX}" y="86" font-family="Inter, system-ui, sans-serif" font-size="16" fill="#526072">${esc(params.subtitle.slice(0, 108))}</text>
  <line x1="${padX}" y1="108" x2="${outW - padX}" y2="108" stroke="#D8E0E8" stroke-width="1"/>

  <g transform="translate(${offsetX.toFixed(1)}, ${offsetY.toFixed(1)}) scale(${scale.toFixed(4)})">
    ${params.chartSvgInner}
  </g>

  <line x1="${padX}" y1="${outH - footerH}" x2="${outW - padX}" y2="${outH - footerH}" stroke="#D8E0E8" stroke-width="1"/>
  <text x="${padX}" y="${outH - 24}" font-family="JetBrains Mono, monospace" font-size="13" fill="#526072">${esc(params.provenanceLine)}</text>
  <text x="${outW - padX}" y="${outH - 24}" text-anchor="end" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="600" fill="#0E7C66">LongTail Atlas · Data by CoinGecko API</text>
</svg>`;
}
