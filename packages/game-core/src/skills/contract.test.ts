import { expect, it } from 'vitest'
import type { GameData } from '../data/game-data.ts'
import { loadTestData } from '../data/test-data.ts'
import { physicalDamage } from '../combat/physical.ts'
import { magicalDamage } from '../combat/magical.ts'
import { startEncounter } from '../fight/encounter.ts'
import { chooseMonsterSkill, tickStatuses, tickZones } from '../fight/hooks.ts'
import { monsterOf, playerOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import type { Combatant, CombatantStatus, Encounter } from '../state/types.ts'
import type { SkillContext } from './registry.ts'

// Pin the as-built interfaces rather than renaming draft-plan fields and breaking existing saves/handlers.
type ExistingContext = Pick<SkillContext, 'enc'|'data'|'rng'|'caster'|'target'|'skill'|'level'|'nowMs'|'emit'|'step'>
const contextContract = (ctx: ExistingContext): FightStep => ctx.step
const statusContract = (status: CombatantStatus): number => status.endsAtMs
const damageContract: (attacker: Combatant, defender: Combatant, options: Parameters<typeof physicalDamage>[2], rng: ReturnType<typeof createRng>, data: GameData) => number = physicalDamage
const magicContract: typeof magicalDamage = magicalDamage

it('keeps the three existing empty fight hooks inert with no statuses, zones or monster skill handlers', () => {
  const data = loadTestData()
  const enc: Encounter = startEncounter([playerOf(data,'Novice',{})],[monsterOf(data,1002)],0,data)
  const before = JSON.stringify(enc)
  const rng = createRng(7)
  const seed = rng.state()
  const step: FightStep = {enc,data,rng,atMs:0,events:[],partyId:null,world:null}
  tickStatuses(enc,0,step)
  tickZones(enc,0)
  expect(chooseMonsterSkill(enc,enc.monsters[0]!,rng,data)).toBe(false)
  expect(JSON.stringify(enc)).toBe(before)
  expect(rng.state()).toBe(seed)
  expect(step.events).toEqual([])
  // These are type-level contracts, not fake implementations of the stage-4 party API.
  void [contextContract,statusContract,damageContract,magicContract]
})
