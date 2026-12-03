#!/usr/bin/env node
/**
 * Lists every 10-digit Schedule B code under the given HS prefixes, with its Census
 * description and U.S. export value for each of the last five full years and the year to date.
 * Codes change between years, so a product line may need an old and a new code.
 *
 *   node scripts/list-codes.mjs 1001 5201
 *
 * Reads CENSUS_API_KEY from the environment or ~/.config/secrets/.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const BASE = 'https://api.census.gov/data/timeseries/intltrade/exports/hs';

async function loadSecret(name) {
  if (process.env[name]) return process.env[name].trim();
  return (await fs.readFile(path.join(os.homedir(), '.config', 'secrets', name), 'utf8')).trim();
}

async function fetchRows(url) {
  const res = await fetch(url);
  if (res.status === 204) return [];
  if (!res.ok) throw new Error(`Census ${res.status} for ${url.replace(/key=[^&]+/, 'key=…')}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows.slice(1) : [];
}

async function main() {
  const prefixes = process.argv.slice(2).flatMap((a) => a.split(/[\s,]+/)).filter((p) => /^\d{2,10}$/.test(p));
  if (!prefixes.length) throw new Error('Give one or more HS prefixes, e.g. 1001 5201');
  const key = await loadSecret('CENSUS_API_KEY');

  // Latest month Census has published, found with one small query per month
  const now = new Date();
  let ytd = null;
  for (let back = 1; back <= 8 && !ytd; back++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    const time = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const rows = await fetchRows(`${BASE}?get=ALL_VAL_YR&E_COMMODITY=1001&CTY_CODE=-&time=${time}&key=${key}`);
    if (rows.length) ytd = time;
  }
  if (!ytd) throw new Error('No recent Census month found');
  const ytdYear = Number(ytd.slice(0, 4));
  const periods = [...Array.from({ length: 5 }, (_, i) => `${ytdYear - 5 + i}-12`), ytd];

  for (const prefix of prefixes) {
    const codes = new Map(); // code -> { desc, values: { period: value } }
    for (const time of periods) {
      const rows = await fetchRows(`${BASE}?get=E_COMMODITY,E_COMMODITY_LDESC,ALL_VAL_YR&COMM_LVL=HS10&E_COMMODITY=${prefix}*&CTY_CODE=-&time=${time}&key=${key}`);
      for (const [code, desc, val] of rows) {
        const entry = codes.get(code) || { desc, values: {} };
        entry.desc = desc || entry.desc;
        entry.values[time] = Number(val || 0);
        codes.set(code, entry);
      }
    }
    console.log(`\n== ${prefix}  (USD millions: ${periods.join('  ')})`);
    for (const [code, { desc, values }] of [...codes].sort()) {
      console.log(`${code}  ${periods.map((p) => (values[p] === undefined ? '—' : (values[p] / 1e6).toFixed(1)).padStart(9)).join('')}  ${desc}`);
    }
  }
}

main().catch((err) => {
  console.error('List failed:', err.message);
  process.exit(1);
});
