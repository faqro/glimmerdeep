const STORAGE_KEY = 'glimmerdeep_kaios_progress_v1';

export const KAIOS_DEFAULT_SKIN_ID = 'lavender';
export const LOOTBOX_GAMES_REQUIRED = 5;
export const LOOTBOX_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
// A fullscreen ad follows every Nth finished game (KaiAds asks for five sessions between ads).
export const GAMES_PER_AD = 5;

interface KaiOsProgress {
  skins: string[];
  pets: string[];
  gamesSinceLootbox: number;
  gamesSinceAd: number;
  lastLootboxAt: number;
}

function defaults(): KaiOsProgress {
  return { skins: [], pets: [], gamesSinceLootbox: 0, gamesSinceAd: 0, lastLootboxAt: 0 };
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function load(): KaiOsProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults();
    const parsed = JSON.parse(raw) as Partial<KaiOsProgress>;
    return {
      skins: stringList(parsed.skins),
      pets: stringList(parsed.pets),
      gamesSinceLootbox: count(parsed.gamesSinceLootbox),
      gamesSinceAd: count(parsed.gamesSinceAd),
      lastLootboxAt: count(parsed.lastLootboxAt),
    };
  } catch {
    return defaults();
  }
}

function save(progress: KaiOsProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage errors
  }
}

export function isSkinUnlocked(id: string): boolean {
  return id === KAIOS_DEFAULT_SKIN_ID || load().skins.includes(id);
}

export function isPetUnlocked(id: string): boolean {
  return load().pets.includes(id);
}

export function unlockSkin(id: string): void {
  const progress = load();
  if (!progress.skins.includes(id)) progress.skins.push(id);
  save(progress);
}

export function unlockPet(id: string): void {
  const progress = load();
  if (!progress.pets.includes(id)) progress.pets.push(id);
  save(progress);
}

export interface LootboxProgress {
  gamesPlayed: number;
  gamesRequired: number;
  msUntilNextWeek: number;
}

export function getLootboxProgress(now = Date.now()): LootboxProgress {
  const progress = load();
  let msUntilNextWeek = 0;
  if (progress.lastLootboxAt > 0) {
    const elapsed = now - progress.lastLootboxAt;
    // A clock set earlier than the last opening restarts the cooldown instead of granting a free box.
    msUntilNextWeek = elapsed < 0 ? LOOTBOX_COOLDOWN_MS : Math.max(0, LOOTBOX_COOLDOWN_MS - elapsed);
  }
  return {
    gamesPlayed: progress.gamesSinceLootbox,
    gamesRequired: LOOTBOX_GAMES_REQUIRED,
    msUntilNextWeek,
  };
}

export function markLootboxOpened(now = Date.now()): void {
  const progress = load();
  progress.lastLootboxAt = now;
  progress.gamesSinceLootbox = 0;
  save(progress);
}

// Records a finished game (solo or online). Returns true when a fullscreen ad is due after it.
export function recordGameFinished(): boolean {
  const progress = load();
  progress.gamesSinceLootbox += 1;
  progress.gamesSinceAd += 1;
  const adDue = progress.gamesSinceAd >= GAMES_PER_AD;
  if (adDue) progress.gamesSinceAd = 0;
  save(progress);
  return adDue;
}

// True when the next finished game will trigger an ad (used to preload it ahead of time).
export function isAdDueAfterNextGame(): boolean {
  return load().gamesSinceAd + 1 >= GAMES_PER_AD;
}
