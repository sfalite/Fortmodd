import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { defineSim } from '@moddio/sim';
import { bodyFingerprint, rapier, renderBodies } from '@moddio/sim/rapier';

const WORLD_W = 4800;
const WORLD_H = 3600;
const PLAYER_R = 13;
const BUILD_SIZE = 48;
const TWO_PI = Math.PI * 2;
const RESPAWN_FRAMES = 100;
const STORM_START_FRAME = 600; // 30 seconds into each round
const ROUND_DURATION_FRAMES = 7200; // 6 minutes per round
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
type Obstacle = { id: string; kind: 'house' | 'tree' | 'rock' | 'bush' | 'warehouse' | 'tower' | 'ruins' | 'lake' | 'farm' | 'crate'; x: number; y: number; w?: number; h?: number; r?: number; body?: number };
type Wall = { id: string; x: number; y: number; w: number; h: number; hp: number; body?: number };
type Loot = { id: string; x: number; y: number; type: WeaponType | 'shield' | 'medkit' | 'wood' | 'ammo'; amount: number };
type Chest = { id: string; x: number; y: number };
type Bullet = { id: string; owner: string; x: number; y: number; vx: number; vy: number; damage: number; life: number };
type Player = {
  id: string; name: string; isBot: boolean; x: number; y: number; aim: number; body: number; collider: number;
  moveX: number; moveY: number; fire: boolean; build: boolean; pickup: boolean; reloadRequest: boolean;
  slot1: boolean; slot2: boolean; slot3: boolean;
  prevBuild: boolean; prevPickup: boolean; prevReload: boolean; prevSlot1: boolean; prevSlot2: boolean; prevSlot3: boolean;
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
  nextEntityId: number;
  frame: number;
  roundFrame: number;
  round: number;
  phase: 'waiting' | 'countdown' | 'playing' | 'intermission';
  phaseFrame: number;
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

// All bodies live in the modd.io deterministic physics world. The package is bundled
// into sim.js by the SDK; no browser/CDN request is made while a match is running.
function removePhysicsBody(world: any, handle: number | undefined): void {
  if (handle === undefined || !world) return;
  const body = world.getRigidBody(handle);
  if (body) world.removeRigidBody(body);
}

function createPlayerPhysicsBody(world: any, x: number, y: number): { body: number; collider: number } {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y)
      .lockRotations()
      .setCanSleep(false)
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.ball(PLAYER_R).setFriction(0).setRestitution(0),
    body
  );
  return { body: body.handle, collider: collider.handle };
}

function createObstaclePhysicsBody(world: any, obstacle: Obstacle): number | undefined {
  // Bushes remain traversable. Every other map object uses a fixed Rapier collider.
  if (obstacle.kind === 'bush') return undefined;
  const roundShape = obstacle.kind === 'tree' || obstacle.kind === 'rock';
  const w = obstacle.w ?? 60;
  const h = obstacle.h ?? 60;
  const bodyX = roundShape ? obstacle.x : obstacle.x + w / 2;
  const bodyY = roundShape ? obstacle.y : obstacle.y + h / 2;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(bodyX, bodyY));
  const collider = roundShape
    ? RAPIER.ColliderDesc.ball(obstacle.r ?? 12)
    : RAPIER.ColliderDesc.cuboid(w / 2, h / 2);
  world.createCollider(collider.setFriction(0).setRestitution(0), body);
  return body.handle;
}

function addMapPhysics(world: any, obstacles: Obstacle[]): void {
  for (const obstacle of obstacles) {
    const handle = createObstaclePhysicsBody(world, obstacle);
    if (handle !== undefined) obstacle.body = handle;
    else delete obstacle.body;
  }
}

function createWorldBoundaryColliders(world: any): void {
  const thickness = 24;
  const edges = [
    { x: -thickness, y: WORLD_H / 2, hx: thickness, hy: WORLD_H / 2 + thickness },
    { x: WORLD_W + thickness, y: WORLD_H / 2, hx: thickness, hy: WORLD_H / 2 + thickness },
    { x: WORLD_W / 2, y: -thickness, hx: WORLD_W / 2 + thickness, hy: thickness },
    { x: WORLD_W / 2, y: WORLD_H + thickness, hx: WORLD_W / 2 + thickness, hy: thickness },
  ];
  for (const edge of edges) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(edge.x, edge.y));
    world.createCollider(RAPIER.ColliderDesc.cuboid(edge.hx, edge.hy).setFriction(0).setRestitution(0), body);
  }
}

function setPlayerPhysicsPosition(world: any, player: Player, x: number, y: number): void {
  const body = world.getRigidBody(player.body);
  if (!body) return;
  body.setTranslation({ x, y }, true);
  body.setLinvel({ x: 0, y: 0 }, true);
}

function setPlayerPhysicsVelocity(world: any, player: Player, x: number, y: number): void {
  const body = world.getRigidBody(player.body);
  if (body) body.setLinvel({ x, y }, true);
}

function setPlayerCollisionSensor(world: any, player: Player, sensor: boolean): void {
  const collider = world.getCollider(player.collider);
  if (collider) collider.setSensor(sensor);
}

function syncPlayerFromPhysics(world: any, player: Player): void {
  const body = world.getRigidBody(player.body);
  if (!body) return;
  const position = body.translation();
  player.x = position.x;
  player.y = position.y;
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
    if (other.deadFrames > 0) continue;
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
  ];

  for (const [kind, x, y, w, h] of structures) {
    obstacles.push({ id: `${kind}_${obstacleId}`, kind, x, y, w, h, r: kind === 'tower' ? Math.min(w, h) / 2 : undefined });
    obstacleId += 1;
  }

  // Randomized nature makes every room's map varied while remaining deterministic.
  for (let i = 0; i < 235; i += 1) {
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
  for (let i = 0; i < 74; i += 1) {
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
  const physicsBody = createPlayerPhysicsBody(ctx.physics, spawn.x, spawn.y);
  return {
    id,
    name,
    isBot,
    x: spawn.x,
    y: spawn.y,
    aim: 0,
    body: physicsBody.body,
    collider: physicsBody.collider,
    moveX: 0,
    moveY: 0,
    fire: false,
    build: false,
    pickup: false,
    reloadRequest: false,
    slot1: false,
    slot2: false,
    slot3: false,
    prevBuild: false,
    prevPickup: false,
    prevReload: false,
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
      removePhysicsBody(ctx.physics, state.players[id].body);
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
    if (bot.deadFrames > 0 || state.phase !== 'playing') {
      bot.moveX = 0;
      bot.moveY = 0;
      bot.fire = false;
      bot.pickup = false;
      bot.build = false;
      bot.reloadRequest = false;
      continue;
    }

    let targetPlayer: Player | null = null;
    let targetDistance = Number.POSITIVE_INFINITY;
    for (const otherId of ids) {
      if (otherId === id) continue;
      const other = state.players[otherId];
      // Bots are opponents too: Starta and Bothan can target each other instead of teaming.
      if (other.deadFrames > 0) continue;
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
      // No bot-side interaction cooldown: interact as soon as an item/chest is in range.
      bot.pickup = true;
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

  // Remove the previous round's map bodies before making the new deterministic map.
  for (const obstacle of state.obstacles) removePhysicsBody(ctx.physics, obstacle.body);
  for (const wall of state.walls) removePhysicsBody(ctx.physics, wall.body);

  const map = createMap(ctx);
  state.obstacles = map.obstacles;
  addMapPhysics(ctx.physics, state.obstacles);
  state.chests = map.chests;
  state.walls = [];
  state.loot = [];
  state.bullets = [];
  state.nextEntityId = 1;
  state.storm = { x: WORLD_W / 2, y: WORLD_H / 2, radius: 2340 };

  const ids = Object.keys(state.players).sort();
  for (const id of ids) state.players[id].deadFrames = 1;
  for (let index = 0; index < ids.length; index += 1) {
    const player = state.players[ids[index]];
    player.colorIndex = (index + (state.round - 1) * 11) % PLAYER_COLOR_COUNT;
    const spawn = findSpawn(state, ctx, player.id);
    player.x = spawn.x;
    player.y = spawn.y;
    setPlayerPhysicsPosition(ctx.physics, player, spawn.x, spawn.y);
    setPlayerCollisionSensor(ctx.physics, player, false);
    player.aim = 0;
    player.moveX = 0; player.moveY = 0;
    player.fire = false; player.build = false; player.pickup = false; player.reloadRequest = false;
    player.slot1 = false; player.slot2 = false; player.slot3 = false;
    player.prevBuild = false; player.prevPickup = false; player.prevReload = false;
    player.prevSlot1 = false; player.prevSlot2 = false; player.prevSlot3 = false;
    player.health = 100; player.shield = 0; player.deadFrames = 0;
    player.kills = 0; player.deaths = 0; player.wood = 50;
    player.weapons = [{ type: 'pistol', ammo: 12, reserve: 60 }, null, null];
    player.activeSlot = 0; player.cooldown = 0; player.reloadFrames = 0; player.reloading = false;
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
    const type = loot.type;
    const existingIndex = player.weapons.findIndex((weapon) => weapon?.type === type);
    if (existingIndex >= 0) {
      const existing = player.weapons[existingIndex];
      if (existing) existing.reserve += Math.max(WEAPONS[type].magazine, 12);
      player.activeSlot = existingIndex;
      player.reloading = false;
      player.reloadFrames = 0;
      player.cooldown = 0;
      return true;
    }
    let slot = player.weapons.findIndex((weapon, index) => index > 0 && weapon === null);
    if (slot < 0) slot = player.activeSlot;
    const ammo = startingWeaponAmmo(type);
    player.weapons[slot] = { type, ammo: ammo.ammo, reserve: ammo.reserve };
    player.activeSlot = slot;
    player.reloadFrames = 0;
    player.reloading = false;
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
    player.wood = Math.min(500, player.wood + loot.amount);
    return true;
  }
  if (loot.type === 'ammo') {
    const weapon = activeWeapon(player);
    if (!weapon) return false;
    weapon.reserve += loot.amount;
    return true;
  }
  return false;
}

function tryPickup(state: FortmoddState, player: Player, ctx: any): void {
  // Pick the closest usable target, so a nearby floor item is not blocked by a more distant chest.
  let nearestChestIndex = -1;
  // Generous 112-unit reach makes interaction reliable without requiring pixel-perfect positioning.
  let nearestChestDist = 112 * 112;
  for (let i = 0; i < state.chests.length; i += 1) {
    const chest = state.chests[i];
    const d = distanceSquared(player.x, player.y, chest.x, chest.y);
    if (d < nearestChestDist) {
      nearestChestDist = d;
      nearestChestIndex = i;
    }
  }

  let nearestLootIndex = -1;
  let nearestLootDist = 112 * 112;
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
    const choices: Array<Loot['type']> = ['rifle', 'shotgun', 'smg', 'sniper', 'burst', 'heavy_pistol', 'shield', 'medkit', 'wood', 'ammo'];
    const type = choices[Math.floor(ctx.rng() * choices.length)];
    const amount = type === 'shield' ? 25 : type === 'medkit' ? 35 : type === 'wood' ? 35 : type === 'ammo' ? 30 : 1;
    const item: Loot = { id: makeId(state, 'loot'), x: chest.x + (ctx.rng() - 0.5) * 16, y: chest.y + (ctx.rng() - 0.5) * 16, type, amount };
    // Grant the chest reward on this exact interaction tick; only unusable consumables stay on the ground.
    if (!equipLoot(player, item)) state.loot.push(item);
    return;
  }

  if (nearestLootIndex >= 0) {
    const loot = state.loot[nearestLootIndex];
    if (equipLoot(player, loot)) state.loot.splice(nearestLootIndex, 1);
  }
}

function placeWall(state: FortmoddState, player: Player, ctx: any): void {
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

  const body = ctx.physics.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(x + BUILD_SIZE / 2, y + BUILD_SIZE / 2)
  );
  ctx.physics.createCollider(
    RAPIER.ColliderDesc.cuboid(BUILD_SIZE / 2, BUILD_SIZE / 2).setFriction(0).setRestitution(0),
    body
  );
  state.walls.push({ id: makeId(state, 'wall'), x, y, w: BUILD_SIZE, h: BUILD_SIZE, hp: 150, body: body.handle });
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

function damagePlayer(state: FortmoddState, target: Player, amount: number, attackerId: string | undefined, ctx: any): void {
  if (target.deadFrames > 0) return;
  const shieldDamage = Math.min(target.shield, amount);
  target.shield -= shieldDamage;
  target.health -= amount - shieldDamage;
  if (target.health > 0) return;

  target.health = 0;
  target.deadFrames = RESPAWN_FRAMES;
  setPlayerPhysicsVelocity(ctx.physics, target, 0, 0);
  setPlayerCollisionSensor(ctx.physics, target, true);
  target.deaths += 1;
  if (attackerId && attackerId !== target.id) {
    const attacker = state.players[attackerId];
    if (attacker) attacker.kills += 1;
  }
  spawnLoot(state, target.x + 18, target.y, 'wood', 20);
  spawnLoot(state, target.x - 18, target.y, 'ammo', 20);
}

function bulletHitsObstacle(bullet: Bullet, obstacle: Obstacle): boolean {
  if (obstacle.kind === 'bush') return false;
  if (obstacle.kind === 'tree' || obstacle.kind === 'rock') {
    const radius = (obstacle.r ?? 12) + 3;
    return distanceSquared(bullet.x, bullet.y, obstacle.x, obstacle.y) < radius * radius;
  }
  return bullet.x >= obstacle.x - 2 && bullet.x <= obstacle.x + (obstacle.w ?? 60) + 2 && bullet.y >= obstacle.y - 2 && bullet.y <= obstacle.y + (obstacle.h ?? 60) + 2;
}

function updateBullet(state: FortmoddState, bullet: Bullet, ctx: any): void {
  bullet.x += bullet.vx;
  bullet.y += bullet.vy;
  bullet.life -= 1;
  if (bullet.life <= 0 || bullet.x < 0 || bullet.y < 0 || bullet.x > WORLD_W || bullet.y > WORLD_H) return;

  for (let i = 0; i < state.walls.length; i += 1) {
    const wall = state.walls[i];
    if (bullet.x >= wall.x && bullet.x <= wall.x + wall.w && bullet.y >= wall.y && bullet.y <= wall.y + wall.h) {
      wall.hp -= bullet.damage;
      bullet.life = 0;
      if (wall.hp <= 0) {
        removePhysicsBody(ctx.physics, wall.body);
        state.walls.splice(i, 1);
      }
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
    if (id === bullet.owner || target.deadFrames > 0) continue;
    if (distanceSquared(bullet.x, bullet.y, target.x, target.y) <= (PLAYER_R + 3) * (PLAYER_R + 3)) {
      damagePlayer(state, target, bullet.damage, bullet.owner, ctx);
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
  version: '7',
  // Rapier 2D is instantiated by the SDK as part of the deterministic simulation world.
  physics: rapier(RAPIER, { gravity: { x: 0, y: 0 }, timestep: 1 / 20 }),
  // Predict the whole deterministic world so local gameplay stays responsive.
  predict: 'world',
  tickRate: 20,
  maxPlayers: 32,
  input: {
    move: ['i8', 'i8'],
    aim: 'u16',
    buttons: { flags: ['fire', 'build', 'pickup', 'reload', 'slot1', 'slot2', 'slot3'] },
  },

  init(ctx): FortmoddState {
    const map = createMap(ctx);
    addMapPhysics(ctx.physics, map.obstacles);
    createWorldBoundaryColliders(ctx.physics);
    return {
      players: {},
      obstacles: map.obstacles,
      walls: [],
      loot: [],
      chests: map.chests,
      bullets: [],
      storm: { x: WORLD_W / 2, y: WORLD_H / 2, radius: 2340 },
      nextEntityId: 1,
      frame: 0,
      roundFrame: 0,
      round: 0,
      phase: 'waiting',
      phaseFrame: 0,
    };
  },

  join(state: FortmoddState, id: string, ctx, info) {
    state.players[id] = makePlayer(state, id, (info.name || 'Player').slice(0, 18), false, ctx);
    syncBots(state, ctx);
  },

  leave(state: FortmoddState, id: string, ctx) {
    const leaving = state.players[id];
    if (leaving) removePhysicsBody(ctx.physics, leaving.body);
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
    player.slot1 = input.buttons.slot1;
    player.slot2 = input.buttons.slot2;
    player.slot3 = input.buttons.slot3;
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
    if (state.roundFrame >= ROUND_DURATION_FRAMES) {
      state.phase = 'intermission';
      state.phaseFrame = ctx.frame;
      state.roundFrame = ROUND_DURATION_FRAMES;
      state.bullets = [];
      for (const id of playerIds) {
        const p = state.players[id];
        p.fire = false; p.build = false; p.pickup = false; p.reloadRequest = false;
        p.moveX = 0; p.moveY = 0;
      }
      return;
    }

    updateBotInputs(state, ctx);
    const ticksAfterStart = Math.max(0, state.roundFrame - STORM_START_FRAME);
    state.storm.radius = Math.max(170, 2340 - ticksAfterStart * 0.28);

    // Pass 1: age respawns/timers and prepare deterministic Rapier velocities.
    // The speed is 7.2 world units per tick at 20 Hz (144 units/second).
    for (const id of playerIds) {
      const player = state.players[id];
      if (player.deadFrames > 0) {
        player.deadFrames -= 1;
        setPlayerPhysicsVelocity(ctx.physics, player, 0, 0);
        if (player.deadFrames === 0) {
          const spawn = findSpawn(state, ctx, player.id);
          player.x = spawn.x;
          player.y = spawn.y;
          setPlayerPhysicsPosition(ctx.physics, player, spawn.x, spawn.y);
          setPlayerCollisionSensor(ctx.physics, player, false);
          player.health = 100;
          player.shield = 0;
          player.wood = Math.max(player.wood, 30);
          player.weapons = [{ type: 'pistol', ammo: 12, reserve: 60 }, null, null];
          player.activeSlot = 0;
          player.cooldown = 0;
          player.reloadFrames = 0;
          player.reloading = false;
          // colorIndex deliberately persists through death/respawn within a round.
        } else {
          setPlayerCollisionSensor(ctx.physics, player, true);
        }
        player.prevBuild = player.build;
        player.prevPickup = player.pickup;
        player.prevReload = player.reloadRequest;
        player.prevSlot1 = player.slot1;
        player.prevSlot2 = player.slot2;
        player.prevSlot3 = player.slot3;
        continue;
      }

      if (player.cooldown > 0) player.cooldown -= 1;
      if (player.reloadFrames > 0) {
        player.reloadFrames -= 1;
        if (player.reloadFrames === 0) finishReload(player);
      }

      const moveLength = Math.sqrt(player.moveX * player.moveX + player.moveY * player.moveY);
      const speed = moveLength > 0.01 ? 144 / Math.max(1, moveLength) : 0;
      setPlayerPhysicsVelocity(ctx.physics, player, player.moveX * speed, player.moveY * speed);
    }

    // Exactly one deterministic physics step per simulation frame.
    ctx.physics.step();
    for (const id of playerIds) syncPlayerFromPhysics(ctx.physics, state.players[id]);

    // Pass 2: interactions and game actions use the positions Rapier resolved this tick.
    for (const id of playerIds) {
      const player = state.players[id];
      if (player.deadFrames > 0) continue;

      if (player.pickup) tryPickup(state, player, ctx);

      if (player.slot1 && !player.prevSlot1 && player.weapons[0]) {
        player.activeSlot = 0; player.reloading = false; player.reloadFrames = 0; player.cooldown = 0;
      }
      if (player.slot2 && !player.prevSlot2 && player.weapons[1]) {
        player.activeSlot = 1; player.reloading = false; player.reloadFrames = 0; player.cooldown = 0;
      }
      if (player.slot3 && !player.prevSlot3 && player.weapons[2]) {
        player.activeSlot = 2; player.reloading = false; player.reloadFrames = 0; player.cooldown = 0;
      }
      if (player.build && !player.prevBuild) placeWall(state, player, ctx);
      if (player.reloadRequest && !player.prevReload) beginReload(player);
      if (player.fire) shoot(state, player, ctx);

      if (state.roundFrame % 20 === 0 && distanceSquared(player.x, player.y, state.storm.x, state.storm.y) > state.storm.radius * state.storm.radius) {
        damagePlayer(state, player, 4, undefined, ctx);
      }

      player.prevBuild = player.build;
      player.prevPickup = player.pickup;
      player.prevReload = player.reloadRequest;
      player.prevSlot1 = player.slot1;
      player.prevSlot2 = player.slot2;
      player.prevSlot3 = player.slot3;
    }

    for (const bullet of state.bullets) updateBullet(state, bullet, ctx);
    state.bullets = state.bullets.filter((bullet) => bullet.life > 0);
    state.walls = state.walls.filter((wall) => wall.hp > 0);
  },

  fingerprint(state: FortmoddState, id: string, { physics }: any) {
    return bodyFingerprint(physics, state.players[id].body);
  },

  render(state: FortmoddState, { physics }: any) {
    return { ...state, bodies: renderBodies(physics) };
  },
});
