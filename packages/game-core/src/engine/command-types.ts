import type { Stat } from '@ro-idle/game-data'
import type { Character, CharacterId, GameState, ItemInstanceId, WornSlot } from '../state/types.ts'

/**
 * Everything the player can do, as plain records handed to `applyCommand`. The app is written against this list.
 * Later stages add kinds.
 */
export type Command =
  /**
   * Makes a level 1 Novice with full HP and SP, and a party of its own that belongs to Prontera and has no map
   * to farm yet. Refused when every character slot is used.
   */
  | { kind: 'createCharacter'; name: string; gender: Character['gender']; hair: Character['hair'] }
  /** Raises one stat by one, paying with stat points. */
  | { kind: 'raiseStat'; characterId: CharacterId; stat: Stat }
  /** Spends one skill point on one level of a skill. */
  | { kind: 'learnSkill'; characterId: CharacterId; skillId: number }
  /**
   * Puts a piece from the shared storage on a character. `slot` may be left out: the item's own place is used
   * (the free accessory place for an accessory). Name `leftHand` to hold a second weapon, or an accessory place
   * to choose the side. Whatever was in the way comes off, except that a two-handed weapon against a shield or
   * second weapon is refused (`rule: handsFull`): take that off first.
   */
  | { kind: 'equip'; characterId: CharacterId; pieceId: ItemInstanceId; slot?: WornSlot }
  /** Takes off what the character wears in one place. The piece stays in the shared storage. */
  | { kind: 'unequip'; characterId: CharacterId; slot: WornSlot }
  /**
   * Sends the character's party to farm a map: it starts looking for monsters at once (travel time comes in
   * stage 3) and a fight in progress is given up without reward. `map: null` stops the party. Refused for an
   * unknown map and for a map with nothing to fight.
   */
  | { kind: 'setTargetMap'; characterId: CharacterId; map: string | null }
  /** Sets the exp and drop rates, in percent of the real game's (100 = 1×). */
  | { kind: 'setRates'; expRate: number; dropRate: number }
  /**
   * Debug only: puts items into the shared storage. `amount` defaults to 1; `refine` and `cards` apply to
   * equipment. Refused unless `settings.debug` is on.
   */
  | { kind: 'debugGiveItem'; itemId: number; amount?: number; refine?: number; cards?: number[] }
  /**
   * Debug only: sets a character's base level, and optionally its job level and job. Exp bars go to 0, stat
   * points are what that level has earned minus what the stats cost (the stats are reset to 1 if they cost
   * more), HP and SP are filled. With a new job the job level defaults to 1 and the skill points are the new
   * job's. Refused unless `settings.debug` is on.
   */
  | { kind: 'debugSetLevel'; characterId: CharacterId; baseLevel: number; jobLevel?: number; job?: string }

/**
 * Why a command was refused. `applyCommand` returns one of these instead of throwing, and leaves the state as
 * it was. `message` is plain English for a log or a toast; the app should decide by `kind`.
 */
export type CommandError =
  /** The command has no `kind` this version knows. */
  | { kind: 'unknownCommand'; message: string }
  /** A field of the command has a value that makes no sense (wrong type, out of range, empty name). */
  | { kind: 'invalidInput'; field: string; message: string }
  | { kind: 'unknownCharacter'; characterId: string; message: string }
  /** Every character slot the account owns is used. */
  | { kind: 'noFreeSlot'; slots: number; message: string }
  | { kind: 'unknownMap'; map: string; message: string }
  /** The map exists but has no monsters a party can fight. */
  | { kind: 'noMonsters'; map: string; message: string }
  | { kind: 'unknownItem'; itemId: number; message: string }
  | { kind: 'unknownJob'; job: string; message: string }
  /** No piece with that id is in the shared storage. */
  | { kind: 'notInStorage'; pieceId: string; message: string }
  /** Another character is wearing that piece. */
  | { kind: 'wornByOther'; pieceId: string; characterId: CharacterId; message: string }
  /** Nothing is worn in the place named. */
  | { kind: 'nothingWorn'; slot: string; message: string }
  /** A debug command while `settings.debug` is off. */
  | { kind: 'debugOff'; message: string }
  /**
   * A rule of the game said no: `rule` is the rule's own reason (`not-enough-points`, `stat-at-max`,
   * `wrongJob`, `levelTooLow`, `handsFull`, `no-skill-points`, `requirement` …).
   */
  | { kind: 'rule'; rule: string; message: string }

/** The state after the command, or the very state given when it was refused. */
export type CommandResult = { state: GameState; error: CommandError | null }
