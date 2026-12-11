import Phaser from 'phaser';
import { addPixelText } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { addScreenBackdrop, setupMenuViewport } from '../utils/TvLayout';

export type ControllerPromptTarget = 'solo' | 'create' | 'join';

// Remembered for the lifetime of the page, so the prompt returns after the app is closed and reopened.
let controllerPromptAcknowledged = false;

export function isControllerPromptAcknowledged(): boolean {
  return controllerPromptAcknowledged;
}

export function isGamepadAvailable(): boolean {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
  return Array.from(navigator.getGamepads()).some((p) => p?.connected);
}

function isAnyGamepadInput(): boolean {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
  return Array.from(navigator.getGamepads()).some(
    (p) => p?.connected && (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.6))
  );
}

export class ControllerPromptScene extends Phaser.Scene {
  private target: ControllerPromptTarget = 'solo';
  private done = false;
  private createdAtMs = 0;

  constructor() {
    super({ key: 'ControllerPromptScene' });
  }

  init(data: { target?: ControllerPromptTarget }): void {
    this.target = data?.target ?? 'solo';
    this.done = false;
  }

  create(): void {
    setupMenuViewport(this, true);
    this.createdAtMs = performance.now();
    addScreenBackdrop(this, 0x0e0c21);

    const cx = 180;
    this.drawGamepad(cx, 100);
    addPixelText(
      this,
      cx,
      166,
      'Connect a controller or press SPACE to play with keyboard and mouse.',
      8,
      0xb8a1ff,
      0.5,
      0.5,
      300
    );

    const btnY = 232;
    const bg = this.add.image(cx, btnY, 'ui_btn_hover').setDisplaySize(120, 22);
    const txt = addPixelText(this, cx, btnY, 'GO BACK', 8, 0xffe066, 0.5, 0.5);
    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.goBack());
    txt.setTint(0xffe066);

    const kb = this.input.keyboard;
    kb?.on('keydown', (ev: KeyboardEvent) => {
      if (this.isEarly()) return;
      if (ev.code === 'Space' || ev.key === ' ') {
        this.proceed();
      } else if (
        ev.key === 'Escape' ||
        ev.key === 'GoBack' ||
        ev.key === 'BrowserBack' ||
        ev.key === 'Enter' ||
        ev.key === 'Select' ||
        ev.key === 'Accept'
      ) {
        this.goBack();
      }
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => kb?.removeAllListeners('keydown'));
  }

  update(): void {
    if (!this.isEarly() && (isGamepadAvailable() || isAnyGamepadInput())) this.proceed();
  }

  private isEarly(): boolean {
    return performance.now() - this.createdAtMs < 250;
  }

  private proceed(): void {
    if (this.done) return;
    this.done = true;
    controllerPromptAcknowledged = true;
    SoundSystem.playPickup();
    this.scene.start('MenuScene', { resumeAction: this.target });
  }

  private goBack(): void {
    if (this.done) return;
    this.done = true;
    SoundSystem.playHit();
    this.scene.start('MenuScene');
  }

  private drawGamepad(x: number, y: number): void {
    const g = this.add.graphics();
    g.fillStyle(0x2c2557, 1);
    g.fillRoundedRect(x - 50, y - 22, 100, 44, 14);
    g.fillCircle(x - 38, y + 14, 16);
    g.fillCircle(x + 38, y + 14, 16);
    g.lineStyle(2, 0x9d8ce0, 1);
    g.strokeRoundedRect(x - 50, y - 22, 100, 44, 14);
    g.fillStyle(0x0e0c21, 1);
    g.fillRect(x - 34, y - 6, 16, 4);
    g.fillRect(x - 28, y - 12, 4, 16);
    g.fillStyle(0x66ffd9, 1);
    g.fillCircle(x + 26, y - 10, 3);
    g.fillStyle(0xf49ac1, 1);
    g.fillCircle(x + 34, y - 2, 3);
    g.fillStyle(0xffe066, 1);
    g.fillCircle(x + 18, y - 2, 3);
    g.fillStyle(0xb8a1ff, 1);
    g.fillCircle(x + 26, y + 6, 3);
    g.fillStyle(0x0e0c21, 1);
    g.fillCircle(x - 14, y + 8, 5);
    g.fillCircle(x + 12, y + 10, 5);
  }
}
