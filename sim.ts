import { defineSim } from '@moddio/sim';

const WORLD_W = 3200;
const WORLD_H = 2400;
const PLAYER_R = 13;
const BUILD_SIZE = 48;
const TWO_PI = Math.PI * 2;
const RESPAWN_FRAMES = 100;
const STORM_START_FRAME = 900; // 45 seconds at 20 ticks per second

const WEAPONS = {
  pistol:  { label: 'Pistol',  magazine: 12, damage: 18, cooldown: 8,  speed: 24, pellets: 1, spread: 0.035, reload: 28 },
  rifle:   { label: 'Rifle',   magazine: 30, damage: 12, cooldown: 3,  speed: 27, pellets: 1, spread: 0.045, reload: 38 },
  shotgun: { label: 'Shotgun', magazine: 5,  damage: 9,  cooldown: 20, speed: 20, pellets: 6, spread: 0.25,  reload: 42 },
} as const;

type WeaponType = keyof typeof WEAPONS;
type WeaponStack = { type: WeaponType; ammo: number; reserve: number };
type Obstacle = { id: string; kind: 'house' | 'tree' | 'rock'; x: number; y: number; w?: number; h?: number; r?: number };
type Wall = { id: string; x: number; y: number; w: number; h: number; hp: number };
type Loot = { id: string; x: number; y: number; type: 'rifle' | 'shotgun' | 'shield' | 'medkit' | 'wood' | 'ammo'; amount: number };
type Chest = { id: string; x: number; y: number };
type Bullet = { id: string; owner: string; x: number; y: number; vx: number; vy: number; damage: number; life: number };
type Player = {
  id: string; name: string; x: number; y: number; aim: number;
  moveX: number; moveY: number; fire: boolean; build: boolean; pickup: boolean; reloadRequest: boolean;
  slot1: boolean; slot2: boolean; slot3: boolean;
  prevBuild: boolean; prevPickup: boolean; prevReload: boolean; prevSlot1: boolean; prevSlot2: boolean; prevSlot3: boolean;
  health: number; shield: number; deadFrames: number; kills: number; deaths: number;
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
  const houses: Array<[number, number, number, number]> = [
    [360, 310, 150, 112], [770, 280, 170, 125], [1270, 330, 145, 115], [2140, 285, 170, 125], [2670, 380, 145, 110],
    [420, 790, 180, 125], [970, 770, 150, 115], [2020, 800, 180, 130], [2580, 850, 170, 120],
    [350, 1500, 160, 120], [920, 1740, 185, 130], [2120, 1580, 155, 120], [2670, 1770, 180, 130],
    [1420, 1930, 170, 120], [1630, 570, 155, 110],
  ];
  let obstacleId = 1;
  for (const [x, y, w, h] of houses) {
    obstacles.push({ id: `house_${obstacleId}`, kind: 'house', x, y, w, h });
    obstacleId += 1;
  }

  // Scatter trees and rocks with the simulation's seeded RNG, keeping the spawn area clear.
  for (let i = 0; i < 96; i += 1) {
    const x = 70 + ctx.rng() * (WORLD_W - 140);
    const y = 70 + ctx.rng() * (WORLD_H - 140);
    if (distanceSquared(x, y, WORLD_W / 2, WORLD_H / 2) < 275 * 275) continue;
    let overlaps = false;
    for (const obstacle of obstacles) {
      if (obstacle.kind === 'house') {
        const expanded = { x: obstacle.x - 30, y: obstacle.y - 30, w: (obstacle.w ?? 0) + 60, h: (obstacle.h ?? 0) + 60 };
        if (x >= expanded.x && x <= expanded.x + expanded.w && y >= expanded.y && y <= expanded.y + expanded.h) overlaps = true;
      } else if (distanceSquared(x, y, obstacle.x, obstacle.y) < 42 * 42) {
        overlaps = true;
      }
    }
    if (overlaps) continue;
    const kind = ctx.rng() < 0.78 ? 'tree' : 'rock';
    obstacles.push({ id: `${kind}_${obstacleId}`, kind, x, y, r: kind === 'tree' ? 21 : 13 });
    obstacleId += 1;
  }

  const chestPositions: Array<[number, number]> = [
    [550, 470], [960, 440], [1450, 460], [2220, 480], [2760, 520],
    [570, 950], [1120, 910], [2100, 970], [2720, 1010],
    [460, 1660], [1060, 1890], [2190, 1740], [2780, 1940], [1510, 2050],
    [1740, 720], [1620, 1270], [790, 1320], [2430, 1320],
  ];
  const chests = chestPositions.map(([x, y], index) => ({ id: `chest_${index + 1}`, x, y }));
  return { obstacles, chests };
}

function activeWeapon(player: Player): WeaponStack | null {
  return player.weapons[player.activeSlot] ?? null;
}

function spawnLoot(state: FortmoddState, x: number, y: number, type: Loot['type'], amount = 1): void {
  state.loot.push({ id: makeId(state, 'loot'), x, y, type, amount });
}

function equipLoot(player: Player, loot: Loot): boolean {
  if (loot.type === 'rifle' || loot.type === 'shotgun') {
    const type: WeaponType = loot.type;
    const existingIndex = player.weapons.findIndex((weapon) => weapon?.type === type);
    if (existingIndex >= 0) {
      const existing = player.weapons[existingIndex];
      if (existing) existing.reserve += type === 'rifle' ? 45 : 12;
      player.activeSlot = existingIndex;
      return true;
    }
    let slot = player.weapons.findIndex((weapon, index) => index > 0 && weapon === null);
    if (slot < 0) slot = player.activeSlot;
    const stats = WEAPONS[type];
    player.weapons[slot] = {
      type,
      ammo: type === 'rifle' ? 24 : 4,
      reserve: type === 'rifle' ? 60 : 16,
    };
    player.activeSlot = slot;
    player.reloadFrames = 0;
    player.reloading = false;
    player.cooldown = stats.cooldown;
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
  let nearestChestIndex = -1;
  let nearestChestDist = 56 * 56;
  for (let i = 0; i < state.chests.length; i += 1) {
    const chest = state.chests[i];
    const d = distanceSquared(player.x, player.y, chest.x, chest.y);
    if (d < nearestChestDist) {
      nearestChestDist = d;
      nearestChestIndex = i;
    }
  }
  if (nearestChestIndex >= 0) {
    const chest = state.chests.splice(nearestChestIndex, 1)[0];
    const choices: Array<Loot['type']> = ['rifle', 'shotgun', 'shield', 'medkit', 'wood', 'ammo'];
    const type = choices[Math.floor(ctx.rng() * choices.length)];
    const amount = type === 'shield' ? 25 : type === 'medkit' ? 35 : type === 'wood' ? 35 : type === 'ammo' ? 30 : 1;
    spawnLoot(state, chest.x + (ctx.rng() - 0.5) * 16, chest.y + (ctx.rng() - 0.5) * 16, type, amount);
    return;
  }

  let nearestLootIndex = -1;
  let nearestLootDist = 54 * 54;
  for (let i = 0; i < state.loot.length; i += 1) {
    const loot = state.loot[i];
    const d = distanceSquared(player.x, player.y, loot.x, loot.y);
    if (d < nearestLootDist) {
      nearestLootDist = d;
      nearestLootIndex = i;
    }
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
  if (target.deadFrames > 0) return;
  const shieldDamage = Math.min(target.shield, amount);
  target.shield -= shieldDamage;
  target.health -= amount - shieldDamage;
  if (target.health > 0) return;

  target.health = 0;
  target.deadFrames = RESPAWN_FRAMES;
  target.deaths += 1;
  if (attackerId && attackerId !== target.id) {
    const attacker = state.players[attackerId];
    if (attacker) attacker.kills += 1;
  }
  spawnLoot(state, target.x + 18, target.y, 'wood', 20);
  spawnLoot(state, target.x - 18, target.y, 'ammo', 20);
}

function bulletHitsObstacle(bullet: Bullet, obstacle: Obstacle): boolean {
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
    if (id === bullet.owner || target.deadFrames > 0) continue;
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
  version: '1',
  tickRate: 20,
  maxPlayers: 32,
  input: {
    move: ['i8', 'i8'],
    aim: 'u16',
    buttons: { flags: ['fire', 'build', 'pickup', 'reload', 'slot1', 'slot2', 'slot3'] },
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
      storm: { x: WORLD_W / 2, y: WORLD_H / 2, radius: 1250 },
      nextEntityId: 1,
      frame: 0,
    };
  },

  join(state: FortmoddState, id: string, ctx, info) {
    const spawn = findSpawn(state, ctx, id);
    state.players[id] = {
      id,
      name: (info.name || 'Player').slice(0, 18),
      x: spawn.x,
      y: spawn.y,
      aim: 0,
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
      wood: 50,
      weapons: [{ type: 'pistol', ammo: 12, reserve: 60 }, null, null],
      activeSlot: 0,
      cooldown: 0,
      reloadFrames: 0,
      reloading: false,
    };
  },

  leave(state: FortmoddState, id: string) {
    delete state.players[id];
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
    const ticksAfterStart = Math.max(0, ctx.frame - STORM_START_FRAME);
    state.storm.radius = Math.max(170, 1250 - ticksAfterStart * 0.27);

    const playerIds = Object.keys(state.players).sort();
    for (const id of playerIds) {
      const player = state.players[id];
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
      if (moveLength > 0.01) {
        const dx = (player.moveX / Math.max(1, moveLength)) * 7.2;
        const dy = (player.moveY / Math.max(1, moveLength)) * 7.2;
        const nextX = player.x + dx;
        if (!positionBlocked(state, nextX, player.y, PLAYER_R, player.id)) player.x = nextX;
        const nextY = player.y + dy;
        if (!positionBlocked(state, player.x, nextY, PLAYER_R, player.id)) player.y = nextY;
      }

      if (player.slot1 && !player.prevSlot1 && player.weapons[0]) {
        player.activeSlot = 0; player.reloading = false; player.reloadFrames = 0;
      }
      if (player.slot2 && !player.prevSlot2 && player.weapons[1]) {
        player.activeSlot = 1; player.reloading = false; player.reloadFrames = 0;
      }
      if (player.slot3 && !player.prevSlot3 && player.weapons[2]) {
        player.activeSlot = 2; player.reloading = false; player.reloadFrames = 0;
      }
      if (player.pickup && !player.prevPickup) tryPickup(state, player, ctx);
      if (player.build && !player.prevBuild) placeWall(state, player);
      if (player.reloadRequest && !player.prevReload) beginReload(player);
      if (player.fire) shoot(state, player, ctx);

      if (ctx.frame % 20 === 0 && distanceSquared(player.x, player.y, state.storm.x, state.storm.y) > state.storm.radius * state.storm.radius) {
        damagePlayer(state, player, 4);
      }

      player.prevBuild = player.build;
      player.prevPickup = player.pickup;
      player.prevReload = player.reloadRequest;
      player.prevSlot1 = player.slot1;
      player.prevSlot2 = player.slot2;
      player.prevSlot3 = player.slot3;
    }

    for (const bullet of state.bullets) updateBullet(state, bullet);
    state.bullets = state.bullets.filter((bullet) => bullet.life > 0);
    state.walls = state.walls.filter((wall) => wall.hp > 0);
  },
});
