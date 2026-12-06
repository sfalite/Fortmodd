import { defineSim } from '@moddio/sim';
import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { rapier } from '@moddio/sim/rapier';
import * as PF from 'pathfinding';
import * as YUKA from 'yuka';

const WORLD_W = 6000;
const WORLD_H = 4500;
const PLAYER_R = 13;
const PHYSICS_SCALE = 32; // 32 pixels = 1 Rapier world unit.
const PHYS_GROUP_PLAYER = 1 << 0;
const PHYS_GROUP_NPC = 1 << 1;
const PHYS_GROUP_LAND_VEHICLE = 1 << 2;
const PHYS_GROUP_BOAT = 1 << 3;
const PHYS_GROUP_BUILDING = 1 << 4;
const PHYS_GROUP_NATURE = 1 << 5;
const PHYS_GROUP_LOW_OBSTACLE = 1 << 6;
const PHYS_GROUP_LAKE = 1 << 7;
const PHYS_GROUP_LAND_BORDER = 1 << 8;
const PHYS_GROUP_WORLD_BORDER = 1 << 9;
const PHYS_GROUP_PICKUP = 1 << 10;
const PHYS_GROUP_PROJECTILE = 1 << 11;
const PHYS_GROUP_ACTORS = PHYS_GROUP_PLAYER | PHYS_GROUP_NPC | PHYS_GROUP_LAND_VEHICLE | PHYS_GROUP_BOAT;
const PHYS_FILTER_PLAYER = PHYS_GROUP_ACTORS | PHYS_GROUP_BUILDING | PHYS_GROUP_NATURE | PHYS_GROUP_LOW_OBSTACLE | PHYS_GROUP_LAKE | PHYS_GROUP_LAND_BORDER | PHYS_GROUP_WORLD_BORDER | PHYS_GROUP_PICKUP | PHYS_GROUP_PROJECTILE;
const PHYS_FILTER_LAND_VEHICLE = PHYS_FILTER_PLAYER;
const PHYS_FILTER_BOAT = PHYS_GROUP_ACTORS | PHYS_GROUP_BUILDING | PHYS_GROUP_WORLD_BORDER | PHYS_GROUP_PICKUP | PHYS_GROUP_PROJECTILE;
const PHYS_FILTER_LAND_SOLIDS = PHYS_GROUP_PLAYER | PHYS_GROUP_NPC | PHYS_GROUP_LAND_VEHICLE | PHYS_GROUP_LOW_OBSTACLE | PHYS_GROUP_PROJECTILE;
const PHYS_FILTER_BUILDING = PHYS_GROUP_ACTORS | PHYS_GROUP_LOW_OBSTACLE | PHYS_GROUP_PROJECTILE;
const PHYS_FILTER_PICKUP = PHYS_GROUP_ACTORS;
const LAND_MARGIN = 260; // the outer coastline is ocean; players stay safely on land.
const BUILD_SIZE = 48;
const WALL_WOOD_COST = 10;
const WALL_MAX_HP = 150;
const MAX_BUILD_DISTANCE = 120; // short building reach: 71% less than the previous 420 units
const TWO_PI = Math.PI * 2;
const VICTORY_FRAMES = 200; // 10-second winner HUD and countdown before the next round
const STORM_START_FRAME = 600; // 30 seconds into each round
const PARACHUTE_DURATION_FRAMES = 180; // 9 seconds of steerable landing time
const BOT_NAV_TILE_SIZE = 48;
const BOT_NAV_COLUMNS = Math.ceil(WORLD_W / BOT_NAV_TILE_SIZE);
const BOT_NAV_ROWS = Math.ceil(WORLD_H / BOT_NAV_TILE_SIZE);
const BOT_NAV_RADIUS = 18;
const BOT_NAV_REPATH_FRAMES = 36;
const BOT_NAV_REFRESH_MIN_FRAMES = 12;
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
type WeaponStack = { type: WeaponType; ammo: number; reserve: number; rarity?: LootRarity };
type BiomeKind = 'grassland' | 'desert' | 'snow' | 'forest' | 'wetlands';
type BiomeRegion = { id: string; kind: Exclude<BiomeKind, 'grassland'>; x: number; y: number; rx: number; ry: number; rotation: number };
type RoadSegment = { id: string; x1: number; y1: number; x2: number; y2: number; width: number };
type BuildingSize = 'small' | 'medium' | 'large' | 'giant';
type BuildingStyle = 'residential' | 'warehouse' | 'mansion' | 'hangar' | 'bunker';
type Rect = { x: number; y: number; w: number; h: number };
type Obstacle = { id: string; kind: 'building' | 'house' | 'tree' | 'rock' | 'cactus' | 'bush' | 'warehouse' | 'tower' | 'ruins' | 'lake' | 'farm' | 'crate'; x: number; y: number; w?: number; h?: number; r?: number; biome?: BiomeKind; buildingSize?: BuildingSize; buildingStyle?: BuildingStyle; hp?: number; maxHp?: number; partHp?: number[]; partMaxHp?: number[]; destroyedParts?: number[]; physicsBody?: number | null; physicsShapeKey?: string };
type Wall = { id: string; x: number; y: number; w: number; h: number; hp: number; physicsBody?: number | null };
type Debris = { id: string; x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; size: number; angle: number; spin: number; physicsBody?: number | null }
type PhysicsPropKind = 'crate' | 'barrel';
type PhysicsProp = { id: string; kind: PhysicsPropKind; x: number; y: number; angle: number; size: number; hp: number; maxHp: number; physicsBody?: number | null; physicsDynamic?: boolean };
type CityDevice = { id: string; kind: 'lift'; x: number; y: number; w: number; h: number; active: boolean; phase: number; nextFlipFrame: number; nextActionFrame: number; pairId?: string };
type PhysicsDiagnostics = { bodyCount: number; dynamicBodies: number; staticBodies: number; activeActors: number; vehicles: number; npcs: number; physicsProps: number; physicalDebris: number; updatedFrame: number };
type FallenTree = { id: string; x: number; y: number; angle: number; length: number; radius: number; life: number; maxLife: number };
type LootRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
type Loot = { id: string; x: number; y: number; type: WeaponType | 'shield' | 'big_shield' | 'medkit' | 'health_pack' | 'bandage' | 'repair_kit' | 'fuel_can' | 'wood' | 'ammo' | 'ammo_box' | 'speed_boost' | 'storm_guard' | 'coin' | 'magnet'; amount: number; rarity?: LootRarity; ammo?: number; reserve?: number; ignoredBotId?: string; ignoredUntilFrame?: number; physicsBody?: number | null };
type Chest = { id: string; x: number; y: number; kind?: 'normal' | 'supply' | 'elite'; physicsBody?: number | null };
type DynamicEventKind = 'supply_drop' | 'elite_cache' | 'loot_surge' | 'loot_convoy' | 'sandstorm' | 'snowfall' | 'rain' | 'fog' | 'lightning_storm';
type DynamicEvent = { id: string; kind: DynamicEventKind; x: number; y: number; radius: number; startFrame: number; landFrame: number; endFrame: number; phase: 'incoming' | 'active'; chestId?: string; endX?: number; endY?: number; lastLootFrame?: number };
type Bullet = { id: string; owner: string; x: number; y: number; vx: number; vy: number; damage: number; life: number; explosionRadius?: number; critical?: boolean };
type POIKind = 'market' | 'snow_town' | 'forest_village' | 'desert_outpost' | 'harbor' | 'quarry' | 'research_site' | 'airfield';
type PointOfInterest = { id: string; name: string; kind: POIKind; x: number; y: number; radius: number };
type VehicleKind = 'car' | 'truck' | 'bus' | 'boat';
type Vehicle = { id: string; kind: VehicleKind; x: number; y: number; angle: number; hp: number; maxHp: number; fuel: number; maxFuel: number; driverId: string | null; passengers: string[]; physicsBody?: number | null; impactCooldowns?: Record<string, number>; impactSpeedPixelsPerTick?: number };
type NPCKind = 'guard' | 'scout' | 'merchant';
type NPC = { id: string; name: string; kind: NPCKind; x: number; y: number; homeX: number; homeY: number; angle: number; health: number; maxHealth: number; nextMoveFrame: number; moveAngle: number; attackCooldown: number; alertUntil: number; alertTargetId?: string; alertedUntilFrame?: number; physicsBody?: number | null };
type Explosion = { id: string; owner: string; x: number; y: number; radius: number; life: number; maxLife: number };
type WorldPing = { id: string; ownerId: string; x: number; y: number; createdFrame: number; expiresFrame: number };
type CareerProfileData = {
  wins: number; matches: number; totalKills: number; totalDamage: number; bestKills: number;
  bestDamage: number; poiVisits: number; lootFinds: number; vehicleTicks: number; unlockedTitles: string[];
};
type CareerProgressTracker = {
  loaded: boolean; lastKills: number; lastDamage: number; lastWins: number; round: number;
  roundKills: number; roundDamage: number; visitedPois: string[]; lastLootScore: number; lastPhase: string;
  dirty: boolean; nextSaveFrame: number;
};
type Player = {
  id: string; name: string; isBot: boolean; eliminated: boolean; x: number; y: number; aim: number;
  moveX: number; moveY: number; fire: boolean; build: boolean; buildConfirm: boolean; cursorX: number; cursorY: number; pickup: boolean; reloadRequest: boolean; drop: boolean;
  slot1: boolean; slot2: boolean; slot3: boolean; jump: boolean; prevJump: boolean;
  useHeal: boolean; prevUseHeal: boolean; ping: boolean; prevPing: boolean; repair: boolean; prevRepair: boolean; refuel: boolean; prevRefuel: boolean;
  healingFrames: number; healingKind: 'medkit' | 'bandage' | null; bandages: number; medkits: number; repairKits: number; fuelCans: number; lastPingFrame: number;
  inPlane: boolean; parachuting: boolean; parachuteFrames: number; flightOffsetX: number; flightOffsetY: number;
  speedBoostFrames: number; stormGuardFrames: number; magnetFrames: number; coins: number;
  prevBuild: boolean; prevBuildConfirm: boolean; prevPickup: boolean; prevReload: boolean; prevDrop: boolean; prevSlot1: boolean; prevSlot2: boolean; prevSlot3: boolean;
  health: number; shield: number; deadFrames: number; kills: number; deaths: number; damageDealt: number; wins: number; colorIndex: number;
  lastAttackerId: string | null; lastDamageX?: number; lastDamageY?: number; lastDamageCritical?: boolean; lastDamageFrame?: number;
  roundSurvivalFrames: number; roundLootCollected: number; roundDamageTaken: number;
  wood: number; weapons: (WeaponStack | null)[]; activeSlot: number; vehicleId: string | null; physicsBody: number | null;
  cooldown: number; reloadFrames: number; reloading: boolean;
  // Plain serializable navigation memory; Yuka runtime objects are created only for a single steering step.
  aiNavPath?: number[][]; aiNavWaypointIndex?: number; aiNavTargetTileX?: number; aiNavTargetTileY?: number;
  aiNavUpdatedFrame?: number; aiNavGeometryKey?: string; aiNavTargetKey?: string; aiSteerX?: number; aiSteerY?: number;
  careerProfile?: CareerProfileData; careerLoaded?: boolean; disconnected?: boolean;
};

type FortmoddState = {
  players: Record<string, Player>;
  careerTrackers: Record<string, CareerProgressTracker>;
  winsById: Record<string, number>;
  pois: PointOfInterest[];
  vehicles: Vehicle[];
  npcs: NPC[];
  obstacles: Obstacle[];
  biomes: BiomeRegion[];
  roads: RoadSegment[];
  walls: Wall[];
  loot: Loot[];
  chests: Chest[];
  bullets: Bullet[];
  explosions: Explosion[];
  pings: WorldPing[];
  debris: Debris[];
  physicsProps: PhysicsProp[];
  cityDevices: CityDevice[];
  physicsDiagnostics: PhysicsDiagnostics;
  fallenTrees: FallenTree[];
  dynamicEvent: DynamicEvent | null;
  nextDynamicEventFrame: number;
  storm: { x: number; y: number; radius: number };
  plane: { active: boolean; x: number; y: number; angle: number; frame: number };
  nextEntityId: number;
  physicsBoundaryBodies: number[];
  frame: number;
  roundFrame: number;
  round: number;
  phase: 'waiting' | 'countdown' | 'playing' | 'victory' | 'intermission';
  phaseFrame: number;
  winnerId: string | null;
};

const CAREER_TITLE_RULES: Array<[string, (profile: CareerProfileData) => boolean]> = [
  ['Trailblazer', (profile) => profile.poiVisits >= 5],
  ['Scavenger', (profile) => profile.lootFinds >= 25],
  ['Driver', (profile) => profile.vehicleTicks >= 600],
  ['Champion', (profile) => profile.wins >= 3],
  ['Veteran', (profile) => profile.matches >= 10],
];

function normalizeCareerProfile(value: unknown): CareerProfileData {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const read = (key: string): number => {
    const v = source[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(2_000_000_000, Math.max(0, Math.floor(v))) : 0;
  };
  const titles: string[] = [];
  if (Array.isArray(source.unlockedTitles)) {
    for (const title of source.unlockedTitles) {
      if (typeof title === 'string' && CAREER_TITLE_RULES.some(([known]) => known === title) && !titles.includes(title)) titles.push(title);
    }
  }
  titles.sort();
  const profile: CareerProfileData = {
    wins: read('wins'), matches: read('matches'), totalKills: read('totalKills'), totalDamage: read('totalDamage'),
    bestKills: read('bestKills'), bestDamage: read('bestDamage'), poiVisits: read('poiVisits'),
    lootFinds: read('lootFinds'), vehicleTicks: read('vehicleTicks'), unlockedTitles: titles,
  };
  for (const [title, unlocked] of CAREER_TITLE_RULES) {
    if (unlocked(profile) && !profile.unlockedTitles.includes(title)) profile.unlockedTitles.push(title);
  }
  return profile;
}

function careerLootScore(player: Player): number {
  let weaponScore = 0;
  for (const weapon of player.weapons) {
    if (weapon) weaponScore += 25 + Math.max(0, weapon.reserve) * 0.2 + Math.max(0, weapon.ammo) * 0.15;
  }
  return weaponScore + Math.max(0, player.health) + Math.max(0, player.shield) * 1.2
    + Math.max(0, player.wood) * 0.75 + Math.max(0, player.coins) * 2
    + Math.max(0, player.speedBoostFrames) * 0.08 + Math.max(0, player.stormGuardFrames) * 0.08
    + Math.max(0, player.magnetFrames) * 0.08;
}

function createCareerTracker(player: Player, state: FortmoddState, frame: number, loaded: boolean): CareerProgressTracker {
  return {
    loaded, lastKills: Math.max(0, player.kills), lastDamage: Math.max(0, player.damageDealt),
    lastWins: Math.max(0, player.wins), round: state.round, roundKills: Math.max(0, player.kills),
    roundDamage: Math.max(0, player.damageDealt), visitedPois: [], lastLootScore: careerLootScore(player),
    dirty: false, nextSaveFrame: frame + 100, lastPhase: state.phase,
  };
}

function updateCareerProgressAuthoritative(state: FortmoddState, ctx: any): void {
  const ids = Object.keys(state.players).sort();
  for (const id of ids) {
    const player = state.players[id];
    if (!player || player.isBot || !player.careerLoaded || !player.careerProfile) continue;
    let tracker = state.careerTrackers[id];
    if (!tracker) {
      tracker = createCareerTracker(player, state, ctx.frame, true);
      state.careerTrackers[id] = tracker;
    }
    if (!tracker.loaded) {
      tracker = createCareerTracker(player, state, ctx.frame, true);
      state.careerTrackers[id] = tracker;
    }
    const profile = player.careerProfile;
    let changed = false;
    let urgent = false;
    const currentKills = Math.max(0, player.kills);
    const currentDamage = Math.max(0, player.damageDealt);
    const currentWins = Math.max(0, player.wins);

    if (state.phase === 'victory' && tracker.lastPhase !== 'victory' && tracker.round > 0) {
      profile.matches += 1;
      profile.bestKills = Math.max(profile.bestKills, tracker.roundKills);
      profile.bestDamage = Math.max(profile.bestDamage, tracker.roundDamage);
      changed = true;
      urgent = true;
    }
    tracker.lastPhase = state.phase;

    if (state.round > tracker.round) {
      tracker.round = state.round;
      tracker.roundKills = currentKills;
      tracker.roundDamage = currentDamage;
      tracker.visitedPois = [];
      tracker.lastKills = currentKills;
      tracker.lastDamage = currentDamage;
    } else {
      if (currentKills >= tracker.lastKills) {
        const delta = currentKills - tracker.lastKills;
        if (delta > 0) { profile.totalKills += delta; changed = true; }
      }
      if (currentDamage >= tracker.lastDamage) {
        const delta = currentDamage - tracker.lastDamage;
        if (delta > 0) { profile.totalDamage += delta; changed = true; }
      }
      tracker.lastKills = currentKills;
      tracker.lastDamage = currentDamage;
      tracker.roundKills = Math.max(tracker.roundKills, currentKills);
      tracker.roundDamage = Math.max(tracker.roundDamage, currentDamage);
      const oldBestKills = profile.bestKills;
      const oldBestDamage = profile.bestDamage;
      profile.bestKills = Math.max(profile.bestKills, tracker.roundKills);
      profile.bestDamage = Math.max(profile.bestDamage, tracker.roundDamage);
      if (profile.bestKills !== oldBestKills || profile.bestDamage !== oldBestDamage) changed = true;
    }

    if (currentWins > tracker.lastWins) {
      profile.wins += currentWins - tracker.lastWins;
      tracker.lastWins = currentWins;
      changed = true;
      urgent = true;
    } else if (currentWins < tracker.lastWins) {
      tracker.lastWins = currentWins;
    }

    for (const poi of state.pois) {
      if (!tracker.visitedPois.includes(poi.id) && distanceSquared(player.x, player.y, poi.x, poi.y) <= (poi.radius * 0.55) ** 2) {
        tracker.visitedPois.push(poi.id);
        profile.poiVisits += 1;
        changed = true;
      }
    }

    if (player.vehicleId && !player.disconnected) {
      profile.vehicleTicks += 1;
      changed = true;
    }
    const lootScore = careerLootScore(player);
    if (lootScore > tracker.lastLootScore + 0.25) {
      profile.lootFinds += 1;
      changed = true;
    }
    tracker.lastLootScore = lootScore;

    for (const [title, unlocked] of CAREER_TITLE_RULES) {
      if (unlocked(profile) && !profile.unlockedTitles.includes(title)) {
        profile.unlockedTitles.push(title);
        changed = true;
      }
    }
    if (changed) tracker.dirty = true;
    if (tracker.dirty && (urgent || ctx.frame >= tracker.nextSaveFrame)) {
      // Platform save effects are carried out only by the authoritative room copy.
      ctx.out({ save: normalizeCareerProfile(profile), player: id });
      tracker.dirty = false;
      tracker.nextSaveFrame = ctx.frame + 100;
    }
  }
}

function flushCareerSave(state: FortmoddState, id: string, ctx: any): void {
  const player = state.players[id];
  const tracker = state.careerTrackers[id];
  if (player && !player.isBot && player.careerLoaded && player.careerProfile && tracker?.dirty) {
    ctx.out({ save: normalizeCareerProfile(player.careerProfile), player: id });
    tracker.dirty = false;
    tracker.nextSaveFrame = ctx.frame + 100;
  }
}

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
    case 'bush': return 38;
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
  if (obstacle.kind === 'building') {
    const components = buildingWallComponents(obstacle);
    const partCount = components.length ? Math.max(...components.map((part) => part.index)) + 1 : 0;
    obstacle.destroyedParts = [];
    obstacle.partMaxHp = Array.from({ length: partCount }, (_, index) => {
      const component = components.find((part) => part.index === index);
      if (!component) return 0;
      const base = obstacle.maxHp ?? maxHp;
      return Math.max(index < 5 ? 58 : 34, Math.round(base * (index < 5 ? 0.23 : 0.12)));
    });
    obstacle.partHp = [...obstacle.partMaxHp];
  }
  obstacles.push(obstacle);
}

function circleTouchesRect(x: number, y: number, radius: number, rect: { x: number; y: number; w: number; h: number }): boolean {
  const closestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  return distanceSquared(x, y, closestX, closestY) < radius * radius;
}

function buildingWallComponents(building: Obstacle): Array<{ rect: Rect; index: number }> {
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
  const destroyed = new Set(building.destroyedParts ?? []);
  return walls.map((rect, index) => ({ rect, index }))
    .filter(({ rect, index }) => rect.w > 1 && rect.h > 1 && !destroyed.has(index));
}

function buildingWallRects(building: Obstacle): Rect[] {
  return buildingWallComponents(building).map((component) => component.rect);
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

function positionBlocked(
  state: FortmoddState,
  x: number,
  y: number,
  radius: number,
  ignorePlayerId?: string,
  playerIds?: string[],
  ignorePlayerCollisions = false,
): boolean {
  if (x < LAND_MARGIN + radius || y < LAND_MARGIN + radius || x > WORLD_W - LAND_MARGIN - radius || y > WORLD_H - LAND_MARGIN - radius) return true;

  for (const obstacle of state.obstacles) {
    if (obstacleBlocksPoint(obstacle, x, y, radius)) return true;
  }

  for (const wall of state.walls) {
    if (circleTouchesRect(x, y, radius, wall)) return true;
  }

  // Rapier resolves active actor-to-actor collisions during play. This deterministic point test
  // remains for safe spawn, parachute landing, NPC navigation, and vehicle entry/exit checks.
  if (!ignorePlayerCollisions) {
    const orderedPlayerIds = playerIds ?? Object.keys(state.players).sort();
    for (const id of orderedPlayerIds) {
      if (id === ignorePlayerId) continue;
      const other = state.players[id];
      if (other.eliminated || other.deadFrames > 0 || other.inPlane || other.parachuting || other.vehicleId) continue;
      if (distanceSquared(x, y, other.x, other.y) < (radius + PLAYER_R) * (radius + PLAYER_R)) return true;
    }
  }
  return false;
}

type BotNavDirection = { x: number; y: number; waypointX: number; waypointY: number };
type BotNavCacheEntry = { key: string; grid: any };
const botNavGridCache: BotNavCacheEntry[] = [];

const botNavGeometryKeyCache = new WeakMap<object, { frame: number; key: string }>();

function botNavGeometryKey(state: FortmoddState): string {
  // Several bots may request a path in one simulation tick. Hash static geometry only
  // once per state/frame rather than rescanning every wall and obstacle for each bot.
  const frame = state.frame ?? -1;
  const cached = botNavGeometryKeyCache.get(state as object);
  if (cached && cached.frame === frame) return cached.key;
  let hash = 2166136261;
  const add = (value: string | number): void => {
    const text = String(value);
    for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619) >>> 0;
    hash = Math.imul(hash ^ 255, 16777619) >>> 0;
  };
  for (const obstacle of state.obstacles) {
    add(obstacle.id); add(obstacle.kind); add(obstacle.x); add(obstacle.y);
    add(obstacle.w ?? 0); add(obstacle.h ?? 0); add(obstacle.r ?? 0);
    for (const part of obstacle.destroyedParts ?? []) add(part);
    add('|');
  }
  add('#walls#');
  for (const wall of state.walls) { add(wall.id); add(wall.x); add(wall.y); add(wall.w); add(wall.h); add('|'); }
  const key = hash.toString(36);
  botNavGeometryKeyCache.set(state as object, { frame, key });
  return key;
}

function buildBotNavigationGrid(state: FortmoddState, key: string): any {
  const cached = botNavGridCache.find((entry) => entry.key === key);
  if (cached) return cached.grid;

  const grid = new PF.Grid(BOT_NAV_COLUMNS, BOT_NAV_ROWS);
  const markRect = (rect: Rect): void => {
    const minX = clamp(Math.floor((rect.x - BOT_NAV_RADIUS) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_COLUMNS - 1);
    const maxX = clamp(Math.floor((rect.x + rect.w + BOT_NAV_RADIUS) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_COLUMNS - 1);
    const minY = clamp(Math.floor((rect.y - BOT_NAV_RADIUS) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_ROWS - 1);
    const maxY = clamp(Math.floor((rect.y + rect.h + BOT_NAV_RADIUS) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_ROWS - 1);
    for (let gy = minY; gy <= maxY; gy += 1) {
      for (let gx = minX; gx <= maxX; gx += 1) {
        const cx = (gx + 0.5) * BOT_NAV_TILE_SIZE;
        const cy = (gy + 0.5) * BOT_NAV_TILE_SIZE;
        if (circleTouchesRect(cx, cy, BOT_NAV_RADIUS, rect)) grid.setWalkableAt(gx, gy, false);
      }
    }
  };
  const markCircle = (cx: number, cy: number, radius: number): void => {
    const expanded = radius + BOT_NAV_RADIUS;
    const minX = clamp(Math.floor((cx - expanded) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_COLUMNS - 1);
    const maxX = clamp(Math.floor((cx + expanded) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_COLUMNS - 1);
    const minY = clamp(Math.floor((cy - expanded) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_ROWS - 1);
    const maxY = clamp(Math.floor((cy + expanded) / BOT_NAV_TILE_SIZE), 0, BOT_NAV_ROWS - 1);
    for (let gy = minY; gy <= maxY; gy += 1) {
      for (let gx = minX; gx <= maxX; gx += 1) {
        const px = (gx + 0.5) * BOT_NAV_TILE_SIZE;
        const py = (gy + 0.5) * BOT_NAV_TILE_SIZE;
        if (distanceSquared(px, py, cx, cy) < expanded * expanded) grid.setWalkableAt(gx, gy, false);
      }
    }
  };

  // Preserve the land margin used by the authoritative movement/collision code.
  for (let gy = 0; gy < BOT_NAV_ROWS; gy += 1) {
    for (let gx = 0; gx < BOT_NAV_COLUMNS; gx += 1) {
      const cx = (gx + 0.5) * BOT_NAV_TILE_SIZE;
      const cy = (gy + 0.5) * BOT_NAV_TILE_SIZE;
      if (cx < LAND_MARGIN + BOT_NAV_RADIUS || cy < LAND_MARGIN + BOT_NAV_RADIUS
        || cx > WORLD_W - LAND_MARGIN - BOT_NAV_RADIUS || cy > WORLD_H - LAND_MARGIN - BOT_NAV_RADIUS) {
        grid.setWalkableAt(gx, gy, false);
      }
    }
  }

  for (const obstacle of state.obstacles) {
    if (obstacle.kind === 'bush') continue;
    if (obstacle.kind === 'building') {
      for (const rect of buildingWallRects(obstacle)) markRect(rect);
    } else if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
      markCircle(obstacle.x, obstacle.y, obstacle.r ?? 14);
    } else {
      markRect({ x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 });
    }
  }
  for (const wall of state.walls) markRect(wall);

  botNavGridCache.unshift({ key, grid });
  if (botNavGridCache.length > 3) botNavGridCache.length = 3;
  return grid;
}

function nearestWalkableBotNavCell(grid: any, rawX: number, rawY: number): { x: number; y: number } | null {
  const centerX = clamp(rawX, 0, BOT_NAV_COLUMNS - 1);
  const centerY = clamp(rawY, 0, BOT_NAV_ROWS - 1);
  if (grid.isWalkableAt(centerX, centerY)) return { x: centerX, y: centerY };
  for (let radius = 1; radius <= 8; radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = centerX + dx;
        const y = centerY + dy;
        if (x >= 0 && y >= 0 && x < BOT_NAV_COLUMNS && y < BOT_NAV_ROWS && grid.isWalkableAt(x, y)) return { x, y };
      }
    }
  }
  return null;
}

function findBotNavDirection(state: FortmoddState, bot: Player, targetX: number, targetY: number, frame: number, targetKey = 'objective'): BotNavDirection {
  const geometryKey = botNavGeometryKey(state);
  const goalTileX = clamp(Math.floor(targetX / BOT_NAV_TILE_SIZE), 0, BOT_NAV_COLUMNS - 1);
  const goalTileY = clamp(Math.floor(targetY / BOT_NAV_TILE_SIZE), 0, BOT_NAV_ROWS - 1);
  const path = bot.aiNavPath ?? [];
  const framesSinceRoute = frame - (bot.aiNavUpdatedFrame ?? -10000);
  const targetTileUndefined = bot.aiNavTargetTileX === undefined || bot.aiNavTargetTileY === undefined;
  const goalMovedFar = targetTileUndefined
    || Math.abs(goalTileX - (bot.aiNavTargetTileX ?? goalTileX)) >= 3
    || Math.abs(goalTileY - (bot.aiNavTargetTileY ?? goalTileY)) >= 3;
  const routeStale = framesSinceRoute >= BOT_NAV_REPATH_FRAMES;
  const routeMissing = path.length < 2 && framesSinceRoute >= BOT_NAV_REFRESH_MIN_FRAMES;
  const geometryChanged = bot.aiNavGeometryKey !== geometryKey && framesSinceRoute >= BOT_NAV_REFRESH_MIN_FRAMES;
  const targetKeyChanged = bot.aiNavTargetKey !== targetKey;
  const targetChanged = targetKeyChanged || (goalMovedFar && framesSinceRoute >= BOT_NAV_REFRESH_MIN_FRAMES);
  if (routeMissing || routeStale || targetChanged || geometryChanged) {
    const baseGrid = buildBotNavigationGrid(state, geometryKey);
    const grid = baseGrid.clone();
    const start = nearestWalkableBotNavCell(grid, Math.floor(bot.x / BOT_NAV_TILE_SIZE), Math.floor(bot.y / BOT_NAV_TILE_SIZE));
    const goal = nearestWalkableBotNavCell(grid, goalTileX, goalTileY);
    let foundPath: number[][] = [];
    if (start && goal) {
      const finder = new PF.AStarFinder({ allowDiagonal: true, dontCrossCorners: true });
      foundPath = finder.findPath(start.x, start.y, goal.x, goal.y, grid);
    }
    bot.aiNavPath = foundPath;
    bot.aiNavWaypointIndex = foundPath.length > 1 ? 1 : 0;
    bot.aiNavTargetTileX = goalTileX;
    bot.aiNavTargetTileY = goalTileY;
    bot.aiNavUpdatedFrame = frame;
    bot.aiNavGeometryKey = geometryKey;
    bot.aiNavTargetKey = targetKey;
  }

  const currentPath = bot.aiNavPath ?? [];
  if (currentPath.length >= 2) {
    let waypointIndex = clamp(bot.aiNavWaypointIndex ?? 1, 1, currentPath.length - 1);
    while (waypointIndex < currentPath.length - 1) {
      const waypoint = currentPath[waypointIndex];
      const wx = (waypoint[0] + 0.5) * BOT_NAV_TILE_SIZE;
      const wy = (waypoint[1] + 0.5) * BOT_NAV_TILE_SIZE;
      if (distanceSquared(bot.x, bot.y, wx, wy) > 23 * 23) break;
      waypointIndex += 1;
    }
    bot.aiNavWaypointIndex = waypointIndex;
    const waypoint = currentPath[waypointIndex];
    const waypointX = waypointIndex === currentPath.length - 1 ? targetX : (waypoint[0] + 0.5) * BOT_NAV_TILE_SIZE;
    const waypointY = waypointIndex === currentPath.length - 1 ? targetY : (waypoint[1] + 0.5) * BOT_NAV_TILE_SIZE;
    const dx = waypointX - bot.x;
    const dy = waypointY - bot.y;
    const length = Math.hypot(dx, dy);
    if (length > 0.01) return { x: dx / length, y: dy / length, waypointX, waypointY };
  }

  const dx = targetX - bot.x;
  const dy = targetY - bot.y;
  const length = Math.hypot(dx, dy);
  return length > 0.01
    ? { x: dx / length, y: dy / length, waypointX: targetX, waypointY: targetY }
    : { x: 0, y: 0, waypointX: targetX, waypointY: targetY };
}

function steerBotWithYuka(bot: Player, desired: BotNavDirection): { x: number; y: number } {
  const desiredLength = Math.hypot(desired.x, desired.y);
  if (desiredLength < 0.001) {
    bot.aiSteerX = 0; bot.aiSteerY = 0;
    return { x: 0, y: 0 };
  }
  const previousX = bot.aiSteerX ?? desired.x;
  const previousY = bot.aiSteerY ?? desired.y;
  const previousLength = Math.hypot(previousX, previousY);
  const startX = previousLength > 0.001 ? previousX / previousLength : desired.x;
  const startY = previousLength > 0.001 ? previousY / previousLength : desired.y;

  // Yuka supplies fixed-step Seek steering; Rapier remains the authoritative movement solver.
  const vehicle = new YUKA.Vehicle();
  vehicle.position.set(bot.x, bot.y, 0);
  vehicle.velocity.set(startX, startY, 0);
  vehicle.maxSpeed = 1;
  vehicle.maxForce = 14;
  vehicle.mass = 1;
  vehicle.steering.add(new YUKA.SeekBehavior(new YUKA.Vector3(desired.waypointX, desired.waypointY, 0)));
  vehicle.update(1 / 20);

  let outputX = vehicle.velocity.x;
  let outputY = vehicle.velocity.y;
  const outputLength = Math.hypot(outputX, outputY);
  if (!Number.isFinite(outputLength) || outputLength < 0.001) {
    outputX = desired.x / desiredLength;
    outputY = desired.y / desiredLength;
  } else {
    outputX /= outputLength;
    outputY /= outputLength;
  }
  bot.aiSteerX = outputX;
  bot.aiSteerY = outputY;
  return { x: outputX, y: outputY };
}

function rapierCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

function compareEntityIds(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function getRigidBody(world: any, handle: number | null | undefined): any {
  if (handle === null || handle === undefined) return null;
  return world.getRigidBody(handle) ?? null;
}

function removeRigidBody(world: any, handle: number | null | undefined): void {
  if (handle === null || handle === undefined) return;
  const body = getRigidBody(world, handle);
  if (body) world.removeRigidBody(body);
}

function destroyEntityPhysicsBody(entity: { physicsBody?: number | null }, world: any): void {
  if (!entity || entity.physicsBody === null || entity.physicsBody === undefined) return;
  removeRigidBody(world, entity.physicsBody);
  entity.physicsBody = null;
}

function destroyPlayerPhysicsBody(player: Player | undefined, world: any): void {
  if (!player) return;
  destroyEntityPhysicsBody(player, world);
}

function syncBodyPosition(body: any, x: number, y: number, clearVelocity = false): void {
  if (!body) return;
  const position = body.translation();
  const currentX = position.x * PHYSICS_SCALE;
  const currentY = position.y * PHYSICS_SCALE;
  // State changes greater than one pixel represent a teleport/respawn, not normal simulation drift.
  if (Math.abs(currentX - x) > 1 || Math.abs(currentY - y) > 1) {
    body.setTranslation({ x: x / PHYSICS_SCALE, y: y / PHYSICS_SCALE }, true);
    if (clearVelocity) body.setLinvel({ x: 0, y: 0 }, true);
  }
}

function attachBoxCollider(world: any, body: any, halfWidth: number, halfHeight: number, offsetX: number, offsetY: number, membership: number, filter: number, sensor = false, friction = 0.1, restitution = 0): void {
  const desc = RAPIER.ColliderDesc.cuboid(
    Math.max(0.01, halfWidth / PHYSICS_SCALE),
    Math.max(0.01, halfHeight / PHYSICS_SCALE),
  ).setTranslation(offsetX / PHYSICS_SCALE, offsetY / PHYSICS_SCALE);
  desc.setFriction(friction).setRestitution(restitution).setCollisionGroups(rapierCollisionGroups(membership, filter));
  if (sensor) desc.setSensor(true);
  world.createCollider(desc, body);
}

function attachCircleCollider(world: any, body: any, radius: number, membership: number, filter: number, sensor = false, friction = 0.1, restitution = 0, density = 1): void {
  const desc = RAPIER.ColliderDesc.ball(Math.max(0.01, radius / PHYSICS_SCALE))
    .setFriction(friction)
    .setRestitution(restitution)
    .setCollisionGroups(rapierCollisionGroups(membership, filter));
  // Density is meaningful for dynamic bodies; sensors attached to fixed bodies need no mass.
  if (density > 0) desc.setDensity(density);
  if (sensor) desc.setSensor(true);
  world.createCollider(desc, body);
}

function createDynamicCircleBody(world: any, x: number, y: number, radius: number, membership: number, filter: number, density: number, damping = 0.1, lockRotation = true): any {
  let desc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(x / PHYSICS_SCALE, y / PHYSICS_SCALE)
    .setLinearDamping(damping);
  if (lockRotation) desc = desc.lockRotations();
  const body = world.createRigidBody(desc);
  attachCircleCollider(world, body, radius, membership, filter, false, 0.05, 0, density);
  return body;
}

function createStaticBody(world: any, x: number, y: number): any {
  return world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x / PHYSICS_SCALE, y / PHYSICS_SCALE));
}

function ensurePlayerPhysicsBody(player: Player, world: any): any {
  let body = getRigidBody(world, player.physicsBody);
  if (body) {
    syncBodyPosition(body, player.x, player.y, true);
    return body;
  }
  body = createDynamicCircleBody(
    world, player.x, player.y, PLAYER_R,
    PHYS_GROUP_PLAYER, PHYS_FILTER_PLAYER, 1, 0.08, true,
  );
  player.physicsBody = body.handle;
  return body;
}

function ensureNPCPhysicsBody(npc: NPC, world: any): any {
  let body = getRigidBody(world, npc.physicsBody);
  if (body) {
    syncBodyPosition(body, npc.x, npc.y, true);
    return body;
  }
  body = createDynamicCircleBody(
    world, npc.x, npc.y, npc.kind === 'merchant' ? 10.5 : 9.5,
    PHYS_GROUP_NPC, PHYS_FILTER_PLAYER, 0.75, 1.25, true,
  );
  npc.physicsBody = body.handle;
  return body;
}

function vehiclePhysicsHalfExtents(vehicle: Vehicle): { x: number; y: number } {
  if (vehicle.kind === 'bus') return { x: 30, y: 16 };
  if (vehicle.kind === 'truck') return { x: 27, y: 14 };
  if (vehicle.kind === 'boat') return { x: 26, y: 13 };
  return { x: 22, y: 11 };
}

function ensureVehiclePhysicsBody(vehicle: Vehicle, world: any): any {
  let body = getRigidBody(world, vehicle.physicsBody);
  if (body) {
    syncBodyPosition(body, vehicle.x, vehicle.y, true);
    return body;
  }
  const half = vehiclePhysicsHalfExtents(vehicle);
  const membership = vehicle.kind === 'boat' ? PHYS_GROUP_BOAT : PHYS_GROUP_LAND_VEHICLE;
  const filter = vehicle.kind === 'boat' ? PHYS_FILTER_BOAT : PHYS_FILTER_LAND_VEHICLE;
  const desc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(vehicle.x / PHYSICS_SCALE, vehicle.y / PHYSICS_SCALE)
    .setRotation(vehicle.angle)
    .setLinearDamping(0.12)
    .setAngularDamping(0.65);
  body = world.createRigidBody(desc);
  attachBoxCollider(world, body, half.x, half.y, 0, 0, membership, filter, false, 0.28, 0.025);
  vehicle.physicsBody = body.handle;
  return body;
}

function obstaclePhysicsGroup(obstacle: Obstacle): { membership: number; filter: number } | null {
  if (obstacle.kind === 'bush') return null; // Bushes are intentionally traversable.
  if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
    return { membership: PHYS_GROUP_NATURE, filter: PHYS_FILTER_LAND_SOLIDS };
  }
  if (obstacle.kind === 'lake') {
    return { membership: PHYS_GROUP_LAKE, filter: PHYS_FILTER_LAND_SOLIDS };
  }
  if (obstacle.kind === 'farm' || obstacle.kind === 'crate') {
    return { membership: PHYS_GROUP_LOW_OBSTACLE, filter: PHYS_FILTER_LAND_SOLIDS };
  }
  return { membership: PHYS_GROUP_BUILDING, filter: PHYS_FILTER_BUILDING };
}

function obstaclePhysicsShapeKey(obstacle: Obstacle): string {
  const destroyed = (obstacle.destroyedParts ?? []).join(',');
  return [obstacle.kind, obstacle.x, obstacle.y, obstacle.w ?? '', obstacle.h ?? '', obstacle.r ?? '', obstacle.buildingSize ?? '', obstacle.buildingStyle ?? '', destroyed].join('|');
}

function ensureObstaclePhysicsBody(obstacle: Obstacle, world: any): void {
  const groups = obstaclePhysicsGroup(obstacle);
  const key = obstaclePhysicsShapeKey(obstacle);
  const existing = getRigidBody(world, obstacle.physicsBody);
  if (!groups) {
    if (existing || obstacle.physicsBody !== null && obstacle.physicsBody !== undefined) destroyEntityPhysicsBody(obstacle, world);
    obstacle.physicsShapeKey = key;
    return;
  }
  if (existing && obstacle.physicsShapeKey === key) return;
  if (obstacle.physicsBody !== null && obstacle.physicsBody !== undefined) destroyEntityPhysicsBody(obstacle, world);

  if (obstacle.kind === 'building') {
    const body = createStaticBody(world, obstacle.x, obstacle.y);
    for (const rect of buildingWallRects(obstacle)) {
      attachBoxCollider(
        world, body, rect.w / 2, rect.h / 2,
        rect.x + rect.w / 2 - obstacle.x,
        rect.y + rect.h / 2 - obstacle.y,
        groups.membership, groups.filter, false, 0.25, 0,
      );
    }
    obstacle.physicsBody = body.handle;
  } else if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
    const body = createStaticBody(world, obstacle.x, obstacle.y);
    attachCircleCollider(world, body, obstacle.r ?? 14, groups.membership, groups.filter, false, 0.3, 0);
    obstacle.physicsBody = body.handle;
  } else {
    const width = obstacle.w ?? 60;
    const height = obstacle.h ?? 60;
    const body = createStaticBody(world, obstacle.x + width / 2, obstacle.y + height / 2);
    attachBoxCollider(world, body, width / 2, height / 2, 0, 0, groups.membership, groups.filter, false, 0.25, 0);
    obstacle.physicsBody = body.handle;
  }
  obstacle.physicsShapeKey = key;
}

function generatePhysicsProps(ctx: any, obstacles: Obstacle[], pois: PointOfInterest[]): PhysicsProp[] {
  const props: PhysicsProp[] = [];
  const occupied = (x: number, y: number, radius: number) => {
    if (x < LAND_MARGIN + radius || y < LAND_MARGIN + radius || x > WORLD_W - LAND_MARGIN - radius || y > WORLD_H - LAND_MARGIN - radius) return true;
    if (obstacles.some((obstacle) => obstacleBlocksPoint(obstacle, x, y, radius + 4))) return true;
    return props.some((prop) => distanceSquared(prop.x, prop.y, x, y) < (prop.size + radius + 12) ** 2);
  };
  // A bounded number of dynamic props keeps Rapier useful without filling the broad phase with clutter.
  for (let i = 0; i < 48; i += 1) {
    const poi = pois[i % Math.max(1, pois.length)];
    const centerX = poi?.x ?? WORLD_W * 0.5;
    const centerY = poi?.y ?? WORLD_H * 0.5;
    let point: { x: number; y: number } | null = null;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const angle = ctx.rng() * TWO_PI;
      const distance = 70 + ctx.rng() * 230;
      const candidate = { x: clamp(centerX + Math.cos(angle) * distance, LAND_MARGIN + 35, WORLD_W - LAND_MARGIN - 35), y: clamp(centerY + Math.sin(angle) * distance, LAND_MARGIN + 35, WORLD_H - LAND_MARGIN - 35) };
      if (!occupied(candidate.x, candidate.y, 16)) { point = candidate; break; }
    }
    if (!point) continue;
    const kind: PhysicsPropKind = ctx.rng() < 0.58 ? 'crate' : 'barrel';
    const size = kind === 'crate' ? 13 + ctx.rng() * 3 : 12 + ctx.rng() * 2;
    const maxHp = kind === 'crate' ? 85 : 110;
    props.push({ id: `physics_prop_${i + 1}`, kind, x: point.x, y: point.y, angle: ctx.rng() * TWO_PI, size, hp: maxHp, maxHp });
  }
  return props;
}

function generateCityDevices(ctx: any, pois: PointOfInterest[], obstacles: Obstacle[]): CityDevice[] {
  const devices: CityDevice[] = [];
  const taken: Array<{ x: number; y: number }> = [];
  const findSpot = (poi: PointOfInterest, radius: number, startAngle: number, minDistance = 110): { x: number; y: number } => {
    for (let attempt = 0; attempt < 28; attempt += 1) {
      const angle = startAngle + attempt * 2.399963229728653;
      const distance = minDistance + ((attempt * 37) % Math.max(1, Math.round(radius - minDistance)));
      const x = clamp(poi.x + Math.cos(angle) * distance, LAND_MARGIN + 35, WORLD_W - LAND_MARGIN - 35);
      const y = clamp(poi.y + Math.sin(angle) * distance, LAND_MARGIN + 35, WORLD_H - LAND_MARGIN - 35);
      if (obstacles.some((obstacle) => obstacleBlocksPoint(obstacle, x, y, 22))) continue;
      if (taken.some((point) => distanceSquared(point.x, point.y, x, y) < 58 * 58)) continue;
      taken.push({ x, y });
      return { x, y };
    }
    const fallback = { x: clamp(poi.x + Math.cos(startAngle) * 190, LAND_MARGIN + 35, WORLD_W - LAND_MARGIN - 35), y: clamp(poi.y + Math.sin(startAngle) * 190, LAND_MARGIN + 35, WORLD_H - LAND_MARGIN - 35) };
    taken.push(fallback);
    return fallback;
  };
  const count = Math.min(8, pois.length);
  for (let i = 0; i < count; i += 1) {
    const poi = pois[i];
    const angle = ctx.rng() * TWO_PI;
    const lift = findSpot(poi, 300, angle + 4.15, 205);
    devices.push({ id: `city_lift_${i + 1}`, kind: 'lift', x: lift.x, y: lift.y, w: 40, h: 40, active: true, phase: 0, nextFlipFrame: 0, nextActionFrame: 0, pairId: `city_lift_${((i + 4) % count) + 1}` });
  }
  return devices;
}

function ensurePhysicsPropBody(prop: PhysicsProp, world: any, state: FortmoddState): void {
  // The map keeps cheap fixed colliders at long distance; only props within a player/NPC sector
  // become dynamic rigid bodies. A wider release radius prevents repeated body recreation.
  const activationRange = prop.physicsDynamic ? 940 : 780;
  const activationSquared = activationRange * activationRange;
  const desiredDynamic = Object.values(state.players).some((player) =>
    !player.eliminated && player.deadFrames <= 0 && distanceSquared(player.x, player.y, prop.x, prop.y) < activationSquared);
  let body = getRigidBody(world, prop.physicsBody);
  if (body && prop.physicsDynamic === desiredDynamic) {
    syncBodyPosition(body, prop.x, prop.y, false);
    return;
  }
  if (body) world.removeRigidBody(body);
  prop.physicsBody = null;
  const desc = desiredDynamic
    ? RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(prop.x / PHYSICS_SCALE, prop.y / PHYSICS_SCALE)
        .setRotation(prop.angle)
        .setLinearDamping(prop.kind === 'barrel' ? 0.82 : 1.18)
        .setAngularDamping(prop.kind === 'barrel' ? 0.72 : 1.65)
    : RAPIER.RigidBodyDesc.fixed()
        .setTranslation(prop.x / PHYSICS_SCALE, prop.y / PHYSICS_SCALE)
        .setRotation(prop.angle);
  body = world.createRigidBody(desc);
  const filter = PHYS_GROUP_ACTORS | PHYS_GROUP_LOW_OBSTACLE | PHYS_GROUP_BUILDING | PHYS_GROUP_NATURE | PHYS_GROUP_LAND_BORDER | PHYS_GROUP_WORLD_BORDER | PHYS_GROUP_PROJECTILE;
  if (prop.kind === 'barrel') attachCircleCollider(world, body, prop.size, PHYS_GROUP_LOW_OBSTACLE, filter, false, 0.34, 0.18, desiredDynamic ? 0.95 : 0);
  else attachBoxCollider(world, body, prop.size, prop.size, 0, 0, PHYS_GROUP_LOW_OBSTACLE, filter, false, 0.62, 0.10);
  prop.physicsBody = body.handle;
  prop.physicsDynamic = desiredDynamic;
}


function ensurePhysicalDebrisBody(piece: Debris, world: any): void {
  if (piece.physicsBody === undefined) return;
  const existing = getRigidBody(world, piece.physicsBody);
  if (existing) return;
  const desc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(piece.x / PHYSICS_SCALE, piece.y / PHYSICS_SCALE)
    .setRotation(piece.angle)
    .setLinearDamping(1.45)
    .setAngularDamping(1.6);
  const body = world.createRigidBody(desc);
  const filter = PHYS_GROUP_ACTORS | PHYS_GROUP_LOW_OBSTACLE | PHYS_GROUP_BUILDING | PHYS_GROUP_NATURE | PHYS_GROUP_LAND_BORDER | PHYS_GROUP_WORLD_BORDER;
  attachBoxCollider(world, body, Math.max(2, piece.size) / PHYSICS_SCALE, Math.max(2, piece.size * 0.62) / PHYSICS_SCALE, 0, 0, PHYS_GROUP_LOW_OBSTACLE, filter, false, 0.55, 0.19);
  body.setLinvel({ x: piece.vx * 20 / PHYSICS_SCALE, y: piece.vy * 20 / PHYSICS_SCALE }, true);
  body.setAngvel(piece.spin * 20, true);
  piece.physicsBody = body.handle;
}


function tryCityDeviceInteraction(state: FortmoddState, player: Player, ctx: any): boolean {
  const device = [...state.cityDevices].filter((candidate) => candidate.kind === 'lift').sort(compareEntityIds).find((candidate) => distanceSquared(player.x, player.y, candidate.x, candidate.y) <= 52 * 52);
  if (!device || ctx.frame < device.nextActionFrame) return false;
  if (player.vehicleId || player.inPlane || player.parachuting) return false;
  const destination = state.cityDevices.find((candidate) => candidate.id === device.pairId && candidate.kind === 'lift');
  if (!destination || positionBlocked(state, destination.x, destination.y, PLAYER_R, player.id, undefined, false)) return false;
  player.x = destination.x;
  player.y = destination.y;
  player.moveX = 0;
  player.moveY = 0;
  const body = getRigidBody(ctx.physics, player.physicsBody);
  if (body) {
    body.setTranslation({ x: destination.x / PHYSICS_SCALE, y: destination.y / PHYSICS_SCALE }, true);
    body.setLinvel({ x: 0, y: 0 }, true);
  }
  device.nextActionFrame = ctx.frame + 30;
  destination.nextActionFrame = ctx.frame + 30;
  return true;
}

function ensureWallPhysicsBody(wall: Wall, world: any): void {
  if (wall.hp <= 0) {
    destroyEntityPhysicsBody(wall, world);
    return;
  }
  const existing = getRigidBody(world, wall.physicsBody);
  if (existing) return;
  const body = createStaticBody(world, wall.x + wall.w / 2, wall.y + wall.h / 2);
  attachBoxCollider(world, body, wall.w / 2, wall.h / 2, 0, 0, PHYS_GROUP_BUILDING, PHYS_FILTER_BUILDING, false, 0.25, 0);
  wall.physicsBody = body.handle;
}

function ensurePickupSensor(entity: { x: number; y: number; physicsBody?: number | null }, radius: number, world: any): void {
  let body = getRigidBody(world, entity.physicsBody);
  if (body) {
    syncBodyPosition(body, entity.x, entity.y, false);
    return;
  }
  body = createStaticBody(world, entity.x, entity.y);
  attachCircleCollider(world, body, radius, PHYS_GROUP_PICKUP, PHYS_FILTER_PICKUP, true, 0, 0, 0);
  entity.physicsBody = body.handle;
}

function ensurePhysicsBoundaries(state: FortmoddState, world: any): void {
  state.physicsBoundaryBodies ??= [];
  if (state.physicsBoundaryBodies.length === 1 && getRigidBody(world, state.physicsBoundaryBodies[0])) return;
  for (const handle of state.physicsBoundaryBodies) removeRigidBody(world, handle);

  // A single fixed body carries internal land-only limits and outer map bounds. Boats can cross
  // the coastline, but all entities stay inside the finite map.
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0));
  const thickness = 18;
  const landFilter = PHYS_GROUP_PLAYER | PHYS_GROUP_NPC | PHYS_GROUP_LAND_VEHICLE | PHYS_GROUP_LOW_OBSTACLE;
  const worldFilter = PHYS_GROUP_ACTORS | PHYS_GROUP_LOW_OBSTACLE;
  const halfMapW = WORLD_W / 2;
  const halfMapH = WORLD_H / 2;
  const boundaries = [
    { x: halfMapW, y: 0, hx: halfMapW, hy: thickness / 2, group: PHYS_GROUP_WORLD_BORDER, filter: worldFilter },
    { x: halfMapW, y: WORLD_H, hx: halfMapW, hy: thickness / 2, group: PHYS_GROUP_WORLD_BORDER, filter: worldFilter },
    { x: 0, y: halfMapH, hx: thickness / 2, hy: halfMapH, group: PHYS_GROUP_WORLD_BORDER, filter: worldFilter },
    { x: WORLD_W, y: halfMapH, hx: thickness / 2, hy: halfMapH, group: PHYS_GROUP_WORLD_BORDER, filter: worldFilter },
    { x: halfMapW, y: LAND_MARGIN, hx: halfMapW, hy: thickness / 2, group: PHYS_GROUP_LAND_BORDER, filter: landFilter },
    { x: halfMapW, y: WORLD_H - LAND_MARGIN, hx: halfMapW, hy: thickness / 2, group: PHYS_GROUP_LAND_BORDER, filter: landFilter },
    { x: LAND_MARGIN, y: halfMapH, hx: thickness / 2, hy: halfMapH, group: PHYS_GROUP_LAND_BORDER, filter: landFilter },
    { x: WORLD_W - LAND_MARGIN, y: halfMapH, hx: thickness / 2, hy: halfMapH, group: PHYS_GROUP_LAND_BORDER, filter: landFilter },
  ];
  for (const edge of boundaries) {
    attachBoxCollider(world, body, edge.hx, edge.hy, edge.x, edge.y, edge.group, edge.filter, false, 0.25, 0);
  }
  state.physicsBoundaryBodies = [body.handle];
}

function isPlayerPhysicsActive(state: FortmoddState, player: Player): boolean {
  return state.phase === 'playing'
    && !player.eliminated
    && player.deadFrames <= 0
    && !player.inPlane
    && !player.parachuting
    && !player.vehicleId;
}

function collectReferencedPhysicsBodies(state: FortmoddState): Set<number> {
  const used = new Set<number>();
  for (const handle of state.physicsBoundaryBodies ?? []) if (handle !== null && handle !== undefined) used.add(handle);
  const add = (entity: { physicsBody?: number | null }) => {
    if (entity.physicsBody !== null && entity.physicsBody !== undefined) used.add(entity.physicsBody);
  };
  for (const player of Object.values(state.players)) add(player);
  for (const npc of state.npcs) add(npc);
  for (const vehicle of state.vehicles) add(vehicle);
  for (const obstacle of state.obstacles) add(obstacle);
  for (const wall of state.walls) add(wall);
  for (const loot of state.loot) add(loot);
  for (const chest of state.chests) add(chest);
  for (const prop of state.physicsProps) add(prop);
  for (const piece of state.debris) add(piece);
  return used;
}

function cleanupUnreferencedPhysicsBodies(state: FortmoddState, world: any): void {
  const used = collectReferencedPhysicsBodies(state);
  const stale: number[] = [];
  world.forEachRigidBody((body: any) => {
    if (!used.has(body.handle)) stale.push(body.handle);
  });
  stale.sort((a, b) => a - b);
  for (const handle of stale) removeRigidBody(world, handle);
}

type SortedPhysicsCollection = { sourceRefs: object[]; sorted: any[] };
const sortedPhysicsCollections = new WeakMap<object, SortedPhysicsCollection>();

function getSortedPhysicsEntities<T extends { id: string }>(items: T[]): T[] {
  const cached = sortedPhysicsCollections.get(items as object);
  if (cached && cached.sourceRefs.length === items.length) {
    let unchanged = true;
    for (let index = 0; index < items.length; index += 1) {
      if (cached.sourceRefs[index] !== items[index]) { unchanged = false; break; }
    }
    if (unchanged) return cached.sorted as T[];
  }
  const sorted = items.slice().sort(compareEntityIds);
  sortedPhysicsCollections.set(items as object, { sourceRefs: items.slice(), sorted });
  return sorted;
}

function ensureRapierBodies(state: FortmoddState, ctx: any, playerIds: string[]): void {
  const world = ctx.physics;
  ensurePhysicsBoundaries(state, world);
  for (const obstacle of getSortedPhysicsEntities(state.obstacles)) ensureObstaclePhysicsBody(obstacle, world);
  for (const wall of getSortedPhysicsEntities(state.walls)) ensureWallPhysicsBody(wall, world);
  for (const vehicle of getSortedPhysicsEntities(state.vehicles)) ensureVehiclePhysicsBody(vehicle, world);
  for (const npc of getSortedPhysicsEntities(state.npcs)) {
    if (npc.health <= 0) destroyEntityPhysicsBody(npc, world);
    else ensureNPCPhysicsBody(npc, world);
  }
  for (const loot of getSortedPhysicsEntities(state.loot)) ensurePickupSensor(loot, 8, world);
  for (const chest of getSortedPhysicsEntities(state.chests)) ensurePickupSensor(chest, chest.kind === 'supply' || chest.kind === 'elite' ? 20 : 16, world);
  for (const prop of getSortedPhysicsEntities(state.physicsProps)) ensurePhysicsPropBody(prop, world, state);
  for (const piece of state.debris) ensurePhysicalDebrisBody(piece, world);
  for (const id of playerIds) {
    const player = state.players[id];
    if (isPlayerPhysicsActive(state, player)) ensurePlayerPhysicsBody(player, world);
    else destroyPlayerPhysicsBody(player, world);
  }
  cleanupUnreferencedPhysicsBodies(state, world);
}

function stepRapierPhysics(state: FortmoddState, ctx: any, playerIds: string[]): void {
  const world = ctx.physics;
  for (const id of playerIds) {
    const player = state.players[id];
    if (!player || player.physicsBody === null) continue;
    const body = getRigidBody(world, player.physicsBody);
    if (!body) continue;
    let velocityX = 0;
    let velocityY = 0;
    const moveLength = Math.hypot(player.moveX, player.moveY);
    if (isPlayerPhysicsActive(state, player) && moveLength > 0.01) {
      let speed = player.speedBoostFrames > 1 ? 10.2 : 7.2;
      const weather = state.dynamicEvent;
      if (weather && weather.phase === 'active' && ['sandstorm', 'snowfall', 'rain', 'fog'].includes(weather.kind)
        && distanceSquared(player.x, player.y, weather.x, weather.y) <= weather.radius * weather.radius) {
        speed *= weather.kind === 'sandstorm' ? 0.82
          : weather.kind === 'snowfall' ? 0.90
          : weather.kind === 'rain' ? 0.95 : 0.92;
      }
      const directionX = player.moveX / Math.max(1, moveLength);
      const directionY = player.moveY / Math.max(1, moveLength);
      velocityX = directionX * speed * 20 / PHYSICS_SCALE;
      velocityY = directionY * speed * 20 / PHYSICS_SCALE;
    }
    body.setLinvel({ x: velocityX, y: velocityY }, true);
  }

  // Preserve incoming vehicle speed before contact resolution can slow the body down;
  // impact damage after the step uses this authoritative pre-collision speed.
  for (const vehicle of state.vehicles) {
    const body = getRigidBody(world, vehicle.physicsBody);
    const velocity = body?.linvel();
    vehicle.impactSpeedPixelsPerTick = velocity ? Math.hypot(velocity.x, velocity.y) * PHYSICS_SCALE / 20 : 0;
  }
  world.step();

  for (const id of playerIds) {
    const player = state.players[id];
    const body = getRigidBody(world, player.physicsBody);
    if (!body || !isPlayerPhysicsActive(state, player)) continue;
    const position = body.translation();
    player.x = position.x * PHYSICS_SCALE;
    player.y = position.y * PHYSICS_SCALE;
  }
  for (const prop of state.physicsProps) {
    const body = getRigidBody(world, prop.physicsBody);
    if (!body) continue;
    const position = body.translation();
    prop.x = position.x * PHYSICS_SCALE;
    prop.y = position.y * PHYSICS_SCALE;
    prop.angle = body.rotation();
  }
  for (const piece of state.debris) {
    const body = getRigidBody(world, piece.physicsBody);
    if (!body) continue;
    const position = body.translation();
    piece.x = position.x * PHYSICS_SCALE;
    piece.y = position.y * PHYSICS_SCALE;
    piece.angle = body.rotation();
  }
  for (const npc of state.npcs) {
    const body = getRigidBody(world, npc.physicsBody);
    if (!body || npc.health <= 0) continue;
    const position = body.translation();
    npc.x = position.x * PHYSICS_SCALE;
    npc.y = position.y * PHYSICS_SCALE;
  }
  for (const vehicle of state.vehicles) {
    const body = getRigidBody(world, vehicle.physicsBody);
    if (!body) continue;
    const position = body.translation();
    vehicle.x = position.x * PHYSICS_SCALE;
    vehicle.y = position.y * PHYSICS_SCALE;
    vehicle.angle = body.rotation();
  }
  // Occupants have no independent collider while seated; their displayed/gameplay positions follow the vehicle body.
  for (const vehicle of state.vehicles) {
    if (vehicle.driverId) {
      const driver = state.players[vehicle.driverId];
      if (driver) { driver.x = vehicle.x; driver.y = vehicle.y; driver.aim = vehicle.angle; }
    }
    for (let index = 0; index < vehicle.passengers.length; index += 1) {
      const passenger = state.players[vehicle.passengers[index]];
      if (!passenger) continue;
      const seatAngle = vehicle.angle + Math.PI / 2 + (index % 2 ? Math.PI : 0);
      passenger.x = vehicle.x + Math.cos(seatAngle) * 9;
      passenger.y = vehicle.y + Math.sin(seatAngle) * 9;
    }
  }
  if (ctx.frame % 20 === 0) {
    let bodyCount = 0;
    world.forEachRigidBody(() => { bodyCount += 1; });
    const dynamicBodies = state.players ? Object.values(state.players).filter((player) => isPlayerPhysicsActive(state, player)).length + state.vehicles.length + state.npcs.filter((npc) => npc.health > 0).length + state.physicsProps.filter((prop) => prop.physicsDynamic).length + state.debris.filter((piece) => piece.physicsBody !== undefined).length : 0;
    state.physicsDiagnostics = { bodyCount, dynamicBodies, staticBodies: Math.max(0, bodyCount - dynamicBodies), activeActors: playerIds.filter((id) => isPlayerPhysicsActive(state, state.players[id])).length, vehicles: state.vehicles.length, npcs: state.npcs.filter((npc) => npc.health > 0).length, physicsProps: state.physicsProps.length, physicalDebris: state.debris.filter((piece) => piece.physicsBody !== undefined).length, updatedFrame: ctx.frame };
  }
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
  player.parachuteFrames = PARACHUTE_DURATION_FRAMES;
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

function createMap(ctx: any): { obstacles: Obstacle[]; chests: Chest[]; biomes: BiomeRegion[]; roads: RoadSegment[]; pois: PointOfInterest[] } {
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
  const settlementNames = ['Sunset Market', 'Frostline', 'Mossy Hollow', 'Dry Creek', 'Bluewater Harbor', 'Old Quarry', 'Cedar Crossing', 'Windmill Airfield'];
  for (let i = 0; i < 8; i += 1) {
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

  const poiKinds: POIKind[] = ['market', 'snow_town', 'forest_village', 'desert_outpost', 'harbor', 'quarry', 'research_site', 'airfield'];
  const pois: PointOfInterest[] = settlements.map((settlement, index) => ({ id: `poi_${index + 1}`, name: settlement.name, kind: poiKinds[index % poiKinds.length], x: settlement.x, y: settlement.y, radius: 250 + index % 3 * 35 }));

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

  return { obstacles, chests, biomes, roads, pois };
}

function generateVehicles(ctx: any, obstacles: Obstacle[], pois: PointOfInterest[]): Vehicle[] {
  const vehicles: Vehicle[] = [];
  const specs: Array<{ kind: VehicleKind; count: number }> = [
    { kind: 'car', count: 8 }, { kind: 'truck', count: 4 }, { kind: 'bus', count: 2 }, { kind: 'boat', count: 3 },
  ];
  let serial = 1;
  for (const spec of specs) {
    for (let n = 0; n < spec.count; n += 1) {
      let point = { x: WORLD_W / 2, y: WORLD_H / 2 };
      let found = false;
      for (let attempt = 0; attempt < 70 && !found; attempt += 1) {
        if (spec.kind === 'boat') {
          const side = Math.floor(ctx.rng() * 4);
          const pad = 45 + ctx.rng() * 100;
          point = side === 0 ? { x: 80 + ctx.rng() * (WORLD_W - 160), y: pad }
            : side === 1 ? { x: 80 + ctx.rng() * (WORLD_W - 160), y: WORLD_H - pad }
            : side === 2 ? { x: pad, y: 80 + ctx.rng() * (WORLD_H - 160) }
            : { x: WORLD_W - pad, y: 80 + ctx.rng() * (WORLD_H - 160) };
          found = vehicles.every((v) => distanceSquared(v.x, v.y, point.x, point.y) > 140 * 140);
        } else {
          const poi = pois[Math.floor(ctx.rng() * Math.max(1, pois.length))];
          const cx = poi?.x ?? WORLD_W / 2; const cy = poi?.y ?? WORLD_H / 2;
          point = { x: clamp(cx + (ctx.rng() - 0.5) * 420, LAND_MARGIN + 60, WORLD_W - LAND_MARGIN - 60), y: clamp(cy + (ctx.rng() - 0.5) * 420, LAND_MARGIN + 60, WORLD_H - LAND_MARGIN - 60) };
          const radius = spec.kind === 'bus' ? 31 : spec.kind === 'truck' ? 27 : 23;
          found = !obstacles.some((o) => obstacleBlocksPoint(o, point.x, point.y, radius)) && vehicles.every((v) => distanceSquared(v.x, v.y, point.x, point.y) > 105 * 105);
        }
      }
      if (!found) continue;
      const maxHp = spec.kind === 'bus' ? 320 : spec.kind === 'truck' ? 250 : spec.kind === 'boat' ? 180 : 190;
      vehicles.push({ id: `vehicle_${serial++}`, kind: spec.kind, x: point.x, y: point.y, angle: ctx.rng() * TWO_PI, hp: maxHp, maxHp, fuel: 1000, maxFuel: 1000, driverId: null, passengers: [] });
    }
  }
  return vehicles;
}

function generateNpcs(ctx: any, obstacles: Obstacle[], pois: PointOfInterest[]): NPC[] {
  const npcs: NPC[] = [];
  const roles: NPCKind[] = ['merchant', 'guard', 'guard', 'scout', 'scout', 'guard', 'merchant', 'scout', 'guard', 'scout', 'merchant', 'scout'];
  const names = ['Milo', 'Ranger', 'Pip', 'Nora', 'Sage', 'Tess', 'Juniper', 'Rook', 'Clover', 'Ash', 'Marlow', 'Finn'];
  for (let i = 0; i < roles.length; i += 1) {
    const poi = pois[i % Math.max(1, pois.length)];
    const homeX = poi?.x ?? WORLD_W / 2; const homeY = poi?.y ?? WORLD_H / 2;
    let point = { x: homeX, y: homeY };
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const angle = ctx.rng() * TWO_PI; const distance = roles[i] === 'merchant' ? 80 + ctx.rng() * 65 : 100 + ctx.rng() * 150;
      const candidate = { x: clamp(homeX + Math.cos(angle) * distance, LAND_MARGIN + 32, WORLD_W - LAND_MARGIN - 32), y: clamp(homeY + Math.sin(angle) * distance, LAND_MARGIN + 32, WORLD_H - LAND_MARGIN - 32) };
      if (!obstacles.some((o) => obstacleBlocksPoint(o, candidate.x, candidate.y, 12))) { point = candidate; break; }
    }
    const maxHealth = roles[i] === 'guard' ? 100 : roles[i] === 'merchant' ? 65 : 45;
    npcs.push({ id: `npc_${i + 1}`, name: names[i], kind: roles[i], x: point.x, y: point.y, homeX, homeY, angle: 0, health: maxHealth, maxHealth, nextMoveFrame: 60 + Math.floor(ctx.rng() * 90), moveAngle: ctx.rng() * TWO_PI, attackCooldown: 0, alertUntil: 0 });
  }
  return npcs;
}

function vehicleRadius(vehicle: Vehicle): number { return vehicle.kind === 'bus' ? 30 : vehicle.kind === 'truck' ? 26 : vehicle.kind === 'boat' ? 25 : 22; }
function vehicleSeats(vehicle: Vehicle): number { return vehicle.kind === 'bus' ? 5 : vehicle.kind === 'truck' ? 3 : vehicle.kind === 'car' ? 2 : 4; }
function findVehicle(state: FortmoddState, id: string | null): Vehicle | undefined { return id ? state.vehicles.find((vehicle) => vehicle.id === id) : undefined; }

function vehiclePositionBlocked(state: FortmoddState, vehicle: Vehicle, x: number, y: number): boolean {
  const radius = vehicleRadius(vehicle);
  if (x < radius + 8 || y < radius + 8 || x > WORLD_W - radius - 8 || y > WORLD_H - radius - 8) return true;
  if (vehicle.kind !== 'boat' && (x < LAND_MARGIN + radius || y < LAND_MARGIN + radius || x > WORLD_W - LAND_MARGIN - radius || y > WORLD_H - LAND_MARGIN - radius)) return true;
  for (const obstacle of state.obstacles) {
    if (obstacle.kind === 'lake' && vehicle.kind === 'boat') continue;
    if (vehicle.kind === 'boat' && (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus' || obstacle.kind === 'bush' || obstacle.kind === 'farm' || obstacle.kind === 'crate')) continue;
    if (obstacleBlocksPoint(obstacle, x, y, radius)) return true;
  }
  for (const wall of state.walls) if (circleTouchesRect(x, y, radius, wall)) return true;
  for (const other of state.vehicles) if (other.id !== vehicle.id && distanceSquared(x, y, other.x, other.y) < (radius + vehicleRadius(other)) ** 2) return true;
  for (const player of Object.values(state.players)) {
    if (vehicle.passengers.includes(player.id) || vehicle.driverId === player.id || player.vehicleId) continue;
    if (player.eliminated || player.deadFrames > 0 || player.inPlane || player.parachuting) continue;
    if (distanceSquared(x, y, player.x, player.y) < (radius + PLAYER_R) ** 2) return true;
  }
  return false;
}

function updateVehicles(state: FortmoddState, ctx: any): void {
  const world = ctx.physics;
  for (const vehicle of state.vehicles) {
    if (vehicle.driverId) {
      const driver = state.players[vehicle.driverId];
      if (!driver || driver.eliminated || driver.deadFrames > 0 || driver.inPlane || driver.parachuting) {
        if (driver) driver.vehicleId = null;
        vehicle.driverId = vehicle.passengers.shift() ?? null;
        if (vehicle.driverId && state.players[vehicle.driverId]) state.players[vehicle.driverId].vehicleId = vehicle.id;
      }
    }
    const driver = vehicle.driverId ? state.players[vehicle.driverId] : undefined;
    const body = getRigidBody(world, vehicle.physicsBody);
    if (!driver || vehicle.fuel <= 0) {
      if (body) {
        const velocity = body.linvel();
        body.setLinvel({ x: velocity.x * 0.74, y: velocity.y * 0.74 }, true);
      }
    } else {
      const length = Math.hypot(driver.moveX, driver.moveY);
      const current = body ? body.linvel() : { x: 0, y: 0 };
      if (length > 0.05) {
        const weather = state.dynamicEvent;
        const inRain = !!weather && weather.phase === 'active' && (weather.kind === 'rain' || weather.kind === 'snowfall') && distanceSquared(vehicle.x, vehicle.y, weather.x, weather.y) < weather.radius * weather.radius;
        const speed = vehicle.kind === 'bus' ? 6.8 : vehicle.kind === 'truck' ? 8.0 : vehicle.kind === 'boat' ? 9.1 : 10.7;
        const targetX = driver.moveX / Math.max(1, length) * speed * 20 / PHYSICS_SCALE;
        const targetY = driver.moveY / Math.max(1, length) * speed * 20 / PHYSICS_SCALE;
        const accel = inRain ? 0.17 : vehicle.kind === 'boat' ? 0.29 : vehicle.kind === 'bus' ? 0.18 : 0.25;
        const dx = current.x + (targetX - current.x) * accel;
        const dy = current.y + (targetY - current.y) * accel;
        vehicle.angle = Math.atan2(driver.moveY / Math.max(1, length), driver.moveX / Math.max(1, length));
        if (body) {
          const turnBlend = inRain ? 0.18 : vehicle.kind === 'boat' ? 0.24 : 0.32;
          const priorAngle = body.rotation();
          let deltaAngle = ((vehicle.angle - priorAngle + Math.PI * 3) % (TWO_PI)) - Math.PI;
          body.setRotation(priorAngle + deltaAngle * turnBlend, true);
          body.setLinvel({ x: dx, y: dy }, true);
        }
        vehicle.fuel = Math.max(0, vehicle.fuel - (vehicle.kind === 'boat' ? 0.72 : 0.52));
      } else if (body) {
        const coasting = vehicle.kind === 'boat' ? 0.965 : 0.90;
        body.setLinvel({ x: current.x * coasting, y: current.y * coasting }, true);
      }
    }
    for (let i = vehicle.passengers.length - 1; i >= 0; i -= 1) {
      const passenger = state.players[vehicle.passengers[i]];
      if (!passenger || passenger.eliminated || passenger.deadFrames > 0) {
        if (passenger) passenger.vehicleId = null;
        vehicle.passengers.splice(i, 1);
      }
    }
    if (!vehicle.driverId && vehicle.passengers.length) {
      vehicle.driverId = vehicle.passengers.shift()!;
      const replacement = state.players[vehicle.driverId];
      if (replacement) { replacement.vehicleId = vehicle.id; replacement.x = vehicle.x; replacement.y = vehicle.y; }
    }
  }
}

function vehicleActorDistanceSquared(vehicle: Vehicle, x: number, y: number): number {
  const half = vehiclePhysicsHalfExtents(vehicle);
  const dx = x - vehicle.x;
  const dy = y - vehicle.y;
  const cosine = Math.cos(vehicle.angle);
  const sine = Math.sin(vehicle.angle);
  const localX = cosine * dx + sine * dy;
  const localY = -sine * dx + cosine * dy;
  const outsideX = Math.max(0, Math.abs(localX) - half.x);
  const outsideY = Math.max(0, Math.abs(localY) - half.y);
  return outsideX * outsideX + outsideY * outsideY;
}

/** Apply server-authoritative damage only for a genuine, high-speed vehicle impact. */
function applyVehicleImpactDamage(state: FortmoddState, ctx: any): void {
  for (const vehicle of state.vehicles) {
    const body = getRigidBody(ctx.physics, vehicle.physicsBody);
    if (!body) continue;

    // An unoccupied vehicle may still coast or be nudged by physics/player contact.
    // That should never turn walking up to a parked car into a damage source.
    const driverId = vehicle.driverId;
    const driver = driverId ? state.players[driverId] : undefined;
    if (!driver || driver.eliminated || driver.deadFrames > 0 || driver.vehicleId !== vehicle.id) continue;

    const velocity = body.linvel();
    const speedPixelsPerTick = Math.max(vehicle.impactSpeedPixelsPerTick ?? 0, Math.hypot(velocity.x, velocity.y) * PHYSICS_SCALE / 20);
    // Cars only hurt on clear momentum, not when creeping, stopping, or making light contact.
    if (speedPixelsPerTick < 6.0) continue;

    const cooldowns = vehicle.impactCooldowns ?? (vehicle.impactCooldowns = {});
    for (const key of Object.keys(cooldowns)) {
      if (ctx.frame - cooldowns[key] > 120) delete cooldowns[key];
    }
    const kindMultiplier = vehicle.kind === 'bus' ? 1.22 : vehicle.kind === 'truck' ? 1.12 : vehicle.kind === 'boat' ? 0.52 : 1;
    const impactDamage = Math.max(6, Math.round((6 + Math.min(12, Math.max(0, speedPixelsPerTick - 6.0) * 1.1)) * kindMultiplier));

    for (const id of Object.keys(state.players).sort()) {
      const target = state.players[id];
      if (target.eliminated || target.deadFrames > 0 || target.health <= 0 || target.inPlane || target.parachuting || target.vehicleId) continue;
      // Keep the damage zone close to the actual vehicle body, rather than hurting nearby actors.
      if (vehicleActorDistanceSquared(vehicle, target.x, target.y) > (PLAYER_R + 1.5) ** 2) continue;
      const key = `player:${id}`;
      if (ctx.frame - (cooldowns[key] ?? -10000) < 24) continue;
      cooldowns[key] = ctx.frame;
      damagePlayer(state, target, impactDamage, driverId ?? undefined, vehicle.x, vehicle.y);
    }

    for (const npc of state.npcs) {
      if (npc.health <= 0) continue;
      const npcRadius = npc.kind === 'merchant' ? 10.5 : 9.5;
      if (vehicleActorDistanceSquared(vehicle, npc.x, npc.y) > (npcRadius + 1.5) ** 2) continue;
      const key = `npc:${npc.id}`;
      if (ctx.frame - (cooldowns[key] ?? -10000) < 24) continue;
      cooldowns[key] = ctx.frame;
      damageNPC(state, npc, impactDamage);
    }
  }
}

function tryVehicleInteraction(state: FortmoddState, player: Player): boolean {
  const occupied = findVehicle(state, player.vehicleId);
  if (occupied) {
    if (occupied.driverId === player.id) {
      if (occupied.passengers.length) {
        const nextDriver = occupied.passengers.shift()!;
        occupied.driverId = nextDriver;
        if (state.players[nextDriver]) state.players[nextDriver].vehicleId = occupied.id;
      } else occupied.driverId = null;
    } else occupied.passengers = occupied.passengers.filter((id) => id !== player.id);
    player.vehicleId = null;
    let exited = false;
    for (let step = 0; step < 8 && !exited; step += 1) {
      const angle = occupied.angle + Math.PI + step * Math.PI / 4;
      const x = clamp(occupied.x + Math.cos(angle) * 46, LAND_MARGIN + PLAYER_R, WORLD_W - LAND_MARGIN - PLAYER_R);
      const y = clamp(occupied.y + Math.sin(angle) * 46, LAND_MARGIN + PLAYER_R, WORLD_H - LAND_MARGIN - PLAYER_R);
      if (!positionBlocked(state, x, y, PLAYER_R, player.id)) { player.x = x; player.y = y; exited = true; }
    }
    if (!exited) { player.x = occupied.x; player.y = occupied.y; }
    return true;
  }
  let nearest: Vehicle | undefined;
  let nearestD = 64 * 64;
  for (const vehicle of state.vehicles) {
    const d = distanceSquared(player.x, player.y, vehicle.x, vehicle.y);
    if (d < nearestD) { nearest = vehicle; nearestD = d; }
  }
  if (!nearest) return false;
  if (!nearest.driverId) nearest.driverId = player.id;
  else if (nearest.passengers.length + 1 < vehicleSeats(nearest) && !nearest.passengers.includes(player.id)) nearest.passengers.push(player.id);
  else return false;
  player.vehicleId = nearest.id;
  player.x = nearest.x; player.y = nearest.y;
  player.inPlane = false; player.parachuting = false;
  return true;
}

function nearestUsableVehicle(state: FortmoddState, player: Player): Vehicle | undefined {
  const occupied = findVehicle(state, player.vehicleId);
  if (occupied) return occupied;
  let best: Vehicle | undefined;
  let bestDistance = 92 * 92;
  for (const vehicle of state.vehicles) {
    const d = distanceSquared(player.x, player.y, vehicle.x, vehicle.y);
    if (d < bestDistance) { best = vehicle; bestDistance = d; }
  }
  return best;
}

function tryRepairVehicle(state: FortmoddState, player: Player): boolean {
  if (player.repairKits <= 0) return false;
  const vehicle = nearestUsableVehicle(state, player);
  if (!vehicle || vehicle.hp >= vehicle.maxHp) return false;
  vehicle.hp = Math.min(vehicle.maxHp, vehicle.hp + 45);
  player.repairKits -= 1;
  return true;
}

function tryRefuelVehicle(state: FortmoddState, player: Player): boolean {
  if (player.fuelCans <= 0) return false;
  const vehicle = nearestUsableVehicle(state, player);
  if (!vehicle || vehicle.fuel >= vehicle.maxFuel - 1) return false;
  vehicle.fuel = Math.min(vehicle.maxFuel, vehicle.fuel + 350);
  player.fuelCans -= 1;
  return true;
}

function beginHealing(player: Player): void {
  if (player.healingFrames > 0 || player.eliminated || player.deadFrames > 0 || player.vehicleId || player.inPlane || player.parachuting || player.health >= 100) return;
  if (player.medkits > 0) { player.healingKind = 'medkit'; player.healingFrames = 50; }
  else if (player.bandages > 0 && player.health <= 80) { player.healingKind = 'bandage'; player.healingFrames = 25; }
}

function updateHealing(player: Player, state: FortmoddState): void {
  if (player.useHeal && !player.prevUseHeal) beginHealing(player);
  if (player.healingFrames <= 0 || !player.healingKind) return;
  const isMoving = Math.abs(player.moveX) + Math.abs(player.moveY) > 0.12;
  if (isMoving || player.fire || player.vehicleId || player.inPlane || player.parachuting || player.lastDamageFrame === state.frame) {
    player.healingFrames = 0;
    player.healingKind = null;
    return;
  }
  player.healingFrames -= 1;
  if (player.healingFrames > 0) return;
  if (player.healingKind === 'medkit' && player.medkits > 0) {
    player.medkits -= 1;
    player.health = Math.min(100, player.health + 55);
  } else if (player.healingKind === 'bandage' && player.bandages > 0) {
    player.bandages -= 1;
    player.health = Math.min(100, player.health + 22);
  }
  player.healingKind = null;
}

function tryMerchantInteraction(state: FortmoddState, player: Player): boolean {
  let merchant: NPC | undefined;
  let nearestD = 54 * 54;
  for (const npc of state.npcs) {
    if (npc.kind !== 'merchant') continue;
    const d = distanceSquared(player.x, player.y, npc.x, npc.y);
    if (d < nearestD) { merchant = npc; nearestD = d; }
  }
  if (!merchant || player.coins < 10) return false;
  player.coins -= 10;
  player.health = Math.min(100, player.health + 35);
  player.shield = Math.min(100, player.shield + 25);
  return true;
}

function updateNPCs(state: FortmoddState, ctx: any, playerIds: string[]): void {
  for (let index = 0; index < state.npcs.length; index += 1) {
    const npc = state.npcs[index];
    if (npc.health <= 0 || npc.kind === 'merchant' || (ctx.frame + index) % 3 !== 0) continue;
    let nearest: Player | undefined;
    let nearestDist = Number.POSITIVE_INFINITY;
    const remembered = npc.alertTargetId ? state.players[npc.alertTargetId] : undefined;
    if (remembered && (npc.alertedUntilFrame ?? 0) >= ctx.frame && !remembered.eliminated && remembered.deadFrames === 0 && !remembered.inPlane && !remembered.parachuting && !remembered.vehicleId) {
      const d = distanceSquared(remembered.x, remembered.y, npc.x, npc.y);
      if (d < 720 * 720) { nearest = remembered; nearestDist = d; }
    }
    for (const id of playerIds) {
      const player = state.players[id];
      if (!player || player.eliminated || player.deadFrames > 0 || player.inPlane || player.parachuting || player.vehicleId) continue;
      const d = distanceSquared(player.x, player.y, npc.x, npc.y);
      if (d < nearestDist) { nearest = player; nearestDist = d; }
    }
    let moveX = 0; let moveY = 0;
    const alerted = (npc.alertedUntilFrame ?? 0) >= ctx.frame;
    if (npc.kind === 'guard' && nearest && nearestDist < (alerted ? 720 * 720 : 240 * 240)) {
      const dx = nearest.x - npc.x; const dy = nearest.y - npc.y; const dist = Math.max(1, Math.sqrt(nearestDist));
      npc.angle = Math.atan2(dy, dx); npc.alertUntil = ctx.frame + 90;
      if (dist > 54) { moveX = dx / dist; moveY = dy / dist; }
      if (dist < 48 && npc.attackCooldown <= 0) { damagePlayer(state, nearest, 5, undefined, npc.x, npc.y); npc.attackCooldown = 40; }
    } else {
      if (nearest && npc.kind === 'scout' && nearestDist < ((npc.alertedUntilFrame ?? 0) >= ctx.frame ? 500 * 500 : 180 * 180)) {
        const dx = npc.x - nearest.x; const dy = npc.y - nearest.y; const dist = Math.max(1, Math.sqrt(nearestDist));
        moveX = dx / dist; moveY = dy / dist; npc.angle = Math.atan2(moveY, moveX);
      } else if (state.roundFrame >= STORM_START_FRAME && distanceSquared(npc.x, npc.y, state.storm.x, state.storm.y) > state.storm.radius * state.storm.radius) {
        const dx = state.storm.x - npc.x; const dy = state.storm.y - npc.y; const dist = Math.max(1, Math.hypot(dx, dy)); moveX = dx / dist; moveY = dy / dist; npc.angle = Math.atan2(moveY, moveX);
      } else {
        if (ctx.frame >= npc.nextMoveFrame) { npc.moveAngle += (ctx.rng() - 0.5) * 1.4; npc.nextMoveFrame = ctx.frame + 45 + Math.floor(ctx.rng() * 100); }
        const homeDistance = distanceSquared(npc.x, npc.y, npc.homeX, npc.homeY);
        if (homeDistance > 180 * 180) npc.moveAngle = Math.atan2(npc.homeY - npc.y, npc.homeX - npc.x);
        moveX = Math.cos(npc.moveAngle); moveY = Math.sin(npc.moveAngle);
        npc.angle = npc.moveAngle;
      }
    }
    if (npc.attackCooldown > 0) npc.attackCooldown -= 1;
    const speed = npc.kind === 'guard' ? 1.45 : 1.85;
    const moveLength = Math.hypot(moveX, moveY);
    const nx = npc.x + moveX / Math.max(1, moveLength) * speed;
    const ny = npc.y + moveY / Math.max(1, moveLength) * speed;
    const body = getRigidBody(ctx.physics, npc.physicsBody);
    if (moveLength > 0.01 && !positionBlocked(state, nx, ny, 10, `npc_${npc.id}`, playerIds, true)) {
      if (body) body.setLinvel({ x: moveX / Math.max(1, moveLength) * speed * 20 / PHYSICS_SCALE, y: moveY / Math.max(1, moveLength) * speed * 20 / PHYSICS_SCALE }, true);
    } else if (moveLength > 0.01) {
      if (body) body.setLinvel({ x: 0, y: 0 }, true);
      npc.moveAngle += Math.PI * 0.63;
    } else if (body) {
      body.setLinvel({ x: 0, y: 0 }, true);
    }
  }
}

function damageNPC(state: FortmoddState, npc: NPC, amount: number, attackerId?: string): void {
  if (npc.health <= 0) return;
  if (attackerId && state.players[attackerId] && !state.players[attackerId].eliminated) {
    npc.alertTargetId = attackerId;
    npc.alertedUntilFrame = state.frame + 220;
    npc.alertUntil = state.frame + 220;
  }
  npc.health = Math.max(0, npc.health - amount);
  if (npc.health > 0) return;
  if (npc.kind === 'guard') spawnLoot(state, npc.x, npc.y, 'ammo_box', 28);
  else if (npc.kind === 'scout') spawnLoot(state, npc.x, npc.y, 'health_pack', 25);
  else spawnLoot(state, npc.x, npc.y, 'coin', 12);
  for (let i = 0; i < 3; i += 1) state.debris.push({ id: makeId(state, 'npc_debris'), x: npc.x, y: npc.y, vx: Math.cos(i * 2.1) * 2, vy: Math.sin(i * 2.1) * 2, life: 12, maxLife: 12, color: npc.kind === 'guard' ? '#c9d8a7' : '#e6cfa1', size: 3, angle: i, spin: 0.08 });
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

function stormRadiusAt(roundFrame: number): number {
  // Four readable contractions separated by short regroup windows.
  const stages = [
    { start: 600, end: 1400, from: 3800, to: 2800 },
    { start: 1800, end: 2800, from: 2800, to: 1800 },
    { start: 3100, end: 4100, from: 1800, to: 900 },
    { start: 4400, end: 5400, from: 900, to: 220 },
  ];
  if (roundFrame < stages[0].start) return 3800;
  for (const stage of stages) {
    if (roundFrame < stage.start) {
      const prior = [...stages].reverse().find((candidate) => candidate.end <= roundFrame);
      return prior ? prior.to : 3800;
    }
    if (roundFrame <= stage.end) {
      const progress = (roundFrame - stage.start) / Math.max(1, stage.end - stage.start);
      return stage.from + (stage.to - stage.from) * progress;
    }
  }
  if (roundFrame < ROUND_DURATION_FRAMES) return 220;
  return Math.max(0, 220 - (roundFrame - ROUND_DURATION_FRAMES) * 0.18);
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
    useHeal: false, prevUseHeal: false, ping: false, prevPing: false, repair: false, prevRepair: false, refuel: false, prevRefuel: false,
    healingFrames: 0, healingKind: null, bandages: 0, medkits: 0, repairKits: 0, fuelCans: 0, lastPingFrame: -1000,
    health: 100,
    shield: 0,
    lastAttackerId: null,
    lastDamageCritical: false,
    roundSurvivalFrames: 0, roundLootCollected: 0, roundDamageTaken: 0,
    deadFrames: 0,
    kills: 0,
    deaths: 0,
    damageDealt: 0,
    wins: state.winsById[id] ?? 0,
    colorIndex: chooseColorIndex(state, id),
    wood: 50,
    weapons: [{ type: 'pistol', ammo: 12, reserve: 60 }, null, null],
    vehicleId: null,
    physicsBody: null,
    activeSlot: 0,
    cooldown: 0,
    reloadFrames: 0,
    reloading: false,
    aiNavPath: [], aiNavWaypointIndex: 0, aiNavUpdatedFrame: -10000, aiSteerX: 0, aiSteerY: 0,
  };
}

function syncBots(state: FortmoddState, ctx: any): void {
  const desired = desiredBotCount(humanPlayerCount(state));
  const desiredIds: string[] = BOT_DEFINITIONS.slice(0, desired).map((bot) => bot.id);
  const removedBotIds: string[] = [];

  const currentBotIds = Object.keys(state.players).filter((id) => state.players[id].isBot).sort();
  for (const id of currentBotIds) {
    if (!desiredIds.includes(id)) {
      destroyPlayerPhysicsBody(state.players[id], ctx.physics);
      delete state.players[id];
      delete state.careerTrackers[id];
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
    bot.ping = false; bot.repair = false; bot.refuel = false;
    if ((bot.healingFrames ?? 0) > 0) { bot.moveX = 0; bot.moveY = 0; bot.fire = false; bot.useHeal = false; bot.pickup = false; continue; }
    if (bot.health <= 52 && ((bot.medkits ?? 0) > 0 || ((bot.bandages ?? 0) > 0 && bot.health <= 78))) {
      bot.moveX = 0; bot.moveY = 0; bot.fire = false; bot.pickup = false; bot.useHeal = true;
      continue;
    }
    bot.useHeal = false;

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
        const routeDirection = findBotNavDirection(state, bot, targetPlayer.x, targetPlayer.y, ctx.frame, `combat:${targetPlayer.id}`);
        const steeredDirection = steerBotWithYuka(bot, routeDirection);
        bot.moveX = steeredDirection.x;
        bot.moveY = steeredDirection.y;
      } else {
        // Reset seek momentum in close combat so existing strafe/retreat behavior remains responsive.
        bot.aiSteerX = 0;
        bot.aiSteerY = 0;
        if (distance < 115) {
          const strafe = ((ctx.frame + index * 13) % 80) < 40 ? 1 : -1;
          bot.moveX = (-dx / distance) + (-dy / distance) * strafe * 0.65;
          bot.moveY = (-dy / distance) + (dx / distance) * strafe * 0.65;
        } else {
          const strafe = ((ctx.frame + index * 13) % 90) < 45 ? 1 : -1;
          bot.moveX = (-dy / distance) * strafe;
          bot.moveY = (dx / distance) * strafe;
        }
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
      bot.aiSteerX = 0;
      bot.aiSteerY = 0;
    } else {
      const routeDirection = findBotNavDirection(state, bot, targetX, targetY, ctx.frame);
      const steeredDirection = steerBotWithYuka(bot, routeDirection);
      bot.moveX = steeredDirection.x;
      bot.moveY = steeredDirection.y;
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
  state.pings = [];
  for (const player of Object.values(state.players)) player.vehicleId = null;
  const map = createMap(ctx);
    state.obstacles = map.obstacles;
    state.biomes = map.biomes;
    state.roads = map.roads;
    state.pois = map.pois;
    state.vehicles = generateVehicles(ctx, map.obstacles, map.pois);
    state.npcs = generateNpcs(ctx, map.obstacles, map.pois);
    state.physicsProps = generatePhysicsProps(ctx, map.obstacles, map.pois);
    state.cityDevices = generateCityDevices(ctx, map.pois, map.obstacles);
    state.physicsDiagnostics = { bodyCount: 0, dynamicBodies: 0, staticBodies: 0, activeActors: 0, vehicles: 0, npcs: 0, physicsProps: 0, physicalDebris: 0, updatedFrame: ctx.frame };
    state.chests = map.chests;
  state.walls = [];
  state.loot = [];
  state.bullets = [];
  state.explosions = [];
  state.debris = [];
  state.fallenTrees = [];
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
    player.aiNavPath = []; player.aiNavWaypointIndex = 0; player.aiNavUpdatedFrame = -10000; player.aiNavGeometryKey = undefined;
    player.aiNavTargetTileX = undefined; player.aiNavTargetTileY = undefined; player.aiNavTargetKey = undefined; player.aiSteerX = 0; player.aiSteerY = 0;
    player.aim = 0;
    player.moveX = 0; player.moveY = 0;
    player.fire = false; player.build = false; player.buildConfirm = false; player.pickup = false; player.reloadRequest = false; player.drop = false;
    player.slot1 = false; player.slot2 = false; player.slot3 = false; player.jump = false; player.prevJump = false;
    player.prevBuild = false; player.prevBuildConfirm = false; player.prevPickup = false; player.prevReload = false; player.prevDrop = false;
    player.prevSlot1 = false; player.prevSlot2 = false; player.prevSlot3 = false;
    player.useHeal = false; player.prevUseHeal = false; player.ping = false; player.prevPing = false; player.repair = false; player.prevRepair = false; player.refuel = false; player.prevRefuel = false;
    player.healingFrames = 0; player.healingKind = null; player.bandages = 0; player.medkits = 0; player.repairKits = 0; player.fuelCans = 0; player.lastPingFrame = -1000;
    player.roundSurvivalFrames = 0; player.roundLootCollected = 0; player.roundDamageTaken = 0;
    player.health = 100; player.shield = 0; player.lastAttackerId = null; player.lastDamageCritical = false; player.lastDamageX = undefined; player.lastDamageY = undefined; player.lastDamageFrame = undefined; player.deadFrames = 0; player.eliminated = false;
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

function baseLootRarity(type: Loot['type']): LootRarity {
  if (type === 'energy_blaster') return 'legendary';
  if (type === 'sniper' || type === 'minigun' || type === 'launcher') return 'epic';
  if (type === 'dmr' || type === 'heavy_pistol' || type === 'storm_guard' || type === 'magnet' || type === 'speed_boost' || type === 'grenade') return 'rare';
  if (type === 'rifle' || type === 'carbine' || type === 'shotgun' || type === 'burst' || type === 'big_shield' || type === 'health_pack' || type === 'medkit' || type === 'repair_kit' || type === 'fuel_can') return 'uncommon';
  if (type === 'bandage') return 'common';
  return 'common';
}
function rollLootRarity(ctx: any, type: Loot['type']): LootRarity {
  const base = baseLootRarity(type);
  const ladder: LootRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const index = ladder.indexOf(base);
  // A small randomized upgrade makes otherwise identical chests feel different without overpowering loot.
  if (index < ladder.length - 1 && ctx.rng() < 0.10) return ladder[index + 1];
  if (index > 0 && ctx.rng() < 0.045) return ladder[index - 1];
  return base;
}
function spawnLoot(state: FortmoddState, x: number, y: number, type: Loot['type'], amount = 1): void {
  state.loot.push({ id: makeId(state, 'loot'), x, y, type, amount, rarity: baseLootRarity(type) });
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
  // Standard chests favor useful/common loot; high-end weapons stay exciting rather than routine.
  const weightedChoices: Array<[Loot['type'], number]> = [
    ['rifle', 10], ['carbine', 9], ['shotgun', 8], ['smg', 9], ['burst', 8], ['heavy_pistol', 6],
    ['dmr', 5], ['sniper', 2], ['minigun', 1], ['launcher', 1], ['energy_blaster', 1], ['grenade', 4],
    ['shield', 10], ['big_shield', 4], ['medkit', 6], ['health_pack', 8], ['bandage', 8],
    ['repair_kit', 4], ['fuel_can', 4], ['wood', 6], ['ammo_box', 8], ['speed_boost', 3],
    ['storm_guard', 3], ['coin', 6], ['magnet', 2],
  ];
  const totalWeight = weightedChoices.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = ctx.rng() * totalWeight;
  for (const [type, weight] of weightedChoices) {
    roll -= weight;
    if (roll < 0) return type;
  }
  return 'ammo_box';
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
    state.loot.push({ id: makeId(state, 'event_loot'), x, y, type, amount, rarity: rollLootRarity(ctx, type), ...(weaponAmmo ?? {}) });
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
  if (roll < 0.27) {
    kind = 'supply_drop';
    radius = 120;
    duration = 1000;
    phase = 'incoming';
    landFrame = state.roundFrame + 200; // 10-second approach with a visible parachute marker.
  } else if (roll < 0.41) {
    kind = 'elite_cache';
    radius = 145;
    duration = 800;
    phase = 'incoming';
    landFrame = state.roundFrame + 180; // Special purple cache becomes a contested objective after 9 seconds.
  } else if (roll < 0.63) {
    kind = 'loot_surge';
    radius = 250;
    duration = 700;
    spawnEventLoot(state, ctx, point.x, point.y, 10, radius);
  } else if (roll < 0.82) {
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
    const weatherRoll = ctx.rng();
    if (weatherRoll < 0.34) {
      const desiredBiome = ctx.rng() < 0.5 ? 'desert' : 'snow';
      point = findEventPointInBiome(state, ctx, desiredBiome);
      kind = desiredBiome === 'snow' ? 'snowfall' : 'sandstorm';
      radius = 760;
      duration = 760;
    } else if (weatherRoll < 0.58) {
      kind = 'rain';
      radius = 980;
      duration = 720;
      point = findDynamicEventPoint(state, ctx);
    } else if (weatherRoll < 0.78) {
      kind = 'fog';
      radius = 720;
      duration = 640;
      point = findDynamicEventPoint(state, ctx);
    } else {
      kind = 'lightning_storm';
      radius = 880;
      duration = 680;
      point = findDynamicEventPoint(state, ctx);
    }
  }
  state.dynamicEvent = {
    id: makeId(state, 'event'), kind, x: point.x, y: point.y, radius,
    startFrame: state.roundFrame, landFrame, endFrame: (kind === 'supply_drop' || kind === 'elite_cache' ? landFrame : state.roundFrame) + duration,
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
    if ((event.kind === 'supply_drop' || event.kind === 'elite_cache') && event.phase === 'incoming' && state.roundFrame >= event.landFrame) {
      event.phase = 'active';
      event.endFrame = state.roundFrame + 800;
      event.chestId = makeId(state, event.kind === 'elite_cache' ? 'elite_chest' : 'supply_chest');
      state.chests.push({ id: event.chestId, x: event.x, y: event.y, kind: event.kind === 'elite_cache' ? 'elite' : 'supply' });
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
      rarity: loot.rarity ?? baseLootRarity(loot.type),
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
  if (loot.type === 'medkit') {
    if (player.medkits >= 3) return false;
    player.medkits += 1;
    return true;
  }
  if (loot.type === 'bandage') {
    if (player.bandages >= 5) return false;
    player.bandages += 1;
    return true;
  }
  if (loot.type === 'health_pack') {
    if (player.health >= 100) return false;
    player.health = Math.min(100, player.health + Math.min(60, loot.amount));
    return true;
  }
  if (loot.type === 'repair_kit') {
    if (player.repairKits >= 3) return false;
    player.repairKits += 1;
    return true;
  }
  if (loot.type === 'fuel_can') {
    if (player.fuelCans >= 3) return false;
    player.fuelCans += 1;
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
  if (loot.type === 'medkit') return player.medkits < 3;
  if (loot.type === 'bandage') return player.bandages < 5;
  if (loot.type === 'health_pack') return player.health < 100;
  if (loot.type === 'repair_kit') return player.repairKits < 3;
  if (loot.type === 'fuel_can') return player.fuelCans < 3;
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
    rarity: weapon.rarity ?? baseLootRarity(weapon.type),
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
    if (!canCollectLoot(player, loot, ctx.frame)) continue;
    const d = distanceSquared(player.x, player.y, loot.x, loot.y);
    if (d < nearestLootDist) {
      nearestLootDist = d;
      nearestLootIndex = i;
    }
  }

  if (nearestChestIndex >= 0 && nearestChestDist <= nearestLootDist) {
    const chest = state.chests.splice(nearestChestIndex, 1)[0];
    if (chest.kind === 'supply') {
      // Supply drops spill a varied bundle; the golden beacon makes the contest visible from far away.
      spawnEventLoot(state, ctx, chest.x, chest.y, 5, 76);
    } else if (chest.kind === 'elite') {
      const eliteTypes: Array<WeaponType | 'big_shield' | 'health_pack' | 'medkit' | 'bandage' | 'repair_kit' | 'fuel_can' | 'ammo_box' | 'storm_guard' | 'magnet'> = [
        'sniper', 'dmr', 'minigun', 'launcher', 'energy_blaster', 'big_shield', 'health_pack', 'medkit', 'bandage', 'repair_kit', 'fuel_can', 'ammo_box', 'storm_guard', 'magnet',
      ];
      for (let index = 0; index < 6; index += 1) {
        const type = eliteTypes[Math.floor(ctx.rng() * eliteTypes.length)];
        const angle = ctx.rng() * TWO_PI;
        const distance = Math.sqrt(ctx.rng()) * 78;
        const x = clamp(chest.x + Math.cos(angle) * distance, LAND_MARGIN + 24, WORLD_W - LAND_MARGIN - 24);
        const y = clamp(chest.y + Math.sin(angle) * distance, LAND_MARGIN + 24, WORLD_H - LAND_MARGIN - 24);
        const amount = type === 'big_shield' ? 50 : type === 'health_pack' ? 60 : type === 'ammo_box' ? 80 : type === 'storm_guard' || type === 'magnet' ? 1 : 1;
        const weaponAmmo = isWeaponType(type) ? startingWeaponAmmo(type) : undefined;
        const epic = type === 'energy_blaster' || type === 'minigun' || type === 'launcher' || type === 'sniper';
        state.loot.push({ id: makeId(state, 'elite_loot'), x, y, type, amount, rarity: epic ? 'epic' : 'rare', ...(weaponAmmo ?? {}) });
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
        rarity: rollLootRarity(ctx, type),
        ...(weaponAmmo ?? {}),
      };
      // Every chest reward appears on the floor. Players and bots need a separate interaction to collect it.
      state.loot.push(item);
    }
    if ((chest.kind === 'supply' || chest.kind === 'elite') && state.dynamicEvent?.chestId === chest.id) {
      state.dynamicEvent.endFrame = Math.min(state.dynamicEvent.endFrame, state.roundFrame + 60);
    }
    return;
  }

  if (nearestLootIndex >= 0) {
    const loot = state.loot[nearestLootIndex];
    if (equipLoot(player, loot)) {
      state.loot.splice(nearestLootIndex, 1);
      player.roundLootCollected = (player.roundLootCollected ?? 0) + 1;
    }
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

function damagePlayer(state: FortmoddState, target: Player, amount: number, attackerId?: string, sourceX?: number, sourceY?: number, critical = false): void {
  // Parachuting actors are fully damage-immune until the authoritative landing transition.
  // Keep this guard at the central damage entry point so weapons, explosions, storm ticks,
  // NPC attacks, and vehicle impacts cannot alter health, shields, stats, or kill attribution.
  if (target.eliminated || target.deadFrames > 0 || target.parachuting) return;
  const sourcePlayer = attackerId ? state.players[attackerId] : undefined;
  target.lastAttackerId = sourcePlayer && sourcePlayer.id !== target.id ? sourcePlayer.id : null;
  target.lastDamageCritical = critical;
  if (sourcePlayer && sourcePlayer.id !== target.id) {
    target.lastDamageX = sourcePlayer.x; target.lastDamageY = sourcePlayer.y;
  } else if (Number.isFinite(sourceX) && Number.isFinite(sourceY)) {
    target.lastDamageX = sourceX; target.lastDamageY = sourceY;
  }
  const effectiveDamage = Math.min(Math.max(0, target.shield) + Math.max(0, target.health), Math.max(0, amount));
  target.roundDamageTaken = (target.roundDamageTaken ?? 0) + effectiveDamage;
  target.lastDamageFrame = state.frame;
  target.healingFrames = 0;
  target.healingKind = null;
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
  if (target.vehicleId) {
    const vehicle = findVehicle(state, target.vehicleId);
    if (vehicle) {
      if (vehicle.driverId === target.id) { vehicle.driverId = vehicle.passengers.shift() ?? null; if (vehicle.driverId && state.players[vehicle.driverId]) state.players[vehicle.driverId].vehicleId = vehicle.id; }
      else vehicle.passengers = vehicle.passengers.filter((id) => id !== target.id);
    }
    target.vehicleId = null;
  }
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
  if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus' || obstacle.kind === 'bush') {
    const radius = obstacle.r ?? (obstacle.kind === 'bush' ? 13 : 14);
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
    : obstacle.kind === 'cactus' || obstacle.kind === 'bush' ? '#438651'
    : obstacle.kind === 'crate' ? '#b8844e'
    : obstacle.kind === 'ruins' ? '#958b79' : '#b98d60';
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TWO_PI + ((obstacle.x + obstacle.y) % 29) * 0.01;
    const speed = 1.1 + (i % 4) * 0.42;
    const life = 18 + (i % 5) * 2;
    const piece: Debris = {
      id: makeId(state, 'debris'), x, y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life, maxLife: life, color,
      size: 3 + (i % 3) * 1.5, angle, spin: (i % 2 === 0 ? 1 : -1) * (0.06 + (i % 3) * 0.02),
    };
    if (i < 2 && state.debris.filter((debris) => debris.physicsBody !== undefined).length < 28) piece.physicsBody = null;
    state.debris.push(piece);
  }
}

function applyBuildingPartDamage(state: FortmoddState, obstacle: Obstacle, amount: number, hitX: number, hitY: number): void {
  const components = buildingWallComponents(obstacle);
  if (components.length === 0) {
    obstacle.hp = 0;
    applyObstacleDamage(state, obstacle, 1, hitX, hitY);
    return;
  }
  const hit = components.find(({ rect }) => hitX >= rect.x - 2 && hitX <= rect.x + rect.w + 2 && hitY >= rect.y - 2 && hitY <= rect.y + rect.h + 2)
    ?? [...components].sort((a, b) => distanceSquared(hitX, hitY, a.rect.x + a.rect.w / 2, a.rect.y + a.rect.h / 2) - distanceSquared(hitX, hitY, b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2))[0];
  if (!obstacle.partMaxHp || !obstacle.partHp) {
    const count = Math.max(...components.map((item) => item.index)) + 1;
    const base = obstacle.maxHp ?? obstacleMaxHp(obstacle);
    obstacle.partMaxHp = Array.from({ length: count }, (_, index) => Math.max(index < 5 ? 58 : 34, Math.round(base * (index < 5 ? 0.23 : 0.12))));
    obstacle.partHp = [...obstacle.partMaxHp];
    obstacle.destroyedParts = [];
  }
  obstacle.partHp[hit.index] = Math.max(0, (obstacle.partHp[hit.index] ?? obstacle.partMaxHp[hit.index] ?? amount) - amount);
  if (obstacle.partHp[hit.index] <= 0) {
    obstacle.destroyedParts ??= [];
    if (!obstacle.destroyedParts.includes(hit.index)) obstacle.destroyedParts.push(hit.index);
  }
  // Overall structural integrity falls more slowly than a single wall part, allowing
  // openings to be created without instantly deleting the entire building.
  obstacle.hp = Math.max(0, (obstacle.hp ?? obstacleMaxHp(obstacle)) - Math.max(1, Math.round(amount * 0.42)));
  const exteriorDestroyed = [0, 1, 2, 3, 4].every((index) => (obstacle.destroyedParts ?? []).includes(index));
  if (obstacle.hp <= 0 || exteriorDestroyed) {
    obstacle.hp = 0;
    applyObstacleDamage(state, obstacle, 1, hitX, hitY);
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
  if (destroyed.kind === 'tree') {
    const radius = destroyed.r ?? 20;
    const angle = ((destroyed.x * 0.013 + destroyed.y * 0.007) % TWO_PI + TWO_PI) % TWO_PI;
    state.fallenTrees.push({ id: makeId(state, 'fallen_tree'), x: destroyed.x, y: destroyed.y, angle, length: radius * 3.1, radius: Math.max(7, radius * 0.42), life: 120, maxLife: 120 });
  }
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
  } else if (destroyed.kind === 'rock') {
    spawnLoot(state, destroyed.x, destroyed.y, 'ammo', 12);
  } else if (destroyed.kind === 'cactus') {
    spawnLoot(state, destroyed.x, destroyed.y, 'coin', 1);
  } else if (destroyed.kind === 'bush') {
    spawnLoot(state, destroyed.x, destroyed.y, 'wood', 2);
  }
}

function damagePhysicsProp(state: FortmoddState, prop: PhysicsProp, amount: number): void {
  prop.hp = Math.max(0, prop.hp - amount);
  if (prop.hp > 0) return;
  state.physicsProps = state.physicsProps.filter((candidate) => candidate.id !== prop.id);
  const color = prop.kind === 'barrel' ? '#6d7e83' : '#b8844e';
  for (let i = 0; i < 5; i += 1) {
    const angle = i * TWO_PI / 5;
    const size = 3 + i % 3;
    const debris: Debris = { id: makeId(state, 'prop_debris'), x: prop.x, y: prop.y, vx: Math.cos(angle) * (1.4 + i * 0.12), vy: Math.sin(angle) * (1.4 + i * 0.12), life: 20 + i % 4, maxLife: 20 + i % 4, color, size, angle, spin: (i % 2 ? -1 : 1) * 0.12 };
    if (state.debris.filter((piece) => piece.physicsBody !== undefined).length < 28 && i < 2) debris.physicsBody = null;
    state.debris.push(debris);
  }
  spawnLoot(state, prop.x, prop.y, prop.kind === 'barrel' ? 'ammo_box' : 'wood', prop.kind === 'barrel' ? 18 : 5);
}

function updateDebris(state: FortmoddState): void {
  for (const piece of state.debris) {
    if (piece.physicsBody === undefined) {
      piece.x += piece.vx;
      piece.y += piece.vy;
      piece.vx *= 0.92;
      piece.vy *= 0.92;
      piece.angle += piece.spin;
    }
    piece.life -= 1;
  }  state.debris = state.debris.filter((piece) => piece.life > 0);
  for (const tree of state.fallenTrees) tree.life -= 1;
  state.fallenTrees = state.fallenTrees.filter((tree) => tree.life > 0);
}

function explodeAt(state: FortmoddState, owner: string, x: number, y: number, radius: number, damage: number, playerIds?: string[], critical = false): void {
  state.explosions.push({ id: makeId(state, 'explosion'), owner, x, y, radius, life: 10, maxLife: 10 });
  const orderedPlayerIds = playerIds ?? Object.keys(state.players).sort();
  for (const id of orderedPlayerIds) {
    const player = state.players[id];
    if (!player || player.eliminated || player.deadFrames > 0 || player.health <= 0) continue;
    const distance = Math.sqrt(distanceSquared(x, y, player.x, player.y));
    if (distance <= radius) damagePlayer(state, player, Math.max(8, Math.round(damage * (1 - distance / radius * 0.52))), owner, x, y, critical);
  }
  for (const vehicle of state.vehicles) {
    const distance = Math.sqrt(distanceSquared(x, y, vehicle.x, vehicle.y));
    if (distance <= radius) vehicle.hp -= Math.max(1, Math.round(damage * (1 - distance / Math.max(1, radius) * 0.5)));
  }
  for (const npc of [...state.npcs]) {
    const distance = Math.sqrt(distanceSquared(x, y, npc.x, npc.y));
    if (distance <= radius) damageNPC(state, npc, Math.max(1, Math.round(damage * (1 - distance / Math.max(1, radius) * 0.5))), owner);
  }
  for (const prop of [...state.physicsProps]) {
    const d = distanceSquared(x, y, prop.x, prop.y);
    if (d <= (radius + prop.size) * (radius + prop.size)) damagePhysicsProp(state, prop, Math.max(1, Math.round(damage * (1 - Math.sqrt(d) / Math.max(1, radius) * 0.5))));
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
  for (const vehicle of state.vehicles) {
    const radius = vehicleRadius(vehicle);
    if (distanceSquared(bullet.x, bullet.y, vehicle.x, vehicle.y) <= (radius + 2) * (radius + 2)) {
      vehicle.hp -= bullet.damage;
      bullet.life = 0;
      if (bullet.explosionRadius) explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
      return;
    }
  }
  for (const prop of [...state.physicsProps]) {
    const close = prop.kind === 'barrel'
      ? distanceSquared(bullet.x, bullet.y, prop.x, prop.y) <= (prop.size + 3) ** 2
      : bullet.x >= prop.x - prop.size && bullet.x <= prop.x + prop.size && bullet.y >= prop.y - prop.size && bullet.y <= prop.y + prop.size;
    if (close) {
      damagePhysicsProp(state, prop, bullet.damage);
      bullet.life = 0;
      if (bullet.explosionRadius) explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
      return;
    }
  }
  // Shots pass through soft bushes, but still wear them down over several hits.
  for (const shrub of [...state.obstacles]) {
    if (shrub.kind !== 'bush') continue;
    const radius = (shrub.r ?? 13) + 2;
    if (distanceSquared(bullet.x, bullet.y, shrub.x, shrub.y) <= radius * radius) {
      applyObstacleDamage(state, shrub, Math.max(1, Math.round(bullet.damage * 0.7)), bullet.x, bullet.y);
    }
  }
  for (const obstacle of state.obstacles) {
    if (bulletHitsObstacle(bullet, obstacle)) {
      if (bullet.explosionRadius) {
        explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
      } else if (obstacle.kind === 'building') {
        applyBuildingPartDamage(state, obstacle, bullet.damage, bullet.x, bullet.y);
      } else {
        applyObstacleDamage(state, obstacle, bullet.damage, bullet.x, bullet.y);
      }
      bullet.life = 0;
      return;
    }
  }
  for (const npc of [...state.npcs]) {
    if (npc.health <= 0) continue;
    if (distanceSquared(bullet.x, bullet.y, npc.x, npc.y) <= 15 * 15) {
      if (bullet.explosionRadius) explodeAt(state, bullet.owner, bullet.x, bullet.y, bullet.explosionRadius, bullet.damage, playerIds);
      else damageNPC(state, npc, bullet.damage * (bullet.critical ? 1.5 : 1), bullet.owner);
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
      else damagePlayer(state, target, bullet.damage * (bullet.critical ? 1.5 : 1), bullet.owner, bullet.x, bullet.y, !!bullet.critical);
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
      vx, vy, damage: Math.round(stats.damage * ({ common: 1, uncommon: 1.04, rare: 1.08, epic: 1.12, legendary: 1.16 }[weapon.rarity ?? 'common'])), life: 46,
      critical: weapon.type !== 'launcher' && weapon.type !== 'grenade' && ctx.rng() < 0.08,
      ...((weapon.type === 'launcher' || weapon.type === 'grenade') ? { explosionRadius: weapon.type === 'grenade' ? 112 : 96 } : {}),
    });
  }
}

export default defineSim({
  name: 'fortmodd',
  version: '43',
  // Deterministic Rapier 2D is supplied through the modd.io SDK driver; no local runtime/WASM folder is vendored.
  physics: rapier(RAPIER, { gravity: { x: 0, y: 0 }, timestep: 1 / 20 }),
  // Keep whole-world prediction to preserve the current immediate-input behavior.
  predict: 'world',
  tickRate: 20,
  maxPlayers: 32,
  input: {
    move: ['i8', 'i8'],
    aim: 'u16',
    cursor: ['u16', 'u16'],
    buttons: { flags: ['fire', 'build', 'buildConfirm', 'pickup', 'reload', 'drop', 'slot1', 'slot2', 'slot3', 'jump', 'useHeal', 'ping', 'repair', 'refuel'] },
  },

  init(ctx): FortmoddState {
    const map = createMap(ctx);
    return {
      players: {},
      careerTrackers: {},
      winsById: {},
      pois: map.pois,
      vehicles: generateVehicles(ctx, map.obstacles, map.pois),
      npcs: generateNpcs(ctx, map.obstacles, map.pois),
      physicsProps: generatePhysicsProps(ctx, map.obstacles, map.pois),
      cityDevices: generateCityDevices(ctx, map.pois, map.obstacles),
      physicsDiagnostics: { bodyCount: 0, dynamicBodies: 0, staticBodies: 0, activeActors: 0, vehicles: 0, npcs: 0, physicsProps: 0, physicalDebris: 0, updatedFrame: 0 },
      obstacles: map.obstacles,
      biomes: map.biomes,
      roads: map.roads,
      walls: [],
      loot: [],
      chests: map.chests,
      bullets: [],
      explosions: [],
      pings: [],
      debris: [],
      fallenTrees: [],
      dynamicEvent: null,
      nextDynamicEventFrame: 1200,
      storm: { x: WORLD_W / 2, y: WORLD_H / 2, radius: 3800 },
      plane: { active: false, x: LAND_MARGIN + 80, y: LAND_MARGIN + 150, angle: Math.atan2(WORLD_H - LAND_MARGIN - 150 - (LAND_MARGIN + 150), WORLD_W - 2 * (LAND_MARGIN + 80)), frame: 0 },
      nextEntityId: 1,
      physicsBoundaryBodies: [],
      frame: 0,
      roundFrame: 0,
      round: 0,
      phase: 'waiting',
      phaseFrame: 0,
      winnerId: null,
    };
  },

  join(state: FortmoddState, id: string, ctx, info) {
    const player = makePlayer(state, id, (info.name || 'Player').slice(0, 18), false, ctx);
    player.careerProfile = normalizeCareerProfile(null);
    player.careerLoaded = false;
    player.disconnected = false;
    state.players[id] = player;
    state.careerTrackers[id] = createCareerTracker(player, state, ctx.frame, false);
    syncBots(state, ctx);
  },

  event(state: FortmoddState, event, ctx) {
    if (!event || event.type !== 'careerLoaded' || typeof event.id !== 'string') return;
    const player = state.players[event.id];
    if (!player || player.isBot) return;
    player.careerProfile = normalizeCareerProfile(event.save);
    player.careerLoaded = true;
    state.careerTrackers[event.id] = createCareerTracker(player, state, ctx.frame, true);
  },

  disconnect(state: FortmoddState, id: string, ctx) {
    const player = state.players[id];
    if (!player || player.isBot) return;
    player.disconnected = true;
    player.moveX = 0; player.moveY = 0; player.fire = false; player.build = false;
    player.buildConfirm = false; player.pickup = false; player.reloadRequest = false;
    player.drop = false; player.jump = false; player.slot1 = false; player.slot2 = false; player.slot3 = false;
    player.useHeal = false; player.ping = false; player.repair = false; player.refuel = false;
    flushCareerSave(state, id, ctx);
  },

  reconnect(state: FortmoddState, id: string, ctx) {
    const player = state.players[id];
    if (!player || player.isBot) return;
    player.disconnected = false;
    player.moveX = 0; player.moveY = 0; player.fire = false; player.build = false;
    player.buildConfirm = false; player.pickup = false; player.reloadRequest = false;
    player.drop = false; player.jump = false; player.slot1 = false; player.slot2 = false; player.slot3 = false;
    const tracker = state.careerTrackers[id];
    if (tracker) {
      tracker.lastKills = player.kills; tracker.lastDamage = player.damageDealt; tracker.lastWins = player.wins;
      tracker.round = state.round; tracker.roundKills = player.kills; tracker.roundDamage = player.damageDealt;
      tracker.lastLootScore = careerLootScore(player); tracker.lastPhase = state.phase;
    }
  },

  leave(state: FortmoddState, id: string, ctx) {
    flushCareerSave(state, id, ctx);
    destroyPlayerPhysicsBody(state.players[id], ctx.physics);
    delete state.players[id];
    delete state.careerTrackers[id];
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
    if (!player || player.disconnected) return;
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
    player.useHeal = !!input.buttons.useHeal;
    player.ping = !!input.buttons.ping;
    player.repair = !!input.buttons.repair;
    player.refuel = !!input.buttons.refuel;
  },

  render(state: FortmoddState) {
    return {
      ...state,
      physicsBodies: Object.keys(state.players).sort().map((id) => {
        const player = state.players[id];
        return { id, x: player.x, y: player.y, radius: PLAYER_R };
      }),
    };
  },

  step(state: FortmoddState, ctx) {
    state.frame = ctx.frame;
    updateCareerProgressAuthoritative(state, ctx);
    // Strip legacy city gates/traffic lights from rooms that were created before this release.
    state.cityDevices = (state.cityDevices ?? []).filter((device) => device.kind === 'lift');
    syncBots(state, ctx);
    state.pings ??= [];
    for (const player of Object.values(state.players)) {
      player.medkits ??= 0; player.bandages ??= 0; player.repairKits ??= 0; player.fuelCans ??= 0;
      player.healingFrames ??= 0; player.healingKind ??= null; player.lastPingFrame ??= -1000;
      player.roundSurvivalFrames ??= 0; player.roundLootCollected ??= 0; player.roundDamageTaken ??= 0;
    }
    const playerIds = Object.keys(state.players).sort();
    const humans = humanPlayerCount(state);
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
    ensureRapierBodies(state, ctx, playerIds);
    updateVehicles(state, ctx);
    updateNPCs(state, ctx, playerIds);
    stepRapierPhysics(state, ctx, playerIds);
    applyVehicleImpactDamage(state, ctx);
    state.storm.radius = stormRadiusAt(state.roundFrame);
    state.pings = (state.pings ?? []).filter((ping) => ping.expiresFrame > ctx.frame);

    for (const id of playerIds) {
      const player = state.players[id];
      if (player.eliminated) {
        player.moveX = 0; player.moveY = 0;
        player.fire = false; player.build = false; player.buildConfirm = false; player.pickup = false; player.reloadRequest = false; player.drop = false;
        player.slot1 = false; player.slot2 = false; player.slot3 = false; player.jump = false;
        player.prevBuildConfirm = false;
        player.prevUseHeal = player.useHeal; player.prevPing = player.ping; player.prevRepair = player.repair; player.prevRefuel = player.refuel;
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

      if (player.health > 0) player.roundSurvivalFrames = (player.roundSurvivalFrames ?? 0) + 1;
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
        // Human players steer toward the current mouse world-position; bots keep their
        // existing movement AI as they have no mouse. WASD remains a fallback if the
        // player's cursor is almost centered on their character.
        let steerX = player.isBot ? player.moveX : player.cursorX - player.x;
        let steerY = player.isBot ? player.moveY : player.cursorY - player.y;
        let moveLength = Math.hypot(steerX, steerY);
        if (!player.isBot && moveLength < 14) {
          steerX = player.moveX;
          steerY = player.moveY;
          moveLength = Math.hypot(steerX, steerY);
        }
        if (moveLength > 0.01) {
          const glideSpeed = 5.8;
          const dx = (steerX / moveLength) * glideSpeed;
          const dy = (steerY / moveLength) * glideSpeed;
          player.x = clamp(player.x + dx, LAND_MARGIN + PLAYER_R, WORLD_W - LAND_MARGIN - PLAYER_R);
          player.y = clamp(player.y + dy, LAND_MARGIN + PLAYER_R, WORLD_H - LAND_MARGIN - PLAYER_R);
        }
        player.parachuteFrames -= 1;
        if (player.parachuteFrames <= 0) {
          const landing = findLandingSpot(state, ctx, player.x, player.y, player.id, playerIds);
          player.x = landing.x; player.y = landing.y;
          player.parachuting = false;
        }
        player.prevBuild = player.build; player.prevBuildConfirm = player.buildConfirm; player.prevPickup = player.pickup; player.prevReload = player.reloadRequest; player.prevDrop = player.drop;
        player.prevSlot1 = player.slot1; player.prevSlot2 = player.slot2; player.prevSlot3 = player.slot3; player.prevJump = player.jump;
        player.prevUseHeal = player.useHeal; player.prevPing = player.ping; player.prevRepair = player.repair; player.prevRefuel = player.refuel;
        continue;
      }

      if (player.cooldown > 0) player.cooldown -= 1;
      if (player.reloadFrames > 0) {
        player.reloadFrames -= 1;
        if (player.reloadFrames === 0) finishReload(player);
      }

      // Interactions are processed before movement, so a pressed key works instantly while in range.
      if (player.pickup && !player.prevPickup) {
        if (!tryVehicleInteraction(state, player)) {
          if (!tryMerchantInteraction(state, player)) {
            if (!tryCityDeviceInteraction(state, player, ctx)) tryPickup(state, player, ctx);
          }
        }
      }
      if (player.drop && !player.prevDrop) dropActiveWeapon(state, player);
      if (player.ping && !player.prevPing && ctx.frame - (player.lastPingFrame ?? -1000) >= 30 && !player.inPlane && !player.parachuting) {
        state.pings = state.pings.filter((entry) => entry.ownerId !== player.id);
        state.pings.push({ id: makeId(state, 'ping'), ownerId: player.id, x: clamp(player.cursorX, LAND_MARGIN, WORLD_W - LAND_MARGIN), y: clamp(player.cursorY, LAND_MARGIN, WORLD_H - LAND_MARGIN), createdFrame: ctx.frame, expiresFrame: ctx.frame + 220 });
        player.lastPingFrame = ctx.frame;
      }
      if (player.repair && !player.prevRepair) tryRepairVehicle(state, player);
      if (player.refuel && !player.prevRefuel) tryRefuelVehicle(state, player);

      const riddenVehicle = findVehicle(state, player.vehicleId);
      if (player.vehicleId && !riddenVehicle) player.vehicleId = null;
      if (riddenVehicle) {
        if (riddenVehicle.driverId === player.id) { player.x = riddenVehicle.x; player.y = riddenVehicle.y; }
        else { const seat = Math.max(0, riddenVehicle.passengers.indexOf(player.id)); const seatAngle = riddenVehicle.angle + Math.PI / 2 + (seat % 2 ? Math.PI : 0); player.x = riddenVehicle.x + Math.cos(seatAngle) * 9; player.y = riddenVehicle.y + Math.sin(seatAngle) * 9; }
        player.fire = false; player.build = false; player.buildConfirm = false; player.reloadRequest = false; player.drop = false;
      }
      // Rapier has already integrated this tick's movement and resolved actor/environment contacts.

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
      updateHealing(player, state);
      if (player.reloadRequest && !player.prevReload) beginReload(player);
      if (player.fire && player.healingFrames <= 0) shoot(state, player, ctx);

      const outsideStorm = distanceSquared(player.x, player.y, state.storm.x, state.storm.y) > state.storm.radius * state.storm.radius;
      const overtime = state.roundFrame >= ROUND_DURATION_FRAMES;
      if (player.stormGuardFrames <= 0 && state.roundFrame % 20 === 0 && (outsideStorm || overtime)) {
        damagePlayer(state, player, overtime ? 12 : 4, undefined, state.storm.x, state.storm.y);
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
      player.prevUseHeal = player.useHeal; player.prevPing = player.ping; player.prevRepair = player.repair; player.prevRefuel = player.refuel;
    }

    for (const bullet of state.bullets) updateBullet(state, bullet, playerIds);
    state.bullets = state.bullets.filter((bullet) => bullet.life > 0);
    for (const explosion of state.explosions) explosion.life -= 1;
    state.explosions = state.explosions.filter((explosion) => explosion.life > 0);
    updateDebris(state);
    state.walls = state.walls.filter((wall) => wall.hp > 0);
    state.npcs = state.npcs.filter((npc) => npc.health > 0);
    for (const vehicle of [...state.vehicles]) {
      if (vehicle.hp > 0) continue;
      for (const id of [vehicle.driverId, ...vehicle.passengers].filter(Boolean) as string[]) {
        const occupant = state.players[id];
        if (occupant) { occupant.vehicleId = null; occupant.x = clamp(vehicle.x + 38, LAND_MARGIN + PLAYER_R, WORLD_W - LAND_MARGIN - PLAYER_R); occupant.y = clamp(vehicle.y + 34, LAND_MARGIN + PLAYER_R, WORLD_H - LAND_MARGIN - PLAYER_R); }
      }
      state.vehicles = state.vehicles.filter((candidate) => candidate.id !== vehicle.id);
      for (let i = 0; i < 8; i += 1) state.debris.push({ id: makeId(state, 'vehicle_debris'), x: vehicle.x, y: vehicle.y, vx: Math.cos(i * Math.PI / 4) * 2.8, vy: Math.sin(i * Math.PI / 4) * 2.8, life: 24, maxLife: 24, color: '#65746b', size: 5 + (i % 3), angle: i, spin: (i % 2 ? 1 : -1) * 0.12 });
      spawnLoot(state, vehicle.x, vehicle.y, vehicle.kind === 'boat' ? 'wood' : 'ammo_box', vehicle.kind === 'boat' ? 10 : 35);
    }
    if (state.debris.length > 260) state.debris.splice(0, state.debris.length - 260);
    if (state.explosions.length > 64) state.explosions.splice(0, state.explosions.length - 64);

    const survivors = Object.values(state.players).filter((player) => !player.eliminated && player.deadFrames === 0 && player.health > 0);
    if (survivors.length <= 1) finishRound(state, ctx);
  },
});
