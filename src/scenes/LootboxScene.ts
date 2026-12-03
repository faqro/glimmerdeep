import Phaser from 'phaser';
import { addPixelText } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { getPetById, PET_STORAGE_KEY } from '../data/pets';
import { getLootboxStatus, LootboxReward, openLootbox } from '../kaios/KaiOsLootbox';
import { NavDir, VirtualButton } from '../mobile/MobileInput';
import { inputSystem } from '../systems/InputSystem';
import { addScreenBackdrop, setupMenuViewport } from '../utils/TvLayout';
import { AVATAR_STORAGE_KEY } from './SkinScene';

interface ButtonDef {
  label: string;
  onClick: () => void;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function formatWait(ms: number): string {
  if (ms >= DAY_MS) {
    const days = Math.floor(ms / DAY_MS);
    const hours = Math.floor((ms % DAY_MS) / HOUR_MS);
    return `${days}D ${hours}H`;
  }
  if (ms >= HOUR_MS) {
    const hours = Math.floor(ms / HOUR_MS);
    const minutes = Math.floor((ms % HOUR_MS) / 60000);
    return `${hours}H ${minutes}M`;
  }
  return `${Math.max(1, Math.ceil(ms / 60000))}M`;
}

// Weekly lootbox (KaiOS build): unlocks one random skin or pet the player does not own yet.
export class LootboxScene extends Phaser.Scene {
  private busy = false;
  private focusIdx = 0;
  private buttons: Array<{ bg: Phaser.GameObjects.Image; txt: Phaser.GameObjects.BitmapText; onClick: () => void }> = [];
  private dynamic: Phaser.GameObjects.GameObject[] = [];
  private chest?: Phaser.GameObjects.Image;
  private textY = 150;
  private unsubNav?: () => void;
  private unsubBtn?: () => void;

  constructor() {
    super({ key: 'LootboxScene' });
  }

  create(): void {
    setupMenuViewport(this, true);
    this.busy = false;
    this.buttons = [];
    this.dynamic = [];

    const w = this.scale.width;
    const h = this.scale.height;
    addScreenBackdrop(this, 0x0e0c21);
    addPixelText(this, 8, 14, 'LOOTBOX', 16, 0xf49ac1, 0, 0.5);
    this.add.rectangle(w / 2, (34 + h - 40) / 2, w - 8, h - 74, 0x181430).setStrokeStyle(2, 0x5d4e9e);
    this.add
      .image(w / 2, 92, 'glow_soft')
      .setScale(2.4)
      .setTint(0xffd166)
      .setAlpha(0.2)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.unsubNav = inputSystem.onNav((dir) => this.handleNav(dir));
    this.unsubBtn = inputSystem.onButton((btn) => this.handleButton(btn));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubNav?.();
      this.unsubBtn?.();
    });

    this.showStatus();
  }

  private clearDynamic(): void {
    for (const obj of this.dynamic) obj.destroy();
    this.dynamic = [];
    this.buttons = [];
    this.chest = undefined;
    this.textY = 150;
  }

  // Lines flow downward from the chest, so wrapped text never overlaps the next line.
  private text(value: string, color: number, size = 8): void {
    const t = addPixelText(this, this.scale.width / 2, this.textY, value, size, color, 0.5, 0, this.scale.width - 24);
    this.dynamic.push(t);
    this.textY += t.height + 6;
  }

  private setButtons(defs: ButtonDef[]): void {
    const gap = 112;
    const y = this.scale.height - 18;
    const startX = this.scale.width / 2 - ((defs.length - 1) * gap) / 2;
    defs.forEach((def, i) => {
      const x = startX + i * gap;
      const bg = this.add.image(x, y, 'ui_btn').setDisplaySize(104, 18);
      const txt = addPixelText(this, x, y, def.label, 8, 0xffffff, 0.5, 0.5);
      bg.setInteractive({ useHandCursor: true }).on('pointerdown', def.onClick);
      this.dynamic.push(bg, txt);
      this.buttons.push({ bg, txt, onClick: def.onClick });
    });
    this.focusIdx = 0;
    this.refreshFocus();
  }

  private refreshFocus(): void {
    this.buttons.forEach((b, i) => {
      const focused = i === this.focusIdx;
      b.bg.setTexture(focused ? 'ui_btn_hover' : 'ui_btn');
      b.txt.setTint(focused ? 0xffe066 : 0xffffff);
    });
  }

  private goBack = (): void => {
    SoundSystem.playHit();
    this.scene.start('MenuScene');
  };

  private showStatus(): void {
    this.clearDynamic();
    const status = getLootboxStatus();
    this.chest = this.add.image(this.scale.width / 2, 92, 'kaios_chest').setScale(4);
    this.dynamic.push(this.chest);

    const { progress } = status;
    const gamesLine = `GAMES PLAYED: ${Math.min(progress.gamesPlayed, progress.gamesRequired)} / ${progress.gamesRequired}`;
    switch (status.state) {
      case 'ready':
        this.text('YOUR LOOTBOX IS READY!', 0xffe066);
        this.text('OPEN IT TO UNLOCK A RANDOM SKIN OR PET', 0xb8a1ff);
        this.setButtons([
          { label: 'OPEN', onClick: () => this.open() },
          { label: 'BACK', onClick: this.goBack },
        ]);
        return;
      case 'empty':
        this.chest.setTint(0x6c5bb3);
        this.text('EVERYTHING UNLOCKED!', 0x66ffd9);
        this.text('NO MORE SKINS OR PETS TO FIND', 0xb8a1ff);
        break;
      case 'cooldown':
        this.chest.setTint(0x6c5bb3);
        this.text(`NEXT LOOTBOX IN ${formatWait(progress.msUntilNextWeek)}`, 0xffe066);
        this.text('ONE LOOTBOX CAN BE OPENED PER WEEK', 0xb8a1ff);
        this.text(gamesLine, 0x6ef3ff);
        break;
      case 'need_games':
        this.chest.setTint(0x6c5bb3);
        this.text(`PLAY ${progress.gamesRequired} GAMES TO EARN A LOOTBOX`, 0xffe066);
        this.text('SOLO AND ONLINE GAMES BOTH COUNT', 0xb8a1ff);
        this.text(gamesLine, 0x6ef3ff);
        break;
    }
    this.setButtons([{ label: 'BACK', onClick: this.goBack }]);
  }

  private open(): void {
    if (this.busy) return;
    const reward = openLootbox();
    if (!reward) {
      this.showStatus();
      return;
    }
    this.busy = true;
    SoundSystem.playPickup();
    for (const b of this.buttons) {
      b.bg.setVisible(false);
      b.txt.setVisible(false);
    }
    if (!this.chest) return;
    this.tweens.add({
      targets: this.chest,
      angle: { from: -8, to: 8 },
      duration: 70,
      yoyo: true,
      repeat: 9,
      onComplete: () => {
        this.chest?.setAngle(0);
        this.reveal(reward);
      },
    });
  }

  private reveal(reward: LootboxReward): void {
    SoundSystem.playUnlock();
    this.cameras.main.flash(250, 255, 240, 200);
    this.clearDynamic();

    const isSkin = reward.kind === 'skin';
    const petScale = isSkin ? 1 : (getPetById(reward.id)?.scale ?? 1);
    const sprite = isSkin
      ? this.add.sprite(this.scale.width / 2, 88, `player_${reward.id}`, 0).setScale(4)
      : this.add.sprite(this.scale.width / 2, 88, `pet_${reward.id}`, 0).setScale(3.5 * petScale);
    this.dynamic.push(sprite);
    this.time.addEvent({
      delay: 300,
      loop: true,
      callback: () => {
        if (!sprite.active) return;
        const frames = isSkin ? 2 : 3;
        sprite.setFrame((Number(sprite.frame.name) + 1) % frames);
      },
    });

    this.text(isSkin ? 'NEW SKIN UNLOCKED!' : 'NEW PET UNLOCKED!', 0xffe066, 16);
    this.text(reward.label, 0x66ffd9);
    this.busy = false;
    this.setButtons([
      { label: 'EQUIP NOW', onClick: () => this.equip(reward) },
      { label: 'BACK', onClick: this.goBack },
    ]);
  }

  private equip(reward: LootboxReward): void {
    try {
      localStorage.setItem(reward.kind === 'skin' ? AVATAR_STORAGE_KEY : PET_STORAGE_KEY, reward.id);
    } catch {
      // ignore storage errors
    }
    SoundSystem.playPickup();
    this.scene.start('MenuScene');
  }

  private handleNav(dir: NavDir): void {
    if (this.busy || this.buttons.length < 2) return;
    if (dir === 'left' || dir === 'right') {
      SoundSystem.playSwing();
      this.focusIdx = (this.focusIdx + (dir === 'right' ? 1 : this.buttons.length - 1)) % this.buttons.length;
      this.refreshFocus();
    }
  }

  private handleButton(btn: VirtualButton): void {
    if (this.busy) return;
    if (btn === 'esc') {
      this.goBack();
    } else if (btn === 'e' || btn === 'space') {
      this.buttons[this.focusIdx]?.onClick();
    }
  }
}
