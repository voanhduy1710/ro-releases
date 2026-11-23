import { townOf, type GameData } from '@ro-idle/game-core'
import type { Element } from '@ro-idle/game-data'
import { monstersOn } from './map-rows.ts'

/** What the detail popup says about one monster. */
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
  /** Up to three drops, the ones worth most when sold. */
  drops: string[]
  isBoss: boolean
}

export interface MapDetails {
  monsters: MonsterFacts[]
  /** The town the party goes back to from here; null when the data names none. */
  town: string | null
}

const NOTABLE_DROPS = 3

/** Every monster on a map with the facts the popup lists, and the nearest town. */
export function mapDetails(data: GameData, map: string): MapDetails {
  const monsters: MonsterFacts[] = []
  for (const { id, level } of monstersOn(data, map)) {
    const mob = data.mob(id)
    if (mob === undefined) continue
    const drops = mob.drops
      .flatMap((drop) => {
        const item = data.item(drop.itemId)
        return item === undefined ? [] : [{ name: item.name, worth: item.sell }]
      })
      .sort((a, b) => b.worth - a.worth)
      .slice(0, NOTABLE_DROPS)
      .map((drop) => drop.name)
    monsters.push({
      id,
      aegisName: mob.aegisName,
      name: mob.name,
      level,
      hp: mob.hp,
      element: mob.element,
      baseExp: mob.baseExp,
      jobExp: mob.jobExp,
      drops,
      isBoss: mob.isMvp
    })
  }
  return { monsters, town: townOf(data, map) }
}
