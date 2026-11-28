import Phaser from 'phaser';

export function isAndroidTvBuild(): boolean {
  if (import.meta.env.VITE_ANDROID_TV === 'true') return true;
  if (typeof window !== 'undefined') {
    return new URLSearchParams(window.location.search).get('tv') === 'true';
  }
  return false;
}

export function getMenuViewportWidth(): number {
  return isAndroidTvBuild() ? 480 : 360;
}

export function setupMenuViewport(scene: Phaser.Scene): void {
  const targetW = getMenuViewportWidth();
  const targetH = 270;
  if (scene.scale.width !== targetW || scene.scale.height !== targetH) {
    scene.scale.setGameSize(targetW, targetH);
  }
  scene.cameras.main.scrollX = isAndroidTvBuild() ? -60 : 0;
  scene.cameras.main.scrollY = 0;
}
