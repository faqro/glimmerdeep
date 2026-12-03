import Phaser from 'phaser';
import splashUrl from '../assets/splash.webp';
import splashTvUrl from '../assets/splash-tv.webp';
import { PixelArtGenerator } from '../assets/PixelArtGenerator';
import { addOutlinedPixelText, addPixelText, registerPixelFont } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { kaiAds } from '../kaios/KaiAds';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { inputSystem } from '../systems/InputSystem';
import { JournalSystem } from '../systems/JournalSystem';
import { settingsSystem } from '../systems/SettingsSystem';
import { steamSystem } from '../systems/SteamSystem';
import { isWideTvLayout } from '../utils/TvLayout';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    this.load.image('menu_splash', isWideTvLayout() ? splashTvUrl : splashUrl);
  }

  create(): void {
    const gen = new PixelArtGenerator(this);
    gen.generateAll();
    registerPixelFont(this);
    SoundSystem.startMusic();
    void steamSystem.refreshPlayerName();
    void steamSystem.refreshSteamId();
    void steamSystem.refreshDlcStatus();

    const syncPromise = steamSystem.syncFromCloud(() => {
      settingsSystem.reloadFromStorage();
      JournalSystem.reloadFromStorage();
      inputSystem.reloadFromStorage();
    });
    const timeoutPromise = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 1500);
    });
    const ready = Promise.race([syncPromise, timeoutPromise]).then(async () => {
      if (isKaiOsBuild()) {
        this.showKaiOsLoading();
        await kaiAds.showFullscreen('launch');
      }
    });
    void ready.finally(() => {
      if (this.scene.isActive('BootScene')) {
        this.scene.start('MenuScene');
      }
    });
  }

  // The launch ad can take a few seconds to arrive, so show the title art instead of a black screen.
  private showKaiOsLoading(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const splash = this.add.image(w / 2, h / 2, 'menu_splash');
    splash.setScale(Math.max(w / splash.width, h / splash.height));
    this.add.rectangle(w / 2, h / 2, w, h, 0x000000, 0.65);
    addOutlinedPixelText(this, w / 2, h / 2 - 40, 'GLIMMERDEEP', 24, 0xffffff, 0x000000, 0.5, 0);
    addPixelText(this, w / 2, h / 2 + 10, 'LOADING...', 8, 0xb8a1ff, 0.5, 0.5);
  }
}
