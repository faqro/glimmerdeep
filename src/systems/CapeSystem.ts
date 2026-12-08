import Phaser from 'phaser';
import { CAPED_SKINS, TrailStyle } from '../data/palettes';

interface TrailRig {
  gfx: Phaser.GameObjects.Graphics;
  pts: Array<{ x: number; y: number }>;
}

interface SpriteRig {
  skin: string;
  trails: TrailRig[];
}

const DEFAULT_WIDTHS = [10, 11, 12, 13];

// Cloth capes (Raider, Emperor, Hero, Heroine) and long hair (Heroine, Demoness, Agent). Each is a short chain of strips
// hung from the player; each strip lags a little behind the one above it, so it streams out behind the player while
// moving and settles again when they stop. It is drawn just behind the player sprite, so it works for any player sprite
// (local, local co-op and remote) without needing their velocity.
export class CapeSystem {
  private rigs = new Map<Phaser.GameObjects.Sprite, SpriteRig>();

  constructor(private readonly scene: Phaser.Scene) {}

  update(sprites: Iterable<Phaser.GameObjects.Sprite>, delta: number): void {
    const seen = new Set<Phaser.GameObjects.Sprite>();
    for (const sprite of sprites) {
      if (!sprite.active) continue;
      const skin = sprite.texture.key.startsWith('player_') ? sprite.texture.key.slice(7) : '';
      const styles = CAPED_SKINS[skin];
      if (!styles) continue;
      seen.add(sprite);
      this.step(sprite, skin, styles, delta);
    }
    for (const [sprite, rig] of this.rigs) {
      if (!seen.has(sprite)) {
        for (const t of rig.trails) t.gfx.destroy();
        this.rigs.delete(sprite);
      }
    }
  }

  private step(sprite: Phaser.GameObjects.Sprite, skin: string, styles: TrailStyle[], delta: number): void {
    let rig = this.rigs.get(sprite);
    if (!rig || rig.skin !== skin) {
      if (rig) for (const t of rig.trails) t.gfx.destroy();
      rig = { skin, trails: styles.map(() => ({ gfx: this.scene.add.graphics(), pts: [] })) };
      this.rigs.set(sprite, rig);
    }
    const trails = rig.trails;
    styles.forEach((style, i) => this.stepTrail(sprite, trails[i], style, i, delta));
  }

  private stepTrail(sprite: Phaser.GameObjects.Sprite, rig: TrailRig, style: TrailStyle, layer: number, delta: number): void {
    const widths = style.widths ?? DEFAULT_WIDTHS;
    const strips = widths.length;
    const s = Math.max(0.5, sprite.scaleX);
    const seg = (style.seg ?? 2) * s;
    const ax = sprite.x;
    const ay = sprite.y + (style.anchor ?? 3) * s;

    if (rig.pts.length !== strips || Math.hypot(rig.pts[0].x - ax, rig.pts[0].y - ay) > 28) {
      rig.pts = Array.from({ length: strips }, (_, i) => ({ x: ax, y: ay + i * seg }));
    }

    const k = 1 - Math.exp(-Math.min(64, delta) * 0.036);
    rig.pts[0].x = ax;
    rig.pts[0].y = ay;
    for (let i = 1; i < strips; i++) {
      const prev = rig.pts[i - 1];
      const p = rig.pts[i];
      p.x += (prev.x - p.x) * k;
      p.y += (prev.y + seg - p.y) * k;
      p.x = Phaser.Math.Clamp(p.x, prev.x - 5 * s, prev.x + 5 * s);
      p.y = Phaser.Math.Clamp(p.y, prev.y + 0.5 * seg, prev.y + 1.7 * seg);
    }

    const g = rig.gfx;
    const hidden = !sprite.visible || sprite.frame.name === '5' || sprite.alpha <= 0;
    g.setVisible(!hidden);
    if (hidden) return;
    // Later layers (hair) sit over earlier ones (cape), all behind the sprite
    g.setDepth(sprite.depth - 0.0003 + layer * 0.0001).setAlpha(sprite.alpha);
    g.clear();

    const sway = Math.sin(this.scene.time.now * 0.006) * 0.5 * s;
    const h = Math.ceil(seg * 1.5);
    const rects: Array<{ x: number; y: number; w: number }> = rig.pts.map((p, i) => ({
      x: Math.round(p.x + sway * (i / (strips - 1)) - (widths[i] * s) / 2),
      y: Math.round(p.y),
      w: Math.round(widths[i] * s),
    }));

    g.fillStyle(0x100d24, 1);
    for (const r of rects) g.fillRect(r.x - 1, r.y, r.w + 2, h);
    rects.forEach((r, i) => {
      const last = i === strips - 1;
      g.fillStyle(last ? style.trim : style.color, 1);
      g.fillRect(r.x, r.y, r.w, h);
      if (!last) {
        g.fillStyle(style.shade, 1);
        g.fillRect(r.x + Math.round(r.w / 2) - 1, r.y, 2, h);
      }
      g.fillStyle(style.edge, 1);
      g.fillRect(r.x, r.y, 1, h);
      g.fillRect(r.x + r.w - 1, r.y, 1, h);
    });
  }

  destroy(): void {
    for (const rig of this.rigs.values()) for (const t of rig.trails) t.gfx.destroy();
    this.rigs.clear();
  }
}
