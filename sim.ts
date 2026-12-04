import { defineSim } from '@moddio/sim';

const WORLD_W = 6000;
const WORLD_H = 4500;
const PLAYER_R = 13;
const BUILD_SIZE = 48;
const TWO_PI = Math.PI * 2;
const VICTORY_FRAMES = 120; // 6 seconds to show the winner before intermission
const STORM_START_FRAME = 600; // 30 seconds into each round
const ROUND_DURATION_FRAMES = 7200; // after 6 minutes, overtime storm damage forces a final survivor
const INTERMISSION_FRAMES = 200; // 10 seconds between rounds
const MATCH_COUNTDOWN_FRAMES = 200; // 10-second countdown before the first match
const PLAYER_COLOR_COUNT = 32;
const BOT_DEFINITIONS = [
  { id: 'bot_starta', name: 'Starta' },
  { id: 'bot_bothan', name: 'Bothan' },
] as const;

const WEAPONS = {
  // Cooldowns are ticks at 20 Hz. The weapon is created and simulated in the deterministic world.
  pistol:      { label: 'Pistol',       magazine: 12, damage: 18, cooldown: 5,  speed: 24, pellets: 1, spread: 0.035, reload: 28 },
  rifle:       { label: 'Assault Rifle',magazine: 30, damage: 12, cooldown: 2,  speed: 27, pellets: 1, spread: 0.045, reload: 38 },
  shotgun:     { label: 'Shotgun',      magazine: 5,  damage: 9,  cooldown: 12, speed: 20, pellets: 6, spread: 0.25,  reload: 42 },
  smg:         { label: 'SMG',          magazine: 32, damage: 8,  cooldown: 1,  speed: 25, pellets: 1, spread: 0.105, reload: 34 },
  sniper:      { label: 'Sniper Rifle', magazine: 5,  damage: 70, cooldown: 16, speed: 39, pellets: 1, spread: 0.006, reload: 50 },
  burst:       { label: 'Burst Rifle',  magazine: 24, damage: 10, cooldown: 4,  speed: 29, pellets: 3, spread: 0.09,  reload: 36 },
  heavy_pistol:{ label: 'Heavy Pistol', magazine: 8,  damage: 32, cooldown: 8,  speed: 32, pellets: 1, spread: 0.018, reload: 34 },
} as const;

type WeaponType = keyof typeof WEAPONS;
const WEAPON_TYPES = Object.keys(WEAPONS) as WeaponType[];
type WeaponStack = { type: WeaponType; ammo: number; reserve: number };
type Obstacle = { id: string; kind: 'house' | 'tree' | 'rock' | 'bush' | 'warehouse' | 'tower' | 'ruins' | 'lake' | 'farm' | 'crate'; x: number; y: number; w?: number; h?: number; r?: number };
type Wall = { id: string; x: number; y: number; w: number; h: number; hp: number };
type Loot = { id: string; x: number; y: number; type: WeaponType | 'shield' | 'medkit' | 'wood' | 'ammo' | 'speed_boost' | 'storm_guard' | 'coin' | 'magnet'; amount: number; ammo?: number; reserve?: number; ignoredBotId?: string; ignoredUntilFrame?: number };
type Chest = { id: string; x: number; y: number };
type Bullet = { id: string; owner: string; x: number; y: number; vx: number; vy: number; damage: number; life: number };
type Player = {
  id: string; name: string; isBot: boolean; eliminated: boolean; x: number; y: number; aim: number;
  moveX: number; moveY: number; fire: boolean; build: boolean; pickup: boolean; reloadRequest: boolean; drop: boolean;
  slot1: boolean; slot2: boolean; slot3: boolean; jump: boolean; prevJump: boolean;
  inPlane: boolean; parachuting: boolean; parachuteFrames: number; flightOffsetX: number; flightOffsetY: number;
  speedBoostFrames: number; stormGuardFrames: number; magnetFrames: number; coins: number;
  prevBuild: boolean; prevPickup: boolean; prevReload: boolean; prevDrop: boolean; prevSlot1: boolean; prevSlot2: boolean; prevSlot3: boolean;
  health: number; shield: number; deadFrames: number; kills: number; deaths: number; colorIndex: number;
  wood: number; weapons: (WeaponStack | null)[]; activeSlot: number;
  cooldown: number; reloadFrames: number; reloading: boolean;
};

type FortmoddState = {
  players: Record<string, Player>;
  obstacles: Obstacle[];
  walls: Wall[];
  loot: Loot[];
  chests: Chest[];
  bullets: Bullet[];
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

function circleTouchesRect(x: number, y: number, radius: number, rect: { x: number; y: number; w: number; h: number }): boolean {
  const closestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  return distanceSquared(x, y, closestX, closestY) < radius * radius;
}

function positionBlocked(state: FortmoddState, x: number, y: number, radius: number, ignorePlayerId?: string): boolean {
  if (x < radius + 8 || y < radius + 8 || x > WORLD_W - radius - 8 || y > WORLD_H - radius - 8) return true;

  for (const obstacle of state.obstacles) {
    if (obstacle.kind === 'bush') continue;
    if (obstacle.kind === 'tree' || obstacle.kind === 'rock') {
      const obstacleRadius = obstacle.r ?? 12;
      if (distanceSquared(x, y, obstacle.x, obstacle.y) < (radius + obstacleRadius) * (radius + obstacleRadius)) return true;
    } else if (circleTouchesRect(x, y, radius, { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 })) {
      return true;
    }
  }

  for (const wall of state.walls) {
    if (circleTouchesRect(x, y, radius, wall)) return true;
  }

  for (const id of Object.keys(state.players).sort()) {
    if (id === ignorePlayerId) continue;
    const other = state.players[id];
    if (other.eliminated || other.deadFrames > 0 || other.inPlane || other.parachuting) continue;
    if (distanceSquared(x, y, other.x, other.y) < (radius + PLAYER_R) * (radius + PLAYER_R)) return true;
  }
  return false;
}

function findSpawn(state: FortmoddState, ctx: any, ignorePlayerId?: string): { x: number; y: number } {
  const centerX = WORLD_W / 2;
  const centerY = WORLD_H / 2;
  for (let attempt = 0; attempt < 70; attempt += 1) {
    const angle = ctx.rng() * TWO_PI;
    const radius = 100 + ctx.rng() * 430;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    if (!positionBlocked(state, x, y, PLAYER_R, ignorePlayerId)) return { x, y };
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
  const startX = 160;
  const startY = 420;
  const endX = WORLD_W - 160;
  const endY = WORLD_H - 420;
  state.plane.x = startX + (endX - startX) * progress;
  state.plane.y = startY + (endY - startY) * progress;
  state.plane.angle = Math.atan2(endY - startY, endX - startX);
  if (progress >= 1) state.plane.active = false;
}

function beginParachuteDrop(state: FortmoddState, player: Player): void {
  player.inPlane = false;
  player.parachuting = true;
  player.parachuteFrames = 70;
  player.x = clamp(state.plane.x + player.flightOffsetX, PLAYER_R + 8, WORLD_W - PLAYER_R - 8);
  player.y = clamp(state.plane.y + player.flightOffsetY, PLAYER_R + 8, WORLD_H - PLAYER_R - 8);
  player.fire = false;
  player.build = false;
  player.pickup = false;
  player.reloadRequest = false;
}

function findLandingSpot(state: FortmoddState, ctx: any, x: number, y: number, ignorePlayerId: string): { x: number; y: number } {
  for (let radius = 0; radius <= 220; radius += 22) {
    const steps = radius === 0 ? 1 : 16;
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * TWO_PI;
      const candidateX = clamp(x + Math.cos(angle) * radius, PLAYER_R + 8, WORLD_W - PLAYER_R - 8);
      const candidateY = clamp(y + Math.sin(angle) * radius, PLAYER_R + 8, WORLD_H - PLAYER_R - 8);
      if (!positionBlocked(state, candidateX, candidateY, PLAYER_R, ignorePlayerId)) return { x: candidateX, y: candidateY };
    }
  }
  return findSpawn(state, ctx, ignorePlayerId);
}

function createMap(ctx: any): { obstacles: Obstacle[]; chests: Chest[] } {
  const obstacles: Obstacle[] = [];
  let obstacleId = 1;
  const structures: Array<[Obstacle['kind'], number, number, number, number]> = [
    // Westside Village
    ['house', 340, 300, 150, 112], ['house', 670, 250, 160, 120], ['house', 1020, 390, 145, 110],
    ['house', 390, 720, 175, 125], ['house', 850, 820, 150, 115], ['house', 1260, 760, 170, 120],
    ['warehouse', 480, 1230, 230, 150], ['house', 980, 1470, 165, 125],
    // Northern town
    ['house', 1840, 260, 155, 112], ['house', 2180, 370, 160, 120], ['house', 2540, 260, 145, 110],
    ['house', 2920, 420, 165, 122], ['warehouse', 3300, 300, 230, 155], ['house', 3720, 420, 155, 115],
    ['house', 4110, 300, 165, 120], ['house', 4450, 610, 145, 110],
    // Eastern docks and industrial district
    ['warehouse', 3850, 1170, 250, 170], ['warehouse', 4210, 1460, 220, 155], ['tower', 4540, 1110, 76, 76],
    ['house', 4180, 1900, 160, 120], ['ruins', 4480, 2250, 190, 125], ['warehouse', 3830, 2380, 235, 155],
    // Southern town and farm
    ['house', 3090, 2760, 165, 120], ['house', 3460, 3000, 160, 115], ['house', 3900, 2820, 155, 118],
    ['farm', 2640, 3030, 270, 180], ['warehouse', 1970, 2970, 230, 150], ['house', 1570, 3090, 150, 110],
    ['house', 1130, 2820, 160, 120], ['ruins', 720, 2990, 190, 132],
    // Southern forest edge / old settlement
    ['house', 300, 2490, 155, 115], ['house', 620, 2160, 165, 125], ['tower', 1120, 2250, 82, 82],
    ['ruins', 1550, 2400, 180, 130], ['house', 1850, 2040, 145, 110],
    // Extra cabins around the map, leaving the central starting clearing open
    ['house', 250, 1670, 145, 108], ['house', 1310, 1920, 155, 112], ['house', 3200, 1850, 155, 115],
    ['tower', 3420, 750, 78, 78], ['ruins', 2860, 2180, 175, 122],
    // Lakes are non-traversable terrain features, not plain house tiles
    ['lake', 1460, 420, 260, 155], ['lake', 340, 1880, 285, 180], ['lake', 3090, 1260, 330, 200],
    ['lake', 3420, 2670, 270, 165], ['lake', 1830, 930, 235, 145],
    ['crate', 1720, 310, 34, 34], ['crate', 1765, 325, 34, 34], ['crate', 3650, 1430, 34, 34],
    // New expanded-map locations: Skyport, eastern wetlands and the southern highlands.
    ['warehouse', 4930, 275, 250, 165], ['warehouse', 5300, 290, 250, 165],
    ['house', 4985, 745, 150, 112], ['house', 5350, 835, 160, 118], ['tower', 5700, 930, 88, 88],
    ['farm', 5080, 1190, 300, 195], ['ruins', 5480, 1560, 190, 130],
    ['house', 4920, 1840, 150, 112], ['warehouse', 5360, 2040, 245, 160],
    ['lake', 5700, 2390, 230, 160], ['house', 5000, 2635, 160, 118], ['tower', 5530, 2820, 86, 86],
    ['farm', 5120, 3100, 300, 195], ['warehouse', 5535, 3460, 255, 170],
    ['house', 5070, 3825, 155, 115], ['ruins', 4590, 3890, 185, 130],
    ['house', 4080, 4120, 155, 115], ['lake', 3370, 4090, 270, 165],
    ['farm', 2600, 4050, 300, 190], ['house', 1990, 4140, 150, 112],
    ['warehouse', 1210, 3990, 235, 155], ['tower', 700, 4050, 84, 84],
    ['lake', 430, 3650, 270, 165], ['house', 860, 3860, 155, 115],
  ];

  for (const [kind, x, y, w, h] of structures) {
    obstacles.push({ id: `${kind}_${obstacleId}`, kind, x, y, w, h, r: kind === 'tower' ? Math.min(w, h) / 2 : undefined });
    obstacleId += 1;
  }

  // Randomized nature makes every room's map varied while remaining deterministic.
  for (let i = 0; i < 345; i += 1) {
    let placed = false;
    for (let attempt = 0; attempt < 18 && !placed; attempt += 1) {
      const x = 70 + ctx.rng() * (WORLD_W - 140);
      const y = 70 + ctx.rng() * (WORLD_H - 140);
      if (distanceSquared(x, y, WORLD_W / 2, WORLD_H / 2) < 360 * 360) continue;
      let overlaps = false;
      for (const obstacle of obstacles) {
        if (['tree', 'rock', 'bush'].includes(obstacle.kind)) {
          const expandedRadius = (obstacle.r ?? 16) + 23;
          if (distanceSquared(x, y, obstacle.x, obstacle.y) < expandedRadius * expandedRadius) { overlaps = true; break; }
        } else {
          const expanded = { x: obstacle.x - 24, y: obstacle.y - 24, w: (obstacle.w ?? 60) + 48, h: (obstacle.h ?? 60) + 48 };
          if (x >= expanded.x && x <= expanded.x + expanded.w && y >= expanded.y && y <= expanded.y + expanded.h) { overlaps = true; break; }
        }
      }
      if (overlaps) continue;
      const roll = ctx.rng();
      const kind: Obstacle['kind'] = roll < 0.49 ? 'tree' : roll < 0.73 ? 'rock' : 'bush';
      obstacles.push({ id: `${kind}_${obstacleId}`, kind, x, y, r: kind === 'tree' ? 22 : kind === 'bush' ? 13 : 14 });
      obstacleId += 1;
      placed = true;
    }
  }

  const chests: Chest[] = [];
  for (let i = 0; i < 118; i += 1) {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const x = 95 + ctx.rng() * (WORLD_W - 190);
      const y = 95 + ctx.rng() * (WORLD_H - 190);
      let blocked = false;
      for (const obstacle of obstacles) {
        if (obstacle.kind === 'bush') continue;
        if (['tree', 'rock'].includes(obstacle.kind)) {
          if (distanceSquared(x, y, obstacle.x, obstacle.y) < ((obstacle.r ?? 14) + 28) ** 2) { blocked = true; break; }
        } else if (circleTouchesRect(x, y, 20, { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 })) {
          blocked = true; break;
        }
      }
      if (!blocked && !chests.some((chest) => distanceSquared(x, y, chest.x, chest.y) < 115 * 115)) {
        chests.push({ id: `chest_${i + 1}`, x, y });
        break;
      }
    }
  }
  return { obstacles, chests };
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
      if (d < nearestDistance) {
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
  state.chests = map.chests;
  state.walls = [];
  state.loot = [];
  state.bullets = [];
  state.nextEntityId = 1;
  state.storm = { x: WORLD_W / 2, y: WORLD_H / 2, radius: 3800 };
  state.plane = { active: true, x: 160, y: 420, angle: Math.atan2(WORLD_H - 840, WORLD_W - 320), frame: 0 };

  const ids = Object.keys(state.players).sort();
  for (const id of ids) state.players[id].deadFrames = 1;
  for (let index = 0; index < ids.length; index += 1) {
    const player = state.players[ids[index]];
    player.colorIndex = (index + (state.round - 1) * 11) % PLAYER_COLOR_COUNT;
    const spawn = findSpawn(state, ctx, player.id);
    player.x = spawn.x;
    player.y = spawn.y;
    player.aim = 0;
    player.moveX = 0; player.moveY = 0;
    player.fire = false; player.build = false; player.pickup = false; player.reloadRequest = false; player.drop = false;
    player.slot1 = false; player.slot2 = false; player.slot3 = false; player.jump = false; player.prevJump = false;
    player.prevBuild = false; player.prevPickup = false; player.prevReload = false; player.prevDrop = false;
    player.prevSlot1 = false; player.prevSlot2 = false; player.prevSlot3 = false;
    player.health = 100; player.shield = 0; player.deadFrames = 0; player.eliminated = false;
    player.kills = 0; player.deaths = 0; player.wood = 50; player.coins = 0;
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

function isWeaponType(type: Loot['type']): type is WeaponType {
  return WEAPON_TYPES.includes(type as WeaponType);
}

function startingWeaponAmmo(type: WeaponType): { ammo: number; reserve: number } {
  const magazine = WEAPONS[type].magazine;
  const ammo = type === 'sniper' ? 1 : type === 'shotgun' ? 4 : Math.ceil(magazine * 0.75);
  return { ammo, reserve: magazine * (type === 'sniper' ? 4 : 2) };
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

  if (loot.type === 'shield') {
    if (player.shield >= 100) return false;
    player.shield = Math.min(100, player.shield + loot.amount);
    return true;
  }
  if (loot.type === 'medkit') {
    if (player.health >= 100) return false;
    player.health = Math.min(100, player.health + loot.amount);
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
  if (loot.type === 'shield') return player.shield < 100;
  if (loot.type === 'medkit') return player.health < 100;
  if (loot.type === 'wood') return player.wood < 500;
  if (loot.type === 'ammo') return activeWeapon(player) !== null;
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
    if (d < nearestChestDist) {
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
    const choices: Array<Loot['type']> = ['rifle', 'shotgun', 'smg', 'sniper', 'burst', 'heavy_pistol', 'shield', 'medkit', 'wood', 'ammo', 'speed_boost', 'storm_guard', 'coin', 'magnet'];
    const type = choices[Math.floor(ctx.rng() * choices.length)];
    const amount = type === 'shield' ? 25 : type === 'medkit' ? 35 : type === 'wood' ? 35 : type === 'ammo' ? 30 : type === 'coin' ? 3 + Math.floor(ctx.rng() * 8) : 1;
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
    return;
  }

  if (nearestLootIndex >= 0) {
    const loot = state.loot[nearestLootIndex];
    if (equipLoot(player, loot)) state.loot.splice(nearestLootIndex, 1);
  }
}

function placeWall(state: FortmoddState, player: Player): void {
  const cost = 10;
  if (player.wood < cost || state.walls.length >= 220) return;
  const targetX = player.x + Math.cos(player.aim) * 64;
  const targetY = player.y + Math.sin(player.aim) * 64;
  const x = Math.floor(targetX / BUILD_SIZE) * BUILD_SIZE;
  const y = Math.floor(targetY / BUILD_SIZE) * BUILD_SIZE;
  const wallRect = { x, y, w: BUILD_SIZE, h: BUILD_SIZE };
  if (x < 8 || y < 8 || x + BUILD_SIZE > WORLD_W - 8 || y + BUILD_SIZE > WORLD_H - 8) return;
  if (circleTouchesRect(player.x, player.y, PLAYER_R + 3, wallRect)) return;

  for (const obstacle of state.obstacles) {
    if (obstacle.kind === 'tree' || obstacle.kind === 'rock') {
      const radius = obstacle.r ?? 12;
      if (circleTouchesRect(obstacle.x, obstacle.y, radius, wallRect)) return;
    } else {
      const rect = { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 };
      if (wallRect.x < rect.x + rect.w && wallRect.x + wallRect.w > rect.x && wallRect.y < rect.y + rect.h && wallRect.y + wallRect.h > rect.y) return;
    }
  }
  for (const wall of state.walls) {
    if (wallRect.x < wall.x + wall.w && wallRect.x + wallRect.w > wall.x && wallRect.y < wall.y + wall.h && wallRect.y + wallRect.h > wall.y) return;
  }
  for (const id of Object.keys(state.players).sort()) {
    const other = state.players[id];
    if (other.deadFrames > 0) continue;
    if (circleTouchesRect(other.x, other.y, PLAYER_R + 2, wallRect)) return;
  }

  state.walls.push({ id: makeId(state, 'wall'), x, y, w: BUILD_SIZE, h: BUILD_SIZE, hp: 150 });
  player.wood -= cost;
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
  state.bullets = [];
  for (const player of Object.values(state.players)) {
    player.moveX = 0;
    player.moveY = 0;
    player.fire = false;
    player.build = false;
    player.pickup = false;
    player.reloadRequest = false;
    player.jump = false;
  }
}

function bulletHitsObstacle(bullet: Bullet, obstacle: Obstacle): boolean {
  if (obstacle.kind === 'bush') return false;
  if (obstacle.kind === 'tree' || obstacle.kind === 'rock') {
    const radius = (obstacle.r ?? 12) + 3;
    return distanceSquared(bullet.x, bullet.y, obstacle.x, obstacle.y) < radius * radius;
  }
  return bullet.x >= obstacle.x - 2 && bullet.x <= obstacle.x + (obstacle.w ?? 60) + 2 && bullet.y >= obstacle.y - 2 && bullet.y <= obstacle.y + (obstacle.h ?? 60) + 2;
}

function updateBullet(state: FortmoddState, bullet: Bullet): void {
  bullet.x += bullet.vx;
  bullet.y += bullet.vy;
  bullet.life -= 1;
  if (bullet.life <= 0 || bullet.x < 0 || bullet.y < 0 || bullet.x > WORLD_W || bullet.y > WORLD_H) return;

  for (let i = 0; i < state.walls.length; i += 1) {
    const wall = state.walls[i];
    if (bullet.x >= wall.x && bullet.x <= wall.x + wall.w && bullet.y >= wall.y && bullet.y <= wall.y + wall.h) {
      wall.hp -= bullet.damage;
      bullet.life = 0;
      if (wall.hp <= 0) state.walls.splice(i, 1);
      return;
    }
  }
  for (const obstacle of state.obstacles) {
    if (bulletHitsObstacle(bullet, obstacle)) {
      bullet.life = 0;
      return;
    }
  }
  for (const id of Object.keys(state.players).sort()) {
    const target = state.players[id];
    if (id === bullet.owner || target.eliminated || target.deadFrames > 0) continue;
    if (distanceSquared(bullet.x, bullet.y, target.x, target.y) <= (PLAYER_R + 3) * (PLAYER_R + 3)) {
      damagePlayer(state, target, bullet.damage, bullet.owner);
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
    });
  }
}

export default defineSim({
  name: 'fortmodd',
  version: '11',
  // Predict the whole deterministic world so locally fired shots and hits respond immediately.
  predict: 'world',
  tickRate: 20,
  maxPlayers: 32,
  input: {
    move: ['i8', 'i8'],
    aim: 'u16',
    buttons: { flags: ['fire', 'build', 'pickup', 'reload', 'drop', 'slot1', 'slot2', 'slot3', 'jump'] },
  },

  init(ctx): FortmoddState {
    const map = createMap(ctx);
    return {
      players: {},
      obstacles: map.obstacles,
      walls: [],
      loot: [],
      chests: map.chests,
      bullets: [],
      storm: { x: WORLD_W / 2, y: WORLD_H / 2, radius: 3800 },
      plane: { active: false, x: 160, y: 420, angle: Math.atan2(WORLD_H - 840, WORLD_W - 320), frame: 0 },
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
    player.fire = input.buttons.fire;
    player.build = input.buttons.build;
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
        state.phase = 'intermission';
        state.phaseFrame = ctx.frame;
        state.roundFrame = 0;
      }
      return;
    }

    if (state.phase === 'intermission') {
      state.roundFrame = 0;
      if (ctx.frame - state.phaseFrame >= INTERMISSION_FRAMES) {
        if (playerCount >= 3) startRound(state, ctx);
        else {
          state.phase = 'waiting';
          state.phaseFrame = ctx.frame;
          state.roundFrame = 0;
        }
      }
      return;
    }

    state.roundFrame = ctx.frame - state.phaseFrame;
    updatePlane(state);
    updateBotInputs(state, ctx);
    const ticksAfterStart = Math.max(0, state.roundFrame - STORM_START_FRAME);
    state.storm.radius = state.roundFrame < ROUND_DURATION_FRAMES
      ? Math.max(170, 3800 - ticksAfterStart * 0.54)
      : Math.max(0, 170 - (state.roundFrame - ROUND_DURATION_FRAMES) * 0.02);

    for (const id of playerIds) {
      const player = state.players[id];
      if (player.eliminated) {
        player.moveX = 0; player.moveY = 0;
        player.fire = false; player.build = false; player.pickup = false; player.reloadRequest = false; player.drop = false;
        player.slot1 = false; player.slot2 = false; player.slot3 = false; player.jump = false;
        continue;
      }
      if (player.deadFrames > 0) {
        player.deadFrames -= 1;
        if (player.deadFrames === 0) {
          const spawn = findSpawn(state, ctx, player.id);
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
          player.x = clamp(state.plane.x + player.flightOffsetX, PLAYER_R + 8, WORLD_W - PLAYER_R - 8);
          player.y = clamp(state.plane.y + player.flightOffsetY, PLAYER_R + 8, WORLD_H - PLAYER_R - 8);
        }
        if (jumpPressed || !state.plane.active) {
          beginParachuteDrop(state, player);
        } else {
          player.prevBuild = player.build; player.prevPickup = player.pickup; player.prevReload = player.reloadRequest; player.prevDrop = player.drop;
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
          const landing = findLandingSpot(state, ctx, player.x, player.y, player.id);
          player.x = landing.x; player.y = landing.y;
          player.parachuting = false;
        }
        player.prevBuild = player.build; player.prevPickup = player.pickup; player.prevReload = player.reloadRequest; player.prevDrop = player.drop;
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
        const movementSpeed = player.speedBoostFrames > 0 ? 10.2 : 7.2;
        const dx = (player.moveX / Math.max(1, moveLength)) * movementSpeed;
        const dy = (player.moveY / Math.max(1, moveLength)) * movementSpeed;
        const nextX = player.x + dx;
        if (!positionBlocked(state, nextX, player.y, PLAYER_R, player.id)) player.x = nextX;
        const nextY = player.y + dy;
        if (!positionBlocked(state, player.x, nextY, PLAYER_R, player.id)) player.y = nextY;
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
      if (player.build && !player.prevBuild) placeWall(state, player);
      if (player.reloadRequest && !player.prevReload) beginReload(player);
      if (player.fire) shoot(state, player, ctx);

      const outsideStorm = distanceSquared(player.x, player.y, state.storm.x, state.storm.y) > state.storm.radius * state.storm.radius;
      const overtime = state.roundFrame >= ROUND_DURATION_FRAMES;
      if (player.stormGuardFrames <= 0 && state.roundFrame % 20 === 0 && (outsideStorm || overtime)) {
        damagePlayer(state, player, overtime ? 12 : 4);
      }

      player.prevBuild = player.build;
      player.prevPickup = player.pickup;
      player.prevReload = player.reloadRequest;
      player.prevDrop = player.drop;
      player.prevSlot1 = player.slot1;
      player.prevSlot2 = player.slot2;
      player.prevSlot3 = player.slot3;
      player.prevJump = player.jump;
    }

    for (const bullet of state.bullets) updateBullet(state, bullet);
    state.bullets = state.bullets.filter((bullet) => bullet.life > 0);
    state.walls = state.walls.filter((wall) => wall.hp > 0);

    const survivors = Object.values(state.players).filter((player) => !player.eliminated && player.deadFrames === 0 && player.health > 0);
    if (survivors.length <= 1) finishRound(state, ctx);
  },
});
