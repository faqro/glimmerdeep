import Phaser from 'phaser';
import { version } from '../../package.json';
import { addOutlinedPixelText, addPixelText } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { ALL_SELECTABLE_AVATARS, pickRandomPaletteId } from '../data/palettes';
import { getPetById, getSavedPetId } from '../data/pets';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { getLootboxStatus } from '../kaios/KaiOsLootbox';
import { isSkinUnlocked } from '../kaios/KaiOsProgress';
import { isMobileBuild, isMobileMode, NavDir, VirtualButton } from '../mobile/MobileInput';
import { VirtualKeyboard } from '../mobile/VirtualKeyboard';
import { inputSystem, localCoopSession } from '../systems/InputSystem';
import { JournalSystem } from '../systems/JournalSystem';
import { net } from '../systems/MultiplayerSystem';
import { phoneControllerClient, phoneControllerHost } from '../systems/PhoneControllerSystem';
import { settingsSystem } from '../systems/SettingsSystem';
import {
  isDesktopBuild,
  isGooglePlayBuild,
  isIapBuild,
  isSmartphoneControllerClientBuild,
  isSteamworksBuild,
  steamSystem,
} from '../systems/SteamSystem';
import { exitNativeApp, setNativeBackIntercept } from '../utils/TvDevice';
import { ControllerPromptTarget, isControllerPromptAcknowledged, isGamepadAvailable } from './ControllerPromptScene';
import { getMenuViewportWidth, isAndroidTvBuild, isWideTvLayout, setupMenuViewport, addScreenBackdrop } from '../utils/TvLayout';
import { getDailySeed } from '../utils/SeededGenerator';
import { DEFAULT_USERNAME, sanitizeUsername } from '../utils/Username';

const USERNAME_STORAGE_KEY = 'glimmerdeep_username';
const AVATAR_STORAGE_KEY = 'glimmerdeep_selected_avatar';

export class MenuScene extends Phaser.Scene {
  private playerName = 'Wanderer';
  // True while the name is the one supplied by Steam / Google Play Games; the username rules only apply to typed names.
  private nameFromService = false;
  private joinCode = '';
  private activeField: 'none' | 'name' | 'code' = 'none';

  private previewSprite!: Phaser.GameObjects.Sprite;
  private previewPetSprite?: Phaser.GameObjects.Sprite;
  private skinsBtnBg?: Phaser.GameObjects.Image;
  private skinsBtnTxt?: Phaser.GameObjects.BitmapText;
  private petsBtnBg?: Phaser.GameObjects.Image;
  private petsBtnTxt?: Phaser.GameObjects.BitmapText;
  private selectedAvatarIndex = 0;
  private dlcUnlocked = false;
  private iapPurchaseInFlight = false;
  private iapStatusTxt?: Phaser.GameObjects.BitmapText;
  private iapStatusTimer?: Phaser.Time.TimerEvent;
  private nameBoxBg!: Phaser.GameObjects.Rectangle;
  private nameText!: Phaser.GameObjects.BitmapText;

  private joinModal!: Phaser.GameObjects.Container;
  private exitModal!: Phaser.GameObjects.Container;
  private exitYesBg!: Phaser.GameObjects.Image;
  private exitYesTxt!: Phaser.GameObjects.BitmapText;
  private exitNoBg!: Phaser.GameObjects.Image;
  private exitNoTxt!: Phaser.GameObjects.BitmapText;
  private exitFocusIndex = 1; // 0: EXIT, 1: STAY
  private codeBoxBg!: Phaser.GameObjects.Rectangle;
  private codeText!: Phaser.GameObjects.BitmapText;
  private joinBtnBg!: Phaser.GameObjects.Image;
  private joinBtnTxt!: Phaser.GameObjects.BitmapText;
  private cancelBtnBg!: Phaser.GameObjects.Image;
  private cancelBtnTxt!: Phaser.GameObjects.BitmapText;

  private menuButtons: Array<{
    bg: Phaser.GameObjects.Image;
    txt: Phaser.GameObjects.BitmapText;
    onClick: () => void;
    idleTint: number;
  }> = [];
  private bottomHintTxt!: Phaser.GameObjects.BitmapText;
  private mobileFocusIndex = 0; // 0..N-1: menu buttons, N: NAME BOX
  private modalFocusIndex = 0; // 0: CODE BOX, 1: JOIN, 2: CANCEL
  private virtualKeyboard?: VirtualKeyboard;
  private unsubNav?: () => void;
  private unsubBtn?: () => void;
  private unsubCtrl?: () => void;
  private unsubSteamInvite?: () => void;

  private cursorBlink = true;
  private hoveredBg: Phaser.GameObjects.Image | null = null;
  private fireflies: Array<{ sprite: Phaser.GameObjects.Image; vx: number; vy: number; phase: number }> = [];

  constructor() {
    super({ key: 'MenuScene' });
  }

  create(data?: { resumeAction?: ControllerPromptTarget }): void {
    setupMenuViewport(this, true);
    SoundSystem.stopBossEvilLaughLoop();
    SoundSystem.setMusicTrack('menu');
    net.disconnect();
    phoneControllerHost.stop();
    phoneControllerClient.disconnect();
    localCoopSession.active = false;
    localCoopSession.players = [];
    this.fireflies = [];
    this.menuButtons = [];
    this.hoveredBg = null;
    this.activeField = 'none';
    this.joinCode = '';
    this.mobileFocusIndex = 0;
    this.modalFocusIndex = 0;
    this.iapPurchaseInFlight = false;
    this.iapStatusTimer?.remove(false);
    this.iapStatusTimer = undefined;
    const isSteam = isSteamworksBuild();
    const isPlay = isGooglePlayBuild();
    const hasIap = isIapBuild();
    if (isSteam || isPlay) {
      this.nameFromService = true;
      this.playerName = steamSystem.getCachedPlayerName() || 'Wanderer';
      void steamSystem.refreshPlayerName().then((sn) => {
        if (sn && this.scene.isActive('MenuScene') && this.nameFromService) {
          this.playerName = sn;
          this.refreshTextboxes();
        }
      });
    } else {
      this.nameFromService = false;
      try {
        const saved = localStorage.getItem(USERNAME_STORAGE_KEY);
        if (saved && saved.trim().length > 0) {
          this.playerName = sanitizeUsername(saved.slice(0, 12));
        }
      } catch {
        // ignore storage access errors
      }
    }

    const kos = isKaiOsBuild();
    const sw = this.scale.width;
    const sh = this.scale.height;
    const menuW = getMenuViewportWidth();
    const splash = this.add.image(kos ? sw / 2 : 180, kos ? sh / 2 : 135, 'menu_splash');
    // On the tall KaiOS screen and in Handheld Mode the art is cropped to the screen ratio instead of letterboxed.
    if (kos) splash.setScale(Math.max(sw / splash.width, sh / splash.height));
    else if (isMobileBuild() || isWideTvLayout()) splash.setScale(Math.max(sw / splash.width, sh / splash.height));
    addScreenBackdrop(this, 0x000000, 0.65);

    for (let i = 0; i < 20; i++) {
      const fx = kos ? Phaser.Math.Between(8, sw - 8) : Phaser.Math.Between(16, 344);
      const fy = kos ? Phaser.Math.Between(8, sh - 40) : Phaser.Math.Between(16, 232);
      const sp = this.add
        .image(fx, fy, 'particle_spark')
        .setTint(i % 2 === 0 ? 0xf49ac1 : 0x66ffd9)
        .setAlpha(0.7);
      this.fireflies.push({
        sprite: sp,
        vx: Phaser.Math.FloatBetween(-8, 8),
        vy: Phaser.Math.FloatBetween(-6, 6),
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Title with crisp pixel border
    addOutlinedPixelText(this, kos ? sw / 2 : 180, kos ? 12 : 18, 'GLIMMERDEEP', kos ? 16 : 24, 0xffffff, 0x000000, 0.5, 0);

    // Character card: a left column on wide screens, a top strip on the portrait KaiOS screen
    const cardX = kos ? 120 : 96;
    const cardY = kos ? 82 : 146;
    const prevX = kos ? 46 : 96;
    const prevY = kos ? 80 : 114;
    const panelX = kos ? 162 : 96; // centre of the NAME box / SKINS+PETS buttons
    const skinsX = kos ? 132 : 66;
    const petsX = kos ? 192 : 126;
    const skinsY = kos ? 100 : 152;
    const nameLabelY = kos ? 52 : 171;
    const nameBoxY = kos ? 72 : 191;
    this.add.rectangle(cardX, cardY, kos ? 228 : 128, kos ? 76 : 138, 0x181430, 0.94).setStrokeStyle(2, 0x5d4e9e);
    this.add.ellipse(prevX, prevY + 18, 46, 14, 0x261f47, 1).setStrokeStyle(1, 0x6c5bb3);
    const charGlow = this.add
      .image(prevX, prevY, 'glow_soft')
      .setScale(1.8)
      .setTint(0x66ffd9)
      .setAlpha(0.18)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: charGlow, alpha: 0.32, duration: 1800, yoyo: true, repeat: -1 });

    const previewPalId = pickRandomPaletteId();
    this.previewSprite = this.add.sprite(prevX, prevY, `player_${previewPalId}`, 0).setScale(2);
    this.previewPetSprite = this.add.sprite(prevX + 20, prevY + 8, 'pet_tabby_cat', 0).setScale(1.15).setVisible(false);
    this.time.addEvent({
      delay: 350,
      loop: true,
      callback: () => {
        if (this.previewSprite?.active) {
          this.previewSprite.setFrame(this.previewSprite.frame.name === '0' ? 1 : 0);
        }
        if (this.previewPetSprite?.active && this.previewPetSprite.visible) {
          const cur = Number(this.previewPetSprite.frame.name) || 0;
          this.previewPetSprite.setFrame((cur + 1) % 3);
        }
      },
    });

    this.dlcUnlocked = steamSystem.isAvatarDlcUnlocked();
    const showSkinsPets = this.dlcUnlocked || hasIap;
    const smallBtnW = kos ? 58 : 54;
    this.skinsBtnBg = this.add.image(skinsX, skinsY, 'ui_btn').setDisplaySize(smallBtnW, 16).setVisible(showSkinsPets);
    this.skinsBtnTxt = addPixelText(this, skinsX, skinsY, 'SKINS', 8, 0x66ffd9, 0.5, 0.5).setVisible(showSkinsPets);
    this.petsBtnBg = this.add.image(petsX, skinsY, 'ui_btn').setDisplaySize(smallBtnW, 16).setVisible(showSkinsPets);
    this.petsBtnTxt = addPixelText(this, petsX, skinsY, 'PETS', 8, 0x66ffd9, 0.5, 0.5).setVisible(showSkinsPets);
    this.iapStatusTxt = addPixelText(this, 96, 224, '', 8, 0xf49ac1, 0.5, 0.5, 132).setVisible(false);

    const openSkinBrowser = () => {
      if (this.modalOpen) return;
      if (!this.dlcUnlocked) {
        this.openIapFor('SkinScene');
        return;
      }
      SoundSystem.playPickup();
      this.scene.start('SkinScene');
    };
    const openPetBrowser = () => {
      if (this.modalOpen) return;
      if (!this.dlcUnlocked) {
        this.openIapFor('PetScene');
        return;
      }
      SoundSystem.playPickup();
      this.scene.start('PetScene');
    };
    this.skinsBtnBg.setInteractive({ useHandCursor: true }).on('pointerdown', openSkinBrowser);
    this.petsBtnBg.setInteractive({ useHandCursor: true }).on('pointerdown', openPetBrowser);
    this.skinsBtnBg.on('pointerover', () => {
      this.hoveredBg = this.skinsBtnBg ?? null;
      this.skinsBtnBg?.setTexture('ui_btn_hover');
      this.skinsBtnTxt?.setTint(0xffe066);
    });
    this.skinsBtnBg.on('pointerout', () => {
      if (this.hoveredBg === this.skinsBtnBg) this.hoveredBg = null;
      this.skinsBtnBg?.setTexture('ui_btn');
      this.skinsBtnTxt?.setTint(0x66ffd9);
    });
    this.petsBtnBg.on('pointerover', () => {
      this.hoveredBg = this.petsBtnBg ?? null;
      this.petsBtnBg?.setTexture('ui_btn_hover');
      this.petsBtnTxt?.setTint(0xffe066);
    });
    this.petsBtnBg.on('pointerout', () => {
      if (this.hoveredBg === this.petsBtnBg) this.hoveredBg = null;
      this.petsBtnBg?.setTexture('ui_btn');
      this.petsBtnTxt?.setTint(0x66ffd9);
    });
    this.previewSprite.setInteractive({ useHandCursor: true }).on('pointerdown', openSkinBrowser);
    this.previewPetSprite.setInteractive({ useHandCursor: true }).on('pointerdown', openPetBrowser);

    try {
      const savedAvatar = localStorage.getItem(AVATAR_STORAGE_KEY);
      if (savedAvatar) {
        const idx = ALL_SELECTABLE_AVATARS.findIndex((a) => a.id === savedAvatar);
        if (idx >= 0 && (!isKaiOsBuild() || isSkinUnlocked(savedAvatar))) this.selectedAvatarIndex = idx;
      }
    } catch {
      // ignore storage errors
    }

    if (this.dlcUnlocked) {
      this.applyDlcAvatarSelection();
    } else {
      void steamSystem.refreshDlcStatus().then((unlocked) => {
        if (unlocked && this.scene.isActive('MenuScene')) {
          this.dlcUnlocked = true;
          this.applyDlcAvatarSelection();
        }
      });
    }

    addPixelText(this, panelX, nameLabelY, 'NAME:', 8, 0x9d8ce0, 0.5, 0);
    this.nameBoxBg = this.add
      .rectangle(panelX, nameBoxY, kos ? 124 : 108, 18, 0x100d24)
      .setStrokeStyle(1, 0x6c5bb3)
      .setVisible(!isSteam);
    this.nameText = addPixelText(this, panelX, nameBoxY, this.playerName, 8, isSteam ? 0x66ffd9 : 0xffffff, 0.5, 0.5);

    if (!isSteam) {
      this.nameBoxBg.setInteractive({ useHandCursor: true });
      this.nameBoxBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (this.modalOpen) return;
        if (isMobileBuild() || pointer.wasTouch) {
          SoundSystem.playSwing();
          this.activeField = 'none';
          this.virtualKeyboard?.open({
            title: 'ENTER USERNAME',
            initialValue: this.playerName,
            maxLength: 12,
            uppercaseOnly: false,
            allowSymbols: true,
            onChange: (val) => {
              this.nameFromService = false;
              this.playerName = val.replace(/[^a-zA-Z0-9 _-]/g, '');
              this.saveUsername();
              this.refreshTextboxes();
            },
            onEnter: (val) => {
              this.nameFromService = false;
              this.playerName = sanitizeUsername(val);
              this.saveUsername();
              this.refreshTextboxes();
              this.refreshMobileFocus();
            },
            onCancel: () => {
              this.refreshMobileFocus();
            },
          });
          return;
        }
        this.activeField = 'name';
        SoundSystem.playSwing();
        this.refreshTextboxes();
      });
    }

    const isKaiOs = isKaiOsBuild();
    const showLocalCoop = !isKaiOs && (isDesktopBuild() || isAndroidTvBuild());
    const showLeaderboard = isSteamworksBuild() || isGooglePlayBuild();
    // KaiOS stacks the six buttons under the character strip and spreads them over the rest of the tall screen.
    const btnStep = isKaiOs
      ? Math.max(22, Math.min(28, Math.floor((sh - 166) / 5)))
      : showLeaderboard
        ? 21
        : showLocalCoop
          ? 22
          : 26;
    let btnY = isKaiOs ? 136 : showLeaderboard ? 80 : showLocalCoop ? 84 : 92;

    this.createPixelButton(256, btnY, 'PLAY SOLO', () => {
      if (this.modalOpen) return;
      SoundSystem.playPickup();
      if (this.promptForController('solo')) return;
      this.startSolo();
    });
    btnY += btnStep;

    this.createPixelButton(256, btnY, 'CREATE CO-OP', () => {
      if (this.modalOpen) return;
      SoundSystem.playPickup();
      if (this.promptForController('create')) return;
      this.createCoop();
    });
    btnY += btnStep;

    this.createPixelButton(256, btnY, 'JOIN CO-OP', () => {
      if (this.modalOpen) return;
      SoundSystem.playPickup();
      if (this.promptForController('join')) return;
      this.openJoinModal();
    });
    btnY += btnStep;

    if (showLocalCoop) {
      this.createPixelButton(256, btnY, 'LOCAL CO-OP', () => {
        if (this.modalOpen) return;
        SoundSystem.playPickup();
        this.scene.start('LocalLobbyScene', { playerName: this.getEffectiveName() });
      });
      btnY += btnStep;
    }

    this.createPixelButton(256, btnY, 'JOURNAL', () => {
      if (this.modalOpen) return;
      SoundSystem.playPickup();
      if (this.playerName === 'ADMIN') {
        JournalSystem.unlockAll();
      }
      this.scene.start('JournalScene');
    });
    btnY += btnStep;

    if (isKaiOs) {
      const lootboxReady = getLootboxStatus().state === 'ready';
      this.createPixelButton(
        256,
        btnY,
        lootboxReady ? 'LOOTBOX READY!' : 'LOOTBOX',
        () => {
          if (this.modalOpen) return;
          SoundSystem.playPickup();
          this.scene.start('LootboxScene');
        },
        lootboxReady ? 0x6dff7a : 0xffffff
      );
      btnY += btnStep;
    }

    if (showLeaderboard) {
      this.createPixelButton(256, btnY, 'LEADERBOARD', () => {
        if (this.modalOpen) return;
        SoundSystem.playPickup();
        this.scene.start('LeaderboardScene');
      });
      btnY += btnStep;
    }

    this.createPixelButton(256, btnY, 'SETTINGS', () => {
      if (this.modalOpen) return;
      SoundSystem.playPickup();
      this.scene.start('SettingsScene');
    });

    const showHints = settingsSystem.current.showControlHints && !isKaiOs;
    this.add.rectangle(180, 248, menuW, 28, 0x0b0917, 0.72).setVisible(showHints);
    this.bottomHintTxt = addPixelText(
      this,
      180,
      246,
      this.getBottomHintText(),
      8,
      0x7e71b8,
      0.5,
      0.5,
      336
    ).setVisible(showHints);

    if (isKaiOs) {
      addPixelText(this, sw - 4, sh - 2, `v${version}`, 8, 0x6c5bb3, 1, 1);
    } else {
      addPixelText(this, isWideTvLayout() ? 414 : 354, 265, `v${version}`, 8, 0x6c5bb3, 1, 1);
    }

    this.buildJoinModal();
    this.buildExitModal();
    if (isWideTvLayout()) {
      setNativeBackIntercept(true);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setNativeBackIntercept(false));
    }

    this.virtualKeyboard = new VirtualKeyboard(this);
    this.refreshMobileFocus();
    this.unsubNav = inputSystem.onNav((dir) => this.handleMobileNav(dir));
    this.unsubBtn = inputSystem.onButton((btn) => this.handleMobileButton(btn));
    this.unsubCtrl = inputSystem.onControlTypeChange(() => {
      if (this.bottomHintTxt?.active) {
        this.bottomHintTxt.setText(this.getBottomHintText());
      }
      this.refreshMobileFocus();
    });
    const handleSteamInvite = (invite: { roomId: string; signaling?: string }) => {
      if (!invite?.roomId || !this.scene.isActive('MenuScene')) return;
      if (invite.signaling === 'nostr' || invite.signaling === 'mqtt') {
        net.setSignalingBackend(invite.signaling);
      }
      SoundSystem.playPickup();
      net.joinGame(invite.roomId, this.getEffectiveName(), this.getChosenAvatarId(), this.getChosenPetId());
      this.scene.start('LobbyScene');
    };
    this.unsubSteamInvite = steamSystem.onLobbyJoinInvite(handleSteamInvite);
    void steamSystem.consumePendingInvite().then((pending) => {
      if (pending) handleSteamInvite(pending);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubNav?.();
      this.unsubBtn?.();
      this.unsubCtrl?.();
      this.unsubSteamInvite?.();
      this.virtualKeyboard?.destroy();
    });

    this.time.addEvent({
      delay: 420,
      loop: true,
      callback: () => {
        if (this.activeField === 'none') return;
        this.cursorBlink = !this.cursorBlink;
        this.refreshTextboxes();
      },
    });

    const resumeAction = data?.resumeAction;
    // Phaser keeps the last start data, so clear it to avoid re-running the action when returning to the menu later.
    this.sys.settings.data = {};
    if (resumeAction === 'solo') this.startSolo();
    else if (resumeAction === 'create') this.createCoop();
    else if (resumeAction === 'join') this.openJoinModal();

    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      if (this.activeField === 'none') return;

      if (ev.key === 'Escape') {
        if (this.activeField === 'code') {
          this.closeJoinModal();
        } else {
          this.activeField = 'none';
          this.commitName();
          this.refreshTextboxes();
        }
        return;
      }

      if (ev.key === 'Enter') {
        if (this.activeField === 'code') {
          this.submitJoinCode();
        } else {
          this.activeField = 'none';
          this.commitName();
          this.refreshTextboxes();
        }
        return;
      }

      if (ev.key === 'Backspace') {
        if (this.activeField === 'name') {
          this.nameFromService = false;
          this.playerName = this.playerName.slice(0, -1);
          this.saveUsername();
        } else if (this.activeField === 'code') {
          this.joinCode = this.joinCode.slice(0, -1);
        }
        this.refreshTextboxes();
        return;
      }

      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;

      let typed = ev.key;
      if (typed === 'Unidentified' && ev.code) {
        if (ev.code.startsWith('Key')) typed = ev.code.slice(3);
        else if (ev.code.startsWith('Digit')) typed = ev.code.slice(5);
        else if (ev.code.startsWith('Numpad') && ev.code.length === 7) typed = ev.code.slice(6);
      }

      if (typed.length === 1) {
        if (this.activeField === 'name') {
          if (this.playerName.length < 12 && /^[a-zA-Z0-9 _-]$/.test(typed)) {
            this.nameFromService = false;
            this.playerName += typed;
            this.saveUsername();
            this.refreshTextboxes();
          }
        } else if (this.activeField === 'code') {
          const ch = typed.toUpperCase();
          if (this.joinCode.length < 6 && /^[A-Z0-9]$/.test(ch)) {
            this.joinCode += ch;
            this.refreshTextboxes();
          }
        }
      }
    });

    const onPaste = (ev: ClipboardEvent) => {
      if (this.activeField === 'none') return;
      const text = ev.clipboardData?.getData('text') ?? '';
      if (!text) return;
      ev.preventDefault();
      if (this.activeField === 'code') {
        const cleaned = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (cleaned.length > 0) {
          this.joinCode = (this.joinCode + cleaned).slice(0, 6);
          this.refreshTextboxes();
        }
      } else if (this.activeField === 'name') {
        const cleaned = text.replace(/[^a-zA-Z0-9 _-]/g, '');
        if (cleaned.length > 0) {
          this.nameFromService = false;
          this.playerName = (this.playerName + cleaned).slice(0, 12);
          this.saveUsername();
          this.refreshTextboxes();
        }
      }
    };
    window.addEventListener('paste', onPaste);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('paste', onPaste);
    });
  }

  private get modalOpen(): boolean {
    return this.joinModal.visible || this.exitModal.visible;
  }

  private buildExitModal(): void {
    this.exitModal = this.add.container(0, 0).setVisible(false).setDepth(30);
    const dim = this.add.rectangle(180, 135, 720, 720, 0x0b0917, 0.78).setInteractive();
    const panel = this.add.image(180, 135, 'ui_panel').setDisplaySize(210, 84);
    const title = addPixelText(this, 180, 118, 'EXIT GLIMMERDEEP?', 8, 0xf49ac1, 0.5, 0.5);
    this.exitYesBg = this.add.image(132, 148, 'ui_btn').setDisplaySize(82, 20);
    this.exitYesTxt = addPixelText(this, 132, 148, 'EXIT', 8, 0xffffff, 0.5, 0.5);
    this.exitNoBg = this.add.image(228, 148, 'ui_btn').setDisplaySize(82, 20);
    this.exitNoTxt = addPixelText(this, 228, 148, 'STAY', 8, 0xffffff, 0.5, 0.5);

    this.exitYesBg.setInteractive({ useHandCursor: true });
    this.exitYesBg.on('pointerover', () => {
      this.exitFocusIndex = 0;
      this.refreshMobileFocus();
    });
    this.exitYesBg.on('pointerdown', () => this.confirmExit());
    this.exitNoBg.setInteractive({ useHandCursor: true });
    this.exitNoBg.on('pointerover', () => {
      this.exitFocusIndex = 1;
      this.refreshMobileFocus();
    });
    this.exitNoBg.on('pointerdown', () => this.closeExitModal());

    this.exitModal.add([dim, panel, title, this.exitYesBg, this.exitYesTxt, this.exitNoBg, this.exitNoTxt]);
  }

  private openExitModal(): void {
    SoundSystem.playSwing();
    this.exitFocusIndex = 1;
    this.exitModal.setVisible(true);
    this.refreshMobileFocus();
  }

  private closeExitModal(): void {
    SoundSystem.playHit();
    this.exitModal.setVisible(false);
    this.refreshMobileFocus();
  }

  private confirmExit(): void {
    SoundSystem.playPickup();
    exitNativeApp();
  }

  private buildJoinModal(): void {
    this.joinModal = this.add.container(0, 0).setVisible(false).setDepth(30);
    // The modal keeps its 360x270 design; on KaiOS it is shifted to the middle of the portrait canvas.
    const kos = isKaiOsBuild();
    if (kos) this.joinModal.setPosition((this.scale.width - 360) / 2, (this.scale.height - 270) / 2);
    const bigDim = kos || isMobileBuild() || isWideTvLayout();
    const dim = this.add
      .rectangle(180, 135, bigDim ? 720 : getMenuViewportWidth(), bigDim ? 720 : 270, 0x0b0917, 0.78)
      .setInteractive();
    const panel = this.add.image(180, 135, 'ui_panel').setDisplaySize(210, 114);
    const title = addPixelText(this, 180, 96, 'ENTER INVITE CODE', 8, 0xf49ac1, 0.5, 0.5);

    this.codeBoxBg = this.add.rectangle(180, 126, 136, 22, 0x100d24).setStrokeStyle(1, 0xffe066);
    this.codeText = addPixelText(this, 180, 126, '', 8, 0xffe066, 0.5, 0.5);

    this.joinBtnBg = this.add.image(132, 164, 'ui_btn').setDisplaySize(82, 20);
    this.joinBtnTxt = addPixelText(this, 132, 164, 'JOIN', 8, 0xffffff, 0.5, 0.5);

    this.cancelBtnBg = this.add.image(228, 164, 'ui_btn').setDisplaySize(82, 20);
    this.cancelBtnTxt = addPixelText(this, 228, 164, 'CANCEL', 8, 0xffffff, 0.5, 0.5);

    this.codeBoxBg.setInteractive({ useHandCursor: true });
    this.codeBoxBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (isMobileBuild() || pointer.wasTouch) {
        SoundSystem.playSwing();
        this.virtualKeyboard?.open({
          title: 'ENTER INVITE CODE',
          initialValue: this.joinCode,
          maxLength: 6,
          uppercaseOnly: true,
          allowSymbols: false,
          onChange: (val) => {
            this.joinCode = val.toUpperCase();
            this.refreshTextboxes();
          },
          onEnter: (val) => {
            this.joinCode = val.trim().toUpperCase();
            this.refreshTextboxes();
            if (this.joinCode.length === 4 || /^\d{6}$/.test(this.joinCode)) {
              this.submitJoinCode();
            } else {
              this.modalFocusIndex = 1;
              this.refreshMobileFocus();
            }
          },
          onCancel: () => {
            this.refreshMobileFocus();
          },
        });
        return;
      }
      this.activeField = 'code';
      this.refreshTextboxes();
    });

    this.joinBtnBg.setInteractive({ useHandCursor: true });
    this.joinBtnBg.on('pointerover', () => this.joinBtnBg.setTexture('ui_btn_hover'));
    this.joinBtnBg.on('pointerout', () => this.joinBtnBg.setTexture('ui_btn'));
    this.joinBtnBg.on('pointerdown', () => this.submitJoinCode());

    this.cancelBtnBg.setInteractive({ useHandCursor: true });
    this.cancelBtnBg.on('pointerover', () => this.cancelBtnBg.setTexture('ui_btn_hover'));
    this.cancelBtnBg.on('pointerout', () => this.cancelBtnBg.setTexture('ui_btn'));
    this.cancelBtnBg.on('pointerdown', () => this.closeJoinModal());

    this.joinModal.add([
      dim,
      panel,
      title,
      this.codeBoxBg,
      this.codeText,
      this.joinBtnBg,
      this.joinBtnTxt,
      this.cancelBtnBg,
      this.cancelBtnTxt,
    ]);
  }

  private promptForController(target: ControllerPromptTarget): boolean {
    if (!isWideTvLayout() || isControllerPromptAcknowledged() || isGamepadAvailable()) return false;
    this.scene.start('ControllerPromptScene', { target });
    return true;
  }

  private startSolo(): void {
    const chosenName = this.getEffectiveName();
    net.startSolo(chosenName, this.getChosenAvatarId(), this.getChosenPetId());
    if (chosenName !== 'TESTER' && !settingsSystem.hasCompletedTutorial()) {
      this.scene.start('GameScene', {
        isTutorial: true,
        tutorialReturnToMenu: false,
        resetRun: true,
      });
    } else {
      const seed = getDailySeed(0);
      this.scene.start('GameScene', { levelIndex: 0, floorSeed: seed, resetRun: true });
    }
  }

  private createCoop(): void {
    net.hostGame(this.getEffectiveName(), this.getChosenAvatarId(), this.getChosenPetId());
    this.scene.start('LobbyScene');
  }

  private openJoinModal(): void {
    this.joinCode = '';
    this.activeField =
      isMobileMode() || isAndroidTvBuild() || inputSystem.controlType === 'gamepad' ? 'none' : 'code';
    this.modalFocusIndex = 0;
    this.joinModal.setVisible(true);
    this.refreshTextboxes();
    this.refreshMobileFocus();
  }

  private closeJoinModal(): void {
    this.joinModal.setVisible(false);
    this.activeField = 'none';
    this.refreshTextboxes();
    this.refreshMobileFocus();
  }

  private submitJoinCode(): void {
    const code = this.joinCode.trim().toUpperCase();
    if (/^\d{6}$/.test(code)) {
      if (!isSmartphoneControllerClientBuild()) {
        SoundSystem.playHit();
        return;
      }
      SoundSystem.playPickup();
      this.scene.start('PhoneControllerScene', {
        code,
        playerName: this.getEffectiveName(),
      });
      return;
    }
    if (code.length !== 4) {
      SoundSystem.playHit();
      return;
    }
    SoundSystem.playPickup();
    net.joinGame(code, this.getEffectiveName(), this.getChosenAvatarId(), this.getChosenPetId());
    this.scene.start('LobbyScene');
  }

  // The name sent to the game: service names pass through untouched, typed names are cleaned up.
  private getEffectiveName(): string {
    if (this.nameFromService) return this.playerName.trim() || DEFAULT_USERNAME;
    return sanitizeUsername(this.playerName);
  }

  // Applies the username rules to the text box once editing ends.
  private commitName(): void {
    if (this.nameFromService) return;
    this.playerName = sanitizeUsername(this.playerName);
    this.saveUsername();
  }

  private saveUsername(): void {
    if (this.nameFromService) return;
    try {
      const cleaned = sanitizeUsername(this.playerName, '');
      if (cleaned.length > 0) {
        localStorage.setItem(USERNAME_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(USERNAME_STORAGE_KEY);
      }
    } catch {
      // ignore storage access errors
    }
  }

  private refreshTextboxes(): void {
    const showCursor = this.cursorBlink ? '_' : ' ';
    const isSteam = isSteamworksBuild();
    if (isSteam) {
      this.nameBoxBg.setVisible(false);
      this.nameText.setText(this.playerName || 'Wanderer').setTint(0x66ffd9);
    } else if (this.activeField === 'name') {
      this.nameBoxBg.setStrokeStyle(1, 0xffe066);
      this.nameText.setText(`${this.playerName}${showCursor}`).setTint(0xffe066);
    } else {
      this.nameBoxBg.setStrokeStyle(1, 0x6c5bb3);
      this.nameText.setText(this.playerName || 'Wanderer').setTint(0xffffff);
    }

    if (this.activeField === 'code') {
      this.codeBoxBg.setStrokeStyle(1, 0xffe066);
      this.codeText.setText(`${this.joinCode}${showCursor}`);
    } else {
      this.codeBoxBg.setStrokeStyle(1, 0x6c5bb3);
      this.codeText.setText(this.joinCode);
    }
  }

  private createPixelButton(x: number, y: number, label: string, onClick: () => void, idleTint = 0xffffff): void {
    const kos = isKaiOsBuild();
    const bx = kos ? this.scale.width / 2 : x;
    const bg = this.add.image(bx, y, 'ui_btn').setDisplaySize(kos ? 196 : 142, kos ? 21 : 19);
    const txt = addPixelText(this, bx, y, label, 8, 0xffffff, 0.5, 0.5);
    this.menuButtons.push({ bg, txt, onClick, idleTint });
    if (idleTint !== 0xffffff) {
      bg.setTint(idleTint);
      txt.setTint(idleTint);
    }

    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => {
      this.hoveredBg = bg;
      bg.setTexture('ui_btn_hover');
      txt.setTint(0xffe066);
    });
    bg.on('pointerout', () => {
      if (this.hoveredBg === bg) this.hoveredBg = null;
      bg.setTexture('ui_btn');
      txt.setTint(idleTint);
    });
    bg.on('pointerdown', onClick);
  }

  private getBottomHintText(): string {
    if (isKaiOsBuild()) {
      return 'D-Pad Move | OK Select | R-Soft Back';
    }
    if (inputSystem.controlType === 'gamepad') {
      if (inputSystem.gamepadBrand === 'playstation') {
        return 'Stick/D-Pad: Navigate | Cross: Select | Circle: Back';
      }
      return 'Stick/D-Pad: Navigate | A: Select | B: Back';
    }
    if (isAndroidTvBuild()) {
      return 'D-Pad: Navigate | OK: Select | Back: Return';
    }
    if (inputSystem.controlType === 'touch') {
      return isMobileMode()
        ? 'Tap or Stick/D-Pad: Navigate | E/Space: Select'
        : 'Tap to Navigate | Connect a Gamepad to Play';
    }
    return 'WASD Move | Mouse Aim/Attack | Space Dodge | E Interact | Tab Map';
  }

  private handleMobileNav(dir: NavDir): void {
    if (this.virtualKeyboard?.visible) {
      this.virtualKeyboard.handleNav(dir);
      return;
    }

    if (this.exitModal.visible) {
      if (dir === 'left' || dir === 'right') {
        SoundSystem.playSwing();
        this.exitFocusIndex = dir === 'left' ? 0 : 1;
        this.refreshMobileFocus();
      }
      return;
    }

    SoundSystem.playSwing();
    if (this.joinModal.visible) {
      if (dir === 'up') {
        this.modalFocusIndex = 0;
      } else if (dir === 'down') {
        if (this.modalFocusIndex === 0) this.modalFocusIndex = 1;
        else this.modalFocusIndex = 0;
      } else if (dir === 'left' || dir === 'right') {
        if (this.modalFocusIndex === 1) this.modalFocusIndex = 2;
        else if (this.modalFocusIndex === 2) this.modalFocusIndex = 1;
      }
      this.refreshMobileFocus();
      return;
    }

    const lastBtnIdx = this.menuButtons.length - 1;
    const nameIdx = this.menuButtons.length;
    const skinsIdx = this.menuButtons.length + 1;
    const petsIdx = this.menuButtons.length + 2;
    const isSteam = isSteamworksBuild();
    const hasLeftAction = this.dlcUnlocked || isIapBuild();

    if (isKaiOsBuild()) {
      // Portrait order, top to bottom: NAME, SKINS/PETS, then the button list (wrapping back to NAME).
      const f = this.mobileFocusIndex;
      if (dir === 'up') {
        if (f === nameIdx) this.mobileFocusIndex = lastBtnIdx;
        else if (f === skinsIdx || f === petsIdx) this.mobileFocusIndex = nameIdx;
        else if (f === 0) this.mobileFocusIndex = skinsIdx;
        else this.mobileFocusIndex = f - 1;
      } else if (dir === 'down') {
        if (f === nameIdx) this.mobileFocusIndex = skinsIdx;
        else if (f === skinsIdx || f === petsIdx) this.mobileFocusIndex = 0;
        else if (f === lastBtnIdx) this.mobileFocusIndex = nameIdx;
        else this.mobileFocusIndex = f + 1;
      } else if (dir === 'left' && f === petsIdx) {
        this.mobileFocusIndex = skinsIdx;
      } else if (dir === 'right' && f === skinsIdx) {
        this.mobileFocusIndex = petsIdx;
      }
      this.refreshMobileFocus();
      return;
    }

    if (dir === 'up') {
      if (this.mobileFocusIndex === nameIdx) {
        this.mobileFocusIndex = hasLeftAction ? skinsIdx : lastBtnIdx;
      } else if (this.mobileFocusIndex === skinsIdx || this.mobileFocusIndex === petsIdx) {
        this.mobileFocusIndex = !isSteam ? nameIdx : lastBtnIdx;
      } else if (this.mobileFocusIndex === 0) {
        this.mobileFocusIndex = lastBtnIdx;
      } else {
        this.mobileFocusIndex = this.mobileFocusIndex - 1;
      }
    } else if (dir === 'down') {
      if (this.mobileFocusIndex === skinsIdx || this.mobileFocusIndex === petsIdx) {
        this.mobileFocusIndex = !isSteam ? nameIdx : 0;
      } else if (this.mobileFocusIndex === nameIdx) {
        this.mobileFocusIndex = hasLeftAction ? skinsIdx : 0;
      } else if (this.mobileFocusIndex === lastBtnIdx) {
        this.mobileFocusIndex = 0;
      } else {
        this.mobileFocusIndex = this.mobileFocusIndex + 1;
      }
    } else if (dir === 'left') {
      if (this.mobileFocusIndex === petsIdx) {
        this.mobileFocusIndex = skinsIdx;
      } else if (this.mobileFocusIndex < this.menuButtons.length) {
        if (hasLeftAction && this.mobileFocusIndex <= 2) {
          this.mobileFocusIndex = petsIdx;
        } else if (!isSteam) {
          this.mobileFocusIndex = nameIdx;
        } else if (hasLeftAction) {
          this.mobileFocusIndex = petsIdx;
        }
      }
    } else if (dir === 'right') {
      if (this.mobileFocusIndex === skinsIdx) {
        this.mobileFocusIndex = petsIdx;
      } else if (this.mobileFocusIndex === petsIdx || this.mobileFocusIndex === nameIdx) {
        this.mobileFocusIndex = 0;
      }
    }
    this.refreshMobileFocus();
  }

  private handleMobileButton(btn: VirtualButton): void {
    if (this.virtualKeyboard?.visible) {
      this.virtualKeyboard.handleButton(btn);
      return;
    }

    if (btn === 'esc') {
      if (this.exitModal.visible) {
        this.closeExitModal();
      } else if (this.joinModal.visible) {
        SoundSystem.playHit();
        this.closeJoinModal();
      } else if (this.activeField !== 'none') {
        SoundSystem.playHit();
        this.activeField = 'none';
        this.refreshTextboxes();
      } else if (isWideTvLayout()) {
        this.openExitModal();
      }
      return;
    }

    if (btn !== 'e' && btn !== 'space') return;

    if (this.exitModal.visible) {
      if (this.exitFocusIndex === 0) this.confirmExit();
      else this.closeExitModal();
      return;
    }

    if (this.joinModal.visible) {
      if (this.modalFocusIndex === 0) {
        SoundSystem.playSwing();
        this.virtualKeyboard?.open({
          title: 'ENTER INVITE CODE',
          initialValue: this.joinCode,
          maxLength: 6,
          uppercaseOnly: true,
          allowSymbols: false,
          onChange: (val) => {
            this.joinCode = val.toUpperCase();
            this.refreshTextboxes();
          },
          onEnter: (val) => {
            this.joinCode = val.trim().toUpperCase();
            this.refreshTextboxes();
            if (this.joinCode.length === 4 || /^\d{6}$/.test(this.joinCode)) {
              this.submitJoinCode();
            } else {
              this.modalFocusIndex = 1;
              this.refreshMobileFocus();
            }
          },
          onCancel: () => {
            this.refreshMobileFocus();
          },
        });
      } else if (this.modalFocusIndex === 1) {
        this.submitJoinCode();
      } else {
        this.closeJoinModal();
      }
      return;
    }

    const nameIdx = this.menuButtons.length;
    const skinsIdx = this.menuButtons.length + 1;
    const petsIdx = this.menuButtons.length + 2;
    const hasIap = isIapBuild();

    if (this.mobileFocusIndex === skinsIdx && (this.dlcUnlocked || hasIap)) {
      if (this.dlcUnlocked) {
        SoundSystem.playPickup();
        this.scene.start('SkinScene');
      } else {
        this.openIapFor('SkinScene');
      }
      return;
    }

    if (this.mobileFocusIndex === petsIdx && (this.dlcUnlocked || hasIap)) {
      if (this.dlcUnlocked) {
        SoundSystem.playPickup();
        this.scene.start('PetScene');
      } else {
        this.openIapFor('PetScene');
      }
      return;
    }

    if (this.mobileFocusIndex === nameIdx && !isSteamworksBuild()) {
      SoundSystem.playSwing();
      this.activeField = 'none';
      this.virtualKeyboard?.open({
        title: 'ENTER USERNAME',
        initialValue: this.playerName,
        maxLength: 12,
        uppercaseOnly: false,
        allowSymbols: true,
        onChange: (val) => {
          this.nameFromService = false;
          this.playerName = val.replace(/[^a-zA-Z0-9 _-]/g, '');
          this.saveUsername();
          this.refreshTextboxes();
        },
        onEnter: (val) => {
          this.nameFromService = false;
          this.playerName = sanitizeUsername(val);
          this.saveUsername();
          this.refreshTextboxes();
          this.refreshMobileFocus();
        },
        onCancel: () => {
          this.refreshMobileFocus();
        },
      });
      return;
    }

    this.menuButtons[this.mobileFocusIndex]?.onClick();
  }

  private refreshMobileFocus(): void {
    const showFocus = isMobileMode() || isAndroidTvBuild() || inputSystem.controlType === 'gamepad';
    const nameIdx = this.menuButtons.length;
    const skinsIdx = this.menuButtons.length + 1;
    const petsIdx = this.menuButtons.length + 2;

    this.menuButtons.forEach((b, idx) => {
      const focused =
        (showFocus && !this.modalOpen && this.mobileFocusIndex === idx) ||
        (!showFocus && !this.modalOpen && this.hoveredBg === b.bg);
      b.bg.setTexture(focused ? 'ui_btn_hover' : 'ui_btn');
      b.txt.setTint(focused ? 0xffe066 : b.idleTint);
    });

    if (this.dlcUnlocked || isIapBuild()) {
      const skinsFocused =
        (showFocus && !this.modalOpen && this.mobileFocusIndex === skinsIdx) ||
        (!showFocus && !this.modalOpen && this.hoveredBg === this.skinsBtnBg);
      this.skinsBtnBg?.setTexture(skinsFocused ? 'ui_btn_hover' : 'ui_btn');
      this.skinsBtnTxt?.setTint(skinsFocused ? 0xffe066 : 0x66ffd9);

      const petsFocused =
        (showFocus && !this.modalOpen && this.mobileFocusIndex === petsIdx) ||
        (!showFocus && !this.modalOpen && this.hoveredBg === this.petsBtnBg);
      this.petsBtnBg?.setTexture(petsFocused ? 'ui_btn_hover' : 'ui_btn');
      this.petsBtnTxt?.setTint(petsFocused ? 0xffe066 : 0x66ffd9);
    }

    if (showFocus && !this.modalOpen && this.mobileFocusIndex === nameIdx) {
      this.nameBoxBg.setStrokeStyle(2, 0xffe066);
      this.nameText.setTint(0xffe066);
    } else if (this.activeField !== 'name') {
      this.nameBoxBg.setStrokeStyle(1, 0x6c5bb3);
      this.nameText.setTint(0xffffff);
    }

    if (this.exitModal.visible) {
      this.exitYesBg.setTexture(this.exitFocusIndex === 0 ? 'ui_btn_hover' : 'ui_btn');
      this.exitYesTxt.setTint(this.exitFocusIndex === 0 ? 0xffe066 : 0xffffff);
      this.exitNoBg.setTexture(this.exitFocusIndex === 1 ? 'ui_btn_hover' : 'ui_btn');
      this.exitNoTxt.setTint(this.exitFocusIndex === 1 ? 0xffe066 : 0xffffff);
    }

    if (this.joinModal.visible && showFocus) {
      this.codeBoxBg.setStrokeStyle(this.modalFocusIndex === 0 ? 2 : 1, this.modalFocusIndex === 0 ? 0xffe066 : 0x6c5bb3);
      this.joinBtnBg.setTexture(this.modalFocusIndex === 1 ? 'ui_btn_hover' : 'ui_btn');
      this.joinBtnTxt.setTint(this.modalFocusIndex === 1 ? 0xffe066 : 0xffffff);
      this.cancelBtnBg.setTexture(this.modalFocusIndex === 2 ? 'ui_btn_hover' : 'ui_btn');
      this.cancelBtnTxt.setTint(this.modalFocusIndex === 2 ? 0xffe066 : 0xffffff);
    }
  }

  private getChosenAvatarId(): string {
    if (this.dlcUnlocked) {
      return ALL_SELECTABLE_AVATARS[this.selectedAvatarIndex]?.id ?? pickRandomPaletteId();
    }
    return pickRandomPaletteId();
  }

  private getChosenPetId(): string | null {
    if (!this.dlcUnlocked) return null;
    return getSavedPetId();
  }

  private applyDlcAvatarSelection(): void {
    const entry = ALL_SELECTABLE_AVATARS[this.selectedAvatarIndex] ?? ALL_SELECTABLE_AVATARS[0];
    if (this.previewSprite?.active) {
      this.previewSprite.setTexture(`player_${entry.id}`, 0);
    }
    this.skinsBtnBg?.setVisible(true);
    this.skinsBtnTxt?.setVisible(true);
    this.petsBtnBg?.setVisible(true);
    this.petsBtnTxt?.setVisible(true);

    const petId = this.getChosenPetId();
    const petDef = getPetById(petId);
    if (this.previewPetSprite?.active) {
      if (petDef) {
        this.previewPetSprite.setTexture(`pet_${petDef.id}`, 0).setVisible(true);
      } else {
        this.previewPetSprite.setVisible(false);
      }
    }
  }

  private openIapFor(targetScene: 'SkinScene' | 'PetScene'): void {
    if (this.modalOpen || !isIapBuild() || this.iapPurchaseInFlight) return;
    this.iapPurchaseInFlight = true;
    this.showIapStatus('OPENING STORE...', 0x66ffd9, 0);
    SoundSystem.playPickup();
    void steamSystem
      .purchaseAvatarDlcDetailed()
      .then((res) => {
        this.iapPurchaseInFlight = false;
        if (!this.scene.isActive('MenuScene')) return;
        if (res.unlocked) {
          this.iapStatusTxt?.setVisible(false);
          this.dlcUnlocked = true;
          this.applyDlcAvatarSelection();
          this.refreshMobileFocus();
          this.scene.start(targetScene);
          return;
        }
        if (!res.cancelled) {
          const msg = (res.error || 'STORE UNAVAILABLE').toUpperCase().slice(0, 34);
          this.showIapStatus(msg, 0xf49ac1, 3500);
        } else {
          this.iapStatusTxt?.setVisible(false);
        }
      })
      .catch(() => {
        this.iapPurchaseInFlight = false;
        if (this.scene.isActive('MenuScene')) {
          this.showIapStatus('STORE UNAVAILABLE', 0xf49ac1, 3500);
        }
      });
  }

  private showIapStatus(message: string, color: number, autoHideMs: number): void {
    this.iapStatusTimer?.remove(false);
    this.iapStatusTimer = undefined;
    if (!this.iapStatusTxt?.active) return;
    this.iapStatusTxt.setText(message).setTint(color).setVisible(true);
    if (autoHideMs > 0) {
      this.iapStatusTimer = this.time.delayedCall(autoHideMs, () => {
        if (this.iapStatusTxt?.active) {
          this.iapStatusTxt.setVisible(false);
        }
      });
    }
  }

  private cyclePalette(_dir: number): void {
    if (!this.dlcUnlocked || this.modalOpen) return;
    SoundSystem.playPickup();
    this.scene.start('SkinScene');
  }

  update(_time: number, delta: number): void {
    const dt = delta / 1000;
    const maxX = isKaiOsBuild() ? this.scale.width - 8 : 352;
    const maxY = isKaiOsBuild() ? this.scale.height - 8 : 262;
    for (const f of this.fireflies) {
      f.phase += dt * 3;
      f.sprite.x += f.vx * dt;
      f.sprite.y += f.vy * dt;
      f.sprite.setAlpha(0.35 + 0.45 * Math.abs(Math.sin(f.phase)));
      if (f.sprite.x < 8) f.sprite.x = maxX;
      if (f.sprite.x > maxX) f.sprite.x = 8;
      if (f.sprite.y < 8) f.sprite.y = maxY;
      if (f.sprite.y > maxY) f.sprite.y = 8;
    }
  }
}
