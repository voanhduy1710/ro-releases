import type { Mob } from '@ro-idle/game-data'
import type { Rng } from '../rng.ts'
import type { Settings } from '../state/types.ts'

export type DroppedItem = { itemId: number; amount: number }

/** Highest chance a line can have: 10,000 out of 10,000. */
const MAX_RATE = 10000

/**
 * The chance of one drop line after the drop-rate setting, out of 10,000.
 * The reference multiplies the line when it loads the database and keeps it between 1 and 10,000
 * (`mob_drop_adjust`, mob.cpp:4808-4820; `mob_getdroprate`, mob.cpp:2879-2886). With the default settings the
 * `drop_rate_cap` of 90% never applies, because no bonus is added at kill time.
 * A monster flagged `fixedDrops` in the data ignores the setting.
 */
export function dropChance(rate: number, mob: Mob, settings: Settings): number {
  const scaled = mob.fixedDrops ? rate : Math.floor((rate * settings.dropRate) / 100)
  return Math.min(Math.max(scaled, 1), MAX_RATE)
}

/**
 * One independent roll for each normal drop line, in the order the data lists them (`mob_dead`, mob.cpp:3326-3355:
 * `rnd() % 10000 >= drop_rate` means no drop). Every drop is one item. MVP drop lines are not rolled in this stage.
 */
export function rollDrops(mob: Mob, settings: Settings, rng: Rng): DroppedItem[] {
  const dropped: DroppedItem[] = []
  for (const line of mob.drops) {
    if (rng.chance(dropChance(line.rate, mob, settings))) dropped.push({ itemId: line.itemId, amount: 1 })
  }
  return dropped
}
