// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { MOVIE_SORT_OPTIONS, TV_SORT_OPTIONS, TMDB_AVAILABILITY } from '@shared/tmdbDiscoverOptions';
import { languageOptions } from '@/data/languages';
import { timezoneOptionsWith } from '@/data/timezones';
import React, { useEffect, useMemo, useState } from 'react';
import { useConfig, CatalogConfig } from '@/contexts/ConfigContext';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogFooter, AlertDialogTitle, AlertDialogDescription, AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FilterMultiSelect, ItemFilter, ItemFilterPair } from './FilterMultiSelect';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { AlertCircle, AlertTriangle, CircleHelp, Loader2, Wand2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiCache } from '@/utils/apiCache';
import { CacheTTLField } from '@/components/CacheTTLField';
import { Callout } from '@/components/settings/Callout';
import { resolveCatalogTTL } from '@/lib/catalogTTL';

interface DiscoverBuilderDialogProps {
  isOpen: boolean;
  onClose: () => void;
  editingCatalog?: CatalogConfig | null;
  customizeTemplate?: {
    source: string;
    catalogType: 'movie' | 'series' | 'anime';
    name: string;
    formState: Record<string, any>;
  } | null;
}

type CatalogMediaType = 'movie' | 'series';
type TmdbMediaType = 'movie' | 'tv';
type DiscoverSource = 'tmdb' | 'tvdb' | 'anilist' | 'simkl' | 'mal' | 'mdblist';
type SimklDiscoverMediaType = 'movies' | 'shows' | 'anime';
type SearchEntity = 'person' | 'company' | 'keyword' | 'network';
type JoinMode = 'or' | 'and';
/** A rolling window of whole days, up to today or from today. */
type RollingDaysKey = `last_${number}_days` | `next_${number}_days`;
type RollingYearsKey = `last_${number}_years`;
type DatePresetKey =
  | RollingDaysKey
  | RollingYearsKey
  | 'last_6_months'
  | 'next_3_months'
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'last_5_years'
  | 'last_10_years'
  | 'era_2020s'
  | 'era_2010s'
  | 'era_2000s'
  | 'era_1990s'
  | 'era_1980s'
  | 'clear'
  | 'custom';
type RelativeDatePresetKey =
  | RollingDaysKey
  | RollingYearsKey
  | 'last_6_months'
  | 'next_3_months'
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'last_5_years'
  | 'last_10_years';

interface TmdbGenre {
  id: number;
  name: string;
}

interface TmdbLanguage {
  iso_639_1: string;
  english_name?: string;
  name?: string;
}

interface TmdbCountry {
  iso_3166_1: string;
  english_name?: string;
  native_name?: string;
}

interface TmdbCertification {
  id?: number;
  certification: string;
  meaning?: string;
  order?: number;
}

interface TmdbWatchRegion {
  iso_3166_1: string;
  english_name?: string;
  native_name?: string;
}

interface TmdbProvider {
  provider_id: number;
  provider_name: string;
  display_priority?: number;
}

interface TmdbDiscoverReferenceResponse {
  source?: DiscoverSource;
  mediaType: TmdbMediaType;
  language: string;
  genres: TmdbGenre[];
  languages: TmdbLanguage[];
  countries: TmdbCountry[];
  watchRegions: TmdbWatchRegion[];
  certifications: Record<string, TmdbCertification[]>;
  statuses?: Array<{ id: number; name: string }>;
  defaultLanguage?: string;
  defaultCountry?: string;
}

interface TmdbEntityResult {
  id: number;
  name?: string;
  title?: string;
}

interface TmdbEntitySearchResponse {
  entity: SearchEntity;
  results: TmdbEntityResult[];
}

interface SelectionItem {
  id: number;
  label: string;
}

const TMDB_TV_STATUS_OPTIONS = [
  { value: '0', label: 'Returning Series' },
  { value: '1', label: 'Planned' },
  { value: '2', label: 'In Production' },
  { value: '3', label: 'Ended' },
  { value: '4', label: 'Cancelled' },
  { value: '5', label: 'Pilot' },
] as const;

const TMDB_TV_TYPE_OPTIONS = [
  { value: '0', label: 'Documentary' },
  { value: '1', label: 'News' },
  { value: '2', label: 'Miniseries' },
  { value: '3', label: 'Reality' },
  { value: '4', label: 'Scripted' },
  { value: '5', label: 'Talk Show' },
  { value: '6', label: 'Video' },
] as const;

const TMDB_MOVIE_RELEASE_TYPE_OPTIONS = [
  { value: '1', label: 'Premiere' },
  { value: '2', label: 'Theatrical (limited)' },
  { value: '3', label: 'Theatrical' },
  { value: '4', label: 'Digital' },
  { value: '5', label: 'Physical' },
  { value: '6', label: 'TV' },
] as const;

const TVDB_MOVIE_SORT_OPTIONS = [
  { value: 'score', label: 'Score' },
  { value: 'firstAired', label: 'First Aired' },
  { value: 'name', label: 'Name' },
] as const;

const TVDB_SERIES_SORT_OPTIONS = [
  { value: 'score', label: 'Score' },
  { value: 'firstAired', label: 'First Aired' },
  { value: 'lastAired', label: 'Last Aired' },
  { value: 'name', label: 'Name' },
] as const;

const TVDB_SORT_DIRECTION_OPTIONS = [
  { value: 'desc', label: 'Descending' },
  { value: 'asc', label: 'Ascending' },
] as const;

const JOIN_MODE_OPTIONS = [
  { value: 'or' as JoinMode, label: 'OR (Any Match)' },
  { value: 'and' as JoinMode, label: 'AND (All Match)' },
];

const DATE_PRESET_OPTIONS: Array<{ value: Exclude<DatePresetKey, 'custom'>; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'next_7_days', label: 'Next 7 Days' },
  { value: 'next_30_days', label: 'Next 30 Days' },
  { value: 'next_3_months', label: 'Next 3 Months' },
  { value: 'last_6_months', label: 'Last 6 Months' },
  { value: 'last_1_days', label: 'Last 1 Day' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_14_days', label: 'Last 14 Days' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last 30 Days' },
  { value: 'last_90_days', label: 'Last 90 Days' },
  { value: 'last_180_days', label: 'Last 180 Days' },
  { value: 'this_year', label: 'This Year' },
  { value: 'last_year', label: 'Last 12 Months' },
  { value: 'last_5_years', label: 'Last 5 Years' },
  { value: 'last_10_years', label: 'Last 10 Years' },
  { value: 'era_2020s', label: '2020s' },
  { value: 'era_2010s', label: '2010s' },
  { value: 'era_2000s', label: '2000s' },
  { value: 'era_1990s', label: '1990s' },
  { value: 'era_1980s', label: '1980s' },
  { value: 'clear', label: 'Clear' },
];

const RELATIVE_DATE_PRESET_KEYS: RelativeDatePresetKey[] = [
  'today',
  'this_week',
  'this_month',
  'last_month',
  'last_6_months',
  'next_3_months',
  'this_year',
  'last_year',
  'last_5_years',
  'last_10_years',
];
const TMDB_DYNAMIC_DATE_TOKEN_PREFIX = '__tmdb_date__';

const ANILIST_SORT_OPTIONS = [
  { value: 'TRENDING_DESC', label: 'Trending' },
  { value: 'POPULARITY_DESC', label: 'Popularity (High to Low)' },
  { value: 'POPULARITY', label: 'Popularity (Low to High)' },
  { value: 'SCORE_DESC', label: 'Score (Highest)' },
  { value: 'SCORE', label: 'Score (Lowest)' },
  { value: 'FAVOURITES_DESC', label: 'Favourites (Most)' },
  { value: 'START_DATE_DESC', label: 'Start Date (Newest)' },
  { value: 'START_DATE', label: 'Start Date (Oldest)' },
  { value: 'UPDATED_AT_DESC', label: 'Recently Updated' },
  { value: 'TITLE_ROMAJI', label: 'Title (Romaji A-Z)' },
  { value: 'TITLE_ENGLISH', label: 'Title (English A-Z)' },
] as const;

const ANILIST_FORMAT_OPTIONS = [
  { value: 'TV', label: 'TV' },
  { value: 'TV_SHORT', label: 'TV Short' },
  { value: 'MOVIE', label: 'Movie' },
  { value: 'SPECIAL', label: 'Special' },
  { value: 'OVA', label: 'OVA' },
  { value: 'ONA', label: 'ONA' },
] as const;

const ANILIST_STATUS_OPTIONS = [
  { value: 'FINISHED', label: 'Finished' },
  { value: 'RELEASING', label: 'Currently Releasing' },
  { value: 'NOT_YET_RELEASED', label: 'Not Yet Released' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'HIATUS', label: 'Hiatus' },
] as const;

const ANILIST_SEASON_OPTIONS = [
  { value: 'CURRENT', label: 'This Season' },
  { value: 'NEXT', label: 'Next Season' },
  { value: 'WINTER', label: 'Winter' },
  { value: 'SPRING', label: 'Spring' },
  { value: 'SUMMER', label: 'Summer' },
  { value: 'FALL', label: 'Fall' },
] as const;

const isRelativeSeason = (season: string) => season === 'CURRENT' || season === 'NEXT';

const MAL_SEASON_OPTIONS = [
  { value: 'CURRENT', label: 'This Season' },
  { value: 'WINTER', label: 'Winter' },
  { value: 'SPRING', label: 'Spring' },
  { value: 'SUMMER', label: 'Summer' },
  { value: 'FALL', label: 'Fall' },
] as const;

const ANILIST_COUNTRY_OPTIONS = [
  { value: 'JP', label: 'Japan' },
  { value: 'KR', label: 'South Korea' },
  { value: 'CN', label: 'China' },
  { value: 'TW', label: 'Taiwan' },
] as const;

const ANILIST_GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy',
  'Hentai', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery',
  'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports',
  'Supernatural', 'Thriller',
] as const;

const SIMKL_MEDIA_OPTIONS: Array<{ value: SimklDiscoverMediaType; label: string }> = [
  { value: 'movies', label: 'Movies' },
  { value: 'shows', label: 'Series' },
  { value: 'anime', label: 'Anime' },
];

const SIMKL_MOVIE_GENRE_OPTIONS = [
  'all', 'action', 'adventure', 'animation', 'comedy', 'crime', 'documentary', 'drama', 'family',
  'fantasy', 'history', 'horror', 'music', 'mystery', 'romance', 'science-fiction', 'thriller',
  'tv-movie', 'war', 'western'
] as const;

const SIMKL_TV_GENRE_OPTIONS = [
  'all', 'action', 'adventure', 'animation', 'awards-show', 'children', 'comedy', 'crime',
  'documentary', 'drama', 'family', 'fantasy', 'food', 'game-show', 'history', 'home-and-garden',
  'horror', 'indie', 'korean-drama', 'martial-arts', 'mini-series', 'musical', 'mystery', 'news',
  'podcast', 'reality', 'romance', 'science-fiction', 'soap', 'special-interest', 'sport', 'suspense',
  'talk-show', 'thriller', 'travel', 'video-game-play', 'war', 'western'
] as const;

const SIMKL_ANIME_GENRE_OPTIONS = [
  'all', 'action', 'adventure', 'comedy', 'drama', 'ecchi', 'educational', 'fantasy', 'gag-humor',
  'gore', 'harem', 'historical', 'horror', 'idol', 'isekai', 'josei', 'kids', 'magic',
  'martial-arts', 'mecha', 'military', 'music', 'mystery', 'mythology', 'parody', 'psychological',
  'racing', 'reincarnation', 'romance', 'samurai', 'school', 'sci-fi', 'seinen', 'shoujo',
  'shoujo-ai', 'shounen', 'shounen-ai', 'slice-of-life', 'space', 'sports', 'strategy-game',
  'super-power', 'supernatural', 'thriller', 'vampire', 'yaoi', 'yuri'
] as const;

const SIMKL_TV_TYPE_OPTIONS = ['all-types', 'tv-shows', 'entertainment', 'documentaries', 'animation-filter'] as const;
const SIMKL_ANIME_TYPE_OPTIONS = ['all-types', 'series', 'movies', 'ovas', 'onas'] as const;
const SIMKL_MOVIE_COUNTRY_OPTIONS = ['all', 'us', 'uk', 'ca', 'kr'] as const;
const SIMKL_TV_COUNTRY_OPTIONS = ['all', 'us', 'uk', 'ca', 'kr', 'jp'] as const;
const SIMKL_TV_NETWORK_OPTIONS = [
  'all-networks', 'netflix', 'disney', 'peacock', 'appletv', 'quibi', 'cbs', 'abc', 'fox', 'cw', 'hbo',
  'showtime', 'usa', 'syfy', 'tnt', 'fx', 'amc', 'abcfam', 'showcase', 'starz', 'mtv', 'lifetime',
  'ae', 'tvland'
] as const;
const SIMKL_ANIME_NETWORK_OPTIONS = [
  'all-networks', 'tvtokyo', 'tokyomx', 'fujitv', 'tokyobroadcastingsystem', 'tvasahi', 'wowow',
  'ntv', 'atx', 'ctc', 'nhk', 'mbs', 'animax', 'cartoonnetwork', 'abc'
] as const;
const SIMKL_MOVIE_YEAR_OPTIONS = [
  'this-week', 'this-month', 'this-year', '2019', '2018', '2017', '2016', '2015', '2014', '2013', '2012',
  '2011', '2010s', '2000s', '1990s', '1980s', '1970s', '1960s'
] as const;
const SIMKL_TV_ANIME_YEAR_OPTIONS = [
  'all-years', 'today', 'this-week', 'this-month', 'this-year', '2019', '2018', '2017', '2016',
  '2015', '2014', '2013', '2012', '2011', '2010s', '2000s', '1990s', '1980s', '1970s', '1960s'
] as const;
const SIMKL_MOVIE_SORT_OPTIONS = [
  { value: 'popular-this-week', label: 'Popular This Week' },
  { value: 'popular-this-month', label: 'Popular This Month' },
  { value: 'rank', label: 'Rank' },
  { value: 'votes', label: 'Votes' },
  { value: 'budget', label: 'Budget' },
  { value: 'revenue', label: 'Revenue' },
  { value: 'release-date', label: 'Release Date' },
  { value: 'most-anticipated', label: 'Most Anticipated' },
  { value: 'a-z', label: 'A-Z' },
  { value: 'z-a', label: 'Z-A' },
] as const;
const SIMKL_TV_ANIME_SORT_OPTIONS = [
  { value: 'popular-today', label: 'Popular Today' },
  { value: 'popular-this-week', label: 'Popular This Week' },
  { value: 'popular-this-month', label: 'Popular This Month' },
  { value: 'rank', label: 'Rank' },
  { value: 'votes', label: 'Votes' },
  { value: 'release-date', label: 'Release Date' },
  { value: 'last-air-date', label: 'Last Air Date' },
  { value: 'a-z', label: 'A-Z' },
  { value: 'z-a', label: 'Z-A' },
] as const;


const MAL_SORT_OPTIONS = [
  { value: 'score', label: 'Score (Highest)' },
  { value: 'popularity', label: 'Popularity' },
  { value: 'rank', label: 'Rank' },
  { value: 'members', label: 'Members (Most)' },
  { value: 'favorites', label: 'Favourites (Most)' },
  { value: 'start_date', label: 'Start Date' },
  { value: 'end_date', label: 'End Date' },
  { value: 'episodes', label: 'Episode Count' },
  { value: 'title', label: 'Title (A–Z)' },
] as const;

const MDBLIST_SORT_OPTIONS = [
  { value: 'score', label: 'MDBList Score' },
  { value: 'score_average', label: 'Average Score' },
  { value: 'released', label: 'Release Date' },
  { value: 'releasedigital', label: 'Digital Release' },
  { value: 'imdbrating', label: 'IMDb Rating' },
  { value: 'imdbvotes', label: 'IMDb Votes' },
  { value: 'imdbpopular', label: 'IMDb Popularity' },
  { value: 'tmdbpopular', label: 'TMDB Popularity' },
  { value: 'metacritic', label: 'Metacritic' },
  { value: 'rtomatoes', label: 'Rotten Tomatoes' },
  { value: 'rtaudience', label: 'RT Audience' },
  { value: 'letterrating', label: 'Letterboxd Rating' },
  { value: 'title', label: 'Title' },
] as const;

const MDBLIST_SORT_DIRECTION_OPTIONS = [
  { value: 'desc', label: 'Descending' },
  { value: 'asc', label: 'Ascending' },
] as const;

const MDBLIST_STANDARD_GENRES = [
  { value: 'action', label: 'Action' },
  { value: 'adult', label: 'Adult' },
  { value: 'adventure', label: 'Adventure' },
  { value: 'animation', label: 'Animation' },
  { value: 'anime', label: 'Anime' },
  { value: 'biography', label: 'Biography' },
  { value: 'children', label: 'Children' },
  { value: 'comedy', label: 'Comedy' },
  { value: 'crime', label: 'Crime' },
  { value: 'documentary', label: 'Documentary' },
  { value: 'donghua', label: 'Donghua' },
  { value: 'drama', label: 'Drama' },
  { value: 'eastern', label: 'Eastern' },
  { value: 'family', label: 'Family' },
  { value: 'fantasy', label: 'Fantasy' },
  { value: 'film-noir', label: 'Film-Noir' },
  { value: 'game-show', label: 'Game Show' },
  { value: 'history', label: 'History' },
  { value: 'holiday', label: 'Holiday' },
  { value: 'home-and-garden', label: 'Home & Garden' },
  { value: 'horror', label: 'Horror' },
  { value: 'kids', label: 'Kids' },
  { value: 'music', label: 'Music' },
  { value: 'musical', label: 'Musical' },
  { value: 'mystery', label: 'Mystery' },
  { value: 'news', label: 'News' },
  { value: 'reality', label: 'Reality' },
  { value: 'reality-tv', label: 'Reality TV' },
  { value: 'romance', label: 'Romance' },
  { value: 'sci-fi', label: 'Sci-Fi' },
  { value: 'science-fiction', label: 'Science Fiction' },
  { value: 'short', label: 'Short' },
  { value: 'soap', label: 'Soap' },
  { value: 'special-interest', label: 'Special Interest' },
  { value: 'sport', label: 'Sport' },
  { value: 'sporting-event', label: 'Sporting Event' },
  { value: 'superhero', label: 'Superhero' },
  { value: 'suspense', label: 'Suspense' },
  { value: 'talk', label: 'Talk' },
  { value: 'talk-show', label: 'Talk Show' },
  { value: 'thriller', label: 'Thriller' },
  { value: 'tv-movie', label: 'TV Movie' },
  { value: 'war', label: 'War' },
  { value: 'western', label: 'Western' },
] as const;

const MDBLIST_ANIME_GENRES = [
  { value: 'anime-bl', label: 'BL' },
  { value: 'anime-ecchi', label: 'Ecchi' },
  { value: 'anime-historical', label: 'Historical' },
  { value: 'anime-isekai', label: 'Isekai' },
  { value: 'anime-josei', label: 'Josei' },
  { value: 'anime-martial-arts', label: 'Martial Arts' },
  { value: 'anime-mecha', label: 'Mecha' },
  { value: 'anime-military', label: 'Military' },
  { value: 'anime-music', label: 'Music (Anime)' },
  { value: 'anime-parody', label: 'Parody' },
  { value: 'anime-psychological', label: 'Psychological' },
  { value: 'anime-samurai', label: 'Samurai' },
  { value: 'anime-school', label: 'School' },
  { value: 'anime-seinen', label: 'Seinen' },
  { value: 'anime-shoujo', label: 'Shoujo' },
  { value: 'anime-shounen', label: 'Shounen' },
  { value: 'anime-slice-of-life', label: 'Slice of Life' },
  { value: 'anime-space', label: 'Space' },
  { value: 'anime-sports', label: 'Sports' },
  { value: 'anime-supernatural', label: 'Supernatural' },
  { value: 'anime-vampire', label: 'Vampire' },
  { value: 'anime-yuri', label: 'Yuri' },
] as const;

const MDBLIST_ALL_GENRES = [...MDBLIST_STANDARD_GENRES, ...MDBLIST_ANIME_GENRES];

const MAL_TYPE_OPTIONS = [
  { value: 'tv', label: 'TV' },
  { value: 'movie', label: 'Movie' },
  { value: 'ova', label: 'OVA' },
  { value: 'special', label: 'Special' },
  { value: 'ona', label: 'ONA' },
] as const;

const MAL_STATUS_OPTIONS = [
  { value: 'airing', label: 'Currently Airing' },
  { value: 'complete', label: 'Finished Airing' },
  { value: 'upcoming', label: 'Upcoming' },
] as const;

const MAL_RATING_OPTIONS = [
  { value: 'g', label: 'G - All Ages' },
  { value: 'pg', label: 'PG - Children' },
  { value: 'pg13', label: 'PG-13 - Teens 13+' },
  { value: 'r17', label: 'R - 17+' },
  { value: 'r', label: 'R+ - Mild Nudity' },
  { value: 'rx', label: 'Rx - Hentai' },
] as const;

const MAL_SORT_DIRECTION_OPTIONS = [
  { value: 'desc', label: 'Descending' },
  { value: 'asc', label: 'Ascending' },
] as const;

const NONE_VALUE = '__none__';
const MAX_VOTE_COUNT = 5000;
const MAX_RUNTIME_MINUTES = 400;

const LATEST_YEAR = new Date().getFullYear() + 5;
const YEAR_CHOICES = Array.from({ length: LATEST_YEAR - 1880 + 1 }, (_, i) => LATEST_YEAR - i);

const TMDB_DEFAULTS = {
  availability: '',
  displayLanguage: '',
  peopleRole: 'with_people' as 'with_people' | 'with_cast' | 'with_crew',
  year: '',
  timezone: '',
  includeVideo: false,
  unknownDates: false,
  theatrical: false,
  tvRegion: '',
  tvReleaseTypes: '',
  hideUnknownGenres: false,
  hideMissingPosters: false,
  certificationMax: '',
  dropdown: 'genre',
  randomize: false,
  discoverOnly: false,
};

function toTmdbMediaType(type: CatalogMediaType): TmdbMediaType {
  return type === 'movie' ? 'movie' : 'tv';
}

function getDisplayTypeOverride(
  catalogType: CatalogMediaType,
  overrides?: { movie?: string; series?: string }
): string | undefined {
  if (!overrides) return undefined;
  if (catalogType === 'movie' && overrides.movie) return overrides.movie;
  if (catalogType === 'series' && overrides.series) return overrides.series;
  return undefined;
}

function joinSelectionValues(values: SelectionItem[], mode: JoinMode): string {
  const separator = mode === 'and' ? ',' : '|';
  return values.map(item => item.id).join(separator);
}

function splitCodes(value: string): string[] {
  return value.split('|').map(code => code.trim()).filter(Boolean);
}

const toSelectionItem = (item: TmdbEntityResult): SelectionItem => ({
  id: item.id,
  label: item.name || item.title || `ID ${item.id}`
});

function TagFilters({ group, options, include, exclude, setInclude, setExclude }: {
  group: 'Genres' | 'Tags';
  options: readonly string[];
  include: string[];
  exclude: string[];
  setInclude: (items: string[]) => void;
  setExclude: (items: string[]) => void;
}) {
  const choices = options.map(value => ({ value, label: value }));
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="space-y-2">
        <Label>Include {group}</Label>
        <FilterMultiSelect label={`Include ${group}`} options={choices} value={include} allowCustom={group === 'Tags'}
          onChange={next => {
            setInclude(next);
            setExclude(exclude.filter(item => !next.includes(item)));
          }} />
      </div>
      <div className="space-y-2">
        <Label>Exclude {group}</Label>
        <FilterMultiSelect label={`Exclude ${group}`} options={choices} value={exclude} allowCustom={group === 'Tags'}
          onChange={next => {
            setExclude(next);
            setInclude(include.filter(item => !next.includes(item)));
          }} />
      </div>
    </div>
  );
}

function getTodayLocalDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatLocalDateForInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const ROLLING_DAYS_PATTERN = /^(last|next)_(\d{1,5})_days$/;
const MAX_ROLLING_DAYS = 36500;
const ROLLING_YEARS_PATTERN = /^last_([1-9]\d?|100)_years$/;

function rollingDaysOf(preset: string): { direction: 'last' | 'next'; days: number } | null {
  const match = ROLLING_DAYS_PATTERN.exec(preset);
  if (!match) return null;
  const days = Number(match[2]);
  return days >= 1 && days <= MAX_ROLLING_DAYS ? { direction: match[1] as 'last' | 'next', days } : null;
}

function getDateRangeFromPreset(preset: Exclude<DatePresetKey, 'custom'>): { from: string; to: string } {
  const now = new Date();
  const to = formatLocalDateForInput(now);
  const fromDate = new Date(now);
  const years = ROLLING_YEARS_PATTERN.exec(preset);
  const months = years ? -12 * Number(years[1]) : preset === 'last_year' ? -12
    : preset === 'last_6_months' ? -6 : preset === 'next_3_months' ? 3 : 0;
  if (months) {
    const edge = new Date(now.getFullYear(), now.getMonth() + months + 1, 0);
    edge.setDate(Math.min(now.getDate(), edge.getDate()));
    return months < 0
      ? { from: formatLocalDateForInput(edge), to }
      : { from: to, to: formatLocalDateForInput(edge) };
  }

  const rolling = rollingDaysOf(preset);
  if (rolling) {
    const edge = new Date(now);
    edge.setDate(edge.getDate() + (rolling.direction === 'last' ? -rolling.days : rolling.days));
    return rolling.direction === 'last'
      ? { from: formatLocalDateForInput(edge), to }
      : { from: to, to: formatLocalDateForInput(edge) };
  }

  switch (preset) {
    case 'today':
      return { from: to, to };
    case 'this_week': {
      const monday = new Date(now);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const sunday = new Date(monday);
      sunday.setDate(sunday.getDate() + 6);
      return {
        from: formatLocalDateForInput(monday),
        to: formatLocalDateForInput(sunday),
      };
    }
    case 'this_month': {
      const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return {
        from: formatLocalDateForInput(firstOfMonth),
        to: formatLocalDateForInput(lastOfMonth),
      };
    }
    case 'last_month':
      fromDate.setDate(fromDate.getDate() - 30);
      return { from: formatLocalDateForInput(fromDate), to };
    case 'this_year':
      return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
    case 'era_2020s':
      return { from: '2020-01-01', to: '2029-12-31' };
    case 'era_2010s':
      return { from: '2010-01-01', to: '2019-12-31' };
    case 'era_2000s':
      return { from: '2000-01-01', to: '2009-12-31' };
    case 'era_1990s':
      return { from: '1990-01-01', to: '1999-12-31' };
    case 'era_1980s':
      return { from: '1980-01-01', to: '1989-12-31' };
    case 'clear':
    default:
      return { from: '', to: '' };
  }
}

function isRelativeDatePreset(preset: DatePresetKey): preset is RelativeDatePresetKey {
  return RELATIVE_DATE_PRESET_KEYS.includes(preset as RelativeDatePresetKey) || ROLLING_YEARS_PATTERN.test(preset) || rollingDaysOf(preset) !== null;
}

/** The preset buttons, and a rolling window of any number of days back or ahead. */
function DatePresetPicker({ value, onPick }: { value: DatePresetKey; onPick: (preset: Exclude<DatePresetKey, 'custom'>) => void }) {
  const current = rollingDaysOf(value);
  const [years, setYears] = useState('');
  useEffect(() => {
    setYears(ROLLING_YEARS_PATTERN.exec(value)?.[1] || '');
  }, [value]);
  const listed = DATE_PRESET_OPTIONS.some((option) => option.value === value);
  const [direction, setDirection] = useState<'last' | 'next'>(current?.direction ?? 'last');
  const [days, setDays] = useState<string>(current ? String(current.days) : '');
  const heldDirection = current?.direction;
  const heldDays = current?.days;
  // A window picked or loaded elsewhere shows in the inputs.
  useEffect(() => {
    if (!heldDirection || !heldDays) return;
    setDirection(heldDirection);
    setDays(String(heldDays));
  }, [heldDirection, heldDays]);
  const count = Number(days);
  const valid = Number.isInteger(count) && count >= 1 && count <= MAX_ROLLING_DAYS;
  const customActive = Boolean(current) && !listed;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {DATE_PRESET_OPTIONS.map(option => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={value === option.value ? 'default' : 'outline'}
            onClick={() => onPick(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={direction} onValueChange={(next) => setDirection(next as 'last' | 'next')}>
          <SelectTrigger className={`h-8 w-24 ${customActive ? 'border-primary' : ''}`} aria-label="Rolling window direction">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="last">Last</SelectItem>
            <SelectItem value="next">Next</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_ROLLING_DAYS}
          value={days}
          placeholder="45"
          onChange={(event) => setDays(event.target.value)}
          className={`h-8 w-20 ${customActive ? 'border-primary' : ''}`}
          aria-label="Number of days"
        />
        <span className="text-sm text-muted-foreground">days</span>
        <Button
          type="button"
          size="sm"
          variant={customActive ? 'default' : 'outline'}
          disabled={!valid}
          onClick={() => onPick(`${direction}_${count}_days` as RollingDaysKey)}
        >
          Use
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Last</span>
          <Input type="number" min={1} max={100} value={years} placeholder="3" className="h-8 w-20"
            aria-label="Number of years" onChange={event => setYears(event.target.value)} />
          <span className="text-sm text-muted-foreground">years</span>
          <Button type="button" size="sm" variant={value === `last_${years}_years` ? 'default' : 'outline'}
            disabled={!ROLLING_YEARS_PATTERN.test(`last_${years}_years`)}
            onClick={() => onPick(`last_${Number(years)}_years`)}>
            Use
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Days from today at each end of a date range, where that end moves with today instead of holding a date. */
type RelativeEnds = { from: number | null; to: number | null };
type DateRangeTarget = 'movie' | 'series' | 'airDate';
const FIXED_ENDS: RelativeEnds = { from: null, to: null };

const hasRelativeEnd = (ends: RelativeEnds): boolean => ends.from !== null || ends.to !== null;

function validDays(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= MAX_ROLLING_DAYS ? value : null;
}

function dateInDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return formatLocalDateForInput(date);
}

function daysFromToday(value: string): number | null {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  const today = new Date();
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
}

/** A preset that is a set number of days either side of today, as its two ends. */
function endsOfPreset(preset: DatePresetKey): RelativeEnds | null {
  if (preset === 'today') return { from: 0, to: 0 };
  if (preset === 'last_month') return { from: -30, to: 0 };
  const rolling = rollingDaysOf(preset);
  if (!rolling) return null;
  return rolling.direction === 'last' ? { from: -rolling.days, to: 0 } : { from: 0, to: rolling.days };
}

/** N days ago is where the last N days start; N days ahead is where the next N days end. */
function relativeDayToken(days: number, bound: 'from' | 'to'): string {
  if (days < 0) return buildTmdbDateToken(`last_${-days}_days` as RollingDaysKey, 'from');
  if (days > 0) return buildTmdbDateToken(`next_${days}_days` as RollingDaysKey, 'to');
  return buildTmdbDateToken('today', bound);
}

type EndMode = 'date' | 'ago' | 'ahead';

const modeOfDays = (days: number | null): EndMode => (days === null ? 'date' : days > 0 ? 'ahead' : 'ago');

/** One end of a date range: a date, or a number of days before or after today that moves with it. */
function DateRangeEnd({ id, label, date, days, onDate, onDays }: {
  id: string;
  label: string;
  date: string;
  days: number | null;
  onDate: (date: string) => void;
  onDays: (days: number | null) => void;
}) {
  const [mode, setMode] = useState<EndMode>(modeOfDays(days));
  const [count, setCount] = useState(days === null ? '' : String(Math.abs(days)));
  // A change made elsewhere (a preset, a loaded catalog) shows here; zero days keeps the direction picked.
  useEffect(() => {
    if (days === null) setMode('date');
    else if (days !== 0) setMode(modeOfDays(days));
    if (days !== null) setCount(String(Math.abs(days)));
  }, [days]);
  const pickMode = (next: EndMode) => {
    setMode(next);
    if (next === 'date') {
      onDays(null);
      return;
    }
    const offset = date ? daysFromToday(date) ?? 0 : 0;
    const n = Math.min(MAX_ROLLING_DAYS, Math.max(0, next === 'ago' ? -offset : offset));
    setCount(String(n));
    onDays(next === 'ago' ? -n : n);
  };
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Select value={mode} onValueChange={(next) => pickMode(next as EndMode)}>
          <SelectTrigger className="w-36 shrink-0" aria-label={`${label}: a date or days from today`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="date">Date</SelectItem>
            <SelectItem value="ago">Days ago</SelectItem>
            <SelectItem value="ahead">Days ahead</SelectItem>
          </SelectContent>
        </Select>
        {mode === 'date' ? (
          <Input id={id} type="date" value={date} onChange={(event) => onDate(event.target.value)} />
        ) : (
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_ROLLING_DAYS}
            value={count}
            onChange={(event) => {
              setCount(event.target.value);
              const n = Number(event.target.value);
              if (event.target.value !== '' && Number.isInteger(n) && n >= 0 && n <= MAX_ROLLING_DAYS) onDays(mode === 'ago' ? -n : n);
            }}
          />
        )}
      </div>
      {mode !== 'date' && date && <p className="text-xs text-muted-foreground">{date} today, moving daily</p>}
    </div>
  );
}

function buildTmdbDateToken(preset: RelativeDatePresetKey, bound: 'from' | 'to'): string {
  return `${TMDB_DYNAMIC_DATE_TOKEN_PREFIX}:${preset}:${bound}`;
}

function applyDynamicTmdbDateTokens(
  params: Record<string, string | number | boolean>,
  catalogType: CatalogMediaType,
  movieDatePreset: DatePresetKey,
  seriesDatePreset: DatePresetKey,
  airDatePreset: DatePresetKey,
  releasedOnly: boolean,
  movieReleaseTypesSelected: boolean = false,
  movieDatesSet: boolean = false,
  relativeEnds: Record<DateRangeTarget, RelativeEnds> = { movie: FIXED_ENDS, series: FIXED_ENDS, airDate: FIXED_ENDS }
): Record<string, string | number | boolean> {
  const serializedParams = { ...params };
  const withEnds = (field: string, ends: RelativeEnds) => {
    if (ends.from !== null && serializedParams[`${field}.gte`]) serializedParams[`${field}.gte`] = relativeDayToken(ends.from, 'from');
    if (ends.to !== null && serializedParams[`${field}.lte`]) serializedParams[`${field}.lte`] = relativeDayToken(ends.to, 'to');
  };

  if (catalogType === 'movie' && releasedOnly && !movieReleaseTypesSelected && serializedParams['release_date.lte']) {
    serializedParams['release_date.lte'] = buildTmdbDateToken('today', 'to');
  }

  if (catalogType === 'movie' && isRelativeDatePreset(movieDatePreset)) {
    const dated = movieReleaseTypesSelected ? 'release_date' : 'primary_release_date';
    serializedParams[`${dated}.gte`] = buildTmdbDateToken(movieDatePreset, 'from');
    serializedParams[`${dated}.lte`] = buildTmdbDateToken(movieDatePreset, 'to');
  } else if (
    catalogType === 'movie'
    && movieReleaseTypesSelected
    && !movieDatesSet
    && serializedParams['release_date.lte']
  ) {
    serializedParams['release_date.lte'] = buildTmdbDateToken('today', 'to');
  }

  if (catalogType === 'series' && isRelativeDatePreset(seriesDatePreset)) {
    serializedParams['first_air_date.gte'] = buildTmdbDateToken(seriesDatePreset, 'from');
    serializedParams['first_air_date.lte'] = buildTmdbDateToken(seriesDatePreset, 'to');
  }

  if (catalogType === 'series' && isRelativeDatePreset(airDatePreset)) {
    serializedParams['air_date.gte'] = buildTmdbDateToken(airDatePreset, 'from');
    serializedParams['air_date.lte'] = buildTmdbDateToken(airDatePreset, 'to');
  }

  if (catalogType === 'movie' && !isRelativeDatePreset(movieDatePreset)) {
    withEnds(movieReleaseTypesSelected ? 'release_date' : 'primary_release_date', relativeEnds.movie);
  }
  if (catalogType === 'series' && !isRelativeDatePreset(seriesDatePreset)) withEnds('first_air_date', relativeEnds.series);
  if (catalogType === 'series' && !isRelativeDatePreset(airDatePreset)) withEnds('air_date', relativeEnds.airDate);

  return serializedParams;
}

function buildTmdbDiscoverWebUrl(
  mediaType: TmdbMediaType,
  params: Record<string, string | number | boolean | null | undefined>
): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (key.startsWith('_') || value === undefined || value === null || value === '') return;
    search.append(key, String(value));
  });
  return `https://www.themoviedb.org/discover/${mediaType === 'movie' ? 'movie' : 'tv'}?${search.toString()}`;
}

function buildTvdbDiscoverApiUrl(
  catalogType: CatalogMediaType,
  params: Record<string, string | number | boolean | null | undefined>
): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.append(key, String(value));
  });
  const endpoint = catalogType === 'movie' ? 'movies' : 'series';
  return `https://api4.thetvdb.com/v4/${endpoint}/filter?${search.toString()}`;
}

function buildSimklDiscoverApiUrl(
  mediaType: SimklDiscoverMediaType,
  params: Record<string, string | number | boolean | null | undefined>
): string {
  const normalizedMedia = mediaType === 'movies' ? 'movies' : mediaType === 'shows' ? 'tv' : 'anime';
  const genre = String(params.genre || 'all');
  const type = String(params.type || 'all-types');
  const country = String(params.country || 'all');
  const network = String(params.network || 'all-networks');
  const year = String(params.year || (mediaType === 'movies' ? 'this-year' : 'all-years'));
  const sort = String(params.sort || 'popular-this-week');

  const pathSegments = mediaType === 'movies'
    ? [genre, type, country, year, sort]
    : mediaType === 'shows'
      ? [genre, type, country, network, year, sort]
      : [genre, type, network, year, sort];

  return `https://api.simkl.com/${normalizedMedia}/genres/${pathSegments.map(encodeURIComponent).join('/')}`;
}

function formatSimklOptionLabel(value: string): string {
  if (value === 'animation-filter') return 'Animation';
  const normalized = value.replace(/-/g, ' ');
  return normalized.replace(/\b\w/g, (c) => c.toUpperCase());
}

function getSimklDefaultType(mediaType: SimklDiscoverMediaType): string {
  return 'all-types';
}

function getSimklDefaultYear(mediaType: SimklDiscoverMediaType): string {
  return mediaType === 'movies' ? 'this-year' : 'all-years';
}

function getSimklDefaultSort(mediaType: SimklDiscoverMediaType): string {
  return mediaType === 'movies' ? 'popular-this-week' : 'popular-today';
}

function normalizeTvdbCode(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

function resolveTvdbLanguageCode(languageItem: any): string {
  return normalizeTvdbCode(languageItem?.id) || normalizeTvdbCode(languageItem?.shortCode);
}

function resolveTvdbCountryCode(countryItem: any): string {
  return normalizeTvdbCode(countryItem?.id) || normalizeTvdbCode(countryItem?.shortCode);
}

function CatalogSwitch({ label, checked, onChange }: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-md border p-3 text-sm font-medium">
      {label}
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function LabelWithTooltip({
  children,
  tooltip,
  htmlFor,
}: {
  children: React.ReactNode;
  tooltip: string;
  htmlFor?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={htmlFor}>{children}</Label>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex h-6 w-6 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label="Field help"
          >
            <CircleHelp className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs whitespace-normal">
          <p>{tooltip}</p>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

export function DiscoverBuilderDialog({ isOpen, onClose, editingCatalog, customizeTemplate }: DiscoverBuilderDialogProps) {
  const { config, setConfig, catalogTTL, auth, hasBuiltInMdblist, anilistRequiresAuth, jikanEnabled } = useConfig();
  const tmdbApiKey = config.apiKeys?.tmdb?.trim() || '';
  const tvdbApiKey = config.apiKeys?.tvdb?.trim() || '';
  const mdblistApiKey = config.apiKeys?.mdblist?.trim() || '';
  // Discover queries are not account-scoped, so the instance key covers them.
  const hasMdblistApiKey = mdblistApiKey.length > 0 || hasBuiltInMdblist;
  const [simklClientId, setSimklClientId] = useState<string>("");
  
  useEffect(() => {
    fetch("/api/config")
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data && data.simkl) setSimklClientId(data.simkl);
      });
  }, []);
  const hasSimklClientId = simklClientId.length > 0;

  const buildDiscoverRequestQuery = (source: DiscoverSource, params: Record<string, string>): string => {
    const searchParams = new URLSearchParams(params);
    const apiKey = source === 'tmdb' ? tmdbApiKey : source === 'tvdb' ? tvdbApiKey : '';
    if (apiKey) {
      searchParams.set('apikey', apiKey);
    }
    if (auth.userUUID) {
      searchParams.set('userUUID', auth.userUUID);
    }
    return searchParams.toString();
  };

  const [discoverSource, setDiscoverSource] = useState<DiscoverSource>('tmdb');
  const [catalogName, setCatalogName] = useState('');
  const [catalogType, setCatalogType] = useState<CatalogMediaType>('movie');
  const [simklMediaType, setSimklMediaType] = useState<SimklDiscoverMediaType>('movies');
  const [sortBy, setSortBy] = useState('popularity.desc');
  const [tvdbSortDirection, setTvdbSortDirection] = useState<'asc' | 'desc'>('desc');
  const [tvdbStatus, setTvdbStatus] = useState('');
  const [tvdbYear, setTvdbYear] = useState('');
  const [simklGenre, setSimklGenre] = useState('all');
  const [simklType, setSimklType] = useState(getSimklDefaultType('movies'));
  const [simklCountry, setSimklCountry] = useState('all');
  const [simklNetwork, setSimklNetwork] = useState('all-networks');
  const [simklYear, setSimklYear] = useState(getSimklDefaultYear('movies'));
  const [includeAdult, setIncludeAdult] = useState<boolean>(config.includeAdult);
  const [releasedOnly, setReleasedOnly] = useState<boolean>(false);
  const [tmdbTvStatuses, setTmdbTvStatuses] = useState<string[]>([]);
  const [tmdbMovieReleaseTypes, setTmdbMovieReleaseTypes] = useState<string[]>([]);
  const [tmdbTvTypes, setTmdbTvTypes] = useState<string[]>([]);
  const [cacheTTL, setCacheTTL] = useState<number | null>(null);

  const [references, setReferences] = useState<TmdbDiscoverReferenceResponse | null>(null);
  const [isLoadingReferences, setIsLoadingReferences] = useState(false);

  const [includeGenres, setIncludeGenres] = useState<SelectionItem[]>([]);
  const [excludeGenres, setExcludeGenres] = useState<SelectionItem[]>([]);
  const [genreJoinMode, setGenreJoinMode] = useState<JoinMode>('or');

  const [tmdbFilters, setTmdbFilters] = useState(TMDB_DEFAULTS);
  const changeTmdbFilters = (patch: Partial<typeof TMDB_DEFAULTS>) =>
    setTmdbFilters(prev => ({ ...prev, ...patch }));
  const [originalLanguage, setOriginalLanguage] = useState('');
  const [originCountry, setOriginCountry] = useState('');
  const [releaseRegion, setReleaseRegion] = useState('');
  const [certificationCountry, setCertificationCountry] = useState('');
  const [certificationValue, setCertificationValue] = useState('');
  const [certificationMode, setCertificationMode] = useState<'exact' | 'lte' | 'gte' | 'range'>('exact');

  const [watchRegion, setWatchRegion] = useState('');
  const [watchProviders, setWatchProviders] = useState<SelectionItem[]>([]);
  const [withoutWatchProviders, setWithoutWatchProviders] = useState<SelectionItem[]>([]);
  const [providerJoinMode, setProviderJoinMode] = useState<JoinMode>('or');
  const [availableProviders, setAvailableProviders] = useState<TmdbProvider[]>([]);
  const [isLoadingProviders, setIsLoadingProviders] = useState(false);

  const [selectedPeople, setSelectedPeople] = useState<SelectionItem[]>([]);
  const [peopleJoinMode, setPeopleJoinMode] = useState<JoinMode>('or');

  const [withCompanies, setWithCompanies] = useState<SelectionItem[]>([]);
  const [withoutCompanies, setWithoutCompanies] = useState<SelectionItem[]>([]);
  const [companyJoinMode, setCompanyJoinMode] = useState<JoinMode>('or');

  const [withNetworks, setWithNetworks] = useState<SelectionItem[]>([]);

  const [withKeywords, setWithKeywords] = useState<SelectionItem[]>([]);
  const [withoutKeywords, setWithoutKeywords] = useState<SelectionItem[]>([]);
  const [keywordJoinMode, setKeywordJoinMode] = useState<JoinMode>('or');

  const [voteAverageRange, setVoteAverageRange] = useState<[number, number]>([0, 10]);
  const [voteCountMin, setVoteCountMin] = useState<number>(0);
  const [runtimeRange, setRuntimeRange] = useState<[number, number]>([0, MAX_RUNTIME_MINUTES]);

  const [primaryReleaseFrom, setPrimaryReleaseFrom] = useState('');
  const [primaryReleaseTo, setPrimaryReleaseTo] = useState('');
  const [movieDatePreset, setMovieDatePreset] = useState<DatePresetKey>('clear');
  const [firstAirFrom, setFirstAirFrom] = useState('');
  const [firstAirTo, setFirstAirTo] = useState('');
  const [seriesDatePreset, setSeriesDatePreset] = useState<DatePresetKey>('clear');
  const [airDateFrom, setAirDateFrom] = useState('');
  const [airDateTo, setAirDateTo] = useState('');
  const [airDatePreset, setAirDatePreset] = useState<DatePresetKey>('clear');
  const [movieDateEnds, setMovieDateEnds] = useState<RelativeEnds>(FIXED_ENDS);
  const [seriesDateEnds, setSeriesDateEnds] = useState<RelativeEnds>(FIXED_ENDS);
  const [airDateEnds, setAirDateEnds] = useState<RelativeEnds>(FIXED_ENDS);

  // AniList-specific state
  const [anilistFormats, setAnilistFormats] = useState<string[]>([]); // multi-select
  const [anilistStatus, setAnilistStatus] = useState('');
  const [anilistSeason, setAnilistSeason] = useState('');
  const [anilistSeasonYear, setAnilistSeasonYear] = useState('');
  const [anilistCountry, setAnilistCountry] = useState('');
  const [anilistIncludeGenres, setAnilistIncludeGenres] = useState<string[]>([]);
  const [anilistExcludeGenres, setAnilistExcludeGenres] = useState<string[]>([]);
  const [anilistIncludeTags, setAnilistIncludeTags] = useState<string[]>([]);
  const [anilistExcludeTags, setAnilistExcludeTags] = useState<string[]>([]);
  const [anilistAvailableTags, setAnilistAvailableTags] = useState<string[]>([]);
  const [anilistAvailableGenres, setAnilistAvailableGenres] = useState<string[]>([]);
  const [anilistScoreRange, setAnilistScoreRange] = useState<[number, number]>([0, 100]);
  const [anilistPopularityMin, setAnilistPopularityMin] = useState<number>(0);
  const [anilistEpisodesRange, setAnilistEpisodesRange] = useState<[number, number]>([0, 200]);
  const [anilistDurationRange, setAnilistDurationRange] = useState<[number, number]>([0, 180]);
  const [anilistIsAdult, setAnilistIsAdult] = useState(false);
  const [anilistStartDateFrom, setAnilistStartDateFrom] = useState('');
  const [anilistStartDateTo, setAnilistStartDateTo] = useState('');
  const [anilistSelectedStudios, setAnilistSelectedStudios] = useState<SelectionItem[]>([]);

  // MAL-specific state
  const [malType, setMalType] = useState(''); 
  const [malStatus, setMalStatus] = useState('');
  const [malRating, setMalRating] = useState('');
  const [malSortDirection, setMalSortDirection] = useState('desc');
  const [malIncludeGenreIds, setMalIncludeGenreIds] = useState<SelectionItem[]>([]);
  const [malExcludeGenreIds, setMalExcludeGenreIds] = useState<SelectionItem[]>([]);
  const [malAvailableGenres, setMalAvailableGenres] = useState<Array<{ id: number; name: string }>>([]);
  const [malProducers, setMalProducers] = useState<SelectionItem[]>([]);
  const [malAvailableStudios, setMalAvailableStudios] = useState<Array<{ id: number; name: string }>>([]);
  const [malMinScore, setMalMinScore] = useState<number>(0);
  const [malMaxScore, setMalMaxScore] = useState<number>(10);
  const [malStartDate, setMalStartDate] = useState('');
  const [malEndDate, setMalEndDate] = useState('');
  const [malSeason, setMalSeason] = useState('');
  const [malSeasonYear, setMalSeasonYear] = useState('');
  const [malSfw, setMalSfw] = useState(true);

  // MDBList Discover state
  const [mdblistSortDirection, setMdblistSortDirection] = useState<'desc' | 'asc'>('desc');
  const [mdblistScoreMin, setMdblistScoreMin] = useState<number>(0);
  const [mdblistScoreMax, setMdblistScoreMax] = useState<number>(100);
  const [mdblistYearMin, setMdblistYearMin] = useState<string>('');
  const [mdblistYearMax, setMdblistYearMax] = useState<string>('');
  const [mdblistReleasedFrom, setMdblistReleasedFrom] = useState<string>('');
  const [mdblistReleasedTo, setMdblistReleasedTo] = useState<string>('');
  const [mdblistRuntimeMin, setMdblistRuntimeMin] = useState<string>('');
  const [mdblistRuntimeMax, setMdblistRuntimeMax] = useState<string>('');
  const [mdblistLanguage, setMdblistLanguage] = useState<string>('');
  const [mdblistCountry, setMdblistCountry] = useState<string>('');
  const [mdblistGenres, setMdblistGenres] = useState<string[]>([]);
  const [mdblistGenreMode, setMdblistGenreMode] = useState<'or' | 'and'>('or');
  const [mdblistGenreSelection, setMdblistGenreSelection] = useState<'standard' | 'anime' | 'all'>('standard');

  const [previewResults, setPreviewResults] = useState<any[]>([]);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewTotalResults, setPreviewTotalResults] = useState(0);

  const [isSaving, setIsSaving] = useState(false);
  const [aiWarnings, setAiWarnings] = useState<string[]>([]);
  const [showMdblistPreviewConfirm, setShowMdblistPreviewConfirm] = useState(false);
  const [mdblistPreviewRemember, setMdblistPreviewRemember] = useState(false);

  const tmdbMediaType = toTmdbMediaType(catalogType);

  const SOURCE_LABELS: Record<string, string> = {
    anilist: 'Anilist',
    tvdb: 'TVDB',
    simkl: 'Simkl',
    mal: 'MAL',
    mdblist: 'MDBList'
  };
  
  const sourceLabel = SOURCE_LABELS[discoverSource] ?? 'TMDB';

  const SOURCE_API_KEYS: Record<string, string> = {
    tmdb: tmdbApiKey,
    tvdb: tvdbApiKey,
    simkl: simklClientId,
    mal: 'public-api',
    anilist: 'public-api',
    mdblist: mdblistApiKey,
  };
  
  const activeSourceApiKey = SOURCE_API_KEYS[discoverSource] ?? 'public-api';
  
  const sortOptions = useMemo(() => {
    if (discoverSource === 'mdblist') return MDBLIST_SORT_OPTIONS;
    if (discoverSource === 'mal') return MAL_SORT_OPTIONS;
    if (discoverSource === 'anilist') return ANILIST_SORT_OPTIONS;
    if (discoverSource === 'simkl') {
      return simklMediaType === 'movies' ? SIMKL_MOVIE_SORT_OPTIONS : SIMKL_TV_ANIME_SORT_OPTIONS;
    }
    if (discoverSource === 'tvdb') {
      return catalogType === 'movie' ? TVDB_MOVIE_SORT_OPTIONS : TVDB_SERIES_SORT_OPTIONS;
    }
    return catalogType === 'movie' ? MOVIE_SORT_OPTIONS : TV_SORT_OPTIONS;
  }, [discoverSource, catalogType, simklMediaType]);

  const simklGenreOptions = useMemo(() => {
    return simklMediaType === 'movies'
      ? SIMKL_MOVIE_GENRE_OPTIONS
      : simklMediaType === 'shows'
        ? SIMKL_TV_GENRE_OPTIONS
        : SIMKL_ANIME_GENRE_OPTIONS;
  }, [simklMediaType]);

  const simklTypeOptions = useMemo(() => {
    return simklMediaType === 'anime' ? SIMKL_ANIME_TYPE_OPTIONS : SIMKL_TV_TYPE_OPTIONS;
  }, [simklMediaType]);

  const simklCountryOptions = useMemo(() => {
    return simklMediaType === 'movies' ? SIMKL_MOVIE_COUNTRY_OPTIONS : SIMKL_TV_COUNTRY_OPTIONS;
  }, [simklMediaType]);

  const simklNetworkOptions = useMemo(() => {
    return simklMediaType === 'anime' ? SIMKL_ANIME_NETWORK_OPTIONS : SIMKL_TV_NETWORK_OPTIONS;
  }, [simklMediaType]);

  const simklYearOptions = useMemo(() => {
    return simklMediaType === 'movies' ? SIMKL_MOVIE_YEAR_OPTIONS : SIMKL_TV_ANIME_YEAR_OPTIONS;
  }, [simklMediaType]);

  const sortedGenres = useMemo(
    () => (references?.genres || []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [references]
  );

  const sortedLanguages = useMemo(
    () => (references?.languages || []).slice().sort((a, b) => (a.english_name || a.name || a.iso_639_1).localeCompare(b.english_name || b.name || b.iso_639_1)),
    [references]
  );

  const sortedCountries = useMemo(
    () => (references?.countries || []).slice().sort((a, b) => (a.english_name || a.iso_3166_1).localeCompare(b.english_name || b.iso_3166_1)),
    [references]
  );

  // The picked release types, as the movie date fields name them.
  const releaseTypeNames = catalogType === 'movie' && tmdbMovieReleaseTypes.length > 0
    ? TMDB_MOVIE_RELEASE_TYPE_OPTIONS
      .filter(option => tmdbMovieReleaseTypes.includes(option.value))
      .map(option => (option.value === '6' ? option.label : option.label.toLowerCase()))
      .join(' or ')
    : null;

  const sortedRegions = useMemo(
    () => (references?.watchRegions || []).slice().sort((a, b) => (a.english_name || a.iso_3166_1).localeCompare(b.english_name || b.iso_3166_1)),
    [references]
  );

  const defaultRegionFromLanguage = useMemo(() => {
    const code = (config.language || 'en-US').split('-')[1]?.toUpperCase();
    if (!code) return '';
    const known = (references?.countries || []).some(c => c.iso_3166_1?.toUpperCase() === code)
      || (references?.watchRegions || []).some(r => r.iso_3166_1?.toUpperCase() === code);
    return known ? code : '';
  }, [config.language, references]);

  const certificationOptions = useMemo(() => {
    if (!references || !certificationCountry) return [];
    const values = references.certifications?.[certificationCountry] || [];
    const deduped = new Map<string, TmdbCertification>();
    values.forEach(value => {
      if (!value?.certification) return;
      if (!deduped.has(value.certification)) deduped.set(value.certification, value);
    });
    return Array.from(deduped.values()).sort((a, b) => {
      const orderA = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
      const orderB = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return a.certification.localeCompare(b.certification);
    });
  }, [references, certificationCountry]);

  const tvdbStatuses = useMemo(() => {
    return (references?.statuses || [])
      .slice()
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [references]);

  const providerOptions = useMemo(() => {
    const ordered = availableProviders
      .slice()
      .sort((a, b) => {
        const priorityA = Number.isFinite(a.display_priority) ? (a.display_priority as number) : Number.MAX_SAFE_INTEGER;
        const priorityB = Number.isFinite(b.display_priority) ? (b.display_priority as number) : Number.MAX_SAFE_INTEGER;
        if (priorityA !== priorityB) return priorityA - priorityB;
        return a.provider_name.localeCompare(b.provider_name);
      });
    return ordered.map(provider => ({ id: provider.provider_id, label: provider.provider_name }));
  }, [availableProviders]);

  const discoverParamsPreview = useMemo(() => {
    const params = buildDiscoverParams();
    return params;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    discoverSource,
    tmdbFilters,
    certificationOptions,
    simklMediaType,
    sortBy,
    tvdbSortDirection,
    tvdbStatus,
    tvdbYear,
    simklGenre,
    simklType,
    simklCountry,
    simklNetwork,
    simklYear,
    includeAdult,
    releasedOnly,
    tmdbTvStatuses,
    tmdbMovieReleaseTypes,
    tmdbTvTypes,
    includeGenres,
    excludeGenres,
    genreJoinMode,
    originalLanguage,
    originCountry,
    releaseRegion,
    certificationCountry,
    certificationValue,
    certificationMode,
    selectedPeople,
    peopleJoinMode,
    withCompanies,
    withoutCompanies,
    companyJoinMode,
    withNetworks,
    withKeywords,
    withoutKeywords,
    keywordJoinMode,
    watchRegion,
    watchProviders,
    withoutWatchProviders,
    providerJoinMode,
    voteAverageRange,
    voteCountMin,
    runtimeRange,
    primaryReleaseFrom,
    primaryReleaseTo,
    firstAirFrom,
    firstAirTo,
    airDateFrom,
    airDateTo,
    catalogType,
    references,
    anilistFormats,
    anilistStatus,
    anilistSeason,
    anilistSeasonYear,
    anilistCountry,
    anilistSelectedStudios,
    anilistIncludeGenres,
    anilistExcludeGenres,
    anilistIncludeTags,
    anilistExcludeTags,
    anilistScoreRange,
    anilistPopularityMin,
    anilistEpisodesRange,
    anilistDurationRange,
    anilistIsAdult,
    anilistStartDateFrom,
    anilistStartDateTo,
    malType,
    malStatus,
    malRating,
    malSortDirection,
    malIncludeGenreIds,
    malExcludeGenreIds,
    malProducers,
    malMinScore,
    malMaxScore,
    malStartDate,
    malEndDate,
    malSeason,
    malSeasonYear,
    malSfw,
    mdblistSortDirection,
    mdblistScoreMin,
    mdblistScoreMax,
    mdblistYearMin,
    mdblistYearMax,
    mdblistReleasedFrom,
    mdblistReleasedTo,
    mdblistRuntimeMin,
    mdblistRuntimeMax,
    mdblistLanguage,
    mdblistCountry,
    mdblistGenres,
    mdblistGenreMode,
  ]);

  const anilistGenreList = useMemo(
    () => (anilistAvailableGenres.length > 0 ? anilistAvailableGenres : (ANILIST_GENRES as readonly string[])),
    [anilistAvailableGenres]
  );

  const activeFilterCount = useMemo(() => {
    const baseKeys = discoverSource === 'tmdb'
      ? new Set(['sort_by', 'include_adult'])
      : discoverSource === 'tvdb'
           ? new Set(['sort', 'sortType', 'country', 'lang'])
           : discoverSource === 'simkl'
             ? new Set(['media', 'sort'])
           : discoverSource === 'mdblist'
             ? new Set(['sort', 'sort_order'])
           : discoverSource === 'anilist'
                  ? new Set(['sort', 'isAdult'])
                  : new Set(['order_by', 'sort', 'sfw']);
    return Object.keys(discoverParamsPreview).filter(key => !baseKeys.has(key)).length;
  }, [discoverParamsPreview, discoverSource]);

  const resetState = () => {
    setTmdbFilters(TMDB_DEFAULTS);
    setDiscoverSource('tmdb');
    setCatalogName('');
    setCatalogType('movie');
    setSimklMediaType('movies');
    setSortBy('popularity.desc');
    setTvdbSortDirection('desc');
    setTvdbStatus('');
    setTvdbYear('');
    setSimklGenre('all');
    setSimklType(getSimklDefaultType('movies'));
    setSimklCountry('all');
    setSimklNetwork('all-networks');
    setSimklYear(getSimklDefaultYear('movies'));
    setIncludeAdult(config.includeAdult);
    setReleasedOnly(false);
    setTmdbTvStatuses([]);
    setTmdbMovieReleaseTypes([]);
    setTmdbTvTypes([]);
    setCacheTTL(null);

    setReferences(null);
    setIncludeGenres([]);
    setExcludeGenres([]);
    setGenreJoinMode('or');

    setOriginalLanguage('');
    setOriginCountry('');
    setReleaseRegion('');
    setCertificationCountry('');
    setCertificationValue('');
    setCertificationMode('exact');

    setWatchRegion('');
    setWatchProviders([]);
    setWithoutWatchProviders([]);
    setProviderJoinMode('or');
    setAvailableProviders([]);

    setSelectedPeople([]);
    setPeopleJoinMode('or');

    setWithCompanies([]);
    setWithoutCompanies([]);
    setCompanyJoinMode('or');

    setWithNetworks([]);

    setWithKeywords([]);
    setWithoutKeywords([]);
    setKeywordJoinMode('or');

    setVoteAverageRange([0, 10]);
    setVoteCountMin(0);
    setRuntimeRange([0, MAX_RUNTIME_MINUTES]);

    setPrimaryReleaseFrom('');
    setPrimaryReleaseTo('');
    setMovieDatePreset('clear');
    setFirstAirFrom('');
    setFirstAirTo('');
    setSeriesDatePreset('clear');
    setAirDateFrom('');
    setAirDateTo('');
    setAirDatePreset('clear');
    setMovieDateEnds(FIXED_ENDS);
    setSeriesDateEnds(FIXED_ENDS);
    setAirDateEnds(FIXED_ENDS);
    setAnilistFormats([]);
    setAnilistStatus('');
    setAnilistSeason('');
    setAnilistSeasonYear('');
    setAnilistCountry('');
    setAnilistIncludeGenres([]);
    setAnilistExcludeGenres([]);
    setAnilistIncludeTags([]);
    setAnilistExcludeTags([]);
    setAnilistAvailableTags([]);
    setAnilistAvailableGenres([]);
    setAnilistScoreRange([0, 100]);
    setAnilistPopularityMin(0);
    setAnilistEpisodesRange([0, 200]);
    setAnilistDurationRange([0, 180]);
    setAnilistIsAdult(false);
    setAnilistStartDateFrom('');
    setAnilistStartDateTo('');
    setAnilistSelectedStudios([]);

    setMalType('');
    setMalStatus('');
    setMalRating('');
    setMalSortDirection('desc');
    setMalIncludeGenreIds([]);
    setMalExcludeGenreIds([]);
    setMalAvailableGenres([]);
    setMalProducers([]);
    setMalAvailableStudios([]);
    setMalMinScore(0);
    setMalMaxScore(10);
    setMalStartDate('');
    setMalEndDate('');
    setMalSeason('');
    setMalSeasonYear('');
    setMalSfw(true);

    setMdblistSortDirection('desc');
    setMdblistScoreMin(0);
    setMdblistScoreMax(100);
    setMdblistYearMin('');
    setMdblistYearMax('');
    setMdblistReleasedFrom('');
    setMdblistReleasedTo('');
    setMdblistRuntimeMin('');
    setMdblistRuntimeMax('');
    setMdblistLanguage('');
    setMdblistCountry('');
    setMdblistGenres([]);
    setMdblistGenreMode('or');
    setMdblistGenreSelection('standard');

    setPreviewResults([]);
    setShowPreview(false);
    setPreviewTotalResults(0);
    setIsPreviewLoading(false);

    setIsSaving(false);
    setAiWarnings([]);
  };

  const dateRanges: Record<DateRangeTarget, {
    from: string;
    to: string;
    preset: DatePresetKey;
    ends: RelativeEnds;
    setFrom: (date: string) => void;
    setTo: (date: string) => void;
    setPreset: (preset: DatePresetKey) => void;
    setEnds: (ends: RelativeEnds) => void;
  }> = {
    movie: { from: primaryReleaseFrom, to: primaryReleaseTo, preset: movieDatePreset, ends: movieDateEnds, setFrom: setPrimaryReleaseFrom, setTo: setPrimaryReleaseTo, setPreset: setMovieDatePreset, setEnds: setMovieDateEnds },
    series: { from: firstAirFrom, to: firstAirTo, preset: seriesDatePreset, ends: seriesDateEnds, setFrom: setFirstAirFrom, setTo: setFirstAirTo, setPreset: setSeriesDatePreset, setEnds: setSeriesDateEnds },
    airDate: { from: airDateFrom, to: airDateTo, preset: airDatePreset, ends: airDateEnds, setFrom: setAirDateFrom, setTo: setAirDateTo, setPreset: setAirDatePreset, setEnds: setAirDateEnds },
  };

  /** One end set by hand. A preset of days either side of today keeps its other end moving with today. */
  const setDateEnd = (target: DateRangeTarget, end: 'from' | 'to', change: { date: string } | { days: number | null }) => {
    const range = dateRanges[target];
    const ends = { ...(isRelativeDatePreset(range.preset) ? endsOfPreset(range.preset) ?? FIXED_ENDS : range.ends) };
    if ('date' in change) {
      ends[end] = null;
      (end === 'from' ? range.setFrom : range.setTo)(change.date);
    } else {
      ends[end] = change.days;
      if (change.days !== null) (end === 'from' ? range.setFrom : range.setTo)(dateInDays(change.days));
    }
    range.setEnds(ends);
    range.setPreset('custom');
  };

  const restoreDateEnds = (fs: any) => {
    const saved: Record<DateRangeTarget, any> = { movie: fs.movieDateEnds, series: fs.seriesDateEnds, airDate: fs.airDateEnds };
    for (const target of Object.keys(saved) as DateRangeTarget[]) {
      const ends = { from: validDays(saved[target]?.from), to: validDays(saved[target]?.to) };
      if (!hasRelativeEnd(ends)) continue;
      const range = dateRanges[target];
      range.setEnds(ends);
      if (ends.from !== null) range.setFrom(dateInDays(ends.from));
      if (ends.to !== null) range.setTo(dateInDays(ends.to));
      range.setPreset('custom');
    }
  };

  useEffect(() => {
    if (!isOpen || !editingCatalog) return;

    resetState();

    const fs = editingCatalog.metadata?.discover?.formState;
    setTmdbFilters({
      ...TMDB_DEFAULTS,
      ...fs?.tmdbFilters,
      // These may have changed from the main catalog list since the last edit.
      randomize: editingCatalog.randomizePerPage === true,
      discoverOnly: editingCatalog.showInHome === false,
    });
    if (!fs) return;
  
    // Shared
    if (fs.catalogName) setCatalogName(fs.catalogName);
    if (fs.discoverSource) setDiscoverSource(fs.discoverSource);
    if (fs.sortBy) setSortBy(fs.sortBy);
    setCacheTTL(fs.cacheTTL ?? null);
    if (fs.catalogType) setCatalogType(fs.catalogType);
  
    // TMDB / TVDB shared
    if (fs.includeGenres) setIncludeGenres(fs.includeGenres);
    if (fs.excludeGenres) setExcludeGenres(fs.excludeGenres);
    if (fs.genreJoinMode) setGenreJoinMode(fs.genreJoinMode);
    if (fs.originalLanguage) setOriginalLanguage(fs.originalLanguage);
    if (fs.originCountry) setOriginCountry(fs.originCountry);
    if (fs.certificationCountry) setCertificationCountry(fs.certificationCountry);
    if (fs.certificationValue) setCertificationValue(fs.certificationValue);
    if (fs.certificationMode) setCertificationMode(fs.certificationMode);
  
    // TMDB-only
    if (typeof fs.includeAdult === 'boolean') setIncludeAdult(fs.includeAdult);
    if (typeof fs.releasedOnly === 'boolean') setReleasedOnly(fs.releasedOnly);
    if (fs.tmdbTvStatuses) setTmdbTvStatuses(fs.tmdbTvStatuses);
    if (fs.tmdbMovieReleaseTypes) setTmdbMovieReleaseTypes(fs.tmdbMovieReleaseTypes);
    if (fs.tmdbTvTypes) setTmdbTvTypes(fs.tmdbTvTypes);
    if (fs.selectedPeople) setSelectedPeople(fs.selectedPeople);
    if (fs.peopleJoinMode) setPeopleJoinMode(fs.peopleJoinMode);
    if (fs.withCompanies) setWithCompanies(fs.withCompanies);
    if (fs.withoutCompanies) setWithoutCompanies(fs.withoutCompanies);
    if (fs.companyJoinMode) setCompanyJoinMode(fs.companyJoinMode);
    if (fs.withNetworks) setWithNetworks(fs.withNetworks);
    if (fs.withKeywords) setWithKeywords(fs.withKeywords);
    if (fs.withoutKeywords) setWithoutKeywords(fs.withoutKeywords);
    if (fs.keywordJoinMode) setKeywordJoinMode(fs.keywordJoinMode);
    if (fs.watchRegion) setWatchRegion(fs.watchRegion);
    if (fs.watchProviders) setWatchProviders(fs.watchProviders);
    if (fs.withoutWatchProviders) setWithoutWatchProviders(fs.withoutWatchProviders);
    if (fs.providerJoinMode) setProviderJoinMode(fs.providerJoinMode);
    if (fs.voteAverageRange) setVoteAverageRange(fs.voteAverageRange);
    if (typeof fs.voteCountMin === 'number') setVoteCountMin(fs.voteCountMin);
    if (fs.runtimeRange) setRuntimeRange(fs.runtimeRange);
    const moviePreset = fs.movieDatePreset as DatePresetKey | undefined;
    if (moviePreset) {
      setMovieDatePreset(moviePreset);
    } else if (fs.primaryReleaseFrom || fs.primaryReleaseTo) {
      setMovieDatePreset('custom');
    }
    if (moviePreset && moviePreset !== 'custom') {
      const { from, to } = getDateRangeFromPreset(moviePreset);
      setPrimaryReleaseFrom(from);
      setPrimaryReleaseTo(to);
    } else {
      if (fs.primaryReleaseFrom) setPrimaryReleaseFrom(fs.primaryReleaseFrom);
      if (fs.primaryReleaseTo) setPrimaryReleaseTo(fs.primaryReleaseTo);
    }
    const loadedSeriesPreset = fs.seriesDatePreset as DatePresetKey | undefined;
    if (loadedSeriesPreset) {
      setSeriesDatePreset(loadedSeriesPreset);
    } else if (fs.firstAirFrom || fs.firstAirTo) {
      setSeriesDatePreset('custom');
    }
    if (loadedSeriesPreset && loadedSeriesPreset !== 'custom') {
      const { from, to } = getDateRangeFromPreset(loadedSeriesPreset);
      setFirstAirFrom(from);
      setFirstAirTo(to);
    } else {
      if (fs.firstAirFrom) setFirstAirFrom(fs.firstAirFrom);
      if (fs.firstAirTo) setFirstAirTo(fs.firstAirTo);
    }
    if (fs.airDateFrom) setAirDateFrom(fs.airDateFrom);
    if (fs.airDateTo) setAirDateTo(fs.airDateTo);
    const loadedAirDatePreset = fs.airDatePreset as DatePresetKey | undefined;
    if (loadedAirDatePreset) {
      setAirDatePreset(loadedAirDatePreset);
      if (loadedAirDatePreset !== 'custom') {
        const { from, to } = getDateRangeFromPreset(loadedAirDatePreset);
        setAirDateFrom(from);
        setAirDateTo(to);
      }
    } else if (fs.airDateFrom || fs.airDateTo) {
      setAirDatePreset('custom');
    }
    restoreDateEnds(fs);
    if (fs.releaseRegion) setReleaseRegion(fs.releaseRegion);
  
    // TVDB-only
    if (fs.tvdbSortDirection) setTvdbSortDirection(fs.tvdbSortDirection);
    if (fs.tvdbStatus) setTvdbStatus(fs.tvdbStatus);
    if (fs.tvdbYear) setTvdbYear(fs.tvdbYear);
  
    // Simkl
    if (fs.simklMediaType) setSimklMediaType(fs.simklMediaType);
    if (fs.simklGenre) setSimklGenre(fs.simklGenre);
    if (fs.simklType) setSimklType(fs.simklType);
    if (fs.simklCountry) setSimklCountry(fs.simklCountry);
    if (fs.simklNetwork) setSimklNetwork(fs.simklNetwork);
    if (fs.simklYear) setSimklYear(fs.simklYear);
  
    // AniList
    if (fs.anilistFormats) setAnilistFormats(fs.anilistFormats);
    if (fs.anilistStatus) setAnilistStatus(fs.anilistStatus);
    if (fs.anilistSeason) setAnilistSeason(fs.anilistSeason);
    if (fs.anilistSeasonYear) setAnilistSeasonYear(fs.anilistSeasonYear);
    if (fs.anilistCountry) setAnilistCountry(fs.anilistCountry);
    if (fs.anilistSelectedStudios) setAnilistSelectedStudios(fs.anilistSelectedStudios);
    if (fs.anilistIncludeGenres) setAnilistIncludeGenres(fs.anilistIncludeGenres);
    if (fs.anilistExcludeGenres) setAnilistExcludeGenres(fs.anilistExcludeGenres);
    if (fs.anilistIncludeTags) setAnilistIncludeTags(fs.anilistIncludeTags);
    if (fs.anilistExcludeTags) setAnilistExcludeTags(fs.anilistExcludeTags);
    if (fs.anilistScoreRange) setAnilistScoreRange(fs.anilistScoreRange);
    if (typeof fs.anilistPopularityMin === 'number') setAnilistPopularityMin(fs.anilistPopularityMin);
    if (fs.anilistEpisodesRange) setAnilistEpisodesRange(fs.anilistEpisodesRange);
    if (fs.anilistDurationRange) setAnilistDurationRange(fs.anilistDurationRange);
    if (typeof fs.anilistIsAdult === 'boolean') setAnilistIsAdult(fs.anilistIsAdult);
    if (fs.anilistStartDateFrom) setAnilistStartDateFrom(fs.anilistStartDateFrom);
    if (fs.anilistStartDateTo) setAnilistStartDateTo(fs.anilistStartDateTo);
  
    // MAL
    if (fs.malType) setMalType(fs.malType);
    if (fs.malStatus) setMalStatus(fs.malStatus);
    if (fs.malRating) setMalRating(fs.malRating);
    if (fs.malSortDirection) setMalSortDirection(fs.malSortDirection);
    if (fs.malIncludeGenreIds) setMalIncludeGenreIds(fs.malIncludeGenreIds);
    if (fs.malExcludeGenreIds) setMalExcludeGenreIds(fs.malExcludeGenreIds);
    if (fs.malProducers) setMalProducers(fs.malProducers);
    if (typeof fs.malMinScore === 'number') setMalMinScore(fs.malMinScore);
    if (typeof fs.malMaxScore === 'number') setMalMaxScore(fs.malMaxScore);
    if (fs.malStartDate) setMalStartDate(fs.malStartDate);
    if (fs.malEndDate) setMalEndDate(fs.malEndDate);
    if (fs.malSeason) setMalSeason(fs.malSeason);
    if (fs.malSeasonYear) setMalSeasonYear(fs.malSeasonYear);
    if (typeof fs.malSfw === 'boolean') setMalSfw(fs.malSfw);

    // MDBList
    if (fs.mdblistSortDirection) setMdblistSortDirection(fs.mdblistSortDirection);
    if (typeof fs.mdblistScoreMin === 'number') setMdblistScoreMin(fs.mdblistScoreMin);
    if (typeof fs.mdblistScoreMax === 'number') setMdblistScoreMax(fs.mdblistScoreMax);
    if (fs.mdblistYearMin) setMdblistYearMin(fs.mdblistYearMin);
    if (fs.mdblistYearMax) setMdblistYearMax(fs.mdblistYearMax);
    if (fs.mdblistReleasedFrom) setMdblistReleasedFrom(fs.mdblistReleasedFrom);
    if (fs.mdblistReleasedTo) setMdblistReleasedTo(fs.mdblistReleasedTo);
    if (fs.mdblistRuntimeMin) setMdblistRuntimeMin(fs.mdblistRuntimeMin);
    if (fs.mdblistRuntimeMax) setMdblistRuntimeMax(fs.mdblistRuntimeMax);
    if (fs.mdblistLanguage) setMdblistLanguage(fs.mdblistLanguage);
    if (fs.mdblistCountry) setMdblistCountry(fs.mdblistCountry);
    if (fs.mdblistGenres) setMdblistGenres(fs.mdblistGenres);
    if (fs.mdblistGenreMode) setMdblistGenreMode(fs.mdblistGenreMode);
    if (fs.mdblistGenreSelection) setMdblistGenreSelection(fs.mdblistGenreSelection);
    if (fs.aiWarnings?.length) setAiWarnings(fs.aiWarnings);
  }, [isOpen, editingCatalog]);

  useEffect(() => {
    if (!isOpen || !customizeTemplate || editingCatalog) return;
    const fs = customizeTemplate.formState;
    if (!fs) return;
    resetState();
    if (fs.tmdbFilters) setTmdbFilters({ ...TMDB_DEFAULTS, ...fs.tmdbFilters });
    setCatalogName(customizeTemplate.name);
    setDiscoverSource(customizeTemplate.source as DiscoverSource);
    setCatalogType(customizeTemplate.catalogType as CatalogMediaType);
  
    // TMDB fields
    if (fs.sortBy) setSortBy(fs.sortBy);
    if (typeof fs.includeAdult === 'boolean') setIncludeAdult(fs.includeAdult);
    if (typeof fs.releasedOnly === 'boolean') setReleasedOnly(fs.releasedOnly);
    if (fs.tmdbTvStatuses) setTmdbTvStatuses(fs.tmdbTvStatuses);
    if (fs.tmdbMovieReleaseTypes) setTmdbMovieReleaseTypes(fs.tmdbMovieReleaseTypes);
    if (fs.tmdbTvTypes) setTmdbTvTypes(fs.tmdbTvTypes);
    if (typeof fs.voteCountMin === 'number') setVoteCountMin(fs.voteCountMin);
    if (fs.voteAverageRange) setVoteAverageRange(fs.voteAverageRange);
    if (fs.runtimeRange) setRuntimeRange(fs.runtimeRange);
    if (fs.originalLanguage) setOriginalLanguage(fs.originalLanguage);
    if (fs.originCountry) setOriginCountry(fs.originCountry);
    if (fs.primaryReleaseFrom) setPrimaryReleaseFrom(fs.primaryReleaseFrom);
    if (fs.primaryReleaseTo) setPrimaryReleaseTo(fs.primaryReleaseTo);
    if (fs.firstAirFrom) setFirstAirFrom(fs.firstAirFrom);
    if (fs.firstAirTo) setFirstAirTo(fs.firstAirTo);
    if (fs.airDateFrom) setAirDateFrom(fs.airDateFrom);
    if (fs.airDateTo) setAirDateTo(fs.airDateTo);
    if (fs.airDatePreset) setAirDatePreset(fs.airDatePreset as DatePresetKey);
    restoreDateEnds(fs);

    // TVDB fields
    if (fs.tvdbSortDirection) setTvdbSortDirection(fs.tvdbSortDirection);
    if (fs.tvdbStatus) setTvdbStatus(fs.tvdbStatus);
    if (fs.tvdbYear) setTvdbYear(fs.tvdbYear);
  
    // MAL fields
    if (fs.malType) setMalType(fs.malType);
    if (fs.malStatus) setMalStatus(fs.malStatus);
    if (fs.malRating) setMalRating(fs.malRating);
    if (fs.malSortDirection) setMalSortDirection(fs.malSortDirection);
    if (typeof fs.malMinScore === 'number') setMalMinScore(fs.malMinScore);
    if (typeof fs.malMaxScore === 'number') setMalMaxScore(fs.malMaxScore);
    if (fs.malStartDate) setMalStartDate(fs.malStartDate);
    if (fs.malEndDate) setMalEndDate(fs.malEndDate);
    if (fs.malSeason) setMalSeason(fs.malSeason);
    if (fs.malSeasonYear) setMalSeasonYear(fs.malSeasonYear);
    if (typeof fs.malSfw === 'boolean') setMalSfw(fs.malSfw);

    // AniList fields
    if (fs.anilistFormats) setAnilistFormats(fs.anilistFormats);
    if (fs.anilistStatus) setAnilistStatus(fs.anilistStatus);
    if (fs.anilistSeason) setAnilistSeason(fs.anilistSeason);
    if (fs.anilistSeasonYear) setAnilistSeasonYear(fs.anilistSeasonYear);
    if (fs.anilistCountry) setAnilistCountry(fs.anilistCountry);
  
    // Simkl fields
    if (fs.simklMediaType) setSimklMediaType(fs.simklMediaType);
    if (fs.simklGenre) setSimklGenre(fs.simklGenre);
    if (fs.simklType) setSimklType(fs.simklType);
    if (fs.simklCountry) setSimklCountry(fs.simklCountry);
    if (fs.simklNetwork) setSimklNetwork(fs.simklNetwork);
    if (fs.simklYear) setSimklYear(fs.simklYear);

    // MDBList fields
    if (fs.mdblistSortDirection) setMdblistSortDirection(fs.mdblistSortDirection);
    if (typeof fs.mdblistScoreMin === 'number') setMdblistScoreMin(fs.mdblistScoreMin);
    if (typeof fs.mdblistScoreMax === 'number') setMdblistScoreMax(fs.mdblistScoreMax);
    if (fs.mdblistYearMin) setMdblistYearMin(fs.mdblistYearMin);
    if (fs.mdblistYearMax) setMdblistYearMax(fs.mdblistYearMax);
    if (fs.mdblistReleasedFrom) setMdblistReleasedFrom(fs.mdblistReleasedFrom);
    if (fs.mdblistReleasedTo) setMdblistReleasedTo(fs.mdblistReleasedTo);
    if (fs.mdblistRuntimeMin) setMdblistRuntimeMin(fs.mdblistRuntimeMin);
    if (fs.mdblistRuntimeMax) setMdblistRuntimeMax(fs.mdblistRuntimeMax);
    if (fs.mdblistLanguage) setMdblistLanguage(fs.mdblistLanguage);
    if (fs.mdblistCountry) setMdblistCountry(fs.mdblistCountry);
    if (fs.mdblistGenres) setMdblistGenres(fs.mdblistGenres);
    if (fs.mdblistGenreMode) setMdblistGenreMode(fs.mdblistGenreMode);
    if (fs.mdblistGenreSelection) setMdblistGenreSelection(fs.mdblistGenreSelection);

    toast.info("Template Applied", {
      description: `Pre-populated filters based on ${customizeTemplate.name.replace(' (Custom)', '')}`
    });
  }, [isOpen, customizeTemplate, editingCatalog]);

  useEffect(() => {
    if (!sortOptions.some(option => option.value === sortBy)) {
      setSortBy(sortOptions[0].value);
    }
  }, [sortBy, sortOptions]);

  useEffect(() => {
    if (editingCatalog) return;
    setIncludeGenres([]);
    setExcludeGenres([]);
    setCertificationCountry('');
    setCertificationValue('');
    setCertificationMode('exact');
    setSelectedPeople([]);
    setPeopleJoinMode('or');
    setCompanyJoinMode('or');
    setKeywordJoinMode('or');
    setWatchProviders([]);
    setWithoutWatchProviders([]);
    setAvailableProviders([]);
    setTvdbStatus('');
    setTvdbYear('');
    setSimklGenre('all');
    setSimklType(getSimklDefaultType(simklMediaType));
    setSimklCountry('all');
    setSimklNetwork('all-networks');
    setSimklYear(getSimklDefaultYear(simklMediaType));
  }, [catalogType, discoverSource, simklMediaType, editingCatalog]);

  useEffect(() => {
    setShowPreview(false);
    setPreviewResults([]);
  }, [discoverParamsPreview]);

  useEffect(() => {
    if (!isOpen) return;
    if (!editingCatalog && !customizeTemplate) {
      resetState();
    }
  }, [isOpen, editingCatalog, customizeTemplate]);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    const loadReferenceData = async () => {
      setIsLoadingReferences(true);
      try {
        if (discoverSource === 'mal') {
          const cacheKey = 'mal_discover_reference';
          const data = await apiCache.cachedFetch<any>(cacheKey, async () => {
            const response = await fetch('/api/mal/discover/reference');
            if (!response.ok) {
              const errorData = await response.json().catch(() => ({}));
              throw new Error(errorData.error || `Failed to fetch MAL references (${response.status})`);
            }
            return await response.json();
          }, 30 * 60 * 1000);
          if (cancelled) return;
          if (Array.isArray(data.genres)) {
            setMalAvailableGenres(data.genres.map((g: any) => ({ id: g.mal_id, name: g.name })));
          }
          if (Array.isArray(data.studios)) {
            setMalAvailableStudios(data.studios.map((s: any) => ({
              id: typeof s.mal_id === 'number' ? s.mal_id : s.id,
              name: s.titles?.find((t: any) => t.type === 'Default')?.title || s.name || `Studio ${s.mal_id || s.id}`
            })));
          }
          setReferences(null);
          return;
        }
        if (discoverSource === 'anilist') {
          const cacheKey = 'anilist_discover_reference';
          const data = await apiCache.cachedFetch<any>(cacheKey, async () => {
            const response = await fetch('/api/anilist/discover/reference');
            if (!response.ok) {
              const errorData = await response.json().catch(() => ({}));
              throw new Error(errorData.error || `Failed to fetch AniList references (${response.status})`);
            }
            return await response.json();
          }, 30 * 60 * 1000);
          if (cancelled) return;
          if (Array.isArray(data.tags)) {
            setAnilistAvailableTags(data.tags.map((t: any) => typeof t === 'string' ? t : t.name));
          }
          if (Array.isArray(data.genres)) {
            setAnilistAvailableGenres(data.genres.filter((g: any) => typeof g === 'string'));
          }
          setReferences(null);
          return;
        }
        if (discoverSource === 'simkl') {
          setReferences(null);
          return;
        }
        if (discoverSource === 'tmdb') {
          const cacheKey = `tmdb_discover_reference_${tmdbMediaType}_${config.language || 'en-US'}`;
          const data = await apiCache.cachedFetch<TmdbDiscoverReferenceResponse>(
            cacheKey,
            async () => {
              const response = await fetch(
                `/api/tmdb/discover/reference?${buildDiscoverRequestQuery('tmdb', {
                  type: tmdbMediaType,
                  language: config.language || 'en-US'
                })}`
              );
              if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || `Failed to fetch discover references (${response.status})`);
              }
              return await response.json();
            },
            30 * 60 * 1000
          );

          if (cancelled) return;

          setReferences({ ...data, source: 'tmdb' });

          if (!editingCatalog) {
            const languageCountryCode = (config.language || 'en-US').split('-')[1];
            if (languageCountryCode) {
              const hasRegion = (data.watchRegions || []).some(
                region => region.iso_3166_1?.toUpperCase() === languageCountryCode.toUpperCase()
              );
              if (hasRegion) {
                setWatchRegion(languageCountryCode.toUpperCase());
              }
            }
          }
          return;
        }

        const cacheKey = `tvdb_discover_reference_v2_${catalogType}_${config.language || 'en-US'}`;
        const data = await apiCache.cachedFetch<any>(
          cacheKey,
          async () => {
            const response = await fetch(
              `/api/tvdb/discover/reference?${buildDiscoverRequestQuery('tvdb', {
                type: catalogType,
                language: config.language || 'en-US'
              })}`
            );
            if (!response.ok) {
              const errorData = await response.json().catch(() => ({}));
              throw new Error(errorData.error || `Failed to fetch TVDB references (${response.status})`);
            }
            return await response.json();
          },
          30 * 60 * 1000
        );

        if (cancelled) return;

        const certificationMap: Record<string, TmdbCertification[]> = {};
        (Array.isArray(data?.contentRatings) ? data.contentRatings : []).forEach((rating: any) => {
          const ratingId = Number(rating?.id);
          if (!Number.isFinite(ratingId)) return;
          const country = String(rating?.country || data?.defaultCountry || 'usa').toLowerCase();
          if (!certificationMap[country]) {
            certificationMap[country] = [];
          }
          certificationMap[country].push({
            id: ratingId,
            certification: String(ratingId),
            meaning: rating?.fullName || rating?.name || `Rating ${ratingId}`,
            order: Number.isFinite(rating?.order) ? rating.order : undefined
          });
        });

        const mappedReferences: TmdbDiscoverReferenceResponse = {
          source: 'tvdb',
          mediaType: catalogType === 'movie' ? 'movie' : 'tv',
          language: config.language || 'en-US',
          genres: (Array.isArray(data?.genres) ? data.genres : []).map((genre: any) => ({
            id: Number(genre.id),
            name: genre.name || `Genre ${genre.id}`
          })).filter((genre: TmdbGenre) => Number.isFinite(genre.id)),
          languages: (Array.isArray(data?.languages) ? data.languages : []).map((languageItem: any) => {
            const code = resolveTvdbLanguageCode(languageItem);
            return {
              iso_639_1: code,
              english_name: languageItem.name || languageItem.shortCode || languageItem.id || '',
              name: languageItem.nativeName || languageItem.name || languageItem.shortCode || languageItem.id || ''
            };
          }).filter((languageItem: TmdbLanguage) => !!languageItem.iso_639_1),
          countries: (Array.isArray(data?.countries) ? data.countries : []).map((countryItem: any) => {
            const code = resolveTvdbCountryCode(countryItem);
            return {
              iso_3166_1: code,
              english_name: countryItem.name || countryItem.shortCode || countryItem.id || '',
              native_name: countryItem.name || countryItem.shortCode || countryItem.id || ''
            };
          }).filter((countryItem: TmdbCountry) => !!countryItem.iso_3166_1),
          watchRegions: [],
          certifications: certificationMap,
          statuses: (Array.isArray(data?.statuses) ? data.statuses : []).map((status: any) => ({
            id: Number(status.id),
            name: status.name || `Status ${status.id}`
          })).filter((status: { id: number; name: string }) => Number.isFinite(status.id)),
          defaultLanguage: String(data?.defaultLanguage || 'eng').toLowerCase(),
          defaultCountry: String(data?.defaultCountry || 'usa').toLowerCase()
        };

        setReferences(mappedReferences);
        setOriginalLanguage(prev => prev || mappedReferences.defaultLanguage || '');
        setOriginCountry(prev => prev || mappedReferences.defaultCountry || '');
        setCertificationCountry(prev => prev || mappedReferences.defaultCountry || '');
        setCertificationValue('');
        setWatchRegion('');
        setWatchProviders([]);
        setWithoutWatchProviders([]);
        setAvailableProviders([]);
      } catch (error) {
        if (cancelled) return;
        const sourceLabel = discoverSource === 'tmdb'
          ? 'TMDB'
          : discoverSource === 'tvdb'
            ? 'TVDB'
            : discoverSource === 'simkl'
              ? 'Simkl'
              : 'AniList';
        console.error(`[${sourceLabel} Discover] Failed to load reference data:`, error);
        toast.error(`Failed to load ${sourceLabel} discover data`, {
          description: error instanceof Error ? error.message : 'Unknown error'
        });
      } finally {
        if (!cancelled) {
          setIsLoadingReferences(false);
        }
      }
    };

    loadReferenceData();

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, discoverSource, tmdbMediaType, catalogType, config.language, tmdbApiKey, tvdbApiKey, auth.userUUID]);

  useEffect(() => {
    if (!isOpen || discoverSource !== 'tmdb' || !watchRegion) return;

    let cancelled = false;

    const loadProviders = async () => {
      setIsLoadingProviders(true);
      try {
        const cacheKey = `tmdb_discover_providers_${tmdbMediaType}_${watchRegion}`;
        const data = await apiCache.cachedFetch<{ providers: TmdbProvider[] }>(
          cacheKey,
          async () => {
            const response = await fetch(
              `/api/tmdb/discover/providers?${buildDiscoverRequestQuery('tmdb', {
                type: tmdbMediaType,
                watch_region: watchRegion
              })}`
            );
            if (!response.ok) {
              const errorData = await response.json().catch(() => ({}));
              throw new Error(errorData.error || `Failed to load providers (${response.status})`);
            }
            return await response.json();
          },
          30 * 60 * 1000
        );

        if (cancelled) return;
        setAvailableProviders(Array.isArray(data.providers) ? data.providers : []);
      } catch (error) {
        if (cancelled) return;
        console.error('[TMDB Discover] Failed to load watch providers:', error);
        toast.error('Failed to load watch providers', {
          description: error instanceof Error ? error.message : 'Unknown error'
        });
      } finally {
        if (!cancelled) setIsLoadingProviders(false);
      }
    };

    loadProviders();

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, discoverSource, watchRegion, tmdbMediaType, tmdbApiKey, auth.userUUID]);

  // Keep the existing explicit searches and cache keys. Selecting a result needs no request.
  const searchEntity = async (entity: SearchEntity, query: string): Promise<SelectionItem[]> => {
    const cacheKey = `${discoverSource}_discover_search_${entity}_${query.toLowerCase()}`;
    const data = await apiCache.cachedFetch<TmdbEntitySearchResponse>(cacheKey, async () => {
      const params = buildDiscoverRequestQuery(discoverSource, { query });
      const response = await fetch(`/api/${discoverSource}/discover/search/${entity}?${params}`);
      if (!response.ok) throw new Error(`Failed to search ${entity}`);
      return await response.json();
    }, 10 * 60 * 1000);
    return Array.isArray(data.results) ? data.results.map(toSelectionItem) : [];
  };

  const searchStudios = async (query: string): Promise<SelectionItem[]> => {
    const aniList = discoverSource === 'anilist';
    const cacheKey = aniList
      ? `anilist_studio_search_${config.apiKeys?.anilistTokenId || 'anon'}_${query.toLowerCase()}`
      : `mal_studio_search_${query.toLowerCase()}`;
    const data = await apiCache.cachedFetch<{ results: TmdbEntityResult[] }>(cacheKey, async () => {
      const params = new URLSearchParams({ query });
      if (aniList && config.apiKeys?.anilistTokenId) params.set('tokenId', config.apiKeys.anilistTokenId);
      if (aniList && auth.userUUID) params.set('userUUID', auth.userUUID);
      const endpoint = aniList ? '/api/anilist/discover/search/studio' : '/api/mal/discover/search/producer';
      const response = await fetch(`${endpoint}?${params}`);
      if (!response.ok) throw new Error('Failed to search studios');
      return await response.json();
    }, 10 * 60 * 1000);
    return Array.isArray(data.results) ? data.results.map(toSelectionItem) : [];
  };

  function serializeTmdbParams(params: Record<string, string | number | boolean>) {
    return applyDynamicTmdbDateTokens(
      params, catalogType, movieDatePreset, seriesDatePreset, airDatePreset, releasedOnly,
      tmdbMovieReleaseTypes.length > 0, Boolean(primaryReleaseFrom || primaryReleaseTo),
      { movie: movieDateEnds, series: seriesDateEnds, airDate: airDateEnds }
    );
  }

  function validTmdbSelections() {
    if (discoverSource !== 'tmdb') return true;
    if (tmdbFilters.year && !/^[1-9]\d{3}$/.test(tmdbFilters.year)) {
      toast.error('Enter a four-digit year.');
      return false;
    }
    if (yearRange.from && yearRange.to && yearRange.from > yearRange.to) {
      toast.error('The start of the date range must come before its end.');
      return false;
    }
    if (tmdbFilters.dropdown === 'certification' && !certificationOptions.length) {
      toast.error('Choose a certification country with available ratings for the Stremio dropdown.');
      return false;
    }
    if (catalogType === 'movie' && certificationMode === 'range') {
      const index = (code: string) => certificationOptions.findIndex(item => item.certification === code);
      if (index(certificationValue) < 0 || index(tmdbFilters.certificationMax) < index(certificationValue)) {
        toast.error('Choose both ratings, from lowest to highest.');
        return false;
      }
    }
    return true;
  }

  const handlePreview = async () => {
    if (!validTmdbSelections()) return;
    setIsPreviewLoading(true);
    setShowPreview(true);
    try {
      const params = buildDiscoverParams();
      let results: any[] = [];
      let totalResults = 0;
  
      if (discoverSource === 'tmdb') {
        const mediaType = catalogType === 'movie' ? 'movie' : 'tv';
        const queryParams = new URLSearchParams();
        queryParams.set('type', mediaType);
        if (config.timezone) queryParams.set('_timezone', config.timezone);
        if (config.language) queryParams.set('language', config.language);
        for (const [key, value] of Object.entries(serializeTmdbParams(params))) {
          queryParams.set(key, String(value));
        }
        if (config.apiKeys?.tmdb) queryParams.set('apikey', config.apiKeys.tmdb);
        if (auth.userUUID) queryParams.set('userUUID', auth.userUUID);
  
        const res = await fetch(`/api/tmdb/discover/preview?${queryParams.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'TMDB preview failed');
        results = data.results || [];
        totalResults = data.total_results || 0;
  
      } else if (discoverSource === 'tvdb') {
        const queryParams = new URLSearchParams();
        queryParams.set('type', catalogType);
        for (const [key, value] of Object.entries(params)) {
          queryParams.set(key, String(value));
        }
        if (config.apiKeys?.tvdb) queryParams.set('apikey', config.apiKeys.tvdb);
        if (auth.userUUID) queryParams.set('userUUID', auth.userUUID);
        const res = await fetch(`/api/tvdb/discover/preview?${queryParams.toString()}`);
        const data = await res.json();
        results = data.results || [];
        totalResults = data.total_results || 0;
  
      } else if (discoverSource === 'anilist') {
        const res = await fetch('/api/anilist/discover/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ params, tokenId: config.apiKeys?.anilistTokenId, userUUID: auth.userUUID }),
        });
        const data = await res.json();
        results = data.results || [];
        totalResults = data.total_results || 0;
      } else if (discoverSource === 'simkl') {
        const queryParams = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
          queryParams.set(key, String(value));
        }
        const res = await fetch(`/api/simkl/discover/preview?${queryParams.toString()}`);
        const data = await res.json();
        results = data.results || [];
        totalResults = data.total_results || 0;
      
      } else if (discoverSource === 'mal') {
        const queryParams = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
          queryParams.set(key, String(value));
        }
        const res = await fetch(`/api/mal/discover/preview?${queryParams.toString()}`);
        const data = await res.json();
        results = data.results || [];
        totalResults = data.total_results || 0;

      } else if (discoverSource === 'mdblist') {
        // Check if user already opted in to skip the confirmation
        const skipConfirm = localStorage.getItem('mdblist-preview-confirmed') === 'true';
        if (!skipConfirm) {
          // Show confirmation dialog and bail — the actual fetch happens in executeMdblistPreview
          setShowMdblistPreviewConfirm(true);
          setIsPreviewLoading(false);
          return;
        }
        const mdblistData = await executeMdblistPreview(params);
        results = mdblistData.results;
        totalResults = mdblistData.totalResults;
      }
  
      setPreviewResults(results);
      setPreviewTotalResults(totalResults);
    } catch (error) {
      console.error('Preview failed:', error);
      toast.error('Preview failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      setPreviewResults([]);
      setPreviewTotalResults(0);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const executeMdblistPreview = async (params?: Record<string, string | number | boolean>) => {
    const p = params || buildDiscoverParams();
    setIsPreviewLoading(true);
    setShowPreview(true);
    try {
      const queryParams = new URLSearchParams();
      const mediaType = catalogType === 'movie' ? 'movie' : 'show';
      queryParams.set('mediaType', mediaType);
      for (const [key, value] of Object.entries(p)) {
        queryParams.set(key, String(value));
      }
      if (config.apiKeys?.mdblist) queryParams.set('apikey', config.apiKeys.mdblist);
      const res = await fetch(`/api/mdblist/discover/preview?${queryParams.toString()}`);
      const data = await res.json();
      const results = data.results || [];
      const totalResults = data.total_results || 0;
      setPreviewResults(results);
      setPreviewTotalResults(totalResults);
      return { results, totalResults };
    } catch (error) {
      console.error('MDBList preview failed:', error);
      toast.error('Preview failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
      setPreviewResults([]);
      setPreviewTotalResults(0);
      return { results: [], totalResults: 0 };
    } finally {
      setIsPreviewLoading(false);
    }
  };

  function buildDiscoverParams(): Record<string, string | number | boolean> {

    if (discoverSource === 'mdblist') {
      const p: Record<string, string | number | boolean> = {
        sort: sortBy,
        sort_order: mdblistSortDirection,
      };
      if (mdblistScoreMin > 0) p.score_min = mdblistScoreMin;
      if (mdblistScoreMax < 100) p.score_max = mdblistScoreMax;
      if (mdblistYearMin) p.year_min = parseInt(mdblistYearMin);
      if (mdblistYearMax) p.year_max = parseInt(mdblistYearMax);
      if (mdblistReleasedFrom) p.released_from = mdblistReleasedFrom;
      if (mdblistReleasedTo) p.released_to = mdblistReleasedTo;
      if (mdblistRuntimeMin) p.runtime_min = parseInt(mdblistRuntimeMin);
      if (mdblistRuntimeMax) p.runtime_max = parseInt(mdblistRuntimeMax);
      if (mdblistLanguage) p.language = mdblistLanguage;
      if (mdblistCountry) p.country = mdblistCountry;
      if (mdblistGenres.length > 0) p.genre = mdblistGenres.join(',');
      if (mdblistGenres.length > 1) p.genre_mode = mdblistGenreMode;
      return p;
    }

    if (discoverSource === 'simkl') {
      const simklParams: Record<string, string | number | boolean> = {
        media: simklMediaType,
        sort: sortBy,
      };

      if (simklGenre && simklGenre !== 'all') {
        simklParams.genre = simklGenre;
      }

      if (simklMediaType !== 'movies' && simklType && simklType !== getSimklDefaultType(simklMediaType)) {
        simklParams.type = simklType;
      }

      if (simklMediaType !== 'anime' && simklCountry && simklCountry !== 'all') {
        simklParams.country = simklCountry;
      }

      if (simklMediaType !== 'movies' && simklNetwork && simklNetwork !== 'all-networks') {
        simklParams.network = simklNetwork;
      }

      if (simklYear && simklYear !== getSimklDefaultYear(simklMediaType)) {
        simklParams.year = simklYear;
      }

      return simklParams;
    }

    if (discoverSource === 'mal') {
      const malParams: Record<string, string | number | boolean> = {
        order_by: sortBy,
        sort: malSortDirection,
      };
      if (malType) malParams.type = malType;

      if (malStatus) malParams.status = malStatus;
      if (malRating) malParams.rating = malRating;
      if (malIncludeGenreIds.length > 0) {
        malParams.genres = malIncludeGenreIds.map(g => g.id).join(',');
      }
      if (malExcludeGenreIds.length > 0) {
        malParams.genres_exclude = malExcludeGenreIds.map(g => g.id).join(',');
      }
      if (malProducers.length > 0) {
        malParams.producers = malProducers.map(p => p.id).join(',');
      }
      if (malMinScore > 0) malParams.min_score = malMinScore;
      if (malMaxScore < 10) malParams.max_score = malMaxScore;
      if (malSeason) {
        malParams.season = malSeason;
        if (malSeason !== 'CURRENT' && malSeasonYear) {
          malParams.seasonYear = malSeasonYear;
        }
      } else {
        if (malStartDate) malParams.start_date = malStartDate;
        if (malEndDate) malParams.end_date = malEndDate;
      }
      if (malSfw) malParams.sfw = true;
      return malParams;
    }

    if (discoverSource === 'anilist') {
      const anilistParams: Record<string, string | number | boolean> = {
        sort: sortBy,
      };
      // Multi-format: join selected formats with comma
      if (anilistFormats.length > 0) {
        anilistParams.format_in = anilistFormats.join(',');
      }
      if (anilistStatus) anilistParams.status = anilistStatus;
      if (anilistSeason) anilistParams.season = anilistSeason;
      if (anilistSeasonYear) {
        const year = Number(anilistSeasonYear);
        if (Number.isFinite(year) && year > 0) anilistParams.seasonYear = year;
      }
      if (anilistCountry) anilistParams.countryOfOrigin = anilistCountry;
      if (anilistSelectedStudios.length > 0) {
        anilistParams.studios = anilistSelectedStudios.map(s => s.id).join(',');
      }
      if (anilistIncludeGenres.length > 0) anilistParams.genre_in = anilistIncludeGenres.join(',');
      if (anilistExcludeGenres.length > 0) anilistParams.genre_not_in = anilistExcludeGenres.join(',');
      if (anilistIncludeTags.length > 0) anilistParams.tag_in = anilistIncludeTags.join(',');
      if (anilistExcludeTags.length > 0) anilistParams.tag_not_in = anilistExcludeTags.join(',');
      if (anilistScoreRange[0] > 0) anilistParams.averageScore_greater = anilistScoreRange[0];
      if (anilistScoreRange[1] < 100) anilistParams.averageScore_lesser = anilistScoreRange[1];
      if (anilistPopularityMin > 0) anilistParams.popularity_greater = anilistPopularityMin;
      if (anilistEpisodesRange[0] > 0) anilistParams.episodes_greater = anilistEpisodesRange[0];
      if (anilistEpisodesRange[1] < 200) anilistParams.episodes_lesser = anilistEpisodesRange[1];
      if (anilistDurationRange[0] > 0) anilistParams.duration_greater = anilistDurationRange[0];
      if (anilistDurationRange[1] < 180) anilistParams.duration_lesser = anilistDurationRange[1];
      if (!anilistIsAdult) anilistParams.isAdult = false;
      if (anilistStartDateFrom) anilistParams.startDate_greater = anilistStartDateFrom.replace(/-/g, '');
      if (anilistStartDateTo) anilistParams.startDate_lesser = anilistStartDateTo.replace(/-/g, '');
      return anilistParams;
    }

    if (discoverSource === 'tvdb') {
      const tvdbParams: Record<string, string | number | boolean> = {
        sort: sortBy,
        country: (splitCodes(originCountry)[0] || 'usa').toLowerCase(),
        lang: (splitCodes(originalLanguage)[0] || references?.defaultLanguage || 'eng').toLowerCase(),
      };

      if (catalogType === 'series') {
        tvdbParams.sortType = tvdbSortDirection;
      }

      if (includeGenres.length > 0) {
        tvdbParams.genre = includeGenres[0].id;
      }
      if (withCompanies.length > 0) {
        tvdbParams.company = withCompanies[0].id;
      }
      if (certificationValue) {
        const ratingId = Number(certificationValue);
        if (Number.isFinite(ratingId)) {
          tvdbParams.contentRating = Math.floor(ratingId);
        }
      }
      if (tvdbStatus) {
        const statusId = Number(tvdbStatus);
        if (Number.isFinite(statusId)) {
          tvdbParams.status = Math.floor(statusId);
        }
      }
      if (tvdbYear) {
        const parsedYear = Number(tvdbYear);
        if (Number.isFinite(parsedYear) && parsedYear > 0) {
          tvdbParams.year = Math.floor(parsedYear);
        }
      }

      return tvdbParams;
    }

    const params: Record<string, string | number | boolean> = {
      sort_by: sortBy,
      include_adult: includeAdult
    };

    if (includeGenres.length > 0) {
      params.with_genres = joinSelectionValues(includeGenres, genreJoinMode);
    }
    if (excludeGenres.length > 0) {
      params.without_genres = joinSelectionValues(excludeGenres, genreJoinMode);
    }

    if (originalLanguage) {
      params.with_original_language = originalLanguage;
    }
    if (originCountry) {
      params.with_origin_country = originCountry;
    }

    if (tmdbFilters.displayLanguage) params.language = tmdbFilters.displayLanguage;
    if (tmdbFilters.hideUnknownGenres) params._hideUnknownGenres = true;
    if (tmdbFilters.hideMissingPosters) params._hideMissingPosters = true;
    if (tmdbFilters.year) {
      params[catalogType === 'movie' ? 'primary_release_year' : 'first_air_date_year'] = Number(tmdbFilters.year);
    }
    if (tmdbFilters.dropdown !== 'genre') {
      params._dropdown = tmdbFilters.dropdown;
      if (tmdbFilters.dropdown === 'certification') {
        params._ratingCountry = certificationCountry;
        params._ratings = certificationOptions.map(item => item.certification).join('|');
      }
    }
    if (catalogType === 'series') {
      if (tmdbFilters.unknownDates) params.include_null_first_air_dates = true;
      if (tmdbFilters.theatrical) params.screened_theatrically = true;
      if (tmdbFilters.timezone) params.timezone = tmdbFilters.timezone;
      if (tmdbFilters.tvRegion) {
        params.region = tmdbFilters.tvRegion;
        if (tmdbFilters.tvReleaseTypes) params.with_release_type = tmdbFilters.tvReleaseTypes;
      }
      if (certificationCountry && certificationValue) {
        params._tvCountry = certificationCountry;
        params._tvRatings = certificationValue;
      }
    } else if (tmdbFilters.includeVideo) {
      params.include_video = true;
    }

    if (catalogType === 'movie' && certificationCountry && certificationValue) {
      params.certification_country = certificationCountry;
      if (certificationMode === 'range') {
        params['certification.gte'] = certificationValue;
        params['certification.lte'] = tmdbFilters.certificationMax;
      } else if (certificationMode === 'lte') {
        params['certification.lte'] = certificationValue;
      } else if (certificationMode === 'gte') {
        params['certification.gte'] = certificationValue;
      } else {
        params.certification = certificationValue;
      }
    }

    if (catalogType === 'movie' && selectedPeople.length > 0) {
      params[tmdbFilters.peopleRole] = joinSelectionValues(selectedPeople, peopleJoinMode);
    }

    if (withCompanies.length > 0) {
      params.with_companies = joinSelectionValues(withCompanies, companyJoinMode);
    }
    if (withoutCompanies.length > 0) {
      params.without_companies = joinSelectionValues(withoutCompanies, companyJoinMode);
    }

    if (catalogType === 'series' && withNetworks.length > 0) {
      params.with_networks = joinSelectionValues(withNetworks, 'or');
    }

    if (withKeywords.length > 0) {
      params.with_keywords = joinSelectionValues(withKeywords, keywordJoinMode);
    }
    if (withoutKeywords.length > 0) {
      params.without_keywords = joinSelectionValues(withoutKeywords, keywordJoinMode);
    }

    if (watchRegion) {
      params.watch_region = watchRegion;
      if (tmdbFilters.availability || watchProviders.length) {
        params.with_watch_monetization_types = tmdbFilters.availability || TMDB_AVAILABILITY.map(item => item.value).join('|');
      }
      if (watchProviders.length > 0) {
        params.with_watch_providers = joinSelectionValues(watchProviders, providerJoinMode);
      }
    }
    if (withoutWatchProviders.length > 0) {
      params.without_watch_providers = joinSelectionValues(withoutWatchProviders, 'or');
    }

    const usesReleaseType = catalogType === 'movie' && (tmdbMovieReleaseTypes.length > 0 || releasedOnly);
    // With no region the type matches a release in any country.
    const effectiveReleaseRegion = catalogType === 'movie'
      ? (releaseRegion || (usesReleaseType ? (watchRegion || defaultRegionFromLanguage) : ''))
      : '';
    if (effectiveReleaseRegion) {
      params.region = effectiveReleaseRegion;
    }
    if (catalogType === 'movie' && tmdbMovieReleaseTypes.length > 0) {
      params.with_release_type = TMDB_MOVIE_RELEASE_TYPE_OPTIONS
        .filter(option => tmdbMovieReleaseTypes.includes(option.value))
        .map(option => option.value)
        .join('|');
    } else if (catalogType === 'movie' && releasedOnly) {
      params.with_release_type = '4|5|6';
      params['release_date.lte'] = getTodayLocalDateString();
    }
    // Only release_date follows with_release_type; primary_release_date ignores it.
    if (usesReleaseType && typeof params.sort_by === 'string' && params.sort_by.startsWith('primary_release_date.')) {
      params.sort_by = params.sort_by.replace('primary_release_date.', 'release_date.');
    }
    if (catalogType === 'series' && tmdbTvTypes.length > 0) {
      params.with_type = TMDB_TV_TYPE_OPTIONS
        .filter(option => tmdbTvTypes.includes(option.value))
        .map(option => option.value)
        .join('|');
    }
    if (catalogType === 'series' && tmdbTvStatuses.length > 0) {
      params.with_status = tmdbTvStatuses.join('|');
    } else if (catalogType === 'series' && releasedOnly) {
      params.with_status = '0|3|4|5';
    }

    const [voteAverageMin, voteAverageMax] = voteAverageRange;
    const [runtimeMin, runtimeMax] = runtimeRange;

    if (voteAverageMin > 0) {
      params['vote_average.gte'] = Math.max(0, Math.min(10, voteAverageMin));
    }
    if (voteAverageMax < 10) {
      params['vote_average.lte'] = Math.max(0, Math.min(10, voteAverageMax));
    }
    if (voteCountMin > 0) {
      params['vote_count.gte'] = Math.max(0, Math.floor(voteCountMin));
    }
    if (runtimeMin > 0) {
      params['with_runtime.gte'] = Math.max(0, Math.floor(runtimeMin));
    }
    if (runtimeMax < MAX_RUNTIME_MINUTES) {
      params['with_runtime.lte'] = Math.max(0, Math.floor(runtimeMax));
    }

    if (catalogType === 'movie') {
      // With release types picked, the dates are those releases' own, whenever the film first came out.
      const dated = tmdbMovieReleaseTypes.length > 0 ? 'release_date' : 'primary_release_date';
      if (primaryReleaseFrom) params[`${dated}.gte`] = primaryReleaseFrom;
      if (primaryReleaseTo) params[`${dated}.lte`] = primaryReleaseTo;
      if (tmdbMovieReleaseTypes.length > 0 && !primaryReleaseFrom && !primaryReleaseTo) {
        params['release_date.lte'] = getTodayLocalDateString();
      }
    } else {
      if (firstAirFrom) params['first_air_date.gte'] = firstAirFrom;
      if (firstAirTo) params['first_air_date.lte'] = firstAirTo;
      if (airDateFrom) params['air_date.gte'] = airDateFrom;
      if (airDateTo) params['air_date.lte'] = airDateTo;
    }

    return params;
  }

  function buildFormState(): Record<string, any> {
    const state: Record<string, any> = {
      // Shared
      catalogName: catalogName.trim(),
      discoverSource,
      sortBy,
      cacheTTL,
      catalogType,
    };
  
    // TMDB / TVDB shared
    if (discoverSource === 'tmdb' || discoverSource === 'tvdb') {
      Object.assign(state, {
        includeGenres,
        excludeGenres,
        genreJoinMode,
        originalLanguage,
        originCountry,
        certificationCountry,
        certificationValue,
        certificationMode,
      });
    }

    // TMDB-only
    if (discoverSource === 'tmdb') {
      Object.assign(state, {
        tmdbFilters,
        includeAdult,
        releasedOnly,
        tmdbTvStatuses,
        tmdbMovieReleaseTypes,
        tmdbTvTypes,
        selectedPeople,
        peopleJoinMode,
        withCompanies,
        withoutCompanies,
        companyJoinMode,
        withNetworks,
        withKeywords,
        withoutKeywords,
        keywordJoinMode,
        watchRegion,
        watchProviders,
        withoutWatchProviders,
        providerJoinMode,
        voteAverageRange,
        voteCountMin,
        runtimeRange,
        primaryReleaseFrom,
        primaryReleaseTo,
        movieDatePreset,
        firstAirFrom,
        firstAirTo,
        seriesDatePreset,
        airDateFrom,
        airDateTo,
        airDatePreset,
        ...(hasRelativeEnd(movieDateEnds) ? { movieDateEnds } : {}),
        ...(hasRelativeEnd(seriesDateEnds) ? { seriesDateEnds } : {}),
        ...(hasRelativeEnd(airDateEnds) ? { airDateEnds } : {}),
        releaseRegion,
      });
    }
  
    // TVDB-only
    if (discoverSource === 'tvdb') {
      Object.assign(state, {
        tvdbSortDirection,
        tvdbStatus,
        tvdbYear,
      });
    }
  
    // Simkl
    if (discoverSource === 'simkl') {
      Object.assign(state, {
        simklMediaType,
        simklGenre,
        simklType,
        simklCountry,
        simklNetwork,
        simklYear,
      });
    }
  
    // AniList
    if (discoverSource === 'anilist') {
      Object.assign(state, {
        anilistFormats,
        anilistStatus,
        anilistSeason,
        anilistSeasonYear,
        anilistCountry,
        anilistSelectedStudios,
        anilistIncludeGenres,
        anilistExcludeGenres,
        anilistIncludeTags,
        anilistExcludeTags,
        anilistScoreRange,
        anilistPopularityMin,
        anilistEpisodesRange,
        anilistDurationRange,
        anilistIsAdult,
        anilistStartDateFrom,
        anilistStartDateTo,
      });
    }
  
    // MAL
    if (discoverSource === 'mal') {
      Object.assign(state, {
        malType,
        malStatus,
        malRating,
        malSortDirection,
        malIncludeGenreIds,
        malExcludeGenreIds,
        malProducers,
        malMinScore,
        malMaxScore,
        malStartDate,
        malEndDate,
        malSeason,
        malSeasonYear,
        malSfw,
      });
    }

    // MDBList
    if (discoverSource === 'mdblist') {
      Object.assign(state, {
        mdblistSortDirection,
        mdblistScoreMin,
        mdblistScoreMax,
        mdblistYearMin,
        mdblistYearMax,
        mdblistReleasedFrom,
        mdblistReleasedTo,
        mdblistRuntimeMin,
        mdblistRuntimeMax,
        mdblistLanguage,
        mdblistCountry,
        mdblistGenres,
        mdblistGenreMode,
        mdblistGenreSelection,
      });
    }

    return state;
  }

  const handleVoteAverageMinSliderChange = (value: number) => {
    setVoteAverageRange(([_, currentMax]) => [Math.min(value, currentMax), currentMax]);
  };

  const handleVoteAverageMaxSliderChange = (value: number) => {
    setVoteAverageRange(([currentMin]) => [currentMin, Math.max(value, currentMin)]);
  };

  const handleRuntimeMinSliderChange = (value: number) => {
    setRuntimeRange(([_, currentMax]) => [Math.min(value, currentMax), currentMax]);
  };

  const handleRuntimeMaxSliderChange = (value: number) => {
    setRuntimeRange(([currentMin]) => [currentMin, Math.max(value, currentMin)]);
  };

  const applyDatePreset = (target: DateRangeTarget, preset: Exclude<DatePresetKey, 'custom'>) => {
    const { from, to } = getDateRangeFromPreset(preset);
    const range = dateRanges[target];
    range.setFrom(from);
    range.setTo(to);
    range.setEnds(FIXED_ENDS);
    range.setPreset(preset);
  };

  // A year range edits the same bounds as the date controls. This keeps
  // restored catalogs and rolling presets from applying a second hidden range.
  const yearRange = dateRanges[catalogType];
  const renderYearBound = (end: 'from' | 'to') => {
    const suffix = end === 'from' ? '-01-01' : '-12-31';
    const date = yearRange[end];
    const label = end === 'from' ? 'From year' : 'Through year';
    const selected = yearRange.preset === 'custom' && yearRange.ends[end] === null && date.endsWith(suffix)
      ? date.slice(0, 4) : NONE_VALUE;
    return (
      <div className="space-y-2">
        <Label>{label}</Label>
        <Select value={selected} onValueChange={value => {
          setDateEnd(catalogType, end, { date: value === NONE_VALUE ? '' : value + suffix });
        }}>
          <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE_VALUE}>{date ? 'Use date below' : 'Any year'}</SelectItem>
            {YEAR_CHOICES.map(year => <SelectItem key={year} value={String(year)}>{year}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    );
  };

  const handleCreateCatalog = () => {
    if (!validTmdbSelections()) return;
    if (!catalogName.trim()) {
      toast.error('Catalog name is required');
      return;
    }
  
    setIsSaving(true);
    try {
      const params = buildDiscoverParams();
      const persistedParams = discoverSource === 'tmdb' ? serializeTmdbParams(params) : params;
      const formState = buildFormState();
  
      // Reuse existing ID when editing, generate new one when creating
      let catalogId: string;
      if (editingCatalog) {
        catalogId = editingCatalog.id;
      } else {
        const sanitizedName = catalogName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 40) || 'catalog';
        const uniqueSuffix = Date.now().toString(36);
        const SOURCE_PREFIXES: Record<string, string> = {
          tmdb: 'tmdb.discover',
          tvdb: 'tvdb.discover',
          simkl: 'simkl.discover',
          mal: 'mal.discover',
          anilist: 'anilist.discover',
          mdblist: 'mdblist.discover',
        };
        const sourcePrefix = SOURCE_PREFIXES[discoverSource] ?? 'tmdb.discover';
        const catalogTypeSegment = discoverSource === 'simkl'
          ? simklMediaType
          : discoverSource === 'anilist' || discoverSource === 'mal'
            ? 'anime'
            : catalogType;
        catalogId = `${sourcePrefix}.${catalogTypeSegment}.${sanitizedName}.${uniqueSuffix}`;
      }
  
      const simklCatalogType = simklMediaType === 'movies' ? 'movie'
        : simklMediaType === 'shows' ? 'series' : 'anime';
  
      const displayType = discoverSource === 'simkl' && simklCatalogType === 'anime'
        ? undefined
        : getDisplayTypeOverride(
            discoverSource === 'simkl'
              ? (simklCatalogType === 'movie' ? 'movie' : 'series')
              : catalogType,
            config.displayTypeOverrides
          );
  
      const SOURCE_LABELS: Record<string, string> = {
        tmdb: 'TMDB', tvdb: 'TVDB', simkl: 'SIMKL', mal: 'MAL', anilist: 'ANILIST', mdblist: 'MDBLIST',
      };
      const sourceLabel = SOURCE_LABELS[discoverSource] ?? 'TMDB';
  
      const discoverMediaType = discoverSource === 'tmdb'
        ? tmdbMediaType
        : (discoverSource === 'anilist' || discoverSource === 'mal')
          ? 'anime'
          : discoverSource === 'simkl'
            ? simklCatalogType
            : catalogType;
  
      const discoverUrl = discoverSource === 'tmdb'
        ? buildTmdbDiscoverWebUrl(tmdbMediaType, params)
        : discoverSource === 'tvdb'
          ? buildTvdbDiscoverApiUrl(catalogType, params)
          : discoverSource === 'simkl'
            ? buildSimklDiscoverApiUrl(simklMediaType, params)
            : discoverSource === 'mal'
              ? `https://myanimelist.net/anime.php`
              : discoverSource === 'mdblist'
                ? `https://mdblist.com`
                : `https://anilist.co/search/anime`;
  
      const newCatalog: CatalogConfig = {
        id: catalogId,
        type: (discoverSource === 'anilist' || discoverSource === 'mal')
          ? 'anime'
          : discoverSource === 'simkl' ? simklCatalogType : catalogType,
        name: catalogName.trim(),
        enabled: editingCatalog?.enabled ?? true,
        showInHome: discoverSource === 'tmdb' ? !tmdbFilters.discoverOnly : editingCatalog?.showInHome ?? true,
        source: discoverSource,
        cacheTTL: resolveCatalogTTL(cacheTTL, 300),
        // Preserve existing settings when editing
        ...(editingCatalog?.enableRatingPosters !== undefined && {
          enableRatingPosters: editingCatalog.enableRatingPosters
        }),
        ...(discoverSource === 'tmdb'
          ? { randomizePerPage: tmdbFilters.randomize }
          : editingCatalog?.randomizePerPage !== undefined && { randomizePerPage: editingCatalog.randomizePerPage }),
        ...(editingCatalog?.tags?.length && { tags: editingCatalog.tags }),
        ...(editingCatalog?.mergedInto && { mergedInto: editingCatalog.mergedInto }),
        ...(displayType && { displayType }),
        metadata: {
          ...editingCatalog?.metadata,
          description: `${sourceLabel} Discover (${discoverMediaType})`,
          url: discoverUrl,
          discover: {
            version: 2,
            source: discoverSource,
            mediaType: discoverMediaType as 'movie' | 'tv' | 'series' | 'anime',
            params: persistedParams,
            formState,
          }
        }
      };
  
      if (editingCatalog) {
        // Update in-place
        setConfig(prev => ({
          ...prev,
          catalogs: prev.catalogs.map(c =>
            c.id === editingCatalog.id && c.type === editingCatalog.type
              ? newCatalog
              : c
          ),
        }));
        toast.success('Catalog updated', {
          description: `${catalogName.trim()} has been updated`
        });
      } else {
        // Create new
        setConfig(prev => ({
          ...prev,
          catalogs: [...prev.catalogs, newCatalog]
        }));
        toast.success('Custom catalog created', {
          description: `${catalogName.trim()} was added to your ${sourceLabel} catalogs`
        });
      }
  
      resetState();
      onClose();
    } catch (error) {
      console.error(`[Discover] Failed to save catalog:`, error);
      toast.error('Failed to save catalog', {
        description: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  return (
    <TooltipProvider delayDuration={200}>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          className="max-w-5xl max-h-[90vh] overflow-y-auto"
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="h-5 w-5" />
            {editingCatalog 
              ? 'Edit Catalog' 
              : customizeTemplate 
                ? `Customize ${customizeTemplate.name.replace(' (Custom)', '')}` 
                : 'Build Your Catalog'}
          </DialogTitle>
              <DialogDescription>
              Create custom TMDB, TVDB, Simkl, or AniList discover catalogs with filters and save them directly into your catalog list.
              </DialogDescription>
          </DialogHeader>

        {!activeSourceApiKey && discoverSource !== 'anilist' && discoverSource !== 'mal' && discoverSource !== 'simkl' && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
            <AlertCircle className="h-5 w-5 text-yellow-500 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="text-sm font-medium">Using Server {sourceLabel} Key Fallback</p>
              <p className="text-xs text-muted-foreground">
                Your personal {sourceLabel} key is empty. Requests will use server fallbacks
                {discoverSource === 'tmdb'
                  ? (<>{' '}(<code>TMDB_API</code>, then <code>BUILT_IN_TMDB_API_KEY</code>)</>)
                  : discoverSource === 'tvdb'
                    ? (<>{' '}(<code>TVDB_API_KEY</code>, then <code>BUILT_IN_TVDB_API_KEY</code>)</>)
                    : (<>{' '}(<code>SIMKL_CLIENT_ID</code>)</>)}
                {' '}when available.
              </p>
              <p className="text-xs text-muted-foreground">
                If your server has no {sourceLabel} fallback configured, discover requests will fail.
              </p>
            </div>
          </div>
        )}

        {aiWarnings.length > 0 && (
          <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
            <div className="flex-1 space-y-1">
              <p className="text-sm font-medium text-amber-500">Some filters couldn't be applied</p>
              <ul className="text-xs text-muted-foreground space-y-0.5">
                {aiWarnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
              <p className="text-xs text-muted-foreground">You can adjust the filters below. This message will disappear when you save.</p>
            </div>
            <button onClick={() => setAiWarnings([])} className="text-muted-foreground hover:text-foreground transition-colors shrink-0">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="space-y-5 py-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Catalog Setup</CardTitle>
                <CardDescription>
                  Configure the catalog identity, sorting, and cache behavior.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="discover-name">Catalog Name</Label>
                    <Input
                      id="discover-name"
                      placeholder="e.g. Cyberpunk Essentials"
                      value={catalogName}
                      onChange={(event) => setCatalogName(event.target.value)}
                      maxLength={80}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Source</Label>
                    <Select value={discoverSource} disabled={!!editingCatalog || !!customizeTemplate}
                      onValueChange={(value: DiscoverSource) => {
                        // TMDB and TVDB use different country codes, language codes and company IDs.
                        if (discoverSource === 'tvdb' || value === 'tvdb') {
                          setOriginalLanguage('');
                          setOriginCountry('');
                          setWithCompanies([]);
                          setWithoutCompanies([]);
                        }
                        setDiscoverSource(value);
                      }}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tmdb">TMDB</SelectItem>
                        <SelectItem value="tvdb">TVDB</SelectItem>
                        <SelectItem value="simkl" disabled={!hasSimklClientId}>
                          {hasSimklClientId ? 'Simkl' : 'Simkl (Disabled)'}
                        </SelectItem>
                        <SelectItem value="anilist">AniList</SelectItem>
                        <SelectItem value="mal" disabled={!jikanEnabled}>
                          {jikanEnabled ? 'MAL' : 'MAL (Disabled)'}
                        </SelectItem>
                        <SelectItem value="mdblist" disabled={!hasMdblistApiKey}>
                          {hasMdblistApiKey ? 'MDBList' : 'MDBList (No API Key)'}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {discoverSource === 'anilist' && anilistRequiresAuth && !config.apiKeys?.anilistTokenId && (
                      <Callout variant="warn">
                        AniList only answers requests from a connected account. Connect AniList from the integrations row above the catalog list, then reopen this dialog to preview results.
                      </Callout>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Content Type</Label>
                    {(discoverSource === 'anilist' || discoverSource === 'mal') ? (
                    <div className="flex h-10 items-center rounded-md border border-input bg-muted/50 px-3 text-sm">Anime</div>
                    ) : discoverSource === 'simkl' ? (
                      <Select value={simklMediaType} onValueChange={(value: SimklDiscoverMediaType) => setSimklMediaType(value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SIMKL_MEDIA_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Select value={catalogType} onValueChange={(value: CatalogMediaType) => {
                        setCatalogType(value);
                        if (discoverSource === 'tmdb') {
                          setCertificationCountry('');
                          setCertificationValue('');
                          setCertificationMode('exact');
                          changeTmdbFilters({ year: '', certificationMax: '', dropdown: 'genre' });
                        }
                      }}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="movie">Movies</SelectItem>
                          <SelectItem value="series">Series</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Sort By</Label>
                    <Select value={sortBy} onValueChange={setSortBy}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {sortOptions.map(option => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {discoverSource === 'tvdb' && catalogType === 'series' && (
                    <div className="space-y-2">
                      <Label>Sort Direction</Label>
                      <Select value={tvdbSortDirection} onValueChange={(value: 'asc' | 'desc') => setTvdbSortDirection(value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TVDB_SORT_DIRECTION_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {discoverSource === 'anilist' && (
                    <>
                    <div className="space-y-2">
                      <Label>Format</Label>
                      <FilterMultiSelect label="Format" options={ANILIST_FORMAT_OPTIONS} value={anilistFormats}
                        onChange={next => setAnilistFormats(next)} />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Airing Status</Label>
                        <Select value={anilistStatus || NONE_VALUE} onValueChange={(v) => setAnilistStatus(v === NONE_VALUE ? '' : v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_VALUE}>Any</SelectItem>
                            {ANILIST_STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Season</Label>
                        <Select
                          value={anilistSeason || NONE_VALUE}
                          onValueChange={(v) => {
                            const next = v === NONE_VALUE ? '' : v;
                            setAnilistSeason(next);
                            if (isRelativeSeason(next)) setAnilistSeasonYear('');
                          }}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_VALUE}>Any</SelectItem>
                            {ANILIST_SEASON_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="anilist-season-year">Season Year</Label>
                        <Input
                          id="anilist-season-year"
                          type="number"
                          min={1900}
                          max={2100}
                          placeholder={isRelativeSeason(anilistSeason) ? 'Auto' : 'Any'}
                          value={isRelativeSeason(anilistSeason) ? '' : anilistSeasonYear}
                          disabled={isRelativeSeason(anilistSeason)}
                          onChange={(e) => setAnilistSeasonYear(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Country of Origin</Label>
                        <Select value={anilistCountry || NONE_VALUE} onValueChange={(v) => setAnilistCountry(v === NONE_VALUE ? '' : v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_VALUE}>Any</SelectItem>
                            {ANILIST_COUNTRY_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </>
                  )}
                  {discoverSource === 'mal' && (
                  <div className="space-y-4">
                    {/* Sort Direction */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Sort Direction</Label>
                        <Select value={malSortDirection} onValueChange={setMalSortDirection}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {MAL_SORT_DIRECTION_OPTIONS.map(o => (
                              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Airing Status */}
                      <div className="space-y-2">
                        <Label>Airing Status</Label>
                        <Select value={malStatus || NONE_VALUE} onValueChange={(v) => setMalStatus(v === NONE_VALUE ? '' : v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_VALUE}>Any</SelectItem>
                            {MAL_STATUS_OPTIONS.map(o => (
                              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Type (multi-select toggle buttons) */}
                    <div className="space-y-2">
                      <Label>Type</Label>
                      <Select value={malType || NONE_VALUE} onValueChange={(v) => setMalType(v === NONE_VALUE ? '' : v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE_VALUE}>Any</SelectItem>
                          {MAL_TYPE_OPTIONS.map(o => (
                            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Rating */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Content Rating</Label>
                        <Select value={malRating || NONE_VALUE} onValueChange={(v) => setMalRating(v === NONE_VALUE ? '' : v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_VALUE}>Any</SelectItem>
                            {MAL_RATING_OPTIONS.map(o => (
                              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* SFW toggle */}
                      <div className="flex items-center justify-between rounded-md border p-3">
                        <div>
                          <Label className="text-sm">Safe for Work</Label>
                          <p className="text-xs text-muted-foreground">Filter NSFW results.</p>
                        </div>
                        <Switch checked={malSfw} onCheckedChange={setMalSfw} />
                      </div>
                    </div>
                  </div>
                  )}
                  {discoverSource === 'mal' && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Genres</CardTitle>
                      <CardDescription>Include or exclude MAL genre categories.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {malAvailableGenres.length === 0 ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Loading MAL genres...
                        </div>
                      ) : (
                        <ItemFilterPair group="Genres" options={malAvailableGenres.map(toSelectionItem)}
                          include={malIncludeGenreIds} exclude={malExcludeGenreIds}
                          setInclude={setMalIncludeGenreIds} setExclude={setMalExcludeGenreIds} />
                      )}
                    </CardContent>
                  </Card>
                  )}
                  {discoverSource === 'mal' && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Studio / Producer</CardTitle>
                      <CardDescription>Filter by anime studio or production company.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <ItemFilter label="Studios and producers" options={malAvailableStudios.map(toSelectionItem)}
                        value={malProducers} onChange={setMalProducers} search={searchStudios} />
                    </CardContent>
                  </Card>
                  )}
                  {discoverSource === 'mal' && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Score &amp; Date Range</CardTitle>
                      <CardDescription>Filter by MAL score and air dates.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Score range */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Min Score: {malMinScore}</Label>
                          <input
                            type="range" min={0} max={10} step={0.5}
                            value={malMinScore}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setMalMinScore(val);
                              if (val > malMaxScore) setMalMaxScore(val);
                            }}
                            className="w-full"
                          />
                          <input
                            type="number" min={0} max={10} step={0.5}
                            value={malMinScore}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setMalMinScore(val);
                              if (val > malMaxScore) setMalMaxScore(val);
                            }}
                            className="w-16 h-7 text-xs text-center rounded-md border bg-background"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Max Score: {malMaxScore}</Label>
                          <input
                            type="range" min={0} max={10} step={0.5}
                            value={malMaxScore}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setMalMaxScore(val);
                              if (val < malMinScore) setMalMinScore(val);
                            }}
                            className="w-full"
                          />
                          <input
                            type="number" min={0} max={10} step={0.5}
                            value={malMaxScore}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setMalMaxScore(val);
                              if (val < malMinScore) setMalMinScore(val);
                            }}
                            className="w-16 h-7 text-xs text-center rounded-md border bg-background"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Season</Label>
                          <Select
                            value={malSeason || NONE_VALUE}
                            onValueChange={(v) => {
                              const next = v === NONE_VALUE ? '' : v;
                              setMalSeason(next);
                              if (next === 'CURRENT') setMalSeasonYear('');
                              if (next) {
                                setMalStartDate('');
                                setMalEndDate('');
                              }
                            }}
                          >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE_VALUE}>Any</SelectItem>
                              {MAL_SEASON_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="mal-season-year">Season Year</Label>
                          <Input
                            id="mal-season-year"
                            type="number"
                            min={1900}
                            max={2100}
                            placeholder={malSeason === 'CURRENT' ? 'Auto (current year)' : 'Any'}
                            value={malSeason === 'CURRENT' ? '' : malSeasonYear}
                            disabled={!malSeason || malSeason === 'CURRENT'}
                            onChange={(e) => setMalSeasonYear(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="mal-start-date">Aired After</Label>
                          <Input
                            id="mal-start-date" type="date"
                            value={malStartDate}
                            disabled={!!malSeason}
                            placeholder={malSeason ? 'Set by season filter' : undefined}
                            onChange={(e) => setMalStartDate(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="mal-end-date">Aired Before</Label>
                          <Input
                            id="mal-end-date" type="date"
                            value={malEndDate}
                            disabled={!!malSeason}
                            placeholder={malSeason ? 'Set by season filter' : undefined}
                            onChange={(e) => setMalEndDate(e.target.value)}
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  )}
                  {discoverSource === 'mdblist' && (
                  <div className="space-y-4">
                    {/* Sort Direction */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Sort Direction</Label>
                        <Select value={mdblistSortDirection} onValueChange={(v: 'desc' | 'asc') => setMdblistSortDirection(v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {MDBLIST_SORT_DIRECTION_OPTIONS.map(o => (
                              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                  )}
                  {discoverSource === 'mdblist' && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Score &amp; Year</CardTitle>
                      <CardDescription>Filter by MDBList score and year range.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Score range */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Min Score: {mdblistScoreMin}</Label>
                          <input
                            type="range" min={0} max={100} step={1}
                            value={mdblistScoreMin}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setMdblistScoreMin(val);
                              if (val > mdblistScoreMax) setMdblistScoreMax(val);
                            }}
                            className="w-full"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Max Score: {mdblistScoreMax}</Label>
                          <input
                            type="range" min={0} max={100} step={1}
                            value={mdblistScoreMax}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setMdblistScoreMax(val);
                              if (val < mdblistScoreMin) setMdblistScoreMin(val);
                            }}
                            className="w-full"
                          />
                        </div>
                      </div>
                      {/* Year range */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-year-min">Year Min</Label>
                          <Input
                            id="mdblist-year-min" type="number" min={1900} max={2030} placeholder="e.g. 2020"
                            value={mdblistYearMin}
                            onChange={(e) => setMdblistYearMin(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-year-max">Year Max</Label>
                          <Input
                            id="mdblist-year-max" type="number" min={1900} max={2030} placeholder="e.g. 2025"
                            value={mdblistYearMax}
                            onChange={(e) => setMdblistYearMax(e.target.value)}
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  )}
                  {discoverSource === 'mdblist' && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Release Date &amp; Runtime</CardTitle>
                      <CardDescription>Filter by release date range and runtime in minutes.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Release date range */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-released-from">Released After</Label>
                          <Input
                            id="mdblist-released-from" type="date"
                            value={mdblistReleasedFrom}
                            onChange={(e) => setMdblistReleasedFrom(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-released-to">Released Before</Label>
                          <Input
                            id="mdblist-released-to" type="date"
                            value={mdblistReleasedTo}
                            onChange={(e) => setMdblistReleasedTo(e.target.value)}
                          />
                        </div>
                      </div>
                      {/* Runtime range */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-runtime-min">Runtime Min (minutes)</Label>
                          <Input
                            id="mdblist-runtime-min" type="number" min={0} placeholder="e.g. 60"
                            value={mdblistRuntimeMin}
                            onChange={(e) => setMdblistRuntimeMin(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-runtime-max">Runtime Max (minutes)</Label>
                          <Input
                            id="mdblist-runtime-max" type="number" min={0} placeholder="e.g. 180"
                            value={mdblistRuntimeMax}
                            onChange={(e) => setMdblistRuntimeMax(e.target.value)}
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  )}
                  {discoverSource === 'mdblist' && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Language, Country &amp; Genres</CardTitle>
                      <CardDescription>Filter by language/country codes (ISO, comma-separated) and genres.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-language">Language</Label>
                          <Input
                            id="mdblist-language" placeholder="e.g. en,fr,de"
                            value={mdblistLanguage}
                            onChange={(e) => setMdblistLanguage(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="mdblist-country">Country</Label>
                          <Input
                            id="mdblist-country" placeholder="e.g. us,gb,ca"
                            value={mdblistCountry}
                            onChange={(e) => setMdblistCountry(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>Genres</Label>
                          <Select value={mdblistGenreSelection} onValueChange={(v: 'standard' | 'anime' | 'all') => setMdblistGenreSelection(v)}>
                            <SelectTrigger className="w-[140px] h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="standard">Standard</SelectItem>
                              <SelectItem value="anime">Anime</SelectItem>
                              <SelectItem value="all">All</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <FilterMultiSelect label="Genres" value={mdblistGenres} onChange={next => setMdblistGenres(next)}
                          options={mdblistGenreSelection === 'standard' ? MDBLIST_STANDARD_GENRES
                            : mdblistGenreSelection === 'anime' ? MDBLIST_ANIME_GENRES : MDBLIST_ALL_GENRES} />
                      </div>
                      {mdblistGenres.length > 1 && (
                      <div className="space-y-2">
                        <Label>Genre Mode</Label>
                        <Select value={mdblistGenreMode} onValueChange={(v: 'or' | 'and') => setMdblistGenreMode(v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {JOIN_MODE_OPTIONS.map(option => (
                              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      )}
                    </CardContent>
                  </Card>
                  )}
                  <CacheTTLField
                    id="discover-cache-ttl"
                    value={cacheTTL}
                    onChange={setCacheTTL}
                    min={300}
                    help="Minimum: 300 seconds (5 minutes)"
                  />
                </div>

                {discoverSource === 'tmdb' ? (
                  <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex items-center justify-between rounded-md border p-3">
                      <div>
                        <Label className="text-sm">Released Only</Label>
                        <p className="text-xs text-muted-foreground">
                          {catalogType === 'movie'
                            ? 'Only include movies released to digital, physical, or TV.'
                            : 'Exclude series that are planned or in production.'}
                        </p>
                      </div>
                      <Switch
                        checked={releasedOnly}
                        onCheckedChange={(checked) => {
                          setReleasedOnly(checked);
                          if (catalogType === 'series') {
                            setTmdbTvStatuses(checked ? ['0', '3', '4', '5'] : []);
                          }
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-md border p-3">
                      <div>
                        <Label className="text-sm">Include Adult</Label>
                        <p className="text-xs text-muted-foreground">Control TMDB adult content filtering for this catalog.</p>
                      </div>
                      <Switch checked={includeAdult} onCheckedChange={setIncludeAdult} />
                    </div>
                    {catalogType === 'movie' ? (
                      <CatalogSwitch label="Include video content" checked={tmdbFilters.includeVideo}
                        onChange={includeVideo => changeTmdbFilters({ includeVideo })} />
                    ) : (
                      <>
                        <CatalogSwitch label="Include unknown first air dates" checked={tmdbFilters.unknownDates}
                          onChange={unknownDates => changeTmdbFilters({ unknownDates })} />
                        <CatalogSwitch label="Screened theatrically" checked={tmdbFilters.theatrical}
                          onChange={theatrical => changeTmdbFilters({ theatrical })} />
                      </>
                    )}
                    <CatalogSwitch label="Hide titles without genres" checked={tmdbFilters.hideUnknownGenres}
                      onChange={hideUnknownGenres => changeTmdbFilters({ hideUnknownGenres })} />
                    <CatalogSwitch label="Hide titles without posters" checked={tmdbFilters.hideMissingPosters}
                      onChange={hideMissingPosters => changeTmdbFilters({ hideMissingPosters })} />
                    {(tmdbFilters.hideUnknownGenres || tmdbFilters.hideMissingPosters) && (
                      <p className="text-xs text-muted-foreground">
                        Hidden titles can return after a catalog refresh when TMDB adds the missing information.
                      </p>
                    )}
                    <CatalogSwitch label="Randomize results" checked={tmdbFilters.randomize}
                      onChange={randomize => changeTmdbFilters({ randomize })} />
                    <CatalogSwitch label="Discover only (hide from Home)" checked={tmdbFilters.discoverOnly}
                      onChange={discoverOnly => changeTmdbFilters({ discoverOnly })} />
                  </div>
                  <div className="space-y-2">
                    <Label>Stremio Discover dropdown</Label>
                    <Select value={tmdbFilters.dropdown} onValueChange={dropdown => changeTmdbFilters({ dropdown })}>
                      <SelectTrigger aria-label="Stremio Discover dropdown"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="genre">Genre</SelectItem>
                        <SelectItem value="year">Year</SelectItem>
                        <SelectItem value="sort">Sort by</SelectItem>
                        <SelectItem value="certification">Age rating</SelectItem>
                      </SelectContent>
                    </Select>
                    {tmdbFilters.dropdown === 'certification' && (
                      <p className="text-xs text-muted-foreground">Select a certification country below to populate this dropdown.</p>
                    )}
                  </div>
                  {catalogType === 'series' && (
                    <div className="space-y-2">
                      <LabelWithTooltip tooltip="Filter TV shows by what kind of show they are. Select multiple to include shows matching any of the chosen types.">
                        Show Type
                      </LabelWithTooltip>
                      <FilterMultiSelect label="Show Type" options={TMDB_TV_TYPE_OPTIONS}
                        value={tmdbTvTypes} onChange={next => setTmdbTvTypes(next)} />
                    </div>
                  )}
                  {catalogType === 'series' && (
                    <div className="space-y-2">
                      <LabelWithTooltip tooltip="Filter TV shows by their current airing status. Select multiple to include shows matching any of the chosen statuses.">
                        Status
                      </LabelWithTooltip>
                      <FilterMultiSelect label="Status" options={TMDB_TV_STATUS_OPTIONS} value={tmdbTvStatuses}
                        onChange={next => { setReleasedOnly(false); setTmdbTvStatuses(next); }} />
                    </div>
                  )}
                  {catalogType === 'movie' && (
                    <div className="space-y-2">
                      <LabelWithTooltip tooltip="Filter movies by how they were released. Select multiple to include movies matching any of the chosen types. Pair this with a release region to ask about that country's releases. The release dates then match these releases.">
                        Release Type
                      </LabelWithTooltip>
                      <FilterMultiSelect label="Release Type" options={TMDB_MOVIE_RELEASE_TYPE_OPTIONS} value={tmdbMovieReleaseTypes}
                        onChange={next => { setReleasedOnly(false); setTmdbMovieReleaseTypes(next); }} />
                    </div>
                  )}
                  </>
                ) : discoverSource === 'tvdb' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Release Status</Label>
                      <Select value={tvdbStatus || NONE_VALUE} onValueChange={(value) => setTvdbStatus(value === NONE_VALUE ? '' : value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE_VALUE}>Any</SelectItem>
                          {tvdbStatuses.map(status => (
                            <SelectItem key={status.id} value={String(status.id)}>
                              {status.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="tvdb-year-filter">Release Year</Label>
                      <Input
                        id="tvdb-year-filter"
                        type="number"
                        min={1800}
                        max={3000}
                        placeholder="Any"
                        value={tvdbYear}
                        onChange={(event) => setTvdbYear(event.target.value)}
                      />
                    </div>
                  </div>
                ) : discoverSource === 'simkl' ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label>Genre</Label>
                      <Select value={simklGenre} onValueChange={setSimklGenre}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {simklGenreOptions.map(value => (
                            <SelectItem key={value} value={value}>
                              {formatSimklOptionLabel(value)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {simklMediaType !== 'movies' && (
                      <div className="space-y-2">
                        <Label>Type</Label>
                        <Select value={simklType} onValueChange={setSimklType}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {simklTypeOptions.map(value => (
                              <SelectItem key={value} value={value}>
                                {formatSimklOptionLabel(value)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {simklMediaType !== 'anime' && (
                      <div className="space-y-2">
                        <Label>Country</Label>
                        <Select value={simklCountry} onValueChange={setSimklCountry}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {simklCountryOptions.map(value => (
                              <SelectItem key={value} value={value}>
                                {value === 'all' ? 'All Countries' : value.toUpperCase()}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {simklMediaType !== 'movies' && (
                      <div className="space-y-2">
                        <Label>Network</Label>
                        <Select value={simklNetwork} onValueChange={setSimklNetwork}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {simklNetworkOptions.map(value => (
                              <SelectItem key={value} value={value}>
                                {formatSimklOptionLabel(value)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label>Year</Label>
                      <div className="flex gap-2">
                        <Select value={simklYear} onValueChange={setSimklYear}>
                          <SelectTrigger className="flex-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {simklYearOptions.map(value => (
                              <SelectItem key={value} value={value}>
                                {formatSimklOptionLabel(value)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          type="number"
                          min={1950}
                          max={2030}
                          placeholder="Year"
                          className="w-24"
                          value={/^\d+$/.test(simklYear) ? simklYear : ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              setSimklYear(getSimklDefaultYear(simklMediaType));
                            } else {
                              setSimklYear(val);
                            }
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
            {(discoverSource === 'tmdb' || discoverSource === 'tvdb') && (
              <Card>
              <CardHeader>
                <CardTitle className="text-base">Languages, Countries, Genres and Ratings</CardTitle>
                <CardDescription>
                  {discoverSource === 'tmdb'
                    ? 'Pick one or more original languages and countries of origin. Titles must match at least one choice in each group you set.'
                    : 'Select genres, original language, country of origin, and content ratings from TVDB reference data.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {isLoadingReferences && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {discoverSource === 'tmdb' ? 'Loading TMDB discover reference data...' : 'Loading TVDB discover reference data...'}
                  </div>
                )}

                {!isLoadingReferences && (
                  <>
                    {discoverSource === 'tmdb' ? (
                      <ItemFilterPair group="Genres" options={sortedGenres.map(toSelectionItem)}
                        include={includeGenres} exclude={excludeGenres}
                        setInclude={setIncludeGenres} setExclude={setExcludeGenres} />
                    ) : (
                      <div className="space-y-2">
                        <Label>Genre</Label>
                        <ItemFilter label="Genre" single options={sortedGenres.map(toSelectionItem)}
                          value={includeGenres.slice(0, 1)} onChange={setIncludeGenres} />
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      {discoverSource === 'tmdb' && (
                        <div className="space-y-2">
                          <LabelWithTooltip tooltip="OR returns titles with any selected genre. AND narrows results to titles containing all selected genres.">
                            Genre Match Mode
                          </LabelWithTooltip>
                          <Select value={genreJoinMode} onValueChange={(value: JoinMode) => setGenreJoinMode(value)}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {JOIN_MODE_OPTIONS.map(option => (
                                <SelectItem key={option.value} value={option.value}>
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {discoverSource === 'tmdb' ? (
                        <>
                          <div className="space-y-2">
                            <LabelWithTooltip tooltip="Titles originally in any of the selected languages.">
                              Original Languages
                            </LabelWithTooltip>
                            <FilterMultiSelect label="Original Languages" placeholder="Search languages…"
                              options={sortedLanguages.map(item => ({
                                value: item.iso_639_1,
                                label: `${item.english_name || item.name || item.iso_639_1} (${item.iso_639_1})`,
                              }))}
                              value={splitCodes(originalLanguage)} onChange={next => setOriginalLanguage(next.join('|'))} />
                          </div>
                          <div className="space-y-2">
                            <LabelWithTooltip tooltip="Titles from any of the selected countries.">
                              Countries of Origin
                            </LabelWithTooltip>
                            <FilterMultiSelect label="Countries of Origin" placeholder="Search countries…"
                              options={sortedCountries.map(item => ({
                                value: item.iso_3166_1,
                                label: `${item.english_name || item.iso_3166_1} (${item.iso_3166_1})`,
                              }))}
                              value={splitCodes(originCountry)} onChange={next => setOriginCountry(next.join('|'))} />
                          </div>
                          <div className="space-y-2">
                            <LabelWithTooltip tooltip="Request translated titles and descriptions for this catalog where available. This does not filter titles.">
                              Display Language
                            </LabelWithTooltip>
                            <Select value={tmdbFilters.displayLanguage || NONE_VALUE}
                              onValueChange={value => changeTmdbFilters({ displayLanguage: value === NONE_VALUE ? '' : value })}>
                              <SelectTrigger aria-label="Display language"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NONE_VALUE}>Profile default ({config.language})</SelectItem>
                                {languageOptions.map(option => (
                                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </>
                      ) : (
                        <>
                        <div className="space-y-2">
                          <Label>Original Language</Label>
                          <Select value={originalLanguage || NONE_VALUE} onValueChange={(value) => setOriginalLanguage(value === NONE_VALUE ? '' : value)}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE_VALUE}>Any</SelectItem>
                              {sortedLanguages.map(languageItem => (
                                <SelectItem key={languageItem.iso_639_1} value={languageItem.iso_639_1}>
                                  {(languageItem.english_name || languageItem.name || languageItem.iso_639_1)} ({languageItem.iso_639_1})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Country of Origin</Label>
                          <Select value={originCountry || NONE_VALUE} onValueChange={(value) => setOriginCountry(value === NONE_VALUE ? '' : value)}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE_VALUE}>Any</SelectItem>
                              {sortedCountries.map(country => (
                                <SelectItem key={country.iso_3166_1} value={country.iso_3166_1}>
                                  {(country.english_name || country.iso_3166_1)} ({country.iso_3166_1.toUpperCase()})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        </>
                      )}
                      {catalogType === 'series' && discoverSource === 'tmdb' && (
                        <div className="space-y-2 md:col-span-2">
                          <Label>Regional Appearance (experimental)</Label>
                          <Select value={tmdbFilters.tvRegion || NONE_VALUE} onValueChange={value => {
                            changeTmdbFilters({ tvRegion: value === NONE_VALUE ? '' : value, tvReleaseTypes: '' });
                          }}>
                            <SelectTrigger aria-label="TV release region"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE_VALUE}>Worldwide</SelectItem>
                              {sortedCountries.map(country => (
                                <SelectItem key={country.iso_3166_1} value={country.iso_3166_1}>
                                  {country.english_name || country.iso_3166_1} ({country.iso_3166_1})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {tmdbFilters.tvRegion && (
                            <FilterMultiSelect label="Regional Appearance Type"
                              options={TMDB_MOVIE_RELEASE_TYPE_OPTIONS.filter(item => ['1', '4', '6'].includes(item.value))}
                              value={splitCodes(tmdbFilters.tvReleaseTypes)}
                              onChange={next => changeTmdbFilters({ tvReleaseTypes: next.join('|') })} />
                          )}
                          <p className="text-xs text-muted-foreground">
                            TMDB may ignore release region and type for TV. Use Watch Region for streaming availability.
                          </p>
                        </div>
                      )}
                      {catalogType === 'movie' && discoverSource === 'tmdb' && (
                        <div className="space-y-2">
                          <Label>Release Region (Movies)</Label>
                          <Select value={releaseRegion || NONE_VALUE} onValueChange={(value) => setReleaseRegion(value === NONE_VALUE ? '' : value)}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                            <SelectItem value={NONE_VALUE}>Any</SelectItem>
                            {sortedCountries.map(country => (
                              <SelectItem key={country.iso_3166_1} value={country.iso_3166_1}>
                                {(country.english_name || country.iso_3166_1)} ({country.iso_3166_1.toUpperCase()})
                              </SelectItem>
                            ))}
                          </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        {discoverSource === 'tmdb' ? (
                          <LabelWithTooltip tooltip="Pick the country first. Certification values depend on this country and can differ between regions.">
                            Certification Country
                          </LabelWithTooltip>
                        ) : (
                          <Label>Rating Country</Label>
                        )}
                        <Select
                          value={certificationCountry || NONE_VALUE}
                          onValueChange={(value) => {
                            const next = value === NONE_VALUE ? '' : value;
                            setCertificationCountry(next);
                            setCertificationValue('');
                            setCertificationMode('exact');
                            if (discoverSource === 'tmdb') changeTmdbFilters({ certificationMax: '' });
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_VALUE}>None</SelectItem>
                            {sortedCountries.filter(country => discoverSource === 'tvdb'
                              || references?.certifications?.[country.iso_3166_1]?.length).map(country => (
                              <SelectItem key={country.iso_3166_1} value={country.iso_3166_1}>
                                {(country.english_name || country.iso_3166_1)} ({country.iso_3166_1.toUpperCase()})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        {discoverSource === 'tmdb' ? (
                          <LabelWithTooltip tooltip="Applies the age/content rating for the selected certification country (for example PG-13, R, 15).">
                            Certification
                          </LabelWithTooltip>
                        ) : (
                          <Label>Content Rating</Label>
                        )}
                        {discoverSource === 'tmdb' && (catalogType === 'series' || certificationMode === 'exact') ? (
                          <FilterMultiSelect label="Certification" disabled={!certificationCountry}
                            options={certificationOptions.map(({ certification }) => ({ value: certification, label: certification }))}
                            value={splitCodes(certificationValue)} onChange={next => setCertificationValue(next.join('|'))} />
                        ) : (
                          <Select
                            value={certificationValue || NONE_VALUE}
                            onValueChange={(value) => setCertificationValue(value === NONE_VALUE ? '' : value)}
                            disabled={!certificationCountry}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE_VALUE}>None</SelectItem>
                              {certificationOptions.map(certificationItem => (
                                <SelectItem key={certificationItem.certification} value={certificationItem.certification}>
                                  {certificationItem.certification || certificationItem.meaning}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        {discoverSource === 'tmdb' && catalogType === 'movie' && certificationMode === 'range' && (
                          <Select value={tmdbFilters.certificationMax || NONE_VALUE}
                            onValueChange={value => changeTmdbFilters({ certificationMax: value === NONE_VALUE ? '' : value })}>
                            <SelectTrigger aria-label="Maximum certification"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE_VALUE}>Choose maximum</SelectItem>
                              {certificationOptions.map(item => (
                                <SelectItem key={item.certification} value={item.certification}>{item.certification}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                      {discoverSource === 'tmdb' && catalogType === 'series' && certificationCountry && (
                        <p className="text-xs text-muted-foreground">
                          TV ratings use extra TMDB requests, cached for seven days. Preview checks the first page.
                        </p>
                      )}
                      {discoverSource === 'tmdb' && catalogType === 'movie' && (
                        <div className="space-y-2">
                          <LabelWithTooltip tooltip="Select any number of exact ratings, a minimum, a maximum or an inclusive range.">
                            Filter Mode
                          </LabelWithTooltip>
                          <Select
                            value={certificationMode}
                            onValueChange={(value: typeof certificationMode) => {
                              setCertificationMode(value);
                              setCertificationValue(prev => splitCodes(prev)[0] || '');
                              changeTmdbFilters({ certificationMax: '' });
                            }}
                            disabled={!certificationCountry}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="exact">Any selected rating</SelectItem>
                              <SelectItem value="range">Range</SelectItem>
                              <SelectItem value="lte">Maximum (up to)</SelectItem>
                              <SelectItem value="gte">Minimum (at least)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
            )}
            {(discoverSource === 'tmdb' || discoverSource === 'tvdb') && (
              <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {discoverSource === 'tmdb'
                    ? (catalogType === 'movie' ? 'People, Companies, and Keywords' : 'Companies, Networks, and Keywords')
                    : 'Production Company'}
                </CardTitle>
                <CardDescription>
                  {discoverSource === 'tmdb'
                    ? (catalogType === 'movie'
                        ? 'Search TMDB and add IDs for cast/crew, studios, and keyword filters.'
                        : 'Search TMDB and add IDs for studios, networks, and keyword filters.')
                    : 'Search TVDB companies and add a production company filter.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {discoverSource === 'tmdb' && catalogType === 'movie' && (
                  <div className="space-y-2">
                    <Label>People</Label>
                    <Select value={tmdbFilters.peopleRole} onValueChange={(peopleRole: typeof tmdbFilters.peopleRole) => changeTmdbFilters({ peopleRole })}>
                      <SelectTrigger aria-label="People roles"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="with_people">Cast or crew</SelectItem>
                        <SelectItem value="with_cast">Cast only</SelectItem>
                        <SelectItem value="with_crew">Crew only</SelectItem>
                      </SelectContent>
                    </Select>
                    <div className="space-y-2">
                      <LabelWithTooltip tooltip="OR matches any selected person. AND requires every selected person in the chosen role.">
                        People Match Mode
                      </LabelWithTooltip>
                      <Select value={peopleJoinMode} onValueChange={(value: JoinMode) => setPeopleJoinMode(value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {JOIN_MODE_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <ItemFilter label="People" placeholder="Search cast and crew…" value={selectedPeople}
                      onChange={setSelectedPeople} search={query => searchEntity('person', query)} />
                  </div>
                )}

                <div className="space-y-2">
                  <Label>{discoverSource === 'tmdb' ? 'Companies' : 'Production Company'}</Label>
                  {discoverSource === 'tmdb' && (
                    <div className="space-y-2">
                      <LabelWithTooltip tooltip="OR matches titles from any selected company. AND requires all selected companies to match.">
                        Company Match Mode
                      </LabelWithTooltip>
                      <Select value={companyJoinMode} onValueChange={(value: JoinMode) => setCompanyJoinMode(value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {JOIN_MODE_OPTIONS.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {discoverSource === 'tmdb' ? (
                    <ItemFilterPair group="Companies" search={query => searchEntity('company', query)}
                      include={withCompanies} exclude={withoutCompanies}
                      setInclude={setWithCompanies} setExclude={setWithoutCompanies} />
                  ) : (
                    <ItemFilter label="Production Company" single value={withCompanies.slice(0, 1)}
                      search={query => searchEntity('company', query)} onChange={setWithCompanies} />
                  )}
                </div>

                {discoverSource === 'tmdb' && catalogType === 'series' && (
                  <div className="space-y-2">
                    <Label>Networks</Label>
                    <ItemFilter label="Networks" value={withNetworks} onChange={setWithNetworks}
                      search={query => searchEntity('network', query)} />
                  </div>
                )}

                {discoverSource === 'tmdb' && (
                <div className="space-y-2">
                  <Label>Keywords</Label>
                  <div className="space-y-2">
                    <LabelWithTooltip tooltip="OR returns titles with any selected keyword. AND narrows results to titles containing all selected keywords.">
                      Keyword Match Mode
                    </LabelWithTooltip>
                    <Select value={keywordJoinMode} onValueChange={(value: JoinMode) => setKeywordJoinMode(value)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {JOIN_MODE_OPTIONS.map(option => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <ItemFilterPair group="Keywords" search={query => searchEntity('keyword', query)}
                    include={withKeywords} exclude={withoutKeywords}
                    setInclude={setWithKeywords} setExclude={setWithoutKeywords} />
                </div>
                )}
              </CardContent>
            </Card>
            )}
            
            {discoverSource === 'anilist' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Genres &amp; Tags</CardTitle>
                <CardDescription>
                  Include or exclude AniList genres and tags to fine-tune results.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {isLoadingReferences ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading AniList reference data...
                  </div>
                ) : (
                  <>
                    <TagFilters group="Genres" options={anilistGenreList} include={anilistIncludeGenres}
                      exclude={anilistExcludeGenres} setInclude={setAnilistIncludeGenres} setExclude={setAnilistExcludeGenres} />
                    <TagFilters group="Tags" options={anilistAvailableTags} include={anilistIncludeTags}
                      exclude={anilistExcludeTags} setInclude={setAnilistIncludeTags} setExclude={setAnilistExcludeTags} />
                  </>
                )}
              </CardContent>
            </Card>
            )}

            {discoverSource === 'anilist' && (
              <Card>
              <CardHeader>
                <CardTitle className="text-base">Studio</CardTitle>
                <CardDescription>Search and filter by animation studio.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ItemFilter label="Studios" value={anilistSelectedStudios} onChange={setAnilistSelectedStudios}
                  search={searchStudios} />
              </CardContent>
            </Card>
            )}

            {discoverSource === 'anilist' && (
              <Card className="border-cyan-500/20 bg-cyan-500/5">
                <CardHeader>
                  <CardTitle className="text-base text-cyan-600 dark:text-cyan-400 flex items-center gap-2">
                    <Wand2 className="h-4 w-4" />
                    AniList Advanced Filters
                  </CardTitle>
                  <CardDescription>
                    Apply granular thresholds for scores, length, and release windows.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Row 1: Score & Popularity */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3 rounded-md border bg-background p-3">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Average Score (%)</Label>
                        <span className="font-mono text-xs font-bold text-cyan-600">{anilistScoreRange[0]}% - {anilistScoreRange[1]}%</span>
                      </div>
                      <div className="flex flex-col gap-4">
                        <div className="space-y-1">
                          <p className="text-[10px] text-muted-foreground">Minimum Score</p>
                          <input
                            type="range" min={0} max={100} step={1}
                            value={anilistScoreRange[0]}
                            onChange={(e) => setAnilistScoreRange([Number(e.target.value), anilistScoreRange[1]])}
                            className="w-full accent-cyan-500"
                          />
                          <input
                            type="number" min={0} max={100} step={1}
                            value={anilistScoreRange[0]}
                            onChange={(e) => setAnilistScoreRange([Number(e.target.value), anilistScoreRange[1]])}
                            className="w-16 h-7 text-xs text-center rounded-md border bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] text-muted-foreground">Maximum Score</p>
                          <input
                            type="range" min={0} max={100} step={1}
                            value={anilistScoreRange[1]}
                            onChange={(e) => setAnilistScoreRange([anilistScoreRange[0], Number(e.target.value)])}
                            className="w-full accent-cyan-500"
                          />
                          <input
                            type="number" min={0} max={100} step={1}
                            value={anilistScoreRange[1]}
                            onChange={(e) => setAnilistScoreRange([anilistScoreRange[0], Number(e.target.value)])}
                            className="w-16 h-7 text-xs text-center rounded-md border bg-background"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 rounded-md border bg-background p-3 flex flex-col justify-center">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Min Popularity</Label>
                        <span className="font-mono text-xs font-bold">{anilistPopularityMin.toLocaleString()}</span>
                      </div>
                      <input
                        type="range" min={0} max={50000} step={500}
                        value={anilistPopularityMin}
                        onChange={(e) => setAnilistPopularityMin(Number(e.target.value))}
                        className="w-full accent-primary"
                      />
                      <p className="text-[10px] text-muted-foreground">Minimum number of users who have this in their list.</p>
                    </div>
                  </div>

                  {/* Row 2: Episodes & Duration */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3 rounded-md border bg-background p-3">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Episode Count</Label>
                        <span className="font-mono text-xs font-bold">{anilistEpisodesRange[0]} - {anilistEpisodesRange[1] === 200 ? '200+' : anilistEpisodesRange[1]}</span>
                      </div>
                      <div className="flex flex-col gap-4">
                        <input
                          type="range" min={0} max={200} step={1}
                          value={anilistEpisodesRange[0]}
                          onChange={(e) => setAnilistEpisodesRange([Number(e.target.value), anilistEpisodesRange[1]])}
                          className="w-full accent-primary"
                        />
                        <input
                          type="range" min={0} max={200} step={1}
                          value={anilistEpisodesRange[1]}
                          onChange={(e) => setAnilistEpisodesRange([anilistEpisodesRange[0], Number(e.target.value)])}
                          className="w-full accent-primary"
                        />
                      </div>
                    </div>

                    <div className="space-y-3 rounded-md border bg-background p-3">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Duration (Mins)</Label>
                        <span className="font-mono text-xs font-bold">{anilistDurationRange[0]} - {anilistDurationRange[1]}m</span>
                      </div>
                      <div className="flex flex-col gap-4">
                        <input
                          type="range" min={0} max={180} step={5}
                          value={anilistDurationRange[0]}
                          onChange={(e) => setAnilistDurationRange([Number(e.target.value), anilistDurationRange[1]])}
                          className="w-full accent-primary"
                        />
                        <input
                          type="range" min={0} max={180} step={5}
                          value={anilistDurationRange[1]}
                          onChange={(e) => setAnilistDurationRange([anilistDurationRange[0], Number(e.target.value)])}
                          className="w-full accent-primary"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Start Date Range */}
                  <div className="space-y-3 rounded-md border bg-background p-4">
                    <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Release Date Window</Label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <p className="text-[10px] text-muted-foreground ml-1">From</p>
                        <Input 
                          type="date" 
                          value={anilistStartDateFrom} 
                          onChange={(e) => setAnilistStartDateFrom(e.target.value)}
                          className="h-9"
                        />
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] text-muted-foreground ml-1">To</p>
                        <Input 
                          type="date" 
                          value={anilistStartDateTo} 
                          onChange={(e) => setAnilistStartDateTo(e.target.value)}
                          className="h-9"
                        />
                      </div>
                    </div>
                  </div>
                  
                  {/* Row 4: Toggles */}
                  <div className="flex items-center justify-between p-3 rounded-md border bg-background">
                    <div className="space-y-0.5">
                      <Label>Include Adult Content</Label>
                      <p className="text-[10px] text-muted-foreground">Toggle Hentai/18+ results in this catalog.</p>
                    </div>
                    <Switch 
                      checked={anilistIsAdult} 
                      onCheckedChange={setAnilistIsAdult}
                      className="data-[state=checked]:bg-cyan-500"
                    />
                  </div>
                </CardContent>
              </Card>
            )}

            {discoverSource === 'tmdb' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Streaming and Region</CardTitle>
                <CardDescription>
                  Filter by watch region and watch providers from TMDB.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Availability</Label>
                  <FilterMultiSelect label="Availability" disabled={!watchRegion} options={TMDB_AVAILABILITY}
                    value={splitCodes(tmdbFilters.availability)}
                    onChange={next => changeTmdbFilters({ availability: next.join('|') })} />
                  <p className="text-xs text-muted-foreground">
                    {watchRegion ? 'Choose any combination. Leave empty to allow all types.' : 'Select a watch region to filter by availability.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Watch Region</Label>
                    <Select value={watchRegion || NONE_VALUE} onValueChange={(value) => {
                      const regionValue = value === NONE_VALUE ? '' : value;
                      setWatchRegion(regionValue);
                      if (!regionValue) changeTmdbFilters({ availability: '' });
                      setWatchProviders([]);
                      setWithoutWatchProviders([]);
                    }}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_VALUE}>Any</SelectItem>
                        {sortedRegions.map(region => (
                          <SelectItem key={region.iso_3166_1} value={region.iso_3166_1}>
                            {(region.english_name || region.iso_3166_1)} ({region.iso_3166_1})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <LabelWithTooltip tooltip="OR matches titles available on any selected provider. AND requires availability across all selected providers.">
                      Provider Match Mode
                    </LabelWithTooltip>
                    <Select value={providerJoinMode} onValueChange={(value: JoinMode) => setProviderJoinMode(value)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {JOIN_MODE_OPTIONS.map(option => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {isLoadingProviders && watchRegion ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading providers for selected region...
                  </div>
                ) : watchRegion && (
                  <ItemFilterPair group="Providers" options={providerOptions}
                    include={watchProviders} exclude={withoutWatchProviders}
                    setInclude={setWatchProviders} setExclude={setWithoutWatchProviders} />
                )}
              </CardContent>
            </Card>
            )}

            {discoverSource === 'tmdb' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Numeric and Date Ranges</CardTitle>
                <CardDescription>
                  Apply quality thresholds and date windows.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-3 rounded-md border p-3">
                    <div className="flex items-center justify-between">
                      <Label>Vote Average</Label>
                      <span className="text-xs text-muted-foreground">
                        {voteAverageRange[0].toFixed(1)} - {voteAverageRange[1].toFixed(1)}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Minimum</p>
                        <input
                          type="range"
                          min={0}
                          max={10}
                          step={0.1}
                          value={voteAverageRange[0]}
                          onChange={(event) => handleVoteAverageMinSliderChange(Number(event.target.value))}
                          className="w-full accent-primary"
                        />
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.1}
                          value={voteAverageRange[0]}
                          onChange={(event) => handleVoteAverageMinSliderChange(Number(event.target.value))}
                          className="w-16 h-7 text-xs text-center rounded-md border bg-background"
                        />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Maximum</p>
                        <input
                          type="range"
                          min={0}
                          max={10}
                          step={0.1}
                          value={voteAverageRange[1]}
                          onChange={(event) => handleVoteAverageMaxSliderChange(Number(event.target.value))}
                          className="w-full accent-primary"
                        />
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.1}
                          value={voteAverageRange[1]}
                          onChange={(event) => handleVoteAverageMaxSliderChange(Number(event.target.value))}
                          className="w-16 h-7 text-xs text-center rounded-md border bg-background"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-md border p-3">
                    <div className="flex items-center justify-between">
                      <Label>Vote Count Min</Label>
                      <span className="text-xs text-muted-foreground">
                        {voteCountMin === 0 ? 'Any' : voteCountMin.toLocaleString()}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={MAX_VOTE_COUNT}
                      step={1}
                      value={voteCountMin}
                      onChange={(event) => setVoteCountMin(Number(event.target.value))}
                      className="w-full accent-primary"
                    /><input
                      type="number"
                      min={0}
                      max={MAX_VOTE_COUNT}
                      step={1}
                      value={voteCountMin}
                      onChange={(event) => setVoteCountMin(Number(event.target.value))}
                      className="w-16 h-7 text-xs text-center rounded-md border bg-background"
                    />
                    <p className="text-xs text-muted-foreground">
                      Increase to exclude low-vote titles.
                    </p>
                  </div>

                  <div className="space-y-3 rounded-md border p-3">
                    <div className="flex items-center justify-between">
                      <Label>Runtime (Minutes)</Label>
                      <span className="text-xs text-muted-foreground">
                        {runtimeRange[0]} - {runtimeRange[1]}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {([[0, 60], [90, 120], [150, MAX_RUNTIME_MINUTES], [180, MAX_RUNTIME_MINUTES], [0, MAX_RUNTIME_MINUTES]] as const)
                        .map(([min, max]) => (
                          <Button key={`${min}-${max}`} type="button" size="sm"
                            variant={runtimeRange[0] === min && runtimeRange[1] === max ? 'default' : 'outline'}
                            onClick={() => setRuntimeRange([min, max])}>
                            {max === MAX_RUNTIME_MINUTES ? (min ? `${min}+` : 'Any') : min ? `${min}–${max}` : `Up to ${max}`}
                          </Button>
                        ))}
                    </div>
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Minimum</p>
                        <input
                          type="range"
                          min={0}
                          max={MAX_RUNTIME_MINUTES}
                          step={5}
                          value={runtimeRange[0]}
                          onChange={(event) => handleRuntimeMinSliderChange(Number(event.target.value))}
                          className="w-full accent-primary"
                        />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Maximum</p>
                        <input
                          type="range"
                          min={0}
                          max={MAX_RUNTIME_MINUTES}
                          step={5}
                          value={runtimeRange[1]}
                          onChange={(event) => handleRuntimeMaxSliderChange(Number(event.target.value))}
                          className="w-full accent-primary"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="tmdb-exact-year">{catalogType === 'movie' ? 'Primary Release Year' : 'First Air Year'}</Label>
                    <Input id="tmdb-exact-year" type="number" placeholder="Any year" min={1000} max={9999}
                      value={tmdbFilters.year} onChange={event => changeTmdbFilters({ year: event.target.value })} />
                  </div>
                  {renderYearBound('from')}
                  {renderYearBound('to')}
                  {catalogType === 'series' && (
                    <div className="space-y-2">
                      <Label>TV Time Zone</Label>
                      <Select value={tmdbFilters.timezone || NONE_VALUE}
                        onValueChange={value => changeTmdbFilters({ timezone: value === NONE_VALUE ? '' : value })}>
                        <SelectTrigger aria-label="TV time zone"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE_VALUE}>Profile default ({config.timezone || 'UTC'})</SelectItem>
                          {timezoneOptionsWith(tmdbFilters.timezone).map(option => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {catalogType === 'movie' ? (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label>{releaseTypeNames ? 'Release Presets' : 'Primary Release Presets'}</Label>
                      {releaseTypeNames && (
                        <p className="text-xs text-muted-foreground">Dates of each movie's {releaseTypeNames} release, whenever it first came out.</p>
                      )}
                      <DatePresetPicker value={movieDatePreset} onPick={(preset) => applyDatePreset('movie', preset)} />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <DateRangeEnd
                        id="primary-release-from"
                        label={releaseTypeNames ? 'Release From' : 'Primary Release From'}
                        date={primaryReleaseFrom}
                        days={dateRanges.movie.ends.from}
                        onDate={(date) => setDateEnd('movie', 'from', { date })}
                        onDays={(days) => setDateEnd('movie', 'from', { days })}
                      />
                      <DateRangeEnd
                        id="primary-release-to"
                        label={releaseTypeNames ? 'Release To' : 'Primary Release To'}
                        date={primaryReleaseTo}
                        days={dateRanges.movie.ends.to}
                        onDate={(date) => setDateEnd('movie', 'to', { date })}
                        onDays={(days) => setDateEnd('movie', 'to', { days })}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label>First Air Date Presets</Label>
                      <DatePresetPicker value={seriesDatePreset} onPick={(preset) => applyDatePreset('series', preset)} />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <DateRangeEnd
                        id="first-air-from"
                        label={'First Air Date From'}
                        date={firstAirFrom}
                        days={dateRanges.series.ends.from}
                        onDate={(date) => setDateEnd('series', 'from', { date })}
                        onDays={(days) => setDateEnd('series', 'from', { days })}
                      />
                      <DateRangeEnd
                        id="first-air-to"
                        label={'First Air Date To'}
                        date={firstAirTo}
                        days={dateRanges.series.ends.to}
                        onDate={(date) => setDateEnd('series', 'to', { date })}
                        onDays={(days) => setDateEnd('series', 'to', { days })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Episode Air Date Presets</Label>
                      <p className="text-xs text-muted-foreground">
                        Matches shows with an episode airing in the range, rather than shows that premiered in it.
                      </p>
                      <DatePresetPicker value={airDatePreset} onPick={(preset) => applyDatePreset('airDate', preset)} />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <DateRangeEnd
                        id="air-date-from"
                        label={'Episode Air Date From'}
                        date={airDateFrom}
                        days={dateRanges.airDate.ends.from}
                        onDate={(date) => setDateEnd('airDate', 'from', { date })}
                        onDays={(days) => setDateEnd('airDate', 'from', { days })}
                      />
                      <DateRangeEnd
                        id="air-date-to"
                        label={'Episode Air Date To'}
                        date={airDateTo}
                        days={dateRanges.airDate.ends.to}
                        onDate={(date) => setDateEnd('airDate', 'to', { date })}
                        onDays={(days) => setDateEnd('airDate', 'to', { days })}
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Preview</CardTitle>
                <CardDescription>
                  {activeFilterCount} active filter{activeFilterCount === 1 ? '' : 's'} plus sorting
                  {discoverSource === 'tmdb' ? ' and adult-content rules.' : '.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-md border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground break-all">
                    {JSON.stringify(discoverParamsPreview)}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {showPreview && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm">
                    Preview {previewTotalResults > 0 && `(${previewTotalResults.toLocaleString()} total results)`}
                  </CardTitle>
                  <Button variant="ghost" size="icon" onClick={() => setShowPreview(false)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {isPreviewLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : previewResults.length > 0 ? (
                  <div className="grid grid-cols-4 md:grid-cols-6 gap-3">
                    {previewResults.map((item) => (
                      <div key={item.id} className="space-y-1">
                        {item.poster_path ? (
                          <img
                            src={
                              discoverSource === 'tmdb' && item.poster_path
                                ? `https://image.tmdb.org/t/p/w185${item.poster_path}`
                                : discoverSource === 'tvdb' && item.poster_path && !item.poster_path.startsWith('http')
                                  ? `https://artworks.thetvdb.com${item.poster_path}`
                                  : item.poster_path || ''
                            }
                            alt={item.title}
                            className="w-full aspect-[2/3] object-cover rounded-md bg-muted"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full aspect-[2/3] rounded-md bg-muted flex items-center justify-center">
                            <span className="text-xs text-muted-foreground">No poster</span>
                          </div>
                        )}
                        <p className="text-xs truncate" title={item.title}>{item.title}</p>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          {item.vote_average && <span>⭐ {item.vote_average.toFixed(1)}</span>}
                          {item.score && <span>⭐ {item.score}%</span>}
                          {item.release_date && <span>{item.release_date.substring(0, 4)}</span>}
                          {item.year && !item.release_date && <span>{item.year}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    {discoverSource === 'tmdb' && (tmdbFilters.hideUnknownGenres || tmdbFilters.hideMissingPosters)
                      ? 'No matches in the TMDB pages checked. Try broadening your filters.'
                      : discoverSource === 'tmdb' && catalogType === 'series' && certificationValue
                        ? 'No matches on the first TMDB page. The catalog checks additional pages.'
                        : 'No results found with current filters. Try broadening your criteria.'}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button variant="outline" onClick={handlePreview} disabled={isPreviewLoading}>
            {isPreviewLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            Preview
          </Button>
          <Button
            onClick={handleCreateCatalog}
            disabled={!catalogName.trim() || isSaving}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {editingCatalog ? 'Saving...' : 'Creating...'}
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4 mr-2" />
                {editingCatalog ? 'Save Changes' : 'Build Catalog'}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
      </Dialog>

      <AlertDialog open={showMdblistPreviewConfirm} onOpenChange={setShowMdblistPreviewConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>MDBList Preview</AlertDialogTitle>
            <AlertDialogDescription>
              This preview uses a catalog query that counts against your MDBList plan quota. The results will be cached and reused when browsing in Stremio, so it won't count again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={mdblistPreviewRemember}
              onChange={(e) => setMdblistPreviewRemember(e.target.checked)}
              className="rounded"
            />
            Don't ask again
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setMdblistPreviewRemember(false);
            }}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (mdblistPreviewRemember) {
                localStorage.setItem('mdblist-preview-confirmed', 'true');
              }
              setShowMdblistPreviewConfirm(false);
              setMdblistPreviewRemember(false);
              executeMdblistPreview();
            }}>Proceed</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TooltipProvider>
  );
}
