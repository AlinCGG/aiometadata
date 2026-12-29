// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
// Run after npm run build:backend with node --test tests/tmdbDiscoverFilters.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { localDiscoverFilters, hasLocalFilters, filterDiscoverItems } = require('../dist/server/lib/tmdbDiscoverFilters');
const { resolveDynamicTmdbDiscoverParams, parseDateToken } = require('../dist/server/lib/tmdbDiscoverDateTokens');
const { tmdbDropdownOptions, withTmdbDropdown } = require('../dist/server/lib/collectionBuilder/tmdbDiscoverOptions');

test('default catalogs preserve genre, order and all items with no TV rating lookups', async () => {
  const params = { with_original_language: 'ko|ja', with_origin_country: 'KR|JP' };
  const items = [{ id: 2 }, { id: 1, genre_ids: [] }];
  assert.equal(tmdbDropdownOptions(params, false), null);
  assert.equal(withTmdbDropdown(params, false, 'Drama'), params);
  const filters = localDiscoverFilters(params, true);
  assert.equal(hasLocalFilters(filters), false);
  assert.equal(await filterDiscoverItems(items, filters, assert.fail, assert.fail), items);
});

test('missing genres are excluded before cached TV rating lookups, with identical preview and saved semantics', async () => {
  const items = [{ id: 1 }, { id: 2, genre_ids: [] }, { id: 3, genre_ids: [0] },
    { id: 4, genre_ids: [18] }, { id: 5, genre_ids: [16] }, { id: 6, genre_ids: [18] }];
  const params = { _hideUnknownGenres: true, _tvCountry: 'US', _tvRatings: 'TV-14|TV-MA' };
  const filters = localDiscoverFilters(params, true);
  assert.deepEqual(filters, localDiscoverFilters(Object.fromEntries(new URLSearchParams(params)), true));
  const read = [];
  const matches = await filterDiscoverItems(items, filters, async id => {
    read.push(id);
    return { results: [{ iso_3166_1: id === '5' ? 'CA' : 'US', rating: id === '4' ? 'TV-MA' : 'TV-14' }] };
  }, async () => ({ genres: [] }));
  assert.deepEqual(read, ['4', '5', '6']);
  assert.deepEqual(matches.map(item => item.id), [4, 6]);
  const movies = await filterDiscoverItems(items, localDiscoverFilters(params, false), assert.fail, async () => ({ genres: [] }));
  assert.deepEqual(movies.map(item => item.id), [4, 5, 6]);
});

test('usable genre IDs, objects and names do not require title lookups', async () => {
  const items = [
    { id: 1, genre_ids: ['18'] }, { id: 2, genreIds: [16] }, { id: 3, genres: ['Drama'] },
    { id: 4, genre_ids: [], genres: [{ id: 35 }] }, { id: 5, genres: [{ name: 'Comedy' }] },
  ];
  const filters = localDiscoverFilters({ _hideUnknownGenres: 'true' }, true);
  let lookups = 0;
  const matches = await filterDiscoverItems(items, filters, assert.fail, async () => { lookups++; });
  assert.equal(lookups, 0);
  assert.deepEqual(matches, items);
});

test('missing Discover genres use details and only confirmed genreless titles are hidden', async () => {
  const items = [{ id: 1 }, { id: 2, genre_ids: [] }, { id: 3, genre_ids: [null, 0] },
    { id: 4, genre_ids: [18] }, { id: 5 }, { id: 6 }, { id: 7 }, { id: 8 }];
  const filters = localDiscoverFilters({ _hideUnknownGenres: true }, true);
  const calls = [];
  const matches = await filterDiscoverItems(items, filters, assert.fail, async id => {
    calls.push(id);
    if (id === 1) return { genres: [{ id: 18, name: 'Drama' }] };
    if (id === 2) return { genres: ['Comedy'] };
    if (id === 3) return { genres: [] };
    if (id === 5) throw new Error('Temporary error');
    if (id === 6) return null;
    if (id === 7) return { genres: ['  ', 'Unknown', { id: 0 }, null] };
    return {};
  });
  assert.deepEqual(calls, [1, 2, 3, 5, 6, 7, 8]);
  assert.deepEqual(matches.map(item => item.id), [1, 2, 4, 5, 6, 8]);
});

test('a genre lookup failure still enforces the selected TV ratings', async () => {
  const filters = localDiscoverFilters({ _hideUnknownGenres: true, _tvCountry: 'US', _tvRatings: 'TV-G' }, true);
  const matches = await filterDiscoverItems([{ id: 1 }], filters,
    async () => ({ results: [{ iso_3166_1: 'US', rating: 'TV-MA' }] }),
    async () => { throw new Error('Timeout'); });
  assert.deepEqual(matches, []);
});

test('poster filtering works for movie and TV previews and saved catalogs without extra lookups', async () => {
  const items = [{ id: 1 }, { id: 2, poster_path: null }, { id: 3, poster_path: '  ' },
    { id: 4, poster_path: '/poster.jpg' }, { id: 5, backdrop_path: '/wide.jpg' },
    { id: 6, poster_path: '/art.png' }, { id: 7, poster_path: 'null' }];
  for (const tv of [false, true]) {
    const filters = localDiscoverFilters({ _hideMissingPosters: true }, tv);
    assert.deepEqual(filters, localDiscoverFilters({ _hideMissingPosters: 'true' }, tv));
    assert.equal(hasLocalFilters(filters), true);
    const matches = await filterDiscoverItems(items, filters, assert.fail, assert.fail);
    assert.deepEqual(matches.map(item => item.id), [4, 6]);
    const disabled = localDiscoverFilters({ _hideMissingPosters: 'false' }, tv);
    assert.equal(await filterDiscoverItems(items, disabled, assert.fail, assert.fail), items);
  }
});

test('each refresh can restore a title when its missing poster or genre becomes available', async () => {
  const filters = localDiscoverFilters({ _hideMissingPosters: true, _hideUnknownGenres: true,
    _tvCountry: 'US', _tvRatings: 'TV-G' }, true);
  const details = [];
  const ratings = [];
  const read = async rows => (await filterDiscoverItems(rows, filters, async id => {
    ratings.push(id);
    return { results: [{ iso_3166_1: 'US', rating: 'TV-G' }] };
  }, async id => { details.push(id); return { genres: [] }; })).map(item => item.id);
  const noPoster = { id: 1, poster_path: null, genre_ids: [18] };
  const noGenre = { id: 2, poster_path: '/two.jpg', genre_ids: [] };
  assert.deepEqual(await read([noPoster, noGenre, { id: 3 }]), []);
  assert.deepEqual(details, [2]);
  assert.deepEqual(ratings, []);
  const withPoster = { ...noPoster, poster_path: '/one.jpg' };
  const withGenre = { ...noGenre, genre_ids: [16] };
  assert.deepEqual(await read([withPoster, withGenre]), [1, 2]);
  assert.deepEqual(details, [2]);
  assert.deepEqual(ratings, ['1', '2']);
});

test('a background refresh requires fresh Discover pages even inside a cached shuffle', async () => {
  const { runWithSourceRefetch, sourcePageFreshSince } = require('../dist/server/lib/cacheSourceRefetch');
  assert.equal(sourcePageFreshSince(), undefined);
  const start = Date.now();
  await runWithSourceRefetch(async () => {
    const since = sourcePageFreshSince();
    assert.ok(since >= start);
    await runWithSourceRefetch(async () => {
      await Promise.resolve();
      assert.equal(sourcePageFreshSince(), since);
    }, 86400);
  });
  assert.equal(sourcePageFreshSince(), undefined);
  runWithSourceRefetch(() => assert.ok(sourcePageFreshSince() <= Date.now() - 86400000), 86400);
});

test('Stremio year, order and certification choices only override their own filter for this request', () => {
  const params = Object.freeze({ _dropdown: 'year', with_original_language: 'ko|ja', with_origin_country: 'KR|JP' });
  assert.equal(withTmdbDropdown(params, true, '2022').primary_release_year, 2022);
  assert.equal(withTmdbDropdown(params, false, '2023').first_air_date_year, 2023);
  assert.equal(withTmdbDropdown(params, false, 'not a year'), params);
  const sort = { ...params, _dropdown: 'sort' };
  const sorted = withTmdbDropdown(sort, false, 'First Air Date (Newest)');
  assert.deepEqual(sorted, { ...sort, sort_by: 'first_air_date.desc' });
  assert.equal(withTmdbDropdown(sort, true, 'First Air Date (Newest)'), sort);
  const ratings = { ...params, _dropdown: 'certification', _ratingCountry: 'US', _ratings: 'PG|R', 'certification.lte': 'PG' };
  const chosen = withTmdbDropdown(ratings, true, 'R');
  assert.equal(chosen.certification, 'R');
  assert.equal(chosen.certification_country, 'US');
  assert.equal(chosen['certification.lte'], undefined);
  assert.equal(ratings['certification.lte'], 'PG');
  const tv = withTmdbDropdown({ ...ratings, _ratings: 'TV-G|TV-MA' }, false, 'TV-G');
  assert.deepEqual(localDiscoverFilters(tv, true).ratings, ['TV-G']);
});

test('calendar windows follow local midnight, leap years and month ends', () => {
  const resolve = (preset, iso, timezone = 'UTC') => resolveDynamicTmdbDiscoverParams({
    'air_date.gte': `__tmdb_date__:${preset}:from`, 'air_date.lte': `__tmdb_date__:${preset}:to`,
  }, { now: new Date(iso), timezone });
  assert.deepEqual(resolve('last_3_years', '2024-02-28T23:15:00Z', 'Europe/Bucharest'),
    { 'air_date.gte': '2021-02-28', 'air_date.lte': '2024-02-29' });
  assert.deepEqual(resolve('last_6_months', '2024-08-31T12:00:00Z'),
    { 'air_date.gte': '2024-02-29', 'air_date.lte': '2024-08-31' });
  assert.deepEqual(resolve('next_3_months', '2025-01-31T12:00:00Z'),
    { 'air_date.gte': '2025-01-31', 'air_date.lte': '2025-04-30' });
  assert.equal(parseDateToken('__tmdb_date__:last_0_years:from'), null);
  assert.equal(parseDateToken('__tmdb_date__:last_101_years:from'), null);
  assert.ok(parseDateToken('__tmdb_date__:last_100_years:from'));
});
