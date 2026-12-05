import { defineServer } from '@moddio/server';

/**
 * The modd.io platform owns each player's save. Always read it on join before accepting writes.
 * The save contains only career counters and unlocked titles; no match secrets or live inventory.
 */
export default defineServer({
  async join(player, room) {
    const save = await room.save.get(player);
    room.event({ type: 'careerLoaded', id: player.id, save });
  },

  async effect(effect, room) {
    if (!('save' in effect) || !('player' in effect)) return;
    try {
      await room.save.set(effect.player, effect.save);
    } catch (error) {
      // Stale-room writes can be refused when the same account has already moved to another room.
      room.log(`Career save was not accepted for ${String(effect.player)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  },
});
