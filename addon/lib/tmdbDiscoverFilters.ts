// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { mapWithConcurrency } from '../utils/concurrency';

export interface DiscoverFilters {
  requireGenres: boolean;
  country: string;
  ratings: string[];
}

export function localDiscoverFilters(params: Record<string, unknown>, tv: boolean): DiscoverFilters {
  const country = tv && typeof params._tvCountry === 'string' ? params._tvCountry.toUpperCase() : '';
  const ratings = /^[A-Z]{2}$/.test(country) && typeof params._tvRatings === 'string'
    ? params._tvRatings.split('|').map(v => v.trim()).filter(Boolean) : [];
  return {
    requireGenres: params._hideUnknownGenres === true || params._hideUnknownGenres === 'true',
    country,
    ratings,
  };
}

export function hasLocalFilters(filters: DiscoverFilters): boolean {
  return filters.requireGenres || filters.ratings.length > 0;
}

// Discover TV doesn't expose a certification filter. Check the cached country
// ratings only for explicit selections, after cheaper filters have run.
export async function filterDiscoverItems<T extends { id: number; genre_ids?: number[] }>(
  items: T[],
  filters: DiscoverFilters,
  readRatings: (id: string) => Promise<{ results?: Array<{ iso_3166_1: string; rating: string }> }>
): Promise<T[]> {
  const candidates = filters.requireGenres
    ? items.filter(item => Array.isArray(item.genre_ids) && item.genre_ids.some(id => Number.isInteger(id) && id > 0))
    : items;
  if (!filters.ratings.length) return candidates;
  const matches = await mapWithConcurrency(candidates, 4, async item => {
    const data = await readRatings(String(item.id));
    return data?.results?.some(entry =>
      entry.iso_3166_1 === filters.country && filters.ratings.includes(entry.rating)
    );
  });
  return candidates.filter((_, index) => matches[index]);
}
