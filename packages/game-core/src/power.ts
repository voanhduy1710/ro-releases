import type { Mob } from '@ro-idle/game-data'
import { monsterCombatant } from './combat/monster.ts'
import type { GameData } from './data/game-data.ts'
import { playerFighter } from './engine/fighter.ts'
import type { Character, Combatant, GameState, Party } from './state/types.ts'
import { tuning } from './tuning.ts'

/** UI estimate only. Never read by combat, travel, drops or eligibility rules. */
export function combatPower(f: Pick<Combatant, 'baseAtk' | 'atkMax' | 'matkMax' | 'def' | 'def2' | 'mdef' | 'mdef2' | 'hit' | 'flee' | 'maxHp' | 'attackDelayMs'>): number {
  const w = tuning.powerHint
  const attack = Math.max(0, f.baseAtk + f.atkMax, f.matkMax)
  return Math.max(1, Math.trunc(attack * w.attack * 1000 / Math.max(1, f.attackDelayMs))
    + Math.max(0, f.def + f.mdef) * w.hardDefense
    + Math.max(0, f.def2 + f.mdef2) * w.softDefense
    + Math.max(0, f.hit + f.flee) * w.accuracy
    + Math.trunc(Math.max(0, f.maxHp) / w.hpDivisor))
}
export const characterPower = (c: Character, state: GameState, data: GameData): number => combatPower(playerFighter(c, state, data))
export const partyPower = (party: Party, state: GameState, data: GameData): number => party.members.reduce((n, id) => n + (state.characters[id] ? characterPower(state.characters[id]!, state, data) : 0), 0)
export const monsterPower = (mob: Mob): number => combatPower(monsterCombatant(mob, 'power'))
/** Spawn-count weighted mean, with MVPs excluded when ordinary monsters exist. */
export function mapPower(data: GameData, map: string): number {
  const all = data.spawnsOn(map).filter(s => data.mob(s.mobId) !== undefined)
  const ordinary = all.filter(s => !s.boss && !data.mob(s.mobId)!.isMvp)
  let sum = 0, count = 0
  for (const s of ordinary.length ? ordinary : all) {
    const mob = data.mob(s.mobId)!
    sum += monsterPower(s.level == null ? mob : { ...mob, level: s.level }) * s.count
    count += s.count
  }
  return count ? Math.trunc(sum / count) : 0
}
export function powerColour(party: number, recommended: number): 'green' | 'yellow' | 'red' {
  return party * 100 >= recommended * tuning.powerHint.greenPercent ? 'green'
    : party * 100 >= recommended * tuning.powerHint.yellowPercent ? 'yellow' : 'red'
}
