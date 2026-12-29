// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
export const MOVIE_SORT_OPTIONS = [
  { value: 'popularity.desc', label: 'Popularity (High to Low)' },
  { value: 'popularity.asc', label: 'Popularity (Low to High)' },
  { value: 'primary_release_date.desc', label: 'Release Date (Newest)' },
  { value: 'primary_release_date.asc', label: 'Release Date (Oldest)' },
  { value: 'title.asc', label: 'Title (A-Z)' },
  { value: 'title.desc', label: 'Title (Z-A)' },
  { value: 'original_title.asc', label: 'Original Title (A-Z)' },
  { value: 'original_title.desc', label: 'Original Title (Z-A)' },
  { value: 'vote_average.desc', label: 'User Score (Highest)' },
  { value: 'vote_average.asc', label: 'User Score (Lowest)' },
  { value: 'vote_count.desc', label: 'Vote Count (Highest)' },
  { value: 'vote_count.asc', label: 'Vote Count (Lowest)' },
  { value: 'revenue.desc', label: 'Revenue (Highest)' },
  { value: 'revenue.asc', label: 'Revenue (Lowest)' },
] as const;

export const TV_SORT_OPTIONS = [
  { value: 'popularity.desc', label: 'Popularity (High to Low)' },
  { value: 'popularity.asc', label: 'Popularity (Low to High)' },
  { value: 'first_air_date.desc', label: 'First Air Date (Newest)' },
  { value: 'first_air_date.asc', label: 'First Air Date (Oldest)' },
  { value: 'name.asc', label: 'Name (A-Z)' },
  { value: 'name.desc', label: 'Name (Z-A)' },
  { value: 'original_name.asc', label: 'Original Name (A-Z)' },
  { value: 'original_name.desc', label: 'Original Name (Z-A)' },
  { value: 'vote_average.desc', label: 'User Score (Highest)' },
  { value: 'vote_average.asc', label: 'User Score (Lowest)' },
  { value: 'vote_count.desc', label: 'Vote Count (Highest)' },
  { value: 'vote_count.asc', label: 'Vote Count (Lowest)' },
] as const;

export const TMDB_AVAILABILITY = [
  { value: 'flatrate', label: 'Subscription' },
  { value: 'free', label: 'Free' },
  { value: 'ads', label: 'With ads' },
  { value: 'rent', label: 'Rent' },
  { value: 'buy', label: 'Buy' },
] as const;

type Params = Record<string, unknown>;

// Stremio has a single catalog dropdown called "genre". Keep the labels
// and their interpretation together, including the fallback for older catalogs.
export function tmdbDropdownOptions(params: Params, movie: boolean): string[] | null {
  switch (params._dropdown) {
    case 'year': {
      const first = new Date().getUTCFullYear() + 1;
      return Array.from({ length: first - 1899 }, (_, i) => String(first - i));
    }
    case 'sort':
      return (movie ? MOVIE_SORT_OPTIONS : TV_SORT_OPTIONS).map(option => option.label);
    case 'certification': {
      if (typeof params._ratings !== 'string' || typeof params._ratingCountry !== 'string') return null;
      const ratings = params._ratings.split('|').filter(Boolean);
      return ratings.length ? ratings : null;
    }
    default:
      return null;
  }
}

// Only accept choices actually advertised by the manifest. Never modify the saved configuration.
export function withTmdbDropdown(params: Params, movie: boolean, value: string): Params {
  const options = tmdbDropdownOptions(params, movie);
  if (!options?.includes(value)) return params;
  if (params._dropdown === 'year') {
    return { ...params, [movie ? 'primary_release_year' : 'first_air_date_year']: Number(value) };
  }
  if (params._dropdown === 'sort') {
    const sort = (movie ? MOVIE_SORT_OPTIONS : TV_SORT_OPTIONS).find(option => option.label === value);
    return sort ? { ...params, sort_by: sort.value } : params;
  }
  if (!movie) return { ...params, _tvCountry: params._ratingCountry, _tvRatings: value };
  const next: Params = { ...params, certification_country: params._ratingCountry, certification: value };
  delete next['certification.gte'];
  delete next['certification.lte'];
  return next;
}
