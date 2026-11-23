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
  giveCarried?(characterId:string,itemId:number,amount:number):void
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
}
