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
  assert.equal(await filterDiscoverItems(items, filters, assert.fail), items);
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
  });
  assert.deepEqual(read, ['4', '5', '6']);
  assert.deepEqual(matches.map(item => item.id), [4, 6]);
  const movies = await filterDiscoverItems(items, localDiscoverFilters(params, false), assert.fail);
  assert.deepEqual(movies.map(item => item.id), [4, 5, 6]);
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
