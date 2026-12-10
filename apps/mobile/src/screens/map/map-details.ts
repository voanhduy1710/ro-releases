import { dropChance, killExp, townOf, type GameData, type Settings } from '@ro-idle/game-core'
import type { Element } from '@ro-idle/game-data'
import { chanceText } from '../character/job-change-view.ts'
import { monstersOn } from './map-rows.ts'

/** One drop line of a monster, as the map detail lists it. */
export interface DropFact {
  itemId: number
  name: string
  /** The chance one kill drops it at the current drop rate (`dropChance`), as `0.01%`..`100%`. */
  chance: string
  card: boolean
}

/** How a monster picks fights, from its mode flags: attacks on sight, joins a fight of its kind, or waits to be hit. */
export type Behaviour = 'aggressive' | 'assist' | 'passive'

/** What the detail sheet says about one monster. */
export interface MonsterFacts {
  id: number
  /** AegisName, for the sprite. */
  aegisName: string
  name: string
  level: number
  hp: number
  element: Element
  /** Base exp and job exp one kill gives at the real game's rate. */
  baseExp: number
  jobExp: number
  /** What one kill gives alone at the current exp rate (`killExp`). */
  expAtRate: { base: number; job: number }
  /** Every drop line, in the order the game rolls them. */
  drops: DropFact[]
  behaviour: Behaviour
  isBoss: boolean
}

export interface MapDetails {
  monsters: MonsterFacts[]
  /** The town the party goes back to from here; null when the data names none. */
  town: string | null
}

/** The real game's rates: what a new game starts with. */
const REAL_RATES: Settings = { expRate: 100, dropRate: 100, debug: false }

/**
 * Every monster on a map with the facts the sheet lists, and the nearest town. `rates` is the game's
 * `state.settings`: chances and exp come from the engine's own `dropChance` and `killExp`, so the sheet shows what
 * a kill really gives (display only).
 */
export function mapDetails(data: GameData, map: string, rates: Settings = REAL_RATES): MapDetails {
  const monsters: MonsterFacts[] = []
  for (const { id, level } of monstersOn(data, map)) {
    const mob = data.mob(id)
    if (mob === undefined) continue
    const drops = mob.drops.flatMap((line): DropFact[] => {
      const item = data.item(line.itemId)
      return item === undefined ? [] : [{ itemId: item.id, name: item.name, chance: chanceText(dropChance(line.rate, mob, rates)), card: item.type === 'Card' }]
    })
    const behaviour: Behaviour = mob.behavior.aggressive ? 'aggressive' : mob.behavior.assist ? 'assist' : 'passive'
    monsters.push({
      id,
      aegisName: mob.aegisName,
      name: mob.name,
      level,
      hp: mob.hp,
      element: mob.element,
      baseExp: mob.baseExp,
      jobExp: mob.jobExp,
      expAtRate: killExp(mob, rates),
      drops,
      behaviour,
      isBoss: mob.isMvp
    })
  }
  return { monsters, town: townOf(data, map) }
}
