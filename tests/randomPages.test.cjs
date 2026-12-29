// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
// Run after npm run build:backend with node --test tests/randomPages.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomPage } = require('../dist/server/utils/randomPages');

const rows = (...ids) => ids.map(id => ({ id, name: id }));
const ids = items => items.map(item => item.id).sort();

function fixture(t, scope, readers, options = {}) {
  const cachePath = require.resolve('../dist/server/lib/getCache');
  const previous = require.cache[cachePath];
  const held = new Map();
  require.cache[cachePath] = { exports: {
    cacheWrap: async (key, load, ttl, { resultClassifier }) => {
      assert.ok(!key.includes(scope));
      if (held.has(key)) return held.get(key);
      const page = await load();
      if (resultClassifier(page).type === 'SUCCESS') held.set(key, page);
      return page;
    },
  } };
  t.after(() => {
    if (previous) require.cache[cachePath] = previous;
    else delete require.cache[cachePath];
  });
  return (skip, viewer = scope) => randomPage({
    scope: viewer, skip, pageSize: 2, limit: 1000, readers, filter: async items => items, ...options,
  });
}

test('a 1,000-title row reads only the first and selected pages and reuses both', async t => {
  let draw = 0.99;
  t.mock.method(Math, 'random', () => draw);
  const calls = [];
  const page = fixture(t, 'one-thousand', [async (number, offset) => {
    calls.push([number, offset]);
    const metas = Array.from({ length: 20 }, (_, i) => ({ id: 'tt' + (offset + i) }));
    return { metas, listed: 1000, advance: metas.length };
  }], { pageSize: 20 });
  const first = await page(0);
  assert.deepEqual(calls, [[1, 0], [50, 980]]);
  assert.ok(first.some(m => m.id === 'tt999'));
  first[0].name = 'changed';
  assert.ok((await page(0)).every(m => !m.name));
  assert.equal(calls.length, 2);
  draw = 0.49;
  await page(0);
  assert.deepEqual(calls.at(-1), [25, 480]);
  assert.equal(calls.length, 3);
  await page(0, 'another-viewer');
  assert.equal(calls.length, 5);
});

test('draws without replacement, deduplicates overlaps and serializes repeated offsets', async t => {
  t.mock.method(Math, 'random', () => 0.99);
  const calls = [];
  const pages = [rows('a', 'b'), rows('b', 'c'), rows('d', 'e')];
  const page = fixture(t, 'overlap', [async n => {
    calls.push(n);
    return { metas: pages[n - 1], listed: 6, advance: 2 };
  }]);
  const first = await page(0);
  const [next, retry] = await Promise.all([page(2), page(2)]);
  assert.deepEqual(next, retry);
  assert.deepEqual(ids([...first, ...next, ...await page(4)]), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(calls, [1, 3, 2]);
  assert.deepEqual(await page(5), []);
});

test('a short addon without totals falls back without scanning and follows the raw batch size', async t => {
  t.mock.method(Math, 'random', () => 0.99);
  const offsets = [];
  const page = fixture(t, 'short-addon', [async (_, offset) => {
    offsets.push(offset);
    if (!offset) return { metas: rows('a', 'b'), advance: 5 };
    if (offset === 5) return { metas: rows('c', 'd'), advance: 2 };
    return { metas: [], advance: 0 };
  }]);
  assert.deepEqual(ids(await page(0)), ['a', 'b']);
  assert.deepEqual(offsets, [0, 990]);
  assert.deepEqual(ids(await page(2)), ['c', 'd']);
  assert.equal(offsets[2], 5);
});

test('addons ignoring skip cannot generate an unbounded page walk', async t => {
  t.mock.method(Math, 'random', () => 0.5);
  let calls = 0;
  const page = fixture(t, 'fixed-response', [async () => {
    calls++;
    return { metas: rows('a', 'b'), advance: 2 };
  }]);
  assert.deepEqual(ids(await page(0)), ['a', 'b']);
  assert.deepEqual(await page(2), []);
  assert.equal(calls, 2);
});

test('a merge starts with one source, rotates on scroll and respects filters', async t => {
  t.mock.method(Math, 'random', () => 0.99);
  const calls = [];
  const page = fixture(t, 'merge', ['a', 'b'].map(id => async () => {
    calls.push(id);
    return { metas: rows(id, id + '2'), advance: 2, listed: 2 };
  }), { filter: async metas => metas.filter(m => m.id !== 'b2') });
  assert.deepEqual(ids(await page(0)), ['a', 'a2']);
  assert.deepEqual(calls, ['a']);
  assert.deepEqual(ids(await page(2)), ['b']);
  assert.deepEqual(calls, ['a', 'b']);
});

test('the configured limit also applies to the partial final page', async t => {
  t.mock.method(Math, 'random', () => 0.99);
  const page = fixture(t, 'tail', [async n => ({
    metas: n === 1 ? rows('a', 'b') : rows('c', 'd'), listed: 1000, advance: 2,
  })], { limit: 3 });
  assert.deepEqual(ids(await page(0)), ['c']);
  assert.deepEqual(ids(await page(1)), ['a', 'b']);
  assert.deepEqual(await page(3), []);
});
