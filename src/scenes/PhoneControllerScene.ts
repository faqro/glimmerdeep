import Phaser from 'phaser';
import { SoundSystem } from '../audio/SoundSystem';
import { mobileInput } from '../mobile/MobileInput';
import {
  enterControllerLandscapeMode,
  exitControllerLandscapeMode,
  setControllerBannerStatus,
} from '../mobile/MobileShell';
import { net } from '../systems/MultiplayerSystem';
import { settingsSystem } from '../systems/SettingsSystem';
import { phoneControllerClient, PhoneHudPacket } from '../systems/PhoneControllerSystem';

export class PhoneControllerScene extends Phaser.Scene {
  private roomCode = '';
  private playerName = 'Phone';
  private iconCache = new Map<string, string>();
  private lastSentStateJson = '';
  private lastSendAt = 0;
  private triedAlternateBackend = false;
  private inGame = false;

  private unsubBtn?: () => void;
  private unsubSlot?: () => void;
  private unsubNav?: () => void;

  constructor() {
    super({ key: 'PhoneControllerScene' });
  }

  create(data?: { code?: string; playerName?: string }): void {
    this.roomCode = (data?.code || '').trim();
    this.playerName = (data?.playerName || 'Phone').trim() || 'Phone';
    this.lastSentStateJson = '';
    this.lastSendAt = 0;
    this.triedAlternateBackend = false;
    this.inGame = false;

    mobileInput.setHudState({
      inGame: false,
      activeSlot: 0,
      inventory: [null, null, null],
      hp: 16,
      maxHp: 16,
      shield: 0,
      stamina: 4,
      maxStamina: 4,
      shards: 0,
      statusEffects: [],
    });

    enterControllerLandscapeMode(() => this.disconnectAndExit());
    setControllerBannerStatus(`CONNECTING (${this.roomCode})...`, '#ffe066');

    phoneControllerClient.onWelcome = (welcome) => {
      if (!this.scene.isActive('PhoneControllerScene')) return;
      if (welcome.accepted) {
        SoundSystem.playUnlock();
        setControllerBannerStatus(
          `${welcome.playerName} • CONTROLLER READY (${this.roomCode})`,
          '#66ffd9'
        );
      } else {
        SoundSystem.playHit();
        setControllerBannerStatus(welcome.reason || 'CONNECTION REJECTED', '#ff5d8f');
        this.time.delayedCall(1800, () => {
          if (this.scene.isActive('PhoneControllerScene')) {
            this.disconnectAndExit();
          }
        });
      }
    };

    phoneControllerClient.onHud = (hud) => {
      if (!this.scene.isActive('PhoneControllerScene')) return;
      this.inGame = hud.inGame;
      this.applyRemoteHud(hud);
    };

    phoneControllerClient.onDisconnected = (reason) => {
      if (!this.scene.isActive('PhoneControllerScene')) return;
      SoundSystem.playHit();
      setControllerBannerStatus(reason || 'DISCONNECTED', '#ff5d8f');
      this.time.delayedCall(1200, () => {
        if (this.scene.isActive('PhoneControllerScene')) {
          this.disconnectAndExit();
        }
      });
    };

    phoneControllerClient.connect(this.roomCode, this.playerName);

    // Retry with alternate signaling backend if not connected within 8s, then switch back after 16s
    const initialBackend = net.signalingBackend;
    this.time.delayedCall(8000, () => {
      if (!this.scene.isActive('PhoneControllerScene')) return;
      if (!phoneControllerClient.connected && !this.triedAlternateBackend) {
        this.triedAlternateBackend = true;
        const alt = initialBackend === 'nostr' ? 'mqtt' : 'nostr';
        setControllerBannerStatus(`RETRYING (${alt.toUpperCase()})...`, '#ffe066');
        phoneControllerClient.reconnectWithBackend(this.roomCode, this.playerName, alt);
      }
    });

    this.time.delayedCall(16000, () => {
      if (!this.scene.isActive('PhoneControllerScene')) return;
      if (!phoneControllerClient.connected && net.signalingBackend !== initialBackend) {
        setControllerBannerStatus(`RETRYING (${initialBackend.toUpperCase()})...`, '#ffe066');
        phoneControllerClient.reconnectWithBackend(this.roomCode, this.playerName, initialBackend);
      }
    });

    this.unsubBtn = mobileInput.onButton((btn) => {
      if (!phoneControllerClient.connected) {
        if (btn === 'esc') this.disconnectAndExit();
        return;
      }
      if (btn === 'esc') {
        if (!this.inGame) {
          this.disconnectAndExit();
          return;
        }
        phoneControllerClient.sendButton({ btn: 'pause' });
      } else if (btn === 'space') {
        phoneControllerClient.sendButton({ btn: 'dodge' });
      } else if (btn === 'e') {
        phoneControllerClient.sendButton({ btn: 'interact' });
      } else if (btn === 'q') {
        phoneControllerClient.sendButton({ btn: 'drop' });
      } else if (btn === 'tab') {
        phoneControllerClient.sendButton({ btn: 'map' });
      }
    });

    this.unsubSlot = mobileInput.onSelectSlot((slotIdx) => {
      if (!phoneControllerClient.connected) return;
      SoundSystem.playSwing();
      phoneControllerClient.sendButton({ btn: 'slot', slot: slotIdx });
    });

    this.unsubNav = mobileInput.onNav((dir) => {
      if (!phoneControllerClient.connected) return;
      phoneControllerClient.sendButton({ btn: 'nav', nav: dir });
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubBtn?.();
      this.unsubSlot?.();
      this.unsubNav?.();
      phoneControllerClient.onWelcome = undefined;
      phoneControllerClient.onHud = undefined;
      phoneControllerClient.onDisconnected = undefined;
      phoneControllerClient.disconnect();
      mobileInput.setHudState({ inGame: false, activeSlot: 0, inventory: [null, null, null] });
      exitControllerLandscapeMode();
    });
  }

  private disconnectAndExit(): void {
    SoundSystem.playHit();
    this.scene.start('MenuScene');
  }

  private getIconDataUrl(iconKey: string): string {
    const cached = this.iconCache.get(iconKey);
    if (cached) return cached;
    if (!this.textures.exists(iconKey)) return '';
    const tex = this.textures.get(iconKey);
    const src = tex.getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const canvas = document.createElement('canvas');
    canvas.width = src.width || 16;
    canvas.height = src.height || 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(src, 0, 0);
    const url = canvas.toDataURL();
    this.iconCache.set(iconKey, url);
    return url;
  }

  private applyRemoteHud(hud: PhoneHudPacket): void {
    mobileInput.setHudState({
      inGame: hud.inGame,
      activeSlot: hud.activeSlot,
      hp: hud.hp,
      maxHp: hud.maxHp,
      shield: hud.shield,
      stamina: hud.stamina,
      maxStamina: hud.maxStamina,
      shards: hud.shards,
      statusEffects: hud.statusEffects,
      inventory: hud.inventory.map((slot) =>
        slot
          ? {
              name: slot.name,
              description: slot.description,
              uses: slot.uses,
              maxUses: slot.maxUses,
              iconDataUrl: this.getIconDataUrl(slot.iconKey),
              rarity: slot.rarity,
            }
          : null
      ),
    });
  }

  update(): void {
    if (!phoneControllerClient.connected) return;

    if (mobileInput.consumeAttack()) {
      phoneControllerClient.sendButton({ btn: 'attack' });
    }
    if (mobileInput.consumeDodge()) {
      phoneControllerClient.sendButton({ btn: 'dodge' });
    }

    const pkt = {
      mx: Math.round(mobileInput.moveX * 100) / 100,
      my: Math.round(mobileInput.moveY * 100) / 100,
      da: mobileInput.dpadActive,
      dx: mobileInput.dpadDirX,
      dy: mobileInput.dpadDirY,
      ang: Math.round(mobileInput.dpadAngle * 1000) / 1000,
      aa: settingsSystem.current.autoAim,
    };

    const json = JSON.stringify(pkt);
    const now = performance.now();
    if (json !== this.lastSentStateJson || (now - this.lastSendAt >= 120 && (pkt.mx !== 0 || pkt.my !== 0 || pkt.da))) {
      this.lastSentStateJson = json;
      this.lastSendAt = now;
      phoneControllerClient.sendState(pkt);
    }
  }
}
