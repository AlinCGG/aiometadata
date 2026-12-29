// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { createHash } from 'node:crypto';
import { withEpoch } from '../lib/cacheEpoch';
import { runWithSourceRefetch } from '../lib/cacheSourceRefetch';
import { envInt } from './envNumber';
import { mergedDedupKey, roundRobinInterleave, shuffleMetas } from './mergedCatalog';

const KEEP_MS = 6 * 60 * 60 * 1000;
const KEEP_ORDERS = 200;
const PAGES_AT_ONCE = 4;
const orders = new Map<string, { at: number; items: Promise<any[]> }>();

export interface Pool {
  metas: any[];
  partial?: boolean;
  listed?: number | { Movie: number; Series: number };
}

/** An external addon advances by its raw response length, even when fewer titles survive parsing. */
export type SourcePage = Pool & { advance: number; width?: number };
export type SourceReader = (page: number, offset: number) => Promise<SourcePage>;

function collector(limit: number) {
  const metas: any[] = [];
  const seen = new Set<string>();
  const ids = new Set<string>();
  function add(batch: any[]) {
    const before = metas.length;
    for (const meta of batch) {
      if (metas.length >= limit) break;
      if (!meta) continue;
      const key = mergedDedupKey(meta);
      if ((key && seen.has(key)) || (meta.id && ids.has(meta.id))) continue;
      if (meta.id) ids.add(meta.id);
      if (key) seen.add(key);
      metas.push(meta);
    }
    return metas.length > before;
  }
  return { metas, add };
}

/** Numbered pages are independent. Bound parallel reads and stop on an empty or repeated page. */
export async function readWholeCatalog(read: (page: number) => Promise<Pool>, limit: number): Promise<Pool> {
  const { metas, add } = collector(limit);
  let page = 1;
  let width = 1;
  while (metas.length < limit) {
    const batch = await Promise.allSettled(Array.from({ length: width }, (_, i) => read(page + i)));
    for (const result of batch) {
      if (result.status === 'rejected') {
        if (!metas.length) throw result.reason;
        return { metas, partial: true };
      }
      const { metas: items, partial } = result.value;
      const grew = add(items);
      if (partial) return { metas, partial: true };
      if (!grew || metas.length >= limit) return { metas };
      // Avoid reading four more pages to fill the last few slots.
      width = Math.min(PAGES_AT_ONCE, Math.ceil((limit - metas.length) / items.length));
      page++;
    }
  }
  return { metas };
}

/** The walk owns its offsets. It must never reset a normal reader's Redis cursor. */
export async function readShuffleSources(readers: SourceReader[], mode: string, limit: number): Promise<Pool> {
  const { metas, add } = collector(limit);
  const sources = readers.map(read => ({ read, page: 1, offset: 0, done: false, seen: new Set<string>() }));
  let partial = false;
  async function next(source: typeof sources[number]): Promise<any[]> {
    try {
      const result = await source.read(source.page++, source.offset);
      source.offset += result.advance;
      if (result.partial) partial = true;
      // Track progress separately for each source. A page may be entirely duplicated
      // by another source and still be followed by titles unique to this one.
      const fresh = result.metas.filter(meta => {
        const key = mergedDedupKey(meta);
        if (!key) return !!meta;
        if (source.seen.has(key)) return false;
        source.seen.add(key);
        return true;
      });
      source.done = !result.advance || !!result.partial || !fresh.length;
      return fresh;
    } catch {
      // A cold request can still use healthy sources. Redis must keep any previous complete snapshot.
      partial = true;
      source.done = true;
      return [];
    }
  }

  while (metas.length < limit) {
    const active = sources.filter(s => !s.done);
    if (!active.length) break;
    if (mode === 'sequential') {
      add(await next(active[0]));
    } else if (mode === 'alternating') {
      for (const source of active) {
        add(await next(source));
        if (metas.length >= limit) break;
      }
    } else {
      add(roundRobinInterleave(await Promise.all(active.map(next))));
    }
  }
  return partial ? { metas, partial } : { metas };
}

interface ShuffleRequest {
  scope: string;
  skip: number;
  pageSize: number;
  limit: number;
  load: () => Promise<Pool>;
  filter: (items: any[]) => Promise<any[]>;
}

export async function cachedShuffle<T extends Pool>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const { cacheWrap } = require('../lib/getCache');
  const refreshAfter = envInt('CATALOG_SHUFFLE_REFRESH_AFTER', 3600, 0);
  // A new draw may reuse recent filtered source pages. An actual refresh
  // already has its own, stricter boundary from the refresh-ahead worker.
  return cacheWrap(key, () => runWithSourceRefetch(load, ttl), ttl, {
    maxRetries: 0,
    refreshAhead: refreshAfter > 0,
    refreshAfterSeconds: refreshAfter,
    // Never replace a complete list with a failed or incomplete refresh.
    resultClassifier: (value: Pool) => value?.partial || !value?.metas?.length
      ? { type: 'SKIP_CACHE', ttl: 0 }
      : { type: 'SUCCESS', ttl: null },
  });
}

export async function shuffledPage({ scope, skip, pageSize, limit, load, filter }: ShuffleRequest): Promise<any[]> {
  const ttl = envInt('CATALOG_SHUFFLE_TTL', 21600, 0);
  // Source URLs and account credentials must never be exposed in Redis key names or logs.
  const hash = createHash('sha256').update(scope).digest('hex');
  const key = `catalog:shuffle:v1:${limit}:${ttl}:${hash}`;
  const orderKey = withEpoch(key);

  async function deal(): Promise<any[]> {
    const pool = await cachedShuffle(key, ttl, load);
    // Watched status may have changed since the pool was built. Keep the cached titles unfiltered.
    return shuffleMetas(await filter(pool.metas.map(meta => ({ ...meta }))));
  }

  const now = Date.now();
  let order = orders.get(orderKey);
  if (!order || skip <= 0 || now - order.at > KEEP_MS) {
    order = { at: now, items: deal() };
    orders.delete(orderKey);
    orders.set(orderKey, order);
    while (orders.size > KEEP_ORDERS) orders.delete(orders.keys().next().value as string);
  }
  try {
    const items = await order.items;
    if (!items.length && orders.get(orderKey) === order) orders.delete(orderKey);
    // Artwork and trailer projections mutate the returned objects.
    const start = Math.max(0, skip);
    return items.slice(start, start + pageSize).map(meta => ({ ...meta }));
  } catch (error) {
    if (orders.get(orderKey) === order) orders.delete(orderKey);
    throw error;
  }
}
