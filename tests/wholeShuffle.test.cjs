// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
// Run after npm run build:backend with node --test tests/wholeShuffle.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readWholeCatalog, readShuffleSources, shuffledPage } = require('../dist/server/utils/wholeShuffle');

const rows = (...ids) => ids.map(id => ({ id, name: id }));
const ids = items => items.map(item => item.id);
const source = (...pages) => async page => {
  const metas = pages[page - 1] || [];
  return { metas, advance: metas.length };
};

test('a numbered catalog stops at the limit and deduplicates titles before pagination', async () => {
  const pages = [rows('a', 'b'), rows('b', 'c'), rows('d', 'e')];
  const result = await readWholeCatalog(async p => ({ metas: pages[p - 1] || [] }), 4);
  assert.deepEqual(ids(result.metas), ['a', 'b', 'c', 'd']);
  const small = await readWholeCatalog(async () => ({ metas: pages[0] }), 1);
  assert.deepEqual(ids(small.metas), ['a']);
});

test('addon skips follow variable raw batch sizes and a repeated page ends the walk', async () => {
  const offsets = [];
  const read = async (page, offset) => {
    offsets.push(offset);
    assert.ok(page <= 3);
    return page === 1 ? { metas: rows('a', 'b'), advance: 5 } : { metas: rows('b', 'c'), advance: 2 };
  };
  const result = await readShuffleSources([read], 'sequential', 100);
  assert.deepEqual(offsets, [0, 5, 7]);
  assert.deepEqual(ids(result.metas), ['a', 'b', 'c']);
  assert.ok(!result.partial);
});

test('merged sources keep independent positions even when a whole batch overlaps', async () => {
  const a = source(rows('a', 'b'), rows('c'));
  const b = source(rows('a', 'b'), rows('d', 'e'));
  for (const mode of ['sequential', 'alternating', 'interleaved']) {
    const result = await readShuffleSources([a, b], mode, 20);
    assert.deepEqual(ids(result.metas).sort(), ['a', 'b', 'c', 'd', 'e']);
  }
  const c = source(rows('d', 'e'));
  const first = async mode => ids((await readShuffleSources([a, c], mode, 3)).metas);
  assert.deepEqual(await first('sequential'), ['a', 'b', 'c']);
  assert.deepEqual(await first('alternating'), ['a', 'b', 'd']);
  assert.deepEqual(await first('interleaved'), ['a', 'd', 'b']);
});

test('incomplete reads are marked so they cannot replace a complete Redis list', async () => {
  const failed = async () => { throw Error('provider unavailable'); };
  const result = await readShuffleSources([source(rows('a')), failed], 'interleaved', 20);
  assert.equal(result.partial, true);
  assert.deepEqual(ids(result.metas), ['a']);
  const numbered = await readWholeCatalog(p => p === 1 ? Promise.resolve({ metas: rows('a') }) : failed(), 20);
  assert.equal(numbered.partial, true);
});

test('the first page reuses the pool and reapplies filters, while a scroll keeps its own order', async t => {
  const cachePath = require.resolve('../dist/server/lib/getCache');
  const previous = require.cache[cachePath];
  t.after(() => {
    if (previous) require.cache[cachePath] = previous;
    else delete require.cache[cachePath];
  });
  const held = new Map();
  let calls = 0;
  let hidden = 'd';
  require.cache[cachePath] = { exports: {
    cacheWrap: async (key, load, ttl, options) => {
      assert.ok(!key.includes('private-token'));
      if (!held.has(key)) {
        const pool = await load();
        assert.equal(options.resultClassifier(pool).type, 'SUCCESS');
        assert.equal(options.resultClassifier({ ...pool, partial: true }).ttl, 0);
        assert.equal(options.resultClassifier({ metas: [] }).ttl, 0);
        held.set(key, pool);
      }
      return held.get(key);
    },
  } };
  const page = (skip, scope = 'private-token') => shuffledPage({
    scope, skip, pageSize: 2, limit: 500,
    load: async () => { calls++; return { metas: rows('a', 'b', 'c', 'd') }; },
    filter: async items => items.filter(item => item.id !== hidden),
  });
  const first = await page(0);
  const last = await page(2);
  assert.deepEqual(ids([...first, ...last]).sort(), ['a', 'b', 'c']);
  last[0].name = 'changed';
  assert.notEqual((await page(2))[0].name, 'changed');
  hidden = 'b';
  assert.deepEqual(ids([...await page(0), ...await page(2)]).sort(), ['a', 'c', 'd']);
  assert.equal(calls, 1);
  held.values().next().value.metas.push(...rows('e'));
  assert.equal((await page(2)).length, 1);
  assert.equal((await page(0)).length, 2);
  assert.equal((await page(2)).length, 2);
  await page(0, 'another-viewer');
  assert.equal(calls, 2);
});
