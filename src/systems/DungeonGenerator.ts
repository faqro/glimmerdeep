import { BIOMES, LEVEL_MODIFIERS } from '../data/biomes';
import { ARTIFACT_IDS, CONSUMABLES, CONSUMABLE_IDS, ARTIFACTS } from '../data/items';
import { ENEMIES } from '../data/enemies';
import { WEAPONS, WEAPON_IDS } from '../data/weapons';
import { rollItemIdByRarities, SHARD_YIELD_DIVISOR, SUPER_RARE_MERCHANT_IDS } from './InventorySystem';
import { LevelModifierId, RoomData, RoomType, ShopStockItem } from '../types/game';
import { deriveSeed, SeededRandom } from '../utils/SeededGenerator';

export interface GeneratedFloor {
  levelIndex: number;
  seed: number;
  modifier: LevelModifierId;
  rooms: RoomData[][];
}

export class DungeonGenerator {
  static generateTestFloor(floorSeed: number): GeneratedFloor {
    const rooms: RoomData[][] = Array.from({ length: 6 }, (_, gy) =>
      Array.from({ length: 6 }, (_, gx) => ({
        gx,
        gy,
        type: 'combat' as RoomType,
        seed: deriveSeed(floorSeed, gx + 1, gy + 1),
        templateId: 0,
        connections: { north: false, south: false, east: false, west: false },
        visited: false,
        cleared: false,
        doorsLocked: false,
        secretRevealed: false,
        enemies: [],
        loot: [],
      }))
    );

    const allItemIds = Array.from(
      new Set([...WEAPON_IDS, ...CONSUMABLE_IDS, ...ARTIFACT_IDS])
    );
    const cols = 8;
    const loot = allItemIds.map((itemId, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tx = 2 + col * 2;
      const ty = 3 + row * 2;
      return {
        uid: `test_itm_${idx}_${itemId}`,
        kind: 'item' as const,
        x: tx * 16 + 8,
        y: ty * 16 + 8,
        itemId,
        collected: false,
      };
    });

    rooms[2][0] = {
      gx: 0,
      gy: 2,
      type: 'start',
      seed: floorSeed,
      templateId: 0,
      connections: { north: false, south: false, east: false, west: false },
      visited: true,
      cleared: true,
      doorsLocked: false,
      secretRevealed: false,
      enemies: [],
      loot,
      widthTiles: 33,
      heightTiles: 33,
      isTestRoom: true,
      pillars: [
        { tx: 23, ty: 7 },
        { tx: 28, ty: 7 },
        { tx: 23, ty: 24 },
        { tx: 28, ty: 24 },
      ],
    };

    return {
      levelIndex: 0,
      seed: floorSeed,
      modifier: 'none',
      rooms,
    };
  }

  static generateTutorialFloor(floorSeed: number): GeneratedFloor {
    const grid: (RoomData | null)[][] = Array.from({ length: 6 }, () =>
      Array.from({ length: 6 }, () => null)
    );

    const makeRoom = (
      gx: number,
      gy: number,
      type: RoomType,
      tutorialStep: number,
      connections: RoomData['connections']
    ): RoomData => {
      const r: RoomData = {
        gx,
        gy,
        type,
        seed: deriveSeed(floorSeed, gx + 1, gy + 1),
        templateId: 0,
        connections,
        visited: tutorialStep === 0,
        cleared: type === 'start' || type === 'treasure' || type === 'merchant',
        doorsLocked: false,
        secretRevealed: false,
        enemies: [],
        loot: [],
        isTutorialRoom: true,
        tutorialStep,
      };
      grid[gy][gx] = r;
      return r;
    };

    // Room 0 (0,2): Movement Only (no traps, no crates; West door skips tutorial)
    const startTutRoom = makeRoom(0, 2, 'start', 0, { north: false, south: false, east: true, west: false });
    startTutRoom.tutorialSkipDoor = true;

    // Room 1 (1,2): Melee Combat on Stationary Dummy
    const meleeDummyRoom = makeRoom(1, 2, 'combat', 1, { north: false, south: false, east: true, west: true });
    meleeDummyRoom.enemies = [
      {
        uid: 'tut_dummy_1',
        defId: 'tutorial_dummy',
        x: 116,
        y: 88,
        hp: ENEMIES.tutorial_dummy.hp,
        maxHp: ENEMIES.tutorial_dummy.hp,
        alive: true,
      },
    ];

    // Room 2 (2,2): Merchant (Mimi) & Healing Shrine — buy the Bow with exact shards
    const shopRoom = makeRoom(2, 2, 'merchant', 2, { north: false, south: false, east: true, west: true });
    shopRoom.cleared = false;
    shopRoom.doorsLocked = true;
    shopRoom.shopStock = [
      { itemId: 'starstring_bow', price: 5, sold: false },
      { itemId: 'wisp_staff', price: 12, sold: false },
      { itemId: 'lucky_acorn', price: 10, sold: false },
    ];
    shopRoom.loot.push({
      uid: 'tut_shards_exact',
      kind: 'shard',
      x: 40,
      y: 88,
      amount: 5,
      collected: false,
    });

    // Room 3 (3,2): Ranged Combat on Distant Stationary Dummy (2-tile lava moat blocks melee)
    const rangedDummyRoom = makeRoom(3, 2, 'combat', 3, { north: true, south: false, east: false, west: true });
    rangedDummyRoom.enemies = [
      {
        uid: 'tut_dummy_2',
        defId: 'tutorial_dummy',
        x: 144,
        y: 88,
        hp: ENEMIES.tutorial_dummy.hp,
        maxHp: ENEMIES.tutorial_dummy.hp,
        alive: true,
      },
    ];

    // Room 4 (3,1): Crates, Dodging & Traps (introduced after melee & ranged combat)
    makeRoom(3, 1, 'start', 4, { north: true, south: true, east: false, west: false });

    // Room 5 (3,0): Real Combat (active enemies)
    const combatRoom = makeRoom(3, 0, 'combat', 5, { north: false, south: true, east: true, west: false });
    combatRoom.enemies = [
      {
        uid: 'tut_e_1',
        defId: 'slimelet',
        x: 118,
        y: 56,
        hp: ENEMIES.slimelet.hp,
        maxHp: ENEMIES.slimelet.hp,
        alive: true,
      },
      {
        uid: 'tut_e_2',
        defId: 'tiny_moth',
        x: 118,
        y: 120,
        hp: ENEMIES.tiny_moth.hp,
        maxHp: ENEMIES.tiny_moth.hp,
        alive: true,
      },
    ];

    // Room 6 (4,0): Dungeon Puzzle (Pressure Plates)
    const puzzleRoom = makeRoom(4, 0, 'puzzle', 6, { north: false, south: true, east: false, west: true });
    puzzleRoom.puzzleKind = 'plates';
    puzzleRoom.puzzleSolved = false;
    puzzleRoom.puzzlePlates = [
      { id: 'tut_plate_1', tx: 3, ty: 7, order: 1, activated: false },
      { id: 'tut_plate_2', tx: 5, ty: 4, order: 2, activated: false },
      { id: 'tut_plate_3', tx: 7, ty: 7, order: 3, activated: false },
    ];

    // Room 7 (4,1): Secret Wall Room (use Star Bomb from Puzzle Room)
    const secretTutorialRoom = makeRoom(4, 1, 'start', 7, {
      north: true,
      south: false,
      east: false,
      west: false,
      secretEast: true,
    });
    secretTutorialRoom.cleared = false;
    secretTutorialRoom.secretRevealed = false;

    // Room 8 (5,1): Final Trial & Tutorial Exit Door (entered directly from secret wall)
    const finalRoom = makeRoom(5, 1, 'combat', 8, { north: false, south: false, east: false, west: true });
    finalRoom.tutorialExitDoor = true;
    finalRoom.enemies = [
      {
        uid: 'tut_e_3',
        defId: 'sleepy_mushroom',
        x: 118,
        y: 62,
        hp: ENEMIES.sleepy_mushroom.hp,
        maxHp: ENEMIES.sleepy_mushroom.hp,
        alive: true,
      },
      {
        uid: 'tut_e_4',
        defId: 'glimmer_eye',
        x: 118,
        y: 114,
        hp: ENEMIES.glimmer_eye.hp,
        maxHp: ENEMIES.glimmer_eye.hp,
        alive: true,
      },
    ];

    return {
      levelIndex: 0,
      seed: floorSeed,
      modifier: 'none',
      rooms: grid as RoomData[][],
    };
  }

  static generateFloor(levelIndex: number, floorSeed: number, playerCount = 1): GeneratedFloor {
    const rng = new SeededRandom(floorSeed);
    const biome = BIOMES[Math.min(levelIndex, BIOMES.length - 1)];

    // Pick a random global modifier (level 1 has higher chance of Quiet Night)
    const modPool = LEVEL_MODIFIERS.map((m) => m.id);
    const modifier: LevelModifierId =
      levelIndex === 0 && rng.chance(0.5) ? 'none' : rng.pick(modPool);

    if (levelIndex === 6) {
      return this.generateLevel7Floor(levelIndex, floorSeed, playerCount, rng, biome);
    }

    const grid: (RoomData | null)[][] = Array.from({ length: 6 }, () =>
      Array.from({ length: 6 }, () => null)
    );
    const activeSet = new Set<string>();
    const key = (x: number, y: number) => `${x},${y}`;

    const ensureRoom = (gx: number, gy: number): RoomData => {
      if (!grid[gy][gx]) {
        const roomSeed = deriveSeed(floorSeed, gx + 1, gy + 1);
        grid[gy][gx] = {
          gx,
          gy,
          type: 'combat',
          seed: roomSeed,
          templateId: 0,
          connections: { north: false, south: false, east: false, west: false },
          visited: false,
          cleared: false,
          doorsLocked: false,
          secretRevealed: false,
          enemies: [],
          loot: [],
        };
        activeSet.add(key(gx, gy));
      }
      return grid[gy][gx]!;
    };

    const connect = (ax: number, ay: number, bx: number, by: number) => {
      const a = ensureRoom(ax, ay);
      const b = ensureRoom(bx, by);
      if (bx === ax + 1 && by === ay) {
        a.connections.east = true;
        b.connections.west = true;
      } else if (bx === ax - 1 && by === ay) {
        a.connections.west = true;
        b.connections.east = true;
      } else if (by === ay + 1 && bx === ax) {
        a.connections.south = true;
        b.connections.north = true;
      } else if (by === ay - 1 && bx === ax) {
        a.connections.north = true;
        b.connections.south = true;
      }
    };

    // Start (0,2), Exit/Boss (5,2)
    ensureRoom(0, 2);
    ensureRoom(5, 2);

    // Path A: upper route from (0,2) -> (5,2)
    let cx = 0;
    let cy = 2;
    const upperTargetY = rng.int(0, 1);
    while (cy > upperTargetY) {
      connect(cx, cy, cx, cy - 1);
      cy--;
    }
    while (cx < 5) {
      connect(cx, cy, cx + 1, cy);
      cx++;
    }
    while (cy < 2) {
      connect(cx, cy, cx, cy + 1);
      cy++;
    }

    // Path B: lower route from (0,2) -> (5,2)
    cx = 0;
    cy = 2;
    const lowerTargetY = rng.int(3, 5);
    while (cy < lowerTargetY) {
      connect(cx, cy, cx, cy + 1);
      cy++;
    }
    while (cx < 5) {
      connect(cx, cy, cx + 1, cy);
      cx++;
    }
    while (cy > 2) {
      connect(cx, cy, cx, cy - 1);
      cy--;
    }

    // Expand branches until all 36 cells in the 6x6 grid are populated and connected
    const dirs = [
      { dx: 0, dy: -1 },
      { dx: 0, dy: 1 },
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
    ];
    while (activeSet.size < 36) {
      const frontier: Array<{ rx: number; ry: number; nx: number; ny: number }> = [];
      for (const s of activeSet) {
        const [rx, ry] = s.split(',').map(Number);
        if (rx === 5 && ry === 2) continue;
        for (const d of dirs) {
          const nx = rx + d.dx;
          const ny = ry + d.dy;
          if (nx < 0 || nx >= 6 || ny < 0 || ny >= 6) continue;
          if (nx === 5 && ny === 2) continue;
          if (!grid[ny][nx]) {
            frontier.push({ rx, ry, nx, ny });
          }
        }
      }
      if (frontier.length === 0) break;
      const pick = rng.pick(frontier);
      connect(pick.rx, pick.ry, pick.nx, pick.ny);

      // Occasionally add an extra loop connection to an already-active neighbor
      if (rng.chance(0.25)) {
        const d = rng.pick(dirs);
        const lx = pick.nx + d.dx;
        const ly = pick.ny + d.dy;
        if (lx >= 0 && lx < 6 && ly >= 0 && ly < 6 && !(lx === 5 && ly === 2) && grid[ly][lx]) {
          connect(pick.nx, pick.ny, lx, ly);
        }
      }
    }

    // Convert 2 non-critical rooms into Secret rooms connected only via a secret wall,
    // ensuring all remaining non-secret rooms stay reachable from (0,2).
    const isGraphConnectedWithout = (excludedKey: string): boolean => {
      const visited = new Set<string>();
      const queue: Array<[number, number]> = [[0, 2]];
      visited.add(key(0, 2));
      let expectedCount = 0;
      for (let y = 0; y < 6; y++) {
        for (let x = 0; x < 6; x++) {
          const r = grid[y][x];
          if (r && r.type !== 'secret' && key(x, y) !== excludedKey) {
            expectedCount++;
          }
        }
      }
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        const r = grid[y][x]!;
        const cardinals: Array<[keyof typeof r.connections, number, number]> = [
          ['north', 0, -1],
          ['south', 0, 1],
          ['east', 1, 0],
          ['west', -1, 0],
        ];
        for (const [dirName, dx, dy] of cardinals) {
          if (!r.connections[dirName]) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= 6 || ny < 0 || ny >= 6) continue;
          const nk = key(nx, ny);
          if (nk === excludedKey) continue;
          const nr = grid[ny][nx];
          if (!nr || nr.type === 'secret' || visited.has(nk)) continue;
          visited.add(nk);
          queue.push([nx, ny]);
        }
      }
      return visited.size === expectedCount;
    };

    const secretCandidates: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        if ((x === 0 && y === 2) || (x === 5 && y === 2)) continue;
        if (grid[y][x]) secretCandidates.push({ x, y });
      }
    }
    rng.shuffle(secretCandidates);

    let secretsPlaced = 0;
    for (const cand of secretCandidates) {
      if (secretsPlaced >= 2) break;
      const r = grid[cand.y][cand.x];
      if (!r || r.type === 'secret') continue;
      if (!isGraphConnectedWithout(key(cand.x, cand.y))) continue;

      const parentOptions: Array<{
        nx: number;
        ny: number;
        parentSecretField: 'secretNorth' | 'secretSouth' | 'secretEast' | 'secretWest';
        secBackField: 'north' | 'south' | 'east' | 'west';
      }> = [
        { nx: cand.x, ny: cand.y - 1, parentSecretField: 'secretSouth', secBackField: 'north' },
        { nx: cand.x, ny: cand.y + 1, parentSecretField: 'secretNorth', secBackField: 'south' },
        { nx: cand.x + 1, ny: cand.y, parentSecretField: 'secretWest', secBackField: 'east' },
        { nx: cand.x - 1, ny: cand.y, parentSecretField: 'secretEast', secBackField: 'west' },
      ];
      const validParents = parentOptions.filter((p) => {
        if (p.nx < 0 || p.nx >= 6 || p.ny < 0 || p.ny >= 6) return false;
        if ((p.nx === 0 && p.ny === 2) || (p.nx === 5 && p.ny === 2)) return false;
        const pr = grid[p.ny][p.nx];
        return Boolean(pr && pr.type !== 'secret');
      });
      if (validParents.length === 0) continue;

      const chosen = rng.pick(validParents);
      const parent = grid[chosen.ny][chosen.nx]!;

      // Remove normal connections to/from this room before marking it secret
      if (r.connections.north && grid[cand.y - 1]?.[cand.x]) grid[cand.y - 1][cand.x]!.connections.south = false;
      if (r.connections.south && grid[cand.y + 1]?.[cand.x]) grid[cand.y + 1][cand.x]!.connections.north = false;
      if (r.connections.east && grid[cand.y]?.[cand.x + 1]) grid[cand.y][cand.x + 1]!.connections.west = false;
      if (r.connections.west && grid[cand.y]?.[cand.x - 1]) grid[cand.y][cand.x - 1]!.connections.east = false;
      r.connections = { north: false, south: false, east: false, west: false };

      r.type = 'secret';
      parent.connections[chosen.parentSecretField] = true;
      r.connections[chosen.secBackField] = true;
      secretsPlaced++;
    }

    this.ensureAllRoomsAccessible(grid, connect, rng);

    // Assign room types to non-start, non-boss, non-secret rooms
    const normalRooms: RoomData[] = [];
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const r = grid[y][x];
        if (!r) continue;
        if (x === 0 && y === 2) {
          r.type = 'start';
          r.cleared = true;
          r.visited = true;
        } else if (x === 5 && y === 2) {
          r.type = 'boss';
        } else if (r.type !== 'secret') {
          normalRooms.push(r);
        }
      }
    }

    rng.shuffle(normalRooms);
    // Keep non-enemy special rooms to at most ~45% so >= 50% of all rooms have enemies
    const maxNonEnemy = Math.max(4, Math.floor(normalRooms.length * 0.42));
    const specialPool: RoomType[] = [
      'merchant',
      'healing',
      'treasure',
      'puzzle',
      'event',
      'treasure',
      'healing',
      'puzzle',
      'merchant',
    ];
    const nonEnemyTypes = specialPool.slice(0, maxNonEnemy);

    // Remaining rooms are combat, hazard, or elite (all have enemies!)
    const enemyRoomTypes: RoomType[] = [];
    const enemySlots = normalRooms.length - nonEnemyTypes.length;
    for (let i = 0; i < enemySlots; i++) {
      if (i % 3 === 1) enemyRoomTypes.push('hazard');
      else if (i % 7 === 4) enemyRoomTypes.push('elite');
      else enemyRoomTypes.push('combat');
    }

    const combinedTypes = [...nonEnemyTypes, ...enemyRoomTypes];
    rng.shuffle(combinedTypes);
    for (let i = 0; i < normalRooms.length; i++) {
      normalRooms[i].type = combinedTypes[i] ?? 'combat';
    }

    this.placeMazeAndAnvilRooms(grid, levelIndex, floorSeed);
    this.placeExtraHealingRoom(grid, levelIndex, floorSeed);
    this.assignMerchantVariants(grid, floorSeed);

    // Populate each room's contents deterministically
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const room = grid[y][x];
        if (!room) continue;
        this.populateRoom(room, biome, levelIndex, rng, playerCount);
      }
    }

    // Return 6x6 matrix (unused cells remain null; RoomData[][] typed with non-null or handled)
    return {
      levelIndex,
      seed: floorSeed,
      modifier,
      rooms: grid as RoomData[][],
    };
  }

  // Gives each merchant room on the floor a different one of the 5 merchants (repeating only past 5).
  // Uses its own RNG; every version of the game must perform these steps in this exact order.
  private static assignMerchantVariants(grid: (RoomData | null)[][], floorSeed: number): void {
    const rng = new SeededRandom(deriveSeed(floorSeed, 9003, 11));
    const ids = rng.shuffle([0, 1, 2, 3, 4]);
    let n = 0;
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const r = grid[y][x];
        if (r && r.type === 'merchant') {
          r.merchantId = ids[n % ids.length];
          n++;
        }
      }
    }
  }

  // Floors 4-6 get a 50% chance of one extra healing room (healing rooms are normally ~2 per floor, so +25%).
  // Uses its own RNG so the rest of the floor generates exactly as before.
  // Every version of the game must perform these steps in this exact order with the same RNG calls.
  private static placeExtraHealingRoom(grid: (RoomData | null)[][], levelIndex: number, floorSeed: number): void {
    if (levelIndex < 3 || levelIndex > 5) return;
    const rng = new SeededRandom(deriveSeed(floorSeed, 9002, 7));
    if (!rng.chance(0.5)) return;
    const candidates: RoomData[] = [];
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const r = grid[y][x];
        if (r && (r.type === 'combat' || r.type === 'hazard')) candidates.push(r);
      }
    }
    if (candidates.length === 0) return;
    rng.pick(candidates).type = 'healing';
  }

  // Maze rooms (floors 2-6, ~1 in 50 enemy rooms) and the single anvil room (floors 3-6, ~1 in 100 rooms) are
  // layered on top of the finished layout with their own RNG so the rest of the floor generates exactly as before.
  // Every version of the game must perform these steps in this exact order with the same RNG calls.
  private static placeMazeAndAnvilRooms(grid: (RoomData | null)[][], levelIndex: number, floorSeed: number): void {
    const rng = new SeededRandom(deriveSeed(floorSeed, 9001, 5));
    const isEnemyRoom = (r: RoomData | null): r is RoomData =>
      Boolean(r) && (r!.type === 'combat' || r!.type === 'hazard');

    if (levelIndex >= 1 && levelIndex <= 5) {
      for (let y = 0; y < 6; y++) {
        for (let x = 0; x < 6; x++) {
          const r = grid[y][x];
          if (isEnemyRoom(r) && rng.chance(0.04)) r.type = 'maze';
        }
      }
    }

    if (levelIndex < 2 || levelIndex > 5 || !rng.chance(0.36)) return;

    const hasSecretConnection = (r: RoomData): boolean =>
      Boolean(r.connections.secretNorth || r.connections.secretSouth || r.connections.secretEast || r.connections.secretWest);
    const candidates: RoomData[] = [];
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const r = grid[y][x];
        if (isEnemyRoom(r) && !hasSecretConnection(r)) candidates.push(r);
      }
    }
    rng.shuffle(candidates);

    // True when every other non-secret room is still reachable from the start without passing through `excluded`
    const connectedWithout = (excluded: RoomData): boolean => {
      const seen = new Set<string>(['0,2']);
      const queue: Array<[number, number]> = [[0, 2]];
      let expected = 0;
      for (let y = 0; y < 6; y++) {
        for (let x = 0; x < 6; x++) {
          const r = grid[y][x];
          if (r && r.type !== 'secret' && r !== excluded) expected++;
        }
      }
      const steps: Array<['north' | 'south' | 'east' | 'west', number, number]> = [
        ['north', 0, -1],
        ['south', 0, 1],
        ['east', 1, 0],
        ['west', -1, 0],
      ];
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        const r = grid[y][x]!;
        for (const [dir, dx, dy] of steps) {
          if (!r.connections[dir]) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= 6 || ny < 0 || ny >= 6) continue;
          const nr = grid[ny][nx];
          if (!nr || nr === excluded || nr.type === 'secret' || seen.has(`${nx},${ny}`)) continue;
          seen.add(`${nx},${ny}`);
          queue.push([nx, ny]);
        }
      }
      return seen.size === expected;
    };

    for (const cand of candidates) {
      if (!connectedWithout(cand)) continue;
      const parentOptions: Array<{
        nx: number;
        ny: number;
        parentSecretField: 'secretNorth' | 'secretSouth' | 'secretEast' | 'secretWest';
        backField: 'north' | 'south' | 'east' | 'west';
      }> = [
        { nx: cand.gx, ny: cand.gy - 1, parentSecretField: 'secretSouth', backField: 'north' },
        { nx: cand.gx, ny: cand.gy + 1, parentSecretField: 'secretNorth', backField: 'south' },
        { nx: cand.gx + 1, ny: cand.gy, parentSecretField: 'secretWest', backField: 'east' },
        { nx: cand.gx - 1, ny: cand.gy, parentSecretField: 'secretEast', backField: 'west' },
      ];
      const validParents = parentOptions.filter((p) => {
        if (p.nx < 0 || p.nx >= 6 || p.ny < 0 || p.ny >= 6) return false;
        if ((p.nx === 0 && p.ny === 2) || (p.nx === 5 && p.ny === 2)) return false;
        const pr = grid[p.ny][p.nx];
        return Boolean(pr && pr.type !== 'secret' && !hasSecretConnection(pr));
      });
      if (validParents.length === 0) continue;

      const chosen = rng.pick(validParents);
      const parent = grid[chosen.ny][chosen.nx]!;

      if (cand.connections.north && grid[cand.gy - 1]?.[cand.gx]) grid[cand.gy - 1][cand.gx]!.connections.south = false;
      if (cand.connections.south && grid[cand.gy + 1]?.[cand.gx]) grid[cand.gy + 1][cand.gx]!.connections.north = false;
      if (cand.connections.east && grid[cand.gy]?.[cand.gx + 1]) grid[cand.gy][cand.gx + 1]!.connections.west = false;
      if (cand.connections.west && grid[cand.gy]?.[cand.gx - 1]) grid[cand.gy][cand.gx - 1]!.connections.east = false;
      cand.connections = { north: false, south: false, east: false, west: false };

      cand.type = 'anvil';
      parent.connections[chosen.parentSecretField] = true;
      parent.anvilWall = true;
      cand.connections[chosen.backField] = true;
      return;
    }
  }

  // 5x5 cell perfect maze inside the 9x9 interior (cells sit on odd tiles, walls on the even tiles between them).
  // The four doorways (tile 5 of each border) always open onto a cell, and a perfect maze connects every cell, so all
  // four outer walls are reachable from each other. Returns the wall tiles in row-major order.
  static generateMazeWalls(roomSeed: number): Array<{ tx: number; ty: number }> {
    const rng = new SeededRandom(deriveSeed(roomSeed, 31337, 1));
    const N = 5;
    const visited: boolean[] = new Array(N * N).fill(false);
    const passageEast: boolean[] = new Array(N * N).fill(false);
    const passageSouth: boolean[] = new Array(N * N).fill(false);
    const steps = [
      { dx: 0, dy: -1 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
    ];
    const start = rng.int(0, N * N - 1);
    visited[start] = true;
    const stack: number[] = [start];
    while (stack.length > 0) {
      const cur = stack[stack.length - 1];
      const cx = cur % N;
      const cy = Math.floor(cur / N);
      const options: number[] = [];
      for (let d = 0; d < 4; d++) {
        const nx = cx + steps[d].dx;
        const ny = cy + steps[d].dy;
        if (nx < 0 || nx >= N || ny < 0 || ny >= N || visited[ny * N + nx]) continue;
        options.push(d);
      }
      if (options.length === 0) {
        stack.pop();
        continue;
      }
      const d = options[rng.int(0, options.length - 1)];
      const nx = cx + steps[d].dx;
      const ny = cy + steps[d].dy;
      if (d === 1) passageEast[cur] = true;
      else if (d === 3) passageEast[ny * N + nx] = true;
      else if (d === 2) passageSouth[cur] = true;
      else passageSouth[ny * N + nx] = true;
      visited[ny * N + nx] = true;
      stack.push(ny * N + nx);
    }

    const walls: Array<{ tx: number; ty: number }> = [];
    for (let ty = 1; ty <= 9; ty++) {
      for (let tx = 1; tx <= 9; tx++) {
        const oddX = tx % 2 === 1;
        const oddY = ty % 2 === 1;
        if (oddX && oddY) continue;
        if (!oddX && !oddY) {
          walls.push({ tx, ty });
        } else if (!oddX) {
          const cellLeft = ((ty - 1) / 2) * N + (tx / 2 - 1);
          if (!passageEast[cellLeft]) walls.push({ tx, ty });
        } else {
          const cellAbove = (ty / 2 - 1) * N + (tx - 1) / 2;
          if (!passageSouth[cellAbove]) walls.push({ tx, ty });
        }
      }
    }
    return walls;
  }

  private static ensureAllRoomsAccessible(
    grid: (RoomData | null)[][],
    connect: (ax: number, ay: number, bx: number, by: number) => void,
    rng: SeededRandom
  ): void {
    const key = (x: number, y: number) => `${x},${y}`;
    const dirs: Array<{
      dir: 'north' | 'south' | 'east' | 'west';
      opp: 'north' | 'south' | 'east' | 'west';
      dx: number;
      dy: number;
    }> = [
      { dir: 'north', opp: 'south', dx: 0, dy: -1 },
      { dir: 'south', opp: 'north', dx: 0, dy: 1 },
      { dir: 'east', opp: 'west', dx: 1, dy: 0 },
      { dir: 'west', opp: 'east', dx: -1, dy: 0 },
    ];

    // Normalize normal connections between non-secret rooms so they are symmetric and valid
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 6; x++) {
        const r = grid[y][x];
        if (!r || r.type === 'secret') continue;
        for (const d of dirs) {
          if (!r.connections[d.dir]) continue;
          const nx = x + d.dx;
          const ny = y + d.dy;
          const nr = nx >= 0 && nx < 6 && ny >= 0 && ny < 6 ? grid[ny][nx] : null;
          if (!nr || nr.type === 'secret') {
            r.connections[d.dir] = false;
          } else {
            nr.connections[d.opp] = true;
          }
        }
      }
    }

    const collectReachable = (): Set<string> => {
      const visited = new Set<string>();
      const start = grid[2]?.[0];
      if (!start || start.type === 'secret') return visited;
      const queue: Array<[number, number]> = [[0, 2]];
      visited.add(key(0, 2));
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        const r = grid[y][x]!;
        for (const d of dirs) {
          if (!r.connections[d.dir]) continue;
          const nx = x + d.dx;
          const ny = y + d.dy;
          if (nx < 0 || nx >= 6 || ny < 0 || ny >= 6) continue;
          const nr = grid[ny][nx];
          if (!nr || nr.type === 'secret') continue;
          const nk = key(nx, ny);
          if (!visited.has(nk)) {
            visited.add(nk);
            queue.push([nx, ny]);
          }
        }
      }
      return visited;
    };

    let reachable = collectReachable();

    while (true) {
      const unreachable: Array<[number, number]> = [];
      for (let y = 0; y < 6; y++) {
        for (let x = 0; x < 6; x++) {
          const r = grid[y][x];
          if (r && r.type !== 'secret' && !reachable.has(key(x, y))) {
            unreachable.push([x, y]);
          }
        }
      }
      if (unreachable.length === 0) break;

      // Shuffle candidates with the daily floor RNG so repair paths are seeded and deterministic per day
      rng.shuffle(unreachable);
      const shuffledDirs = rng.shuffle([...dirs]);

      // Prefer connecting an unreachable room directly to an adjacent reachable non-boss room
      let linked = false;
      for (const [ux, uy] of unreachable) {
        for (const d of shuffledDirs) {
          const rx = ux + d.dx;
          const ry = uy + d.dy;
          if (rx < 0 || rx >= 6 || ry < 0 || ry >= 6) continue;
          if (rx === 5 && ry === 2) continue;
          const rr = grid[ry][rx];
          if (rr && rr.type !== 'secret' && reachable.has(key(rx, ry))) {
            connect(rx, ry, ux, uy);
            linked = true;
            break;
          }
        }
        if (linked) break;
      }

      if (!linked) {
        // Fallback: carve shortest path through non-secret, non-boss cells to connect the component
        const unreachableSet = new Set(unreachable.map(([x, y]) => key(x, y)));
        const parentMap = new Map<string, string | null>();
        const bfsQueue: Array<[number, number]> = [];
        const reachableCoords = Array.from(reachable);
        rng.shuffle(reachableCoords);
        for (const k of reachableCoords) {
          const [rx, ry] = k.split(',').map(Number);
          if (rx === 5 && ry === 2) continue;
          parentMap.set(k, null);
          bfsQueue.push([rx, ry]);
        }
        let targetKey: string | null = null;
        while (bfsQueue.length > 0 && !targetKey) {
          const [cx, cy] = bfsQueue.shift()!;
          const ck = key(cx, cy);
          for (const d of shuffledDirs) {
            const nx = cx + d.dx;
            const ny = cy + d.dy;
            if (nx < 0 || nx >= 6 || ny < 0 || ny >= 6) continue;
            if (nx === 5 && ny === 2) continue;
            const nr = grid[ny][nx];
            if (nr && nr.type === 'secret') continue;
            const nk = key(nx, ny);
            if (parentMap.has(nk)) continue;
            parentMap.set(nk, ck);
            if (unreachableSet.has(nk)) {
              targetKey = nk;
              break;
            }
            bfsQueue.push([nx, ny]);
          }
        }
        if (targetKey) {
          let cur: string | null = targetKey;
          while (cur) {
            const prev: string | null = parentMap.get(cur) ?? null;
            if (prev) {
              const [ax, ay] = prev.split(',').map(Number);
              const [bx, by] = cur.split(',').map(Number);
              connect(ax, ay, bx, by);
            }
            cur = prev;
          }
          linked = true;
        }
      }

      if (!linked) break;
      reachable = collectReachable();
    }
  }

  private static populateRoom(
    room: RoomData,
    biome: (typeof BIOMES)[number],
    levelIndex: number,
    floorRng: SeededRandom,
    playerCount: number
  ): void {
    const rng = new SeededRandom(room.seed);
    room.templateId = rng.int(0, 5);

    if (room.type === 'start') {
      room.cleared = true;
      room.healingUsed = false;
      return;
    }

    if (room.type === 'combat' || room.type === 'hazard') {
      // Pick 1 primary enemy type (60%) or 2 enemy types (40%) so rooms have cohesive enemy groups
      const primaryId = rng.pick(biome.enemyPool);
      const useTwoTypes = biome.enemyPool.length > 1 && rng.chance(0.4);
      const secondaryCandidates = biome.enemyPool.filter((id) => id !== primaryId);
      const secondaryId = useTwoTypes ? rng.pick(secondaryCandidates) : primaryId;

      const primaryDef = ENEMIES[primaryId];
      // Weaker/swarm enemies spawn in larger numbers; tougher enemies spawn in smaller numbers
      const strengthBase =
        primaryDef.hp <= 4 ? 4 : primaryDef.hp <= 6 ? 3 : primaryDef.hp <= 9 ? 2 : 1;
      const levelBonus = Math.floor(levelIndex / 2);
      const playerMult = 1 + (Math.max(1, playerCount) - 1) * 0.5; // 1p=1.0, 2p=1.5, 3p=2.0, 4p=2.5
      const rawCount = Math.round((strengthBase + rng.int(0, 1) + levelBonus) * playerMult);
      const count = Math.max(1, Math.min(9, rawCount));

      for (let i = 0; i < count; i++) {
        const defId = useTwoTypes && i % 2 === 1 ? secondaryId : primaryId;
        const def = ENEMIES[defId];
        const ex = rng.int(36, 140);
        const ey = rng.int(36, 140);
        room.enemies.push({
          uid: `e_${room.gx}_${room.gy}_${i}`,
          defId,
          x: ex,
          y: ey,
          hp: def.hp + Math.floor(levelIndex * 0.6),
          maxHp: def.hp + Math.floor(levelIndex * 0.6),
          alive: true,
        });
      }
      return;
    }

    if (room.type === 'elite') {
      const eliteId = rng.pick(biome.elitePool);
      const eliteDef = ENEMIES[eliteId];
      const hp = eliteDef.hp * 2 + levelIndex * 2;
      room.enemies.push({
        uid: `elite_${room.gx}_${room.gy}_0`,
        defId: eliteId,
        x: 88,
        y: 88,
        hp,
        maxHp: hp,
        alive: true,
        isElite: true,
      });
      const helperId = rng.pick(biome.enemyPool);
      const helperDef = ENEMIES[helperId];
      room.enemies.push({
        uid: `elite_${room.gx}_${room.gy}_1`,
        defId: helperId,
        x: 56,
        y: 88,
        hp: helperDef.hp,
        maxHp: helperDef.hp,
        alive: true,
      });
      return;
    }

    if (room.type === 'treasure') {
      room.cleared = true;
      room.loot.push({
        uid: `chest_${room.gx}_${room.gy}`,
        kind: 'chest',
        x: 88,
        y: 88,
        collected: false,
      });
      return;
    }

    if (room.type === 'maze') {
      room.cleared = true;
      room.puzzleObstacles = this.generateMazeWalls(room.seed);
      room.loot.push({
        uid: `chest_${room.gx}_${room.gy}`,
        kind: 'chest',
        x: 88,
        y: 88,
        collected: false,
      });
      return;
    }

    if (room.type === 'anvil') {
      room.cleared = true;
      room.anvilUsed = false;
      return;
    }

    if (room.type === 'merchant') {
      room.cleared = true;
      room.shopStock = this.generateMerchantStock(levelIndex, rng);
      return;
    }

    if (room.type === 'healing') {
      room.cleared = true;
      room.healingUsed = false;
      return;
    }

    if (room.type === 'event') {
      room.cleared = true;
      room.eventUsed = false;
      room.eventKind = floorRng.pick(['fairy_circle', 'wishing_well', 'cursed_altar', 'lore_stone']);
      return;
    }

    if (room.type === 'secret') {
      room.cleared = false;
      room.puzzleSolved = false;
      const kind = floorRng.pick(['plates', 'mirror_beam', 'block_push', 'lights_out', 'memory_simon'] as const);
      room.puzzleKind = kind;

      if (kind === 'plates') {
        // 8-plate labyrinth across the entire room
        room.puzzleObstacles = [
          { tx: 3, ty: 2 },
          { tx: 3, ty: 3 },
          { tx: 7, ty: 2 },
          { tx: 7, ty: 3 },
          { tx: 3, ty: 7 },
          { tx: 3, ty: 8 },
          { tx: 7, ty: 7 },
          { tx: 7, ty: 8 },
          { tx: 5, ty: 3 },
          { tx: 5, ty: 7 },
        ];
        room.puzzlePlates = [
          { id: 'sp0', tx: 2, ty: 2, order: 1, activated: false },
          { id: 'sp1', tx: 8, ty: 8, order: 2, activated: false },
          { id: 'sp2', tx: 8, ty: 2, order: 3, activated: false },
          { id: 'sp3', tx: 2, ty: 8, order: 4, activated: false },
          { id: 'sp4', tx: 4, ty: 4, order: 5, activated: false },
          { id: 'sp5', tx: 6, ty: 6, order: 6, activated: false },
          { id: 'sp6', tx: 6, ty: 4, order: 7, activated: false },
          { id: 'sp7', tx: 4, ty: 6, order: 8, activated: false },
        ];
      } else if (kind === 'mirror_beam') {
        // 10-mirror cross-room beam labyrinth with decoys
        room.puzzleObstacles = [
          { tx: 3, ty: 3 },
          { tx: 3, ty: 4 },
          { tx: 6, ty: 5 },
          { tx: 7, ty: 3 },
          { tx: 4, ty: 7 },
          { tx: 6, ty: 7 },
        ];
        room.puzzleBeam = {
          emitterTx: 1,
          emitterTy: 2,
          emitterDir: 'east',
          targetTx: 9,
          targetTy: 8,
          mirrors: [
            { id: 'sm0', tx: 4, ty: 2, orientation: 'slash' },
            { id: 'sm1', tx: 4, ty: 5, orientation: 'slash' },
            { id: 'sm2', tx: 2, ty: 5, orientation: 'backslash' },
            { id: 'sm3', tx: 2, ty: 8, orientation: 'backslash' },
            { id: 'sm4', tx: 5, ty: 8, orientation: 'slash' },
            { id: 'sm5', tx: 5, ty: 2, orientation: 'slash' },
            { id: 'sm6', tx: 8, ty: 2, orientation: 'slash' },
            { id: 'sm7', tx: 8, ty: 6, orientation: 'backslash' },
            { id: 'sm8', tx: 7, ty: 6, orientation: 'backslash' },
            { id: 'sm9', tx: 7, ty: 8, orientation: 'slash' },
          ],
        };
      } else if (kind === 'block_push') {
        // 3-block Sokoban around central pillars
        room.puzzleObstacles = [
          { tx: 4, ty: 3 },
          { tx: 6, ty: 3 },
          { tx: 4, ty: 7 },
          { tx: 6, ty: 7 },
          { tx: 5, ty: 4 },
        ];
        room.puzzleBlock = {
          blocks: [
            { id: 'sb0', tx: 3, ty: 4, initialTx: 3, initialTy: 4 },
            { id: 'sb1', tx: 3, ty: 6, initialTx: 3, initialTy: 6 },
            { id: 'sb2', tx: 7, ty: 5, initialTx: 7, initialTy: 5 },
          ],
          goals: [
            { tx: 8, ty: 3 },
            { tx: 8, ty: 7 },
            { tx: 2, ty: 3 },
          ],
          resetTx: 2,
          resetTy: 8,
        };
      } else if (kind === 'lights_out') {
        // 3x3 Lights-Out grid guaranteed solvable by reverse-toggling from all-lit
        const grid: Array<{ id: string; tx: number; ty: number; gx: number; gy: number; lit: boolean }> = [];
        for (let gy = 0; gy < 3; gy++) {
          for (let gx = 0; gx < 3; gx++) {
            grid.push({
              id: `lt_${gx}_${gy}`,
              tx: 4 + gx,
              ty: 4 + gy,
              gx,
              gy,
              lit: true,
            });
          }
        }
        const toggleAt = (cx: number, cy: number) => {
          for (const cell of grid) {
            if (Math.abs(cell.gx - cx) + Math.abs(cell.gy - cy) <= 1) {
              cell.lit = !cell.lit;
            }
          }
        };
        const moves = [0, 1, 2, 3, 4, 5, 6, 7, 8];
        floorRng.shuffle(moves);
        const numScramble = floorRng.int(4, 6);
        for (let i = 0; i < numScramble; i++) {
          const idx = moves[i];
          toggleAt(idx % 3, Math.floor(idx / 3));
        }
        if (grid.every((c) => c.lit)) {
          toggleAt(1, 1);
          toggleAt(0, 0);
        }
        room.puzzleLights = grid;
      } else {
        // memory_simon: 4 colored arcane runes + 6-step sequence
        const seq: number[] = [];
        for (let i = 0; i < 6; i++) {
          seq.push(floorRng.int(0, 3));
        }
        room.puzzleSimon = {
          sequence: seq,
          progress: 0,
          runes: [
            { id: 'sr0', idx: 0, tx: 5, ty: 3, color: 0xff5d8f },
            { id: 'sr1', idx: 1, tx: 7, ty: 5, color: 0x66ffd9 },
            { id: 'sr2', idx: 2, tx: 5, ty: 7, color: 0xffe066 },
            { id: 'sr3', idx: 3, tx: 3, ty: 5, color: 0xc084fc },
          ],
        };
      }
      return;
    }

    if (room.type === 'puzzle') {
      room.puzzleSolved = false;
      const kind = floorRng.pick(['plates', 'mirror_beam', 'block_push'] as const);
      room.puzzleKind = kind;
      const variant = floorRng.int(0, 3);

      if (kind === 'plates') {
        if (variant === 0) {
          room.puzzleObstacles = [
            { tx: 4, ty: 4 },
            { tx: 6, ty: 4 },
            { tx: 4, ty: 6 },
            { tx: 6, ty: 6 },
          ];
          room.puzzlePlates = [
            { id: 'p0', tx: 2, ty: 2, order: 1, activated: false },
            { id: 'p1', tx: 8, ty: 8, order: 2, activated: false },
            { id: 'p2', tx: 8, ty: 2, order: 3, activated: false },
            { id: 'p3', tx: 2, ty: 8, order: 4, activated: false },
          ];
        } else if (variant === 1) {
          room.puzzleObstacles = [
            { tx: 4, ty: 3 },
            { tx: 6, ty: 3 },
            { tx: 4, ty: 7 },
            { tx: 6, ty: 7 },
          ];
          room.puzzlePlates = [
            { id: 'p0', tx: 2, ty: 3, order: 1, activated: false },
            { id: 'p1', tx: 8, ty: 7, order: 2, activated: false },
            { id: 'p2', tx: 2, ty: 7, order: 3, activated: false },
            { id: 'p3', tx: 8, ty: 3, order: 4, activated: false },
          ];
        } else if (variant === 2) {
          room.puzzleObstacles = [
            { tx: 3, ty: 4 },
            { tx: 5, ty: 3 },
            { tx: 7, ty: 4 },
            { tx: 4, ty: 7 },
            { tx: 6, ty: 7 },
          ];
          room.puzzlePlates = [
            { id: 'p0', tx: 2, ty: 2, order: 1, activated: false },
            { id: 'p1', tx: 8, ty: 2, order: 2, activated: false },
            { id: 'p2', tx: 5, ty: 6, order: 3, activated: false },
            { id: 'p3', tx: 2, ty: 8, order: 4, activated: false },
            { id: 'p4', tx: 8, ty: 8, order: 5, activated: false },
          ];
        } else {
          room.puzzleObstacles = [
            { tx: 3, ty: 3 },
            { tx: 3, ty: 7 },
            { tx: 7, ty: 3 },
            { tx: 7, ty: 7 },
            { tx: 5, ty: 4 },
            { tx: 5, ty: 6 },
          ];
          room.puzzlePlates = [
            { id: 'p0', tx: 2, ty: 2, order: 1, activated: false },
            { id: 'p1', tx: 6, ty: 5, order: 2, activated: false },
            { id: 'p2', tx: 4, ty: 5, order: 3, activated: false },
            { id: 'p3', tx: 8, ty: 2, order: 4, activated: false },
            { id: 'p4', tx: 8, ty: 8, order: 5, activated: false },
          ];
        }
      } else if (kind === 'mirror_beam') {
        if (variant === 0) {
          room.puzzleObstacles = [
            { tx: 2, ty: 7 },
            { tx: 7, ty: 7 },
            { tx: 8, ty: 6 },
            { tx: 5, ty: 3 },
          ];
          room.puzzleBeam = {
            emitterTx: 2,
            emitterTy: 4,
            emitterDir: 'east',
            targetTx: 9,
            targetTy: 8,
            mirrors: [
              { id: 'm0', tx: 4, ty: 4, orientation: 'backslash' },
              { id: 'm1', tx: 4, ty: 2, orientation: 'backslash' },
              { id: 'm2', tx: 8, ty: 2, orientation: 'slash' },
              { id: 'm3', tx: 8, ty: 4, orientation: 'backslash' },
              { id: 'm4', tx: 6, ty: 4, orientation: 'backslash' },
              { id: 'm5', tx: 6, ty: 8, orientation: 'slash' },
              { id: 'm6', tx: 4, ty: 7, orientation: 'backslash' },
            ],
          };
        } else if (variant === 1) {
          room.puzzleObstacles = [
            { tx: 8, ty: 5 },
            { tx: 1, ty: 4 },
            { tx: 8, ty: 9 },
            { tx: 4, ty: 3 },
          ];
          room.puzzleBeam = {
            emitterTx: 2,
            emitterTy: 8,
            emitterDir: 'north',
            targetTx: 9,
            targetTy: 2,
            mirrors: [
              { id: 'm0', tx: 2, ty: 2, orientation: 'backslash' },
              { id: 'm1', tx: 6, ty: 2, orientation: 'slash' },
              { id: 'm2', tx: 6, ty: 7, orientation: 'backslash' },
              { id: 'm3', tx: 3, ty: 7, orientation: 'slash' },
              { id: 'm4', tx: 3, ty: 4, orientation: 'backslash' },
              { id: 'm5', tx: 8, ty: 4, orientation: 'backslash' },
              { id: 'm6', tx: 8, ty: 2, orientation: 'backslash' },
              { id: 'm7', tx: 8, ty: 7, orientation: 'slash' },
            ],
          };
        } else if (variant === 2) {
          room.puzzleObstacles = [
            { tx: 4, ty: 3 },
            { tx: 6, ty: 7 },
            { tx: 3, ty: 6 },
            { tx: 7, ty: 6 },
          ];
          room.puzzleBeam = {
            emitterTx: 1,
            emitterTy: 3,
            emitterDir: 'east',
            targetTx: 9,
            targetTy: 7,
            mirrors: [
              { id: 'm0', tx: 2, ty: 3, orientation: 'slash' },
              { id: 'm1', tx: 2, ty: 8, orientation: 'slash' },
              { id: 'm2', tx: 5, ty: 8, orientation: 'backslash' },
              { id: 'm3', tx: 5, ty: 2, orientation: 'backslash' },
              { id: 'm4', tx: 8, ty: 2, orientation: 'slash' },
              { id: 'm5', tx: 8, ty: 7, orientation: 'slash' },
              { id: 'm6', tx: 7, ty: 8, orientation: 'backslash' },
            ],
          };
        } else {
          room.puzzleObstacles = [
            { tx: 5, ty: 3 },
            { tx: 3, ty: 5 },
            { tx: 7, ty: 6 },
            { tx: 5, ty: 7 },
            { tx: 2, ty: 4 },
          ];
          room.puzzleBeam = {
            emitterTx: 9,
            emitterTy: 3,
            emitterDir: 'west',
            targetTx: 2,
            targetTy: 8,
            mirrors: [
              { id: 'm0', tx: 7, ty: 3, orientation: 'slash' },
              { id: 'm1', tx: 7, ty: 2, orientation: 'backslash' },
              { id: 'm2', tx: 3, ty: 2, orientation: 'backslash' },
              { id: 'm3', tx: 3, ty: 4, orientation: 'slash' },
              { id: 'm4', tx: 6, ty: 4, orientation: 'slash' },
              { id: 'm5', tx: 6, ty: 8, orientation: 'backslash' },
              { id: 'm6', tx: 4, ty: 8, orientation: 'slash' },
              { id: 'm7', tx: 4, ty: 6, orientation: 'slash' },
              { id: 'm8', tx: 2, ty: 6, orientation: 'backslash' },
            ],
          };
        }
      } else {
        if (variant === 0) {
          room.puzzleObstacles = [
            { tx: 3, ty: 4 },
            { tx: 5, ty: 4 },
            { tx: 7, ty: 4 },
            { tx: 5, ty: 6 },
          ];
          room.puzzleBlock = {
            goals: [
              { tx: 3, ty: 2 },
              { tx: 7, ty: 2 },
            ],
            blocks: [
              { id: 'b0', tx: 3, ty: 6, initialTx: 3, initialTy: 6 },
              { id: 'b1', tx: 7, ty: 6, initialTx: 7, initialTy: 6 },
            ],
            resetTx: 2,
            resetTy: 8,
          };
        } else if (variant === 1) {
          room.puzzleObstacles = [
            { tx: 4, ty: 3 },
            { tx: 6, ty: 3 },
            { tx: 4, ty: 6 },
            { tx: 6, ty: 6 },
            { tx: 5, ty: 4 },
          ];
          room.puzzleBlock = {
            goals: [
              { tx: 3, ty: 2 },
              { tx: 5, ty: 2 },
              { tx: 7, ty: 2 },
            ],
            blocks: [
              { id: 'b0', tx: 3, ty: 7, initialTx: 3, initialTy: 7 },
              { id: 'b1', tx: 5, ty: 7, initialTx: 5, initialTy: 7 },
              { id: 'b2', tx: 7, ty: 7, initialTx: 7, initialTy: 7 },
            ],
            resetTx: 2,
            resetTy: 8,
          };
        } else if (variant === 2) {
          room.puzzleObstacles = [
            { tx: 3, ty: 4 },
            { tx: 4, ty: 4 },
            { tx: 6, ty: 4 },
            { tx: 7, ty: 4 },
            { tx: 4, ty: 7 },
            { tx: 6, ty: 7 },
          ];
          room.puzzleBlock = {
            goals: [
              { tx: 2, ty: 2 },
              { tx: 5, ty: 2 },
              { tx: 8, ty: 2 },
            ],
            blocks: [
              { id: 'b0', tx: 3, ty: 6, initialTx: 3, initialTy: 6 },
              { id: 'b1', tx: 5, ty: 6, initialTx: 5, initialTy: 6 },
              { id: 'b2', tx: 7, ty: 6, initialTx: 7, initialTy: 6 },
            ],
            resetTx: 2,
            resetTy: 8,
          };
        } else {
          room.puzzleObstacles = [
            { tx: 3, ty: 3 },
            { tx: 4, ty: 3 },
            { tx: 6, ty: 5 },
            { tx: 7, ty: 5 },
            { tx: 3, ty: 7 },
            { tx: 4, ty: 7 },
          ];
          room.puzzleBlock = {
            goals: [
              { tx: 2, ty: 2 },
              { tx: 7, ty: 2 },
              { tx: 8, ty: 8 },
            ],
            blocks: [
              { id: 'b0', tx: 2, ty: 6, initialTx: 2, initialTy: 6 },
              { id: 'b1', tx: 5, ty: 4, initialTx: 5, initialTy: 4 },
              { id: 'b2', tx: 7, ty: 7, initialTx: 7, initialTy: 7 },
            ],
            resetTx: 2,
            resetTy: 8,
          };
        }
      }
      return;
    }

    if (room.type === 'boss') {
      room.bossDefeated = false;
      return;
    }
  }

  private static generateMerchantStock(levelIndex: number, rng: SeededRandom): ShopStockItem[] {
    const stock: ShopStockItem[] = [];
    const normalWeapons = WEAPON_IDS.filter(
      (id) => id !== 'moonblade' && !WEAPONS[id].merchantOnly && WEAPONS[id].rarity !== 'secret'
    );
    const normalConsumables = CONSUMABLE_IDS.filter(
      (id) => !CONSUMABLES[id].merchantOnly && CONSUMABLES[id].rarity !== 'secret'
    );
    const normalArtifacts = ARTIFACT_IDS.filter(
      (id) =>
        !ARTIFACTS[id].merchantOnly &&
        ARTIFACTS[id].rarity !== 'secret' &&
        !(levelIndex >= 6 && id === 'wandering_eye')
    );

    const wId = rng.pick(normalWeapons);
    const cId = rng.pick(normalConsumables);
    const forceWanderingEye =
      levelIndex === 1 && normalArtifacts.includes('wandering_eye') && rng.chance(0.25);
    const aId = forceWanderingEye ? 'wandering_eye' : rng.pick(normalArtifacts);
    stock.push({ itemId: wId, price: rng.int(22, 34), sold: false });
    stock.push({ itemId: cId, price: CONSUMABLES[cId].price, sold: false });
    stock.push({ itemId: aId, price: ARTIFACTS[aId].price, sold: false });

    // ~1 in 10 merchants sells a single super rare merchant-only item (~46-55 shards)
    if (SUPER_RARE_MERCHANT_IDS.length > 0 && rng.chance(0.1)) {
      const srId = rng.pick(SUPER_RARE_MERCHANT_IDS);
      const srDef = WEAPONS[srId] ?? CONSUMABLES[srId] ?? ARTIFACTS[srId];
      const slotIdx = forceWanderingEye ? rng.int(0, 1) : rng.int(0, 2);
      stock[slotIdx] = {
        itemId: srId,
        price: srDef?.price ?? 50,
        sold: false,
      };
    }
    return stock;
  }

  private static generateLevel7Floor(
    levelIndex: number,
    floorSeed: number,
    playerCount: number,
    rng: SeededRandom,
    biome: (typeof BIOMES)[number]
  ): GeneratedFloor {
    const grid: (RoomData | null)[][] = Array.from({ length: 6 }, () =>
      Array.from({ length: 6 }, () => null)
    );

    const makeRoom = (gx: number, gy: number, type: RoomType): RoomData => {
      const roomSeed = deriveSeed(floorSeed, gx + 1, gy + 1);
      const room: RoomData = {
        gx,
        gy,
        type,
        seed: roomSeed,
        templateId: (gx + gy) % 6,
        connections: { north: false, south: false, east: false, west: false },
        visited: false,
        cleared: false,
        doorsLocked: false,
        secretRevealed: false,
        enemies: [],
        loot: [],
      };
      grid[gy][gx] = room;
      return room;
    };

    const doorTxs = [7, 14, 21, 28];
    const hallway = makeRoom(0, 1, 'start');
    hallway.cleared = true;
    hallway.visited = true;
    hallway.widthTiles = 37;
    hallway.heightTiles = 9;
    hallway.connections.east = true;
    hallway.hallwayDoors = [];

    // 2 random merchant rooms + 2 hazard, 2 combat, 2 elite rooms
    const chamberTypes: RoomType[] = [
      'merchant',
      'merchant',
      'hazard',
      'hazard',
      'combat',
      'combat',
      'elite',
      'elite',
    ];
    rng.shuffle(chamberTypes);
    let chamberIdx = 0;
    const necroChestIdx = rng.int(0, 5);
    let chestIdx = 0;
    const l7MerchantIds = new SeededRandom(deriveSeed(floorSeed, 9003, 11)).shuffle([0, 1, 2, 3, 4]);
    let l7MerchantCount = 0;

    const populateLevel7Chamber = (room: RoomData, assignedType: RoomType, lootY: number, isTop: boolean): void => {
      if (assignedType === 'merchant') {
        room.type = 'combat';
        this.populateRoom(room, biome, levelIndex, rng, playerCount);
        room.type = 'merchant';
        room.cleared = false;
        room.shopStock = this.generateMerchantStock(levelIndex, rng);
        room.merchantId = l7MerchantIds[l7MerchantCount % l7MerchantIds.length];
        l7MerchantCount++;
      } else {
        this.populateRoom(room, biome, levelIndex, rng, playerCount);
      }

      if (room.enemies.length === 0) {
        room.enemies.push({
          uid: `l7_${isTop ? 'top' : 'bot'}_${room.gx}_${room.gy}`,
          defId: rng.pick(biome.enemyPool),
          x: 88,
          y: isTop ? 72 : 104,
          hp: 10,
          maxHp: 10,
          isElite: false,
          alive: true,
        });
      }

      if (assignedType !== 'merchant') {
        room.chamberShrine = true;
        room.healingUsed = false;
        let chestItemId: string;
        if (chestIdx === necroChestIdx) {
          chestItemId = 'necromancy_altar';
        } else {
          chestItemId = rollItemIdByRarities(rng, ['rare', 'super_rare']);
          for (let tries = 0; tries < 5 && chestItemId === 'necromancy_altar'; tries++) {
            chestItemId = rollItemIdByRarities(rng, ['rare', 'super_rare']);
          }
        }
        chestIdx++;
        room.loot.push({
          uid: `l7_ch_${room.gx}_${room.gy}`,
          kind: 'chest',
          x: 88,
          y: lootY,
          itemId: chestItemId,
          bonusItemId: rng.chance(0.5) ? rollItemIdByRarities(rng, ['common', 'uncommon']) : undefined,
          collected: false,
        });
        // 1/3 of the old 0.45 chance. Still one RNG call, so the rest of the floor stays the same.
        if (rng.chance(0.45 / SHARD_YIELD_DIVISOR)) {
          room.loot.push({
            uid: `l7_sh_${room.gx}_${room.gy}`,
            kind: 'shard',
            x: 68,
            y: lootY,
            amount: 4,
            collected: false,
          });
        }
        if (rng.chance(0.35)) {
          room.loot.push({
            uid: `l7_ht_${room.gx}_${room.gy}`,
            kind: 'heart',
            x: 108,
            y: lootY,
            collected: false,
          });
        }
      }
    };

    for (let i = 0; i < 4; i++) {
      const tx = doorTxs[i];
      const doorCenterX = tx * 16 + 8;

      // Top room (gx: i+1, gy: 0)
      const topType = chamberTypes[chamberIdx++];
      const topRoom = makeRoom(i + 1, 0, topType);
      topRoom.connections.south = true;
      topRoom.hallwayDoors = [
        {
          dir: 'south',
          tx: 5,
          ty: 10,
          targetGx: 0,
          targetGy: 1,
          spawnX: doorCenterX,
          spawnY: 26,
          returnX: 88,
          returnY: 150,
        },
      ];
      populateLevel7Chamber(topRoom, topType, 52, true);

      hallway.hallwayDoors.push({
        dir: 'north',
        tx,
        ty: 0,
        targetGx: i + 1,
        targetGy: 0,
        spawnX: 88,
        spawnY: 150,
        returnX: doorCenterX,
        returnY: 26,
      });

      // Bottom room (gx: i+1, gy: 2)
      const botType = chamberTypes[chamberIdx++];
      const botRoom = makeRoom(i + 1, 2, botType);
      botRoom.connections.north = true;
      botRoom.hallwayDoors = [
        {
          dir: 'north',
          tx: 5,
          ty: 0,
          targetGx: 0,
          targetGy: 1,
          spawnX: doorCenterX,
          spawnY: 118,
          returnX: 88,
          returnY: 26,
        },
      ];
      populateLevel7Chamber(botRoom, botType, 124, false);

      hallway.hallwayDoors.push({
        dir: 'south',
        tx,
        ty: 8,
        targetGx: i + 1,
        targetGy: 2,
        spawnX: 88,
        spawnY: 26,
        returnX: doorCenterX,
        returnY: 118,
      });
    }

    // Giant scrollable Boss Room (gx: 5, gy: 1), 23x23 tiles (368x368 px)
    const bossRoom = makeRoom(5, 1, 'boss');
    bossRoom.widthTiles = 23;
    bossRoom.heightTiles = 23;
    bossRoom.connections.west = true;
    bossRoom.bossDefeated = false;
    bossRoom.pillars = [
      { tx: 6, ty: 6 },
      { tx: 15, ty: 6 },
      { tx: 6, ty: 15 },
      { tx: 15, ty: 15 },
    ];
    bossRoom.hallwayDoors = [
      {
        dir: 'west',
        tx: 0,
        ty: 11,
        targetGx: 0,
        targetGy: 1,
        spawnX: 562,
        spawnY: 72,
        returnX: 28,
        returnY: 184,
      },
    ];

    hallway.hallwayDoors.push({
      dir: 'east',
      tx: 36,
      ty: 4,
      targetGx: 5,
      targetGy: 1,
      spawnX: 28,
      spawnY: 184,
      returnX: 562,
      returnY: 72,
      isBossGate: true,
    });

    return {
      levelIndex,
      seed: floorSeed,
      modifier: 'none',
      rooms: grid as RoomData[][],
    };
  }
}
