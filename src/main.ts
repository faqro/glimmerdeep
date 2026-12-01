import Phaser from 'phaser';
import { isMobileBuild } from './mobile/MobileInput';
import { mountMobileShell } from './mobile/MobileShell';
import { settingsSystem } from './systems/SettingsSystem';
import { isAndroidTvBuild } from './utils/TvLayout';
import { BootScene } from './scenes/BootScene';
import { CreditsScene } from './scenes/CreditsScene';
import { GameOverScene } from './scenes/GameOverScene';
import { GameScene } from './scenes/GameScene';
import { JournalScene } from './scenes/JournalScene';
import { LeaderboardScene } from './scenes/LeaderboardScene';
import { LobbyScene } from './scenes/LobbyScene';
import { LocalLobbyScene } from './scenes/LocalLobbyScene';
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

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: isAndroidTvBuild() ? 480 : 360,
  height: 270,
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
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [BootScene, MenuScene, SettingsScene, SkinScene, PetScene, JournalScene, LeaderboardScene, LobbyScene, LocalLobbyScene, PhoneControllerScene, GameScene, UIScene, GameOverScene, CreditsScene],
};

new Phaser.Game(config);
