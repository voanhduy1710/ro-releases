import type { Character, Derived, GameData, Party } from '@ro-idle/game-core'
import { jobName } from '../fight/member-view.ts'

/** A bar's value and what fills it. */
export interface ExpBar {
  value: number
  /** Exp for the next level; 0 at the highest level. */
  needed: number
}

/** What the top card of the Status tab shows. */
export interface HeaderView {
  name: string
  /** `Swordman`. */
  job: string
  baseLevel: number
  jobLevel: number
  base: ExpBar
  jobExp: ExpBar
  maxHp: number
  maxSp: number
  /** HP and SP now; null while the party is in a fight, when only the fight knows them. */
  hp: number | null
  sp: number | null
}

const expBar = (character: Character, kind: 'base' | 'job', data: GameData): ExpBar => {
  const level = kind === 'base' ? character.baseLevel : character.jobLevel
  const table = data.expTable(character.job, kind)
  return { value: kind === 'base' ? character.baseExp : character.jobExp, needed: table?.exp[level - 1] ?? 0 }
}

/**
 * The card at the top of Status. HP and SP of a fighting party live only inside the fight, so the card shows
 * the maxima alone then, and the real values between fights.
 */
export function headerView(character: Character, party: Party | undefined, derived: Pick<Derived, 'maxHp' | 'maxSp'>, data: GameData): HeaderView {
  const inFight = party?.encounter != null
  return {
    name: character.name,
    job: jobName(character, data),
    baseLevel: character.baseLevel,
    jobLevel: character.jobLevel,
    base: expBar(character, 'base', data),
    jobExp: expBar(character, 'job', data),
    maxHp: Math.max(1, derived.maxHp),
    maxSp: Math.max(1, derived.maxSp),
    hp: inFight ? null : character.hp,
    sp: inFight ? null : character.sp
  }
}
