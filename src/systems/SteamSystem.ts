import { registerPlugin } from '@capacitor/core';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';

export type SteamAchievementId =
  | 'ACH_FIRST_BLOOD'
  | 'ACH_BOSS_SLAYER'
  | 'ACH_FLOOR_3'
  | 'ACH_FLOOR_6'
  | 'ACH_EVERHEART_RESTORED'
  | 'ACH_SOLO_CHAMPION'
  | 'ACH_COOP_CHAMPION'
  | 'ACH_HOARDER'
  | 'ACH_LORE_SEEKER'
  | 'ACH_ITEM_COLLECTOR'
  | 'ACH_JOURNAL_MASTER'
  | 'ACH_SECRET_ARSENAL'
  | 'ACH_PERSISTENT'
  | 'ACH_PINCUSHION'
  | 'ACH_FRUGAL'
  | 'ACH_COLD_HEARTED'
  | 'ACH_PACIFIST'
  | 'ACH_NO_HEAL'
  | 'ACH_SPEEDRUNNER'
  | 'ACH_SOLO_FULL_CLEAR'
  | 'ACH_COOP_FULL_CLEAR';

const DEATH_COUNT_KEY = 'glimmerdeep_total_deaths';
const SPIKE_STAB_COUNT_KEY = 'glimmerdeep_spike_stabs';

const ADMIN_UNLOCK_STORAGE_KEY = 'glimmerdeep_admin_unlock';
const CLOUD_SAVE_FILE = 'glimmerdeep_save_v1.json';
const CLOUD_UPDATED_AT_KEY = 'glimmerdeep_cloud_updated_at_v1';
const CLOUD_SYNC_KEYS = [
  'glimmerdeep_settings_v1',
  'glimmerdeep_tutorial_completed_v1',
  'glimmerdeep_journal_v1',
  'glimmerdeep_selected_avatar',
  'glimmerdeep_selected_pet',
  'glimmerdeep_gamepad_layout',
  'glimmerdeep_signaling_v1',
  'glimmerdeep_total_deaths',
  'glimmerdeep_spike_stabs',
  'glimmerdeep_nyar_history_v1',
  'glimmerdeep_username',
  'glimmerdeep_player_uid_v1',
  'glimmerdeep_admin_unlock',
] as const;

export function hasAdminMasterUnlock(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ADMIN_UNLOCK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function grantAdminMasterUnlock(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ADMIN_UNLOCK_STORAGE_KEY, 'true');
      steamSystem.scheduleCloudSync();
    }
  } catch {
    // ignore storage errors
  }
}

export function isDesktopBuild(): boolean {
  if (hasAdminMasterUnlock()) return true;
  if (import.meta.env.VITE_DESKTOP === 'true') return true;
  if (typeof window !== 'undefined' && window.glimmerdeepDesktop?.isDesktop) return true;
  return false;
}

export function isSteamworksBuild(): boolean {
  if (import.meta.env.VITE_STEAMWORKS === 'true') return true;
  if (typeof window !== 'undefined' && window.glimmerdeepDesktop?.isSteamworks) return true;
  return false;
}

export function isGooglePlayBuild(): boolean {
  return import.meta.env.VITE_GOOGLE_PLAY === 'true';
}

export function isAmazonBuild(): boolean {
  return import.meta.env.VITE_AMAZON === 'true';
}

export function isVegaOsBuild(): boolean {
  return import.meta.env.VITE_VEGA_OS === 'true';
}

// Electron build packaged for the Microsoft Store (GDK); the Expansion Pack is sold through XStore.
export function isMicrosoftStoreBuild(): boolean {
  return typeof window !== 'undefined' && Boolean(window.glimmerdeepDesktop?.isMicrosoftStore);
}

export function isSmartphoneControllerClientBuild(): boolean {
  if (isSteamworksBuild() || isVegaOsBuild() || isKaiOsBuild()) return false;
  if (import.meta.env.VITE_DESKTOP === 'true') return false;
  if (import.meta.env.VITE_ANDROID_TV === 'true') return false;
  if (typeof window !== 'undefined') {
    if (window.glimmerdeepDesktop?.isDesktop) return false;
    if (new URLSearchParams(window.location.search).get('tv') === 'true') return false;
  }
  return true;
}

export function isIapBuild(): boolean {
  return isGooglePlayBuild() || isAmazonBuild() || isVegaOsBuild() || isMicrosoftStoreBuild();
}

interface AmazonIapPlugin {
  hasAvatarDlc(options?: { sku?: string }): Promise<{ unlocked: boolean }>;
  purchaseAvatarDlc(options?: { sku?: string }): Promise<{ unlocked: boolean; cancelled?: boolean }>;
}

const amazonIap = registerPlugin<AmazonIapPlugin>('AmazonIap');

export interface IapPurchaseResult {
  unlocked: boolean;
  cancelled?: boolean;
  error?: string;
}

interface PlayServicesPlugin {
  isAvailable(): Promise<{ available: boolean; authenticated: boolean; billingReady: boolean }>;
  signIn(): Promise<{ authenticated: boolean }>;
  getPlayerName(): Promise<{ name: string | null }>;
  getPlayerId(): Promise<{ id: string | null }>;
  hasAvatarDlc(options?: { sku?: string }): Promise<{ unlocked: boolean }>;
  purchaseAvatarDlc(options?: { sku?: string }): Promise<{ unlocked: boolean; cancelled?: boolean; error?: string }>;
  unlockAchievement(options: { id: string }): Promise<{ ok: boolean }>;
  submitLeaderboardTime(options: { leaderboardId: string; timeMs: number }): Promise<{ ok: boolean }>;
  getLeaderboardData(options: { leaderboardId: string }): Promise<{
    available: boolean;
    bestTimeMs: number | null;
    clears: number;
    entries: Array<{ rank: number; name: string; timeMs: number; isSelf?: boolean }>;
  }>;
  openLeaderboardOverlay(options?: { leaderboardId?: string }): Promise<{ ok: boolean }>;
  cloudReadFile(options: { name: string }): Promise<{ content: string | null }>;
  cloudWriteFile(options: { name: string; content: string }): Promise<{ ok: boolean }>;
}

const playServices = registerPlugin<PlayServicesPlugin>('PlayServices');

let cachedPgsAchMap: Record<string, string> | null = null;
function getPgsAchievementId(id: SteamAchievementId): string {
  if (!cachedPgsAchMap) {
    try {
      const raw = import.meta.env.VITE_PGS_ACHIEVEMENT_MAP;
      cachedPgsAchMap = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      cachedPgsAchMap = {};
    }
  }
  return cachedPgsAchMap[id] || id;
}

export type LeaderboardName = 'Solo Speedrun' | 'Co-op Speedrun' | 'Solo All Runs';

export function encodeSoloRunScore(levelsCleared: number, roomsCleared: number): number {
  const lvls = Math.max(0, Math.floor(levelsCleared));
  const rms = Math.max(0, Math.min(999, Math.floor(roomsCleared)));
  return lvls * 1000 + rms;
}

export function decodeSoloRunScore(score: number): { levelsCleared: number; roomsCleared: number } {
  const safe = Math.max(0, Math.floor(score));
  return {
    levelsCleared: Math.floor(safe / 1000),
    roomsCleared: safe % 1000,
  };
}

function getPgsLeaderboardId(name: LeaderboardName): string {
  if (name === 'Co-op Speedrun') {
    return import.meta.env.VITE_PGS_LB_COOP || '';
  }
  if (name === 'Solo All Runs') {
    return import.meta.env.VITE_PGS_LB_SOLO_ALL_RUNS || '';
  }
  return import.meta.env.VITE_PGS_LB_SOLO || '';
}

function getPlayIapSku(): string {
  return import.meta.env.VITE_AMAZON_IAP_SKU || import.meta.env.VITE_PLAY_IAP_SKU || 'glimmerdeep_expansion';
}

class SteamSystem {
  private unlocked = new Set<string>();
  private _hasAvatarDlc = false;
  private _playerName: string | null = null;
  private _steamId: string | null = null;
  private _currentLobbyId: string | null = null;
  private _cloudSyncTimer: number | null = null;
  private _cloudBeforeUnloadBound = false;

  public getCachedPlayerName(): string | null {
    return this._playerName;
  }

  public getCachedSteamId(): string | null {
    return this._steamId;
  }

  public getCurrentLobbyId(): string | null {
    return this._currentLobbyId;
  }

  public async refreshSteamId(): Promise<string | null> {
    if (!isSteamworksBuild()) return null;
    try {
      const id = await window.glimmerdeepDesktop?.getSteamId();
      if (id) this._steamId = id;
    } catch {
      // ignore
    }
    return this._steamId;
  }

  public async refreshPlayerName(): Promise<string | null> {
    if (isGooglePlayBuild()) {
      try {
        const res = await playServices.getPlayerName();
        if (res?.name && res.name.trim().length > 0) {
          this._playerName = res.name.trim().slice(0, 12);
        }
      } catch {
        // ignore
      }
      return this._playerName;
    }
    if (!isSteamworksBuild()) return null;
    try {
      const name = await window.glimmerdeepDesktop?.getPlayerName();
      if (name && name.trim().length > 0) {
        this._playerName = name.trim().slice(0, 12);
      }
    } catch {
      // ignore
    }
    return this._playerName;
  }

  public isAvatarDlcUnlocked(): boolean {
    // KaiOS has no paid expansion: skins and pets are gated one by one through the lootbox instead.
    if (isKaiOsBuild()) return true;
    if (hasAdminMasterUnlock()) return true;
    return (
      (isSteamworksBuild() || isGooglePlayBuild() || isAmazonBuild() || isVegaOsBuild() || isMicrosoftStoreBuild()) &&
      this._hasAvatarDlc
    );
  }

  public async refreshDlcStatus(): Promise<boolean> {
    if (hasAdminMasterUnlock()) {
      this._hasAvatarDlc = true;
      return true;
    }
    if (isGooglePlayBuild()) {
      try {
        const res = await playServices.hasAvatarDlc({ sku: getPlayIapSku() });
        this._hasAvatarDlc = Boolean(res?.unlocked);
      } catch {
        this._hasAvatarDlc = false;
      }
      return this._hasAvatarDlc;
    }
    if (isAmazonBuild()) {
      try {
        const res = await amazonIap.hasAvatarDlc({ sku: getPlayIapSku() });
        this._hasAvatarDlc = Boolean(res?.unlocked);
      } catch {
        this._hasAvatarDlc = false;
      }
      return this._hasAvatarDlc;
    }
    if (isVegaOsBuild()) {
      try {
        const sku = getPlayIapSku();
        if (typeof window !== 'undefined' && window.vegaIap?.hasEntitlement) {
          this._hasAvatarDlc = Boolean(await window.vegaIap.hasEntitlement(sku));
        } else {
          this._hasAvatarDlc =
            typeof localStorage !== 'undefined' && localStorage.getItem(`glimmerdeep_iap_${sku}`) === 'true';
        }
      } catch {
        this._hasAvatarDlc = false;
      }
      return this._hasAvatarDlc;
    }
    if (isMicrosoftStoreBuild()) {
      try {
        this._hasAvatarDlc = Boolean(await window.glimmerdeepDesktop?.storeHasAvatarDlc?.());
      } catch {
        this._hasAvatarDlc = false;
      }
      return this._hasAvatarDlc;
    }
    if (!isSteamworksBuild()) {
      this._hasAvatarDlc = false;
      return false;
    }
    try {
      this._hasAvatarDlc = Boolean(await window.glimmerdeepDesktop?.hasAvatarDlc());
    } catch {
      this._hasAvatarDlc = false;
    }
    return this._hasAvatarDlc;
  }

  public async purchaseAvatarDlcDetailed(): Promise<IapPurchaseResult> {
    if (hasAdminMasterUnlock()) {
      this._hasAvatarDlc = true;
      return { unlocked: true };
    }
    const sku = getPlayIapSku();
    if (isGooglePlayBuild()) {
      try {
        const res = await playServices.purchaseAvatarDlc({ sku });
        if (res?.unlocked) {
          this._hasAvatarDlc = true;
          return { unlocked: true };
        }
        return {
          unlocked: false,
          cancelled: Boolean(res?.cancelled),
          error: res?.error,
        };
      } catch (err) {
        return {
          unlocked: false,
          error: err instanceof Error ? err.message : 'Google Play Billing error',
        };
      }
    }
    if (isAmazonBuild()) {
      try {
        const res = await amazonIap.purchaseAvatarDlc({ sku });
        if (res?.unlocked) {
          this._hasAvatarDlc = true;
          return { unlocked: true };
        }
        return { unlocked: false, cancelled: Boolean(res?.cancelled) };
      } catch (err) {
        return {
          unlocked: false,
          error: err instanceof Error ? err.message : 'Amazon IAP error',
        };
      }
    }
    if (isVegaOsBuild()) {
      try {
        if (typeof window !== 'undefined' && window.vegaIap?.purchase) {
          const res = await window.vegaIap.purchase(sku);
          if (res?.unlocked) {
            this._hasAvatarDlc = true;
            try {
              localStorage.setItem(`glimmerdeep_iap_${sku}`, 'true');
            } catch {
              // ignore
            }
            return { unlocked: true };
          }
          return { unlocked: false, cancelled: Boolean(res?.cancelled) };
        }
      } catch (err) {
        return {
          unlocked: false,
          error: err instanceof Error ? err.message : 'Vega IAP error',
        };
      }
      return { unlocked: false, error: 'IAP unavailable' };
    }
    if (isMicrosoftStoreBuild()) {
      try {
        const res = await window.glimmerdeepDesktop?.storePurchaseAvatarDlc?.();
        if (res?.unlocked) {
          this._hasAvatarDlc = true;
          return { unlocked: true };
        }
        return { unlocked: false, cancelled: Boolean(res?.cancelled), error: res?.error };
      } catch (err) {
        return {
          unlocked: false,
          error: err instanceof Error ? err.message : 'Microsoft Store error',
        };
      }
    }
    return { unlocked: false, error: 'IAP unavailable' };
  }

  public async purchaseAvatarDlc(): Promise<boolean> {
    const res = await this.purchaseAvatarDlcDetailed();
    return res.unlocked;
  }

  public async unlockAchievement(id: SteamAchievementId): Promise<void> {
    if (this.unlocked.has(id)) return;
    this.unlocked.add(id);
    if (isGooglePlayBuild()) {
      try {
        const pgsId = getPgsAchievementId(id);
        if (pgsId) await playServices.unlockAchievement({ id: pgsId });
      } catch {
        // ignore
      }
      return;
    }
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.unlockAchievement(id);
    } catch {
      // ignore IPC errors
    }
  }

  public async submitSoloClearTime(timeMs: number): Promise<void> {
    if (isGooglePlayBuild()) {
      const lbId = getPgsLeaderboardId('Solo Speedrun');
      if (!lbId || !Number.isFinite(timeMs) || timeMs <= 0) return;
      try {
        await playServices.submitLeaderboardTime({ leaderboardId: lbId, timeMs: Math.max(1, Math.round(timeMs)) });
      } catch {
        // ignore
      }
      return;
    }
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.submitLeaderboardTime('Solo Speedrun', timeMs);
    } catch {
      // ignore IPC errors
    }
  }

  public async submitCoopClearTime(timeMs: number): Promise<void> {
    if (isGooglePlayBuild()) {
      const lbId = getPgsLeaderboardId('Co-op Speedrun');
      if (!lbId || !Number.isFinite(timeMs) || timeMs <= 0) return;
      try {
        await playServices.submitLeaderboardTime({ leaderboardId: lbId, timeMs: Math.max(1, Math.round(timeMs)) });
      } catch {
        // ignore
      }
      return;
    }
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.submitLeaderboardTime('Co-op Speedrun', timeMs);
    } catch {
      // ignore IPC errors
    }
  }

  public async submitSoloRunScore(levelsCleared: number, roomsCleared: number): Promise<void> {
    const score = encodeSoloRunScore(levelsCleared, roomsCleared);
    if (!Number.isFinite(score) || score <= 0) return;
    if (isGooglePlayBuild()) {
      const lbId = getPgsLeaderboardId('Solo All Runs');
      if (!lbId) return;
      try {
        await playServices.submitLeaderboardTime({ leaderboardId: lbId, timeMs: score });
      } catch {
        // ignore
      }
      return;
    }
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.submitLeaderboardScore('Solo All Runs', score);
    } catch {
      // ignore IPC errors
    }
  }

  public async getLeaderboardData(name: LeaderboardName): Promise<{
    available: boolean;
    bestTimeMs: number | null;
    clears: number;
    entries: Array<{ rank: number; name: string; timeMs: number; isSelf?: boolean }>;
    appId: number | null;
  }> {
    if (isGooglePlayBuild()) {
      const lbId = getPgsLeaderboardId(name);
      if (!lbId) return { available: false, bestTimeMs: null, clears: 0, entries: [], appId: null };
      try {
        const res = await playServices.getLeaderboardData({ leaderboardId: lbId });
        if (res) {
          return {
            available: Boolean(res.available),
            bestTimeMs: res.bestTimeMs ?? null,
            clears: res.clears ?? 0,
            entries: Array.isArray(res.entries) ? res.entries : [],
            appId: null,
          };
        }
      } catch {
        // ignore
      }
      return { available: false, bestTimeMs: null, clears: 0, entries: [], appId: null };
    }
    if (!isSteamworksBuild()) {
      return { available: false, bestTimeMs: null, clears: 0, entries: [], appId: null };
    }
    try {
      const res = await window.glimmerdeepDesktop?.getLeaderboardData(name);
      if (res) return res;
    } catch {
      // ignore IPC errors
    }
    return { available: false, bestTimeMs: null, clears: 0, entries: [], appId: null };
  }

  public async openLeaderboardOverlay(name?: LeaderboardName): Promise<boolean> {
    if (isGooglePlayBuild()) {
      try {
        const lbId = name ? getPgsLeaderboardId(name) : '';
        const res = await playServices.openLeaderboardOverlay(lbId ? { leaderboardId: lbId } : undefined);
        return Boolean(res?.ok);
      } catch {
        return false;
      }
    }
    if (!isSteamworksBuild()) return false;
    try {
      return Boolean(await window.glimmerdeepDesktop?.openLeaderboardOverlay());
    } catch {
      return false;
    }
  }

  public recordDeath(): void {
    let total = 0;
    try {
      total = (Number(localStorage.getItem(DEATH_COUNT_KEY)) || 0) + 1;
      localStorage.setItem(DEATH_COUNT_KEY, String(total));
    } catch {
      total = 1;
    }
    if (isSteamworksBuild()) {
      void window.glimmerdeepDesktop?.incrementStat('total_deaths', 1);
      this.scheduleCloudSync();
    }
    if (total >= 100) {
      void this.unlockAchievement('ACH_PERSISTENT');
    }
  }

  public recordSpikeStab(): void {
    let total = 0;
    try {
      total = (Number(localStorage.getItem(SPIKE_STAB_COUNT_KEY)) || 0) + 1;
      localStorage.setItem(SPIKE_STAB_COUNT_KEY, String(total));
    } catch {
      total = 1;
    }
    if (isSteamworksBuild()) {
      void window.glimmerdeepDesktop?.incrementStat('spike_stabs', 1);
      this.scheduleCloudSync();
    }
    if (total >= 50) {
      void this.unlockAchievement('ACH_PINCUSHION');
    }
  }

  public async createLobby(roomId: string, signaling = 'nostr'): Promise<string | null> {
    if (!isSteamworksBuild()) return null;
    try {
      const lobbyId = (await window.glimmerdeepDesktop?.createLobby(roomId, signaling)) ?? null;
      this._currentLobbyId = lobbyId;
      return lobbyId;
    } catch {
      return null;
    }
  }

  public async joinLobbyById(lobbyId: string): Promise<boolean> {
    if (!isSteamworksBuild() || !lobbyId) return false;
    if (this._currentLobbyId === lobbyId) return true;
    try {
      const ok = Boolean(await window.glimmerdeepDesktop?.joinLobbyById(lobbyId));
      if (ok) this._currentLobbyId = lobbyId;
      return ok;
    } catch {
      return false;
    }
  }

  public async isFriend(steamId64: string): Promise<boolean> {
    if (!isSteamworksBuild() || !steamId64) return false;
    try {
      return Boolean(await window.glimmerdeepDesktop?.isFriend(steamId64));
    } catch {
      return false;
    }
  }

  public async addFriend(steamId64: string): Promise<boolean> {
    if (!isSteamworksBuild() || !steamId64) return false;
    try {
      return Boolean(await window.glimmerdeepDesktop?.addFriend(steamId64));
    } catch {
      return false;
    }
  }

  public async updateLobbyState(state: 'lobby' | 'playing' | 'finished', joinable = true): Promise<void> {
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.updateLobbyState(state, joinable);
    } catch {
      // ignore
    }
  }

  public async openInviteDialog(): Promise<void> {
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.openInviteDialog();
    } catch {
      // ignore
    }
  }

  public async leaveLobby(): Promise<void> {
    this._currentLobbyId = null;
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.leaveLobby();
    } catch {
      // ignore
    }
  }

  public async consumePendingInvite(): Promise<{ roomId: string; signaling?: string; lobbyId?: string } | null> {
    if (!isSteamworksBuild()) return null;
    try {
      const res = (await window.glimmerdeepDesktop?.consumePendingInvite()) ?? null;
      if (res?.lobbyId) this._currentLobbyId = res.lobbyId;
      return res;
    } catch {
      return null;
    }
  }

  public onLobbyJoinInvite(
    cb: (data: { roomId: string; signaling?: string; lobbyId?: string }) => void
  ): () => void {
    if (!isSteamworksBuild() || !window.glimmerdeepDesktop?.onLobbyJoinInvite) {
      return () => {};
    }
    return window.glimmerdeepDesktop.onLobbyJoinInvite((data) => {
      if (data?.lobbyId) this._currentLobbyId = data.lobbyId;
      cb(data);
    });
  }

  public async setStat(name: string, value: number): Promise<void> {
    if (!isSteamworksBuild()) return;
    try {
      await window.glimmerdeepDesktop?.setStat(name, value);
    } catch {
      // ignore IPC errors
    }
  }

  public async syncFromCloud(onReload?: () => void): Promise<void> {
    if ((!isSteamworksBuild() && !isGooglePlayBuild()) || typeof localStorage === 'undefined') return;
    if (!this._cloudBeforeUnloadBound && typeof window !== 'undefined') {
      this._cloudBeforeUnloadBound = true;
      window.addEventListener('beforeunload', () => {
        void this.flushCloudSync();
      });
    }
    try {
      let raw: string | null | undefined = null;
      if (isGooglePlayBuild()) {
        const res = await playServices.cloudReadFile({ name: CLOUD_SAVE_FILE });
        raw = res?.content ?? null;
      } else {
        const available = await window.glimmerdeepDesktop?.cloudIsAvailable();
        if (!available) return;
        raw = await window.glimmerdeepDesktop?.cloudReadFile(CLOUD_SAVE_FILE);
      }
      if (raw) {
        const parsed = JSON.parse(raw) as {
          version?: number;
          updatedAt?: number;
          data?: Record<string, string>;
        };
        const cloudData = parsed?.data;
        if (cloudData && typeof cloudData === 'object') {
          const cloudUpdatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
          const localUpdatedAt = Number(localStorage.getItem(CLOUD_UPDATED_AT_KEY)) || 0;

          for (const key of CLOUD_SYNC_KEYS) {
            const cloudVal = cloudData[key];
            if (typeof cloudVal !== 'string') continue;
            const localVal = localStorage.getItem(key);

            if (key === 'glimmerdeep_journal_v1') {
              try {
                const cObj = JSON.parse(cloudVal) as { enemies?: string[]; bosses?: string[]; items?: string[] };
                const lObj = localVal
                  ? (JSON.parse(localVal) as { enemies?: string[]; bosses?: string[]; items?: string[] })
                  : {};
                const merged = {
                  enemies: Array.from(new Set([...(lObj.enemies ?? []), ...(cObj.enemies ?? [])])),
                  bosses: Array.from(new Set([...(lObj.bosses ?? []), ...(cObj.bosses ?? [])])),
                  items: Array.from(new Set([...(lObj.items ?? []), ...(cObj.items ?? [])])),
                };
                localStorage.setItem(key, JSON.stringify(merged));
              } catch {
                if (!localVal) localStorage.setItem(key, cloudVal);
              }
            } else if (key === 'glimmerdeep_total_deaths' || key === 'glimmerdeep_spike_stabs') {
              const mergedNum = Math.max(Number(localVal) || 0, Number(cloudVal) || 0);
              if (mergedNum > 0) localStorage.setItem(key, String(mergedNum));
            } else if (key === 'glimmerdeep_tutorial_completed_v1') {
              if (localVal === '1' || cloudVal === '1') localStorage.setItem(key, '1');
            } else if (key === 'glimmerdeep_admin_unlock') {
              if (localVal === 'true' || cloudVal === 'true') localStorage.setItem(key, 'true');
            } else if (key === 'glimmerdeep_nyar_history_v1') {
              try {
                const cArr = JSON.parse(cloudVal);
                const lArr = localVal ? JSON.parse(localVal) : [];
                if (Array.isArray(cArr) && Array.isArray(lArr)) {
                  localStorage.setItem(key, JSON.stringify(Array.from(new Set([...lArr, ...cArr]))));
                } else if (!localVal) {
                  localStorage.setItem(key, cloudVal);
                }
              } catch {
                if (!localVal) localStorage.setItem(key, cloudVal);
              }
            } else if (localVal === null || cloudUpdatedAt >= localUpdatedAt) {
              localStorage.setItem(key, cloudVal);
            }
          }

          if (cloudUpdatedAt > localUpdatedAt) {
            localStorage.setItem(CLOUD_UPDATED_AT_KEY, String(cloudUpdatedAt));
          }
        }
      }
      onReload?.();
      await this.syncToCloud();
    } catch {
      // ignore cloud sync errors
    }
  }

  public async syncToCloud(): Promise<boolean> {
    if ((!isSteamworksBuild() && !isGooglePlayBuild()) || typeof localStorage === 'undefined') return false;
    try {
      if (!isGooglePlayBuild()) {
        const available = await window.glimmerdeepDesktop?.cloudIsAvailable();
        if (!available) return false;
      }
      const data: Record<string, string> = {};
      for (const key of CLOUD_SYNC_KEYS) {
        const val = localStorage.getItem(key);
        if (val !== null) {
          data[key] = val;
        }
      }
      const now = Date.now();
      localStorage.setItem(CLOUD_UPDATED_AT_KEY, String(now));
      const payload = JSON.stringify({
        version: 1,
        updatedAt: now,
        data,
      });
      if (isGooglePlayBuild()) {
        const res = await playServices.cloudWriteFile({ name: CLOUD_SAVE_FILE, content: payload });
        return Boolean(res?.ok);
      }
      return Boolean(await window.glimmerdeepDesktop?.cloudWriteFile(CLOUD_SAVE_FILE, payload));
    } catch {
      return false;
    }
  }

  public scheduleCloudSync(): void {
    if ((!isSteamworksBuild() && !isGooglePlayBuild()) || typeof window === 'undefined') return;
    if (this._cloudSyncTimer !== null) {
      window.clearTimeout(this._cloudSyncTimer);
    }
    this._cloudSyncTimer = window.setTimeout(() => {
      this._cloudSyncTimer = null;
      void this.syncToCloud();
    }, 250);
  }

  public async flushCloudSync(): Promise<void> {
    if (this._cloudSyncTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this._cloudSyncTimer);
      this._cloudSyncTimer = null;
    }
    await this.syncToCloud();
  }
}

export const steamSystem = new SteamSystem();
