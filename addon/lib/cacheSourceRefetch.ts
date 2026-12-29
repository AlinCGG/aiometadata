// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Refresh-ahead rebuilds a catalog page by re-running the same build the request
 * path runs, so a source list that is still cached is read back rather than
 * fetched, and the rebuilt page is written with a full TTL over data that never
 * left the cache. This marks the rebuild so the source fetch goes upstream.
 *
 * Only caches that opt in with `sourceList: true` honour it. Per-title lookups
 * (TMDB, fanart, IMDb) must not: a rebuild touches every item on the page, and
 * bypassing those would turn one refresh into hundreds of upstream calls.
 */

const store = new AsyncLocalStorage<{ since: number }>();

function runWithSourceRefetch<T>(fn: () => T, maxPageAgeSeconds = 0): T {
  // A background refresh can wrap a shuffle rebuild. Keep the outer refresh
  // boundary so all its pages see the same newly fetched Discover results.
  if (store.getStore()) return fn();
  return store.run({ since: Date.now() - maxPageAgeSeconds * 1000 }, fn);
}

function sourceRefetchRequested(): boolean {
  return !!store.getStore();
}

// Filtered Discover pages overlap. Reuse an upstream page fetched during this
// rebuild even when a later output page scans the same prefix again.
function sourcePageFreshSince(): number | undefined {
  return store.getStore()?.since;
}

export { runWithSourceRefetch, sourceRefetchRequested, sourcePageFreshSince };
module.exports = { runWithSourceRefetch, sourceRefetchRequested, sourcePageFreshSince };
