export const DEFAULT_USERNAME = 'Wanderer';

// Player-typed usernames: only letters, digits, spaces, underscores and dashes survive, leading/trailing spaces are
// clipped, and a name without at least one letter or digit falls back. Names supplied by a game service (Steam,
// Google Play Games) are used as-is and must not go through this.
export function sanitizeUsername(raw: string | null | undefined, fallback = DEFAULT_USERNAME): string {
  const cleaned = (raw ?? '').replace(/[^a-zA-Z0-9 _-]/g, '').replace(/^ +| +$/g, '');
  return /[a-zA-Z0-9]/.test(cleaned) ? cleaned : fallback;
}
