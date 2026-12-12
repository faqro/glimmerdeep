import Phaser from 'phaser';
import { PLAYER_PALETTES } from '../data/palettes';
import { WEAPONS } from '../data/weapons';

// Trailer/testing aid: scripted "online" teammates for Solo Mode. They look and move like real players and their attacks
// play every visual and impact effect, but nothing they do ever damages an enemy.

export const FAKE_PLAYER_PREFIX = 'fakenpc_';
const MAX_FAKE_PLAYERS = 7;
const MOVE_SPEED = 75;
const BODY_RADIUS = 5;
const SOLO_EDGE_MARGIN = 20;

const MELEE_STYLES = new Set([
  'melee_arc',
  'heavy_slam',
  'heavy_sword',
  'echo_blade',
  'whip_pull',
  'spin_flail',
  'honey_slam',
  'frost_blade',
  'venom_blade',
  'lightning_horn',
]);
const KNOCKBACK_IDS = new Set(['shadow_fork']);
const PIERCE_IDS = new Set(['shadow_fork', 'sun_rapier', 'crystal_glaive']);
const UNUSABLE_WEAPONS = new Set(['black_staff']);

export interface FakeEnemyRef {
  uid: string;
  sprite: Phaser.Physics.Arcade.Sprite;
  isBoss: boolean;
  hitFlashMs: number;
  fxTinted?: boolean;
  spawnInMs?: number;
}

export interface FakePlayerHost {
  scene: Phaser.Scene;
  getRoomSize(): { width: number; height: number };
  getLocalPlayer(): { x: number; y: number; paletteId: string; downed: boolean };
  getEnemies(): FakeEnemyRef[];
  getSolids(): Array<{ left: number; right: number; top: number; bottom: number }>;
  getEnemyShots(): Array<{ x: number; y: number; vx: number; vy: number }>;
  attack(x: number, y: number, angle: number, weaponId: string, ownerId: string): void;
  particles(x: number, y: number, color: number, count: number): void;
  fire(x: number, y: number, count: number): void;
  lightning(x1: number, y1: number, x2: number, y2: number): void;
  playHit(): void;
}

export interface FakePlayerRosterEntry {
  id: string;
  paletteId: string;
  weaponId: string;
}

interface FakePlayer extends FakePlayerRosterEntry {
  sprite?: Phaser.GameObjects.Sprite;
  goalX: number;
  goalY: number;
  goalMs: number;
  strafeDir: number;
  attackCdMs: number;
  dodgeMs: number;
  dodgeCdMs: number;
  dodgeVx: number;
  dodgeVy: number;
  aim: number;
  moving: boolean;
  burstMs: number;
  restMs: number;
  pulseMs: number;
  stuckMs: number;
  hurtCdMs: number;
  flashMs: number;
  dashHit: Set<string>;
}

// Survives scene restarts so the teammates follow the player to the next floor; cleared when a new run starts.
let persistedRoster: FakePlayerRosterEntry[] = [];

export class FakePlayerSystem {
  private fakes: FakePlayer[] = [];
  private burning = new Map<FakeEnemyRef, number>();
  private lastHitSoundAt = 0;
  private seq = 0;

  constructor(private readonly host: FakePlayerHost, restore: boolean) {
    if (restore) {
      this.fakes = persistedRoster.map((r) => this.makeFake(r.id, r.paletteId, r.weaponId));
      this.seq = persistedRoster.length;
    } else {
      persistedRoster = [];
    }
  }

  static isFakeId(id: string): boolean {
    return id.startsWith(FAKE_PLAYER_PREFIX);
  }

  getSprite(id: string): Phaser.GameObjects.Sprite | undefined {
    return this.fakes.find((f) => f.id === id)?.sprite;
  }

  getSprites(): Phaser.GameObjects.Sprite[] {
    return this.fakes.map((f) => f.sprite).filter((s): s is Phaser.GameObjects.Sprite => !!s && s.active);
  }

  spawn(): boolean {
    if (this.fakes.length >= MAX_FAKE_PLAYERS) return false;
    const local = this.host.getLocalPlayer();
    const used = new Set([local.paletteId, ...this.fakes.map((f) => f.paletteId)]);
    const fresh = PLAYER_PALETTES.filter((p) => !used.has(p.id));
    const pool = fresh.length > 0 ? fresh : PLAYER_PALETTES;
    const paletteId = pool[Math.floor(Math.random() * pool.length)].id;
    const weapons = Object.keys(WEAPONS).filter((id) => !UNUSABLE_WEAPONS.has(id));
    const weaponId = weapons[Math.floor(Math.random() * weapons.length)];
    const fake = this.makeFake(`${FAKE_PLAYER_PREFIX}${Date.now()}_${++this.seq}`, paletteId, weaponId);
    this.fakes.push(fake);
    this.place(fake, local.x, local.y, true);
    persistedRoster = this.fakes.map(({ id, paletteId: p, weaponId: w }) => ({ id, paletteId: p, weaponId: w }));
    return true;
  }

  // Teammates travel with the player: after any room load they reappear beside the arrival point
  onRoomLoaded(x: number, y: number): void {
    this.burning.clear();
    for (const f of this.fakes) {
      f.dashHit.clear();
      f.dodgeMs = 0;
      this.place(f, x, y, !f.sprite);
    }
  }

  destroy(): void {
    for (const f of this.fakes) f.sprite?.destroy();
    this.fakes = [];
    this.burning.clear();
  }

  getTargets(): Array<{ x: number; y: number }> {
    return this.fakes.filter((f) => f.sprite?.active).map((f) => ({ x: f.sprite!.x, y: f.sprite!.y }));
  }

  // Something harmful touched the teammate: they flash white like a hurt player but lose nothing. False while dodging or just hit.
  tryHurtAt(x: number, y: number, radius: number): boolean {
    for (const f of this.fakes) {
      const s = f.sprite;
      if (!s?.active || f.dodgeMs > 0 || f.hurtCdMs > 0) continue;
      if (Phaser.Math.Distance.Between(x, y, s.x, s.y) >= radius) continue;
      f.hurtCdMs = 500;
      f.flashMs = 150;
      this.host.playHit();
      this.host.particles(s.x, s.y, 0xff5d8f, 3);
      return true;
    }
    return false;
  }

  // The visual half of a hit: white flash, sparks, optional knockback and a fake burn that deals no damage
  impact(e: FakeEnemyRef, opts: { color?: number; burn?: boolean; knockAngle?: number } = {}): void {
    if (!e.sprite.active || (e.spawnInMs ?? 0) > 0) return;
    e.hitFlashMs = 120;
    e.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    e.fxTinted = true;
    const now = performance.now();
    if (now - this.lastHitSoundAt > 60) {
      this.lastHitSoundAt = now;
      this.host.playHit();
    }
    this.host.particles(e.sprite.x, e.sprite.y, 0xf49ac1, 4);
    if (opts.color !== undefined) this.host.particles(e.sprite.x, e.sprite.y, opts.color, 3);
    if (opts.burn) {
      this.burning.set(e, 3000);
      this.host.fire(e.sprite.x, e.sprite.y, 3);
    }
    if (opts.knockAngle !== undefined && !e.isBoss) {
      const { width, height } = this.host.getRoomSize();
      this.host.scene.tweens.add({
        targets: e.sprite,
        x: Phaser.Math.Clamp(e.sprite.x + Math.cos(opts.knockAngle) * 14, 22, Math.max(22, width - 22)),
        y: Phaser.Math.Clamp(e.sprite.y + Math.sin(opts.knockAngle) * 14, 22, Math.max(22, height - 22)),
        duration: 90,
        ease: 'Quad.Out',
      });
    }
  }

  update(delta: number): void {
    for (const [e, ms] of this.burning) {
      if (!e.sprite.active || ms <= 0) {
        this.burning.delete(e);
        continue;
      }
      const before = Math.floor(ms / 85);
      const after = Math.floor((ms - delta) / 85);
      if (before !== after) this.host.fire(e.sprite.x, e.sprite.y, 2);
      this.burning.set(e, ms - delta);
    }

    const enemies = this.host.getEnemies().filter((e) => e.sprite.active && !(e.spawnInMs && e.spawnInMs > 0));
    const shots = this.host.getEnemyShots();
    const solids = this.host.getSolids();
    for (const f of this.fakes) {
      if (!f.sprite?.active) continue;
      this.step(f, delta, enemies, shots, solids);
    }
  }

  private makeFake(id: string, paletteId: string, weaponId: string): FakePlayer {
    return {
      id,
      paletteId,
      weaponId,
      goalX: 0,
      goalY: 0,
      goalMs: 0,
      strafeDir: Math.random() < 0.5 ? 1 : -1,
      attackCdMs: 400 + Math.random() * 600,
      dodgeMs: 0,
      dodgeCdMs: 0,
      dodgeVx: 0,
      dodgeVy: 0,
      aim: 0,
      moving: false,
      burstMs: 0,
      restMs: 0,
      pulseMs: 0,
      stuckMs: 0,
      hurtCdMs: 0,
      flashMs: 0,
      dashHit: new Set(),
    };
  }

  private place(f: FakePlayer, nearX: number, nearY: number, intro: boolean): void {
    const { x, y } = this.findFreeSpot(nearX, nearY, f);
    if (!f.sprite || !f.sprite.active) {
      f.sprite = this.host.scene.add.sprite(x, y, `player_${f.paletteId}`, 0).setDepth(6 + (y + 6) / 1000);
    } else {
      f.sprite.setPosition(x, y);
    }
    f.goalX = x;
    f.goalY = y;
    f.goalMs = 0;
    if (intro) {
      this.host.particles(x, y, 0xffffff, 6);
      f.sprite.setAlpha(0);
      this.host.scene.tweens.add({ targets: f.sprite, alpha: 1, duration: 300 });
    }
  }

  private findFreeSpot(nearX: number, nearY: number, self: FakePlayer): { x: number; y: number } {
    const solids = this.host.getSolids();
    const others = this.fakes.filter((o) => o !== self && o.sprite?.active);
    let best: { x: number; y: number } | null = null;
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 16 + Math.random() * (14 + i);
      const x = nearX + Math.cos(a) * r;
      const y = nearY + Math.sin(a) * r;
      if (!this.isWalkable(x, y, solids)) continue;
      if (others.some((o) => Phaser.Math.Distance.Between(o.sprite!.x, o.sprite!.y, x, y) < 12)) continue;
      best = { x, y };
      break;
    }
    return best ?? { x: nearX, y: nearY };
  }

  private isWalkable(x: number, y: number, solids: ReturnType<FakePlayerHost['getSolids']>): boolean {
    const { width, height } = this.host.getRoomSize();
    if (x < SOLO_EDGE_MARGIN || y < SOLO_EDGE_MARGIN || x > width - SOLO_EDGE_MARGIN || y > height - SOLO_EDGE_MARGIN) {
      return false;
    }
    for (const s of solids) {
      if (x > s.left - BODY_RADIUS && x < s.right + BODY_RADIUS && y > s.top - BODY_RADIUS && y < s.bottom + BODY_RADIUS) {
        return false;
      }
    }
    return true;
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number, solids: ReturnType<FakePlayerHost['getSolids']>): boolean {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.ceil(dist / 6);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      if (solids.some((s) => x > s.left && x < s.right && y > s.top && y < s.bottom)) return false;
    }
    return true;
  }

  private isMelee(weaponId: string): boolean {
    return MELEE_STYLES.has(WEAPONS[weaponId]?.style ?? '');
  }

  private idealDistance(weaponId: string): number {
    const w = WEAPONS[weaponId];
    if (!w) return 24;
    if (this.isMelee(weaponId)) return Math.min(24, w.range * 0.6);
    switch (w.style) {
      case 'frost_needle':
        return weaponId === 'frost_needle' ? 26 : 90;
      case 'flamethrower':
        return w.range * 0.6;
      case 'lance_charge':
        return 70;
      case 'beam_prism':
        return 70;
      default:
        return Math.min(110, Math.max(60, w.range * 0.45));
    }
  }

  private attackRange(weaponId: string): number {
    const w = WEAPONS[weaponId];
    if (!w) return 30;
    if (this.isMelee(weaponId)) return w.range + 6;
    if (w.style === 'frost_needle' && weaponId === 'frost_needle') return 34;
    return Math.min(w.range, 170);
  }

  private pickGoal(
    f: FakePlayer,
    target: FakeEnemyRef | null,
    enemies: FakeEnemyRef[],
    shots: ReturnType<FakePlayerHost['getEnemyShots']>,
    solids: ReturnType<FakePlayerHost['getSolids']>,
    hunting = false
  ): void {
    const sprite = f.sprite!;
    const local = this.host.getLocalPlayer();
    const { width, height } = this.host.getRoomSize();
    const ideal = this.idealDistance(f.weaponId);
    const melee = this.isMelee(f.weaponId);
    let bestScore = -Infinity;
    let bestX = sprite.x;
    let bestY = sprite.y;

    const tries = hunting ? 48 : 16;
    for (let i = 0; i < tries; i++) {
      const x = Phaser.Math.FloatBetween(SOLO_EDGE_MARGIN + 4, width - SOLO_EDGE_MARGIN - 4);
      const y = Phaser.Math.FloatBetween(SOLO_EDGE_MARGIN + 4, height - SOLO_EDGE_MARGIN - 4);
      if (!this.isWalkable(x, y, solids)) continue;

      let score = Math.random() * 10 - Phaser.Math.Distance.Between(sprite.x, sprite.y, x, y) * 0.08;
      const edgeGap = Math.min(x, y, width - x, height - y);
      if (edgeGap < 40) score -= (40 - edgeGap) * 0.8;
      if (target) {
        const d = Phaser.Math.Distance.Between(x, y, target.sprite.x, target.sprite.y);
        score -= Math.abs(d - ideal) * 0.45;
        const clear = this.hasLineOfSight(target.sprite.x, target.sprite.y, x, y, solids);
        if (hunting) {
          // The target is out of sight: find a spot that can actually hit it
          if (clear) score += 40;
        } else if (!clear) {
          // Otherwise a wall between them and the nearest threat is welcome cover
          score += melee ? 4 : 14;
        }
      }
      for (const e of enemies) {
        const d = Phaser.Math.Distance.Between(x, y, e.sprite.x, e.sprite.y);
        const danger = e.isBoss ? 70 : 48;
        if (d < danger && !(melee && e === target)) score -= (danger - d) * 1.4;
      }
      for (const s of shots) {
        if (Phaser.Math.Distance.Between(x, y, s.x, s.y) < 26) score -= 18;
      }
      const toPlayer = Phaser.Math.Distance.Between(x, y, local.x, local.y);
      if (toPlayer > 90) score -= (toPlayer - 90) * 0.5;
      if (toPlayer < 16) score -= 12;
      for (const o of this.fakes) {
        if (o === f || !o.sprite?.active) continue;
        if (Phaser.Math.Distance.Between(x, y, o.sprite.x, o.sprite.y) < 20) score -= 12;
      }
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
      }
    }
    f.goalX = bestX;
    f.goalY = bestY;
    f.goalMs = 600 + Math.random() * 1200;
    if (Math.random() < 0.3) f.strafeDir *= -1;
  }

  private step(
    f: FakePlayer,
    delta: number,
    enemies: FakeEnemyRef[],
    shots: ReturnType<FakePlayerHost['getEnemyShots']>,
    solids: ReturnType<FakePlayerHost['getSolids']>
  ): void {
    const sprite = f.sprite!;
    const dt = delta / 1000;
    f.attackCdMs -= delta;
    f.dodgeCdMs -= delta;
    f.goalMs -= delta;
    f.hurtCdMs = Math.max(0, f.hurtCdMs - delta);
    if (f.flashMs > 0) {
      f.flashMs -= delta;
      if (f.flashMs > 0) sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else sprite.clearTint();
    }

    let target: FakeEnemyRef | null = null;
    let targetDist = Infinity;
    let targetScore = Infinity;
    let targetVisible = false;
    for (const e of enemies) {
      const d = Phaser.Math.Distance.Between(sprite.x, sprite.y, e.sprite.x, e.sprite.y);
      const visible = this.hasLineOfSight(sprite.x, sprite.y, e.sprite.x, e.sprite.y, solids);
      // Enemies they can see come first, but hidden ones are still hunted once nothing else is in view
      const score = d + (visible ? 0 : 1000);
      if (score < targetScore) {
        targetScore = score;
        targetDist = d;
        target = e;
        targetVisible = visible;
      }
    }
    const hunting = !!target && !targetVisible && !this.isMelee(f.weaponId);
    if (hunting && f.goalMs > 500) f.goalMs = 500;
    f.stuckMs = f.moving ? 0 : f.stuckMs + delta;
    const threatened = enemies.some((e) => {
      const d = Phaser.Math.Distance.Between(sprite.x, sprite.y, e.sprite.x, e.sprite.y);
      return d < (e.isBoss ? 30 : 20) && !(this.isMelee(f.weaponId) && e === target);
    });
    if (threatened && f.stuckMs > 250) f.goalMs = 0;

    if (f.goalMs <= 0) this.pickGoal(f, target, enemies, shots, solids, hunting);

    let vx = 0;
    let vy = 0;
    let speed = MOVE_SPEED;

    if (f.dodgeMs > 0) {
      f.dodgeMs -= delta;
      vx = f.dodgeVx;
      vy = f.dodgeVy;
      speed = 1;
      if (f.weaponId === 'umbral_lance') this.lanceTouch(f, enemies);
    } else {
      const gx = f.goalX - sprite.x;
      const gy = f.goalY - sprite.y;
      const gd = Math.hypot(gx, gy);
      if (gd > 3) {
        vx = gx / gd;
        vy = gy / gd;
      }
      // Circle the target a little instead of walking a dead-straight line
      if (target && targetDist < 130 && gd < 40) {
        const tx = target.sprite.x - sprite.x;
        const ty = target.sprite.y - sprite.y;
        const td = Math.hypot(tx, ty) || 1;
        vx += (-ty / td) * 0.5 * f.strafeDir;
        vy += (tx / td) * 0.5 * f.strafeDir;
      }
      for (const e of enemies) {
        const ex = sprite.x - e.sprite.x;
        const ey = sprite.y - e.sprite.y;
        const ed = Math.hypot(ex, ey) || 1;
        const danger = e.isBoss ? 44 : 30;
        if (ed < danger && !(this.isMelee(f.weaponId) && e === target && ed > 14)) {
          const push = ((danger - ed) / danger) * 2.2;
          vx += (ex / ed) * push;
          vy += (ey / ed) * push;
        }
      }
      let incoming: { x: number; y: number; vx: number; vy: number } | null = null;
      for (const s of shots) {
        const rx = sprite.x - s.x;
        const ry = sprite.y - s.y;
        const sp = Math.hypot(s.vx, s.vy);
        if (sp < 1) continue;
        const along = (rx * s.vx + ry * s.vy) / sp;
        const perp = Math.abs(rx * s.vy - ry * s.vx) / sp;
        if (along > 0 && along < 56 && perp < 11) {
          incoming = s;
          // Sidestep toward whichever flank of the shot's path they are already on
          const side = rx * s.vy - ry * s.vx > 0 ? -1 : 1;
          vx += (-s.vy / sp) * 2.4 * side;
          vy += (s.vx / sp) * 2.4 * side;
          break;
        }
      }
      if (incoming && f.dodgeCdMs <= 0 && Math.random() < 0.05) {
        const sp = Math.hypot(incoming.vx, incoming.vy);
        const side = Math.random() < 0.5 ? 1 : -1;
        f.dodgeVx = (-incoming.vy / sp) * 190 * side;
        f.dodgeVy = (incoming.vx / sp) * 190 * side;
        f.dodgeMs = 220;
        f.dodgeCdMs = 1400 + Math.random() * 800;
      }
      // Keep off the room's edges so they never wedge themselves into a corner
      const edge = 34;
      const { width, height } = this.host.getRoomSize();
      if (sprite.x < edge) vx += ((edge - sprite.x) / edge) * 1.6;
      if (sprite.x > width - edge) vx -= ((sprite.x - (width - edge)) / edge) * 1.6;
      if (sprite.y < edge) vy += ((edge - sprite.y) / edge) * 1.6;
      if (sprite.y > height - edge) vy -= ((sprite.y - (height - edge)) / edge) * 1.6;
      // An enemy on top of them: roll out sideways, toward whichever side has room
      if (threatened && f.dodgeCdMs <= 0) {
        const near = enemies.reduce((a, b) =>
          Phaser.Math.Distance.Between(sprite.x, sprite.y, a.sprite.x, a.sprite.y) <=
          Phaser.Math.Distance.Between(sprite.x, sprite.y, b.sprite.x, b.sprite.y)
            ? a
            : b
        );
        const ax = sprite.x - near.sprite.x;
        const ay = sprite.y - near.sprite.y;
        const al = Math.hypot(ax, ay) || 1;
        const cands = [
          { x: ax / al + (-ay / al), y: ay / al + ax / al },
          { x: ax / al + ay / al, y: ay / al - ax / al },
          { x: ax / al, y: ay / al },
        ];
        const open = cands.find((c) => {
          const l = Math.hypot(c.x, c.y) || 1;
          return this.isWalkable(sprite.x + (c.x / l) * 38, sprite.y + (c.y / l) * 38, solids);
        });
        if (open) {
          const l = Math.hypot(open.x, open.y) || 1;
          f.dodgeVx = (open.x / l) * 190;
          f.dodgeVy = (open.y / l) * 190;
          f.dodgeMs = 220;
          f.dodgeCdMs = 1200 + Math.random() * 600;
          f.goalMs = 0;
        }
      }
      const len = Math.hypot(vx, vy);
      if (len > 1) {
        vx /= len;
        vy /= len;
      }
    }

    const mx = vx * speed * dt;
    const my = vy * speed * dt;
    let nx = sprite.x + mx;
    let ny = sprite.y + my;
    if (!this.isWalkable(nx, ny, solids)) {
      if (this.isWalkable(nx, sprite.y, solids)) ny = sprite.y;
      else if (this.isWalkable(sprite.x, ny, solids)) nx = sprite.x;
      else {
        nx = sprite.x;
        ny = sprite.y;
        if (f.dodgeMs <= 0) f.goalMs = 0;
      }
    }
    f.moving = Math.hypot(nx - sprite.x, ny - sprite.y) > 0.05;
    sprite.setPosition(nx, ny);

    if (target) {
      f.aim = Phaser.Math.Angle.Between(sprite.x, sprite.y, target.sprite.x, target.sprite.y);
      this.tryAttack(f, delta, target, targetDist, enemies, solids);
    } else {
      f.burstMs = 0;
      if (f.moving) f.aim = Math.atan2(vy, vx);
    }

    const now = this.host.scene.time.now;
    sprite.setFlipX(Math.cos(f.aim) < 0);
    sprite.setDepth(6 + (sprite.y + 6) / 1000);
    sprite.setFrame(
      f.dodgeMs > 0 ? 4 : f.moving ? (Math.floor(now / 160) % 2 === 0 ? 2 : 3) : Math.floor(now / 380) % 2
    );
  }

  private tryAttack(
    f: FakePlayer,
    delta: number,
    target: FakeEnemyRef,
    targetDist: number,
    enemies: FakeEnemyRef[],
    solids: ReturnType<FakePlayerHost['getSolids']>
  ): void {
    const w = WEAPONS[f.weaponId];
    if (!w || f.dodgeMs > 0) return;
    const sprite = f.sprite!;
    if (targetDist > this.attackRange(f.weaponId)) {
      f.burstMs = 0;
      return;
    }
    if (!this.isMelee(f.weaponId) && !this.hasLineOfSight(sprite.x, sprite.y, target.sprite.x, target.sprite.y, solids)) return;

    const angle = f.aim + (Math.random() - 0.5) * 0.12;

    if (w.style === 'flamethrower' || w.style === 'beam_prism') {
      if (f.restMs > 0) {
        f.restMs -= delta;
        return;
      }
      if (f.burstMs <= 0) f.burstMs = 600 + Math.random() * 700;
      f.burstMs -= delta;
      if (f.burstMs <= 0) {
        f.restMs = 1400 + Math.random() * 1000;
        return;
      }
      f.pulseMs -= delta;
      if (f.pulseMs > 0) return;
      f.pulseMs = 100;
      this.host.attack(sprite.x, sprite.y, angle, f.weaponId, f.id);
      for (const e of enemies) {
        if (this.inLine(sprite.x, sprite.y, angle, e, w.range, e.isBoss ? 14 : 9)) {
          if (Math.random() < 0.35) this.impact(e, { color: w.color, burn: w.style === 'flamethrower' });
        }
      }
      return;
    }

    if (f.attackCdMs > 0) return;
    f.attackCdMs = (Math.max(w.cooldownMs, 200) * (1 + Math.random() * 0.5) + Math.random() * 120) * 2;

    if (w.style === 'lance_charge') {
      f.attackCdMs = 3600 + Math.random() * 1800;
      f.dodgeVx = Math.cos(angle) * 250;
      f.dodgeVy = Math.sin(angle) * 250;
      f.dodgeMs = 240;
      f.dashHit.clear();
      this.host.attack(sprite.x, sprite.y, angle, f.weaponId, f.id);
      return;
    }

    this.host.attack(sprite.x, sprite.y, angle, f.weaponId, f.id);
    this.hitscanFx(f, angle, enemies);
  }

  private inLine(x: number, y: number, angle: number, e: FakeEnemyRef, reach: number, halfWidth: number): boolean {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = e.sprite.x - x;
    const dy = e.sprite.y - y;
    const along = dx * cos + dy * sin;
    const perp = Math.abs(-sin * dx + cos * dy);
    return along >= -4 && along <= reach + (e.isBoss ? 14 : 9) && perp <= halfWidth;
  }

  private lanceTouch(f: FakePlayer, enemies: FakeEnemyRef[]): void {
    const sprite = f.sprite!;
    for (const e of enemies) {
      if (f.dashHit.has(e.uid)) continue;
      if (Phaser.Math.Distance.Between(sprite.x, sprite.y, e.sprite.x, e.sprite.y) < (e.isBoss ? 20 : 13)) {
        f.dashHit.add(e.uid);
        this.impact(e, { color: 0xc4a1ff, knockAngle: Math.atan2(f.dodgeVy, f.dodgeVx) });
      }
    }
  }

  // Impact effects for attacks that resolve instantly; projectiles report their own hits as they fly
  private hitscanFx(f: FakePlayer, angle: number, enemies: FakeEnemyRef[]): void {
    const w = WEAPONS[f.weaponId];
    const sprite = f.sprite!;
    const x = sprite.x;
    const y = sprite.y;

    if (f.weaponId === 'frost_needle') {
      for (const e of enemies) {
        if (this.inLine(x, y, angle, e, 32, e.isBoss ? 15 : 10)) this.impact(e, { color: 0x9bf6ff });
      }
      return;
    }

    if (w.id === 'thunder_rod') {
      for (const e of enemies) {
        if (this.inLine(x, y, angle, e, w.range, e.isBoss ? 22 : 16)) this.impact(e, { color: 0x6ef3ff });
      }
      return;
    }

    if (w.style === 'prism_bounce') {
      this.host.scene.time.delayedCall(500, () => {
        if (!sprite.active) return;
        for (const e of this.host.getEnemies()) {
          if (e.sprite.active && this.inLine(x, y, angle, e, w.range, e.isBoss ? 14 : 8)) this.impact(e, { color: w.color });
        }
      });
      return;
    }

    if (w.style === 'lightning_horn') {
      const chained = new Set<FakeEnemyRef>();
      let cx = x;
      let cy = y;
      for (let hop = 0; hop < 4; hop++) {
        let next: FakeEnemyRef | null = null;
        let bestD = hop === 0 ? 140 : 70;
        for (const e of enemies) {
          if (chained.has(e)) continue;
          const d = Phaser.Math.Distance.Between(cx, cy, e.sprite.x, e.sprite.y);
          if (d < bestD) {
            bestD = d;
            next = e;
          }
        }
        if (!next) break;
        chained.add(next);
        this.host.lightning(cx, cy, next.sprite.x, next.sprite.y);
        this.impact(next, { color: 0x6ef3ff, knockAngle: hop === 0 ? angle : undefined });
        cx = next.sprite.x;
        cy = next.sprite.y;
      }
      return;
    }

    if (!this.isMelee(f.weaponId)) return;

    const range = w.range;
    const pierce = PIERCE_IDS.has(f.weaponId);
    const spin = w.style === 'spin_flail';
    const sx = spin ? x : x + Math.cos(angle) * 16;
    const sy = spin ? y : y + Math.sin(angle) * 16;
    const heavy = w.style === 'heavy_slam' || w.style === 'heavy_sword';
    for (const e of enemies) {
      const hit = pierce
        ? this.inLine(x, y, angle, e, Math.min(range, 36), e.isBoss ? 16 : 11)
        : Phaser.Math.Distance.Between(sx, sy, e.sprite.x, e.sprite.y) <= range;
      if (!hit) continue;
      this.impact(e, {
        color: w.color,
        burn: w.style === 'venom_blade',
        knockAngle: heavy || KNOCKBACK_IDS.has(f.weaponId) ? angle : undefined,
      });
    }
  }
}
