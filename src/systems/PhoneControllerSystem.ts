import { joinRoom as joinNostrRoom, JsonValue, Room } from 'trystero';
import { joinRoom as joinMqttRoom } from '@trystero-p2p/mqtt';
import { NavDir } from '../mobile/MobileInput';
import { inputSystem } from './InputSystem';
import { MQTT_RELAY_URLS, net, NOSTR_RELAY_URLS, resolveIceServers, SignalingBackend } from './MultiplayerSystem';

const PHONEPAD_APP_ID = 'glimmerdeep-phonepad-v1';
const MAX_PHONE_PLAYERS = 4;

export interface PhoneStatePacket {
  [key: string]: JsonValue;
  mx: number;
  my: number;
  da: boolean;
  dx: number;
  dy: number;
  ang: number;
  // The phone's own Auto-aim setting; the host does the snapping because it knows where the enemies are.
  aa: boolean;
}

export type PhoneButtonKind = 'attack' | 'dodge' | 'interact' | 'drop' | 'map' | 'pause' | 'slot' | 'nav';

export interface PhoneButtonPacket {
  [key: string]: JsonValue | undefined;
  btn: PhoneButtonKind;
  slot?: number;
  nav?: NavDir;
}

export interface PhoneHelloPacket {
  [key: string]: JsonValue;
  name: string;
}

export interface PhoneWelcomePacket {
  [key: string]: JsonValue | undefined;
  accepted: boolean;
  slotIndex: number;
  playerName: string;
  reason?: string;
}

export interface PhoneHudSlot {
  [key: string]: JsonValue;
  name: string;
  description: string;
  uses: number;
  maxUses: number;
  iconKey: string;
  rarity: string;
}

export interface PhoneHudPacket {
  [key: string]: JsonValue;
  inGame: boolean;
  activeSlot: number;
  hp: number;
  maxHp: number;
  shield: number;
  stamina: number;
  maxStamina: number;
  shards: number;
  statusEffects: Array<{ id: string; color: number; remainingMs: number }>;
  inventory: Array<PhoneHudSlot | null>;
}

interface RemotePhoneState {
  peerId: string;
  name: string;
  slotIndex: number;
  moveX: number;
  moveY: number;
  dpadActive: boolean;
  dpadDirX: number;
  dpadDirY: number;
  dpadAngle: number;
  autoAim: boolean;
  attackQueued: boolean;
  dodgeQueued: boolean;
  interactQueued: boolean;
  dropQueued: boolean;
  mapQueued: boolean;
  pauseQueued: boolean;
  selectSlotQueued: number | null;
  navQueued: NavDir | null;
  lastHudJson: string;
}

async function createPhonePadRoom(code: string, backend: SignalingBackend): Promise<Room> {
  const iceServers = await resolveIceServers();
  const baseConfig = {
    appId: PHONEPAD_APP_ID,
    trickleIce: false,
    rtcConfig: {
      iceServers,
      iceCandidatePoolSize: 4,
    },
  };

  if (backend === 'mqtt') {
    return joinMqttRoom(
      {
        ...baseConfig,
        relayConfig: {
          urls: MQTT_RELAY_URLS,
          redundancy: MQTT_RELAY_URLS.length,
        },
      },
      `gd-pad-${code}`
    );
  }

  return joinNostrRoom(
    {
      ...baseConfig,
      relayConfig: {
        urls: NOSTR_RELAY_URLS,
        redundancy: NOSTR_RELAY_URLS.length,
      },
    },
    `gd-pad-${code}`
  );
}

class PhoneControllerHost {
  public active = false;
  public roomCode = '';
  public inGame = false;
  public uiForwarding = false;
  public uiForwardPause = false;

  private room: Room | null = null;
  private connectGen = 0;
  private phones = new Map<string, RemotePhoneState>();
  private sendWelcomeFn: ((data: PhoneWelcomePacket, target?: string) => void) | null = null;
  private sendHudFn: ((data: PhoneHudPacket, target?: string) => void) | null = null;

  public onPhoneJoined?: (peerId: string, name: string) => number | null;
  public onPhoneLeft?: (peerId: string) => void;

  public static generateRoomCode(): string {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += Math.floor(Math.random() * 10).toString();
    }
    return code;
  }

  public start(): string {
    this.stop();
    const code = PhoneControllerHost.generateRoomCode();
    this.active = true;
    this.inGame = false;
    this.roomCode = code;
    void this.connect(code);
    return code;
  }

  private async connect(code: string): Promise<void> {
    const gen = ++this.connectGen;
    const room = await createPhonePadRoom(code, net.signalingBackend);
    if (gen !== this.connectGen || !this.active) {
      room.leave().catch(() => {});
      return;
    }

    this.room = room;
    const helloAct = room.makeAction<PhoneHelloPacket>('hello');
    const welcomeAct = room.makeAction<PhoneWelcomePacket>('welcome');
    const stateAct = room.makeAction<PhoneStatePacket>('state');
    const btnAct = room.makeAction<PhoneButtonPacket>('btn');
    const hudAct = room.makeAction<PhoneHudPacket>('hud');

    this.sendWelcomeFn = (data, target) => {
      welcomeAct.send(data, target ? { target } : undefined).catch(() => {});
    };
    this.sendHudFn = (data, target) => {
      hudAct.send(data, target ? { target } : undefined).catch(() => {});
    };

    helloAct.onMessage((data, ctx) => {
      const peerId = ctx.peerId;
      if (!this.active || this.room !== room) return;
      const existing = this.phones.get(peerId);
      if (existing) {
        this.sendWelcomeFn?.({
          accepted: true,
          slotIndex: existing.slotIndex,
          playerName: existing.name,
        }, peerId);
        return;
      }

      if (this.inGame) {
        this.sendWelcomeFn?.({
          accepted: false,
          slotIndex: -1,
          playerName: '',
          reason: 'GAME IN PROGRESS',
        }, peerId);
        return;
      }

      if (this.phones.size >= MAX_PHONE_PLAYERS) {
        this.sendWelcomeFn?.({
          accepted: false,
          slotIndex: -1,
          playerName: '',
          reason: 'PARTY FULL',
        }, peerId);
        return;
      }

      const cleanName = (data?.name || 'Phone').trim().slice(0, 12) || 'Phone';
      const assignedSlot = this.onPhoneJoined?.(peerId, cleanName) ?? null;
      if (assignedSlot === null || assignedSlot < 0) {
        this.sendWelcomeFn?.({
          accepted: false,
          slotIndex: -1,
          playerName: '',
          reason: 'PARTY FULL',
        }, peerId);
        return;
      }

      const pTag = `P${assignedSlot + 1}`;
      const displayName =
        !cleanName || cleanName === 'Wanderer' || cleanName === 'Phone'
          ? pTag
          : `${cleanName} (${pTag})`;

      this.phones.set(peerId, {
        peerId,
        name: displayName,
        slotIndex: assignedSlot,
        moveX: 0,
        moveY: 0,
        dpadActive: false,
        dpadDirX: 0,
        dpadDirY: 0,
        dpadAngle: 0,
        autoAim: false,
        attackQueued: false,
        dodgeQueued: false,
        interactQueued: false,
        dropQueued: false,
        mapQueued: false,
        pauseQueued: false,
        selectSlotQueued: null,
        navQueued: null,
        lastHudJson: '',
      });

      this.sendWelcomeFn?.({
        accepted: true,
        slotIndex: assignedSlot,
        playerName: displayName,
      }, peerId);
    });

    stateAct.onMessage((data, ctx) => {
      const peerId = ctx.peerId;
      const p = this.phones.get(peerId);
      if (!p || !data) return;
      p.moveX = typeof data.mx === 'number' ? data.mx : 0;
      p.moveY = typeof data.my === 'number' ? data.my : 0;
      p.dpadActive = Boolean(data.da);
      p.dpadDirX = typeof data.dx === 'number' ? data.dx : 0;
      p.dpadDirY = typeof data.dy === 'number' ? data.dy : 0;
      p.dpadAngle = typeof data.ang === 'number' ? data.ang : p.dpadAngle;
      p.autoAim = Boolean(data.aa);
    });

    btnAct.onMessage((data, ctx) => {
      const peerId = ctx.peerId;
      const p = this.phones.get(peerId);
      if (!p || !data) return;
      if (this.uiForwarding) {
        if (data.btn === 'nav' && data.nav) {
          inputSystem.emitExternalNav(data.nav);
          return;
        }
        if (data.btn === 'interact') {
          inputSystem.emitExternalButton('e');
          return;
        }
        if (data.btn === 'dodge') {
          inputSystem.emitExternalButton('space');
          return;
        }
        if (data.btn === 'pause' && this.uiForwardPause) {
          inputSystem.emitExternalButton('esc');
          return;
        }
      }
      switch (data.btn) {
        case 'attack':
          p.attackQueued = true;
          break;
        case 'dodge':
          p.dodgeQueued = true;
          break;
        case 'interact':
          p.interactQueued = true;
          break;
        case 'drop':
          p.dropQueued = true;
          break;
        case 'map':
          p.mapQueued = true;
          break;
        case 'pause':
          p.pauseQueued = true;
          break;
        case 'slot':
          if (typeof data.slot === 'number' && data.slot >= 0 && data.slot < 3) {
            p.selectSlotQueued = data.slot;
          }
          break;
        case 'nav':
          if (data.nav) {
            p.navQueued = data.nav;
          }
          break;
      }
    });

    room.onPeerLeave((ctx) => {
      const peerId = typeof ctx === 'string' ? ctx : ctx.peerId;
      if (this.phones.has(peerId)) {
        this.phones.delete(peerId);
        this.onPhoneLeft?.(peerId);
      }
    });
  }

  public stop(): void {
    this.connectGen++;
    this.active = false;
    this.inGame = false;
    this.uiForwarding = false;
    this.uiForwardPause = false;
    this.roomCode = '';
    this.phones.clear();
    this.sendWelcomeFn = null;
    this.sendHudFn = null;
    if (this.room) {
      const r = this.room;
      this.room = null;
      r.leave().catch(() => {});
    }
  }

  public getMoveVector(peerId: string): { x: number; y: number } {
    const p = this.phones.get(peerId);
    if (!p) return { x: 0, y: 0 };
    return { x: p.moveX, y: p.moveY };
  }

  public isDpadActive(peerId: string): boolean {
    return this.phones.get(peerId)?.dpadActive ?? false;
  }

  public getDpadAngle(peerId: string): number {
    return this.phones.get(peerId)?.dpadAngle ?? 0;
  }

  public isAutoAim(peerId: string): boolean {
    return this.phones.get(peerId)?.autoAim ?? false;
  }

  public hasDpadDir(peerId: string): boolean {
    const p = this.phones.get(peerId);
    return p ? p.dpadDirX !== 0 || p.dpadDirY !== 0 : false;
  }

  public consumeAttack(peerId: string): boolean {
    const p = this.phones.get(peerId);
    if (!p || !p.attackQueued) return false;
    p.attackQueued = false;
    return true;
  }

  public consumeDodge(peerId: string): boolean {
    const p = this.phones.get(peerId);
    if (!p || !p.dodgeQueued) return false;
    p.dodgeQueued = false;
    return true;
  }

  public consumeInteract(peerId: string): boolean {
    const p = this.phones.get(peerId);
    if (!p || !p.interactQueued) return false;
    p.interactQueued = false;
    return true;
  }

  public consumeDrop(peerId: string): boolean {
    const p = this.phones.get(peerId);
    if (!p || !p.dropQueued) return false;
    p.dropQueued = false;
    return true;
  }

  public consumeMap(peerId: string): boolean {
    const p = this.phones.get(peerId);
    if (!p || !p.mapQueued) return false;
    p.mapQueued = false;
    return true;
  }

  public consumePause(peerId: string): boolean {
    const p = this.phones.get(peerId);
    if (!p || !p.pauseQueued) return false;
    p.pauseQueued = false;
    return true;
  }

  public consumeSelectSlot(peerId: string): number | null {
    const p = this.phones.get(peerId);
    if (!p || p.selectSlotQueued === null) return null;
    const s = p.selectSlotQueued;
    p.selectSlotQueued = null;
    return s;
  }

  public consumeNav(peerId: string): NavDir | null {
    const p = this.phones.get(peerId);
    if (!p || !p.navQueued) return null;
    const d = p.navQueued;
    p.navQueued = null;
    return d;
  }

  public sendHudState(peerId: string, hud: PhoneHudPacket): void {
    const p = this.phones.get(peerId);
    if (!p || !this.sendHudFn) return;
    const json = JSON.stringify(hud);
    if (json === p.lastHudJson) return;
    p.lastHudJson = json;
    this.sendHudFn(hud, peerId);
  }
}

class PhoneControllerClient {
  public connected = false;
  public slotIndex = -1;
  public playerName = '';

  private room: Room | null = null;
  private connectGen = 0;
  private hostPeerId: string | null = null;
  private helloTimer: ReturnType<typeof setInterval> | null = null;
  private sendHelloFn: ((data: PhoneHelloPacket, target?: string) => void) | null = null;
  private sendStateFn: ((data: PhoneStatePacket, target?: string) => void) | null = null;
  private sendBtnFn: ((data: PhoneButtonPacket, target?: string) => void) | null = null;

  public onWelcome?: (welcome: PhoneWelcomePacket) => void;
  public onHud?: (hud: PhoneHudPacket) => void;
  public onDisconnected?: (reason?: string) => void;

  public connect(code: string, name: string): void {
    this.disconnect();
    const cleanCode = code.trim();
    const gen = ++this.connectGen;
    void this.startConnect(cleanCode, name, gen, net.signalingBackend);
  }

  public reconnectWithBackend(code: string, name: string, backend: SignalingBackend): void {
    this.disconnect();
    const cleanCode = code.trim();
    const gen = ++this.connectGen;
    net.setSignalingBackend(backend);
    void this.startConnect(cleanCode, name, gen, backend);
  }

  private async startConnect(
    code: string,
    name: string,
    gen: number,
    backend: SignalingBackend
  ): Promise<void> {
    const room = await createPhonePadRoom(code, backend);
    if (gen !== this.connectGen) {
      room.leave().catch(() => {});
      return;
    }

    this.room = room;
    const helloAct = room.makeAction<PhoneHelloPacket>('hello');
    const welcomeAct = room.makeAction<PhoneWelcomePacket>('welcome');
    const stateAct = room.makeAction<PhoneStatePacket>('state');
    const btnAct = room.makeAction<PhoneButtonPacket>('btn');
    const hudAct = room.makeAction<PhoneHudPacket>('hud');

    this.sendHelloFn = (data, target) => {
      helloAct.send(data, target ? { target } : undefined).catch(() => {});
    };
    this.sendStateFn = (data, target) => {
      stateAct.send(data, target ? { target } : undefined).catch(() => {});
    };
    this.sendBtnFn = (data, target) => {
      btnAct.send(data, target ? { target } : undefined).catch(() => {});
    };

    room.onPeerJoin((ctx) => {
      if (this.room !== room) return;
      const peerId = typeof ctx === 'string' ? ctx : ctx.peerId;
      this.sendHelloFn?.({ name }, peerId);
    });

    if (this.helloTimer) clearInterval(this.helloTimer);
    this.helloTimer = setInterval(() => {
      if (this.room !== room || this.connected) {
        if (this.helloTimer) {
          clearInterval(this.helloTimer);
          this.helloTimer = null;
        }
        return;
      }
      const peers = Object.keys(room.getPeers());
      for (const p of peers) {
        this.sendHelloFn?.({ name }, p);
      }
    }, 1500);

    welcomeAct.onMessage((data, ctx) => {
      const peerId = ctx.peerId;
      if (this.room !== room || !data) return;
      if (data.accepted) {
        this.connected = true;
        this.hostPeerId = peerId;
        this.slotIndex = data.slotIndex;
        this.playerName = data.playerName;
      }
      this.onWelcome?.(data);
    });

    hudAct.onMessage((data, ctx) => {
      const peerId = ctx.peerId;
      if (this.room !== room || !data) return;
      if (!this.hostPeerId) this.hostPeerId = peerId;
      this.onHud?.(data);
    });

    room.onPeerLeave((ctx) => {
      if (this.room !== room) return;
      const peerId = typeof ctx === 'string' ? ctx : ctx.peerId;
      if (peerId === this.hostPeerId) {
        this.connected = false;
        this.hostPeerId = null;
        this.onDisconnected?.('HOST DISCONNECTED');
      }
    });
  }

  public sendState(state: PhoneStatePacket): void {
    if (!this.connected || !this.sendStateFn) return;
    this.sendStateFn(state, this.hostPeerId ?? undefined);
  }

  public sendButton(pkt: PhoneButtonPacket): void {
    if (!this.connected || !this.sendBtnFn) return;
    this.sendBtnFn(pkt, this.hostPeerId ?? undefined);
  }

  public disconnect(): void {
    this.connectGen++;
    this.connected = false;
    this.hostPeerId = null;
    this.slotIndex = -1;
    this.playerName = '';
    if (this.helloTimer) {
      clearInterval(this.helloTimer);
      this.helloTimer = null;
    }
    this.sendHelloFn = null;
    this.sendStateFn = null;
    this.sendBtnFn = null;
    if (this.room) {
      const r = this.room;
      this.room = null;
      r.leave().catch(() => {});
    }
  }
}

export const phoneControllerHost = new PhoneControllerHost();
export const phoneControllerClient = new PhoneControllerClient();
