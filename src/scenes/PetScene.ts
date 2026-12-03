import Phaser from 'phaser';
import { addPixelText } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { ALL_PETS, getSavedPetId, PET_STORAGE_KEY } from '../data/pets';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { isPetUnlocked } from '../kaios/KaiOsProgress';
import { isMobileMode, NavDir } from '../mobile/MobileInput';
import { inputSystem } from '../systems/InputSystem';
import { steamSystem } from '../systems/SteamSystem';
import { getMenuViewportWidth, isAndroidTvBuild, setupMenuViewport, addScreenBackdrop } from '../utils/TvLayout';

const PETS_PER_PAGE = 12; // 4 cols x 3 rows

interface PetOptionEntry {
  id: string;
  label: string;
  categoryLabel: string;
  description: string;
  scale?: number;
}

const PET_OPTIONS: PetOptionEntry[] = [
  { id: 'none', label: 'None', categoryLabel: '', description: 'No pet equipped.' },
  ...ALL_PETS.map((p) => ({
    id: p.id,
    label: p.name,
    categoryLabel: p.category.toUpperCase(),
    description: p.description,
    scale: p.scale,
  })),
];

export class PetScene extends Phaser.Scene {
  private page = 0;
  private cols = 4;
  private gridTop = 0;
  private rowStep = 56;
  private selectedId = 'none';
  private focusArea: 'grid' | 'nav' = 'grid';
  private gridFocusIdx = 0;
  private navFocusIdx = 2; // 0: prev, 1: next, 2: back

  private gridContainer!: Phaser.GameObjects.Container;
  private cards: Array<{
    id: string;
    locked: boolean;
    bg: Phaser.GameObjects.Rectangle;
    sprite?: Phaser.GameObjects.Sprite;
    label: Phaser.GameObjects.BitmapText;
  }> = [];

  private currentTxt!: Phaser.GameObjects.BitmapText;
  private descTxt!: Phaser.GameObjects.BitmapText;
  private pageTxt!: Phaser.GameObjects.BitmapText;
  private prevBtn!: Phaser.GameObjects.Image;
  private prevTxt!: Phaser.GameObjects.BitmapText;
  private nextBtn!: Phaser.GameObjects.Image;
  private nextTxt!: Phaser.GameObjects.BitmapText;
  private backBtn!: Phaser.GameObjects.Image;
  private backTxt!: Phaser.GameObjects.BitmapText;

  private unsubNav?: () => void;
  private unsubBtn?: () => void;

  constructor() {
    super({ key: 'PetScene' });
  }

  create(): void {
    setupMenuViewport(this, true);
    this.page = 0;
    this.focusArea = 'grid';
    this.gridFocusIdx = 0;
    this.navFocusIdx = 2;

    const saved = getSavedPetId();
    this.selectedId = saved ?? 'none';
    const idx = PET_OPTIONS.findIndex((p) => p.id === this.selectedId);
    if (idx >= 0) {
      this.page = Math.floor(idx / PETS_PER_PAGE);
      this.gridFocusIdx = idx % PETS_PER_PAGE;
    }

    addScreenBackdrop(this, 0x0e0c21);

    // KaiOS is portrait: 3 columns x 4 rows, description line above the nav row at the bottom.
    const kos = isKaiOsBuild();
    const h = this.scale.height;
    this.cols = kos ? 3 : 4;
    this.gridTop = 38;
    const navY = kos ? h - 16 : 248;
    this.rowStep = kos ? Math.floor((navY - 40 - this.gridTop) / 4) : 56;

    addPixelText(this, kos ? 8 : 16, kos ? 14 : 16, kos ? 'PETS' : 'PET BROWSER', 16, 0xf49ac1, 0, 0.5);
    this.currentTxt = addPixelText(this, kos ? 232 : 344, kos ? 14 : 16, '', 8, 0x66ffd9, 1, 0.5);

    if (kos) {
      this.add
        .rectangle(120, this.gridTop + (this.rowStep * 4) / 2 - 2, 232, this.rowStep * 4 + 2, 0x181430)
        .setStrokeStyle(2, 0x5d4e9e);
    } else {
      this.add.rectangle(180, 124, 336, 176, 0x181430).setStrokeStyle(2, 0x5d4e9e);
    }
    this.gridContainer = this.add.container(0, 0);

    this.descTxt = kos
      ? addPixelText(this, 120, navY - 22, '', 8, 0xb8a1ff, 0.5, 0.5, 230)
      : addPixelText(this, 180, 222, '', 8, 0xb8a1ff, 0.5, 0.5, 332);

    const navX = kos ? [38, 97, 156, 212] : [56, 134, 212, 306];
    const navW = kos ? [60, 0, 60, 40] : [68, 0, 68, 76];
    this.prevBtn = this.add.image(navX[0], navY, 'ui_btn').setDisplaySize(navW[0], 18);
    this.prevTxt = addPixelText(this, navX[0], navY, '< PREV', 8, 0xffffff, 0.5, 0.5);
    this.pageTxt = addPixelText(this, navX[1], navY, '1 / 1', 8, 0xb8a1ff, 0.5, 0.5);
    this.nextBtn = this.add.image(navX[2], navY, 'ui_btn').setDisplaySize(navW[2], 18);
    this.nextTxt = addPixelText(this, navX[2], navY, 'NEXT >', 8, 0xffffff, 0.5, 0.5);
    this.backBtn = this.add.image(navX[3], navY, 'ui_btn').setDisplaySize(navW[3], 18);
    this.backTxt = addPixelText(this, navX[3], navY, 'BACK', 8, 0xffffff, 0.5, 0.5);

    const onPrev = () => {
      if (this.page > 0) {
        SoundSystem.playSwing();
        this.page--;
        this.gridFocusIdx = 0;
        this.renderPage();
      }
    };
    const onNext = () => {
      const totalPages = Math.max(1, Math.ceil(PET_OPTIONS.length / PETS_PER_PAGE));
      if (this.page + 1 < totalPages) {
        SoundSystem.playSwing();
        this.page++;
        this.gridFocusIdx = 0;
        this.renderPage();
      }
    };
    const onBack = () => {
      SoundSystem.playHit();
      this.scene.start('MenuScene');
    };

    this.prevBtn.setInteractive({ useHandCursor: true }).on('pointerdown', onPrev);
    this.nextBtn.setInteractive({ useHandCursor: true }).on('pointerdown', onNext);
    this.backBtn.setInteractive({ useHandCursor: true }).on('pointerdown', onBack);

    if (!isAndroidTvBuild()) {
      this.input.keyboard?.on('keydown-ESC', onBack);
      this.input.keyboard?.on('keydown-LEFT', () => this.handleNav('left'));
      this.input.keyboard?.on('keydown-RIGHT', () => this.handleNav('right'));
      this.input.keyboard?.on('keydown-UP', () => this.handleNav('up'));
      this.input.keyboard?.on('keydown-DOWN', () => this.handleNav('down'));
      this.input.keyboard?.on('keydown-ENTER', () => this.activateFocused(onPrev, onNext, onBack));
    }

    this.unsubNav = inputSystem.onNav((dir) => this.handleNav(dir));
    this.unsubBtn = inputSystem.onButton((btn) => {
      if (btn === 'esc') {
        onBack();
        return;
      }
      if (btn === 'prevSlot') {
        onPrev();
        return;
      }
      if (btn === 'nextSlot') {
        onNext();
        return;
      }
      if (btn === 'e' || btn === 'space') {
        this.activateFocused(onPrev, onNext, onBack);
      }
    });

    this.time.addEvent({
      delay: 260,
      loop: true,
      callback: () => {
        for (const c of this.cards) {
          if (c.sprite?.active) {
            const cur = Number(c.sprite.frame.name) || 0;
            c.sprite.setFrame((cur + 1) % 3);
          }
        }
      },
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubNav?.();
      this.unsubBtn?.();
    });

    this.renderPage();
  }

  private activateFocused(onPrev: () => void, onNext: () => void, onBack: () => void): void {
    if (this.focusArea === 'grid') {
      const card = this.cards[this.gridFocusIdx];
      if (card) {
        this.selectPet(card.id, card.locked);
      }
    } else {
      if (this.navFocusIdx === 0) onPrev();
      else if (this.navFocusIdx === 1) onNext();
      else onBack();
    }
  }

  private selectPet(id: string, locked = false): void {
    if (locked) {
      SoundSystem.playHit();
      return;
    }
    this.selectedId = id;
    try {
      localStorage.setItem(PET_STORAGE_KEY, id);
      steamSystem.scheduleCloudSync();
    } catch {
      // ignore storage errors
    }
    SoundSystem.playPickup();
    this.refreshSelectionVisuals();
  }

  private handleNav(dir: NavDir): void {
    SoundSystem.playSwing();
    const count = this.cards.length;
    if (this.focusArea === 'grid') {
      if (dir === 'left') {
        if (this.gridFocusIdx % this.cols > 0) this.gridFocusIdx--;
      } else if (dir === 'right') {
        if (this.gridFocusIdx % this.cols < this.cols - 1 && this.gridFocusIdx + 1 < count) this.gridFocusIdx++;
      } else if (dir === 'up') {
        if (this.gridFocusIdx - this.cols >= 0) {
          this.gridFocusIdx -= this.cols;
        } else {
          this.focusArea = 'nav';
        }
      } else if (dir === 'down') {
        if (this.gridFocusIdx + this.cols < count) {
          this.gridFocusIdx += this.cols;
        } else {
          this.focusArea = 'nav';
        }
      }
    } else {
      if (dir === 'left') {
        this.navFocusIdx = (this.navFocusIdx + 2) % 3;
      } else if (dir === 'right') {
        this.navFocusIdx = (this.navFocusIdx + 1) % 3;
      } else if (dir === 'up' || dir === 'down') {
        this.focusArea = 'grid';
        this.gridFocusIdx = Math.min(this.gridFocusIdx, Math.max(0, count - 1));
      }
    }
    this.refreshSelectionVisuals();
  }

  private renderPage(): void {
    this.gridContainer.removeAll(true);
    this.cards = [];

    const totalPages = Math.max(1, Math.ceil(PET_OPTIONS.length / PETS_PER_PAGE));
    this.page = Phaser.Math.Clamp(this.page, 0, totalPages - 1);
    const start = this.page * PETS_PER_PAGE;
    const slice = PET_OPTIONS.slice(start, start + PETS_PER_PAGE);

    slice.forEach((opt, idx) => {
      const col = idx % this.cols;
      const row = Math.floor(idx / this.cols);
      const kos = isKaiOsBuild();
      const cx = kos ? 44 + col * 76 : 57 + col * 82;
      const cy = kos ? this.gridTop + row * this.rowStep + this.rowStep / 2 : 66 + row * 56;

      const bg = this.add.rectangle(cx, cy, kos ? 72 : 76, kos ? this.rowStep - 4 : 50, 0x100d24).setStrokeStyle(1, 0x4a3b7d);
      let sprite: Phaser.GameObjects.Sprite | undefined;
      if (opt.id === 'none') {
        const dash = addPixelText(this, cx, cy - 8, '--', 16, 0x7e71b8, 0.5, 0.5);
        this.gridContainer.add(dash);
      } else {
        sprite = this.add.sprite(cx, cy - 8, `pet_${opt.id}`, 0).setScale(1.75 * (opt.scale ?? 1));
      }
      const label = addPixelText(this, cx, cy + 15, opt.label, 8, 0xffffff, 0.5, 0.5, 72);
      const locked = isKaiOsBuild() && opt.id !== 'none' && !isPetUnlocked(opt.id);

      bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        this.focusArea = 'grid';
        this.gridFocusIdx = idx;
        this.selectPet(opt.id, locked);
      });

      this.gridContainer.add(sprite ? [bg, sprite, label] : [bg, label]);
      if (locked && sprite) {
        sprite.setTint(0x2a2447).setTintMode(Phaser.TintModes.FILL);
        this.gridContainer.add(this.add.image(cx, cy - 8, 'ui_lock').setScale(1.5));
      }
      this.cards.push({ id: opt.id, locked, bg, sprite, label });
    });

    this.pageTxt.setText(`${this.page + 1} / ${totalPages}`);
    this.prevBtn.setAlpha(this.page > 0 ? 1 : 0.45);
    this.nextBtn.setAlpha(this.page + 1 < totalPages ? 1 : 0.45);
    this.refreshSelectionVisuals();
  }

  private refreshSelectionVisuals(): void {
    const equipped = PET_OPTIONS.find((p) => p.id === this.selectedId);
    this.currentTxt.setText(equipped ? equipped.label : 'None');

    const focusedCard = this.focusArea === 'grid' ? this.cards[this.gridFocusIdx] : undefined;
    const descTarget = PET_OPTIONS.find((p) => p.id === (focusedCard?.id ?? this.selectedId));
    this.descTxt.setText(focusedCard?.locked ? 'LOCKED - FIND IT IN A LOOTBOX' : (descTarget?.description ?? ''));

    const showNavFocus = this.focusArea === 'nav';
    this.cards.forEach((c, idx) => {
      const isSelected = c.id === this.selectedId;
      const isFocused = this.focusArea === 'grid' && idx === this.gridFocusIdx;
      if (isFocused) {
        c.bg.setStrokeStyle(2, 0xffe066);
        c.label.setTint(0xffe066);
      } else if (isSelected) {
        c.bg.setStrokeStyle(2, 0x66ffd9);
        c.label.setTint(0x66ffd9);
      } else {
        c.bg.setStrokeStyle(1, 0x4a3b7d);
        c.label.setTint(c.locked ? 0x8a82a8 : 0xffffff);
      }
    });

    this.prevBtn.setTexture(showNavFocus && this.navFocusIdx === 0 ? 'ui_btn_hover' : 'ui_btn');
    this.prevTxt.setTint(showNavFocus && this.navFocusIdx === 0 ? 0xffe066 : 0xffffff);
    this.nextBtn.setTexture(showNavFocus && this.navFocusIdx === 1 ? 'ui_btn_hover' : 'ui_btn');
    this.nextTxt.setTint(showNavFocus && this.navFocusIdx === 1 ? 0xffe066 : 0xffffff);
    this.backBtn.setTexture(showNavFocus && this.navFocusIdx === 2 ? 'ui_btn_hover' : 'ui_btn');
    this.backTxt.setTint(showNavFocus && this.navFocusIdx === 2 ? 0xffe066 : 0xffffff);
  }
}
