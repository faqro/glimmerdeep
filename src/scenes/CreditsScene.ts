import Phaser from 'phaser';
import { addOutlinedPixelText, addPixelText } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { kaiAds } from '../kaios/KaiAds';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { recordGameFinished } from '../kaios/KaiOsProgress';
import { net } from '../systems/MultiplayerSystem';
import { getMenuViewportWidth, setupMenuViewport } from '../utils/TvLayout';

interface CreditLine {
  text: string;
  size: number;
  color: number;
  borderColor?: number;
  holdMs: number;
}

const CREDIT_LINES: CreditLine[] = [
  { text: 'Written by Faraaz Jan', size: 10, color: 0xffffff, holdMs: 2800 },
  { text: 'Developed by Faraaz Jan', size: 10, color: 0xffffff, holdMs: 2800 },
  { text: 'Created using Phaser', size: 10, color: 0xffffff, holdMs: 2800 },
  { text: 'Multiplayer by Trystero', size: 10, color: 0xffffff, holdMs: 2800 },
  {
    text: 'Music licensed from MOJI, NearTheAtmosphere, and David Renda',
    size: 8,
    color: 0xffffff,
    holdMs: 3000,
  },
  {
    text: 'Audio licensed from Vsessa, SolarPhasing, jeckkech, and Electrobuz',
    size: 8,
    color: 0xffffff,
    holdMs: 3000,
  },
  { text: 'GLIMMERDEEP', size: 24, color: 0xffffff, borderColor: 0x000000, holdMs: 5600 },
];

export class CreditsScene extends Phaser.Scene {
  // A finished (victorious) run counts as a game end; its ad waits for the credits to roll out.
  private adDue = false;

  constructor() {
    super({ key: 'CreditsScene' });
  }

  create(): void {
    setupMenuViewport(this, 'center');
    if (isKaiOsBuild()) this.cameras.main.setBackgroundColor(0x000000);
    this.adDue = isKaiOsBuild() && recordGameFinished();
    SoundSystem.stopBossEvilLaughLoop();
    SoundSystem.setMusicTrack('credits');

    net.onLobbyUpdate = undefined;
    net.onGameStart = undefined;
    net.onRemotePlayerState = undefined;
    net.onWorldSync = undefined;
    net.onRoomSync = undefined;
    net.onRemoteAttack = undefined;
    net.onRemoteInteract = undefined;
    net.onPeerJoined = undefined;
    net.onPeerLeft = undefined;

    this.add.rectangle(180, 135, getMenuViewportWidth(), 270, 0x000000);

    this.showLine(0);
  }

  private showLine(index: number): void {
    if (index >= CREDIT_LINES.length) {
      this.time.delayedCall(500, async () => {
        net.disconnect();
        SoundSystem.setMusicTrack('menu');
        if (this.adDue) await kaiAds.showFullscreen('game_end');
        this.scene.start('MenuScene');
      });
      return;
    }

    const line = CREDIT_LINES[index];
    const wrapW = isKaiOsBuild() ? 220 : 300;
    const targets =
      line.borderColor !== undefined
        ? addOutlinedPixelText(this, 180, 135, line.text, line.size, line.color, line.borderColor, 0.5, 0.5, wrapW).texts
        : [addPixelText(this, 180, 135, line.text, line.size, line.color, 0.5, 0.5, wrapW)];
    for (const t of targets) t.setAlpha(0);

    this.tweens.add({
      targets,
      alpha: 1,
      duration: 800,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.time.delayedCall(line.holdMs, () => {
          this.tweens.add({
            targets,
            alpha: 0,
            duration: 800,
            ease: 'Sine.easeInOut',
            onComplete: () => {
              for (const t of targets) t.destroy();
              this.time.delayedCall(350, () => {
                this.showLine(index + 1);
              });
            },
          });
        });
      },
    });
  }
}
