import Phaser from 'phaser';
import { addPixelText } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { isMobileMode, NavDir } from '../mobile/MobileInput';
import { inputSystem } from '../systems/InputSystem';
import { decodeSoloRunScore, isGooglePlayBuild, LeaderboardName, steamSystem } from '../systems/SteamSystem';
import { getMenuViewportWidth, isAndroidTvBuild, setupMenuViewport } from '../utils/TvLayout';

const TABS: LeaderboardName[] = ['Solo Speedrun', 'Co-op Speedrun', 'Solo All Runs'];

function formatTimeMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return '--:--.--';
  const totalCs = Math.floor(ms / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatRunProgress(score: number | null): string {
  if (score === null || !Number.isFinite(score) || score <= 0) return '-- LVL  -- RM';
  const { levelsCleared, roomsCleared } = decodeSoloRunScore(score);
  return `${levelsCleared} LVL  ${roomsCleared} RM`;
}

export class LeaderboardScene extends Phaser.Scene {
  private activeTab: LeaderboardName = 'Solo Speedrun';
  private focusIdx = 4; // 0: solo tab, 1: coop tab, 2: all runs tab, 3: open steam/play games, 4: back
  private loadSeq = 0;

  private soloTabBg!: Phaser.GameObjects.Image;
  private soloTabTxt!: Phaser.GameObjects.BitmapText;
  private coopTabBg!: Phaser.GameObjects.Image;
  private coopTabTxt!: Phaser.GameObjects.BitmapText;
  private allRunsTabBg!: Phaser.GameObjects.Image;
  private allRunsTabTxt!: Phaser.GameObjects.BitmapText;

  private bestTxt!: Phaser.GameObjects.BitmapText;
  private clearsTxt!: Phaser.GameObjects.BitmapText;
  private listContainer!: Phaser.GameObjects.Container;

  private steamBtn!: Phaser.GameObjects.Image;
  private steamTxt!: Phaser.GameObjects.BitmapText;
  private backBtn!: Phaser.GameObjects.Image;
  private backTxt!: Phaser.GameObjects.BitmapText;

  private unsubNav?: () => void;
  private unsubBtn?: () => void;

  constructor() {
    super({ key: 'LeaderboardScene' });
  }

  create(): void {
    setupMenuViewport(this);
    this.activeTab = 'Solo Speedrun';
    this.focusIdx = 4;
    this.loadSeq = 0;

    this.add.rectangle(180, 135, getMenuViewportWidth(), 270, 0x0e0c21);
    addPixelText(this, 180, 18, 'LEADERBOARDS', 16, 0xf49ac1, 0.5, 0.5);

    this.soloTabBg = this.add.image(71, 42, 'ui_btn').setDisplaySize(106, 18);
    this.soloTabTxt = addPixelText(this, 71, 42, 'SOLO SPEEDRUN', 8, 0xffffff, 0.5, 0.5);

    this.coopTabBg = this.add.image(180, 42, 'ui_btn').setDisplaySize(106, 18);
    this.coopTabTxt = addPixelText(this, 180, 42, 'CO-OP SPEEDRUN', 8, 0xffffff, 0.5, 0.5);

    this.allRunsTabBg = this.add.image(289, 42, 'ui_btn').setDisplaySize(106, 18);
    this.allRunsTabTxt = addPixelText(this, 289, 42, 'SOLO ALL RUNS', 8, 0xffffff, 0.5, 0.5);

    // Personal stats bar
    this.add.rectangle(180, 68, 328, 22, 0x181430).setStrokeStyle(1, 0x5d4e9e);
    this.bestTxt = addPixelText(this, 26, 68, 'YOUR BEST: --:--.--', 8, 0x66ffd9, 0, 0.5);
    this.clearsTxt = addPixelText(this, 334, 68, 'CLEARS: 0', 8, 0xffe066, 1, 0.5);

    // Entries panel
    this.add.rectangle(180, 154, 328, 138, 0x181430).setStrokeStyle(2, 0x5d4e9e);
    this.listContainer = this.add.container(0, 0);

    // Bottom buttons
    this.steamBtn = this.add.image(124, 246, 'ui_btn').setDisplaySize(132, 18);
    this.steamTxt = addPixelText(
      this,
      124,
      246,
      isGooglePlayBuild() ? 'OPEN PLAY GAMES' : 'OPEN IN STEAM',
      8,
      0x66ffd9,
      0.5,
      0.5
    );
    this.backBtn = this.add.image(274, 246, 'ui_btn').setDisplaySize(96, 18);
    this.backTxt = addPixelText(this, 274, 246, 'BACK', 8, 0xffffff, 0.5, 0.5);

    const selectTab = (tab: LeaderboardName) => {
      if (this.activeTab === tab) return;
      SoundSystem.playSwing();
      this.activeTab = tab;
      this.refreshFocusVisuals();
      void this.fetchAndRender();
    };
    const onOpenSteam = () => {
      SoundSystem.playPickup();
      void steamSystem.openLeaderboardOverlay(this.activeTab);
    };
    const onBack = () => {
      SoundSystem.playHit();
      this.scene.start('MenuScene');
    };

    if (!isMobileMode()) {
      this.soloTabBg.setInteractive({ useHandCursor: true }).on('pointerdown', () => selectTab('Solo Speedrun'));
      this.coopTabBg.setInteractive({ useHandCursor: true }).on('pointerdown', () => selectTab('Co-op Speedrun'));
      this.allRunsTabBg.setInteractive({ useHandCursor: true }).on('pointerdown', () => selectTab('Solo All Runs'));
      this.steamBtn.setInteractive({ useHandCursor: true }).on('pointerdown', onOpenSteam);
      this.backBtn.setInteractive({ useHandCursor: true }).on('pointerdown', onBack);

      if (!isAndroidTvBuild()) {
        this.input.keyboard?.on('keydown-ESC', onBack);
        this.input.keyboard?.on('keydown-LEFT', () => this.handleNav('left', selectTab));
        this.input.keyboard?.on('keydown-RIGHT', () => this.handleNav('right', selectTab));
        this.input.keyboard?.on('keydown-UP', () => this.handleNav('up', selectTab));
        this.input.keyboard?.on('keydown-DOWN', () => this.handleNav('down', selectTab));
        this.input.keyboard?.on('keydown-ENTER', () => this.activateFocused(selectTab, onOpenSteam, onBack));
      }
    }

    this.unsubNav = inputSystem.onNav((dir) => this.handleNav(dir, selectTab));
    this.unsubBtn = inputSystem.onButton((btn) => {
      if (btn === 'esc') {
        onBack();
        return;
      }
      if (btn === 'prevSlot') {
        const curIdx = TABS.indexOf(this.activeTab);
        selectTab(TABS[(curIdx + TABS.length - 1) % TABS.length]);
        return;
      }
      if (btn === 'nextSlot') {
        const curIdx = TABS.indexOf(this.activeTab);
        selectTab(TABS[(curIdx + 1) % TABS.length]);
        return;
      }
      if (btn === 'e' || btn === 'space') {
        this.activateFocused(selectTab, onOpenSteam, onBack);
      }
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubNav?.();
      this.unsubBtn?.();
    });

    this.refreshFocusVisuals();
    void this.fetchAndRender();
  }

  private handleNav(dir: NavDir, selectTab: (tab: LeaderboardName) => void): void {
    SoundSystem.playSwing();
    if (dir === 'left' || dir === 'right') {
      if (this.focusIdx <= 2) {
        const delta = dir === 'right' ? 1 : -1;
        this.focusIdx = (this.focusIdx + delta + 3) % 3;
        selectTab(TABS[this.focusIdx]);
      } else {
        this.focusIdx = this.focusIdx === 3 ? 4 : 3;
      }
    } else if (dir === 'up' || dir === 'down') {
      if (this.focusIdx <= 2) {
        this.focusIdx = this.focusIdx <= 1 ? 3 : 4;
      } else {
        this.focusIdx = TABS.indexOf(this.activeTab);
      }
    }
    this.refreshFocusVisuals();
  }

  private activateFocused(
    selectTab: (tab: LeaderboardName) => void,
    onOpenSteam: () => void,
    onBack: () => void
  ): void {
    if (this.focusIdx <= 2) selectTab(TABS[this.focusIdx]);
    else if (this.focusIdx === 3) onOpenSteam();
    else onBack();
  }

  private refreshFocusVisuals(): void {
    const tabEntries: Array<{ tab: LeaderboardName; idx: number; bg: Phaser.GameObjects.Image; txt: Phaser.GameObjects.BitmapText }> = [
      { tab: 'Solo Speedrun', idx: 0, bg: this.soloTabBg, txt: this.soloTabTxt },
      { tab: 'Co-op Speedrun', idx: 1, bg: this.coopTabBg, txt: this.coopTabTxt },
      { tab: 'Solo All Runs', idx: 2, bg: this.allRunsTabBg, txt: this.allRunsTabTxt },
    ];
    for (const entry of tabEntries) {
      const active = this.activeTab === entry.tab;
      const focused = this.focusIdx === entry.idx;
      entry.bg.setTexture(active || focused ? 'ui_btn_hover' : 'ui_btn');
      entry.txt.setTint(focused ? 0xffe066 : active ? 0x66ffd9 : 0xffffff);
    }

    this.steamBtn.setTexture(this.focusIdx === 3 ? 'ui_btn_hover' : 'ui_btn');
    this.steamTxt.setTint(this.focusIdx === 3 ? 0xffe066 : 0x66ffd9);

    this.backBtn.setTexture(this.focusIdx === 4 ? 'ui_btn_hover' : 'ui_btn');
    this.backTxt.setTint(this.focusIdx === 4 ? 0xffe066 : 0xffffff);
  }

  private async fetchAndRender(): Promise<void> {
    const seq = ++this.loadSeq;
    const isAllRuns = this.activeTab === 'Solo All Runs';
    this.listContainer.removeAll(true);
    this.listContainer.add(addPixelText(this, 180, 154, 'LOADING...', 8, 0xb8a1ff, 0.5, 0.5));

    const data = await steamSystem.getLeaderboardData(this.activeTab);
    if (seq !== this.loadSeq || !this.scene.isActive('LeaderboardScene')) return;

    this.bestTxt.setText(
      `YOUR BEST: ${isAllRuns ? formatRunProgress(data.bestTimeMs) : formatTimeMs(data.bestTimeMs)}`
    );
    this.clearsTxt.setText(isAllRuns ? `RUNS: ${data.clears}` : `CLEARS: ${data.clears}`);

    this.listContainer.removeAll(true);

    if (!data.available) {
      const isPlay = isGooglePlayBuild();
      this.listContainer.add([
        addPixelText(
          this,
          180,
          144,
          isPlay ? 'PLAY GAMES UNAVAILABLE' : 'STEAMWORKS UNAVAILABLE',
          8,
          0xf49ac1,
          0.5,
          0.5
        ),
        addPixelText(
          this,
          180,
          162,
          isPlay ? 'Sign in to Play Games to sync leaderboards.' : 'Launch via Steam to sync leaderboards.',
          8,
          0xb8a1ff,
          0.5,
          0.5,
          300
        ),
      ]);
      return;
    }

    if (data.entries.length === 0) {
      const emptyPrompt = isAllRuns
        ? `Complete a solo run or click ${isGooglePlayBuild() ? 'OPEN PLAY GAMES' : 'OPEN IN STEAM'} to view global rankings.`
        : `Clear the dungeon or click ${isGooglePlayBuild() ? 'OPEN PLAY GAMES' : 'OPEN IN STEAM'} to view global rankings.`;
      this.listContainer.add([
        addPixelText(this, 180, 140, 'NO GLOBAL ENTRIES FETCHED', 8, 0xb8a1ff, 0.5, 0.5),
        addPixelText(this, 180, 158, emptyPrompt, 8, 0x7e71b8, 0.5, 0.5, 300),
      ]);
      return;
    }

    this.listContainer.add([
      addPixelText(this, 30, 96, 'RANK', 8, 0x9d8ce0, 0, 0.5),
      addPixelText(this, 74, 96, 'PLAYER', 8, 0x9d8ce0, 0, 0.5),
      addPixelText(this, 330, 96, isAllRuns ? 'LVL / ROOMS' : 'TIME', 8, 0x9d8ce0, 1, 0.5),
    ]);

    data.entries.slice(0, 8).forEach((entry, idx) => {
      const y = 112 + idx * 14;
      const color = entry.isSelf ? 0x66ffd9 : idx === 0 ? 0xffe066 : 0xffffff;
      const valText = isAllRuns ? formatRunProgress(entry.timeMs) : formatTimeMs(entry.timeMs);
      this.listContainer.add([
        addPixelText(this, 30, y, `#${entry.rank}`, 8, color, 0, 0.5),
        addPixelText(this, 74, y, entry.name.slice(0, 16), 8, color, 0, 0.5),
        addPixelText(this, 330, y, valText, 8, color, 1, 0.5),
      ]);
    });
  }
}
