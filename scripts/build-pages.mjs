#!/usr/bin/env node
/**
 * Runs after `vite build`. Writes one static page per commodity (dist/<id>/index.html) from the
 * built homepage, so each commodity has its own URL, title, canonical and key facts in plain HTML
 * that crawlers read without running JavaScript. The app then loads over it as usual.
 * Also writes dist/sitemap.xml and the commodity list in dist/llms.txt.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { shortName, commodityPath, commodityFaqs, commodityFactsHtml, commodityLinksHtml } from '../src/engine/facts.js';
import { formatMoney } from '../src/engine/formatters.js';

const SITE = 'https://trade.duess.com';
const dist = resolve(import.meta.dirname, '../dist');
const read = (p) => readFileSync(resolve(dist, p), 'utf8');
const index = JSON.parse(read('data/index.json'));
const template = read('index.html');

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const text = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function setTag(html, pattern, replacement) {
  if (!pattern.test(html)) throw new Error(`build-pages: tag not found in dist/index.html: ${pattern}`);
  return html.replace(pattern, replacement);
}

function page(html, { title, description, url, jsonLd, body }) {
  html = setTag(html, /<title>[\s\S]*?<\/title>/, `<title>${text(title)}</title>`);
  html = setTag(html, /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, `<meta name="description" content="${attr(description)}" />`);
  html = setTag(html, /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${attr(title)}" />`);
  html = setTag(html, /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${attr(description)}" />`);
  html = setTag(html, /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${url}" />`);
  html = setTag(html, /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${attr(title)}" />`);
  html = setTag(html, /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${attr(description)}" />`);
  html = setTag(html, /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${url}" />`);
  if (jsonLd) {
    html = setTag(
      html,
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    );
  }
  return setTag(html, /<div id="app"><\/div>/, `<div id="app">${body}</div>`);
}

const prerender = (h1, inner) =>
  `<main class="workspace-band"><div class="inner"><h1>${h1}</h1>${inner}</div></main>`;

const publisher = { '@type': 'Organization', name: 'Duess Strategies Inc.', url: 'https://duess.com/' };
const pages = [];

for (const c of index.commodities) {
  const data = JSON.parse(read(`data/commodities/${c.id}.json`));
  const short = shortName(data.name);
  const url = `${SITE}${commodityPath(c.id)}`;
  const faqs = commodityFaqs(data);
  const s = data.summary;
  const title = `U.S. ${short} Exports by Country (${data.latestYear}) | Duess Strategies`;
  // Kept under 160 characters (Google cuts longer ones); the tail drops when a long name would push past it
  const lead =
    `U.S. ${short.toLowerCase()} exports were ${formatMoney(s.totalLatest)} in ${data.latestYear}` +
    (s.topDestination ? `; ${s.topDestination} was the largest market.` : '.');
  const description = [' Five-year trend, top markets, ports and untapped import markets. Free, no login.', ' Five-year trend, top markets and untapped import markets.', '']
    .map((tail) => lead + tail)
    .find((d) => d.length <= 160) ?? lead;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Dataset',
        name: `U.S. ${short} exports by destination, ${data.years[0]} to ${data.ytdLabel}`,
        description: `${faqs[0].a} Includes top destination markets, U.S. customs districts${data.products?.length > 1 ? ', product lines' : ''} and import markets where the U.S. share is low.`,
        url,
        isAccessibleForFree: true,
        dateModified: data.updatedAt,
        temporalCoverage: `${data.years[0]}/${data.ytdYear}`,
        spatialCoverage: 'Worldwide',
        variableMeasured: 'U.S. export value (USD)',
        isBasedOn: ['https://www.census.gov/data/developers/data-sets/international-trade.html', 'https://comtradeplus.un.org/'],
        creator: publisher,
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'U.S. Ag Export Scorecard', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: `U.S. ${short} exports`, item: url },
        ],
      },
    ],
  };
  const body = prerender(
    `U.S. ${text(short)} exports`,
    `<section class="facts-section">${commodityFactsHtml(data)}</section><nav class="facts-section" aria-label="Commodity pages">${commodityLinksHtml(index.commodities, c.id)}</nav>`
  );
  mkdirSync(resolve(dist, c.id), { recursive: true });
  writeFileSync(resolve(dist, c.id, 'index.html'), page(template, { title, description, url, jsonLd, body }));
  pages.push({ loc: url, lastmod: data.updatedAt });
}

// The homepage keeps its own head; it gets the commodity links as plain HTML
writeFileSync(
  resolve(dist, 'index.html'),
  setTag(
    template,
    /<div id="app"><\/div>/,
    `<div id="app">${prerender(
      'U.S. agricultural export data',
      `<p>Free export scorecards for ${index.commodities.length} commodities: five-year trends, top destinations, U.S. ports and untapped import markets, from U.S. Census and UN ComTrade data.</p><nav class="facts-section" aria-label="Commodity pages">${commodityLinksHtml(index.commodities)}</nav>`
    )}</div>`
  )
);

const urls = [
  { loc: `${SITE}/`, lastmod: index.generatedAt },
  ...pages,
  { loc: `${SITE}/privacy-policy/`, lastmod: '2026-11-25' },
  { loc: `${SITE}/terms/`, lastmod: '2026-11-25' },
];
writeFileSync(
  resolve(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n  </url>`)
    .join('\n')}\n</urlset>\n`
);

const llms = read('llms.txt');
const marker = /<!-- commodity-pages -->[\s\S]*?<!-- \/commodity-pages -->/;
if (!marker.test(llms)) throw new Error('build-pages: commodity-pages markers missing in llms.txt');
writeFileSync(
  resolve(dist, 'llms.txt'),
  llms.replace(
    marker,
    `<!-- commodity-pages -->\n${index.commodities.map((c) => `- [${c.name}](${SITE}${commodityPath(c.id)}): ${c.hsLabel}, ${c.cooperator}`).join('\n')}\n<!-- /commodity-pages -->`
  )
);

console.log(`build-pages: ${pages.length} commodity pages, sitemap with ${urls.length} URLs`);
