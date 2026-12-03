import Phaser from 'phaser';
import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { getKaiOsHeight, KAIOS_W } from '../kaios/KaiOsLayout';

// "TV" mode doubles as the D-pad navigation mode (no pointer/keyboard menus, focus highlights). KaiOS
// phones are D-pad driven too, so they share it; only the canvas shape differs (see isWideTvLayout).
export function isAndroidTvBuild(): boolean {
  if (isKaiOsBuild()) return true;
  if (import.meta.env.VITE_ANDROID_TV === 'true') return true;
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

export function setupMenuViewport(scene: Phaser.Scene, kaiOsMode: boolean | 'center' = false): void {
  if (isKaiOsBuild()) {
    setupKaiOsViewport(scene, kaiOsMode);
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
  return scene.add.rectangle(180, 135, getMenuViewportWidth(), 270, color, alpha);
}

