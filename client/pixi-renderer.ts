// PixiJS 8 provides a CSP-compatible shim for environments that block new Function/eval.
// This must load before Application/Renderer is initialized.
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';

type Point = { x: number; y: number };
type PathCommand = { type: 'move' | 'line' | 'close'; x?: number; y?: number };
type Transform = { a: number; b: number; c: number; d: number; e: number; f: number };
type GradientStop = { offset: number; color: number; alpha: number };
type RadialGradient = {
  __pixiRadialGradient: true;
  x0: number; y0: number; r0: number; x1: number; y1: number; r1: number;
  stops: GradientStop[];
  addColorStop: (offset: number, color: string) => void;
};
type Paint = string | RadialGradient;
type RenderState = {
  transform: Transform;
  fillStyle: Paint;
  strokeStyle: Paint;
  globalAlpha: number;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  shadowBlur: number;
  shadowColor: string;
  globalCompositeOperation: GlobalCompositeOperation;
  lineDash: number[];
};

const IDENTITY: Transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function cloneTransform(t: Transform): Transform { return { ...t }; }
function transformPoint(t: Transform, x: number, y: number): Point {
  return { x: t.a * x + t.c * y + t.e, y: t.b * x + t.d * y + t.f };
}
function scaleMagnitude(t: Transform): number {
  const sx = Math.hypot(t.a, t.b);
  const sy = Math.hypot(t.c, t.d);
  return Math.max(0.0001, (sx + sy) * 0.5);
}
function rotationOf(t: Transform): number { return Math.atan2(t.b, t.a); }
function scaleOf(t: Transform): { x: number; y: number } {
  const x = Math.hypot(t.a, t.b);
  const det = t.a * t.d - t.b * t.c;
  return { x: Math.max(0.0001, x), y: Math.max(0.0001, Math.abs(det) / Math.max(0.0001, x)) };
}
function multiplyTransform(t: Transform, n: Transform): Transform {
  return {
    a: t.a * n.a + t.c * n.b,
    b: t.b * n.a + t.d * n.b,
    c: t.a * n.c + t.c * n.d,
    d: t.b * n.c + t.d * n.d,
    e: t.a * n.e + t.c * n.f + t.e,
    f: t.b * n.e + t.d * n.f + t.f,
  };
}
function cssColor(source: string): { color: number; alpha: number } {
  const value = String(source || '#ffffff').trim().toLowerCase();
  const names: Record<string, string> = { white: '#ffffff', black: '#000000', red: '#ff0000', transparent: '#00000000', yellow: '#ffff00', orange: '#ffa500', green: '#008000', blue: '#0000ff', lime: '#00ff00', gray: '#808080', grey: '#808080', cyan: '#00ffff', magenta: '#ff00ff' };
  const normalized = names[value] ?? value;
  if (normalized.startsWith('#')) {
    let hex = normalized.slice(1);
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    if (hex.length === 4) hex = hex.split('').map((c) => c + c).join('');
    if (hex.length === 8) {
      const color = Number.parseInt(hex.slice(0, 6), 16);
      const alpha = Number.parseInt(hex.slice(6, 8), 16);
      return { color: Number.isNaN(color) ? 0xffffff : color, alpha: Number.isNaN(alpha) ? 1 : alpha / 255 };
    }
    const color = Number.parseInt(hex.slice(0, 6), 16);
    return { color: Number.isNaN(color) ? 0xffffff : color, alpha: 1 };
  }
  if (normalized.startsWith('rgb')) {
    const body = normalized.slice(normalized.indexOf('(') + 1, normalized.lastIndexOf(')'));
    const parts = body.split(/[\s,\/]+/).filter(Boolean);
    const channel = (part: string | undefined): number => {
      if (!part) return 0;
      const n = Number.parseFloat(part);
      return Math.max(0, Math.min(255, part.includes('%') ? n * 2.55 : n));
    };
    const r = Math.round(channel(parts[0])); const g = Math.round(channel(parts[1])); const b = Math.round(channel(parts[2]));
    const a = parts[3] === undefined ? 1 : Math.max(0, Math.min(1, Number.parseFloat(parts[3]) * (parts[3].includes('%') ? 0.01 : 1)));
    return { color: (r << 16) | (g << 8) | b, alpha: a };
  }
  if (normalized.startsWith('hsl')) {
    const body = normalized.slice(normalized.indexOf('(') + 1, normalized.lastIndexOf(')'));
    const parts = body.split(/[\s,\/]+/).filter(Boolean);
    const h = ((Number.parseFloat(parts[0] ?? '0') % 360) + 360) % 360 / 360;
    const s = Math.max(0, Math.min(1, Number.parseFloat(parts[1] ?? '0') / 100));
    const l = Math.max(0, Math.min(1, Number.parseFloat(parts[2] ?? '50') / 100));
    const hue = (p: number, q: number, t: number): number => {
      let x = t; if (x < 0) x += 1; if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s; const p = 2 * l - q;
    const r = s === 0 ? l : hue(p, q, h + 1 / 3); const g = s === 0 ? l : hue(p, q, h); const b = s === 0 ? l : hue(p, q, h - 1 / 3);
    const a = parts[3] === undefined ? 1 : Math.max(0, Math.min(1, Number.parseFloat(parts[3]) * (parts[3].includes('%') ? 0.01 : 1)));
    return { color: (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255), alpha: a };
  }
  return { color: 0xffffff, alpha: 1 };
}
function colorHex(color: number): string { return `#${color.toString(16).padStart(6, '0')}`; }

/**
 * Canvas-like drawing API whose commands are translated into pooled PixiJS Graphics,
 * Text and Sprite display objects. This keeps the existing game's drawing routines
 * while making PixiJS the actual full-scene renderer instead of only a side-effect layer.
 */
export class PixiCanvasContext {
  readonly root = new Container();
  readonly app = new Application();
  readonly ready: Promise<void>;
  private currentContainer: Container = this.root;
  private state: RenderState = this.defaultState();
  private stateStack: Array<{ state: RenderState; container: Container }> = [];
  private path: PathCommand[] = [];
  private graphicsPool: Graphics[] = [];
  private textPool: Text[] = [];
  private spritePool: Sprite[] = [];
  private maskPool: Graphics[] = [];
  private clipContainerPool: Container[] = [];
  private graphicIndex = 0;
  private textIndex = 0;
  private spriteIndex = 0;
  private maskIndex = 0;
  private clipContainerIndex = 0;
  // Per-frame child order cursors let pooled nodes stay attached to their Pixi containers.
  // Removing and re-adding the whole scene every RAF was creating avoidable scene-graph churn.
  private childCursors = new Map<Container, number>();
  private width = 800;
  private height = 600;
  private initialized = false;
  private styleCache = new Map<string, TextStyle>();
  private measureWidthCache = new Map<string, number>();
  private textValueCache = new WeakMap<Text, string>();
  private textStyleCache = new WeakMap<Text, TextStyle>();
  private spriteTextureCache = new WeakMap<Sprite, Texture>();
  private imageTextures = new WeakMap<object, Texture>();
  private measureCanvas = document.createElement('canvas');
  private measureContext = this.measureCanvas.getContext('2d');

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.width = Math.max(320, canvas.clientWidth || window.innerWidth);
    this.height = Math.max(240, canvas.clientHeight || window.innerHeight);
    // Higher-DPI output sharpens the scene on modern screens while capping extreme GPU costs.
    const resolution = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2);
    this.ready = this.app.init({
      canvas,
      width: this.width,
      height: this.height,
      resolution,
      autoDensity: true,
      autoStart: false,
      backgroundColor: 0x183522,
      // Keep the WebGL canvas transparent when the menu is open; CSS supplies the scenic menu backdrop.
      backgroundAlpha: 0,
      antialias: true,
      powerPreference: 'high-performance',
      preference: ['webgl', 'canvas'],
      clearBeforeRender: true,
    } as any).then(() => {
      this.app.stage.addChild(this.root);
      this.app.ticker.stop();
      this.initialized = true;
      this.resize(this.width, this.height);
    });
  }

  private defaultState(): RenderState {
    return {
      transform: cloneTransform(IDENTITY), fillStyle: '#000000', strokeStyle: '#000000', globalAlpha: 1,
      lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif', textAlign: 'start',
      textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)',
      globalCompositeOperation: 'source-over', lineDash: [],
    };
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    if (this.initialized) this.app.renderer.resize(this.width, this.height);
  }

  render(): void {
    if (!this.initialized) return;
    // Hide only the unused tail of each pool. Active nodes remain attached in a stable
    // child order, avoiding repeated scene-graph detach/re-attach and render-list invalidation on every frame.
    for (let i = this.graphicIndex; i < this.graphicsPool.length; i += 1) this.graphicsPool[i].visible = false;
    for (let i = this.textIndex; i < this.textPool.length; i += 1) this.textPool[i].visible = false;
    for (let i = this.spriteIndex; i < this.spritePool.length; i += 1) this.spritePool[i].visible = false;
    for (let i = this.maskIndex; i < this.maskPool.length; i += 1) {
      this.maskPool[i].visible = false;
      this.maskPool[i].renderable = false;
    }
    for (let i = this.clipContainerIndex; i < this.clipContainerPool.length; i += 1) {
      this.clipContainerPool[i].mask = null;
      this.clipContainerPool[i].visible = false;
    }
    // Prune only trailing children that were not touched this frame. This keeps Pixi's
    // traversal proportional to the active scene while retaining the active display list.
    const rootActiveCount = this.childCursors.get(this.root) ?? 0;
    if (this.root.children.length > rootActiveCount) this.root.removeChildren(rootActiveCount, this.root.children.length);
    for (const container of this.clipContainerPool) {
      const activeCount = this.childCursors.get(container) ?? 0;
      if (container.children.length > activeCount) container.removeChildren(activeCount, container.children.length);
    }
    this.app.render();
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.state.transform = { a, b, c, d, e, f };
  }

  clearRect(_x: number, _y: number, _w: number, _h: number): void {
    if (!this.initialized) return;
    // Reset cursors rather than emptying containers. Reused Pixi display objects keep
    // their parent and usually their position in the child list from one frame to the next.
    this.graphicIndex = this.textIndex = this.spriteIndex = this.maskIndex = this.clipContainerIndex = 0;
    this.childCursors.set(this.root, 0);
    for (const container of this.clipContainerPool) {
      container.mask = null;
      container.visible = false;
      this.childCursors.set(container, 0);
    }
    this.currentContainer = this.root;
    this.path = [];
    this.stateStack = [];
    this.state = this.defaultState();
  }

  private placeChildInFrame(parent: Container, child: any): void {
    const index = this.childCursors.get(parent) ?? 0;
    this.childCursors.set(parent, index + 1);
    // Fast path for the common case: the same display list is drawn in the same order
    // every frame. This avoids an O(n) children.indexOf() for every primitive (O(n²) overall).
    if (child.parent === parent && parent.children[index] === child) return;
    if (child.parent !== parent) {
      parent.addChildAt(child, Math.min(index, parent.children.length));
      return;
    }
    const currentIndex = parent.children.indexOf(child);
    const targetIndex = Math.min(index, Math.max(0, parent.children.length - 1));
    if (currentIndex !== targetIndex) parent.setChildIndex(child, targetIndex);
  }

  save(): void { this.stateStack.push({ state: { ...this.state, transform: cloneTransform(this.state.transform), lineDash: [...this.state.lineDash] }, container: this.currentContainer }); }
  restore(): void {
    const saved = this.stateStack.pop();
    if (!saved) return;
    this.state = saved.state;
    this.currentContainer = saved.container;
  }
  translate(x: number, y: number): void { this.state.transform = multiplyTransform(this.state.transform, { a: 1, b: 0, c: 0, d: 1, e: x, f: y }); }
  rotate(angle: number): void {
    const c = Math.cos(angle); const s = Math.sin(angle);
    this.state.transform = multiplyTransform(this.state.transform, { a: c, b: s, c: -s, d: c, e: 0, f: 0 });
  }
  scale(x: number, y: number): void { this.state.transform = multiplyTransform(this.state.transform, { a: x, b: 0, c: 0, d: y, e: 0, f: 0 }); }

  beginPath(): void { this.path = []; }
  moveTo(x: number, y: number): void { const p = transformPoint(this.state.transform, x, y); this.path.push({ type: 'move', x: p.x, y: p.y }); }
  lineTo(x: number, y: number): void { const p = transformPoint(this.state.transform, x, y); this.path.push({ type: 'line', x: p.x, y: p.y }); }
  closePath(): void { this.path.push({ type: 'close' }); }
  rect(x: number, y: number, w: number, h: number): void {
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
  }
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, anticlockwise = false): void {
    this.addEllipseArc(x, y, radius, radius, 0, startAngle, endAngle, anticlockwise);
  }
  ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number, anticlockwise = false): void {
    this.addEllipseArc(x, y, radiusX, radiusY, rotation, startAngle, endAngle, anticlockwise);
  }
  private addEllipseArc(x: number, y: number, rx: number, ry: number, rotation: number, startAngle: number, endAngle: number, anticlockwise: boolean): void {
    let delta = endAngle - startAngle;
    if (!anticlockwise) { while (delta < 0) delta += Math.PI * 2; if (delta > Math.PI * 2) delta = Math.PI * 2; }
    else { while (delta > 0) delta -= Math.PI * 2; if (delta < -Math.PI * 2) delta = -Math.PI * 2; }
    if (Math.abs(delta) < 0.00001) return;
    const count = Math.max(8, Math.min(72, Math.ceil(Math.abs(delta) / (Math.PI / 12))));
    const pointAt = (t: number): Point => {
      const a = startAngle + delta * t;
      const ex = Math.cos(rotation) * rx * Math.cos(a) - Math.sin(rotation) * ry * Math.sin(a) + x;
      const ey = Math.sin(rotation) * rx * Math.cos(a) + Math.cos(rotation) * ry * Math.sin(a) + y;
      return transformPoint(this.state.transform, ex, ey);
    };
    const first = pointAt(0);
    const last = this.path[this.path.length - 1];
    if (!last || last.type === 'close') this.path.push({ type: 'move', x: first.x, y: first.y });
    else if (last.x !== undefined && last.y !== undefined && Math.hypot(last.x - first.x, last.y - first.y) > 0.02) this.path.push({ type: 'line', x: first.x, y: first.y });
    for (let i = 1; i <= count; i += 1) { const p = pointAt(i / count); this.path.push({ type: 'line', x: p.x, y: p.y }); }
    if (Math.abs(delta) >= Math.PI * 2 - 0.001) this.path.push({ type: 'close' });
  }
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    const last = this.currentPathPoint();
    if (!last) { this.moveTo(x, y); return; }
    const cp = transformPoint(this.state.transform, cpx, cpy); const end = transformPoint(this.state.transform, x, y);
    for (let i = 1; i <= 6; i += 1) {
      const t = i / 6; const omt = 1 - t;
      this.path.push({ type: 'line', x: omt * omt * last.x + 2 * omt * t * cp.x + t * t * end.x, y: omt * omt * last.y + 2 * omt * t * cp.y + t * t * end.y });
    }
  }
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void {
    const last = this.currentPathPoint();
    if (!last) { this.moveTo(x, y); return; }
    const cp1 = transformPoint(this.state.transform, cp1x, cp1y); const cp2 = transformPoint(this.state.transform, cp2x, cp2y); const end = transformPoint(this.state.transform, x, y);
    for (let i = 1; i <= 8; i += 1) {
      const t = i / 8; const omt = 1 - t;
      const px = omt ** 3 * last.x + 3 * omt ** 2 * t * cp1.x + 3 * omt * t ** 2 * cp2.x + t ** 3 * end.x;
      const py = omt ** 3 * last.y + 3 * omt ** 2 * t * cp1.y + 3 * omt * t ** 2 * cp2.y + t ** 3 * end.y;
      this.path.push({ type: 'line', x: px, y: py });
    }
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    const p0World = this.currentPathPoint();
    if (!p0World || radius <= 0) { this.lineTo(x1, y1); return; }
    const t = this.state.transform; const det = t.a * t.d - t.b * t.c;
    if (Math.abs(det) < 1e-8) { this.lineTo(x1, y1); return; }
    const inverse = (p: Point): Point => ({ x: (t.d * (p.x - t.e) - t.c * (p.y - t.f)) / det, y: (-t.b * (p.x - t.e) + t.a * (p.y - t.f)) / det });
    const p0 = inverse(p0World); const p1 = { x: x1, y: y1 }; const p2 = { x: x2, y: y2 };
    const u1 = { x: p0.x - p1.x, y: p0.y - p1.y }; const u2 = { x: p2.x - p1.x, y: p2.y - p1.y };
    const len1 = Math.hypot(u1.x, u1.y); const len2 = Math.hypot(u2.x, u2.y);
    if (len1 < 1e-6 || len2 < 1e-6) { this.lineTo(x1, y1); return; }
    u1.x /= len1; u1.y /= len1; u2.x /= len2; u2.y /= len2;
    const dot = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y)); const angle = Math.acos(dot);
    if (angle < 1e-4 || Math.abs(Math.PI - angle) < 1e-4) { this.lineTo(x1, y1); return; }
    const dist = Math.min(radius / Math.tan(angle / 2), len1, len2);
    const a = { x: p1.x + u1.x * dist, y: p1.y + u1.y * dist };
    const b = { x: p1.x + u2.x * dist, y: p1.y + u2.y * dist };
    const bis = { x: u1.x + u2.x, y: u1.y + u2.y }; const bisLen = Math.hypot(bis.x, bis.y);
    if (bisLen < 1e-6) { this.lineTo(x1, y1); return; }
    const center = { x: p1.x + bis.x / bisLen * (radius / Math.sin(angle / 2)), y: p1.y + bis.y / bisLen * (radius / Math.sin(angle / 2)) };
    this.lineTo(a.x, a.y);
    let start = Math.atan2(a.y - center.y, a.x - center.x); let end = Math.atan2(b.y - center.y, b.x - center.x);
    const cross = u1.x * u2.y - u1.y * u2.x;
    if (cross < 0) { while (end < start) end += Math.PI * 2; } else { while (end > start) end -= Math.PI * 2; }
    const delta = end - start; const count = Math.max(4, Math.min(32, Math.ceil(Math.abs(delta) / (Math.PI / 12))));
    for (let i = 1; i <= count; i += 1) {
      const angleAt = start + delta * i / count; const p = transformPoint(t, center.x + Math.cos(angleAt) * radius, center.y + Math.sin(angleAt) * radius);
      this.path.push({ type: 'line', x: p.x, y: p.y });
    }
  }

  fill(_rule?: CanvasFillRule): void { this.drawCurrentPath('fill'); }
  stroke(): void { this.drawCurrentPath('stroke'); }
  strokeRect(x: number, y: number, w: number, h: number): void {
    const saved = this.path; this.path = []; this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); this.drawCurrentPath('stroke'); this.path = saved;
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    const saved = this.path; this.path = []; this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); this.drawCurrentPath('fill'); this.path = saved;
  }
  clip(_rule?: CanvasFillRule): void {
    if (!this.initialized || !this.path.length) return;
    const mask = this.getMaskGraphic();
    this.drawPathInto(mask);
    mask.fill({ color: 0xffffff, alpha: 1 });
    mask.renderable = false;
    this.placeChildInFrame(this.currentContainer, mask);
    const clipped = this.getClipContainer();
    this.placeChildInFrame(this.currentContainer, clipped);
    clipped.mask = mask;
    this.currentContainer = clipped;
  }

  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): RadialGradient {
    const center0 = transformPoint(this.state.transform, x0, y0); const center1 = transformPoint(this.state.transform, x1, y1);
    const factor = scaleMagnitude(this.state.transform);
    const gradient: RadialGradient = {
      __pixiRadialGradient: true, x0: center0.x, y0: center0.y, r0: r0 * factor, x1: center1.x, y1: center1.y, r1: r1 * factor,
      stops: [],
      addColorStop: (offset: number, color: string) => { gradient.stops.push({ offset: Math.max(0, Math.min(1, offset)), ...cssColor(color) }); gradient.stops.sort((a, b) => a.offset - b.offset); },
    };
    return gradient;
  }

  drawImage(image: CanvasImageSource, ...args: number[]): void {
    if (!this.initialized || args.length < 2) return;
    let sx = 0; let sy = 0; let sw: number | undefined; let sh: number | undefined; let dx: number; let dy: number; let dw: number; let dh: number;
    const sourceWidth = Number((image as any).naturalWidth ?? (image as any).videoWidth ?? (image as any).width ?? 1);
    const sourceHeight = Number((image as any).naturalHeight ?? (image as any).videoHeight ?? (image as any).height ?? 1);
    if (args.length >= 8) { [sx, sy, sw, sh, dx, dy, dw, dh] = args as [number, number, number, number, number, number, number, number]; }
    else if (args.length >= 4) { [dx, dy, dw, dh] = args as [number, number, number, number]; }
    else { [dx, dy] = args as [number, number]; dw = sourceWidth; dh = sourceHeight; }
    const texture = this.textureFor(image);
    const sprite = this.getSprite(texture);
    const p = transformPoint(this.state.transform, dx, dy); const scale = scaleOf(this.state.transform);
    sprite.position.set(p.x, p.y); sprite.rotation = rotationOf(this.state.transform);
    sprite.scale.set(scale.x * Math.abs(dw / Math.max(1, sw ?? sourceWidth)), scale.y * Math.abs(dh / Math.max(1, sh ?? sourceHeight)));
    if (this.state.transform.a * this.state.transform.d - this.state.transform.b * this.state.transform.c < 0) sprite.scale.x *= -1;
    sprite.alpha = this.state.globalAlpha;
    sprite.blendMode = this.blendModeForState() as any;
    if (args.length >= 8 && (sx || sy || sw !== sourceWidth || sh !== sourceHeight)) {
      // Source cropping is not used by Fortmodd today. Keep the full texture rather than creating per-frame texture regions.
      sprite.position.set(p.x, p.y);
    }
  }

  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    if (!this.initialized) return;
    const value = String(text); const font = this.parseFont(this.state.font); const color = this.state.fillStyle;
    const css = typeof color === 'string' ? cssColor(color) : { color: 0xffffff, alpha: 1 };
    const cacheKey = `${font.family}|${font.size}|${font.weight}|${css.color}`;
    let style = this.styleCache.get(cacheKey);
    if (!style) { style = new TextStyle({ fontFamily: font.family, fontSize: font.size, fontWeight: font.weight as any, fill: colorHex(css.color), resolution: Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2) }); this.styleCache.set(cacheKey, style); }
    const node = this.getText(style, value);
    const p = transformPoint(this.state.transform, x, y); const scale = scaleOf(this.state.transform);
    const localWidth = this.measureText(value).width;
    const widthScale = maxWidth !== undefined && localWidth > maxWidth && maxWidth > 0 ? maxWidth / localWidth : 1;
    const anchorX = this.state.textAlign === 'center' ? 0.5 : this.state.textAlign === 'right' || this.state.textAlign === 'end' ? 1 : 0;
    const anchorY = this.state.textBaseline === 'top' || this.state.textBaseline === 'hanging' ? 0
      : this.state.textBaseline === 'middle' ? 0.5 : this.state.textBaseline === 'bottom' ? 1 : 0.82;
    node.anchor.set(anchorX, anchorY);
    node.position.set(p.x, p.y); node.rotation = rotationOf(this.state.transform);
    node.scale.set(scale.x * widthScale, scale.y);
    node.alpha = this.state.globalAlpha * css.alpha;
    node.blendMode = this.blendModeForState() as any;
  }
  measureText(text: string): TextMetrics {
    const value = String(text);
    const key = `${this.state.font}\u0000${value}`;
    const cachedWidth = this.measureWidthCache.get(key);
    if (cachedWidth !== undefined) return { width: cachedWidth } as TextMetrics;
    if (!this.measureContext) return { width: value.length * 6 } as TextMetrics;
    this.measureContext.font = this.state.font;
    const width = this.measureContext.measureText(value).width;
    if (this.measureWidthCache.size >= 4096) {
      let removeCount = 1024;
      for (const oldKey of this.measureWidthCache.keys()) {
        this.measureWidthCache.delete(oldKey);
        removeCount -= 1;
        if (removeCount <= 0) break;
      }
    }
    this.measureWidthCache.set(key, width);
    return { width } as TextMetrics;
  }

  setLineDash(segments: number[]): void { this.state.lineDash = Array.isArray(segments) ? [...segments] : []; }
  getLineDash(): number[] { return [...this.state.lineDash]; }

  get fillStyle(): Paint { return this.state.fillStyle; }
  set fillStyle(value: Paint) { this.state.fillStyle = value; }
  get strokeStyle(): Paint { return this.state.strokeStyle; }
  set strokeStyle(value: Paint) { this.state.strokeStyle = value; }
  get globalAlpha(): number { return this.state.globalAlpha; }
  set globalAlpha(value: number) { this.state.globalAlpha = Math.max(0, Math.min(1, Number(value))); }
  get lineWidth(): number { return this.state.lineWidth; }
  set lineWidth(value: number) { this.state.lineWidth = Math.max(0.01, Number(value) || 1); }
  get lineCap(): CanvasLineCap { return this.state.lineCap; }
  set lineCap(value: CanvasLineCap) { this.state.lineCap = value; }
  get lineJoin(): CanvasLineJoin { return this.state.lineJoin; }
  set lineJoin(value: CanvasLineJoin) { this.state.lineJoin = value; }
  get font(): string { return this.state.font; }
  set font(value: string) { this.state.font = value; }
  get textAlign(): CanvasTextAlign { return this.state.textAlign; }
  set textAlign(value: CanvasTextAlign) { this.state.textAlign = value; }
  get textBaseline(): CanvasTextBaseline { return this.state.textBaseline; }
  set textBaseline(value: CanvasTextBaseline) { this.state.textBaseline = value; }
  get shadowBlur(): number { return this.state.shadowBlur; }
  set shadowBlur(value: number) { this.state.shadowBlur = Math.max(0, Number(value) || 0); }
  get shadowColor(): string { return this.state.shadowColor; }
  set shadowColor(value: string) { this.state.shadowColor = value; }
  get globalCompositeOperation(): GlobalCompositeOperation { return this.state.globalCompositeOperation; }
  set globalCompositeOperation(value: GlobalCompositeOperation) { this.state.globalCompositeOperation = value; }

  private currentPathPoint(): Point | null {
    for (let i = this.path.length - 1; i >= 0; i -= 1) {
      const command = this.path[i];
      if (command.type === 'close') continue;
      if (command.x !== undefined && command.y !== undefined) return { x: command.x, y: command.y };
    }
    return null;
  }
  private getGraphics(): Graphics {
    let graphic = this.graphicsPool[this.graphicIndex];
    if (!graphic) { graphic = new Graphics(); this.graphicsPool[this.graphicIndex] = graphic; }
    this.graphicIndex += 1; graphic.clear(); graphic.alpha = 1; graphic.visible = true; graphic.renderable = true;
    this.placeChildInFrame(this.currentContainer, graphic);
    return graphic;
  }
  private getMaskGraphic(): Graphics {
    let graphic = this.maskPool[this.maskIndex];
    if (!graphic) { graphic = new Graphics(); this.maskPool[this.maskIndex] = graphic; }
    this.maskIndex += 1; graphic.clear(); graphic.renderable = true; graphic.visible = true;
    return graphic;
  }
  private getClipContainer(): Container {
    let container = this.clipContainerPool[this.clipContainerIndex];
    if (!container) { container = new Container(); this.clipContainerPool[this.clipContainerIndex] = container; }
    this.clipContainerIndex += 1; container.mask = null; container.visible = true; container.alpha = 1;
    return container;
  }
  private getText(style: TextStyle, value: string): Text {
    let node = this.textPool[this.textIndex];
    if (!node) { node = new Text({ text: value, style }); this.textPool[this.textIndex] = node; }
    this.textIndex += 1;
    if (this.textValueCache.get(node) !== value) { node.text = value; this.textValueCache.set(node, value); }
    if (this.textStyleCache.get(node) !== style) { node.style = style; this.textStyleCache.set(node, style); }
    node.alpha = 1; node.visible = true; node.renderable = true;
    this.placeChildInFrame(this.currentContainer, node);
    return node;
  }
  private getSprite(texture: Texture): Sprite {
    let node = this.spritePool[this.spriteIndex];
    if (!node) { node = new Sprite(texture); this.spritePool[this.spriteIndex] = node; }
    this.spriteIndex += 1;
    if (this.spriteTextureCache.get(node) !== texture) { node.texture = texture; this.spriteTextureCache.set(node, texture); }
    node.visible = true; node.renderable = true;
    this.placeChildInFrame(this.currentContainer, node);
    return node;
  }
  private textureFor(image: CanvasImageSource): Texture {
    const key = image as object;
    let texture = this.imageTextures.get(key);
    if (!texture) { texture = Texture.from(image as any); this.imageTextures.set(key, texture); }
    return texture;
  }
  private parseFont(font: string): { size: number; family: string; weight: string | number } {
    const match = /^(?:(\d{3}|bold|bolder|lighter|normal)\s+)?(?:italic\s+)?([\d.]+)px\s+(.+)$/i.exec(font.trim());
    const sizeMatch = /([\d.]+)px/.exec(font);
    return { size: Math.max(6, Number.parseFloat(match?.[2] ?? sizeMatch?.[1] ?? '10')), family: match?.[3] ?? 'system-ui', weight: match?.[1] ?? 'normal' };
  }
  private blendModeForState(): string {
    // PixiJS supports additive blending; other Canvas compositing modes are best-effort.
    return this.state.globalCompositeOperation === 'lighter' ? 'add' : 'normal';
  }
  private drawDashedPathInto(graphic: Graphics): void {
    let pattern = this.state.lineDash.filter((part) => Number.isFinite(part) && part >= 0);
    if (pattern.length % 2 === 1) pattern = pattern.concat(pattern);
    pattern = pattern.filter((part) => part > 0);
    if (!pattern.length) { this.drawPathInto(graphic); return; }
    const drawSegment = (from: Point, to: Point, start: { index: number; remaining: number; draw: boolean }): void => {
      const dx = to.x - from.x; const dy = to.y - from.y; const length = Math.hypot(dx, dy);
      if (length < 1e-5) return;
      let at = 0; let index = start.index; let remaining = start.remaining; let drawing = start.draw;
      while (at < length - 1e-5) {
        const step = Math.min(remaining, length - at);
        if (drawing && step > 1e-5) {
          const a = at / length; const b = (at + step) / length;
          graphic.moveTo(from.x + dx * a, from.y + dy * a);
          graphic.lineTo(from.x + dx * b, from.y + dy * b);
        }
        at += step; remaining -= step;
        if (remaining <= 1e-5) { index = (index + 1) % pattern.length; remaining = pattern[index]; drawing = index % 2 === 0; }
      }
      start.index = index; start.remaining = remaining; start.draw = drawing;
    };
    let current: Point | null = null; let subpathStart: Point | null = null;
    let dashState = { index: 0, remaining: pattern[0], draw: true };
    for (const command of this.path) {
      if (command.type === 'move') {
        current = { x: command.x ?? 0, y: command.y ?? 0 };
        subpathStart = { ...current };
        dashState = { index: 0, remaining: pattern[0], draw: true };
      } else if (command.type === 'line') {
        const next = { x: command.x ?? 0, y: command.y ?? 0 };
        if (current) drawSegment(current, next, dashState);
        current = next;
      } else if (command.type === 'close' && current && subpathStart) {
        drawSegment(current, subpathStart, dashState);
        current = { ...subpathStart };
      }
    }
  }
  private drawPathInto(graphic: Graphics): void {
    for (const command of this.path) {
      if (command.type === 'move') graphic.moveTo(command.x ?? 0, command.y ?? 0);
      else if (command.type === 'line') graphic.lineTo(command.x ?? 0, command.y ?? 0);
      else graphic.closePath();
    }
  }
  private drawCurrentPath(mode: 'fill' | 'stroke'): void {
    if (!this.initialized || !this.path.length) return;
    const paint = mode === 'fill' ? this.state.fillStyle : this.state.strokeStyle;
    if (mode === 'fill' && typeof paint !== 'string' && paint.__pixiRadialGradient) {
      this.drawRadialGradient(paint);
      return;
    }
    const parsed = cssColor(typeof paint === 'string' ? paint : '#ffffff');
    const alpha = parsed.alpha * this.state.globalAlpha;
    if (mode === 'fill' && this.state.shadowBlur > 0 && alpha > 0) {
      const shadow = cssColor(this.state.shadowColor);
      const gShadow = this.getGraphics(); this.drawPathInto(gShadow);
      gShadow.stroke({ color: shadow.color, alpha: shadow.alpha * alpha * 0.22, width: this.state.shadowBlur * 1.4 * scaleMagnitude(this.state.transform), join: 'round' });
    }
    const graphic = this.getGraphics();
    graphic.blendMode = this.blendModeForState() as any;
    if (mode === 'stroke' && this.state.lineDash.some((segment) => segment > 0)) this.drawDashedPathInto(graphic);
    else this.drawPathInto(graphic);
    if (mode === 'fill') graphic.fill({ color: parsed.color, alpha });
    else graphic.stroke({
      color: parsed.color, alpha,
      width: this.state.lineWidth * scaleMagnitude(this.state.transform),
      cap: this.state.lineCap === 'butt' ? 'butt' : this.state.lineCap,
      join: this.state.lineJoin === 'miter' ? 'miter' : this.state.lineJoin,
    });
  }
  private drawRadialGradient(gradient: RadialGradient): void {
    if (!gradient.stops.length) return;
    const stopAt = (position: number): GradientStop => {
      const stops = gradient.stops;
      if (position <= stops[0].offset) return stops[0];
      if (position >= stops[stops.length - 1].offset) return stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i += 1) {
        const left = stops[i]; const right = stops[i + 1];
        if (position >= left.offset && position <= right.offset) {
          const t = (position - left.offset) / Math.max(0.0001, right.offset - left.offset);
          const mix = (shift: number): number => Math.round(((left.color >> shift) & 255) * (1 - t) + ((right.color >> shift) & 255) * t);
          return { offset: position, color: (mix(16) << 16) | (mix(8) << 8) | mix(0), alpha: left.alpha * (1 - t) + right.alpha * t };
        }
      }
      return stops[stops.length - 1];
    };
    const r0 = Math.max(0, gradient.r0); const r1 = Math.max(r0, gradient.r1);
    const rings = 10;
    for (let i = rings; i >= 0; i -= 1) {
      const t = i / rings; const stop = stopAt(t); const radius = r0 + (r1 - r0) * t;
      const graphic = this.getGraphics(); graphic.blendMode = this.blendModeForState() as any;
      graphic.circle(gradient.x1, gradient.y1, Math.max(0.1, radius));
      graphic.fill({ color: stop.color, alpha: stop.alpha * this.state.globalAlpha });
    }
  }
}
