/** Lightweight ECS-style read model for the developer inspector.
 * It does not replace the authoritative modd.io simulation or duplicate physics.
 */
export type IndexedEntity = { id: string; kind: string; x: number; y: number; health?: number; active?: boolean };
export class EntityComponentIndex {
  private entities = new Map<string, IndexedEntity>();
  private lastSyncFrame = -1;
  sync(state: any): void {
    const frame = Number(state?.frame ?? 0);
    if (frame === this.lastSyncFrame) return;
    this.lastSyncFrame = frame;
    const next = new Map<string, IndexedEntity>();
    const add = (id: unknown, kind: string, entity: any) => {
      if (!entity || typeof entity !== 'object') return;
      const x = Number(entity.x ?? 0), y = Number(entity.y ?? 0);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const key = String(id ?? entity.id ?? `${kind}:${next.size}`);
      next.set(key, { id: key, kind, x, y, ...(Number.isFinite(Number(entity.health)) ? { health: Number(entity.health) } : {}), active: entity.active !== false && entity.eliminated !== true });
    };
    for (const [id, p] of Object.entries(state.players ?? {})) add(id, (p as any).isBot ? 'bot' : 'player', p);
    for (const kind of ['obstacles', 'loot', 'vehicles', 'npcs', 'bullets', 'chests', 'walls', 'debris', 'physicsProps', 'cityDevices', 'pois']) {
      for (const item of (state[kind] ?? []) as any[]) add(item?.id, kind, item);
    }
    this.entities = next;
  }
  values(): IterableIterator<IndexedEntity> { return this.entities.values(); }
  get size(): number { return this.entities.size; }
  countByKind(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const entity of this.entities.values()) counts[entity.kind] = (counts[entity.kind] ?? 0) + 1;
    return counts;
  }
  nearby(x: number, y: number, radius: number): number {
    const r2 = radius * radius; let count = 0;
    for (const entity of this.entities.values()) if ((entity.x - x) ** 2 + (entity.y - y) ** 2 <= r2) count += 1;
    return count;
  }
}
