import Phaser from 'phaser';

interface FlameRig {
  back: Phaser.GameObjects.Graphics;
  front: Phaser.GameObjects.Graphics;
}

// Tongue x offsets from the sprite centre (sprite px) and how tall each stands when still. The middle tongues rise
// above the head, the outer ones lick up the sides.
const TONGUE_X = [-8, -6, -4, -2, 0, 2, 4, 6, 8];
const TONGUE_H = [8, 11, 14, 17, 18, 17, 14, 11, 8];
const FRONT_X = [-6, -3, 3, 6];
const FRONT_H = [5, 7, 7, 5];

const OUTER = 0xdc2626;
const MID = 0xf97316;
const INNER = 0xfbbf24;
const CORE = 0xfff7c2;

// Animated fire for the Flames skin: flickering tongues drawn behind the player (rising past the head and sides) and a
// few small licks drawn over the body. Works for any player sprite (local, local co-op and remote) like the capes do.
export class FlameSystem {
  private rigs = new Map<Phaser.GameObjects.Sprite, FlameRig>();

  constructor(private readonly scene: Phaser.Scene) {}

  update(sprites: Iterable<Phaser.GameObjects.Sprite>): void {
    const seen = new Set<Phaser.GameObjects.Sprite>();
    for (const sprite of sprites) {
      if (!sprite.active || sprite.texture.key !== 'player_flames') continue;
      seen.add(sprite);
      let rig = this.rigs.get(sprite);
      if (!rig) {
        rig = { back: this.scene.add.graphics(), front: this.scene.add.graphics() };
        this.rigs.set(sprite, rig);
      }
      this.draw(sprite, rig);
    }
    for (const [sprite, rig] of this.rigs) {
      if (!seen.has(sprite)) {
        rig.back.destroy();
        rig.front.destroy();
        this.rigs.delete(sprite);
      }
    }
  }

  private draw(sprite: Phaser.GameObjects.Sprite, rig: FlameRig): void {
    const hidden = !sprite.visible || sprite.frame.name === '5' || sprite.alpha <= 0;
    rig.back.setVisible(!hidden);
    rig.front.setVisible(!hidden);
    if (hidden) return;

    const s = Math.max(0.5, sprite.scaleX);
    const t = this.scene.time.now;
    rig.back.setDepth(sprite.depth - 0.0004).setAlpha(sprite.alpha).clear();
    rig.front.setDepth(sprite.depth + 0.0004).setAlpha(sprite.alpha * 0.9).clear();

    const cx = sprite.x;
    const baseY = sprite.y + 7 * s;

    TONGUE_X.forEach((x, i) => {
      const phase = i * 1.7;
      const flick = Math.sin(t * 0.011 + phase) * 0.6 + Math.sin(t * 0.0173 + phase * 1.3) * 0.4;
      const h = Math.max(4, TONGUE_H[i] + flick * 4);
      const sway = Math.sin(t * 0.008 + phase) * 1.3;
      this.tongue(rig.back, cx + (x + sway) * s, baseY, h * s, s, [OUTER, MID, INNER]);
    });

    FRONT_X.forEach((x, i) => {
      const phase = 3 + i * 2.3;
      const flick = Math.sin(t * 0.014 + phase) * 0.6 + Math.sin(t * 0.021 + phase * 1.1) * 0.4;
      const h = Math.max(2, FRONT_H[i] + flick * 3);
      this.tongue(rig.front, cx + x * s, sprite.y + 9 * s, h * s, s * 0.7, [MID, INNER, CORE]);
    });
  }

  // A pixel-art flame: three stacked bars narrowing to a tip, with a brighter core nested inside.
  private tongue(g: Phaser.GameObjects.Graphics, x: number, baseY: number, h: number, s: number, cols: number[]): void {
    const px = Math.max(1, Math.round(s));
    const bar = (w: number, from: number, to: number, color: number) => {
      g.fillStyle(color, 1);
      g.fillRect(Math.round(x - (w * px) / 2), Math.round(baseY - to), w * px, Math.max(1, Math.round(to - from)));
    };
    bar(3, 0, h * 0.55, cols[0]);
    bar(2, h * 0.55, h * 0.82, cols[0]);
    bar(1, h * 0.82, h, cols[0]);
    bar(2, 0, h * 0.4, cols[1]);
    bar(1, h * 0.4, h * 0.65, cols[1]);
    bar(1, 0, h * 0.28, cols[2]);
  }

  destroy(): void {
    for (const rig of this.rigs.values()) {
      rig.back.destroy();
      rig.front.destroy();
    }
    this.rigs.clear();
  }
}
