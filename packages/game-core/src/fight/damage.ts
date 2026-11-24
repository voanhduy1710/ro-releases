import { damageLogKey } from '../companions/ids.ts'
import { hasBonus } from '../equipment/bonus-set.ts'
import type { Combatant } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { onMemberDown } from './monster-target.ts'
import { endStatuses } from './status-changes.ts'
import { countAttackers, isOnPlayerSide } from './targeting.ts'
import type { FightStep } from './world.ts'

/**
 * Takes damage off a fighter's HP and returns what it really lost: a blow cannot take more HP than is left
 * (status_damage, status.cpp:1534). Keeps the damage records, breaks the target's cast and counts the hit against
 * its Endure. Does not report the death: the caller reports its own event first, then calls `reportDeath`.
 * `bySkill`: the blow was a skill's, which a monster's damage log does not keep as tanking (below).
 */
export function hurt(step: FightStep, source: Combatant, target: Combatant, damage: number, bySkill = false): number {
  const taken = Math.min(damage, target.hp)
  if (taken <= 0) return 0
  target.hp -= taken
  recordDamage(step, source, target, taken, bySkill)
  breakCast(step, target)

  // Endure lasts for 7 hits by anything that is not a player (status.cpp:1583-1589).
  const endure = target.statuses[STATUS.endure]
  if (endure?.hitsLeft !== undefined && source.kind !== 'player' && target.hp > 0) {
    if (endure.hitsLeft <= 1) endStatuses(step, target, [STATUS.endure])
    else target.statuses = { ...target.statuses, [STATUS.endure]: { ...endure, hitsLeft: endure.hitsLeft - 1 } }
  }
  return taken
}

/**
 * When the fighter has just died: it leaves the schedule and the death is reported. A character pays the death
 * penalty at once (through the world, which reports what it lost), and the monsters that went for it lose their
 * target. A monster's exp and drops are paid at once through the world (`FightWorld.killed`, as `mob_dead` does,
 * mob.cpp:2986-3229) to the members alive at this moment, who are noted in `livingAtKill`: an entry there means
 * the kill was paid, so it is paid exactly once whatever is saved and loaded between. Attackers turn elsewhere.
 */
export function reportDeath(step: FightStep, fighter: Combatant): void {
  if (fighter.hp > 0) return
  const enc = step.enc
  delete enc.next[fighter.id]
  delete fighter.casting
  step.events?.push({ kind: 'death', atMs: step.atMs, partyId: step.partyId, id: fighter.id })
  if (isOnPlayerSide(enc, fighter)) {
    const lost = fighter.kind === 'player' ? (step.world?.died?.(fighter.id) ?? null) : null
    if (lost !== null) step.events?.push({ kind: 'expLoss', atMs: step.atMs, characterId: fighter.id, base: lost.base, job: lost.job })
    onMemberDown(step, fighter.id)
    // Stage 6 Task 4: a dead companion leaves, and so do the companions of a dead member (companions/combatant.ts).
    if (step.world?.companions !== undefined) step.companionsChanged = true
  } else {
    // Companions take no share (stage 6 Task 4): only the members alive now are noted.
    const living = enc.players.filter((player) => player.hp > 0 && player.kind === 'player').map((player) => player.id)
    if (enc.livingAtKill?.[fighter.id] === undefined && step.world?.killed?.(step, fighter, living) === true) {
      enc.livingAtKill = { ...enc.livingAtKill, [fighter.id]: living }
    }
  }
  countAttackers(enc, step.data, step.atMs)
}

/**
 * Being hit breaks a cast that can be interrupted, unless gear protects it (`unit_skillcastcancel`,
 * unit.cpp:3405-3431). Nothing was paid yet, and the caster may act again at once.
 */
function breakCast(step: FightStep, target: Combatant): void {
  const cast = target.casting
  if (cast === undefined || target.hp <= 0) return
  if (step.data.skill(cast.skillId)?.castInterruptible === false) return
  if (target.kind === 'player' && hasBonus(target.bonuses, 'uninterruptibleCast')) return
  delete target.casting
  step.enc.next[target.id] = step.atMs
  step.events?.push({ kind: 'castCancel', atMs: step.atMs, partyId: step.partyId, sourceId: target.id, skillId: cast.skillId })
}

/**
 * Keeps `damageBy` (players hitting a monster) and `tankedBy` (a monster hitting players), under the key of the
 * reference's damage log (`damageLogKey`): a mercenary's on its owner, a homunculus's on `${owner}:hom`.
 */
function recordDamage(step: FightStep, source: Combatant, target: Combatant, taken: number, bySkill: boolean): void {
  const sourceIsPlayerSide = isOnPlayerSide(step.enc, source)
  // A monster's blow is logged as tanking only when it is a normal attack (`skill_id == 0`, status.cpp:1671);
  // players' skill damage is logged as any damage (mob_damage).
  if (!sourceIsPlayerSide && bySkill) return
  const records = sourceIsPlayerSide ? step.enc.damageBy : step.enc.tankedBy
  const monsterId = sourceIsPlayerSide ? target.id : source.id
  const characterId = damageLogKey(sourceIsPlayerSide ? source : target)
  const record = (records[monsterId] ??= {})
  record[characterId] = (record[characterId] ?? 0) + taken
}
