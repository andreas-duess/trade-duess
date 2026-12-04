/**
 * Formatting, whitespace ranking, and PowerPoint/UES/CSV export helpers.
 * Pure functions — tested directly in Node.
 */

export function formatMoney(value, { compact = true } = {}) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n === 0) return '$0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (!compact) {
    return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
  }
  if (abs >= 1e9) {
    const digits = abs >= 10e9 ? 1 : 2;
    const factor = 10 ** digits;
    return `${sign}$${(Math.round((abs / 1e9) * factor) / factor).toFixed(digits)}B`;
  }
  if (abs >= 1e6) {
    const digits = abs >= 100e6 ? 0 : 1;
    const factor = 10 ** digits;
    return `${sign}$${(Math.round((abs / 1e6) * factor) / factor).toFixed(digits)}M`;
  }
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${Math.round(abs)}`;
}

export function formatLbs(value, { compact = true } = {}) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n === 0) return '0 lbs';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (!compact) return `${sign}${Math.round(abs).toLocaleString('en-US')} lbs`;
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(abs >= 10e9 ? 1 : 2)}B lbs`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(abs >= 100e6 ? 0 : 1)}M lbs`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(0)}K lbs`;
  return `${sign}${Math.round(abs)} lbs`;
}

// The two measures a scorecard can show. Volume views come from data.volume (pounds).
export const MEASURES = {
  value: { format: formatMoney, unit: 'USD', csv: 'USD', noun: 'value' },
  volume: { format: formatLbs, unit: 'lbs', csv: 'LBS', noun: 'volume' },
};

/** The scorecard data for a measure: the value data as is, or the same data with its volume view on top. */
export function scorecardView(data, measure = 'value') {
  return measure === 'volume' && data?.volume ? { ...data, ...data.volume, measure: 'volume' } : { ...data, measure: 'value' };
}

const measureOf = (data) => MEASURES[data.measure] || MEASURES.value;

export function formatPct(value, { signed = true } = {}) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  const sign = signed && n > 0 ? '+' : '';
  return `${sign}${n.toFixed(1)}%`;
}

export function pctClass(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'num-flat';
  if (value > 0.4) return 'num-up';
  if (value < -0.4) return 'num-down';
  return 'num-flat';
}

/**
 * Ranks global import markets where the U.S. has low share despite meaningful
 * import demand (the bottom-right "Whitespace Opportunity" quadrant).
 */
export function rankWhitespaceMarkets(markets, { maxUsShare = 15, minMarketSize = 10_000_000 } = {}) {
  if (!Array.isArray(markets)) return [];
  return markets
    .filter((m) => m.world2024 >= minMarketSize && m.usSharePct <= maxUsShare)
    .map((m) => {
      // Uncaptured import value = non-US imports in 2024
      const nonUsValue = Math.max(0, m.world2024 - m.us2024);
      const growthBoost = m.growth4yPct != null && m.growth4yPct > 0 ? 1 + Math.min(m.growth4yPct, 150) / 100 : 1;
      return {
        ...m,
        nonUsValue,
        opportunityScore: Math.round(nonUsValue * growthBoost),
      };
    })
    .sort((a, b) => b.opportunityScore - a.opportunityScore);
}

/**
 * Builds a clean tab-separated (TSV) table that pastes directly into PowerPoint,
 * Excel, Google Slides, or Word without broken columns.
 */
export function buildScorecardTsv(data, { destination = null, limit = 10 } = {}) {
  const lines = [];
  const m = measureOf(data);
  const fmt = (v) => m.format(v, { compact: false });
  if (destination) {
    lines.push(`${data.name} (${data.hsLabel}) — U.S. Exports to ${destination.name}`);
    lines.push(`Year\tExports (${m.unit})`);
    for (const yr of data.years) {
      lines.push(`${yr}\t${fmt(destination.byYear[yr])}`);
    }
    lines.push(`${data.ytdLabel}\t${fmt(destination.ytdCurr)}`);
    if (data.products?.length && destination.byCode) {
      lines.push('');
      lines.push(`${productCodeHeader(data)}\tProduct\t${data.years.join('\t')}\t${data.ytdLabel}`);
      for (const p of data.products) lines.push(productLine(data, p, destination.byCode[p.code]));
    }
    lines.push('');
    lines.push('Source: U.S. Census Bureau International Trade (via trade.duess.com)');
    return lines.join('\n');
  }

  const latest = data.latestYear;
  const yy = String(latest).slice(2);
  lines.push(`${data.name} (${data.hsLabel}) — Top ${limit} U.S. Export Destinations${data.measure === 'volume' ? ' by Volume' : ''} (${latest})`);
  lines.push(`Rank\tDestination\t${latest} Exports (${m.unit})\tShare of Total\tYoY (${latest - 1}-${yy})\t5-Yr (${data.years[0]}-${yy})`);
  data.destinations.slice(0, limit).forEach((d, idx) => {
    lines.push(
      [
        idx + 1,
        d.name,
        fmt(d.byYear[latest]),
        `${d.shareLatestPct.toFixed(1)}%`,
        formatPct(d.yoyPct),
        formatPct(d.chg5yPct),
      ].join('\t')
    );
  });
  if (data.products?.length) {
    lines.push('');
    lines.push(`${productCodeHeader(data)}\tProduct\t${data.years.join('\t')}\t${data.ytdLabel}`);
    for (const p of data.products) lines.push(productLine(data, p, p));
    if (data.destinations.some((d) => d.byCode)) {
      lines.push('');
      lines.push(`Top ${limit} Destinations by Product`);
      lines.push(`Rank\tDestination\t${productCodeHeader(data)}\tProduct\t${data.years.join('\t')}\t${data.ytdLabel}`);
      data.destinations.slice(0, limit).forEach((d, idx) => {
        for (const p of data.products) lines.push(`${idx + 1}\t${d.name}\t${productLine(data, p, d.byCode?.[p.code])}`);
      });
    }
  }
  lines.push('');
  lines.push(`Total ${latest} U.S. Exports:\t${fmt(data.summary.totalLatest)}`);
  lines.push('Source: U.S. Census Bureau International Trade (via trade.duess.com)');
  return lines.join('\n');
}

// 10-digit product codes are Schedule B numbers; anything shorter is an HS heading.
export function productCodeHeader(data) {
  return data.products?.every((p) => /^\d{10}|^—$/.test(p.code)) ? 'Schedule B' : 'HS Code';
}

// One pasteable row for a product: code, label, each full year, YTD.
function productLine(data, product, values) {
  const m = measureOf(data);
  const fmt = (v) => m.format(v, { compact: false });
  return [
    product.code,
    product.label,
    ...data.years.map((y) => fmt(values?.byYear?.[y] || 0)),
    fmt(values?.ytdCurr || 0),
  ].join('\t');
}

export function buildWhitespaceTsv(data, markets) {
  const lines = [];
  lines.push(`${data.name} (${data.whitespaceHsLabel || data.hsLabel}) — Global Export Whitespace Markets (2024)`);
  lines.push('Rank\tImporting Market\tTotal 2024 Imports (USD)\tU.S. Exports (USD)\tU.S. Share\t4-Yr Market Growth (2020-24)');
  markets.slice(0, 15).forEach((m, idx) => {
    lines.push(
      [
        idx + 1,
        m.name,
        formatMoney(m.world2024, { compact: false }),
        formatMoney(m.us2024, { compact: false }),
        `${m.usSharePct.toFixed(1)}%`,
        formatPct(m.growth4yPct),
      ].join('\t')
    );
  });
  lines.push('');
  lines.push('Source: UN ComTrade (2020 & 2024) via trade.duess.com');
  return lines.join('\n');
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildScorecardCsv(data) {
  const u = measureOf(data).csv;
  const header = ['Rank', 'Destination', ...data.years.map((y) => `${y}_${u}`), `Share_${data.latestYear}_Pct`, 'YoY_Pct', 'Change_5Yr_Pct', `YTD_${data.ytdYear}_${u}`];
  const rows = data.destinations.map((d, idx) => [
    idx + 1,
    d.name,
    ...data.years.map((y) => d.byYear[y]),
    d.shareLatestPct,
    d.yoyPct ?? '',
    d.chg5yPct ?? '',
    d.ytdCurr,
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

/** Long-format CSV: one row per destination and product. */
export function buildDestinationProductCsv(data) {
  const u = measureOf(data).csv;
  const header = ['Rank', 'Destination', productCodeHeader(data).replace(' ', '_'), 'Product', ...data.years.map((y) => `${y}_${u}`), `YTD_${data.ytdYear}_${u}`];
  const rows = data.destinations.flatMap((d, idx) =>
    data.products.map((p) => {
      const v = d.byCode?.[p.code];
      return [idx + 1, d.name, p.code, p.label, ...data.years.map((y) => v?.byYear?.[y] || 0), v?.ytdCurr || 0];
    })
  );
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

export function buildWhitespaceCsv(markets) {
  const header = ['Rank', 'Market', 'World_Imports_2024_USD', 'World_Imports_2020_USD', 'US_Imports_2024_USD', 'US_Share_Pct', 'Growth_4Yr_Pct'];
  const rows = markets.map((m, idx) => [
    idx + 1,
    m.name,
    m.world2024,
    m.world2020,
    m.us2024,
    m.usSharePct,
    m.growth4yPct ?? '',
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}
