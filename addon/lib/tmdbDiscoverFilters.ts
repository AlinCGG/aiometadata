// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { mapWithConcurrency } from '../utils/concurrency';
import { envInt } from '../utils/envNumber';

export const TMDB_DISCOVER_PAGE_SIZE = 20;

export interface DiscoverFilters {
  requireGenres: boolean;
  requirePosters: boolean;
  country: string;
  ratings: string[];
}

export function localDiscoverFilters(params: Record<string, unknown>, tv: boolean): DiscoverFilters {
  const country = tv && typeof params._tvCountry === 'string' ? params._tvCountry.toUpperCase() : '';
  const ratings = /^[A-Z]{2}$/.test(country) && typeof params._tvRatings === 'string'
    ? params._tvRatings.split('|').map(v => v.trim()).filter(Boolean) : [];
  return {
    requireGenres: params._hideUnknownGenres === true || params._hideUnknownGenres === 'true',
    requirePosters: params._hideMissingPosters === true || params._hideMissingPosters === 'true',
    country,
    ratings,
  };
}

export function hasLocalFilters(filters: DiscoverFilters): boolean {
  return filters.requireGenres || filters.requirePosters || filters.ratings.length > 0;
}

// Limit cold detail and rating lookups, including in the first-page preview.
export function discoverScanLimit(page: number, filters: DiscoverFilters): number {
  const limit = page + envInt('TMDB_RUNTIME_FILTER_EXTRA_PAGES', 20, 0);
  return hasLocalFilters(filters) ? Math.min(limit, page * 3) : limit;
}

interface GenreFields {
  genre_ids?: unknown;
  genreIds?: unknown;
  genres?: unknown;
}

function isGenreId(value: unknown): boolean {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value);
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isGenreName(value: unknown): boolean {
  return typeof value === 'string' && !!value.trim()
    && !/^(?:unknown(?: genre)?|none|null|undefined|n\/a|0+)$/i.test(value.trim());
}

// Discover normally returns genre_ids, while title details use genres.
// A missing field or an unavailable response is not evidence of an empty list.
function genreState(item: GenreFields | null | undefined): boolean | undefined {
  const { genre_ids, genreIds, genres } = item ?? {};
  const ids = [genre_ids, genreIds].filter(Array.isArray);
  if (ids.some(list => list.some(isGenreId))) return true;
  if (Array.isArray(genres)) {
    return genres.some(g => isGenreId(g) || isGenreName(g) || isGenreId(g?.id) || isGenreName(g?.name));
  }
  return ids.length ? false : undefined;
}

export async function filterDiscoverItems<T extends GenreFields & { id: number; poster_path?: unknown }>(
  items: T[],
  filters: DiscoverFilters,
  readRatings: (id: string) => Promise<{ results?: Array<{ iso_3166_1: string; rating: string }> }>,
  readDetails: (id: number) => Promise<GenreFields | null>
): Promise<T[]> {
  if (!hasLocalFilters(filters)) return items;
  const matches = await mapWithConcurrency(items, 4, async item => {
    // Discover already includes the poster path. Drop empty rows before any
    // genre, rating or runtime lookup and reconsider them on the next read.
    if (filters.requirePosters && (typeof item.poster_path !== 'string' || !/^\/[^/\s]+$/.test(item.poster_path))) {
      return false;
    }
    if (filters.requireGenres && !genreState(item)) {
      // Only ambiguous or empty Discover rows need the cached title details.
      try {
        if (genreState(await readDetails(item.id)) === false) return false;
      } catch {
        // Keep the title on a temporary details failure. Still enforce ratings.
      }
    }
    if (!filters.ratings.length) return true;
    const data = await readRatings(String(item.id));
    return data?.results?.some(entry =>
      entry.iso_3166_1 === filters.country && filters.ratings.includes(entry.rating)
    );
  });
  return items.filter((_, index) => matches[index]);
}
