import Phaser from 'phaser';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { getKaiOsHeight, KAIOS_W } from '../kaios/KaiOsLayout';
import { isMobileBuild, usesTouchShell } from '../mobile/MobileInput';
import { isTvDevice } from './TvDevice';

// "TV" mode doubles as the D-pad navigation mode (no pointer/keyboard menus, focus highlights). KaiOS
// phones are D-pad driven too, so they share it; only the canvas shape differs (see isWideTvLayout).
export function isAndroidTvBuild(): boolean {
  if (isKaiOsBuild()) return true;
  if (import.meta.env.VITE_ANDROID_TV === 'true' || isTvDevice()) return true;
  if (typeof window !== 'undefined') {
    return new URLSearchParams(window.location.search).get('tv') === 'true';
  }
  return false;
}

// The 16:9 canvas is only for real TVs; KaiOS keeps the 4:3 canvas and scales it to the 240x320 screen.
export function isWideTvLayout(): boolean {
  return !isKaiOsBuild() && isAndroidTvBuild();
}

export function getMenuViewportWidth(): number {
  return isWideTvLayout() ? 480 : 360;
}

// Handheld Mode shows the game in the top half of a portrait phone. Instead of letterboxing the 4:3 canvas, the
// canvas takes the container's aspect ratio and the 360x270 design stays centred inside it.
export function isHandheldViewport(): boolean {
  return usesTouchShell();
}

// Canvas size that exactly fills the game container while always containing the design area (360x270, or
// 480x270 on TVs).
export function getHandheldViewportSize(): { w: number; h: number } {
  const designW = isWideTvLayout() ? 480 : 360;
  const el = typeof document !== 'undefined' ? document.getElementById('game-container') : null;
  const cw = el?.clientWidth ?? 0;
  const ch = el?.clientHeight ?? 0;
  if (cw <= 0 || ch <= 0) return { w: designW, h: 270 };
  const aspect = cw / ch;
  const even = (v: number) => Math.round(v / 2) * 2;
  return aspect <= designW / 270 ? { w: designW, h: even(designW / aspect) } : { w: even(270 * aspect), h: 270 };
}

// The orientation lock and the container's final size can settle after a menu scene was laid out, so lay the
// scene out again if the container's shape changes while it is showing.
function watchFittedViewport(scene: Phaser.Scene): void {
  if (typeof window === 'undefined') return;
  let timer: number | undefined;
  const onResize = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!scene.scene.isActive()) return;
      const { w, h } = getHandheldViewportSize();
      if (scene.scale.width !== w || scene.scale.height !== h) {
        scene.scene.restart(scene.sys.settings.data);
      }
    }, 200);
  };
  window.addEventListener('resize', onResize);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    window.clearTimeout(timer);
    window.removeEventListener('resize', onResize);
  });
}

export function setupMenuViewport(scene: Phaser.Scene, kaiOsMode: boolean | 'center' = false): void {
  if (isKaiOsBuild()) {
    setupKaiOsViewport(scene, kaiOsMode);
    return;
  }
  // Mobile and TV builds fit the canvas to their container so menus never show black bars.
  if (isMobileBuild() || isWideTvLayout()) {
    const { w, h } = getHandheldViewportSize();
    if (scene.scale.width !== w || scene.scale.height !== h) {
      scene.scale.setGameSize(w, h);
    }
    scene.cameras.main.scrollX = 180 - w / 2;
    scene.cameras.main.scrollY = 135 - h / 2;
    watchFittedViewport(scene);
    return;
  }
  const targetW = getMenuViewportWidth();
  const targetH = 270;
  if (scene.scale.width !== targetW || scene.scale.height !== targetH) {
    scene.scale.setGameSize(targetW, targetH);
  }
  scene.cameras.main.scrollX = isWideTvLayout() ? -60 : 0;
  scene.cameras.main.scrollY = 0;
}

// KaiOS menus are either laid out natively for the 240-wide portrait canvas (true), designed for 360x270 but
// narrow enough to show unscaled around its centre (`'center'`), or zoomed to fit the 360x270 design (default).
function setupKaiOsViewport(scene: Phaser.Scene, mode: boolean | 'center'): void {
  const h = getKaiOsHeight();
  if (scene.scale.width !== KAIOS_W || scene.scale.height !== h) {
    scene.scale.setGameSize(KAIOS_W, h);
  }
  const cam = scene.cameras.main;
  cam.setViewport(0, 0, KAIOS_W, h);
  if (mode === true) {
    cam.setZoom(1).setScroll(0, 0);
    return;
  }
  if (mode === 'center') {
    cam.setBackgroundColor(0x0b0917);
    cam.setZoom(1);
    cam.centerOn(180, 135);
    return;
  }
  cam.setBackgroundColor(0x0e0c21);
  cam.setZoom(KAIOS_W / 360);
  cam.centerOn(180, 135);
}

// Full-screen background that covers the whole canvas in every layout.
export function addScreenBackdrop(scene: Phaser.Scene, color: number, alpha = 1): Phaser.GameObjects.Rectangle {
  if (isKaiOsBuild()) {
    return scene.add.rectangle(KAIOS_W / 2, getKaiOsHeight() / 2, KAIOS_W, getKaiOsHeight(), color, alpha);
  }
  // Mobile and TV canvases can be wider or taller than the design area, so overdraw instead of matching it.
  if (isMobileBuild() || isWideTvLayout()) {
    return scene.add.rectangle(180, 135, 1200, 1200, color, alpha);
  }
  return scene.add.rectangle(180, 135, getMenuViewportWidth(), 270, color, alpha);
}

