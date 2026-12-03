// Portrait layout for the KaiOS build. The canvas is 240 logical px wide (1:1 with the 240x320 screen minus the
// softkey bar) and as tall as the available area, so it fills the screen instead of letterboxing a 4:3 canvas.
export const KAIOS_W = 240;
export const KAIOS_SOFTKEY_H = 26; // must match #kaios-softkeys in kaios/kaios.css
const MIN_H = 264;
const MAX_H = 330;

export const KAIOS_HUD_TOP = 38;
export const KAIOS_HUD_BOTTOM = 32;

let cachedHeight = 0;

// Screen ratios differ slightly between devices, so the canvas height follows the actual window shape.
export function getKaiOsHeight(): number {
  if (cachedHeight > 0) return cachedHeight;
  let h = 294;
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > KAIOS_SOFTKEY_H) {
    h = Math.round((KAIOS_W * (window.innerHeight - KAIOS_SOFTKEY_H)) / window.innerWidth);
  }
  cachedHeight = Math.max(MIN_H, Math.min(MAX_H, h));
  return cachedHeight;
}

export interface KaiOsRoomView {
  y: number;
  size: number;
  zoom: number;
}

// The dungeon room is shown in a square window between the top (health) and bottom (inventory) HUD bars.
export function getKaiOsRoomView(): KaiOsRoomView {
  const size = Math.min(KAIOS_W, getKaiOsHeight() - KAIOS_HUD_TOP - KAIOS_HUD_BOTTOM);
  return { y: KAIOS_HUD_TOP, size, zoom: size / 176 };
}
