import { defineSim } from '@moddio/sim';

const WORLD_W = 6000;
const WORLD_H = 4500;
const PLAYER_R = 13;
const LAND_MARGIN = 260; // the outer coastline is ocean; players stay safely on land.
const BUILD_SIZE = 48;
const WALL_WOOD_COST = 10;
const WALL_MAX_HP = 150;
const MAX_BUILD_DISTANCE = 120; // short building reach: 71% less than the previous 420 units
const TWO_PI = Math.PI * 2;
const VICTORY_FRAMES = 200; // 10-second winner HUD and countdown before the next round
const STORM_START_FRAME = 600; // 30 seconds into each round
const ROUND_DURATION_FRAMES = 7200; // after 6 minutes, overtime storm damage forces a final survivor
const MATCH_COUNTDOWN_FRAMES = 200; // 10-second countdown before the first match
const PLAYER_COLOR_COUNT = 32;
const BOT_DEFINITIONS = [
  { id: 'bot_starta', name: 'Starta' },
  { id: 'bot_bothan', name: 'Bothan' },
] as const;

const WEAPONS = {
  pistol:          { label: 'Pistol',          magazine: 12, damage: 18, cooldown: 5,  speed: 24, pellets: 1, spread: 0.035, reload: 28 },
  heavy_pistol:    { label: 'Heavy Pistol',    magazine: 8,  damage: 32, cooldown: 8,  speed: 32, pellets: 1, spread: 0.018, reload: 34 },
  rifle:           { label: 'Assault Rifle',   magazine: 30, damage: 12, cooldown: 2,  speed: 27, pellets: 1, spread: 0.045, reload: 38 },
  carbine:         { label: 'Carbine',         magazine: 24, damage: 15, cooldown: 3,  speed: 29, pellets: 1, spread: 0.032, reload: 34 },
  smg:             { label: 'SMG',             magazine: 32, damage: 8,  cooldown: 1,  speed: 25, pellets: 1, spread: 0.105, reload: 34 },
  burst:           { label: 'Burst Rifle',     magazine: 24, damage: 10, cooldown: 4,  speed: 29, pellets: 3, spread: 0.09,  reload: 36 },
  dmr:             { label: 'Marksman Rifle',  magazine: 10, damage: 28, cooldown: 8,  speed: 36, pellets: 1, spread: 0.012, reload: 42 },
  sniper:          { label: 'Sniper Rifle',    magazine: 5,  damage: 70, cooldown: 16, speed: 39, pellets: 1, spread: 0.006, reload: 50 },
  shotgun:         { label: 'Shotgun',         magazine: 5,  damage: 9,  cooldown: 12, speed: 20, pellets: 6, spread: 0.25,  reload: 42 },
  minigun:         { label: 'Minigun',         magazine: 60, damage: 6,  cooldown: 1,  speed: 25, pellets: 1, spread: 0.12,  reload: 64 },
  launcher:        { label: 'Grenade Launcher',magazine: 4,  damage: 45, cooldown: 18, speed: 17, pellets: 1, spread: 0.025, reload: 58 },
  grenade:         { label: 'Grenade',         magazine: 3,  damage: 52, cooldown: 18, speed: 13, pellets: 1, spread: 0.02,  reload: 52 },
  energy_blaster:  { label: 'Energy Blaster',  magazine: 24, damage: 11, cooldown: 3,  speed: 30, pellets: 1, spread: 0.04,  reload: 36 },
} as const;

type WeaponType = keyof typeof WEAPONS;
const WEAPON_TYPES = Object.keys(WEAPONS) as WeaponType[];
type WeaponStack = { type: WeaponType; ammo: number; reserve: number };
type BiomeKind = 'grassland' | 'desert' | 'snow' | 'forest' | 'wetlands';
type BiomeRegion = { id: string; kind: Exclude<BiomeKind, 'grassland'>; x: number; y: number; rx: number; ry: number; rotation: number };
type RoadSegment = { id: string; x1: number; y1: number; x2: number; y2: number; width: number };
type BuildingSize = 'small' | 'medium' | 'large' | 'giant';
type BuildingStyle = 'residential' | 'warehouse' | 'mansion' | 'hangar' | 'bunker';
type Rect = { x: number; y: number; w: number; h: number };
type Obstacle = { id: string; kind: 'building' | 'house' | 'tree' | 'rock' | 'cactus' | 'bush' | 'warehouse' | 'tower' | 'ruins' | 'lake' | 'farm' | 'crate'; x: number; y: number; w?: number; h?: number; r?: number; biome?: BiomeKind; buildingSize?: BuildingSize; buildingStyle?: BuildingStyle; hp?: number; maxHp?: number };
type Wall = { id: string; x: number; y: number; w: number; h: number; hp: number };
type Debris = { id: string; x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; size: number; angle: number; spin: number };
type Loot = { id: string; x: number; y: number; type: WeaponType | 'shield' | 'big_shield' | 'medkit' | 'health_pack' | 'wood' | 'ammo' | 'ammo_box' | 'speed_boost' | 'storm_guard' | 'coin' | 'magnet'; amount: number; ammo?: number; reserve?: number; ignoredBotId?: string; ignoredUntilFrame?: number };
type Chest = { id: string; x: number; y: number; kind?: 'normal' | 'supply' };
type DynamicEventKind = 'supply_drop' | 'loot_surge' | 'loot_convoy' | 'sandstorm' | 'snowfall';
type DynamicEvent = { id: string; kind: DynamicEventKind; x: number; y: number; radius: number; startFrame: number; landFrame: number; endFrame: number; phase: 'incoming' | 'active'; chestId?: string; endX?: number; endY?: number; lastLootFrame?: number };
type Bullet = { id: string; owner: string; x: number; y: number; vx: number; vy: number; damage: number; life: number; explosionRadius?: number };
type Explosion = { id: string; owner: string; x: number; y: number; radius: number; life: number; maxLife: number };
type Player = {
  id: string; name: string; isBot: boolean; eliminated: boolean; x: number; y: number; aim: number;
  moveX: number; moveY: number; fire: boolean; build: boolean; buildConfirm: boolean; cursorX: number; cursorY: number; pickup: boolean; reloadRequest: boolean; drop: boolean;
  slot1: boolean; slot2: boolean; slot3: boolean; jump: boolean; prevJump: boolean;
  inPlane: boolean; parachuting: boolean; parachuteFrames: number; flightOffsetX: number; flightOffsetY: number;
  speedBoostFrames: number; stormGuardFrames: number; magnetFrames: number; coins: number;
  prevBuild: boolean; prevBuildConfirm: boolean; prevPickup: boolean; prevReload: boolean; prevDrop: boolean; prevSlot1: boolean; prevSlot2: boolean; prevSlot3: boolean;
  health: number; shield: number; deadFrames: number; kills: number; deaths: number; damageDealt: number; wins: number; colorIndex: number;
  wood: number; weapons: (WeaponStack | null)[]; activeSlot: number;
  cooldown: number; reloadFrames: number; reloading: boolean;
};

type FortmoddState = {
  players: Record<string, Player>;
  winsById: Record<string, number>;
  obstacles: Obstacle[];
  biomes: BiomeRegion[];
  roads: RoadSegment[];
  walls: Wall[];
  loot: Loot[];
  chests: Chest[];
  bullets: Bullet[];
  explosions: Explosion[];
  debris: Debris[];
  dynamicEvent: DynamicEvent | null;
  nextDynamicEventFrame: number;
  storm: { x: number; y: number; radius: number };
  plane: { active: boolean; x: number; y: number; angle: number; frame: number };
  nextEntityId: number;
  frame: number;
  roundFrame: number;
  round: number;
  phase: 'waiting' | 'countdown' | 'playing' | 'victory' | 'intermission';
  phaseFrame: number;
  winnerId: string | null;
};

function makeId(state: FortmoddState, prefix: string): string {
  const id = `${prefix}_${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

function distanceSquared(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}


function obstacleMaxHp(obstacle: Pick<Obstacle, 'kind' | 'buildingSize' | 'buildingStyle'>): number {
  switch (obstacle.kind) {
    case 'building': {
      const sizeHp = obstacle.buildingSize === 'giant' ? 900
        : obstacle.buildingSize === 'large' ? 650
        : obstacle.buildingSize === 'medium' ? 420 : 260;
      const styleMultiplier = obstacle.buildingStyle === 'bunker' ? 1.35
        : obstacle.buildingStyle === 'warehouse' || obstacle.buildingStyle === 'hangar' ? 1.15
        : obstacle.buildingStyle === 'mansion' ? 1.05 : 1;
      return Math.round(sizeHp * styleMultiplier);
    }
    case 'house': return 260;
    case 'warehouse': return 460;
    case 'tower': return 520;
    case 'ruins': return 300;
    case 'farm': return 240;
    case 'crate': return 90;
    case 'tree': return 125;
    case 'rock': return 160;
    case 'cactus': return 75;
    case 'bush':
    case 'lake':
    default: return 0;
  }
}

function pushObstacle(obstacles: Obstacle[], obstacle: Obstacle): void {
  const maxHp = obstacleMaxHp(obstacle);
  if (maxHp > 0) {
    obstacle.maxHp = maxHp;
    obstacle.hp = maxHp;
  }
  obstacles.push(obstacle);
}

function circleTouchesRect(x: number, y: number, radius: number, rect: { x: number; y: number; w: number; h: number }): boolean {
  const closestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  return distanceSquared(x, y, closestX, closestY) < radius * radius;
}

function buildingWallRects(building: Obstacle): Rect[] {
  const x = building.x;
  const y = building.y;
  const w = building.w ?? 140;
  const h = building.h ?? 105;
  const t = 10;
  const centerX = x + w / 2;
  const doorHalf = Math.max(16, Math.min(23, w * 0.075));
  const walls: Rect[] = [
    { x, y, w, h: t },
    { x, y: y + t, w: t, h: h - t },
    { x: x + w - t, y: y + t, w: t, h: h - t },
    { x, y: y + h - t, w: Math.max(0, w / 2 - doorHalf), h: t },
    { x: centerX + doorHalf, y: y + h - t, w: Math.max(0, w / 2 - doorHalf), h: t },
  ];
  if (w >= 112 && h >= 88) {
    const dividerY = y + h * 0.61;
    const corridorHalf = Math.max(17, Math.min(24, w * 0.075));
    walls.push(
      { x: x + t, y: dividerY, w: Math.max(0, w / 2 - corridorHalf - t), h: t },
      { x: centerX + corridorHalf, y: dividerY, w: Math.max(0, w / 2 - corridorHalf - t), h: t },
    );
    // Side rooms have door gaps, while the center remains a corridor from the entrance.
    for (const fraction of [0.31, 0.69]) {
      const wallX = x + w * fraction;
      const doorY = y + h * 0.33;
      const gap = Math.max(14, Math.min(19, h * 0.07));
      walls.push(
        { x: wallX - t / 2, y: y + t, w: t, h: Math.max(0, doorY - gap - y - t) },
        { x: wallX - t / 2, y: doorY + gap, w: t, h: Math.max(0, dividerY - doorY - gap) },
      );
    }
  }
  if ((building.buildingSize === 'large' || building.buildingSize === 'giant') && w >= 190) {
    const topDividerY = y + h * 0.31;
    const gap = Math.max(17, Math.min(24, w * 0.075));
    walls.push(
      { x: x + t, y: topDividerY, w: Math.max(0, w / 2 - gap - t), h: t },
      { x: centerX + gap, y: topDividerY, w: Math.max(0, w / 2 - gap - t), h: t },
    );
  }
  if (building.buildingSize === 'giant' && w >= 290 && h >= 190) {
    const innerY = y + h * 0.80;
    walls.push(
      { x: x + t, y: innerY, w: Math.max(0, w * 0.30 - t), h: t },
      { x: x + w * 0.70, y: innerY, w: Math.max(0, w * 0.30 - t), h: t },
    );
  }
  return walls.filter((wall) => wall.w > 1 && wall.h > 1);
}

function obstacleBlocksPoint(obstacle: Obstacle, x: number, y: number, radius: number): boolean {
  if (obstacle.kind === 'bush') return false;
  if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
    const obstacleRadius = obstacle.r ?? 14;
    return distanceSquared(x, y, obstacle.x, obstacle.y) < (radius + obstacleRadius) * (radius + obstacleRadius);
  }
  if (obstacle.kind === 'building') {
    return buildingWallRects(obstacle).some((wall) => circleTouchesRect(x, y, radius, wall));
  }
  return circleTouchesRect(x, y, radius, { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 });
}

function segmentIntersectsRect(x1: number, y1: number, x2: number, y2: number, rect: Rect): boolean {
  // Liang-Barsky line clipping: true when the segment enters a solid rectangle.
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tMin = 0;
  let tMax = 1;
  const tests: Array<[number, number]> = [
    [-dx, x1 - rect.x],
    [dx, rect.x + rect.w - x1],
    [-dy, y1 - rect.y],
    [dy, rect.y + rect.h - y1],
  ];
  for (const [p, q] of tests) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) tMin = Math.max(tMin, t);
    else tMax = Math.min(tMax, t);
    if (tMin > tMax) return false;
  }
  return true;
}

function pointSegmentDistanceSquared(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 1e-9) return distanceSquared(px, py, x1, y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0, 1);
  const nearestX = x1 + dx * t;
  const nearestY = y1 + dy * t;
  return distanceSquared(px, py, nearestX, nearestY);
}

function hasLineOfSightToChest(state: FortmoddState, player: Player, chest: Chest): boolean {
  const x1 = player.x;
  const y1 = player.y;
  const x2 = chest.x;
  const y2 = chest.y;
  for (const obstacle of state.obstacles) {
    if (obstacle.kind === 'bush') continue; // bushes are intentionally traversable and do not block interaction.
    if (obstacle.kind === 'building') {
      if (buildingWallRects(obstacle).some((wall) => segmentIntersectsRect(x1, y1, x2, y2, wall))) return false;
      continue;
    }
    if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
      const solidRadius = (obstacle.r ?? 14) + 3;
      if (pointSegmentDistanceSquared(obstacle.x, obstacle.y, x1, y1, x2, y2) <= solidRadius * solidRadius) return false;
      continue;
    }
    const rect = { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 };
    if (segmentIntersectsRect(x1, y1, x2, y2, rect)) return false;
  }
  for (const wall of state.walls) {
    if (segmentIntersectsRect(x1, y1, x2, y2, wall)) return false;
  }
  return true;
}

function positionBlocked(state: FortmoddState, x: number, y: number, radius: number, ignorePlayerId?: string, playerIds?: string[]): boolean {
  if (x < LAND_MARGIN + radius || y < LAND_MARGIN + radius || x > WORLD_W - LAND_MARGIN - radius || y > WORLD_H - LAND_MARGIN - radius) return true;

  for (const obstacle of state.obstacles) {
    if (obstacleBlocksPoint(obstacle, x, y, radius)) return true;
  }

  for (const wall of state.walls) {
    if (circleTouchesRect(x, y, radius, wall)) return true;
  }

  const orderedPlayerIds = playerIds ?? Object.keys(state.players).sort();
  for (const id of orderedPlayerIds) {
    if (id === ignorePlayerId) continue;
    const other = state.players[id];
    if (other.eliminated || other.deadFrames > 0 || other.inPlane || other.parachuting) continue;
    if (distanceSquared(x, y, other.x, other.y) < (radius + PLAYER_R) * (radius + PLAYER_R)) return true;
  }
  return false;
}

function findSpawn(state: FortmoddState, ctx: any, ignorePlayerId?: string, playerIds?: string[]): { x: number; y: number } {
  const centerX = WORLD_W / 2;
  const centerY = WORLD_H / 2;
  for (let attempt = 0; attempt < 70; attempt += 1) {
    const angle = ctx.rng() * TWO_PI;
    const radius = 100 + ctx.rng() * 430;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    if (!positionBlocked(state, x, y, PLAYER_R, ignorePlayerId, playerIds)) return { x, y };
  }
  // The middle of the map is deliberately left open as a safe fallback.
  return { x: centerX, y: centerY };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function updatePlane(state: FortmoddState): void {
  if (!state.plane.active) return;
  state.plane.frame += 1;
  const progress = Math.min(1, state.plane.frame / 180);
  const startX = LAND_MARGIN + 80;
  const startY = LAND_MARGIN + 150;
  const endX = WORLD_W - LAND_MARGIN - 80;
  const endY = WORLD_H - LAND_MARGIN - 150;
  state.plane.x = startX + (endX - startX) * progress;
  state.plane.y = startY + (endY - startY) * progress;
  state.plane.angle = Math.atan2(endY - startY, endX - startX);
  if (progress >= 1) state.plane.active = false;
}

function beginParachuteDrop(state: FortmoddState, player: Player): void {
  player.inPlane = false;
  player.parachuting = true;
  player.parachuteFrames = 70;
  player.x = clamp(state.plane.x + player.flightOffsetX, LAND_MARGIN + PLAYER_R, WORLD_W - LAND_MARGIN - PLAYER_R);
  player.y = clamp(state.plane.y + player.flightOffsetY, LAND_MARGIN + PLAYER_R, WORLD_H - LAND_MARGIN - PLAYER_R);
  player.fire = false;
  player.build = false;
  player.pickup = false;
  player.reloadRequest = false;
}

function findLandingSpot(state: FortmoddState, ctx: any, x: number, y: number, ignorePlayerId: string, playerIds?: string[]): { x: number; y: number } {
  for (let radius = 0; radius <= 220; radius += 22) {
    const steps = radius === 0 ? 1 : 16;
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * TWO_PI;
      const candidateX = clamp(x + Math.cos(angle) * radius, LAND_MARGIN + PLAYER_R, WORLD_W - LAND_MARGIN - PLAYER_R);
      const candidateY = clamp(y + Math.sin(angle) * radius, LAND_MARGIN + PLAYER_R, WORLD_H - LAND_MARGIN - PLAYER_R);
      if (!positionBlocked(state, candidateX, candidateY, PLAYER_R, ignorePlayerId, playerIds)) return { x: candidateX, y: candidateY };
    }
  }
  return findSpawn(state, ctx, ignorePlayerId, playerIds);
}

function generateBiomes(ctx: any): BiomeRegion[] {
  // Every new map rolls a fresh set of biome centers, counts, footprints, and rotations.
  // At least one region of each special biome is guaranteed; grassland fills the gaps.
  const configs = [
    { kind: 'desert' as const, minRx: 300, maxRx: 760, minRy: 240, maxRy: 650 },
    { kind: 'snow' as const, minRx: 320, maxRx: 820, minRy: 250, maxRy: 650 },
    { kind: 'forest' as const, minRx: 340, maxRx: 850, minRy: 260, maxRy: 720 },
    { kind: 'wetlands' as const, minRx: 280, maxRx: 720, minRy: 220, maxRy: 590 },
  ];
  const biomes: BiomeRegion[] = [];
  for (const config of configs) {
    const count = 1 + Math.floor(ctx.rng() * 3); // one to three patches of each biome
    for (let index = 0; index < count; index += 1) {
      const rx = config.minRx + ctx.rng() * (config.maxRx - config.minRx);
      const ry = config.minRy + ctx.rng() * (config.maxRy - config.minRy);
      const minX = LAND_MARGIN + rx + 12;
      const maxX = WORLD_W - LAND_MARGIN - rx - 12;
      const minY = LAND_MARGIN + ry + 12;
      const maxY = WORLD_H - LAND_MARGIN - ry - 12;
      const x = minX + ctx.rng() * Math.max(1, maxX - minX);
      const y = minY + ctx.rng() * Math.max(1, maxY - minY);
      biomes.push({
        id: `biome_${config.kind}_${index + 1}`,
        kind: config.kind,
        x,
        y,
        rx,
        ry,
        rotation: (ctx.rng() - 0.5) * Math.PI,
      });
    }
  }
  return biomes;
}

function biomeAtPoint(x: number, y: number, biomes: BiomeRegion[]): BiomeKind {
  let best = Number.POSITIVE_INFINITY;
  let selected: BiomeKind = 'grassland';
  for (const biome of biomes) {
    const dx = x - biome.x;
    const dy = y - biome.y;
    const cos = Math.cos(biome.rotation);
    const sin = Math.sin(biome.rotation);
    const rx = (dx * cos + dy * sin) / biome.rx;
    const ry = (-dx * sin + dy * cos) / biome.ry;
    const score = rx * rx + ry * ry;
    if (score < 1 && score < best) { best = score; selected = biome.kind; }
  }
  return selected;
}

function overlapsRect(a: Rect, b: Rect, padding = 0): boolean {
  return a.x < b.x + b.w + padding && a.x + a.w + padding > b.x && a.y < b.y + b.h + padding && a.y + a.h + padding > b.y;
}

function createMap(ctx: any): { obstacles: Obstacle[]; chests: Chest[]; biomes: BiomeRegion[]; roads: RoadSegment[] } {
  const biomes = generateBiomes(ctx);
  const obstacles: Obstacle[] = [];
  const chests: Chest[] = [];
  const roads: RoadSegment[] = [];
  let obstacleId = 1;
  let chestId = 1;
  const centerX = WORLD_W / 2;
  const centerY = WORLD_H / 2;
  const minX = LAND_MARGIN + 85;
  const maxX = WORLD_W - LAND_MARGIN - 85;
  const minY = LAND_MARGIN + 85;
  const maxY = WORLD_H - LAND_MARGIN - 85;

  const buildingRects = () => obstacles.filter((obstacle) => obstacle.kind === 'building' || obstacle.kind === 'lake' || obstacle.kind === 'tower' || obstacle.kind === 'ruins').map((obstacle) => ({ x: obstacle.x - 24, y: obstacle.y - 24, w: (obstacle.w ?? 60) + 48, h: (obstacle.h ?? 60) + 48 }));
  const tryBuilding = (cx: number, cy: number, radius: number): boolean => {
    const roll = ctx.rng();
    const buildingSize: BuildingSize = roll < 0.08 ? 'giant' : roll < 0.24 ? 'large' : roll < 0.60 ? 'medium' : 'small';
    const base = buildingSize === 'giant' ? [318, 232] : buildingSize === 'large' ? [222, 158] : buildingSize === 'medium' ? [154, 112] : [108, 82];
    const w = Math.round(base[0] * (0.90 + ctx.rng() * 0.24));
    const h = Math.round(base[1] * (0.90 + ctx.rng() * 0.24));
    const x = clamp(cx + (ctx.rng() - 0.5) * radius * 2 - w / 2, minX, maxX - w);
    const y = clamp(cy + (ctx.rng() - 0.5) * radius * 2 - h / 2, minY, maxY - h);
    if (distanceSquared(x + w / 2, y + h / 2, centerX, centerY) < 430 * 430) return false;
    const rect = { x, y, w, h };
    if (buildingRects().some((other) => overlapsRect(rect, other, 32))) return false;
    for (const obstacle of obstacles) {
      if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus' || obstacle.kind === 'bush') {
        if (obstacle.x > x - 40 && obstacle.x < x + w + 40 && obstacle.y > y - 40 && obstacle.y < y + h + 40) return false;
      }
    }
    const styleRoll = ctx.rng();
    const buildingStyle: BuildingStyle = styleRoll < 0.48 ? 'residential' : styleRoll < 0.70 ? 'warehouse' : styleRoll < 0.83 ? 'mansion' : styleRoll < 0.93 ? 'bunker' : 'hangar';
    pushObstacle(obstacles, { id: `building_${obstacleId++}`, kind: 'building', x, y, w, h, buildingSize, buildingStyle, biome: biomeAtPoint(x + w / 2, y + h / 2, biomes) });
    return true;
  };

  // Random settlements: each round receives different locations, sizes, layouts and routes.
  const settlements: Array<{ x: number; y: number; name: string }> = [];
  const settlementNames = ['Sunset Market', 'Frostline', 'Mossy Hollow', 'Dry Creek', 'Bluewater', 'Old Quarry', 'Cedar Crossing', 'Snowcap Depot'];
  for (let i = 0; i < 7; i += 1) {
    let center: { x: number; y: number } | null = null;
    for (let attempt = 0; attempt < 50 && !center; attempt += 1) {
      const candidate = { x: minX + ctx.rng() * (maxX - minX), y: minY + ctx.rng() * (maxY - minY) };
      if (distanceSquared(candidate.x, candidate.y, centerX, centerY) < 650 * 650) continue;
      if (settlements.some((existing) => distanceSquared(existing.x, existing.y, candidate.x, candidate.y) < 720 * 720)) continue;
      center = candidate;
    }
    if (center) settlements.push({ ...center, name: settlementNames[i] });
  }
  if (settlements.length < 5) {
    for (const point of [{ x: 900, y: 950 }, { x: 5000, y: 900 }, { x: 900, y: 3550 }, { x: 5100, y: 3550 }, { x: 3250, y: 800 }]) {
      if (settlements.every((existing) => distanceSquared(existing.x, existing.y, point.x, point.y) > 520 * 520)) settlements.push({ ...point, name: `Outpost ${settlements.length + 1}` });
    }
  }

  for (let index = 0; index < settlements.length; index += 1) {
    const settlement = settlements[index];
    const count = 7 + Math.floor(ctx.rng() * 7);
    for (let n = 0; n < count; n += 1) {
      for (let attempt = 0; attempt < 35; attempt += 1) {
        if (tryBuilding(settlement.x, settlement.y, 350)) break;
      }
    }
    // A few settlement landmarks are randomized around the main cluster.
    if (ctx.rng() > 0.22) {
      const towerX = clamp(settlement.x + (ctx.rng() - 0.5) * 520, minX, maxX - 76);
      const towerY = clamp(settlement.y + (ctx.rng() - 0.5) * 520, minY, maxY - 76);
      pushObstacle(obstacles, { id: `tower_${obstacleId++}`, kind: 'tower', x: towerX, y: towerY, w: 76, h: 76, r: 38, biome: biomeAtPoint(towerX, towerY, biomes) });
    }
    if (index > 0) {
      const previous = settlements[index - 1];
      roads.push({ id: `road_${index}`, x1: previous.x, y1: previous.y, x2: settlement.x, y2: settlement.y, width: 34 + ctx.rng() * 15 });
    }
  }

  // Scatter farms, ruins, small depots and water features as additional procedural POIs.
  for (let i = 0; i < 26; i += 1) {
    const x = minX + ctx.rng() * (maxX - minX);
    const y = minY + ctx.rng() * (maxY - minY);
    if (distanceSquared(x, y, centerX, centerY) < 500 * 500) continue;
    const biome = biomeAtPoint(x, y, biomes);
    const roll = ctx.rng();
    const kind: Obstacle['kind'] = biome === 'wetlands' && roll < 0.42 ? 'lake' : roll < 0.24 ? 'ruins' : roll < 0.46 ? 'farm' : roll < 0.64 ? 'crate' : 'lake';
    const w = kind === 'lake' ? 160 + ctx.rng() * 150 : kind === 'farm' ? 130 + ctx.rng() * 90 : kind === 'ruins' ? 115 + ctx.rng() * 80 : 28 + ctx.rng() * 22;
    const h = kind === 'lake' ? 95 + ctx.rng() * 90 : kind === 'farm' ? 105 + ctx.rng() * 70 : kind === 'ruins' ? 85 + ctx.rng() * 65 : 28 + ctx.rng() * 20;
    if (buildingRects().some((rect) => overlapsRect({ x, y, w, h }, rect, 18))) continue;
    pushObstacle(obstacles, { id: `${kind}_${obstacleId++}`, kind, x, y, w, h, r: undefined, biome });
  }

  // Nature varies with biome: desert gets cactus and bare rock, snow gets pale pines and boulders.
  for (let i = 0; i < 430; i += 1) {
    let placed = false;
    for (let attempt = 0; attempt < 22 && !placed; attempt += 1) {
      const x = minX + 30 + ctx.rng() * (maxX - minX - 60);
      const y = minY + 30 + ctx.rng() * (maxY - minY - 60);
      if (distanceSquared(x, y, centerX, centerY) < 360 * 360) continue;
      const biome = biomeAtPoint(x, y, biomes);
      const r = ctx.rng();
      let kind: Obstacle['kind'];
      if (biome === 'desert') kind = r < 0.37 ? 'rock' : r < 0.68 ? 'cactus' : 'bush';
      else if (biome === 'snow') kind = r < 0.52 ? 'tree' : r < 0.91 ? 'rock' : 'bush';
      else if (biome === 'forest') kind = r < 0.70 ? 'tree' : r < 0.84 ? 'rock' : 'bush';
      else if (biome === 'wetlands') kind = r < 0.48 ? 'tree' : r < 0.75 ? 'bush' : 'rock';
      else kind = r < 0.45 ? 'tree' : r < 0.70 ? 'rock' : 'bush';
      const radius = kind === 'tree' ? 20 + ctx.rng() * 6 : kind === 'cactus' ? 15 : kind === 'rock' ? 12 + ctx.rng() * 5 : 13;
      if (obstacles.some((obstacle) => {
        if (obstacle.kind === 'bush') return distanceSquared(x, y, obstacle.x, obstacle.y) < (radius + (obstacle.r ?? 13) + 12) ** 2;
        if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') return distanceSquared(x, y, obstacle.x, obstacle.y) < (radius + (obstacle.r ?? 14) + 14) ** 2;
        const rect = { x: obstacle.x - 22, y: obstacle.y - 22, w: (obstacle.w ?? 60) + 44, h: (obstacle.h ?? 60) + 44 };
        return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
      })) continue;
      pushObstacle(obstacles, { id: `${kind}_${obstacleId++}`, kind, x, y, r: radius, biome });
      placed = true;
    }
  }

  const addChest = (x: number, y: number) => {
    chests.push({ id: `chest_${chestId++}`, x, y });
  };
  // Outdoor chests use open ground; the map also puts extra loot chests in every building.
  for (let i = 0; i < 110; i += 1) {
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const x = minX + ctx.rng() * (maxX - minX);
      const y = minY + ctx.rng() * (maxY - minY);
      if (distanceSquared(x, y, centerX, centerY) < 100 * 100) continue;
      if (obstacles.some((obstacle) => {
        if (obstacle.kind === 'building') {
          const outer = { x: obstacle.x - 10, y: obstacle.y - 10, w: (obstacle.w ?? 100) + 20, h: (obstacle.h ?? 80) + 20 };
          return x >= outer.x && x <= outer.x + outer.w && y >= outer.y && y <= outer.y + outer.h;
        }
        if (obstacle.kind === 'bush') return false;
        if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') return distanceSquared(x, y, obstacle.x, obstacle.y) < ((obstacle.r ?? 14) + 25) ** 2;
        return circleTouchesRect(x, y, 18, { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 });
      })) continue;
      if (chests.some((chest) => distanceSquared(x, y, chest.x, chest.y) < 95 * 95)) continue;
      addChest(x, y);
      break;
    }
  }

  for (const building of obstacles.filter((obstacle) => obstacle.kind === 'building')) {
    const w = building.w ?? 120;
    const h = building.h ?? 90;
    const candidates = [
      { x: building.x + w * 0.18, y: building.y + h * 0.23 },
      { x: building.x + w * 0.82, y: building.y + h * 0.23 },
      { x: building.x + w * 0.18, y: building.y + h * 0.73 },
      { x: building.x + w * 0.82, y: building.y + h * 0.73 },
      { x: building.x + w * 0.50, y: building.y + h * 0.44 },
      { x: building.x + w * 0.50, y: building.y + h * 0.18 },
    ];
    const count = building.buildingSize === 'giant' ? 6 : building.buildingSize === 'large' ? 4 : building.buildingSize === 'medium' ? 2 : 1;
    let placed = 0;
    for (const candidate of candidates) {
      if (placed >= count) break;
      if (buildingWallRects(building).some((wall) => circleTouchesRect(candidate.x, candidate.y, 13, wall))) continue;
      if (chests.some((chest) => distanceSquared(candidate.x, candidate.y, chest.x, chest.y) < 38 * 38)) continue;
      addChest(candidate.x, candidate.y);
      placed += 1;
    }
  }

  return { obstacles, chests, biomes, roads };
}

function chooseColorIndex(state: FortmoddState, id: string): number {
  const used = Object.keys(state.players).filter((playerId) => playerId !== id).map((playerId) => state.players[playerId].colorIndex);
  for (let index = 0; index < PLAYER_COLOR_COUNT; index += 1) {
    if (!used.includes(index)) return index;
  }
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % PLAYER_COLOR_COUNT;
}

function humanPlayerCount(state: FortmoddState): number {
  return Object.keys(state.players).filter((id) => !state.players[id].isBot).length;
}

function desiredBotCount(humans: number): number {
  // Two named opponents fill solo/duo rooms; remove both once 3+ humans are present.
  return humans > 0 && humans < 3 ? BOT_DEFINITIONS.length : 0;
}

function makePlayer(state: FortmoddState, id: string, name: string, isBot: boolean, ctx: any): Player {
  const spawn = findSpawn(state, ctx, id);
  return {
    id,
    name,
    isBot,
    eliminated: false,
    x: spawn.x,
    y: spawn.y,
    aim: 0,
    moveX: 0,
    moveY: 0,
    fire: false,
    build: false,
    buildConfirm: false,
    cursorX: WORLD_W / 2,
    cursorY: WORLD_H / 2,
    pickup: false,
    reloadRequest: false,
    drop: false,
    slot1: false,
    slot2: false,
    slot3: false,
    jump: false,
    prevJump: false,
    inPlane: false,
    parachuting: false,
    parachuteFrames: 0,
    flightOffsetX: 0,
    flightOffsetY: 0,
    speedBoostFrames: 0,
    stormGuardFrames: 0,
    magnetFrames: 0,
    coins: 0,
    prevBuild: false,
    prevBuildConfirm: false,
    prevPickup: false,
    prevReload: false,
    prevDrop: false,
    prevSlot1: false,
    prevSlot2: false,
    prevSlot3: false,
    health: 100,
    shield: 0,
    deadFrames: 0,
    kills: 0,
    deaths: 0,
    damageDealt: 0,
    wins: state.winsById[id] ?? 0,
    colorIndex: chooseColorIndex(state, id),
    wood: 50,
    weapons: [{ type: 'pistol', ammo: 12, reserve: 60 }, null, null],
    activeSlot: 0,
    cooldown: 0,
    reloadFrames: 0,
    reloading: false,
  };
}

function syncBots(state: FortmoddState, ctx: any): void {
  const desired = desiredBotCount(humanPlayerCount(state));
  const desiredIds: string[] = BOT_DEFINITIONS.slice(0, desired).map((bot) => bot.id);
  const removedBotIds: string[] = [];

  const currentBotIds = Object.keys(state.players).filter((id) => state.players[id].isBot).sort();
  for (const id of currentBotIds) {
    if (!desiredIds.includes(id)) {
      delete state.players[id];
      removedBotIds.push(id);
    }
  }
  if (removedBotIds.length) {
    state.bullets = state.bullets.filter((bullet) => !removedBotIds.includes(bullet.owner));
  }

  for (let index = 0; index < desired; index += 1) {
    const bot = BOT_DEFINITIONS[index];
    if (!state.players[bot.id]) {
      state.players[bot.id] = makePlayer(state, bot.id, bot.name, true, ctx);
    }
  }
}

function updateBotInputs(state: FortmoddState, ctx: any): void {
  const ids = Object.keys(state.players).sort();
  for (let index = 0; index < ids.length; index += 1) {
    const id = ids[index];
    const bot = state.players[id];
    if (!bot.isBot) continue;
    if (bot.eliminated || bot.deadFrames > 0 || state.phase !== 'playing') {
      bot.moveX = 0;
      bot.moveY = 0;
      bot.fire = false;
      bot.pickup = false;
      bot.build = false;
      bot.reloadRequest = false;
      bot.drop = false;
      bot.jump = false;
      continue;
    }

    if (bot.inPlane) {
      bot.moveX = 0;
      bot.moveY = 0;
      bot.fire = false;
      bot.pickup = false;
      bot.build = false;
      bot.reloadRequest = false;
      bot.drop = false;
      const botIndex = Math.max(0, BOT_DEFINITIONS.findIndex((entry) => entry.id === bot.id));
      bot.jump = !state.plane.active || state.plane.frame >= 32 + botIndex * 36;
      continue;
    }
    bot.jump = false;
    bot.drop = false;

    // Bots free an exhausted active slot when their inventory is full, then can collect a replacement.
    if (bot.weapons.every((item) => item !== null)) {
      const held = activeWeapon(bot);
      if (held && held.ammo <= 0 && held.reserve <= 0) dropActiveWeapon(state, bot, ctx.frame + 100);
    }

    let targetPlayer: Player | null = null;
    let targetDistance = Number.POSITIVE_INFINITY;
    for (const otherId of ids) {
      if (otherId === id) continue;
      const other = state.players[otherId];
      // Bots are opponents too: Starta and Bothan can target each other instead of teaming.
      if (other.eliminated || other.deadFrames > 0) continue;
      const d = distanceSquared(bot.x, bot.y, other.x, other.y);
      if (d < targetDistance) {
        targetDistance = d;
        targetPlayer = other;
      }
    }

    const weapon = activeWeapon(bot);
    const hasBetterWeapon = bot.weapons.some((item) => item && item.type !== 'pistol');
    const shouldFight = !!targetPlayer && (
      targetDistance < 520 * 520 ||
      hasBetterWeapon ||
      state.chests.length === 0
    );

    bot.pickup = false;
    bot.build = false;
    bot.reloadRequest = false;
    if (shouldFight && targetPlayer) {
      const dx = targetPlayer.x - bot.x;
      const dy = targetPlayer.y - bot.y;
      const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      bot.aim = Math.atan2(dy, dx);
      bot.fire = distance < 560;

      if (distance > 220) {
        bot.moveX = dx / distance;
        bot.moveY = dy / distance;
      } else if (distance < 115) {
        const strafe = ((ctx.frame + index * 13) % 80) < 40 ? 1 : -1;
        bot.moveX = (-dx / distance) + (-dy / distance) * strafe * 0.65;
        bot.moveY = (-dy / distance) + (dx / distance) * strafe * 0.65;
      } else {
        const strafe = ((ctx.frame + index * 13) % 90) < 45 ? 1 : -1;
        bot.moveX = (-dy / distance) * strafe;
        bot.moveY = (dx / distance) * strafe;
      }
      const moveLength = Math.sqrt(bot.moveX * bot.moveX + bot.moveY * bot.moveY);
      if (moveLength > 1) {
        bot.moveX /= moveLength;
        bot.moveY /= moveLength;
      }
      continue;
    }

    bot.fire = false;
    let targetX = WORLD_W / 2;
    let targetY = WORLD_H / 2;
    let targetKind: 'chest' | 'loot' | 'center' = 'center';
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const chest of state.chests) {
      const d = distanceSquared(bot.x, bot.y, chest.x, chest.y);
      if (d < nearestDistance && hasLineOfSightToChest(state, bot, chest)) {
        nearestDistance = d;
        targetX = chest.x;
        targetY = chest.y;
        targetKind = 'chest';
      }
    }
    for (const item of state.loot) {
      if (!canCollectLoot(bot, item, ctx.frame)) continue;
      const d = distanceSquared(bot.x, bot.y, item.x, item.y);
      if (d < nearestDistance) {
        nearestDistance = d;
        targetX = item.x;
        targetY = item.y;
        targetKind = 'loot';
      }
    }

    const dx = targetX - bot.x;
    const dy = targetY - bot.y;
    const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    bot.aim = Math.atan2(dy, dx);
    const interactDistance = targetKind === 'chest' ? 62 : targetKind === 'loot' ? 62 : 0;
    if (targetKind !== 'center' && distance <= interactDistance) {
      // Alternate true/false so each interaction is a fresh tap, including repeated chest/loot actions.
      bot.pickup = (ctx.frame + index) % 2 === 0;
      bot.moveX = 0;
      bot.moveY = 0;
    } else {
      bot.moveX = dx / distance;
      bot.moveY = dy / distance;
    }

    if (weapon && weapon.ammo === 0 && weapon.reserve > 0) bot.reloadRequest = (ctx.frame + index) % 30 === 0;
  }
}

function startRound(state: FortmoddState, ctx: any): void {
  state.round += 1;
  state.phase = 'playing';
  state.phaseFrame = ctx.frame;
  state.roundFrame = 0;
  state.winnerId = null;
  const map = createMap(ctx);
  state.obstacles = map.obstacles;
  state.biomes = map.biomes;
  state.roads = map.roads;
  state.chests = map.chests;
  state.walls = [];
  state.loot = [];
  state.bullets = [];
  state.explosions = [];
  state.debris = [];
  state.dynamicEvent = null;
  state.nextDynamicEventFrame = 900 + Math.floor(ctx.rng() * 600);
  state.nextEntityId = 1;
  state.storm = { x: WORLD_W / 2, y: WORLD_H / 2, radius: 3800 };
  state.plane = { active: true, x: LAND_MARGIN + 80, y: LAND_MARGIN + 150, angle: Math.atan2(WORLD_H - LAND_MARGIN - 150 - (LAND_MARGIN + 150), WORLD_W - 2 * (LAND_MARGIN + 80)), frame: 0 };

  const ids = Object.keys(state.players).sort();
  for (const id of ids) state.players[id].deadFrames = 1;
  for (let index = 0; index < ids.length; index += 1) {
    const player = state.players[ids[index]];
    player.colorIndex = (index + (state.round - 1) * 11) % PLAYER_COLOR_COUNT;
    const spawn = findSpawn(state, ctx, player.id, ids);
    player.x = spawn.x;
    player.y = spawn.y;
    player.aim = 0;
    player.moveX = 0; player.moveY = 0;
    player.fire = false; player.build = false; player.buildConfirm = false; player.pickup = false; player.reloadRequest = false; player.drop = false;
    player.slot1 = false; player.slot2 = false; player.slot3 = false; player.jump = false; player.prevJump = false;
    player.prevBuild = false; player.prevBuildConfirm = false; player.prevPickup = false; player.prevReload = false; player.prevDrop = false;
    player.prevSlot1 = false; player.prevSlot2 = false; player.prevSlot3 = false;
    player.health = 100; player.shield = 0; player.deadFrames = 0; player.eliminated = false;
    // Per-round combat statistics reset; cumulative wins are intentionally retained.
    player.wins = Math.max(player.wins ?? 0, state.winsById[player.id] ?? 0);
    state.winsById[player.id] = player.wins;
    player.kills = 0;
    player.deaths = 0;
    player.damageDealt = 0;
    player.wood = 50;
    player.coins = 0;
    player.weapons = [{ type: 'pistol', ammo: 12, reserve: 60 }, null, null];
    player.activeSlot = 0; player.cooldown = 0; player.reloadFrames = 0; player.reloading = false;
    player.inPlane = true; player.parachuting = false; player.parachuteFrames = 0;
    player.flightOffsetX = ((index % 5) - 2) * 17;
    player.flightOffsetY = ((Math.floor(index / 5) % 3) - 1) * 15;
    player.x = state.plane.x + player.flightOffsetX;
    player.y = state.plane.y + player.flightOffsetY;
    player.speedBoostFrames = 0; player.stormGuardFrames = 0; player.magnetFrames = 0;
  }
}

function activeWeapon(player: Player): WeaponStack | null {
  return player.weapons[player.activeSlot] ?? null;
}

function spawnLoot(state: FortmoddState, x: number, y: number, type: Loot['type'], amount = 1): void {
  state.loot.push({ id: makeId(state, 'loot'), x, y, type, amount });
}

function findDynamicEventPoint(state: FortmoddState, ctx: any): { x: number; y: number } {
  for (let attempt = 0; attempt < 140; attempt += 1) {
    const x = LAND_MARGIN + 100 + ctx.rng() * (WORLD_W - 2 * (LAND_MARGIN + 100));
    const y = LAND_MARGIN + 100 + ctx.rng() * (WORLD_H - 2 * (LAND_MARGIN + 100));
    if (state.obstacles.some((obstacle) => obstacleBlocksPoint(obstacle, x, y, 54))) continue;
    if (state.walls.some((wall) => circleTouchesRect(x, y, 54, wall))) continue;
    if (state.chests.some((chest) => distanceSquared(x, y, chest.x, chest.y) < 145 * 145)) continue;
    return { x, y };
  }
  return { x: WORLD_W / 2, y: WORLD_H / 2 };
}

function findEventPointInBiome(state: FortmoddState, ctx: any, kind: 'desert' | 'snow'): { x: number; y: number } {
  const regions = state.biomes.filter((biome) => biome.kind === kind);
  for (let attempt = 0; attempt < 70 && regions.length > 0; attempt += 1) {
    const region = regions[Math.floor(ctx.rng() * regions.length)];
    const angle = ctx.rng() * TWO_PI;
    const radial = Math.sqrt(ctx.rng());
    const localX = Math.cos(angle) * region.rx * radial * 0.78;
    const localY = Math.sin(angle) * region.ry * radial * 0.78;
    const cos = Math.cos(region.rotation);
    const sin = Math.sin(region.rotation);
    const x = clamp(region.x + localX * cos - localY * sin, LAND_MARGIN + 100, WORLD_W - LAND_MARGIN - 100);
    const y = clamp(region.y + localX * sin + localY * cos, LAND_MARGIN + 100, WORLD_H - LAND_MARGIN - 100);
    if (state.obstacles.some((obstacle) => obstacleBlocksPoint(obstacle, x, y, 54))) continue;
    if (state.walls.some((wall) => circleTouchesRect(x, y, 54, wall))) continue;
    if (state.chests.some((chest) => distanceSquared(x, y, chest.x, chest.y) < 145 * 145)) continue;
    return { x, y };
  }
  return findDynamicEventPoint(state, ctx);
}

function randomEventLootType(ctx: any): Loot['type'] {
  const choices: Loot['type'][] = [
    'rifle', 'carbine', 'shotgun', 'smg', 'sniper', 'dmr', 'burst', 'heavy_pistol',
    'minigun', 'launcher', 'energy_blaster', 'shield', 'big_shield', 'medkit',
    'health_pack', 'wood', 'ammo_box', 'speed_boost', 'storm_guard', 'coin', 'magnet',
  ];
  return choices[Math.floor(ctx.rng() * choices.length)];
}

function spawnEventLoot(state: FortmoddState, ctx: any, centerX: number, centerY: number, count: number, radius: number): void {
  for (let index = 0; index < count; index += 1) {
    let x = centerX;
    let y = centerY;
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const angle = ctx.rng() * TWO_PI;
      const distance = Math.sqrt(ctx.rng()) * radius;
      const candidateX = clamp(centerX + Math.cos(angle) * distance, LAND_MARGIN + 24, WORLD_W - LAND_MARGIN - 24);
      const candidateY = clamp(centerY + Math.sin(angle) * distance, LAND_MARGIN + 24, WORLD_H - LAND_MARGIN - 24);
      if (!state.obstacles.some((obstacle) => obstacleBlocksPoint(obstacle, candidateX, candidateY, 12))) {
        x = candidateX;
        y = candidateY;
        break;
      }
    }
    const type = randomEventLootType(ctx);
    const amount = type === 'shield' ? 35 : type === 'medkit' ? 45 : type === 'wood' ? 45 : type === 'coin' ? 4 + Math.floor(ctx.rng() * 10) : type === 'ammo_box' ? 60 : type === 'health_pack' ? 60 : type === 'big_shield' ? 50 : type === 'storm_guard' ? 1 : 1;
    const weaponAmmo = isWeaponType(type) ? startingWeaponAmmo(type) : undefined;
    state.loot.push({ id: makeId(state, 'event_loot'), x, y, type, amount, ...(weaponAmmo ?? {}) });
  }
}

function startDynamicEvent(state: FortmoddState, ctx: any): void {
  let point = findDynamicEventPoint(state, ctx);
  const roll = ctx.rng();
  let kind: DynamicEventKind;
  let radius = 210;
  let duration = 600;
  let phase: DynamicEvent['phase'] = 'active';
  let landFrame = state.roundFrame;
  let endX: number | undefined;
  let endY: number | undefined;
  let lastLootFrame: number | undefined;
  if (roll < 0.34) {
    kind = 'supply_drop';
    radius = 120;
    duration = 1000;
    phase = 'incoming';
    landFrame = state.roundFrame + 200; // 10-second approach with a visible parachute marker.
  } else if (roll < 0.60) {
    kind = 'loot_surge';
    radius = 220;
    duration = 700;
    spawnEventLoot(state, ctx, point.x, point.y, 9, radius);
  } else if (roll < 0.80) {
    kind = 'loot_convoy';
    radius = 110;
    duration = 1200; // 60 seconds from one side of the island to the other.
    phase = 'active';
    const reverse = ctx.rng() < 0.5;
    const routeY = LAND_MARGIN + 140 + ctx.rng() * (WORLD_H - 2 * (LAND_MARGIN + 140));
    const routeEndY = clamp(routeY + (ctx.rng() - 0.5) * 1000, LAND_MARGIN + 140, WORLD_H - LAND_MARGIN - 140);
    point = { x: reverse ? WORLD_W - LAND_MARGIN - 90 : LAND_MARGIN + 90, y: routeY };
    endX = reverse ? LAND_MARGIN + 90 : WORLD_W - LAND_MARGIN - 90;
    endY = routeEndY;
    lastLootFrame = state.roundFrame - 110;
  } else {
    const desiredBiome = ctx.rng() < 0.5 ? 'desert' : 'snow';
    point = findEventPointInBiome(state, ctx, desiredBiome);
    kind = desiredBiome === 'snow' ? 'snowfall' : 'sandstorm';
    radius = 760;
    duration = 760;
  }
  state.dynamicEvent = {
    id: makeId(state, 'event'), kind, x: point.x, y: point.y, radius,
    startFrame: state.roundFrame, landFrame, endFrame: (kind === 'supply_drop' ? landFrame : state.roundFrame) + duration,
    phase, ...(endX === undefined ? {} : { endX }), ...(endY === undefined ? {} : { endY }), ...(lastLootFrame === undefined ? {} : { lastLootFrame }),
  };
}

function updateDynamicEvent(state: FortmoddState, ctx: any): void {
  if (state.dynamicEvent) {
    const event = state.dynamicEvent;
    if (event.kind === 'loot_convoy') {
      const progress = clamp((state.roundFrame - event.startFrame) / Math.max(1, event.endFrame - event.startFrame), 0, 1);
      const convoyX = event.x + ((event.endX ?? event.x) - event.x) * progress;
      const convoyY = event.y + ((event.endY ?? event.y) - event.y) * progress;
      if (state.roundFrame - (event.lastLootFrame ?? event.startFrame) >= 150) {
        spawnEventLoot(state, ctx, convoyX, convoyY, 2, 66);
        event.lastLootFrame = state.roundFrame;
      }
    }
    if (event.kind === 'supply_drop' && event.phase === 'incoming' && state.roundFrame >= event.landFrame) {
      event.phase = 'active';
      event.endFrame = state.roundFrame + 800;
      event.chestId = makeId(state, 'supply_chest');
      state.chests.push({ id: event.chestId, x: event.x, y: event.y, kind: 'supply' });
    }
    if (state.roundFrame >= event.endFrame) {
      state.dynamicEvent = null;
      state.nextDynamicEventFrame = state.roundFrame + 1000 + Math.floor(ctx.rng() * 800);
    }
    return;
  }
  if (state.roundFrame >= state.nextDynamicEventFrame) startDynamicEvent(state, ctx);
}

function isWeaponType(type: Loot['type']): type is WeaponType {
  return WEAPON_TYPES.includes(type as WeaponType);
}

function startingWeaponAmmo(type: WeaponType): { ammo: number; reserve: number } {
  const magazine = WEAPONS[type].magazine;
  const ammo = type === 'sniper' || type === 'dmr' ? 1 : type === 'shotgun' ? 4 : type === 'grenade' ? 2 : Math.ceil(magazine * 0.75);
  return { ammo, reserve: magazine * (type === 'sniper' || type === 'dmr' ? 4 : type === 'grenade' || type === 'launcher' ? 3 : 2) };
}

function equipLoot(player: Player, loot: Loot): boolean {
  if (isWeaponType(loot.type)) {
    // Weapons only enter an actually empty slot. Never replace a full inventory silently.
    const slot = player.weapons.findIndex((weapon) => weapon === null);
    if (slot < 0) return false;
    const defaults = startingWeaponAmmo(loot.type);
    player.weapons[slot] = {
      type: loot.type,
      ammo: Math.max(0, loot.ammo ?? defaults.ammo),
      reserve: Math.max(0, loot.reserve ?? defaults.reserve),
    };
    player.activeSlot = slot;
    player.reloading = false;
    player.reloadFrames = 0;
    player.cooldown = 0;
    return true;
  }

  if (loot.type === 'shield' || loot.type === 'big_shield') {
    if (player.shield >= 100) return false;
    player.shield = Math.min(100, player.shield + (loot.type === 'big_shield' ? 50 : loot.amount));
    return true;
  }
  if (loot.type === 'medkit' || loot.type === 'health_pack') {
    if (player.health >= 100) return false;
    player.health = Math.min(100, player.health + (loot.type === 'health_pack' ? 60 : loot.amount));
    return true;
  }
  if (loot.type === 'wood') {
    if (player.wood >= 500) return false;
    player.wood = Math.min(500, player.wood + loot.amount);
    return true;
  }
  if (loot.type === 'ammo') {
    const weapon = activeWeapon(player);
    if (!weapon) return false;
    weapon.reserve += loot.amount;
    return true;
  }
  if (loot.type === 'ammo_box') {
    const weapons = player.weapons.filter((weapon): weapon is WeaponStack => weapon !== null);
    if (weapons.length === 0 || weapons.every((weapon) => weapon.reserve >= 300)) return false;
    for (const weapon of weapons) weapon.reserve = Math.min(300, weapon.reserve + 45);
    return true;
  }
  if (loot.type === 'speed_boost') {
    player.speedBoostFrames = Math.max(player.speedBoostFrames, 20 * 15);
    return true;
  }
  if (loot.type === 'storm_guard') {
    player.stormGuardFrames = Math.max(player.stormGuardFrames, 20 * 45);
    return true;
  }
  if (loot.type === 'magnet') {
    player.magnetFrames = Math.max(player.magnetFrames, 20 * 15);
    return true;
  }
  if (loot.type === 'coin') {
    player.coins = Math.min(9999, player.coins + loot.amount);
    return true;
  }
  return false;
}

function canCollectLoot(player: Player, loot: Loot, frame: number): boolean {
  if (loot.ignoredBotId === player.id && (loot.ignoredUntilFrame ?? 0) > frame) return false;
  if (isWeaponType(loot.type)) return player.weapons.some((weapon) => weapon === null);
  if (loot.type === 'shield' || loot.type === 'big_shield') return player.shield < 100;
  if (loot.type === 'medkit' || loot.type === 'health_pack') return player.health < 100;
  if (loot.type === 'wood') return player.wood < 500;
  if (loot.type === 'ammo') return activeWeapon(player) !== null;
  if (loot.type === 'ammo_box') return player.weapons.some((weapon) => weapon !== null && weapon.reserve < 300);
  return loot.type === 'speed_boost' || loot.type === 'storm_guard' || loot.type === 'coin' || loot.type === 'magnet';
}

function spawnWeaponLoot(state: FortmoddState, x: number, y: number, weapon: WeaponStack, ignoredBotId?: string, ignoredUntilFrame?: number): void {
  state.loot.push({
    id: makeId(state, 'loot'),
    x, y,
    type: weapon.type,
    amount: 1,
    ammo: weapon.ammo,
    reserve: weapon.reserve,
    ignoredBotId,
    ignoredUntilFrame,
  });
}

function dropActiveWeapon(state: FortmoddState, player: Player, ignoreBotUntilFrame?: number): boolean {
  const slot = Math.max(0, Math.min(player.weapons.length - 1, player.activeSlot));
  const weapon = player.weapons[slot];
  if (!weapon) return false;
  const x = clamp(player.x + Math.cos(player.aim) * 28, 20, WORLD_W - 20);
  const y = clamp(player.y + Math.sin(player.aim) * 28, 20, WORLD_H - 20);
  spawnWeaponLoot(state, x, y, weapon, ignoreBotUntilFrame === undefined ? undefined : player.id, ignoreBotUntilFrame);
  player.weapons[slot] = null;
  player.reloading = false;
  player.reloadFrames = 0;
  player.cooldown = 0;
  const nextSlot = player.weapons.findIndex((item) => item !== null);
  if (nextSlot >= 0) player.activeSlot = nextSlot;
  return true;
}

function dropAllWeapons(state: FortmoddState, player: Player): void {
  const weaponCount = player.weapons.filter((item): item is WeaponStack => item !== null).length;
  if (weaponCount === 0) return;
  let droppedIndex = 0;
  for (let slot = 0; slot < player.weapons.length; slot += 1) {
    const weapon = player.weapons[slot];
    if (!weapon) continue;
    const angle = player.aim + ((droppedIndex / weaponCount) * TWO_PI);
    spawnWeaponLoot(
      state,
      clamp(player.x + Math.cos(angle) * (26 + droppedIndex * 4), 20, WORLD_W - 20),
      clamp(player.y + Math.sin(angle) * (26 + droppedIndex * 4), 20, WORLD_H - 20),
      weapon,
    );
    player.weapons[slot] = null;
    droppedIndex += 1;
  }
  player.reloading = false;
  player.reloadFrames = 0;
  player.cooldown = 0;
}

function tryPickup(state: FortmoddState, player: Player, ctx: any): void {
  // Pick the closest usable target, so a nearby floor item is not blocked by a more distant chest.
  let nearestChestIndex = -1;
  // The magnet utility temporarily extends pickup reach, without requiring pixel-perfect positioning.
  const pickupReach = player.magnetFrames > 0 ? 180 : 112;
  let nearestChestDist = pickupReach * pickupReach;
  for (let i = 0; i < state.chests.length; i += 1) {
    const chest = state.chests[i];
    const d = distanceSquared(player.x, player.y, chest.x, chest.y);
    if (d < nearestChestDist && hasLineOfSightToChest(state, player, chest)) {
      nearestChestDist = d;
      nearestChestIndex = i;
    }
  }

  let nearestLootIndex = -1;
  let nearestLootDist = pickupReach * pickupReach;
  for (let i = 0; i < state.loot.length; i += 1) {
    const loot = state.loot[i];
    const d = distanceSquared(player.x, player.y, loot.x, loot.y);
    if (d < nearestLootDist) {
      nearestLootDist = d;
      nearestLootIndex = i;
    }
  }

  if (nearestChestIndex >= 0 && nearestChestDist <= nearestLootDist) {
    const chest = state.chests.splice(nearestChestIndex, 1)[0];
    if (chest.kind === 'supply') {
      // Supply drops are rare dynamic events and spill several rewards onto the ground.
      spawnEventLoot(state, ctx, chest.x, chest.y, 5, 76);
      if (state.dynamicEvent?.kind === 'supply_drop' && state.dynamicEvent.chestId === chest.id) {
        state.dynamicEvent.endFrame = Math.min(state.dynamicEvent.endFrame, state.roundFrame + 60);
      }
    } else {
      const type = randomEventLootType(ctx);
      const amount = type === 'shield' ? 25 : type === 'medkit' ? 35 : type === 'wood' ? 35 : type === 'coin' ? 3 + Math.floor(ctx.rng() * 8) : type === 'ammo_box' ? 45 : type === 'health_pack' ? 60 : type === 'big_shield' ? 50 : 1;
      const weaponAmmo = isWeaponType(type) ? startingWeaponAmmo(type) : undefined;
      const item: Loot = {
        id: makeId(state, 'loot'),
        x: chest.x + (ctx.rng() - 0.5) * 16,
        y: chest.y + (ctx.rng() - 0.5) * 16,
        type,
        amount,
        ...(weaponAmmo ?? {}),
      };
      // Every chest reward appears on the floor. Players and bots need a separate interaction to collect it.
      state.loot.push(item);
    }
    return;
  }

  if (nearestLootIndex >= 0) {
    const loot = state.loot[nearestLootIndex];
    if (equipLoot(player, loot)) state.loot.splice(nearestLootIndex, 1);
  }
}

function tileRectAtCursor(player: Player): Rect {
  const x = Math.floor(clamp(player.cursorX, 0, WORLD_W - 1) / BUILD_SIZE) * BUILD_SIZE;
  const y = Math.floor(clamp(player.cursorY, 0, WORLD_H - 1) / BUILD_SIZE) * BUILD_SIZE;
  return { x, y, w: BUILD_SIZE, h: BUILD_SIZE };
}

function wallIndexAtTile(state: FortmoddState, rect: Rect): number {
  return state.walls.findIndex((wall) => wall.x === rect.x && wall.y === rect.y && wall.w === rect.w && wall.h === rect.h);
}

function canPlaceWallAt(state: FortmoddState, player: Player, wallRect: Rect): boolean {
  const centerX = wallRect.x + wallRect.w / 2;
  const centerY = wallRect.y + wallRect.h / 2;
  if (distanceSquared(player.x, player.y, centerX, centerY) > MAX_BUILD_DISTANCE * MAX_BUILD_DISTANCE) return false;
  if (player.wood < WALL_WOOD_COST || state.walls.length >= 220) return false;
  if (wallRect.x < LAND_MARGIN + 8 || wallRect.y < LAND_MARGIN + 8 || wallRect.x + wallRect.w > WORLD_W - LAND_MARGIN - 8 || wallRect.y + wallRect.h > WORLD_H - LAND_MARGIN - 8) return false;
  if (circleTouchesRect(player.x, player.y, PLAYER_R + 3, wallRect)) return false;

  for (const obstacle of state.obstacles) {
    if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
      const radius = obstacle.r ?? 12;
      if (circleTouchesRect(obstacle.x, obstacle.y, radius, wallRect)) return false;
    } else {
      const rect = { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 };
      if (overlapsRect(wallRect, rect)) return false;
    }
  }
  if (state.walls.some((wall) => overlapsRect(wallRect, wall))) return false;
  for (const other of Object.values(state.players)) {
    if (other.eliminated || other.deadFrames > 0 || other.health <= 0) continue;
    if (circleTouchesRect(other.x, other.y, PLAYER_R + 2, wallRect)) return false;
  }
  return true;
}

function placeOrRecoverWallAtCursor(state: FortmoddState, player: Player): void {
  if (player.eliminated || player.deadFrames > 0 || player.inPlane || player.parachuting) return;
  const wallRect = tileRectAtCursor(player);
  const existingIndex = wallIndexAtTile(state, wallRect);
  // Clicking a wooden tile recovers its complete wood cost, even if the wall is damaged.
  if (existingIndex >= 0) {
    state.walls.splice(existingIndex, 1);
    player.wood = Math.min(500, player.wood + WALL_WOOD_COST);
    return;
  }
  if (!canPlaceWallAt(state, player, wallRect)) return;
  state.walls.push({ id: makeId(state, 'wall'), x: wallRect.x, y: wallRect.y, w: BUILD_SIZE, h: BUILD_SIZE, hp: WALL_MAX_HP });
  player.wood -= WALL_WOOD_COST;
}

function beginReload(player: Player): void {
  const weapon = activeWeapon(player);
  if (!weapon || player.reloading || weapon.ammo >= WEAPONS[weapon.type].magazine || weapon.reserve <= 0) return;
  player.reloadFrames = WEAPONS[weapon.type].reload;
  player.reloading = true;
}

function finishReload(player: Player): void {
  const weapon = activeWeapon(player);
  if (!weapon) {
    player.reloadFrames = 0;
    player.reloading = false;
    return;
  }
  const capacity = WEAPONS[weapon.type].magazine - weapon.ammo;
  const loaded = Math.min(capacity, weapon.reserve);
  weapon.ammo += loaded;
  weapon.reserve -= loaded;
  player.reloadFrames = 0;
  player.reloading = false;
}

function damagePlayer(state: FortmoddState, target: Player, amount: number, attackerId?: string): void {
  if (target.eliminated || target.deadFrames > 0) return;
  const effectiveDamage = Math.min(Math.max(0, target.shield) + Math.max(0, target.health), Math.max(0, amount));
  if (attackerId && attackerId !== target.id && effectiveDamage > 0) {
    const attacker = state.players[attackerId];
    if (attacker && !attacker.eliminated) attacker.damageDealt += effectiveDamage;
  }
  const shieldDamage = Math.min(target.shield, amount);
  target.shield -= shieldDamage;
  target.health -= amount - shieldDamage;
  if (target.health > 0) return;

  target.health = 0;
  target.deadFrames = 0;
  target.eliminated = true;
  target.moveX = 0;
  target.moveY = 0;
  target.fire = false;
  target.build = false;
  target.pickup = false;
  target.reloadRequest = false;
  target.drop = false;
  target.inPlane = false;
  target.parachuting = false;
  target.parachuteFrames = 0;
  target.deaths += 1;
  dropAllWeapons(state, target);
  if (attackerId && attackerId !== target.id) {
    const attacker = state.players[attackerId];
    if (attacker && !attacker.eliminated) attacker.kills += 1;
  }
  spawnLoot(state, target.x + 18, target.y, 'wood', 20);
  spawnLoot(state, target.x - 18, target.y, 'ammo', 20);
}

function finishRound(state: FortmoddState, ctx: any): void {
  const survivors = Object.values(state.players).filter((player) => !player.eliminated && player.deadFrames === 0 && player.health > 0);
  state.phase = 'victory';
  state.phaseFrame = ctx.frame;
  state.winnerId = survivors.length === 1 ? survivors[0].id : null;
  if (state.winnerId) {
    const winner = state.players[state.winnerId];
    if (winner) {
      winner.wins += 1;
      state.winsById[winner.id] = winner.wins;
    }
  }
  state.bullets = [];
  state.explosions = [];
  for (const player of Object.values(state.players)) {
    player.moveX = 0;
    player.moveY = 0;
    player.fire = false;
    player.build = false;
    player.buildConfirm = false;
    player.prevBuildConfirm = false;
    player.pickup = false;
    player.reloadRequest = false;
    player.jump = false;
  }
}

function bulletHitsObstacle(bullet: Bullet, obstacle: Obstacle): boolean {
  if (obstacle.kind === 'bush') return false;
  if (obstacle.kind === 'building') {
    return buildingWallRects(obstacle).some((wall) => bullet.x >= wall.x - 2 && bullet.x <= wall.x + wall.w + 2 && bullet.y >= wall.y - 2 && bullet.y <= wall.y + wall.h + 2);
  }
  if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
    const radius = (obstacle.r ?? 12) + 3;
    return distanceSquared(bullet.x, bullet.y, obstacle.x, obstacle.y) < radius * radius;
  }
  return bullet.x >= obstacle.x - 2 && bullet.x <= obstacle.x + (obstacle.w ?? 60) + 2 && bullet.y >= obstacle.y - 2 && bullet.y <= obstacle.y + (obstacle.h ?? 60) + 2;
}

function obstacleDamageBounds(obstacle: Obstacle): Rect {
  if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
    const radius = obstacle.r ?? 14;
    return { x: obstacle.x - radius, y: obstacle.y - radius, w: radius * 2, h: radius * 2 };
  }
  return { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 };
}

function spawnObstacleDebris(state: FortmoddState, obstacle: Obstacle, x: number, y: number): void {
  const count = obstacle.kind === 'building' && obstacle.buildingSize === 'giant' ? 14
    : obstacle.kind === 'building' && obstacle.buildingSize === 'large' ? 11
    : obstacle.kind === 'building' && obstacle.buildingSize === 'medium' ? 9 : 6;
  const color = obstacle.kind === 'tree' ? '#367a43'
    : obstacle.kind === 'rock' ? '#89938e'
    : obstacle.kind === 'cactus' ? '#438651'
    : obstacle.kind === 'crate' ? '#b8844e'
    : obstacle.kind === 'ruins' ? '#958b79' : '#b98d60';
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TWO_PI + ((obstacle.x + obstacle.y) % 29) * 0.01;
    const speed = 1.1 + (i % 4) * 0.42;
    const life = 18 + (i % 5) * 2;
    state.debris.push({
      id: makeId(state, 'debris'), x, y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life, maxLife: life, color,
      size: 3 + (i % 3) * 1.5, angle, spin: (i % 2 === 0 ? 1 : -1) * (0.06 + (i % 3) * 0.02),
    });
  }
}

function applyObstacleDamage(state: FortmoddState, obstacle: Obstacle, amount: number, hitX = obstacle.x, hitY = obstacle.y): void {
  const maxHp = obstacle.maxHp ?? obstacleMaxHp(obstacle);
  if (maxHp <= 0 || amount <= 0) return;
  if (obstacle.hp === undefined) obstacle.hp = maxHp;
  obstacle.maxHp = maxHp;
  obstacle.hp = Math.max(0, obstacle.hp - amount);
  if (obstacle.hp > 0) return;

  const index = state.obstacles.findIndex((candidate) => candidate.id === obstacle.id);
  if (index < 0) return;
  const destroyed = state.obstacles.splice(index, 1)[0];
  const bounds = obstacleDamageBounds(destroyed);
  const debrisX = clamp(hitX, bounds.x, bounds.x + bounds.w);
  const debrisY = clamp(hitY, bounds.y, bounds.y + bounds.h);
  spawnObstacleDebris(state, destroyed, debrisX, debrisY);

  // Destruction rewards encourage gathering materials without making every object a loot pinata.
  if (destroyed.kind === 'building') {
    const wood = destroyed.buildingSize === 'giant' ? 28 : destroyed.buildingSize === 'large' ? 21 : destroyed.buildingSize === 'medium' ? 15 : 9;
    spawnLoot(state, destroyed.x + (destroyed.w ?? 80) / 2, destroyed.y + (destroyed.h ?? 60) / 2, 'wood', wood);
  } else if (destroyed.kind === 'warehouse' || destroyed.kind === 'tower' || destroyed.kind === 'farm' || destroyed.kind === 'house') {
    spawnLoot(state, destroyed.x + (destroyed.w ?? 60) / 2, destroyed.y + (destroyed.h ?? 60) / 2, 'wood', destroyed.kind === 'tower' || destroyed.kind === 'warehouse' ? 18 : 12);
  } else if (destroyed.kind === 'ruins') {
    spawnLoot(state, destroyed.x + (destroyed.w ?? 60) / 2, destroyed.y + (destroyed.h ?? 60) / 2, 'coin', 3);
  } else if (destroyed.kind === 'crate') {
    spawnLoot(state, destroyed.x + (destroyed.w ?? 28) / 2, destroyed.y + (destroyed.h ?? 28) / 2, 'ammo_box', 30);
  } else if (destroyed.kind === 'tree') {
    spawnLoot(state, destroyed.x, destroyed.y, 'wood', 6 + Math.floor((destroyed.r ?? 20) / 5));
  } else if (destroyed.kind === 'cactus') {
    spawnLoot(state, destroyed.x, destroyed.y, 'coin', 1);
  }
}

function updateDebris(state: FortmoddState): void {
  for (const piece of state.debris) {
    piece.x += piece.vx;
    piece.y += piece.vy;
    piece.vx *= 0.92;
    piece.vy *= 0.92;
    piece.angle += piece.spin;
    piece.life -= 1;
  }
  state.debris = state.debris.filter((piece) => piece.life > 0);
}

function explodeAt(state: FortmoddState, owner: string, x: number, y: number, radius: number, damage: number, playerIds?: string[]): void {
  state.explosions.push({ id: makeId(state, 'explosion'), owner, x, y, radius, life: 10, maxLife: 10 });
  const orderedPlayerIds = playerIds ?? Object.keys(state.players).sort();
  for (const id of orderedPlayerIds) {
    const player = state.players[id];
    if (!player || player.eliminated || player.deadFrames > 0 || player.health <= 0) continue;
    const distance = Math.sqrt(distanceSquared(x, y, player.x, player.y));
    if (distance <= radius) damagePlayer(state, player, Math.max(8, Math.round(damage * (1 - distance / radius * 0.52))), owner);
  }
  for (const wall of state.walls) {
    if (distanceSquared(x, y, wall.x + wall.w / 2, wall.y + wall.h / 2) <= radius * radius) wall.hp -= damage;
  }
  state.walls = state.walls.filter((wall) => wall.hp > 0);

  for (const obstacle of [...state.obstacles]) {
    if (obstacleMaxHp(obstacle) <= 0) continue;
    const bounds = obstacleDamageBounds(obstacle);
    const nearestX = clamp(x, bounds.x, bounds.x + bounds.w);
    const nearestY = clamp(y, bounds.y, bounds.y + bounds.h);
    const distanceSquaredToBounds = distanceSquared(x, y, nearestX, nearestY);
    if (distanceSquaredToBounds > radius * radius) continue;
    const distance = Math.sqrt(distanceSquaredToBounds);
    const falloff = Math.max(0.35, 1 - distance / Math.max(1, radius) * 0.65);
    applyObstacleDamage(state, obstacle, Math.max(1, Math.round(damage * falloff)), nearestX, nearestY);
  }
}

function updateBullet(state: FortmoddState, bullet: Bullet, playerIds?: string[]): void {
  bullet.x += bullet.vx;
  bullet.y += bullet.vy;
  bullet.life -= 1;
  if (bullet.life <= 0 || bullet.x < LAND_MARGIN || bullet.y < LAND_MARGIN || bullet.x > WORLD_W - LAND_MARGIN || bullet.y > WORLD_H - LAND_MARGIN) {
    if (bullet.explosionRadius) explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
    return;
  }

  for (let i = 0; i < state.walls.length; i += 1) {
    const wall = state.walls[i];
    if (bullet.x >= wall.x && bullet.x <= wall.x + wall.w && bullet.y >= wall.y && bullet.y <= wall.y + wall.h) {
      wall.hp -= bullet.damage;
      if (bullet.explosionRadius) explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
      bullet.life = 0;
      if (wall.hp <= 0) state.walls.splice(i, 1);
      return;
    }
  }
  for (const obstacle of state.obstacles) {
    if (bulletHitsObstacle(bullet, obstacle)) {
      if (bullet.explosionRadius) {
        explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
      } else {
        applyObstacleDamage(state, obstacle, bullet.damage, bullet.x, bullet.y);
      }
      bullet.life = 0;
      return;
    }
  }
  const orderedPlayerIds = playerIds ?? Object.keys(state.players).sort();
  for (const id of orderedPlayerIds) {
    const target = state.players[id];
    if (id === bullet.owner || target.eliminated || target.deadFrames > 0) continue;
    if (distanceSquared(bullet.x, bullet.y, target.x, target.y) <= (PLAYER_R + 3) * (PLAYER_R + 3)) {
      if (bullet.explosionRadius) explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
      else damagePlayer(state, target, bullet.damage, bullet.owner);
      bullet.life = 0;
      return;
    }
  }
}

function shoot(state: FortmoddState, player: Player, ctx: any): void {
  const weapon = activeWeapon(player);
  if (!weapon || player.cooldown > 0 || player.reloading) return;
  const stats = WEAPONS[weapon.type];
  if (weapon.ammo <= 0) {
    beginReload(player);
    return;
  }
  player.cooldown = stats.cooldown;
  weapon.ammo -= 1;
  for (let pellet = 0; pellet < stats.pellets; pellet += 1) {
    const offset = (ctx.rng() - 0.5) * stats.spread;
    const angle = player.aim + offset;
    const vx = Math.cos(angle) * stats.speed;
    const vy = Math.sin(angle) * stats.speed;
    state.bullets.push({
      id: makeId(state, 'bullet'), owner: player.id,
      x: player.x + Math.cos(angle) * 20,
      y: player.y + Math.sin(angle) * 20,
      vx, vy, damage: stats.damage, life: 46,
      ...((weapon.type === 'launcher' || weapon.type === 'grenade') ? { explosionRadius: weapon.type === 'grenade' ? 112 : 96 } : {}),
    });
  }
}

export default defineSim({
  name: 'fortmodd',
  version: '24',
  // Predict the whole deterministic world so locally fired shots and hits respond immediately.
  predict: 'world',
  tickRate: 20,
  maxPlayers: 32,
  input: {
    move: ['i8', 'i8'],
    aim: 'u16',
    cursor: ['u16', 'u16'],
    buttons: { flags: ['fire', 'build', 'buildConfirm', 'pickup', 'reload', 'drop', 'slot1', 'slot2', 'slot3', 'jump'] },
  },

  init(ctx): FortmoddState {
    const map = createMap(ctx);
    return {
      players: {},
      winsById: {},
      obstacles: map.obstacles,
      biomes: map.biomes,
      roads: map.roads,
      walls: [],
      loot: [],
      chests: map.chests,
      bullets: [],
      explosions: [],
      debris: [],
      dynamicEvent: null,
      nextDynamicEventFrame: 1200,
      storm: { x: WORLD_W / 2, y: WORLD_H / 2, radius: 3800 },
      plane: { active: false, x: LAND_MARGIN + 80, y: LAND_MARGIN + 150, angle: Math.atan2(WORLD_H - LAND_MARGIN - 150 - (LAND_MARGIN + 150), WORLD_W - 2 * (LAND_MARGIN + 80)), frame: 0 },
      nextEntityId: 1,
      frame: 0,
      roundFrame: 0,
      round: 0,
      phase: 'waiting',
      phaseFrame: 0,
      winnerId: null,
    };
  },

  join(state: FortmoddState, id: string, ctx, info) {
    state.players[id] = makePlayer(state, id, (info.name || 'Player').slice(0, 18), false, ctx);
    syncBots(state, ctx);
  },

  leave(state: FortmoddState, id: string, ctx) {
    delete state.players[id];
    syncBots(state, ctx);
    if (humanPlayerCount(state) === 0) {
      state.phase = 'waiting';
      state.phaseFrame = ctx.frame;
      state.roundFrame = 0;
      state.bullets = [];
    }
  },

  onInput(state: FortmoddState, id: string, input) {
    const player = state.players[id];
    if (!player) return;
    player.moveX = input.move[0] / 127;
    player.moveY = input.move[1] / 127;
    player.aim = (input.aim / 65535) * TWO_PI;
    player.cursorX = (input.cursor[0] / 65535) * WORLD_W;
    player.cursorY = (input.cursor[1] / 65535) * WORLD_H;
    player.fire = input.buttons.fire;
    player.build = input.buttons.build;
    player.buildConfirm = input.buttons.buildConfirm;
    player.pickup = input.buttons.pickup;
    player.reloadRequest = input.buttons.reload;
    player.drop = input.buttons.drop;
    player.slot1 = input.buttons.slot1;
    player.slot2 = input.buttons.slot2;
    player.slot3 = input.buttons.slot3;
    player.jump = input.buttons.jump;
  },

  step(state: FortmoddState, ctx) {
    state.frame = ctx.frame;
    syncBots(state, ctx);
    const humans = humanPlayerCount(state);
    const playerIds = Object.keys(state.players).sort();
    const playerCount = playerIds.length;

    if (humans === 0) {
      state.phase = 'waiting';
      state.phaseFrame = ctx.frame;
      state.roundFrame = 0;
      state.bullets = [];
      state.explosions = [];
      state.debris = [];
      return;
    }

    if (state.phase === 'waiting') {
      state.roundFrame = 0;
      if (playerCount >= 3) {
        state.phase = 'countdown';
        state.phaseFrame = ctx.frame;
      }
      return;
    }

    if (state.phase === 'countdown') {
      state.roundFrame = 0;
      if (playerCount < 3) {
        state.phase = 'waiting';
        state.phaseFrame = ctx.frame;
        return;
      }
      if (ctx.frame - state.phaseFrame >= MATCH_COUNTDOWN_FRAMES) {
        startRound(state, ctx);
      }
      return;
    }

    if (state.phase === 'victory') {
      state.roundFrame = Math.max(0, ctx.frame - state.phaseFrame);
      if (ctx.frame - state.phaseFrame >= VICTORY_FRAMES) {
        if (playerCount >= 3) startRound(state, ctx);
        else {
          state.phase = 'waiting';
          state.phaseFrame = ctx.frame;
          state.roundFrame = 0;
        }
      }
      return;
    }

    if (state.phase === 'intermission') {
      // Kept as a compatible state label; normal rounds use the 10-second victory HUD.
      state.roundFrame = 0;
      if (playerCount >= 3) startRound(state, ctx);
      else {
        state.phase = 'waiting';
        state.phaseFrame = ctx.frame;
        state.roundFrame = 0;
      }
      return;
    }

    state.roundFrame = ctx.frame - state.phaseFrame;
    updatePlane(state);
    updateDynamicEvent(state, ctx);
    updateBotInputs(state, ctx);
    const ticksAfterStart = Math.max(0, state.roundFrame - STORM_START_FRAME);
    state.storm.radius = state.roundFrame < ROUND_DURATION_FRAMES
      ? Math.max(170, 3800 - ticksAfterStart * 0.54)
      : Math.max(0, 170 - (state.roundFrame - ROUND_DURATION_FRAMES) * 0.02);

    for (const id of playerIds) {
      const player = state.players[id];
      if (player.eliminated) {
        player.moveX = 0; player.moveY = 0;
        player.fire = false; player.build = false; player.buildConfirm = false; player.pickup = false; player.reloadRequest = false; player.drop = false;
        player.slot1 = false; player.slot2 = false; player.slot3 = false; player.jump = false;
        player.prevBuildConfirm = false;
        continue;
      }
      if (player.deadFrames > 0) {
        player.deadFrames -= 1;
        if (player.deadFrames === 0) {
          const spawn = findSpawn(state, ctx, player.id, playerIds);
          player.x = spawn.x;
          player.y = spawn.y;
          player.health = 100;
          player.shield = 0;
          player.wood = Math.max(player.wood, 30);
          player.weapons = [{ type: 'pistol', ammo: 12, reserve: 60 }, null, null];
          player.activeSlot = 0;
          player.cooldown = 0;
          player.reloadFrames = 0;
          player.reloading = false;
          player.inPlane = false; player.parachuting = false; player.parachuteFrames = 0;
          player.speedBoostFrames = 0; player.stormGuardFrames = 0; player.magnetFrames = 0;
          player.prevJump = player.jump;
          // colorIndex deliberately persists through death/respawn within a round.
        }
        player.prevBuild = player.build;
        player.prevBuildConfirm = player.buildConfirm;
        player.prevPickup = player.pickup;
        player.prevReload = player.reloadRequest;
        player.prevDrop = player.drop;
        player.prevSlot1 = player.slot1;
        player.prevSlot2 = player.slot2;
        player.prevSlot3 = player.slot3;
        player.prevJump = player.jump;
        continue;
      }

      if (player.speedBoostFrames > 0) player.speedBoostFrames -= 1;
      if (player.stormGuardFrames > 0) player.stormGuardFrames -= 1;
      if (player.magnetFrames > 0) player.magnetFrames -= 1;

      const jumpPressed = player.jump && !player.prevJump;
      if (player.inPlane) {
        if (state.plane.active) {
          player.x = clamp(state.plane.x + player.flightOffsetX, LAND_MARGIN + PLAYER_R, WORLD_W - LAND_MARGIN - PLAYER_R);
          player.y = clamp(state.plane.y + player.flightOffsetY, LAND_MARGIN + PLAYER_R, WORLD_H - LAND_MARGIN - PLAYER_R);
        }
        if (jumpPressed || !state.plane.active) {
          beginParachuteDrop(state, player);
        } else {
          player.prevBuild = player.build; player.prevBuildConfirm = player.buildConfirm; player.prevPickup = player.pickup; player.prevReload = player.reloadRequest; player.prevDrop = player.drop;
          player.prevSlot1 = player.slot1; player.prevSlot2 = player.slot2; player.prevSlot3 = player.slot3; player.prevJump = player.jump;
          continue;
        }
      }

      if (player.parachuting) {
        const moveLength = Math.sqrt(player.moveX * player.moveX + player.moveY * player.moveY);
        if (moveLength > 0.01) {
          const dx = (player.moveX / Math.max(1, moveLength)) * 3.8;
          const dy = (player.moveY / Math.max(1, moveLength)) * 3.8;
          player.x = clamp(player.x + dx, PLAYER_R + 8, WORLD_W - PLAYER_R - 8);
          player.y = clamp(player.y + dy, PLAYER_R + 8, WORLD_H - PLAYER_R - 8);
        }
        player.parachuteFrames -= 1;
        if (player.parachuteFrames <= 0) {
          const landing = findLandingSpot(state, ctx, player.x, player.y, player.id, playerIds);
          player.x = landing.x; player.y = landing.y;
          player.parachuting = false;
        }
        player.prevBuild = player.build; player.prevBuildConfirm = player.buildConfirm; player.prevPickup = player.pickup; player.prevReload = player.reloadRequest; player.prevDrop = player.drop;
        player.prevSlot1 = player.slot1; player.prevSlot2 = player.slot2; player.prevSlot3 = player.slot3; player.prevJump = player.jump;
        continue;
      }

      if (player.cooldown > 0) player.cooldown -= 1;
      if (player.reloadFrames > 0) {
        player.reloadFrames -= 1;
        if (player.reloadFrames === 0) finishReload(player);
      }

      // Interactions are processed before movement, so a pressed key works instantly while in range.
      if (player.pickup && !player.prevPickup) tryPickup(state, player, ctx);
      if (player.drop && !player.prevDrop) dropActiveWeapon(state, player);

      const moveLength = Math.sqrt(player.moveX * player.moveX + player.moveY * player.moveY);
      if (moveLength > 0.01) {
        let movementSpeed = player.speedBoostFrames > 0 ? 10.2 : 7.2;
        const weather = state.dynamicEvent;
        if (weather && (weather.kind === 'sandstorm' || weather.kind === 'snowfall') && distanceSquared(player.x, player.y, weather.x, weather.y) <= weather.radius * weather.radius) {
          movementSpeed *= weather.kind === 'sandstorm' ? 0.82 : 0.90;
        }
        const dx = (player.moveX / Math.max(1, moveLength)) * movementSpeed;
        const dy = (player.moveY / Math.max(1, moveLength)) * movementSpeed;
        const nextX = player.x + dx;
        if (!positionBlocked(state, nextX, player.y, PLAYER_R, player.id, playerIds)) player.x = nextX;
        const nextY = player.y + dy;
        if (!positionBlocked(state, player.x, nextY, PLAYER_R, player.id, playerIds)) player.y = nextY;
      }

      // Slot selection is level-triggered and idempotent: the client keeps taps latched
      // for several input samples, so a short press cannot vanish between server ticks.
      if (player.slot1 && player.activeSlot !== 0) {
        player.activeSlot = 0; player.reloading = false; player.reloadFrames = 0; player.cooldown = 0;
      }
      if (player.slot2 && player.activeSlot !== 1) {
        player.activeSlot = 1; player.reloading = false; player.reloadFrames = 0; player.cooldown = 0;
      }
      if (player.slot3 && player.activeSlot !== 2) {
        player.activeSlot = 2; player.reloading = false; player.reloadFrames = 0; player.cooldown = 0;
      }
      if (player.build && player.buildConfirm && !player.prevBuildConfirm) placeOrRecoverWallAtCursor(state, player);
      if (player.reloadRequest && !player.prevReload) beginReload(player);
      if (player.fire) shoot(state, player, ctx);

      const outsideStorm = distanceSquared(player.x, player.y, state.storm.x, state.storm.y) > state.storm.radius * state.storm.radius;
      const overtime = state.roundFrame >= ROUND_DURATION_FRAMES;
      if (player.stormGuardFrames <= 0 && state.roundFrame % 20 === 0 && (outsideStorm || overtime)) {
        damagePlayer(state, player, overtime ? 12 : 4);
      }

      player.prevBuild = player.build;
      player.prevBuildConfirm = player.buildConfirm;
      player.prevPickup = player.pickup;
      player.prevReload = player.reloadRequest;
      player.prevDrop = player.drop;
      player.prevSlot1 = player.slot1;
      player.prevSlot2 = player.slot2;
      player.prevSlot3 = player.slot3;
      player.prevJump = player.jump;
    }

    for (const bullet of state.bullets) updateBullet(state, bullet, playerIds);
    state.bullets = state.bullets.filter((bullet) => bullet.life > 0);
    for (const explosion of state.explosions) explosion.life -= 1;
    state.explosions = state.explosions.filter((explosion) => explosion.life > 0);
    updateDebris(state);
    state.walls = state.walls.filter((wall) => wall.hp > 0);

    const survivors = Object.values(state.players).filter((player) => !player.eliminated && player.deadFrames === 0 && player.health > 0);
    if (survivors.length <= 1) finishRound(state, ctx);
  },
});
