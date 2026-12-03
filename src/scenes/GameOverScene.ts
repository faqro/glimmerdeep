import Phaser from 'phaser';
import { addPixelText } from '../assets/PixelFont';
import { SoundSystem } from '../audio/SoundSystem';
import { kaiAds } from '../kaios/KaiAds';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { recordGameFinished } from '../kaios/KaiOsProgress';
import { isMobileMode, NavDir, VirtualButton } from '../mobile/MobileInput';
import { inputSystem } from '../systems/InputSystem';
import { net } from '../systems/MultiplayerSystem';
import { phoneControllerHost } from '../systems/PhoneControllerSystem';
import { getMenuViewportWidth, setupMenuViewport } from '../utils/TvLayout';

export interface GameOverData {
  victory: boolean;
  levelReached: number;
  shardsCollected: number;
  enemiesDefeated: number;
}

export class GameOverScene extends Phaser.Scene {
  private unsubNav?: () => void;
  private unsubBtn?: () => void;

  constructor() {
    super({ key: 'GameOverScene' });
  }

  create(data: GameOverData): void {
    setupMenuViewport(this, 'center');
    if (phoneControllerHost.active) {
      phoneControllerHost.uiForwarding = true;
      phoneControllerHost.uiForwardPause = true;
    }
    SoundSystem.stopBossEvilLaughLoop();
    SoundSystem.setMusicTrack('menu');
    // Keypad users are usually mashing OK (attack) when they die; give the result screen a moment before
    // buttons work, and show the finished-game ad once the screen has been seen.
    const inputReadyAt = performance.now() + (isKaiOsBuild() ? 700 : 0);
    if (isKaiOsBuild() && recordGameFinished()) {
      this.time.delayedCall(600, () => void kaiAds.showFullscreen('game_end'));
    }
    net.onLobbyUpdate = undefined;
    net.onGameStart = undefined;
    net.onRemotePlayerState = undefined;
    net.onWorldSync = undefined;
    net.onRoomSync = undefined;
    net.onRemoteAttack = undefined;
    net.onRemoteInteract = undefined;
    net.onPeerJoined = undefined;
    net.onPeerLeft = undefined;

    const kos = isKaiOsBuild();
    // On KaiOS the 360x270 design is shown unscaled around its centre, so the backdrop only needs to be oversized
    // and the 270px panel/buttons are narrowed to fit the 240px screen.
    if (kos) this.add.rectangle(180, 135, 480, 480, 0x0b0917);
    else this.add.rectangle(180, 135, getMenuViewportWidth(), 270, 0x0b0917);
    const glow = this.add
      .image(180, 90, 'glow_soft')
      .setScale(3.5)
      .setTint(data.victory ? 0x66ffd9 : 0xff47b6)
      .setAlpha(0.35)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: glow, alpha: 0.55, duration: 1800, yoyo: true, repeat: -1 });

    this.add.image(180, 135, 'ui_panel').setDisplaySize(kos ? 228 : 270, 168);

    addPixelText(
      this,
      180,
      78,
      data.victory ? 'EVERHEART RESTORED!' : 'THE LIGHT FADED...',
      16,
      data.victory ? 0x66ffd9 : 0xf49ac1,
      0.5,
      0.5,
      250
    );

    addPixelText(this, 180, 108, `Floor Reached: ${data.levelReached} / 6`, 8, 0xffffff, 0.5, 0.5);
    addPixelText(this, 180, 124, `Shards Gathered: ${data.shardsCollected}`, 8, 0x6ef3ff, 0.5, 0.5);
    addPixelText(this, 180, 140, `Foes Banished: ${data.enemiesDefeated}`, 8, 0xffe066, 0.5, 0.5);

    if (net.mode === 'solo') {
      const btn = this.add.image(180, 186, 'ui_btn').setDisplaySize(130, 22);
      const btnTxt = addPixelText(this, 180, 186, 'MAIN MENU', 8, 0xffffff, 0.5, 0.5);
      const goMenu = () => {
        SoundSystem.playPickup();
        net.disconnect();
        this.scene.start('MenuScene');
      };

      if (isMobileMode() || inputSystem.controlType === 'gamepad' || phoneControllerHost.active) {
        btn.setTexture('ui_btn_hover');
        btnTxt.setTint(0xffe066);
      }
      btn.setInteractive({ useHandCursor: true });
      btn.on('pointerover', () => btn.setTexture('ui_btn_hover'));
      btn.on('pointerout', () => btn.setTexture('ui_btn'));
      btn.on('pointerdown', goMenu);
      this.unsubBtn = inputSystem.onButton((b) => {
        if (performance.now() < inputReadyAt) return;
        if (b === 'e' || b === 'space' || b === 'esc') goMenu();
      });
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        phoneControllerHost.uiForwarding = false;
        phoneControllerHost.uiForwardPause = false;
        this.unsubBtn?.();
      });
      return;
    }

    const statusHint = addPixelText(
      this,
      180,
      160,
      net.mode === 'host' ? '' : 'Waiting for host to Play Again...',
      8,
      0xb8a1ff,
      0.5,
      0.5,
      250
    );

    const menuBtnX = kos ? 124 : 115;
    const againBtnX = kos ? 236 : 245;
    const menuBtn = this.add.image(menuBtnX, 188, 'ui_btn').setDisplaySize(kos ? 104 : 106, 22);
    const menuTxt = addPixelText(this, menuBtnX, 188, 'MAIN MENU', 8, 0xffffff, 0.5, 0.5);
    const onMenu = () => {
      SoundSystem.playPickup();
      net.disconnect();
      this.scene.start('MenuScene');
    };
    menuBtn.setInteractive({ useHandCursor: true });
    menuBtn.on('pointerover', () => menuBtn.setTexture('ui_btn_hover'));
    menuBtn.on('pointerout', () => menuBtn.setTexture('ui_btn'));
    menuBtn.on('pointerdown', onMenu);

    let playAgainReady = net.mode === 'host';
    const playAgainBtn = this.add
      .image(againBtnX, 188, 'ui_btn')
      .setDisplaySize(kos ? 104 : 116, 22)
      .setAlpha(playAgainReady ? 1 : 0.4);
    const playAgainTxt = addPixelText(this, againBtnX, 188, 'PLAY AGAIN', 8, playAgainReady ? 0xffffff : 0x9d8ce0, 0.5, 0.5);

    const onPlayAgain = () => {
      if (!playAgainReady) return;
      SoundSystem.playUnlock();
      if (net.mode === 'host') {
        net.broadcastPlayAgain();
        net.broadcastLobbySelf(true);
      } else {
        net.broadcastLobbySelf(false);
      }
      net.onPlayAgain = undefined;
      net.onHostMigrated = undefined;
      this.scene.start('LobbyScene');
    };

    playAgainBtn.setInteractive({ useHandCursor: playAgainReady });
    playAgainBtn.on('pointerover', () => {
      if (playAgainReady) playAgainBtn.setTexture('ui_btn_hover');
    });
    playAgainBtn.on('pointerout', () => playAgainBtn.setTexture('ui_btn'));
    playAgainBtn.on('pointerdown', onPlayAgain);

    let focusIdx = playAgainReady ? 1 : 0;
    const refreshFocus = () => {
      if (!isMobileMode() && inputSystem.controlType !== 'gamepad') return;
      menuBtn.setTexture(focusIdx === 0 ? 'ui_btn_hover' : 'ui_btn');
      menuTxt.setTint(focusIdx === 0 ? 0xffe066 : 0xffffff);
      playAgainBtn.setTexture(focusIdx === 1 ? 'ui_btn_hover' : 'ui_btn');
      playAgainTxt.setTint(focusIdx === 1 ? 0xffe066 : playAgainReady ? 0xffffff : 0x9d8ce0);
    };

    refreshFocus();
    this.unsubNav = inputSystem.onNav((dir: NavDir) => {
      if (dir === 'left' || dir === 'right') {
        SoundSystem.playSwing();
        focusIdx = focusIdx === 0 ? 1 : 0;
        refreshFocus();
      }
    });
    this.unsubBtn = inputSystem.onButton((b: VirtualButton) => {
      if (performance.now() < inputReadyAt) return;
      if (b === 'esc') {
        onMenu();
        return;
      }
      if (b === 'e' || b === 'space') {
        if (focusIdx === 0) onMenu();
        else onPlayAgain();
      }
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubNav?.();
      this.unsubBtn?.();
    });

    net.onPlayAgain = () => {
      playAgainReady = true;
      playAgainBtn.setAlpha(1);
      playAgainBtn.setInteractive({ useHandCursor: true });
      playAgainTxt.setText('REJOIN PARTY').setTint(0xffffff);
      statusHint.setText('Host opened the party!').setTint(0x66ffd9);
      SoundSystem.playPickup();
      refreshFocus();
    };

    net.onHostMigrated = (_newHostPeerId, isLocalNewHost) => {
      if (isLocalNewHost) {
        playAgainReady = true;
        playAgainBtn.setAlpha(1);
        playAgainBtn.setInteractive({ useHandCursor: true });
        playAgainTxt.setText('PLAY AGAIN').setTint(0xffffff);
        statusHint.setText('You are now Host!').setTint(0xffe066);
        refreshFocus();
      }
    };
  }
}
