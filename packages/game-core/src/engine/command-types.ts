import type { Stat } from '@ro-idle/game-data'
import type { GameEvent } from '../fight/events.ts'
import type { Character, CharacterId, GameState, ItemInstanceId, PartyId, RestockRule, SkillRule, WornSlot } from '../state/types.ts'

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
   * Sends a party to farm a map, from wherever it is: it walks the shortest route, 2 minutes a map, and a fight in
   * progress is given up without reward. A party standing in a town is served there first (healed and restocked).
   * The party's town becomes the closest town to the new map. `map: null` sends the party home to its town, where
   * it stays. Refused with `unknownParty`, `unknownMap`, `isTown` (towns are not farmed), `noMonsters`, and
   * `noRoute` when no route leads there from where the party is. Naming the map the party is already farming
   * changes nothing.
   */
  | { kind: 'setPartyMap'; partyId: PartyId; map: string | null }
  /**
   * Replaces a character's restock list: how many of which plain items it carries into the field. In town the
   * party tops up to these amounts, from the shared storage first, then from the town's shops; a party that runs
   * out of a listed item on its map goes to town by itself. An amount of 0 switches a line off.
   */
  | { kind: 'setRestock'; characterId: CharacterId; rules: RestockRule[] }
  /**
   * Buys a plain item or a piece of equipment that some NPC shop sells, at the lowest shop price (less the
   * account's Discount), into the shared storage; it works from anywhere. Refused with `notSold` or
   * `notEnoughZeny`.
   */
  | { kind: 'buy'; itemId: number; amount: number }
  /**
   * Sells to an NPC out of the shared storage for `Item.sell` (plus the account's Overcharge): `amount` of a
   * plain item, or one piece of equipment that nobody wears (`pieceWorn`). Refused with `rule: cannotSell` for
   * an item NPCs do not buy.
   */
  | { kind: 'sell'; itemId: number; amount: number }
  | { kind: 'sell'; pieceId: ItemInstanceId }
  /** Stage 3's stand-in job change, kept so old callers get a clear answer: always refused with `rule: useStartJobChange`. */
  | { kind: 'changeJob'; characterId: CharacterId; job: string }
  /**
   * Starts a job change quest (`jobs/job-change-table.ts`): the items are taken from the shared storage and the fee
   * from the purse at once, then the character waits `waitMs` of game time (also while the app is closed) away from
   * its party, and becomes `toJob` at job level 1 with its quest skills. Changes with no wait (the transcendent
   * path) happen at once. Refused with `rule:` `alreadyChanging`, `wrongJob`, `wrongGender`, `levelTooLow`,
   * `jobLevelTooLow`, `basicSkillTooLow`, `unspentSkillPoints`, `missingItems`, `useRebirth`, or `notEnoughZeny`.
   */
  | { kind: 'startJobChange'; characterId: CharacterId; toJob: string }
  /**
   * Rebirth (npc/jobs/valkyrie.txt): a normal 2nd job at base level 99 and job level 50 pays 1,285,000 zeny and after
   * 8 hours is a High Novice at level 1 with 100 stat points; refused like `startJobChange`.
   */
  | { kind: 'rebirth'; characterId: CharacterId }
  /** Switches the debug commands on or off. */
  | { kind: 'setDebug'; on: boolean }
  /**
   * Replaces a character's rule list ("when to do what"). The list is checked for its shape only; a rule naming a
   * skill the character has not learned or an item it does not carry is kept and skipped when its turn comes.
   */
  | { kind: 'setSkillRules'; characterId: CharacterId; rules: SkillRule[] }
  /** Puts every stat back to 1 and returns the stat points. Free, as often as wanted. */
  | { kind: 'resetStats'; characterId: CharacterId }
  /** Forgets every skill bought with skill points and returns the points. Free, as often as wanted. */
  | { kind: 'resetSkills'; characterId: CharacterId }
  /**
   * Chooses the ammunition a character shoots (`itemId` of an unlocked arrow type), or none (`null`). Unlocked
   * ammunition is unlimited and weighs nothing. Refused with `rule: notUnlocked`, or with the reason it does not
   * fit (`rule: wrongAmmo` without the right weapon in hand). Taking the weapon off puts the ammunition away.
   */
  | { kind: 'equipAmmo'; characterId: CharacterId; itemId: number | null }
  /**
   * Sets how many of a plain item (a potion) a character carries into the field; the difference comes out of the
   * shared storage or goes back into it. Refused with `notEnoughInStorage`, or `rule: overweight` when the
   * character could not carry it.
   */
  | { kind: 'carryItem'; characterId: CharacterId; itemId: number; amount: number }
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
   * Debug only: sets the level of a skill (0 forgets it) without spending skill points or asking for what the
   * skill tree needs. Refused for a skill that is not in this version and for a level above the skill's highest.
   */
  | { kind: 'debugSetSkill'; characterId: CharacterId; skillId: number; level: number }
  /**
   * Unlocks an arrow type for the account for good (design 6.6: crafted once), from then on unlimited and
   * weightless. Arrow Crafting turns one `sourceItemId` from the shared storage into the arrow (`arrow-crafting.json`)
   * and needs a character on the roster who knows Arrow Crafting. An arrow no recipe makes (Arrow of Counter Evil,
   * Venom Knife) unlocks by handing in one of itself: `sourceItemId` is the arrow, and no crafter is needed.
   * Refused with `alreadyUnlocked`, `noArrowCrafter`, `missingItems`, or `invalidInput` when the source does not
   * make that arrow.
   */
  | { kind: 'unlockArrow'; arrowItemId: number; sourceItemId: number }
  /** Debug only: unlocks an ammunition type for the account, as crafting it once will in stage 5. */
  | { kind: 'debugUnlockArrow'; itemId: number }
  /** Debug only: puts zeny into the purse. */
  | { kind: 'debugGiveZeny'; amount: number }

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
  | { kind: 'unknownParty'; partyId: string; message: string }
  | { kind: 'unknownMap'; map: string; message: string }
  /** The map is a town: parties are served there, they do not farm it. */
  | { kind: 'isTown'; map: string; message: string }
  /** No route of warps leads from where the party is (`from`) to the map. */
  | { kind: 'noRoute'; from: string; map: string; message: string }
  /** No NPC shop sells the item. */
  | { kind: 'notSold'; itemId: number; message: string }
  /** The purse holds `have`; the purchase costs `need`. */
  | { kind: 'notEnoughZeny'; need: number; have: number; message: string }
  /** A character is wearing the piece that was to be sold. */
  | { kind: 'pieceWorn'; pieceId: string; characterId: CharacterId; message: string }
  /** The map exists but has no monsters a party can fight. */
  | { kind: 'noMonsters'; map: string; message: string }
  | { kind: 'unknownItem'; itemId: number; message: string }
  | { kind: 'unknownJob'; job: string; message: string }
  /** No piece with that id is in the shared storage. */
  | { kind: 'notInStorage'; pieceId: string; message: string }
  /** Another character is wearing that piece. */
  | { kind: 'wornByOther'; pieceId: string; characterId: CharacterId; message: string }
  /** The shared storage holds fewer of the item than the command needs; `have` is what it holds. */
  | { kind: 'notEnoughInStorage'; itemId: number; have: number; message: string }
  /** Nothing is worn in the place named. */
  | { kind: 'nothingWorn'; slot: string; message: string }
  /** The arrow type is unlocked already. */
  | { kind: 'alreadyUnlocked'; itemId: number; message: string }
  /** Nobody on the roster knows Arrow Crafting. */
  | { kind: 'noArrowCrafter'; message: string }
  /** The shared storage holds none of the item the command hands in. */
  | { kind: 'missingItems'; itemId: number; message: string }
  /** A debug command while `settings.debug` is off. */
  | { kind: 'debugOff'; message: string }
  /**
   * A rule of the game said no: `rule` is the rule's own reason (`not-enough-points`, `stat-at-max`,
   * `wrongJob`, `levelTooLow`, `handsFull`, `no-skill-points`, `requirement`, `notUnlocked`, `wrongAmmo`,
   * `overweight`, `cannotSell`, `notYet` …).
   */
  | { kind: 'rule'; rule: string; message: string }

/** The state after the command, or the very state given when it was refused. */
export type CommandResult = {
  state: GameState
  error: CommandError | null
  /** What the command set going, for the log (`jobChangeStarted`, `jobChanged`); absent for most commands. */
  events?: GameEvent[]
}
