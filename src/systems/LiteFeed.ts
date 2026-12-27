// Low-bandwidth "lite" feed for slow peers (the Nintendo DS) and relay routing that spares peers which prefer not to
// forward. Mirrors the C++ ports' net/lite_feed.hpp.
//
// Everything is additive: action names and message shapes are unchanged, so builds without it keep working.
// Lobby fields: links (this peer's direct connections), noRelay (would rather not forward relayed messages) and
// lite { pstateMs, rsyncMs, wsyncMs, sync } (send me less, this often; bump sync to ask for the whole floor again).

export interface LiteProfile {
  pstateMs: number;
  rsyncMs: number;
  wsyncMs: number;
  sync: number;
}

export interface PeerCaps {
  links?: string[];
  noRelay?: boolean;
  lite?: Partial<LiteProfile>;
}

type Obj = Record<string, unknown>;

const SLACK_MS = 10; // senders tick every 16-50 ms; don't slip a whole tick past the interval
const QUIET_MS = 1500; // lite peers send their pstate about 10 times a second

export function liteProfile(lite: Partial<LiteProfile>): LiteProfile {
  const ms = (v: unknown, fallback: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(hi, typeof v === 'number' ? v : fallback));
  return {
    pstateMs: ms(lite.pstateMs, 150, 50, 1000),
    rsyncMs: ms(lite.rsyncMs, 150, 50, 1000),
    wsyncMs: ms(lite.wsyncMs, 1000, 250, 5000),
    sync: typeof lite.sync === 'number' ? lite.sync : 0,
  };
}

// Capability fields of a lobby entry: peers running older builds relay other players' info without them, so keep the last
export function mergeCaps(previous: PeerCaps | undefined, next: PeerCaps): PeerCaps {
  const caps: PeerCaps = {};
  const links = next.links ?? previous?.links;
  const noRelay = next.noRelay ?? previous?.noRelay;
  const lite = next.lite ?? previous?.lite;
  if (links) caps.links = links;
  if (noRelay !== undefined) caps.noRelay = noRelay;
  if (lite) caps.lite = lite;
  return caps;
}

// Which direct peers get a relay envelope for `to` ('*' = everyone) sent by `from`. `peers` holds every other known player.
// A peer that prefers not to relay only gets one (or forwards one) when somebody has no other path to the sender.
// directCopy: the sender also broadcasts the message directly, so its own direct peers already have it.
export function relayTargets(
  me: string,
  meNoRelay: boolean,
  direct: Set<string>,
  peers: Map<string, PeerCaps>,
  from: string,
  to: string,
  exclude: string | undefined,
  directCopy: boolean
): string[] {
  if (to !== '*' && direct.has(to)) return [to];
  const relays = (id: string) => !peers.get(id)?.noRelay;
  const reaches = (a: string, b: string) => !!peers.get(a)?.links?.includes(b);
  const cands = Array.from(direct).filter((d) => d !== exclude && d !== from);
  const dests = to !== '*' ? [to] : Array.from(peers.keys()).filter((p) => p !== from);
  // Is `d` served by somebody who relays anyway (not counting `self` when it is the one asking to be spared)?
  const servedWithout = (d: string, self: string): boolean => {
    if (from === me) return direct.has(d) || cands.some((c) => c !== self && relays(c) && reaches(c, d));
    if (reaches(d, from)) return true;
    return Array.from(peers.entries()).some(
      ([c, caps]) => c !== self && c !== me && c !== from && c !== d && !caps.noRelay && reaches(c, from) && reaches(c, d)
    );
  };
  if (meNoRelay && from !== me) {
    // Forwarding for somebody else: only where nobody else can
    return cands.filter((t) =>
      dests.some((d) => !servedWithout(d, me) && (t === d || (relays(t) && (!peers.get(t)?.links || reaches(t, d)))))
    );
  }
  const out = cands.filter(relays);
  for (const n of cands) {
    if (relays(n)) continue;
    const need = dests.some((d) => {
      if (d === n) return from === me ? !directCopy : !reaches(n, from);
      return !servedWithout(d, n) && !out.includes(d) && (!peers.get(n)?.links || reaches(n, d));
    });
    if (need) out.push(n);
  }
  return out;
}

// ---- trimming ----

function rounded(v: unknown): unknown {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  if (Array.isArray(v)) return v.map(rounded);
  if (v && typeof v === 'object') {
    const out: Obj = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = rounded(x);
    return out;
  }
  return v;
}

function keep(src: Obj, dst: Obj, keys: string[]): void {
  for (const k of keys) if (src[k] !== undefined) dst[k] = rounded(src[k]);
}
function keepInt(src: Obj, dst: Obj, keys: string[], skipZero = false): void {
  for (const k of keys) {
    const v = src[k];
    if (typeof v !== 'number') continue;
    const n = Math.round(v);
    if (n !== 0 || !skipZero) dst[k] = n;
  }
}
function keepTrue(src: Obj, dst: Obj, keys: string[]): void {
  for (const k of keys) if (src[k] === true) dst[k] = true;
}
const list = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);

const MAX_LITE_SHOTS = 16;

// The inventory is left out: a lite peer doesn't draw it. Own shots only go to lite peers in the same room (`shots`).
// Fields at the receiver's defaults are left out too. `t` (the sender's clock, ms) lets the receiver drop old states.
export function trimPlayerState(s: Obj, t: number, shots = false): Obj {
  const o: Obj = { lite: 1, t: Math.round(t) };
  if (shots) {
    o.projectiles = trimShots(list(s.projectiles).slice(0, MAX_LITE_SHOTS));
    if (Array.isArray(s.skeletons)) o.skeletons = s.skeletons;
  }
  if (Array.isArray(s.inventory)) o.held = s.inventory.filter(Boolean).length; // boss supply drops count held items
  keepInt(s, o, ['gx', 'gy', 'x', 'y', 'vgx', 'vgy']);
  keepInt(s, o, ['vx', 'vy', 'downedTimerMs'], true);
  keep(s, o, ['hp', 'maxHp', 'shield']);
  keepTrue(s, o, ['downed', 'dodging', 'flipX', 'chilled']);
  if (s.animState !== undefined && s.animState !== 'idle') o.animState = s.animState;
  const effects = list(s.statusEffects).map((e) => {
    const t: Obj = {};
    keep(e, t, ['id']);
    keepInt(e, t, ['remainingMs']);
    keep(e, t, ['isPositive']);
    return t;
  });
  if (effects.length) o.statusEffects = effects;
  return o;
}

const SHOT_DEFAULTS: Obj = { color: 0xffffff, damage: 1, textureKey: 'proj_orb', scale: 1 };

function trimShots(shots: unknown): Obj[] {
  return list(shots).map((p) => {
    const o: Obj = {};
    keep(p, o, ['uid']);
    keepInt(p, o, ['x', 'y']);
    keepInt(p, o, ['vx', 'vy'], true);
    keep(p, o, Object.keys(SHOT_DEFAULTS).filter((k) => p[k] !== SHOT_DEFAULTS[k]));
    if (p.spinSpeed) keep(p, o, ['spinSpeed']);
    keepTrue(p, o, ['burns', 'rotateToVelocity', 'fromPlayer', 'starBomb']);
    return o;
  });
}

export function trimRoomSync(s: Obj, t: number): Obj {
  const o: Obj = { lite: 1, t: Math.round(t) };
  keep(s, o, ['gx', 'gy', 'cleared', 'doorsLocked', 'bossDefeated']);
  o.enemies = list(s.enemies).map((e) => {
    const t: Obj = {};
    keep(e, t, ['uid']);
    keepInt(e, t, ['x', 'y']);
    keepInt(e, t, ['vx', 'vy'], true);
    keep(e, t, ['hp']);
    if (e.alive === false) t.alive = false;
    keepInt(e, t, ['slowedMs', 'burningMs', 'frostSlowMs', 'windSlowMs', 'frozenMs', 'bubbledMs', 'timeFrozenMs'], true);
    keep(e, t, ['tn']);
    return t;
  });
  o.projectiles = trimShots(s.projectiles);
  keep(s, o, ['fx']);
  return o;
}

// One room of a world sync. Dead enemies are dropped (a missing enemy is dead to the receiver); loot is kept whole.
function trimRoomState(rs: Obj): Obj {
  const o = rounded(rs) as Obj;
  o.enemies = list(rs.enemies)
    .filter((e) => e.alive !== false)
    .map((e) => {
      const t: Obj = {};
      keep(e, t, ['uid']);
      keepInt(e, t, ['x', 'y']);
      keep(e, t, ['hp']);
      return t;
    });
  return o;
}

// What must change for a room to be worth sending again: everything except enemy positions
function roomSignature(room: Obj): string {
  return JSON.stringify({ ...room, enemies: list(room.enemies).map((e) => [e.uid, e.hp]) });
}

// ---- per-peer pacing ----

interface PeerFeed {
  gx: number;
  gy: number;
  heardAt: number; // last pstate from this peer
  roomNow: boolean;
  floorNow: boolean;
  pstateAt: number;
  rsyncAt: number;
  wsyncAt: number;
  rosterAt: number;
  pstateKey: string;
  rsyncKey: string;
  floor: string;
  roster: string;
  sync: number;
  rooms: Map<string, string>;
}

// Decides what each lite peer gets and when. Feed it every received pstate so it knows which room peers are in.
export class LiteSender {
  private peers = new Map<string, PeerFeed>();

  clear(): void {
    this.peers.clear();
  }

  forget(peerId: string): void {
    this.peers.delete(peerId);
  }

  private peer(peerId: string): PeerFeed {
    let p = this.peers.get(peerId);
    if (!p) {
      p = {
        gx: -1, gy: -1, heardAt: -1, roomNow: false, floorNow: false, pstateAt: -1e9, rsyncAt: -1e9, wsyncAt: -1e9, rosterAt: -1e9,
        pstateKey: '', rsyncKey: '', floor: '', roster: '', sync: -1, rooms: new Map(),
      };
      this.peers.set(peerId, p);
    }
    return p;
  }

  seePlayerState(peerId: string, state: { gx?: number; gy?: number; vgx?: number; vgy?: number }, now: number): void {
    const p = this.peer(peerId);
    p.heardAt = now;
    // A downed player watching another room sends it as vgx / vgy: feed that room
    const gx = state.vgx ?? state.gx ?? -1;
    const gy = state.vgy ?? state.gy ?? -1;
    if (gx !== p.gx || gy !== p.gy) {
      p.gx = gx;
      p.gy = gy;
      p.roomNow = p.floorNow = true;
    }
  }

  // A lite peer that has gone quiet (stalled on a load, or on a bad connection) gets no periodic states until it is heard
  // from again, so they don't queue up and arrive seconds late.
  private quiet(p: PeerFeed, now: number): boolean {
    return p.heardAt >= 0 && now - p.heardAt > QUIET_MS;
  }

  // Room, HP and downed changes go out at once; otherwise pstateMs in the peer's room, at most 1/s elsewhere
  playerState(peerId: string, prof: LiteProfile, state: object, now: number): Obj | null {
    const s = state as Obj;
    const p = this.peer(peerId);
    if (this.quiet(p, now)) return null;
    const key = JSON.stringify([s.gx, s.gy, s.downed, s.hp, s.shield]);
    const same = p.gx < 0 || (s.gx === p.gx && s.gy === p.gy);
    const interval = same ? prof.pstateMs : Math.max(prof.pstateMs, 1000);
    if (key === p.pstateKey && now - p.pstateAt < interval - SLACK_MS) return null;
    p.pstateKey = key;
    p.pstateAt = now;
    return trimPlayerState(s, now, same);
  }

  // Attacks and item effects, only in the peer's room
  attack(peerId: string, ev: object, now: number): Obj | null {
    const s = ev as Obj;
    const p = this.peer(peerId);
    if (this.quiet(p, now) || (p.gx >= 0 && (s.gx !== p.gx || s.gy !== p.gy))) return null;
    return { lite: 1, t: Math.round(now), ...(rounded(s) as Obj) };
  }

  // Only the room the peer is in; door / clear / enemy count changes and room entry go out at once
  roomSync(peerId: string, prof: LiteProfile, sync: object, now: number): Obj | null {
    const s = sync as Obj;
    const p = this.peer(peerId);
    if (this.quiet(p, now) || s.gx !== p.gx || s.gy !== p.gy) return null;
    const key = JSON.stringify([s.gx, s.gy, s.cleared, s.doorsLocked, s.bossDefeated, list(s.enemies).length]);
    if (!p.roomNow && key === p.rsyncKey && now - p.rsyncAt < prof.rsyncMs - SLACK_MS) return null;
    p.roomNow = false;
    p.rsyncKey = key;
    p.rsyncAt = now;
    return trimRoomSync(s, now);
  }

  // The whole floor on a new floor or when the peer asks; afterwards its room plus rooms that changed
  worldSync(peerId: string, prof: LiteProfile, sync: object, now: number): Obj | null {
    const s = sync as Obj;
    const p = this.peer(peerId);
    const floor = `${s.levelIndex}:${s.floorSeed}`;
    const full = floor !== p.floor || prof.sync !== p.sync;
    if (!full && !p.floorNow && now - p.wsyncAt < prof.wsyncMs - SLACK_MS) return null;
    p.floor = floor;
    p.sync = prof.sync;
    p.floorNow = false;
    p.wsyncAt = now;
    if (full) p.rooms.clear();

    const out: Obj = { lite: 1 };
    keep(s, out, ['levelIndex', 'floorSeed', 'modifier', 'hostGx', 'hostGy']);
    out.players = [];
    if (s.lobbyPlayers) {
      const roster = JSON.stringify(s.lobbyPlayers);
      if (full || roster !== p.roster || now - p.rosterAt >= 5000) {
        p.roster = roster;
        p.rosterAt = now;
        out.lobbyPlayers = s.lobbyPlayers;
      }
    }
    if (s.projectiles && s.hostGx === p.gx && s.hostGy === p.gy) out.projectiles = trimShots(s.projectiles);
    const rooms: Obj[] = [];
    for (const rs of list(s.roomStates)) {
      const room = trimRoomState(rs);
      const sig = roomSignature(room);
      const key = `${rs.gx},${rs.gy}`;
      const here = rs.gx === p.gx && rs.gy === p.gy;
      if (!full && !here && p.rooms.get(key) === sig) continue;
      p.rooms.set(key, sig);
      rooms.push(room);
    }
    out.roomStates = rooms;
    return out;
  }
}
