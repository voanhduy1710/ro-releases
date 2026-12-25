import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import type { Character, Combatant, Encounter, PartyId } from '../state/types.ts'
import type { GameEvent } from './events.ts'

/**
 * What a fight may read and change outside its own encounter: the characters behind its fighters, what they
 * carry, and the purse. `advance` hands one in, made over the state it is working on. A fight stepped on its own
 * (`stepEncounter` without a world) has no characters, so its players only make normal attacks.
 */
export type FightWorld = {
  /** Equipped weapon's reference weight (tenths), zero when unarmed. Pure state lookup. */
  weaponWeight?(characterId:string):number
  shield?(characterId:string):{weight:number;refine:number}|null
  /** The character behind a player fighter, as it is now. */
  character(id: string): Character | undefined
  /** Zeny in the shared purse. */
  zeny(): number
  /** Takes zeny from the purse. The caller has checked that there is enough. */
  spendZeny(amount: number): void
  /** Takes carried items from a character. The caller has checked that it carries them. */
  takeCarried(characterId: string, itemId: number, amount: number): void
  /** Puts items back into what a character carries (a skill that gives its catalyst back). */
  giveCarried?(characterId:string,itemId:number,amount:number):void
  /** An item was stolen from a monster: loot for the shared storage like its drops (party/loot.ts). */
  stole?(step:FightStep,mobId:number,itemId:number):void
  /**
   * A try to steal from this monster is about to be rolled at `rate` percent (skills/thief.ts `stealChances`). Only the
   * hidden sample of a background party listens (background/measure.ts).
   */
  stealTried?(mob:Mob,rate:number):void
  unequipRightHand?(characterId:string):void
  /** Puts zeny into the shared purse (Steal Coin). */
  giveZeny?(amount:number):void
  /** Remembers the skill Plagiarism copied for a character (`Character.copiedSkill`). */
  copySkill?(characterId:string,copied:{skillId:number;level:number}):void
  /** Takes base exp from a character, never below 0 (Redemptio's cost, pc_lostexp). */
  loseBaseExp?(characterId:string,amount:number):void
  /**
   * The fighter's numbers worked out again from its character, after its statuses (given here, and stored on the
   * character) or its load changed. HP, SP and everything else of the fight are the caller's to keep. Undefined
   * for a fighter with no character.
   */
  rebuilt(fighter: Combatant): Combatant | undefined
  /**
   * The character behind a player fighter has just died in the fight: it pays the death penalty now (and whatever
   * else a death costs outside the fight). Returns the exp it lost, or null when it lost none. Left out: nothing
   * happens outside the fight.
   */
  died?(characterId: string): { base: number; job: number } | null
  /**
   * A monster has just died in the fight of party `step.partyId`: its exp and drops are paid now (`mob_dead`,
   * mob.cpp:2986-3229) to `living`, the player fighters alive at this moment. A member whose level rose is worked
   * out again in the fight (and fully healed on a base level up, pc.cpp:8277). Returns false when nothing could be
   * paid (no party, or no monster data). Left out: nothing is paid during the fight.
   */
  killed?(step: FightStep, monster: Combatant, living: readonly string[]): boolean
  /**
   * Stage 6 Task 4 (companions/combatant.ts `syncCompanions`): after an action in which a member or a companion
   * died or a member stood up again, companions leave or come back. Left out: nothing happens.
   */
  companions?(step: FightStep): void
  /**
   * Stage 6 Task 4: a party's step gave a companion a new upkeep time (a mercenary hired at a fight start, a
   * homunculus back in town, a pet tamed), so `advance` stops there to work it out at its moment. Left out: nothing.
   */
  upkeepChanged?(): void
  /**
   * Stage 6 Task 5 (companions/homunculus-turn.ts): a homunculus's turn: its cast lands or it uses a skill
   * (`acted`); otherwise it makes a normal attack, its next turn early for a skill when `skills`. Left out: it attacks.
   */
  homunculusTurn?(step: FightStep, actor: Combatant): { acted: boolean; skills: boolean }
  /** Stage 6 Task 6 (companions/mercenary-turn.ts): a mercenary's turn, as `homunculusTurn`. Left out: it attacks. */
  mercenaryTurn?(step: FightStep, actor: Combatant): { acted: boolean; skills: boolean }
  /** Stage 6 Task 5: sets the intimacy of the owner's homunculus (S.B.R.44 and Self-Destruction drop it to 1.00). */
  setHomunculusIntimacy?(ownerId: string, intimacy: number): void
  /**
   * Stage 6 Task 5 (Resurrect Homunculus): the owner's dead homunculus stands up at `atMs` with `hpPercent` % of its
   * max HP (at least 1) and its SP as it was. Returns false when it has no dead homunculus.
   */
  reviveHomunculus?(ownerId: string, hpPercent: number, atMs: number): boolean
}

/** Everything one action of a fight works with. `enc` is the engine's own copy and is changed in place. */
export type FightStep = {
  enc: Encounter
  rng: Rng
  data: GameData
  /** Game time of the action. */
  atMs: number
  /** Written on the events. */
  partyId: PartyId | null
  /** Where events go; null when nobody is listening. */
  events: GameEvent[] | null
  world: FightWorld | null
  /**
   * Stage 6 Task 4: set during an action in which a player-side fighter died or stood up again; the companions are
   * brought in line at the end of that action (`FightWorld.companions`). Left out otherwise.
   */
  companionsChanged?: boolean
  /** Running skill per caster (`battle_getcurrentskill(src)`, reference status.cpp:9638); action-local, never saved. */
  skillIds?: Map<string, number>
}
