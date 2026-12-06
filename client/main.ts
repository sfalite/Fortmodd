import { atMenu, controls, joinRoom, mergeSelf, pageRooms, playInWorker, project, switchRoom } from '@moddio/client/browser';
import { Sound, sound } from '@pixi/sound';
import { PixiCanvasContext } from './pixi-renderer';
import { EntityComponentIndex } from './entity-index';

const WORLD_W = 6000;
const WORLD_H = 4500;
const LAND_MARGIN = 260;
const BUILD_SIZE = 48;
const WALL_WOOD_COST = 10;
const WALL_MAX_HP = 150;
const MAX_BUILD_DISTANCE = 120; // short building reach: 71% less than the previous 420 units
const CAMERA_ZOOM_DESKTOP = 1.45; // closer framing around players and bots
const CAMERA_ZOOM_MOBILE = 1.28; // stronger close-up on narrow screens too
function cameraZoomForWidth(width: number): number { return width < 520 ? CAMERA_ZOOM_MOBILE : CAMERA_ZOOM_DESKTOP; }
const MATCH_COUNTDOWN_FRAMES = 200; // 10 seconds at 20 ticks per second
const VICTORY_FRAMES = 200; // winner scoreboard remains for ten seconds
const INTERMISSION_FRAMES = 200; // compatibility for rooms still reporting the older phase
const canvas = document.querySelector<HTMLCanvasElement>('#game');
const serverMenu = document.querySelector<HTMLDivElement>('#server-menu');
const serverList = document.querySelector<HTMLDivElement>('#server-list');
const menuStatus = document.querySelector<HTMLDivElement>('#menu-status');
const menuDescription = document.querySelector<HTMLParagraphElement>('#menu-description');
const quickPlayButton = document.querySelector<HTMLButtonElement>('#quick-play');
const returnMatchButton = document.querySelector<HTMLButtonElement>('#return-match');
const refreshServersButton = document.querySelector<HTMLButtonElement>('#refresh-servers');
const menuToggleButton = document.querySelector<HTMLButtonElement>('#open-menu');
const gameSettingsButton = document.querySelector<HTMLButtonElement>('#game-settings');
const devSuiteToggle = document.querySelector<HTMLButtonElement>('#dev-suite-toggle');
const devSuiteOverlay = document.querySelector<HTMLDivElement>('#dev-suite-overlay');
const devSuiteClose = document.querySelector<HTMLButtonElement>('#dev-suite-close');
const devPerformanceData = document.querySelector<HTMLElement>('#dev-performance-data');
const devPerformanceGraph = document.querySelector<HTMLCanvasElement>('#dev-performance-graph');
const devWorldData = document.querySelector<HTMLElement>('#dev-world-data');
const devMapEditorTab = document.querySelector<HTMLButtonElement>('#dev-map-editor-tab');
const devMapJson = document.querySelector<HTMLTextAreaElement>('#dev-map-json');
const devEditorStatus = document.querySelector<HTMLElement>('#dev-editor-status');
const devLoadPois = document.querySelector<HTMLButtonElement>('#dev-load-pois');
const devSavePois = document.querySelector<HTMLButtonElement>('#dev-save-pois');
const devDownloadPois = document.querySelector<HTMLButtonElement>('#dev-download-pois');
const devExportWorld = document.querySelector<HTMLButtonElement>('#dev-export-world');
const devTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-dev-tab]'));
const entityComponentIndex = new EntityComponentIndex();
const devFrameTimes: number[] = [];
let devSuiteLastRefresh = 0;
let devSuiteLastFrameAt = performance.now();
let devSuiteLastFrame = -1;
const settingsOverlay = document.querySelector<HTMLDivElement>('#settings-overlay');
const openSettingsMenuButton = document.querySelector<HTMLButtonElement>('#open-settings-menu');
const settingsCloseButton = document.querySelector<HTMLButtonElement>('#settings-close');
const audioMuteButton = document.querySelector<HTMLButtonElement>('#audio-mute');
const audioMasterSlider = document.querySelector<HTMLInputElement>('#audio-master');
const audioWeaponsSlider = document.querySelector<HTMLInputElement>('#audio-weapons');
const audioEffectsSlider = document.querySelector<HTMLInputElement>('#audio-effects');
const audioMasterOutput = document.querySelector<HTMLOutputElement>('#audio-master-value');
const audioWeaponsOutput = document.querySelector<HTMLOutputElement>('#audio-weapons-value');
const audioEffectsOutput = document.querySelector<HTMLOutputElement>('#audio-effects-value');
const spectatorControls = document.querySelector<HTMLDivElement>('#spectator-controls');
const spectatorTargetName = document.querySelector<HTMLSpanElement>('#spectator-target-name');
const spectatorPrevButton = document.querySelector<HTMLButtonElement>('#spectator-prev');
const spectatorNextButton = document.querySelector<HTMLButtonElement>('#spectator-next');
if (!canvas) throw new Error('Fortmodd could not find its canvas.');
// PixiJS now renders every world and HUD drawing command to the actual game canvas.
// The compatibility context translates the existing Canvas-style drawing routines into Pixi display objects.
const pixiRenderer = new PixiCanvasContext(canvas);
const ctx = pixiRenderer as unknown as CanvasRenderingContext2D;

// Client-side performance telemetry. Ping is read from the modd.io connection's own report.
let displayedFps = 0;
let fpsFramesSinceSample = 0;
let fpsSampleStartedAt = performance.now();
let networkPingMs: number | null = null;
let lastPingSampleAt = 0;

const keys = controls(canvas, {
  buttons: [
    { key: 'e', label: 'Loot' },
    { key: 'q', label: 'Build' },
    { key: 'r', label: 'Reload' },
    { key: 'g', label: 'Drop weapon' },
    { key: '1', label: 'Slot 1' },
    { key: '2', label: 'Slot 2' },
    { key: '3', label: 'Slot 3' },
    { key: 'c', label: 'Ping map location' },
    { key: 'h', label: 'Use medkit or bandage' },
    { key: 'v', label: 'Repair nearby vehicle' },
    { key: 'f', label: 'Refuel nearby vehicle' },
  ],
});

let dpr = 1;
let pickupKeyHeld = false;
let jumpHeld = false;
let pendingSlotSelection = 0;
let pendingSlotFrames = 0;
let pendingJumpFrames = 0;
let pendingBuildConfirmFrames = 0;
let pendingBuildConfirmReleaseFrames = 0;
let pendingBuildCursor: { x: number; y: number } | null = null;
let buildModeActive = false;
let debugOverlayEnabled = false;
let fullMapOpen = false;
let lastRenderDurationMs = 0;
let lastSimFrameSeen = -1;
let simRateSampleStartedAt = performance.now();
let simFramesSinceSample = 0;
let displayedSimHz = 0;
let lastRenderCounts = { obstacles: 0, loot: 0, walls: 0, players: 0, vehicles: 0, npcs: 0 };
let latestGameState: GameState | null = null;
let spectatorTargetId: string | null = null;
let pendingReloadFrames = 0;
let pendingDropFrames = 0;
let pendingPickupFrames = 0;
let pendingDropReleaseFrames = 0;
let pendingPickupReleaseFrames = 0;
let pendingHealFrames = 0;
let pendingPingFrames = 0;
let pendingRepairFrames = 0;
let pendingRefuelFrames = 0;
const INPUT_LATCH_FRAMES = 15; // about 250 ms at 60 Hz; spans several 20 Hz simulation ticks

function queueSlotSelection(slot: number): void {
  pendingSlotSelection = slot;
  pendingSlotFrames = INPUT_LATCH_FRAMES;
}

window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (event.key === 'F3') { debugOverlayEnabled = !debugOverlayEnabled; event.preventDefault(); }
  if (!event.repeat && event.key === 'F8' && isFree2Win()) { toggleDevSuite(); event.preventDefault(); }
  if (event.key === 'Escape' && devSuiteOverlay && !devSuiteOverlay.hidden) { setDevSuiteOpen(false); event.preventDefault(); }
  if (!event.repeat && event.key.toLowerCase() === 'm') {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest('input, textarea, select, [contenteditable="true"]')) {
      fullMapOpen = !fullMapOpen;
      event.preventDefault();
    }
  }
  if (event.key.toLowerCase() === 'e') {
    pickupKeyHeld = true;
    if (!event.repeat) {
      if (pendingPickupFrames > 0) pendingPickupReleaseFrames = 1;
      pendingPickupFrames = INPUT_LATCH_FRAMES;
    }
  }
  if (!event.repeat && event.key.toLowerCase() === 'q') {
    buildModeActive = !buildModeActive;
    pendingBuildConfirmFrames = 0;
    pendingBuildConfirmReleaseFrames = 0;
    pendingBuildCursor = null;
    event.preventDefault();
  }
  if (!event.repeat && event.key.toLowerCase() === 'r') pendingReloadFrames = INPUT_LATCH_FRAMES;
  if (!event.repeat && event.key.toLowerCase() === 'h') { pendingHealFrames = INPUT_LATCH_FRAMES; event.preventDefault(); }
  if (!event.repeat && event.key.toLowerCase() === 'c') { pendingPingFrames = INPUT_LATCH_FRAMES; event.preventDefault(); }
  if (!event.repeat && event.key.toLowerCase() === 'v') { pendingRepairFrames = INPUT_LATCH_FRAMES; event.preventDefault(); }
  if (!event.repeat && event.key.toLowerCase() === 'f') { pendingRefuelFrames = INPUT_LATCH_FRAMES; event.preventDefault(); }
  if (!event.repeat && event.key.toLowerCase() === 'g') {
    if (pendingDropFrames > 0) pendingDropReleaseFrames = 1;
    pendingDropFrames = INPUT_LATCH_FRAMES;
    event.preventDefault();
  }
  if (!event.repeat && (event.key === '1' || event.key === '2' || event.key === '3')) {
    queueSlotSelection(Number(event.key));
    event.preventDefault();
  }
  if (event.code === 'Space') {
    if (!event.repeat) pendingJumpFrames = INPUT_LATCH_FRAMES;
    jumpHeld = true;
    event.preventDefault();
  }
});
window.addEventListener('keyup', (event: KeyboardEvent) => {
  if (event.key.toLowerCase() === 'e') pickupKeyHeld = false;
  if (event.code === 'Space') jumpHeld = false;
});
window.addEventListener('blur', () => { pickupKeyHeld = false; jumpHeld = false; buildModeActive = false; pendingSlotSelection = 0; pendingSlotFrames = 0; pendingJumpFrames = 0; pendingBuildConfirmFrames = 0; pendingBuildConfirmReleaseFrames = 0; pendingBuildCursor = null; pendingReloadFrames = 0; pendingDropFrames = 0; pendingPickupFrames = 0; pendingDropReleaseFrames = 0; pendingPickupReleaseFrames = 0; pendingHealFrames = 0; pendingPingFrames = 0; pendingRepairFrames = 0; pendingRefuelFrames = 0; });

// Inventory cards are clickable. Capture the pointer before the canvas aim/fire handler
// so clicking a card cannot also fire or move the player.
window.addEventListener('pointerdown', (event: PointerEvent) => {
  if (event.button !== 0 || !canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  const slotW = 76;
  const gap = 7;
  const totalW = slotW * 3 + gap * 2;
  const startX = (width - totalW) / 2;
  const slotY = height - 82;
  if (y >= slotY && y <= slotY + 54 && x >= startX && x < startX + totalW) {
    const offset = x - startX;
    const index = Math.floor(offset / (slotW + gap));
    const withinSlot = offset - index * (slotW + gap);
    if (index >= 0 && index <= 2 && withinSlot <= slotW) {
      queueSlotSelection(index + 1);
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
  }
  const localPlayer = latestGameState?.players?.[currentGame?.player ?? ''];
  const localVisualOffset = localPlayer && latestGameState ? visualOffsetForPlayer(latestGameState, localPlayer, performance.now()) : { x: 0, y: 0 };
  if (event.target === canvas && buildModeActive && serverMenu?.hidden && latestGameState?.phase === 'playing' && localPlayer && !localPlayer.eliminated && localPlayer.deadFrames === 0 && !localPlayer.inPlane && !localPlayer.parachuting) {
    if (pendingBuildConfirmFrames > 0) pendingBuildConfirmReleaseFrames = 3;
    pendingBuildConfirmFrames = INPUT_LATCH_FRAMES;
    const zoom = cameraZoomForWidth(width);
    pendingBuildCursor = { x: localPlayer.x + localVisualOffset.x + (x - width / 2) / zoom, y: localPlayer.y + localVisualOffset.y + (y - height / 2) / zoom };
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

function resizeCanvas(): void {
  // PixiJS owns the backing-buffer resolution and device-pixel-ratio scaling.
  // Game coordinates remain in CSS pixels so the existing input/camera math stays consistent.
  dpr = 1;
  const width = Math.max(320, canvas!.clientWidth || window.innerWidth);
  const height = Math.max(240, canvas!.clientHeight || window.innerHeight);
  pixiRenderer.resize(width, height);
  ctx!.setTransform(1, 0, 0, 1, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function aimToU16(): number {
  const dx = keys.mouse.x - (canvas!.clientWidth || window.innerWidth) / 2;
  const dy = keys.mouse.y - (canvas!.clientHeight || window.innerHeight) / 2;
  const angle = Math.atan2(dy, dx);
  const turn = (angle / (Math.PI * 2) + 1) % 1;
  return Math.max(0, Math.min(65535, Math.floor(turn * 65535)));
}

function getInput() {
  const movement = keys.move();
  const latchedSlot = pendingSlotFrames > 0 ? pendingSlotSelection : 0;
  if (pendingSlotFrames > 0) pendingSlotFrames -= 1;
  if (pendingSlotFrames === 0) pendingSlotSelection = 0;
  const jumpPulse = pendingJumpFrames > 0;
  if (pendingJumpFrames > 0) pendingJumpFrames -= 1;
  const forceBuildConfirmRelease = pendingBuildConfirmReleaseFrames > 0;
  if (pendingBuildConfirmReleaseFrames > 0) pendingBuildConfirmReleaseFrames -= 1;
  const buildConfirmPulse = pendingBuildConfirmFrames > 0 && !forceBuildConfirmRelease;
  if (pendingBuildConfirmFrames > 0) pendingBuildConfirmFrames -= 1;
  const reloadPulse = pendingReloadFrames > 0;
  if (pendingReloadFrames > 0) pendingReloadFrames -= 1;
  const pickupPulse = pendingPickupFrames > 0;
  if (pendingPickupFrames > 0) pendingPickupFrames -= 1;
  const dropPulse = pendingDropFrames > 0;
  if (pendingDropFrames > 0) pendingDropFrames -= 1;
  const healPulse = pendingHealFrames > 0; if (pendingHealFrames > 0) pendingHealFrames -= 1;
  const pingPulse = pendingPingFrames > 0; if (pendingPingFrames > 0) pendingPingFrames -= 1;
  const repairPulse = pendingRepairFrames > 0; if (pendingRepairFrames > 0) pendingRepairFrames -= 1;
  const refuelPulse = pendingRefuelFrames > 0; if (pendingRefuelFrames > 0) pendingRefuelFrames -= 1;
  const forcePickupRelease = pendingPickupReleaseFrames > 0;
  if (pendingPickupReleaseFrames > 0) pendingPickupReleaseFrames -= 1;
  const forceDropRelease = pendingDropReleaseFrames > 0;
  if (pendingDropReleaseFrames > 0) pendingDropReleaseFrames -= 1;
  const width = canvas!.clientWidth || window.innerWidth;
  const height = canvas!.clientHeight || window.innerHeight;
  const localPlayer = latestGameState?.players?.[currentGame?.player ?? ''];
  const localVisualOffset = localPlayer && latestGameState ? visualOffsetForPlayer(latestGameState, localPlayer, performance.now()) : { x: 0, y: 0 };
  const zoom = cameraZoomForWidth(width);
  const cursorWorldX = buildConfirmPulse && pendingBuildCursor ? pendingBuildCursor.x : localPlayer ? localPlayer.x + localVisualOffset.x + (keys.mouse.x - width / 2) / zoom : WORLD_W / 2;
  const cursorWorldY = buildConfirmPulse && pendingBuildCursor ? pendingBuildCursor.y : localPlayer ? localPlayer.y + localVisualOffset.y + (keys.mouse.y - height / 2) / zoom : WORLD_H / 2;
  if (pendingBuildConfirmFrames === 0) pendingBuildCursor = null;
  return {
    move: [Math.max(-127, Math.min(127, Math.round(movement[0] * 127))), Math.max(-127, Math.min(127, Math.round(movement[1] * 127)))] as [number, number],
    aim: aimToU16(),
    cursor: [Math.max(0, Math.min(65535, Math.round(cursorWorldX / WORLD_W * 65535))), Math.max(0, Math.min(65535, Math.round(cursorWorldY / WORLD_H * 65535)))] as [number, number],
    buttons: {
      fire: keys.mouse.down && !buildModeActive && !fullMapOpen,
      build: buildModeActive,
      buildConfirm: buildConfirmPulse,
      pickup: !forcePickupRelease && (pickupKeyHeld || keys.pressed('e') || pickupPulse),
      reload: keys.pressed('r') || reloadPulse,
      drop: !forceDropRelease && (keys.pressed('g') || dropPulse),
      slot1: latchedSlot ? latchedSlot === 1 : keys.pressed('1'),
      slot2: latchedSlot ? latchedSlot === 2 : keys.pressed('2'),
      slot3: latchedSlot ? latchedSlot === 3 : keys.pressed('3'),
      jump: jumpHeld || jumpPulse,
      useHeal: keys.pressed('h') || healPulse,
      ping: keys.pressed('c') || pingPulse,
      repair: keys.pressed('v') || repairPulse,
      refuel: keys.pressed('f') || refuelPulse,
    },
  };
}

type WeaponStack = { type: 'pistol' | 'rifle' | 'shotgun' | 'smg' | 'sniper' | 'burst' | 'heavy_pistol' | 'carbine' | 'dmr' | 'minigun' | 'launcher' | 'grenade' | 'energy_blaster'; ammo: number; reserve: number; rarity?: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' };
type Player = {
  id: string; name: string; isBot?: boolean; x: number; y: number; aim: number; health: number; shield: number; vehicleId?: string | null;
  deadFrames: number; eliminated?: boolean; kills: number; deaths: number; damageDealt: number; wins: number; colorIndex: number; wood: number; coins: number; weapons: (WeaponStack | null)[]; activeSlot: number;
  reloadFrames: number; reloading: boolean; inPlane: boolean; parachuting: boolean; parachuteFrames: number; flightOffsetX?: number; flightOffsetY?: number;
  speedBoostFrames: number; stormGuardFrames: number; magnetFrames: number;
  bandages?: number; medkits?: number; repairKits?: number; fuelCans?: number; healingFrames?: number; healingKind?: 'medkit' | 'bandage' | null;
  roundSurvivalFrames?: number; roundLootCollected?: number; roundDamageTaken?: number;
  careerProfile?: CareerProfile; careerLoaded?: boolean; disconnected?: boolean;
  lastAttackerId?: string | null; lastDamageX?: number; lastDamageY?: number; lastDamageCritical?: boolean;
};
type BiomeKind = 'grassland' | 'desert' | 'snow' | 'forest' | 'wetlands';
type BiomeRegion = { id: string; kind: Exclude<BiomeKind, 'grassland'>; x: number; y: number; rx: number; ry: number; rotation: number };
type RoadSegment = { id: string; x1: number; y1: number; x2: number; y2: number; width: number };
type Rect = { x: number; y: number; w: number; h: number };
type Obstacle = { id: string; kind: 'building' | 'house' | 'tree' | 'rock' | 'cactus' | 'bush' | 'warehouse' | 'tower' | 'ruins' | 'lake' | 'farm' | 'crate'; x: number; y: number; w?: number; h?: number; r?: number; biome?: BiomeKind; buildingSize?: 'small' | 'medium' | 'large' | 'giant'; buildingStyle?: 'residential' | 'warehouse' | 'mansion' | 'hangar' | 'bunker'; hp?: number; maxHp?: number; partHp?: number[]; partMaxHp?: number[]; destroyedParts?: number[] };
type Wall = { id: string; x: number; y: number; w: number; h: number; hp: number };
type Debris = { id: string; x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; size: number; angle: number; spin: number; physicsBody?: number | null };
type PhysicsProp = { id: string; kind: 'crate' | 'barrel'; x: number; y: number; angle: number; size: number; hp: number; maxHp: number };
type CityDevice = { id: string; kind: 'lift'; x: number; y: number; w: number; h: number; active: boolean; phase: number; nextFlipFrame: number; nextActionFrame: number; pairId?: string };
type PhysicsDiagnostics = { bodyCount: number; dynamicBodies: number; staticBodies: number; activeActors: number; vehicles: number; npcs: number; physicsProps: number; physicalDebris: number; updatedFrame: number };
type FallenTree = { id: string; x: number; y: number; angle: number; length: number; radius: number; life: number; maxLife: number };
type Loot = { id: string; x: number; y: number; type: string; amount: number; rarity?: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'; ammo?: number; reserve?: number };
type WorldPing = { id: string; ownerId: string; x: number; y: number; createdFrame: number; expiresFrame: number };
type Chest = { id: string; x: number; y: number; kind?: 'normal' | 'supply' | 'elite' };
type DynamicEvent = { id: string; kind: 'supply_drop' | 'elite_cache' | 'loot_surge' | 'loot_convoy' | 'sandstorm' | 'snowfall' | 'rain' | 'fog' | 'lightning_storm'; x: number; y: number; radius: number; startFrame: number; landFrame: number; endFrame: number; phase: 'incoming' | 'active'; chestId?: string; endX?: number; endY?: number; lastLootFrame?: number };
type PointOfInterest = { id: string; name: string; kind: 'market' | 'snow_town' | 'forest_village' | 'desert_outpost' | 'harbor' | 'quarry' | 'research_site' | 'airfield'; x: number; y: number; radius: number };
type Vehicle = { id: string; kind: 'car' | 'truck' | 'bus' | 'boat'; x: number; y: number; angle: number; hp: number; maxHp: number; fuel: number; maxFuel: number; driverId: string | null; passengers: string[] };
type NPC = { id: string; name: string; kind: 'guard' | 'scout' | 'merchant'; x: number; y: number; homeX: number; homeY: number; angle: number; health: number; maxHealth: number; nextMoveFrame: number; moveAngle: number; attackCooldown: number; alertUntil: number };
type Bullet = { id: string; owner: string; x: number; y: number; vx: number; vy: number; damage: number; life: number; explosionRadius?: number; critical?: boolean };
type Explosion = { id: string; owner: string; x: number; y: number; radius: number; life: number; maxLife: number };
type GameState = {
  players: Record<string, Player>; obstacles: Obstacle[]; biomes: BiomeRegion[]; roads: RoadSegment[]; walls: Wall[]; loot: Loot[]; chests: Chest[]; bullets: Bullet[]; explosions: Explosion[]; pings?: WorldPing[]; debris?: Debris[]; physicsProps?: PhysicsProp[]; cityDevices?: CityDevice[]; physicsDiagnostics?: PhysicsDiagnostics; fallenTrees?: FallenTree[]; pois?: PointOfInterest[]; vehicles?: Vehicle[]; npcs?: NPC[]; dynamicEvent?: DynamicEvent | null; nextDynamicEventFrame?: number;
  storm: { x: number; y: number; radius: number }; plane: { active: boolean; x: number; y: number; angle: number; frame: number };
  frame: number; roundFrame: number; round: number;
  phase: 'waiting' | 'countdown' | 'playing' | 'victory' | 'intermission'; phaseFrame: number; winnerId?: string | null;
};

type VisualCorrection = {
  lastX: number; lastY: number; lastAt: number; lastFrame: number;
  offsetX: number; offsetY: number; offsetAt: number;
  modeKey: string;
};
type PlaneVisualCorrection = {
  lastX: number; lastY: number; lastAt: number; lastFrame: number;
  offsetX: number; offsetY: number; offsetAt: number;
  active: boolean;
};

// Do not run a second prediction timeline on top of modd.io's predict:'world'.
// Only soften visually impossible position corrections, based on simulation-frame
// deltas (not packet arrival time), so network jitter cannot inflate the threshold.
// The physics/state remain untouched; every offset below is renderer-only.
const CORRECTION_BLEND_MS = 105;
const PLAYER_MAX_STEP_PER_FRAME = 12.5;
const PLANE_MAX_STEP_PER_FRAME = 45;
const playerVisualCorrections = new Map<string, VisualCorrection>();
const entityVisualCorrections = new Map<string, VisualCorrection>();
let planeVisualCorrection: PlaneVisualCorrection | null = null;
let correctionPhaseKey = '';
let visualCorrectionCount = 0;
let lastVisualCorrectionDistance = 0;
let lastVisualCorrectionAt = 0;

type PositionSnapshot = { at: number; frame: number; x: number; y: number; rotation: number | null; modeKey: string };
const positionHistory = new Map<string, PositionSnapshot[]>();
let positionHistoryPhaseKey = '';
const POSITION_HISTORY_LIMIT = 12;

function interpolationDelayMs(): number {
  // A small jitter buffer adapts to measured RTT but is capped so the game never feels sluggish.
  return Math.max(65, Math.min(125, 65 + (networkPingMs ?? 80) * 0.2));
}

function appendPositionSnapshot(key: string, entity: { x: number; y: number; angle?: number; aim?: number }, frame: number, now: number, modeKey: string, active: Set<string>): void {
  active.add(key);
  const history = positionHistory.get(key) ?? [];
  const previous = history[history.length - 1];
  if (previous && (previous.modeKey !== modeKey || frame < previous.frame)) history.length = 0;
  const latest = history[history.length - 1];
  if (latest && latest.frame === frame) {
    latest.x = entity.x; latest.y = entity.y;
    latest.rotation = typeof entity.aim === 'number' ? entity.aim : typeof entity.angle === 'number' ? entity.angle : null;
    latest.at = now;
  } else {
    history.push({ at: now, frame, x: entity.x, y: entity.y, rotation: typeof entity.aim === 'number' ? entity.aim : typeof entity.angle === 'number' ? entity.angle : null, modeKey });
  }
  while (history.length > POSITION_HISTORY_LIMIT) history.shift();
  positionHistory.set(key, history);
}

function capturePositionSnapshots(state: GameState, frame: number, now: number): void {
  const phaseKey = `${state.phase}:${state.round}`;
  if (phaseKey !== positionHistoryPhaseKey) { positionHistory.clear(); positionHistoryPhaseKey = phaseKey; }
  const active = new Set<string>();
  for (const player of Object.values(state.players ?? {})) {
    // Passengers are rendered relative to the plane buffer, never from their own history.
    if (player.inPlane && state.plane?.active) continue;
    const mode = `${!!player.eliminated}:${player.deadFrames > 0}:${!!player.inPlane}:${!!player.parachuting}:${player.vehicleId ?? ''}`;
    appendPositionSnapshot(`player:${player.id}`, player, frame, now, mode, active);
  }
  for (const item of state.vehicles ?? []) appendPositionSnapshot(`vehicle:${item.id}`, item, frame, now, `${item.kind}:${item.driverId ?? ''}`, active);
  for (const item of state.npcs ?? []) appendPositionSnapshot(`npc:${item.id}`, item, frame, now, `${item.kind}:${item.health <= 0}`, active);
  for (const item of state.physicsProps ?? []) appendPositionSnapshot(`prop:${item.id}`, item, frame, now, item.kind, active);
  for (const item of state.debris ?? []) {
    if (item.physicsBody !== undefined) appendPositionSnapshot(`debris:${item.id}`, item, frame, now, String(item.physicsBody ?? ''), active);
  }
  if (state.plane?.active) appendPositionSnapshot('plane:main', state.plane, frame, now, 'active', active);
  for (const key of positionHistory.keys()) if (!active.has(key)) positionHistory.delete(key);
}

function interpolateAngle(a: number, b: number, t: number): number {
  const delta = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + delta * t;
}

function bufferedEntity<T extends { id: string; x: number; y: number; angle?: number; aim?: number }>(prefix: string, entity: T, modeKey: string, now: number): T {
  const history = positionHistory.get(`${prefix}:${entity.id}`);
  if (!history || history.length < 2 || history[history.length - 1].modeKey !== modeKey) return entity;
  const targetAt = now - interpolationDelayMs();
  if (targetAt < history[0].at || targetAt > history[history.length - 1].at) return entity;
  let left = history[0];
  let right = history[history.length - 1];
  for (let i = 1; i < history.length; i += 1) {
    if (history[i].at >= targetAt) { left = history[i - 1]; right = history[i]; break; }
  }
  const span = Math.max(1, right.at - left.at);
  const t = Math.max(0, Math.min(1, (targetAt - left.at) / span));
  const x = left.x + (right.x - left.x) * t;
  const y = left.y + (right.y - left.y) * t;
  const rotationKey = typeof entity.aim === 'number' ? 'aim' : typeof entity.angle === 'number' ? 'angle' : null;
  const rotation = rotationKey && left.rotation !== null && right.rotation !== null
    ? interpolateAngle(left.rotation, right.rotation, t)
    : null;
  const currentRotation = rotationKey ? entity[rotationKey] : undefined;
  if (Math.abs(x - entity.x) < 0.01 && Math.abs(y - entity.y) < 0.01 && (rotation === null || typeof currentRotation !== 'number' || Math.abs(interpolateAngle(currentRotation, rotation, 1) - currentRotation) < 0.002)) return entity;
  if (rotationKey && rotation !== null) return { ...entity, x, y, [rotationKey]: rotation } as T;
  return { ...entity, x, y };
}

function mapBufferedCollection<T>(items: T[] | undefined, buffer: (item: T) => T): T[] | undefined {
  if (!items?.length) return items;
  let output: T[] | null = null;
  for (let index = 0; index < items.length; index += 1) {
    const next = buffer(items[index]);
    if (next !== items[index]) { if (!output) output = items.slice(); output[index] = next; }
  }
  return output ?? items;
}

function stateForBufferedRendering(state: GameState, localId: string, now: number): GameState {
  // Buffer the plane only once, then make all passengers share that exact rendered
  // position plus their fixed seat offset. Independently interpolating every player
  // while the plane moves makes them appear to drift off and re-enter the aircraft.
  const sourcePlane = state.plane;
  let plane = sourcePlane;
  if (sourcePlane?.active) {
    const candidate = bufferedEntity('plane', { id: 'main', ...sourcePlane }, 'active', now);
    if (candidate.x !== sourcePlane.x || candidate.y !== sourcePlane.y || candidate.angle !== sourcePlane.angle) {
      plane = { ...sourcePlane, x: candidate.x, y: candidate.y, angle: candidate.angle };
    }
  }

  let players: Record<string, Player> | null = null;
  for (const [id, player] of Object.entries(state.players ?? {})) {
    if (player.inPlane && sourcePlane?.active && plane?.active) {
      const seatOffsetX = typeof player.flightOffsetX === 'number' ? player.flightOffsetX : player.x - sourcePlane.x;
      const seatOffsetY = typeof player.flightOffsetY === 'number' ? player.flightOffsetY : player.y - sourcePlane.y;
      const syncedPassenger = { ...player, x: plane.x + seatOffsetX, y: plane.y + seatOffsetY };
      if (Math.abs(syncedPassenger.x - player.x) > 0.001 || Math.abs(syncedPassenger.y - player.y) > 0.001) {
        if (!players) players = { ...state.players };
        players[id] = syncedPassenger;
      }
      // Includes the local player: while aboard, everyone is rendered in the same
      // coordinate space as the interpolated plane. Simulation inputs remain untouched.
      continue;
    }
    if (id === localId) continue;
    const mode = `${!!player.eliminated}:${player.deadFrames > 0}:${!!player.inPlane}:${!!player.parachuting}:${player.vehicleId ?? ''}`;
    const buffered = bufferedEntity('player', player, mode, now);
    if (buffered !== player) { if (!players) players = { ...state.players }; players[id] = buffered; }
  }
  const vehicles = mapBufferedCollection(state.vehicles, (item) => bufferedEntity('vehicle', item, `${item.kind}:${item.driverId ?? ''}`, now));
  const npcs = mapBufferedCollection(state.npcs, (item) => bufferedEntity('npc', item, `${item.kind}:${item.health <= 0}`, now));
  const physicsProps = mapBufferedCollection(state.physicsProps, (item) => bufferedEntity('prop', item, item.kind, now));
  const debris = mapBufferedCollection(state.debris, (item) => item.physicsBody !== undefined ? bufferedEntity('debris', item, String(item.physicsBody ?? ''), now) : item);
  if (!players && vehicles === state.vehicles && npcs === state.npcs && physicsProps === state.physicsProps && debris === state.debris && plane === state.plane) return state;
  return { ...state, players: players ?? state.players, vehicles, npcs, physicsProps, debris, plane };
}
function correctionOffset(filter: { offsetX: number; offsetY: number; offsetAt: number }, now: number): { x: number; y: number } {
  const age = Math.max(0, now - filter.offsetAt);
  const weight = Math.exp(-age / CORRECTION_BLEND_MS);
  return { x: filter.offsetX * weight, y: filter.offsetY * weight };
}

function captureEntityCorrections(
  prefix: string,
  items: Array<{ id: string; x: number; y: number; kind?: string; angle?: number; physicsBody?: number | null }>,
  maxStep: number,
  frame: number,
  now: number,
  physicalDebrisOnly = false,
  defaultKind = '',
): void {
  const present = new Set<string>();
  for (const entity of items) {
    if (physicalDebrisOnly && entity.physicsBody === undefined) continue;
    const key = `${prefix}:${entity.id}`;
    present.add(key);
    const modeKey = `${entity.kind ?? defaultKind}`;
    let filter = entityVisualCorrections.get(key);
    if (!filter) {
      entityVisualCorrections.set(key, { lastX: entity.x, lastY: entity.y, lastAt: now, lastFrame: frame, offsetX: 0, offsetY: 0, offsetAt: now, modeKey });
      continue;
    }
    const frameDelta = Math.max(1, Math.min(12, frame - filter.lastFrame));
    if (filter.modeKey !== modeKey) {
      filter.offsetX = 0; filter.offsetY = 0; filter.offsetAt = now;
    } else {
      const distance = Math.hypot(entity.x - filter.lastX, entity.y - filter.lastY);
      const threshold = maxStep * frameDelta + 5;
      if (distance > threshold && distance < 1800) {
        visualCorrectionCount += 1;
        lastVisualCorrectionDistance = distance;
        lastVisualCorrectionAt = now;
        const oldOffset = correctionOffset(filter, now);
        filter.offsetX = filter.lastX + oldOffset.x - entity.x;
        filter.offsetY = filter.lastY + oldOffset.y - entity.y;
        filter.offsetAt = now;
      }
    }
    filter.lastX = entity.x; filter.lastY = entity.y; filter.lastAt = now; filter.lastFrame = frame; filter.modeKey = modeKey;
  }
  for (const key of entityVisualCorrections.keys()) {
    if (key.startsWith(`${prefix}:`) && !present.has(key)) entityVisualCorrections.delete(key);
  }
}

function captureRenderCorrections(state: GameState): void {
  const now = performance.now();
  const frame = state.frame ?? 0;
  const phaseKey = `${state.phase}:${state.round}`;
  capturePositionSnapshots(state, frame, now);
  if (phaseKey !== correctionPhaseKey) {
    playerVisualCorrections.clear();
    entityVisualCorrections.clear();
    planeVisualCorrection = null;
    correctionPhaseKey = phaseKey;
  }

  const present = new Set<string>();
  for (const [id, player] of Object.entries(state.players ?? {})) {
    present.add(id);
    const modeKey = `${!!player.eliminated}:${(player.deadFrames ?? 0) > 0}:${!!player.inPlane}:${!!player.parachuting}`;
    const filter = playerVisualCorrections.get(id);
    if (!filter) {
      playerVisualCorrections.set(id, {
        lastX: player.x, lastY: player.y, lastAt: now, lastFrame: frame,
        offsetX: 0, offsetY: 0, offsetAt: now, modeKey,
      });
      continue;
    }

    const frameDelta = Math.max(1, Math.min(12, frame - filter.lastFrame));
    const statusChanged = filter.modeKey !== modeKey;
    // Flight passengers follow a shared plane correction in the renderer below.
    // Their individual positions must never get a separate smoothing filter.
    if (statusChanged || player.inPlane || (state.plane?.active && filter.modeKey.split(':')[2] === 'true')) {
      filter.offsetX = 0; filter.offsetY = 0; filter.offsetAt = now;
    } else {
      const distance = Math.hypot(player.x - filter.lastX, player.y - filter.lastY);
      const snapThreshold = PLAYER_MAX_STEP_PER_FRAME * frameDelta + 5;
      // Normal movement is at most about 10.2 world units per simulation tick. A
      // larger delta on one update is treated as reconciliation/network correction.
      // Frame-based thresholds stay stable when browser or network delivery is late.
      if (distance > snapThreshold && distance < 1400) {
        visualCorrectionCount += 1; lastVisualCorrectionDistance = distance; lastVisualCorrectionAt = now;
        const oldOffset = correctionOffset(filter, now);
        filter.offsetX = filter.lastX + oldOffset.x - player.x;
        filter.offsetY = filter.lastY + oldOffset.y - player.y;
        filter.offsetAt = now;
      }
    }
    filter.lastX = player.x;
    filter.lastY = player.y;
    filter.lastAt = now;
    filter.lastFrame = frame;
    filter.modeKey = modeKey;
  }
  for (const id of playerVisualCorrections.keys()) {
    if (!present.has(id)) playerVisualCorrections.delete(id);
  }

  captureEntityCorrections('vehicle', state.vehicles ?? [], 40, frame, now);
  captureEntityCorrections('npc', state.npcs ?? [], 19, frame, now);
  captureEntityCorrections('prop', state.physicsProps ?? [], 58, frame, now);
  captureEntityCorrections('debris', state.debris ?? [], 90, frame, now, true, 'physical');

  const plane = state.plane;
  if (!plane) { planeVisualCorrection = null; return; }
  if (!planeVisualCorrection || planeVisualCorrection.active !== !!plane.active || phaseKey !== correctionPhaseKey) {
    planeVisualCorrection = { lastX: plane.x, lastY: plane.y, lastAt: now, lastFrame: frame, offsetX: 0, offsetY: 0, offsetAt: now, active: !!plane.active };
    return;
  }
  const planeFilter = planeVisualCorrection;
  const planeFrameDelta = Math.max(1, Math.min(12, frame - planeFilter.lastFrame));
  if (plane.active && planeFilter.active) {
    const distance = Math.hypot(plane.x - planeFilter.lastX, plane.y - planeFilter.lastY);
    const snapThreshold = PLANE_MAX_STEP_PER_FRAME * planeFrameDelta + 8;
    if (distance > snapThreshold && distance < 1800) {
      visualCorrectionCount += 1; lastVisualCorrectionDistance = distance; lastVisualCorrectionAt = now;
      const oldOffset = correctionOffset(planeFilter, now);
      planeFilter.offsetX = planeFilter.lastX + oldOffset.x - plane.x;
      planeFilter.offsetY = planeFilter.lastY + oldOffset.y - plane.y;
      planeFilter.offsetAt = now;
    }
  } else {
    planeFilter.offsetX = 0; planeFilter.offsetY = 0; planeFilter.offsetAt = now;
  }
  planeFilter.lastX = plane.x;
  planeFilter.lastY = plane.y;
  planeFilter.lastAt = now;
  planeFilter.lastFrame = frame;
}

function visualOffsetForPlayer(state: GameState, player: Player, now: number): { x: number; y: number } {
  if (player.inPlane && state.plane?.active && planeVisualCorrection?.active) {
    return correctionOffset(planeVisualCorrection, now);
  }
  const filter = playerVisualCorrections.get(player.id);
  const modeKey = `${!!player.eliminated}:${(player.deadFrames ?? 0) > 0}:${!!player.inPlane}:${!!player.parachuting}`;
  if (filter && filter.modeKey === modeKey) return correctionOffset(filter, now);
  return { x: 0, y: 0 };
}

function smoothEntityCollection<T extends { id: string; x: number; y: number }>(prefix: string, items: T[] | undefined, now: number): T[] | undefined {
  if (!items?.length) return items;
  let output: T[] | null = null;
  for (let i = 0; i < items.length; i += 1) {
    const entity = items[i];
    const filter = entityVisualCorrections.get(`${prefix}:${entity.id}`);
    if (!filter) continue;
    const offset = correctionOffset(filter, now);
    if (Math.abs(offset.x) <= 0.01 && Math.abs(offset.y) <= 0.01) continue;
    if (!output) output = items.slice();
    output[i] = { ...entity, x: entity.x + offset.x, y: entity.y + offset.y };
  }
  return output ?? items;
}

function smoothPhysicalDebris(items: Debris[] | undefined, now: number): Debris[] | undefined {
  if (!items?.length) return items;
  let output: Debris[] | null = null;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.physicsBody === undefined) continue;
    const filter = entityVisualCorrections.get(`debris:${item.id}`);
    if (!filter) continue;
    const offset = correctionOffset(filter, now);
    if (Math.abs(offset.x) <= 0.01 && Math.abs(offset.y) <= 0.01) continue;
    if (!output) output = items.slice();
    output[index] = { ...item, x: item.x + offset.x, y: item.y + offset.y };
  }
  return output ?? items;
}

function makeStableRenderState(state: GameState, localId: string, now: number): GameState {
  state = stateForBufferedRendering(state, localId, now);
  const planeOffset = state.plane?.active && planeVisualCorrection?.active
    ? correctionOffset(planeVisualCorrection, now)
    : { x: 0, y: 0 };
  let renderPlane = state.plane;
  if (state.plane?.active && (Math.abs(planeOffset.x) > 0.01 || Math.abs(planeOffset.y) > 0.01)) {
    renderPlane = { ...state.plane, x: state.plane.x + planeOffset.x, y: state.plane.y + planeOffset.y };
  }

  let renderPlayers: Record<string, Player> | null = null;
  for (const [id, player] of Object.entries(state.players ?? {})) {
    let offset = { x: 0, y: 0 };
    // Preserve predict:'world' for simulation and inputs. A renderer-only offset
    // also smooths exceptional reconciliation jumps on the local avatar; ordinary
    // movement is never filtered. Passengers always share the plane's exact offset.
    offset = visualOffsetForPlayer(state, player, now);
    if (Math.abs(offset.x) > 0.01 || Math.abs(offset.y) > 0.01) {
      if (!renderPlayers) renderPlayers = { ...state.players };
      renderPlayers[id] = { ...player, x: player.x + offset.x, y: player.y + offset.y };
    }
  }
  const vehicles = smoothEntityCollection('vehicle', state.vehicles, now);
  const npcs = smoothEntityCollection('npc', state.npcs, now);
  const physicsProps = smoothEntityCollection('prop', state.physicsProps, now);
  const smoothDebris = smoothPhysicalDebris(state.debris, now);
  if (!renderPlayers && renderPlane === state.plane && vehicles === state.vehicles && npcs === state.npcs && physicsProps === state.physicsProps && smoothDebris === state.debris) return state;
  return { ...state, plane: renderPlane, players: renderPlayers ?? state.players, vehicles, npcs, physicsProps, debris: smoothDebris };
}

const RENDER_BUCKET_SIZE = 384;
type SpatialBucketIndex = { buckets: Map<string, string[]> };
type SpatialCollectionSignature = { length: number; firstId: string; lastId: string; fingerprint: string };
type SceneSpatialIndexes = {
  round: number;
  signatures: { obstacles: SpatialCollectionSignature; chests: SpatialCollectionSignature; loot: SpatialCollectionSignature; walls: SpatialCollectionSignature };
  obstacles: SpatialBucketIndex;
  chests: SpatialBucketIndex;
  loot: SpatialBucketIndex;
  walls: SpatialBucketIndex;
  current: {
    obstacles: Map<string, Obstacle>;
    chests: Map<string, Chest>;
    loot: Map<string, Loot>;
    walls: Map<string, Wall>;
  };
};
let sceneSpatialIndexes: SceneSpatialIndexes | null = null;
function bucketKey(x: number, y: number): string { return `${x},${y}`; }
function buildSpatialBucketIndex<T extends { id: string }>(items: T[], boundsFor: (item: T) => Rect): SpatialBucketIndex {
  const buckets = new Map<string, string[]>();
  for (const item of items) {
    const bounds = boundsFor(item);
    const minCellX = Math.floor(bounds.x / RENDER_BUCKET_SIZE);
    const maxCellX = Math.floor((bounds.x + Math.max(0, bounds.w)) / RENDER_BUCKET_SIZE);
    const minCellY = Math.floor(bounds.y / RENDER_BUCKET_SIZE);
    const maxCellY = Math.floor((bounds.y + Math.max(0, bounds.h)) / RENDER_BUCKET_SIZE);
    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
        const key = bucketKey(cellX, cellY);
        const list = buckets.get(key);
        if (list) list.push(item.id); else buckets.set(key, [item.id]);
      }
    }
  }
  return { buckets };
}
function querySpatialBucketIndex(index: SpatialBucketIndex, view: WorldViewport, padding = 0): string[] {
  const minCellX = Math.floor((view.minX - padding) / RENDER_BUCKET_SIZE);
  const maxCellX = Math.floor((view.maxX + padding) / RENDER_BUCKET_SIZE);
  const minCellY = Math.floor((view.minY - padding) / RENDER_BUCKET_SIZE);
  const maxCellY = Math.floor((view.maxY + padding) / RENDER_BUCKET_SIZE);
  const seen = new Set<string>();
  for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
    for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
      const list = index.buckets.get(bucketKey(cellX, cellY));
      if (list) for (const id of list) seen.add(id);
    }
  }
  return Array.from(seen);
}
function querySpatialItems<T extends { id: string }>(index: SpatialBucketIndex, current: Map<string, T>, view: WorldViewport, padding = 0): T[] {
  const result: T[] = [];
  for (const id of querySpatialBucketIndex(index, view, padding)) {
    const item = current.get(id);
    if (item) result.push(item);
  }
  return result;
}
function spatialSignature<T extends { id: string }>(items: T[], boundsFor: (item: T) => Rect): SpatialCollectionSignature {
  // Hash IDs and numeric bucket coordinates directly. The former String(Math.floor(...))
  // calls allocated four temporary strings for every item on every worker snapshot.
  let hash = 2166136261;
  const mixString = (value: string) => {
    for (let i = 0; i < value.length; i += 1) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    hash = Math.imul(hash ^ 124, 16777619);
  };
  const mixNumber = (value: number) => { hash = Math.imul(hash ^ (value | 0), 16777619); };
  for (const item of items) {
    const bounds = boundsFor(item);
    mixString(item.id);
    mixNumber(Math.floor(bounds.x / RENDER_BUCKET_SIZE));
    mixNumber(Math.floor(bounds.y / RENDER_BUCKET_SIZE));
    mixNumber(Math.floor((bounds.x + Math.max(0, bounds.w)) / RENDER_BUCKET_SIZE));
    mixNumber(Math.floor((bounds.y + Math.max(0, bounds.h)) / RENDER_BUCKET_SIZE));
  }
  return {
    length: items.length,
    firstId: items.length ? items[0].id : '',
    lastId: items.length ? items[items.length - 1].id : '',
    fingerprint: (hash >>> 0).toString(36),
  };
}
function sameSpatialSignature(a: SpatialCollectionSignature, b: SpatialCollectionSignature): boolean {
  return a.length === b.length && a.firstId === b.firstId && a.lastId === b.lastId && a.fingerprint === b.fingerprint;
}
function fillCurrentMap<T extends { id: string }>(map: Map<string, T>, items: T[]): void {
  // Refresh values in-place every snapshot. Most frames contain the same IDs, so do not
  // clear/rebuild the map; only allocate a membership set when additions/removals occur.
  for (const item of items) map.set(item.id, item);
  if (map.size === items.length) return;
  const activeIds = new Set<string>();
  for (const item of items) activeIds.add(item.id);
  for (const id of map.keys()) if (!activeIds.has(id)) map.delete(id);
}
function refreshSceneSpatialIndexes(state: GameState): void {
  const obstacles = state.obstacles ?? [];
  const chests = state.chests ?? [];
  const loot = state.loot ?? [];
  const walls = state.walls ?? [];
  const obstacleBounds = (o: Obstacle): Rect => {
    const round = ['tree', 'rock', 'cactus', 'bush'].includes(o.kind);
    const radius = round ? (o.r ?? 24) + 28 : 28;
    const x = round ? o.x - radius : o.x - 28;
    const y = round ? o.y - radius : o.y - 28;
    return { x, y, w: round ? radius * 2 : (o.w ?? 60) + 56, h: round ? radius * 2 : (o.h ?? 60) + 56 };
  };
  const chestBounds = (o: Chest): Rect => ({ x: o.x - 30, y: o.y - 30, w: 60, h: 60 });
  const lootBounds = (o: Loot): Rect => ({ x: o.x - 24, y: o.y - 24, w: 48, h: 48 });
  const wallBounds = (o: Wall): Rect => ({ x: o.x - 6, y: o.y - 6, w: o.w + 12, h: o.h + 24 });
  const signatures = {
    obstacles: spatialSignature(obstacles, obstacleBounds),
    chests: spatialSignature(chests, chestBounds),
    loot: spatialSignature(loot, lootBounds),
    walls: spatialSignature(walls, wallBounds),
  };
  const buildObstacles = () => buildSpatialBucketIndex(obstacles, obstacleBounds);
  const buildChests = () => buildSpatialBucketIndex(chests, chestBounds);
  const buildLoot = () => buildSpatialBucketIndex(loot, lootBounds);
  const buildWalls = () => buildSpatialBucketIndex(walls, wallBounds);

  // The SDK can hand the renderer a fresh interpolated object graph on each
  // frame. Bucket membership is based on stable IDs/positions, while a small
  // reusable ID map points to the current live objects so HP/loot changes render.
  if (!sceneSpatialIndexes || sceneSpatialIndexes.round !== state.round) {
    sceneSpatialIndexes = {
      round: state.round,
      signatures,
      obstacles: buildObstacles(), chests: buildChests(), loot: buildLoot(), walls: buildWalls(),
      current: { obstacles: new Map(), chests: new Map(), loot: new Map(), walls: new Map() },
    };
  } else {
    const current = sceneSpatialIndexes;
    if (!sameSpatialSignature(current.signatures.obstacles, signatures.obstacles)) current.obstacles = buildObstacles();
    if (!sameSpatialSignature(current.signatures.chests, signatures.chests)) current.chests = buildChests();
    if (!sameSpatialSignature(current.signatures.loot, signatures.loot)) current.loot = buildLoot();
    if (!sameSpatialSignature(current.signatures.walls, signatures.walls)) current.walls = buildWalls();
    current.signatures = signatures;
  }
  fillCurrentMap(sceneSpatialIndexes.current.obstacles, obstacles);
  fillCurrentMap(sceneSpatialIndexes.current.chests, chests);
  fillCurrentMap(sceneSpatialIndexes.current.loot, loot);
  fillCurrentMap(sceneSpatialIndexes.current.walls, walls);
}
type WorldViewport = { minX: number; maxX: number; minY: number; maxY: number };
function makeWorldViewport(camX: number, camY: number, width: number, height: number, zoom: number): WorldViewport {
  return { minX: camX - width / (2 * zoom), maxX: camX + width / (2 * zoom), minY: camY - height / (2 * zoom), maxY: camY + height / (2 * zoom) };
}
function isWorldRectVisible(view: WorldViewport, x: number, y: number, w: number, h: number, padding = 0): boolean {
  return x + w + padding >= view.minX && x - padding <= view.maxX && y + h + padding >= view.minY && y - padding <= view.maxY;
}
function isWorldPointVisible(view: WorldViewport, x: number, y: number, padding = 0): boolean {
  return x + padding >= view.minX && x - padding <= view.maxX && y + padding >= view.minY && y - padding <= view.maxY;
}
function isObstacleVisible(view: WorldViewport, obstacle: Obstacle): boolean {
  const rectangular = ['building', 'house', 'warehouse', 'tower', 'ruins', 'farm', 'lake', 'crate'].includes(obstacle.kind) || (obstacle.w !== undefined && obstacle.h !== undefined);
  if (rectangular) return isWorldRectVisible(view, obstacle.x, obstacle.y, obstacle.w ?? 60, obstacle.h ?? 60, 36);
  return isWorldPointVisible(view, obstacle.x, obstacle.y, (obstacle.r ?? 24) + 24);
}

let renderLoopStarted = false;

type MuzzleFlash = { x: number; y: number; angle: number; life: number; maxLife: number };
type MuzzleObservation = { slot: number; type: string | null; ammo: number | null; dead: boolean; inPlane: boolean; parachuting: boolean };
const muzzleFlashes: MuzzleFlash[] = [];
const lastSparkBulletIds = new Set<string>();
const lastMuzzleObservation = new Map<string, MuzzleObservation>();
const lastMuzzleFlashAt = new Map<string, number>();
let muzzleTrackingInitialized = false;

const weaponNames: Record<string, string> = { pistol: 'Pistol', rifle: 'Assault Rifle', shotgun: 'Shotgun', smg: 'SMG', sniper: 'Sniper Rifle', burst: 'Burst Rifle', heavy_pistol: 'Heavy Pistol', carbine: 'Carbine', dmr: 'Marksman Rifle', minigun: 'Minigun', launcher: 'Grenade Launcher', grenade: 'Grenade', energy_blaster: 'Energy Blaster' };
const lootColors: Record<string, string> = { pistol: '#f3c969', rifle: '#e7c94b', shotgun: '#ef9448', smg: '#60d394', sniper: '#a78bfa', burst: '#f472b6', heavy_pistol: '#f3c969', carbine: '#d8c85b', dmr: '#b89cf6', minigun: '#f78b67', launcher: '#ed765a', grenade: '#88dd84', energy_blaster: '#5ce7e7', shield: '#4cc6ff', big_shield: '#4c8eff', medkit: '#ff6868', health_pack: '#f68d9d', bandage: '#ffe0c4', repair_kit: '#d0a27d', fuel_can: '#ffc96c', wood: '#b9844e', ammo: '#e9df9a', ammo_box: '#fff0a0', speed_boost: '#ff8bd1', storm_guard: '#92d8ff', coin: '#ffd34f', magnet: '#c5b5ff' };
const lootLabels: Record<string, string> = { pistol: 'PISTOL', rifle: 'RIFLE', shotgun: 'SHOTGUN', smg: 'SMG', sniper: 'SNIPER RIFLE', burst: 'BURST RIFLE', heavy_pistol: 'HEAVY PISTOL', carbine: 'CARBINE', dmr: 'MARKSMAN RIFLE', minigun: 'MINIGUN', launcher: 'GRENADE LAUNCHER', grenade: 'GRENADE', energy_blaster: 'ENERGY BLASTER', shield: 'SHIELD', big_shield: 'BIG SHIELD', medkit: 'MEDKIT', health_pack: 'HEALTH PACK', bandage: 'BANDAGE', repair_kit: 'REPAIR KIT', fuel_can: 'FUEL CAN', wood: 'WOOD', ammo: 'AMMO', ammo_box: 'AMMO BOX', speed_boost: 'SPEED BOOST', storm_guard: 'STORM GUARD', coin: 'COINS', magnet: 'LOOT MAGNET' };
const rarityColors: Record<string, string> = { common: '#d4dfd1', uncommon: '#69d38e', rare: '#57b7ff', epic: '#c084fc', legendary: '#ffcf4a' };
const poiColors: Record<string, string> = { market: '#f3d15a', snow_town: '#c7ebff', forest_village: '#93e19b', desert_outpost: '#e9ba70', harbor: '#74d5ec', quarry: '#bbc2c8', research_site: '#c7a1ff', airfield: '#fff0a6' };

type ShotSoundFamily = 'pistol' | 'rifle' | 'shotgun' | 'minigun';
type AudioCategory = 'weapons' | 'effects';
type AudioSettings = { master: number; weapons: number; effects: number; muted: boolean };
const AUDIO_SETTINGS_KEY = 'fortmodd.audio-settings.v1';
function loadAudioSettings(): AudioSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) ?? '{}') as Partial<AudioSettings>;
    const clampVolume = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
    return { master: clampVolume(stored.master), weapons: clampVolume(stored.weapons), effects: clampVolume(stored.effects), muted: stored.muted === true };
  } catch { return { master: 1, weapons: 1, effects: 1, muted: false }; }
}
let audioSettings = loadAudioSettings();
function persistAudioSettings(): void { try { localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(audioSettings)); } catch { /* storage can be disabled in private or embedded sessions */ } }
type AudioVoicePool = { alias: string | null; baseVolume: number; url: string; category: AudioCategory };
function effectiveAudioVolume(pool: Pick<AudioVoicePool, 'baseVolume' | 'category'>, attenuation = 1): number {
  if (audioSettings.muted) return 0;
  return Math.max(0, Math.min(1, pool.baseVolume * attenuation * audioSettings.master * audioSettings[pool.category]));
}
const weaponSoundFamily: Record<string, ShotSoundFamily> = {
  pistol: 'pistol', heavy_pistol: 'pistol', rifle: 'rifle', smg: 'rifle', sniper: 'rifle',
  burst: 'rifle', carbine: 'rifle', dmr: 'rifle', minigun: 'minigun', launcher: 'shotgun',
  grenade: 'shotgun', energy_blaster: 'rifle', shotgun: 'shotgun',
};

const weaponAudioUrls: Record<ShotSoundFamily, string> = {
  pistol: new URL('../assets/fire_pistol.mp3', import.meta.url).href,
  rifle: new URL('../assets/fire_rifle.mp3', import.meta.url).href,
  shotgun: new URL('../assets/fire_shotgun.mp3', import.meta.url).href,
  minigun: new URL('../assets/fire_minigun.mp3', import.meta.url).href,
};
const reloadAudioUrl = new URL('../assets/reload.mp3', import.meta.url).href;
const deathAudioUrl = new URL('../assets/man_scream1.mp3', import.meta.url).href;
const itemPickupAudioUrl = new URL('../assets/item_pickup.wav', import.meta.url).href;
const explosionAudioUrl = new URL('../assets/explosion.wav', import.meta.url).href;

function makeAudioPool(alias: string, url: string, baseVolume: number, category: AudioCategory): AudioVoicePool {
  sound.add(alias, { url, preload: true, volume: effectiveAudioVolume({ baseVolume, category }, 1), singleInstance: false });
  return { alias, baseVolume, url, category };
}
const weaponSoundPools: Record<ShotSoundFamily, AudioVoicePool> = {
  pistol: makeAudioPool('fortmodd:pistol', weaponAudioUrls.pistol, 0.42, 'weapons'),
  rifle: makeAudioPool('fortmodd:rifle', weaponAudioUrls.rifle, 0.30, 'weapons'),
  shotgun: makeAudioPool('fortmodd:shotgun', weaponAudioUrls.shotgun, 0.42, 'weapons'),
  // Dedicated Sound instances are created only for active minigun shooters.
  minigun: { alias: null, baseVolume: 0.32, url: weaponAudioUrls.minigun, category: 'weapons' },
};
const reloadSoundPool = makeAudioPool('fortmodd:reload', reloadAudioUrl, 0.5, 'effects');
const deathSoundPool = makeAudioPool('fortmodd:death', deathAudioUrl, 0.58, 'effects');
const itemPickupPool = makeAudioPool('fortmodd:item-pickup', itemPickupAudioUrl, 0.45, 'effects');
const explosionPool = makeAudioPool('fortmodd:explosion', explosionAudioUrl, 0.42, 'effects');

function logSoundFailure(url: string, error: unknown): void {
  const name = error instanceof Error ? error.name : 'UnknownError';
  console.error(`[Fortmodd @pixi/sound] Playback failed for ${url} (${name}).`, error);
}
function playSpatialSound(pool: AudioVoicePool, sourceX: number, sourceY: number, listenerX: number, listenerY: number, isLocalSource = false): void {
  if (!pool.alias) return;
  const distance = Math.hypot(sourceX - listenerX, sourceY - listenerY);
  const maxDistance = 2600;
  if (!isLocalSource && distance > maxDistance) return;
  const attenuation = isLocalSource ? 1 : Math.pow(Math.max(0.05, 1 - distance / maxDistance), 1.12);
  if (effectiveAudioVolume(pool, 1) <= 0.001) return;
  try {
    const result = sound.play(pool.alias, { volume: attenuation, loop: false, singleInstance: false });
    if (result && typeof (result as Promise<unknown>).catch === 'function') {
      void (result as Promise<unknown>).catch((error: unknown) => logSoundFailure(pool.url, error));
    }
  } catch (error) { logSoundFailure(pool.url, error); }
}
function updateAudioPoolVolumes(): void {
  const pools = [weaponSoundPools.pistol, weaponSoundPools.rifle, weaponSoundPools.shotgun, reloadSoundPool, deathSoundPool, itemPickupPool, explosionPool];
  for (const pool of pools) if (pool.alias) sound.volume(pool.alias, effectiveAudioVolume(pool, 1));
}

function playWeaponShotSound(family: ShotSoundFamily, _ownerId: string, sourceX: number, sourceY: number, listenerX: number, listenerY: number, isLocalSource = false): void {
  // The minigun is handled as a continuous loop per shooter.
  if (family === 'minigun') return;
  playSpatialSound(weaponSoundPools[family], sourceX, sourceY, listenerX, listenerY, isLocalSource);
}

type MinigunLoopVoice = { sound: Sound; instance: any | null; loading: boolean; lastFireAt: number; x: number; y: number; isLocalSource: boolean; lastPlayAttemptAt: number };
const minigunLoopVoices = new Map<string, MinigunLoopVoice>();
const MINIGUN_LOOP_RELEASE_MS = 240;

function stopMinigunLoop(ownerId: string): void {
  const voice = minigunLoopVoices.get(ownerId);
  if (!voice) return;
  try { voice.instance?.stop?.(); } catch { /* instance may already be finished */ }
  try { voice.sound.stop(); voice.sound.destroy(); } catch { /* cleanup is best-effort */ }
  minigunLoopVoices.delete(ownerId);
}

function updateMinigunLoopSounds(firedOwners: Set<string>, players: Record<string, Player>, listenerX: number, listenerY: number, localId: string): void {
  const now = performance.now();
  for (const ownerId of firedOwners) {
    const player = players[ownerId];
    const weapon = player?.weapons?.[Math.max(0, Math.min(2, player.activeSlot ?? 0))] ?? null;
    if (!player || weapon?.type !== 'minigun' || player.eliminated || player.deadFrames > 0 || player.health <= 0 || player.inPlane || player.parachuting) continue;
    let voice = minigunLoopVoices.get(ownerId);
    if (!voice) {
      const loopSound = Sound.from({ url: weaponAudioUrls.minigun, preload: true, loop: true, volume: effectiveAudioVolume(weaponSoundPools.minigun, 1) });
      voice = { sound: loopSound, instance: null, loading: false, lastFireAt: now, x: player.x, y: player.y, isLocalSource: ownerId === localId, lastPlayAttemptAt: -Infinity };
      minigunLoopVoices.set(ownerId, voice);
    }
    voice.lastFireAt = now;
    voice.x = player.x;
    voice.y = player.y;
    voice.isLocalSource = ownerId === localId;
  }

  for (const [ownerId, voice] of Array.from(minigunLoopVoices.entries())) {
    const player = players[ownerId];
    const weapon = player?.weapons?.[Math.max(0, Math.min(2, player.activeSlot ?? 0))] ?? null;
    const stopped = !player || player.eliminated || player.deadFrames > 0 || player.health <= 0 || player.inPlane || player.parachuting || weapon?.type !== 'minigun' || now - voice.lastFireAt > MINIGUN_LOOP_RELEASE_MS;
    if (stopped) { stopMinigunLoop(ownerId); continue; }

    voice.x = player.x;
    voice.y = player.y;
    voice.sound.volume = effectiveAudioVolume(weaponSoundPools.minigun, 1);
    const distance = Math.hypot(voice.x - listenerX, voice.y - listenerY);
    const maxDistance = 2600;
    const audible = voice.isLocalSource || distance <= maxDistance;
    const attenuation = voice.isLocalSource ? 1 : Math.pow(Math.max(0, 1 - distance / maxDistance), 1.12);
    const parentVolume = effectiveAudioVolume(weaponSoundPools.minigun, 1);

    if (!audible || parentVolume <= 0.001) {
      if (voice.instance && !voice.instance.paused) voice.instance.paused = true;
      continue;
    }
    if (voice.instance) {
      voice.instance.volume = attenuation;
      if (voice.instance.paused) voice.instance.paused = false;
      continue;
    }
    if (voice.loading || now - voice.lastPlayAttemptAt < 350) continue;
    voice.lastPlayAttemptAt = now;
    voice.loading = true;
    try {
      const result = voice.sound.play({ loop: true, volume: attenuation });
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        void (result as Promise<any>).then((instance: any) => {
          voice.loading = false;
          if (minigunLoopVoices.get(ownerId) !== voice) { instance?.stop?.(); return; }
          voice.instance = instance;
          const latestLocal = latestGameState?.players?.[currentGame?.player ?? ''];
          const latestShooter = latestGameState?.players?.[ownerId];
          const currentDistance = latestLocal && latestShooter ? Math.hypot(latestShooter.x - latestLocal.x, latestShooter.y - latestLocal.y) : Math.hypot(voice.x - listenerX, voice.y - listenerY);
          const stillAudible = voice.isLocalSource || currentDistance <= maxDistance;
          const currentAttenuation = voice.isLocalSource ? 1 : Math.pow(Math.max(0, 1 - currentDistance / maxDistance), 1.12);
          instance.volume = currentAttenuation;
          if (!stillAudible || effectiveAudioVolume(weaponSoundPools.minigun, 1) <= 0.001) instance.paused = true;
        }).catch((error: unknown) => { voice.loading = false; logSoundFailure(weaponAudioUrls.minigun, error); });
      } else {
        voice.loading = false;
        voice.instance = result as any;
        if (voice.instance) voice.instance.volume = attenuation;
      }
    } catch (error) { voice.loading = false; logSoundFailure(weaponAudioUrls.minigun, error); }
  }
}

type PlayerAudioObservation = {
  slot: number;
  type: string | null;
  ammo: number | null;
  reloading: boolean;
  reloadFrames: number;
  dead: boolean;
  x: number;
  y: number;
};
const lastPlayerAudioObservations = new Map<string, PlayerAudioObservation>();
const lastKnownBulletIds = new Set<string>();
const lastKnownExplosionIds = new Set<string>();
type LocalLootAudioSnapshot = {
  weapons: Array<{ type: string; reserve: number } | null>;
  health: number; shield: number; wood: number; coins: number;
  speedActive: boolean; stormActive: boolean; magnetActive: boolean;
};
let lastLocalLootSnapshot: LocalLootAudioSnapshot | null = null;
let audioHasInitialState = false;

function updateGameAudio(state: GameState, localId: string): void {
  const players = state.players ?? {};
  const localPlayer = players[localId];
  const livePlayers = Object.values(players).filter((candidate) => !candidate.eliminated && candidate.deadFrames === 0 && candidate.health > 0);
  const listener = localPlayer?.eliminated
    ? ((state.winnerId && players[state.winnerId]) || livePlayers[0] || localPlayer)
    : localPlayer;
  const listenerX = listener?.x ?? WORLD_W / 2;
  const listenerY = listener?.y ?? WORLD_H / 2;
  const currentlyPresent = new Set(Object.keys(players));
  const ammoShotOwners = new Set<string>();
  if (localPlayer) {
    // Keep a small structural snapshot instead of JSON.stringify/parse on every worker message.
    // Those per-tick serializations were short individually but produced avoidable garbage.
    const snapshot: LocalLootAudioSnapshot = {
      weapons: (localPlayer.weapons ?? []).map((weapon) => weapon ? { type: weapon.type, reserve: weapon.reserve } : null),
      health: localPlayer.health, shield: localPlayer.shield, wood: localPlayer.wood, coins: localPlayer.coins,
      speedActive: (localPlayer.speedBoostFrames ?? 0) > 0,
      stormActive: (localPlayer.stormGuardFrames ?? 0) > 0,
      magnetActive: (localPlayer.magnetFrames ?? 0) > 0,
    };
    const before = lastLocalLootSnapshot;
    if (audioHasInitialState && before) {
      let gainedWeapon = false;
      let gainedReserve = false;
      for (let index = 0; index < snapshot.weapons.length; index += 1) {
        const weapon = snapshot.weapons[index];
        const oldWeapon = before.weapons[index];
        if (weapon && (!oldWeapon || oldWeapon.type !== weapon.type)) gainedWeapon = true;
        if (weapon && oldWeapon && weapon.type === oldWeapon.type && weapon.reserve > oldWeapon.reserve) gainedReserve = true;
      }
      const gainedStat = snapshot.health > before.health || snapshot.shield > before.shield
        || snapshot.wood > before.wood || snapshot.coins > before.coins
        || (!before.speedActive && snapshot.speedActive)
        || (!before.stormActive && snapshot.stormActive)
        || (!before.magnetActive && snapshot.magnetActive);
      if (gainedWeapon || gainedReserve || gainedStat) playSpatialSound(itemPickupPool, localPlayer.x, localPlayer.y, listenerX, listenerY, true);
    }
    lastLocalLootSnapshot = snapshot;
  }
  for (const id of Object.keys(players)) {
    const player = players[id];
    const slot = Math.max(0, Math.min(2, player.activeSlot ?? 0));
    const weapon = player.weapons?.[slot] ?? null;
    const current: PlayerAudioObservation = {
      slot,
      type: weapon?.type ?? null,
      ammo: weapon?.ammo ?? null,
      reloading: !!player.reloading,
      reloadFrames: player.reloadFrames ?? 0,
      dead: !!player.eliminated || player.deadFrames > 0 || player.health <= 0,
      x: player.x,
      y: player.y,
    };
    const previous = lastPlayerAudioObservations.get(id);

    if (previous && !previous.dead && current.dead) {
      playSpatialSound(deathSoundPool, current.x, current.y, listenerX, listenerY, id === localId);
    }

    if (state.phase === 'playing' && previous && !current.dead && !player.inPlane && !player.parachuting) {
      // Reloads last many simulation ticks, so the state transition is reliable even if a frame is skipped.
      if ((!previous.reloading && current.reloading) || (previous.reloadFrames <= 0 && current.reloadFrames > 0)) {
        playSpatialSound(reloadSoundPool, current.x, current.y, listenerX, listenerY, id === localId);
      }
      // Ammo deltas are a fallback for short-lived bullets or clients that miss a projectile snapshot.
      if (previous.slot === current.slot && previous.type && previous.type === current.type &&
          previous.ammo !== null && current.ammo !== null && current.ammo < previous.ammo) {
        ammoShotOwners.add(id);
      }
    }
    lastPlayerAudioObservations.set(id, current);
  }

  const explosions = state.explosions ?? [];
  const currentExplosionIds = new Set<string>();
  for (const explosion of explosions) {
    if (!explosion?.id) continue;
    currentExplosionIds.add(explosion.id);
    if (audioHasInitialState && !lastKnownExplosionIds.has(explosion.id)) {
      playSpatialSound(explosionPool, explosion.x, explosion.y, listenerX, listenerY, explosion.owner === localId);
    }
  }
  lastKnownExplosionIds.clear();
  for (const id of currentExplosionIds) lastKnownExplosionIds.add(id);

  const bullets = state.bullets ?? [];
  const currentBulletIds = new Set<string>();
  const ownersPlayedThisFrame = new Set<string>();
  const firedMinigunOwners = new Set<string>();
  for (const bullet of bullets) {
    if (!bullet?.id) continue;
    currentBulletIds.add(bullet.id);
    if (!audioHasInitialState || lastKnownBulletIds.has(bullet.id) || ownersPlayedThisFrame.has(bullet.owner)) continue;
    const shooter = players[bullet.owner];
    if (!shooter || shooter.eliminated || shooter.deadFrames > 0 || shooter.health <= 0 || shooter.inPlane || shooter.parachuting) continue;
    const active = shooter.weapons?.[Math.max(0, Math.min(2, shooter.activeSlot ?? 0))] ?? null;
    const family = active ? weaponSoundFamily[active.type] : undefined;
    if (!family) continue;
    if (family === 'minigun') firedMinigunOwners.add(bullet.owner);
    else playWeaponShotSound(family, bullet.owner, shooter.x, shooter.y, listenerX, listenerY, bullet.owner === localId);
    ownersPlayedThisFrame.add(bullet.owner);
  }

  for (const id of ammoShotOwners) {
    if (ownersPlayedThisFrame.has(id)) continue;
    const shooter = players[id];
    const active = shooter?.weapons?.[Math.max(0, Math.min(2, shooter.activeSlot ?? 0))] ?? null;
    const family = active ? weaponSoundFamily[active.type] : undefined;
    if (!shooter || !family) continue;
    if (family === 'minigun') firedMinigunOwners.add(id);
    else playWeaponShotSound(family, id, shooter.x, shooter.y, listenerX, listenerY, id === localId);
    ownersPlayedThisFrame.add(id);
  }

  updateMinigunLoopSounds(firedMinigunOwners, players, listenerX, listenerY, localId);
  lastKnownBulletIds.clear();
  for (const id of currentBulletIds) lastKnownBulletIds.add(id);
  audioHasInitialState = true;

  for (const id of Array.from(lastPlayerAudioObservations.keys())) {
    if (!currentlyPresent.has(id)) lastPlayerAudioObservations.delete(id);
  }
}

function syncAudioSettingsUI(): void {
  if (audioMasterSlider) audioMasterSlider.value = String(Math.round(audioSettings.master * 100));
  if (audioWeaponsSlider) audioWeaponsSlider.value = String(Math.round(audioSettings.weapons * 100));
  if (audioEffectsSlider) audioEffectsSlider.value = String(Math.round(audioSettings.effects * 100));
  if (audioMasterOutput) audioMasterOutput.value = `${Math.round(audioSettings.master * 100)}%`;
  if (audioWeaponsOutput) audioWeaponsOutput.value = `${Math.round(audioSettings.weapons * 100)}%`;
  if (audioEffectsOutput) audioEffectsOutput.value = `${Math.round(audioSettings.effects * 100)}%`;
  if (audioMuteButton) { audioMuteButton.textContent = `MUTE AUDIO: ${audioSettings.muted ? 'ON' : 'OFF'}`; audioMuteButton.setAttribute('aria-pressed', String(audioSettings.muted)); }
}

function applyAudioSettings(): void {
  persistAudioSettings();
  syncAudioSettingsUI();
  updateAudioPoolVolumes();
  for (const voice of minigunLoopVoices.values()) {
    voice.sound.volume = effectiveAudioVolume(weaponSoundPools.minigun, 1);
    const listener = latestGameState?.players?.[currentGame?.player ?? ''];
    const distance = listener ? Math.hypot(voice.x - listener.x, voice.y - listener.y) : 0;
    const attenuation = voice.isLocalSource ? 1 : Math.pow(Math.max(0, 1 - distance / 2600), 1.12);
    if (voice.instance) {
      voice.instance.volume = attenuation;
      if (effectiveAudioVolume(weaponSoundPools.minigun, 1) <= 0.001) voice.instance.paused = true;
    }
  }
}
function installAudioSettingsControls(): void {
  syncAudioSettingsUI();
  const connect = (slider: HTMLInputElement | null, key: 'master' | 'weapons' | 'effects') => {
    slider?.addEventListener('input', () => {
      audioSettings = { ...audioSettings, [key]: Math.max(0, Math.min(1, Number(slider.value) / 100)) };
      applyAudioSettings();
    });
  };
  connect(audioMasterSlider, 'master'); connect(audioWeaponsSlider, 'weapons'); connect(audioEffectsSlider, 'effects');
  audioMuteButton?.addEventListener('click', () => { audioSettings = { ...audioSettings, muted: !audioSettings.muted }; applyAudioSettings(); });
  const open = () => { if (settingsOverlay) settingsOverlay.hidden = false; syncAudioSettingsUI(); };
  openSettingsMenuButton?.addEventListener('click', open);
  gameSettingsButton?.addEventListener('click', open);
  settingsCloseButton?.addEventListener('click', () => { if (settingsOverlay) settingsOverlay.hidden = true; });
  settingsOverlay?.addEventListener('click', (event: MouseEvent) => { if (event.target === settingsOverlay) settingsOverlay.hidden = true; });
}

function sampleRuntimeTelemetry(game: { inspect?: () => unknown }, countRenderedFrame = true): void {
  const now = performance.now();
  if (countRenderedFrame) {
    fpsFramesSinceSample += 1;
    const fpsElapsed = now - fpsSampleStartedAt;
    if (fpsElapsed >= 500) {
      displayedFps = Math.round((fpsFramesSinceSample * 1000) / Math.max(1, fpsElapsed));
      fpsFramesSinceSample = 0;
      fpsSampleStartedAt = now;
    }
  }

  // The SDK documents report.pingMs as the room round-trip time; it is null until sampled.
  if (now - lastPingSampleAt >= 500) {
    lastPingSampleAt = now;
    try {
      const inspection = game.inspect?.() as { report?: { pingMs?: number | null } } | undefined;
      const value = inspection?.report?.pingMs;
      const measured = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(2000, value)) : null;
      networkPingMs = measured === null ? null : networkPingMs === null ? Math.round(measured) : Math.round(networkPingMs * 0.72 + measured * 0.28);
    } catch {
      networkPingMs = null;
    }
  }
}

type CareerProfile = { wins: number; matches: number; totalKills: number; totalDamage: number; bestKills: number; bestDamage: number; poiVisits: number; lootFinds: number; vehicleTicks: number; unlockedTitles: string[] };
const CAREER_STORAGE_KEY = 'fortmodd.career.v1';
const EMPTY_CAREER: CareerProfile = { wins: 0, matches: 0, totalKills: 0, totalDamage: 0, bestKills: 0, bestDamage: 0, poiVisits: 0, lootFinds: 0, vehicleTicks: 0, unlockedTitles: [] };
function loadCareerProfile(): CareerProfile {
  try {
    const parsed = JSON.parse(localStorage.getItem(CAREER_STORAGE_KEY) ?? '{}') as Partial<CareerProfile>;
    return { wins: Math.max(0, parsed.wins ?? 0), matches: Math.max(0, parsed.matches ?? 0), totalKills: Math.max(0, parsed.totalKills ?? 0), totalDamage: Math.max(0, parsed.totalDamage ?? 0), bestKills: Math.max(0, parsed.bestKills ?? 0), bestDamage: Math.max(0, parsed.bestDamage ?? 0), poiVisits: Math.max(0, parsed.poiVisits ?? 0), lootFinds: Math.max(0, parsed.lootFinds ?? 0), vehicleTicks: Math.max(0, parsed.vehicleTicks ?? 0), unlockedTitles: Array.isArray(parsed.unlockedTitles) ? parsed.unlockedTitles.filter((v): v is string => typeof v === 'string') : [] };
  } catch { return { ...EMPTY_CAREER }; }
}
let careerProfile = loadCareerProfile();
let careerPlayerId = '';
let careerRound = -1;
let lastCareerServerWins = 0;
let lastCareerKills = 0;
let lastCareerDamage = 0;
let careerRoundKills = 0;
let careerRoundDamage = 0;
let careerPoiRound = new Set<string>();
type CareerLootSnapshot = {
  weapons: Array<[string, number, number] | null>;
  health: number; shield: number; wood: number; coins: number;
  speed: number; guard: number; magnet: number;
};
let careerLootSnapshot: CareerLootSnapshot | null = null;
let careerLastPersistAt = 0;
let careerVehicleFrame = -1;
function unlockCareerTitles(): void {
  if (!Array.isArray(careerProfile.unlockedTitles)) careerProfile.unlockedTitles = [];
  const unlocks: Array<[string, boolean]> = [['Trailblazer', careerProfile.poiVisits >= 5], ['Scavenger', careerProfile.lootFinds >= 25], ['Driver', careerProfile.vehicleTicks >= 600], ['Champion', careerProfile.wins >= 3], ['Veteran', careerProfile.matches >= 10]];
  for (const [title, unlocked] of unlocks) if (unlocked && !careerProfile.unlockedTitles.includes(title)) careerProfile.unlockedTitles.push(title);
}
function saveCareerProfile(): void { try { localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(careerProfile)); } catch { /* Private mode or storage limits: career tracking remains available for this session. */ } }
function updateCareerProgress(state: GameState, localId: string): void {
  const player = state.players?.[localId];
  if (!player) return;
  if (player.careerLoaded && player.careerProfile) {
    const cloudProfile: CareerProfile = {
      wins: Math.max(0, Math.floor(player.careerProfile.wins ?? 0)),
      matches: Math.max(0, Math.floor(player.careerProfile.matches ?? 0)),
      totalKills: Math.max(0, Math.floor(player.careerProfile.totalKills ?? 0)),
      totalDamage: Math.max(0, Math.floor(player.careerProfile.totalDamage ?? 0)),
      bestKills: Math.max(0, Math.floor(player.careerProfile.bestKills ?? 0)),
      bestDamage: Math.max(0, Math.floor(player.careerProfile.bestDamage ?? 0)),
      poiVisits: Math.max(0, Math.floor(player.careerProfile.poiVisits ?? 0)),
      lootFinds: Math.max(0, Math.floor(player.careerProfile.lootFinds ?? 0)),
      vehicleTicks: Math.max(0, Math.floor(player.careerProfile.vehicleTicks ?? 0)),
      unlockedTitles: Array.isArray(player.careerProfile.unlockedTitles) ? player.careerProfile.unlockedTitles.filter((v): v is string => typeof v === 'string') : [],
    };
    const currentProfile = careerProfile;
    const sameTitles = currentProfile.unlockedTitles.length === cloudProfile.unlockedTitles.length
      && currentProfile.unlockedTitles.every((title, index) => title === cloudProfile.unlockedTitles[index]);
    const sameProfile = currentProfile.wins === cloudProfile.wins
      && currentProfile.matches === cloudProfile.matches
      && currentProfile.totalKills === cloudProfile.totalKills
      && currentProfile.totalDamage === cloudProfile.totalDamage
      && currentProfile.bestKills === cloudProfile.bestKills
      && currentProfile.bestDamage === cloudProfile.bestDamage
      && currentProfile.poiVisits === cloudProfile.poiVisits
      && currentProfile.lootFinds === cloudProfile.lootFinds
      && currentProfile.vehicleTicks === cloudProfile.vehicleTicks
      && sameTitles;
    if (!sameProfile) {
      careerProfile = cloudProfile;
      const now = performance.now();
      if (now - careerLastPersistAt > 2500) {
        saveCareerProfile(); // optional local cache only; modd.io cloud save remains authoritative
        careerLastPersistAt = now;
      }
    }
    return;
  }
  const currentWins = Math.max(0, player.wins ?? 0);
  if (careerPlayerId !== localId) {
    careerPlayerId = localId;
    careerRound = state.round ?? 0;
    lastCareerServerWins = currentWins;
    lastCareerKills = Math.max(0, player.kills ?? 0);
    lastCareerDamage = Math.max(0, player.damageDealt ?? 0);
    careerRoundKills = lastCareerKills;
    careerRoundDamage = lastCareerDamage;
    careerProfile.wins = Math.max(careerProfile.wins, currentWins);
    saveCareerProfile();
    return;
  }
  let changed = false;
  if ((state.round ?? 0) !== careerRound) {
    careerPoiRound = new Set<string>();
    if (careerRound > 0 && (state.round ?? 0) > careerRound) {
      careerProfile.matches += 1;
      careerProfile.bestKills = Math.max(careerProfile.bestKills, careerRoundKills);
      careerProfile.bestDamage = Math.max(careerProfile.bestDamage, careerRoundDamage);
      changed = true;
    }
    careerRound = state.round ?? 0;
    lastCareerKills = Math.max(0, player.kills ?? 0);
    lastCareerDamage = Math.max(0, player.damageDealt ?? 0);
    careerRoundKills = lastCareerKills;
    careerRoundDamage = lastCareerDamage;
  } else {
    const kills = Math.max(0, player.kills ?? 0);
    const damage = Math.max(0, player.damageDealt ?? 0);
    if (kills < lastCareerKills || damage < lastCareerDamage) {
      lastCareerKills = kills; lastCareerDamage = damage;
    } else {
      if (kills > lastCareerKills) { careerProfile.totalKills += kills - lastCareerKills; lastCareerKills = kills; changed = true; }
      if (damage > lastCareerDamage) { careerProfile.totalDamage += damage - lastCareerDamage; lastCareerDamage = damage; changed = true; }
    }
    careerRoundKills = Math.max(careerRoundKills, kills);
    careerRoundDamage = Math.max(careerRoundDamage, damage);
    careerProfile.bestKills = Math.max(careerProfile.bestKills, careerRoundKills);
    careerProfile.bestDamage = Math.max(careerProfile.bestDamage, careerRoundDamage);
  }
  if (currentWins < lastCareerServerWins) lastCareerServerWins = currentWins;
  else if (currentWins > lastCareerServerWins) {
    careerProfile.wins += currentWins - lastCareerServerWins;
    lastCareerServerWins = currentWins;
    changed = true;
  }
  for (const poi of state.pois ?? []) {
    if (Math.hypot(player.x - poi.x, player.y - poi.y) <= (poi.radius ?? 250) * 0.55 && !careerPoiRound.has(poi.id)) {
      careerPoiRound.add(poi.id); careerProfile.poiVisits += 1; changed = true;
    }
  }
  if (player.vehicleId && (state.frame ?? 0) !== careerVehicleFrame) {
    careerProfile.vehicleTicks += 1; careerVehicleFrame = state.frame ?? 0; changed = true;
  }
  const lootSnapshot: CareerLootSnapshot = {
    weapons: (player.weapons ?? []).map((weapon) => weapon ? [weapon.type, weapon.ammo, weapon.reserve] : null),
    health: player.health, shield: player.shield, wood: player.wood, coins: player.coins,
    speed: player.speedBoostFrames, guard: player.stormGuardFrames, magnet: player.magnetFrames,
  };
  const beforeLoot = careerLootSnapshot;
  if (beforeLoot) {
    let gainedWeapon = false;
    for (let index = 0; index < lootSnapshot.weapons.length; index += 1) {
      const weapon = lootSnapshot.weapons[index];
      const oldWeapon = beforeLoot.weapons[index];
      if (weapon && (!oldWeapon || weapon[0] !== oldWeapon[0] || weapon[2] > oldWeapon[2])) gainedWeapon = true;
    }
    const gained = gainedWeapon || lootSnapshot.health > beforeLoot.health || lootSnapshot.shield > beforeLoot.shield
      || lootSnapshot.wood > beforeLoot.wood || lootSnapshot.coins > beforeLoot.coins
      || lootSnapshot.speed > beforeLoot.speed || lootSnapshot.guard > beforeLoot.guard || lootSnapshot.magnet > beforeLoot.magnet;
    if (gained) { careerProfile.lootFinds += 1; changed = true; }
  }
  careerLootSnapshot = lootSnapshot;
  unlockCareerTitles();
  if (changed && performance.now() - careerLastPersistAt > 1000) { saveCareerProfile(); careerLastPersistAt = performance.now(); }
}
function updateSimulationTelemetry(state: GameState): void {
  const frame = state.frame ?? 0;
  if (frame !== lastSimFrameSeen) { simFramesSinceSample += Math.max(1, Math.min(20, frame - (lastSimFrameSeen < 0 ? frame - 1 : lastSimFrameSeen))); lastSimFrameSeen = frame; }
  const now = performance.now();
  if (now - simRateSampleStartedAt >= 1000) {
    displayedSimHz = Math.round(simFramesSinceSample * 1000 / Math.max(1, now - simRateSampleStartedAt));
    simFramesSinceSample = 0;
    simRateSampleStartedAt = now;
  }
}

function drawTelemetry(c: CanvasRenderingContext2D, width: number): void {
  const panelW = Math.min(width - 24, 174);
  const x = width - panelW - 12;
  // The minimap was removed; keep FPS and ping just below the top-right controls.
  const y = width < 520 ? 91 : 60;
  const panelH = 36;
  c.save();
  c.fillStyle = 'rgba(12,27,19,.92)';
  roundRect(c, x, y, panelW, panelH, 7); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 1; c.stroke();
  const half = panelW / 2;
  c.fillStyle = '#a5ef9b'; c.beginPath(); c.arc(x + 10, y + panelH / 2, 2.3, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#eef7e8'; c.font = width < 520 ? 'bold 9px system-ui' : 'bold 10px system-ui';
  c.textAlign = 'left'; c.textBaseline = 'middle';
  c.fillText(`FPS ${displayedFps || '--'}`, x + 16, y + panelH / 2);
  c.fillStyle = networkPingMs === null ? '#d3dcca' : networkPingMs < 90 ? '#a5ef9b' : networkPingMs < 180 ? '#f5db76' : '#ff9a87';
  c.beginPath(); c.arc(x + half + 4, y + panelH / 2, 2.3, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#eef7e8';
  c.fillText(`MS ${networkPingMs === null ? '--' : networkPingMs}`, x + half + 10, y + panelH / 2);
  c.restore();
}

function drawDebugOverlay(c: CanvasRenderingContext2D, state: GameState, width: number): void {
  if (!debugOverlayEnabled) return;
  const totalEntities = (state.obstacles?.length ?? 0) + (state.loot?.length ?? 0) + (state.vehicles?.length ?? 0) + (state.npcs?.length ?? 0) + (state.players ? Object.keys(state.players).length : 0);
  const lines = [
    `FORTMODD DEBUG • F3 TO HIDE`,
    `FPS ${displayedFps || '--'}  PING ${networkPingMs === null ? '--' : networkPingMs + 'ms'}  SIM ${displayedSimHz || '--'} Hz`,
    `RENDER ${lastRenderDurationMs.toFixed(2)}ms  FRAME ${state.frame ?? 0}  ROUND ${state.round ?? 0}`,
    `VISIBLE O ${lastRenderCounts.obstacles}/${state.obstacles?.length ?? 0}  L ${lastRenderCounts.loot}/${state.loot?.length ?? 0}  W ${lastRenderCounts.walls}/${state.walls?.length ?? 0}`,
    `PLAYERS ${lastRenderCounts.players}/${Object.keys(state.players ?? {}).length}  VEH ${lastRenderCounts.vehicles}/${state.vehicles?.length ?? 0}  NPC ${lastRenderCounts.npcs}/${state.npcs?.length ?? 0}`,
    `ENTITIES ${totalEntities}  BULLETS ${state.bullets?.length ?? 0}  PARTICLES ${state.debris?.length ?? 0}  PREDICT WORLD`,
    `RAPIER BODIES ${state.physicsDiagnostics?.bodyCount ?? '--'}  DYNAMIC ${state.physicsDiagnostics?.dynamicBodies ?? '--'}  STATIC ${state.physicsDiagnostics?.staticBodies ?? '--'}`,
    `PHYSICS ACTORS ${state.physicsDiagnostics?.activeActors ?? '--'}  PROPS ${state.physicsDiagnostics?.physicsProps ?? state.physicsProps?.length ?? 0}  FRAGMENTS ${state.physicsDiagnostics?.physicalDebris ?? '--'}`,
    `CITY DEVICES ${state.cityDevices?.length ?? 0}  TELEPORT PLATFORMS ONLY  F3 COLLISION VIEW`,
    `POSITION CORRECTIONS ${visualCorrectionCount}  LAST ${lastVisualCorrectionDistance.toFixed(1)}u / ${lastVisualCorrectionAt ? Math.round(performance.now() - lastVisualCorrectionAt) + 'ms ago' : 'none'}`,
    `REMOTE INTERPOLATION ${Math.round(interpolationDelayMs())}ms BUFFER • PREDICT WORLD`,
  ];
  const boxW = Math.min(350, width - 24); const boxH = 18 + lines.length * 16;
  c.save(); c.fillStyle = 'rgba(4,12,8,.91)'; roundRect(c, 12, 150, boxW, boxH, 8); c.fill();
  c.strokeStyle = 'rgba(118,221,143,.7)'; c.lineWidth = 1; c.stroke();
  c.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace'; c.textAlign = 'left'; c.textBaseline = 'middle';
  lines.forEach((line, i) => { c.fillStyle = i === 0 ? '#9ce4a5' : '#edf4e8'; c.fillText(line, 22, 166 + i * 16, boxW - 20); });
  c.restore();
}

function drawCrosshair(c: CanvasRenderingContext2D, x: number, y: number, firing: boolean): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const gap = firing ? 6 : 4;
  const arm = firing ? 12 : 10;
  c.save();
  c.translate(Math.max(0, Math.min(canvas!.clientWidth, x)), Math.max(0, Math.min(canvas!.clientHeight, y)));
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(10,22,14,.92)'; c.lineWidth = 3.4;
  c.beginPath();
  c.moveTo(-arm, 0); c.lineTo(-gap, 0); c.moveTo(gap, 0); c.lineTo(arm, 0);
  c.moveTo(0, -arm); c.lineTo(0, -gap); c.moveTo(0, gap); c.lineTo(0, arm);
  c.stroke();
  c.strokeStyle = firing ? '#ffd96a' : '#f8fff2'; c.lineWidth = 1.45;
  c.beginPath();
  c.moveTo(-arm, 0); c.lineTo(-gap, 0); c.moveTo(gap, 0); c.lineTo(arm, 0);
  c.moveTo(0, -arm); c.lineTo(0, -gap); c.moveTo(0, gap); c.lineTo(0, arm);
  c.stroke();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 1.25, 0, Math.PI * 2); c.fill();
  c.restore();
}

function spawnMuzzleFlash(player: Player, angle: number, now: number): void {
  const previousAt = lastMuzzleFlashAt.get(player.id) ?? -Infinity;
  // Prevent duplicate flashes for every pellet of a single shotgun shot.
  if (now - previousAt < 42) return;
  lastMuzzleFlashAt.set(player.id, now);
  muzzleFlashes.push({
    x: player.x + Math.cos(angle) * 30,
    y: player.y + Math.sin(angle) * 30,
    angle,
    life: 7,
    maxLife: 7,
  });
  if (muzzleFlashes.length > 80) muzzleFlashes.splice(0, muzzleFlashes.length - 80);
}

function updateMuzzleFlashes(state: GameState): void {
  for (const flash of muzzleFlashes) flash.life -= 1;
  for (let index = muzzleFlashes.length - 1; index >= 0; index -= 1) {
    if (muzzleFlashes[index].life <= 0) muzzleFlashes.splice(index, 1);
  }

  const players = state.players ?? {};
  const currentBulletIds = new Set<string>();
  const flashedOwners = new Set<string>();
  const now = performance.now();
  for (const bullet of state.bullets ?? []) {
    if (!bullet?.id) continue;
    currentBulletIds.add(bullet.id);
    if (!muzzleTrackingInitialized || lastSparkBulletIds.has(bullet.id) || flashedOwners.has(bullet.owner)) continue;
    const shooter = players[bullet.owner];
    if (!shooter || shooter.eliminated || shooter.deadFrames > 0 || shooter.health <= 0 || shooter.inPlane || shooter.parachuting) continue;
    const active = shooter.weapons?.[Math.max(0, Math.min(2, shooter.activeSlot ?? 0))] ?? null;
    if (!active) continue;
    spawnMuzzleFlash(shooter, Math.atan2(bullet.vy, bullet.vx), now);
    flashedOwners.add(shooter.id);
  }

  const currentPlayerIds = new Set(Object.keys(players));
  for (const [id, player] of Object.entries(players)) {
    const slot = Math.max(0, Math.min(2, player.activeSlot ?? 0));
    const weapon = player.weapons?.[slot] ?? null;
    const current: MuzzleObservation = {
      slot,
      type: weapon?.type ?? null,
      ammo: weapon?.ammo ?? null,
      dead: !!player.eliminated || player.deadFrames > 0 || player.health <= 0,
      inPlane: !!player.inPlane,
      parachuting: !!player.parachuting,
    };
    const previous = lastMuzzleObservation.get(id);
    // Ammo delta covers short-lived/interpolated projectile snapshots without duplicating a flash.
    if (muzzleTrackingInitialized && previous && !flashedOwners.has(id) && !previous.dead && !current.dead && !current.inPlane && !current.parachuting &&
        previous.slot === current.slot && previous.type && previous.type === current.type && previous.ammo !== null && current.ammo !== null && current.ammo < previous.ammo) {
      spawnMuzzleFlash(player, player.aim, now);
      flashedOwners.add(id);
    }
    lastMuzzleObservation.set(id, current);
  }
  for (const id of Array.from(lastMuzzleObservation.keys())) {
    if (!currentPlayerIds.has(id)) lastMuzzleObservation.delete(id);
  }
  for (const id of Array.from(lastMuzzleFlashAt.keys())) {
    if (!currentPlayerIds.has(id)) lastMuzzleFlashAt.delete(id);
  }
  lastSparkBulletIds.clear();
  for (const id of currentBulletIds) lastSparkBulletIds.add(id);
  muzzleTrackingInitialized = true;
}

function drawMuzzleFlash(c: CanvasRenderingContext2D, flash: MuzzleFlash): void {
  const lifeRatio = Math.max(0, Math.min(1, flash.life / flash.maxLife));
  c.save();
  c.translate(flash.x, flash.y);
  c.rotate(flash.angle);
  c.globalAlpha = lifeRatio;
  c.scale(0.72 + (1 - lifeRatio) * 0.55, 0.72 + (1 - lifeRatio) * 0.55);
  c.globalCompositeOperation = 'lighter';
  c.shadowColor = '#ff8b28'; c.shadowBlur = 10;
  c.fillStyle = '#ffad37';
  c.beginPath();
  c.moveTo(-3, -3); c.lineTo(8, -7); c.lineTo(5, -1.5); c.lineTo(14, 0);
  c.lineTo(5, 1.5); c.lineTo(8, 7); c.lineTo(-3, 3); c.closePath(); c.fill();
  c.shadowBlur = 4; c.fillStyle = '#fff7c6';
  c.beginPath(); c.moveTo(-1, -1.6); c.lineTo(7, -2); c.lineTo(4, 0); c.lineTo(7, 2); c.lineTo(-1, 1.6); c.closePath(); c.fill();
  c.strokeStyle = '#fff2a8'; c.lineWidth = 1.4; c.lineCap = 'round';
  c.beginPath();
  c.moveTo(2, -4); c.lineTo(7, -9);
  c.moveTo(4, 4); c.lineTo(9, 9);
  c.moveTo(-3, 0); c.lineTo(-8, 0);
  c.stroke();
  c.restore();
}

function colorForPlayer(player: Player): string {
  // colorIndex is assigned by the authoritative simulation once per round and survives respawns.
  const hue = ((Math.max(0, player.colorIndex || 0) * 137.508) % 360).toFixed(1);
  return `hsl(${hue} 76% 61%)`;
}

function tileHash(x: number, y: number): number {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + radius, y);
  c.arcTo(x + w, y, x + w, y + h, radius);
  c.arcTo(x + w, y + h, x, y + h, radius);
  c.arcTo(x, y + h, x, y, radius);
  c.arcTo(x, y, x + w, y, radius);
  c.closePath();
}

function traceLandShape(c: CanvasRenderingContext2D): void {
  c.beginPath();
  c.moveTo(218, 335);
  c.bezierCurveTo(252, 260, 310, 198, 420, 204);
  c.bezierCurveTo(610, 210, 770, 244, 930, 213);
  c.bezierCurveTo(1190, 163, 1355, 232, 1580, 212);
  c.bezierCurveTo(1830, 190, 2060, 245, 2310, 202);
  c.bezierCurveTo(2550, 168, 2810, 224, 3035, 193);
  c.bezierCurveTo(3320, 154, 3530, 218, 3770, 185);
  c.bezierCurveTo(4050, 145, 4260, 242, 4520, 208);
  c.bezierCurveTo(4840, 167, 5150, 225, 5420, 200);
  c.bezierCurveTo(5650, 180, 5780, 244, 5820, 342);
  c.bezierCurveTo(5864, 610, 5794, 814, 5822, 1040);
  c.bezierCurveTo(5866, 1320, 5798, 1560, 5836, 1800);
  c.bezierCurveTo(5870, 2070, 5808, 2290, 5840, 2540);
  c.bezierCurveTo(5874, 2800, 5792, 3070, 5820, 3300);
  c.bezierCurveTo(5842, 3590, 5790, 3860, 5824, 4100);
  c.bezierCurveTo(5844, 4260, 5730, 4345, 5570, 4308);
  c.bezierCurveTo(5310, 4260, 5110, 4328, 4870, 4295);
  c.bezierCurveTo(4610, 4265, 4350, 4332, 4100, 4298);
  c.bezierCurveTo(3830, 4258, 3590, 4330, 3330, 4305);
  c.bezierCurveTo(3070, 4280, 2810, 4342, 2560, 4306);
  c.bezierCurveTo(2290, 4270, 2040, 4340, 1780, 4300);
  c.bezierCurveTo(1530, 4264, 1300, 4336, 1040, 4300);
  c.bezierCurveTo(800, 4270, 600, 4330, 390, 4290);
  c.bezierCurveTo(242, 4260, 181, 4154, 202, 3980);
  c.bezierCurveTo(234, 3725, 172, 3500, 208, 3250);
  c.bezierCurveTo(245, 3005, 178, 2770, 208, 2530);
  c.bezierCurveTo(238, 2260, 178, 2020, 208, 1760);
  c.bezierCurveTo(238, 1520, 176, 1270, 212, 1030);
  c.bezierCurveTo(246, 790, 178, 560, 218, 335);
  c.closePath();
}

function biomePalette(kind: BiomeKind): { ground: string; detail: string; map: string } {
  if (kind === 'desert') return { ground: 'rgba(220,188,111,.82)', detail: 'rgba(156,117,56,.18)', map: '#d2b66e' };
  if (kind === 'snow') return { ground: 'rgba(220,235,242,.88)', detail: 'rgba(129,169,186,.18)', map: '#dcecf3' };
  if (kind === 'forest') return { ground: 'rgba(44,111,59,.58)', detail: 'rgba(22,68,39,.20)', map: '#34764a' };
  return { ground: 'rgba(110,153,106,.70)', detail: 'rgba(36,100,88,.20)', map: '#789e79' };
}

function buildingWallRects(building: Obstacle): Rect[] {
  const x = building.x; const y = building.y; const w = building.w ?? 140; const h = building.h ?? 105; const t = 10;
  const centerX = x + w / 2;
  const doorHalf = Math.max(16, Math.min(23, w * 0.075));
  const walls: Rect[] = [
    { x, y, w, h: t }, { x, y: y + t, w: t, h: h - t }, { x: x + w - t, y: y + t, w: t, h: h - t },
    { x, y: y + h - t, w: Math.max(0, w / 2 - doorHalf), h: t },
    { x: centerX + doorHalf, y: y + h - t, w: Math.max(0, w / 2 - doorHalf), h: t },
  ];
  if (w >= 112 && h >= 88) {
    const dividerY = y + h * 0.61; const corridorHalf = Math.max(17, Math.min(24, w * 0.075));
    walls.push({ x: x + t, y: dividerY, w: Math.max(0, w / 2 - corridorHalf - t), h: t }, { x: centerX + corridorHalf, y: dividerY, w: Math.max(0, w / 2 - corridorHalf - t), h: t });
    for (const fraction of [0.31, 0.69]) {
      const wallX = x + w * fraction; const doorY = y + h * 0.33; const gap = Math.max(14, Math.min(19, h * 0.07));
      walls.push({ x: wallX - t / 2, y: y + t, w: t, h: Math.max(0, doorY - gap - y - t) }, { x: wallX - t / 2, y: doorY + gap, w: t, h: Math.max(0, dividerY - doorY - gap) });
    }
  }
  if ((building.buildingSize === 'large' || building.buildingSize === 'giant') && w >= 190) {
    const dividerY = y + h * 0.31; const gap = Math.max(17, Math.min(24, w * 0.075));
    walls.push({ x: x + t, y: dividerY, w: Math.max(0, w / 2 - gap - t), h: t }, { x: centerX + gap, y: dividerY, w: Math.max(0, w / 2 - gap - t), h: t });
  }
  if (building.buildingSize === 'giant' && w >= 290 && h >= 190) {
    const innerY = y + h * 0.80;
    walls.push({ x: x + t, y: innerY, w: Math.max(0, w * 0.30 - t), h: t }, { x: x + w * 0.70, y: innerY, w: Math.max(0, w * 0.30 - t), h: t });
  }
  const destroyed = new Set(building.destroyedParts ?? []);
  return walls.filter((wall, index) => wall.w > 1 && wall.h > 1 && !destroyed.has(index));
}

const GROUND_CHUNK_SIZE = 1024;
// 0.75× terrain chunks retain more fine detail without doubling the full-resolution cache memory.
const GROUND_CACHE_SCALE = 0.75;
const groundChunkCache = new Map<string, HTMLCanvasElement>();
let groundCacheMapSignature = '';
let groundCacheMapRound = -1;
let groundCacheMapPhase: GameState['phase'] | '' = '';

function groundMapSignature(state: GameState): string {
  const biomes = (state.biomes ?? []).map((b) => `${b.id}:${b.kind}:${b.x},${b.y},${b.rx},${b.ry},${b.rotation}`).join(';');
  const roads = (state.roads ?? []).map((r) => `${r.id}:${r.x1},${r.y1},${r.x2},${r.y2},${r.width}`).join(';');
  return `${biomes}#${roads}`;
}

/**
 * Rasterize static ground art once per visible 1024x1024 world chunk.
 * PixiJS still composites the map as textured scene sprites, while terrain tile,
 * biome, road and shoreline paths are no longer rebuilt into hundreds of Graphics
 * objects every render frame.
 */
function getGroundChunkCanvas(state: GameState, chunkX: number, chunkY: number): HTMLCanvasElement {
  const key = `${chunkX}:${chunkY}`;
  const cached = groundChunkCache.get(key);
  if (cached) return cached;

  const chunk = document.createElement('canvas');
  chunk.width = Math.round(GROUND_CHUNK_SIZE * GROUND_CACHE_SCALE);
  chunk.height = Math.round(GROUND_CHUNK_SIZE * GROUND_CACHE_SCALE);
  const g = chunk.getContext('2d', { alpha: true });
  if (!g) return chunk;

  // Keep transparent water pixels so the animated ocean is rendered below the land.
  g.clearRect(0, 0, chunk.width, chunk.height);
  g.setTransform(GROUND_CACHE_SCALE, 0, 0, GROUND_CACHE_SCALE, -chunkX * GROUND_CACHE_SCALE, -chunkY * GROUND_CACHE_SCALE);
  traceLandShape(g);
  g.fillStyle = '#70b957';
  g.fill();

  // Clip only while baking the offscreen raster. This is native Canvas2D, not a
  // Pixi Graphics mask, and it is created once when a chunk first becomes visible.
  g.save();
  traceLandShape(g);
  g.clip();

  for (const biome of state.biomes ?? []) {
    if (biome.x + biome.rx < chunkX || biome.y + biome.ry < chunkY || biome.x - biome.rx > chunkX + GROUND_CHUNK_SIZE || biome.y - biome.ry > chunkY + GROUND_CHUNK_SIZE) continue;
    const palette = biomePalette(biome.kind);
    g.save();
    g.translate(biome.x, biome.y);
    g.rotate(biome.rotation);
    g.fillStyle = palette.ground;
    g.beginPath();
    g.ellipse(0, 0, biome.rx, biome.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = palette.detail;
    g.lineWidth = 3;
    // Fewer deterministic ground strokes than the old per-frame pass.
    for (let i = 0; i < 10; i += 1) {
      const bx = -biome.rx * 0.8 + (tileHash(i, Math.round(biome.x)) % 1000) / 1000 * biome.rx * 1.6;
      const by = -biome.ry * 0.8 + (tileHash(i + 44, Math.round(biome.y)) % 1000) / 1000 * biome.ry * 1.6;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + 15 + (i % 5) * 4, by + (i % 2 ? 4 : -4));
      g.stroke();
    }
    g.restore();
  }

  const tile = 96;
  const tilesMinX = Math.max(LAND_MARGIN, Math.floor(chunkX / tile) * tile);
  const tilesMaxX = Math.min(WORLD_W - LAND_MARGIN, chunkX + GROUND_CHUNK_SIZE);
  const tilesMinY = Math.max(LAND_MARGIN, Math.floor(chunkY / tile) * tile);
  const tilesMaxY = Math.min(WORLD_H - LAND_MARGIN, chunkY + GROUND_CHUNK_SIZE);
  const tileColors = ['rgba(48,123,56,.07)', 'rgba(202,230,112,.08)', 'rgba(38,111,57,.05)', 'rgba(240,244,161,.06)'];
  for (let x = tilesMinX; x < tilesMaxX; x += tile) {
    for (let y = tilesMinY; y < tilesMaxY; y += tile) {
      const n = tileHash(x / tile, y / tile) % tileColors.length;
      g.fillStyle = tileColors[n];
      g.fillRect(x, y, tile, tile);
      const speck = tileHash(x / tile + 91, y / tile + 23);
      g.fillStyle = 'rgba(43,103,48,.18)';
      // Two flecks per tile instead of three; at half-resolution this remains visible.
      for (let dot = 0; dot < 2; dot += 1) {
        const px = x + 14 + ((speck >>> (dot * 5)) % 65);
        const py = y + 12 + ((speck >>> (dot * 4 + 3)) % 66);
        g.fillRect(px, py, 3, 2);
      }
    }
  }

  g.save();
  g.strokeStyle = 'rgba(205,187,131,.57)';
  g.lineWidth = 42;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const road of state.roads ?? []) {
    const minX = Math.min(road.x1, road.x2) - road.width - 30;
    const minY = Math.min(road.y1, road.y2) - road.width - 30;
    const maxX = Math.max(road.x1, road.x2) + road.width + 30;
    const maxY = Math.max(road.y1, road.y2) + road.width + 30;
    if (maxX < chunkX || maxY < chunkY || minX > chunkX + GROUND_CHUNK_SIZE || minY > chunkY + GROUND_CHUNK_SIZE) continue;
    g.lineWidth = road.width;
    g.beginPath();
    g.moveTo(road.x1, road.y1);
    g.lineTo((road.x1 + road.x2) / 2 + (road.y2 - road.y1) * 0.09, (road.y1 + road.y2) / 2 + (road.x1 - road.x2) * 0.09);
    g.lineTo(road.x2, road.y2);
    g.stroke();
    g.strokeStyle = 'rgba(244,232,187,.24)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(road.x1, road.y1);
    g.lineTo(road.x2, road.y2);
    g.stroke();
    g.strokeStyle = 'rgba(205,187,131,.57)';
  }
  g.restore();
  g.restore();

  // Cache a clean shoreline on top of the terrain, retaining the existing look.
  g.save();
  traceLandShape(g);
  g.strokeStyle = 'rgba(226,250,247,.78)';
  g.lineWidth = 12;
  g.stroke();
  g.strokeStyle = 'rgba(251,255,236,.38)';
  g.lineWidth = 3;
  g.stroke();
  g.restore();

  groundChunkCache.set(key, chunk);
  return chunk;
}

function drawGround(c: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, width: number, height: number, zoom: number): void {
  // The ocean fill and waves remain dynamic, but terrain art is now baked into
  // cached chunks and submitted to PixiJS as a few textures instead of hundreds
  // of per-frame Graphics paths.
  c.fillStyle = '#147fa5';
  c.fillRect(-WORLD_W, -WORLD_H, WORLD_W * 3, WORLD_H * 3);

  c.save();
  const oceanTime = performance.now() * 0.001;
  const waveStep = 245;
  const minX = Math.floor((camX - width / (2 * zoom)) / waveStep) * waveStep;
  const maxX = camX + width / (2 * zoom) + waveStep;
  const minY = Math.floor((camY - height / (2 * zoom)) / waveStep) * waveStep;
  const maxY = camY + height / (2 * zoom) + waveStep;
  for (let wx = minX; wx < maxX; wx += waveStep) {
    for (let wy = minY; wy < maxY; wy += waveStep) {
      const phase = oceanTime * 1.35 + wx * 0.0021 + wy * 0.0032;
      const driftX = Math.sin(phase) * 17;
      const driftY = Math.cos(phase * 0.78) * 9;
      const swell = Math.sin(phase * 1.45);
      c.strokeStyle = `rgba(204,245,245,${0.12 + (swell + 1) * 0.045})`;
      c.lineWidth = 1.5 + (swell + 1) * 0.35;
      c.beginPath();
      c.ellipse(wx + 35 + driftX, wy + 45 + driftY, 17 + swell * 3, 4.5 + Math.cos(phase) * 1.1, -0.15 + Math.sin(phase * 0.55) * 0.09, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = `rgba(236,255,248,${0.06 + (Math.cos(phase * 1.1) + 1) * 0.025})`;
      c.lineWidth = 1;
      c.beginPath();
      c.ellipse(wx + 42 + driftX * 0.72, wy + 49 + driftY * 0.68, 9 + Math.cos(phase) * 2, 2.3, -0.1, 0, Math.PI * 2);
      c.stroke();
    }
  }
  c.restore();

  const mapBoundaryPhaseChanged = state.phase !== groundCacheMapPhase
    && (state.phase === 'waiting' || state.phase === 'countdown' || state.phase === 'intermission');
  if (state.round !== groundCacheMapRound || mapBoundaryPhaseChanged) {
    const signature = groundMapSignature(state);
    if (signature !== groundCacheMapSignature) {
      groundChunkCache.clear();
      groundCacheMapSignature = signature;
    }
    groundCacheMapRound = state.round;
  }
  groundCacheMapPhase = state.phase;

  const halfW = width / (2 * zoom);
  const halfH = height / (2 * zoom);
  const viewLeft = Math.max(0, camX - halfW - 32);
  const viewTop = Math.max(0, camY - halfH - 32);
  const viewRight = Math.min(WORLD_W, camX + halfW + 32);
  const viewBottom = Math.min(WORLD_H, camY + halfH + 32);
  const firstChunkX = Math.floor(viewLeft / GROUND_CHUNK_SIZE) * GROUND_CHUNK_SIZE;
  const firstChunkY = Math.floor(viewTop / GROUND_CHUNK_SIZE) * GROUND_CHUNK_SIZE;
  for (let chunkX = firstChunkX; chunkX < viewRight; chunkX += GROUND_CHUNK_SIZE) {
    for (let chunkY = firstChunkY; chunkY < viewBottom; chunkY += GROUND_CHUNK_SIZE) {
      const image = getGroundChunkCanvas(state, chunkX, chunkY);
      c.drawImage(image, chunkX, chunkY, GROUND_CHUNK_SIZE, GROUND_CHUNK_SIZE);
    }
  }
}

function drawObstacleHealthBar(c: CanvasRenderingContext2D, obstacle: Obstacle): void {
  if (obstacle.hp === undefined || obstacle.maxHp === undefined || obstacle.hp >= obstacle.maxHp) return;
  if (obstacle.maxHp <= 0) return;
  let centerX = obstacle.x;
  let topY = obstacle.y;
  let width = 44;
  if (obstacle.kind === 'building' || obstacle.kind === 'warehouse' || obstacle.kind === 'farm' || obstacle.kind === 'ruins' || obstacle.kind === 'tower' || obstacle.kind === 'house' || obstacle.kind === 'crate') {
    const w = obstacle.w ?? 60;
    const h = obstacle.h ?? 60;
    centerX = obstacle.x + w / 2;
    topY = obstacle.y + h + 5;
    width = Math.max(38, Math.min(86, w * 0.7));
  } else {
    const radius = obstacle.r ?? 14;
    centerX = obstacle.x;
    topY = obstacle.y + radius + 5;
    width = Math.max(34, Math.min(54, radius * 2 + 10));
  }
  const hpRatio = Math.max(0, Math.min(1, obstacle.hp / obstacle.maxHp));
  c.save();
  c.fillStyle = 'rgba(12,18,18,.88)';
  c.fillRect(centerX - width / 2, topY, width, 5);
  c.fillStyle = hpRatio > .55 ? '#69d575' : hpRatio > .25 ? '#f3c64f' : '#ef665e';
  c.fillRect(centerX - width / 2 + 1, topY + 1, (width - 2) * hpRatio, 3);
  c.strokeStyle = 'rgba(255,255,255,.75)';
  c.lineWidth = .7;
  c.strokeRect(centerX - width / 2, topY, width, 5);
  c.fillStyle = '#fff4dc';
  c.font = 'bold 8px system-ui';
  c.textAlign = 'center';
  c.textBaseline = 'top';
  c.fillText(`${Math.ceil(obstacle.hp)} / ${obstacle.maxHp} HP`, centerX, topY + 6);
  c.restore();
}

function drawObstacle(c: CanvasRenderingContext2D, obstacle: Obstacle): void {
  if (obstacle.kind === 'building') {
    const w = obstacle.w ?? 140; const h = obstacle.h ?? 105;
    const style = obstacle.buildingStyle ?? 'residential';
    const biome = obstacle.biome ?? 'grassland';
    const wallColor = style === 'warehouse' ? '#606e72' : style === 'hangar' ? '#677c87' : style === 'bunker' ? '#686f67' : style === 'mansion' ? '#d4c4a2' : '#ad9470';
    const roofColor = style === 'warehouse' ? '#8c9b9d' : style === 'hangar' ? '#8ca5ae' : style === 'bunker' ? '#959e8d' : style === 'mansion' ? '#8e5d4f' : '#9d5647';
    const floorColor = biome === 'snow' ? '#cfdde0' : biome === 'desert' ? '#d6c292' : '#b6a78c';
    c.fillStyle = 'rgba(19,43,31,.27)'; c.fillRect(obstacle.x + 9, obstacle.y + 12, w, h);
    c.fillStyle = floorColor; c.fillRect(obstacle.x + 7, obstacle.y + 7, w - 14, h - 14);
    // Individual rooms use slightly different floor colors, making the interior legible from above.
    c.fillStyle = biome === 'snow' ? '#dce8ec' : biome === 'desert' ? '#e4d2a2' : '#c5b69a';
    c.fillRect(obstacle.x + 15, obstacle.y + 15, Math.max(12, w * 0.28), Math.max(12, h * 0.26));
    c.fillRect(obstacle.x + w * 0.68, obstacle.y + 15, Math.max(12, w * 0.20), Math.max(12, h * 0.26));
    if (w > 185) { c.fillStyle = 'rgba(91,126,135,.24)'; c.fillRect(obstacle.x + w * .36, obstacle.y + 13, w * .28, h * .22); }
    // The same wall layout as the authoritative collision geometry preserves doors and corridors.
    for (const wall of buildingWallRects(obstacle)) {
      c.fillStyle = wallColor; c.fillRect(wall.x, wall.y, wall.w, wall.h);
      c.strokeStyle = 'rgba(33,48,39,.86)'; c.lineWidth = 1.5; c.strokeRect(wall.x, wall.y, wall.w, wall.h);
    }
    c.strokeStyle = roofColor; c.lineWidth = 4; c.strokeRect(obstacle.x + 2, obstacle.y + 2, w - 4, h - 4);
    // A small style marker distinguishes each randomly chosen building type.
    c.fillStyle = roofColor; c.fillRect(obstacle.x + w * .42, obstacle.y + 2, w * .16, 6);
    if (style === 'warehouse' || style === 'hangar') {
      c.fillStyle = '#4d6469'; c.fillRect(obstacle.x + w * .42, obstacle.y + h - 8, w * .16, 8);
    } else {
      c.fillStyle = '#4f8190'; c.fillRect(obstacle.x + w * .14, obstacle.y + h * .18, 8, 7); c.fillRect(obstacle.x + w * .82, obstacle.y + h * .18, 8, 7);
    }
    return;
  }
  if (obstacle.kind === 'cactus') {
    const r = obstacle.r ?? 15;
    c.fillStyle = 'rgba(55,72,39,.22)'; c.beginPath(); c.ellipse(obstacle.x + 2, obstacle.y + 6, r + 4, r * .72, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#2d7544'; c.lineCap = 'round'; c.lineWidth = 7; c.beginPath(); c.moveTo(obstacle.x, obstacle.y + r); c.lineTo(obstacle.x, obstacle.y - r); c.moveTo(obstacle.x, obstacle.y - 2); c.lineTo(obstacle.x - r * .7, obstacle.y - 2); c.lineTo(obstacle.x - r * .7, obstacle.y - r * .7); c.moveTo(obstacle.x, obstacle.y + 4); c.lineTo(obstacle.x + r * .75, obstacle.y + 4); c.lineTo(obstacle.x + r * .75, obstacle.y - r * .45); c.stroke();
    c.strokeStyle = '#8dd58e'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(obstacle.x - 1, obstacle.y - r + 4); c.lineTo(obstacle.x - 1, obstacle.y + r - 2); c.stroke(); return;
  }
  if (obstacle.kind === 'tree') {
    c.fillStyle = 'rgba(25, 71, 34, .24)';
    c.beginPath(); c.ellipse(obstacle.x + 3, obstacle.y + 9, (obstacle.r ?? 20) + 5, (obstacle.r ?? 20) * .68, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#765238';
    c.beginPath(); c.arc(obstacle.x, obstacle.y + 3, 7, 0, Math.PI * 2); c.fill();
    c.fillStyle = obstacle.biome === 'snow' ? '#b9d1d8' : obstacle.biome === 'desert' ? '#426b43' : '#236a3a';
    c.beginPath(); c.arc(obstacle.x, obstacle.y - 4, (obstacle.r ?? 20) + 3, 0, Math.PI * 2); c.fill();
    c.fillStyle = obstacle.biome === 'snow' ? '#e8f2f5' : obstacle.biome === 'desert' ? '#6b9054' : '#348749';
    c.beginPath(); c.arc(obstacle.x - 5, obstacle.y - 8, (obstacle.r ?? 20) * .72, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(190,232,125,.20)';
    c.beginPath(); c.arc(obstacle.x - 9, obstacle.y - 12, 6, 0, Math.PI * 2); c.fill();
    return;
  }
  if (obstacle.kind === 'rock') {
    const r = obstacle.r ?? 13;
    c.fillStyle = 'rgba(23,62,34,.2)'; c.beginPath(); c.ellipse(obstacle.x + 3, obstacle.y + 6, r + 3, r * .72, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = obstacle.biome === 'snow' ? '#d9e7ec' : obstacle.biome === 'desert' ? '#b99e6d' : '#818c88'; c.beginPath(); c.moveTo(obstacle.x - r, obstacle.y + 2); c.lineTo(obstacle.x - r * .55, obstacle.y - r); c.lineTo(obstacle.x + r * .48, obstacle.y - r * .8); c.lineTo(obstacle.x + r, obstacle.y + 2); c.lineTo(obstacle.x + r * .42, obstacle.y + r * .6); c.lineTo(obstacle.x - r * .65, obstacle.y + r * .55); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 2; c.stroke();
    return;
  }
  const w = obstacle.w ?? 100;
  const h = obstacle.h ?? 80;
  if (obstacle.kind === 'bush') {
    const r = obstacle.r ?? 13;
    c.fillStyle = 'rgba(24,65,31,.24)'; c.beginPath(); c.ellipse(obstacle.x + 2, obstacle.y + 5, r + 4, r * .72, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2f7c3d'; c.beginPath(); c.arc(obstacle.x - 5, obstacle.y, r * .72, 0, Math.PI * 2); c.arc(obstacle.x + 5, obstacle.y - 2, r * .76, 0, Math.PI * 2); c.arc(obstacle.x, obstacle.y - 6, r * .66, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(153,219,100,.42)'; c.beginPath(); c.arc(obstacle.x - 4, obstacle.y - 5, 4, 0, Math.PI * 2); c.fill();
    return;
  }
  if (obstacle.kind === 'lake') {
    c.fillStyle = 'rgba(30, 63, 39, .24)'; roundRect(c, obstacle.x - 4, obstacle.y + 5, w + 8, h + 8, 26); c.fill();
    c.fillStyle = '#d5c989'; roundRect(c, obstacle.x - 8, obstacle.y - 7, w + 16, h + 14, 30); c.fill();
    c.fillStyle = '#4da9c5'; roundRect(c, obstacle.x, obstacle.y, w, h, 25); c.fill();
    c.strokeStyle = 'rgba(220,248,240,.55)'; c.lineWidth = 3;
    for (let i = 0; i < 3; i += 1) { c.beginPath(); c.ellipse(obstacle.x + w * (.25 + i * .22), obstacle.y + h * (.3 + (i % 2) * .32), 24, 6, -.1, 0, Math.PI * 2); c.stroke(); }
    return;
  }
  if (obstacle.kind === 'warehouse') {
    c.fillStyle = 'rgba(20,43,34,.25)'; c.fillRect(obstacle.x + 8, obstacle.y + 10, w, h);
    c.fillStyle = '#737e7c'; c.fillRect(obstacle.x, obstacle.y, w, h);
    c.fillStyle = '#a8b0a5'; c.fillRect(obstacle.x + 8, obstacle.y + 8, w - 16, h - 16);
    c.fillStyle = '#596664'; c.fillRect(obstacle.x + w * .35, obstacle.y + h - 48, w * .3, 48);
    c.strokeStyle = '#465452'; c.lineWidth = 4; c.strokeRect(obstacle.x, obstacle.y, w, h);
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 2;
    for (let i = 1; i < 5; i += 1) { c.beginPath(); c.moveTo(obstacle.x + (w / 5) * i, obstacle.y + 8); c.lineTo(obstacle.x + (w / 5) * i, obstacle.y + h - 8); c.stroke(); }
    return;
  }
  if (obstacle.kind === 'tower') {
    c.fillStyle = 'rgba(23,43,34,.25)'; c.beginPath(); c.ellipse(obstacle.x + w / 2 + 4, obstacle.y + h / 2 + 7, w * .56, h * .48, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#9d9b89'; c.beginPath(); c.arc(obstacle.x + w / 2, obstacle.y + h / 2, Math.min(w, h) * .48, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#6c7169'; c.lineWidth = 4; c.stroke();
    c.fillStyle = '#555f59'; c.beginPath(); c.arc(obstacle.x + w / 2, obstacle.y + h / 2, Math.min(w, h) * .25, 0, Math.PI * 2); c.fill();
    return;
  }
  if (obstacle.kind === 'ruins') {
    c.fillStyle = 'rgba(30,43,32,.22)'; c.fillRect(obstacle.x + 6, obstacle.y + 7, w, h);
    c.fillStyle = '#8c9183'; c.fillRect(obstacle.x, obstacle.y, w * .42, h * .34); c.fillRect(obstacle.x + w * .56, obstacle.y + h * .08, w * .4, h * .3);
    c.fillRect(obstacle.x + w * .12, obstacle.y + h * .55, w * .26, h * .36); c.fillRect(obstacle.x + w * .58, obstacle.y + h * .58, w * .32, h * .34);
    c.strokeStyle = '#646e63'; c.lineWidth = 3; c.strokeRect(obstacle.x, obstacle.y, w * .42, h * .34); c.strokeRect(obstacle.x + w * .56, obstacle.y + h * .08, w * .4, h * .3);
    return;
  }
  if (obstacle.kind === 'farm') {
    c.fillStyle = 'rgba(44,48,25,.25)'; c.fillRect(obstacle.x + 5, obstacle.y + 7, w, h);
    c.fillStyle = '#ad8f54'; c.fillRect(obstacle.x, obstacle.y, w, h);
    c.strokeStyle = '#79653d'; c.lineWidth = 3;
    for (let row = 1; row < 7; row += 1) { c.beginPath(); c.moveTo(obstacle.x + 8, obstacle.y + row * h / 7); c.lineTo(obstacle.x + w - 8, obstacle.y + row * h / 7); c.stroke(); }
    c.fillStyle = '#8b4935'; c.fillRect(obstacle.x + w * .62, obstacle.y + h * .26, w * .27, h * .36);
    c.fillStyle = '#c6a57d'; c.fillRect(obstacle.x + w * .66, obstacle.y + h * .3, w * .19, h * .32);
    c.strokeStyle = '#6f5538'; c.strokeRect(obstacle.x, obstacle.y, w, h);
    return;
  }
  if (obstacle.kind === 'crate') {
    c.fillStyle = 'rgba(27,43,27,.26)'; c.fillRect(obstacle.x + 4, obstacle.y + 5, w, h);
    c.fillStyle = '#9d683a'; c.fillRect(obstacle.x, obstacle.y, w, h);
    c.strokeStyle = '#644126'; c.lineWidth = 3; c.strokeRect(obstacle.x, obstacle.y, w, h);
    c.beginPath(); c.moveTo(obstacle.x + 4, obstacle.y + 4); c.lineTo(obstacle.x + w - 4, obstacle.y + h - 4); c.moveTo(obstacle.x + w - 4, obstacle.y + 4); c.lineTo(obstacle.x + 4, obstacle.y + h - 4); c.stroke();
    return;
  }
  c.fillStyle = 'rgba(22,55,32,.22)'; c.fillRect(obstacle.x + 8, obstacle.y + 9, w, h);
  c.fillStyle = '#d5c8a5'; c.fillRect(obstacle.x, obstacle.y, w, h);
  c.fillStyle = '#baad8a'; c.fillRect(obstacle.x + 8, obstacle.y + 8, w - 16, h - 16);
  c.fillStyle = '#984c3d';
  c.beginPath(); c.moveTo(obstacle.x - 8, obstacle.y + 5); c.lineTo(obstacle.x + w * .5, obstacle.y - 22); c.lineTo(obstacle.x + w + 8, obstacle.y + 5); c.closePath(); c.fill();
  c.strokeStyle = '#733c34'; c.lineWidth = 4; c.stroke();
  c.fillStyle = '#5b8ba0'; c.fillRect(obstacle.x + 18, obstacle.y + 22, 21, 20); c.fillRect(obstacle.x + w - 39, obstacle.y + 22, 21, 20);
  c.strokeStyle = '#e8dfc7'; c.lineWidth = 3; c.strokeRect(obstacle.x + 18, obstacle.y + 22, 21, 20); c.strokeRect(obstacle.x + w - 39, obstacle.y + 22, 21, 20);
  c.fillStyle = '#72553d'; c.fillRect(obstacle.x + w / 2 - 10, obstacle.y + h - 37, 20, 37);
  c.strokeStyle = 'rgba(63,75,43,.55)'; c.lineWidth = 2; c.strokeRect(obstacle.x, obstacle.y, w, h);
}

function drawChest(c: CanvasRenderingContext2D, chest: Chest): void {
  const supply = chest.kind === 'supply';
  const elite = chest.kind === 'elite';
  const glow = supply || elite;
  const main = elite ? '#7b3db0' : supply ? '#b95828' : '#8d522d';
  const lid = elite ? '#c084fc' : supply ? '#ffbb35' : '#c88739';
  const trim = elite ? '#f1d5ff' : supply ? '#fff2a0' : '#f5d768';
  c.fillStyle = elite ? 'rgba(195,127,255,.24)' : supply ? 'rgba(255,194,55,.25)' : 'rgba(36,49,27,.25)';
  c.fillRect(chest.x - 15, chest.y - 7, 30, 24);
  c.fillStyle = main; c.fillRect(chest.x - 14, chest.y - 13, 28, 23);
  c.fillStyle = lid; c.fillRect(chest.x - 14, chest.y - 13, 28, 7);
  c.fillStyle = trim; c.fillRect(chest.x - 3, chest.y - 13, 6, 23); c.fillRect(chest.x - 14, chest.y - 4, 28, 4);
  c.strokeStyle = elite ? '#e9c7ff' : supply ? '#ffed89' : '#70401f'; c.lineWidth = glow ? 2.5 : 2; c.strokeRect(chest.x - 14, chest.y - 13, 28, 23);
  c.fillStyle = glow ? '#fff9e4' : '#fff2a2'; c.beginPath(); c.arc(chest.x, chest.y - 4, glow ? 4 : 3, 0, Math.PI * 2); c.fill();
  if (glow) {
    const pulse = (Math.sin(performance.now() * 0.004) + 1) / 2;
    c.strokeStyle = elite ? `rgba(211,155,255,${0.35 + pulse * 0.5})` : `rgba(255,221,83,${0.32 + pulse * 0.45})`; c.lineWidth = 1.5;
    c.beginPath(); c.arc(chest.x, chest.y - 1, 23 + pulse * 5, 0, Math.PI * 2); c.stroke();
  }
}

function drawLoot(c: CanvasRenderingContext2D, item: Loot, frame: number): void {
  const pulse = Math.sin(frame * .12 + item.x) * 2;
  const color = lootColors[item.type] ?? '#fff';
  const rarity = item.rarity ?? (['energy_blaster'].includes(item.type) ? 'legendary' : ['sniper', 'minigun', 'launcher'].includes(item.type) ? 'epic' : ['dmr', 'heavy_pistol', 'storm_guard', 'magnet', 'speed_boost', 'grenade'].includes(item.type) ? 'rare' : ['rifle', 'carbine', 'shotgun', 'burst', 'big_shield', 'health_pack', 'medkit'].includes(item.type) ? 'uncommon' : 'common');
  const rarityColor = rarityColors[rarity] ?? '#d4dfd1';
  c.fillStyle = 'rgba(29,47,28,.25)'; c.beginPath(); c.ellipse(item.x, item.y + 7, 15, 7, 0, 0, Math.PI * 2); c.fill();
  if (rarity === 'rare' || rarity === 'epic' || rarity === 'legendary') { c.save(); c.shadowColor = rarityColor; c.shadowBlur = rarity === 'legendary' ? 15 : 9; c.strokeStyle = rarityColor; c.lineWidth = 2; c.beginPath(); c.arc(item.x, item.y + pulse, 13 + (rarity === 'legendary' ? Math.sin(frame * .1) * 1.5 : 0), 0, Math.PI * 2); c.stroke(); c.restore(); }
  c.fillStyle = color; c.beginPath(); c.arc(item.x, item.y + pulse, 10, 0, Math.PI * 2); c.fill();
  c.strokeStyle = rarityColor; c.lineWidth = rarity === 'legendary' ? 3 : 2; c.stroke();
  c.fillStyle = '#29351e'; c.font = 'bold 8px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const glyph = item.type === 'medkit' || item.type === 'health_pack' || item.type === 'bandage' ? '+' : item.type === 'repair_kit' ? 'R' : item.type === 'fuel_can' ? 'F' : item.type === 'shield' || item.type === 'big_shield' ? 'S' : item.type === 'wood' ? 'W' : item.type === 'ammo' || item.type === 'ammo_box' ? 'A' : item.type === 'speed_boost' ? '⚡' : item.type === 'storm_guard' ? 'G' : item.type === 'coin' ? '$' : item.type === 'magnet' ? 'M' : item.type === 'sniper' ? 'N' : item.type === 'heavy_pistol' ? 'H' : item.type === 'burst' ? 'B' : item.type === 'smg' ? 'M' : '✦';
  c.fillText(glyph, item.x, item.y + pulse + .5);
  if (rarity === 'epic' || rarity === 'legendary') { c.fillStyle = rarityColor; c.font = '900 7px system-ui'; c.fillText(rarity === 'legendary' ? '★' : '◆', item.x + 11, item.y - 10 + pulse); }
}

function buildTileAtCursor(worldX: number, worldY: number): Rect {
  return { x: Math.floor(worldX / BUILD_SIZE) * BUILD_SIZE, y: Math.floor(worldY / BUILD_SIZE) * BUILD_SIZE, w: BUILD_SIZE, h: BUILD_SIZE };
}

function clientBuildPreviewStatus(state: GameState, player: Player, tile: Rect): 'place' | 'recover' | 'invalid' {
  const existing = (state.walls ?? []).some((wall) => wall.x === tile.x && wall.y === tile.y && wall.w === tile.w && wall.h === tile.h);
  if (existing) return 'recover';
  if ((player.wood ?? 0) < WALL_WOOD_COST || (state.walls ?? []).length >= 220) return 'invalid';
  if (tile.x < LAND_MARGIN + 8 || tile.y < LAND_MARGIN + 8 || tile.x + tile.w > WORLD_W - LAND_MARGIN - 8 || tile.y + tile.h > WORLD_H - LAND_MARGIN - 8) return 'invalid';
  if (Math.hypot(player.x - (tile.x + tile.w / 2), player.y - (tile.y + tile.h / 2)) > MAX_BUILD_DISTANCE) return 'invalid';
  if (clientCircleTouchesRect(player.x, player.y, 16, tile)) return 'invalid';
  for (const obstacle of state.obstacles ?? []) {
    if (obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') {
      const radius = obstacle.r ?? 12;
      if (clientCircleTouchesRect(obstacle.x, obstacle.y, radius, tile)) return 'invalid';
    } else {
      const rect = { x: obstacle.x, y: obstacle.y, w: obstacle.w ?? 60, h: obstacle.h ?? 60 };
      if (clientRectsOverlap(tile, rect)) return 'invalid';
    }
  }
  if ((state.walls ?? []).some((wall) => clientRectsOverlap(tile, wall))) return 'invalid';
  for (const other of Object.values(state.players ?? {})) {
    if (other.eliminated || other.deadFrames > 0 || other.health <= 0) continue;
    if (clientCircleTouchesRect(other.x, other.y, 15, tile)) return 'invalid';
  }
  return 'place';
}

function clientCircleTouchesRect(x: number, y: number, radius: number, rect: Rect): boolean {
  const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius * radius;
}

function clientRectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function drawBuildPreview(c: CanvasRenderingContext2D, state: GameState, player: Player, width: number, height: number, camX: number, camY: number, zoom: number): void {
  const mouseWorldX = camX + (keys.mouse.x - width / 2) / zoom;
  const mouseWorldY = camY + (keys.mouse.y - height / 2) / zoom;
  const tile = buildTileAtCursor(mouseWorldX, mouseWorldY);
  const status = clientBuildPreviewStatus(state, player, tile);
  const color = status === 'invalid' ? '#ff4d4d' : '#48aaff';
  c.save();
  c.fillStyle = status === 'invalid' ? 'rgba(255,55,55,.32)' : 'rgba(44,149,255,.30)';
  c.fillRect(tile.x, tile.y, tile.w, tile.h);
  c.strokeStyle = color; c.lineWidth = 2.8; c.strokeRect(tile.x + 1, tile.y + 1, tile.w - 2, tile.h - 2);
  c.strokeStyle = status === 'invalid' ? 'rgba(255,95,95,.85)' : 'rgba(160,220,255,.9)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(tile.x + tile.w / 2, tile.y + 4); c.lineTo(tile.x + tile.w / 2, tile.y + tile.h - 4); c.moveTo(tile.x + 4, tile.y + tile.h / 2); c.lineTo(tile.x + tile.w - 4, tile.y + tile.h / 2); c.stroke();
  const label = status === 'recover' ? 'CLICK TO REMOVE  •  +10 WOOD' : status === 'place' ? 'CLICK TO BUILD  •  10 WOOD' : 'CANNOT BUILD HERE';
  c.font = 'bold 9px system-ui'; c.textAlign = 'center'; c.textBaseline = 'bottom';
  const labelY = tile.y - 4;
  const labelW = Math.max(112, c.measureText(label).width + 14);
  c.fillStyle = 'rgba(9,20,13,.86)'; roundRect(c, tile.x + tile.w / 2 - labelW / 2, labelY - 18, labelW, 16, 4); c.fill();
  c.fillStyle = color; c.fillText(label, tile.x + tile.w / 2, labelY - 5);
  c.restore();
}

function drawPhysicsProp(c: CanvasRenderingContext2D, prop: PhysicsProp): void {
  c.save();
  c.translate(prop.x, prop.y); c.rotate(prop.angle);
  if (prop.kind === 'barrel') {
    c.fillStyle = 'rgba(0,0,0,.23)'; c.beginPath(); c.ellipse(3, 6, prop.size + 3, prop.size * 0.78, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#677b82'; c.beginPath(); c.arc(0, 0, prop.size, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#35484c'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, prop.size * .84, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#b1c0bf'; c.lineWidth = 2; c.beginPath(); c.moveTo(-prop.size * .65, -prop.size * .36); c.lineTo(prop.size * .65, -prop.size * .36); c.moveTo(-prop.size * .65, prop.size * .36); c.lineTo(prop.size * .65, prop.size * .36); c.stroke();
  } else {
    c.fillStyle = 'rgba(0,0,0,.24)'; c.fillRect(-prop.size + 3, -prop.size + 6, prop.size * 2, prop.size * 2);
    c.fillStyle = '#a87543'; c.fillRect(-prop.size, -prop.size, prop.size * 2, prop.size * 2);
    c.fillStyle = '#c6955b'; c.fillRect(-prop.size + 3, -prop.size + 3, prop.size * 2 - 6, prop.size * 2 - 6);
    c.strokeStyle = '#704b2b'; c.lineWidth = 2; c.strokeRect(-prop.size, -prop.size, prop.size * 2, prop.size * 2);
    c.beginPath(); c.moveTo(-prop.size + 2, -prop.size + 2); c.lineTo(prop.size - 2, prop.size - 2); c.moveTo(prop.size - 2, -prop.size + 2); c.lineTo(-prop.size + 2, prop.size - 2); c.stroke();
  }
  c.restore();
  if (prop.hp < prop.maxHp) {
    const width = prop.size * 2.1;
    c.fillStyle = 'rgba(0,0,0,.60)'; c.fillRect(prop.x - width / 2, prop.y - prop.size - 9, width, 3);
    c.fillStyle = '#a5e18c'; c.fillRect(prop.x - width / 2, prop.y - prop.size - 9, width * Math.max(0, prop.hp / prop.maxHp), 3);
  }
}

function drawCityDevices(c: CanvasRenderingContext2D, devices: CityDevice[]): void {
  for (const device of devices) {
    if (device.kind !== 'lift') continue;
    c.save();
    const pulse = 0.5 + Math.sin((latestGameState?.frame ?? 0) * 0.11 + device.x) * 0.12;
    c.fillStyle = `rgba(67,204,239,${0.14 + pulse * 0.12})`;
    c.beginPath(); c.arc(device.x, device.y, 26, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#67d7f2'; c.lineWidth = 3; c.beginPath(); c.arc(device.x, device.y, 20, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#d5f6ff'; c.lineWidth = 2; c.beginPath(); c.arc(device.x, device.y, 12, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#b7f0ff'; c.beginPath(); c.moveTo(device.x, device.y - 7); c.lineTo(device.x + 6, device.y + 2); c.lineTo(device.x + 2, device.y + 2); c.lineTo(device.x + 2, device.y + 8); c.lineTo(device.x - 2, device.y + 8); c.lineTo(device.x - 2, device.y + 2); c.lineTo(device.x - 6, device.y + 2); c.closePath(); c.fill();
    c.restore();
  }
}

function drawPhysicsShapes(c: CanvasRenderingContext2D, state: GameState): void {
  if (!debugOverlayEnabled) return;
  c.save(); c.setLineDash([5, 4]); c.lineWidth = 1.4;
  c.strokeStyle = 'rgba(87,244,255,.95)';
  for (const player of Object.values(state.players ?? {})) {
    if (player.vehicleId || player.eliminated || player.deadFrames > 0 || player.inPlane || player.parachuting) continue;
    c.beginPath(); c.arc(player.x, player.y, 13, 0, Math.PI * 2); c.stroke();
  }
  for (const npc of state.npcs ?? []) {
    c.beginPath(); c.arc(npc.x, npc.y, npc.kind === 'merchant' ? 10.5 : 9.5, 0, Math.PI * 2); c.stroke();
  }
  for (const vehicle of state.vehicles ?? []) {
    const halfW = vehicle.kind === 'bus' ? 30 : vehicle.kind === 'truck' ? 27 : vehicle.kind === 'boat' ? 26 : 22;
    const halfH = vehicle.kind === 'bus' ? 16 : vehicle.kind === 'truck' ? 14 : vehicle.kind === 'boat' ? 13 : 11;
    c.save(); c.translate(vehicle.x, vehicle.y); c.rotate(vehicle.angle); c.strokeRect(-halfW, -halfH, halfW * 2, halfH * 2); c.restore();
  }
  for (const prop of state.physicsProps ?? []) {
    c.save(); c.translate(prop.x, prop.y); c.rotate(prop.angle); if (prop.kind === 'crate') c.strokeRect(-prop.size, -prop.size, prop.size * 2, prop.size * 2); else { c.beginPath(); c.arc(0, 0, prop.size, 0, Math.PI * 2); c.stroke(); } c.restore();
  }
  for (const obstacle of state.obstacles ?? []) {
    if (obstacle.kind === 'building') for (const wall of buildingWallRects(obstacle)) c.strokeRect(wall.x, wall.y, wall.w, wall.h);
    else if (['tree', 'rock', 'cactus'].includes(obstacle.kind)) { c.beginPath(); c.arc(obstacle.x, obstacle.y, obstacle.r ?? 14, 0, Math.PI * 2); c.stroke(); }
    else if (obstacle.kind !== 'bush') c.strokeRect(obstacle.x, obstacle.y, obstacle.w ?? 60, obstacle.h ?? 60);
  }
  for (const wall of state.walls ?? []) c.strokeRect(wall.x, wall.y, wall.w, wall.h);
  c.setLineDash([]); c.restore();
}

function drawWeatherOverlay(c: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, width: number, height: number): void {
  const event = state.dynamicEvent;
  if (!event || event.phase !== 'active' || !['rain', 'snowfall', 'sandstorm', 'fog', 'lightning_storm'].includes(event.kind)) return;
  const reach = event.radius + Math.hypot(width, height) * 0.65;
  if ((camX - event.x) ** 2 + (camY - event.y) ** 2 > reach * reach) return;
  const frame = state.frame ?? 0;
  c.save();
  if (event.kind === 'fog') {
    c.fillStyle = 'rgba(205,218,204,.13)'; c.fillRect(0, 0, width, height);
    for (let i = 0; i < 6; i += 1) {
      const y = (i * 107 + frame * 0.45) % (height + 120) - 60;
      c.fillStyle = `rgba(220,230,219,${0.018 + (i % 3) * 0.008})`; c.fillRect(0, y, width, 34 + (i % 3) * 15);
    }
  } else if (event.kind === 'rain') {
    c.fillStyle = 'rgba(42,74,111,.06)'; c.fillRect(0, 0, width, height);
    c.strokeStyle = 'rgba(195,220,244,.38)'; c.lineWidth = 1;
    for (let i = 0; i < 104; i += 1) {
      const x = (i * 83 + frame * 5) % (width + 20) - 10;
      const y = (i * 137 + frame * 11) % (height + 20) - 10;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 5, y + 13); c.stroke();
    }
  } else if (event.kind === 'snowfall') {
    c.fillStyle = 'rgba(213,235,246,.05)'; c.fillRect(0, 0, width, height);
    c.fillStyle = 'rgba(244,250,255,.55)';
    for (let i = 0; i < 72; i += 1) {
      const x = (i * 97 + Math.sin((frame + i * 17) * 0.015) * (28 + i % 4 * 7)) % width;
      const y = (i * 151 + frame * (0.7 + (i % 4) * 0.13)) % height;
      c.beginPath(); c.arc(x, y, 1 + (i % 3) * 0.45, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = 'rgba(235,246,255,.18)'; c.lineWidth = 1;
    for (let i = 0; i < 12; i += 1) {
      const x = (i * 113 + frame * (1.4 + i % 3 * 0.35)) % (width + 60) - 30;
      const y = (i * 71 + frame * 0.55) % height;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 14 + i % 4 * 4, y - 2); c.stroke();
    }
  } else if (event.kind === 'lightning_storm') {
    c.fillStyle = 'rgba(20,35,66,.15)'; c.fillRect(0, 0, width, height);
    if (frame % 100 < 3 || frame % 137 < 2) c.fillStyle = 'rgba(218,232,255,.16)', c.fillRect(0, 0, width, height);
    c.strokeStyle = 'rgba(190,216,255,.6)'; c.lineWidth = 1.5;
    for (let i = 0; i < 5; i += 1) {
      const x = (i * 137 + frame * 0.7) % (width + 80) - 40;
      const y = (i * 83 + frame * 0.35) % (height * 0.65);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 6, y + 13); c.lineTo(x + 3, y + 19); c.lineTo(x - 7, y + 33); c.stroke();
    }
  } else {
    // The sandstorm gets a translucent blue environmental tint; dust streaks remain sandy so the event is readable.
    c.fillStyle = 'rgba(43,132,174,.115)'; c.fillRect(0, 0, width, height);
    c.fillStyle = 'rgba(224,204,160,.34)';
    for (let i = 0; i < 44; i += 1) {
      const x = (i * 139 + frame * (2.1 + i % 3)) % width;
      const y = (i * 83 + Math.sin((frame + i * 9) * 0.04) * 12) % height;
      c.fillRect(x, y, 2 + i % 3, 1.5);
    }
  }
  c.restore();
}

function drawWall(c: CanvasRenderingContext2D, wall: Wall): void {
  c.fillStyle = 'rgba(22,45,25,.24)'; c.fillRect(wall.x + 4, wall.y + 5, wall.w, wall.h);
  c.fillStyle = '#98623a'; c.fillRect(wall.x, wall.y, wall.w, wall.h);
  c.fillStyle = '#bd8750';
  c.fillRect(wall.x + 3, wall.y + 5, wall.w - 6, 7);
  c.fillRect(wall.x + 3, wall.y + 20, wall.w - 6, 7);
  c.fillRect(wall.x + 3, wall.y + 35, wall.w - 6, 7);
  c.strokeStyle = '#704b2e'; c.lineWidth = 2; c.strokeRect(wall.x, wall.y, wall.w, wall.h);
  c.strokeStyle = 'rgba(245,204,136,.55)'; c.lineWidth = 1; c.beginPath(); c.moveTo(wall.x + 13, wall.y); c.lineTo(wall.x + 13, wall.y + wall.h); c.moveTo(wall.x + 34, wall.y); c.lineTo(wall.x + 34, wall.y + wall.h); c.stroke();
  const hpRatio = Math.max(0, Math.min(1, (wall.hp ?? WALL_MAX_HP) / WALL_MAX_HP));
  c.fillStyle = 'rgba(9,20,13,.88)'; c.fillRect(wall.x + 1, wall.y + wall.h + 2, wall.w - 2, 6);
  c.fillStyle = hpRatio > 0.55 ? '#65d66d' : hpRatio > 0.25 ? '#f0c34d' : '#ed645a';
  c.fillRect(wall.x + 2, wall.y + wall.h + 3, (wall.w - 4) * hpRatio, 4);
  c.strokeStyle = 'rgba(255,255,255,.72)'; c.lineWidth = 0.75; c.strokeRect(wall.x + 1, wall.y + wall.h + 2, wall.w - 2, 6);
  c.fillStyle = '#f5f3dc'; c.font = 'bold 8px system-ui'; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillText(`${Math.max(0, Math.ceil(wall.hp))} HP`, wall.x + wall.w / 2, wall.y + wall.h + 9);
}

function drawDebris(c: CanvasRenderingContext2D, piece: Debris): void {
  const lifeRatio = Math.max(0, Math.min(1, piece.life / piece.maxLife));
  c.save();
  c.globalAlpha = lifeRatio;
  c.translate(piece.x, piece.y);
  c.rotate(piece.angle);
  c.fillStyle = 'rgba(18,28,22,.24)';
  c.fillRect(-piece.size / 2 + 2, -piece.size / 2 + 2, piece.size, piece.size * .72);
  c.fillStyle = piece.color;
  c.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * .72);
  c.strokeStyle = 'rgba(255,244,214,.35)';
  c.lineWidth = .6;
  c.strokeRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * .72);
  c.restore();
}

function drawBullet(c: CanvasRenderingContext2D, bullet: Bullet): void {
  c.strokeStyle = bullet.critical ? '#ffe077' : bullet.explosionRadius ? '#ffb85c' : '#fff4a1'; c.lineWidth = bullet.critical ? 3.6 : bullet.explosionRadius ? 3 : 2.5; c.beginPath(); c.moveTo(bullet.x - bullet.vx * .7, bullet.y - bullet.vy * .7); c.lineTo(bullet.x, bullet.y); c.stroke();
  c.fillStyle = bullet.critical ? '#ffd76a' : '#fff'; c.beginPath(); c.arc(bullet.x, bullet.y, bullet.explosionRadius ? 3 : 2.3, 0, Math.PI * 2); c.fill();
}

function drawExplosion(c: CanvasRenderingContext2D, explosion: Explosion): void {
  const t = Math.max(0, Math.min(1, explosion.life / explosion.maxLife));
  const r = explosion.radius * (1 - t * 0.48);
  c.save(); c.globalAlpha = Math.min(0.86, t * 1.15);
  const gradient = c.createRadialGradient(explosion.x, explosion.y, 4, explosion.x, explosion.y, r);
  gradient.addColorStop(0, 'rgba(255,251,198,.95)'); gradient.addColorStop(.35, 'rgba(255,176,66,.78)'); gradient.addColorStop(1, 'rgba(237,75,37,0)');
  c.fillStyle = gradient; c.beginPath(); c.arc(explosion.x, explosion.y, r, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(255,225,128,.9)'; c.lineWidth = 4 * t; c.beginPath(); c.arc(explosion.x, explosion.y, r * .78, 0, Math.PI * 2); c.stroke(); c.restore();
}

function drawPlayer(c: CanvasRenderingContext2D, player: Player, localId: string): void {
  if (player.eliminated) return;
  if (player.deadFrames > 0) {
    c.save(); c.translate(player.x, player.y);
    c.strokeStyle = 'rgba(255,255,255,.72)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-8, -8); c.lineTo(8, 8); c.moveTo(8, -8); c.lineTo(-8, 8); c.stroke();
    c.restore();
    return;
  }
  // Visual-only scale: player/bot collision radii and simulation positions do not change.
  c.save(); c.translate(player.x, player.y); c.scale(1.25, 1.25); c.translate(-player.x, -player.y);
  c.fillStyle = 'rgba(26,51,30,.28)'; c.beginPath(); c.ellipse(player.x + 1, player.y + 7, 14, 8, 0, 0, Math.PI * 2); c.fill();
  if (player.parachuting) {
    c.save(); c.translate(player.x, player.y - 27);
    c.strokeStyle = '#f4f3ed'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(-11, 1); c.lineTo(-4, 15); c.moveTo(11, 1); c.lineTo(4, 15); c.stroke();
    c.fillStyle = '#f3ca48'; c.beginPath(); c.moveTo(-14, 2); c.quadraticCurveTo(-13, -15, 0, -15); c.quadraticCurveTo(13, -15, 14, 2); c.quadraticCurveTo(0, 10, -14, 2); c.fill();
    c.strokeStyle = '#fff3b6'; c.lineWidth = 2; c.stroke();
    c.restore();
  }
  c.save(); c.translate(player.x, player.y); c.rotate(player.aim);
  // Show the held-item graphic only when the selected slot actually contains an item.
  // This applies equally to human players and bots because both use the same Player state.
  const selectedWeapon = player.weapons?.[Math.max(0, Math.min(2, player.activeSlot ?? 0))] ?? null;
  if (selectedWeapon) {
    c.fillStyle = '#343c40'; roundRect(c, 2, -3, 23, 6, 2); c.fill();
    c.fillStyle = '#a8b0ad'; c.fillRect(17, -2, 11, 3);
  }
  c.fillStyle = colorForPlayer(player); roundRect(c, -10, -8, 17, 16, 5); c.fill();
  c.strokeStyle = player.id === localId ? '#fff5b8' : 'rgba(29,41,33,.8)'; c.lineWidth = player.id === localId ? 3 : 2; c.stroke();
  c.fillStyle = '#ecc59b'; c.beginPath(); c.arc(7, 0, 4.6, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#343b35'; c.fillRect(-7, -7, 5, 5); c.fillRect(-7, 2, 5, 5);
  c.fillStyle = '#e9c6a0'; c.fillRect(1, -6, 8, 3); c.fillRect(1, 3, 8, 3);
  c.restore();
  c.textAlign = 'center'; c.textBaseline = 'bottom'; c.font = player.id === localId ? 'bold 12px system-ui' : '11px system-ui';
  // Career titles come from the modd.io cloud-saved career profile.
  if (player.id === localId && careerProfile.unlockedTitles.length > 0) {
    const title = careerProfile.unlockedTitles[careerProfile.unlockedTitles.length - 1].toUpperCase();
    const badgeWidth = Math.max(48, Math.min(116, title.length * 5.2 + 16));
    c.fillStyle = 'rgba(18,31,20,.88)'; roundRect(c, player.x - badgeWidth / 2, player.y - 43, badgeWidth, 11, 4); c.fill();
    c.strokeStyle = 'rgba(245,212,94,.85)'; c.lineWidth = 0.8; c.stroke();
    c.fillStyle = '#f5d45e'; c.font = 'bold 7px system-ui'; c.fillText(title, player.x, player.y - 34);
    c.font = 'bold 12px system-ui';
  }
  c.fillStyle = 'rgba(20,37,25,.72)'; c.fillText(player.name || 'Player', player.x + 1, player.y - 20 + 1);
  c.fillStyle = player.id === localId ? '#fff5bd' : '#f3f6ec'; c.fillText(player.name || 'Player', player.x, player.y - 20);
  c.fillStyle = 'rgba(20,30,22,.75)'; c.fillRect(player.x - 15, player.y - 17, 30, 3);
  c.fillStyle = '#74e26c'; c.fillRect(player.x - 15, player.y - 17, 30 * Math.max(0, player.health) / 100, 3);
  c.restore();
}

function drawPlane(c: CanvasRenderingContext2D, plane: GameState['plane']): void {
  if (!plane?.active) return;
  c.save(); c.translate(plane.x, plane.y); c.rotate(plane.angle);
  c.fillStyle = 'rgba(18, 32, 31, .24)'; c.beginPath(); c.ellipse(2, 7, 47, 23, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#e1e8e7'; c.beginPath(); c.moveTo(-43, -7); c.lineTo(-24, -12); c.lineTo(19, -8); c.lineTo(39, 0); c.lineTo(19, 8); c.lineTo(-24, 12); c.lineTo(-43, 7); c.closePath(); c.fill();
  c.fillStyle = '#6a8991'; c.beginPath(); c.moveTo(-8, -4); c.lineTo(-22, -31); c.lineTo(-10, -32); c.lineTo(12, -5); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-8, 4); c.lineTo(-22, 31); c.lineTo(-10, 32); c.lineTo(12, 5); c.closePath(); c.fill();
  c.fillStyle = '#f3ca48'; c.beginPath(); c.moveTo(28, -5); c.lineTo(47, 0); c.lineTo(28, 5); c.closePath(); c.fill();
  c.fillStyle = '#243d43'; c.fillRect(-27, -3, 13, 6);
  c.restore();
}

function drawWorldPings(c: CanvasRenderingContext2D, state: GameState, localId: string): void {
  for (const ping of state.pings ?? []) {
    if (ping.ownerId !== localId || ping.expiresFrame <= state.frame) continue;
    const life = Math.max(0, Math.min(1, (ping.expiresFrame - state.frame) / 220));
    const pulse = (Math.sin((state.frame - ping.createdFrame) * .18) + 1) * 0.5;
    c.save(); c.globalAlpha = Math.min(1, life + .12);
    c.strokeStyle = '#ffe16a'; c.lineWidth = 2.5; c.beginPath(); c.arc(ping.x, ping.y, 12 + pulse * 10, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(10,22,14,.9)'; roundRect(c, ping.x - 34, ping.y - 38, 68, 17, 5); c.fill();
    c.fillStyle = '#ffed9a'; c.font = '900 9px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('YOUR PING', ping.x, ping.y - 29);
    c.restore();
  }
}

function drawStorm(c: CanvasRenderingContext2D, storm: GameState['storm']): void {
  // PixiCanvasContext does not implement Canvas's even-odd fill rule, so drawing a
  // rectangle with a circular hole silently stopped rendering the blue outside zone.
  // Build the outside ring as radial quads clipped exactly to the world rectangle.
  const cx = Math.max(0, Math.min(WORLD_W, storm.x));
  const cy = Math.max(0, Math.min(WORLD_H, storm.y));
  const radius = Math.max(0, storm.radius);
  const rayToWorldEdge = (angle: number): number => {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const tx = Math.abs(dx) < 1e-8 ? Number.POSITIVE_INFINITY : (dx > 0 ? (WORLD_W - cx) / dx : (0 - cx) / dx);
    const ty = Math.abs(dy) < 1e-8 ? Number.POSITIVE_INFINITY : (dy > 0 ? (WORLD_H - cy) / dy : (0 - cy) / dy);
    return Math.max(0, Math.min(tx, ty));
  };
  const crossingAngle = (from: number, to: number, fromIsOutside: boolean): number => {
    let low = from; let high = to;
    for (let step = 0; step < 18; step += 1) {
      const middle = (low + high) / 2;
      const outside = rayToWorldEdge(middle) > radius;
      if (outside === fromIsOutside) low = middle; else high = middle;
    }
    return (low + high) / 2;
  };
  const farthestCorner = Math.max(
    Math.hypot(cx, cy), Math.hypot(WORLD_W - cx, cy),
    Math.hypot(cx, WORLD_H - cy), Math.hypot(WORLD_W - cx, WORLD_H - cy),
  );
  if (radius < farthestCorner) {
    const segments = 360;
    const step = (Math.PI * 2) / segments;
    c.save();
    c.fillStyle = 'rgba(60, 106, 255, .25)';
    c.beginPath();
    for (let index = 0; index < segments; index += 1) {
      const originalA = index * step;
      const originalB = (index + 1) * step;
      const distanceA = rayToWorldEdge(originalA);
      const distanceB = rayToWorldEdge(originalB);
      const outsideA = distanceA > radius;
      const outsideB = distanceB > radius;
      if (!outsideA && !outsideB) continue;
      let angleA = originalA;
      let angleB = originalB;
      if (outsideA !== outsideB) {
        const crossing = crossingAngle(originalA, originalB, outsideA);
        if (outsideA) angleB = crossing; else angleA = crossing;
      }
      const edgeA = rayToWorldEdge(angleA);
      const edgeB = rayToWorldEdge(angleB);
      if (edgeA <= radius + 0.01 && edgeB <= radius + 0.01) continue;
      const ax = cx + Math.cos(angleA) * radius;
      const ay = cy + Math.sin(angleA) * radius;
      const bx = cx + Math.cos(angleB) * radius;
      const by = cy + Math.sin(angleB) * radius;
      const ox1 = cx + Math.cos(angleA) * edgeA;
      const oy1 = cy + Math.sin(angleA) * edgeA;
      const ox2 = cx + Math.cos(angleB) * edgeB;
      const oy2 = cy + Math.sin(angleB) * edgeB;
      c.moveTo(ax, ay); c.lineTo(ox1, oy1); c.lineTo(ox2, oy2); c.lineTo(bx, by); c.closePath();
    }
    c.fill();
    c.restore();
  }
  c.save();
  c.strokeStyle = 'rgba(60, 106, 255, .18)'; c.lineWidth = 18;
  c.beginPath(); c.arc(storm.x, storm.y, storm.radius + 3, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = 'rgba(107, 192, 255, .95)'; c.lineWidth = 5;
  c.beginPath(); c.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.32)'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(storm.x, storm.y, Math.max(0, storm.radius - 5), 0, Math.PI * 2); c.stroke();
  c.restore();
}

function drawPOIMarkers(c: CanvasRenderingContext2D, state: GameState, view: WorldViewport, camX: number, camY: number): void {
  for (const poi of state.pois ?? []) {
    if (!isWorldPointVisible(view, poi.x, poi.y, poi.radius)) continue;
    const color = poiColors[poi.kind] ?? '#f3d15a';
    const near = Math.hypot(poi.x - camX, poi.y - camY) < 900;
    c.save(); c.globalAlpha = 0.8;
    c.strokeStyle = color; c.lineWidth = 2; c.beginPath(); c.arc(poi.x, poi.y, 15, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(10,25,17,.72)'; roundRect(c, poi.x - 7, poi.y - 7, 14, 14, 4); c.fill();
    c.fillStyle = color; c.font = '900 10px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const glyph = poi.kind === 'harbor' ? '⚓' : poi.kind === 'airfield' ? '✈' : poi.kind === 'quarry' ? '◆' : poi.kind === 'research_site' ? '+' : poi.kind === 'snow_town' ? '❄' : poi.kind === 'desert_outpost' ? 'D' : poi.kind === 'forest_village' ? 'F' : 'M';
    c.fillText(glyph, poi.x, poi.y + .5);
    if (near) {
      c.font = '800 10px system-ui';
      const labelW = Math.min(190, Math.max(72, poi.name.length * 6.2 + 16));
      c.fillStyle = 'rgba(8,20,13,.8)'; roundRect(c, poi.x - labelW / 2, poi.y - 34, labelW, 17, 5); c.fill();
      c.fillStyle = '#f3f7e9'; c.fillText(poi.name.toUpperCase(), poi.x, poi.y - 25, labelW - 8);
    }
    c.restore();
  }
}

function drawVehicle(c: CanvasRenderingContext2D, vehicle: Vehicle, frame = 0): void {
  const color = vehicle.kind === 'boat' ? '#5a9eac' : vehicle.kind === 'bus' ? '#d4b55b' : vehicle.kind === 'truck' ? '#658a6d' : '#8a9da2';
  const length = vehicle.kind === 'bus' ? 66 : vehicle.kind === 'truck' ? 56 : vehicle.kind === 'boat' ? 56 : 44;
  const width = vehicle.kind === 'bus' ? 30 : vehicle.kind === 'truck' ? 27 : vehicle.kind === 'boat' ? 25 : 23;
  c.save(); c.translate(vehicle.x, vehicle.y); c.rotate(vehicle.angle);
  c.fillStyle = 'rgba(0,0,0,.25)'; roundRect(c, -length/2 + 3, -width/2 + 5, length, width, 6); c.fill();
  if (vehicle.kind === 'boat') {
    c.fillStyle = '#274e5b'; c.beginPath(); c.moveTo(-length/2, -width/2); c.lineTo(length/2 - 7, -width/2); c.lineTo(length/2, 0); c.lineTo(length/2 - 7, width/2); c.lineTo(-length/2, width/2); c.closePath(); c.fill();
    c.fillStyle = color; c.fillRect(-length/2 + 4, -width/2 + 4, length - 15, width - 8);
    c.fillStyle = '#deeff0'; c.fillRect(-3, -width/2 + 3, 13, width - 6);
  } else {
    c.fillStyle = '#18231d';
    for (const wx of [-length/2 + 9, length/2 - 11]) { c.fillRect(wx, -width/2 - 2, 7, 5); c.fillRect(wx, width/2 - 3, 7, 5); }
    c.fillStyle = color; roundRect(c, -length/2, -width/2, length, width, 5); c.fill();
    c.fillStyle = '#9dc3c7'; roundRect(c, -length/2 + length * .48, -width/2 + 4, length * .25, width - 8, 3); c.fill();
    c.fillStyle = '#e4d9a6'; c.fillRect(length/2 - 5, -width/2 + 4, 3, 5); c.fillRect(length/2 - 5, width/2 - 9, 3, 5);
  }
  if (vehicle.driverId) { c.fillStyle = '#f4d57b'; c.beginPath(); c.arc(-length * .13, 0, 5, 0, Math.PI*2); c.fill(); }
  if (vehicle.passengers.length) { c.fillStyle = '#bce8a6'; c.beginPath(); c.arc(-length * .28, 0, 4, 0, Math.PI*2); c.fill(); }
  c.strokeStyle = 'rgba(10,20,14,.85)'; c.lineWidth = 2; roundRect(c, -length/2, -width/2, length, width, 5); c.stroke();
  c.restore();
  if (vehicle.hp < vehicle.maxHp * .48) {
    const smoke = 1 - Math.max(0, vehicle.hp) / Math.max(1, vehicle.maxHp);
    c.save(); c.globalAlpha = Math.min(.7, .24 + smoke * .5);
    for (let puff = 0; puff < 3; puff += 1) {
      const wobble = Math.sin(frame * .075 + puff * 2.1) * 5;
      const rise = (frame * .17 + puff * 13) % 22;
      c.fillStyle = vehicle.hp < vehicle.maxHp * .2 ? '#b8a59b' : '#b8c2b5';
      c.beginPath(); c.arc(vehicle.x - 4 + wobble + puff * 3, vehicle.y - 13 - rise, 3 + rise * .13, 0, Math.PI * 2); c.fill();
    }
    if (vehicle.hp < vehicle.maxHp * .2) { c.fillStyle = '#ff9e4d'; c.beginPath(); c.moveTo(vehicle.x + 5, vehicle.y - 3); c.lineTo(vehicle.x + 10, vehicle.y - 14 - (frame % 4)); c.lineTo(vehicle.x + 13, vehicle.y - 4); c.closePath(); c.fill(); }
    c.restore();
  }
  if (vehicle.hp < vehicle.maxHp * .8) {
    const bw = length; const bx = vehicle.x - bw/2; const by = vehicle.y + width/2 + 8;
    c.fillStyle = 'rgba(10,20,14,.8)'; c.fillRect(bx, by, bw, 4);
    c.fillStyle = vehicle.hp < vehicle.maxHp * .3 ? '#ff756a' : '#a8d76f'; c.fillRect(bx + 1, by + 1, (bw - 2) * Math.max(0, vehicle.hp / vehicle.maxHp), 2);
  }
}

function drawNPC(c: CanvasRenderingContext2D, npc: NPC, frame: number): void {
  const color = npc.kind === 'guard' ? '#d5a65f' : npc.kind === 'merchant' ? '#69c6aa' : '#93bbd9';
  const bob = Math.sin(frame * .08 + npc.x) * .9;
  c.save(); c.translate(npc.x, npc.y + bob); c.rotate(npc.angle);
  c.fillStyle = 'rgba(0,0,0,.23)'; c.beginPath(); c.ellipse(1, 8, 12, 6, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = color; roundRect(c, -7, -5, 15, 17, 5); c.fill();
  c.fillStyle = '#f0c4a0'; c.beginPath(); c.arc(2, -6, 6, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#33443b'; c.fillRect(-3, -13, 10, 4);
  c.strokeStyle = 'rgba(15,25,18,.8)'; c.lineWidth = 1.5; roundRect(c, -7, -5, 15, 17, 5); c.stroke();
  c.restore();
  c.fillStyle = 'rgba(5,15,10,.75)'; c.fillRect(npc.x - 17, npc.y - 22, 34, 3);
  c.fillStyle = npc.kind === 'guard' ? '#e6b66b' : npc.kind === 'merchant' ? '#68d5ae' : '#a9cfe8'; c.fillRect(npc.x - 16, npc.y - 21, 32 * Math.max(0, npc.health / Math.max(1, npc.maxHealth)), 1.5);
  c.fillStyle = '#f5f4e9'; c.font = 'bold 8px system-ui'; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillText(npc.name, npc.x, npc.y - 24);
  if (npc.kind === 'merchant') { c.fillStyle = '#f7db79'; c.font = '900 9px system-ui'; c.fillText('10¢', npc.x, npc.y + 23); }
}

function drawFallenTree(c: CanvasRenderingContext2D, tree: FallenTree): void {
  const fade = Math.min(1, tree.life / 24);
  c.save(); c.globalAlpha = fade; c.translate(tree.x, tree.y); c.rotate(tree.angle);
  c.strokeStyle = 'rgba(22,53,29,.35)'; c.lineWidth = tree.radius * 1.55; c.lineCap = 'round'; c.beginPath(); c.moveTo(-tree.length * .52 + 3, 7); c.lineTo(tree.length * .52 + 3, 7); c.stroke();
  c.strokeStyle = '#795337'; c.lineWidth = tree.radius; c.beginPath(); c.moveTo(-tree.length * .52, 0); c.lineTo(tree.length * .52, 0); c.stroke();
  c.strokeStyle = '#4b7542'; c.lineWidth = Math.max(3, tree.radius * .42);
  for (const t of [-.32, -.05, .22, .4]) { c.beginPath(); c.moveTo(tree.length * t, 0); c.lineTo(tree.length * t - tree.length * .11, tree.radius * (t % .2 === 0 ? -1 : 1)); c.stroke(); }
  c.fillStyle = '#bd9563'; c.beginPath(); c.arc(tree.length * .52, 0, tree.radius * .62, 0, Math.PI * 2); c.fill();
  c.restore();
}

function drawEnvironmentalDamage(c: CanvasRenderingContext2D, obstacle: Obstacle): void {
  if (obstacle.hp === undefined || obstacle.maxHp === undefined || obstacle.maxHp <= 0) return;
  const ratio = obstacle.hp / obstacle.maxHp;
  if (ratio > 0.68) return;
  const w = obstacle.w ?? ((obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') ? (obstacle.r ?? 14) * 2 : 60);
  const h = obstacle.h ?? ((obstacle.kind === 'tree' || obstacle.kind === 'rock' || obstacle.kind === 'cactus') ? (obstacle.r ?? 14) * 2 : 60);
  const cx = obstacle.x + w / 2; const cy = obstacle.y + h / 2;
  c.save(); c.strokeStyle = ratio < .34 ? 'rgba(45,27,21,.72)' : 'rgba(45,27,21,.48)'; c.lineWidth = ratio < .34 ? 2.2 : 1.4;
  c.beginPath(); c.moveTo(cx - w * .18, cy - h * .2); c.lineTo(cx - w * .06, cy - h * .04); c.lineTo(cx - w * .16, cy + h * .08); c.lineTo(cx - w * .02, cy + h * .24);
  if (ratio < .34) { c.moveTo(cx + w * .16, cy - h * .22); c.lineTo(cx + w * .04, cy - h * .05); c.lineTo(cx + w * .18, cy + h * .08); c.lineTo(cx + w * .08, cy + h * .22); }
  c.stroke(); c.restore();
}

function drawDynamicEvent(c: CanvasRenderingContext2D, state: GameState): void {
  const event = state.dynamicEvent;
  if (!event) return;
  const time = state.frame ?? 0;
  const pulse = (Math.sin(time * 0.12) + 1) / 2;
  if (event.kind === 'supply_drop' || event.kind === 'elite_cache') {
    const elite = event.kind === 'elite_cache';
    const ringColor = elite ? 'rgba(196,140,255,.72)' : 'rgba(255,224,102,.55)';
    if (event.phase === 'incoming') {
      const span = Math.max(1, event.landFrame - event.startFrame);
      const progress = Math.max(0, Math.min(1, (state.roundFrame - event.startFrame) / span));
      const px = event.x - (1 - progress) * 520;
      const py = event.y - (1 - progress) * 300;
      c.save();
      c.strokeStyle = ringColor; c.setLineDash([8, 7]); c.lineWidth = 3;
      c.beginPath(); c.moveTo(px, py); c.lineTo(event.x, event.y); c.stroke(); c.setLineDash([]);
      c.fillStyle = elite ? 'rgba(180,115,255,.15)' : 'rgba(255,220,112,.13)'; c.beginPath(); c.arc(event.x, event.y, 54 + pulse * 12, 0, Math.PI * 2); c.fill();
      c.strokeStyle = elite ? 'rgba(213,175,255,.9)' : 'rgba(255,225,113,.8)'; c.lineWidth = 2; c.beginPath(); c.arc(event.x, event.y, 39 + pulse * 5, 0, Math.PI * 2); c.stroke();
      // Simple parachute + crate, animated along a path that ends at the marked landing location.
      c.strokeStyle = '#f5f4dd'; c.lineWidth = 2; c.beginPath(); c.moveTo(px - 14, py + 2); c.lineTo(px - 8, py + 23); c.moveTo(px + 14, py + 2); c.lineTo(px + 8, py + 23); c.stroke();
      c.fillStyle = '#eaf7ff'; c.beginPath(); c.moveTo(px - 20, py + 2); c.quadraticCurveTo(px, py - 31, px + 20, py + 2); c.quadraticCurveTo(px, py - 8, px - 20, py + 2); c.fill();
      c.strokeStyle = '#8cb8d1'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = elite ? '#7b3db0' : '#bd5728'; c.fillRect(px - 10, py + 22, 20, 15); c.fillStyle = elite ? '#e9c7ff' : '#ffd35a'; c.fillRect(px - 2, py + 22, 4, 15); c.strokeStyle = elite ? '#f0d9ff' : '#ffe18a'; c.strokeRect(px - 10, py + 22, 20, 15);
      c.restore();
      return;
    }
    c.save(); c.strokeStyle = elite ? `rgba(202,150,255,${0.55 + pulse * 0.4})` : `rgba(255,214,70,${0.55 + pulse * 0.4})`; c.lineWidth = 3;
    c.beginPath(); c.arc(event.x, event.y, 64 + pulse * 14, 0, Math.PI * 2); c.stroke(); c.restore();
    return;
  }
  if (event.kind === 'loot_convoy') {
    const progress = Math.max(0, Math.min(1, (state.roundFrame - event.startFrame) / Math.max(1, event.endFrame - event.startFrame)));
    const cx = event.x + ((event.endX ?? event.x) - event.x) * progress;
    const cy = event.y + ((event.endY ?? event.y) - event.y) * progress;
    c.save();
    c.strokeStyle = 'rgba(255,214,103,.35)'; c.lineWidth = 15; c.setLineDash([22, 18]);
    c.beginPath(); c.moveTo(event.x, event.y); c.lineTo(event.endX ?? event.x, event.endY ?? event.y); c.stroke(); c.setLineDash([]);
    c.fillStyle = `rgba(255,216,92,${0.08 + pulse * 0.08})`; c.beginPath(); c.arc(cx, cy, 86 + pulse * 8, 0, Math.PI * 2); c.fill();
    c.strokeStyle = `rgba(255,219,99,${0.6 + pulse * 0.3})`; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 60 + pulse * 5, 0, Math.PI * 2); c.stroke();
    // Stylized supply truck with three tiny escort silhouettes. The gameplay loot drops are server-authoritative.
    c.fillStyle = '#273e37'; c.fillRect(cx - 31, cy - 15, 62, 30);
    c.fillStyle = '#537d5d'; c.fillRect(cx - 20, cy - 10, 28, 20);
    c.fillStyle = '#94a9a0'; c.fillRect(cx + 9, cy - 11, 17, 22);
    c.fillStyle = '#f5d66e'; c.fillRect(cx - 18, cy - 8, 24, 5); c.fillRect(cx - 18, cy + 3, 24, 5);
    for (const wheelX of [cx - 21, cx + 18]) {
      c.fillStyle = '#111c19'; c.beginPath(); c.arc(wheelX, cy + 15, 5, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(wheelX, cy - 15, 5, 0, Math.PI * 2); c.fill();
    }
    for (const escort of [{ x: -43, y: -23 }, { x: -44, y: 23 }, { x: 42, y: 0 }]) {
      c.fillStyle = '#c7dac7'; c.beginPath(); c.arc(cx + escort.x, cy + escort.y, 4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#c7dac7'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + escort.x, cy + escort.y + 4); c.lineTo(cx + escort.x, cy + escort.y + 12); c.stroke();
    }
    c.restore(); return;
  }
  if (event.kind === 'loot_surge') {
    c.save(); c.fillStyle = `rgba(102,235,158,${0.07 + pulse * 0.05})`;
    c.beginPath(); c.arc(event.x, event.y, event.radius, 0, Math.PI * 2); c.fill();
    c.strokeStyle = `rgba(125,255,183,${0.55 + pulse * 0.35})`; c.lineWidth = 4;
    c.beginPath(); c.arc(event.x, event.y, event.radius - 3 + pulse * 7, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(213,255,219,.55)'; c.lineWidth = 1.5; c.beginPath(); c.arc(event.x, event.y, event.radius * 0.78, 0, Math.PI * 2); c.stroke();
    c.restore(); return;
  }
  if (event.kind === 'rain' || event.kind === 'fog' || event.kind === 'lightning_storm') {
    c.save();
    const fog = event.kind === 'fog';
    const lightning = event.kind === 'lightning_storm';
    c.fillStyle = fog ? `rgba(190,205,205,${0.11 + pulse * 0.05})` : lightning ? `rgba(89,122,196,${0.12 + pulse * 0.04})` : `rgba(85,147,190,${0.07 + pulse * 0.025})`;
    c.beginPath(); c.arc(event.x, event.y, event.radius, 0, Math.PI * 2); c.fill();
    c.strokeStyle = fog ? `rgba(207,222,218,${0.35 + pulse * .2})` : lightning ? `rgba(194,213,255,${0.52 + pulse * .2})` : `rgba(133,202,239,${0.45 + pulse * .18})`;
    c.lineWidth = 3; c.setLineDash([12, 10]); c.beginPath(); c.arc(event.x, event.y, event.radius - 4, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    for (let i = 0; i < (fog ? 24 : lightning ? 12 : 70); i += 1) {
      const seed = i * 2.399963229728653;
      const radial = (0.14 + ((i * 37) % 83) / 100) * event.radius;
      const drift = time * (fog ? 0.22 : 1.9);
      const px = event.x + Math.cos(seed + drift * .004) * radial;
      const py = event.y + Math.sin(seed * 1.7 + drift * .009) * radial;
      if (fog) { c.fillStyle = 'rgba(232,241,237,.13)'; c.beginPath(); c.ellipse(px, py, 26 + (i % 5) * 8, 8 + (i % 4) * 2, seed, 0, Math.PI * 2); c.fill(); }
      else if (lightning) { c.strokeStyle = 'rgba(215,228,255,.65)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, py); c.lineTo(px - 4, py + 10); c.lineTo(px + 2, py + 16); c.stroke(); }
      else { c.strokeStyle = 'rgba(197,231,249,.55)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(px, py); c.lineTo(px - 5, py + 15); c.stroke(); }
    }
    c.restore(); return;
  }
  c.save();
  const snow = event.kind === 'snowfall';
  const sandstorm = event.kind === 'sandstorm';
  c.fillStyle = snow ? 'rgba(216,240,255,.12)' : sandstorm ? 'rgba(43,132,174,.15)' : 'rgba(209,166,90,.15)';
  c.beginPath(); c.arc(event.x, event.y, event.radius, 0, Math.PI * 2); c.fill();
  c.strokeStyle = snow ? `rgba(220,244,255,${0.45 + pulse * 0.25})` : sandstorm ? `rgba(112,207,234,${0.48 + pulse * 0.22})` : `rgba(237,191,106,${0.45 + pulse * 0.25})`;
  c.lineWidth = 3; c.setLineDash([10, 9]); c.beginPath(); c.arc(event.x, event.y, event.radius - 5, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
  for (let i = 0; i < 46; i += 1) {
    const seed = i * 2.399963229728653;
    const radial = (0.2 + ((i * 37) % 79) / 100) * event.radius;
    const drift = time * (snow ? 0.9 : 1.8);
    const px = event.x + Math.cos(seed + drift * 0.009) * radial;
    const py = event.y + Math.sin(seed * 1.7 + drift * 0.012) * radial;
    c.strokeStyle = snow ? 'rgba(236,249,255,.65)' : sandstorm ? 'rgba(244,208,141,.62)' : 'rgba(244,208,141,.52)'; c.lineWidth = snow ? 2.2 : 1.5;
    c.beginPath(); c.moveTo(px, py); c.lineTo(px + (snow ? 2 : -8), py + (snow ? 2 : 3)); c.stroke();
  }
  c.restore();
}

function drawDynamicEventHud(c: CanvasRenderingContext2D, state: GameState, width: number): void {
  const event = state.dynamicEvent;
  if (!event || state.phase !== 'playing') return;
  let label = '';
  if (event.kind === 'elite_cache') {
    if (event.phase === 'incoming') label = `ELITE CACHE IN ${Math.max(0, Math.ceil((event.landFrame - state.roundFrame) / 20))}s • RARE GEAR`;
    else if (event.chestId && !state.chests.some((chest) => chest.id === event.chestId)) label = 'ELITE CACHE CLAIMED';
    else label = 'ELITE CACHE LANDED • CONTEST THE PURPLE CHEST';
  } else if (event.kind === 'supply_drop') {
    if (event.phase === 'incoming') label = `SUPPLY DROP IN ${Math.max(0, Math.ceil((event.landFrame - state.roundFrame) / 20))}s`;
    else if (event.chestId && !state.chests.some((chest) => chest.id === event.chestId)) label = 'SUPPLY DROP CLAIMED';
    else label = 'SUPPLY DROP LANDED • OPEN THE GOLDEN CHEST';
  } else if (event.kind === 'loot_surge') label = `LOOT SURGE • ${Math.max(0, Math.ceil((event.endFrame - state.roundFrame) / 20))}s`;
  else if (event.kind === 'loot_convoy') label = `LOOT CONVOY • SUPPLIES ON ROUTE • ${Math.max(0, Math.ceil((event.endFrame - state.roundFrame) / 20))}s`;
  else if (event.kind === 'sandstorm') label = `SANDSTORM • ${Math.max(0, Math.ceil((event.endFrame - state.roundFrame) / 20))}s`;
  else if (event.kind === 'snowfall') label = `SNOWFALL • ${Math.max(0, Math.ceil((event.endFrame - state.roundFrame) / 20))}s`;
  else if (event.kind === 'rain') label = `RAIN FRONT • ${Math.max(0, Math.ceil((event.endFrame - state.roundFrame) / 20))}s`;
  else if (event.kind === 'lightning_storm') label = `LIGHTNING STORM • ${Math.max(0, Math.ceil((event.endFrame - state.roundFrame) / 20))}s`;
  else label = `FOG BANK • ${Math.max(0, Math.ceil((event.endFrame - state.roundFrame) / 20))}s`;
  const cardW = Math.min(340, width - 24); const x = (width - cardW) / 2; const y = 42;
  c.save(); c.fillStyle = 'rgba(14,28,21,.90)'; roundRect(c, x, y, cardW, 26, 7); c.fill();
  c.strokeStyle = event.kind === 'elite_cache' ? 'rgba(209,164,255,.9)' : event.kind === 'loot_surge' ? 'rgba(122,255,177,.8)' : event.kind === 'snowfall' ? 'rgba(199,234,255,.8)' : event.kind === 'sandstorm' ? 'rgba(232,194,124,.8)' : 'rgba(255,218,97,.8)';
  c.lineWidth = 1.5; roundRect(c, x, y, cardW, 26, 7); c.stroke();
  c.fillStyle = '#f5f5e8'; c.font = '800 10px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, width / 2, y + 13, cardW - 16);
  c.restore();
}

type FloatingDamageText = { id: number; x: number; y: number; text: string; color: string; createdAt: number; duration: number };
type KillFeedEntry = { id: number; text: string; color: string; createdAt: number };
type CombatPlayerSnapshot = { total: number; shield: number; eliminated: boolean };
const floatingDamageTexts: FloatingDamageText[] = [];
const killFeedEntries: KillFeedEntry[] = [];
const combatPlayerSnapshots = new Map<string, CombatPlayerSnapshot>();
let combatFeedbackRoundKey = '';
let combatFeedbackSequence = 0;
let damageDirectionIndicator: { angle: number; until: number; critical: boolean } | null = null;

function updateCombatFeedback(state: GameState, localId: string): void {
  const roundKey = `${state.round}`;
  if (roundKey !== combatFeedbackRoundKey) {
    combatFeedbackRoundKey = roundKey;
    combatPlayerSnapshots.clear(); floatingDamageTexts.length = 0; killFeedEntries.length = 0; damageDirectionIndicator = null;
  }
  const now = performance.now();
  const currentIds = new Set<string>();
  for (const [id, player] of Object.entries(state.players ?? {})) {
    currentIds.add(id);
    const total = Math.max(0, player.health ?? 0) + Math.max(0, player.shield ?? 0);
    const previous = combatPlayerSnapshots.get(id);
    if (previous) {
      const amount = Math.round(previous.total - total);
      if (amount >= 2 && !player.eliminated) {
        const critical = !!player.lastDamageCritical;
        floatingDamageTexts.push({ id: ++combatFeedbackSequence, x: player.x, y: player.y - 18, text: critical ? `CRIT -${amount}` : `-${amount}`, color: critical ? '#ffd86b' : (player.shield < previous.shield ? '#79d8ff' : '#ff9a91'), createdAt: now, duration: critical ? 1250 : 950 });
        if (id === localId && typeof player.lastDamageX === 'number' && typeof player.lastDamageY === 'number') {
          damageDirectionIndicator = { angle: Math.atan2(player.lastDamageY - player.y, player.lastDamageX - player.x), until: now + 900, critical };
        }
      }
      if (!previous.eliminated && !!player.eliminated) {
        const killer = player.lastAttackerId ? state.players[player.lastAttackerId] : undefined;
        let text: string;
        let color = '#f0d889';
        if (id === localId && killer) { text = `YOU WERE ELIMINATED BY ${killer.name}`; color = '#ff9b92'; }
        else if (killer?.id === localId) { text = `YOU ELIMINATED ${player.name}`; color = '#9ef0a7'; }
        else text = `${killer?.name ?? 'THE STORM'} ELIMINATED ${player.name}`;
        killFeedEntries.unshift({ id: ++combatFeedbackSequence, text, color, createdAt: now });
      }
    }
    combatPlayerSnapshots.set(id, { total, shield: player.shield ?? 0, eliminated: !!player.eliminated });
  }
  for (const id of Array.from(combatPlayerSnapshots.keys())) if (!currentIds.has(id)) combatPlayerSnapshots.delete(id);
  while (floatingDamageTexts.length > 36) floatingDamageTexts.shift();
  while (killFeedEntries.length > 5) killFeedEntries.pop();
  for (let i = floatingDamageTexts.length - 1; i >= 0; i -= 1) if (now - floatingDamageTexts[i].createdAt > floatingDamageTexts[i].duration) floatingDamageTexts.splice(i, 1);
  for (let i = killFeedEntries.length - 1; i >= 0; i -= 1) if (now - killFeedEntries[i].createdAt > 8500) killFeedEntries.splice(i, 1);
}

function drawCombatFloatingTexts(c: CanvasRenderingContext2D, now: number): void {
  for (const label of floatingDamageTexts) {
    const age = now - label.createdAt;
    const progress = Math.max(0, Math.min(1, age / label.duration));
    c.save(); c.globalAlpha = 1 - progress; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = label.text.startsWith('CRIT') ? '1000 15px system-ui' : '900 13px system-ui';
    const textY = label.y - progress * 32;
    // The Pixi Canvas adapter implements fillText but not strokeText; a four-way dark underprint gives the label a readable outline.
    c.fillStyle = 'rgba(22,19,14,.9)';
    c.fillText(label.text, label.x - 1, textY); c.fillText(label.text, label.x + 1, textY);
    c.fillText(label.text, label.x, textY - 1); c.fillText(label.text, label.x, textY + 1);
    c.fillStyle = label.color; c.fillText(label.text, label.x, textY); c.restore();
  }
}

function drawKillFeed(c: CanvasRenderingContext2D, width: number, now: number): void {
  const maxEntries = width < 380 ? 1 : width < 520 ? 3 : 4;
  const visible = killFeedEntries.filter((entry) => now - entry.createdAt < 8500).slice(0, maxEntries);
  if (!visible.length) return;
  const requestedWidth = width < 380 ? 140 : width < 520 ? 190 : 286;
  const cardW = Math.min(requestedWidth, width - 20);
  const x = width - cardW - 12;
  // Keep the feed below FPS/ping; there is no minimap occupying the right corner now.
  const y = (width < 520 ? 91 : 60) + 46;
  c.save();
  visible.forEach((entry, index) => {
    const age = now - entry.createdAt;
    const alpha = age > 6500 ? Math.max(0.15, 1 - (age - 6500) / 2000) : 1;
    const cardY = y + index * 28;
    c.globalAlpha = alpha; c.fillStyle = 'rgba(10,20,15,.82)'; roundRect(c, x, cardY, cardW, 23, 5); c.fill();
    c.fillStyle = entry.color; c.fillRect(x, cardY + 4, 3, 15);
    c.fillStyle = '#f2f3e9'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = '800 9px system-ui'; c.fillText(entry.text, x + 9, cardY + 11.5, cardW - 17);
  });
  c.restore();
}

function drawDamageDirectionIndicator(c: CanvasRenderingContext2D, width: number, height: number, now: number): void {
  if (!damageDirectionIndicator || now >= damageDirectionIndicator.until) return;
  const remaining = (damageDirectionIndicator.until - now) / 900;
  const angle = damageDirectionIndicator.angle;
  const x = width / 2 + Math.cos(angle) * 77;
  const y = height / 2 + Math.sin(angle) * 77;
  c.save(); c.globalAlpha = Math.min(1, remaining * 1.5); c.translate(x, y); c.rotate(angle);
  c.fillStyle = damageDirectionIndicator.critical ? '#ffd86b' : '#ff6e68';
  c.beginPath(); c.moveTo(16, 0); c.lineTo(-8, -7); c.lineTo(-5, 0); c.lineTo(-8, 7); c.closePath(); c.fill(); c.restore();
}

function syncSpectatorControls(state: GameState, localId: string): void {
  const local = state.players?.[localId];
  const active = !!local?.eliminated && state.phase !== 'waiting' && state.phase !== 'countdown';
  if (spectatorControls && spectatorControls.hidden !== !active) spectatorControls.hidden = !active;
  if (!active) { spectatorTargetId = null; return; }
  const live = Object.values(state.players ?? {}).filter((candidate) => !candidate.eliminated && candidate.deadFrames === 0 && candidate.health > 0).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  if (!live.length) {
    if (spectatorTargetName && spectatorTargetName.textContent !== 'NO PLAYERS LEFT') spectatorTargetName.textContent = 'NO PLAYERS LEFT';
    if (spectatorPrevButton && !spectatorPrevButton.disabled) spectatorPrevButton.disabled = true;
    if (spectatorNextButton && !spectatorNextButton.disabled) spectatorNextButton.disabled = true;
    spectatorTargetId = null; return;
  }
  if (!live.some((candidate) => candidate.id === spectatorTargetId)) spectatorTargetId = live.find((candidate) => candidate.id === state.winnerId)?.id ?? live[0].id;
  const target = live.find((candidate) => candidate.id === spectatorTargetId) ?? live[0];
  const label = `WATCHING ${target.name}`;
  if (spectatorTargetName && spectatorTargetName.textContent !== label) spectatorTargetName.textContent = label;
  const controlsDisabled = live.length < 2;
  if (spectatorPrevButton && spectatorPrevButton.disabled !== controlsDisabled) spectatorPrevButton.disabled = controlsDisabled;
  if (spectatorNextButton && spectatorNextButton.disabled !== controlsDisabled) spectatorNextButton.disabled = controlsDisabled;
}

function cycleSpectatorTarget(direction: number): void {
  const state = latestGameState;
  const localId = currentGame?.player;
  if (!state || !localId || !state.players?.[localId]?.eliminated) return;
  const live = Object.values(state.players ?? {}).filter((candidate) => !candidate.eliminated && candidate.deadFrames === 0 && candidate.health > 0).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  if (!live.length) return;
  const currentIndex = live.findIndex((candidate) => candidate.id === spectatorTargetId);
  const startIndex = currentIndex < 0 ? 0 : currentIndex;
  spectatorTargetId = live[(startIndex + direction + live.length) % live.length].id;
  syncSpectatorControls(state, localId);
}

const mapLegend = [
  { kind: 'chest', label: 'Chest', color: '#ffe16b' },
  { kind: 'elite', label: 'Elite cache', color: '#d49cff' },
  { kind: 'building', label: 'Buildings', color: '#d68d55' },
  { kind: 'warehouse', label: 'Warehouse', color: '#a9b6bd' },
  { kind: 'tree', label: 'Tree', color: '#214b2d' },
  { kind: 'rock', label: 'Rock', color: '#e1e6df' },
  { kind: 'bush', label: 'Bush', color: '#43a857' },
  { kind: 'lake', label: 'Lake', color: '#4da9c5' },
  { kind: 'tower', label: 'Tower', color: '#e5dcff' },
  { kind: 'ruins', label: 'Ruins', color: '#b6a48b' },
  { kind: 'farm', label: 'Farm', color: '#c9d77a' },
  { kind: 'crate', label: 'Crate', color: '#aa723c' },
  { kind: 'desert', label: 'Desert', color: '#d2b66e' },
  { kind: 'snow', label: 'Snow', color: '#dcecf3' },
  { kind: 'forest', label: 'Forest', color: '#34764a' },
  { kind: 'wetlands', label: 'Wetlands', color: '#789e79' },
  { kind: 'players', label: 'Players / bots', color: '#fff6b2' },
  { kind: 'vehicles', label: 'Vehicles', color: '#f4f1ce' },
  { kind: 'poi', label: 'Locations', color: '#f3d15a' },
  { kind: 'storm', label: 'Safe-zone edge', color: '#74c1ff' },
] as const;

type MapBaseCache = { key: string; canvas: HTMLCanvasElement };
let mapBaseCache: MapBaseCache | null = null;
function getFullMapBase(state: GameState, mw: number, mh: number): HTMLCanvasElement {
  const obstacles = state.obstacles ?? [];
  const chests = state.chests ?? [];
  const firstObstacle = obstacles[0]?.id ?? '';
  const lastObstacle = obstacles[obstacles.length - 1]?.id ?? '';
  const firstChest = chests[0]?.id ?? '';
  const lastChest = chests[chests.length - 1]?.id ?? '';
  const key = `${state.round}:${mw}:${mh}:${obstacles.length}:${firstObstacle}:${lastObstacle}:${chests.length}:${firstChest}:${lastChest}:${state.biomes?.length ?? 0}:${state.roads?.length ?? 0}`;
  if (mapBaseCache?.key === key) return mapBaseCache.canvas;

  const canvas = document.createElement('canvas');
  canvas.width = mw; canvas.height = mh;
  const m = canvas.getContext('2d');
  if (!m) return canvas;
  m.fillStyle = '#147fa5'; m.fillRect(0, 0, mw, mh);
  const landX = LAND_MARGIN / WORLD_W * mw;
  const landY = LAND_MARGIN / WORLD_H * mh;
  const landW = (WORLD_W - 2 * LAND_MARGIN) / WORLD_W * mw;
  const landH = (WORLD_H - 2 * LAND_MARGIN) / WORLD_H * mh;
  // Use the game's real coastline on the tactical map, not a generic rectangle.
  m.save(); m.scale(mw / WORLD_W, mh / WORLD_H); traceLandShape(m);
  m.fillStyle = '#70b957'; m.fill(); m.strokeStyle = 'rgba(238,250,229,.86)'; m.lineWidth = 11; m.stroke(); m.restore();
  m.save(); m.beginPath(); m.rect(landX, landY, landW, landH); m.clip();
  for (const biome of state.biomes ?? []) {
    m.save(); m.translate(biome.x / WORLD_W * mw, biome.y / WORLD_H * mh); m.rotate(biome.rotation);
    m.fillStyle = biomePalette(biome.kind).map; m.beginPath();
    m.ellipse(0, 0, biome.rx / WORLD_W * mw, biome.ry / WORLD_H * mh, 0, 0, Math.PI * 2); m.fill(); m.restore();
  }
  m.restore();

  // Roads are part of the static map layer and are rasterized once into the cached map.
  m.save(); m.beginPath(); m.rect(landX, landY, landW, landH); m.clip();
  for (const road of state.roads ?? []) {
    const x1 = road.x1 / WORLD_W * mw; const y1 = road.y1 / WORLD_H * mh;
    const x2 = road.x2 / WORLD_W * mw; const y2 = road.y2 / WORLD_H * mh;
    const roadWidth = Math.max(1.6, (road.width / WORLD_W) * mw);
    m.lineCap = 'round'; m.lineJoin = 'round';
    m.strokeStyle = 'rgba(77,77,57,.82)'; m.lineWidth = roadWidth;
    m.beginPath(); m.moveTo(x1, y1); m.lineTo(x2, y2); m.stroke();
    m.strokeStyle = 'rgba(202,190,147,.62)'; m.lineWidth = Math.max(.7, roadWidth * .54);
    m.beginPath(); m.moveTo(x1, y1); m.lineTo(x2, y2); m.stroke();
  }
  m.restore();

  // Static markers are rasterized only when a map is generated or a structure/chest is removed.
  for (const obstacle of obstacles) {
    const rectLike = !['tree', 'rock', 'cactus', 'bush'].includes(obstacle.kind);
    const w = obstacle.w ?? 60;
    const h = obstacle.h ?? 60;
    const cx = obstacle.x + (rectLike ? w / 2 : 0);
    const cy = obstacle.y + (rectLike ? h / 2 : 0);
    const mx = (cx / WORLD_W) * mw;
    const my = (cy / WORLD_H) * mh;
    if (obstacle.kind === 'lake' || obstacle.kind === 'farm') {
      const sw = Math.max(2, (w / WORLD_W) * mw);
      const sh = Math.max(2, (h / WORLD_H) * mh);
      m.fillStyle = obstacle.kind === 'lake' ? 'rgba(77,169,197,.95)' : 'rgba(201,215,122,.9)';
      m.fillRect(mx - sw / 2, my - sh / 2, sw, sh); continue;
    }
    m.fillStyle = obstacle.kind === 'building' ? (obstacle.buildingStyle === 'warehouse' || obstacle.buildingStyle === 'hangar' ? '#a9b6bd' : '#d68d55')
      : obstacle.kind === 'house' ? '#d68d55'
      : obstacle.kind === 'warehouse' ? '#a9b6bd'
      : obstacle.kind === 'tower' ? '#e5dcff'
      : obstacle.kind === 'ruins' ? '#b6a48b'
      : obstacle.kind === 'crate' ? '#aa723c'
      : obstacle.kind === 'tree' ? (obstacle.biome === 'snow' ? '#e2eef3' : '#214b2d')
      : obstacle.kind === 'cactus' ? '#3a884d'
      : obstacle.kind === 'rock' ? (obstacle.biome === 'desert' ? '#b99e6d' : '#e1e6df')
      : '#43a857';
    if (rectLike) {
      const size = obstacle.kind === 'warehouse' || obstacle.kind === 'building' ? 3.1 : obstacle.kind === 'tower' ? 2.7 : 2.3;
      if (obstacle.kind === 'building') m.fillRect(mx - Math.max(1.2, w / WORLD_W * mw / 2), my - Math.max(1.1, h / WORLD_H * mh / 2), Math.max(size, w / WORLD_W * mw), Math.max(size, h / WORLD_H * mh));
      else m.fillRect(mx - size / 2, my - size / 2, size, size);
    } else {
      m.beginPath(); m.arc(mx, my, obstacle.kind === 'tree' ? 1.35 : 1.05, 0, Math.PI * 2); m.fill();
    }
  }
  for (const chest of chests) {
    const mx = (chest.x / WORLD_W) * mw;
    const my = (chest.y / WORLD_H) * mh;
    m.fillStyle = chest.kind === 'elite' ? '#d49cff' : chest.kind === 'supply' ? '#ffe16b' : '#ffe16b'; m.fillRect(mx - 1.55, my - 1.55, 3.1, 3.1);
    m.strokeStyle = 'rgba(63,45,14,.9)'; m.lineWidth = .45; m.strokeRect(mx - 1.55, my - 1.55, 3.1, 3.1);
  }
  mapBaseCache = { key, canvas };
  return canvas;
}

function drawFullMap(c: CanvasRenderingContext2D, state: GameState, localId: string, width: number, height: number): void {
  const columns = width < 600 ? 2 : width < 980 ? 3 : 4;
  const legendRows = Math.ceil(mapLegend.length / columns);
  const legendRowHeight = width < 520 ? 14 : 17;
  const legendHeight = 28 + legendRows * legendRowHeight + 8;
  const titleHeight = 42;
  const verticalGutters = 56;
  const availableMapHeight = Math.max(150, height - titleHeight - legendHeight - verticalGutters);
  const mapW = Math.max(180, Math.min(width - 34, availableMapHeight * WORLD_W / WORLD_H));
  const mapH = mapW * WORLD_H / WORLD_W;
  const panelW = mapW + 24;
  const panelH = titleHeight + mapH + legendHeight + 16;
  const x = Math.max(5, (width - panelW) / 2);
  const y = Math.max(5, (height - panelH) / 2);
  const mapX = x + 12;
  const mapY = y + titleHeight;
  const legendTop = mapY + mapH + 10;

  c.save();
  c.fillStyle = 'rgba(3,10,14,.86)'; c.fillRect(0, 0, width, height);
  c.fillStyle = 'rgba(11,25,18,.98)'; roundRect(c, x, y, panelW, panelH, 12); c.fill();
  c.strokeStyle = 'rgba(128,207,171,.72)'; c.lineWidth = 1.5; roundRect(c, x, y, panelW, panelH, 12); c.stroke();

  c.fillStyle = '#f3d15a'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = '900 14px system-ui';
  c.fillText('FORTMODD  •  TACTICAL MAP', x + 14, y + 17);
  c.fillStyle = '#d9e8d5'; c.textAlign = 'right'; c.font = '800 9px system-ui';
  c.fillText('M  CLOSE  •  LIVE POSITIONS', x + panelW - 14, y + 17);

  const base = getFullMapBase(state, Math.ceil(mapW), Math.ceil(mapH));
  c.drawImage(base, mapX, mapY, mapW, mapH);
  c.save();
  c.beginPath(); c.rect(mapX, mapY, mapW, mapH); c.clip();

  // Subtle coordinate grid makes it easier to communicate map locations.
  c.strokeStyle = 'rgba(235,245,226,.19)'; c.lineWidth = 0.8;
  for (let col = 0; col <= 6; col += 1) {
    const gx = mapX + mapW * col / 6;
    c.beginPath(); c.moveTo(gx, mapY); c.lineTo(gx, mapY + mapH); c.stroke();
    if (col < 6) { c.fillStyle = 'rgba(5,16,11,.74)'; c.fillRect(gx + 2, mapY + 2, 13, 13); c.fillStyle = '#edf5e6'; c.textAlign = 'left'; c.textBaseline = 'top'; c.font = '800 8px system-ui'; c.fillText(String.fromCharCode(65 + col), gx + 4, mapY + 3); }
  }
  for (let row = 0; row <= 5; row += 1) {
    const gy = mapY + mapH * row / 5;
    c.beginPath(); c.moveTo(mapX, gy); c.lineTo(mapX + mapW, gy); c.stroke();
    if (row < 5) { c.fillStyle = 'rgba(5,16,11,.74)'; c.fillRect(mapX + 2, gy + 2, 13, 13); c.fillStyle = '#edf5e6'; c.textAlign = 'left'; c.textBaseline = 'top'; c.font = '800 8px system-ui'; c.fillText(String(row + 1), mapX + 5, gy + 3); }
  }

  // POIs get readable labels on the full map.
  for (const poi of state.pois ?? []) {
    const px = mapX + poi.x / WORLD_W * mapW; const py = mapY + poi.y / WORLD_H * mapH;
    c.fillStyle = poiColors[poi.kind] ?? '#f3d15a'; c.beginPath(); c.arc(px, py, 4.1, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(5,15,9,.95)'; c.lineWidth = 1.3; c.stroke();
    if (mapW > 520) {
      const label = poi.name.toUpperCase();
      c.font = '800 8px system-ui'; c.textAlign = 'left'; c.textBaseline = 'middle';
      const labelWidth = Math.min(126, label.length * 5.2 + 8);
      c.fillStyle = 'rgba(5,15,9,.82)'; roundRect(c, px + 6, py - 7, labelWidth, 14, 3); c.fill();
      c.fillStyle = '#f5f4df'; c.fillText(label, px + 10, py, labelWidth - 7);
    }
  }

  // Live loot markers are intentionally compact so the tactical map stays readable.
  const lootItems = state.loot ?? [];
  const lootStride = lootItems.length > 320 ? Math.ceil(lootItems.length / 320) : 1;
  for (let index = 0; index < lootItems.length; index += lootStride) {
    const item = lootItems[index];
    const lx = mapX + item.x / WORLD_W * mapW; const ly = mapY + item.y / WORLD_H * mapH;
    c.fillStyle = lootColors[item.type] ?? '#fff0a3';
    const radius = item.rarity === 'legendary' ? 3.6 : item.rarity === 'epic' ? 3 : 2.1;
    c.beginPath(); c.arc(lx, ly, radius, 0, Math.PI * 2); c.fill();
  }
  for (const vehicle of state.vehicles ?? []) {
    const vx = mapX + vehicle.x / WORLD_W * mapW; const vy = mapY + vehicle.y / WORLD_H * mapH;
    c.fillStyle = vehicle.kind === 'boat' ? '#65d9ee' : '#f4f1ce';
    c.beginPath(); c.arc(vx, vy, 4.2, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(11,25,18,.95)'; c.lineWidth = 1.3; c.stroke();
  }
  for (const npc of state.npcs ?? []) {
    const nx = mapX + npc.x / WORLD_W * mapW; const ny = mapY + npc.y / WORLD_H * mapH;
    c.fillStyle = npc.kind === 'guard' ? '#db9d59' : npc.kind === 'merchant' ? '#52d0a0' : '#a4c4db';
    c.fillRect(nx - 2.1, ny - 2.1, 4.2, 4.2);
  }
  for (const wall of state.walls ?? []) {
    const wx = mapX + wall.x / WORLD_W * mapW; const wy = mapY + wall.y / WORLD_H * mapH;
    const ww = wall.w / WORLD_W * mapW; const wh = wall.h / WORLD_H * mapH;
    c.fillStyle = 'rgba(197,163,111,.95)'; c.fillRect(wx, wy, Math.max(1.3, ww), Math.max(1.3, wh));
  }
  if (state.dynamicEvent) {
    const event = state.dynamicEvent;
    const eventProgress = event.kind === 'loot_convoy' ? Math.max(0, Math.min(1, (state.roundFrame - event.startFrame) / Math.max(1, event.endFrame - event.startFrame))) : 0;
    const eventX = event.x + ((event.endX ?? event.x) - event.x) * eventProgress;
    const eventY = event.y + ((event.endY ?? event.y) - event.y) * eventProgress;
    const ex = mapX + eventX / WORLD_W * mapW; const ey = mapY + eventY / WORLD_H * mapH;
    c.strokeStyle = event.kind === 'elite_cache' ? '#d49cff' : event.kind === 'loot_surge' ? '#7dffb0' : event.kind === 'snowfall' ? '#c8edff' : event.kind === 'sandstorm' ? '#f0c47a' : '#ffdf66';
    c.lineWidth = 2.2; c.beginPath(); c.arc(ex, ey, Math.max(7, event.radius / WORLD_W * mapW), 0, Math.PI * 2); c.stroke();
    c.fillStyle = c.strokeStyle; c.beginPath(); c.arc(ex, ey, 4.2, 0, Math.PI * 2); c.fill();
  }
  // Safe-zone boundary and the active plane are clearly visible above map detail.
  const stormX = mapX + state.storm.x / WORLD_W * mapW; const stormY = mapY + state.storm.y / WORLD_H * mapH;
  c.strokeStyle = 'rgba(116,193,255,.98)'; c.lineWidth = 2.6;
  c.beginPath(); c.ellipse(stormX, stormY, state.storm.radius / WORLD_W * mapW, state.storm.radius / WORLD_H * mapH, 0, 0, Math.PI * 2); c.stroke();
  if (state.plane?.active) {
    const px = mapX + state.plane.x / WORLD_W * mapW; const py = mapY + state.plane.y / WORLD_H * mapH;
    c.save(); c.translate(px, py); c.rotate(state.plane.angle);
    c.fillStyle = '#ffda5c'; c.beginPath(); c.moveTo(8, 0); c.lineTo(-5, -4); c.lineTo(-3, 0); c.lineTo(-5, 4); c.closePath(); c.fill(); c.restore();
  }
  for (const ping of state.pings ?? []) {
    if (ping.ownerId !== localId || ping.expiresFrame <= state.frame) continue;
    const px = mapX + ping.x / WORLD_W * mapW; const py = mapY + ping.y / WORLD_H * mapH;
    c.strokeStyle = '#ffe16a'; c.lineWidth = 1.8; c.beginPath(); c.arc(px, py, 5 + (Math.sin(state.frame * .18) + 1) * 1.6, 0, Math.PI * 2); c.stroke();
  }
  for (const mapPlayer of Object.values(state.players ?? {})) {
    if (mapPlayer.eliminated || mapPlayer.deadFrames > 0) continue;
    const px = mapX + mapPlayer.x / WORLD_W * mapW; const py = mapY + mapPlayer.y / WORLD_H * mapH;
    c.fillStyle = colorForPlayer(mapPlayer); c.beginPath(); c.arc(px, py, mapPlayer.id === localId ? 5.8 : 3.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = mapPlayer.id === localId ? '#fff6b2' : 'rgba(4,13,8,.95)'; c.lineWidth = mapPlayer.id === localId ? 2.2 : 1.1; c.stroke();
  }
  c.restore();
  c.strokeStyle = 'rgba(245,247,225,.86)'; c.lineWidth = 1.4; c.strokeRect(mapX, mapY, mapW, mapH);

  c.fillStyle = '#edf5e6'; c.font = '900 10px system-ui'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('MAP + LEGEND', mapX + 1, legendTop);
  const cols = columns;
  const colWidth = mapW / cols;
  const rowHeight = legendRowHeight;
  mapLegend.forEach((entry, index) => {
    const col = index % cols; const row = Math.floor(index / cols);
    const itemX = mapX + col * colWidth + 2;
    const itemY = legendTop + 15 + row * rowHeight;
    c.fillStyle = entry.color; c.fillRect(itemX, itemY + 2, 7, 7);
    c.fillStyle = '#e7f0e2'; c.font = width < 520 ? '7px system-ui' : '9px system-ui'; c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText(entry.label, itemX + 11, itemY, Math.max(24, colWidth - 18));
  });
  c.restore();
}
function drawBar(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, value: number, color: string, label: string): void {
  c.fillStyle = 'rgba(12,25,18,.78)'; roundRect(c, x, y, w, h, 4); c.fill();
  c.fillStyle = color; roundRect(c, x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, value / 100)), h - 4, 3); c.fill();
  c.font = 'bold 9px system-ui'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(`${label} ${Math.round(value)}`, x + 7, y + h / 2);
}

function drawCareerChallenges(c: CanvasRenderingContext2D, width: number, height: number): void {
  const rows = [
    { label: 'VISIT 5 LOCATIONS', current: careerProfile.poiVisits, target: 5, done: careerProfile.poiVisits >= 5 },
    { label: 'FIND 25 LOOTS', current: careerProfile.lootFinds, target: 25, done: careerProfile.lootFinds >= 25 },
    { label: 'DRIVE 30 SECONDS', current: Math.floor(careerProfile.vehicleTicks / 20), target: 30, done: careerProfile.vehicleTicks >= 600 },
  ];
  const w = width < 520 ? 145 : 174; const x = width < 520 ? 10 : 18; const y = height - (width < 520 ? 232 : 152); const h = 75;
  c.save(); c.fillStyle = 'rgba(12,25,18,.78)'; roundRect(c, x, y, w, h, 7); c.fill();
  c.fillStyle = '#f4df8a'; c.font = 'bold 9px system-ui'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('CAREER CHALLENGES', x + 7, y + 6);
  rows.forEach((row, i) => {
    const ry = y + 20 + i * 17;
    c.fillStyle = row.done ? '#8be29b' : '#e5eee1'; c.font = '8px system-ui'; c.fillText(`${row.done ? '✓' : '○'} ${row.label}`, x + 7, ry, w - 14);
    c.fillStyle = 'rgba(220,230,217,.18)'; roundRect(c, x + 7, ry + 9, w - 14, 3, 2); c.fill();
    c.fillStyle = row.done ? '#8be29b' : '#7cc6e8'; roundRect(c, x + 7, ry + 9, (w - 14) * Math.min(1, row.current / row.target), 3, 2); c.fill();
  });
  c.restore();
}

function drawHud(c: CanvasRenderingContext2D, state: GameState, player: Player | undefined, width: number, height: number): void {
  const left = 18;
  const top = 78;
  if (!player) return;
  drawBar(c, left, top, 166, 18, player.health, '#58cb63', 'HP');
  drawBar(c, left, top + 23, 166, 18, player.shield, '#4faeff', 'SHIELD');
  c.fillStyle = 'rgba(16,32,22,.76)'; roundRect(c, left, top + 49, 188, 54, 6); c.fill();
  c.fillText(`ELIMS  ${player.kills}   •   COINS ${player.coins ?? 0}`, left + 9, top + 62);
  c.fillStyle = '#d3ddcb'; c.font = '10px system-ui'; c.fillText(`DEATHS  ${player.deaths}`, left + 9, top + 76);
  c.fillStyle = '#f6df87'; c.font = 'bold 9px system-ui'; c.fillText(`CAREER W ${careerProfile.wins} • M ${careerProfile.matches} • K ${careerProfile.totalKills}`, left + 9, top + 91);

  const slots = player.weapons ?? [];
  const slotW = 76;
  const gap = 7;
  const totalW = slotW * 3 + gap * 2;
  const startX = (width - totalW) / 2;
  const slotY = height - 82;
  for (let i = 0; i < 3; i += 1) {
    const x = startX + i * (slotW + gap);
    const selected = player.activeSlot === i;
    c.fillStyle = selected ? 'rgba(245,201,67,.92)' : 'rgba(15,31,22,.78)'; roundRect(c, x, slotY, slotW, 54, 7); c.fill();
    const slotRarity = slots[i]?.rarity ?? 'common';
    c.strokeStyle = selected ? '#fff5be' : (rarityColors[slotRarity] ?? 'rgba(255,255,255,.25)'); c.lineWidth = selected ? 2 : (slotRarity === 'legendary' ? 2.5 : 1); c.stroke();
    c.fillStyle = selected ? '#27331e' : '#d9e5d0'; c.font = 'bold 9px system-ui'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(String(i + 1), x + 7, slotY + 6);
    const weapon = slots[i];
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = selected ? '#29351e' : (weapon ? (rarityColors[weapon.rarity ?? 'common'] ?? '#fff') : '#fff'); c.font = 'bold 10px system-ui'; c.fillText(weapon ? `${weaponNames[weapon.type] ?? weapon.type}${weapon.rarity && weapon.rarity !== 'common' ? ` · ${weapon.rarity.toUpperCase()}` : ''}` : 'EMPTY', x + slotW / 2, slotY + 24, slotW - 8);
    if (weapon) { c.font = '9px system-ui'; c.fillText(`${weapon.ammo} / ${weapon.reserve}`, x + slotW / 2, slotY + 41); }
  }
  c.fillStyle = 'rgba(15,31,22,.84)'; roundRect(c, width - 218, height - 117, 198, 81, 7); c.fill();
  c.fillStyle = '#d9e5d0'; c.font = 'bold 10px system-ui'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(`WOOD  ${player.wood}`, width - 206, height - 98);
  c.fillStyle = '#bde3a7'; c.fillRect(width - 132, height - 103, 88, 9);
  c.fillStyle = '#85532f'; c.fillRect(width - 129, height - 101, 20, 5); c.fillRect(width - 104, height - 101, 20, 5); c.fillRect(width - 79, height - 101, 20, 5);
  c.fillStyle = '#fff0c4'; c.font = 'bold 8px system-ui'; c.fillText(`H MEDKIT ${player.medkits ?? 0}  •  BANDAGE ${player.bandages ?? 0}`, width - 206, height - 82, 190);
  c.fillStyle = '#f3d49c'; c.fillText(`V REPAIR ${player.repairKits ?? 0}  •  F FUEL ${player.fuelCans ?? 0}`, width - 206, height - 66, 190);
  if ((player.healingFrames ?? 0) > 0) {
    const max = player.healingKind === 'medkit' ? 50 : 25;
    c.fillStyle = 'rgba(12,25,18,.9)'; roundRect(c, left, top + 148, 192, 26, 6); c.fill();
    c.fillStyle = '#9ee8af'; roundRect(c, left + 7, top + 155, 178 * (1 - (player.healingFrames ?? 0) / max), 5, 2); c.fill();
    c.fillStyle = '#f0f6e9'; c.font = 'bold 8px system-ui'; c.fillText(`USING ${player.healingKind?.toUpperCase()}…`, left + 7, top + 169);
  }
  if (player.vehicleId) {
    const vehicle = (state.vehicles ?? []).find((v) => v.id === player.vehicleId);
    if (vehicle) {
      const panelY = height - 134;
      c.fillStyle = 'rgba(12,25,18,.88)'; roundRect(c, width - 198, panelY, 178, 44, 7); c.fill();
      c.fillStyle = '#f4e6ab'; c.font = 'bold 10px system-ui'; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText(`${vehicle.kind.toUpperCase()} • ${Math.round(vehicle.hp)} HP`, width - 186, panelY + 12);
      c.fillStyle = '#6b7b67'; roundRect(c, width - 186, panelY + 23, 150, 7, 3); c.fill();
      c.fillStyle = '#6bb8ed'; roundRect(c, width - 186, panelY + 23, 150 * Math.max(0, vehicle.fuel / Math.max(1, vehicle.maxFuel)), 7, 3); c.fill();
      c.fillStyle = '#d7e6d0'; c.font = '8px system-ui'; c.fillText(vehicle.driverId === player.id ? 'DRIVING • E TO EXIT' : 'PASSENGER • E TO EXIT', width - 186, panelY + 37);
    }
  }
  const buffs: string[] = [];
  if (player.speedBoostFrames > 0) buffs.push(`SPEED ${Math.ceil(player.speedBoostFrames / 20)}s`);
  if (player.stormGuardFrames > 0) buffs.push(`STORM GUARD ${Math.ceil(player.stormGuardFrames / 20)}s`);
  if (player.magnetFrames > 0) buffs.push(`MAGNET ${Math.ceil(player.magnetFrames / 20)}s`);
  if (buffs.length) { c.fillStyle = 'rgba(15,31,22,.78)'; roundRect(c, left, top + 110, 190, 20 + 15 * buffs.length, 6); c.fill(); c.font = 'bold 9px system-ui'; c.fillStyle = '#fff0a6'; c.textAlign = 'left'; buffs.forEach((buff, i) => c.fillText(buff, left + 8, top + 124 + i * 14)); }

  const aliveCount = Object.values(state.players).filter((p) => !p.eliminated && p.deadFrames === 0 && p.health > 0).length;
  const stormText = state.roundFrame < 600 ? `STORM IN ${Math.ceil((600 - state.roundFrame) / 20)}s`
    : state.roundFrame < 1400 ? 'STORM SHRINKING  •  PHASE 1'
    : state.roundFrame < 1800 ? `ZONE HOLDS  •  NEXT IN ${Math.ceil((1800 - state.roundFrame) / 20)}s`
    : state.roundFrame < 2800 ? 'STORM SHRINKING  •  PHASE 2'
    : state.roundFrame < 3100 ? `ZONE HOLDS  •  NEXT IN ${Math.ceil((3100 - state.roundFrame) / 20)}s`
    : state.roundFrame < 4100 ? 'STORM SHRINKING  •  PHASE 3'
    : state.roundFrame < 4400 ? `ZONE HOLDS  •  NEXT IN ${Math.ceil((4400 - state.roundFrame) / 20)}s`
    : state.roundFrame < 5400 ? 'FINAL STORM  •  PHASE 4'
    : state.roundFrame < 7200 ? 'FINAL ZONE' : 'OVERTIME • MOVE IN';
  c.fillStyle = 'rgba(15,31,22,.82)'; roundRect(c, width / 2 - 76, 17, 152, 31, 7); c.fill();
  c.fillStyle = state.roundFrame < 600 ? '#f5e9ad' : '#9dd5ff'; c.font = 'bold 9px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(stormText, width / 2, 28, 146);
  c.fillStyle = '#f1f4e8'; c.font = '9px system-ui'; c.fillText(`${aliveCount} IN MATCH`, width / 2, 40);

  if (!player.eliminated && player.deadFrames > 0) {
    c.fillStyle = 'rgba(9,20,13,.72)'; c.fillRect(0, 0, width, height);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 28px system-ui'; c.fillText('ELIMINATED', width / 2, height / 2 - 10);
    c.font = 'bold 14px system-ui'; c.fillStyle = '#f6d568'; c.fillText(`Respawning in ${Math.ceil(player.deadFrames / 20)}…`, width / 2, height / 2 + 24);
  }
}

function drawVictoryOverlay(c: CanvasRenderingContext2D, state: GameState, width: number, height: number): void {
  const players = Object.values(state.players ?? {});
  const ranked = players.sort((a, b) =>
    Number(b.id === state.winnerId) - Number(a.id === state.winnerId) ||
    (b.kills ?? 0) - (a.kills ?? 0) ||
    (b.damageDealt ?? 0) - (a.damageDealt ?? 0) ||
    (b.roundSurvivalFrames ?? 0) - (a.roundSurvivalFrames ?? 0) ||
    a.name.localeCompare(b.name)
  );
  const availableRows = Math.max(1, Math.min(6, Math.floor((height - 190) / 23)));
  const rows = ranked.slice(0, availableRows);
  const rowHeight = 23;
  const cardW = Math.min(760, width - 24);
  const cardH = Math.min(height - 16, 158 + rows.length * rowHeight);
  const x = (width - cardW) / 2;
  const y = (height - cardH) / 2;
  const winner = state.winnerId ? state.players[state.winnerId] : undefined;
  const elapsed = Math.max(0, state.frame - state.phaseFrame);
  const timeLeft = Math.max(0, Math.ceil((VICTORY_FRAMES - elapsed) / 20));
  const narrow = cardW < 420;

  c.fillStyle = 'rgba(4,13,8,.65)';
  c.fillRect(0, 0, width, height);
  c.save();
  c.fillStyle = 'rgba(12,27,18,.97)';
  roundRect(c, x, y, cardW, cardH, 15); c.fill();
  c.strokeStyle = 'rgba(243,201,67,.86)'; c.lineWidth = 2; c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#f5d45e'; c.font = `900 ${narrow ? 21 : 26}px system-ui`;
  c.fillText(winner ? `${winner.name.toUpperCase()} WINS!` : 'NO SURVIVOR', width / 2, y + 30, cardW - 28);
  c.fillStyle = '#eef5e8'; c.font = '600 11px system-ui';
  c.fillText(`ROUND ${state.round} • WINNER SCREEN`, width / 2, y + 53);
  c.fillStyle = '#f6e9a7'; c.font = '800 12px system-ui';
  c.fillText(`NEXT ROUND IN ${timeLeft}s`, width / 2, y + 74);

  const tableTop = y + 95;
  const playerX = x + 16;
  const killsX = x + cardW - (narrow ? 145 : 352);
  const damageX = x + cardW - (narrow ? 104 : 278);
  const takenX = x + cardW - (narrow ? 70 : 204);
  const survivalX = x + cardW - (narrow ? 39 : 120);
  const lootX = x + cardW - (narrow ? 14 : 43);
  c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(x + 12, tableTop - 8); c.lineTo(x + cardW - 12, tableTop - 8); c.stroke();
  c.font = '800 9px system-ui'; c.fillStyle = '#9fbea1'; c.textBaseline = 'middle';
  c.textAlign = 'left'; c.fillText('PLAYER', playerX, tableTop + 2);
  c.textAlign = 'center'; c.fillText(narrow ? 'K' : 'KILLS', killsX, tableTop + 2);
  c.fillText('DMG', damageX, tableTop + 2);
  c.fillText(narrow ? 'TK' : 'TAKEN', takenX, tableTop + 2);
  c.fillText(narrow ? 'T' : 'TIME', survivalX, tableTop + 2);
  c.fillText(narrow ? 'L' : 'LOOT', lootX, tableTop + 2);

  rows.forEach((entry, index) => {
    const rowY = tableTop + 19 + index * rowHeight;
    if (entry.id === state.winnerId) {
      c.fillStyle = 'rgba(243,201,67,.11)';
      roundRect(c, x + 10, rowY - 9, cardW - 20, rowHeight, 5); c.fill();
    }
    c.fillStyle = index === 0 ? '#f4d46b' : '#e8f0e4';
    c.font = '700 10px system-ui'; c.textAlign = 'left';
    const playerLabel = `${index + 1}. ${entry.name}${entry.isBot ? ' (BOT)' : ''}`;
    c.fillText(playerLabel, playerX, rowY + 2, Math.max(66, killsX - playerX - 18));
    c.textAlign = 'center'; c.fillStyle = '#e8f0e4';
    c.fillText(String(entry.kills ?? 0), killsX, rowY + 2);
    c.fillText(String(Math.round(entry.damageDealt ?? 0)), damageX, rowY + 2);
    c.fillText(String(Math.round(entry.roundDamageTaken ?? 0)), takenX, rowY + 2);
    const survivedSeconds = Math.floor((entry.roundSurvivalFrames ?? 0) / 20);
    c.fillText(`${Math.floor(survivedSeconds / 60)}:${String(survivedSeconds % 60).padStart(2, '0')}`, survivalX, rowY + 2);
    c.fillStyle = '#f5d45e'; c.fillText(String(entry.roundLootCollected ?? 0), lootX, rowY + 2);
  });
  c.restore();
}

function drawPhaseMessage(c: CanvasRenderingContext2D, width: number, height: number, title: string, subtitle: string): void {
  c.fillStyle = 'rgba(8, 20, 12, .48)'; c.fillRect(0, 0, width, height);
  const cardW = Math.min(520, width - 36);
  const cardH = 132;
  const x = (width - cardW) / 2;
  const y = (height - cardH) / 2;
  c.fillStyle = 'rgba(15, 31, 22, .94)'; roundRect(c, x, y, cardW, cardH, 16); c.fill();
  c.strokeStyle = 'rgba(243, 201, 67, .75)'; c.lineWidth = 2; c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#f3d15a'; c.font = '900 25px system-ui'; c.fillText(title, width / 2, y + 47);
  c.fillStyle = '#e4ecde'; c.font = '600 13px system-ui'; c.fillText(subtitle, width / 2, y + 86, cardW - 28);
}

function draw(state: GameState, playerId: string): void {
  const width = canvas!.clientWidth || window.innerWidth;
  const height = canvas!.clientHeight || window.innerHeight;
  const player = state.players?.[playerId];
  if (state.phase !== 'playing' || !player || player.eliminated || player.deadFrames > 0 || player.inPlane || player.parachuting) {
    buildModeActive = false;
    pendingBuildConfirmFrames = 0;
    pendingBuildConfirmReleaseFrames = 0;
    pendingBuildCursor = null;
  }
  const canUseCrosshair = state.phase === 'playing' && !!player && !player.eliminated && player.deadFrames === 0 && !!serverMenu?.hidden;
  const desiredCursor = canUseCrosshair ? 'none' : 'default';
  if (canvas!.style.cursor !== desiredCursor) canvas!.style.cursor = desiredCursor;
  const livePlayers = Object.values(state.players ?? {}).filter((candidate) => !candidate.eliminated && candidate.deadFrames === 0 && candidate.health > 0);
  const spectateTarget = player?.eliminated
    ? (livePlayers.find((candidate) => candidate.id === spectatorTargetId) || livePlayers.find((candidate) => candidate.id === state.winnerId) || livePlayers[0])
    : undefined;
  const cameraPlayer = spectateTarget || player;
  const camX = cameraPlayer?.x ?? WORLD_W / 2;
  const camY = cameraPlayer?.y ?? WORLD_H / 2;
  const zoom = cameraZoomForWidth(width);
  const viewport = makeWorldViewport(camX, camY, width, height, zoom);

  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx!.clearRect(0, 0, width, height);
  ctx!.save();
  ctx!.translate(width / 2 - camX * zoom, height / 2 - camY * zoom);
  ctx!.scale(zoom, zoom);
  drawGround(ctx!, state, camX, camY, width, height, zoom);
  drawPOIMarkers(ctx!, state, viewport, camX, camY);
  drawWorldPings(ctx!, state, playerId);
  drawStorm(ctx!, state.storm);
  const event = state.dynamicEvent;
  if (event) {
    const eventMinX = Math.min(event.x, event.endX ?? event.x) - event.radius - 560;
    const eventMinY = Math.min(event.y, event.endY ?? event.y) - event.radius - 560;
    const eventMaxX = Math.max(event.x, event.endX ?? event.x) + event.radius + 560;
    const eventMaxY = Math.max(event.y, event.endY ?? event.y) + event.radius + 560;
    if (isWorldRectVisible(viewport, eventMinX, eventMinY, eventMaxX - eventMinX, eventMaxY - eventMinY)) drawDynamicEvent(ctx!, state);
  }
  const visibleObstacles = sceneSpatialIndexes
    ? querySpatialItems(sceneSpatialIndexes.obstacles, sceneSpatialIndexes.current.obstacles, viewport, 24)
    : (state.obstacles ?? []);
  let drawnObstacles = 0;
  for (const obstacle of visibleObstacles) {
    if (!isObstacleVisible(viewport, obstacle)) continue;
    drawObstacle(ctx!, obstacle); drawObstacleHealthBar(ctx!, obstacle); drawEnvironmentalDamage(ctx!, obstacle); drawnObstacles += 1;
  }
  drawCityDevices(ctx!, (state.cityDevices ?? []).filter((device) => isWorldPointVisible(viewport, device.x, device.y, 55)));
  for (const prop of state.physicsProps ?? []) if (isWorldPointVisible(viewport, prop.x, prop.y, 34)) drawPhysicsProp(ctx!, prop);
  let drawnVehicles = 0;
  for (const vehicle of state.vehicles ?? []) if (isWorldPointVisible(viewport, vehicle.x, vehicle.y, 70)) { drawVehicle(ctx!, vehicle, state.frame ?? 0); drawnVehicles += 1; }
  let drawnNpcs = 0;
  for (const npc of state.npcs ?? []) if (isWorldPointVisible(viewport, npc.x, npc.y, 42)) { drawNPC(ctx!, npc, state.frame ?? 0); drawnNpcs += 1; }

  for (const tree of state.fallenTrees ?? []) if (isWorldPointVisible(viewport, tree.x, tree.y, tree.length / 2 + 20)) drawFallenTree(ctx!, tree);
  for (const piece of state.debris ?? []) if (isWorldPointVisible(viewport, piece.x, piece.y, piece.size + 8)) drawDebris(ctx!, piece);
  const visibleChests = sceneSpatialIndexes ? querySpatialItems(sceneSpatialIndexes.chests, sceneSpatialIndexes.current.chests, viewport, 28) : (state.chests ?? []);
  for (const chest of visibleChests) if (isWorldPointVisible(viewport, chest.x, chest.y, 28)) drawChest(ctx!, chest);
  const visibleLoot = sceneSpatialIndexes ? querySpatialItems(sceneSpatialIndexes.loot, sceneSpatialIndexes.current.loot, viewport, 20) : (state.loot ?? []);
  let drawnLoot = 0;
  for (const item of visibleLoot) if (isWorldPointVisible(viewport, item.x, item.y, 20)) { drawLoot(ctx!, item, state.frame ?? 0); drawnLoot += 1; }
  lastRenderCounts.loot = drawnLoot;
  const visibleWalls = sceneSpatialIndexes ? querySpatialItems(sceneSpatialIndexes.walls, sceneSpatialIndexes.current.walls, viewport, 4) : (state.walls ?? []);
  let drawnWalls = 0;
  for (const wall of visibleWalls) if (isWorldRectVisible(viewport, wall.x, wall.y, wall.w, wall.h + 18, 4)) { drawWall(ctx!, wall); drawnWalls += 1; }
  lastRenderCounts.walls = drawnWalls;
  for (const bullet of state.bullets ?? []) if (isWorldPointVisible(viewport, bullet.x, bullet.y, Math.max(28, Math.hypot(bullet.vx, bullet.vy)))) drawBullet(ctx!, bullet);
  for (const explosion of state.explosions ?? []) if (isWorldPointVisible(viewport, explosion.x, explosion.y, explosion.radius + 8)) drawExplosion(ctx!, explosion);
  if (state.plane?.active && isWorldPointVisible(viewport, state.plane.x, state.plane.y, 60)) drawPlane(ctx!, state.plane);
  // Player ordering is stable enough without allocating and sorting the full list on every rendered frame.
  // Draw remotes first and the local avatar last so its presentation remains clear.
  let drawnPlayers = 0;
  for (const other of Object.values(state.players ?? {})) {
    if (other.vehicleId) continue;
    if (other.id !== playerId && isWorldPointVisible(viewport, other.x, other.y, 52)) { drawPlayer(ctx!, other, playerId); drawnPlayers += 1; }
  }
  const localAvatar = state.players?.[playerId];
  if (localAvatar && !localAvatar.vehicleId && isWorldPointVisible(viewport, localAvatar.x, localAvatar.y, 52)) { drawPlayer(ctx!, localAvatar, playerId); drawnPlayers += 1; }
  lastRenderCounts = { obstacles: drawnObstacles, loot: drawnLoot, walls: drawnWalls, players: drawnPlayers, vehicles: drawnVehicles, npcs: drawnNpcs };
  drawPhysicsShapes(ctx!, state);
  if (buildModeActive && state.phase === 'playing' && player && !player.eliminated && player.deadFrames === 0 && !player.inPlane && !player.parachuting) drawBuildPreview(ctx!, state, player, width, height, camX, camY, zoom);
  for (const flash of muzzleFlashes) if (isWorldPointVisible(viewport, flash.x, flash.y, 48)) drawMuzzleFlash(ctx!, flash);
  drawCombatFloatingTexts(ctx!, performance.now());
  ctx!.restore();

  drawWeatherOverlay(ctx!, state, camX, camY, width, height);
  drawTelemetry(ctx!, width);
  drawDynamicEventHud(ctx!, state, width);
  drawKillFeed(ctx!, width, performance.now());
  drawDamageDirectionIndicator(ctx!, width, height, performance.now());
  drawDebugOverlay(ctx!, state, width);
  if (state.phase === 'playing') {
    if (player && !player.eliminated) drawHud(ctx!, state, player, width, height);
    drawCareerChallenges(ctx!, width, height);
    if (player && !player.eliminated && player.deadFrames === 0) {
      let nearby = '';
      if (player.vehicleId) nearby = 'PRESS E  EXIT VEHICLE • WASD DRIVE';
      else {
        let nearestVehicleDistance = 64 * 64;
        for (const vehicle of state.vehicles ?? []) {
          const d = (player.x - vehicle.x) ** 2 + (player.y - vehicle.y) ** 2;
          if (d < nearestVehicleDistance) { nearestVehicleDistance = d; nearby = vehicle.driverId ? `VEHICLE FULL • ${vehicle.kind.toUpperCase()}` : `PRESS E  ENTER ${vehicle.kind.toUpperCase()}`; }
        }
        const nearbyMerchant = (state.npcs ?? []).find((npc) => npc.kind === 'merchant' && (player.x - npc.x) ** 2 + (player.y - npc.y) ** 2 < 54 * 54);
        if (nearbyMerchant && nearestVehicleDistance >= 54 * 54) nearby = (player.coins ?? 0) >= 10 ? `PRESS E  ${nearbyMerchant.name.toUpperCase()} • 10 COINS = HEAL` : `${nearbyMerchant.name.toUpperCase()} • NEED 10 COINS`;
      }
      let nearestDistance = 112 * 112;
      if (!nearby) for (const device of state.cityDevices ?? []) {
        if (device.kind !== 'lift') continue;
        const d = (player.x - device.x) ** 2 + (player.y - device.y) ** 2;
        if (d < 52 * 52 && d < nearestDistance) {
          nearestDistance = d;
          nearby = 'PRESS E  USE LIFT';
        }
      }
      if (!nearby) for (const chest of state.chests ?? []) {
        const d = (player.x - chest.x) ** 2 + (player.y - chest.y) ** 2;
        if (d < nearestDistance) { nearestDistance = d; nearby = 'PRESS E  OPEN CHEST'; }
      }
      if (!nearby) for (const item of state.loot ?? []) {
        const d = (player.x - item.x) ** 2 + (player.y - item.y) ** 2;
        if (d < nearestDistance) {
          nearestDistance = d;
          const weaponItem = ['pistol', 'rifle', 'shotgun', 'smg', 'sniper', 'burst', 'heavy_pistol', 'carbine', 'dmr', 'minigun', 'launcher', 'grenade', 'energy_blaster'].includes(item.type);
          nearby = weaponItem && (player.weapons ?? []).every((weapon) => weapon !== null)
            ? 'INVENTORY FULL  •  DROP A SLOT WITH G'
            : `PRESS E  PICK UP ${lootLabels[item.type] ?? item.type.toUpperCase()}`;
        }
      }
      if (nearby) {
        ctx!.fillStyle = 'rgba(12,25,18,.82)'; roundRect(ctx!, width / 2 - 105, height / 2 + 46, 210, 27, 6); ctx!.fill();
        ctx!.fillStyle = '#fff5bf'; ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle'; ctx!.font = 'bold 11px system-ui'; ctx!.fillText(nearby, width / 2, height / 2 + 59);
      }
    }
    if (player && !player.eliminated && (player.inPlane || player.parachuting)) {
      const title = player.inPlane ? 'SPACE TO JUMP' : 'PARACHUTE DEPLOYED';
      const subtitle = player.inPlane ? 'Press SPACE to jump • aim your drop' : `Steer toward your mouse • landing in ${Math.max(0, Math.ceil((player.parachuteFrames ?? 0) / 20))}s`;
      ctx!.fillStyle = 'rgba(15,31,22,.84)'; roundRect(ctx!, width / 2 - 142, 58, 284, 42, 8); ctx!.fill();
      ctx!.fillStyle = '#ffe68c'; ctx!.font = '900 12px system-ui'; ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle'; ctx!.fillText(title, width / 2, 72);
      ctx!.fillStyle = '#f1f6e9'; ctx!.font = '10px system-ui'; ctx!.fillText(subtitle, width / 2, 87);
    }
    if (player && !player.eliminated) {
      ctx!.fillStyle = 'rgba(13,27,17,.73)'; roundRect(ctx!, width / 2 - 230, height - 22, 460, 16, 5); ctx!.fill();
      ctx!.fillStyle = 'rgba(244,249,233,.92)'; ctx!.font = 'bold 9px system-ui'; ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle';
      ctx!.fillText('WASD MOVE • MOUSE AIM/FIRE • M MAP • E INTERACT • C PING • H HEAL • V REPAIR • F REFUEL • G DROP • Q BUILD • R RELOAD • 1–3 SLOTS • SPACE JUMP', width / 2, height - 14, Math.max(260, width - 20));
    }
    if (player?.eliminated) {
      const targetName = spectateTarget?.name || 'the arena';
      const alive = livePlayers.length;
      const bannerW = Math.min(380, width - 24);
      const bannerX = (width - bannerW) / 2;
      ctx!.fillStyle = 'rgba(15,31,22,.9)'; roundRect(ctx!, bannerX, 56, bannerW, 58, 10); ctx!.fill();
      ctx!.strokeStyle = 'rgba(243,201,67,.8)'; ctx!.lineWidth = 2; ctx!.stroke();
      ctx!.fillStyle = '#f3d15a'; ctx!.font = '900 15px system-ui'; ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle'; ctx!.fillText('SPECTATING', width / 2, 73);
      ctx!.fillStyle = '#e4ecde'; ctx!.font = '600 11px system-ui'; ctx!.fillText(`Following ${targetName} • ${alive} survivor${alive === 1 ? '' : 's'} remaining`, width / 2, 94, bannerW - 18);
    }
  } else if (state.phase === 'waiting') {
    const allPlayers = Object.values(state.players ?? {});
    const humans = allPlayers.filter((p) => !p.isBot).length;
    const bots = allPlayers.filter((p) => p.isBot).length;
    const detail = humans === 0
      ? 'Waiting for a human player to join'
      : `${humans} human player${humans === 1 ? '' : 's'} • ${bots} bot${bots === 1 ? '' : 's'} fill the match`;
    drawPhaseMessage(ctx!, width, height, 'WAITING FOR PLAYERS...', detail);
  } else if (state.phase === 'countdown') {
    const timeLeft = Math.max(0, Math.ceil((MATCH_COUNTDOWN_FRAMES - (state.frame - state.phaseFrame)) / 20));
    drawPhaseMessage(ctx!, width, height, `MATCH STARTS IN ${timeLeft}`, 'Get ready! The battle begins when the countdown ends.');
  } else if (state.phase === 'victory') {
    drawVictoryOverlay(ctx!, state, width, height);
  } else {
    const timeLeft = Math.max(0, Math.ceil((INTERMISSION_FRAMES - (state.frame - state.phaseFrame)) / 20));
    const winner = state.winnerId ? state.players[state.winnerId] : undefined;
    drawPhaseMessage(ctx!, width, height, `ROUND ${state.round} COMPLETE`, `${winner ? `${winner.name} won` : 'No winner'}${timeLeft > 0 ? ` • Next round in ${timeLeft}s` : ''} • Player colors change each new round`);
  }

  if (canUseCrosshair && !fullMapOpen) {
    drawCrosshair(ctx!, keys.mouse.x, keys.mouse.y, keys.mouse.down);
  }
  if (fullMapOpen) drawFullMap(ctx!, state, playerId, width, height);
  // Submit the complete scene (map, obstacles, props, characters, vehicles, effects and HUD) to PixiJS.
  pixiRenderer.render();
}

function isFree2Win(): boolean {
  const localId = currentGame?.player ?? '';
  const name = latestGameState?.players?.[localId]?.name;
  return typeof name === 'string' && name.trim().toLowerCase() === 'free2win';
}
function setDevSuiteOpen(open: boolean): void {
  if (!isFree2Win()) open = false;
  if (devSuiteOverlay) devSuiteOverlay.hidden = !open;
  if (devSuiteToggle) devSuiteToggle.setAttribute('aria-expanded', String(open));
  if (open) refreshDevSuite(true);
}
function toggleDevSuite(): void { setDevSuiteOpen(!!devSuiteOverlay?.hidden); }
function setDevSuiteTab(tab: string): void {
  if (tab === 'editor' && !isFree2Win()) return;
  for (const button of devTabs) button.setAttribute('aria-selected', String(button.dataset.devTab === tab));
  for (const panel of Array.from(document.querySelectorAll<HTMLElement>('[data-dev-panel]'))) panel.hidden = panel.dataset.devPanel !== tab;
  refreshDevSuite(true);
}
function hashWorld(state: GameState): string {
  let hash = 2166136261;
  const source = [...(state.pois ?? []), ...(state.obstacles ?? []).slice(0, 100)].map((item: any) => `${item.id}:${Math.round(item.x)}:${Math.round(item.y)}:${item.kind ?? ''}`).join('|');
  for (let i = 0; i < source.length; i++) { hash ^= source.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
function exportJsonFile(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function loadPoiDraft(): void {
  if (!isFree2Win() || !devMapJson) return;
  const pois = latestGameState?.pois ?? [];
  devMapJson.value = JSON.stringify(pois.map((poi: any) => ({ id: poi.id, name: poi.name, kind: poi.kind, x: Math.round(poi.x), y: Math.round(poi.y), radius: poi.radius })), null, 2);
  if (devEditorStatus) devEditorStatus.textContent = `Loaded ${pois.length} points of interest from the current world. Saving creates a modd.io draft file; it does not mutate the live authoritative match.`;
}
function parsePoiDraft(): Array<{id:string;name:string;kind:string;x:number;y:number;radius:number}> {
  if (!devMapJson) throw new Error('Map editor is not available.');
  const parsed = JSON.parse(devMapJson.value);
  if (!Array.isArray(parsed) || parsed.length > 64) throw new Error('Expected an array with no more than 64 POIs.');
  const seen = new Set<string>();
  return parsed.map((item: any, index: number) => {
    const id = String(item?.id ?? `custom_poi_${index + 1}`).trim();
    const name = String(item?.name ?? '').trim();
    const kind = String(item?.kind ?? 'market').trim();
    const x = Number(item?.x), y = Number(item?.y), radius = Number(item?.radius ?? 250);
    if (!id || !name || !kind || seen.has(id)) throw new Error(`POI ${index + 1}: ID, name and kind must be valid and IDs unique.`);
    if (![x, y, radius].every(Number.isFinite) || x < 0 || x > WORLD_W || y < 0 || y > WORLD_H || radius < 40 || radius > 1200) throw new Error(`POI ${index + 1}: coordinates/radius are outside the allowed range.`);
    seen.add(id); return { id, name, kind, x, y, radius };
  });
}
async function savePoiDraft(): Promise<void> {
  if (!isFree2Win() || !devEditorStatus) return;
  try {
    const pois = parsePoiDraft();
    devEditorStatus.textContent = 'Saving map draft through the modd.io editor API…';
    const api = project as unknown as { saveFile?: (path: string, contents: string) => Promise<{ok:boolean;error?:string;code?:string}> };
    if (typeof api.saveFile !== 'function') throw new Error('This modd.io client does not expose project.saveFile in the current room. Use Download JSON instead.');
    const result = await api.saveFile('maps/fortmodd-map-draft.json', JSON.stringify({ version: 1, world: { width: WORLD_W, height: WORLD_H }, pois }, null, 2));
    if (!result?.ok) throw new Error(result?.error || result?.code || 'modd.io refused to save this draft. Open the game in the editor preview and try again.');
    devEditorStatus.textContent = `Saved ${pois.length} POIs to maps/fortmodd-map-draft.json in the current modd.io draft. This does not publish automatically.`;
  } catch (error) { devEditorStatus.textContent = error instanceof Error ? error.message : 'Unable to save map draft.'; }
}
function refreshDevSuite(force = false): void {
  if (!isFree2Win()) {
    if (devSuiteToggle) devSuiteToggle.hidden = true;
    if (devMapEditorTab) devMapEditorTab.hidden = true;
    setDevSuiteOpen(false);
    return;
  }
  if (devSuiteToggle) devSuiteToggle.hidden = false;
  if (devMapEditorTab) devMapEditorTab.hidden = false;
  const now = performance.now();
  if (!force && now - devSuiteLastRefresh < 500) return;
  devSuiteLastRefresh = now;
  const state = latestGameState;
  if (!state) return;
  entityComponentIndex.sync(state);
  const local = state.players?.[currentGame?.player ?? ''];
  const categories = entityComponentIndex.countByKind();
  const memory = (performance as any).memory;
  const longFrameCount = devFrameTimes.filter((ms) => ms >= 50).length;
  if (devPerformanceData) devPerformanceData.textContent = [
    `FPS                  ${displayedFps || '--'}`,
    `Ping                 ${networkPingMs === null ? 'not exposed' : `${networkPingMs} ms`}`,
    `Render               ${lastRenderDurationMs.toFixed(2)} ms`,
    `Simulation           ${displayedSimHz || '--'} Hz`,
    `Frame                ${state.frame ?? 0} · Round ${state.round ?? 0} · ${state.phase}`,
    `Indexed entities     ${entityComponentIndex.size}`,
    `Frame samples        ${devFrameTimes.length} · ≥50 ms ${longFrameCount}`,
    `JS heap              ${memory?.usedJSHeapSize ? `${(memory.usedJSHeapSize / 1048576).toFixed(1)} MB / ${(memory.jsHeapSizeLimit / 1048576).toFixed(0)} MB` : 'browser API unavailable'}`,
    `Physics bodies       ${state.physicsDiagnostics?.bodyCount ?? 'n/a'} (Rapier 2D)`,
    `Network bytes        not exposed by SDK; no estimate shown`,
  ].join('\n');
  const event = state.dynamicEvent;
  if (devWorldData) devWorldData.textContent = [
    `Map fingerprint      ${hashWorld(state)}`,
    `World                ${WORLD_W} × ${WORLD_H}`,
    `POIs / biomes        ${(state.pois ?? []).length} / ${(state.biomes ?? []).length}`,
    `Obstacles / roads    ${(state.obstacles ?? []).length} / ${(state.roads ?? []).length}`,
    `Players / bots       ${Object.keys(state.players ?? {}).length} / ${Object.values(state.players ?? {}).filter((p) => p.isBot).length}`,
    `NPCs / vehicles      ${(state.npcs ?? []).length} / ${(state.vehicles ?? []).length}`,
    `Event director       ${event ? `${event.kind} · ${event.phase} · ends frame ${event.endFrame}` : `idle · next event frame ${state.nextDynamicEventFrame ?? 'n/a'}`}`,
    `Weather               ${event && ['rain','snowfall','sandstorm','fog','lightning_storm'].includes(event.kind) ? event.kind : 'clear / no active weather'}`,
    `Local position       ${local ? `${Math.round(local.x)}, ${Math.round(local.y)}` : 'not available'}`,
    `ECS-style components ${Object.entries(categories).map(([k,v]) => `${k}:${v}`).join(' · ') || 'index empty'}`,
    '', 'Map generator and event director run in the authoritative modd.io simulation.',
  ].join('\n');
  if (devPerformanceGraph) {
    const graph = devPerformanceGraph.getContext('2d');
    if (graph) {
      const w = devPerformanceGraph.width, h = devPerformanceGraph.height;
      graph.clearRect(0, 0, w, h); graph.fillStyle = '#0b1710'; graph.fillRect(0, 0, w, h);
      graph.strokeStyle = 'rgba(255,255,255,.12)'; graph.beginPath(); graph.moveTo(0, h - 30); graph.lineTo(w, h - 30); graph.stroke();
      graph.strokeStyle = '#f3c943'; graph.lineWidth = 2; graph.beginPath();
      devFrameTimes.forEach((ms, i) => { const x = devFrameTimes.length <= 1 ? 0 : i * (w - 8) / (devFrameTimes.length - 1) + 4; const y = h - 5 - Math.min(h - 10, ms / 50 * (h - 10)); if (i === 0) graph.moveTo(x, y); else graph.lineTo(x, y); }); graph.stroke();
      graph.fillStyle = '#dff3da'; graph.font = '10px monospace'; graph.fillText('FRAME TIME · ms (0–50+)', 8, 13);
    }
  }
}

type RegionInfo = { id: string; name: string };
type RoomInfo = { name: string; label?: string; players: number; maxPlayers: number; full: boolean; region: string | null; versionLabel?: string };
let currentGame: Awaited<ReturnType<typeof playInWorker>> | null = null;
let initialMenu = false;

function setMenuVisibility(open: boolean): void {
  if (open) { fullMapOpen = false; buildModeActive = false; pendingBuildConfirmFrames = 0; pendingBuildConfirmReleaseFrames = 0; pendingBuildCursor = null; }
  if (serverMenu) serverMenu.hidden = !open;
}

function setMenuMessage(message: string): void {
  if (menuStatus) menuStatus.textContent = message;
}

function addMenuButton(label: string, className: string, action: () => void | Promise<void>, disabled = false): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.disabled = disabled;
  button.addEventListener('click', () => { void action(); });
  return button;
}

async function connectToRoom(mode: 'quick' | 'room' | 'region' | 'new', target?: RoomInfo | RegionInfo): Promise<void> {
  setMenuMessage('Connecting to server…');
  try {
    // Recover cleanly if the first boot failed before atMenu() completed: in that
    // case the menu can still be visible but initialMenu remains false and no worker exists.
    // Treat this as an initial join so Quick Play always creates/joins a room and starts the worker.
    if (initialMenu || !currentGame) {
      if (mode === 'quick') await joinRoom();
      else if (mode === 'room' && target) await joinRoom((target as RoomInfo).name);
      else if (mode === 'region' && target) await joinRoom('region', { region: (target as RegionInfo).id });
      else if (mode === 'new' && target) await joinRoom('new', { region: (target as RegionInfo).id });
      initialMenu = false;
      setMenuVisibility(false);
      await startGame();
    } else {
      if (mode === 'quick') {
        setMenuMessage('You are already connected to a Fortmodd match. Choose a listed server to switch rooms.');
      } else if (mode === 'room' && target) switchRoom((target as RoomInfo).name, { onFailed: (why: string) => setMenuMessage(`Could not switch server: ${why}`) });
      else if (mode === 'region' && target) switchRoom('region', { onFailed: (why: string) => setMenuMessage(`Could not switch server: ${why}`) });
      else if (mode === 'new' && target) switchRoom('new', { region: (target as RegionInfo).id, onFailed: (why: string) => setMenuMessage(`Could not start server: ${why}`) });
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    setMenuMessage(`Could not join server: ${message}`);
  }
}

async function refreshServerList(): Promise<void> {
  if (!serverList) return;
  serverList.replaceChildren();
  setMenuMessage('Loading available modd.io servers…');
  try {
    const data = await pageRooms() as { current: string | null; region: string | null; regions: RegionInfo[]; rooms: RoomInfo[] };
    const regions = data.regions ?? [];
    const rooms = data.rooms ?? [];
    const nearestRegionId = data.region;
    let serverCount = 0;

    for (const region of regions) {
      const section = document.createElement('section');
      section.className = 'server-region';
      const header = document.createElement('div');
      header.className = 'server-region-heading';
      const title = document.createElement('h3');
      title.textContent = region.id === nearestRegionId ? `${region.name} · NEAREST` : region.name;
      const regionActions = document.createElement('div');
      regionActions.className = 'region-actions';
      regionActions.append(
        addMenuButton('Join best', 'small-button', () => connectToRoom('region', region)),
        addMenuButton('New server', 'small-button secondary', () => connectToRoom('new', region)),
      );
      header.append(title, regionActions);
      section.append(header);

      const regionalRooms = rooms.filter((room) => room.region === region.id);
      if (!regionalRooms.length) {
        const empty = document.createElement('p');
        empty.className = 'empty-region';
        empty.textContent = 'No open room listed yet. Start a new server in this region.';
        section.append(empty);
      }
      regionalRooms.forEach((room, index) => {
        serverCount += 1;
        const label = room.label || `${region.name} ${index + 1}`;
        const current = data.current === room.name;
        const version = room.versionLabel ? `  ·  ${room.versionLabel}` : '';
        const status = current ? '  ·  CURRENT' : room.full ? '  ·  FULL' : '';
        const button = addMenuButton(`${label}  ·  ${room.players}/${room.maxPlayers}${version}${status}`, `server-button${current ? ' current' : ''}`, () => connectToRoom('room', room), room.full && !current);
        section.append(button);
      });
      serverList.append(section);
    }

    const unknownRooms = rooms.filter((room) => !room.region || !regions.some((region) => region.id === room.region));
    if (unknownRooms.length) {
      const section = document.createElement('section');
      section.className = 'server-region';
      const title = document.createElement('h3');
      title.textContent = 'Other / Development server';
      section.append(title);
      unknownRooms.forEach((room, index) => {
        serverCount += 1;
        const button = addMenuButton(`${room.label || `Server ${index + 1}`}  ·  ${room.players}/${room.maxPlayers}`, `server-button${data.current === room.name ? ' current' : ''}`, () => connectToRoom('room', room), room.full && data.current !== room.name);
        section.append(button);
      });
      serverList.append(section);
    }
    const nearestRegionName = regions.find((item) => item.id === nearestRegionId)?.name;
    setMenuMessage(`${serverCount} Fortmodd room${serverCount === 1 ? '' : 's'} across ${regions.length} official modd.io regions${nearestRegionName ? ` · nearest region: ${nearestRegionName}` : ''}. The list was refreshed from the platform.`);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    setMenuMessage(`Could not load servers: ${message}`);
  }
}

async function showServerMenu(fromStart: boolean): Promise<void> {
  if (!serverMenu) return;
  const firstScreen = fromStart && !currentGame;
  quickPlayButton && (quickPlayButton.hidden = !firstScreen);
  returnMatchButton && (returnMatchButton.hidden = firstScreen);
  if (menuDescription) menuDescription.textContent = firstScreen
    ? 'Choose a region or join a live Fortmodd server. Starta and Bothan join matches with 1–2 humans and leave when 3 or more humans are connected.'
    : 'Browse the available Fortmodd rooms and switch regions without leaving the game.';
  setMenuVisibility(true);
  await refreshServerList();
}

function renderAnimationFrame(): void {
  const game = currentGame;
  const state = latestGameState;
  const menuOpen = !!serverMenu && !serverMenu.hidden;
  if (game && state) {
    sampleRuntimeTelemetry(game, !menuOpen);
    if (!menuOpen) {
      const renderState = makeStableRenderState(state, game.player, performance.now());
      const renderStartedAt = performance.now();
      draw(renderState, game.player);
      lastRenderDurationMs = performance.now() - renderStartedAt;
      devFrameTimes.push(lastRenderDurationMs);
      if (devFrameTimes.length > 90) devFrameTimes.shift();
    }
  }
  requestAnimationFrame(renderAnimationFrame);
}

async function startGame(): Promise<void> {
  if (currentGame) return;
  currentGame = await playInWorker({ input: getInput });
  if (menuToggleButton) menuToggleButton.hidden = false;
  if (gameSettingsButton) gameSettingsButton.hidden = false;
  setMenuVisibility(false);
  if (!renderLoopStarted) {
    renderLoopStarted = true;
    requestAnimationFrame(renderAnimationFrame);
  }
  currentGame.onFrame(({ state, self }) => {
    const merged = mergeSelf(state, self, 'players', currentGame!.player) as GameState;
    latestGameState = merged;
    updateCombatFeedback(merged, currentGame!.player);
    syncSpectatorControls(merged, currentGame!.player);
    updateCareerProgress(merged, currentGame!.player);
    updateSimulationTelemetry(merged);
    devSuiteLastFrame = merged.frame ?? devSuiteLastFrame + 1;
    refreshDevSuite();
    captureRenderCorrections(merged);
    refreshSceneSpatialIndexes(merged);
    updateGameAudio(merged, currentGame!.player);
    updateMuzzleFlashes(merged);
  });
}

if (quickPlayButton) quickPlayButton.addEventListener('click', () => { void connectToRoom('quick'); });
if (returnMatchButton) returnMatchButton.addEventListener('click', () => setMenuVisibility(false));
if (refreshServersButton) refreshServersButton.addEventListener('click', () => { void refreshServerList(); });
if (menuToggleButton) menuToggleButton.addEventListener('click', () => { void showServerMenu(false); });
devSuiteToggle?.addEventListener('click', toggleDevSuite);
devSuiteClose?.addEventListener('click', () => setDevSuiteOpen(false));
for (const tab of devTabs) tab.addEventListener('click', () => setDevSuiteTab(tab.dataset.devTab || 'performance'));
devLoadPois?.addEventListener('click', loadPoiDraft);
devSavePois?.addEventListener('click', () => { void savePoiDraft(); });
devDownloadPois?.addEventListener('click', () => {
  try { exportJsonFile('fortmodd-map-draft.json', { version: 1, world: { width: WORLD_W, height: WORLD_H }, pois: parsePoiDraft() }); if (devEditorStatus) devEditorStatus.textContent = 'Downloaded validated map draft JSON.'; }
  catch (error) { if (devEditorStatus) devEditorStatus.textContent = error instanceof Error ? error.message : 'Invalid JSON.'; }
});
devExportWorld?.addEventListener('click', () => {
  if (!latestGameState) return;
  const state = latestGameState;
  exportJsonFile('fortmodd-world-summary.json', { version: 1, world: { width: WORLD_W, height: WORLD_H }, fingerprint: hashWorld(state), frame: state.frame, round: state.round, phase: state.phase, counts: { players: Object.keys(state.players ?? {}).length, pois: (state.pois ?? []).length, biomes: (state.biomes ?? []).length, obstacles: (state.obstacles ?? []).length, vehicles: (state.vehicles ?? []).length, npcs: (state.npcs ?? []).length }, dynamicEvent: state.dynamicEvent, nextDynamicEventFrame: state.nextDynamicEventFrame });
});
installAudioSettingsControls();
updateAudioPoolVolumes();
spectatorPrevButton?.addEventListener('click', () => cycleSpectatorTarget(-1));
spectatorNextButton?.addEventListener('click', () => cycleSpectatorTarget(1));
window.addEventListener('keydown', (event: KeyboardEvent) => {
  const local = latestGameState?.players?.[currentGame?.player ?? ''];
  if (!local?.eliminated || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
  cycleSpectatorTarget(event.key === 'ArrowLeft' ? -1 : 1);
  event.preventDefault();
});
window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return;
  if (settingsOverlay && !settingsOverlay.hidden) { settingsOverlay.hidden = true; event.preventDefault(); return; }
  if (buildModeActive) { buildModeActive = false; pendingBuildConfirmFrames = 0; event.preventDefault(); return; }
  if (!serverMenu?.hidden) {
    if (currentGame) setMenuVisibility(false);
    return;
  }
  if (currentGame) void showServerMenu(false);
});

async function boot(): Promise<void> {
  await pixiRenderer.ready;
  resizeCanvas();
  initialMenu = await atMenu();
  if (initialMenu) {
    await showServerMenu(true);
  } else {
    await startGame();
  }
}

void boot().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  // Keep a readable DOM error path even if the graphics renderer itself fails to initialize.
  if (serverMenu) serverMenu.hidden = false;
  setMenuMessage(`Unable to start Fortmodd: ${message}`);
  ctx!.save();
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx!.fillStyle = '#183522'; ctx!.fillRect(0, 0, canvas!.clientWidth, canvas!.clientHeight);
  ctx!.fillStyle = '#fff'; ctx!.font = 'bold 22px system-ui'; ctx!.textAlign = 'center'; ctx!.fillText('FORTMODD COULD NOT START', canvas!.clientWidth / 2, canvas!.clientHeight / 2 - 18);
  ctx!.font = '13px system-ui'; ctx!.fillStyle = '#d1e1c6'; ctx!.fillText(message.slice(0, 100), canvas!.clientWidth / 2, canvas!.clientHeight / 2 + 12);
  ctx!.restore();
  pixiRenderer.render();
});
