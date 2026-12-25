import { payHomunculusExp, rebuiltCompanion, revivedHomunculus, syncCompanions } from '../companions/combatant.ts'
import { homunculusOf } from '../companions/fields.ts'
import { homunculusTurn } from '../companions/homunculus-turn.ts'
import { mercenaryTurn } from '../companions/mercenary-turn.ts'
import { isCompanionFighter, ownerKey } from '../companions/ids.ts'
import { onOwnerDied } from '../companions/pets.ts'
import { homunculusExpShares, partyInFight } from '../party/exp-share.ts'
import type { GameData } from '../data/game-data.ts'
import { withHomunculusUnlocks } from '../companions/homunculus-unlocks.ts'
import { refit } from '../fight/status-changes.ts'
import type { FightStep, FightWorld } from '../fight/world.ts'
import { storeLoot } from '../party/loot.ts'
import { payKill, type LevelledUp } from '../party/pay-kill.ts'
import { bossKilledInFight } from '../bosses/hunt.ts'
import type { BossTimer, CharacterId } from '../state/types.ts'
import { deathPenalty } from '../rewards/exp.ts'
import { giveZeny, putCharacter, takeZeny } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'
import {computeDerived} from '../derive/derived.ts'
import {toCombatant} from '../combat/combatant.ts'
import { statusEntry } from '../statuses/registry.ts'

/** What the caller of `worldOver` wants to hear about. */
export type WorldHooks = {
  /**
   * Stage 6 Task 3: the boss of a hunt died in a fight and its timer now runs (`bossKilledInFight`, bosses/hunt.ts).
   * `advance` ends its main loop at the respawn time, so that the respawn falls at the same moment however time is
   * cut into steps.
   */
  bossKilled?(timer: BossTimer): void
  /**
   * Stage 6 Task 4: a party's step gave a companion a new upkeep time (`FightWorld.upkeepChanged`). `advance` ends
   * its main loop at the next upkeep exchange, so that it is worked out at its moment however time is cut.
   */
  upkeepChanged?(): void
}

/**
 * What a fight may read and change outside its encounter (`FightWorld`), over a game state that is being changed:
 * characters, what they carry and the purse are read from the draft and written to it.
 */
export function worldOver(draft: Draft, data: GameData, hooks: WorldHooks = {}): FightWorld {
  return {
    unequipRightHand(id){
      const character=draft.state.characters[id]
      if(character===undefined)return
      const equipment={...character.equipment},piece=equipment.rightHand
      delete equipment.rightHand
      if(piece!==undefined&&equipment.leftHand===piece)delete equipment.leftHand
      putCharacter(draft,{...character,equipment})
    },
    shield(id){
      const ch=draft.state.characters[id],pieceId=ch?.equipment.leftHand
      if(pieceId===undefined||pieceId===ch?.equipment.rightHand||statusEntry(ch?.statuses ?? {},'Stripshield')!==undefined||statusEntry(ch?.statuses ?? {},'BrokenShield')!==undefined)return null
      const piece=draft.state.account.storage.pieces[pieceId],item=piece===undefined?undefined:data.item(piece.itemId)
      return item?.type==='Armor'&&piece!==undefined?{weight:item.weight,refine:piece.refine}:null
    },
    weaponWeight(id){
      const pieceId=draft.state.characters[id]?.equipment.rightHand
      const piece=pieceId===undefined?undefined:draft.state.account.storage.pieces[pieceId]
      const item=piece===undefined?undefined:data.item(piece.itemId)
      return item?.type==='Weapon'?item.weight:0
    },
    character: (id) => draft.state.characters[id],
    zeny: () => draft.state.account.zeny,
    spendZeny: (amount) => takeZeny(draft, amount),
    takeCarried(characterId, itemId, amount) {
      // Stage 6 Task 5: a homunculus's skill takes its items from its owner's bag (skill.cpp:3561-3564, 3626-3640).
      const character = draft.state.characters[ownerKey(characterId)]
      if (character === undefined) return
      const carried = { ...character.carried }
      const left = (carried[itemId] ?? 0) - amount
      if (left > 0) carried[itemId] = left
      else delete carried[itemId]
      putCharacter(draft, { ...character, carried })
    },
    giveCarried(characterId,itemId,amount){
      const character=draft.state.characters[ownerKey(characterId)]
      if(character!==undefined&&amount>0)putCharacter(draft,{...character,carried:{...character.carried,[itemId]:(character.carried[itemId] ?? 0)+amount}})
    },
    stole(step,mobId,itemId){storeLoot(draft,data,mobId,{itemId,amount:1},step.partyId,step.atMs,step.events)},
    giveZeny:(amount)=>{if(amount>0)giveZeny(draft,amount)},
    copySkill(characterId,copied){
      const character=draft.state.characters[characterId]
      if(character!==undefined)putCharacter(draft,{...character,copiedSkill:{skillId:copied.skillId,level:copied.level}})
    },
    loseBaseExp(characterId,amount){
      const character=draft.state.characters[characterId]
      if(character!==undefined&&amount>0)putCharacter(draft,{...character,baseExp:Math.max(0,character.baseExp-amount)})
    },
    rebuilt(fighter) {
      // Stage 6 Task 4: a companion is worked out from its record with the fight's statuses.
      if (isCompanionFighter(fighter)) return rebuiltCompanion(draft, data, fighter)
      const character = draft.state.characters[fighter.id]
      if (character === undefined) return undefined
      // The fight's statuses are the true ones; the character follows, so its numbers are worked out from them.
      const current = character.statuses === fighter.statuses ? character : { ...character, statuses: fighter.statuses }
      if (current !== character) putCharacter(draft, current)
      if(fighter.casting!==undefined&&(fighter.skills?.[278] ?? 0)>0)return toCombatant(current,computeDerived(current,draft.state,data,fighter.skills![278]!))
      return playerFighter(current, draft.state, data)
    },
    died(characterId) {
      const character = draft.state.characters[characterId]
      if (character === undefined) return null
      // Stage 6 Task 4b: the pet out with the dead character loses intimacy (pc.cpp:9839-9843), on every death.
      onOwnerDied(draft, data, characterId)
      const known = draft.state.characters[characterId] ?? character
      const after = deathPenalty(known, data)
      if (after === known) return null
      putCharacter(draft, after)
      return { base: known.baseExp - after.baseExp, job: known.jobExp - after.jobExp }
    },
    killed(step, monster, living) {
      const party = step.partyId === null ? undefined : draft.state.parties[step.partyId]
      const mob = monster.mobId === null ? undefined : data.mob(monster.mobId)
      if (party === undefined || mob === undefined) return false
      // The fight's statuses are the true ones: a member's level up is worked out with them (as `rebuilt` does).
      for (const fighter of step.enc.players) {
        const character = draft.state.characters[fighter.id]
        if (fighter.hp <= 0 || character === undefined || character.statuses === fighter.statuses) continue
        putCharacter(draft, { ...character, statuses: fighter.statuses })
      }
      // Stage 6 Task 5: a homunculus that damaged the monster gets the base exp of its own entry first, as `mob_dead`
      // does inside its loop over the damage log, before the party's share (mob.cpp:3205-3206, 3226-3227).
      const damageBy = step.enc.damageBy[monster.id] ?? {}
      const tankedBy = step.enc.tankedBy[monster.id] ?? {}
      const homShares = homunculusExpShares({ mob, damageBy, tankedBy, living, ...((monster.expBonusPercent ?? 0) === 0 ? {} : { expBonusPercent: monster.expBonusPercent }) }, draft.state)
      if (homShares !== null) payHomunculusExp(draft, data, step, homShares)
      const levelled = payKill(draft, data, step.rng, partyInFight(party, step.enc), mob, damageBy, tankedBy, living, step.atMs, step.events, monster.expBonusPercent ?? 0)
      refitLevelled(step, levelled)
      // Stage 6 Task 3: the boss of a hunt also gives the MVP award and starts its timer, after the ordinary rewards
      // (mob_dead gives the exp and drops, then the MVP award, then sets the respawn: mob.cpp:2986-3652).
      if (step.enc.boss?.monsterId === monster.id) {
        const before = levelsOf(draft, party.members)
        const timer = bossKilledInFight(draft, data, step, party, monster)
        refitLevelled(step, levelledSince(draft, before))
        if (timer !== null) hooks.bossKilled?.(timer)
      }
      return true
    },
    companions(step) {
      syncCompanions(draft, data, step)
    },
    homunculusTurn: (step, actor) => homunculusTurn(step, actor),
    mercenaryTurn: (step, actor) => mercenaryTurn(step, actor),
    setHomunculusIntimacy(ownerId, intimacy) {
      const owner = draft.state.characters[ownerId]
      const h = owner === undefined ? null : homunculusOf(owner)
      if (owner !== undefined && h !== null && h.intimacy !== intimacy) putCharacter(draft, { ...owner, homunculus: { ...withHomunculusUnlocks(h, data), intimacy } })
    },
    reviveHomunculus(ownerId, hpPercent, atMs) {
      const owner = draft.state.characters[ownerId]
      const revived = owner === undefined ? null : revivedHomunculus(owner, data, hpPercent, atMs)
      if (owner === undefined || revived === null) return false
      putCharacter(draft, { ...owner, homunculus: revived })
      hooks.upkeepChanged?.()
      return true
    },
    upkeepChanged() {
      hooks.upkeepChanged?.()
    }
  }
}

/**
 * Members whose level rose while a kill was paid, worked out again in the fight: new stats and maximums
 * (`status_calc_pc`), and a base level up heals fully (`status_percent_heal(sd,100,100)`, pc.cpp:8276-8277); a job
 * level up does not heal (pc_checkjoblevelup, 8317-8360).
 */
function refitLevelled(step: FightStep, levelled: readonly LevelledUp[]): void {
  for (const { id, base } of levelled) {
    const fighter = step.enc.players.find((player) => player.id === id)
    if (fighter === undefined || fighter.hp <= 0) continue
    refit(step, fighter)
    if (base) {
      fighter.hp = fighter.maxHp
      fighter.sp = fighter.maxSp
    }
  }
}

function levelsOf(draft: Draft, ids: readonly CharacterId[]): Map<CharacterId, { base: number; job: number }> {
  const levels = new Map<CharacterId, { base: number; job: number }>()
  for (const id of ids) {
    const character = draft.state.characters[id]
    if (character !== undefined) levels.set(id, { base: character.baseLevel, job: character.jobLevel })
  }
  return levels
}

function levelledSince(draft: Draft, before: Map<CharacterId, { base: number; job: number }>): LevelledUp[] {
  const levelled: LevelledUp[] = []
  for (const [id, was] of before) {
    const character = draft.state.characters[id]
    if (character === undefined || (character.baseLevel === was.base && character.jobLevel === was.job)) continue
    levelled.push({ id, base: character.baseLevel !== was.base })
  }
  return levelled
}
