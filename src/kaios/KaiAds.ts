import type Phaser from 'phaser';
import { SoundSystem } from '../audio/SoundSystem';
import { isKaiOsBuild } from './KaiOsBuild';
import { setKaiOsInputSuspended } from './KaiOsInput';

interface KaiAd {
  call(method: 'display'): void;
  on(event: 'click' | 'close' | 'display', handler: () => void): void;
}

interface KaiAdConfig {
  publisher: string;
  app: string;
  slot: string;
  test: 0 | 1;
  timeout: number;
  onerror: (code: unknown) => void;
  onready: (ad: KaiAd) => void;
}

type GetKaiAd = (config: KaiAdConfig) => void;

const APP_NAME = 'Glimmerdeep';
const REQUEST_TIMEOUT_MS = 8000;
// If the SDK never reports the ad closing (e.g. the player followed a link), unfreeze the game anyway.
const DISPLAY_SAFETY_MS = 120_000;
const DISPLAY_START_TIMEOUT_MS = 10_000;

function getSdk(): GetKaiAd | null {
  const fn = (window as unknown as { getKaiAd?: GetKaiAd }).getKaiAd;
  return typeof fn === 'function' ? fn : null;
}

class KaiAdsManager {
  private game: Phaser.Game | null = null;
  private preloaded: KaiAd | null = null;
  private preloading = false;
  private showing = false;

  public attach(game: Phaser.Game): void {
    this.game = game;
  }

  private get publisher(): string {
    return ((import.meta.env.VITE_KAIADS_PUBLISHER_ID as string | undefined) ?? '').trim();
  }

  private request(slot: string, timeoutMs: number): Promise<KaiAd | null> {
    const sdk = getSdk();
    if (!isKaiOsBuild() || !sdk || !this.publisher) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      const settle = (ad: KaiAd | null) => {
        if (settled) return;
        settled = true;
        resolve(ad);
      };
      try {
        sdk({
          publisher: this.publisher,
          app: APP_NAME,
          slot,
          test: import.meta.env.VITE_KAIADS_TEST === '1' ? 1 : 0,
          timeout: timeoutMs,
          onerror: () => settle(null),
          onready: (ad) => settle(ad),
        });
      } catch {
        settle(null);
      }
      window.setTimeout(() => settle(null), timeoutMs + 1000);
    });
  }

  // Requests the next fullscreen ad in the background so it can be shown instantly at a natural break.
  public preload(slot = 'game_end'): void {
    if (this.preloaded || this.preloading || this.showing) return;
    this.preloading = true;
    void this.request(slot, REQUEST_TIMEOUT_MS).then((ad) => {
      this.preloading = false;
      this.preloaded = ad;
    });
  }

  // Resolves once the ad has been closed, or immediately when no ad could be shown.
  public async showFullscreen(slot: string): Promise<void> {
    if (this.showing) return;
    this.showing = true;
    try {
      const ad = this.preloaded ?? (await this.request(slot, REQUEST_TIMEOUT_MS));
      this.preloaded = null;
      if (ad) await this.display(ad);
    } finally {
      this.showing = false;
    }
  }

  private display(ad: KaiAd): Promise<void> {
    return new Promise((resolve) => {
      let finished = false;
      let clicked = false;
      let safetyTimer = 0;
      let displayTimer = 0;

      const finish = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(safetyTimer);
        window.clearTimeout(displayTimer);
        document.removeEventListener('visibilitychange', onVisibility);
        setKaiOsInputSuspended(false);
        SoundSystem.resumeMusicAfterAd();
        if (this.game) {
          this.game.loop.resume();
          this.game.resume();
        }
        resolve();
      };
      // Following the ad's link leaves the app; returning to it ends the ad.
      const onVisibility = () => {
        if (clicked && !document.hidden) finish();
      };

      setKaiOsInputSuspended(true);
      SoundSystem.pauseMusicForAd();
      if (this.game) {
        this.game.loop.pause();
        this.game.pause();
      }
      document.addEventListener('visibilitychange', onVisibility);
      safetyTimer = window.setTimeout(finish, DISPLAY_SAFETY_MS);

      ad.on('click', () => {
        clicked = true;
      });
      ad.on('display', () => {
        window.clearTimeout(displayTimer);
      });
      ad.on('close', finish);
      // An ad that never reports being displayed must not leave the game frozen.
      displayTimer = window.setTimeout(finish, DISPLAY_START_TIMEOUT_MS);
      try {
        ad.call('display');
      } catch {
        finish();
      }
    });
  }
}

export const kaiAds = new KaiAdsManager();
