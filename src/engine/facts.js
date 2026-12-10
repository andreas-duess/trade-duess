/**
 * Key facts for one commodity, as plain HTML and short answers.
 * Used twice: by scripts/build-pages.mjs to write the static /<id>/ pages crawlers read,
 * and by main.js to show the same section in the app. Pure functions, tested in Node.
 */
import { formatMoney, formatLbs, rankWhitespaceMarkets } from './formatters.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** "Corn (Maize)" -> "Corn". Used in titles and questions. */
export function shortName(name) {
  return String(name).replace(/\s*\(.*\)\s*$/, '');
}

export function commodityPath(id) {
  return `/${id}/`;
}

const pct = (n) => `${Math.abs(Number(n)).toFixed(1)}%`;
const change = (n) => (n == null || !Number.isFinite(Number(n)) ? 'flat' : Number(n) >= 0 ? `up ${pct(n)}` : `down ${pct(n)}`);
const yoy = (byYear, year) => {
  const cur = byYear?.[year];
  const prev = byYear?.[year - 1];
  return prev ? ((cur - prev) / prev) * 100 : null;
};
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** The numbers every sentence is built from. */
export function factsData(data) {
  const s = data.summary;
  const year = data.latestYear;
  const first = data.years[0];
  const total = s.totalLatest;
  const destinations = (data.destinations || [])
    .map((d) => ({ name: d.name, value: d.byYear?.[year] || 0, share: total ? ((d.byYear?.[year] || 0) / total) * 100 : 0, yoy: yoy(d.byYear, year) }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
  const products = (data.products || []).length > 1
    ? data.products.map((p) => ({ label: p.label, code: p.code, value: p.byYear?.[year] || 0, yoy: yoy(p.byYear, year) })).sort((a, b) => b.value - a.value)
    : [];
  const ws = data.whitespace;
  const untapped = ws ? rankWhitespaceMarkets(ws.markets || [], { maxUsShare: 15, minMarketSize: 5_000_000 }).slice(0, 5) : [];
  const exporters = ws?.topGlobalExporters || [];
  const usRank = exporters.findIndex((e) => e.isUS) + 1;
  return { s, year, first, total, destinations, products, untapped, exporters, usRank, wsYear: ws?.year, district: data.districts?.[0] };
}

/** One-sentence answers. Also the FAQ on each page and its FAQPage schema. */
export function commodityFaqs(data) {
  const f = factsData(data);
  const short = shortName(data.name);
  const faqs = [
    {
      q: `What are U.S. ${short} exports worth?`,
      a:
        `The United States exported ${formatMoney(f.total)} of ${short.toLowerCase()} in ${f.year} (${data.hsLabel}), ${change(f.s.yoyPct)} on ${f.year - 1} and ${change(f.s.chg5yPct)} since ${f.first}.` +
        (f.s.ytdCurr ? ` In ${data.ytdLabel} exports were ${formatMoney(f.s.ytdCurr)}, ${change(f.s.ytdYoyPct)} on the same months a year earlier.` : '') +
        (data.volume ? ` By weight: ${formatLbs(data.volume.summary.totalLatest)} in ${f.year}, ${change(data.volume.summary.yoyPct)} on ${f.year - 1}.` : ''),
    },
  ];
  if (f.destinations.length) {
    const [top, ...rest] = f.destinations;
    faqs.push({
      q: `What is the largest export market for U.S. ${short}?`,
      a:
        `${top.name}, which bought ${formatMoney(top.value)} in ${f.year} (${pct(top.share)} of U.S. ${short.toLowerCase()} exports).` +
        (rest.length ? ` Next: ${list(rest.slice(0, 4).map((d) => `${d.name} (${formatMoney(d.value)})`))}.` : ''),
    });
  }
  if (f.untapped.length) {
    faqs.push({
      q: `Which countries import ${short.toLowerCase()} but buy little from the United States?`,
      a:
        `Among countries importing at least $5M a year where the U.S. holds 15% or less of imports, the biggest openings (UN ComTrade, ${f.wsYear}, ranked by imports from other suppliers and four-year growth): ` +
        `${list(f.untapped.map((m) => `${m.name} (${formatMoney(m.world2024)} imported, U.S. share ${pct(m.usSharePct)})`))}.`,
    });
  }
  return faqs;
}

function table(head, rows) {
  return `<table class="data-table"><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

const signedPct = (n) => (n == null || !Number.isFinite(Number(n)) ? '—' : `${Number(n) >= 0 ? '+' : '-'}${pct(n)}`);

/** The key-facts section: headings, sentences and tables, readable without JavaScript. */
export function commodityFactsHtml(data) {
  const f = factsData(data);
  const short = shortName(data.name);
  const faqs = commodityFaqs(data);
  const parts = [];

  parts.push(`<h2>U.S. ${esc(short.toLowerCase())} exports at a glance</h2>`);
  parts.push(`<p>${esc(faqs[0].a)}</p>`);
  if (data.note) parts.push(`<p>What is counted: ${esc(data.note)}</p>`);
  parts.push(table(['Year', 'U.S. exports'], data.years.map((y) => [String(y), formatMoney(data.totalsByYear[y])])));

  if (f.destinations.length) {
    parts.push(`<h2>Top export markets for U.S. ${esc(short.toLowerCase())}</h2>`);
    parts.push(`<p>${esc(faqs[1].a)}</p>`);
    parts.push(
      table(
        ['Destination', `${f.year} exports`, 'Share', `Change vs ${f.year - 1}`],
        f.destinations.slice(0, 10).map((d) => [d.name, formatMoney(d.value), pct(d.share), signedPct(d.yoy)])
      )
    );
    if (f.district) parts.push(`<p>The largest share leaves through ${esc(f.district.name)} (${esc(pct(f.district.shareLatestPct))} of ${f.year} exports).</p>`);
  }

  if (f.products.length) {
    parts.push(`<h2>Product lines</h2>`);
    parts.push(table(['Product', `${f.year} exports`, `Change vs ${f.year - 1}`], f.products.map((p) => [p.label, formatMoney(p.value), signedPct(p.yoy)])));
  }

  if (f.untapped.length) {
    parts.push(`<h2>Untapped import markets</h2>`);
    parts.push(`<p>${esc(faqs.at(-1).a)}</p>`);
    if (f.exporters.length) {
      const top = f.exporters.slice(0, 3).map((e) => `${e.name} (${pct(e.sharePct)})`);
      const us = f.usRank ? f.exporters[f.usRank - 1] : null;
      parts.push(
        `<p>Largest exporters worldwide in ${f.wsYear}: ${esc(list(top))}.${us && f.usRank > 3 ? ` The United States ranks number ${f.usRank} with ${esc(pct(us.sharePct))} of world exports.` : ''}</p>`
      );
    }
    if (data.whitespaceNote) parts.push(`<p>${esc(data.whitespaceNote)}</p>`);
  }

  parts.push(
    `<p class="facts-source">Sources: U.S. Census Bureau International Trade API (${esc(data.hsLabel)}), data to ${esc(data.ytdLabel)}; UN ComTrade ${esc(f.wsYear ?? '')}. Updated ${esc(data.updatedAt)}. Cooperator: ${esc(data.cooperator)}. Check figures against USDA FAS GATS or Census before filing federal grant submissions.</p>`
  );
  return parts.join('\n');
}

/** Links to every commodity page, grouped by sector. */
export function commodityLinksHtml(commodities, currentId = null) {
  const sectors = [...new Set(commodities.map((c) => c.sector))];
  return `<h2>Export data by commodity</h2>\n${sectors
    .map(
      (sector) =>
        `<h3>${esc(sector)}</h3><ul class="commodity-links">${commodities
          .filter((c) => c.sector === sector)
          .map((c) =>
            c.id === currentId
              ? `<li><span aria-current="page">${esc(c.name)}</span></li>`
              : `<li><a href="${commodityPath(c.id)}">${esc(c.name)}</a></li>`
          )
          .join('')}</ul>`
    )
    .join('\n')}`;
}
