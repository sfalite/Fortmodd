declare module 'pathfinding' {
  export class Grid {
    constructor(width: number, height: number);
    setWalkableAt(x: number, y: number, walkable: boolean): void;
    isWalkableAt(x: number, y: number): boolean;
    clone(): Grid;
  }
  export class AStarFinder {
    constructor(options?: { allowDiagonal?: boolean; dontCrossCorners?: boolean; weight?: number; heuristic?: unknown });
    findPath(startX: number, startY: number, endX: number, endY: number, grid: Grid): number[][];
  }
}

declare module 'yuka' {
  export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
    set(x: number, y: number, z: number): this;
  }
  export class SeekBehavior {
    constructor(target: Vector3);
  }
  export class Vehicle {
    position: Vector3;
    velocity: Vector3;
    maxSpeed: number;
    maxForce: number;
    mass: number;
    steering: { add(behavior: unknown): void };
    update(delta: number): void;
  }
}
