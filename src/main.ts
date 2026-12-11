import './kaios/polyfills';
import Phaser from 'phaser';
import { installKaiOsInput } from './kaios/KaiOsInput';
import { kaiAds } from './kaios/KaiAds';
import { isKaiOsBuild } from './kaios/KaiOsBuild';
import { getKaiOsHeight, KAIOS_W } from './kaios/KaiOsLayout';
import { isMobileBuild } from './mobile/MobileInput';
import { mountMobileShell } from './mobile/MobileShell';
import { settingsSystem } from './systems/SettingsSystem';
import { isWideTvLayout } from './utils/TvLayout';
import { BootScene } from './scenes/BootScene';
import { ControllerPromptScene } from './scenes/ControllerPromptScene';
import { CreditsScene } from './scenes/CreditsScene';
import { GameOverScene } from './scenes/GameOverScene';
import { GameScene } from './scenes/GameScene';
import { JournalScene } from './scenes/JournalScene';
import { LeaderboardScene } from './scenes/LeaderboardScene';
import { LobbyScene } from './scenes/LobbyScene';
import { LocalLobbyScene } from './scenes/LocalLobbyScene';
import { LootboxScene } from './scenes/LootboxScene';
import { MenuScene } from './scenes/MenuScene';
import { PetScene } from './scenes/PetScene';
import { PhoneControllerScene } from './scenes/PhoneControllerScene';
import { SettingsScene } from './scenes/SettingsScene';
import { SkinScene } from './scenes/SkinScene';
import { UIScene } from './scenes/UIScene';

if (isMobileBuild()) {
  mountMobileShell();
  settingsSystem.applyCrtScanlines();
}

if (isKaiOsBuild()) {
  installKaiOsInput();
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: isKaiOsBuild() ? KAIOS_W : isWideTvLayout() ? 480 : 360,
  height: isKaiOsBuild() ? getKaiOsHeight() : 270,
  backgroundColor: '#0b0917',
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  render: {
    pixelArt: true,
    antialias: false,
    roundPixels: true,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.NO_CENTER,
  },
  // The KaiOS keypad is read by KaiOsInput; Phaser's own keyboard listeners are pointed at a detached
  // element so no key reaches the keyboard controls (the build intentionally has no keyboard support).
  ...(isKaiOsBuild() ? { input: { keyboard: { target: document.createElement('div') } } } : {}),
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [
    BootScene,
    MenuScene,
    ControllerPromptScene,
    SettingsScene,
    SkinScene,
    PetScene,
    JournalScene,
    LeaderboardScene,
    LobbyScene,
    LocalLobbyScene,
    PhoneControllerScene,
    GameScene,
    UIScene,
    GameOverScene,
    CreditsScene,
    ...(isKaiOsBuild() ? [LootboxScene] : []),
  ],
};

const game = new Phaser.Game(config);
if (isKaiOsBuild()) {
  kaiAds.attach(game);
}
