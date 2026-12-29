// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { createHash } from 'node:crypto';
import { LRUCache } from 'lru-cache';
import { withEpoch } from '../lib/cacheEpoch';
import { envInt } from './envNumber';
import { filterMetasByGenre, mergedDedupKey, shuffleMetas } from './mergedCatalog';
import { cachedShuffle, type SourcePage, type SourceReader } from './wholeShuffle';

interface Request {
  scope: string;
  skip: number;
  pageSize: number;
  limit: number;
  readers: SourceReader[];
  genre?: string;
  filter: (items: any[]) => Promise<any[]>;
}

interface Source {
  index: number;
  first?: SourcePage;
  width: number;
  last: number;
  used: Set<number>;
  fallback: boolean;
}

interface Scroll {
  start: number;
  items: any[];
  seen: Set<string>;
  sources: Source[];
  pending: Promise<void>;
}

// Only a scroll's position and already drawn titles live here. Each source page has
// its own Redis lifetime and can be reused by subsequent draws and other workers.
const scrolls = new LRUCache<string, Scroll>({ max: 200, ttl: 6 * 3600_000 });
const bounds = new LRUCache<string, number>({ max: 2000, ttl: 15 * 60_000 });
const MAX_DRAWS = 5;

function startScroll(count: number, start: number): Scroll {
  const sources = Array.from({ length: count }, (_, index) =>
    ({ index, width: 0, last: 1, used: new Set<number>(), fallback: false }));
  return { start, sources: shuffleMetas(sources), items: [], seen: new Set(), pending: Promise.resolve() };
}

function pick(source: Source): number {
  const { last, used } = source;
  if (last < 1) return 0;
  let page = source.fallback ? 1 : 1 + Math.floor(Math.random() * last);
  source.fallback = false;
  const start = page;
  while (used.has(page)) {
    page = page === last ? 1 : page + 1;
    if (page === start) return 0;
  }
  return page;
}

async function draw(source: Source, key: string, ttl: number, request: Request): Promise<any[]> {
  const { limit, readers } = request;
  const read = readers[source.index];
  const load = (page: number, offset: number) => cachedShuffle(
    `${key}:${page}:${offset}`, ttl, () => read(page, offset)
  );
  if (!source.first) {
    const first = await load(1, 0);
    if (!first.advance && !first.metas.length) {
      source.last = 0;
      return [];
    }
    source.first = first;
    source.width = Math.max(1, first.width || first.advance || first.metas.length);
    const total = typeof first.listed === 'object' && first.listed
      ? first.listed.Movie + first.listed.Series : first.listed;
    source.last = Math.ceil(Math.min(limit, Number(total) || limit) / source.width);
    if (!total) source.last = Math.min(source.last, bounds.get(withEpoch(key)) ?? source.last);
  }

  let page = pick(source);
  if (!page) {
    source.last = 0;
    return [];
  }
  let batch = source.first;
  if (page !== 1) {
    const offset = (page - 1) * source.width;
    let result: SourcePage | undefined;
    try {
      result = await load(page, offset);
    } catch {
      // A transient failure says nothing about the length of the list.
    }
    if (result?.metas.length && !source.first.listed &&
        result.metas.length === source.first.metas.length &&
        result.metas.every((item, i) => item?.id && item.id === source.first!.metas[i]?.id)) {
      // Some addons ignore skip and replay the first batch for any offset.
      source.last = 1;
      if (ttl > 0) bounds.set(withEpoch(key), 1, { ttl: Math.min(ttl, 900) * 1000 });
      if (source.used.has(1)) return [];
      page = 1;
    } else if (!result?.metas.length) {
      if (result && !result.partial && !result.advance && !source.first.listed) {
        // Most Stremio addons omit the count. Remember misses briefly, so a short
        // list learns a smaller range without a scan and can still grow later.
        source.last = page - 1;
        if (ttl > 0) bounds.set(withEpoch(key), source.last, { ttl: Math.min(ttl, 900) * 1000 });
      } else {
        source.used.add(page);
      }
      source.fallback = true;
      if (source.used.has(1)) return [];
      page = 1;
    } else {
      batch = result;
    }
  }
  source.used.add(page);
  if (source.last === 1 && source.used.has(1)) source.last = 0;
  const remaining = limit - (page - 1) * source.width;
  let items = batch.metas.slice(0, remaining).map(meta => ({ ...meta }));
  if (request.genre && request.genre !== 'None') items = filterMetasByGenre(items, request.genre);
  return shuffleMetas(await request.filter(items));
}

async function extend(state: Scroll, key: string, ttl: number, request: Request) {
  const start = request.skip - state.start;
  // Keep the first draw cheap. As the user scrolls, combine any remaining titles
  // with the next draw to fill a page even when source and client sizes differ.
  const goal = start + (request.skip ? request.pageSize : 1);
  // A filtered or overlapping page may contribute nothing. Never turn a large
  // skip, strict filter, or non-paginating addon into a full catalog scan.
  for (let tries = 0; tries < MAX_DRAWS && state.sources.length && state.items.length < goal; tries++) {
    const source = state.sources.shift()!;
    let items: any[];
    try {
      items = await draw(source, `${key}:${source.index}`, ttl, request);
    } catch (error) {
      // Other sources of a merge may still be healthy.
      if (request.readers.length === 1) throw error;
      continue;
    }
    if (source.last) state.sources.push(source);
    for (const meta of items) {
      const canonical = mergedDedupKey(meta);
      if ((canonical && state.seen.has(canonical)) || (meta.id && state.seen.has(meta.id))) continue;
      if (canonical) state.seen.add(canonical);
      if (meta.id) state.seen.add(meta.id);
      state.items.push(meta);
      if (state.items.length >= request.limit) {
        state.sources.length = 0;
        break;
      }
    }
  }
}

export async function randomPage(request: Request): Promise<any[]> {
  const { scope, pageSize, limit, skip } = request;
  const ttl = envInt('CATALOG_SHUFFLE_TTL', 21600, 0);
  const hash = createHash('sha256').update(scope).digest('hex');
  const key = `catalog:shuffle:page:v1:${limit}:${pageSize}:${ttl}:${hash}`;
  const orderKey = withEpoch(key);
  if (skip >= limit) return [];
  let state = scrolls.get(orderKey);
  if (!state || !skip || skip < state.start || skip > state.start + state.items.length + pageSize) {
    state = startScroll(request.readers.length, skip);
    scrolls.set(orderKey, state);
  }
  // Serialize consecutive reads, including retries for the same offset.
  const current = state;
  const job = state.pending.then(() => extend(current, key, ttl, request));
  state.pending = job.catch(() => {});
  await job;
  const start = skip - state.start;
  return state.items.slice(start, start + Math.min(pageSize, limit - skip)).map(meta => ({ ...meta }));
}
