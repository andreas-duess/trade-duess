import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shortName, commodityPath, commodityFaqs, commodityFactsHtml, commodityLinksHtml } from '../src/engine/facts.js';

const load = (id) => JSON.parse(readFileSync(new URL(`../public/data/commodities/${id}.json`, import.meta.url), 'utf8'));
const index = JSON.parse(readFileSync(new URL('../public/data/index.json', import.meta.url), 'utf8'));

test('shortName drops a trailing parenthetical', () => {
  assert.equal(shortName('Corn (Maize)'), 'Corn');
  assert.equal(shortName('Blueberries (Fresh, Frozen & Dried)'), 'Blueberries');
  assert.equal(shortName('Dog & Cat Food'), 'Dog & Cat Food');
  assert.equal(commodityPath('apples-pears'), '/apples-pears/');
});

test('every commodity gets facts, FAQs and no undefined or NaN in the text', () => {
  for (const c of index.commodities) {
    const data = load(c.id);
    const html = commodityFactsHtml(data);
    const faqs = commodityFaqs(data);
    assert.ok(faqs.length >= 2, `${c.id}: at least two FAQs`);
    for (const t of [html, ...faqs.map((f) => f.q + f.a)]) {
      assert.doesNotMatch(t, /undefined|NaN|null|\[object/, c.id);
    }
    assert.match(html, /<h2>U\.S\. .+ exports at a glance<\/h2>/, c.id);
  }
});

test('the first FAQ states the latest-year total', () => {
  const data = load('blueberries');
  assert.match(commodityFaqs(data)[0].a, /exported \$454M of blueberries in 2025/);
});

test('commodity links mark the current page instead of linking it', () => {
  const html = commodityLinksHtml(index.commodities, 'wine');
  assert.ok(!html.includes('href="/wine/"'));
  assert.ok(html.includes('href="/rice/"'));
  assert.equal((html.match(/<a href=/g) || []).length, index.commodities.length - 1);
});
