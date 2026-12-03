import { ALL_SELECTABLE_AVATARS } from '../data/palettes';
import { ALL_PETS } from '../data/pets';
import {
  getLootboxProgress,
  isPetUnlocked,
  isSkinUnlocked,
  LootboxProgress,
  markLootboxOpened,
  unlockPet,
  unlockSkin,
} from './KaiOsProgress';

export interface LootboxReward {
  kind: 'skin' | 'pet';
  id: string;
  label: string;
}

export type LootboxStatus =
  | { state: 'ready'; progress: LootboxProgress }
  | { state: 'need_games'; progress: LootboxProgress }
  | { state: 'cooldown'; progress: LootboxProgress }
  | { state: 'empty'; progress: LootboxProgress };

function getLockedRewards(): LootboxReward[] {
  const skins = ALL_SELECTABLE_AVATARS.filter((a) => !isSkinUnlocked(a.id)).map<LootboxReward>((a) => ({
    kind: 'skin',
    id: a.id,
    label: a.label,
  }));
  const pets = ALL_PETS.filter((p) => !isPetUnlocked(p.id)).map<LootboxReward>((p) => ({
    kind: 'pet',
    id: p.id,
    label: p.name.toUpperCase(),
  }));
  return [...skins, ...pets];
}

export function getLootboxStatus(now = Date.now()): LootboxStatus {
  const progress = getLootboxProgress(now);
  if (getLockedRewards().length === 0) return { state: 'empty', progress };
  if (progress.msUntilNextWeek > 0) return { state: 'cooldown', progress };
  if (progress.gamesPlayed < progress.gamesRequired) return { state: 'need_games', progress };
  return { state: 'ready', progress };
}

// Unlocks a random skin or pet the player does not own yet; null when the box cannot be opened.
export function openLootbox(): LootboxReward | null {
  if (getLootboxStatus().state !== 'ready') return null;
  const pool = getLockedRewards();
  const reward = pool[Math.floor(Math.random() * pool.length)];
  if (reward.kind === 'skin') unlockSkin(reward.id);
  else unlockPet(reward.id);
  markLootboxOpened();
  return reward;
}
