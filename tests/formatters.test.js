import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatMoney,
  formatPct,
  rankWhitespaceMarkets,
  buildScorecardTsv,
  buildWhitespaceTsv,
  buildScorecardCsv,
  buildDestinationProductCsv,
  productCodeHeader,
} from '../src/engine/formatters.js';

test('formatMoney formats billions, millions, thousands, and exact dollars cleanly', () => {
  assert.equal(formatMoney(19_450_000_000), '$19.5B');
  assert.equal(formatMoney(4_434_671_252), '$4.43B');
  assert.equal(formatMoney(383_370_001), '$383M');
  assert.equal(formatMoney(42_500_000), '$42.5M');
  assert.equal(formatMoney(850_000), '$850K');
  assert.equal(formatMoney(4_434_671, { compact: false }), '$4,434,671');
});

test('formatPct handles signed positives, negatives, and nulls', () => {
  assert.equal(formatPct(12.34), '+12.3%');
  assert.equal(formatPct(-4.56), '-4.6%');
  assert.equal(formatPct(null), '—');
});

test('rankWhitespaceMarkets filters by U.S. share and ranks by uncaptured demand + growth', () => {
  const markets = [
    { code: '1', name: 'Japan', world2024: 500_000_000, us2024: 350_000_000, usSharePct: 70, growth4yPct: 10 },
    { code: '2', name: 'India', world2024: 400_000_000, us2024: 20_000_000, usSharePct: 5, growth4yPct: 80 },
    { code: '3', name: 'Germany', world2024: 450_000_000, us2024: 45_000_000, usSharePct: 10, growth4yPct: 5 },
    { code: '4', name: 'Tiny Island', world2024: 1_000_000, us2024: 0, usSharePct: 0, growth4yPct: 50 },
  ];

  const ranked = rankWhitespaceMarkets(markets, { maxUsShare: 15, minMarketSize: 10_000_000 });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].name, 'India'); // high growth boost beats Germany
  assert.equal(ranked[1].name, 'Germany');
});

test('buildScorecardTsv and CSV produce clean pasteable tables', () => {
  const sample = {
    name: 'Almonds',
    hsLabel: 'HS 080211 + 080212',
    years: [2021, 2022, 2023, 2024, 2025],
    latestYear: 2025,
    ytdYear: 2026,
    ytdLabel: 'Jan–Sep 2026',
    summary: { totalLatest: 4_500_000_000 },
    destinations: [
      {
        name: 'India',
        byYear: { '2021': 800e6, '2022': 850e6, '2023': 900e6, '2024': 950e6, '2025': 1_050_000_000 },
        shareLatestPct: 23.3,
        yoyPct: 10.5,
        chg5yPct: 31.3,
        ytdCurr: 780e6,
      },
    ],
  };

  const tsv = buildScorecardTsv(sample);
  assert.match(tsv, /Almonds \(HS 080211 \+ 080212\)/);
  assert.match(tsv, /1\tIndia\t\$1,050,000,000\t23\.3%\t\+10\.5%\t\+31\.3%/);

  const csv = buildScorecardCsv(sample);
  assert.match(csv, /^Rank,Destination,2021_USD,2022_USD,2023_USD,2024_USD,2025_USD,Share_2025_Pct,YoY_Pct,Change_5Yr_Pct,YTD_2026_USD\n/);
  assert.match(csv, /1,India,800000000/);

  const wsTsv = buildWhitespaceTsv(sample, [
    { name: 'Vietnam', world2024: 250_000_000, us2024: 12_000_000, usSharePct: 4.8, growth4yPct: 62.4 },
  ]);
  assert.match(wsTsv, /1\tVietnam\t\$250,000,000\t\$12,000,000\t4\.8%\t\+62\.4%/);
});

test('scorecard tables follow the years in the data after a roll-over', () => {
  const sample = {
    name: 'Almonds',
    hsLabel: 'HS 080211 + 080212',
    years: [2022, 2023, 2024, 2025, 2026],
    latestYear: 2026,
    ytdYear: 2027,
    ytdLabel: 'Jan 2027',
    summary: { totalLatest: 5_000_000_000 },
    destinations: [
      {
        name: 'India',
        byYear: { '2022': 850e6, '2023': 900e6, '2024': 950e6, '2025': 1_050_000_000, '2026': 1_100_000_000 },
        shareLatestPct: 22,
        yoyPct: 4.8,
        chg5yPct: 29.4,
        ytdCurr: 90e6,
      },
    ],
  };
  const csv = buildScorecardCsv(sample);
  assert.match(csv, /^Rank,Destination,2022_USD,2023_USD,2024_USD,2025_USD,2026_USD,Share_2026_Pct,YoY_Pct,Change_5Yr_Pct,YTD_2027_USD\n/);
  assert.match(csv, /1,India,850000000,900000000,950000000,1050000000,1100000000,22,4\.8,29\.4,90000000/);
  const tsv = buildScorecardTsv(sample);
  assert.match(tsv, /Top 10 U\.S\. Export Destinations \(2026\)/);
  assert.match(tsv, /YoY \(2025-26\)\t5-Yr \(2022-26\)/);
  assert.match(tsv, /Total 2026 U\.S\. Exports:\t\$5,000,000,000/);
});

test('presets with products list each Schedule B code on its own line per destination', () => {
  const split = (a, b) => ({ byYear: { '2024': a, '2025': b }, ytdPrev: 0, ytdCurr: b / 2 });
  const sample = {
    name: 'Blueberries',
    hsLabel: 'Schedule B, 2 codes',
    years: [2024, 2025],
    latestYear: 2025,
    ytdYear: 2026,
    ytdLabel: 'Jan–Sep 2026',
    summary: { totalLatest: 1_300_000 },
    products: [
      { code: '0810400029', label: 'Fresh cultivated blueberries', ...split(900_000, 1_000_000) },
      { code: '0811902028', label: 'Frozen cultivated blueberries', ...split(200_000, 300_000) },
    ],
    destinations: [
      {
        name: 'Canada',
        byYear: { '2024': 1_000_000, '2025': 1_200_000 },
        shareLatestPct: 92.3,
        yoyPct: 20,
        chg5yPct: 20,
        ytdCurr: 600_000,
        byCode: { '0810400029': split(800_000, 950_000), '0811902028': split(200_000, 250_000) },
      },
      {
        // Buys only one of the two codes
        name: 'Japan',
        byYear: { '2024': 100_000, '2025': 100_000 },
        shareLatestPct: 7.7,
        yoyPct: 0,
        chg5yPct: 0,
        ytdCurr: 50_000,
        byCode: { '0810400029': split(100_000, 50_000) },
      },
    ],
  };

  const tsv = buildScorecardTsv(sample);
  assert.match(tsv, /Rank\tDestination\tSchedule B\tProduct\t2024\t2025\tJan–Sep 2026/);
  assert.match(tsv, /1\tCanada\t0810400029\tFresh cultivated blueberries\t\$800,000\t\$950,000\t\$475,000/);
  assert.match(tsv, /2\tJapan\t0811902028\tFrozen cultivated blueberries\t\$0\t\$0\t\$0/);

  const oneDest = buildScorecardTsv(sample, { destination: sample.destinations[0] });
  assert.match(oneDest, /0811902028\tFrozen cultivated blueberries\t\$200,000\t\$250,000\t\$125,000/);

  const csv = buildDestinationProductCsv(sample);
  assert.match(csv, /^Rank,Destination,Schedule_B,Product,2024_USD,2025_USD,YTD_2026_USD\n/);
  assert.match(csv, /1,Canada,0811902028,Frozen cultivated blueberries,200000,250000,125000/);
  assert.match(csv, /2,Japan,0811902028,Frozen cultivated blueberries,0,0,0/);
  assert.equal(csv.split('\n').length, 5);
});

test('product tables are headed HS Code unless every code is a 10-digit Schedule B number', () => {
  const sample = {
    name: 'Rice',
    hsLabel: 'HS 1006',
    years: [2025],
    latestYear: 2025,
    ytdYear: 2026,
    ytdLabel: 'Jan–Sep 2026',
    summary: { totalLatest: 100 },
    products: [
      { code: '100630', label: 'Milled rice', byYear: { '2025': 90 }, ytdCurr: 9 },
      { code: '—', label: 'Other', byYear: { '2025': 10 }, ytdCurr: 1 },
    ],
    destinations: [
      { name: 'Mexico', byYear: { '2025': 100 }, shareLatestPct: 100, yoyPct: null, chg5yPct: null, ytdCurr: 10, byCode: { '100630': { byYear: { '2025': 90 }, ytdCurr: 9 }, '—': { byYear: { '2025': 10 }, ytdCurr: 1 } } },
    ],
  };
  assert.equal(productCodeHeader(sample), 'HS Code');
  assert.equal(productCodeHeader({ products: [{ code: '0810400029' }] }), 'Schedule B');
  assert.match(buildScorecardTsv(sample), /1\tMexico\t—\tOther\t\$10\t\$1/);
  assert.match(buildDestinationProductCsv(sample), /^Rank,Destination,HS_Code,Product,2025_USD,YTD_2026_USD\n1,Mexico,100630,Milled rice,90,9\n1,Mexico,—,Other,10,1$/);
});

test('volume views format pounds and label tables and CSVs in lbs', async () => {
  const { formatLbs, scorecardView } = await import('../src/engine/formatters.js');
  assert.equal(formatLbs(203_347_423), '203M lbs');
  assert.equal(formatLbs(47_053_575), '47.1M lbs');
  assert.equal(formatLbs(691_763), '692K lbs');
  assert.equal(formatLbs(1_234_567, { compact: false }), '1,234,567 lbs');

  const dest = { code: '1220', name: 'Canada', byYear: { 2024: 10, 2025: 2000 }, ytdCurr: 5, ytdPrev: 4, shareLatestPct: 80, yoyPct: 1, chg5yPct: 2 };
  const data = {
    id: 'x', name: 'Blueberries', hsLabel: 'Schedule B, 1 code', years: [2024, 2025], latestYear: 2025, ytdYear: 2026, ytdLabel: 'Jan–Sep 2026',
    totalsByYear: { 2024: 10, 2025: 2500 }, summary: { totalLatest: 2500 }, destinations: [{ ...dest, byYear: { 2024: 10, 2025: 999 } }], districts: [],
    volume: { unit: 'lbs', totalsByYear: { 2024: 5, 2025: 2500 }, summary: { totalLatest: 2500 }, destinations: [dest], districts: [] },
  };

  const value = scorecardView(data, 'value');
  assert.match(buildScorecardTsv(value), /2025 Exports \(USD\)/);
  assert.match(buildScorecardTsv(value), /\$999/);

  const volume = scorecardView(data, 'volume');
  const tsv = buildScorecardTsv(volume);
  assert.match(tsv, /Top 10 U\.S\. Export Destinations by Volume \(2025\)/);
  assert.match(tsv, /2025 Exports \(lbs\)/);
  assert.match(tsv, /Canada\t2,000 lbs/);
  assert.match(tsv, /Total 2025 U\.S\. Exports:\t2,500 lbs/);
  assert.match(buildScorecardCsv(volume).split('\n')[0], /2024_LBS,2025_LBS,.*YTD_2026_LBS/);

  // No volume view: the volume measure falls back to value
  const { volume: _, ...noVolume } = data;
  assert.equal(scorecardView(noVolume, 'volume').measure, 'value');
});
