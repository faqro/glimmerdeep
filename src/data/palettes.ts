import { PlayerPalette } from '../types/game';

export const PLAYER_PALETTES: PlayerPalette[] = [
  { id: 'lavender', cloak: 0x9d7ce8, trim: 0xf49ac1, skin: 0xffe5d9, hat: 0x5c43a8 },
  { id: 'cyan', cloak: 0x4cc9f0, trim: 0xffe066, skin: 0xffd6ba, hat: 0x2b6cb0 },
  { id: 'rose', cloak: 0xf472b6, trim: 0xd0f4de, skin: 0xffe5d9, hat: 0x9d174d },
  { id: 'mint', cloak: 0x34d399, trim: 0xfde68a, skin: 0xffedd5, hat: 0x065f46 },
  { id: 'amber', cloak: 0xfbbf24, trim: 0xfda4af, skin: 0xfde2c8, hat: 0x92400e },
  { id: 'indigo', cloak: 0x6366f1, trim: 0x67e8f9, skin: 0xe2e8f0, hat: 0x312e81 },
  { id: 'coral', cloak: 0xfb7185, trim: 0xfef08a, skin: 0xffe4e6, hat: 0x9f1239 },
  { id: 'ghost', cloak: 0xcbd5e1, trim: 0xc084fc, skin: 0xf8fafc, hat: 0x475569 },
];

export type DlcCharacterId =
  | 'wizard'
  | 'hitman'
  | 'skeleton'
  | 'robot'
  | 'astronaut'
  | 'demon'
  | 'zombie'
  | 'plague_doctor'
  | 'toga'
  | 'aviator'
  | 'pirate'
  | 'ninja'
  | 'knight'
  | 'cyberpunk'
  | 'alien'
  | 'vampire'
  | 'chef'
  | 'clown'
  | 'cowboy'
  | 'samurai'
  | 'mummy'
  | 'mushroom'
  | 'scarecrow'
  | 'royal'
  | 'diver'
  | 'frog';

// Skins drawn from hand-authored pixel grids (see PixelArtGenerator.CUSTOM_SKINS) rather than the shared template.
export type CustomSkinId =
  | 'raider'
  | 'nyarlathotep'
  | 'emperor'
  | 'chicken_man'
  | 'banana_man'
  | 'biohazard'
  | 'demoness'
  | 'flames';

// Skins with cloth or hair that is simulated in game (it trails the player's movement). `widths` and `anchor` are in
// sprite pixels: the strip widths from the top down, and the y offset from the sprite's centre where it hangs from.
export interface TrailStyle {
  color: number;
  edge: number;
  trim: number;
  shade: number;
  widths?: number[];
  anchor?: number;
  // Vertical gap between strips in sprite px (default 2); a smaller gap makes the chain hang shorter
  seg?: number;
}

// Long hair hangs from the head at about the same width as the hair painted on the sprite, so at rest it hides behind
// the sprite and swings out when the player moves. Its colours match the painted hair.
const HAIR_WIDTHS = [10, 11, 11, 11, 11];

export const CAPED_SKINS: Record<string, TrailStyle[]> = {
  raider: [{ color: 0xc2a173, edge: 0x8f7048, trim: 0x6b5233, shade: 0xa8864f, seg: 1.25 }],
  emperor: [{ color: 0xf8fafc, edge: 0xcbd5e1, trim: 0xfbbf24, shade: 0xe2e8f0, seg: 1.25 }],
  demoness: [{ color: 0x34304a, edge: 0x34304a, trim: 0x262235, shade: 0x2b2840, widths: HAIR_WIDTHS, anchor: -4 }],
};

export interface SelectableAvatar {
  id: string;
  label: string;
  isDlc: boolean;
}

export const DLC_CHARACTERS: Array<{ id: DlcCharacterId | CustomSkinId; label: string }> = [
  { id: 'wizard', label: 'WIZARD' },
  { id: 'hitman', label: 'HITMAN' },
  { id: 'skeleton', label: 'SKELETON' },
  { id: 'robot', label: 'ROBOT' },
  { id: 'astronaut', label: 'ASTRONAUT' },
  { id: 'demon', label: 'DEMON' },
  { id: 'zombie', label: 'ZOMBIE' },
  { id: 'plague_doctor', label: 'PLAGUE DOC' },
  { id: 'toga', label: 'TOGA SAGE' },
  { id: 'aviator', label: 'AVIATOR' },
  { id: 'pirate', label: 'PIRATE' },
  { id: 'ninja', label: 'NINJA' },
  { id: 'knight', label: 'KNIGHT' },
  { id: 'cyberpunk', label: 'CYBERPUNK' },
  { id: 'alien', label: 'ALIEN' },
  { id: 'vampire', label: 'VAMPIRE' },
  { id: 'chef', label: 'CHEF' },
  { id: 'clown', label: 'CLOWN' },
  { id: 'cowboy', label: 'COWBOY' },
  { id: 'samurai', label: 'SAMURAI' },
  { id: 'mummy', label: 'MUMMY' },
  { id: 'mushroom', label: 'FUNGUS' },
  { id: 'scarecrow', label: 'SCARECROW' },
  { id: 'royal', label: 'MONARCH' },
  { id: 'diver', label: 'DIVER' },
  { id: 'frog', label: 'FROG' },
  { id: 'raider', label: 'RAIDER' },
  { id: 'nyarlathotep', label: 'NYARLATHOTEP' },
  { id: 'emperor', label: 'EMPEROR' },
  { id: 'chicken_man', label: 'CHICKEN MAN' },
  { id: 'banana_man', label: 'BANANA MAN' },
  { id: 'biohazard', label: 'BIOHAZARD' },
  { id: 'demoness', label: 'DEMONESS' },
  { id: 'flames', label: 'FLAMES' },
];

export const ALL_SELECTABLE_AVATARS: SelectableAvatar[] = [
  ...PLAYER_PALETTES.map((p) => ({ id: p.id, label: p.id.toUpperCase(), isDlc: false })),
  ...DLC_CHARACTERS.map((c) => ({ id: c.id, label: c.label, isDlc: true })),
];

export function getPaletteById(id: string): PlayerPalette {
  return PLAYER_PALETTES.find((p) => p.id === id) ?? PLAYER_PALETTES[0];
}

export function pickRandomPaletteId(excludeIds?: Iterable<string>): string {
  const excluded = new Set(excludeIds ?? []);
  const available = PLAYER_PALETTES.filter((p) => !excluded.has(p.id));
  const pool = available.length > 0 ? available : PLAYER_PALETTES;
  return pool[Math.floor(Math.random() * pool.length)].id;
}
