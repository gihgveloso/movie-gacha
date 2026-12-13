export type Vibe = 'cozy' | 'thriller' | 'mind-bending' | 'tearjerker' | 'adrenaline';

export type Company = 'solo' | 'date' | 'friends';

export type UserStreaming =
  | 'Netflix'
  | 'Prime Video'
  | 'Max'
  | 'Disney+'
  | 'Apple TV+'
  | 'MUBI'
  | 'Paramount+';

export interface Movie {
  id: string;
  title: string;
  year: number;
  runtime: number;
  vibe: Vibe;
  company: Company[];
  providers: string[];
  why: string;
  poster?: string;
  poster_path?: string;
  posterUrl?: string;
  imdbId?: string;
  imdbRating?: number | null;
  overview?: string;
  source?: 'starter' | 'letterboxd' | 'paste' | 'search' | 'screenshot';
  addedAt?: number;
}

export interface WatchedEntry {
  movieId: string;
  movie: Movie;
  watchedAt: number;
  rating: number;
}

export type SpinMode = 'single' | 'double';
export type DurationPref = 'short' | 'normal' | 'epic';
export type AvailabilityPref = 'mine' | 'rent' | 'anywhere';

export interface GachaFilters {
  mode: SpinMode;
  duration: DurationPref | 'any';
  company: Company | 'any';
  vibe: Vibe | 'any';
  availability: AvailabilityPref;
}

export interface SpinResult {
  mode: SpinMode;
  movies: Movie[];
  relaxedNote: string | null;
  capsuleColor: string;
}

export type DisplayFontId = 'fraunces' | 'shrikhand' | 'bagel' | 'silkscreen';
