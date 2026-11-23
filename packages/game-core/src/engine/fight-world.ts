import { onOwnerDied } from '../companions/pets.ts'
import type { GameData } from '../data/game-data.ts'
import { refit } from '../fight/status-changes.ts'
import type { FightWorld } from '../fight/world.ts'
import { payKill } from '../party/pay-kill.ts'
import { deathPenalty } from '../rewards/exp.ts'
import { putCharacter, takeZeny } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'

/**
 * What a fight may read and change outside its encounter (`FightWorld`), over a game state that is being changed:
 * characters, what they carry and the purse are read from the draft and written to it.
 */
export function worldOver(draft: Draft, data: GameData): FightWorld {
  return {
    character: (id) => draft.state.characters[id],
    zeny: () => draft.state.account.zeny,
    spendZeny: (amount) => takeZeny(draft, amount),
    takeCarried(characterId, itemId, amount) {
      const character = draft.state.characters[characterId]
      if (character === undefined) return
      const carried = { ...character.carried }
      const left = (carried[itemId] ?? 0) - amount
      if (left > 0) carried[itemId] = left
      else delete carried[itemId]
      putCharacter(draft, { ...character, carried })
    },
    rebuilt(fighter) {
      const character = draft.state.characters[fighter.id]
      if (character === undefined) return undefined
      // The fight's statuses are the true ones; the character follows, so its numbers are worked out from them.
      const current = character.statuses === fighter.statuses ? character : { ...character, statuses: fighter.statuses }
      if (current !== character) putCharacter(draft, current)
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
      const levelled = payKill(draft, data, step.rng, party, mob, step.enc.damageBy[monster.id] ?? {}, living, step.atMs, step.events)
      for (const { id, base } of levelled) {
        const fighter = step.enc.players.find((player) => player.id === id)
        if (fighter === undefined || fighter.hp <= 0) continue
        // New stats and maximums (`status_calc_pc`), and a base level up heals fully (`status_percent_heal(sd,100,100)`,
        // pc.cpp:8276-8277); a job level up does not heal (pc_checkjoblevelup, 8317-8360).
        refit(step, fighter)
        if (base) {
          fighter.hp = fighter.maxHp
          fighter.sp = fighter.maxSp
        }
      }
      return true
    }
  }
}
